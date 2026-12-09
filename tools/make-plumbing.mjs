// Gathers the "plumbing" into one file to hand to another project or session:
// the code that makes the water, sky and islands look the way they do, and the
// code that builds a fish and makes it swim. No game rules, no boats, no menus.
//
//   node tools/make-plumbing.mjs      writes dist/fishing-island-plumbing.md
//
// The file is every source file whole, one after another, each under its own
// path, with a short guide on top. Nothing is rewritten, so it can be split
// back into files exactly.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const PARTS = [
  {
    title: 'Part 1. Water, sky, daylight and land',
    about:
      'Start at `src/world/world.ts`: `createWorld(renderer)` makes the scene, and the game calls `world.update(dt)` then `world.render(camera)` every frame. `ocean.ts` is the sea (waves, colour, see-through near you so fish show from above). `sky.ts` and `daylight.ts` are the sky and the time of day. `land.ts` shapes the home island, the river banks and the lake shore; `plants.ts` is the palms, bushes, mangroves and jungle; `sandMaterial.ts`, `paint.ts` and `noise.ts` are the sand and the small helpers they share.',
    files: ['src/world/world.ts', 'src/world/ocean.ts', 'src/world/sky.ts', 'src/world/daylight.ts', 'src/world/land.ts', 'src/world/plants.ts', 'src/world/sandMaterial.ts', 'src/world/paint.ts', 'src/world/noise.ts'],
  },
  {
    title: 'Part 2. Building a fish and making it swim',
    about:
      'Start at `src/fish/kit.ts`: `fishModel(kind, sizeClass, detail)` builds a fish and `wiggle(fish, time, amount)` makes it swim (0 still, 0.3 cruising, 1 thrashing); the swimming itself is a small piece of shader code in that file that bends the body from head to tail. `form.ts` explains how a fish is described. `shape.ts` turns the description into the body and fins, `skin.ts` paints it, `extras.ts` adds open mouths, teeth and whiskers, and `paintkit.ts` is the shared maths and colour helpers.',
    files: ['src/fish/kit.ts', 'src/fish/form.ts', 'src/fish/shape.ts', 'src/fish/skin.ts', 'src/fish/extras.ts', 'src/fish/paintkit.ts'],
  },
  {
    title: 'Part 3. One fish as a worked example, and fish placed in the water',
    about:
      '`species/arapaima.ts` is one complete fish description (the other five in the repo follow the same pattern). `species/index.ts` is the list that tells the kit which fish exist. `view/swimmers.ts` puts fish in the water under the surface, turns them and calls `wiggle` each frame.',
    files: ['src/fish/species/arapaima.ts', 'src/fish/species/index.ts', 'src/view/swimmers.ts'],
  },
];

let out = `# Fishing Island: the plumbing

The code that makes the water, sky and islands look the way they do, and the code that builds a fish and makes it swim. It is taken whole from the Fishing Island repo. Most of the water, sky and land began in Sandcastle Cays (the sailboat game) with touches from Raft Simulation; the note at the top of each file says what came from where.

**What is not in here:** the game's rules, the angler, rods, boats, menus and sounds.

**What it needs:** three.js (version 0.186 was used) and TypeScript. Each section below is one file; its heading is the path it lives at. To use it, save each section as that file.

**Loose ends if you lift it out of the game:**
- \`src/world/world.ts\` and \`src/view/swimmers.ts\` borrow a few names from the game's rules (\`../game/places\`, \`../game/catch\`, \`../game/session\`): the list of places, and what a fish in the water is. Replace those with your own.
- \`src/fish/species/index.ts\` lists six fish; only the Arapaima's file is included here, so remove the other five lines or bring their files from the repo.

**The shortest way to see it work:**

\`\`\`ts
import * as THREE from 'three';
import { createWorld } from './src/world/world';
import { fishModel, wiggle } from './src/fish/kit';
import './src/fish/species/index';

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
const world = createWorld(renderer);            // sea, sky, daylight, land
const camera = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, 0.1, 4000);
camera.position.set(0, 6, 8);
camera.lookAt(0, 0, -12);

const fish = fishModel('arapaima', 'medium', 'swim');   // head points along +X
fish.position.set(0, -0.6, -12);                          // 0.6 m under the surface
world.scene.add(fish);

let time = 0;
function frame() {
  time += 1 / 60;
  wiggle(fish, time, 0.3);      // swim
  world.update(1 / 60);         // waves, leaves, daylight
  world.render(camera);
  requestAnimationFrame(frame);
}
frame();
\`\`\`

## Contents
`;
for (const part of PARTS) {
  out += `- ${part.title}\n`;
  for (const f of part.files) out += `  - \`${f}\`\n`;
}
let lines = 0;
for (const part of PARTS) {
  out += `\n---\n\n# ${part.title}\n\n${part.about}\n`;
  for (const f of part.files) {
    const text = readFileSync(join(root, f), 'utf8').replace(/\s+$/, '');
    if (text.includes('`````')) throw new Error(`${f} contains a five-backtick run; the fence below would break`);
    lines += text.split('\n').length;
    out += `\n## \`${f}\`\n\n\`\`\`\`\`ts\n${text}\n\`\`\`\`\`\n`;
  }
}
mkdirSync(join(root, 'dist'), { recursive: true });
const file = join(root, 'dist/fishing-island-plumbing.md');
writeFileSync(file, out);
console.log(`wrote ${file}: ${PARTS.reduce((n, p) => n + p.files.length, 0)} files, ${lines} lines of code, ${Math.round(out.length / 1024)} KB`);
