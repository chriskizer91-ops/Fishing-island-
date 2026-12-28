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
import { BAITS, BOX_HOLDS, EAGER, bait, liveSize, netHaul, taste, type BaitId, type Taste } from './bait';
import { CAST, castLanding } from './cast';
import { fightStep, newFight, type Fight } from './fight';
import { temperOf } from './temper';
import { ROD_PRICE, fishValue, nextRod } from './money';
import { HOME_WATER, HOME_WATER_BOOST, place, type PlaceId } from './places';
import { FISH_PER_SPOT, fillSpot } from './spawn';
import { FREE, fillTrip, ownTrip, trip, type Free, type Structure, type Trip, type TripId } from './trips';
import { boatEarned, boatOf, boatReaches, nextBoat, rod, rodNeeded, type BoatId, type RodId } from './tackle';

/** What is kept between visits to the game. */
export interface Save {
  journal: Journal;
  money: number;
  rod: RodId;
  place: PlaceId;
  /** How many times each spot has been filled, so every filling's fish get their own ids. */
  visits: number;
  /** The bait on the hook, how many of each are in the box, and the live fish kept for bait. */
  hook: BaitId;
  box: Partial<Record<BaitId, number>>;
  live: Fish[];
  /** What the player has found out about who eats what (the best of what a species was seen to make of a bait). */
  tastes: Partial<Record<SpeciesId, Partial<Record<BaitId, Taste>>>>;
  /** A boat lent for the demo, so its player can look ahead without earning it (not part of the rules). */
  lent?: BoatId;
  /** Free play (`trips.ts`), with nothing to earn: one of the four ready spots, or 'own', made of the choices in `free`. Not set = the career. */
  trip?: TripId | 'own';
  free?: Free;
}
export function newSave(): Save {
  return { journal: newJournal(), money: 0, rod: 'cane', place: 'home', visits: 0, hook: 'worm', box: {}, live: [], tastes: {} };
}
/** In free play nothing is earned and no bait runs out. */
export const isOpen = (save: Save): boolean => !!save.trip;
/** The spot being fished in free play, or null in the career. */
export function tripOf(save: Save): Trip | null {
  return !save.trip ? null : save.trip === 'own' ? ownTrip(save.free ?? FREE) : trip(save.trip);
}

export type SwimMode = 'wander' | 'approach' | 'flee' | 'away' | 'hooked';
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
}

/** Chum: thrown on the water, it draws the fish near it in and up to the surface for a while. */
export const CHUM = { lasts: 24, wait: 30, reach: 34 };

export type Phase = 'aim' | 'charge' | 'fly' | 'wait' | 'bite' | 'fight' | 'card' | 'lost';
export type LostWhy = 'spooked' | 'nothing' | 'refused' | 'missed' | 'snapped' | 'spooled' | 'tooHeavy' | 'threw' | 'cut';
/** What the catch card shows: the journal's card, the fish, what it sold for, and anything it earned you. */
export interface Landed {
  fish: Fish;
  card: CatchCard;
  value: number;
  /** Set when this catch earned a new boat. */
  newBoat: BoatId | null;
  /** Seconds the fight took. */
  time: number;
  /** Kept for bait instead of sold. */
  kept?: boolean;
}
export interface Lost {
  why: LostWhy;
  /** For 'tooHeavy': the rod that fish needs. */
  rodNeeded: RodId | null;
  species: SpeciesId | null;
  /** What was on the hook, and how heavy the fish was (0 = there was none). */
  bait: BaitId;
  oz: number;
}

/** The net in the air and in the water: seconds since it was thrown, where it lands, and what is in it. */
export interface NetThrow { t: number; x: number; y: number; haul: Partial<Record<BaitId, number>> }
/** Seconds until the net lands, until it is back in his hands, and until it can be thrown again. */
export const NET = { lands: 0.8, back: 2.6, wait: 20, out: 27 };

