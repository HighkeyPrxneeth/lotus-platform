// Screenshot LOTUS Mobile screens with the local preview renderer.
// Usage: node shoot.mjs shots.json   (run from lotus-platform/ so playwright resolves)
// shots.json: [{ "name": "main", "file": "Main.dc.html", "state": {}, "props": {}, "clicks": ["text=Work sign-in"], "wait": 0 }]
// Also writes sheet-<group>.png contact sheets for each "group".
// Each shot opens harness.html, which renders one design file with the given state and props; the
// "clicks" run in order: a number waits that many ms, "type:|<selector>|<text>" fills a field, and
// anything else is a Playwright selector to click.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extname, join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const out = join(here, 'shots');
const contentTypes = { '.html': 'text/html', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
// A tiny static file server for mobile/design, so the harness can fetch the design files.
const server = createServer(async (req, res) => {
  try {
    const path = join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!path.startsWith(root)) throw new Error('outside'); // never serve files outside mobile/design
    const body = await readFile(path);
    res.writeHead(200, { 'content-type': contentTypes[extname(path)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
}).listen(0, '127.0.0.1');
await new Promise((resolveListening) => server.once('listening', resolveListening));
const base = `http://127.0.0.1:${server.address().port}`;

const shots = JSON.parse(await readFile(process.argv[2], 'utf8'));
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' });
const page = await browser.newPage({ viewport: { width: 1300, height: 1000 }, deviceScaleFactor: 2 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const groups = {};
for (const shot of shots) {
  const query = new URLSearchParams({ file: shot.file, state: JSON.stringify(shot.state || {}), props: JSON.stringify(shot.props || {}) });
  await page.goto(`${base}/preview/harness.html?${query}`);
  await page.waitForFunction(() => window.__ready, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  for (const step of shot.clicks || []) {
    if (typeof step === 'number') { await page.waitForTimeout(step); continue; }
    // `type:|<selector>|<text>`: the part before the first | is skipped.
    if (step.startsWith('type:')) { const [, selector, text] = step.split('|'); await page.fill(selector.replace('type:', ''), text); continue; }
    await page.locator(step).first().click();
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(shot.wait ?? 450);
  const path = join(out, `${shot.name}.png`);
  await page.locator('#stage > *').first().screenshot({ path, animations: 'disabled' });
  (groups[shot.group || 'all'] ||= []).push({ path: `/preview/shots/${shot.name}.png`, label: shot.label || shot.name });
  console.log('shot', path);
}
// Contact sheets: each group's shots side by side in phone frames, at half their pixel size.
for (const [group, list] of Object.entries(groups)) {
  const html = `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@500;700&display=swap"><style>
  body{margin:0;background:#e9ebe8;font-family:Inter,sans-serif;padding:40px;display:inline-flex;gap:32px;align-items:flex-start}
  figure{margin:0;display:flex;flex-direction:column;gap:12px}
  img{height:auto;border-radius:44px;border:8px solid #15181b;box-shadow:0 24px 50px -18px rgba(16,24,40,.45);display:block;background:#fff}
  figcaption{font-weight:700;font-size:18px;color:#15181b;max-width:406px;padding-left:4px}</style></head><body>${list
    .map((item) => `<figure><img src="${item.path}" onload="this.style.width=(this.naturalWidth/2)+'px'"><figcaption>${item.label}</figcaption></figure>`)
    .join('')}</body></html>`;
  await writeFile(join(here, `sheet-${group}.html`), html);
  await page.goto(`${base}/preview/sheet-${group}.html`);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(300);
  await page.locator('body').screenshot({ path: join(out, `sheet-${group}.png`) });
  console.log('sheet', join(out, `sheet-${group}.png`));
}
if (errors.length) console.log('PAGE ERRORS', errors);
await browser.close();
server.close();
