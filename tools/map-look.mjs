// Photographs moving about a trip's water: the start, then after walking or steering each way, so the bigger map,
// the fish spread over it and the chart in the corner can be looked at without playing.
//
//   npm run build && node tools/map-look.mjs [beach|rowboat|sailboat|yacht] [laptop|phone]
//
// Saves lab/output/map-<spot>-<n>.jpg and prints where the angler and the fish are.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'lab/output');
mkdirSync(out, { recursive: true });
const spot = process.argv[2] ?? 'rowboat', screen = process.argv[3] ?? 'laptop';
const size = screen === 'phone' ? { width: 390, height: 844 } : { width: 1280, height: 720 };
const browser = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: size, deviceScaleFactor: 1 })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(pathToFileURL(join(root, 'dist/fishing-island.html')).href);
await page.waitForFunction(() => !!window.__game, null, { timeout: 120000 });
await page.waitForTimeout(1500);
await page.click(`#panelSheet.on [data-trip="${spot}"]`);
await page.waitForTimeout(3000);
let n = 0;
const shot = async (what) => {
  await page.waitForTimeout(1200);
  const file = join(out, `map-${spot}${screen === 'phone' ? '-phone' : ''}-${n++}.jpg`);
  await page.screenshot({ path: file, type: 'jpeg', quality: 80 });
  const st = await page.evaluate(() => {
    const g = window.__game, s = g.session;
    return { at: [Math.round(s.at.x), Math.round(s.at.y)], drawn: g.view().drawn, fish: s.swimmers.length, near: s.swimmers.filter((w) => Math.hypot(w.x - s.at.x, w.y - s.at.y) < 60).map((w) => `${w.fish.species}${Math.round(w.fish.oz / 16)}`).join(' ') };
  });
  console.log(what, JSON.stringify(st), file);
};
/** Runs the game on by `seconds` with these keys held. */
const run = async (seconds, codes = []) => {
  for (const c of codes) await page.evaluate((c) => dispatchEvent(new KeyboardEvent('keydown', { code: c, bubbles: true })), c);
  await page.evaluate((seconds) => { const g = window.__game; for (let t = 0; t < seconds; t += 0.05) g.frame(0.05); }, seconds);
  for (const c of codes) await page.evaluate((c) => dispatchEvent(new KeyboardEvent('keyup', { code: c, bubbles: true })), c);
};
await shot('start');
await run(5, ['ArrowRight']);
await shot('after 5 s to the right');
await run(6, ['ArrowRight', 'ArrowUp']);
await shot('after 6 s more, right and out');
await run(8, ['ArrowLeft']);
await shot('after 8 s to the left');
// a tap on the water: go there
await page.mouse.click(size.width * 0.3, size.height * 0.3);
await run(4);
await shot('after a tap up and to the left');
console.log(errors.length ? errors : 'no page errors');
await browser.close();
