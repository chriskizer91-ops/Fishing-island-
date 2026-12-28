// Photographs the rods, boats and baits for the shop and the bait box, and keeps them in src/view/pictures.ts:
//   node tools/make-pictures.mjs
// Run it again when one of those models changes (`lab/pictures.ts` takes them).
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const js = (await build({ entryPoints: [join(root, 'lab/pictures.ts')], bundle: true, write: false, format: 'iife', logLevel: 'error' })).outputFiles[0].text;
const b = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage();
p.on('pageerror', (e) => { console.error('PAGE ERROR', String(e)); process.exitCode = 1; });
await p.setContent('<body></body>');
await p.addScriptTag({ content: js });
const made = await p.evaluate(() => window.makePictures());
await b.close();
const lines = Object.entries(made).map(([k, v]) => `  '${k}': '${v}',`).join('\n');
writeFileSync(join(root, 'src/view/pictures.ts'), `/** Pictures of the rods, boats and baits for the shop and the bait box. Made by tools/make-pictures.mjs: do not edit. */\nexport const PICTURES: Record<string, string> = {\n${lines}\n};\n`);
console.log(Object.keys(made).length, 'pictures,', Math.round(lines.length / 1024), 'KB');
