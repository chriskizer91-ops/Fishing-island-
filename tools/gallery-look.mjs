// Takes pictures of the fish gallery (dist/fish-gallery.html) in a test browser, to check the models.
//   node tools/gallery-look.mjs                 the largest quick model of every fish, three-quarter and above
//   node tools/gallery-look.mjs bass marlin     only those fish, every size
//   --method=code|careful|quick   --views=quarter,above,front,side
// Saves lab/output/gallery-<fish>-<size>-<method>-<view>.png and one sheet, lab/output/gallery-sheet.jpg.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'lab/output');
mkdirSync(out, { recursive: true });
const args = process.argv.slice(2);
const opt = (name, fallback) => (args.find((a) => a.startsWith(`--${name}=`)) ?? `--${name}=${fallback}`).split('=')[1];
const named = args.filter((a) => !a.startsWith('--'));
const method = opt('method', 'quick');
const views = opt('views', 'quarter,above').split(',');

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(pathToFileURL(join(root, 'dist/fish-gallery.html')).href);
await page.waitForFunction(() => window.__gallery?.ready(), null, { timeout: 120000 });
const all = await page.evaluate(() => window.__gallery.fish());
const shots = [];
for (const fish of named.length ? named : all) {
  const methods = await page.evaluate((f) => window.__gallery.methods(f), fish);
  if (!methods.includes(method)) continue;
  const sizes = await page.evaluate(([f, m]) => window.__gallery.sizes(f, m), [fish, method]);
  for (const size of named.length ? sizes : sizes.slice(-1)) {
    for (const view of views) {
      await page.evaluate(([f, m, s, v]) => window.__gallery.pick(f, m, s, v), [fish, method, size, view]);
      await page.waitForFunction(() => window.__gallery.ready(), null, { timeout: 120000 });
      await page.waitForTimeout(700);
      const file = join(out, `gallery-${fish}-${size}-${method}-${view}.png`);
      await page.locator('#stage').screenshot({ path: file });
      shots.push(file);
    }
  }
}
await browser.close();
const py = `
import sys
from PIL import Image
files = sys.argv[2:]
cols = 4
W, H = 500, 380
sheet = Image.new('RGB', (cols * W, ((len(files) + cols - 1) // cols) * H), (40, 40, 40))
for i, f in enumerate(files):
    im = Image.open(f).convert('RGB'); im.thumbnail((W, H))
    sheet.paste(im, ((i % cols) * W, (i // cols) * H))
sheet.save(sys.argv[1], quality=82)
`;
execFileSync('python3', ['-I', '-c', py, join(out, 'gallery-sheet.jpg'), ...shots]);
console.log(`${shots.length} pictures, sheet at ${join(out, 'gallery-sheet.jpg')}`);
console.log(errors.length ? `page errors:\n${errors.join('\n')}` : 'no page errors');
process.exit(errors.length ? 1 : 0);
