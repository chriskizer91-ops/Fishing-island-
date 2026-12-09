# Fishing Island (working name)

A 3D fishing game that runs in the browser as one HTML file. Fish from an island at the mouth of a river, then from boats you earn. The rod decides the heaviest fish you can land; heavier catches earn better boats; boats reach new places. Every fish is built in code from the owner's reference pictures, and landing one brings up a card with the fish swimming on it, its name, weight and size class.

Status: a playable first demo. Three places and six of the twenty fish are in; casting, the reel-slider fight, the catch card, selling, rods, boats, the journal and sounds work.

```
npm install
npm run typecheck
npm test
npm run build      # writes dist/fishing-island.html: open it in a browser
```

- `docs/GAME-RULES.md`: the agreed rules. `docs/WEIGHT-RULES.md`: the owner's rules for weights, size classes and the journal.
- `docs/DECISIONS.md`: what the owner has decided. `docs/IDEAS.md`: wanted, not built yet.
- `CLAUDE.md`: the map of the folders, the owner's standing rules, where code came from.
- `node tools/make-handoff.mjs`: packs the whole game into one document and a zip (in `dist/`) to hand to another developer or AI model. `node tools/make-plumbing.mjs` does the same for just the water, land and fish.
