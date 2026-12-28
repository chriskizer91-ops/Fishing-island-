// Photographs the fishing itself, from behind him, at chosen moments, without playing a whole catch:
//   npm run build && node tools/view-look.mjs beach|rowboat|sailboat|yacht [moments...] [--page=file.html] [--size=1200x700] [--tag=-x]
// moments (all of them if none is given): aim, draw (the rod drawn back), throw (half way through the cast), wait,
//   fight (a fish on, a light strain), strain (a hard run), near (the fish close in), side (the fish far to one side), leap, lean (back in the harness), splash
//   do-<move> (the fish in the middle of that move: do-jump, do-dive, do-hug, do-charge ...; --fish=tarpon picks the fish, --leap=cartwheel the jump)
// Saves lab/output/view-<spot>-<moment>.jpg and says how long one frame of the game's own work takes.
import { chromium } from 'playwright-core';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const flag = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const [spot, ...asked] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const [W, H] = flag('size', '1200x700').split('x').map(Number), tag = flag('tag', '');
const want = flag('fish', ''), leap = flag('leap', ''), after = Number(flag('after', 0.45));
const moments = asked.length ? asked : ['aim', 'draw', 'throw', 'wait', 'fight', 'strain', 'near', 'side', 'leap'];
const b = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: W, height: H } });
p.on('pageerror', (e) => console.log('PAGE ERROR', String(e)));
p.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 1200)));
await p.goto(pathToFileURL(resolve(flag('page', join(root, 'dist/fishing-island.html')))).href);
await p.waitForFunction(() => window.__game?.ready(), null, { timeout: 120000 });
await p.evaluate((s) => document.querySelector(`[data-trip="${s}"]`).click(), spot);
await p.waitForTimeout(3500);
await p.evaluate(() => { window.requestAnimationFrame = () => 0; for (let i = 0; i < 12; i++) window.__game.frame(0.05); });
if (want) {
  // (the fish asked for may not be about today: one of the others is made into it)
  await p.evaluate(([want, lb, cls]) => { const s = window.__game.session; s.swimmers[0].fish = { id: 'look:' + want, species: want, oz: lb * 16, classIndex: cls }; s.swimmers[0].mode = 'wander'; }, [want, ...flag('lb', '60:1').split(':').map(Number)]);
  await p.waitForFunction((want) => { const g = window.__game; g.frame(0.01); return g.swimmers.views.has('look:' + want); }, want, { timeout: 90000, polling: 50 });
}
for (const m of moments) {
  await p.evaluate(([m, want, leap, after]) => {
    const g = window.__game, s = g.session, w = s.swimmers.find((x) => x.fish.species === want) ?? s.swimmers[0];
    // (the big hidden pictures are only drawn for the last frame)
    const run = (n, dt = 0.05) => { const r = g.world.render; g.world.render = () => {}; for (let i = 0; i < n; i++) g.frame(dt); g.world.render = r; g.frame(0.001); };
    const fight = (x, y, tension, mood, lean = false) => {
      Object.assign(w, { mode: 'hooked', x, y });
      s.target = w; s.phase = 'fight'; s.reel = tension > 0.7 ? 0.1 : 0.7; s.aim = Math.atan2(x, y);
      for (let i = 0; i < 14; i++) {
        s.fight = { ...g.fightWith(w.fish), oz: w.fish.oz, rod: g.save.rod, strength: 0.6, dist: Math.hypot(x, y), dist0: 40, maxDist: 90, tension, stamina: 0.6, mood, moodT: 60, side: 1, sideT: 60, time: 3, landable: true, result: '', bolted: 3, tough: 2, breath: 0.6, braced: lean };
        w.x = x; w.y = y;
        run(1, 0.12);
      }
    };
    s.t = 0;
    if (m === 'aim') { s.phase = 'aim'; s.aim = 0.12; run(16); }
    else if (m === 'draw') { s.phase = 'charge'; s.power = 0.8; for (let i = 0; i < 8; i++) { s.phase = 'charge'; s.power = 0.8; run(1); } }
    else if (m === 'throw') { s.phase = 'fly'; s.power = 0.6; s.land = { x: 4, y: 38 }; s.t = 0.02; run(3, 0.045); }
    else if (m === 'wait') { s.phase = 'wait'; s.land = { x: 4, y: 30 }; s.target = null; run(24); }
    else if (m === 'fight') fight(5, 32, 0.35, 'rest');
    else if (m === 'strain') fight(-6, 38, 0.86, 'run');
    else if (m === 'near') fight(2, 9, 0.4, 'rest');
    else if (m === 'side') fight(26, 24, 0.55, 'rest');
    else if (m === 'lean') { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' })); fight(-3, 36, 0.8, 'run', true); window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift' })); }
    else if (m === 'splash') { fight(4, 24, 0.5, 'rest'); g.stage.water.splash(1.5, -5.5, 2.2); run(6, 0.05); }
    else if (m.startsWith('do-')) {
      fight(3, 24, 0.4, 'rest');
      Object.assign(s.fight, { mood: 'warn', next: m.slice(3), moves: 1, moodT: 0.01 });
      const r = g.world.render; g.world.render = () => {};
      if (leap) s.fight.temper = { ...s.fight.temper, leaps: [leap] };
      for (let i = 0; i < 400 && (s.fight.mood !== 'run' || s.fight.moveAge < after); i++) { s.reel = g.best(); g.frame(0.025); }
      g.world.render = r; g.frame(0.001);
    }
    else if (m === 'leap') { fight(3, 26, 0.6, 'run'); const v = g.swimmers; v.leap(w.fish.id); for (let i = 0; i < 9; i++) run(1, 0.12); }
  }, [m, want, leap, after]);
  await p.screenshot({ path: join(root, 'lab/output', `view-${spot}-${m}${tag}.jpg`), type: 'jpeg', quality: 87, timeout: 120000 });
}
console.log(spot, await p.evaluate(() => { const g = window.__game, r = g.world.render; g.world.render = () => {}; const t = performance.now(); for (let i = 0; i < 60; i++) g.frame(0.016); const d = (performance.now() - t) / 60; g.world.render = r; return `one frame's work, without drawing: ${d.toFixed(2)} ms`; }));
await b.close();
