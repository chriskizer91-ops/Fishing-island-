// Films a landing (the close-up when a fish is caught) at its true speed, though the test browser draws slowly:
//   npm run build && node tools/catch-film.mjs [beach|rowboat|sailboat|yacht] [species] [pounds:class] [--page=file.html] [--fps=12] [--size=960x600]
// Saves lab/output/film-<spot>-<species>.mp4 (needs ffmpeg).
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), out = join(root, 'lab/output');
const flag = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const [spot = 'rowboat', want = 'dorado', size] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const fps = Number(flag('fps', 12)), [width, height] = flag('size', '960x600').split('x').map(Number);
const dir = join(out, `film-${process.pid}`);
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width, height } });
page.on('pageerror', (e) => console.log('PAGE ERROR', String(e)));
page.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 600)));
await page.goto(pathToFileURL(resolve(flag('page', join(root, 'dist/fishing-island.html')))).href);
await page.waitForFunction(() => window.__game?.ready(), null, { timeout: 120000 });
await page.click(`#panelSheet.on [data-trip="${spot}"]`, { timeout: 60000 });
await page.waitForTimeout(3500);
console.log(await page.evaluate(([want, cls]) => {
  // (from here on the film steps the game itself)
  window.requestAnimationFrame = () => 0;
  const g = window.__game, s = g.session, w = s.swimmers.find((x) => x.fish.species === want) ?? s.swimmers[0];
  if (cls) { w.fish.oz = cls[0] * 16; w.fish.classIndex = cls[1]; }
  s.aim = 0; s.land = { x: 0, y: 6 }; w.x = 0; w.y = 3; w.mode = 'hooked'; s.target = w; s.phase = 'fight'; s.reel = 1;
  s.fight = { ...g.fightWith(w.fish), oz: w.fish.oz, rod: g.save.rod, strength: 0.1, dist: 9, dist0: 30, maxDist: 80, tension: 0.2, stamina: 0, mood: 'rest', moodT: 60, side: 1, sideT: 60, time: 0, landable: true, result: '', bolted: 3, tough: 1, breath: 1, braced: false };
  g.frame(0.01); g.paintNow(); s.fight.dist = 1.2;
  for (let i = 0; i < 80 && !g.landing(); i++) g.frame(0.05);
  return `${w.fish.species} ${Math.round(w.fish.oz / 16)} lb, landing: ${g.landing()}`;
}, [want, size?.split(':').map(Number)]));
let n = 0;
while (n < 14 * fps && await page.evaluate((dt) => { const g = window.__game; if (!g.landing()) return false; g.frame(dt / 2); g.frame(dt / 2); return g.landing(); }, 1 / fps)) {
  await page.screenshot({ path: join(dir, `${String(n++).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 88, timeout: 120000 });
}
await browser.close();
const file = join(out, `film-${spot}-${want}.mp4`);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(dir, '%04d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', file]);
rmSync(dir, { recursive: true });
console.log(n, 'pictures', file);
