/**
 * Catch weights, size classes and the journal: the owner's rules from
 * `docs/WEIGHT-RULES.md`, as code. No drawing in here, so the checks can run
 * it directly.
 *
 * - Weights are whole ounces everywhere (16 oz = 1 lb).
 * - A size class belongs to the species: a 12 lb bass is Massive, a 12 lb
 *   catfish is a Baby.
 * - The first fish LANDED of each species is always its Baby at the exact
 *   Baby weight. Seeing, hooking or losing a fish doesn't use that up.
 * - After that a class is rolled from the odds, then a weight inside the
 *   class's band. The fish in the water, the weight on the card and the
 *   picture in the journal all use that one class.
 * - Landing the same fish twice (a reload, a retried landing) counts once.
 */

export const OZ = 16;
const lb = (pounds: number, ounces = 0): number => pounds * OZ + ounces;

export type SizeClass = 'baby' | 'adult' | 'medium' | 'large' | 'massive' | 'supermassive';

export const CLASS_LABEL: Record<SizeClass, string> = {
  baby: 'Baby',
  adult: 'Adult',
  medium: 'Medium',
  large: 'Large',
  massive: 'Massive',
  supermassive: 'Supermassive',
};

const THREE_CLASSES: SizeClass[] = ['baby', 'adult', 'massive'];
const FIVE_CLASSES: SizeClass[] = ['baby', 'medium', 'large', 'massive', 'supermassive'];

/** Chance of each class on a repeat catch, in the species' class order. Tunable. */
export const REPEAT_ODDS = {
  three: [0.2, 0.77, 0.03],
  five: [0.15, 0.55, 0.27, 0.028, 0.002],
};

export type RiverSpeciesId = 'bass' | 'arowana' | 'payara' | 'dorado' | 'ray' | 'wolffish' | 'tambaqui' | 'shovelnose' | 'catfish' | 'arapaima';
export type SeaSpeciesId = 'bonefish' | 'snook' | 'jack' | 'mahi' | 'barracuda' | 'sailfish' | 'tarpon' | 'grouper' | 'marlin' | 'shark';
export type SpeciesId = RiverSpeciesId | SeaSpeciesId;
export type Water = 'river' | 'sea';

export interface SpeciesRules {
  id: SpeciesId;
  /** The name in the game. */
  name: string;
  /** The real fish it is modelled on (for the designers; the game shows `name`). */
  realModel: string;
  /** Fresh water (up the river) or salt (the river mouth and beyond). */
  water: Water;
  /** Within its water: 1 = the smallest at its biggest, 10 = the heaviest. */
  rank: number;
  classes: SizeClass[];
  /** The smallest weight in each class (oz). A class ends one ounce below the next. */
  minOz: number[];
  /** The heaviest this species can ever be (oz), inclusive. */
  capOz: number;
}

