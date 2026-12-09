/**
 * What is in the water at a fishing spot (agreed 2026-12-09,
 * `docs/GAME-RULES.md`).
 *
 * A spot holds about eight fish you can see, of the species that live in that
 * place. You cast to the one you want. A species you have never landed only
 * shows up as Babies; after the first one is landed, each fish's size is
 * rolled with the class odds, three times kinder to the big sizes in the
 * species' home water. Each fish's weight is fixed when it appears, so the
 * fish in the water, the weight on the card and the journal all agree.
 */
import { rollFish, type SpeciesId, type Fish, type Journal, type Rng } from './catch';
import { HOME_WATER, HOME_WATER_BOOST, place, type PlaceId } from './places';

/** How many fish a spot holds. */
export const FISH_PER_SPOT = 8;

/**
 * Fills a spot. `spotKey` names this filling of this spot (for example
 * "forest:3:day12"), so every fish gets an id that stays the same if the
 * game is saved and loaded, and a landed fish is counted once.
 */
export function fillSpot(journal: Journal, placeId: PlaceId, rng: Rng, spotKey: string, count: number = FISH_PER_SPOT, only?: (species: SpeciesId) => boolean): Fish[] {
  // `only` leaves out species that cannot be shown yet (the demo has models for a few fish, not all twenty)
  const here = only ? place(placeId).fish.filter(only) : place(placeId).fish;
  const out: Fish[] = [];
  if (!here.length) return out;
  for (let i = 0; i < count; i++) {
    const species = here[Math.min(here.length - 1, Math.floor(rng() * here.length))];
    const boost = HOME_WATER[species] === placeId ? HOME_WATER_BOOST : 1;
    out.push(rollFish(journal, species, rng, `${spotKey}:${i}`, boost));
  }
  return out;
}
