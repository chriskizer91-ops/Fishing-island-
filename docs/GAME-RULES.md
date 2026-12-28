# How the fishing works

Agreed by the owner on 2026-12-09 ("every thing in the rules proposal is good"; "the rod decides the heaviest fish you can land. And you earn rods and you earn boats"). It builds on his weight rules (`WEIGHT-RULES.md`). The rules are in code in `src/game/` (`catch.ts`, `tackle.ts`, `places.ts`, `spawn.ts`) and checked by `npm test`.

Every number here is a starting value, to be adjusted once the game can be played.

## 1. The weight ladder
**Your rod decides the heaviest fish you can land.** That one rule gives the whole game its order, because your first-catch weights already climb from 2 oz to 20 lb.

| Step | Rod | Lands fish | New species you meet here (their Baby weight) |
|---|---|---|---|
| 1. Ounces | Cane pole | under 1 lb | Peacock Bass 2 oz · Bonefish 4 oz · Arowana 8 oz · Snook 12 oz |
| 2. Single pounds | Light rod | under 10 lb | Payara, Jack, Barracuda, Mahi 1 lb · Dorado 2 · Ray 3 · Wolffish 4 · Tarpon, Sailfish 5 · Tambaqui 6 · Shovelnose, Grouper 8 · Arapaima 9 |
| 3. Tens | Boat rod | under 100 lb | Embertail Catfish 10 · Bull Shark 12 · Marlin 20 |
| 4. Hundreds | Big-game rod | under 1,000 lb | No new species: this is where the giants grow up |
| 5. Monsters | Fighting chair | anything | The 1,000 lb marlin and the 2,000 lb shark |

Each step also brings bigger sizes of the fish you already know. A 12 lb Massive Peacock Bass needs the boat rod. So does a 60 lb Medium Arapaima.

**A fish too heavy for your tackle can still take the bait.** It runs, the line parts, and you saw it. By your rule 1, a fish that got away doesn't use up its first catch. This is how the player learns what the next rod is for.

## 2. Boats
You start on the shore with no boat. Each boat is earned by landing a fish of a certain weight, and each one takes you further.

| Boat | Earned by landing a fish of | Already built in |
|---|---|---|
| On foot (the home island) | you start here | |
| Row boat (first planned as a raft) | 12 oz | `src/props/catchBoats/` |
| Sailboat | 5 lb | `src/props/catchBoats/` |
| Yacht (first planned as a big sailboat) | 50 lb | `src/props/catchBoats/` |

The row boat can be earned with the first rod: a Baby Snook from the home island weighs 12 oz.

**Rods are bought with the coins you get from catching fish** (owner, 2026-12-28; section 5). Boats come from the weight of your heaviest catch (above), so that both catching big fish and selling fish matter.

## 3. Where the fish live
The game starts on a sandbar island at the river mouth. Upriver is fresh water, seaward is salt. The boat decides how far you can go; the rod decides what you can land when you get there.

| Place | Reached by | Fish |
|---|---|---|
| Home island, the river mouth | On foot | Peacock Bass, Snook, Bonefish on the flats beside it |
| Flooded forest edge | Row boat | Arowana, Peacock Bass, Payara |
| Main river channel | Row boat | Payara, Dorado, Ray on the sand |
| Backwater creeks and lagoons | Sailboat | Wolffish, Tambaqui |
| The deep bends | Sailboat | Shovelnose, Embertail Catfish, Bull Shark |
| The far lake | Sailboat | Arapaima |
| Mangroves and the bar | Row boat | Snook, Tarpon, Jack, Bull Shark |
| The reef edge | Sailboat | Barracuda, Grouper, Jack, Bull Shark |
| Blue water | Yacht | Mahi, Sailfish, Marlin |

The Bull Shark is the one fish found on both sides: in the mangroves at the river mouth, on the reef, and in the deep bends far up the river.

## 4. What is in the water
The fish are under the water like the shark, so you see them before you cast.

- Each fishing spot holds about **eight fish you can see**, of the species that live there. You cast to the one you want.
- **A species you have never landed only ever shows up as Babies.** After you land your first one, the bigger sizes start appearing. This is your first-catch rule, seen in the water. The moment the first one is landed, the others of that species already at the spot have their sizes rolled too, so you are not left catching a row of identical Babies (added 2026-12-09 while testing the demo; my choice).
- After that, each fish's size is rolled with your odds. Because you can see eight fish and pick one, those odds feel much kinder than they look:

