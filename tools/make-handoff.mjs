// Packs the whole game up to hand to someone (or something) that has never
// seen this repo: another AI model, another developer.
//
//   npm run build && node tools/make-handoff.mjs
//
// Writes two things into dist/:
//   fishing-island-handoff.md    one document: a guide, the design documents,
//                                and every source file of the game, whole
//   fishing-island-source.zip    the same as real files, ready to build, with
//                                the built game (fishing-island.html) inside
// The reference pictures (81 MB) are left out of both; the owner has them.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(root, f), 'utf8').replace(/\s+$/, '');
const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
const under = (dir, ext = /\.(ts|js|html)$/) => tracked.filter((f) => f.startsWith(dir) && ext.test(f)).sort();

// Too big and unreadable to print in a document: the angler's body, a ready-made
// figure with its pictures packed inside as numbers. It is in the zip.
const PACKED = new Set(['src/props/castaway/castaway-man-A.js']);

const PARTS = [
  {
    title: 'Part 1. The design: what the game is and what was decided',
    about: 'Written for the owner, in plain language. `WEIGHT-RULES.md` is the owner\'s own document and `DECISIONS.md` records what he has decided; treat both as fixed. `GAME-RULES.md` is the agreed rulebook. `IDEAS.md` is wanted but not built. `SOURCES.md` says which code came from which of his earlier games.',
    files: ['CLAUDE.md', 'docs/DECISIONS.md', 'docs/WEIGHT-RULES.md', 'docs/GAME-RULES.md', 'docs/IDEAS.md', 'docs/SOURCES.md'],
  },
  {
    title: 'Part 2. The rules as code (no drawing in any of it)',
    about: 'Start at `session.ts`: one fishing session from cast to catch card, driven by `stepSession(session, dt, input, rng)`. `catch.ts` is the twenty fish, their weights, size classes, the journal and the catch card. `tackle.ts` is rods and boats, `places.ts` the nine places, `spawn.ts` what is in the water, `cast.ts` casting, `fight.ts` reeling in, `money.ts` prices. The tests in Part 9 are the best statement of what these must do.',
    files: under('src/game/'),
  },
  {
    title: 'Part 3. The game screen and the menus',
    about: '`main.ts` joins everything: it reads the mouse, touch and keys, steps the session, and moves the camera, angler, line, float and fish to match. `index.html` is the page and its styling. `ui/hud.ts` is the strip of facts, the reel slider, the catch card and the Places, Rods and Journal panels. `view/swimmers.ts` draws the fish in the water; `view/card.ts` is the 3D fish on the catch card.',
    files: ['src/entry.ts', 'src/main.ts', 'src/index.html', ...under('src/ui/'), ...under('src/view/')],
  },
  {
    title: 'Part 4. Water, sky, daylight and land',
    about: 'Start at `world.ts`: `createWorld(renderer)` makes the scene; the game calls `world.update(dt)` then `world.render(camera)` each frame. `ocean.ts` is the water, see-through near you so fish show from above. `land.ts` shapes the home island, river banks and lake shore; `plants.ts` is palms, mangroves and jungle.',
    files: ['src/world/world.ts', ...under('src/world/').filter((f) => f !== 'src/world/world.ts')],
  },
  {
    title: 'Part 5. Building a fish and making it swim',
    about: 'Start at `kit.ts`: `fishModel(kind, sizeClass, detail)` builds a fish and `wiggle(fish, time, amount)` makes it swim. `form.ts` explains, at its top, how a fish is described. `shape.ts` makes the body and fins, `skin.ts` paints them, `extras.ts` adds open mouths, teeth and whiskers.',
    files: ['src/fish/kit.ts', 'src/fish/form.ts', ...tracked.filter((f) => /^src\/fish\/[^/]+\.ts$/.test(f) && !/(kit|form)\.ts$/.test(f)).sort()],
  },
  {
    title: 'Part 6. The six fish modelled so far',
    about: 'One file per fish, each a single description that grows through its size classes, measured from the owner\'s pictures. `index.ts` is the list the game reads. Fourteen fish are still to do (see the guide).',
    files: ['src/fish/species/index.ts', ...under('src/fish/species/').filter((f) => !f.endsWith('index.ts'))],
  },
  {
    title: 'Part 7. The angler, rods, line, float and boats',
    about: 'Start at `index.ts`, which lists what the game uses. `angler.ts` poses the figure; `rod.ts` builds all five rods; `line.ts` and `float.ts` are the line and float; `raft.ts` is the raft; `boat.ts` and `sloopModel.ts` are the small sailboat. `castaway/` is the figure himself, brought from the owner\'s raft game.',
    files: ['src/props/index.ts', ...under('src/props/').filter((f) => f !== 'src/props/index.ts')],
  },
  {
    title: 'Part 8. Sounds',
    about: 'Every sound is made in code with the Web Audio API; there are no sound files.',
    files: under('src/audio/'),
  },
  {
    title: 'Part 9. The checks, and how the game is built',
    about: '`npm test` runs the four test files: they are the rules written as examples. `tools/build.mjs` bundles `src/entry.ts` into `src/index.html` to make the one-file game.',
    files: [...under('tests/'), 'package.json', 'tsconfig.json', 'vitest.config.ts', 'tools/build.mjs'],
  },
];

