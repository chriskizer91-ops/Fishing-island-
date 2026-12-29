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
- `docs/GAME-RULES.md`: the agreed rules. In code in `src/game/`: `catch.ts` weights and journal, `tackle.ts` rods and boats, `places.ts`, `spawn.ts`, `cast.ts`, `bait.ts` (who eats what, the net, live bait), `temper.ts` (how each kind of fish fights, from `docs/FISH-FIGHTS.md`), `fight.ts` (how each of those moves is played), `money.ts`, and `session.ts`, which is a whole fishing session with no drawing in it.
- The game is seen from behind the fisherman (decision 41): `src/view/chase.ts` is the camera, `src/props/liveAngler.ts` his fishing poses and the rod in his hands, `src/view/structure.ts` with `src/props/seabed/` what the fish hold near (rocks, weed, reef, drowned trees, floating weed), `src/world/` the sea, sky and land (trees in `leaves.ts`, `plants.ts`, `land.ts`), `src/view/catchWater.ts` everything that breaks the surface. `src/props/rod.ts` makes the five rods, `feel` in `src/game/tackle.ts` says how each plays. All of it is to look real (decision 40). The landing of a fish is seen close up: first through his eyes (after the owner's second video), then from just off the boat, looking back at him (decision 35): `src/view/landing.ts` (the staging: two shots), `src/props/fisherman.ts` (the man, whose arms never stretch; `tools/angler_bake/` makes him), `src/props/catchBoats/` (the row boat, sailboat and yacht, the same ones he fishes from), `src/props/closeup.ts` (sand, rocks, wood). `docs/DECISIONS.md` 31 to 42. The game opens on a choice (decisions 44 to 46): the career from the cane pole up, with bait, rods to buy and boats to earn (`save.trip` not set), or free play with nothing to earn: any mix of place, time of day, water, boat and rod (`save.trip` = 'own', `save.free`), or one of four ready spots (beach, row boat, sailboat, yacht): `src/game/trips.ts`. Scripts go straight to a spot with `__game.go('yacht')`, `__game.go('career')` or `__game.go({place, boat, rod, hour, sea})`. `src/view/onHook.ts`, `src/props/baits.ts` and `src/props/castNet.ts` are the bait and the net as seen; `src/view/pictures.ts` holds the shop's little pictures, made by `node tools/make-pictures.mjs`: run it again when a rod, boat or bait model changes. (`src/props/tripBoats.ts`, `src/props/angler.ts`, `boat.ts`, `raft.ts` and `sloopModel.ts` are from the older views and no longer in the game.)
- The game itself: `src/entry.ts` (starts the game, and the background thread that paints fish skins: `src/fish/painter.ts`), `src/main.ts` (the game screen), `src/index.html`, `src/ui/hud.ts` (panels and the catch card), `src/view/` (fish in the water, the 3D fish on the card), `src/world/` (sea, sky, land, from Sandcastle Cays), `src/props/` (angler, rod, line, float, boats). `npm run build` makes `dist/fishing-island.html`.
- `src/audio/sounds.ts`: the sounds, made in code.
- **The laptop edition** (decision 47): `src/laptop/`, with completely different visuals for the owner's gaming laptop. In its build a file `src/laptop/<path>` takes the place of `src/<path>` (`tools/laptop-plugin.mjs`); the game's rules are shared and the usual build never looks there. So far it only lands fish, on a page of its own: `node tools/build.mjs --laptop-catch` makes `dist/laptop-catch.html`, `tools/laptop-look.mjs` photographs it, `tools/laptop-film.mjs` films it. `world/pool.ts` simulates the water by the boat, `world/ocean.ts` (`closeUp`) draws it, `view/crown.ts` is water thrown up, `picture.ts` treats the picture as a camera would, `models/angler/laptop.glb` is him in gloves and sleeves (`tools/angler_bake/bake.py <assets> --laptop`). The current game must not change until he has approved the catch.
- `tools/make-handoff.mjs`: packs the whole game (guide, design documents, every source file) into `dist/fishing-island-handoff.md` and `dist/fishing-island-source.zip`, to hand to another developer or AI model. `tools/make-plumbing.mjs` does the same for just the water, land and fish.
- `tools/view-look.mjs`: photographs the fishing from behind him at chosen moments (`node tools/view-look.mjs yacht aim leap`).
- `tools/catch-look.mjs`: photographs the catch close-up at six moments without playing a fight (`node tools/catch-look.mjs yacht marlin`; `--at=2.5,5` for only some moments, `--size=800:3` for a fish of that weight and class). `tools/catch-film.mjs` films a whole landing at its true speed; `tools/play-fast.mjs` plays many whole catches at every spot without drawing (the quickest check that the game can be played: under two minutes); `tools/play-film.mjs` films a whole catch from the cast to the fish in hand; `tools/boat-look.mjs` photographs the close-up boats; `tools/hold-look.mjs` photographs his hands on a fish close up; `tools/hold-check.mjs` measures whether his arms or legs pass through the boat when he holds a big fish; `tools/angler-look.mjs` photographs the fisherman on his own.
- `tools/game-look.mjs`: plays the built game with a scripted player in a test browser and saves pictures (`node tools/game-look.mjs laptop`, `phone`, `--hands=pointer`, `--trip=yacht`). `tools/world-look.mjs` and `tools/props-look.mjs` take pictures of the world and of the angler and boats on their own.

## Checks
```
npm ci
npm run typecheck
npm test
npm run build
node tools/play-fast.mjs
node tools/game-look.mjs laptop
node tools/fish-look.mjs all
```
