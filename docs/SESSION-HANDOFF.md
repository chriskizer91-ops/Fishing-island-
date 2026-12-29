# Handoff for the next session

**Update, 2026-12-29: the laptop edition's catch test is out for the owner to try (decision 47).** It is made after the video he started the game from (`docs/DECISIONS.md` 47 says where the frames may not go). It has its own page and link; his demo of the current game is unchanged. Waiting for: what he thinks of the look, the frame rate and graphics chip shown at the bottom right of the page. Not tested: any real graphics chip, sound. Known weak spots: nine fish are still made from flat pictures; the fish bends less than in the video; hands fill less of the picture than there; only the row boat was rebuilt for close up. If he approves, the next steps are the fishing itself from behind him in the same quality, then joining it to career and free play.

**Update, 2026-12-28: the whole game is now seen from behind the fisherman (decisions 40 to 42), and the notes further down about the view from above, the hat and the plain boats are history.** Step 1 of the plan he was given (the look) and part of step 2 (casting and the fight) are done and in the demo he plays: real man, boats, five rods, scenery, splashes, each rod with its own way of playing, longer fights with bigger fish. Step 3 (each kind of fish fights in its own way, decision 43) followed the same day. Step 4 (bait, a career in which rods and boats are earned, and free play: decisions 44 to 46) came next. That finishes the plan; what he may want next is in `IDEAS.md` (more lines with each boat, buyers' orders, the shark that steals fish, time of day). Known weak spots: the round trees at the beach are a little puffy; the reel's handle does not turn; speed on a real phone, playing by hand and sound were not tested. `tools/game-look.mjs` on the yacht can run out of its 15 minutes (big fish fight longer and the test browser draws 2 frames a second): `tools/play-fast.mjs` is the check for playing.

**Update, 2026-12-27: the landing was rebuilt; decisions 34 to 39 are how it is now** (a whole fisherman in sun gear, two shots, big fish stay in the water, holds taken from photographs, a different boat for each trip in `src/props/catchBoats/`), on branch `claude/wizardly-cerf-3p2a0q`, and in the demo he plays. Ten species are built in code. Where the notes below disagree with decisions 32 to 39, those are right. Known weak spots: about half a second's stall the first time he steps aboard the row boat (measured in slow software rendering); the straps of his overalls crumple a little when he lifts; the shark hold has no photograph behind it; the close-up has no sky light of its own (`skyLitAtHour` in `src/world/world.ts` starts at -99 and never lets it be made; the boats carry their own, `light.ts`); speed on a real phone, playing by hand and sound were not tested.

Written 2026-12-10 at the end of a long session. Read `CLAUDE.md` first (who the owner is, the standing rules, the layout), then this. The decisions are in `docs/DECISIONS.md` (numbered 1 to 31, newest last) and the rules in `docs/GAME-RULES.md`; this note only says where things stand and what to do next.

## Where things stand
- **Branch:** `claude/youthful-babbage-nfnfjt`, everything pushed. Last commit: "The catch modelled on the owner's second video; structure the fish hold near; a fight that is felt; one plain style", plus this note and `tools/catch-look.mjs`.
- **The demo the owner plays:** https://claude.ai/artifact/GCTSsiTSAM6jmmh5gCBmEV (artifact slug `7b128f32-803d-4248-b070-004b7a4b56de`). It holds the build of the last commit. To update it: `npm run build`, then republish `dist/fishing-island.html` as `index.html` to that slug (get the current version first with `get_artifact`).
- **Other pages he has:** Fish Models gallery https://claude.ai/artifact/J4DLp2odxX6PgTx9xtNWHV, Cast and Reel Lab https://claude.ai/artifact/RcgerAyxHXpfbtrBS4Q7Jx, Fish Model Comparison https://claude.ai/artifact/WR7ZAD1iz17sX4W3vNwheT. None was rebuilt after the top-down redesign.

## What the game is now
- Seen from straight above: a sun hat with a rod. Four spots to pick from at the start (beach, row boat, sailboat, yacht), each with its own rod, fish and weights, nothing to earn (`src/game/trips.ts`). The earning rules (Baby first, buying rods, earning boats) are still in the code and tested, but set aside while a spot is fished.
- All twenty fish are in: six built in code (Arapaima, Peacock Bass, Dorado, Bonefish, Snook, Tarpon), fourteen as picture fish (`src/fish/picture.ts`).
- Cast by pressing on the water, pulling back and letting go. Chum (button or C). Big fish keep deep and dim. Fish hold near rocks, weed, logs, reef and floating weed.
- The fight: reel slider, runs, bolts near the boat, leaps in slow motion, a jolt on a run, a V wake on the line. The view swings down toward a hooked fish.
- The catch: the one view through the angler's eyes, modelled on the owner's second video (decision 31). Gloved hands, wooden rail, clear water over a pale shoal with dark rocks, the fish drawn in and lifted by the jaw.

## What was checked on the last build
- `npm run typecheck` clean, `npm test` 65 passed, `npm run build` OK (about 5.6 MB with the picture fish).
- A scripted player (`tools/game-look.mjs`) landed one fish with no page errors at each spot: row boat by mouse, sailboat and yacht by keyboard, beach by touch at phone size.
- The catch was photographed at six moments from the row boat, yacht and beach at laptop size and from the sailboat at phone size, and compared with the video by eye.

## What was never checked
- Playing by hand, a real phone, and every sound.
- The slow motion on a leap and the jolt on a run were never seen happening; the V wake was seen in one still picture.
- `tools/fish-look.mjs`, the gallery, the compare page, `make-handoff.mjs` and `make-plumbing.mjs` were not rerun after the top-down redesign. `make-handoff.mjs` output is stale.

## Known weak spots (tell the owner plainly if he asks)
- The hands and the rail in the catch are blocky (the plain style); his video looks real.
- Every boat shows the same wooden rail in the catch, and a pale shoal appears under the fish even far out at sea. Both are deliberate cheats to match the video.
- On a phone the rod hand is mostly off the side of the screen in the catch.
- Picture fish are plain from above (a side picture says nothing about a fish's back), so they are drawn leaning over.
- The Tarpon's head still lacks its big upturned mouth.
- Fight difficulty, chum, depth, structure positions, camera heights: all numbers are first guesses. He had only caught small fish when he last gave feedback.

## What he may ask for next
He has not said what comes next. Things he has raised or that I suggested and he has not answered:
- Light presets (a golden dawn or dusk per spot), birds diving over feeding fish, bait shoals that scatter.
- Bringing the earning rules back on top of the four spots, so it is a game and not a demo: the journal as the goal, orders from buyers, bait choice.
- Bait and one to four lines (`docs/IDEAS.md`), which he liked but has not turned into rules.
- Building the remaining fourteen fish in code (needs Opus 5.5 helpers at high effort; costly, and he has hit his usage limit twice, so ask before launching helpers).
- The open questions at the bottom of `docs/DECISIONS.md`.

## How he works
- He does not code. Short replies in plain words: what changed, what to try, what was and was not tested. Detail goes in `docs/`.
- He sends pictures and short videos as references and wants the result "as close as possible" to them. Extract frames from a video with ffmpeg into the scratchpad and look at them.
- He talks by voice; messages can be rough. Take the plain meaning and carry on.
- Realistic scale does not matter to him; how the fish move and how it feels to someone who fishes does (decision 24).
- Record each decision in `docs/DECISIONS.md` with the date and whether it was his choice or yours.

## Practical notes for working here
- The test browser draws in software at about 5 frames a second, so the game runs at about a fifth of real speed in it. A scripted catch takes 4 to 8 minutes. Run two at once in the background at most.
- `window.__game` in the built page lets a script read and drive the game (`session`, `save`, `world`, `frame(dt)`, `landing()`, `landingTime()`, `screen(x, y)`).
- `node tools/catch-look.mjs <spot> [species]` photographs the catch at six moments without playing a fight. `node tools/game-look.mjs laptop --trip=yacht --hands=pointer` plays a whole catch.
- Anything created in `landingFrame` in `src/main.ts` is drawn that same frame, after the per-frame updates have run: set its size when it is made (a foam patch once flashed full-size for one frame because of this).
- Picking the opening spot in a script: click `#panelSheet.on [data-trip="rowboat"]`.
- Commit and push before ending a turn; no pull request unless he asks.
