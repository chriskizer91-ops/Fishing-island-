// Photographs a boat of the landing close-up (src/props/catchBoats/) as the player sees it, and from close by:
//   npm run build && node tools/boat-look.mjs rowboat|sailboat|yacht [views...] [--page=file.html] [--size=1200x750] [--tag=-x]
// views (all of them if none is given):
//   eyes    through his eyes, the fish far out      down    through his eyes, reaching over the side
//   lift    hauling a fish out                      held    holding it up
//   beside  a fish too big to lift, held alongside  phone   the same on a phone
//   near, inside, bow, stern, over: the boat itself from close by, he and the fish left as they are
//   free:x,y,z:x,y,z   from that place looking at that one, in the boat's own space (src/props/catchBoats/hull.ts)
// Saves lab/output/boat-<kind>-<view>.jpg, and says how many triangles and drawing calls the boat takes.
import { chromium } from 'playwright-core';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const flag = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const [kind, ...asked] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const [W, H] = flag('size', '1200x750').split('x').map(Number), tag = flag('tag', '');
const SMALL = { rowboat: ['dorado', 30, 1], sailboat: ['mahi', 40, 1], yacht: ['tarpon', 225, 2] }[kind];
const BIG = { rowboat: ['shovelnose', 95, 2], sailboat: ['sailfish', 120, 1], yacht: ['marlin', 800, 3] }[kind];
const FREE = { near: [[1.0, 0.7, -1.9], [-0.2, -0.15, 0]], inside: [[1.5, 1.1, 0.3], [-1.2, -0.4, 1.4]], bow: [[0.4, 1.2, -2.6], [-3.4, 0, 0.9]], stern: [[-0.4, 1.2, -2.6], [2.4, -0.1, 0.9]], over: [[0, 5.5, -1.2], [0, -0.5, 1.2]] };
const VIEWS = { eyes: [SMALL, 1.3], down: [SMALL, 2.75], lift: [SMALL, 3.5], held: [SMALL, 5.6], beside: [BIG, 7.6], phone: [BIG, 7.6] };
const views = asked.length ? asked : [...Object.keys(VIEWS), ...Object.keys(FREE)];
const b = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: W, height: H } });
p.on('pageerror', (e) => console.log('PAGE ERROR', String(e)));
p.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 1200)));
// (a fresh page for each kind of fish)
const open = async () => {
  await p.goto(pathToFileURL(resolve(flag('page', join(root, 'dist/fishing-island.html')))).href);
  await p.waitForFunction(() => window.__game?.ready(), null, { timeout: 120000 });
  await p.addStyleTag({ content: 'button,#top,.sheet,[id*=message],header{visibility:hidden!important}' });
  await p.evaluate((s) => document.querySelector(`[data-trip="${s}"]`)?.click(), kind); // (the second time it remembers where he was)
  await p.waitForTimeout(2500);
};
let on = '';
for (const v of views) {
  const [name, from, to] = v.split(':');
  const free = name === 'free' ? [from.split(',').map(Number), to.split(',').map(Number)] : FREE[name];
  const [fish, at] = VIEWS[name] ?? VIEWS.held;
  await p.setViewportSize(name === 'phone' ? { width: 390, height: 780 } : { width: W, height: H });
  const again = on !== `${fish}` || VIEWS[name];
  if (on !== `${fish}`) await open();
  on = `${fish}`;
  const said = await p.evaluate(async ([[want, lb, cls], at, free, again]) => {
    window.requestAnimationFrame = () => 0;
    const g = window.__game, s = g.session, st = g.stage;
    window.__frame ??= st.frame.bind(st);
    st.frame = window.__frame;
    if (again) {
      for (let i = 0; i < 400 && g.landing(); i++) g.frame(0.05);
      const w = s.swimmers[0];
      Object.assign(w, { mode: 'hooked', x: 0, y: 3 });
      Object.assign(w.fish, { species: want, oz: lb * 16, classIndex: cls });
      s.aim = 0; s.land = { x: 0, y: 6 }; s.target = w; s.phase = 'fight'; s.reel = 1;
      s.fight = { ...g.fightWith(w.fish), oz: w.fish.oz, rod: g.save.rod, strength: 0.1, dist: 9, dist0: 30, maxDist: 80, tension: 0.2, stamina: 0, mood: 'rest', moodT: 60, side: 1, sideT: 60, time: 0, landable: true, result: '', bolted: 3, tough: 1, breath: 1, braced: false };
      g.frame(0.01); g.paintNow(); s.fight.dist = 1.2;
      for (let i = 0; i < 80 && !g.landing(); i++) g.frame(0.05);
      await new Promise((r) => setTimeout(r, 400));
      while (g.landing() && g.landingTime() < at) g.frame(g.landingTime() < at - 0.5 ? 0.1 : 0.04);
    }
    const boat = st.boat.group;
    if (free) st.frame = (dt, t, a) => {
      window.__frame(dt, t, a);
      const c = st.s.camera;
      c.position.set(...free[0]).add(boat.position);
      c.up.set(0, 1, 0);
      c.lookAt(free[1][0] + boat.position.x, free[1][1] + boat.position.y, free[1][2] + boat.position.z);
    };
    g.frame(0.0005);
    let tris = 0, calls = 0;
    boat.traverse((o) => { if (o.isMesh && o.visible) { const q = o.geometry; tris += ((q.index ? q.index.count : q.attributes.position.count) / 3) * (o.count ?? 1); calls++; } });
    return `${Math.round(tris)} triangles in ${calls} drawing calls`;
  }, [fish, at, free, !!again]);
  await p.screenshot({ path: join(root, 'lab/output', `boat-${kind}-${name}${tag}.jpg`), type: 'jpeg', quality: 86, timeout: 120000 });
  console.log(`${kind} ${v}: ${said}`);
}
await b.close();
