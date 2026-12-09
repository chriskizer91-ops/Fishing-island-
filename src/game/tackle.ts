/**
 * Rods and boats (agreed 2026-12-09, `docs/GAME-RULES.md`).
 *
 * The rod decides the heaviest fish you can land. A heavier fish can still
 * take the bait: it runs, the line parts, and you saw it (which, by the
 * first-catch rule, doesn't use up that species' first catch).
 *
 * The boat decides how far you can go. You start on the shore.
 *
 * How each one is earned is a starting proposal, to be tuned once the game
 * can be played: rods are bought with fish money, boats are earned by landing
 * a fish of a certain weight.
 */
import { OZ, type Journal } from './catch';

export type RodId = 'cane' | 'light' | 'boat' | 'biggame' | 'chair';

export interface Rod {
  id: RodId;
  name: string;
  /** Lands fish lighter than this (oz). */
  underOz: number;
  /** What the step of the weight ladder is called. */
  step: string;
}

/** The five rods, in the order you earn them. */
export const RODS: Rod[] = [
  { id: 'cane', name: 'Cane pole', underOz: 1 * OZ, step: 'Ounces' },
  { id: 'light', name: 'Light rod', underOz: 10 * OZ, step: 'Single pounds' },
  { id: 'boat', name: 'Boat rod', underOz: 100 * OZ, step: 'Tens' },
  { id: 'biggame', name: 'Big-game rod', underOz: 1000 * OZ, step: 'Hundreds' },
  { id: 'chair', name: 'Fighting chair', underOz: Infinity, step: 'Monsters' },
];

const ROD = new Map(RODS.map((r) => [r.id, r]));

export function rod(id: RodId): Rod {
  const r = ROD.get(id);
  if (!r) throw new Error(`tackle: unknown rod "${id}"`);
  return r;
}

/** Can this rod bring in a fish of this weight? If not, the line parts. */
export function canLand(id: RodId, oz: number): boolean {
  return oz < rod(id).underOz;
}

/** The lightest rod that can land a fish of this weight. */
export function rodNeeded(oz: number): RodId {
  return RODS.find((r) => oz < r.underOz)!.id;
}

export type BoatId = 'shore' | 'raft' | 'sloop' | 'catamaran';

export interface Boat {
  id: BoatId;
  name: string;
  /** Earned by landing a fish at least this heavy (oz). 0 = you start with it. */
  earnedAtOz: number;
}

/** On foot, then the raft, then a small sailboat, then a bigger one. */
export const BOATS: Boat[] = [
  { id: 'shore', name: 'On foot', earnedAtOz: 0 },
  { id: 'raft', name: 'Raft', earnedAtOz: 12 },
  { id: 'sloop', name: 'Small sailboat', earnedAtOz: 5 * OZ },
  { id: 'catamaran', name: 'Big sailboat', earnedAtOz: 50 * OZ },
];

const BOAT_ORDER: BoatId[] = BOATS.map((b) => b.id);

/** Does `have` reach everywhere `need` does? */
export function boatReaches(have: BoatId, need: BoatId): boolean {
  return BOAT_ORDER.indexOf(have) >= BOAT_ORDER.indexOf(need);
}

/** The best boat the player has earned so far, from the heaviest fish in the journal. */
export function boatEarned(journal: Journal): BoatId {
  const best = journal.heaviest?.record.oz ?? 0;
  let got: BoatId = 'shore';
  for (const b of BOATS) if (best >= b.earnedAtOz) got = b.id;
  return got;
}
