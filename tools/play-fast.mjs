// Plays whole catches in the built game at full speed, with nothing drawn, to check that every spot can be played from
// cast to card again and again:   npm run build && node tools/play-fast.mjs [spots...] [--catches=6]
// A spot can also be a mix of free play: reef,rowboat,boat,evening,rough
// `career` is the way up from the cane pole: it chooses bait, throws the net, buys rods, moves on when its boat allows.
// A careful scripted player (eases off when a fish runs, leans back if he has a harness). Prints every catch and any error.
import { chromium } from 'playwright-core';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const flag = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const asked = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const b = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const spot of asked.length ? asked : ['beach', 'rowboat', 'sailboat', 'yacht', 'career']) {
  const p = await b.newPage({ viewport: { width: 200, height: 120 } });
  p.on('pageerror', (e) => console.log('PAGE ERROR', String(e)));
  await p.goto(pathToFileURL(resolve(flag('page', join(root, 'dist/fishing-island.html')))).href);
  await p.waitForFunction(() => window.__game?.ready(), null, { timeout: 120000 });
  // (a mix of free play: place,boat,rod,hour,sea)
  const [place, boat, rod, hour, sea] = spot.split(',');
  await p.evaluate((s) => window.__game.go(s), boat ? { place, boat, rod, hour, sea } : spot);
  await p.waitForTimeout(1500);
  const said = await p.evaluate(async (catches) => {
    window.requestAnimationFrame = () => 0;
    const g = window.__game, s = g.session, story = !s.save.trip;
    let moved = -1, told = null, rod = s.save.rod;
    const dt = 1 / 30, out = [];
    g.world.render = () => {};
    const key = (type, code, k = code) => dispatchEvent(new KeyboardEvent(type, { code, key: k }));
    const moves = new Set();
    let power = 0, t = 0, tries = 0, n = 0, steps = 0, was = '';
    const bad = () => [g.camera.position.x, s.fight?.tension ?? 0, s.fight?.dist ?? 0, s.fight?.stamina ?? 0].some((v) => !Number.isFinite(v));
    while (n < catches && tries < catches * 3 && steps++ < 60000) {
      if (steps % 400 === 0) await new Promise((r) => setTimeout(r, 0));
      const phase = s.phase;
      key('keyup', 'ArrowLeft'); key('keyup', 'ArrowRight');
      if (g.landing()) { /* let it play */ }
      else if (phase === 'aim' && s.net) { /* his hands are full */ }
      else if (phase === 'aim' && story && s.netWait <= 0 && !(s.save.box.minnow > 4)) { g.press('net'); }
      else if (phase === 'aim') {
        const f = s.swimmers.filter((w) => w.mode === 'wander' && (!story || g.canLand(w.fish.oz)) && g.tempt(w.fish)).sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))[tries % 3] ?? s.swimmers.find((w) => w.mode === 'wander' && g.tempt(w.fish));
        if (f) g.tempt(f.fish);
        if (story && (!f || (tries % 7 === 6 && moved !== tries))) {
          const to = g.places(), next = to[(to.indexOf(s.save.place) + 1) % to.length];
          moved = tries;
          document.getElementById('openPlaces').click();
          document.querySelector(`[data-go="${next}"]`)?.click();
          if (document.getElementById('panelSheet').classList.contains('on')) document.getElementById('closePanel').click();
          g.frame(dt);
          continue;
        }
        if (f) {
          // (beside it, on a side where a fish the rod can land is the one that comes, as a player would by the words on the screen)
          const ok = [[3.6, 0], [-3.6, 0], [0, -3.6], [0, 3.6], [6, 0], [-6, 0]].map(([dx, dy]) => [f.x + dx, f.y + dy]).filter(([u, v]) => Math.hypot(u, v) > 8.2).find(([u, v]) => { const b = g.brings(u, v); return b && g.canLand(b.oz); });
          const [x, y] = ok ?? [f.x + 3.6, f.y], off = Math.atan2(x, y) - s.aim;
          if (Math.abs(off) > 0.06 && Math.abs(Math.atan2(x, y)) < 0.94) key('keydown', off > 0 ? 'ArrowRight' : 'ArrowLeft');
          else { power = Math.min(0.97, Math.max(0.03, (Math.hypot(x, y) - 8) / 50)); key('keydown', 'Space'); }
        }
      } else if (phase === 'charge') { if (s.power >= power || s.powerDir < 0) key('keyup', 'Space'); }
      else if (phase === 'bite') { if (s.t > 0.4) { key('keydown', 'Space'); key('keyup', 'Space'); } }
      else if (phase === 'fight' && s.fight) {
        t += dt;
        const f = s.fight, to = g.best();
        if (f.mood === 'run') moves.add(f.move);
        if (Math.abs(to - s.reel) > 0.05) key('keydown', to > s.reel ? 'ArrowRight' : 'ArrowLeft');
        key(f.mood === 'run' && (f.move === 'run' || f.move === 'sound') ? 'keydown' : 'keyup', 'KeyF');
      }
      g.frame(dt);
      if (bad()) { out.push('NOT A NUMBER in ' + phase); break; }
      if (!g.landing() && was !== s.phase && (s.phase === 'card' || s.phase === 'lost')) {
        tries++;
        if (s.landed) { n++; out.push(`${s.landed.fish.species} ${(s.landed.fish.oz / 16).toFixed(0)} lb in ${t.toFixed(0)} s (${[...moves].join(' ')})`); }
        else out.push(`lost (${s.lost?.why})`);
        t = 0; moves.clear();
      }
      was = g.landing() ? 'landing' : s.phase;
      if (story && s.phase === 'card' && !g.landing() && told !== s.landed) {
        document.getElementById('openShop').click();
        document.getElementById('buyRod')?.click();
        document.getElementById('closePanel')?.click();
        if (s.save.rod !== rod) out.push('BOUGHT ' + (rod = s.save.rod));
        if (s.landed?.newBoat) out.push('EARNED ' + s.landed.newBoat);
        told = s.landed;
      }
      if (!g.landing() && (s.phase === 'card' || s.phase === 'lost') && s.t > 1) { key('keydown', 'Space'); key('keyup', 'Space'); }
    }
    // the panels open and close
    for (const id of ['openPlaces', 'openJournal', 'bait', ...(story ? ['openShop'] : [])]) {
      document.getElementById(id).click();
      if (!document.getElementById('panelSheet').classList.contains('on')) out.push('PANEL DID NOT OPEN: ' + id);
      document.getElementById('closePanel')?.click();
      if (document.getElementById('panelSheet').classList.contains('on')) out.push('PANEL DID NOT CLOSE: ' + id);
    }
    return out.join('; ');
  }, Number(flag('catches', 6)));
  console.log(`${spot}: ${said}`);
  await p.close();
}
await b.close();
