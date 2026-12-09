// Builds the fish gallery (lab/gallery.ts) into ONE file, dist/fish-gallery.html:
// the viewer, three.js, the six fish built in code, the three careful dorado
// models, and all 74 quick picture models with the owner's pictures packed inside.
// It makes the quick models first if they are missing (tools/fish_bake/quick.py).
// Run: node tools/build-gallery.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const quick = join(root, 'dist/quick');
if (!existsSync(join(quick, 'manifest.json'))) {
  console.log('making the quick picture models…');
  execFileSync('python3', ['-I', join(root, 'tools/fish_bake/quick.py')], { stdio: 'inherit' });
}
const manifest = JSON.parse(readFileSync(join(quick, 'manifest.json'), 'utf8'));
const url = (file, type) => `data:${type};base64,${readFileSync(file).toString('base64')}`;
for (const [fish, sizes] of Object.entries(manifest)) {
  for (const s of sizes) {
    s.tex = url(join(quick, fish, `${s.id}.webp`), 'image/webp');
    s.shape = url(join(quick, fish, `${s.id}.h.png`), 'image/png');
  }
}
const dorado = JSON.parse(readFileSync(join(root, 'models/dorado/manifest.json'), 'utf8')).sizes
  .map((s) => ({ id: s.id, length_m: s.length_m, triangles: s.triangles, kb: s.kb }));
const built = await esbuild.build({
  entryPoints: [join(root, 'lab/gallery.ts')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2020'],
  loader: { '.glb': 'binary' },
  define: { __DORADO__: JSON.stringify(dorado) },
  write: false,
  logLevel: 'warning',
});
const safe = (text) => text.replace(/<\/script/gi, '<\\/script');
const html = readFileSync(join(root, 'lab/gallery.html'), 'utf8')
  .replace('/*DATA*/', () => safe(JSON.stringify(manifest)))
  .replace('/*APP*/', () => safe(built.outputFiles[0].text));
const out = join(root, 'dist/fish-gallery.html');
writeFileSync(out, html);
console.log(`built ${out} ${(statSync(out).size / 1048576).toFixed(1)} MB`);
