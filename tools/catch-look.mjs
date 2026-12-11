// Photographs the catch close-up (the landing seen through the angler's eyes) at six moments,
// without playing a whole fight: it puts a beaten fish on the line by hand and lets it be landed.
//
//   npm run build && node tools/catch-look.mjs [beach|rowboat|sailboat|yacht] [species] [width] [height]
//
// Saves lab/output/catch-<spot>-0.jpg to -5.jpg (far out, coming in, alongside, the hand going down,
// lifted, held).
// `species` is the code name of a fish at that spot (see src/game/trips.ts); the first fish if not given.
// Compare against the owner's second video (docs/DECISIONS.md 31).
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'lab/output');
mkdirSync(out, { recursive: true });
const spot = process.argv[2] ?? 'rowboat', want = process.argv[3] ?? '';
const width = Number(process.argv[4] ?? 1280), height = Number(process.argv[5] ?? 800);
const browser = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(pathToFileURL(join(root, 'dist/fishing-island.html')).href);
await page.waitForFunction(() => !!window.__game, null, { timeout: 120000 });
await page.waitForTimeout(2000);
await page.click(`#panelSheet.on [data-trip="${spot}"]`);
await page.waitForTimeout(4000);
// (the hand that lifts the fish is shaped a little at a time after the game starts)
await page.waitForFunction(() => window.__game.handReady?.() ?? true, null, { timeout: 120000 });
const who = await page.evaluate((want) => {
  const g = window.__game, s = g.session;
  const w = s.swimmers.find((x) => x.fish.species === want) ?? s.swimmers[0];
  s.aim = 0; s.land = { x: 0, y: 6 }; w.x = 0; w.y = 3; w.mode = 'hooked'; s.target = w; s.phase = 'fight'; s.reel = 1;
  s.fight = { oz: w.fish.oz, rod: g.save.rod, strength: 0.1, dist: 1.2, dist0: 30, maxDist: 80, tension: 0.2, stamina: 0, mood: 'rest', moodT: 60, side: 1, sideT: 60, time: 0, landable: true, result: '', bolted: 3 };
  for (let i = 0; i < 80 && !g.landing(); i++) g.frame(0.05);
  return `${w.fish.species} ${Math.round(w.fish.oz / 16)} lb, landing started: ${g.landing()}`;
}, want);
console.log(who);
const moments = (process.env.MOMENTS ?? '1.5,2.8,3.3,3.6,3.9,4.5,5.2,6.0').split(',').map(Number);
for (let i = 0; i < moments.length; i++) {
  await page.evaluate((to) => { const g = window.__game; let n = 0; while (g.landing() && g.landingTime() < to && n++ < 200) g.frame(0.04); }, moments[i]);
  await page.waitForTimeout(1500);
  const file = join(out, `catch-${spot}-${i}.jpg`);
  const t0 = Date.now();
  await page.screenshot({ path: file, type: 'jpeg', quality: 82, timeout: 180000 });
  if (Date.now() - t0 > 5000) console.log('(slow picture:', Date.now() - t0, 'ms)');
  console.log('saved', file);
}
console.log(errors.length ? errors : 'no page errors');
await browser.close();
