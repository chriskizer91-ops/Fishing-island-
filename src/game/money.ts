/**
 * Money (docs/GAME-RULES.md, section 5): a fish sells by weight and type, with
 * a bonus for the rare big sizes. Money buys the next rod.
 *
 * EVERY NUMBER HERE IS A STARTING VALUE. None has been agreed with the owner;
 * they exist so the game can be played and then tuned.
 */
import { OZ, rulesFor, type Fish, type SpeciesId } from './catch';
import { RODS, type RodId } from './tackle';

/** Coins per pound. Rarer and prettier fish pay more per pound; the giants pay less per pound but weigh a great deal. */
export const PRICE_PER_LB: Record<SpeciesId, number> = {
  bass: 6, arowana: 9, payara: 5, dorado: 6, ray: 5, wolffish: 4, tambaqui: 4, shovelnose: 4, catfish: 3, arapaima: 5,
  bonefish: 8, snook: 6, jack: 4, mahi: 6, barracuda: 4, sailfish: 7, tarpon: 4, grouper: 4, marlin: 6, shark: 4,
};

/** A Massive sells for this many times its weight price, a Supermassive for more. */
export const CLASS_BONUS = { massive: 1.5, supermassive: 3 };

/** What a fish sells for, in whole coins (never less than 1). */
export function fishValue(fish: Fish): number {
  const cls = rulesFor(fish.species).classes[fish.classIndex];
  const bonus = cls === 'massive' ? CLASS_BONUS.massive : cls === 'supermassive' ? CLASS_BONUS.supermassive : 1;
  return Math.max(1, Math.round((fish.oz / OZ) * PRICE_PER_LB[fish.species] * bonus));
}

/** What each rod costs. You start with the cane pole. */
export const ROD_PRICE: Record<RodId, number> = { cane: 0, light: 15, boat: 200, biggame: 2500, chair: 15000 };

/** The rod after this one, or null at the top of the ladder. */
export function nextRod(id: RodId): RodId | null {
  const i = RODS.findIndex((r) => r.id === id);
  return i >= 0 && i < RODS.length - 1 ? RODS[i + 1].id : null;
}
