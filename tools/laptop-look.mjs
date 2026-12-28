// Photographs the laptop edition's catch test at chosen moments:
//   node tools/build.mjs --laptop-catch && node tools/laptop-look.mjs [fish] [--at=0.8,1.6,2.4] [--boat=rowboat] [--fishsize=1] [--size=1280x720] [--page=file.html] [--tag=-x]
// Saves lab/output/laptop-<fish><tag>-<n>.jpg.
import { chromium } from 'playwright-core';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const flag = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const fish = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'catfish';
const [W, H] = flag('size', '1280x720').split('x').map(Number);
const b = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: W, height: H } });
p.on('pageerror', (e) => console.log('PAGE ERROR', String(e)));
p.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 1500)));
// (the page must not draw by itself here: it would take all the machine's time)
await p.addInitScript(() => { window.requestAnimationFrame = () => 0; });
await p.goto(pathToFileURL(resolve(flag('page', join(root, 'dist/laptop-catch.html')))).href);
await p.waitForFunction(() => window.__catch?.ready(), null, { timeout: 100000, polling: 200 });
await p.evaluate(([fish, boat, size]) => window.__catch.land({ fish, boat, size }), [fish, flag('boat', 'rowboat'), Number(flag('fishsize', 1))]);
await p.evaluate(() => { document.getElementById('bar').style.display = 'none'; document.getElementById('wait').classList.add('off'); });
let i = 0;
for (const at of flag('at', '0.8,1.6,2.4').split(',').map(Number)) {
  // (the water has a memory: it is run forward step by step, at the speed of the game)
  await p.evaluate((at) => { const c = window.__catch; while (c.stage.t < at) { c.frame(1 / 60); c.picture.step?.(1 / 60); } c.render(0); c.render(0); }, at);
  await p.screenshot({ path: join(root, 'lab/output', `laptop-${fish}${flag('tag', '')}-${i++}.jpg`), type: 'jpeg', quality: 90, timeout: 100000 });
}
console.log('done', i);
await b.close();
