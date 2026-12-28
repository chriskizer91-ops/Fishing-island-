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
import { place, type PlaceId } from './places';
import { rod, type BoatId, type RodId } from './tackle';

export type TripId = 'beach' | 'rowboat' | 'sailboat' | 'yacht';

/**
 * Something on the bottom (or, far out, floating) that fish keep near: the way an angler reads water. Fish make
 * their homes round these, so a cast to the rocks finds more than a cast to open water.
 */
export type StructureKind = 'rocks' | 'weed' | 'reef' | 'logs' | 'weedline';
export interface Structure { kind: StructureKind; x: number; y: number; r: number }

export interface Trip {
  id: TripId | 'own';
  name: string;
  /** What the strip at the top calls what you are fishing from. */
  from: string;
  /** Whose water it is drawn with. */
  place: PlaceId;
  boat: BoatId;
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
  { id: 'beach', name: 'The beach', from: 'On foot', place: 'home', boat: 'shore', rod: 'light', fish: ['bass', 'bonefish', 'snook', 'jack', 'payara', 'arowana'], fromOz: 2, underOz: 10 * OZ, count: 8, structure: [{ kind: 'rocks', x: -13, y: 21, r: 5 }, { kind: 'weed', x: 13, y: 30, r: 6 }, { kind: 'rocks', x: -3, y: 46, r: 6 }] },
  { id: 'rowboat', name: 'The row boat', from: 'Row boat', place: 'channel', boat: 'rowboat', rod: 'boat', fish: ['dorado', 'payara', 'arowana', 'wolffish', 'tambaqui', 'ray', 'shovelnose'], fromOz: 3 * OZ, underOz: 100 * OZ, count: 7, structure: [{ kind: 'logs', x: -14, y: 21, r: 6 }, { kind: 'weed', x: 12, y: 27, r: 6 }, { kind: 'logs', x: 6, y: 45, r: 7 }, { kind: 'rocks', x: -17, y: 43, r: 5 }] },
  { id: 'sailboat', name: 'The sailboat', from: 'Sailboat', place: 'mangroves', boat: 'sailboat', rod: 'biggame', fish: ['tarpon', 'barracuda', 'grouper', 'catfish', 'arapaima', 'mahi', 'sailfish'], fromOz: 25 * OZ, underOz: 350 * OZ, count: 7, structure: [{ kind: 'reef', x: -13, y: 25, r: 7 }, { kind: 'reef', x: 14, y: 38, r: 8 }, { kind: 'rocks', x: -5, y: 52, r: 6 }] },
  { id: 'yacht', name: 'The yacht', from: 'Yacht', place: 'bluewater', boat: 'yacht', rod: 'chair', fish: ['marlin', 'shark', 'arapaima', 'grouper', 'catfish', 'tarpon'], fromOz: 220 * OZ, underOz: 2001 * OZ, count: 6, structure: [{ kind: 'weedline', x: -12, y: 27, r: 8 }, { kind: 'weedline', x: 15, y: 42, r: 9 }, { kind: 'rocks', x: 0, y: 54, r: 8 }] },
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

/** Free play (the owner, 2026-12-28): the player picks the place, the conditions, the rod and the boat, and nothing is earned. */
export interface Free { place: PlaceId; boat: BoatId; rod: RodId; hour: HourId; sea: SeaId }
export type HourId = 'dawn' | 'day' | 'evening' | 'night';
export type SeaId = 'calm' | 'usual' | 'rough';
export const HOURS: { id: HourId; name: string; at: number }[] = [
  { id: 'dawn', name: 'Dawn', at: 6.62 }, { id: 'day', name: 'Day', at: 10.5 }, { id: 'evening', name: 'Sunset', at: 19.4 }, { id: 'night', name: 'Night', at: 22.5 },
];
export const SEAS: { id: SeaId; name: string; waves: number }[] = [
  { id: 'calm', name: 'Calm', waves: 0.35 }, { id: 'usual', name: 'As usual', waves: 1 }, { id: 'rough', name: 'Rough', waves: 1.7 },
];
export const FREE: Free = { place: 'home', boat: 'shore', rod: 'light', hour: 'day', sea: 'usual' };
/** There is ground to stand on only at the home island; anywhere else wants a boat. */
export const canStand = (id: PlaceId): boolean => id === 'home';

/** The spot those choices make: the fish that live there, every size the rod can land as likely as any other. */
export function ownTrip(f: Free): Trip {
  const p = place(f.place), kinds = p.fish.map(rulesFor);
  const heaviest = Math.max(...kinds.map((k) => k.capOz)) + 1, lightest = Math.min(...kinds.map((k) => k.minOz[0]));
  return {
    id: 'own', name: f.place === 'home' && f.boat !== 'shore' ? 'Off the home island' : p.name, from: '', place: f.place, boat: f.boat, rod: f.rod, fish: p.fish,
    // (a rod too light for anything here still needs a span of weights to measure by)
    fromOz: Math.min(lightest, rod(f.rod).underOz / 2), underOz: Math.min(rod(f.rod).underOz, heaviest), count: 8, structure: p.structure,
  };
}

/**
 * Fills a trip's water. The species take turns, so each one is there; `only`
 * leaves out species that cannot be shown yet.
 */
export function fillTrip(t: Trip, rng: Rng, key: string, only?: (species: SpeciesId) => boolean): Fish[] {
  const may = only ? t.fish.filter(only) : t.fish;
  let here = may.filter((s) => tripSizes(t, s).length > 0);
  // (a rod too light for anything that lives there: they are there all the same, and break the line)
  if (!here.length) here = may;
  const out: Fish[] = [];
  if (!here.length) return out;
  const pick = (n: number): number => Math.min(n - 1, Math.floor(rng() * n));
  for (let i = 0; i < t.count; i++) {
    const species = here[i % here.length];
    const least = rulesFor(species).minOz[0];
    const sizes = tripSizes(t, species).length ? tripSizes(t, species) : [{ classIndex: 0, lo: least, hi: least }];
    const size = sizes[pick(sizes.length)];
    out.push({ id: `${key}:${i}`, species, oz: size.lo + pick(size.hi - size.lo + 1), classIndex: size.classIndex });
  }
  return out;
}