| | Your odds per fish | A spot with 8 fish has one in view |
|---|---:|---:|
| Massive | 3% | about 1 visit in 5 |
| Supermassive | 0.2% | about 1 visit in 60 |

- **Home water makes big fish likelier.** Every species has one place it grows biggest (the far lake for the Arapaima, the deep bends for the Catfish, blue water for the Marlin; the full list is `HOME_WATER` in `src/game/places.ts`). There the big sizes are three times as likely: a Massive in view about every second visit, a Supermassive about 1 visit in 20.
- A spot's fish change when you sail away and come back, and at each dawn.
- Big fish are harder to land, not just rarer: they fight longer and run more often, so seeing one is the start of the story, not the end.

## 5. Money
A fish sells by **weight and type**: pounds times a price per pound for that species, with a bonus for Massive (1.5 times) and Supermassive (3 times) fish. Rarer species pay more per pound, so a 5 lb Arowana is worth more than a 5 lb Catfish. A landed fish is sold on the spot and the catch card shows what it fetched. Money buys the next rod.

Starting prices, not yet agreed (`src/game/money.ts`):

| Coins per pound | Fish |
|---:|---|
| 9 | Arowana |
| 8 | Bonefish |
| 7 | Sailfish |
| 6 | Peacock Bass, Dorado, Snook, Mahi, Marlin |
| 5 | Payara, Ray, Arapaima |
| 4 | Wolffish, Tambaqui, Shovelnose, Jack, Barracuda, Tarpon, Grouper, Shark |
| 3 | Embertail Catfish |

| Rod | Price |
|---|---:|
| Cane pole | you start with it |
| Light rod | 15 |
| Boat rod | 200 |
| Big-game rod | 2,500 |
| Fighting chair | 15,000 |

## 6. Casting (owner, 2026-12-09)
You see the fish and cast to the one you want (`src/game/cast.ts`).
- Aim, hold to build power, let go. The power runs up and back down while you hold; the float lands 8 to 58 m out.
- Within about 9 m of a fish: it swims over and bites. You then have a moment to strike.
- Within about 2 m of a fish: it is scared off.
- Further than that from every fish: nothing happens.

## 7. The fight (owner, 2026-12-09)
A slider sets how fast you reel (`src/game/fight.ts`).
- Reeling faster brings a resting fish in sooner and tires it sooner, but puts more strain on the line.
- When the fish runs, ease off. Fully off, it takes line; a little pressure holds some back; too much and the line breaks. If it takes all your line, it is gone.
- How hard a fish fights depends mostly on how close it is to your rod's limit, and a little on its sheer size. The first 2 oz fish cannot break the line however badly it is played.
- A fish too heavy for the rod bites and fights until its first run, which breaks the line whatever you do. It does not count as caught, so its first catch is still to come.

## 8. The sea fish's sizes (to go with the river table in `WEIGHT-RULES.md`)
Smallest weight in each size, then the cap. The first number is the first catch.

| Sea fish | Class minimums | Cap |
|---|---|---:|
| Greyghost Bonefish | 4 oz · 1 lb · 13 lb | 17 lb |
| Inkline Snook | 12 oz · 3 lb · 40 lb | 55 lb |
| Brassflank Jack | 1 lb · 4 lb · 50 lb | 68 lb |
| Greengold Mahi | 1 lb · 3 lb · 15 lb · 40 lb · 75 lb | 90 lb |
| Daggerjaw Barracuda | 1 lb · 5 lb · 70 lb | 95 lb |
| Stormsail Sailfish | 5 lb · 20 lb · 115 lb | 150 lb |
| Silverking Tarpon | 5 lb · 25 lb · 220 lb | 290 lb |
| Boulderback Grouper | 8 lb · 25 lb · 120 lb · 350 lb · 600 lb | 700 lb |
| Cobaltback Marlin | 20 lb · 60 lb · 250 lb · 700 lb · 1,200 lb | 1,400 lb |
| Brackwater Bull Shark | 12 lb · 50 lb · 250 lb · 600 lb · 1,200 lb | 2,000 lb |