const GUIDE = `# Fishing Island: the whole game, for handing on

This document is everything needed to carry on building **Fishing Island**, a 3D fishing game that runs in a web browser. It holds a guide (this page), the design documents, and every source file of the game, each one whole under the path it lives at. The same files, ready to build, are in \`fishing-island-source.zip\`, which also holds the built game so you can see it running.

## What the game is
You fish from a sandbar island at the mouth of an Amazon-like river, and later from boats. You see fish under the water, aim at one, hold to cast, strike when the float dips, and reel in with a slider without snapping the line. Each catch brings up a card showing the fish as a swimming 3D model with its size class, weight and what it sold for. The rod you hold decides the heaviest fish you can land. Heavier catches earn better boats (on foot, raft, small sailboat, big sailboat), and boats reach new places with bigger fish. There are twenty fish: ten river, ten sea.

## Who it is for, and his standing rules
The owner designs the game and does not write code. He made a reference picture of every fish at every size. His rules:
- **Fish are built in code, not from model files**: one description per species that grows through its size classes, checked against his pictures. He chose this after trying a picture-based method, because it looks better to him and keeps the download tiny.
- **Water, sky, islands, boats and sounds are made in code** too. The game is **one HTML file** with no other downloads.
- **Fish go by his invented names** (Sunspot Peacock Bass, Crimsonscale Arapaima), never the real species' names.
- **His weight rules are fixed** (\`docs/WEIGHT-RULES.md\`): the first fish you ever land of a species is always its Baby; each fish's weight is set when it appears; the journal counts each fish once.
- Explain things to him in plain language, and say plainly what was tested and what was not.

## What works today
- **Three places are play-tested** by a scripted player (keyboard, mouse and touch): the home island on foot, the main river channel from the raft, the far lake from the small sailboat.
- **Six fish are modelled**: Sunspot Peacock Bass, Gilded River Dorado, Crimsonscale Arapaima, Greyghost Bonefish, Inkline Snook, Silverking Tarpon. A place opens in the game once at least one of its fish is modelled.
- **Casting, striking, the reel-slider fight, the catch card, selling, buying rods, earning boats, travelling, the journal, sounds, saving** all work.
- The rules have 60 automatic checks (\`npm test\`), all passing.

## What is not done
- **Fourteen fish**: Mirrorback Arowana, Saberfang Payara, Moonspeck River Ray, Copperjaw Wolffish, Blackwater Tambaqui, Tigerstripe Shovelnose, Embertail Catfish, Brassflank Jack, Greengold Mahi, Daggerjaw Barracuda, Stormsail Sailfish, Boulderback Grouper, Cobaltback Marlin, Brackwater Bull Shark. The fish builder can already do teeth, fangs, whiskers, see-through fins and spines; a bill (sailfish, marlin) and the ray's flat body need a little more.
- **The Tarpon's head** lacks the big upturned mouth of the owner's picture.
- **The big sailboat** (the game shows the small one in its place), building the raft piece by piece, and the shark as a hazard.
- **Everything in \`docs/IDEAS.md\`**: bait, one to four lines, each species fighting its own way, time of day, buyers' orders.
- **Prices and how rods are earned** are starting values the owner has not confirmed.
- **Never tested**: a real person playing, a real phone, real graphics hardware. Fish are hard to see in the dark river and lake water.

## How it is put together
- **Language and tools**: TypeScript, three.js 0.186 for the 3D, esbuild to bundle, vitest for the checks.
  - \`npm install\` once (it needs the internet).
  - \`npm run typecheck\`, \`npm test\`, \`npm run build\`. The build writes \`dist/fishing-island.html\`, the whole game in one file; open it in a browser.
- **The rules know nothing about drawing.** \`src/game/session.ts\` is a complete fishing session as plain data and one step function. \`src/main.ts\` feeds it input and draws what it says. Change a rule in \`src/game/\` and its test; change a look everywhere else.
- **Two maps.** The rules use a flat map in metres from the angler: \`x\` to the right, \`y\` straight out over the water, \`depth\` under the surface. The 3D world has \`y\` up, the water at height 0, and the angler at the origin facing \`-z\`. So a fish at (x, y, depth) is drawn at (x, water height - depth, -y).
- **A fish model** has its head along \`+x\` and its back along \`+y\`, in real metres. Each fish has two builds: \`'hero'\` for the catch card (about 18,000 triangles) and \`'swim'\` for the water (about 2,000). Size class ids are \`baby\`, \`adult\`, \`medium\`, \`large\`, \`massive\`, \`supermassive\`; a species uses three or five of them.
- **Adding a fish**: write \`src/fish/species/<id>.ts\` following \`bass.ts\`, add it to \`species/index.ts\`. The id must match the roster in \`src/game/catch.ts\`. The game picks it up by itself.
- **Reading the code**: every file starts with a note saying what it is for and where it came from. \`CLAUDE.md\` (first in Part 1) is the map of the folders.

## What this document leaves out
- **The owner's reference pictures** (81 MB): he has them. The fish were measured from them.
- **\`src/props/castaway/castaway-man-A.js\`**: the angler's body, a ready-made figure with its pictures packed inside as numbers (244 KB, unreadable). It is in the zip. Without it the game still builds if the angler is replaced by any simple figure.
- **Workshop files** (\`lab/\`, most of \`tools/\`): pages and scripts for photographing fish, the world and the game in a test browser. They are in the zip.
`;

