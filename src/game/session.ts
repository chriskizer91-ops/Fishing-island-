/**
 * One fishing session: everything that happens between standing at a spot and
 * a fish on the bank, with no drawing in it. The game screen feeds it the
 * player's input every frame and draws what it says; the checks feed it a
 * script and read the result.
 *
 * Positions are flat, in metres from the angler: x to the right, y straight
 * out over the water. `depth` is metres under the surface.
 *
 * Rules: docs/GAME-RULES.md and docs/WEIGHT-RULES.md. A spot holds about
 * eight fish you can see; you cast to the one you want; the rod decides the
 * heaviest fish you can land; a landed fish is sold by weight and type; the
 * boat you have earned decides where you can go.
 */
import { landFish, newJournal, rollFish, rulesFor, type CatchCard, type Fish, type Journal, type Rng, type SpeciesId } from './catch';
import { CAST, castLanding, judgeCast } from './cast';
import { fightStep, newFight, type Fight, type Style } from './fight';
import { ROD_PRICE, fishValue, nextRod } from './money';
import { HOME_WATER, HOME_WATER_BOOST, place, type PlaceId } from './places';
import { FISH_PER_SPOT, fillSpot } from './spawn';
import { LONER, WAYS, fillTrip, stockTrip, trip, tripBigness, tripFish, type Habit, type Trip, type TripId } from './trips';
import { boatEarned, boatReaches, rod, rodNeeded, type BoatId, type RodId } from './tackle';

/** What is kept between visits to the game. */
export interface Save {
  journal: Journal;
  money: number;
  rod: RodId;
  place: PlaceId;
  /** How many times each spot has been filled, so every filling's fish get their own ids. */
  visits: number;
  /** A boat lent for the demo, so its player can look ahead without earning it (not part of the rules). */
  lent?: BoatId;
  /** The demo trip being fished (`trips.ts`): its rod and its sizes of fish, with nothing to earn first. */
  trip?: TripId;
}
export function newSave(): Save {
  return { journal: newJournal(), money: 0, rod: 'cane', place: 'home', visits: 0 };
}

export type SwimMode = 'wander' | 'approach' | 'flee' | 'away' | 'hooked';
/**
 * Fish that travel together (a school), or one fish and its rounds. The group has a middle that moves from place
 * to place inside the water it ranges over, resting between moves; its fish keep near that middle.
 */
export interface Group {
  habit: Habit;
  /** Where its middle is, and where that is heading. */
  x: number;
  y: number;
  tx: number;
  ty: number;
  /** The middle of the water it ranges over, and how far from it it goes (m). */
  cx: number;
  cy: number;
  range: number;
  /** How fast it travels (m/s); seconds of rest left before it moves on; the shortest and longest rest. */
  pace: number;
  wait: number;
  rest: [number, number];
}
/** A fish in the water at this spot. */
export interface Swimmer {
  fish: Fish;
  x: number;
  y: number;
  depth: number;
  /** Which way it points: radians, 0 = toward +x, turning toward +y. */
  heading: number;
  mode: SwimMode;
  /** 1 = fully there, 0 = gone (it fades as it flees). */
  alpha: number;
  /** How hard it is swimming, for the tail beat: 0.3 easy, 1 flat out. */
  effort: number;
  t: number;
  home: { x: number; y: number };
  wander: { p: number; f: number; ax: number; ay: number };
  /** The depth it keeps when nothing has its interest: small fish near the top, big fish down where they are hard to see. */
  deep: number;
  /** Its easy cruising speed, and how fast it is going now (m/s). */
  cruise: number;
  speed: number;
  /** The group it swims with (null: it keeps to its `home`), and its own place in it: a direction and a distance from the middle. */
  group: Group | null;
  off: { a: number; r: number };
  /** How widely it wanders about its place (1 = a loose cruiser, less for a fish tight to cover). */
  reach: number;
  /** Seconds it stays scared: it keeps deep and takes no bait. */
  wary: number;
  /** What it is fleeing from, and whether it is leaving for good (a fish that broke the line does not come back). */
  from: { x: number; y: number };
  gone: boolean;
  /** Seconds until it next comes to the top to roll (never, for most fish). */
  roll: number;
}

/** Chum: thrown on the water, it draws the fish near it in and up to the surface for a while. */
export const CHUM = { lasts: 24, wait: 30, reach: 34 };

/** A float lies on the water this long before it is wound in, if nothing takes it (s). */
export const FLOAT_WAIT = 10;

export type Phase = 'aim' | 'charge' | 'fly' | 'wait' | 'bite' | 'fight' | 'card' | 'lost';
export type LostWhy = 'spooked' | 'nothing' | 'missed' | 'snapped' | 'spooled' | 'tooHeavy';
/** What the catch card shows: the journal's card, the fish, what it sold for, and anything it earned you. */
export interface Landed {
  fish: Fish;
  card: CatchCard;
  value: number;
  /** Set when this catch earned a new boat. */
  newBoat: BoatId | null;
  /** Seconds the fight took. */
  time: number;
}
export interface Lost {
  why: LostWhy;
  /** For 'tooHeavy': the rod that fish needs. */
  rodNeeded: RodId | null;
  species: SpeciesId | null;
}