The shark is the heaviest fish in the game; the Arapaima stays the heaviest in the river. The real record bull shark (about 698 lb) is a Massive here, so the player has a real-world point of comparison before the 2,000 lb Supermassive, the same way the Arapaima works. The 20 lb Marlin baby outweighing the 12 lb Shark baby is on purpose, like your Arapaima and Catfish: a first catch hints without giving away the ranking.

The marlin and grouper caps follow real records that were checked (1,402 lb and 680 lb). The other seven sea fish follow record weights from memory that could not be confirmed, which only matters if the game ever claims they are real records.

## 9. The demo's four spots (owner, 2026-12-09)
The demo lays the whole game open with nothing to earn first (`DECISIONS.md`, 22). It opens on a choice of where to fish, and you can change at any time:

| Spot | Rod | Fish | Weights |
|---|---|---|---|
| The beach | Light rod | Peacock Bass, Bonefish, Snook, Jack, Payara, Arowana | 2 oz to 10 lb |
| The row boat (river) | Boat rod | Dorado, Payara, Arowana, Wolffish, Tambaqui, Ray, Shovelnose | 3 lb to 100 lb |
| The sailboat | Big-game rod | Tarpon, Barracuda, Grouper, Catfish, Arapaima, Mahi, Sailfish | 25 lb to 350 lb |
| The yacht | Fighting chair | Marlin, Shark, Arapaima, Grouper, Catfish, Tarpon | 220 lb to 2,000 lb |

Every size in a spot's range is equally likely and the rod lands all of them. Sections 1 to 5 (the ladder, earning boats, places, Baby first, buying rods) are the rules of the full game and are set aside while a spot is being fished. In code: `src/game/trips.ts`.

## 10. Reading the water (owner, 2026-12-09)
- **Depth.** Small fish keep near the surface and are plain to see. The bigger a fish is for its spot, the deeper it keeps and the dimmer it looks. The shark keeps deepest of all. A fish comes up for the bait, on the line, or to chum.
- **Structure.** Each spot has three or four things the fish hold near (rocks, weed beds, sunken logs, coral, floating weed far out). Every fish makes its home round one of them, so that is where to cast.
- **Chum.** Thrown along the aim line, about half a cast out. Fish whose home is within 34 m gather round it at the surface for 24 seconds, and up to two more swim in. It can be thrown again 30 seconds after the last throw.

## 11. A harder fight (owner asked, 2026-12-09; the numbers are mine)
- A fish with more than about a third of its strength left bolts when brought within a few metres. Tire it first.
- A run starts with a jolt of strain, from nothing for a weak fish up to about a third of the bar for the strongest.
- On the demo's spots, a fish's strength is set by its weight against the spot's heaviest fish, not against the rod's limit.
- A fish that is nothing to the rod (the first 2 oz Baby on the cane pole) does neither: anyone can land it.

## 12. Better rods, and longer fights with bigger fish (2026-12-28)
The owner: the rod "gets upgraded as well as the boat. Both are visually upgraded and gameplay mechanics upgraded." What each rod does is my proposal, open to change (`feel` in `src/game/tackle.ts`):

| Rod | What is new about it |
|---|---|
| Cane pole | A pole and a line |
| Light rod | A reel, to give and take line |
| Boat rod | A smooth drag: strain builds more slowly on a run and the jolt at its start is softened; more line |
| Big-game rod | Also a low gear: wound slowly (the left half of the slider) while the fish rests, it tires the fish more for less strain; more line |
| Fighting chair | Also a harness: hold "Lean back" (or F, or Shift) while the fish runs and it takes less than half the line and strain builds slowly, for about two and a half seconds; then he needs about six to get his breath back |

**A heavier fish lasts longer.** Before this, a 2,000 lb shark was landed as quickly as a 5 lb bass (about 20 seconds). Now, for a careful player: 9 lb about half a minute, 90 lb about a minute, 900 lb about two, the 2,000 lb shark two and a half (`toughness` in `src/game/fight.ts`).

