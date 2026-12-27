// Takes pictures of a fish model in the fish lab (lab/fish-lab.ts), and lays
// them out on sheets next to the reference pictures.
//
//   node tools/fish-look.mjs <fish> [class ...] [view ...] [--swim | --hero] [--size=WxH]
//   node tools/fish-look.mjs all                   every registered fish
//   node tools/fish-look.mjs lineup                all of them side by side, to scale
//   node tools/fish-look.mjs lab/kitdemo.ts [...]  a species file that is not in the game's list (e.g. a test
//                                                  fish in lab/): every SpeciesDef it exports is added under the
//                                                  file's name (here "kitdemo"), then it works like any fish
//
// e.g.  node tools/fish-look.mjs arapaima                      everything (slow: every class, every view)
//       node tools/fish-look.mjs arapaima classes              the classes stacked like the owner's plate
//       node tools/fish-look.mjs arapaima plate head           those views, for every class
//       node tools/fish-look.mjs arapaima massive plate head   ... for one class
//       node tools/fish-look.mjs arapaima baby water --hero    at a chosen level of detail
//
// Views are the lab's (plate, plate-far, top, belly, front, threeq, threeq-back,
// head, jaw, mid, tail, swim-0..3, water) plus `classes`. Close views are taken of
// the 'hero' build and `water` of the 'swim' build, unless --swim or --hero says otherwise.
//
// Saves lab/output/<fish>-<class>-<view>.png (with -swim or -hero added when
// the detail was chosen by hand), lab/output/<fish>-classes.png, and, on a full run:
//   lab/output/<fish>-sheet.png           the classes, then each class's reference picture above its plate view
//   lab/output/<fish>-<class>-sheet.png   every view of one class under its reference picture
//   lab/output/<fish>-stats.json          triangles, texture sizes and build times
// A reference picture is reference/<fish>/<class>.png (one per class) or
// reference/<fish>.png (one plate for the species); .jpg and .webp also work.
import * as esbuild from 'esbuild';
import { chromium } from 'playwright-core';
import { mkdirSync, existsSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, join, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'lab/output');
mkdirSync(out, { recursive: true });
const args = process.argv.slice(2);
const flags = args.filter((a) => a.startsWith('--'));
const words = args.filter((a) => !a.startsWith('--'));
if (!words.length) {
  console.log('usage: node tools/fish-look.mjs <fish|all|lineup> [class ...] [view ...] [--swim|--hero]');
  process.exit(1);
}
// a species file given by its path: add it to the lab under the file's name
let which = words[0];
let extraFile = null;
if (/\.ts$/.test(which)) {
  extraFile = resolve(process.cwd(), which);
  if (!existsSync(extraFile)) {
    console.log(`no such file: ${which}`);
    process.exit(1);
  }
  which = extraFile.replace(/^.*[\\/]/, '').replace(/\.ts$/, '');
}
const forced = flags.includes('--swim') ? 'swim' : flags.includes('--hero') ? 'hero' : undefined;
// --size=3200x1280 makes the pictures asked for by name that many pixels (for a closer look at one view)
const sizeFlag = flags.find((f) => f.startsWith('--size='));
const forcedSize = sizeFlag ? sizeFlag.slice(7).split('x').map(Number) : undefined;

const entry = extraFile
  ? {
      stdin: {
        contents: `import '${join(root, 'lab/fish-lab.ts').replace(/\\/g, '/')}';
import { registerSpecies } from '${join(root, 'src/fish/kit.ts').replace(/\\/g, '/')}';
import * as extra from '${extraFile.replace(/\\/g, '/')}';
for (const v of Object.values(extra)) if (v && typeof v === 'object' && 'form' in v && 'classes' in v) registerSpecies(${JSON.stringify(which)}, v);`,
        resolveDir: root,
        loader: 'ts',
      },
    }
  : { entryPoints: [join(root, 'lab/fish-lab.ts')] };
const built = await esbuild.build({
  ...entry,
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  write: false,
  logLevel: 'warning',
});
const code = built.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const pagePath = join(out, `fish-lab-${process.pid}.html`);
writeFileSync(
  pagePath,
  `<!doctype html><html><head><meta charset="utf-8"><title>Fish lab</title>
<style>html,body{margin:0;height:100%;overflow:hidden;background:#fff}canvas{display:block;width:100vw;height:100vh}</style></head><body><script>${code}</script></body></html>`,
);

