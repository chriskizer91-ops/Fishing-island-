# Work list: everything known that can be worked on

Written 2026-12-10, after the session that made the water bigger, rebuilt the fight and remade the hands. It is for whoever picks the game up next, a person or an AI model. Read `CLAUDE.md` first (who the owner is and the standing rules), then `docs/SESSION-HANDOFF.md` (where things stand and what was tested), then this.

Nothing here is decided unless it says so. The owner chooses what gets built; `docs/DECISIONS.md` records what he has chosen (1 to 37).

**Size** is a rough guess: *small* is under an hour, *medium* is one working session, *large* is several sessions or needs modelling helpers. **Needs him** means the owner has to decide or look before it can be finished.

The demo: https://claude.ai/artifact/GCTSsiTSAM6jmmh5gCBmEV

---

## 1. First: things only the owner playing can settle

Nobody has played this build by hand. Every item below is a first setting made from simulations and still pictures. The most useful next step is for him to play each spot for ten minutes and say what feels wrong.

| What to ask him | Where the number lives | Size |
|---|---|---|
| Is the fight too hard, too easy, too long, too short? At each spot, small fish and big. | `src/game/fight.ts`: `HEFT` (length by rod), `GRACE` (time at breaking strain), `runPull`, `strainFor`; `STYLES` in `src/game/session.ts` | small each |
| Is moving the right speed? Does the boat feel like a boat? | `speed` per spot in `src/game/trips.ts`; `moveAngler` in `src/game/session.ts` | small |
| Is the water the right size, or is there too much empty sea? | `BEACH`, `RIVER`, `REEF`, `BLUE` and `count` in `src/game/trips.ts` | small |
| Do fish scare too easily, or stay wary too long? | `scare` and the `hull.r + 4`, `0.5` test in `moveSwimmers`, `src/game/session.ts` | small |
| Is tap-to-go against press-and-pull-to-cast clear with a finger, or does he move when he meant to cast? | the pointer handling in `src/main.ts` (`Pull`, `to`) | small to medium |
| Does the view sit at a good height while moving and while fishing? | the camera block in `frame()` in `src/main.ts` (`whole`, `wantHalf`) | small |
| Are the hands close enough to his video now? | `createHand` in `src/props/closeup.ts` | see section 5 |

**How to tune the fight without guessing:** write a short script that calls `newFight` and `fightStep` with scripted players (one reels flat out, one lets go on every run, one eases to half) a few hundred times each and prints who lands what and how long it takes. Run it with `npx tsx`. Do it before and after any change. This is how the current numbers were set.

---

## 2. The bigger water (decisions 32 to 34)

| Work | Why | Size | Needs him |
|---|---|---|---|
| **Signs on the water**: birds diving over feeding fish, bait shoals that scatter, swirls. | From the yacht the sea between fish is wide and empty, and nothing tells you where to go. This is the biggest gap in the new map. Already on his ideas list. | medium | no (he liked the idea) |
| **Move while a fish is on**: follow a running fish with the boat, be towed by a big one, walk the beach after it. | You are fixed to the spot once hooked. On a boat that is the opposite of real big-game fishing, and it would give a way to win back line. | medium | yes, how it should feel |
| **Fish on the chart, or not?** The chart shows you and the structure only. | My choice, so that fish are found by looking. He may want sightings marked (a ring where a fish rolled or birds are working). | small | yes |
| **Something at the edges of the map.** A boat just stops, with a line of text. | A shoreline, a reef line or fog would read better than an invisible wall. | medium | no |
| **More land to walk.** The beach is one straight 300 m strip. | A point, a river mouth, rocks to stand on, wading out. The island already has a shape (`src/world/land.ts`). | medium to large | yes |
| **Each kind of fish in its own part of the map.** Fish are placed by size (small near the start), not by kind of water. | "Snook along the bank, Tarpon in the channel, Bonefish on the flat" is how an angler reads water (decision 24). Needs depth or zones in the map. | medium | partly |
| **Depth that matters.** The sea bottom is not part of the rules; "deep" is only how dim a fish is drawn. | Drop-offs and channels would give structure meaning. | large | yes |
| **Rolling fish seen.** Arowana, Arapaima and Tarpon roll at the surface in the rules. | It was never seen in a picture. Check it shows and reads (a back breaking the surface, a ring), and give it a sound. | small | no |
| **Schools look like schools.** Members hold loose positions round a moving centre. | Watch a school for a minute in the real game: do they turn together, string out, bunch when scared? Checked by numbers only. | small to medium | no |
| **Fish feeding.** Fish do nothing but swim. | Chasing bait at the surface, tailing on the flat, a predator scattering a school. Ties in with signs on the water. | medium | no |

---

## 3. The fight (decision 35)

