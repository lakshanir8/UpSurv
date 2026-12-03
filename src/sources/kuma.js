// Source adapter: Uptime Kuma (self-hosted) via its PUBLIC STATUS PAGE endpoints.
// No API key needed when the status page is public:
//   GET {base}/api/status-page/{slug}            -> { publicGroupList: [{ monitorList: [...] }] }
//   GET {base}/api/status-page/heartbeat/{slug}  -> { heartbeatList: {monitorId: [{status,time,ping}...]},
//                                                     uptimeList: {"24_<id>": 0.99, ...} }
// Heartbeat status codes: 0=down, 1=up, 2=pending, 3=maintenance.
//
// LIMITS: heartbeat retention is whatever your Kuma instance keeps (heartbeat list
// covers recent history only), and only a 24h uptime ratio is exposed. Ratios d7/d30/d90
// come from the tracker's own stored history once it has run long enough; the worker
// accumulates history from the heartbeats it sees.
// Verified against Kuma v1.x public status-page JSON shape; re-check if your version differs.
export async function collect(env, cfg) {
  const base = cfg.kuma.baseUrl;
  if (!base) throw new Error('KUMA_BASE_URL var is not set');
  const slug = cfg.kuma.slug;
  const [sp, hb] = await Promise.all([
    fetch(`${base}/api/status-page/${slug}`).then(r => r.json()),
    fetch(`${base}/api/status-page/heartbeat/${slug}`).then(r => r.json()),
  ]);
  const hbl = hb.heartbeatList || {};
  const upl = hb.uptimeList || {};
  const out = [];
  for (const g of (sp.publicGroupList || [])) {
    for (const m of (g.monitorList || [])) {
      const beats = (hbl[m.id] || []).map(h => [
        Math.floor(new Date(h.time).getTime() / 1000),
        h.status === 1 ? (h.ping || 0) : null,
      ]);
      const last = (hbl[m.id] || []).slice(-1)[0];
      out.push({
        key: String(m.id),
        name: m.name, url: m.url || base, type: 'kuma',
        status: !last ? 'up' : last.status === 0 ? 'down' : last.status === 3 ? 'paused' : 'up',
        ratios: { d1: upl[`24_${m.id}`] != null ? +(upl[`24_${m.id}`] * 100).toFixed(4) : null,
                  d7: null, d30: null, d90: null },
        events: [],
        beats,
      });
    }
  }
  return out;
}
