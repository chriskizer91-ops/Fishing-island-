// Opens the built game (dist/fishing-island.html) in a test browser, plays it
// with a scripted player, and saves pictures of each step.
//
//   npm run build && node tools/game-look.mjs [laptop|phone] [--catches=N] [--trip=beach|rowboat|sailboat|yacht] [--name=x]
//
// --hands=pointer plays with the mouse (or, at phone size, with touch) instead of the keyboard:
// it presses near a fish, pulls back and lets go to cast, as a person would.
// --trip picks one of the demo's four spots on the opening screen (the beach if not given).
// --name is put in the pictures' file names.
//
// Saves lab/output/game-<screen>-<step>.png and prints what happened, including
// any errors the page reported. The scripted player uses the same keys a person
// would: arrows to walk or steer to within a cast of a fish, Q and E to aim, Space
// to cast and strike, arrows to work the reel (easing off, not letting go, when it runs).
import { chromium } from 'playwright-core';
import { mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'lab/output');
mkdirSync(out, { recursive: true });
const args = process.argv.slice(2);
const screen = args.find((a) => !a.startsWith('--')) ?? 'laptop';
const num = (name, dflt) => Number((args.find((a) => a.startsWith(`--${name}=`)) ?? `=${dflt}`).split('=')[1]);
const str = (name, dflt) => (args.find((a) => a.startsWith(`--${name}=`)) ?? `=${dflt}`).split('=')[1];
const catches = num('catches', 1);
const saveJson = str('save', '');
const goTo = str('trip', '');
const pointer = str('hands', 'keys') === 'pointer';
const label = str('name', goTo || screen) === screen ? screen : `${screen}-${str('name', goTo)}`;
const game = join(root, 'dist/fishing-island.html');
if (!existsSync(game)) {
  console.error('dist/fishing-island.html is missing: run `npm run build` first');
  process.exit(1);
}
const SIZES = { laptop: { width: 1280, height: 720 }, phone: { width: 390, height: 844 } };
const exe = undefined;
const browser = await chromium.launch({
  executablePath: exe,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const ctx = await browser.newContext({ viewport: SIZES[screen] ?? SIZES.laptop, deviceScaleFactor: 1, hasTouch: screen === 'phone', isMobile: screen === 'phone' });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
if (saveJson) await page.addInitScript((s) => { try { localStorage.setItem('fishing-island-save-v2', s); } catch { /* no storage */ } }, saveJson);
await page.goto(pathToFileURL(game).href);
await page.waitForFunction(() => !!window.__game, null, { timeout: 120000 });
const shot = async (name) => {
  const file = join(out, `game-${label}-${name}.png`);
  await page.screenshot({ path: file });
  console.log('saved', file);
};
const state = () => page.evaluate(() => {
  const g = window.__game, s = g.session;
  return {
    phase: s.phase, money: g.save.money, rod: g.save.rod, place: g.save.place, reel: s.reel,
    swimmers: s.swimmers.map((w) => ({ id: w.fish.id, species: w.fish.species, oz: w.fish.oz, x: +w.x.toFixed(1), y: +w.y.toFixed(1) })),
    fight: s.fight ? { tension: +s.fight.tension.toFixed(2), dist: +s.fight.dist.toFixed(1), stamina: +s.fight.stamina.toFixed(2), mood: s.fight.mood } : null,
    landed: s.landed ? { species: s.landed.fish.species, oz: s.landed.fish.oz, value: s.landed.value, newBoat: s.landed.newBoat } : null,
    lost: s.lost,
  };
});

// let the first frames draw
await page.waitForTimeout(3000);
// the opening screen: the choice of four spots
if (await page.locator('#panelSheet.on [data-trip]').count()) {
  await page.screenshot({ path: join(out, `game-${label}-choose.png`) });
  await page.click(`[data-trip="${goTo || 'beach'}"]`);
  await page.waitForTimeout(4000);
} else if (goTo) {
  await page.click('#openPlaces');
  await page.click(`[data-trip="${goTo}"]`).catch(() => page.keyboard.press('Escape'));
  await page.waitForTimeout(4000);
}
console.log('start', JSON.stringify(await state()));
await shot('start');

// The scripted player, running inside the page once per frame.
await page.evaluate((pointer) => {
  const key = (type, code) => dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
  const bot = (window.__bot = { on: true, hold: false, log: [], want: null, spaceDown: false, turning: 0, down: new Set(), moved: 0 });
  /** Hold exactly these keys, letting go of any others. */
  const hold = (...codes) => {
    for (const c of [...bot.down]) if (!codes.includes(c)) { key('keyup', c); bot.down.delete(c); }
    for (const c of codes) if (!bot.down.has(c)) { key('keydown', c); bot.down.add(c); }
  };
  const turn = (dir) => hold(...(dir === -1 ? ['ArrowLeft'] : dir === 1 ? ['ArrowRight'] : []));
  /** How near a boat goes to a fish before it stops to cast: clear of the water its hull scares fish out of. */
  window.__reach = () => ({ rowboat: 30, sailboat: 44, yacht: 52 })[window.__game.save.trip] ?? 36;
  /** The fish to go for: one that is not wary, the least travel away, the lighter of two as near. */
  window.__pick = () => {
    const s = window.__game.session, foot = !!s.shore;
    let best = null, bestCost = Infinity;
    for (const w of s.swimmers) {
      if (w.mode === 'away' || w.wary > 0) continue;
      const dx = w.x - s.at.x, dy = w.y - s.at.y;
      // (from the beach only a fish within a cast of the sand can be reached at all)
      if (foot && dy > 50) continue;
      const cost = (foot ? Math.abs(dx) : Math.hypot(dx, dy)) + w.fish.oz / 400;
      if (cost < bestCost) { bestCost = cost; best = w; }
    }
    return best;
  };
  let last = '';
  const tick = () => {
    requestAnimationFrame(tick);
    const g = window.__game, s = g.session;
    if (s.phase !== last) { bot.log.push(s.phase); last = s.phase; }
    if (!bot.on || bot.hold) return;
    if (pointer && s.phase !== 'card' && s.phase !== 'lost') return; // the outside script is the hands
    if (s.phase === 'aim') {
      const t = window.__pick();
      if (!t) { hold(); return; }
      bot.want = t.fish.id;
      const dx = t.x - s.at.x, dy = t.y - s.at.y, d = Math.hypot(dx, dy), foot = !!s.shore;
      // too far to cast to: walk along the sand, or steer the boat, until it is within a comfortable cast
      const far = foot ? Math.abs(dx) > 14 : d > window.__reach();
      if (far && !bot.spaceDown) {
        const keys = [];
        if (dx > 4) keys.push('ArrowRight'); else if (dx < -4) keys.push('ArrowLeft');
        if (!foot) { if (dy > 4) keys.push('ArrowUp'); else if (dy < -4) keys.push('ArrowDown'); }
        hold(...keys);
        bot.moved++;
        return;
      }
      // (a boat is let glide to a stop before the cast)
      if (Math.hypot(s.vel.x, s.vel.y) > 0.6) { hold(); return; }
      // land the float short of the fish, not on top of it
      bot.dist = Math.max(8.5, d - 6);
      const want = Math.atan2(dx, dy);
      const off = Math.atan2(Math.sin(want - s.aim), Math.cos(want - s.aim));
      if (Math.abs(off) > 0.03) hold(off > 0 ? 'KeyE' : 'KeyQ');
      else { hold(); if (!bot.spaceDown) { key('keydown', 'Space'); bot.spaceDown = true; } }
    } else if (s.phase === 'charge') {
      hold();
      const reach = 8 + 50 * s.power;
      if (Math.abs(reach - bot.dist) < 1.2 && bot.spaceDown) { key('keyup', 'Space'); bot.spaceDown = false; }
    } else if (s.phase === 'bite') {
      key('keydown', 'Space'); key('keyup', 'Space');
    } else if (s.phase === 'fight' && s.fight) {
      // lean on it between runs; ease off to about half when it runs (letting go altogether gets a big fish all the line)
      const f = s.fight;
      const want = f.mood === 'run' || f.mood === 'warn' ? 0.5 : 0.9;
      if (f.tension > 0.86 || s.reel > want + 0.06) turn(-1);
      else if (s.reel < want - 0.06 && f.tension < 0.75) turn(1);
      else turn(0);
    } else if (s.phase === 'card' || s.phase === 'lost') {
      turn(0);
      if (bot.spaceDown) { key('keyup', 'Space'); bot.spaceDown = false; }
      bot.hold = true; // the outside script takes a picture, then lets go
    } else turn(0);
  };
  requestAnimationFrame(tick);
}, pointer);

const seen = new Set();
// Hands for --hands=pointer: a mouse on a laptop, a finger on a phone.
const touch = screen === 'phone' ? await ctx.newCDPSession(page) : null;
let isDown = false, at = { x: 0, y: 0 };
const press = async (x, y) => {
  at = { x, y };
  if (touch) await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  else { await page.mouse.move(x, y); await page.mouse.down(); }
  isDown = true;
};
const lift = async () => {
  if (!isDown) return;
  if (touch) await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  else await page.mouse.up();
  isDown = false;
};
const drag = async (x, y) => {
  for (let k = 1; k <= 4; k++) {
    const px = at.x + ((x - at.x) * k) / 4, py = at.y + ((y - at.y) * k) / 4;
    if (touch) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: px, y: py }] });
    else await page.mouse.move(px, py);
    await page.waitForTimeout(40);
  }
  at = { x, y };
};
const tap = async (x, y) => { await press(x, y); await page.waitForTimeout(60); await lift(); };
const view = SIZES[screen] ?? SIZES.laptop;
/** One step of the pointer player: look at the game, then do what a person would. */
async function hands() {
  const g = await page.evaluate(() => {
    const G = window.__game, s = G.session;
    const t = window.__pick();
    let px = null, go = null;
    if (t) {
      const dx = t.x - s.at.x, dy = t.y - s.at.y, d = Math.hypot(dx, dy), foot = !!s.shore;
      if (foot ? Math.abs(dx) > 14 : d > window.__reach()) {
        // too far: tap the water (or the sand) part of the way there, and he goes
        const k = Math.min(24, d - window.__reach() + 5) / d;
        go = foot ? G.screen(s.at.x + Math.sign(dx) * Math.min(Math.abs(dx), 22), s.at.y + 6) : G.screen(s.at.x + dx * k, s.at.y + dy * k);
      } else if (Math.hypot(s.vel.x, s.vel.y) < 0.6 && !s.dest) {
        // press on the water short of the fish, where the float should land
        const want = Math.max(8.5, d - 6);
        px = { ...G.screen(s.at.x + (dx / d) * want, s.at.y + (dy / d) * want), power: (want - 8) / 50, full: G.pullFull() };
      }
    }
    const r = document.getElementById('slider').getBoundingClientRect();
    return { phase: s.phase, landing: G.landing(), power: s.power, px, go, mood: s.fight?.mood, tension: s.fight?.tension, slider: { x: r.left, y: r.top + r.height / 2, w: r.width } };
  });
  if (g.landing) return;
  if (g.phase === 'aim' && g.go && !isDown) {
    await tap(Math.max(20, Math.min(view.width - 20, g.go.x)), Math.max(150, Math.min(view.height - 150, g.go.y)));
    if (!seen.has('go')) { seen.add('go'); await page.waitForTimeout(1200); await shot('going'); }
    await page.waitForTimeout(900);
  } else if (g.phase === 'aim' && g.px && !isDown) {
    // press, pull straight back down the screen as far as the cast needs, let go
    await press(g.px.x, g.px.y);
    await drag(g.px.x, g.px.y + 10 + g.px.power * (g.px.full - 10));
    if (!seen.has('pull')) { seen.add('pull'); await shot('pull'); }
    await lift();
  }
  else if (g.phase === 'bite') await tap(view.width / 2, view.height * 0.45);
  else if (g.phase === 'fight') {
    const share = g.mood === 'run' || g.mood === 'warn' ? 0.45 : g.tension > 0.86 ? 0.5 : 0.9;
    await tap(g.slider.x + 22 + (g.slider.w - 44) * share, g.slider.y);
  } else if (isDown) await lift();
}

