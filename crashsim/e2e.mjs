// Browser-Test: lädt das Spiel, spielt Szenarien und macht Screenshots.
// three.js wird aus node_modules bedient, damit kein CDN nötig ist.
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const outDir = process.argv[2] || here;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.hdr': 'application/octet-stream' };

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.route('**/*', async (route) => {
  const url = new URL(route.request().url());
  let file;
  const cdn = url.pathname.match(/three@[^/]+\/(.*)$/);
  if (cdn) file = path.join(root, 'node_modules/three', cdn[1]);
  else if (url.hostname === 'game.local') file = path.join(here, url.pathname === '/' ? 'index.html' : url.pathname);
  else return route.abort();
  try { await route.fulfill({ body: await readFile(file), contentType: types[path.extname(file)] || 'application/octet-stream' }); }
  catch { await route.fulfill({ status: 404, body: 'not found' }); }
});
await page.goto('http://game.local/');
await page.waitForLoadState('networkidle');
try { await page.waitForFunction(() => window.__game?.player, null, { timeout: 60000 }); }
catch (e) { console.log('Start fehlgeschlagen', errors); await browser.close(); process.exit(1); }
page.setDefaultTimeout(180000);
await page.evaluate(() => document.getElementById('go').click());
await page.evaluate(() => __game.simulate(5, { up: true }));
await page.waitForTimeout(6000);
const drive = await page.evaluate(() => ({ speed: __game.player.basis.speed * 3.6, dmg: __game.player.damage() }));
await page.screenshot({ path: path.join(outDir, 'shot-drive.png') });
await page.keyboard.press('Digit2');
await page.evaluate(() => __game.simulate(4));
await page.waitForTimeout(6000);
const crash = await page.evaluate(() => ({ dmg: __game.player.damage(), finite: __game.player.x.every(Number.isFinite) }));
await page.waitForTimeout(500);
await page.evaluate(() => __game.setCam(0, 1.9));
await page.waitForTimeout(8000);
await page.screenshot({ path: path.join(outDir, 'shot-crash.png') });
console.log(JSON.stringify({ drive, crash, errors }, null, 1));
await browser.close();
process.exit(errors.length || !crash.finite ? 1 : 0);
