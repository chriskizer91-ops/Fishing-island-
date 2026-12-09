// Builds the method comparison page (lab/compare.ts) into dist/compare/:
// index.html, app.js (the viewer, both fish and three.js) and pictures/ (the
// owner's pictures, made small). Run: node tools/build-compare.mjs
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist/compare');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'pictures'), { recursive: true });

const manifest = JSON.parse(readFileSync(join(root, 'models/dorado/manifest.json'), 'utf8'));
const dorado = manifest.sizes.map((s) => ({ id: s.id, length_m: s.length_m, triangles: s.triangles, kb: s.kb }));
await esbuild.build({
  entryPoints: [join(root, 'lab/compare.ts')],
  outfile: join(out, 'app.js'),
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2020'],
  loader: { '.glb': 'binary' },
  define: { __DORADO__: JSON.stringify(dorado) },
  logLevel: 'warning',
});
copyFileSync(join(root, 'lab/compare.html'), join(out, 'index.html'));

// the owner's pictures, 1200 px wide, see-through background kept
const sizes = { arapaima: ['baby', 'medium', 'large', 'massive', 'supermassive'], dorado: dorado.map((s) => s.id) };
const py = `
import sys
from PIL import Image
src, dst = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGBA')
w = 1200
im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
im.save(dst, 'WEBP', quality=86)
`;
for (const [kind, ids] of Object.entries(sizes)) {
  for (const id of ids) execFileSync('python3', ['-I', '-c', py, join(root, 'reference', kind, `${id}.png`), join(out, 'pictures', `${kind}-${id}.webp`)]);
}
console.log('built', out);
