// Photographs the fisherman on his own (lab/angler-lab.ts):  node tools/angler-look.mjs rest:front rod:eyes open:hands ...
// Each is pose:view; the poses and views are at the end of the lab file. Saves lab/output/angler-<pose>-<view>.png
import * as esbuild from 'esbuild';
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), out = join(root, 'lab/output');
mkdirSync(out, { recursive: true });
const js = (await esbuild.build({ entryPoints: [join(root, 'lab/angler-lab.ts')], bundle: true, format: 'iife', write: false, logLevel: 'warning' })).outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const page$ = join(out, `angler-lab-${process.pid}.html`);
writeFileSync(page$, `<!doctype html><body style="margin:0"><script>window.__ANGLER="${readFileSync(join(root, 'models/angler/angler.glb')).toString('base64')}"</script><script>${js}</script>`);
const browser = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 900, height: 900 } });
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
page.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 800)));
await page.goto('file://' + page$);
await page.waitForFunction(() => !!window.__lab, null, { timeout: 60000 });
for (const s of process.argv.slice(2)) {
  const [pose, view] = s.split(':');
  console.log(s, await page.evaluate(([p, v]) => window.__lab(p, v, 900, 900), [pose, view]));
  await page.screenshot({ path: join(out, `angler-${pose}-${view}.png`), timeout: 60000 });
}
console.log('posing him once takes', (await page.evaluate(() => window.__cost())).toFixed(2), 'ms');
await browser.close();
