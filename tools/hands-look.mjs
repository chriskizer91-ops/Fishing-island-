// Takes pictures of the angler's hands in the hands lab (lab/hands-lab.ts).
//
//   node tools/hands-look.mjs                    every view
//   node tools/hands-look.mjs game-hold jaw      just those views
//   [--size=960x600] picture size   [--tag=-x] added to the picture names
//
// Saves lab/output/hands-<view>.jpg and prints what the hands cost (triangles, time to make them).
import * as esbuild from 'esbuild';
import { chromium } from 'playwright-core';
import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'lab/output');
mkdirSync(out, { recursive: true });
const flag = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const words = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const [width, height] = (flag('size') ?? '1280x800').split('x').map(Number);
const tag = flag('tag') ?? '';

const built = await esbuild.build({ entryPoints: [join(root, 'lab/hands-lab.ts')], bundle: true, format: 'iife', target: ['es2020'], write: false, logLevel: 'warning' });
const code = built.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const pagePath = join(out, `hands-lab${tag}.html`);
writeFileSync(pagePath, `<!doctype html><html><head><meta charset="utf-8"><title>Hands lab</title>
<style>html,body{margin:0;height:100%;overflow:hidden}canvas{display:block;width:100vw;height:100vh}</style></head><body><script>${code}</script></body></html>`);

const exe = ['/opt/pw-browsers/chromium', process.env.CHROMIUM_PATH].find((p) => p && existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })).newPage();
let failed = false;
page.on('pageerror', (e) => { failed = true; console.log('PAGE ERROR', e.message); });
page.on('console', (m) => { if (m.type() === 'error' || m.text().startsWith('TIMES')) console.log('console:', m.text()); });
await page.goto('file://' + pagePath);
await page.waitForFunction(() => window.__hands && window.__hands.ready, null, { timeout: 120000 });
const all = await page.evaluate(() => window.__hands.views);
for (const name of words.length ? words : all) {
  if (!all.includes(name)) { console.log(`no view "${name}". Views: ${all.join(', ')}`); failed = true; continue; }
  const r = await page.evaluate((n) => window.__hands.view(n), name);
  if (r !== 'ok') { failed = true; console.log(name, '->', r); continue; }
  const file = join(out, `hands-${name}${tag}.jpg`);
  await page.screenshot({ path: file, type: 'jpeg', quality: 88 });
  console.log('saved', file);
}
console.log(await page.evaluate(() => window.__hands.info()));
await browser.close();
process.exit(failed ? 1 : 0);
