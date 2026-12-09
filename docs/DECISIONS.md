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

## Open
- **How the fish are made** (raised by the owner, 2026-12-09). He agreed to fish built in code (decision 1), then asked whether his sword method (a million-triangle sculpt painted from his picture, baked onto a light model) would be better. Both are on trial: the Crimsonscale Arapaima in code, the Gilded River Dorado by the picture method. He chooses after seeing them side by side. Decision 1 stands until then. Both trials are finished and on one page for him to compare (`node tools/build-compare.mjs`; published as "Fish Model Comparison"). My recommendation to him: the picture method as the base, because it looks like his art and is far quicker per fish, with code filling in what a side picture cannot show (top, belly, face) and a lighter version for fish in the water.
- How rods are earned. The owner said "you earn rods and you earn boats". For now boats are earned by the weight of your heaviest catch and rods are bought with fish money (`GAME-RULES.md`, section 2). To be confirmed with him.
- **Bait, more lines and the other mechanics in `IDEAS.md`** (owner, 2026-12-09). He raised bait (buy it, catch it, use smaller fish; caught bait is better than bought) and one to four lines that quietly raise the odds of a bite and of a big fish, and said he likes all the ideas listed. They are wanted; the details and numbers are not settled.
- The price per pound of each species, and the bonus for Massive and Supermassive fish.
- `WEIGHT-RULES.md` rule 5 says the Arapaima is the heaviest fish. With decision 8 the shark is heavier; the Arapaima stays the heaviest in the river. The owner's document has not been edited.