export interface Session {
  save: Save;
  /** Species that can be shown (the demo has models for a few fish, not all twenty). */
  modelled: (species: SpeciesId) => boolean;
  swimmers: Swimmer[];
  phase: Phase;
  /** Seconds in this phase. */
  t: number;
  /**
   * Where the angler is on the map, how fast he is moving, and (in a boat) which way the bow points: radians,
   * 0 = straight out (+y), positive to the right. On foot he walks the water's edge; a boat goes where it likes.
   */
  at: { x: number; y: number };
  vel: { x: number; y: number };
  heading: number;
  /** Where he has been told to go (a tap on the water), until he is there. */
  dest: { x: number; y: number } | null;
  /** On foot: how far out the water's edge is at each place along the beach (the game screen knows the land). */
  shore: ((x: number) => number) | null;
  groups: Group[];
  /** Aim in radians: 0 straight out, positive to the right. On foot it stays within the cast's arc; in a boat it goes all the way round. */
  aim: number;
  power: number;
  powerDir: number;
  /** Where the float is, or will land. */
  land: { x: number; y: number };
  target: Swimmer | null;
  fight: Fight | null;
  /** The reel slider, 0..1. */
  reel: number;
  landed: Landed | null;
  lost: Lost | null;
  clock: number;
  /** Chum on the water and the seconds it has left, and the seconds until more can be thrown. */
  chum: { x: number; y: number; t: number } | null;
  chumWait: number;
}

/** The player's input for one frame. */
export interface Input {
  /** The cast/strike/continue button went down this frame, or came up. */
  press: boolean;
  release: boolean;
  /** Aim straight at this angle (a pointer), or null to leave it. */
  aimTo: number | null;
  /** Turn the aim left (-1) or right (1) (keys). */
  aimTurn: number;
  /** Put the reel slider here (a pointer), or null to leave it. */
  reelTo: number | null;
  /** Move the reel slider down (-1) or up (1) (keys). */
  reelTurn: number;
  /**
   * Cast right now with this power (0..1) and aim, without the hold-and-let-go power marker: the pull-back
   * and flick of a pointer, which sets its own power by how far the rod was drawn back.
   */
  cast?: { power: number; aim: number } | null;
  /** Throw chum here (only between casts, and only when `chumWait` has run out). */
  chum?: { x: number; y: number } | null;
  /** Walk or steer this way (keys): x to the right, y out, each -1..1. Only between casts. */
  move?: { x: number; y: number } | null;
  /** Go to this place on the map (a tap on the water). Only between casts. */
  goTo?: { x: number; y: number } | null;
}
export const NO_INPUT: Input = { press: false, release: false, aimTo: null, aimTurn: 0, reelTo: null, reelTurn: 0 };

export type GameEvent = 'cast' | 'splash' | 'spooked' | 'noticed' | 'bite' | 'hooked' | 'run' | 'landed' | 'snapped' | 'spooled' | 'missed' | 'newBoat' | 'chum' | 'nothing' | 'reeledIn' | 'ranOver';

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
/** Seconds the float is in the air: a short lob lands sooner than a long cast. */
export function flyTime(power: number): number {
  return 0.45 + 0.75 * clamp(power, 0, 1);
}
const STRIKE_WINDOW = 1.4;

export function newSession(save: Save, rng: Rng, modelled: (species: SpeciesId) => boolean = () => true, shore: Session['shore'] = null): Session {
  const s: Session = {
    save, modelled, swimmers: [], phase: 'aim', t: 0, aim: 0, power: 0, powerDir: 1, land: { x: 0, y: 20 },
    at: { x: 0, y: 0 }, vel: { x: 0, y: 0 }, heading: START_HEADING, dest: null, shore, groups: [],
    target: null, fight: null, reel: 0, landed: null, lost: null, clock: 0, chum: null, chumWait: 0,
  };
  fill(s, rng);
  return s;
}
/** A boat starts lying across the view, its bow to the left. */
const START_HEADING = -Math.PI / 2;

/** The trip being fished, or null in the full game's places. */
function tripOf(s: Session): Trip | null {
  return s.save.trip ? trip(s.save.trip) : null;
}
/** Where a cast of this power and aim would land, from where the angler stands. */
export function castSpot(s: Session, power: number, aim: number): { x: number; y: number } {
  const l = castLanding(power, aim);
  return { x: s.at.x + l.x, y: s.at.y + l.y };
}
/** The middle of the boat and how much water it takes up (the fish keep out of it), or null on foot. */
export function hullOf(s: Session): { x: number; y: number; r: number } | null {
  const h = tripOf(s)?.hull;
  return h ? { x: s.at.x + Math.sin(s.heading) * h.fore, y: s.at.y + Math.cos(s.heading) * h.fore, r: h.r } : null;
}
/** The nearest place to (x, y) that a fish of this trip can be: inside its water, and off the beach. */
function inWater(s: Session, t: Trip | null, x: number, y: number, off = 8): { x: number; y: number } {
  if (!t) return { x, y };
  const px = clamp(x, t.water.x0 + 4, t.water.x1 - 4);
  let py = clamp(y, t.water.y0 + 4, t.water.y1 - 4);
  if (t.kind === 'shore') py = Math.max(py, (s.shore ? s.shore(px) : 0) + off);
  return { x: px, y: py };
}

/** Puts a fresh set of fish in the water of the current place. */
function fill(s: Session, rng: Rng): void {
  s.save.visits += 1;
  const t = tripOf(s);
  const key = `${s.save.trip ?? s.save.place}:${s.save.visits}`;
  s.groups = [];
  s.swimmers = [];
  if (t) {
    // a trip's water is a whole map: every group of fish gets its own place in it
    // The lightest groups go nearest the start and the heaviest furthest out, spread evenly between: big fish are
    // found by going to look for them, and there is always something small close by.
    const stock = stockTrip(t, rng, key, s.modelled);
    const weight = (fishes: Fish[]): number => fishes.reduce((n, f) => n + f.oz, 0) / fishes.length;
    const order = [...stock].sort((a, b) => weight(a) - weight(b));
    stock.forEach((fishes) => placeGroup(s, t, fishes, rng, 0.06 + 0.9 * ((order.indexOf(fishes) + rng()) / order.length)));
    return;
  }
  const fish = fillSpot(s.save.journal, s.save.place, rng, key, FISH_PER_SPOT, s.modelled);
  s.swimmers = fish.map((f, i) => {
    // spread through a fan in front of the angler, small fish nearer in
    const d = 13 + (i / Math.max(1, fish.length - 1)) * 30 + rng() * 8;
    const a = (rng() * 2 - 1) * 0.75;
    return swimmerOf(s, f, { x: Math.sin(a) * d, y: Math.cos(a) * d }, rng);
  });
}

