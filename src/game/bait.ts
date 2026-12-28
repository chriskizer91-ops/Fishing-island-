/**
 * Bait (the owner's idea, `docs/IDEAS.md`, made into rules in `docs/GAME-RULES.md` 14).
 *
 * The rod decides what you can land; the bait decides who bites. Three kinds, each better than the last: bought (and
 * worms, which are free), gathered with the throwing net, and small fish of your own catch. Big fish want big bait.
 */
import { OZ, type Fish, type Rng, type SpeciesId } from './catch';

export type BaitId = 'worm' | 'bread' | 'shrimp' | 'fruit' | 'crab' | 'beetle' | 'minnow' | 'small' | 'middle' | 'big';
export type BaitKind = 'bought' | 'gathered' | 'live';

export interface Bait {
  id: BaitId;
  name: string;
  /** For more than one of it. */
  many: string;
  kind: BaitKind;
  /** What the bait box says about it. */
  says: string;
  /** What a packet costs, and how many are in it. */
  price?: number;
  pack?: number;
}

/** Live bait: a fish of your own under a pound, under five, and under twenty. */
export const LIVE_UNDER = { small: 1 * OZ, middle: 5 * OZ, big: 20 * OZ };
/** The most of one gathered or bought bait the box holds. */
export const BOX_HOLDS = 30;

export const BAITS: Bait[] = [
  { id: 'worm', name: 'Worm', many: 'worms', kind: 'bought', says: 'Dig as many as you like. Small fish take them.' },
  { id: 'bread', name: 'Bread', many: 'bread', kind: 'bought', says: 'For fish that eat what floats down the river.', price: 2, pack: 5 },
  { id: 'shrimp', name: 'Shrimp', many: 'shrimp', kind: 'bought', says: 'Most fish of the shore and the reef will try one.', price: 5, pack: 5 },
  { id: 'fruit', name: 'Jungle fruit', many: 'fruit', kind: 'gathered', says: 'Netted under the flooded forest, where it falls from the trees.' },
  { id: 'crab', name: 'Crab', many: 'crabs', kind: 'gathered', says: 'Netted over sand and mangrove mud.' },
  { id: 'beetle', name: 'Beetle', many: 'beetles', kind: 'gathered', says: 'Netted off quiet water under the trees.' },
  { id: 'minnow', name: 'Minnow', many: 'minnows', kind: 'gathered', says: 'Netted in the shallows. Small hunters want them.' },
  { id: 'small', name: 'Small live fish', many: 'small live fish', kind: 'live', says: 'Your own catch, under a pound. For hunters up to about 20 lb.' },
  { id: 'middle', name: 'Live fish', many: 'live fish', kind: 'live', says: 'Your own catch, one to five pounds. For hunters of 20 to 200 lb.' },
  { id: 'big', name: 'Big live fish', many: 'big live fish', kind: 'live', says: 'Your own catch, five to twenty pounds. For the giants.' },
];
const BY_ID = new Map(BAITS.map((b) => [b.id, b]));
export function bait(id: BaitId): Bait {
  const b = BY_ID.get(id);
  if (!b) throw new Error(`bait: unknown bait "${id}"`);
  return b;
}

/** What a fish makes of a bait: its favourite (it comes from further off and bites at once), something it will eat, or nothing to it. */
export type Taste = 'loves' | 'takes' | 'no';

