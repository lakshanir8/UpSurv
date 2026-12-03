// Source adapter: built-in HTTP checks. No external monitor service needed -
// the worker itself fetches each site on every cron run (from Cloudflare's edge).
// Configure with the SITES_JSON var: [{"name":"Example","url":"https://example.com"}]
//
// LIMITS: only the current check is sampled each run, so uptime/history build up
// from the tracker's own stored beats over time (ratios stay null until enough
// history exists). Latency is measured from the edge location the cron runs in,
// which varies run to run.
export async function collect(env, cfg) {
  const nowSec = Math.floor(Date.now() / 1000);
  const checks = await Promise.all((cfg.http.sites || []).map(async s => {
    const t0 = Date.now();
    try {
      const r = await fetch(s.url, { redirect: 'follow', signal: AbortSignal.timeout(10000) });
      const ms = Date.now() - t0;
      const up = r.status >= 200 && r.status < 400;
      return { s, up, ms };
    } catch {
      return { s, up: false, ms: null };
    }
  }));
  return checks.map(({ s, up, ms }) => ({
    name: s.name || s.url, url: s.url, type: 'http',
    status: up ? 'up' : 'down',
    ratios: { d1: null, d7: null, d30: null, d90: null },
    events: [],
    beats: [[nowSec, up ? ms : null]],
  }));
}
