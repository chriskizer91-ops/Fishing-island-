# Ideas for mechanics

The owner asked on 2026-12-09 for bait, and for "all the cool mechanics that could be in a fishing game". He then said "I do like all the ideas that you've listed already", so everything below is wanted. The details and numbers are still open; a mechanic becomes a rule when it moves to `GAME-RULES.md`.

## Bait (the owner's idea, sketched out)
He said: buy bait, catch bait, use smaller fish as bait, and caught bait should be better than bought bait.

**The rod decides what you can land. The bait decides who bites.** That gives the player two things to think about on every cast.

Three kinds of bait, each better than the last:

| Bait | Where it comes from | Who takes it |
|---|---|---|
| **Bought bait**: worms, bread, shrimp | The shop on the home island. Cheap. | The small fish and most Babies. Enough to start the game. |
| **Gathered bait**: fruit and nuts, crabs, beetles, a net of minnows | Free, found in the world: fruit under the flooded forest trees, crabs on the sand flats, a cast net thrown in the shallows. | Each is one species' favourite. Tambaqui eat fruit that falls in the water. Bonefish and Tarpon eat crabs. Arowana jump for beetles. |
| **Live bait**: a small fish you caught yourself | Your own catch. Every small fish is a choice: sell it, or put it on the hook. | The hunters and the giants. The best bait in the game. |

**Big fish want big bait.** This makes the fish into a food chain that follows the same weight ladder as the rods:

| On the hook | Brings |
|---|---|
| A fish of a few ounces (a Baby Peacock Bass, a Bonefish) | Payara, Dorado, Wolffish, Snook, Jack, Barracuda |
| A fish of a pound or two | Catfish, Shovelnose, Arapaima, Grouper, Tarpon, Sailfish |
| A fish of five or ten pounds | The big Marlin and the big Shark |

So the 2 oz bass you caught in the first minute is still useful at the end of the game: it is how you catch the thing that catches the Marlin.

How it would work with the agreed rules:
- You still see about eight fish and cast to the one you want. With its favourite bait it bites fast. With bait it tolerates it bites slowly. With the wrong bait it ignores you, and you learn something.
- The journal could record each species' favourite bait once you find it out.
- A bait fish was landed first, so it has already counted in the journal. Using it as bait changes nothing there.
- Lures could be a later addition: never used up, but never a favourite.

## More lines in the water (the owner's idea, 2026-12-09)
He said: one line, two, three, four, and all it does is raise your odds of a bite and of a high-quality fish. The player never sees a dice roll.

- **Each line is one more bait in the water**, with its own hidden roll for a bite. More lines means less waiting and more chances that one of the fish is a big one.
- **Lines come with the boat**, as rod holders: one on the shore, two on the raft, three on the small sailboat, four on the big sailboat. It is one more thing a better boat gives you.
- **Each line can carry different bait**, so you can fish for the Dorado and the Catfish at once.
- **Two bites at once** is the exciting moment: you can only fight one fish, and the other may come off while it waits.

What it does to the odds (starting values):

| Lines | A bite within a minute | At least one Massive among the fish that bite |
|---:|---:|---:|
| 1 | 40% | 3% |
| 2 | 64% | 6% |
| 3 | 78% | 9% |
| 4 | 87% | 11% |

His odds for each single fish stay exactly as in `WEIGHT-RULES.md`. More lines only means more fish get a turn.

## Casting and reeling in (chosen by the owner, 2026-12-09; numbers still being tuned)
Laptop first, phone as well. Both are playable in the Cast and Reel Lab (`lab/reel-lab.html`, published at https://claude.ai/artifact/RcgerAyxHXpfbtrBS4Q7Jx).

**Reeling: a slider for how fast you reel.** The owner tried three ways (hold and ease; hold and steer; crank in rhythm) and chose hold and ease, changed so that a slider from left to right sets the reel speed.
- Slide right to reel faster. A resting fish comes in sooner and tires sooner, but the line carries more strain.
- When the fish runs, slide left. All the way left it takes line freely; a little pressure holds some line back; too much and the strain climbs until the line snaps.
- So there is a choice on every fish: reel hard and risk the next run, or reel gently and take longer.
- Laptop: drag with the mouse, or the arrow keys, with Space to let go at once. Phone: drag a thumb.

**Casting: aim, hold for power, let go.** This is the agreed rule "you see the fish and cast to the one you want", made into something you do.
- Aim at a fish shadow. Hold, and a marker runs out along the aim line and back; let go to drop the float where the marker is.
- Near a fish (within about 9 m): it swims over and bites.
- On top of a fish (within about 2 m): it is scared off.
- Nowhere near one: nothing happens, cast again.
- Laptop: the mouse, or the arrow keys and Space. Phone: touch, drag to aim, lift to cast.

Still to try: wind that pushes the cast, bait that changes how far a fish will come, and nervous species (the Bonefish) that spook from further away.

## Bait models
The owner asked whether he needs to make pictures for the bait. He does not: worms, shrimp, crabs, fruit, beetles and minnows are small and simple, and are seen an inch high on a hook, so a modelling helper builds them in code, the way the small found objects in Sandcastle Cays were made. Live bait is one of the game's own fish at its smallest size, which already has a model. A picture would only be wanted if he has a particular look in mind for one.

## Other mechanics worth having
My picks for the first version are marked **(pick)**.

**The catch itself**
- **Each species fights its own way (pick).** Tarpon, Arowana and Marlin jump and can throw the hook. Catfish dive for sunken logs. The Ray sticks to the bottom. Payara shake their heads. The sailboat game already has a reel-in fight to build this on.
- **The shark takes your fish (pick).** Fight a fish too long where sharks live and the shark may bite it in half. You land half a fish, worth half. The shark is already built in both of your games.
- **The one that got away.** When a fish too heavy for your rod breaks the line, the journal keeps a "seen, not landed" entry with a shadow. It is the reason to buy the next rod.
- **The weigh-in.** The catch card shows the scale needle swinging before it settles, so a personal best is a moment.
- **Spooking fish.** Casting right on top of a fish, or sailing over it, scares it off. Bonefish on the flats are the nervous ones.

**The world**
- **Time of day and weather (pick).** Dawn and dusk bite best. Catfish feed at night. Both of your games already have day, night and weather.
- **Signs on the water (pick).** Diving birds, swirls and jumping minnows show where fish are feeding, so finding a spot is a skill and not a menu.
- **Ways of fishing by place.** A float from the shore, bait on the bottom for Catfish and Ray, and trolling: dragging a bait behind the sailboat in blue water for Mahi, Sailfish and Marlin. Trolling suits a game that already has sailing.
- **Tides and seasons (later).** The flats flood and dry with the tide; the forest floods in the wet season.

**The boat and the home island**
- **Boat add-ons (pick).** You said a boat you build up. Each piece does a job: a rod holder for a second line, a bait well that keeps live bait alive, a cooler so fish sell fresh, a lantern for night fishing, outriggers for trolling. The raft game already builds a raft piece by piece.
- **Orders from buyers (pick).** "The cook wants three Dorado." "The collector pays double for a Massive Arowana." It gives each trip a purpose and makes selling by weight and type more interesting.
- **Trophies.** Mount your heaviest of each species on the wall of a hut on the home island.
- **Keep or release.** Let a big fish go and it stays in that spot, a little heavier, for next time.

## What I would build first
Bait, fish that fight differently, the shark stealing fish, signs on the water, boat add-ons and buyers' orders. Together they give each trip a plan (what am I after, what bait does it want, where and when does it feed) and a risk (get it in before the shark does).