| Work | Why | Size | Needs him |
|---|---|---|---|
| Tune it from his play (section 1). | First settings. | small | yes |
| **Each kind of fish fights visibly its own way.** The rules give four styles (school, cruise, ambush, bottom) that change run length, how often, and weight. | On screen they all look the same. Wanted: Tarpon and Marlin jump and can throw the hook, Catfish dive for logs, the Ray sticks to the bottom, Payara shake their heads (his ideas list, a pick). | medium | no |
| **A fish that reaches structure breaks you off.** | Rocks and logs are where the fish live, and nothing happens when a hooked fish runs into them. It would make where you hook a fish matter. | medium | yes |
| **The shark takes your fish.** | On his list as a pick. Fight too long where sharks live and you land half a fish. | medium | no |
| **The slow motion on a leap and the jolt on a run** were never seen happening. | Watch a real fight on a real machine, or record frames with `window.__game.frame(dt)`. | small | no |
| **A drag setting separate from reel speed.** One slider does both jobs. | A real reel has a drag you set and a handle you wind. Would be a real change to how it plays. | medium | yes |
| **The rod as a second control**: lifting and side strain to turn a fish. | Only if he wants more to do in a fight. | large | yes |

---

## 4. Fish behaviour and reading the water (decision 24)

- **Bait** (his idea, sketched in `docs/IDEAS.md`): bought, gathered and live bait; big fish want big bait. Not started. Large. Needs his rules.
- **One to four lines** (his idea, `docs/IDEAS.md`): not started. Medium. Needs his rules.
- **Nervous kinds**: Bonefish should scare from further off than Grouper. One number per kind in `WAYS` (`src/game/trips.ts`). Small.
- **Time of day and weather**: the sky can already do dawn, dusk and night (`src/world/daylight.ts`), but the game is always midday and nothing in the rules cares. A golden dawn or dusk per spot is small; fish that bite by the hour is medium and needs his rules.
- **Wind and current** that push the float and drift the boat. Medium. Needs him.
- **Trolling** from the sailboat and yacht for Mahi, Sailfish and Marlin. The boats now move, so this is possible. Medium. Needs him.
- **Chum** is free and unlimited. Small to change. Needs him.

---

## 5. The catch close-up (decisions 31 and 37)

| Work | Why | Size |
|---|---|---|
| **Better hands**: creases at the knuckles, stitching, a watch or a sleeve cuff with a button, a forearm with shape, skin that is not one flat colour. | They are rounded and jointed now, but still plain next to his video. | medium |
| **The sleeve crossing the picture** as he reaches down, worst on a phone. | Move the elbow further out, or show the hand coming up from below the frame. `landingFrame` in `src/main.ts`. | small |
| **The rail** is flat-faced planks. | Rounded edges, grain, wet patches, a cleat. Or the real boat's own side. `createCatchRail` in `src/props/closeup.ts`. | medium |
| **Every boat shows the same wooden rail**, and a pale shoal appears under the fish even in blue water. | Deliberate cheats to match his video. A rail per boat and deep blue water under a marlin would be more honest. Ask him first. | medium |
| **The fish hangs level by its jaw.** | A fish held by the jaw hangs head up. A second hand under the belly, or a vertical hold for big fish, or a gaff and a leader grab for a marlin. | medium |
| **The fish's mouth does not open** for the hand. | The fish kit has no open mouth yet (section 6). | with section 6 |
| **Water running off the fish, wet shine, gills working.** | Small touches that sell the moment. | small each |
| **The weigh-in**: a scale needle swinging on the catch card. | On his ideas list. | small to medium |

---

## 6. The fish models

- **Fourteen of twenty are picture fish**: a painting with thickness, plain from above. Built in code so far: Arapaima, Peacock Bass, Dorado, Bonefish, Snook, Tarpon. Each remaining fish is one file in `src/fish/species/`, checked with `node tools/fish-look.mjs <fish>` against `reference/<fish>/`. **Large, and costly: it needs Opus 5.5 helpers at high effort, and he has hit his usage limit twice. Ask before starting.**
- **The Tarpon's head** still lacks its big upturned mouth. Small to medium.
- **What the fish kit cannot do yet** (from the helpers): see-through fins, thin separate spines, an open mouth with teeth, whiskers, real relief on the head, and a builder of its own for the Ray. Each is medium. Whiskers and the Ray block the Catfish, Shovelnose and Ray.
- **Fish from above.** The game is played from above and the fish were modelled from side pictures. The backs of the code-built fish could be checked and painted for that view. Medium.
- **Lengths of picture fish** are my estimates from their weights. Small. Needs his numbers if he has them.

---

## 7. The look of the world

