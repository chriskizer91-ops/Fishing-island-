// Photographs how he holds a fish, close up on his hands, to compare with photographs of real anglers:
//   npm run build && node tools/hold-look.mjs rowboat:dorado:30:1 yacht:marlin:800:3 [--at=5.5] [--page=file.html]
// (spot:species:pounds:size class, 0 = Baby). Saves lab/output/hold-<spot>-<species>-<pounds>.jpg: the two hands, large.
import { chromium } from 'playwright-core';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const flag = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const b = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 600, height: 410 } });
p.on('pageerror', (e) => console.log('PAGE ERROR', String(e)));
await p.goto(pathToFileURL(resolve(flag('page', join(root, 'dist/fishing-island.html')))).href);
await p.waitForFunction(() => window.__game?.ready(), null, { timeout: 120000 });
await p.addStyleTag({ content: 'button,#top,.sheet,[id*=message],header{visibility:hidden!important}' });
let spot = '';
for (const a of process.argv.slice(2).filter((x) => !x.startsWith('--'))) {
  const [sp, want, lb, cls] = a.split(':');
  if (sp !== spot) {
    await p.evaluate((s) => { window.requestAnimationFrame = window.__raf ?? window.requestAnimationFrame; if (!document.querySelector(`[data-trip="${s}"]`)) [...document.querySelectorAll('button')].find((x) => /where to fish/i.test(x.textContent)).click(); document.querySelector(`[data-trip="${s}"]`).click(); }, sp);
    spot = sp;
    await p.waitForTimeout(2500);
  }
  const at = Number(flag('at', 0));
  console.log(a, await p.evaluate(async ([want, lb, cls, at]) => {
    window.__raf ??= window.requestAnimationFrame;
    window.requestAnimationFrame = () => 0;
    const g = window.__game, s = g.session;
    let w = s.swimmers.find((x) => x.fish.species === want);
    if (!w) return 'not in this water';
    w.mode = 'hooked'; w.fish.oz = lb * 16; w.fish.classIndex = cls;
    s.aim = 0; s.land = { x: 0, y: 6 }; w.x = 0; w.y = 3; s.target = w; s.phase = 'fight'; s.reel = 1;
    s.fight = { ...g.fightWith(w.fish), oz: w.fish.oz, rod: g.save.rod, strength: 0.1, dist: 9, dist0: 30, maxDist: 80, tension: 0.2, stamina: 0, mood: 'rest', moodT: 60, side: 1, sideT: 60, time: 0, landable: true, result: '', bolted: 3, tough: 1, breath: 1, braced: false };
    g.frame(0.01); g.paintNow(); s.fight.dist = 1.2;
    for (let i = 0; i < 80 && !g.landing(); i++) g.frame(0.05);
    await new Promise((r) => setTimeout(r, 400));
    const to = at || (g.stage.stays ? 8.2 : g.stage.giant ? 8 : 5.6);
    while (g.landing() && g.landingTime() < to) g.frame(g.landingTime() < to - 0.6 ? 0.1 : 0.05);
    // zoom in on the space between his hands
    const st = g.stage, cam = st.s.camera, W = 600, H = 410;
    const at2 = ['wrist.L', 'wrist.R'].map((n) => { const v = st.man.bones[n].getWorldPosition(cam.position.clone()).project(cam); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; });
    const cx = (at2[0][0] + at2[1][0]) / 2, cy = (at2[0][1] + at2[1][1]) / 2, w2 = Math.max(150, Math.abs(at2[0][0] - at2[1][0]) * 1.9), h2 = w2 * H / W;
    cam.setViewOffset(W, H, cx - w2 / 2, cy - h2 / 2 + h2 * 0.06, w2, h2);
    g.frame(0.0005);
    return `${st.stays ? 'stays in the water' : 'lifted'}, hand short ${st.short.toFixed(2)}`;
  }, [want, Number(lb), Number(cls), at]));
  await p.screenshot({ path: join(root, 'lab/output', `hold-${sp}-${want}-${lb}.jpg`), type: 'jpeg', quality: 88, timeout: 120000 });
  await p.evaluate(() => { const g = window.__game; g.stage.s.camera.clearViewOffset(); for (let i = 0; i < 400 && g.landing(); i++) g.frame(0.05); g.session.phase = 'aim'; });
}
await b.close();
