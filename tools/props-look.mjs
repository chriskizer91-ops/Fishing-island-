// Takes pictures of the angler, rods, line, float and boats in the props lab (lab/props-lab.ts).
//
//   node tools/props-look.mjs                 every view
//   node tools/props-look.mjs game-fight raft-game     just those views
//   node tools/props-look.mjs list            the names of the views
//
// Saves lab/output/props-<view>.png, and prints what each picture cost to draw
// (triangles and draw calls, including the lab's own flat sea and sand: 2 to 3 calls, 4 to 6 triangles).
import * as esbuild from 'esbuild';
import { chromium } from 'playwright-core';
import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'lab/output');
mkdirSync(out, { recursive: true });
const words = process.argv.slice(2);

const built = await esbuild.build({
  entryPoints: [join(root, 'lab/props-lab.ts')],
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  write: false,
  logLevel: 'warning',
});
const code = built.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const pagePath = join(out, 'props-lab.html');
writeFileSync(
  pagePath,
  `<!doctype html><html><head><meta charset="utf-8"><title>Props lab</title>
<style>html,body{margin:0;height:100%;overflow:hidden;background:#fff}canvas{display:block;width:100vw;height:100vh}</style></head><body><script>${code}</script></body></html>`,
);

const exe = ['/opt/pw-browsers/chromium', process.env.CHROMIUM_PATH].find((p) => p && existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = false;
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
page.on('pageerror', (e) => {
  failed = true;
  console.log('PAGE ERROR', e.message);
});
page.on('console', (m) => {
  if (m.type() === 'error') console.log('console:', m.text());
});
await page.goto('file://' + pagePath);
await page.waitForFunction(() => window.__props && window.__props.ready, null, { timeout: 180000 });

const all = await page.evaluate(() => window.__props.views);
if (words[0] === 'list') {
  console.log(all.join('\n'));
  await browser.close();
  process.exit(0);
}
const list = words.length ? words : all;
const table = [];
for (const name of list) {
  if (!all.includes(name)) {
    console.log(`no view called "${name}". Views: ${all.join(', ')}`);
    failed = true;
    continue;
  }
  const [w, h] = await page.evaluate((n) => window.__props.shape(n), name);
  await page.setViewportSize({ width: w, height: h });
  const r = await page.evaluate((n) => window.__props.view(n), name);
  if (r !== 'ok') {
    failed = true;
    console.log(name, '->', r);
    continue;
  }
  await page.screenshot({ path: join(out, `props-${name}.png`) });
  const info = await page.evaluate(() => window.__props.info());
  table.push({ view: name, triangles: info.triangles, 'draw calls': info.drawCalls });
  console.log('saved', `lab/output/props-${name}.png`);
}
console.table(table);
await browser.close();
process.exit(failed ? 1 : 0);
