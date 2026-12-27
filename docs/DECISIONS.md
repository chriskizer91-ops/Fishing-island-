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

32. **The landing is made to look real** (owner, 2026-12-27: "improve the visual realism of landing the fish... the 3d models for a few of the fish and the fisherman and anything else"). For the landing close-up only, this replaces the plain flat-faced style of decision 28; the view from above keeps it. My choices, all open to change:
    - **The angler**: modelled hands in fingerless gloves, bare forearms, rolled olive sleeves and a watch. The left hand takes the fish by the lower jaw. In code: `src/props/hands.ts`; photographed on their own by `tools/hands-look.mjs`.
    - **Built in code now**: Cobaltback Marlin, Brackwater Bull Shark, Greengold Mahi, Boulderback Grouper (ten species in all; ten are still picture fish). The Tarpon and Dorado have new heads; the Tarpon has its upturned mouth.
    - (Giants were at first held alongside in the water. The owner changed that the same day: decision 33.)
    - **The water**: rings that bend the surface, foam that breaks up, fine spray, water running off the fish, and a wet shine on it. In code: `src/view/catchWater.ts`, and the parts of `src/world/ocean.ts` and `src/fish/kit.ts` that are off except in a landing.
    - **The boat side, sand and rocks** are grained wood, rippled sand and natural boulders: `src/props/closeup.ts`.
    - The fine skin of the fish is painted during the fight, so it is there when the landing starts.

33. **Giants are lifted out whole, and it is a struggle** (owner, 2026-12-27: "Lift the giants out whole but make it look like a struggle"). From 110 lb up. My choices for how, all open to change: he lets the rod down and takes the fish in both arms, one under its throat and one under its belly; two heaves slip back before the third brings it clear; its tail beats the water white and it goes on kicking; his arms shake and the view rocks; the view widens so the whole fish fits; the screen says "Heave!". It takes 3.2 seconds to lift and is held for 2.1 (a smaller fish: 1 and 1.3). In code: `GIANT`, `HEAVES` and `landingFrame` in `src/main.ts`.

34. **The fisherman and the landing were started again from nothing** (owner, 2026-12-27: "The arms get really long and the hand models don't look good... The hand and landing the fish. 3D modeling I think needs to be reworked completely"). The fish models stay. My choices for how, all open to change:
    - **Why it was wrong**: the view sat at his eyes while the fish was metres away, so his arms were stretched and his hands enlarged to reach it.
    - **He is a whole man now**, not a pair of hands: `models/angler/angler.glb`, made by `tools/angler_bake/bake.py` from MakeHuman's body, clothes and photographed skin (public domain, CC0; `docs/SOURCES.md`). Bib overalls, white shirt, straw hat, sunglasses. This is a ready-made human body shaped and dyed for the game, not one built from formulas; the fish are still built in code.
    - **His bones never change length** (`src/props/fisherman.ts`). Where he cannot reach, the fish is brought to his hands.
    - **Two shots** (`src/view/landing.ts`): through his own eyes while he winds it in and reaches down (as in the owner's second video, decision 31), then from just off the boat looking back at him as he hauls it out and holds it up. The second shot is new: from his own eyes no one can see a whole 12 foot fish in a man's arms.
    - **How each is held**: across his chest in both arms; a ray by its wings; a giant (110 lb up) after two heaves that slip back (decision 33); a monster too big for any arms is dragged out whole and across the side of the boat, with him hanging on where its back is low enough to see him.
    - On the beach he wades in shin deep, so the fish has water to swim in.
    - The hands of decision 32 (`hands.ts`) are gone.

35. **The outside view of the lift stays** (owner, 2026-12-27: "Keep the outside view", after seeing it in the demo and on film). The fish is wound in through his eyes, then he is seen from just off the boat as he hauls it out and holds it up. This settles the second shot of decision 34; the rest of that decision is still my choices.

## Open
- How rods are earned. The owner said "you earn rods and you earn boats". For now boats are earned by the weight of your heaviest catch and rods are bought with fish money (`GAME-RULES.md`, section 2). To be confirmed with him.
- **Bait, more lines and the other mechanics in `IDEAS.md`** (owner, 2026-12-09). He raised bait (buy it, catch it, use smaller fish; caught bait is better than bought) and one to four lines that quietly raise the odds of a bite and of a big fish, and said he likes all the ideas listed. They are wanted; the details and numbers are not settled.
- The price per pound of each species, and the bonus for Massive and Supermassive fish.
- `WEIGHT-RULES.md` rule 5 says the Arapaima is the heaviest fish. With decision 8 the shark is heavier; the Arapaima stays the heaviest in the river. The owner's document has not been edited.
- What the modelling helpers say the fish kit still lacks, for the remaining ten fish: see-through fins, thin separate spines on spiny fins, an open mouth with teeth, whiskers, real relief on the head, and a builder of its own for the ray.
- The big sailboat (the catamaran) is not brought over yet; the game shows the small sailboat in its place.
