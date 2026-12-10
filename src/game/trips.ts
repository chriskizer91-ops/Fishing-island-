/**
 * The demo's four fishing trips (the owner's choice, 2026-12-09): the whole
 * game laid open with nothing to earn first. You pick where to fish from, and
 * each choice comes with its own rod and its own size of fish:
 *
 *   the beach, a row boat, a sailboat, a yacht.
 *
 * A trip's water holds fish of its species between two weights, every size in
 * that window as likely as any other, and its rod lands all of them. The
 * weight rules still decide what the sizes are called and what the card and
 * the journal say; only the earning (first catch is the Baby, rods bought,
 * boats earned) is set aside while a trip is on.
 */
import { OZ, classBand, rulesFor, type Fish, type Rng, type SpeciesId } from './catch';
import { type PlaceId } from './places';
import { type RodId } from './tackle';

export type TripId = 'beach' | 'rowboat' | 'sailboat' | 'yacht';

/**
 * Something on the bottom (or, far out, floating) that fish keep near: the way an angler reads water. Fish make
 * their homes round these, so a cast to the rocks finds more than a cast to open water.
 */
export type StructureKind = 'rocks' | 'weed' | 'reef' | 'logs' | 'weedline';
export interface Structure { kind: StructureKind; x: number; y: number; r: number }

export interface Trip {
  id: TripId;
  name: string;
  /** What the strip at the top calls what you are fishing from. */
  from: string;
  /** Whose water it is drawn with. */
  place: PlaceId;
  rod: RodId;
  fish: SpeciesId[];
  /** The fish here weigh at least this and less than that (oz). */
  fromOz: number;
  underOz: number;
  /** How many fish are in the water at once (fewer where they are big). */
  count: number;
  /** Where the fish hold: x to the right and y out from the angler, r across (m). */
  structure: Structure[];
}

export const TRIPS: Trip[] = [
  { id: 'beach', name: 'The beach', from: 'On foot', place: 'home', rod: 'light', fish: ['bass', 'bonefish', 'snook', 'jack', 'payara', 'arowana'], fromOz: 2, underOz: 10 * OZ, count: 8, structure: [{ kind: 'rocks', x: -13, y: 21, r: 5 }, { kind: 'weed', x: 13, y: 30, r: 6 }, { kind: 'rocks', x: -3, y: 46, r: 6 }] },
  { id: 'rowboat', name: 'The row boat', from: 'Row boat', place: 'channel', rod: 'boat', fish: ['dorado', 'payara', 'arowana', 'wolffish', 'tambaqui', 'ray', 'shovelnose'], fromOz: 3 * OZ, underOz: 100 * OZ, count: 7, structure: [{ kind: 'logs', x: -14, y: 21, r: 6 }, { kind: 'weed', x: 12, y: 27, r: 6 }, { kind: 'logs', x: 6, y: 45, r: 7 }, { kind: 'rocks', x: -17, y: 43, r: 5 }] },
  { id: 'sailboat', name: 'The sailboat', from: 'Sailboat', place: 'mangroves', rod: 'biggame', fish: ['tarpon', 'barracuda', 'grouper', 'catfish', 'arapaima', 'mahi', 'sailfish'], fromOz: 25 * OZ, underOz: 350 * OZ, count: 7, structure: [{ kind: 'reef', x: -13, y: 25, r: 7 }, { kind: 'reef', x: 14, y: 38, r: 8 }, { kind: 'rocks', x: -5, y: 52, r: 6 }] },
  { id: 'yacht', name: 'The yacht', from: 'Yacht', place: 'bluewater', rod: 'chair', fish: ['marlin', 'shark', 'arapaima', 'grouper', 'catfish', 'tarpon'], fromOz: 220 * OZ, underOz: 2001 * OZ, count: 6, structure: [{ kind: 'weedline', x: -12, y: 27, r: 8 }, { kind: 'weedline', x: 15, y: 42, r: 9 }, { kind: 'rocks', x: 0, y: 54, r: 8 }] },
];

const BY_ID = new Map(TRIPS.map((t) => [t.id, t]));
export function trip(id: TripId): Trip {
  const t = BY_ID.get(id);
  if (!t) throw new Error(`trips: unknown trip "${id}"`);
  return t;
}

/** The sizes of a species that a trip's water holds: each class that reaches into the trip's weights, with the part of its band that does. */
export function tripSizes(t: Trip, species: SpeciesId): { classIndex: number; lo: number; hi: number }[] {
  const out: { classIndex: number; lo: number; hi: number }[] = [];
  rulesFor(species).classes.forEach((_, i) => {
    const [lo, hi] = classBand(species, i);
    const a = Math.max(lo, t.fromOz), b = Math.min(hi, t.underOz - 1);
    if (a <= b) out.push({ classIndex: i, lo: a, hi: b });
  });
  return out;
}

/**
 * Fills a trip's water. The species take turns, so each one is there; `only`
 * leaves out species that cannot be shown yet.
 */
export function fillTrip(t: Trip, rng: Rng, key: string, only?: (species: SpeciesId) => boolean): Fish[] {
  const here = (only ? t.fish.filter(only) : t.fish).filter((s) => tripSizes(t, s).length > 0);
  const out: Fish[] = [];
  if (!here.length) return out;
  const pick = (n: number): number => Math.min(n - 1, Math.floor(rng() * n));
  for (let i = 0; i < t.count; i++) {
    const species = here[i % here.length];
    const sizes = tripSizes(t, species);
    const size = sizes[pick(sizes.length)];
    out.push({ id: `${key}:${i}`, species, oz: size.lo + pick(size.hi - size.lo + 1), classIndex: size.classIndex });
  }
  return out;
}
