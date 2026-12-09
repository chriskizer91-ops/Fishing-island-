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

export type PlaceId = 'home' | 'forest' | 'channel' | 'backwater' | 'bends' | 'lake' | 'mangroves' | 'reef' | 'bluewater';

export interface Place {
  id: PlaceId;
  name: string;
  /** Fresh, salt, or the river mouth where they meet. */
  water: Water | 'mouth';
  boat: BoatId;
  fish: SpeciesId[];
}

export const PLACES: Place[] = [
  { id: 'home', name: 'Home island, the river mouth', water: 'mouth', boat: 'shore', fish: ['bass', 'snook', 'bonefish'] },
  { id: 'forest', name: 'Flooded forest edge', water: 'river', boat: 'raft', fish: ['arowana', 'bass', 'payara'] },
  { id: 'channel', name: 'Main river channel', water: 'river', boat: 'raft', fish: ['payara', 'dorado', 'ray'] },
  { id: 'mangroves', name: 'Mangroves and the bar', water: 'sea', boat: 'raft', fish: ['snook', 'tarpon', 'jack', 'shark'] },
  { id: 'backwater', name: 'Backwater creeks and lagoons', water: 'river', boat: 'sloop', fish: ['wolffish', 'tambaqui'] },
  { id: 'bends', name: 'The deep bends', water: 'river', boat: 'sloop', fish: ['shovelnose', 'catfish', 'shark'] },
  { id: 'lake', name: 'The far lake', water: 'river', boat: 'sloop', fish: ['arapaima'] },
  { id: 'reef', name: 'The reef edge', water: 'sea', boat: 'sloop', fish: ['barracuda', 'grouper', 'jack', 'shark'] },
  { id: 'bluewater', name: 'Blue water', water: 'sea', boat: 'catamaran', fish: ['mahi', 'sailfish', 'marlin'] },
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
