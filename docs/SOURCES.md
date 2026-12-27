# What came from where

Each file's own header says the same in more detail.

## Fish
| In this repo | Came from | Changed here |
| --- | --- | --- |
| `src/fish/paintkit.ts` | Sandcastle Cays, `src/render/finds.ts` (the helpers at the top) | Only the helpers; the beach finds stayed behind |
| `src/fish/kit.ts`, `form.ts`, `shape.ts`, `skin.ts` | Sandcastle Cays, `src/render/fish.ts` | Rewritten so one description of a species grows through its size classes; two levels of detail (close-up and in the water) |
| `src/fish/species/*.ts` | New, from the owner's pictures in `reference/` | Arapaima, Peacock Bass, Dorado so far |

## Sea, sky and land (`src/world/`)
| In this repo | Came from | Changed here |
| --- | --- | --- |
| `ocean.ts` | Sandcastle Cays, `render/ocean.ts`; ideas from Raft Simulation, `ocean.js` (fading with depth, light dancing on things just under the surface, beach wash, low-sun glitter) | See-through near you so fish show from above; a look for each place (blue sea, river, lake); wave shading worked out per dot of the picture |
| `sky.ts`, `daylight.ts` | Sandcastle Cays, `render/sky.ts`, `render/daylight.ts` | Almost as they were |
| `sandMaterial.ts`, `paint.ts`, `noise.ts` | Sandcastle Cays, `render/sandMaterial.ts`, `colors.ts`, `render/paint.ts`, `engine/noise.ts` | Almost as they were |
| `plants.ts` | Sandcastle Cays, `render/scenery.ts` (palm, sea-grape bush, beach grass, boulder, leaf sway) | Mangroves and jungle crowns are new |
| `land.ts` | The ground-mesh idea from Sandcastle Cays, `island.ts` and `scenery.ts` | The home island's shape, the river banks, the lake's ring of jungle and the far shore are new |
| `world.ts` | The two-pass drawing from Sandcastle Cays, `render/pipeline.ts` | No bloom; one `createWorld` that the game talks to |

## Angler, tackle and boats (`src/props/`)
| In this repo | Came from | Changed here |
| --- | --- | --- |
| `castaway/` (the angler's body) | Raft Simulation, `people/body.js`, `kit/rig.js`, `folk/castaway-man-A.js` | Copied. It is a ready-made figure with its painted pictures packed inside one file, not built from formulas. Three more outfits exist in the raft game |
| `angler.ts` | New | Five fishing poses, aiming, hands sent to the rod |
| `rod.ts` | Sandcastle Cays, `fishingGear.ts` (rod, guides, reel, the bend); the cane pole from Raft Simulation, `rod.js` | One builder for all five rods; drawn thicker than life so it shows from the game camera |
| `line.ts`, `float.ts` | Sandcastle Cays (the line that faces the camera, the float drawn bigger when far); the sag from Raft Simulation | Slack line lies on the water; colour shows strain |
| `raft.ts` | Raft Simulation, `raft.js` and `stations.js` (boards on logs, rope, mast, sail, flag, steering oar) | One fixed six-piece raft, not yet built piece by piece |
| `sloopModel.ts`, `boat.ts` | Sandcastle Cays, `sloop.ts`, copied whole | At anchor with sails furled |
| `build.ts` | Sandcastle Cays, `finds.ts` (shape builders) | Wood grain and the waving flag are new |

## Sounds (`src/audio/`)
| In this repo | Came from | Changed here |
| --- | --- | --- |
| `sounds.ts` | Sandcastle Cays, `src/audio/audio.ts` (the set-up, lapping waves, breeze, gulls, the splash, the rising chime) | The cast, the bite, the reel's clicking, the tight line singing and the line parting are new; the sand sounds stayed behind |

## Not brought over yet
The catamaran (the game shows the small sailboat in its place for now), the dinghy, building the raft piece by piece, the shark, sea life, music.

## From outside
| What | Where from | Licence |
|---|---|---|
| The fisherman's body, clothes, hat, hair and skin (`models/angler/angler.glb`) | MakeHuman, by way of the npm package `ara3d-data` 1.4.0. Shaped, dyed, given a sun hat, sunglasses and a face gaiter by `tools/angler_bake/bake.py`; only this finished file is in the repo | CC0 1.0 (public domain): free to use, sell and change, no credit needed |
