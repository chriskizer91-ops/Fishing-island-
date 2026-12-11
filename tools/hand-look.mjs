// Photographs the gloved hands of the catch close-up on their own (lab/hand-lab.ts), four views on one picture.
//
//   node tools/hand-look.mjs [hands|rod|jaw|one|grip] [pose]
//
// Saves lab/output/hands-<view>.png (see lab/hand-lab.ts for what each shows). Compare with the owner's video, reference/videos/catch-landing.mp4.
import * as esbuild from 'esbuild';
import { chromium } from 'playwright-core';
import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'lab/output');
mkdirSync(out, { recursive: true });
const mode = process.argv[2] ?? 'hands';
const query = process.argv[3] ? `?pose=${process.argv[3]}` : '';
const built = await esbuild.build({ entryPoints: [join(root, 'lab/hand-lab.ts')], bundle: true, format: 'iife', target: ['es2020'], write: false, logLevel: 'warning' });
const code = built.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const pagePath = join(out, 'hand-lab.html');
writeFileSync(pagePath, `<!doctype html><html><head><meta charset="utf-8"><title>Hand lab</title><style>html,body{margin:0;background:#000}canvas{display:block}</style></head><body><script>${code}</script></body></html>`);
const exe = ['/opt/pw-browsers/chromium', process.env.CHROMIUM_PATH].find((p) => p && existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })).newPage();
let failed = false;
page.on('console', (m) => { if (/ms/.test(m.text())) console.log(m.text()); });
page.on('pageerror', (e) => { failed = true; console.log('PAGE ERROR', e.message); });
await page.goto('file://' + pagePath + query + '#' + mode);
await page.waitForFunction(() => window.__hand && window.__hand.ready, null, { timeout: 120000 });
const labels = await page.evaluate(() => window.__hand.views);
const madeIn = await page.evaluate(() => window.__hand.built);
if (madeIn) console.log('built the hand:', madeIn);
await page.screenshot({ path: join(out, `hands-${mode}.png`) });
console.log(`saved lab/output/hands-${mode}.png:`, labels.join(' | '));
await browser.close();
process.exit(failed ? 1 : 0);
