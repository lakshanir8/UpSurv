import { test } from 'node:test';
import assert from 'node:assert/strict';
import { refresh, handleFetch } from '../src/core.js';
import { config } from '../src/config.js';
import { collect as httpCollect } from '../src/sources/http.js';
import { collect as kuma } from '../src/sources/kuma.js';
import { collect as ur } from '../src/sources/uptimerobot.js';

const store = new Map();
const env = {
  DB: { prepare: () => ({ bind: (...a) => ({
    first: async () => (store.has(a[0]) ? { value: store.get(a[0]) } : null),
    run: async () => { store.set(a[0], a[1]); return {}; },
  }) }) },
  SOURCE_TYPE: 'http',
  SITES_JSON: JSON.stringify([
    { name: 'Alpha', url: 'https://alpha.example.com' },
    { name: 'Beta', url: 'https://beta.example.com' },
  ]),
};
const realFetch = global.fetch;
const cfg = config(env);

test('http source: refresh, API, detail, page, assets, 404', async () => {
  global.fetch = async (url) => ({ status: String(url).includes('beta') ? 500 : 200 });
  await refresh(env, cfg, httpCollect);
  await refresh(env, cfg, httpCollect);
  const res = await handleFetch(new Request('https://x/api/uptime'), env, cfg, httpCollect);
  const j = await res.json();
  assert.equal(res.status, 200);
  assert.equal(j.sites.length, 2);
  assert.ok(j.sites.every((s) => !('store' in s)));
  const one = await (await handleFetch(new Request('https://x/api/uptime?site=alpha.example.com'), env, cfg, httpCollect)).json();
  assert.ok(one.site.detail.heartbeats.length > 0);
  const page = await handleFetch(new Request('https://x/'), env, cfg, httpCollect);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  const icon = await handleFetch(new Request('https://x/assets/icon-192.png'), env, cfg, httpCollect);
  assert.equal(icon.headers.get('content-type'), 'image/png');
  const fav = await handleFetch(new Request('https://x/favicon.ico'), env, cfg, httpCollect);
  assert.equal(fav.status, 200);
  const man = await handleFetch(new Request('https://x/assets/manifest.webmanifest'), env, cfg, httpCollect);
  assert.equal((await man.json()).name, 'UpSurv');
  const nf = await handleFetch(new Request('https://x/nope'), env, cfg, httpCollect);
  assert.equal(nf.status, 404);
  global.fetch = realFetch;
});

test('uptimerobot and kuma adapters map mocked responses', async () => {
  global.fetch = async (url) => {
    const u = String(url);
    if (u.includes('uptimerobot')) return { ok: true, json: async () => ({ stat: 'ok', pagination: { total: 1 }, monitors: [{ friendly_name: 'A', url: 'https://a.example.com', type: 1, status: 2, create_datetime: 1700000000, custom_uptime_ratio: '100-99.5-99-98', logs: [{ type: 1, datetime: 1700000100, duration: 60, reason: { detail: 'timeout' } }], response_times: [{ datetime: 1700000000, value: 123 }] }] }) };
    if (u.includes('heartbeat')) return { json: async () => ({ heartbeatList: { 5: [{ status: 1, time: '2026-12-03 10:00:00.000', ping: 42 }] }, uptimeList: { '24_5': 0.995 } }) };
    return { json: async () => ({ publicGroupList: [{ name: 'g', monitorList: [{ id: 5, name: 'K', url: 'https://k.example.com' }] }] }) };
  };
  const k = await kuma({ KUMA_BASE_URL: 'https://kuma.example.com', KUMA_STATUS_SLUG: 'default' }, config({ KUMA_BASE_URL: 'https://kuma.example.com' }));
  assert.equal(k[0].name, 'K');
  const u = await ur({ UPTIMEROBOT_API_KEY: 'x' }, config({ UPTIMEROBOT_API_KEY: 'x' }));
  assert.equal(u[0].name, 'A');
  assert.equal(u[0].events.length, 1);
  global.fetch = realFetch;
});
