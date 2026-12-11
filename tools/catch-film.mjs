// Films the catch close-up (the landing seen through the angler's eyes) as a short video, at an even 25 frames a
// second whatever the speed of the test browser: it puts a beaten fish on the line by hand, stops the game's own
// clock and steps it one frame at a time, photographing each.
//
//   npm run build && node tools/catch-film.mjs [beach|rowboat|sailboat|yacht] [species] [width] [height]
//
// Saves lab/output/catch-<spot>.mp4 (needs ffmpeg) and a sheet of every tenth frame, catch-<spot>-sheet.jpg.
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'lab/output');
const spot = process.argv[2] ?? 'rowboat', want = process.argv[3] ?? '';
const width = Number(process.argv[4] ?? 960), height = Number(process.argv[5] ?? 600);
const FPS = 25;
const frames = join(out, `film-${spot}`);
rmSync(frames, { recursive: true, force: true });
mkdirSync(frames, { recursive: true });
const browser = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(pathToFileURL(join(root, 'dist/fishing-island.html')).href);
await page.waitForFunction(() => !!window.__game, null, { timeout: 120000 });
await page.waitForTimeout(2000);
await page.click(`#panelSheet.on [data-trip="${spot}"]`);
await page.waitForTimeout(4000);
await page.waitForFunction(() => window.__game.handReady?.() ?? true, null, { timeout: 120000 });
const who = await page.evaluate((want) => {
  const g = window.__game, s = g.session;
  g.drive(true);
  const w = s.swimmers.find((x) => x.fish.species === want) ?? s.swimmers[0];
  s.aim = 0; s.land = { x: 0, y: 6 }; w.x = 0; w.y = 3; w.mode = 'hooked'; s.target = w; s.phase = 'fight'; s.reel = 1;
  s.fight = { oz: w.fish.oz, rod: g.save.rod, strength: 0.1, dist: 1.2, dist0: 30, maxDist: 80, tension: 0.2, stamina: 0, mood: 'rest', moodT: 60, side: 1, sideT: 60, time: 0, landable: true, result: '', bolted: 3 };
  for (let i = 0; i < 80 && !g.landing(); i++) g.frame(0.05);
  return `${w.fish.species} ${Math.round(w.fish.oz / 16)} lb`;
}, want);
console.log('filming', who);
// (the close-up model is painted a little at a time: give it a moment of real time before the first frame)
await page.evaluate(() => new Promise((r) => setTimeout(r, 3000)));
let n = 0;
for (;;) {
  const going = await page.evaluate((dt) => { const g = window.__game; g.frame(dt); return g.landing(); }, 1 / FPS);
  await page.screenshot({ path: join(frames, `f${String(n).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 85 });
  n++;
  if (!going || n > 12 * FPS) break;
}
await browser.close();
const mp4 = join(out, `catch-${spot}.mp4`);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', join(frames, 'f%04d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', mp4]);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(frames, 'f%04d.jpg'), '-vf', `select=not(mod(n\\,10)),scale=320:-1,tile=6x${Math.ceil(n / 60)}`, '-frames:v', '1', join(out, `catch-${spot}-sheet.jpg`)]);
console.log(`saved ${mp4} (${n} frames, ${(n / FPS).toFixed(1)} s) and catch-${spot}-sheet.jpg`);
console.log(errors.length ? errors : 'no page errors');