## 13. Each fish fights in its own way (2026-12-28)
What the real fish do is in `FISH-FIGHTS.md`; which fish does what is in `src/game/temper.ts`; how it plays is in `src/game/fight.ts`. A fish shows what is coming (half a second), then does it. The words on the screen turn green while the answer is right. The right answer tires the fish faster.

| Move | What to do | If not | Who |
|---|---|---|---|
| Runs, or goes deep | Ease off (or lean back in the harness) | The line snaps | Nearly all |
| Jumps | Stop reeling: slack line | The hook works loose, strain | Dorado, sailfish, tarpon, mahi, marlin, arowana, payara, barracuda ... |
| Shakes its head | A slow, steady reel | Slack: the hook works loose. Fast: strain | Bass, arapaima, shark ... |
| Swims at him | Reel as fast as he can | The hook falls out of the slack line | Bonefish, sometimes marlin |
| Dives for cover | Reel hard, hold it out | It gets round a rock or a log | Snook, grouper, catfish, wolffish ... |
| Snagged | Stop reeling, let it swim out | The line wears through | Any that reach cover |
| Clamps to the bottom | A steady pull, not too hard | Nothing moves, or the line snaps | Ray, catfish |
| Circles | Reel as it swings toward him | It gains nothing | Jack, bonefish |
| Comes up for air | Reel fast | It gets its strength back | Arapaima, tarpon |
| Rolls in the line | A slow reel | Its skin wears the line | Shark |

A fish can now also be lost because it threw the hook, or the line was cut. The biggest snook, tarpon, marlin and arapaima jump less, and most of those only half out. The journal says how each kind fights once one has been landed.

A fish brought close with fight left in it now shows that it has seen him (a third of a second) before it bolts.

In simulated fights a player who answers rightly lands every fish if he is a third of a second late, 98 in 100 or more at half a second, and 85 to 93 in 100 at three quarters; one who only reels flat out loses nearly all but the small ones.

## 14. Bait (his idea, 2026-12-09; built 2026-12-28)
**The rod decides what you can land. The bait decides who bites.** In code: `src/game/bait.ts`. Three kinds, each better than the last:

| Kind | Baits | How you get it |
|---|---|---|
| Bought | Worms (free, never run out), bread (5 for 2 coins), shrimp (5 for 5) | The shop |
| Netted | Jungle fruit, crabs, beetles, minnows | The Net button: three to six of what lives in that water, every 20 seconds |
| Live fish | Your own catch: under 1 lb, 1 to 5 lb, 5 to 20 lb | "Keep for bait instead" on the catch card. The money goes back |

**Who loves what.** Peacock Bass: minnows. Arowana: beetles. Tambaqui: fruit. Ray and Bonefish: crabs. Tarpon: crabs, or live fish. Everything else hunts, and **big fish want big bait**: a hunter under 20 lb loves a fish of a few ounces, from 20 to 200 lb one of a pound or more, over 200 lb one of five pounds or more. One size out it will still take it; two sizes out it will not.

- A fish **comes from further off and bites at once** for its favourite (13 m instead of 9). For something it merely eats, it noses about for up to three seconds first.
- For the wrong bait it comes for a look and turns away. It is not scared, the bait is not lost, and the player gets a hint.
- **What you find out is written down**: in the journal under each fish, in the bait box under each bait. While a cast is lined up the ring is green over a fish known to take the bait on the hook, yellow over one not tried yet.
- No bought bait is anyone's favourite, and none tempts a big fish.
- A bait is used up when a fish takes it, even if the strike is missed.
- Room for live fish grows with the boat: 3 on foot, then 5, 8 and 12.

## 15. Career and free play (2026-12-28)
**Free play**: pick any place, time of day, water, boat and rod; every bait, nothing to earn (`ownTrip` in `src/game/trips.ts`). The four ready spots of section 9 are in it.

**Career**, from the beach up:
Sections 1 to 5, now playable: the cane pole, worms, no boat, Babies first. Sell fish to buy rods; land heavier fish to earn boats; each boat opens more of the nine places. A place says beforehand when its fish are too heavy for the rod in his hands, and a lined-up cast says so in red. Two small bars under the name of the place show how far off the next rod and the next boat are. In simulated play a good player reaches the yacht and the fighting chair in 85 to 160 casts.