/** How far from the start a place is, for its trip: 0 at the angler's feet, 1 at the far edge of the water. */
function farness(t: Trip, x: number, y: number): number {
  const w = t.water;
  if (t.kind === 'shore') return clamp(0.65 * ((y - w.y0) / (w.y1 - w.y0)) + 0.35 * (Math.abs(x) / Math.max(-w.x0, w.x1)), 0, 1);
  return clamp(Math.hypot(x, y) / Math.max(-w.x0, w.x1, -w.y0, w.y1), 0, 1);
}

/**
 * Gives a group of fish its place in a trip's water, the way that kind of fish lives (`WAYS`): ambushers tight to
 * a piece of structure, bottom fish on the open ground beside one, schools and cruisers out over open water or a
 * weed bed. Of several places tried, it takes the one nearest to `far` (how far from the start it should be, 0 to 1)
 * that is not already crowded. `avoid` keeps it out of sight of the angler, for fish that arrive later.
 */
function placeGroup(s: Session, t: Trip, fishes: Fish[], rng: Rng, far: number, avoid?: { x: number; y: number; by: number }): Group {
  const habit = WAYS[fishes[0].species].habit;
  const big = fishes.reduce((n, f) => n + tripBigness(t, f.oz), 0) / fishes.length;
  const w = t.water;
  let best = { x: 0, y: 30 }, bestScore = Infinity;
  for (let k = 0; k < 14; k++) {
    let x: number, y: number;
    const st = t.structure.length ? t.structure[Math.min(t.structure.length - 1, Math.floor(rng() * t.structure.length))] : null;
    const a = rng() * Math.PI * 2;
    if (st && habit === 'ambush') {
      const d = st.r * 0.35 + rng() * (st.r * 0.65 + 3);
      x = st.x + Math.cos(a) * d; y = st.y + Math.sin(a) * d;
    } else if (st && habit === 'bottom') {
      const d = st.r + 5 + rng() * 16;
      x = st.x + Math.cos(a) * d; y = st.y + Math.sin(a) * d;
    } else if (st && habit === 'school' && rng() < 0.4) {
      const d = rng() * (st.r + 12);
      x = st.x + Math.cos(a) * d; y = st.y + Math.sin(a) * d;
    } else {
      x = w.x0 + rng() * (w.x1 - w.x0); y = w.y0 + rng() * (w.y1 - w.y0);
    }
    const p = inWater(s, t, x, y, 8 + 14 * big);
    const hull = hullOf(s);
    if (Math.hypot(p.x - s.at.x, p.y - s.at.y) < 12 || (hull && Math.hypot(p.x - hull.x, p.y - hull.y) < hull.r + 5)) continue;
    if (avoid && Math.hypot(p.x - avoid.x, p.y - avoid.y) < avoid.by) continue;
    const close = habit === 'ambush' || habit === 'bottom' ? 6 : 16;
    const crowd = s.groups.filter((g) => Math.hypot(g.cx - p.x, g.cy - p.y) < close).length;
    const score = Math.abs(farness(t, p.x, p.y) - far) + 0.12 * rng() + 0.25 * crowd;
    if (score < bestScore) { bestScore = score; best = p; }
  }
  const g: Group = {
    habit, x: best.x, y: best.y, tx: best.x, ty: best.y, cx: best.x, cy: best.y,
    range: habit === 'ambush' ? 3 : habit === 'bottom' ? 13 : habit === 'school' ? 38 + rng() * 26 : 55 + rng() * 40,
    pace: habit === 'ambush' ? 0.6 : habit === 'bottom' ? 0.7 : habit === 'school' ? 2.1 + rng() * 1.0 : 2.3 + rng() * 1.0,
    wait: rng() * 6,
    rest: habit === 'ambush' ? [4, 12] : habit === 'bottom' ? [8, 20] : habit === 'school' ? [3, 10] : [0.5, 4],
  };
  s.groups.push(g);
  fishes.forEach((f) => s.swimmers.push(joinGroup(s, f, g, fishes.length, rng)));
  return g;
}

/** A fish at its own place in a group of `size`. */
function joinGroup(s: Session, f: Fish, g: Group, size: number, rng: Rng): Swimmer {
  const off = { a: rng() * Math.PI * 2, r: size > 1 ? 1.2 + rng() * (1.6 + 0.9 * size) : 0 };
  const sw = swimmerOf(s, f, { x: g.x + Math.cos(off.a) * off.r, y: g.y + Math.sin(off.a) * off.r }, rng);
  sw.group = g;
  sw.off = off;
  sw.reach = g.habit === 'ambush' ? 0.4 : g.habit === 'bottom' ? 0.3 : g.habit === 'school' ? 0.5 : 0.8;
  if (g.habit === 'bottom') sw.deep += 0.45;
  if (g.habit === 'ambush' || g.habit === 'bottom') sw.cruise *= 0.6;
  if (WAYS[f.species].rolls) sw.roll = 4 + rng() * 22;
  return sw;
}

/** Another fish of a species arrives to take the place of one that was landed or lost: out of sight, a school if there is one to join. */
function restock(s: Session, t: Trip, species: SpeciesId, rng: Rng): void {
  const f = tripFish(t, species, rng, `${t.id}:${s.save.visits}:n${Math.floor(s.clock * 10)}:${s.swimmers.length}`);
  if (!f) return;
  const far = (g: Group): boolean => Math.hypot(g.x - s.at.x, g.y - s.at.y) > 70;
  if (WAYS[species].habit === 'school' && tripBigness(t, f.oz) < LONER) {
    const school = s.groups.find((g) => far(g) && s.swimmers.some((w) => w.group === g && w.fish.species === species) && s.swimmers.filter((w) => w.group === g).length < 5);
    if (school) { s.swimmers.push(joinGroup(s, f, school, 4, rng)); return; }
  }
  placeGroup(s, t, [f], rng, 0.15 + 0.75 * tripBigness(t, f.oz), { x: s.at.x, y: s.at.y, by: 75 });
}

