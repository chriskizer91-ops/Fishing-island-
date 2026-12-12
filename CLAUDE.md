# Notes for Claude sessions in this repo

**Starting a fresh session? Read `docs/SESSION-HANDOFF.md` next:** where things stand, what was and was not tested, what the owner may ask for.

## Who you're working with
- The owner does not code. Explain in plain language: what you did, what it means for them, what to try. Keep replies short; put detail in `docs/`.
- The owner designs the game and brings reference pictures and design notes. Their notes in `docs/` are decisions, not suggestions.

## What this is
A fishing game: fish from an island and from a boat you build up. Catch bigger fish, earn better boats. Runs in the browser, one HTML file per version (same approach as the owner's other games).

## Rules
- **Fish are built in code** (`src/fish/`), one description per species that grows through its size classes, checked against the owner's pictures in `reference/`. The owner chose this on 2026-12-09 after comparing it with his picture-bake method (`tools/fish_bake/`, `models/dorado/`, kept for reference only), because it looks better to him and adds almost nothing to the download.
- Modelling helpers are Opus 5.5 subagents at high effort; the main session reviews their renders against the pictures and sends corrections.
- The water, sky, islands, boats and sounds are made in code, as in his earlier games.
- Fish names in the game are the owner's invented names (`docs/WEIGHT-RULES.md`), not the real species' names.
- Before sending the owner a build, run the checks and say plainly what passed, what failed and what you couldn't test.

## Where things came from (the owner asked for code from two of their other games)
- **Sandcastle Cays** (`chriskizer91-ops/sand`, branch `claude/confident-meitner-extr8v`, folder `sandcastle-cays/`): the sailboat game. Source for the fish builder, fishing rod and line, sea, sky, islands, sharks, dinghy, sloop and catamaran.
- **Fantasy item modeling resource** (`chriskizer91-ops/Fantasy-item-modeling-resource-`, branch `main`): the owner's picture-to-model method for swords and ritual items. Read `docs/technique.md` there. His standing rules there: the modelling helper is Opus 5.5 at high effort; every model starts as a sculpt of a million triangles or more, baked onto a light game model; painted from his picture, not invented colours.
- **Raft Simulation** (`chriskizer91-ops/atoms-games-`, branch `claude/zen-hypatia-okccjz`, folder `raft-simulation/`): the raft game. Source for the raft you build piece by piece, the shark, sea life, islands you sail to.
- `docs/SOURCES.md` lists what has been brought over so far.

## Layout
- `src/fish/`: the fish kit (fish built in code). `kit.ts` builds a fish in any of its size classes from a species description; the format is explained at the top of `form.ts`; each fish is one file in `species/`, added to the list in `species/index.ts`.
- `src/fish/picture.ts`: picture fish, the models made from the owner's pictures, used in the game for every species with no code-built model yet. `src/view/models.ts` hands the game either kind. `npm run build` packs the pictures in (it runs `tools/fish_bake/quick.py` and `for_game.py`, which need Python with Pillow, numpy and scipy).
- `lab/fish-lab.ts` and `tools/fish-look.mjs`: the fish lab. `node tools/fish-look.mjs <fish>` saves pictures of a model from every angle to `lab/output/`, plus one sheet with the reference picture on top.
- `tools/fish_bake/` and `models/`: the picture method (the owner's sword method, for fish). `tools/fish_bake/run_all.sh` rebuilds `models/dorado/`.
- `tools/fish_bake/quick.py`: the quick picture method. Turns every picture in `reference/` into a 3D model automatically (the picture with thickness), into `dist/quick/`. `lab/gallery.ts` and `tools/build-gallery.mjs` make `dist/fish-gallery.html`, one page showing every fish in every size each way it has been made; `tools/gallery-look.mjs` photographs it.
- `lab/compare.ts` and `tools/build-compare.mjs`: the page that shows the two fish methods side by side (built into `dist/compare/`).
- `lab/reel-lab.html`: the Cast and Reel Lab, a test page for casting and reeling in.
- `reference/`: the owner's pictures, one folder per fish with one picture per size (`reference/arapaima/baby.png`).
- `docs/WEIGHT-RULES.md`: the owner's rules for catch weights, size classes and the journal.
- `docs/GAME-RULES.md`: the agreed rules. In code in `src/game/`: `catch.ts` weights and journal, `tackle.ts` rods and boats, `places.ts`, `spawn.ts`, `cast.ts`, `fight.ts`, `money.ts`, and `session.ts`, which is a whole fishing session with no drawing in it.
- The game is seen from straight above (a sun hat and a rod); only the landing of a fish is seen through the angler's eyes. That landing is modelled on the owner's second video (gloved hands, wooden rail, clear water over rocks, lifted by the jaw): `src/props/closeup.ts`, `docs/DECISIONS.md` 31. Everything that is not a fish or the water is drawn in one plain flat-faced style in the view from above; the catch close-up is drawn to look like his video (decision 35) (`src/props/tripBoats.ts`, `src/view/structure.ts`). The demo opens on four spots (beach, row boat, sailboat, yacht), each with its own rod and size of fish and nothing to earn: `src/game/trips.ts`, `docs/DECISIONS.md` 20 to 22.
- The game itself: `src/main.ts` (the game screen), `src/index.html`, `src/ui/hud.ts` (panels and the catch card), `src/view/` (fish in the water, the 3D fish on the card), `src/world/` (sea, sky, land, from Sandcastle Cays), `src/props/` (angler, rod, line, float, boats). `npm run build` makes `dist/fishing-island.html`.
- `src/audio/sounds.ts`: the sounds, made in code.
- `tools/make-handoff.mjs`: packs the whole game (guide, design documents, every source file) into `dist/fishing-island-handoff.md` and `dist/fishing-island-source.zip`, to hand to another developer or AI model. `tools/make-plumbing.mjs` does the same for just the water, land and fish.
- `tools/catch-look.mjs`: photographs the catch close-up at six moments without playing a fight (`node tools/catch-look.mjs yacht marlin`).
- `tools/catch-film.mjs`: films the whole catch close-up as a video, frame by frame (`node tools/catch-film.mjs rowboat`), into `lab/output/catch-<spot>.mp4`. Use it to judge how things move.
- `src/props/hand.ts`: the one modelled hand (decision 33), a sculpted gloved left hand with sixteen bones, its poses, and `placeLipGrip`, which puts it on a fish's jaw as in his video. `lab/hand-viewer.ts` and `tools/build-hand-viewer.mjs` make `dist/hand-viewer.html`, the page where he turns it round. `src/props/handFit.ts` measures the surface of a fish's head off its model and settles the hand on it (palm on the throat, thumb in the mouth, fingers closed until they touch). `src/props/catchHand.ts` moves it through the catch: reach, grab, lift (decision 34), and puts the same hand, mirrored and bare, on the rod (decision 35). `src/props/arm.ts` is his arm from shoulder through elbow to cuff; in the catch his body leans so it never stretches, the camera is on his forehead, and he holds the fish close with a bent arm (decisions 37 and 38). `src/props/reel.ts` is the modelled spinning reel on the rod in the close-up (decision 39).
- `tools/hand-look.mjs` and `lab/hand-lab.ts`: photograph the hands on their own (`hands`, `rod`, `jaw` for the older catch hands; `one`, `grip` and `rodgrip` for the modelled hand). The owner's video they are matched to is `reference/videos/catch-landing.mp4`.
- `tools/game-look.mjs`: plays the built game with a scripted player in a test browser and saves pictures (`node tools/game-look.mjs laptop`, `phone`, `--hands=pointer`, `--trip=yacht`). `tools/world-look.mjs` and `tools/props-look.mjs` take pictures of the world and of the angler and boats on their own.

## Checks
```
npm ci
npm run typecheck
npm test
npm run build
node tools/game-look.mjs laptop
node tools/fish-look.mjs all
```
