// Source adapter: UptimeRobot (read-only API key).
// https://uptimerobot.com/api/ — getMonitors with custom_uptime_ratios,
// logs (down/up events with durations + reasons) and response_times.
//
// Normalized monitor shape returned by every adapter:
// {
//   name, url, type,                    // display
//   key?,                               // stable id override (defaults to normalized url)
//   status: 'up'|'seems_down'|'down'|'paused'|'pending',
//   createdMs?,                         // monitor creation, ms epoch
//   ratios: {d1,d7,d30,d90},            // uptime %, null when unknown
//   events: [{type, t, duration, reason}],        // t in SECONDS; 1=down 2=up (UptimeRobot log types)
//   beats: [[tSec, msOrNull]],          // raw response-time samples; null ms = failed check
// }
export async function collect(env, cfg) {
  const key = cfg.uptimerobot.apiKey;
  if (!key) throw new Error('UPTIMEROBOT_API_KEY secret is not set');
  const out = [];
  const DAY = 86400;
  const now = Math.floor(Date.now() / 1000);
  for (let offset = 0; offset < 200; offset += 50) {
    const body = new URLSearchParams({
      api_key: key, format: 'json', limit: '50', offset: String(offset),
      custom_uptime_ratios: '1-7-30-90',
      logs: '1', logs_limit: '100', log_types: '1-2',
      logs_start_date: String(now - 90 * DAY),
      response_times: '1', response_times_limit: '500',
      response_times_start_date: String(now - DAY),
    });
    const r = await fetch('https://api.uptimerobot.com/v2/getMonitors', { method: 'POST', body });
    if (!r.ok) throw new Error('uptimerobot http ' + r.status);
    const j = await r.json();
    if (j.stat !== 'ok') throw new Error('UptimeRobot API error: ' + (j.error && j.error.type));
    out.push(...j.monitors);
    if (out.length >= j.pagination.total) break;
  }
  const S = { 0: 'paused', 1: 'pending', 2: 'up', 8: 'seems_down', 9: 'down' };
  return out.map(m => {
    const r = (m.custom_uptime_ratio || '').split('-').map(v => { const n = Number(v); return isNaN(n) ? null : n; });
    return {
      name: m.friendly_name, url: m.url, type: m.type,
      status: S[m.status] || 'unknown',
      createdMs: (m.create_datetime || 0) * 1000,
      ratios: { d1: r[0], d7: r[1], d30: r[2], d90: r[3] },
      events: (m.logs || []).filter(l => l.type === 1 || l.type === 2).map(l => ({
        type: l.type, t: l.datetime, duration: l.duration || 0,
        reason: l.reason && l.reason.detail || '',
      })),
      beats: (m.response_times || []).map(rt => [rt.datetime, rt.value]),
    };
  });
}