let out = GUIDE + '\n## Contents\n';
for (const part of PARTS) {
  out += `- ${part.title}\n`;
  for (const f of part.files) out += `  - \`${f}\`${PACKED.has(f) ? ' (in the zip only)' : ''}\n`;
}
const lang = (f) => (f.endsWith('.md') ? 'markdown' : f.endsWith('.json') ? 'json' : f.endsWith('.html') ? 'html' : f.endsWith('.js') || f.endsWith('.mjs') ? 'js' : 'ts');
let count = 0;
for (const part of PARTS) {
  out += `\n---\n\n# ${part.title}\n\n${part.about}\n`;
  for (const f of part.files) {
    if (PACKED.has(f)) {
      out += `\n## \`${f}\`\n\nNot printed here: packed data. It is in \`fishing-island-source.zip\`.\n`;
      continue;
    }
    const text = read(f);
    if (text.includes('``````')) throw new Error(`${f} contains a six-backtick run; the fence below would break`);
    count++;
    out += `\n## \`${f}\`\n\n\`\`\`\`\`\`${lang(f)}\n${text}\n\`\`\`\`\`\`\n`;
  }
}
mkdirSync(join(root, 'dist'), { recursive: true });
const doc = join(root, 'dist/fishing-island-handoff.md');
writeFileSync(doc, out);
console.log(`wrote ${doc}: ${count} files, ${Math.round(out.length / 1024)} KB`);

// The zip: every tracked file except the pictures and the picture-method trial, plus the guide and the built game.
const stage = mkdtempSync(join(tmpdir(), 'fishing-island-'));
const top = join(stage, 'fishing-island');
const keep = tracked.filter((f) => !/^(reference|models|tools\/fish_bake)\//.test(f));
for (const f of keep) cpSync(join(root, f), join(top, f));
writeFileSync(join(top, 'HANDOFF.md'), out);
const built = join(root, 'dist/fishing-island.html');
if (existsSync(built)) cpSync(built, join(top, 'built-game/fishing-island.html'));
else console.log('note: dist/fishing-island.html is missing, so the zip has no built game (run `npm run build` first)');
const zip = join(root, 'dist/fishing-island-source.zip');
rmSync(zip, { force: true });
execFileSync('zip', ['-q', '-r', zip, 'fishing-island'], { cwd: stage });
rmSync(stage, { recursive: true, force: true });
console.log(`wrote ${zip}: ${keep.length + 1 + (existsSync(built) ? 1 : 0)} files`);
