/**
 * The fight (the owner's choice, 2026-12-09: "hold and ease" with a slider).
 * A slider sets how fast you reel. Reeling faster brings a resting fish in
 * sooner and tires it sooner, but the line carries more strain, so there is
 * less room when the fish next runs. When it runs you ease off: all the way
 * off it takes line freely, a little pressure holds some back, too much and
 * the strain climbs until the line breaks.
 *
 * The rod decides the heaviest fish you can land (docs/GAME-RULES.md): a fish
 * at or over the rod's limit bites and fights like any other until its first
 * run, which breaks the line whatever you do.
 *
 * No drawing in here: the numbers can be tested on their own.
 */
import { OZ, type Rng } from './catch';
import { LOW_GEAR, canLand, rod, type RodId } from './tackle';

export type FightResult = '' | 'landed' | 'snapped' | 'spooled' | 'tooHeavy';
export type Mood = 'rest' | 'warn' | 'run';

export interface Fight {
  oz: number;
  rod: RodId;
  /** How hard this fish is on this rod, 0 (nothing) to 1 (all the rod can take). */
  strength: number;
  /** Line out (m): 0 is at your feet. */
  dist: number;
  dist0: number;
  /** The fish wins if it gets this much line out. */
  maxDist: number;
  /** Strain on the line: 0 slack, 1 it breaks. */
  tension: number;
  /** 1 fresh, 0 beaten. */
  stamina: number;
  /** Resting, about to run (a moment's warning), or running. */
  mood: Mood;
  moodT: number;
  /** Which way it is heading: -1 left, 1 right. */
  side: number;
  sideT: number;
  /** Seconds since the strike. */
  time: number;
  /** Seconds since it last saw the angler and bolted (for the words on screen); 0 = it has not. */
  bolted: number;
  /** How long it lasts: 1 for a few pounds, about 5 for a thousand. */
  tough: number;
  /** With a harness: the breath he has left for leaning back (0..1), and whether he is doing it now. */
  breath: number;
  braced: boolean;
  /** False when the fish is too heavy for the rod. */
  landable: boolean;
  result: FightResult;
}

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/**
 * How hard a fish of this weight fights on this rod. Mostly how near it is to
 * the rod's limit (a 14 oz fish is a battle on the cane pole and nothing on
 * the boat rod), and a little its sheer size, so giants are always work.
 */
export function fightStrength(oz: number, rodId: RodId): number {
  const limit = Math.min(rod(rodId).underOz, 2000 * OZ);
  const near = Math.sqrt(clamp(oz / limit, 0, 1));
  const size = clamp((Math.log10(oz / OZ) + 1) / 4.2, 0, 1);
  return clamp(0.75 * near + 0.25 * size, 0.05, 1);
}

/** How much longer a heavy fish lasts than a small one: a giant is a long fight, not only a hard one. */
export function toughness(oz: number): number {
  return 1 + 1.5 * Math.pow(Math.max(0, Math.log10(oz / OZ / 3)), 1.05);
}

/** The fish is hooked `dist0` metres out. */
export function newFight(oz: number, rodId: RodId, dist0: number, rng: Rng, strength: number = fightStrength(oz, rodId)): Fight {
  return {
    oz, rod: rodId, strength,
    dist: dist0, dist0, maxDist: dist0 + 20 + 10 * strength + rod(rodId).feel.spool, tough: toughness(oz), breath: 1, braced: false,
    tension: 0.15, stamina: 1,
    mood: 'rest', moodT: 1.4 + rng() * 1.5,
    side: rng() < 0.5 ? -1 : 1, sideT: 2,
    time: 0, landable: canLand(rodId, oz), result: '', bolted: 0,
  };
}

/** A fish with more than this much of its strength left bolts when it comes within `BOLT_WITHIN` metres (more for a strong fish). */
export const BOLT_ABOVE = 0.3;
export const BOLT_WITHIN = 4;
export const BOLT_STRENGTH = 0.33;
/** The jolt of strain at the start of a run, for the strongest fish at full strength. */
export const SURGE = 0.3;
/** A fish this close is on the bank or in the boat (m). */
export const LANDED_AT = 1.5;

const surge = (st: number): number => clamp((st - BOLT_STRENGTH) / (1 - BOLT_STRENGTH), 0, 1);

/** Seconds he can lean back for, and seconds to get his breath back. */
export const BRACE = { lasts: 2.6, rests: 6 };

