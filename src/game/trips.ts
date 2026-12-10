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
import { OZ, classBand, classIndexOf, rulesFor, type Fish, type Rng, type SpeciesId } from './catch';
import { type PlaceId } from './places';
import { type RodId } from './tackle';

export type TripId = 'beach' | 'rowboat' | 'sailboat' | 'yacht';

/**
 * Something on the bottom (or, far out, floating) that fish keep near: the way an angler reads water. Fish make
 * their homes round these, so a cast to the rocks finds more than a cast to open water.
 */
export type StructureKind = 'rocks' | 'weed' | 'reef' | 'logs' | 'weedline';
export interface Structure { kind: StructureKind; x: number; y: number; r: number }

/** A stretch of the map: x to the right, y out from where the trip starts (m). */
export interface Box { x0: number; x1: number; y0: number; y1: number }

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
  /** How many fish are in the whole of its water at once (fewer where they are big). */
  count: number;
  /** On foot you walk the water's edge; in a boat you go where you like. */
  kind: 'shore' | 'boat';
  /** Where the angler can go, and where the fish live. */
  roam: Box;
  water: Box;
  /** How fast you walk, row, sail or motor (m/s of the map). */
  speed: number;
  /**
   * The water a boat takes up, which the fish keep out of: a round patch `r` across, its middle `fore` ahead of
   * where the angler stands (boats are drawn large on the map, so this is large too). None on foot.
   */
  hull?: { fore: number; r: number };
  /** Where the fish hold: x to the right and y out from the start, r across (m). */
  structure: Structure[];
}

function dice(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Lays structure over a trip's water: the few pieces near the start that are given, then `more` of each kind
 * scattered well apart, the same every time (an angler learns where the rocks are). `band` keeps a kind to part of
 * the water's depth (0 = the near edge, 1 = the far edge).
 */
function scatter(seed: number, box: Box, near: Structure[], more: { kind: StructureKind; n: number; r: [number, number]; band?: [number, number] }[]): Structure[] {
  const rng = dice(seed);
  const out = [...near];
  for (const m of more) {
    for (let i = 0; i < m.n; i++) {
      for (let tries = 0; tries < 200; tries++) {
        const r = m.r[0] + rng() * (m.r[1] - m.r[0]);
        const band = m.band ?? [0, 1];
        const x = box.x0 + r + rng() * (box.x1 - box.x0 - 2 * r);
        const y = box.y0 + r + (band[0] + rng() * (band[1] - band[0])) * (box.y1 - box.y0 - 2 * r);
        // not on top of the start, and not crowding another piece
        if (Math.hypot(x, y) < 16 + r) continue;
        if (out.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + r + 20)) continue;
        out.push({ kind: m.kind, x: Math.round(x), y: Math.round(y), r: Math.round(r * 10) / 10 });
        break;
      }
    }
  }
  return out;
}

// (the beach's water is no deeper than a long cast and a bit: a fish too far out is one you wait for, not one you never reach)
const BEACH: Box = { x0: -185, x1: 185, y0: 10, y1: 78 };
const RIVER: Box = { x0: -130, x1: 130, y0: -130, y1: 130 };
const REEF: Box = { x0: -150, x1: 150, y0: -150, y1: 150 };
const BLUE: Box = { x0: -170, x1: 170, y0: -170, y1: 170 };