let landed = 0, tries = 0;
const t0 = Date.now();
while (landed < catches && tries < catches * 4 + 4 && Date.now() - t0 < 15 * 60 * 1000) {
  const st = await state();
  if (!seen.has(st.phase) && ['charge', 'wait', 'bite', 'fight'].includes(st.phase)) {
    seen.add(st.phase);
    if (st.phase === 'fight') await page.waitForTimeout(1500);
    await shot(st.phase);
  }
  if (pointer) await hands();
  const held = await page.evaluate(() => window.__bot.hold);
  if (held) {
    tries++;
    await page.waitForTimeout(1500);
    const now = await state();
    if (now.phase === 'card') {
      landed++;
      // first the landing: the fish thrashing at the angler's feet, seen through his eyes, then lifted out
      if (await page.evaluate(() => window.__game.landing())) {
        await shot(`landing-${landed}`);
        const lifted = await page.waitForFunction(() => window.__game.landingTime() > 2.9 || !window.__game.landing(), null, { timeout: 120000 }).then(() => true, () => false);
        if (lifted && (await page.evaluate(() => window.__game.landing()))) await shot(`lifted-${landed}`);
        const over = await page.waitForFunction(() => !window.__game.landing(), null, { timeout: 120000 }).then(() => true, () => false);
        if (!over) errors.push('the landing never finished');
      } else errors.push('no landing close-up was shown');
      await shot(`card-${landed}-first`);
      // the close-up fish takes a while to paint in this slow test browser
      const painted = await page.waitForFunction(() => window.__game.card.detail === 'hero', null, { timeout: 240000 }).then(() => true, () => false);
      console.log(painted ? 'the close-up fish arrived on the card' : 'THE CLOSE-UP FISH NEVER ARRIVED on the card');
      if (!painted) errors.push('card close-up never painted');
      await page.waitForTimeout(1200);
      console.log('landed', JSON.stringify(now.landed), 'money', now.money);
      await shot(`card-${landed}`);
    } else {
      console.log('lost', JSON.stringify(now.lost));
      if (!seen.has('lost')) { seen.add('lost'); await shot('lost'); }
    }
    if (pointer) await tap(view.width / 2, view.height / 2);
    else await page.evaluate(() => {
      dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }));
      dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', bubbles: true }));
    });
    await page.evaluate(() => { window.__bot.hold = false; });
    await page.waitForTimeout(600);
  }
  await page.waitForTimeout(pointer ? 40 : 120);
}
console.log('phases seen:', (await page.evaluate(() => window.__bot.log)).join(' > '));
console.log('frames spent travelling to a fish:', await page.evaluate(() => window.__bot.moved));
console.log('end', JSON.stringify(await state()));

// the panels
await page.evaluate(() => { window.__bot.on = false; });
for (const name of ['Where to fish', 'Journal']) {
  const btn = page.getByRole('button', { name, exact: false }).first();
  if (await btn.count()) {
    await btn.click({ timeout: 5000 }).catch((e) => errors.push(`could not open ${name}: ${e.message.split('\n')[0]}`));
    await page.waitForTimeout(500);
    await shot(`panel-${name.toLowerCase().replace(/ /g, '-')}`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  } else errors.push(`no ${name} button found`);
}
const fps = await page.evaluate(() => new Promise((res) => { let n = 0; const t = performance.now(); const f = () => { n++; if (performance.now() - t > 2000) res(n / 2); else requestAnimationFrame(f); }; requestAnimationFrame(f); }));
console.log(`frames a second in this test browser (software drawing, far slower than a real machine): ${fps}`);
console.log(errors.length ? `PAGE ERRORS (${errors.length}):\n` + [...new Set(errors)].join('\n') : 'no page errors');
console.log(`landed ${landed} of ${catches} wanted, in ${tries} tries`);
await browser.close();
process.exit(errors.length || landed < catches ? 1 : 0);