/** What each eats besides live fish: what it loves at any size, and what it takes while it is small enough to bother (`UP_TO`). */
const DIET: Record<SpeciesId, { loves?: BaitId[]; takes: BaitId[]; hunts: boolean }> = {
  bass: { loves: ['minnow'], takes: ['worm', 'shrimp', 'beetle', 'bread'], hunts: true },
  arowana: { loves: ['beetle'], takes: ['worm', 'minnow', 'bread'], hunts: false },
  payara: { takes: ['minnow'], hunts: true },
  dorado: { takes: ['minnow'], hunts: true },
  ray: { loves: ['crab'], takes: ['worm', 'shrimp', 'minnow'], hunts: false },
  wolffish: { takes: ['minnow', 'worm'], hunts: true },
  tambaqui: { loves: ['fruit'], takes: ['bread', 'beetle', 'worm'], hunts: false },
  shovelnose: { takes: ['shrimp', 'minnow', 'worm'], hunts: true },
  catfish: { takes: ['fruit', 'shrimp', 'worm', 'bread', 'minnow'], hunts: true },
  arapaima: { takes: ['minnow'], hunts: true },
  bonefish: { loves: ['crab'], takes: ['shrimp', 'worm'], hunts: false },
  snook: { takes: ['shrimp', 'minnow', 'crab'], hunts: true },
  jack: { takes: ['minnow', 'shrimp', 'crab'], hunts: true },
  mahi: { takes: ['minnow', 'shrimp'], hunts: true },
  barracuda: { takes: ['minnow'], hunts: true },
  sailfish: { takes: ['minnow'], hunts: true },
  tarpon: { loves: ['crab'], takes: ['shrimp', 'minnow'], hunts: true },
  grouper: { takes: ['crab', 'shrimp', 'minnow'], hunts: true },
  marlin: { takes: [], hunts: true },
  shark: { takes: [], hunts: true },
};
/** The heaviest fish that still bothers with a bait it does not love (a Baby always does). */
const UP_TO: Partial<Record<BaitId, number>> = { worm: 5 * OZ, bread: 40 * OZ, shrimp: 40 * OZ, minnow: 20 * OZ, beetle: 20 * OZ, fruit: 60 * OZ, crab: 60 * OZ };
/** From these weights a hunter wants a live fish of a pound or more, and then one of five pounds or more. */
export const WANTS_MIDDLE = 20 * OZ, WANTS_BIG = 200 * OZ;

export function taste(fish: Pick<Fish, 'species' | 'oz' | 'classIndex'>, id: BaitId): Taste {
  const d = DIET[fish.species];
  if (id === 'small' || id === 'middle' || id === 'big') {
    if (!d.hunts) return 'no';
    const wants = fish.oz >= WANTS_BIG ? 'big' : fish.oz >= WANTS_MIDDLE ? 'middle' : 'small';
    if (id === wants) return bigger(fish.oz, id) ? 'loves' : 'no';
    // (one size either way will do, as long as it is a mouthful and not a meal its own size)
    const step = Math.abs(['small', 'middle', 'big'].indexOf(id) - ['small', 'middle', 'big'].indexOf(wants));
    return step === 1 && bigger(fish.oz, id) ? 'takes' : 'no';
  }
  if (d.loves?.includes(id)) return 'loves';
  if (!d.takes.includes(id)) return 'no';
  return fish.classIndex === 0 || fish.oz < (UP_TO[id] ?? Infinity) ? 'takes' : 'no';
}
/** Whether a fish is big enough to eat a live fish of this size. */
function bigger(oz: number, id: 'small' | 'middle' | 'big'): boolean {
  return oz >= { small: 1 * OZ, middle: 10 * OZ, big: 60 * OZ }[id];
}

/** Which live bait a fish of yours would be, or null if it is too big to put on a hook. */
export function liveSize(oz: number): 'small' | 'middle' | 'big' | null {
  return oz < LIVE_UNDER.small ? 'small' : oz < LIVE_UNDER.middle ? 'middle' : oz < LIVE_UNDER.big ? 'big' : null;
}

/** How far off a fish notices the float (m), how fast it comes (m/s), and the longest it noses the bait before it takes it (s). */
export const EAGER: Record<Taste, { notice: number; speed: number; dither: number }> = {
  loves: { notice: 13, speed: 5, dither: 0 },
  takes: { notice: 9, speed: 3.5, dither: 3 },
  no: { notice: 8, speed: 2.6, dither: 0 },
};

/** One throw of the net: three to six things, of the kinds that live here. */
export function netHaul(here: BaitId[], rng: Rng): Partial<Record<BaitId, number>> {
  const out: Partial<Record<BaitId, number>> = {};
  if (!here.length) return out;
  for (let n = 3 + Math.floor(rng() * 4); n > 0; n--) {
    const id = here[Math.min(here.length - 1, Math.floor(rng() * here.length))];
    out[id] = (out[id] ?? 0) + 1;
  }
  return out;
}
/** "3 crabs and 2 minnows". */
export function haulText(haul: Partial<Record<BaitId, number>>): string {
  const parts = Object.entries(haul).map(([id, n]) => `${n} ${n === 1 ? bait(id as BaitId).name.toLowerCase() : bait(id as BaitId).many}`);
  return parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : parts[0] ?? 'nothing';
}