export interface Session {
  save: Save;
  /** Species that can be shown (the demo has models for a few fish, not all twenty). */
  modelled: (species: SpeciesId) => boolean;
  swimmers: Swimmer[];
  phase: Phase;
  /** Seconds in this phase. */
  t: number;
  /** Aim in radians: 0 straight out, positive to the right. */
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
  net: NetThrow | null;
  netWait: number;
  /** What the fish on its way makes of the bait, and how long it will nose it before it bites (s). */
  eager: Taste;
  dither: number;
  /** The bait this cast went out with. */
  sent: BaitId;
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
  /** Leaning back in the harness (only the fighting chair has one). */
  lean?: boolean;
  /** Throw chum here (only between casts, and only when `chumWait` has run out). */
  chum?: { x: number; y: number } | null;
  /** Throw the net (only between casts). */
  net?: boolean;
}
export const NO_INPUT: Input = { press: false, release: false, aimTo: null, aimTurn: 0, reelTo: null, reelTurn: 0 };

export type GameEvent = 'cast' | 'splash' | 'spooked' | 'noticed' | 'bite' | 'hooked' | 'run' | 'leap' | 'snag' | 'threw' | 'cut' | 'landed' | 'snapped' | 'spooled' | 'missed' | 'newBoat' | 'chum' | 'net' | 'netLands' | 'netUp' | 'refused';

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
/** Seconds the float is in the air: a short lob lands sooner than a long cast. */
export function flyTime(power: number): number {
  return 0.45 + 0.75 * clamp(power, 0, 1);
}
const STRIKE_WINDOW = 1.4;

export function newSession(save: Save, rng: Rng, modelled: (species: SpeciesId) => boolean = () => true): Session {
  const s: Session = {
    save, modelled, swimmers: [], phase: 'aim', t: 0, aim: 0, power: 0, powerDir: 1, land: { x: 0, y: 20 },
    target: null, fight: null, reel: 0, landed: null, lost: null, clock: 0, chum: null, chumWait: 0, net: null, netWait: 0, eager: 'takes', dither: 0, sent: save.hook,
  };
  fill(s, rng);
  return s;
}

/** What the fish hold near where he is fishing, and the boat he is in. */
export function structureOf(save: Save): Structure[] {
  return (tripOf(save) ?? place(save.place)).structure;
}
export function boatHere(save: Save): BoatId {
  const t = tripOf(save);
  if (t) return t.boat;
  return save.place === 'home' ? 'shore' : boatNow(save); // (his own island is fished from the sand)
}

/** Puts a fresh set of fish in the water of the current place. */
function fill(s: Session, rng: Rng): void {
  s.save.visits += 1;
  const key = `${s.save.trip ?? s.save.place}:${s.save.visits}`;
  const t = tripOf(s.save);
  const fish = t ? fillTrip(t, rng, key, s.modelled) : fillSpot(s.save.journal, s.save.place, rng, key, FISH_PER_SPOT, s.modelled);
  const hold = structureOf(s.save);
  s.swimmers = fish.map((f, i) => {
    if (hold.length) {
      // the fish keep to the rocks, weed, reef and sunken wood: each makes its home round one of them
      const at = hold[i % hold.length];
      const a = rng() * Math.PI * 2, d = at.r * 0.4 + rng() * (at.r * 0.6 + 4);
      return swimmerOf(s, f, { x: at.x + Math.cos(a) * d, y: clamp(at.y + Math.sin(a) * d, 10, 56) }, rng);
    }
    // spread through a fan in front of the angler, small fish nearer in
    const d = 13 + (i / Math.max(1, fish.length - 1)) * 30 + rng() * 8;
    const a = (rng() * 2 - 1) * 0.75;
    return swimmerOf(s, f, { x: Math.sin(a) * d, y: Math.cos(a) * d }, rng);
  });
}

function swimmerOf(s: Session, f: Fish, home: { x: number; y: number }, rng: Rng): Swimmer {
  const deep = restDepth(s, f, rng);
  return {
    fish: f, x: home.x, y: home.y, depth: deep, heading: rng() * Math.PI * 2,
    mode: 'wander', alpha: 1, effort: 0.3, t: 0, home,
    wander: { p: rng() * 6.28, f: 0.14 + rng() * 0.12, ax: 3.5 + rng() * 3.5, ay: 2 + rng() * 2.5 },
    deep, cruise: 1.5 + rng() * 1.1, speed: 1,
  };
}