- **The four spots look alike apart from water colour.** A river bank with trees for the row boat, a reef edge for the sailboat, deep swells for the yacht. Medium each.
- **The beach**: palms, driftwood, footprints that stay, a camp. Small to medium.
- **The big sailboat (catamaran)** from Sandcastle Cays was never brought over. Medium.
- **The raft you build piece by piece** from Raft Simulation is not in the game, though "a boat you build up" is in the game's description. Large. Needs him.
- **A wake behind the boat** is a few foam patches. A proper V wake and bow wave would make moving feel better. Small to medium.
- **The angler does not walk**: the hat slides along the sand. Legs, or at least footprints and a bob. Small to medium.
- **Shadows and light under water** at depth, kelp that sways, small bait fish for life. Small each.

---

## 8. From a demo to a game

The demo lays everything open with nothing to earn (decisions 20 to 22). The earning rules are still in the code and tested, but switched off while a spot is fished.

- **Bring earning back on top of the four spots**: Baby first, buying rods, earning boats, the journal as the goal. Medium. **Needs him**: how rods are earned is still an open question.
- **Prices**: the price per pound of each kind and the bonus for Massive and Supermassive are not settled. Small. Needs him.
- **Orders from buyers**, **trophies**, **keep or release**, **boat add-ons**: all on his ideas list, none started. Medium each.
- **"The one that got away"**: a journal entry for a fish that broke you off. Small to medium.
- **The home island** as a place: a shop, a hut, a dock. Large. Needs him.
- **Saving**: money, rod and journal are saved in the browser. Where you were on the map is not. Small.
- **A first-time guide.** The only teaching is one line of text at the top. A short guided first cast and first fight would help a new player. Medium.

---

## 9. Sound

All sounds are made in code (`src/audio/sounds.ts`: splash, cast, bite, strike, run, snap, chime, reel clicks). **None has ever been heard by anyone checking the game**: the test browser has no ears.

- Listen to every sound on a real machine and fix what is wrong. Small. Needs a person.
- Missing sounds: the boat under way, footsteps on sand, a school scattering, a fish rolling, the second lunge in a run, the line near breaking, water and wind in the background, birds. Small each.
- Music: none. Needs him.

---

## 10. Phones

- **Never run on a real phone.** Touch was tested with a scripted finger at phone size in a desktop test browser. Speed on a real phone is unknown; the page is 5.6 MB.
- In the catch on a phone, the reach for the fish is crowded: rod, reel and sleeve cover the fish for a moment.
- The chart, the Chum button and the cast button share the bottom of a small screen. Check with real thumbs.
- No landscape layout was checked.
- If it is slow: fewer fish drawn at once (`inSight` in `src/main.ts`), smaller shadows, lower water detail.

---

## 11. Housekeeping (for whoever writes the code)

- **`src/main.ts` is 1,200 lines** and does input, camera, the catch close-up, the chart and the frame loop. Splitting out the catch (`landingFrame`), the camera and the chart would make each easier to change. Medium, no change to the game.
- **Tests use `Math.random` in places**, so a test can fail one run in many. Three were made steady this session; a seeded source everywhere would finish the job. Small.
- **The scripted player never had to travel** in a browser run: a fish was always within a cast of the start. A `--far` option that ignores near fish would test travel and catch together. Small.
- **`tools/catch-look.mjs` builds a fight by hand**; when `Fight` gains a field the tool must be updated too. A helper exported from the game would stop that. Small.
- **Stale pages**: the Fish Models gallery, the Cast and Reel Lab and the Fish Model Comparison were not rebuilt after the game went top-down. The Cast and Reel Lab still has the old fight. Rebuild or retire. Small to medium.
- **`docs/GAME-RULES.md`** has grown by additions; sections 6, 7, 9, 10 and 11 could be rewritten as one clean account of the game as it is now. Small.
- **`docs/WEIGHT-RULES.md` rule 5** says the Arapaima is the heaviest fish; the shark now is. It is the owner's document and was not edited. Needs him.
- **A fresh machine needs** `pip install scipy pillow numpy` before `npm run build`, or fourteen fish are missing with only a warning. The build could fail loudly instead. Small.

---

## 12. Questions waiting for the owner

1. How are rods earned: bought with fish money (as now), or earned like boats?
2. Prices per pound, and the bonus for the biggest sizes.
3. Bait and extra lines: which of the sketched rules in `docs/IDEAS.md` does he want, and in what order?
4. Should the chart show where fish were last seen?
5. Should you be able to move with a fish on?
6. Should each boat have its own side in the catch, and blue water under a blue-water fish?
7. Is the demo's "everything open" still what he wants, or is it time to bring earning back?
8. The remaining fourteen fish in code: worth the cost now, or after the game plays well?

---

## What I would do next, in order

1. Have him play and tune the fight and the movement from what he says (section 1).
2. Signs on the water, so the bigger map has something to read (section 2).
3. Fish that fight visibly their own way, and breaking off on structure (section 3).
4. Moving with a fish on (section 2).
5. Then his choice between bait (section 4) and bringing earning back (section 8).
