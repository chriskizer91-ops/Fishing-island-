/**
 * Where the fish live (agreed 2026-12-09, `docs/GAME-RULES.md`).
 *
 * The game starts on a sandbar island at the river mouth. Upriver is fresh
 * water, seaward is salt. Each place lists the fish that live there and the
 * boat needed to reach it. Every species has one home water, where its big
 * sizes are three times as likely.
 */
import { type SpeciesId, type Water } from './catch';
import { type BoatId } from './tackle';
import { type BaitId } from './bait';
import { type Structure, type StructureKind } from './trips';

export type PlaceId = 'home' | 'forest' | 'channel' | 'backwater' | 'bends' | 'lake' | 'mangroves' | 'reef' | 'bluewater';

export interface Place {
  id: PlaceId;
  name: string;
  /** Fresh, salt, or the river mouth where they meet. */
  water: Water | 'mouth';
  boat: BoatId;
  fish: SpeciesId[];
  /** What a throw of the net brings up here. */
  net: BaitId[];
  /** What the fish hold near. */
  structure: Structure[];
}
const at = (kind: StructureKind, x: number, y: number, r: number): Structure => ({ kind, x, y, r });

export const PLACES: Place[] = [
  { id: 'home', name: 'Home island, the river mouth', water: 'mouth', boat: 'shore', fish: ['bass', 'snook', 'bonefish'],
    net: ['crab', 'minnow'], structure: [at('rocks', -13, 21, 5), at('weed', 13, 30, 6), at('rocks', -3, 46, 6)] },
  { id: 'forest', name: 'Flooded forest edge', water: 'river', boat: 'rowboat', fish: ['arowana', 'bass', 'payara'],
    net: ['fruit', 'beetle', 'minnow'], structure: [at('logs', -13, 22, 6), at('logs', 13, 34, 7), at('weed', -4, 46, 6)] },
  { id: 'channel', name: 'Main river channel', water: 'river', boat: 'rowboat', fish: ['payara', 'dorado', 'ray'],
    net: ['minnow', 'beetle'], structure: [at('logs', -14, 21, 6), at('weed', 12, 27, 6), at('logs', 6, 45, 7), at('rocks', -17, 43, 5)] },
  { id: 'mangroves', name: 'Mangroves and the bar', water: 'sea', boat: 'rowboat', fish: ['snook', 'tarpon', 'jack', 'shark'],
    net: ['crab', 'minnow'], structure: [at('logs', 14, 22, 6), at('weed', -13, 28, 7), at('rocks', 3, 47, 6)] },
  { id: 'backwater', name: 'Backwater creeks and lagoons', water: 'river', boat: 'sailboat', fish: ['wolffish', 'tambaqui'],
    net: ['fruit', 'beetle', 'minnow'], structure: [at('weed', -13, 21, 7), at('logs', 12, 26, 6), at('logs', -8, 45, 7)] },
  { id: 'bends', name: 'The deep bends', water: 'river', boat: 'sailboat', fish: ['shovelnose', 'catfish', 'shark'],
    net: ['minnow', 'fruit'], structure: [at('rocks', -14, 23, 6), at('logs', 13, 30, 7), at('rocks', 0, 48, 6)] },
  { id: 'lake', name: 'The far lake', water: 'river', boat: 'sailboat', fish: ['arapaima'],
    net: ['beetle', 'minnow'], structure: [at('weed', 14, 24, 7), at('logs', -13, 30, 7), at('weed', 0, 49, 7)] },
  { id: 'reef', name: 'The reef edge', water: 'sea', boat: 'sailboat', fish: ['barracuda', 'grouper', 'jack', 'shark'],
    net: ['crab', 'minnow'], structure: [at('reef', -13, 25, 7), at('reef', 14, 38, 8), at('rocks', -5, 52, 6)] },
  { id: 'bluewater', name: 'Blue water', water: 'sea', boat: 'yacht', fish: ['mahi', 'sailfish', 'marlin'],
    net: ['minnow', 'crab'], structure: [at('weedline', -12, 27, 8), at('weedline', 15, 42, 9), at('rocks', 0, 54, 8)] },
];

/** The one place each species grows biggest. */
export const HOME_WATER: Record<SpeciesId, PlaceId> = {
  bass: 'forest',
  arowana: 'forest',
  payara: 'channel',
  dorado: 'channel',
  ray: 'channel',
  wolffish: 'backwater',
  tambaqui: 'backwater',
  shovelnose: 'bends',
  catfish: 'bends',
  arapaima: 'lake',
  bonefish: 'home',
  snook: 'mangroves',
  jack: 'reef',
  mahi: 'bluewater',
  barracuda: 'reef',
  sailfish: 'bluewater',
  tarpon: 'mangroves',
  grouper: 'reef',
  marlin: 'bluewater',
  shark: 'mangroves',
};

/** Big sizes are this many times likelier in a species' home water. */
export const HOME_WATER_BOOST = 3;

const BY_ID = new Map(PLACES.map((p) => [p.id, p]));

export function place(id: PlaceId): Place {
  const p = BY_ID.get(id);
  if (!p) throw new Error(`places: unknown place "${id}"`);
  return p;
}

/** Every place a species can be found. */
export function placesOf(species: SpeciesId): PlaceId[] {
  return PLACES.filter((p) => p.fish.includes(species)).map((p) => p.id);
}