/**
 * How deep a fish keeps: the small ones near the top where they are plain to see, the big ones well down, and the
 * shark deepest of all, a shadow until it comes up for the bait. On a trip, "big" is by the trip's own weights.
 */
function restDepth(s: Session, f: Fish, rng: Rng): number {
  let big = bigness(f);
  const t = tripOf(s.save);
  if (t) {
    big = clamp(Math.log(f.oz / t.fromOz) / Math.log(t.underOz / t.fromOz), 0, 1);
  }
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
  const t = tripOf(s.save);
  const all = t ? fillTrip(t, rng, key, s.modelled) : fillSpot(s.save.journal, s.save.place, rng, key, 2, s.modelled);
  const room = (t ? t.count : FISH_PER_SPOT) + 2 - s.swimmers.filter((w) => w.mode === 'wander').length;
  // (a trip's fish take turns by species, so start the newcomers at a different one each time)
  const from = all.length ? Math.floor(rng() * all.length) : 0;
  return [all[from], all[(from + 1) % Math.max(1, all.length)]].filter((f): f is Fish => !!f).slice(0, clamp(room, 0, 2));
}

/**
 * How hard a fish fights on a trip. A trip's rod is chosen to land everything there, so the rules' own measure (how
 * near the fish is to the rod's limit) would make most of them easy: instead it is how big the fish is for that trip.
 */
function tripStrength(s: Session, oz: number): number | undefined {
  const t = tripOf(s.save);
  return t ? clamp(0.32 + 0.64 * Math.sqrt(oz / t.underOz), 0.05, 1) : undefined;
}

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
  bringInNet(s);
  s.save.place = id;
  reset(s);
  fill(s, rng);
  return true;
}
/** Set out on one of the demo's trips (only between casts): its water, its rod, its fish. Returns whether you went. */
export function goTrip(s: Session, id: TripId, rng: Rng): boolean {
  if (!['aim', 'card', 'lost'].includes(s.phase)) return false;
  const t = trip(id);
  s.save.trip = id;
  s.save.place = t.place;
  s.save.rod = t.rod;
  s.save.hook = OPEN_BAIT[id];
  reset(s);
  fill(s, rng);
  return true;
}
/** Free play with his own choices (only between casts). Returns whether you went. */
export function goFree(s: Session, f: Free, rng: Rng): boolean {
  if (!['aim', 'card', 'lost'].includes(s.phase)) return false;
  s.save.trip = 'own';
  s.save.free = { ...f };
  s.save.place = f.place;
  s.save.rod = f.rod;
  reset(s);
  fill(s, rng);
  // the bait most of the fish that turned up would take
  const score = (id: BaitId): number => s.swimmers.reduce((n, w) => n + { loves: 1.2, takes: 1, no: 0 }[taste(w.fish, id)], 0);
  s.save.hook = BAITS.reduce((best, b) => (score(b.id) > score(best) ? b.id : best), 'worm' as BaitId);
  return true;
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
  s.net = null;
}
/**
 * What the fish make of the bait where the float lands: one right under it is scared off; otherwise the one that wants
 * it most comes (its favourite draws it from further away); if none wants it, the nearest may still come for a look.
 */
export function judgeBait(s: Session, x: number, y: number): { what: 'spooked' | 'interested' | 'refused' | 'nothing'; fish: Swimmer | null; taste: Taste } {
  let best: { w: Swimmer; d: number; t: Taste } | null = null;
  const order: Taste[] = ['loves', 'takes', 'no'];
  for (const w of s.swimmers) {
    if (w.mode !== 'wander') continue;
    const d = Math.hypot(w.x - x, w.y - y);
    if (d < CAST.spook) return { what: 'spooked', fish: w, taste: 'no' };
    const t = taste(w.fish, s.save.hook);
    if (d >= EAGER[t].notice) continue;
    if (!best || order.indexOf(t) < order.indexOf(best.t) || (t === best.t && d < best.d)) best = { w, d, t };
  }
  if (!best) return { what: 'nothing', fish: null, taste: 'no' };
  return { what: best.t === 'no' ? 'refused' : 'interested', fish: best.w, taste: best.t };
}

