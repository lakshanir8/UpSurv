// Core: storage, history accumulation, and HTTP serving. Source-agnostic -
// adapters (src/sources/*.js) return the normalized shape documented there and
// this module handles everything else. Add a new monitoring tool by writing one
// adapter file and registering it in src/worker.js.
import { PAGE_HTML, ASSETS } from './page-html.js';

const DAY = 86400000;

export function normUrl(u) {
  try {
    const x = new URL(/^https?:\/\//i.test(u) ? u : 'https://' + u);
    return x.hostname.replace(/^www\./, '').toLowerCase() + x.pathname.replace(/\/+$/, '');
  } catch { return String(u || '').toLowerCase(); }
}

function d1(env) {
  return env.DB || env.UPTIME_D1;
}

export async function readDoc(env, cfg) {
  const row = await d1(env).prepare('SELECT value FROM kv WHERE key = ?').bind(cfg.stateKey).first();
  return row ? JSON.parse(row.value) : null;
}

// Per-day uptime %, oldest first, 90 UTC days, from down-event intervals.
function historyFromEvents(events, status, createdMs, now) {
  const downs = [];
  for (const e of events) {
    if (e.type !== 1) continue; // 1 = down
    downs.push([e.t * 1000, (e.t + (e.duration || 0)) * 1000]);
  }
  if ((status === 'down' || status === 'seems_down') && downs.length) {
    const last = downs.reduce((a, b) => (b[0] > a[0] ? b : a));
    if (last[1] < now) last[1] = now;
  }
  const day0 = Math.floor(now / DAY) * DAY;
  const out = [];
  for (let i = 89; i >= 0; i--) {
    const ds = day0 - i * DAY, de = ds + DAY;
    if (createdMs && de < createdMs) { out.push(null); continue; }
    let downMs = 0;
    for (const [s, e] of downs) {
      const o = Math.min(de, e) - Math.max(ds, s);
      if (o > 0) downMs += o;
    }
    out.push(Math.round((1 - Math.min(downMs, de - ds) / DAY) * 10000) / 100);
  }
  return out;
}

function downIntervals(events, status, now) {
  const iv = [];
  for (const e of events) {
    if (e.type !== 1) continue;
    iv.push([e.t, e.t + (e.duration || 0)]);
  }
  if ((status === 'down' || status === 'seems_down') && iv.length) {
    const last = iv.reduce((a, b) => (b[0] > a[0] ? b : a));
    const nowS = Math.floor(now / 1000);
    if (last[1] < nowS) last[1] = nowS;
  }
  return iv;
}

export async function refresh(env, cfg, collect) {
  const now = Date.now();
  const prev = await readDoc(env, cfg);
  const prevByKey = {};
  if (prev) for (const s of prev.sites) prevByKey[s.key] = s;
  const monitors = await collect(env, cfg);
  // Duplicate keys (e.g. a leftover keyword test on the same host) collapse to
  // one entry: prefer the plain http(s) monitor (type 1) when present.
  const seen = new Map();
  for (const m of monitors) {
    const k = m.key ? normUrl(m.url + '#' + m.key) : normUrl(m.url);
    if (!seen.has(k) || (seen.get(k).m.type !== 1 && m.type === 1)) seen.set(k, { m, key: k });
  }
  const sites = [...seen.values()].map(({ m, key }) => {
    const status = m.status;
    // Paused sites: no bars, no percentages - status only (e.g. intentionally
    // gated sites whose 403s are not downtime).
    const paused = status === 'paused';
    const old = prevByKey[key] || {};
    const hasEvents = (m.events || []).length > 0;
    const iv = downIntervals(m.events || [], status, now);
    const isDownAt = t => iv.some(([s, e]) => t >= s && t < e);
    // Heartbeat accumulation: raw beats for the last 24h, rolled into hourly
    // averages kept for 30 days. Down flags come from event intervals when the
    // source provides them, otherwise from failed (null-ms) beats.
    const beatMap = new Map();
    if (old.store) for (const b of old.store.beats) beatMap.set(b[0], b[1]);
    for (const [t, ms] of (m.beats || [])) beatMap.set(t, ms);
    const cutoff24 = Math.floor((now - DAY) / 1000);
    const cutoff30 = Math.floor((now - 30 * DAY) / 1000);
    const hourly = new Map();
    if (old.store) for (const h of old.store.hourly) hourly.set(h[0], [h[1], h[2]]); // [sum, count]
    const beats = [];
    for (const [t, ms] of [...beatMap.entries()].sort((a, b) => a[0] - b[0])) {
      if (t >= cutoff24) beats.push([t, ms]);
      else if (t >= cutoff30 && ms != null) {
        const hb = t - (t % 3600);
        const cur = hourly.get(hb);
        hourly.set(hb, cur ? [cur[0] + ms, cur[1] + 1] : [ms, 1]);
      }
    }
    const hourlyArr = [...hourly.entries()].filter(([t]) => t >= cutoff30).sort((a, b) => a[0] - b[0])
      .map(([t, [sum, n]]) => [t, sum, n]);
    const store = { beats, hourly: hourlyArr };
    const downAt = t => (hasEvents ? isDownAt(t) : false);
    const detail = paused ? null : {
      heartbeats: beats.slice(-60).map(([t, ms]) => {
        const dn = ms == null || downAt(t);
        return { t: t * 1000, up: !dn, ping: dn ? null : ms };
      }),
      series: hourlyArr.map(([t, sum, n]) => [t, Math.round(sum / n)]).concat(beats.filter(b => b[1] != null))
        .sort((a, b) => a[0] - b[0]).map(([t, ms]) => ({ t: t * 1000, ping: ms }))
    };
    // History: from event intervals when the source provides them; otherwise
    // keep stored history and derive today's bucket from accumulated beats.
    let history;
    if (paused) history = [];
    else if (hasEvents) history = historyFromEvents(m.events, status, m.createdMs, now);
    else {
      history = (old.history && old.history.length === 90) ? old.history.slice() : new Array(90).fill(null);
      const day0 = Math.floor(now / DAY) * DAY;
      const today = beats.filter(([t]) => t * 1000 >= day0);
      if (today.length) {
        const up = today.filter(([t, ms]) => !(ms == null || downAt(t))).length;
        history[89] = Math.round((up / today.length) * 10000) / 100;
      }
    }
    const events = (m.events || []).slice(0, 20).map(e => ({
      type: e.type, t: e.t, duration: e.duration || 0, reason: e.reason ? String(e.reason) : null,
    }));
    return {
      key, name: m.name, url: m.url, status,
      uptime: paused ? { d1: null, d7: null, d30: null, d90: null } : {
        d1: m.ratios.d1, d7: m.ratios.d7, d30: m.ratios.d30, d90: m.ratios.d90,
      },
      detail, store, events,
      history, checked: new Date(now).toISOString()
    };
  });
  const doc = { checkedAt: new Date(now).toISOString(), writtenAt: now, sites };
  // D1 free tier absorbs a 5-minute write easily; freshness beats write-count here.
  await d1(env).prepare('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .bind(cfg.stateKey, JSON.stringify(doc)).run();
  return doc;
}

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };

export async function handleFetch(req, env, cfg, collect) {
  const url = new URL(req.url);
  if (url.pathname === '/api/uptime') {
    let doc = await readDoc(env, cfg);
    if (!doc) {
      try { doc = await refresh(env, cfg, collect); } catch (e) { doc = null; }
    }
    if (!doc) doc = { checkedAt: null, sites: [] };
    const siteKey = url.searchParams.get('site');
    if (siteKey) {
      const s = doc.sites.find(x => x.key === siteKey);
      if (!s) return new Response(JSON.stringify({ error: 'unknown site' }), { status: 404, headers: JSON_HEADERS });
      const { key, store, ...detail } = s;
      return new Response(JSON.stringify({ updated: doc.checkedAt, site: detail }), { headers: JSON_HEADERS });
    }
    // List view carries each site's detail inline (the page reads site.detail
    // from the single /api/uptime response); only the internal store is stripped.
    const out = doc.sites.map(s => { const { key, store, ...rest } = s; return rest; });
    return new Response(JSON.stringify({ updated: doc.checkedAt, sites: out }), { headers: JSON_HEADERS });
  }
  if (url.pathname === '/' || url.pathname === '/uptime' || url.pathname === '/uptime/') {
    return new Response(PAGE_HTML, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  }
  const asset = ASSETS[url.pathname === '/favicon.ico' ? '/assets/favicon.ico' : url.pathname];
  if (asset) {
    const bytes = Uint8Array.from(atob(asset.b64), c => c.charCodeAt(0));
    return new Response(bytes, { headers: { 'content-type': asset.type, 'cache-control': 'public, max-age=86400' } });
  }
  return new Response('not found', { status: 404 });
}
