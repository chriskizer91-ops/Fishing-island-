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
  feel: RodFeel;
}

/** How a rod plays (the owner, 2026-12-28: a better rod is better to look at and better in the hand). */
export interface RodFeel {
  /** What is new about it, in a few words for the player. */
  gives: string;
  /** How fast it brings line in, how fast strain builds against a running fish, and how much of the jolt at the start of a run gets through (1 = the cane pole). */
  haul: number;
  drag: number;
  jolt: number;
  /** Metres of line it holds over the light rod's. */
  spool: number;
  /** A two-speed reel: wound slowly while the fish rests, it winches, tiring the fish more for less strain. */
  lowGear: boolean;
  /** A harness: he can lean back and hold a run for a few seconds, then has to get his breath back. */
  harness: boolean;
}
/** The reel is in low gear up to here on the slider. */
export const LOW_GEAR = 0.55;

/** The five rods, in the order you earn them. */
export const RODS: Rod[] = [
  { id: 'cane', name: 'Cane pole', underOz: 1 * OZ, step: 'Ounces', feel: { gives: 'A pole and a line', haul: 0.85, drag: 1, jolt: 1, spool: 0, lowGear: false, harness: false } },
  { id: 'light', name: 'Light rod', underOz: 10 * OZ, step: 'Single pounds', feel: { gives: 'A reel, to give and take line', haul: 1, drag: 0.92, jolt: 0.75, spool: 0, lowGear: false, harness: false } },
  { id: 'boat', name: 'Boat rod', underOz: 100 * OZ, step: 'Tens', feel: { gives: 'A smooth drag that softens a run', haul: 1.05, drag: 0.85, jolt: 0.55, spool: 8, lowGear: false, harness: false } },
  { id: 'biggame', name: 'Big-game rod', underOz: 1000 * OZ, step: 'Hundreds', feel: { gives: 'Low gear: wind slowly to winch it in', haul: 1.1, drag: 0.84, jolt: 0.6, spool: 16, lowGear: true, harness: false } },
  { id: 'chair', name: 'Fighting chair', underOz: Infinity, step: 'Monsters', feel: { gives: 'A harness: lean back to hold a run', haul: 1.1, drag: 0.84, jolt: 0.6, spool: 26, lowGear: true, harness: true } },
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

/** (The first plan had a raft and two sailboats; these are the three boats he has since had built, 2026-12-28.) */
export type BoatId = 'shore' | 'rowboat' | 'sailboat' | 'yacht';

export interface Boat {
  id: BoatId;
  name: string;
  /** Earned by landing a fish at least this heavy (oz). 0 = you start with it. */
  earnedAtOz: number;
  /** How many live bait fish it keeps, and what is new about it, in a few words. */
  well: number;
  gives: string;
}

/** On foot, then the row boat, the sailboat and the yacht. */
export const BOATS: Boat[] = [
  { id: 'shore', name: 'On foot', earnedAtOz: 0, well: 3, gives: 'A bucket for 3 live bait fish' },
  { id: 'rowboat', name: 'Row boat', earnedAtOz: 12, well: 5, gives: 'Up the river and along the mangroves, with room for 5 live bait fish' },
  { id: 'sailboat', name: 'Sailboat', earnedAtOz: 5 * OZ, well: 8, gives: 'The deep river, the far lake and the reef, with a well for 8 live bait fish' },
  { id: 'yacht', name: 'Yacht', earnedAtOz: 50 * OZ, well: 12, gives: 'Blue water, where the giants are, with a well for 12 live bait fish' },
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

export function boatOf(id: BoatId): Boat {
  return BOATS.find((b) => b.id === id)!;
}
/** The boat after this one, or null. */
export function nextBoat(id: BoatId): Boat | null {
  return BOATS[BOAT_ORDER.indexOf(id) + 1] ?? null;
}