export const TRIPS: Trip[] = [
  {
    id: 'beach', name: 'The beach', from: 'On foot', place: 'home', rod: 'light', fish: ['bass', 'bonefish', 'snook', 'jack', 'payara', 'arowana'], fromOz: 2, underOz: 10 * OZ, count: 28,
    kind: 'shore', roam: { x0: -150, x1: 150, y0: 0, y1: 0 }, water: BEACH, speed: 11,
    structure: scatter(11, BEACH, [{ kind: 'rocks', x: -13, y: 21, r: 5 }, { kind: 'weed', x: 13, y: 30, r: 6 }, { kind: 'rocks', x: -3, y: 46, r: 6 }], [
      { kind: 'rocks', n: 5, r: [4.5, 7] }, { kind: 'weed', n: 5, r: [5, 8], band: [0, 0.6] }, { kind: 'logs', n: 2, r: [5, 6.5], band: [0, 0.4] }, { kind: 'reef', n: 2, r: [6, 8], band: [0.55, 1] },
    ]),
  },
  {
    id: 'rowboat', name: 'The row boat', from: 'Row boat', place: 'channel', rod: 'boat', fish: ['dorado', 'payara', 'arowana', 'wolffish', 'tambaqui', 'ray', 'shovelnose'], fromOz: 3 * OZ, underOz: 100 * OZ, count: 34,
    kind: 'boat', roam: RIVER, water: RIVER, speed: 11, hull: { fore: 0, r: 10 },
    structure: scatter(23, RIVER, [{ kind: 'logs', x: -14, y: 21, r: 6 }, { kind: 'weed', x: 12, y: 27, r: 6 }, { kind: 'logs', x: 6, y: 45, r: 7 }, { kind: 'rocks', x: -17, y: 43, r: 5 }], [
      { kind: 'logs', n: 6, r: [5.5, 8] }, { kind: 'weed', n: 6, r: [5.5, 9] }, { kind: 'rocks', n: 4, r: [4.5, 7] },
    ]),
  },
  {
    id: 'sailboat', name: 'The sailboat', from: 'Sailboat', place: 'mangroves', rod: 'biggame', fish: ['tarpon', 'barracuda', 'grouper', 'catfish', 'arapaima', 'mahi', 'sailfish'], fromOz: 25 * OZ, underOz: 350 * OZ, count: 32,
    kind: 'boat', roam: REEF, water: REEF, speed: 13, hull: { fore: 11.5, r: 17 },
    structure: scatter(37, REEF, [{ kind: 'reef', x: -13, y: 25, r: 7 }, { kind: 'reef', x: 14, y: 38, r: 8 }, { kind: 'rocks', x: -5, y: 52, r: 6 }], [
      { kind: 'reef', n: 9, r: [6.5, 10] }, { kind: 'rocks', n: 4, r: [5, 8] }, { kind: 'weed', n: 3, r: [6, 9] }, { kind: 'weedline', n: 3, r: [8, 10] },
    ]),
  },
  {
    id: 'yacht', name: 'The yacht', from: 'Yacht', place: 'bluewater', rod: 'chair', fish: ['marlin', 'shark', 'arapaima', 'grouper', 'catfish', 'tarpon'], fromOz: 220 * OZ, underOz: 2001 * OZ, count: 26,
    kind: 'boat', roam: BLUE, water: BLUE, speed: 16, hull: { fore: 16, r: 22 },
    structure: scatter(53, BLUE, [{ kind: 'weedline', x: -12, y: 27, r: 8 }, { kind: 'weedline', x: 15, y: 42, r: 9 }, { kind: 'rocks', x: 0, y: 54, r: 8 }], [
      { kind: 'weedline', n: 8, r: [8, 11] }, { kind: 'rocks', n: 4, r: [7, 10] },
    ]),
  },
];

/**
 * How each fish lives, so the water is read the way an angler reads it (the owner, 2026-12-10: "more naturally
 * dispersed"). Which fish does which is my choice:
 *   school: several of a size travelling together over open water and flats, never long in one place;
 *   ambush: alone, tight to rocks, weed, reef or sunken wood, darting out and back;
 *   cruise: alone or in a pair, on long rounds through open water;
 *   bottom: alone on the bottom, slow, with long rests.
 * `many` is how common it is beside the others at its spot. `rolls`: it comes to the top now and then (a tarpon
 * rolling, an arapaima gulping air) and leaves a ring that gives it away.
 */
