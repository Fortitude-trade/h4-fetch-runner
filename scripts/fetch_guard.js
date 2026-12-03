// fetch wrapper for the H4 fetcher. Two jobs:
//  1. Never hide a block: any HTTP status other than 200/404 throws, so the vendor library aborts the attempt after the
//     first blocked request (dukascopy-node otherwise treats a 429 as "no data" and returns a half-empty year).
//  2. Remember every clean (200/404) response by URL for the life of the process and replay it on later attempts, so a
//     retry of the same year resumes at the month that failed instead of re-requesting months already fetched.
//     Replayed bytes are identical to what the server sent; nothing is altered.
function install({ debug = false, log = () => {}, ts = () => '' } = {}) {
  if (typeof globalThis.fetch !== 'function') return null;
  const orig = globalThis.fetch.bind(globalThis);
  const memo = new Map();
  let seen = [];
  const tail = (u) => u.slice(-58);
  globalThis.fetch = async (...args) => {
    const u = String((args[0] && args[0].url) || args[0]);
    const hit = memo.get(u);
    if (hit) {
      seen.push(String(hit.status));
      if (debug) log(ts(), 'CACHED', hit.status, tail(u));
      return new Response(hit.buf, { status: hit.status, headers: hit.headers });
    }
    let r;
    try {
      r = await orig(...args);
    } catch (e) {
      const c = e && e.cause;
      const why = String((c && (c.code || c.message)) || e.message).slice(0, 100);
      seen.push('NETERR ' + why);
      if (debug) log(ts(), 'NETERR', why, tail(u));
      throw e;
    }
    seen.push(String(r.status));
    if (debug) log(ts(), 'HTTP', r.status, r.headers.get('content-length') || '-', tail(u));
    if (r.status !== 200 && r.status !== 404) throw new Error(`HTTP ${r.status}`);
    const buf = await r.arrayBuffer();
    const headers = [...r.headers.entries()].filter(([k]) => !['content-encoding', 'content-length', 'transfer-encoding'].includes(k.toLowerCase()));
    memo.set(u, { status: r.status, buf, headers });
    return new Response(buf, { status: r.status, headers });
  };
  return {
    resetSeen() { seen = []; },
    getSeen() { return seen; },
    memoSize() { return memo.size; },
  };
}
module.exports = { install };
