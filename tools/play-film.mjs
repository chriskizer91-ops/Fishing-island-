// Films a whole catch at its true speed, from the cast to the fish in hand, played by a careful scripted player:
//   npm run build && node tools/play-film.mjs beach|rowboat|sailboat|yacht [species] [--page=file.html] [--fps=12] [--size=960x540] [--longest=60]
// Saves lab/output/play-<spot>.mp4. It casts beside the nearest fish of that species (or the nearest of any).
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const flag = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const [spot = 'beach', want = ''] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const [W, H] = flag('size', '960x540').split('x').map(Number), fps = Number(flag('fps', 12)), longest = Number(flag('longest', 60));
const dir = join(root, 'lab/output', `play-${process.pid}`);
mkdirSync(dir, { recursive: true });
const b = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: W, height: H } });
p.on('pageerror', (e) => console.log('PAGE ERROR', String(e)));
await p.goto(pathToFileURL(resolve(flag('page', join(root, 'dist/fishing-island.html')))).href);
await p.waitForFunction(() => window.__game?.ready(), null, { timeout: 120000 });
await p.evaluate((s) => document.querySelector(`[data-trip="${s}"]`).click(), spot);
await p.waitForFunction(() => window.__game.swimmers.views.size >= 5, null, { timeout: 60000 });
await p.waitForTimeout(6000);
await p.evaluate(() => { window.requestAnimationFrame = () => 0; });
let n = 0, said = '', missed = 0;
const { readdirSync } = await import('node:fs');
for (; n < longest * fps; n++) {
  if (n === 0) for (const f of readdirSync(dir)) rmSync(join(dir, f)); // (pictures of a try that failed)
  const phase = await p.evaluate(([dt, want, n]) => {
    const g = window.__game, s = g.session, key = (type, code) => dispatchEvent(new KeyboardEvent(type, { code, key: code === 'Space' ? ' ' : code, bubbles: true }));
    const step = () => { for (let i = 0; i < 2; i++) g.frame(dt / 2); };
    if (s.phase === 'aim' && !g.landing() && n > 8) {
      // aim at a fish, a little to one side of it, and hold until the power is right
      const fish = s.swimmers.filter((w) => w.mode === 'wander' && (!want || w.fish.species === want));
      for (const w of fish) g.tempt(w.fish);
      const f = (fish.length ? fish : s.swimmers).slice().sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))[0];
      const x = f.x + 3.4, y = f.y + 0.5, a = Math.atan2(x, y);
      const off = a - s.aim;
      key('keyup', 'ArrowLeft'); key('keyup', 'ArrowRight');
      if (Math.abs(off) > 0.05) key('keydown', off > 0 ? 'ArrowRight' : 'ArrowLeft');
      else { window.__power = Math.max(0.05, (Math.hypot(x, y) - 8) / 50); key('keydown', 'Space'); }
    } else if (s.phase === 'charge' && (s.power >= window.__power || s.powerDir < 0)) key('keyup', 'Space');
    else if (s.phase === 'bite' && s.t > 0.35) { key('keydown', 'Space'); key('keyup', 'Space'); }
    else if (s.phase === 'fight' && s.fight) {
      const f = s.fight, to = g.best();
      key('keyup', 'ArrowLeft'); key('keyup', 'ArrowRight');
      if (Math.abs(to - s.reel) > 0.08) key('keydown', to > s.reel ? 'ArrowRight' : 'ArrowLeft');
      if (f.mood === 'run' && (f.move === 'run' || f.move === 'sound')) dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' })); else dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift' }));
      g.paintNow();
    }
    step();
    return g.landing() ? `landing ${g.landingTime().toFixed(0)}` : s.phase + (s.fight?.mood === 'run' ? '-' + s.fight.move : '') + (s.lost ? ' ' + s.lost.why : '');
  }, [1 / fps, want, n]);
  if (phase.split(' ')[0] !== said) { said = phase.split(' ')[0]; console.log((n / fps).toFixed(1) + ' s', phase); }
  await p.screenshot({ path: join(dir, `${String(n).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 90, timeout: 120000 });
  if (phase.startsWith('lost') && ++missed < 6) {
    // it got away: cast again, and film from there
    await p.evaluate(() => { const g = window.__game, r = g.world.render; g.world.render = () => {}; for (let i = 0; i < 30; i++) g.frame(0.05); for (const t of ['keydown', 'keyup']) dispatchEvent(new KeyboardEvent(t, { code: 'Space', key: ' ' })); for (let i = 0; i < 40; i++) g.frame(0.05); g.world.render = r; });
    n = -1;
    continue;
  }
  if (phase.startsWith('card') || phase.startsWith('lost')) break;
}
await b.close();
const out = join(root, 'lab/output', `play-${spot}.mp4`);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(fps), '-i', join(dir, '%05d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '21', out]);
rmSync(dir, { recursive: true });
console.log(n, 'pictures', out);