function swimmerOf(s: Session, f: Fish, home: { x: number; y: number }, rng: Rng): Swimmer {
  const deep = restDepth(s, f, rng);
  return {
    fish: f, x: home.x, y: home.y, depth: deep, heading: rng() * Math.PI * 2,
    mode: 'wander', alpha: 1, effort: 0.3, t: 0, home,
    wander: { p: rng() * 6.28, f: 0.14 + rng() * 0.12, ax: 3.5 + rng() * 3.5, ay: 2 + rng() * 2.5 },
    deep, cruise: 1.5 + rng() * 1.1, speed: 1,
    group: null, off: { a: 0, r: 0 }, reach: 1, wary: 0, from: { x: 0, y: 0 }, gone: false, roll: Infinity,
  };
}

/**
 * How deep a fish keeps: the small ones near the top where they are plain to see, the big ones well down, and the
 * shark deepest of all, a shadow until it comes up for the bait. On a trip, "big" is by the trip's own weights.
 */
function restDepth(s: Session, f: Fish, rng: Rng): number {
  let big = bigness(f);
  if (s.save.trip) big = tripBigness(trip(s.save.trip), f.oz);
  return 0.3 + 0.75 * big + rng() * 0.25 + (f.species === 'shark' ? 0.9 : 0);
}

/** 0 for the lightest fish of a species, 1 for the heaviest it can be (bigger fish swim deeper and further out). */
function bigness(f: Fish): number {
  const rules = rulesFor(f.species);
  return Math.log(f.oz / rules.minOz[0] + 1) / Math.log(rules.capOz / rules.minOz[0] + 1);
}

/**
 * Once the first fish of a species is landed, the rest of that species at this
 * spot stop being Babies: each one's size is rolled afresh with the class
 * odds, as if the spot had just been filled (docs/GAME-RULES.md, section 4).
 */
function regrow(s: Session, species: SpeciesId, rng: Rng): void {
  if (s.save.trip) return; // a trip's water already holds every size
  const boost = HOME_WATER[species] === s.save.place ? HOME_WATER_BOOST : 1;
  for (const w of s.swimmers) {
    if (w === s.target || w.fish.species !== species || w.mode !== 'wander') continue;
    w.fish = rollFish(s.save.journal, species, rng, `${w.fish.id}:r`, boost);
    w.deep = w.depth = restDepth(s, w.fish, rng);
  }
}

/** Up to two more fish of this water, for chum to bring in (none once the water is crowded). */
function newcomers(s: Session, rng: Rng): Fish[] {
  const key = `${s.save.trip ?? s.save.place}:${s.save.visits}:c${Math.floor(s.clock)}`;
  const all = s.save.trip ? fillTrip(trip(s.save.trip), rng, key, s.modelled) : fillSpot(s.save.journal, s.save.place, rng, key, 2, s.modelled);
  const room = (s.save.trip ? trip(s.save.trip).count : FISH_PER_SPOT) + 2 - s.swimmers.filter((w) => w.mode === 'wander').length;
  // (a trip's fish take turns by species, so start the newcomers at a different one each time)
  const from = all.length ? Math.floor(rng() * all.length) : 0;
  return [all[from], all[(from + 1) % Math.max(1, all.length)]].filter((f): f is Fish => !!f).slice(0, clamp(room, 0, 2));
}

/**
 * How hard a fish fights on a trip. A trip's rod is chosen to land everything there, so the rules' own measure (how
 * near the fish is to the rod's limit) would make most of them easy: instead it is how big the fish is for that trip,
 * so every trip has easy fish and hard ones.
 */
function tripStrength(s: Session, oz: number): number | undefined {
  if (!s.save.trip) return undefined;
  return clamp(0.3 + 0.7 * Math.pow(tripBigness(trip(s.save.trip), oz), 1.2), 0.05, 1);
}
/**
 * Each kind of fish fights its own way (my choice, from how they live): schooling fish make short quick runs one after
 * another; cruisers make long ones; fish of cover dash and then hang heavy; bottom fish hardly run at all but are
 * hard to lift.
 */
const STYLES: Record<Habit, Style> = {
  school: { run: 0.75, often: 1.35, dog: 0.9 },
  cruise: { run: 1.3, often: 0.85, dog: 0.9 },
  ambush: { run: 0.85, often: 1, dog: 1.25 },
  bottom: { run: 0.55, often: 0.8, dog: 1.6 },
};

/** The boat the player has earned so far. */
export function boatNow(save: Save): BoatId {
  const earned = boatEarned(save.journal);
  return save.lent && boatReaches(save.lent, earned) ? save.lent : earned;
}
/** Whether the player's boat reaches a place. */
export function canGo(save: Save, id: PlaceId): boolean {
  return boatReaches(boatNow(save), place(id).boat);
}
/** Go to another place (only between casts, and only where the boat reaches). Returns whether you went. */
export function travel(s: Session, id: PlaceId, rng: Rng): boolean {
  if (!canGo(s.save, id) || !['aim', 'card', 'lost'].includes(s.phase)) return false;
  s.save.place = id;
  reset(s);
  toStart(s, null);
  fill(s, rng);
  return true;
}
/**
 * Set out on one of the demo's trips (only between casts): its water, its rod, its fish. Returns whether you went.
 * `shore` is the line of the water's edge for a trip on foot.
 */
