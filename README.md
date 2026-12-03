<p align="center">
  <img src="docs/banner.png" alt="UpSurv" width="720">
</p>

<p align="center">
  <b>Self-hosted uptime status page and API on Cloudflare Workers.</b><br>
  Cron-polled, D1-backed, themeable, embeddable, and open to any monitoring source.
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: GPL-3.0" src="https://img.shields.io/badge/license-GPL--3.0-blue"></a>
  <img alt="Runs on Cloudflare Workers" src="https://img.shields.io/badge/runs%20on-Cloudflare%20Workers-f38020">
  <img alt="Storage: D1" src="https://img.shields.io/badge/storage-D1-f38020">
  <img alt="No framework, no build step for the page" src="https://img.shields.io/badge/frontend-vanilla%20JS-informational">
</p>

<p align="center">
  <img src="docs/screenshots/dashboard-dark.png" alt="UpSurv dashboard, dark theme" width="49%">
  <img src="docs/screenshots/dashboard-light.png" alt="UpSurv dashboard, light theme" width="49%">
</p>

## Features

- **One Worker, no servers.** A cron trigger collects data every 5 minutes. A fetch handler serves the page and the JSON API from the same Worker.
- **Pluggable sources.** UptimeRobot, Uptime Kuma, or the built-in HTTP checker. Add your own with one small adapter file.
- **90-day uptime bars**, plus 1, 7, 30 and 90 day ratios per monitor.
- **Live detail view.** Current and average response time, last 60 heartbeats, 24 hour latency chart, incident reasons.
- **Search, filter, sort.** Filter by operational, down or paused. Switch the bar range between 30 and 90 days.
- **Light and dark themes**, following the system by default.
- **Embed mode.** Drop the page into an iframe and drive its theme from the host page.
- **Installable.** Web manifest, maskable icons, favicon set and social cards are included.
- **No tracking, no external requests** from the page.

## Screenshots

| Detail view | Filters and search |
| --- | --- |
| ![Detail view, light](docs/screenshots/detail-light.png) | ![Search and filters, dark](docs/screenshots/filters-dark.png) |

| Embed mode | Mobile |
| --- | --- |
| ![Embed mode, dark](docs/screenshots/embed-dark.png) | ![Mobile, dark](docs/screenshots/mobile-dark.png) |

The screenshots use generated sample data. Add `?demo` to the page URL to preview it without a backend.

## Tech stack

| Layer | Choice |
| --- | --- |
| Runtime | Cloudflare Workers (ES modules, cron triggers, fetch handler) |
| Storage | Cloudflare D1 (one key/value table, see `schema.sql`) |
| Frontend | A single static HTML file with vanilla JS and CSS, inlined into the Worker at build time |
| Sources | Adapters in `src/sources/` (UptimeRobot, Uptime Kuma, HTTP) |
| Tooling | Node 20+, Wrangler 4, `node:test`, GitHub Actions |
| Brand assets | Generated with Python and Pillow (`tools/make-icons.py`), optional |

## Quick start

```bash
git clone https://github.com/lakshanir8/upsurv.git
cd upsurv
npm install

# 1. database
npx wrangler d1 create upsurv          # paste the database_id into wrangler.toml
npm run db:init

# 2. choose a source in wrangler.toml [vars] (see Configuration), then
npx wrangler secret put UPTIMEROBOT_API_KEY   # only for SOURCE_TYPE=uptimerobot

# 3. deploy
npm run deploy
```

The Worker is published at `https://upsurv.<your-subdomain>.workers.dev/`. Change `name` in `wrangler.toml` to rename it.

Local development: `npm run dev` starts `wrangler dev` with scheduled-event testing. Run `npm test` for the test suite.

## Configuration

Set variables in `wrangler.toml` under `[vars]`. Set secrets with `wrangler secret put`.

| Name | Kind | Default | Used by | Description |
| --- | --- | --- | --- | --- |
| `SOURCE_TYPE` | var | `uptimerobot` | all | `uptimerobot`, `kuma` or `http` |
| `STATE_KEY` | var | `uptime:v1` | all | Row key inside the D1 table. Change it to run several trackers in one database |
| `UPTIMEROBOT_API_KEY` | secret | | `uptimerobot` | Read-only API key |
| `KUMA_BASE_URL` | var | | `kuma` | Base URL of your Uptime Kuma instance |
| `KUMA_STATUS_SLUG` | var | `default` | `kuma` | Slug of a public Kuma status page |
| `SITES_JSON` | var | | `http` | JSON array like `[{"name":"Example","url":"https://example.com"}]` |

