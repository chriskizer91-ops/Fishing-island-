# Handoff for the next session

Written 2026-12-10 at the end of the session that made the water bigger. Read `CLAUDE.md` first (who the owner is, the standing rules, the layout), then this. The decisions are in `docs/DECISIONS.md` (numbered 1 to 37, newest last) and the rules in `docs/GAME-RULES.md`; this note only says where things stand and what to do next.

## Where things stand
- **Branch:** `claude/wizardly-maxwell-ms3kzg`, everything pushed. It carries on from the end of `claude/youthful-babbage-nfnfjt`.
- **The demo the owner plays:** https://claude.ai/artifact/GCTSsiTSAM6jmmh5gCBmEV (artifact slug `7b128f32-803d-4248-b070-004b7a4b56de`). It holds this session's last build. To update it: `npm run build`, then republish `dist/fishing-island.html` as `index.html` to that slug (get the current version first with `get_artifact`).
- **Other pages he has:** Fish Models gallery https://claude.ai/artifact/J4DLp2odxX6PgTx9xtNWHV, Cast and Reel Lab https://claude.ai/artifact/RcgerAyxHXpfbtrBS4Q7Jx, Fish Model Comparison https://claude.ai/artifact/WR7ZAD1iz17sX4W3vNwheT. None was rebuilt after the top-down redesign.

## What the game is now
- Seen from straight above: a sun hat with a rod. Four spots to pick from at the start (beach, row boat, sailboat, yacht), each with its own rod, fish and weights, nothing to earn (`src/game/trips.ts`). The earning rules (Baby first, buying rods, earning boats) are still in the code and tested, but set aside while a spot is fished.
- **New this session (decisions 32 to 37):** each spot is a map many casts across. You walk the beach or steer the boat (tap to go, or arrow keys; Q and E aim), with a chart in the corner. The fish are spread over the whole water: schools that travel, ambushers on structure, cruisers, bottom fish; small ones near the start and big ones far off. Fish scare as a school and stay wary. The fight was rebuilt so that both reeling too hard and letting go lose a big fish. The hands in the catch are round and jointed, and he pumps and winds.
- All twenty fish are in: six built in code (Arapaima, Peacock Bass, Dorado, Bonefish, Snook, Tarpon), fourteen as picture fish (`src/fish/picture.ts`).
- Cast by pressing on the water, pulling back and letting go. Chum (button or C). Big fish keep deep and dim.
- The fight: reel slider, runs with lunges, bolts near the boat, leaps in slow motion, a jolt on a run, a V wake on the line. The view swings down toward a hooked fish and rises with a long run.
- The catch: the one view through the angler's eyes, modelled on the owner's second video (decision 31).

## What was checked on the last build
- `npm run typecheck` clean, `npm test` 77 passed, `npm run build` OK (about 5.6 MB with the picture fish), `node tools/fish-look.mjs all` ran through (the fish were not changed this session).
- A scripted player (`tools/game-look.mjs`) landed one fish with no page errors at each spot: beach and yacht by keyboard, row boat by keyboard and by mouse, sailboat and beach by touch at phone size. In every one of those runs a fish was within a cast of the start, so the player never had to travel first.
- Travelling was checked separately: `tools/map-look.mjs` drove the row boat and the yacht and walked the beach (laptop, and the beach at phone size) by keys and by a tap, with no page errors; and a simulation of the rules alone, with every nearby fish made unavailable, had the player travel to a fish and hook it within 40 seconds on all three boats, 12 times out of 12 each.
- The catch was photographed at six moments from the row boat (Dorado) and the yacht (Marlin) at laptop size and from the beach (Bonefish) at phone size, to judge the new hands.
- One problem found and fixed by these checks: the yacht, run in at full speed, scared every fish it approached. The scare is now gentler, the screen says when it happens, and tapping to go slows the boat as it arrives.

## What was never checked
- Playing by hand, a real phone, and every sound. Nobody has yet steered a boat or walked the beach with a finger.
- The fight was balanced with scripted players in a simulation, not by a person. Expect him to find it too hard or too easy somewhere.
- Fish behaviour was checked by tests and by the numbers (where fish are, that schools travel and scare together), not by watching it for long. A fish rolling at the surface was never seen in a picture.
- The slow motion on a leap and the jolt on a run or a second lunge were never seen happening.
- The gallery, the compare page and `make-plumbing.mjs` were not rerun. (`make-handoff.mjs` was: its guide was brought up to date and the pack rebuilt on 2026-12-10, with this note and `docs/WORK-LIST.md` in it.)

## Known weak spots (tell the owner plainly if he asks)
- The hands are far better than the boxes but still simple next to his video: no creases, no stitching, and the arm is a plain sleeve. As he reaches down for the fish the sleeve crosses a lot of the picture for a moment, worst on a phone.
- The rail in the catch is still flat-faced planks.
- Every boat shows the same wooden rail in the catch, and a pale shoal appears under the fish even far out at sea. Both are deliberate cheats to match the video.
- The open sea is wide and mostly empty between fish from the yacht: that is on purpose, but there is nothing yet (birds, bait shoals) to tell you where to go. The chart shows structure only.
- You cannot move while a fish is on, and the boat does not get towed.
- Picture fish are plain from above (a side picture says nothing about a fish's back), so they are drawn leaning over.
- The Tarpon's head still lacks its big upturned mouth.
- Every number from this session is a first setting (`DECISIONS.md`, Open).

## What he may ask for next
The full list of everything known that can be worked on, by area, is in `docs/WORK-LIST.md` (written 2026-12-10 at his request). The short version:
He has not said what comes next. Things he has raised or that I suggested and he has not answered:
- Light presets (a golden dawn or dusk per spot), birds diving over feeding fish, bait shoals that scatter. Birds and bait shoals would now have a job: showing where the fish are on the bigger water.
- Fighting a fish from a moving boat (following it, being towed).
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
- A fresh container has no scipy: `pip install scipy pillow numpy` before `npm run build`, or the build warns "NO PICTURE FISH" and fourteen fish are missing.
- The fight is easiest to tune outside the browser: a short script that calls `newFight` and `fightStep` from `src/game/fight.ts` with a scripted player (reels flat out, lets go on runs, eases to half) a few hundred times, run with `npx tsx`, shows who lands what and how long it takes. Do this before and after changing any fight number.
- `node tools/map-look.mjs <spot> [laptop|phone]` photographs the start, moving by keys and a tap-to-go, and prints where he ended up.
- In tests a fish is held still for a cast by taking it out of its school (`w.group = null`).