export function goTrip(s: Session, id: TripId, rng: Rng, shore: Session['shore'] = null): boolean {
  if (!['aim', 'card', 'lost'].includes(s.phase)) return false;
  const t = trip(id);
  s.save.trip = id;
  s.save.place = t.place;
  s.save.rod = t.rod;
  reset(s);
  toStart(s, shore);
  fill(s, rng);
  return true;
}
/** Back to where a trip starts, standing still. */
function toStart(s: Session, shore: Session['shore']): void {
  s.shore = shore;
  s.at = { x: 0, y: shore ? shore(0) : 0 };
  s.vel = { x: 0, y: 0 };
  s.heading = START_HEADING;
  s.dest = null;
  s.aim = 0;
  s.chum = null;
  s.chumWait = 0;
}
/** Buy the next rod if there is one and the money is there. Returns the rod bought, or null. */
export function buyRod(save: Save): RodId | null {
  const next = nextRod(save.rod);
  if (!next || save.money < ROD_PRICE[next]) return null;
  save.money -= ROD_PRICE[next];
  save.rod = next;
  return next;
}

function reset(s: Session): void {
  s.phase = 'aim';
  s.t = 0;
  s.target = null;
  s.fight = null;
  s.landed = null;
  s.lost = null;
  s.reel = 0;
  s.power = 0;
}
/**
 * Scares a fish away from a place. It bolts, goes deep and takes no bait for a while; the rest of its school goes
 * with it, and they settle somewhere else. `gone`: it leaves for good.
 */
function scare(s: Session, w: Swimmer, from: { x: number; y: number }, rng: Rng, gone = false): void {
  const mates = w.group ? s.swimmers.filter((o) => o !== w && o.group === w.group && o.mode === 'wander' && Math.hypot(o.x - w.x, o.y - w.y) < 12) : [];
  for (const o of [w, ...mates]) {
    o.mode = 'flee';
    o.t = 0;
    o.from = { x: from.x, y: from.y };
    o.wary = 12 + rng() * 10;
    o.gone = false;
  }
  w.gone = gone;
  const g = w.group;
  if (g && !gone) {
    // the group moves off the way it fled, and waits there before it goes about its rounds again
    const dx = w.x - from.x, dy = w.y - from.y, d = Math.hypot(dx, dy) || 1;
    const p = inWater(s, tripOf(s), g.x + (dx / d) * 16, g.y + (dy / d) * 16);
    g.x = g.tx = p.x;
    g.y = g.ty = p.y;
    g.wait = 3 + rng() * 4;
  }
}

function lose(s: Session, why: LostWhy, events: GameEvent[], rng: Rng): void {
  const sw = s.target;
  s.lost = { why, rodNeeded: why === 'tooHeavy' && sw ? rodNeeded(sw.fish.oz) : null, species: sw ? sw.fish.species : null };
  // a fish that was on the line and got off is gone; one that only missed the bait stays in the water, wiser
  if (sw && why !== 'nothing') scare(s, sw, s.land, rng, why !== 'missed' && why !== 'spooked');
  s.phase = 'lost';
  s.t = 0;
  if (why === 'snapped' || why === 'tooHeavy') events.push('snapped');
  else if (why === 'spooled') events.push('spooled');
  else if (why === 'missed') events.push('missed');
  else if (why === 'spooked') events.push('spooked');
}

/** The groups go about their rounds: on to another place in their water, a rest there, and on again. */
function moveGroups(s: Session, dt: number, rng: Rng): void {
  const t = tripOf(s);
  const hull = hullOf(s);
  for (const g of s.groups) {
    // chum holds the fish near it where they are while it lasts
    if (s.chum && Math.hypot(g.x - s.chum.x, g.y - s.chum.y) < CHUM.reach) continue;
    if (g.wait > 0) {
      g.wait -= dt;
      if (g.wait > 0) continue;
      for (let k = 0; k < 6; k++) {
        const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * g.range;
        const p = inWater(s, t, g.cx + Math.cos(a) * d, g.cy + Math.sin(a) * d);
        // (not to where the angler is standing or his boat is lying)
        if (Math.hypot(p.x - s.at.x, p.y - s.at.y) < 10 || (hull && Math.hypot(p.x - hull.x, p.y - hull.y) < hull.r + 4)) continue;
        g.tx = p.x;
        g.ty = p.y;
        break;
      }
    } else {
      const dx = g.tx - g.x, dy = g.ty - g.y, d = Math.hypot(dx, dy);
      if (d < 0.8) g.wait = g.rest[0] + rng() * (g.rest[1] - g.rest[0]);
      else {
        const step = Math.min(d, g.pace * dt);
        g.x += (dx / d) * step;
        g.y += (dy / d) * step;
      }
    }
  }
}

