// Renders docs/banner.png (1280x400) and docs/social-preview.png (1280x640) from tools/banner.html.
// Needs puppeteer-core and a local Chrome: CHROME=/path/to/chrome node tools/render-banner.mjs
import puppeteer from 'puppeteer-core';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: 'new' });
for (const [file, h, cls] of [['banner.png', 400, 'short'], ['social-preview.png', 640, 'tall']]) {
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: h, deviceScaleFactor: 2 });
  await p.goto(pathToFileURL(join(root, 'tools', 'banner.html')).href + '?h=' + h);
  await p.evaluate((h, cls) => { document.documentElement.style.setProperty('--h', h + 'px'); document.body.className = cls; }, h, cls);
  await p.screenshot({ path: join(root, 'docs', file) });
  await p.close();
}
await b.close();
