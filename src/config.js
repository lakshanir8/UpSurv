// Runtime config. Everything environment-specific comes from vars/secrets so the
// repo carries zero project information. Set values in wrangler.toml [vars] and
// `wrangler secret put`.
export function config(env) {
  let sites = [];
  if (env.SITES_JSON) {
    try { sites = JSON.parse(env.SITES_JSON); } catch { sites = []; }
  }
  return {
    // 'uptimerobot' | 'kuma' | 'http'  (see src/sources/)
    source: (env.SOURCE_TYPE || 'uptimerobot').toLowerCase(),
    // Storage: D1 kv table key holding the status document.
    stateKey: env.STATE_KEY || 'uptime:v1',
    uptimerobot: { apiKey: env.UPTIMEROBOT_API_KEY || '' },
    // Uptime Kuma: public status page of your instance.
    kuma: {
      baseUrl: (env.KUMA_BASE_URL || '').replace(/\/+$/, ''),
      slug: env.KUMA_STATUS_SLUG || 'default',
    },
    // Built-in HTTP checks (no external monitor needed):
    // SITES_JSON = [{"name":"Example","url":"https://example.com"}]
    http: { sites },
  };
}