/** Set when the boat, driven fast, has just scared fish (read and cleared by `stepSession`). */
let ranOver = false;
function moveSwimmers(s: Session, dt: number, rng: Rng): void {
  const t = tripOf(s);
  const hull = hullOf(s);
  const going = Math.hypot(s.vel.x, s.vel.y);
  for (const w of s.swimmers) {
    const px = w.x, py = w.y;
    w.t += dt;
    w.wary = Math.max(0, w.wary - dt);
    if (w.group) {
      w.home.x = w.group.x + Math.cos(w.off.a) * w.off.r;
      w.home.y = w.group.y + Math.sin(w.off.a) * w.off.r;
    }
    let effort = 0.3;
    let steered = false;
    if (w.mode === 'wander') {
      // It cruises toward a point that drifts about its place, turning no faster than a fish can; near the point it
      // glides, and now and then it darts. Chum nearby draws it in to circle the chum, up at the surface.
      const q = w.wander, c = s.chum;
      const fed = !!c && w.wary <= 0 && Math.hypot(w.home.x - c.x, w.home.y - c.y) < CHUM.reach;
      let tx = w.home.x + (Math.sin(s.clock * q.f + q.p) * q.ax + Math.sin(s.clock * q.f * 2.3 + q.p * 3.1) * q.ax * 0.35) * w.reach;
      let ty = w.home.y + (Math.cos(s.clock * q.f * 0.8 + q.p * 1.7) * q.ay + Math.cos(s.clock * q.f * 1.9 + q.p * 0.6) * q.ay * 0.35) * w.reach;
      if (fed && c) {
        const a = q.p + s.clock * q.f * 2.2, r = 5 + (q.ax % 3) * 3;
        tx = c.x + Math.cos(a) * r;
        ty = c.y + Math.sin(a) * r;
      }
      // it keeps clear of the boat, and a boat driven over it scares it off
      if (hull && t) {
        const bx = w.x - hull.x, by = w.y - hull.y, bd = Math.hypot(bx, by) || 1;
        if (bd < hull.r + 4 && going > 0.5 * t.speed) {
          scare(s, w, hull, rng);
          ranOver = true;
          continue;
        }
        if (bd < hull.r + 2) {
          tx = w.x + (bx / bd) * 10;
          ty = w.y + (by / bd) * 10;
        }
      }
      const dx = tx - w.x, dy = ty - w.y, d = Math.hypot(dx, dy);
      const dart = Math.sin(s.clock * 0.31 + q.p * 9.1) > 0.95;
      let v = w.cruise * (0.6 + 0.4 * Math.sin(s.clock * 0.7 + q.p * 5));
      if (d < 1.5) v *= 0.3;
      // (keeping up with a school on the move)
      else if (d > 4 && w.group) v = Math.max(v, w.group.pace * (1.15 + Math.min(0.6, (d - 4) * 0.06)));
      if (fed) v *= 1.6;
      if (dart) v = Math.max(v, w.cruise * 3.2);
      w.speed += (v - w.speed) * Math.min(1, 2.5 * dt);
      if (d > 0.4) {
        let da = Math.atan2(dy, dx) - w.heading;
        while (da > Math.PI) da -= 2 * Math.PI;
        while (da < -Math.PI) da += 2 * Math.PI;
        const turn = (dart ? 4.5 : 1.7) * dt;
        w.heading += clamp(da, -turn, turn);
      }
      w.x += Math.cos(w.heading) * w.speed * dt;
      w.y += Math.sin(w.heading) * w.speed * dt;
      // now and then some fish come to the top to roll: the ring gives them away
      let rest = w.deep + 0.1 * Math.sin(s.clock * 0.33 + q.p * 2) + (w.wary > 0 ? 0.45 : 0);
      if (w.roll !== Infinity && w.wary <= 0) {
        w.roll -= dt;
        if (w.roll < 0) rest = 0.3;
        if (w.roll < -2.6) w.roll = 12 + rng() * 22;
      }
      if (fed) rest = 0.35;
      w.depth += (rest - w.depth) * Math.min(1, (rest < w.depth ? 1.1 : 0.6) * dt);
      w.alpha = Math.min(1, w.alpha + dt);
      effort = clamp(0.1 + 0.28 * (w.speed / w.cruise), 0.1, 1);
      steered = true;
    } else if (w.mode === 'approach') {
      const dx = s.land.x - w.x, dy = s.land.y - w.y, d = Math.hypot(dx, dy);
      if (d > 0.9) {
        w.x += (dx / d) * 3.5 * dt;
        w.y += (dy / d) * 3.5 * dt;
      }
      w.depth += (0.35 - w.depth) * Math.min(1, 0.8 * dt);
      effort = 0.5;
    } else if (w.mode === 'flee') {
      // it bolts from what scared it, fast at first, and goes deep
      const dx = w.x - w.from.x, dy = w.y - w.from.y, d = Math.hypot(dx, dy) || 1;
      const v = 14 * Math.max(0.2, 1 - w.t / 1.8);
      w.x += (dx / d) * v * dt;
      w.y += (dy / d) * v * dt;
      w.depth = Math.min(w.deep + 0.9, w.depth + 1.2 * dt);
      effort = 1;
      if (w.gone) {
        w.alpha = Math.max(0, w.alpha - 1.2 * dt);
        if (w.t > 1.6) w.mode = 'away';
      } else if (w.t > 1.8) {
        w.mode = 'wander';
        w.speed = 2;
      }
    } else if (w.mode === 'away') {
      w.alpha = 0;
    } else if (w.mode === 'hooked' && s.fight) {
      const f = s.fight;
      // it swings from side to side on the line, wider when it runs
      const a = s.aim + f.side * (f.mood === 'run' ? 0.34 : 0.2) * Math.min(1, f.dist / 14);
      const tx = s.at.x + Math.sin(a) * f.dist, ty = s.at.y + Math.cos(a) * f.dist;
      w.x += (tx - w.x) * Math.min(1, 1.8 * dt);
      w.y += (ty - w.y) * Math.min(1, 6 * dt);
      // it comes up as it tires and as it nears you
      const want = 0.25 + 0.9 * f.stamina * Math.min(1, f.dist / 15);
      w.depth += (want - w.depth) * Math.min(1, 1.5 * dt);
      effort = f.mood === 'run' ? 1 : f.mood === 'warn' ? 0.7 : 0.25 + 0.3 * f.stamina;
    }
    // a fish free in the water keeps to the water: off the beach, inside the map
    if (t && (w.mode === 'wander' || w.mode === 'flee')) {
      const p = inWater(s, t, w.x, w.y, 6);
      w.x = p.x;
      w.y = p.y;
    }
    w.effort += (effort - w.effort) * Math.min(1, 5 * dt);
    let want: number | null = null;
    if (steered) {
      /* it steers itself */
    } else if (w.mode === 'hooked' && s.fight) {
      // running: away from you; resting: side-on, the way it is heading (the line runs out along the aim)
      const out = Math.PI / 2 - s.aim;
      want = s.fight.mood === 'run' ? out - s.fight.side * 0.45 : out - s.fight.side * (Math.PI / 2 - 0.2);
    } else {
      const vx = w.x - px, vy = w.y - py;
      if (Math.hypot(vx, vy) > 0.0005) want = Math.atan2(vy, vx);
    }
    if (want !== null) {
      let da = want - w.heading;
      while (da > Math.PI) da -= 2 * Math.PI;
      while (da < -Math.PI) da += 2 * Math.PI;
      w.heading += da * Math.min(1, 5 * dt);
    }
  }
}