## Sources

One source is active at a time. Each adapter returns the same normalized monitor shape, documented in `src/sources/uptimerobot.js`.

| Source | `SOURCE_TYPE` | Data | Status |
| --- | --- | --- | --- |
| UptimeRobot | `uptimerobot` | 1/7/30/90 day ratios, 90 day up/down events, 5 minute response times | Tested live against the real API |
| Uptime Kuma | `kuma` | Public status-page endpoints: heartbeats and 24h ratio. Longer history accumulates from stored beats | Endpoint shape checked against a public instance. Field mapping covered by mocked tests. Verify against your Kuma version |
| Built-in HTTP checks | `http` | The Worker fetches each site itself on every cron run. History builds from its own stored beats | Tested end to end |
| Cloudflare Analytics / Health Checks | none | Account and zone level metrics, not per-URL monitors | Not implemented. Fits a custom adapter against the Cloudflare API |

Behavior worth knowing:

- UptimeRobot rejects `custom_uptime_ranges` for some keys, so daily bars are rebuilt from up/down event logs over 90 UTC days.
- Duplicate monitor URLs collapse to one entry, preferring the plain http(s) monitor.
- Paused monitors show a status only. They get no bars or percentages.
- `kuma` and `http` build their 90 day bars from beats the tracker stores itself, so history starts at deploy time.

### Writing an adapter

1. Create `src/sources/<name>.js` exporting `collect(env, cfg)` that returns an array of monitors in the normalized shape.
2. Register it in `src/worker.js`.
3. Select it with `SOURCE_TYPE=<name>`.

## API

| Route | Description |
| --- | --- |
| `GET /api/uptime` | `{ updated, sites[] }`. Each site has `name, url, status, uptime{d1,d7,d30,d90}, history[90], events[], detail{heartbeats, series}, checked` |
| `GET /api/uptime?site=<host>` | One site with full detail |
| `GET /` or `/uptime` | The status page. `?demo` shows sample data, `?theme=dark\|light` forces a theme |
| `GET /assets/*`, `/favicon.ico` | Icons, manifest and social card |

The Worker has no built-in authentication. Keep the URL private or put it behind Cloudflare Access or your own gate.

## Embed mode

```html
<iframe id="status" src="https://upsurv.example.workers.dev/?embed&theme=dark"
        style="border:0;width:100%;height:640px"></iframe>
<script>
  // switch theme from the host page
  document.getElementById('status').contentWindow
    .postMessage({ type: 'theme', value: 'light' }, '*');
</script>
```

`?embed` hides the Theme button so the host page controls the look. `?theme=` sets the initial theme.

## Project layout

```
src/worker.js          entry point: picks the adapter, wires cron and fetch
src/config.js          env vars to runtime config
src/core.js            storage, 24h/30d/90d accumulation, API, page and asset serving
src/sources/*.js       source adapters
page/index.html        the status page
page/assets/           icons, manifest, social card (served by the Worker)
scripts/build.mjs      inlines the page and assets into src/page-html.js (generated)
test/                  node:test suite
tools/make-icons.py    regenerates the brand assets (needs Pillow)
docs/                  logo, banner, social preview, screenshots
schema.sql             D1 table
wrangler.toml          Worker config template
```

## Brand assets

Everything is generated by `python3 tools/make-icons.py` and committed, so you do not need Python to use the project.

- `page/assets/`: `favicon.ico`, `icon.svg`, `icon-16/32/48/96/192/512.png`, `apple-touch-icon.png`, `icon-maskable-192/512.png`, `og-card.png`, `manifest.webmanifest`
- `docs/`: `logo.svg`, `banner.png`, `social-preview.png` (1280x640, upload it under repository Settings, Social preview)

For link previews that need an absolute image URL, set the `og:image` tag in `page/index.html` to your deployed origin.

## Contributing

Issues and pull requests are welcome. Run `npm test` before you open a PR.

## License

GPL-3.0-only. Copyright (C) 2026 Lakshan. See [LICENSE](LICENSE).

## Changelog

- **1.2.0** Renamed to UpSurv. Brand assets, web manifest, embed and theme support, Node tooling, tests and CI.
- **1.1.0** Pluggable source adapters (UptimeRobot, Kuma, HTTP) and generic config.
- **1.0.0** Initial standalone extraction (UptimeRobot only).
