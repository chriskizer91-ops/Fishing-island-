// Builds the game into one file: dist/fishing-island.html (everything inside it).
// Run: node tools/build.mjs [--out=some/other/page.html]
// --laptop-catch builds the laptop edition's catch test instead (src/laptop/, tools/laptop-plugin.mjs): dist/laptop-catch.html
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { laptop } from './laptop-plugin.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const laptopCatch = process.argv.includes('--laptop-catch');
const built = await esbuild.build({
  entryPoints: [join(root, laptopCatch ? 'src/laptop/entry.ts' : 'src/entry.ts')],
  plugins: laptopCatch ? [laptop(root)] : [],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2020'],
  write: false,
  logLevel: 'warning',
});
const code = built.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

// The picture fish: every species with no code-built model gets its quick picture model packed in
// (tools/fish_bake/quick.py makes them from reference/; for_game.py makes the smaller copies the game uses).
const speciesFile = [laptopCatch && 'src/laptop/fish/species/index.ts', 'src/fish/species/index.ts'].filter(Boolean).map((f) => join(root, f)).find(existsSync);
const coded = new Set([...readFileSync(speciesFile, 'utf8').matchAll(/^registerSpecies\('(\w+)'/gm)].map((m) => m[1]));
let pictures = {};
try {
  const quick = join(root, 'dist/quick');
  if (!existsSync(join(quick, 'manifest.json'))) {
    console.log('making the quick picture models…');
    execFileSync('python3', ['-I', join(root, 'tools/fish_bake/quick.py')], { stdio: 'inherit' });
  }
  const manifest = JSON.parse(readFileSync(join(quick, 'manifest.json'), 'utf8'));
  const wanted = Object.keys(manifest).filter((f) => !coded.has(f));
  execFileSync('python3', ['-I', join(root, 'tools/fish_bake/for_game.py'), ...wanted], { stdio: 'inherit' });
  const url = (file, type) => `data:${type};base64,` + readFileSync(file).toString('base64');
  for (const fish of wanted) {
    pictures[fish] = manifest[fish].map(({ id, w, h, grid, thick, fills, flat }) => ({
      id, w, h, grid, thick, fills, flat,
      tex: url(join(root, 'dist/quick-game', fish, `${id}.webp`), 'image/webp'),
      shape: url(join(quick, fish, `${id}.h.png`), 'image/png'),
    }));
  }
} catch (e) {
  pictures = {};
  console.warn('NO PICTURE FISH in this build (only the code-built fish will be in it):', String(e.message ?? e).split('\n')[0]);
}
const packed = 'window.__PICTURE_FISH=' + JSON.stringify(pictures).replace(/</g, '\\u003c') + ';';

// the fisherman of the landing (tools/angler_bake/ makes him)
const angler = 'window.__ANGLER="' + readFileSync([laptopCatch && 'models/angler/laptop.glb', 'models/angler/angler.glb'].filter(Boolean).map((f) => join(root, f)).find(existsSync)).toString('base64') + '";';
const page = readFileSync(join(root, laptopCatch ? 'src/laptop/catch.html' : 'src/index.html'), 'utf8').replace('/*__PICTURES__*/', () => packed + angler).replace('/*__APP__*/', () => code);
mkdirSync(join(root, 'dist'), { recursive: true });
const out = resolve(process.argv.find((a) => a.startsWith('--out='))?.slice(6) ?? join(root, laptopCatch ? 'dist/laptop-catch.html' : 'dist/fishing-island.html'));
writeFileSync(out, page);
console.log('built', out, Math.round(page.length / 1024) + ' KB', `(${Object.keys(pictures).length} picture fish packed in)`);
