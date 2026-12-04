<div align="center">

<img src="docs/banner.png" alt="UpSurv" width="100%">

**Self-hosted uptime status page and API on Cloudflare Workers.**
Cron-polled, D1-backed, themeable, embeddable, open to any monitoring source.

[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-blue?style=flat-square)](LICENSE)
[![Cloudflare Workers](https://img.shields.io/badge/runs%20on-Workers-f38020?style=flat-square)](https://workers.cloudflare.com)
[![D1](https://img.shields.io/badge/storage-D1-f38020?style=flat-square)](https://developers.cloudflare.com/d1/)
[![CI](https://img.shields.io/github/actions/workflow/status/lakshanir8/UpSurv/ci.yml?branch=main&style=flat-square&label=tests)](https://github.com/lakshanir8/UpSurv/actions)

<img src="docs/media/upsurv-demo.gif" alt="UpSurv workflow: add a site, checks run, list view, per-site graphs, settings" width="100%">

<sub>Add a site, let the checks run, read the list, open the graphs. [Full-quality video (MP4)](docs/media/upsurv-demo.mp4)</sub>

</div>

## Features

| | |
| --- | --- |
| **One Worker** | A 5 minute cron collects data. One fetch handler serves the page and the JSON API. |
| **Pluggable sources** | UptimeRobot, Uptime Kuma, or built-in HTTP checks. Add your own in one file. |
| **90 day history** | Daily uptime bars plus 1, 7, 30 and 90 day ratios per monitor. |
| **Detail view** | Response time, last 60 heartbeats, 24 hour latency chart, incident reasons. |
| **Search, filter, sort** | Operational, down or paused. 30 or 90 day range. |
| **Make it yours** | Light, dark or system theme (icon toggle). Four blurred-gradient backgrounds (Ember, Aurora, Ocean, Dusk) with a blur strength slider. Animations on or off, and `prefers-reduced-motion` is respected by default. Choices persist. |
| **Settings** | Gear menu with defaults for time range, auto-refresh, density, sort, filter, time format and timezone. Reset, plus export and import as JSON. See [Settings](#settings). |
| **Embed mode** | Drop it in an iframe and drive its theme from the host page. |
| **Brand badge** | Every page carries the mandatory "Powered by UpSurv" badge (top left, light and dark aware), built into the base template. Standalone SVGs in `page/assets/upsurv-badge-*.svg`. |
| **Installable** | Web manifest, maskable icons, favicon set and social card included. |

## Settings

Open the gear icon in the header. Everything is stored in your browser (`localStorage`); there is no server-side settings page.

| Setting | Options | Default |
| --- | --- | --- |
| Background | Ember, Aurora, Ocean, Dusk (light and dark variants) | Ember |
| Blur strength | 0 to 120 | 70 |
| Animations | On, off | On (off if `prefers-reduced-motion`) |
| Time range | Auto, 7, 30, 90 days | Auto (30 on narrow screens, else 90) |
| Auto-refresh | Off, 30 seconds, 1 minute, 5 minutes | 1 minute |
| Density | Comfortable, compact | Comfortable |
| Sort by | Status, uptime, name, last checked | Status |
| Filter | All, operational, down, paused | All |
| Time format | Relative, absolute | Relative |
| Timezone | Device, UTC | Device |

Reset restores every default. Export downloads `upsurv-settings.json`; Import reads it back. URL overrides for demos: `?theme=`, `?bg=`, `?anim=`.

## Tech stack

| Layer | Choice |
| --- | --- |
| Runtime | Cloudflare Workers (ES modules, cron triggers) |
| Storage | Cloudflare D1, one key/value table (`schema.sql`) |
| Frontend | One static HTML file, vanilla JS and CSS, inlined into the Worker at build time |
| Sources | Adapters in `src/sources/` |
| Tooling | Node 20+, Wrangler 4, `node:test`, GitHub Actions |

## Quick start

```bash
git clone https://github.com/lakshanir8/UpSurv.git && cd UpSurv
npm install

npx wrangler d1 create upsurv     # paste the database_id into wrangler.toml
npm run db:init

# choose a source in wrangler.toml [vars] (see Configuration)
npx wrangler secret put UPTIMEROBOT_API_KEY   # only for SOURCE_TYPE=uptimerobot

npm run deploy
```

Your status page goes live at `https://upsurv.<your-subdomain>.workers.dev/`. Change `name` in `wrangler.toml` to rename it.

| Command | What it does |
| --- | --- |
| `npm run dev` | Local Worker with scheduled-event testing |
| `npm test` | Build, then run the test suite |
| `npm run deploy` | Build and deploy |
| `npm run icons` | Regenerate icons (Python and Pillow) |
| `npm run banner` | Regenerate banner and social preview (needs `puppeteer-core` and Chrome) |

## Configuration

Set variables under `[vars]` in `wrangler.toml`. Set secrets with `wrangler secret put`.

| Name | Kind | Default | Used by | Description |
| --- | --- | --- | --- | --- |
| `SOURCE_TYPE` | var | `uptimerobot` | all | `uptimerobot`, `kuma` or `http` |
| `STATE_KEY` | var | `uptime:v1` | all | Row key in D1. Change it to run several trackers in one database |
| `UPTIMEROBOT_API_KEY` | secret | | `uptimerobot` | Read-only API key |
| `KUMA_BASE_URL` | var | | `kuma` | Base URL of your Uptime Kuma |
| `KUMA_STATUS_SLUG` | var | `default` | `kuma` | Slug of a public Kuma status page |
| `SITES_JSON` | var | | `http` | `[{"name":"Example","url":"https://example.com"}]` |

## Sources

| Source | `SOURCE_TYPE` | Data | Status |
| --- | --- | --- | --- |
| UptimeRobot | `uptimerobot` | 1/7/30/90 day ratios, 90 day events, 5 minute response times | Tested live against the real API |
| Uptime Kuma | `kuma` | Public status-page heartbeats and 24h ratio. Longer history builds from stored beats | Endpoint shape checked on a public instance. Mapping covered by mocked tests. Verify against your Kuma version |
| HTTP checks | `http` | The Worker fetches each site every cron run | Tested end to end |

Paused monitors show a status only. Duplicate URLs collapse to one entry. `kuma` and `http` start building history at deploy time.

**Write your own:** create `src/sources/<name>.js` exporting `collect(env, cfg)` that returns monitors in the shape documented in `src/sources/uptimerobot.js`, register it in `src/worker.js`, set `SOURCE_TYPE=<name>`.

## API

| Route | Description |
| --- | --- |
| `GET /api/uptime` | `{ updated, sites[] }` with `name, url, status, uptime{d1,d7,d30,d90}, history[90], events[], detail, checked` |
| `GET /api/uptime?site=<host>` | One site with full detail |
| `GET /` | The status page. `?demo` sample data, `?theme=light\|dark\|system`, `?bg=ember\|aurora\|ocean\|dusk`, `?anim=on\|off` |

The Worker has no built-in authentication. Keep the URL private or put it behind Cloudflare Access.

### Embed

```html
<iframe id="status" src="https://upsurv.example.workers.dev/?embed&theme=dark"
        style="border:0;width:100%;height:640px"></iframe>
<script>
  document.getElementById('status').contentWindow
    .postMessage({ type: 'theme', value: 'light' }, '*');
</script>
```

`?embed` hides the header controls so the host page sets the look.

## Project layout

```
src/            worker, config, core, sources/
page/           status page and assets (icons, manifest, social card)
scripts/        build.mjs inlines the page into src/page-html.js (generated)
test/           node:test suite
tools/          icon and banner generators
docs/           banner, logo, social preview, demo media
schema.sql      D1 table
wrangler.toml   Worker config
```

Upload `docs/social-preview.png` in repository Settings, Social preview. For link previews, set an absolute `og:image` URL in `page/index.html` after you deploy.

<div align="center">

---

Released under the [GPL-3.0](LICENSE) license. Copyright (C) 2026 Lakshan.
Issues and pull requests welcome. Run `npm test` first.

</div>