/** The ten river fish (the owner's roster), lightest to heaviest by their biggest possible catch. */
export const RIVER_ROSTER: SpeciesRules[] = [
  { id: 'bass', name: 'Sunspot Peacock Bass', realModel: 'butterfly peacock bass', water: 'river', rank: 1, classes: FIVE_CLASSES, minOz: [2, 8, lb(3), lb(10), lb(14)], capOz: lb(15) },
  { id: 'arowana', name: 'Mirrorback Arowana', realModel: 'silver arowana', water: 'river', rank: 2, classes: THREE_CLASSES, minOz: [8, lb(2), lb(16)], capOz: lb(20) },
  { id: 'payara', name: 'Saberfang Payara', realModel: 'giant payara', water: 'river', rank: 3, classes: THREE_CLASSES, minOz: [lb(1), lb(4), lb(30)], capOz: lb(36) },
  { id: 'dorado', name: 'Gilded River Dorado', realModel: 'golden dorado', water: 'river', rank: 4, classes: THREE_CLASSES, minOz: [lb(2), lb(8), lb(52)], capOz: lb(65) },
  { id: 'ray', name: 'Moonspeck River Ray', realModel: 'ocellate river stingray', water: 'river', rank: 5, classes: THREE_CLASSES, minOz: [lb(3), lb(10), lb(60)], capOz: lb(75) },
  { id: 'wolffish', name: 'Copperjaw Wolffish', realModel: 'giant trahira', water: 'river', rank: 6, classes: THREE_CLASSES, minOz: [lb(4), lb(12), lb(70)], capOz: lb(85) },
  { id: 'tambaqui', name: 'Blackwater Tambaqui', realModel: 'tambaqui', water: 'river', rank: 7, classes: THREE_CLASSES, minOz: [lb(6), lb(15), lb(80)], capOz: lb(95) },
  { id: 'shovelnose', name: 'Tigerstripe Shovelnose', realModel: 'barred shovelnose catfish', water: 'river', rank: 8, classes: THREE_CLASSES, minOz: [lb(8), lb(20), lb(115)], capOz: lb(140) },
  { id: 'catfish', name: 'Embertail Catfish', realModel: 'Amazon redtail catfish', water: 'river', rank: 9, classes: FIVE_CLASSES, minOz: [lb(10), lb(25), lb(100), lb(176), lb(500)], capOz: lb(600) },
  { id: 'arapaima', name: 'Crimsonscale Arapaima', realModel: 'arapaima', water: 'river', rank: 10, classes: FIVE_CLASSES, minOz: [lb(9), lb(25), lb(125), lb(325), lb(600)], capOz: lb(900) },
];

/**
 * The ten sea fish (agreed 2026-12-09, `docs/GAME-RULES.md`). The shark is the
 * heaviest fish in the game: its Massive band holds the real record (about
 * 698 lb) and its Supermassive goes far beyond, the way the Arapaima's does.
 */
export const SEA_ROSTER: SpeciesRules[] = [
  { id: 'bonefish', name: 'Greyghost Bonefish', realModel: 'bonefish', water: 'sea', rank: 1, classes: THREE_CLASSES, minOz: [4, lb(1), lb(13)], capOz: lb(17) },
  { id: 'snook', name: 'Inkline Snook', realModel: 'common snook', water: 'sea', rank: 2, classes: THREE_CLASSES, minOz: [12, lb(3), lb(40)], capOz: lb(55) },
  { id: 'jack', name: 'Brassflank Jack', realModel: 'crevalle jack', water: 'sea', rank: 3, classes: THREE_CLASSES, minOz: [lb(1), lb(4), lb(50)], capOz: lb(68) },
  { id: 'mahi', name: 'Greengold Mahi', realModel: 'mahi-mahi', water: 'sea', rank: 4, classes: FIVE_CLASSES, minOz: [lb(1), lb(3), lb(15), lb(40), lb(75)], capOz: lb(90) },
  { id: 'barracuda', name: 'Daggerjaw Barracuda', realModel: 'great barracuda', water: 'sea', rank: 5, classes: THREE_CLASSES, minOz: [lb(1), lb(5), lb(70)], capOz: lb(95) },
  { id: 'sailfish', name: 'Stormsail Sailfish', realModel: 'Atlantic sailfish', water: 'sea', rank: 6, classes: THREE_CLASSES, minOz: [lb(5), lb(20), lb(115)], capOz: lb(150) },
  { id: 'tarpon', name: 'Silverking Tarpon', realModel: 'tarpon', water: 'sea', rank: 7, classes: THREE_CLASSES, minOz: [lb(5), lb(25), lb(220)], capOz: lb(290) },
  { id: 'grouper', name: 'Boulderback Grouper', realModel: 'Atlantic goliath grouper', water: 'sea', rank: 8, classes: FIVE_CLASSES, minOz: [lb(8), lb(25), lb(120), lb(350), lb(600)], capOz: lb(700) },
  { id: 'marlin', name: 'Cobaltback Marlin', realModel: 'Atlantic blue marlin', water: 'sea', rank: 9, classes: FIVE_CLASSES, minOz: [lb(20), lb(60), lb(250), lb(700), lb(1200)], capOz: lb(1400) },
  { id: 'shark', name: 'Brackwater Bull Shark', realModel: 'bull shark', water: 'sea', rank: 10, classes: FIVE_CLASSES, minOz: [lb(12), lb(50), lb(250), lb(600), lb(1200)], capOz: lb(2000) },
];