/** Write down what a species made of a bait (the best it has been seen to: a bigger one may turn down what a small one takes). */
function learn(save: Save, species: SpeciesId, id: BaitId, t: Taste): void {
  const known = (save.tastes[species] ??= {}), was = known[id];
  if (!was || t === 'loves' || (t === 'takes' && was === 'no')) known[id] = t;
}

/** How many of a bait he has: worms and the open spots' bait never run out. */
export function baitLeft(save: Save, id: BaitId): number {
  if (id === 'worm' || isOpen(save)) return Infinity;
  return bait(id).kind === 'live' ? save.live.filter((f) => liveSize(f.oz) === id).length : save.box[id] ?? 0;
}
/** Put a bait on the hook, if there is any. */
export function setBait(save: Save, id: BaitId): boolean {
  if (baitLeft(save, id) <= 0) return false;
  save.hook = id;
  return true;
}
/** The bait on the hook is gone. When it was the last, a worm goes on next. */
function useBait(save: Save): void {
  const id = save.hook;
  if (id === 'worm' || isOpen(save)) return;
  if (bait(id).kind === 'live') {
    const i = save.live.findIndex((f) => liveSize(f.oz) === id);
    if (i >= 0) save.live.splice(i, 1);
  } else save.box[id] = Math.max(0, (save.box[id] ?? 0) - 1);
  if (baitLeft(save, id) <= 0) save.hook = 'worm';
}
/** What is in the net goes in the box. */
export function bringInNet(s: Session): void {
  if (!s.net) return;
  for (const [id, n] of Object.entries(s.net.haul) as [BaitId, number][]) s.save.box[id] = Math.min(BOX_HOLDS, (s.save.box[id] ?? 0) + n);
  s.net = null;
}
/** Buy a packet of bait. */
export function buyBait(save: Save, id: BaitId): boolean {
  const b = bait(id);
  if (!b.price || !b.pack || save.money < b.price || (save.box[id] ?? 0) >= BOX_HOLDS) return false;
  save.money -= b.price;
  save.box[id] = Math.min(BOX_HOLDS, (save.box[id] ?? 0) + b.pack);
  return true;
}
/** Whether the fish on the card could go in the live well: small enough, and room for it. */
export function canKeep(s: Session): boolean {
  const l = s.landed;
  return !!l && !l.kept && !isOpen(s.save) && liveSize(l.fish.oz) !== null && s.save.live.length < boatOf(boatNow(s.save)).well
    && (!l.card.counted || s.save.money >= l.value); // (not once its coins are spent)
}
/** Keep the fish on the card for bait: the money it fetched goes back. (It has been landed, so the journal has it either way.) */
export function keepForBait(s: Session): boolean {
  if (!canKeep(s) || !s.landed) return false;
  if (s.landed.card.counted) s.save.money = Math.max(0, s.save.money - s.landed.value);
  s.save.live.push(s.landed.fish);
  s.landed.kept = true;
  return true;
}

/** What he is working toward: the next rod and the next boat, and how far along he is (0..1). */
export function goals(save: Save): { rod: { id: RodId; price: number; share: number } | null; boat: { id: BoatId; oz: number; share: number } | null } {
  const r = nextRod(save.rod), b = nextBoat(boatNow(save)), best = save.journal.heaviest?.record.oz ?? 0;
  return {
    rod: r ? { id: r, price: ROD_PRICE[r], share: clamp(save.money / ROD_PRICE[r], 0, 1) } : null,
    boat: b ? { id: b.id, oz: b.earnedAtOz, share: clamp(best / b.earnedAtOz, 0, 1) } : null,
  };
}

