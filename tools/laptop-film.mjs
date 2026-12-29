// Films the laptop edition's catch test at its true speed:
//   node tools/build.mjs --laptop-catch && node tools/laptop-film.mjs [fish] [--boat=rowboat] [--fishsize=1] [--fps=15] [--size=960x540] [--until=9]
// Saves lab/output/laptop-film-<fish>.mp4.
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const flag = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const fish = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'catfish';
const [W, H] = flag('size', '960x540').split('x').map(Number), fps = Number(flag('fps', 15)), until = Number(flag('until', 9));
const dir = join(root, 'lab/output', `laptop-film-${process.pid}`);
mkdirSync(dir, { recursive: true });
const b = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: W, height: H } });
p.on('pageerror', (e) => console.log('PAGE ERROR', String(e)));
await p.addInitScript(() => { window.requestAnimationFrame = () => 0; });
await p.goto(pathToFileURL(resolve(flag('page', join(root, 'dist/laptop-catch.html')))).href);
await p.waitForFunction(() => window.__catch?.ready(), null, { timeout: 120000, polling: 200 });
await p.evaluate(([fish, boat, size]) => window.__catch.land({ fish, boat, size }), [fish, flag('boat', 'rowboat'), Number(flag('fishsize', 1))]);
await p.evaluate(() => { document.getElementById('bar').style.display = 'none'; document.getElementById('wait').classList.add('off'); });
let n = 0;
for (; n < until * fps; n++) {
  const on = await p.evaluate((fps) => { const c = window.__catch, k = Math.round(60 / fps); for (let i = 0; i < k; i++) if (!c.stage.done) c.frame(1 / 60); c.render(1 / fps); return !c.stage.done; }, fps);
  await p.screenshot({ path: join(dir, `${String(n).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 92, timeout: 120000 });
  if (!on) break;
}
await b.close();
const out = join(root, 'lab/output', `laptop-film-${fish}.mp4`);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(fps), '-i', join(dir, '%04d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart', out]);
rmSync(dir, { recursive: true });
console.log(n, 'pictures', out);
