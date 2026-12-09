// Builds the game into one file: dist/fishing-island.html (everything inside it).
// Run: node tools/build.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const built = await esbuild.build({
  entryPoints: [join(root, 'src/main.ts')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2020'],
  write: false,
  logLevel: 'warning',
});
const code = built.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const page = readFileSync(join(root, 'src/index.html'), 'utf8').replace('/*__APP__*/', () => code);
mkdirSync(join(root, 'dist'), { recursive: true });
const out = join(root, 'dist/fishing-island.html');
writeFileSync(out, page);
console.log('built', out, Math.round(page.length / 1024) + ' KB');