/** All twenty fish: the river's ten, then the sea's ten. */
export const ROSTER: SpeciesRules[] = [...RIVER_ROSTER, ...SEA_ROSTER];

const BY_ID = new Map(ROSTER.map((s) => [s.id, s]));

export function rulesFor(id: SpeciesId): SpeciesRules {
  const s = BY_ID.get(id);
  if (!s) throw new Error(`catch: unknown species "${id}"`);
  return s;
}

/** The exact weight of a species' first landed fish (oz): the bottom of its Baby class. */
export function babyOz(id: SpeciesId): number {
  return rulesFor(id).minOz[0];
}

/** The lightest and heaviest weight in a class (oz), both inclusive. */
export function classBand(id: SpeciesId, classIndex: number): [number, number] {
  const s = rulesFor(id);
  if (classIndex < 0 || classIndex >= s.classes.length) throw new Error(`catch: ${id} has no class ${classIndex}`);
  const top = classIndex === s.classes.length - 1 ? s.capOz : s.minOz[classIndex + 1] - 1;
  return [s.minOz[classIndex], top];
}

/** Which class a weight falls in for this species (by index into its classes). */
export function classIndexOf(id: SpeciesId, oz: number): number {
  const s = rulesFor(id);
  let i = 0;
  while (i < s.minOz.length - 1 && oz >= s.minOz[i + 1]) i++;
  return i;
}

export function classOf(id: SpeciesId, oz: number): SizeClass {
  return rulesFor(id).classes[classIndexOf(id, oz)];
}

/** "2 oz", "10 lb", "175 lb 15 oz". */
export function formatWeight(oz: number): string {
  const p = Math.floor(oz / OZ);
  const o = oz % OZ;
  if (p === 0) return `${o} oz`;
  return o === 0 ? `${p} lb` : `${p} lb ${o} oz`;
}

// ---------------------------------------------------------------------------
// The journal (saved with the game)
// ---------------------------------------------------------------------------

export interface CatchRecord {
  /** A unique id for this one fish, so landing it twice counts once. */
  id: string;
  oz: number;
  classIndex: number;
}

export interface SpeciesJournal {
  /** The first one landed: always the Baby. */
  first: CatchRecord;
  /** The heaviest landed so far. */
  best: CatchRecord;
  /** Which classes have been landed, by class index, in the order they were discovered. */
  discovered: number[];
  landed: number;
}

export interface Journal {
  species: Partial<Record<SpeciesId, SpeciesJournal>>;
  /** The heaviest fish of any species. */
  heaviest: { species: SpeciesId; record: CatchRecord } | null;
  /** Ids of fish already counted (the latest few hundred). */
  counted: string[];
}

export function newJournal(): Journal {
  return { species: {}, heaviest: null, counted: [] };
}

// ---------------------------------------------------------------------------
// Rolling a fish, and landing it
// ---------------------------------------------------------------------------

/** A fish in the water: what it is and what it weighs, decided when it takes the bait. */
export interface Fish {
  id: string;
  species: SpeciesId;
  oz: number;
  classIndex: number;
}

/** A random number in [0, 1); the game passes its seeded one, the checks pass their own. */
export type Rng = () => number;

let serial = 0;
/** A new id for a fish. It doesn't draw on the game's dice, so the same dice always give the same fish. */
const freshId = (): string => `${Date.now().toString(36)}-${(serial++).toString(36)}-${Math.floor(Math.random() * 0xffffff).toString(36)}`;

/**
 * Decides the fish on the line, once the species is chosen. If the player has
 * never landed this species, it is the Baby at its exact weight (and stays so
 * until one is actually landed). Otherwise: roll a class, then a whole-ounce
 * weight anywhere in that class's band.
 *
 * `bigBoost` makes the Massive and Supermassive classes that many times
 * likelier (a species' home water uses 3); the smaller classes give up the
 * difference in proportion.
 */
