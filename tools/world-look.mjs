// Takes pictures of the world (water, sky, land) in the world lab (lab/world-lab.ts).
//
//   node tools/world-look.mjs [place ...] [view ...] [--hour=17.5] [--size=WxH] [--timing]
//   node tools/world-look.mjs                  the home island, three views
//   node tools/world-look.mjs all              every place
//   node tools/world-look.mjs lake channel     those places
//   node tools/world-look.mjs home back down   extra views of one place
//   node tools/world-look.mjs home --hour=18.5 at another time of day
//
// Views: game (the game camera), wide (higher and further back), low (near
// the water looking out); and, when asked for by name, back and down.
// Saves lab/output/world-<place>-<view>.png (with -h<hour> added when a time
// was given). --timing also prints how long a frame takes in this browser.
import * as esbuild from 'esbuild';
import { chromium } from 'playwright-core';
import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'lab/output');
mkdirSync(out, { recursive: true });
const args = process.argv.slice(2);
const flags = args.filter((a) => a.startsWith('--'));
const words = args.filter((a) => !a.startsWith('--'));
const hourFlag = flags.find((f) => f.startsWith('--hour='));
const hour = hourFlag ? Number(hourFlag.slice(7)) : undefined;
const sizeFlag = flags.find((f) => f.startsWith('--size='));
const [width, height] = sizeFlag ? sizeFlag.slice(7).split('x').map(Number) : [1280, 800];

const built = await esbuild.build({
  entryPoints: [join(root, 'lab/world-lab.ts')],
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  write: false,
  logLevel: 'warning',
});
const code = built.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const pagePath = join(out, 'world-lab.html');
writeFileSync(
  pagePath,
  `<!doctype html><html><head><meta charset="utf-8"><title>World lab</title>
<style>html,body{margin:0;height:100%;overflow:hidden;background:#000}canvas{display:block;width:100vw;height:100vh}</style></head><body><script>${code}</script></body></html>`,
);

const exe = ['/opt/pw-browsers/chromium', process.env.CHROMIUM_PATH].find((p) => p && existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = false;
const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })).newPage();
page.on('pageerror', (e) => {
  failed = true;
  console.log('PAGE ERROR', e.message);
});
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') console.log('console:', m.text());
});
await page.goto('file://' + pagePath);
await page.waitForFunction(() => window.__worldLab && window.__worldLab.ready, null, { timeout: 180000 });

const allPlaces = await page.evaluate(() => window.__worldLab.places);
const allViews = await page.evaluate(() => window.__worldLab.views);
const bad = words.filter((w) => w !== 'all' && !allPlaces.includes(w) && !allViews.includes(w));
if (bad.length) {
  console.log(`not a place or a view: ${bad.join(', ')}\n  places: ${allPlaces.join(', ')}, all\n  views: ${allViews.join(', ')}`);
  await browser.close();
  process.exit(1);
}
const places = words.includes('all') ? allPlaces : words.filter((w) => allPlaces.includes(w));
if (!places.length) places.push('home');
const views = words.filter((w) => allViews.includes(w));
if (!views.length) views.push('game', 'wide', 'low');

for (const place of places) {
  for (const view of views) {
    const r = await page.evaluate(([p, v, h]) => window.__worldLab.view(p, v, h ?? undefined), [place, view, hour ?? null]);
    if (r !== 'ok') {
      failed = true;
      console.log(place, view, '->', r);
      continue;
    }
    const file = `world-${place}-${view}${hour === undefined ? '' : `-h${hour}`}.png`;
    await page.screenshot({ path: join(out, file) });
    console.log('saved', `lab/output/${file}`);
    if (flags.includes('--timing') && view === 'game') {
      console.log('timing', place, JSON.stringify(await page.evaluate(() => window.__worldLab.timing(20))));
    }
  }
  if (flags.includes('--probe')) console.log('probe', place, JSON.stringify(await page.evaluate(() => window.__worldLab.probe())));
}
await browser.close();
process.exit(failed ? 1 : 0);
