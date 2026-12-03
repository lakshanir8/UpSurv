// Entry point. Selects the configured source adapter and wires it to the core.
// Add a new source: write src/sources/<name>.js exporting collect(env, cfg),
// register it here, and set SOURCE_TYPE=<name> in wrangler.toml [vars].
import { config } from './config.js';
import { refresh, handleFetch } from './core.js';
import { collect as uptimerobot } from './sources/uptimerobot.js';
import { collect as kuma } from './sources/kuma.js';
import { collect as http } from './sources/http.js';

const SOURCES = { uptimerobot, kuma, http };

function resolve(env) {
  const cfg = config(env);
  const collect = SOURCES[cfg.source];
  if (!collect) throw new Error('unknown SOURCE_TYPE: ' + cfg.source);
  return { cfg, collect };
}

export default {
  async scheduled(_e, env, ctx) {
    const { cfg, collect } = resolve(env);
    ctx.waitUntil(refresh(env, cfg, collect));
  },
  async fetch(req, env) {
    const { cfg, collect } = resolve(env);
    return handleFetch(req, env, cfg, collect);
  },
};