export function rollFish(journal: Journal, species: SpeciesId, rng: Rng, id: string = freshId(), bigBoost = 1): Fish {
  const s = rulesFor(species);
  if (!journal.species[species]) return { id, species, oz: s.minOz[0], classIndex: 0 };
  const odds = classOdds(species, bigBoost);
  let r = rng();
  let classIndex = odds.length - 1;
  for (let i = 0; i < odds.length; i++) {
    if (r < odds[i]) {
      classIndex = i;
      break;
    }
    r -= odds[i];
  }
  const [lo, hi] = classBand(species, classIndex);
  const oz = lo + Math.min(hi - lo, Math.floor(rng() * (hi - lo + 1)));
  return { id, species, oz, classIndex };
}

/** The chance of each class on a repeat catch, with the big classes made `bigBoost` times likelier. */
export function classOdds(species: SpeciesId, bigBoost = 1): number[] {
  const s = rulesFor(species);
  const base = s.classes.length === 3 ? REPEAT_ODDS.three : REPEAT_ODDS.five;
  if (bigBoost === 1) return base;
  const isBig = (i: number): boolean => s.classes[i] === 'massive' || s.classes[i] === 'supermassive';
  const big = Math.min(0.9, base.reduce((n, p, i) => n + (isBig(i) ? p * bigBoost : 0), 0));
  const bigBase = base.reduce((n, p, i) => n + (isBig(i) ? p : 0), 0);
  return base.map((p, i) => (isBig(i) ? (p / bigBase) * big : (p / (1 - bigBase)) * (1 - big)));
}

/** What the catch card shows. */
export interface CatchCard {
  species: SpeciesId;
  name: string;
  oz: number;
  weight: string;
  sizeClass: SizeClass;
  classLabel: string;
  /** First time this species has been landed. */
  newSpecies: boolean;
  /** First time this size class of the species has been landed. */
  newClass: boolean;
  /** Beat this species' record (never set on the very first one: there was no record to beat). */
  personalBest: boolean;
  /** Beat the heaviest fish of any species (never set on the very first fish of the save). */
  heaviestEver: boolean;
  discovered: number;
  classCount: number;
  /** "1 of 5 sizes discovered" */
  discoveredText: string;
  /** False when this fish had already been counted (a reload or a retried landing). */
  counted: boolean;
}

/**
 * Lands a fish: writes it into the journal and returns the card. Landing the
 * same fish again changes nothing and returns the same facts with
 * `counted: false`.
 */
export function landFish(journal: Journal, fish: Fish): CatchCard {
  const s = rulesFor(fish.species);
  const record: CatchRecord = { id: fish.id, oz: fish.oz, classIndex: fish.classIndex };
  const before = journal.species[fish.species];
  const already = journal.counted.includes(fish.id);
  let newSpecies = false;
  let newClass = false;
  let personalBest = false;
  let heaviestEver = false;
  if (!already) {
    if (!before) {
      journal.species[fish.species] = { first: record, best: record, discovered: [fish.classIndex], landed: 1 };
      newSpecies = true;
      newClass = true;
    } else {
      before.landed++;
      if (!before.discovered.includes(fish.classIndex)) {
        before.discovered.push(fish.classIndex);
        newClass = true;
      }
      if (fish.oz > before.best.oz) {
        before.best = record;
        personalBest = true;
      }
    }
    if (!journal.heaviest) journal.heaviest = { species: fish.species, record };
    else if (fish.oz > journal.heaviest.record.oz) {
      journal.heaviest = { species: fish.species, record };
      heaviestEver = true;
    }
    journal.counted.push(fish.id);
    if (journal.counted.length > 400) journal.counted.splice(0, journal.counted.length - 400);
  }
  const now = journal.species[fish.species]!;
  const sizeClass = s.classes[fish.classIndex];
  return {
    species: fish.species,
    name: s.name,
    oz: fish.oz,
    weight: formatWeight(fish.oz),
    sizeClass,
    classLabel: CLASS_LABEL[sizeClass],
    newSpecies,
    newClass,
    personalBest,
    heaviestEver,
    discovered: now.discovered.length,
    classCount: s.classes.length,
    discoveredText: `${now.discovered.length} of ${s.classes.length} sizes discovered`,
    counted: !already,
  };
}
