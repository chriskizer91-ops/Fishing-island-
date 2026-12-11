# Handoff for the next session

Written 2026-12-10 at the end of a long session; brought up to date the same day after the hands were remade (decision 32). Read `CLAUDE.md` first (who the owner is, the standing rules, the layout), then this. The decisions are in `docs/DECISIONS.md` (numbered 1 to 35, newest last) and the rules in `docs/GAME-RULES.md`; this note only says where things stand and what to do next.

## Where things stand
- **Branch:** `claude/serene-johnson-bht5ld`, everything pushed. Last change: the whole catch scene made to look like his video (decision 35): framing, water, wooden rail, life-size rod, the bare right hand on the rod. The earlier work is on `claude/youthful-babbage-nfnfjt`.
- **The demo the owner plays:** https://claude.ai/artifact/GCTSsiTSAM6jmmh5gCBmEV (artifact slug `7b128f32-803d-4248-b070-004b7a4b56de`). It holds the build of the last commit. To update it: `npm run build`, then republish `dist/fishing-island.html` as `index.html` to that slug (get the current version first with `get_artifact`).
- **The hand (2026-12-11):** he asked for one hand modelled properly, with every finger (decision 33): `src/props/hand.ts`, fitted to each fish's surface by `src/props/handFit.ts` (thumb in the mouth, hand underneath, fingers resting on the skin), on its own page https://claude.ai/artifact/2a7PRb2WCE7irTVDnuhUXc (slug `0cb89e74-6a2f-405e-be22-fabc63afdd5b`; rebuild with `node tools/build-hand-viewer.mjs` and republish `dist/hand-viewer.html`). It is now the hand that lifts the fish in the game (decision 34, `src/props/catchHand.ts`): reach, grab, lift, hold. He liked the hand and the grip; he has not yet seen the motion in the game.
- **Other pages he has:** Fish Models gallery https://claude.ai/artifact/J4DLp2odxX6PgTx9xtNWHV, Cast and Reel Lab https://claude.ai/artifact/RcgerAyxHXpfbtrBS4Q7Jx, Fish Model Comparison https://claude.ai/artifact/WR7ZAD1iz17sX4W3vNwheT. None was rebuilt after the top-down redesign.

## What the game is now
- Seen from straight above: a sun hat with a rod. Four spots to pick from at the start (beach, row boat, sailboat, yacht), each with its own rod, fish and weights, nothing to earn (`src/game/trips.ts`). The earning rules (Baby first, buying rods, earning boats) are still in the code and tested, but set aside while a spot is fished.
- All twenty fish are in: six built in code (Arapaima, Peacock Bass, Dorado, Bonefish, Snook, Tarpon), fourteen as picture fish (`src/fish/picture.ts`).
- Cast by pressing on the water, pulling back and letting go. Chum (button or C). Big fish keep deep and dim. Fish hold near rocks, weed, logs, reef and floating weed.
- The fight: reel slider, runs, bolts near the boat, leaps in slow motion, a jolt on a run, a V wake on the line. The view swings down toward a hooked fish.
- The catch: the one view through the angler's eyes, modelled on the owner's second video (decision 31, the video is `reference/videos/catch-landing.mp4`). Smooth gloved hands with bare fingertips and an olive sleeve (decision 32), wooden rail, clear water over a pale shoal with dark rocks, the fish drawn in and lifted by the jaw.

## What was checked on the last build
- `npm run typecheck` clean, `npm test` 65 passed, `npm run build` OK (about 5.6 MB with the picture fish).
- A scripted player (`tools/game-look.mjs`) landed one fish with no page errors at each spot: row boat by mouse, sailboat and yacht by keyboard, beach by touch at phone size.
- The catch was photographed at six moments from the row boat, yacht and beach at laptop size and from the sailboat at phone size, and compared with the video by eye.

## What was never checked
- Playing by hand, a real phone, and every sound.
- The slow motion on a leap and the jolt on a run were never seen happening; the V wake was seen in one still picture.
- `tools/fish-look.mjs`, the gallery, the compare page, `make-handoff.mjs` and `make-plumbing.mjs` were not rerun after the top-down redesign. `make-handoff.mjs` output is stale.

## Known weak spots (tell the owner plainly if he asks)
- Both hands in the catch are now the modelled hand (decisions 34, 35); the simpler hand of decision 32 shows only for the first moments after the game opens, while the modelled hands are being shaped. The reel's body is still lumpy close up. The left hand turning palm up as it reaches, and the sleeve where it meets the glove, have only been seen in still pictures.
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
- A fresh machine may lack the Python packages the build needs for the picture fish: `pip install pillow numpy scipy`. Without them the build still finishes but leaves out the fourteen picture fish (it says so in its last line).
- The test browser draws in software at about 5 frames a second, so the game runs at about a fifth of real speed in it. A scripted catch takes 4 to 8 minutes. Run two at once in the background at most.
- `window.__game` in the built page lets a script read and drive the game (`session`, `save`, `world`, `frame(dt)`, `landing()`, `landingTime()`, `screen(x, y)`).
- `node tools/catch-film.mjs <spot> [species]` films the whole catch (6.6 s at 25 frames a second, about 3 minutes in the test browser) into `lab/output/catch-<spot>.mp4`. Decision 36 (the held fish swings, kicks and drips) was judged from these films. Decision 37 (his body leans, a real jointed arm) and 38 (forehead camera, fish held close with a bent arm) too. On the test browser the first catch picture can take half a minute: `catch-look.mjs` now waits up to three minutes for each.
- `node tools/catch-look.mjs <spot> [species]` photographs the catch at eight moments (set others with `MOMENTS=1,2.5,4`) without playing a fight. `node tools/game-look.mjs laptop --trip=yacht --hands=pointer` plays a whole catch.
- Anything created in `landingFrame` in `src/main.ts` is drawn that same frame, after the per-frame updates have run: set its size when it is made (a foam patch once flashed full-size for one frame because of this).
- Picking the opening spot in a script: click `#panelSheet.on [data-trip="rowboat"]`.
- Commit and push before ending a turn; no pull request unless he asks.
