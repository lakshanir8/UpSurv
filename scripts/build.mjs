// Embeds page/index.html and page/assets/* into src/page-html.js (generated, gitignored).
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const types = { '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const page = readFileSync(join(root, 'page', 'index.html'), 'utf8');
const assets = {};
for (const f of readdirSync(join(root, 'page', 'assets')).sort()) {
  assets['/assets/' + f] = {
    type: types[extname(f)] || 'application/octet-stream',
    b64: readFileSync(join(root, 'page', 'assets', f)).toString('base64'),
  };
}
writeFileSync(
  join(root, 'src', 'page-html.js'),
  `export const PAGE_HTML = ${JSON.stringify(page)};\nexport const ASSETS = ${JSON.stringify(assets)};\n`,
);
console.log(`built page-html.js (${page.length} chars, ${Object.keys(assets).length} assets)`);