const exe = ['/opt/pw-browsers/chromium', process.env.CHROMIUM_PATH].find((p) => p && existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = false;

const page = await (await browser.newContext({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 1 })).newPage();
page.on('pageerror', (e) => {
  failed = true;
  console.log('PAGE ERROR', e.message);
});
page.on('console', (m) => {
  if (m.type() === 'error') console.log('console:', m.text());
});
await page.goto('file://' + pagePath);
await page.waitForFunction(() => window.__lab && window.__lab.ready, null, { timeout: 180000 });

// Flat views are wide and short (a fish is long); the rest are 3:2.
const SHAPE = { plate: [1600, 640], 'plate-far': [1600, 640], top: [1600, 520], belly: [1600, 520], lineup: [2000, 700] };
const sizeOf = (v) => SHAPE[v] ?? (v.startsWith('swim') ? [1600, 720] : [1200, 800]);

const kinds = await page.evaluate(() => window.__lab.kinds);
const allViews = await page.evaluate(() => window.__lab.views);

/** One picture: the lab follows the window, so the same page takes every shape. */
async function shoot(kind, view, cls, detail, file, size) {
  const [w, h] = size ?? forcedSize ?? sizeOf(view);
  await page.setViewportSize({ width: w, height: h });
  const r = await page.evaluate(([k, n, c, d]) => window.__lab.view(k, n, c ?? undefined, d ?? undefined), [kind, view, cls ?? null, detail ?? null]);
  if (r !== 'ok') {
    failed = true;
    console.log(kind, cls ?? '', view, '->', r);
    return false;
  }
  await page.screenshot({ path: join(out, file) });
  console.log('saved', `lab/output/${file}`);
  return true;
}

const tag = (detail) => (detail ? `-${detail}` : '');
const fileOf = (kind, cls, view, detail) => `${kind}-${cls}-${view}${tag(detail)}.png`;

async function shootClasses(kind, detail) {
  const aspect = await page.evaluate((k) => window.__lab.classesShape(k), kind);
  const file = `${kind}-classes${tag(detail)}.png`;
  await shoot(kind, 'classes', null, detail, file, [1600, Math.round(1600 / aspect)]);
  return file;
}

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
function dataUrl(path) {
  return `data:${MIME[extname(path).toLowerCase()]};base64,${readFileSync(path).toString('base64')}`;
}
/** The reference picture for one class (reference/<fish>/<class>.png), or for the species (reference/<fish>.png). */
function refFor(kind, cls) {
  const tries = [...(cls ? Object.keys(MIME).map((e) => join(root, 'reference', kind, cls + e)) : []), ...Object.keys(MIME).map((e) => join(root, 'reference', kind + e))];
  return tries.find(existsSync);
}

const CSS = `body{margin:0;padding:16px;background:#e9e9e9;font:14px system-ui,sans-serif;width:1600px}
h1{font-size:20px;margin:0 0 12px}h2{font-size:16px;margin:18px 0 8px}
figure{margin:0 0 10px;background:#fff;border:1px solid #bbb}
figure img{display:block;width:100%}
figure.ref{background:#fff}
figcaption{padding:3px 8px;background:#333;color:#fff;font-size:12px}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.pair{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}
p.none{color:#666;margin:0 0 8px}`;
const fig = (file, caption, cls = '') => (existsSync(join(out, file)) ? `<figure class="${cls}"><img src="${dataUrl(join(out, file))}"><figcaption>${caption}</figcaption></figure>` : '');
const refFig = (kind, cls) => {
  const ref = refFor(kind, cls);
  return ref
    ? `<figure class="ref"><img src="${dataUrl(ref)}"><figcaption>reference picture: ${ref.slice(root.length + 1)}</figcaption></figure>`
    : `<p class="none">(no reference picture at reference/${kind}/${cls}.png or reference/${kind}.png)</p>`;
};
async function saveSheet(name, html) {
  const sheetPage = join(out, `${name}.html`);
  writeFileSync(sheetPage, `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>${html}</body></html>`);
  const p = await (await browser.newContext({ viewport: { width: 1632, height: 900 }, deviceScaleFactor: 1 })).newPage();
  await p.goto('file://' + sheetPage);
  await p.screenshot({ path: join(out, `${name}.png`), fullPage: true });
  await p.close();
  console.log('saved', `lab/output/${name}.png`);
}

/** One class: its reference picture, its plate right below, then every other view. */
async function classSheet(kind, cls, views) {
  const wide = ['plate', 'plate-far', 'top', 'belly'].filter((v) => views.includes(v));
  const rest = views.filter((v) => !wide.includes(v));
  const extra = ['plate', 'head', 'threeq', 'swim-1'].map((v) => fig(fileOf(kind, cls, v, 'swim'), `${v} (swim build)`)).join('\n');
  await saveSheet(
    `${kind}-${cls}-sheet`,
    `<h1>${kind} · ${cls}</h1>${refFig(kind, cls)}
${wide.map((v) => fig(fileOf(kind, cls, v), v)).join('\n')}
<div class="grid">${rest.map((v) => fig(fileOf(kind, cls, v), v === 'water' ? 'water (swim build)' : v)).join('\n')}</div>
<h2>The light build used for fish in the water</h2><div class="grid">${extra}</div>`,
  );
}

/** The species: the classes stacked like the owner's plate, then each class's reference picture right above its plate view. */
async function speciesSheet(kind, classes) {
  const whole = refFor(kind, null);
  await saveSheet(
    `${kind}-sheet`,
    `<h1>${kind}</h1>
${whole ? `<figure class="ref"><img src="${dataUrl(whole)}"><figcaption>reference picture: ${whole.slice(root.length + 1)}</figcaption></figure>` : ''}
${fig(`${kind}-classes.png`, 'classes, smallest to largest (hero build)')}
${fig(`${kind}-classes-swim.png`, 'classes (swim build, as used in the water)')}
${classes.map((c) => `<h2>${c}</h2>${refFor(kind, c) && refFor(kind, c) !== whole ? refFig(kind, c) : whole ? '' : refFig(kind, c)}${fig(fileOf(kind, c, 'plate'), `${c}: plate`)}`).join('\n')}`,
  );
}

if (which === 'lineup') {
  await shoot('', 'lineup', null, null, 'lineup.png');
} else {
  const list = which === 'all' ? kinds : [which];
  for (const kind of list) {
    if (!kinds.includes(kind)) {
      console.log(`no fish called "${kind}". Registered: ${kinds.join(', ')}`);
      failed = true;
      continue;
    }
    const classes = await page.evaluate((k) => window.__lab.classes(k), kind);
    const rest = words.slice(1);
    const pickedClasses = rest.filter((w) => classes.includes(w));
    const pickedViews = rest.filter((w) => !classes.includes(w));
    const bad = pickedViews.filter((v) => v !== 'classes' && !allViews.includes(v));
    if (bad.length) {
      console.log(`not a class or a view of ${kind}: ${bad.join(', ')}.\n  classes: ${classes.join(', ')}\n  views: ${allViews.join(', ')}, classes`);
      failed = true;
      continue;
    }
    const full = !rest.length;
    const useClasses = pickedClasses.length ? pickedClasses : classes;
    const views = pickedViews.length ? pickedViews : allViews;

    if (full || pickedViews.includes('classes')) {
      await shootClasses(kind, forced);
      if (full) await shootClasses(kind, 'swim');
    }
    const stats = [];
    for (const cls of useClasses) {
      for (const v of views) {
        if (v === 'classes') continue;
        await shoot(kind, v, cls, forced, fileOf(kind, cls, v, forced));
      }
      if (full) {
        // the light build next to the hero, for a few telling views
        for (const v of ['plate', 'head', 'threeq', 'swim-1']) await shoot(kind, v, cls, 'swim', fileOf(kind, cls, v, 'swim'));
        for (const d of ['hero', 'swim']) stats.push(await page.evaluate(([k, c, dd]) => window.__lab.info(k, c, dd), [kind, cls, d]));
        await classSheet(kind, cls, views);
      } else {
        const d = forced ?? (views.every((v) => v === 'water') ? 'swim' : 'hero');
        if (views.some((v) => v !== 'classes')) console.log('info', JSON.stringify(await page.evaluate(([k, c, dd]) => window.__lab.info(k, c, dd), [kind, cls, d])));
      }
    }
    if (full) {
      writeFileSync(join(out, `${kind}-stats.json`), JSON.stringify(stats, null, 2));
      console.table(stats.map((s) => ({ class: s.cls, detail: s.detail, triangles: s.triangles, texture: s.texture, 'mesh ms': s.meshMs, 'paint ms': s.paintMs })));
      await speciesSheet(kind, classes);
    }
  }
}
await browser.close();
process.exit(failed ? 1 : 0);