export type Habit = 'school' | 'ambush' | 'cruise' | 'bottom';
export interface Ways { habit: Habit; many: number; rolls?: boolean }
export const WAYS: Record<SpeciesId, Ways> = {
  bass: { habit: 'ambush', many: 3 },
  arowana: { habit: 'cruise', many: 2, rolls: true },
  payara: { habit: 'school', many: 3 },
  dorado: { habit: 'school', many: 4 },
  ray: { habit: 'bottom', many: 2 },
  wolffish: { habit: 'ambush', many: 3 },
  tambaqui: { habit: 'school', many: 3 },
  shovelnose: { habit: 'bottom', many: 2 },
  catfish: { habit: 'bottom', many: 2 },
  arapaima: { habit: 'cruise', many: 2, rolls: true },
  bonefish: { habit: 'school', many: 5 },
  snook: { habit: 'ambush', many: 3 },
  jack: { habit: 'school', many: 4 },
  mahi: { habit: 'school', many: 4 },
  barracuda: { habit: 'ambush', many: 3 },
  sailfish: { habit: 'cruise', many: 2 },
  tarpon: { habit: 'school', many: 4, rolls: true },
  grouper: { habit: 'ambush', many: 3 },
  marlin: { habit: 'cruise', many: 3 },
  shark: { habit: 'cruise', many: 3 },
};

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

/** One fish of a species at one of a trip's sizes (null if the trip holds none of it). */
export function tripFish(t: Trip, species: SpeciesId, rng: Rng, id: string): Fish | null {
  const sizes = tripSizes(t, species);
  if (!sizes.length) return null;
  const pick = (n: number): number => Math.min(n - 1, Math.floor(rng() * n));
  const size = sizes[pick(sizes.length)];
  return { id, species, oz: size.lo + pick(size.hi - size.lo + 1), classIndex: size.classIndex };
}

/** A schooling fish this big for its trip swims alone: the big ones are old loners. */
export const LONER = 0.86;

/** How big a fish is for its trip: 0 the lightest the trip holds, 1 the heaviest. */
export function tripBigness(t: Trip, oz: number): number {
  return Math.max(0, Math.min(1, Math.log(oz / t.fromOz) / Math.log(t.underOz / t.fromOz)));
}

/**
 * Stocks the whole of a trip's water: `count` fish in the groups they live in. Every species is there, the common
 * ones more than the rare; schooling fish come in schools of a size (the biggest of them are old loners); the
 * rest come alone or, for cruisers, sometimes as a pair.
 */
export function stockTrip(t: Trip, rng: Rng, key: string, only?: (species: SpeciesId) => boolean): Fish[][] {
  const here = (only ? t.fish.filter(only) : t.fish).filter((s) => tripSizes(t, s).length > 0);
  const groups: Fish[][] = [];
  if (!here.length) return groups;
  const total = here.reduce((n, s) => n + WAYS[s].many, 0);
  const share = here.map((s) => Math.max(1, Math.round((t.count * WAYS[s].many) / total)));
  // (make the shares add up to the count, taking from or giving to the commonest)
  for (let guard = 0; guard < 200; guard++) {
    const sum = share.reduce((a, b) => a + b, 0);
    if (sum === t.count) break;
    const i = share.indexOf(Math.max(...share));
    share[i] += sum < t.count ? 1 : -1;
    if (share[i] < 1) { share[i] = 1; break; }
  }
  let n = 0;
  here.forEach((species, si) => {
    let left = share[si];
    while (left > 0) {
      const first = tripFish(t, species, rng, `${key}:${n++}`);
      if (!first) break;
      const habit = WAYS[species].habit;
      let size = 1;
      if (habit === 'school' && tripBigness(t, first.oz) < LONER) size = Math.min(left, 3 + Math.floor(rng() * 3));
      else if (habit === 'cruise' && left >= 2 && rng() < 0.3) size = 2;
      const group = [first];
      for (let i = 1; i < size; i++) {
        // the others of a school are near its size
        const rules = rulesFor(species);
        const w = Math.max(t.fromOz, rules.minOz[0], Math.min(t.underOz - 1, rules.capOz, Math.round(first.oz * (0.75 + rng() * 0.55))));
        group.push({ id: `${key}:${n++}`, species, oz: w, classIndex: classIndexOf(species, w) });
      }
      groups.push(group);
      left -= size;
    }
  });
  return groups;
}