/**
 * The angler walks the water's edge or steers his boat: by the keys, or to a place he was told to go. A walker
 * stops at once; a boat gathers way, glides on when the keys are let go, and turns its bow the way it is going.
 */
function moveAngler(s: Session, dt: number, input: Input): void {
  const t = tripOf(s);
  if (!t) return;
  const shore = t.kind === 'shore';
  let mx = 0, my = 0;
  if (s.phase === 'aim') {
    if (input.goTo) s.dest = { x: clamp(input.goTo.x, t.roam.x0, t.roam.x1), y: clamp(input.goTo.y, t.roam.y0, t.roam.y1) };
    if (input.move && (input.move.x || input.move.y)) {
      s.dest = null;
      const m = Math.max(1, Math.hypot(input.move.x, input.move.y));
      mx = input.move.x / m;
      my = input.move.y / m;
    } else if (s.dest) {
      const dx = s.dest.x - s.at.x, dy = shore ? 0 : s.dest.y - s.at.y, d = Math.hypot(dx, dy);
      if (d < 0.7) s.dest = null;
      else {
        // (easing in to it, so a boat does not overshoot)
        const k = Math.min(1, 0.12 + d / (shore ? 3 : 14));
        mx = (dx / d) * k;
        my = (dy / d) * k;
      }
    }
  } else s.dest = null;
  if (shore) my = 0;
  const quick = Math.min(1, (shore ? 10 : mx || my ? 2.2 : 1.5) * dt);
  s.vel.x += (mx * t.speed - s.vel.x) * quick;
  s.vel.y += (my * t.speed - s.vel.y) * quick;
  if (!mx && !my && Math.hypot(s.vel.x, s.vel.y) < 0.05) s.vel.x = s.vel.y = 0;
  const nx = clamp(s.at.x + s.vel.x * dt, t.roam.x0, t.roam.x1), ny = clamp(s.at.y + s.vel.y * dt, t.roam.y0, t.roam.y1);
  if (nx !== s.at.x + s.vel.x * dt) s.vel.x = 0;
  if (ny !== s.at.y + s.vel.y * dt) s.vel.y = 0;
  s.at.x = nx;
  s.at.y = shore ? (s.shore ? s.shore(nx) : 0) : ny;
  const v = Math.hypot(s.vel.x, s.vel.y);
  if (!shore && v > 0.4) {
    let da = Math.atan2(s.vel.x, s.vel.y) - s.heading;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    const turn = 2.4 * dt;
    s.heading += clamp(da, -turn, turn);
  }
}

/** Whether the angler is where the map ends (a boat at the edge of its water, a walker at the end of the beach). */
export function atEdge(s: Session): boolean {
  const t = tripOf(s);
  if (!t) return false;
  const e = 0.5;
  return s.at.x <= t.roam.x0 + e || s.at.x >= t.roam.x1 - e || (t.kind === 'boat' && (s.at.y <= t.roam.y0 + e || s.at.y >= t.roam.y1 - e));
}