/** The bait each open spot starts with: something most of its fish will take. */
export const OPEN_BAIT: Record<TripId, BaitId> = { beach: 'minnow', rowboat: 'small', sailboat: 'middle', yacht: 'big' };

function lose(s: Session, why: LostWhy, events: GameEvent[]): void {
  const sw = s.target;
  s.lost = { why, rodNeeded: why === 'tooHeavy' && sw ? rodNeeded(sw.fish.oz) : null, species: sw ? sw.fish.species : null, bait: s.sent, oz: sw ? sw.fish.oz : 0 };
  if (sw && why === 'refused') sw.mode = 'wander'; // (it only turns away)
  else if (sw && why !== 'nothing') {
    sw.mode = 'flee';
    sw.t = 0;
  }
  s.phase = 'lost';
  s.t = 0;
  if (why === 'snapped' || why === 'tooHeavy') events.push('snapped');
  else if (why === 'spooled' || why === 'threw' || why === 'cut') events.push(why);
  else if (why === 'missed') events.push('missed');
  else if (why === 'spooked' || why === 'refused') events.push(why);
}

function moveSwimmers(s: Session, dt: number): void {
  for (const w of s.swimmers) {
    const px = w.x, py = w.y;
    w.t += dt;
    let effort = 0.3;
    let steered = false;
    if (w.mode === 'wander') {
      // It cruises toward a point that drifts about its home, turning no faster than a fish can; near the point it
      // glides, and now and then it darts. Chum nearby draws it in to circle the chum, up at the surface.
      const q = w.wander, c = s.chum;
      const fed = !!c && Math.hypot(w.home.x - c.x, w.home.y - c.y) < CHUM.reach;
      let tx = w.home.x + Math.sin(s.clock * q.f + q.p) * q.ax + Math.sin(s.clock * q.f * 2.3 + q.p * 3.1) * q.ax * 0.35;
      let ty = w.home.y + Math.cos(s.clock * q.f * 0.8 + q.p * 1.7) * q.ay + Math.cos(s.clock * q.f * 1.9 + q.p * 0.6) * q.ay * 0.35;
      if (fed && c) {
        const a = q.p + s.clock * q.f * 2.2, r = 5 + (q.ax % 3) * 3;
        tx = c.x + Math.cos(a) * r;
        ty = c.y + Math.sin(a) * r;
      }
      const dx = tx - w.x, dy = ty - w.y, d = Math.hypot(dx, dy);
      const dart = Math.sin(s.clock * 0.31 + q.p * 9.1) > 0.95;
      let v = w.cruise * (0.6 + 0.4 * Math.sin(s.clock * 0.7 + q.p * 5));
      if (d < 1.5) v *= 0.3;
      if (fed) v *= 1.6;
      if (dart) v = w.cruise * 3.2;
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
      const rest = fed ? 0.35 : w.deep + 0.1 * Math.sin(s.clock * 0.33 + q.p * 2);
      w.depth += (rest - w.depth) * Math.min(1, 0.6 * dt);
      w.alpha = Math.min(1, w.alpha + dt);
      effort = clamp(0.1 + 0.28 * (w.speed / w.cruise), 0.1, 1);
      steered = true;
    } else if (w.mode === 'approach') {
      const dx = s.land.x - w.x, dy = s.land.y - w.y, d = Math.hypot(dx, dy);
      const go = EAGER[s.eager].speed;
      if (d > (s.eager === 'no' ? 2.6 : 0.9)) {
        w.x += (dx / d) * go * dt;
        w.y += (dy / d) * go * dt;
      }
      w.depth += (0.35 - w.depth) * Math.min(1, 0.8 * dt);
      effort = 0.5;
    } else if (w.mode === 'flee') {
      const dx = w.x - s.land.x, dy = w.y - s.land.y, d = Math.hypot(dx, dy) || 1;
      w.x += (dx / d) * 15 * dt;
      w.y += ((dy / d) * 15 + 4) * dt;
      w.depth += 1.5 * dt;
      w.alpha = Math.max(0, w.alpha - 1.2 * dt);
      effort = 1;
      if (w.t > 1.6) w.mode = 'away';
    } else if (w.mode === 'away') {
      w.alpha = 0;
    } else if (w.mode === 'hooked' && s.fight) {
      const f = s.fight;
      // it swings from side to side on the line, wider when it runs
      const move = f.mood === 'run' ? f.move : f.mood === 'warn' ? f.next : 'rest', on = f.mood === 'run';
      let a = s.aim + f.side * (on ? 0.34 : 0.2) * Math.min(1, f.dist / 14), quick = 1.8;
      if (on && move === 'circle') { a = s.aim + f.side * 0.3 * Math.min(1, 9 / f.dist) * Math.cos(f.moveAge * 2.1); quick = 5; }
      else if (on && move === 'charge') a = s.aim + f.side * 0.08;
      else if (on && move === 'jump') { a = s.aim + f.side * 0.55 * Math.min(1, f.dist / 14); quick = 0.9; } // (across his view, so the leaps are seen from the side)
      else if (on && move === 'hug') a = Math.atan2(w.x, w.y);
      else if (move === 'dive' || (on && move === 'snag')) {
        // toward the nearest thing it can get round
        const c = coverNear(s, w);
        if (c) a = s.aim + clamp(Math.atan2(c.x, c.y) - s.aim, -0.5, 0.5);
        quick = 1.2;
      }
      const tx = Math.sin(a) * f.dist, ty = Math.cos(a) * f.dist;
      w.x += (tx - w.x) * Math.min(1, quick * dt);
      w.y += (ty - w.y) * Math.min(1, 6 * dt);
      // it comes up as it tires and as it nears you, and each of its moves has its own place in the water
      const want = move === 'jump' || move === 'gulp' ? 0.12
        : move === 'sound' || move === 'dive' || move === 'snag' || move === 'hug' ? 1.15
          : move === 'charge' || move === 'shake' || move === 'roll' ? 0.4
            : 0.25 + 0.9 * f.stamina * Math.min(1, f.dist / 15);
      w.depth += (want - w.depth) * Math.min(1, (move === 'jump' || move === 'gulp' ? 4 : 1.5) * dt);
      effort = on ? (move === 'hug' || move === 'snag' ? 0.25 : 1) : f.mood === 'warn' ? 0.7 : 0.25 + 0.3 * f.stamina;
    }
    w.effort += (effort - w.effort) * Math.min(1, 5 * dt);
    let want: number | null = null;
    if (steered) {
      /* it steers itself */
    } else if (w.mode === 'hooked' && s.fight) {
      // running: away from you; resting: side-on, the way it is heading
      const f = s.fight, out = Math.atan2(w.y, w.x);
      if (f.mood === 'run' && f.move === 'charge') want = out + Math.PI;
      else if (f.mood === 'run' && f.move === 'circle') want = Math.atan2(w.y - py, w.x - px);
      else if (f.mood === 'run' && (f.move === 'shake' || f.move === 'roll')) want = out + Math.sin(f.moveAge * (f.move === 'roll' ? 5 : 15)) * 0.7;
      else if (f.mood === 'run' && f.move === 'hug') want = null;
      else if (f.mood === 'run' && f.move === 'jump') want = f.side > 0 ? 0.3 : Math.PI - 0.3;
      else want = s.fight.mood === 'run' ? Math.atan2(1, Math.sin(s.aim) + s.fight.side * 0.5) : s.fight.side > 0 ? 0.2 : Math.PI - 0.2;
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

/** Advance the session by `dt` seconds. Returns what happened, for sounds and splashes. */
export function stepSession(s: Session, dt: number, input: Input, rng: Rng): GameEvent[] {
  const events: GameEvent[] = [];
  s.clock += dt;
  s.t += dt;
  moveSwimmers(s, dt);
  s.chumWait = Math.max(0, s.chumWait - dt);
  s.netWait = Math.max(0, s.netWait - dt);
  if (s.net) {
    const was = s.net.t;
    s.net.t += dt;
    if (was < NET.lands && s.net.t >= NET.lands) events.push('netLands');
    if (s.net.t >= NET.back) {
      bringInNet(s);
      events.push('netUp');
    }
    if (s.phase === 'aim') input = NO_INPUT; // (his hands are full)
  } else if (input.net && s.phase === 'aim' && s.netWait <= 0 && !isOpen(s.save)) {
    const a = clamp(s.aim, -0.6, 0.6); // (further round it would land on the sand, or behind the cabin)
    s.net = { t: 0, x: Math.sin(a) * NET.out, y: Math.cos(a) * NET.out, haul: netHaul(place(s.save.place).net, rng) };
    s.netWait = NET.wait;
    events.push('net');
    input = NO_INPUT;
  }
  if (s.chum && (s.chum.t -= dt) <= 0) s.chum = null;
  if (input.chum && s.phase === 'aim' && s.chumWait <= 0) {
    s.chum = { x: input.chum.x, y: input.chum.y, t: CHUM.lasts };
    s.chumWait = CHUM.wait;
    events.push('chum');
    // and it brings a couple more in from further off
    const more = newcomers(s, rng);
    for (const f of more) {
      const w = swimmerOf(s, f, { x: s.chum.x + (rng() * 2 - 1) * 5, y: s.chum.y + (rng() * 2 - 1) * 4 }, rng);
      const side = rng() < 0.5 ? -1 : 1;
      w.x = side * (30 + rng() * 12);
      w.y = s.chum.y + 14 + rng() * 14;
      w.alpha = 0;
      s.swimmers.push(w);
    }
  }

  if (s.phase === 'aim' || s.phase === 'charge') {
    if (input.aimTo !== null) s.aim = input.aimTo;
    s.aim = clamp(s.aim + input.aimTurn * 0.9 * dt, -CAST.maxAim, CAST.maxAim);
  }
  switch (s.phase) {
    case 'aim':
      if (input.cast) {
        s.aim = clamp(input.cast.aim, -CAST.maxAim, CAST.maxAim);
        s.power = clamp(input.cast.power, 0, 1);
        s.land = castLanding(s.power, s.aim);
        s.phase = 'fly';
        s.sent = s.save.hook;
        s.t = 0;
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
        s.land = castLanding(s.power, s.aim);
        s.phase = 'fly';
        s.sent = s.save.hook;
        s.t = 0;
        events.push('cast');
      }
      break;
    case 'fly':
      if (s.t >= flyTime(s.power)) {
        events.push('splash');
        const j = judgeBait(s, s.land.x, s.land.y);
        s.target = j.fish;
        s.t = 0;
        if (j.what === 'spooked') lose(s, 'spooked', events);
        else {
          if (j.fish) {
            s.eager = j.taste;
            s.dither = j.taste === 'takes' ? 0.4 + rng() * (EAGER.takes.dither - 0.4) : 0;
            j.fish.mode = 'approach';
            events.push('noticed');
          }
          s.phase = 'wait';
        }
      }
      break;
    case 'wait':
      if (s.target) {
        const d = Math.hypot(s.target.x - s.land.x, s.target.y - s.land.y);
        if (s.eager === 'no') {
          // it comes for a look, and leaves it
          if ((d < 2.9 && s.t > 1.4) || s.t > 4) {
            learn(s.save, s.target.fish.species, s.save.hook, 'no');
            lose(s, 'refused', events);
          }
        } else if (d < 1.1 && s.t > 0.8 && (s.dither -= dt) <= 0) {
          s.phase = 'bite';
          s.t = 0;
          learn(s.save, s.target.fish.species, s.save.hook, s.eager);
          events.push('bite');
        }
      } else if (s.t > 2.4) lose(s, 'nothing', events);
      break;
    case 'bite':
      if (input.press && s.target) {
        useBait(s.save);
        s.fight = newFight(s.target.fish.oz, s.save.rod, Math.hypot(s.land.x, s.land.y), rng, tripStrength(s, s.target.fish.oz), temperOf(s.target.fish.species, s.target.fish.classIndex));
        s.target.mode = 'hooked';
        s.phase = 'fight';
        s.t = 0;
        s.reel = 0;
        events.push('hooked');
      } else if (s.t > STRIKE_WINDOW) {
        lose(s, 'missed', events);
        useBait(s.save); // (it had it off the hook)
      }
      break;
    case 'fight': {
      const f = s.fight;
      if (!f || !s.target) break;
      if (input.reelTo !== null) s.reel = input.reelTo;
      s.reel = clamp(s.reel + input.reelTurn * 1.8 * dt, 0, 1);
      const was = f.mood, wasMove = f.move, wasAir = f.air;
      fightStep(f, dt, s.reel, rng, !!input.lean);
      if (f.mood === 'run' && was !== 'run') events.push('run');
      if (f.air && !wasAir) events.push('leap');
      if (f.move === 'snag' && wasMove !== 'snag') events.push('snag');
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
      } else if (f.result) lose(s, f.result, events);
      break;
    }
    case 'card':
    case 'lost':
      if (input.press && s.t > 0.7) {
        s.swimmers = s.swimmers.filter((w) => w.mode !== 'away' && w.mode !== 'flee');
        reset(s);
        // when the water is nearly empty, a new shoal moves in
        if (s.swimmers.length < 3) fill(s, rng);
      }
      break;
  }
  return events;
}

/** What the fish at this spot can get round nearest to a fish, or null in open water. */
export function coverNear(s: Session, at: { x: number; y: number }): Structure | null {
  let best: Structure | null = null, near = Infinity;
  for (const c of structureOf(s.save)) {
    const d = Math.hypot(c.x - at.x, c.y - at.y) - c.r;
    if (d < near) { near = d; best = c; }
  }
  return best;
}

const nameOf = (id: SpeciesId | null): string => (id ? rulesFor(id).name : 'fish');
/** A nudge toward what a fish eats, without giving the answer away. */
function hint(id: SpeciesId | null, oz: number): string {
  switch (id) {
    case 'bass': return 'It chases small, lively things.';
    case 'arowana': return 'It watches the surface for things that drop from the trees.';
    case 'tambaqui': return 'Those teeth are for cracking fruit and nuts.';
    case 'ray': case 'bonefish': return 'It feeds nose down, on things with shells.';
    case 'tarpon': return 'It likes a crab, or a live fish.';
    default: return oz < 20 ? 'It is young, and hunts small things, like minnows.' : 'It hunts other fish: the bigger it is, the bigger the live fish it wants.';
  }
}

/** The words for a lost fish. */
export function lostText(lost: Lost): [string, string] {
  switch (lost.why) {
    case 'spooked': return ['You scared it off', 'The float landed on top of the fish. Land it a little to one side.'];
    case 'nothing': return ['No fish noticed', 'Land the float closer to a fish.'];
    case 'refused': return ['It turned away', `The ${nameOf(lost.species)} had a look at your ${bait(lost.bait).name.toLowerCase()} and left it. ${hint(lost.species, lost.oz)}`];
    case 'missed': return ['Too slow', 'Strike as soon as the float goes under.'];
    case 'snapped': return ['The line snapped', 'Ease off when the fish runs, and reel big fish more gently.'];
    case 'threw': return ['It threw the hook', 'Give slack when it jumps, and never let the line hang loose when it shakes its head or swims at you.'];
    case 'cut': if (lost.species === 'shark') return ['The line was cut', 'It rolled itself up in the line and its rough skin wore it through. Reel only gently while it rolls.'];
      return ['The line was cut', 'It got round something down there. Reel hard while it dives; if it gets in, stop reeling and let it swim out.'];
    case 'spooled': return ['It took all your line', 'Keep a little pressure on while it runs, and reel when it rests.'];
    case 'tooHeavy': return ['Too heavy for this rod', lost.rodNeeded ? `That fish needs the ${rod(lost.rodNeeded).name.toLowerCase()}. It got away, so it still counts as never caught.` : 'It got away.'];
  }
}
