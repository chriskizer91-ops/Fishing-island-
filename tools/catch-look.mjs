// Photographs the catch close-up (the landing seen through the angler's eyes) at six moments,
// without playing a whole fight: it puts a beaten fish on the line by hand and lets it be landed.
//
//   npm run build && node tools/catch-look.mjs [beach|rowboat|sailboat|yacht] [species] [width] [height]
//     [--at=2.5,5] only these moments (seconds)   [--page=file.html] another build   [--tag=-x] added to the picture names
//     [--size=pounds:class] a fish of that weight and size class (0 = Baby)
//
// Saves lab/output/catch-<spot>-0.jpg to -5.jpg (far out, coming in, alongside, the hand going down,
// lifted, held).
// `species` is the code name of a fish at that spot (see src/game/trips.ts); the first fish if not given.
// Compare against the owner's second video (docs/DECISIONS.md 31).
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'lab/output');
mkdirSync(out, { recursive: true });
const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const words = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const spot = words[0] ?? 'rowboat', want = words[1] ?? '';
const width = Number(words[2] ?? 1280), height = Number(words[3] ?? 800);
const pageFile = resolve(flag('page') ?? join(root, 'dist/fishing-island.html')), tag = flag('tag') ?? '';
const browser = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
// (a drawing program that does not compile says so on the console, and the thing it draws is simply missing)
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 1500)); });
await page.goto(pathToFileURL(pageFile).href);
await page.waitForFunction(() => !!window.__game, null, { timeout: 120000 });
await page.waitForTimeout(2000);
await page.evaluate((s) => window.__game.go(s), spot);
await page.waitForTimeout(4000);
const who = await page.evaluate(([want, cls]) => {
  const g = window.__game, s = g.session;
  const w = s.swimmers.find((x) => x.fish.species === want) ?? s.swimmers[0];
  // (the fish asked for may not be about today: one of the others is made into it)
  if (want && w.fish.species !== want) w.fish = { id: 'look:' + want, species: want, oz: 40 * 16, classIndex: 1 };
  if (cls) { w.fish.oz = cls[0] * 16; w.fish.classIndex = cls[1]; }
  s.aim = 0; s.land = { x: 0, y: 6 }; w.x = 0; w.y = 3; w.mode = 'hooked'; s.target = w; s.phase = 'fight'; s.reel = 1;
  s.fight = { ...g.fightWith(w.fish), oz: w.fish.oz, rod: g.save.rod, strength: 0.1, dist: 9, dist0: 30, maxDist: 80, tension: 0.2, stamina: 0, mood: 'rest', moodT: 60, side: 1, sideT: 60, time: 0, landable: true, result: '', bolted: 3, tough: 1, breath: 1, braced: false };
  g.frame(0.01); g.paintNow(); s.fight.dist = 1.2;
  for (let i = 0; i < 80 && !g.landing(); i++) g.frame(0.05);
  return `${w.fish.species} ${Math.round(w.fish.oz / 16)} lb, landing started: ${g.landing()}`;
}, [want, flag('size')?.split(':').map(Number)]);
console.log(who);
const moments = flag('at')?.split(',').map(Number) ?? [0.5, 1.5, 2.5, 3.2, 3.9, 5.0];
for (let i = 0; i < moments.length; i++) {
  await page.evaluate((to) => { const g = window.__game; let n = 0; while (g.landing() && g.landingTime() < to && n++ < 200) g.frame(0.04); }, moments[i]);
  await page.waitForTimeout(1500);
  const file = join(out, `catch-${spot}${tag}-${i}.jpg`);
  await page.screenshot({ path: file, type: 'jpeg', quality: 82, timeout: 150000 });
  console.log('saved', file);
}
console.log(errors.length ? errors : 'no page errors');
await browser.close();