/** Advance the session by `dt` seconds. Returns what happened, for sounds and splashes. */
export function stepSession(s: Session, dt: number, input: Input, rng: Rng): GameEvent[] {
  const events: GameEvent[] = [];
  s.clock += dt;
  s.t += dt;
  moveAngler(s, dt, input);
  moveGroups(s, dt, rng);
  ranOver = false;
  moveSwimmers(s, dt, rng);
  if (ranOver) events.push('ranOver');
  s.chumWait = Math.max(0, s.chumWait - dt);
  if (s.chum && (s.chum.t -= dt) <= 0) s.chum = null;
  if (input.chum && s.phase === 'aim' && s.chumWait <= 0) {
    s.chum = { x: input.chum.x, y: input.chum.y, t: CHUM.lasts };
    s.chumWait = CHUM.wait;
    events.push('chum');
    // and it brings a couple more in from further off
    const more = newcomers(s, rng);
    const t = tripOf(s);
    for (const f of more) {
      const home = { x: s.chum.x + (rng() * 2 - 1) * 5, y: s.chum.y + (rng() * 2 - 1) * 4 };
      let w: Swimmer;
      if (t) {
        // (on a trip they stay on afterwards, with rounds of their own about where the chum was)
        const g: Group = { habit: 'cruise', x: home.x, y: home.y, tx: home.x, ty: home.y, cx: home.x, cy: home.y, range: 30, pace: 2.4, wait: CHUM.lasts, rest: [1, 5] };
        s.groups.push(g);
        w = joinGroup(s, f, g, 1, rng);
      } else w = swimmerOf(s, f, home, rng);
      const side = rng() < 0.5 ? -1 : 1;
      const p = inWater(s, t, s.chum.x + side * (30 + rng() * 12), s.chum.y + 14 + rng() * 14);
      w.x = p.x;
      w.y = p.y;
      w.alpha = 0;
      s.swimmers.push(w);
    }
  }

  const t = tripOf(s);
  const round = !!t && t.kind === 'boat';
  const fixAim = (a: number): number => (round ? Math.atan2(Math.sin(a), Math.cos(a)) : clamp(a, -CAST.maxAim, CAST.maxAim));
  if (s.phase === 'aim' || s.phase === 'charge') {
    if (input.aimTo !== null) s.aim = input.aimTo;
    s.aim = fixAim(s.aim + input.aimTurn * (round ? 1.7 : 0.9) * dt);
  }
  /** The float is wound in and he is ready to cast again. */
  const windIn = (what: GameEvent): void => {
    events.push(what);
    s.target = null;
    s.phase = 'aim';
    s.t = 0;
  };
  switch (s.phase) {
    case 'aim':
      if (input.cast) {
        s.aim = fixAim(input.cast.aim);
        s.power = clamp(input.cast.power, 0, 1);
        s.land = castSpot(s, s.power, s.aim);
        s.phase = 'fly';
        s.t = 0;
        s.vel.x = s.vel.y = 0;
        events.push('cast');
      } else if (input.press) {
        s.phase = 'charge';
        s.t = 0;
        s.power = 0;
        s.powerDir = 1;
      }
      break;
    case 'charge':
      s.power += (s.powerDir * dt) / CAST.chargeTime;
      if (s.power >= 1) {
        s.power = 1;
        s.powerDir = -1;
      } else if (s.power <= 0) {
        s.power = 0;
        s.powerDir = 1;
      }
      if (input.release) {
        s.land = castSpot(s, s.power, s.aim);
        s.phase = 'fly';
        s.t = 0;
        events.push('cast');
      }
      break;
    case 'fly':
      if (s.t >= flyTime(s.power)) {
        events.push('splash');
        const free = s.swimmers.filter((w) => w.mode === 'wander');
        const j = judgeCast(s.land.x, s.land.y, free);
        s.t = 0;
        s.target = null;
        if (j.what === 'spooked' && j.fish) {
          // on top of a fish: it bolts, and its school with it. The float is wound in.
          scare(s, j.fish, s.land, rng);
          windIn('spooked');
        } else s.phase = 'wait';
      }
      break;
    case 'wait':
      if (s.target) {
        if (Math.hypot(s.target.x - s.land.x, s.target.y - s.land.y) < 1.1 && s.t > 0.8) {
          s.phase = 'bite';
          s.t = 0;
          events.push('bite');
        }
      } else {
        // the float lies there: a fish that is near, or that comes by on its rounds, may take it
        const j = judgeCast(s.land.x, s.land.y, s.swimmers.filter((w) => w.mode === 'wander' && w.wary <= 0));
        if (j.what !== 'nothing' && j.fish) {
          s.target = j.fish;
          j.fish.mode = 'approach';
          s.t = 0;
          events.push('noticed');
        } else if (s.t > FLOAT_WAIT) windIn('nothing');
        else if (s.t > 0.5 && (input.press || input.goTo || (input.move && (input.move.x || input.move.y)))) windIn('reeledIn');
      }
      break;
    case 'bite':
      if (input.press && s.target) {
        s.fight = newFight(s.target.fish.oz, s.save.rod, Math.hypot(s.land.x - s.at.x, s.land.y - s.at.y), rng, tripStrength(s, s.target.fish.oz), s.save.trip ? STYLES[WAYS[s.target.fish.species].habit] : undefined);
        s.target.mode = 'hooked';
        s.phase = 'fight';
        s.t = 0;
        s.reel = 0;
        events.push('hooked');
      } else if (s.t > STRIKE_WINDOW) lose(s, 'missed', events, rng);
      break;
    case 'fight': {
      const f = s.fight;
      if (!f || !s.target) break;
      if (input.reelTo !== null) s.reel = input.reelTo;
      s.reel = clamp(s.reel + input.reelTurn * 1.8 * dt, 0, 1);
      const was = f.mood;
      fightStep(f, dt, s.reel, rng);
      if (f.mood === 'run' && was !== 'run') events.push('run');
      if (f.result === 'landed') {
        const before = boatNow(s.save);
        const fish = s.target.fish;
        const card = landFish(s.save.journal, fish);
        const value = fishValue(fish);
        if (card.counted) s.save.money += value;
        if (card.newSpecies) regrow(s, fish.species, rng);
        const after = boatNow(s.save);
        s.landed = { fish, card, value, newBoat: !s.save.trip && after !== before ? after : null, time: f.time };
        s.target.mode = 'away';
        s.target.alpha = 0;
        s.phase = 'card';
        s.t = 0;
        events.push('landed');
        if (s.landed.newBoat) events.push('newBoat');
      } else if (f.result) lose(s, f.result, events, rng);
      break;
    }
    case 'card':
    case 'lost':
      if (input.press && s.t > 0.7) {
        const gone = s.swimmers.filter((w) => w.mode === 'away' || (w.mode === 'flee' && w.gone));
        s.swimmers = s.swimmers.filter((w) => !gone.includes(w));
        reset(s);
        if (t) {
          // another of each comes into the water somewhere out of sight, so the map never empties
          for (const w of gone) restock(s, t, w.fish.species, rng);
          s.groups = s.groups.filter((g) => s.swimmers.some((w) => w.group === g));
        } else if (s.swimmers.length < 3) fill(s, rng); // when the water is nearly empty, a new shoal moves in
      }
      break;
  }
  return events;
}

/** The words for a lost fish. */
export function lostText(lost: Lost): [string, string] {
  switch (lost.why) {
    case 'spooked': return ['You scared it off', 'The float landed on top of the fish. Land it a little to one side.'];
    case 'nothing': return ['No fish noticed', 'Land the float closer to a fish.'];
    case 'missed': return ['Too slow', 'Strike as soon as the float goes under.'];
    case 'snapped': return ['The line snapped', 'Ease off when the fish runs, and reel big fish more gently.'];
    case 'spooled': return ['It took all your line', 'Keep a little pressure on while it runs, and reel when it rests.'];
    case 'tooHeavy': return ['Too heavy for this rod', lost.rodNeeded ? `That fish needs the ${rod(lost.rodNeeded).name.toLowerCase()}. It got away, so it still counts as never caught.` : 'It got away.'];
  }
}