/** One step of the fight. `reel` is the slider: 0 stopped, 1 as fast as you can. `lean` = he means to lean back in the harness. */
export function fightStep(f: Fight, dt: number, reel: number, rng: Rng, lean = false): void {
  if (f.result) return;
  const st = f.strength, feel = rod(f.rod).feel;
  // leaning back takes breath; out of breath, he has to let up until he has some again
  f.braced = feel.harness && lean && f.breath > (f.braced ? 0 : 0.25);
  f.breath = clamp(f.breath + (f.braced ? -dt / BRACE.lasts : dt / BRACE.rests), 0, 1);
  const v = clamp(reel, 0, 1);
  f.time += dt;
  const tired = f.stamina <= 0.05;
  f.moodT -= dt;
  if (tired && f.landable) f.mood = 'rest';
  else if (f.moodT <= 0) {
    if (f.mood === 'rest') {
      f.mood = 'warn';
      f.moodT = 0.5;
    } else if (f.mood === 'warn') {
      f.mood = 'run';
      f.moodT = (0.7 + 1.3 * st) * (0.4 + 0.6 * f.stamina) * (0.9 + 0.1 * f.tough);
      // a run starts with a lunge: a jolt of strain, the harder the stronger the fish (ease off when it is about to run)
      // (none from a fish that is nothing to this rod: the very first Baby cannot break the line however it is played)
      if (f.landable) f.tension += SURGE * surge(st) * (0.4 + 0.6 * f.stamina) * feel.jolt;
      if (rng() < 0.6) f.side = -f.side;
      f.sideT = f.moodT + 1;
    } else {
      f.mood = 'rest';
      f.moodT = (1.8 + rng() * 2.2) * (1.6 - 0.5 * st) * (1 + (1 - f.stamina) * 0.9);
    }
  }
  // A fish with fight left in it will not be led to the bank: close in, it sees you and bolts. It has to be tired first.
  if (f.bolted > 0) f.bolted += dt;
  // (a fish that is nothing to this rod has no say in it: anyone can lead the very first Baby in)
  if (f.landable && st > BOLT_STRENGTH && f.mood !== 'run' && f.stamina > BOLT_ABOVE && f.dist < BOLT_WITHIN + 5 * st) {
    f.mood = 'run';
    f.moodT = 0.9 + 1.5 * st;
    f.bolted = dt;
    f.tension += 0.5 * SURGE * surge(st) * feel.jolt;
    if (rng() < 0.6) f.side = -f.side;
    f.sideT = f.moodT + 1;
  }
  f.sideT -= dt;
  if (f.sideT <= 0) {
    f.side = -f.side;
    f.sideT = 2.2 + rng() * 2.6;
  }
  const reelSpeed = ((6 - 2.8 * st) * feel.haul) / (1 + 0.13 * (f.tough - 1)); // metres of line a second at full speed
  const runSpeed = 1.5 + 3 * st;
  if (f.mood === 'run') {
    if (!f.landable) {
      // more fish than the rod can hold: it just goes, and the line parts
      f.dist += runSpeed * 2 * dt;
      f.tension += 1.6 * dt;
    } else {
      // a running fish takes line; the harder you reel against it, the less it takes and the faster the strain builds
      // (leaning back in the harness holds it: it gets half the line, wears itself out on him, and the strain builds slowly)
      f.stamina -= (dt * (f.braced ? 1.3 : 1)) / ((2 + 9 * st) * f.tough);
      f.dist += runSpeed * (1 - 0.75 * v) * (f.braced ? 0.4 : 1) * dt;
      f.tension = Math.max(0.18, f.tension + ((0.3 + 0.95 * st) * feel.drag * v * (f.braced ? 0.45 : 1) - 0.9 * Math.max(0, 1 - v / 0.55)) * dt);
    }
  } else {
    // reeling faster brings it in sooner and tires it sooner, but leaves less room when it next runs
    // low gear: a slow wind that pulls harder, for less strain
    const low = feel.lowGear && v > 0.03 && v <= LOW_GEAR;
    f.dist -= reelSpeed * v * (tired ? 1.2 : 1) * (low ? 1.25 : 1) * dt;
    if (low) f.stamina -= (dt * 0.3) / ((3 + 20 * st) * f.tough);
    const target = v < 0.03 ? 0.04 : 0.06 + (0.2 + 0.45 * st) * Math.pow(v, 1.2) * (low ? 0.75 : 1);
    f.tension += (target - f.tension) * Math.min(1, 2.5 * dt);
  }
  f.stamina = clamp(f.stamina - (dt * f.tension) / ((3 + 20 * st) * f.tough), 0, 1);
  if (f.tension >= 1) f.result = f.landable ? 'snapped' : 'tooHeavy';
  else if (f.dist <= LANDED_AT && f.landable) f.result = 'landed';
  else if (f.dist >= f.maxDist) f.result = f.landable ? 'spooled' : 'tooHeavy';
  f.dist = Math.max(f.dist, LANDED_AT);
}
