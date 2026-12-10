# Decisions (the owner's, with dates)

1. **Fish are modelled in code from the owner's pictures** (2026-12-09), like the fish and sharks in the earlier games. One model per species that grows through its sizes, with the colour spreading and the scars appearing, not a separate model per picture.
2. **Both river and sea** (2026-12-09). The game starts at the mouth of the Amazon (or a place very like it). From there you can go deeper up the river, or sail round the sandbar islands and out into the ocean. The sea keeps the blue look of the earlier games. Bigger sea fish may come later.
3. **Fish are sold by weight and type** (2026-12-09). The money buys the boat upgrades.
4. **Ten more species for the sea are welcome** (2026-12-09), especially ones that are easy to model. A proposal with picture prompts is in `IMAGE-PROMPTS-SEA.md`; it is not agreed yet.
5. **Picture prompts are handed to the owner as a markdown document in the conversation** (2026-12-09).
6. **New 3D models are shown to the owner on an artifact preview page before they go into the game** (2026-12-09).
7. **Weights, size classes and the journal** follow `WEIGHT-RULES.md` (the owner's document).
8. **Ten river fish and ten sea fish** (2026-12-09). The river's big two are the Embertail Catfish and the Crimsonscale Arapaima. The sea's big two are a shark and a blue marlin, and the shark is the largest fish in the game, made massive.
9. **Progress goes by weight** (2026-12-09): the player starts among fish weighed in ounces, then single pounds, then tens, then hundreds. The first fish met of every species is still its Baby. Big fish should be special but not super rare.

10. **The rod decides the heaviest fish you can land** (owner, 2026-12-09). Five rods: under 1 lb, 10 lb, 100 lb, 1,000 lb, then anything. A fish too heavy for the rod can still bite; it breaks the line and does not use up its first catch.
11. **Rods and boats are earned** (owner, 2026-12-09). The boats go: on the shore, then a raft, then a small sailboat, then a bigger sailboat. All three boats are already built in his earlier games (the raft in Raft Simulation; the sloop and the 45 ft catamaran in Sandcastle Cays).
12. **The rest of the rules proposal is agreed** (owner, 2026-12-09: "every thing in the rules proposal is good"): the nine places and which fish live where, about eight visible fish to a spot, a species you have never landed shows only as Babies, home water makes big sizes three times likelier, and the sea fish's weights. It is now `GAME-RULES.md`, in code in `src/game/` and checked by `npm test`.

13. **Reeling in is "hold and ease" with a slider** (owner, 2026-12-09, after trying three ways in the lab): a slider from left to right sets how fast you reel. Laptop first, phone as well.
14. **Casting is something you do and can be good at** (owner, 2026-12-09: "we should do a cast test"). Tried in the Cast and Reel Lab (`lab/reel-lab.html`): aim at a fish you can see, hold for power, let go. The numbers are not settled.
15. **Bait is modelled in code by a helper; the owner does not need to make bait pictures** (he asked; this was my recommendation, 2026-12-09).

16. **The fish are built in code** (owner, 2026-12-09, after turning both trial fish around on the comparison page): "page size and how much better built in code looks, that's what we should go with", one model per species that changes with its size. This settles the question he raised about his sword method; decision 1 stands. The picture-bake trial stays in the repo for reference.
17. **The catch card shows the real 3D fish, swimming**, beside its stats (owner, 2026-12-09).
18. **Order of work** (owner, 2026-12-09): at least three species finished, then the game built far enough to place them and demo, then the full game. The three, all done: Crimsonscale Arapaima, Sunspot Peacock Bass and Gilded River Dorado (my choice of the second and third: a small, a medium and a giant fish).

19. **The first demo** (2026-12-09) has the three fish, the home island, the river channel and the lake, the raft and the small sailboat. Choices I made to get it playable, all open to change:
    - Fish in the water are drawn bigger than life, and bigger still when far away, with a faint ring on the water over each one. The landing ring turns green when a fish would come to the bait and red when the float would land on top of it. The catch card shows the fish at its true proportions.
    - The Places panel has two demo shortcuts that are not part of the game: borrow the small sailboat and the boat rod, and start over.
    - The angler is the castaway figure from Raft Simulation: a ready-made figure, not one built from formulas like the fish.
    - The class lengths of the Peacock Bass (0.20 to 0.72 m) and the Dorado (0.40 to 1.15 m) are the helpers' estimates for fish of those weights.

20. **The game is seen from straight above** (owner, 2026-12-09, with a short video of what landing a fish should feel like). The angler is a faceted sun hat seen from above with the rod reaching out from under it. The fish are seen from above through the water, using the models already built. The one time the view comes down is the landing: when a fish is beaten the view drops to the angler's own eyes, looking down at it thrashing at his feet (or at the side of the boat), with spray and rings on the water, the rod bent and the line tight, and then it is lifted out. After that comes the catch card. In code: `src/main.ts`.
21. **Casting with a mouse or a finger is a pull and a let-go** (my choice for his "rod flick with a simulated realistic feel", open to change): press on the water where you want to aim, pull back, and let go. How far you pull is how far the rod is drawn back and how far the cast goes; a ring shows where the float will land. Pressing on the hat instead works like a catapult. The keyboard and the on-screen button still do hold-and-let-go.
22. **The demo is the whole game with nothing to earn first** (owner, 2026-12-09: "the demo aspect should be the entire game without having to level up"). It opens on a choice of four spots: the beach, a row boat, a sailboat, a yacht. Each has better gear and bigger fish than the one before. In code: `src/game/trips.ts`. Choices I made, all open to change:
    - What each spot holds is in `GAME-RULES.md`, section 9. (At first only six fish were in; decision 23 brought in the rest.)
    - Every size in a spot's range is as likely as any other, and the rod always lands them. The owner's own rules (first catch is the Baby, rods bought, boats earned, a fish too heavy breaks the line) are still in the code and still checked, but are set aside while a trip is on.
    - Fish are drawn much bigger than life from above (about 2 to 5.4 m long on a screen about 18 m deep), each leaning a little to one side so some of its flank colour shows, with a plain shadow under it. The hat, rod and boats are drawn one and a half times life size. Distances are drawn at a quarter of the rules' distances so the whole cast fits the screen.
    - The row boat and the yacht are new, plain boats made in code for this view (`src/props/tripBoats.ts`). The sailboat is the Sandcastle Cays sloop.
    - The Rods shop is hidden in the demo, because every spot brings its own rod.

23. **Fish with no code-built model use the model made from their picture** (owner, 2026-12-09), so all twenty fish are in the game. Six are built in code (Arapaima, Peacock Bass, Dorado, Bonefish, Snook, Tarpon); the other fourteen are picture fish (`src/fish/picture.ts`, packed in by `tools/build.mjs`). Side-on they look like his paintings; from above their backs are plain, so they are drawn leaning further over. Their lengths are my estimates from their weights. The page grew from 1.2 MB to 5.6 MB.
24. **It does not have to be realistic in scale or look; it has to feel real to someone who fishes** (owner, 2026-12-09): how the fish move, and being able to read the water ("that fish is over there; if I throw this in it will come"). From this:
    - **Fish swim like fish**: they cruise toward a point that drifts about, turn no faster than a fish can, glide, and now and then dart. A fish at the surface leaves a ring.
    - **Small fish near the top, big fish deep** (his idea): the bigger a fish is for its spot, the deeper it keeps and the dimmer it looks from above. The shark keeps deepest. A fish comes up when it goes for the bait, when it is hooked, or when chum brings it up.
    - **Chum** (his idea): a Chum button (or the C key) throws a handful on the water along the aim line. Fish within reach gather round it at the surface for about 24 seconds, and up to two more swim in. It can be thrown again after 30 seconds. Free and unlimited for now.
25. **Reeling in is harder** (owner, 2026-12-09: "we need to add more of a challenge to the reeling in"). My changes, open to tuning:
    - A fish with fight left in it cannot be led in: brought close, it sees you and bolts. It has to be tired out first.
    - A run starts with a jolt on the line, bigger for a stronger fish, so reeling hard into a run snaps the line. Ease off when the screen says it is about to run.
    - On the demo's spots a fish's strength goes by how big it is for that spot, so every spot has easy and hard fish.
    - A strong fish often leaps clear of the water when it runs, and the view closes in on the angler and the fish and follows them.
    - The very first Baby of the full game is exempt from all of this: anyone can still land it.
26. **The river is clear jade green, not the colour of tea** (2026-12-09, from his "blue crystal clear beautiful" water). The old colours are noted in `src/world/world.ts`.

27. **The view stands higher the further out you fish, and swings down when a fish is hooked** (owner, 2026-12-09). Close over the beach, then higher over the row boat, the sailboat and the yacht (0.8, 1, 1.3 and 1.6 times), so the boat is small on a wide sea and the bigger fish have room. When a fish is hooked the view swings from straight above to look out over the angler toward it (34 degrees), and swings back afterwards. The numbers are mine. In code: `HEIGHT` and `FIGHT_TILT` in `src/main.ts`.
28. **One plain style for everything that is not a fish or the water** (owner, 2026-12-10: "something that's maybe easier to render more dynamically for everything besides the water and the fish"). The hat, the row boat, the yacht and now the sailboat are all drawn with flat faces and plain colours; the detailed Sandcastle Cays sloop is no longer used in the game (its code is still in `src/props/boat.ts`). The sailboat has a short mast so it does not lean across the view in a fight. In code: `src/props/tripBoats.ts`.
29. **Fish hold near structure** (owner approved, 2026-12-10). Each spot has three or four things on the bottom or the surface that the fish make their homes round: boulders and a weed bed off the beach; sunken logs, weed and rocks from the row boat; coral heads and rocks from the sailboat; floating golden weed and a rock pile from the yacht. Which things, and where, are my choices. In code: `structure` in `src/game/trips.ts`, drawn by `src/view/structure.ts`.
30. **The fight is felt** (owner approved, 2026-12-10): a leap is watched in slow motion, the view jolts when a fish runs, is hooked or breaks the line, the line cuts a white V in the water as the fish moves, and the reel's clicks ring higher the more strain is on the line. The amounts are mine. In code: `slow`, `shake` and `wakeFrame` in `src/main.ts`.
31. **The catch looks like his second video** (owner, 2026-12-10: "get it as close to this visually as possible for the catch"). Seen through the angler's eyes: gloved hands on the rod and reel, the worn wooden side of the boat across the bottom of the view, clear water over a pale shoal with dark rocks and dancing light, rings and spray where the fish thrashes. The fish is drawn in to the boat, turns to lie along it, and a gloved hand reaches down and lifts it out by the jaw, side on. Choices I made to get there, all open to change:
    - On any boat the catch is seen over the same wooden rail from just above the water, whichever boat it is (the real boat is hidden for those seconds), and a pale shoal is put under the water there so it shows turquoise even far out at sea.
    - A hand reaching far out for a big fish is drawn larger than life, so it still reads as a hand.
    - On the beach there is no rail: he stands on the sand, and the real bottom is used.
    - In code: `startLanding` and `landingFrame` in `src/main.ts`, `src/props/closeup.ts`.

32. **A bigger water to explore: walk the beach, steer the boat** (owner, 2026-12-10: "a bigger map area to explore and being able to walk along a beach or move a boat around"). Each spot is now a map many casts across, and the view follows you over it. How it works is my choice, all open to change:
    - **To move**: tap the water (or the sand) without pulling back and he goes there; or hold the arrow keys or WASD. Pressing and pulling back still casts. Aim with Q and E on a keyboard.
    - **The beach** is 300 m of sand to walk. **The boats** roam a square of water: 260 m across for the row boat, 300 m for the sailboat, 340 m for the yacht. A boat picks up speed, glides to a stop and turns to face where it is going. From a boat you can cast in any direction.
    - **A chart** in the bottom-left corner shows the whole water: you, the things fish hold near, and the frame of what the screen shows. It does not show the fish: those you find by looking.
    - The view stands a little higher while you are moving, and comes back in when you stop to fish.
    - The catch close-up happens wherever you are standing.
    - In code: `roam`, `water` and `speed` in `src/game/trips.ts`; `moveAngler` in `src/game/session.ts`; the camera and `drawMap` in `src/main.ts`.
33. **Fish are spread over the whole water, each kind in its own way** (owner, 2026-12-10: "the fish being more naturally dispersed"). Before, every fish was within one cast of where you stood. My choices:
    - **Four ways of living.** *Schools* of three to five of a size that travel together (Bonefish, Jack, Payara, Dorado, Tambaqui, Mahi, Tarpon). *Ambushers* that sit tight on a rock, log or weed bed (Peacock Bass, Snook, Wolffish, Barracuda, Grouper). *Cruisers* that roam wide on their own or in pairs (Arowana, Arapaima, Sailfish, Marlin, Shark). *Bottom fish* that stay put, deep (Ray, Shovelnose, Catfish).
    - **Small fish near where you start, big ones further off**, so there is a reason to go and look.
    - **More fish and more structure**: 28 off the beach, 34 round the row boat, 32 round the sailboat, 26 round the yacht, with rocks, weed, logs and coral scattered over the whole map and not only at the start.
    - A fish you land, or lose for good, is replaced by another well out of sight, so the water never empties.
    - Off the beach no fish lives further out than a long cast and a bit.
    - In code: `WAYS` and `stockTrip` in `src/game/trips.ts`; `placeGroup`, `moveGroups` and `restock` in `src/game/session.ts`.
34. **Fish behave more like fish** (owner, 2026-12-10: "the fish behaviour in the water"). My choices:
    - A float landed on top of a fish scares its whole school: they bolt together, settle somewhere near, and stay wary for 12 to 22 seconds, ignoring any bait. It no longer ends the cast with a "lost" sheet; you just cast again.
    - A boat driven at more than half speed close to fish scares them the same way, and the screen says so. Ease up to them. (Tapping to go somewhere slows the boat as it arrives, so it does not do this.)
    - A fish sees a float that lands ahead of it from further off than one that lands behind it. Lead the fish.
    - A float that no fish saw is left lying for 10 seconds: a fish that swims by may take it. Tap to wind in sooner.
    - Arowana, Arapaima and Tarpon come up and roll at the surface now and then, which gives away where they are.
    - Fish keep clear of the boat's hull.
    - In code: `scare`, `moveSwimmers` in `src/game/session.ts`; `seenFrom` in `src/game/cast.ts`.
35. **The fight rebuilt** (owner, 2026-12-10: "fight difficulty needs work"). I measured the old fight with scripted players before changing it: every fish was either landed every time or lost every time, the biggest fish was in the boat in under 30 seconds, and no fish ever took all the line. The new fight, numbers mine:
    - **The fish pulls, you resist.** The strain on the line is how hard you reel times how hard the fish is pulling at that moment. A resting fish pulls little; a running fish pulls hard, hardest in the first instant (a lunge), and a strong fish lunges again in the middle of a run.
    - **Letting go is no longer safe.** A big fish given no resistance runs off with all the line and is gone. On a run you ease off to about half and hold it there; the screen says which way you are wrong ("ease off" or "it is taking line: lean on it").
    - **A moment's grace.** At breaking strain the bar and the words go red and there is under half a second to ease off before the line parts.
    - **The fish tires by being worked**: most when it runs against pressure, little when it is just held. The readout shows line out against all the line there is, and goes red near the end.
    - **How it plays out** with scripted players: small fish for the spot are landed by anyone in 10 to 25 seconds. The biggest take one to two and a half minutes, are lost by a player who reels flat out, and are lost by one who lets go on every run.
    - **Each rod has its own length of fight**: short on the cane pole and light rod, longest from the fighting chair.
    - **Each kind of fish fights its own way**: schooling fish make many short runs, cruisers (Marlin, Sailfish, Arapaima) fewer and much longer ones, ambushers and bottom fish run little but are heavy to move.
    - In code: `src/game/fight.ts` (`strainFor`, `GRACE`, `HEFT`, `Style`), `STYLES` in `src/game/session.ts`.
36. **The view goes up with a long run** (mine, 2026-12-10). A big fish can now take line far beyond a cast, so in a fight the view rises as far as it needs to keep both of you on the screen. From a boat it also turns to look along the line.
37. **The hands in the catch are round, with fingers that bend** (owner, 2026-12-10: "the hands pulling the catch in" need work). The two hands were stacks of boxes. They are now rounded working gloves with a padded back, a wrist strap and bare fingertips, and every finger bends at each joint to fit what it holds. This is the one exception to decision 28's flat-faced style, because the hands fill the picture. With it:
    - He **pumps and winds**: lifts the rod against the fish with the reel still, then drops it and winds in what he gained, and the fish comes nearer with each lift.
    - He lifts the fish by hooking his fingers over its lower jaw, thumb under the chin.
    - On a phone both hands come in toward the middle so they are on the screen, and the rod swings aside as the fish comes up.
    - In code: `createHand` in `src/props/closeup.ts`, `landingFrame` in `src/main.ts`.

## Open
- **This session's numbers are all first settings**: how big each water is, how fast you move, how many fish, how long fish stay wary, and everything in the fight. None has been played by a person yet.
- How rods are earned. The owner said "you earn rods and you earn boats". For now boats are earned by the weight of your heaviest catch and rods are bought with fish money (`GAME-RULES.md`, section 2). To be confirmed with him.
- **Bait, more lines and the other mechanics in `IDEAS.md`** (owner, 2026-12-09). He raised bait (buy it, catch it, use smaller fish; caught bait is better than bought) and one to four lines that quietly raise the odds of a bite and of a big fish, and said he likes all the ideas listed. They are wanted; the details and numbers are not settled.
- The price per pound of each species, and the bonus for Massive and Supermassive fish.
- `WEIGHT-RULES.md` rule 5 says the Arapaima is the heaviest fish. With decision 8 the shark is heavier; the Arapaima stays the heaviest in the river. The owner's document has not been edited.
- What the modelling helpers say the fish kit still lacks, for the remaining 17 fish: see-through fins, thin separate spines on spiny fins, an open mouth with teeth, whiskers, real relief on the head, and a builder of its own for the ray.
- The big sailboat (the catamaran) is not brought over yet; the game shows the small sailboat in its place.
