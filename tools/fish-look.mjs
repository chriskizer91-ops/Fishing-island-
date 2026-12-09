// Takes pictures of a fish model in the fish lab (lab/fish-lab.ts), and lays
// them out on one sheet next to the reference picture.
//
//   node tools/fish-look.mjs <fish> [view ...]     e.g.  node tools/fish-look.mjs mahi
//   node tools/fish-look.mjs all                   every registered fish
//   node tools/fish-look.mjs lineup                all of them side by side, to scale
//
// Saves lab/output/<fish>-<view>.png for each view, and lab/output/<fish>-sheet.png:
// the reference picture (if there is one at reference/<fish>.png, .jpg or .webp)
// above the model's flat side view at the same width, then the other views.
import * as esbuild from 'esbuild';
import { chromium } from 'playwright-core';
import { mkdirSync, existsSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'lab/output');
mkdirSync(out, { recursive: true });
const args = process.argv.slice(2);
if (!args.length) {
  console.log('usage: node tools/fish-look.mjs <fish|all|lineup> [view ...]');
  process.exit(1);
}
const which = args[0];
const only = args.slice(1);

const built = await esbuild.build({
  entryPoints: [join(root, 'lab/fish-lab.ts')],
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  write: false,
  logLevel: 'warning',
});
const code = built.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const pagePath = join(out, 'fish-lab.html');
writeFileSync(
  pagePath,
  `<!doctype html><html><head><meta charset="utf-8"><title>Fish lab</title>
<style>html,body{margin:0;height:100%;overflow:hidden;background:#fff}canvas{display:block;width:100vw;height:100vh}</style></head><body><script>${code}</script></body></html>`,
);

const exe = ['/opt/pw-browsers/chromium', process.env.CHROMIUM_PATH].find((p) => p && existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = false;

async function openLab(width, height) {
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })).newPage();
  page.on('pageerror', (e) => {
    failed = true;
    console.log('PAGE ERROR', e.message);
  });
  page.on('console', (m) => {
    if (m.type() === 'error') console.log('console:', m.text());
  });
  await page.goto('file://' + pagePath);
  await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });
  return page;
}

// Flat views are wide and short (a fish is long); the rest are 3:2.
const SHAPE = { plate: [1600, 640], 'plate-far': [1600, 640], top: [1600, 520], belly: [1600, 520], lineup: [2000, 700] };
const sizeOf = (v) => SHAPE[v] ?? (v.startsWith('swim') ? [1600, 720] : [1200, 800]);

const first = await openLab(1200, 800);
const kinds = await first.evaluate(() => window.__lab.kinds);
const allViews = await first.evaluate(() => window.__lab.views);

async function shoot(kind, views) {
  const bySize = new Map();
  for (const v of views) {
    const key = sizeOf(v).join('x');
    bySize.set(key, [...(bySize.get(key) ?? []), v]);
  }
  for (const [key, vs] of bySize) {
    const [w, h] = key.split('x').map(Number);
    const page = w === 1200 && h === 800 ? first : await openLab(w, h);
    for (const v of vs) {
      const r = await page.evaluate(([k, n]) => window.__lab.view(k, n), [kind, v]);
      if (r !== 'ok') {
        failed = true;
        console.log(kind, v, '->', r);
        continue;
      }
      const file = v === 'lineup' ? 'lineup.png' : `${kind}-${v}.png`;
      await page.screenshot({ path: join(out, file) });
      console.log('saved', `lab/output/${file}`);
    }
    if (page !== first) await page.close();
  }
}

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
function dataUrl(path) {
  return `data:${MIME[extname(path).toLowerCase()]};base64,${readFileSync(path).toString('base64')}`;
}

/** One picture with the reference on top and every view below it. */
async function sheet(kind, views) {
  const ref = Object.keys(MIME)
    .map((e) => join(root, 'reference', kind + e))
    .find(existsSync);
  const img = (v) => (existsSync(join(out, `${kind}-${v}.png`)) ? `<figure><img src="${dataUrl(join(out, `${kind}-${v}.png`))}"><figcaption>${v}</figcaption></figure>` : '');
  const wide = ['plate', 'plate-far', 'top', 'belly'].filter((v) => views.includes(v));
  const rest = views.filter((v) => !wide.includes(v));
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;padding:16px;background:#e9e9e9;font:14px system-ui,sans-serif;width:1600px}
h1{font-size:20px;margin:0 0 12px}
figure{margin:0 0 10px;background:#fff;border:1px solid #bbb}
figure img{display:block;width:100%}
figcaption{padding:3px 8px;background:#333;color:#fff;font-size:12px}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
</style></head><body><h1>${kind}</h1>
${ref ? `<figure><img src="${dataUrl(ref)}"><figcaption>reference picture</figcaption></figure>` : '<p>(no reference picture at reference/' + kind + '.png)</p>'}
${wide.map(img).join('\n')}
<div class="grid">${rest.map(img).join('\n')}</div>
</body></html>`;
  const sheetPage = join(out, `${kind}-sheet.html`);
  writeFileSync(sheetPage, html);
  const page = await (await browser.newContext({ viewport: { width: 1632, height: 900 }, deviceScaleFactor: 1 })).newPage();
  await page.goto('file://' + sheetPage);
  await page.screenshot({ path: join(out, `${kind}-sheet.png`), fullPage: true });
  await page.close();
  console.log('saved', `lab/output/${kind}-sheet.png`);
}

if (which === 'lineup') {
  await shoot('', ['lineup']);
} else {
  const list = which === 'all' ? kinds : [which];
  for (const kind of list) {
    if (!kinds.includes(kind)) {
      console.log(`no fish called "${kind}". Registered: ${kinds.join(', ')}`);
      failed = true;
      continue;
    }
    console.log('info', JSON.stringify(await first.evaluate((k) => window.__lab.info(k), kind)));
    const views = only.length ? only : allViews;
    await shoot(kind, views);
    if (!only.length) await sheet(kind, views);
  }
}
await browser.close();
process.exit(failed ? 1 : 0);
