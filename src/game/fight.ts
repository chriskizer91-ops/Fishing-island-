/**
 * The fight (the owner's choice, 2026-12-09: "hold and ease" with a slider).
 * A slider sets how hard you reel. The strain on the line is your pressure
 * against the fish's pull: against a resting fish you can lean hard and gain
 * line, but when it runs the same pressure would break you, so you ease off.
 * Not all the way: a fish given its head takes line as fast as it can swim
 * and tires only slowly, and one that takes all your line is gone. The skill
 * is holding as much strain as the line will stand: that is what tires it.
 *
 * Rebuilt 2026-12-10 after the owner said the difficulty needed work. Before,
 * every fight was won by easing off and lost by not, and the biggest fish in
 * the game came in within half a minute. Now small fish are quick and
 * forgiving, and big ones are long: several runs, line lost and won back.
 *
 * The rod decides the heaviest fish you can land (docs/GAME-RULES.md): a fish
 * at or over the rod's limit bites and fights like any other until its first
 * run, which breaks the line whatever you do.
 *
 * No drawing in here: the numbers can be tested on their own.
 */
import { OZ, type Rng } from './catch';
import { canLand, rod, type RodId } from './tackle';

export type FightResult = '' | 'landed' | 'snapped' | 'spooled' | 'tooHeavy';
export type Mood = 'rest' | 'warn' | 'run';

/**
 * How a kind of fish fights (all 1 = the plain fight): `run` how long and fast its runs are, `often` how soon it runs
 * again, `dog` how hard it is to move when it is not running (a fish that bores for the bottom).
 */
export interface Style { run: number; often: number; dog: number }
export const PLAIN: Style = { run: 1, often: 1, dog: 1 };

export interface Fight {
  oz: number;
  rod: RodId;
  /** How hard this fish is on this rod, 0 (nothing) to 1 (all the rod can take). */
  strength: number;
  /** How long a fight it is next to others of its strength: more on heavier tackle, where the fish are bigger. */
  heft: number;
  style: Style;
  /** Line out (m): 0 is at your feet. */
  dist: number;
  dist0: number;
  /** All the line there is: the fish wins if it gets this much out. */
  maxDist: number;
  /** Strain on the line: 0 slack, 1 all it can take. */
  tension: number;
  /** Seconds the line has been at breaking strain: it parts after `GRACE` of them. */
  over: number;
  /** How hard the fish is pulling now (for the picture and the sound): about 0.2 resting, 1 a strong fish running. */
  pull: number;
  /** 1 fresh, 0 beaten. */
  stamina: number;
  /** Resting, about to run (a moment's warning), or running. */
  mood: Mood;
  moodT: number;
  /** Seconds since it last lunged (a run starts with a lunge, and a strong fish surges again in the middle of one), and how hard that lunge was. */
  kick: number;
  kickSize: number;
  /** Which way it is heading: -1 left, 1 right. */
  side: number;
  sideT: number;
  /** Seconds since the strike. */
  time: number;
  /** Seconds since it last saw the angler and bolted (for the words on screen); 0 = it has not. */
  bolted: number;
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

/**
 * How long the fights are on each rod, for fish of the same strength: the heavier the tackle, the bigger the fish and
 * the longer the battle. The hardest fish of the light rod is the best part of a minute; of the fighting chair, two.
 */
const HEFT: Record<RodId, number> = { cane: 0.45, light: 0.6, boat: 0.8, biggame: 1, chair: 1.3 };

/** The fish is hooked `dist0` metres out. */
export function newFight(oz: number, rodId: RodId, dist0: number, rng: Rng, strength: number = fightStrength(oz, rodId), style: Style = PLAIN, heft: number = HEFT[rodId]): Fight {
  return {
    oz, rod: rodId, strength, heft, style,
    dist: dist0, dist0, maxDist: Math.min(150, dist0 + 26 + 50 * strength * Math.sqrt(heft)),
    tension: 0.15, over: 0, pull: 0.2, stamina: 1,
    mood: 'rest', moodT: 1.4 + rng() * 1.5, kick: 9, kickSize: 0,
    side: rng() < 0.5 ? -1 : 1, sideT: 2,
    time: 0, landable: canLand(rodId, oz), result: '', bolted: 0,
  };
}

/** A fish with more than this much of its strength left bolts when it comes within `BOLT_WITHIN` metres (more for a strong fish). */
export const BOLT_ABOVE = 0.3;
export const BOLT_WITHIN = 4;
export const BOLT_STRENGTH = 0.33;
/** How much harder than its steady run a strong, fresh fish pulls in the first moment of one: the lunge. */
export const SURGE = 0.45;
/** A fish this close is on the bank or in the boat (m). */
export const LANDED_AT = 1.5;
/** Seconds the line stands at breaking strain before it parts: the bar is hard over and there is just time to ease off. */
export const GRACE = 0.4;

const surge = (st: number): number => clamp((st - BOLT_STRENGTH) / (1 - BOLT_STRENGTH), 0, 1);

/** How hard a fish of this strength and freshness pulls when it runs (before the lunge). */
function runPull(st: number, stamina: number): number {
  return (0.35 + 1.15 * Math.pow(st, 1.3)) * (0.5 + 0.5 * stamina);
}
/** The strain the line settles at, for a pressure on the reel and a pull from the fish. */
export function strainFor(reel: number, pull: number): number {
  return 0.05 + reel * (0.3 + 0.85 * pull);
}

/** One step of the fight. `reel` is the slider: 0 stopped, 1 as hard as you can. */
export function fightStep(f: Fight, dt: number, reel: number, rng: Rng): void {
  if (f.result) return;
  const st = f.strength, sty = f.style;
  const v = clamp(reel, 0, 1);
  f.time += dt;
  const tired = f.stamina <= 0.05;
  const startRun = (seconds: number, lunge: number): void => {
    f.mood = 'run';
    f.moodT = seconds;
    f.kick = 0;
    f.kickSize = lunge;
    // (a jolt on the line at once, the harder the stronger and fresher the fish: none from one that is nothing to this rod)
    if (f.landable) f.tension += 0.5 * lunge * SURGE * surge(st) * (0.4 + 0.6 * f.stamina) * v;
    if (rng() < 0.6) f.side = -f.side;
    f.sideT = seconds + 1;
  };
  f.moodT -= dt;
  if (tired && f.landable) f.mood = 'rest';
  else if (f.moodT <= 0) {
    if (f.mood === 'rest') {
      f.mood = 'warn';
      f.moodT = 0.5;
    } else if (f.mood === 'warn') {
      // a run: longer for a stronger and a fresher fish, and never twice the same
      startRun((1.1 + 3.6 * st) * (0.45 + 0.55 * f.stamina) * (0.7 + 0.6 * rng()) * Math.sqrt(sty.run), 1);
    } else {
      f.mood = 'rest';
      f.moodT = ((1.9 + rng() * 2.4) * (1.5 - 0.55 * st) * (1 + (1 - f.stamina) * 0.9)) / sty.often;
    }
  }
  // A fish with fight left in it will not be led to the bank: close in, it sees you and bolts. It has to be tired first.
  if (f.bolted > 0) f.bolted += dt;
  // (a fish that is nothing to this rod has no say in it: anyone can lead the very first Baby in)
  if (f.landable && st > BOLT_STRENGTH && f.mood !== 'run' && f.stamina > BOLT_ABOVE && f.dist < BOLT_WITHIN + 5 * st) {
    startRun((0.9 + 1.5 * st) * Math.sqrt(sty.run), 0.5);
    f.bolted = dt;
  }
  f.sideT -= dt;
  if (f.sideT <= 0) {
    f.side = -f.side;
    f.sideT = 2.2 + rng() * 2.6;
  }
  f.kick += dt;
  if (f.mood === 'run') {
    if (!f.landable) {
      // more fish than the rod can hold: it just goes, and the line parts
      f.pull = 1.6;
      f.dist += (1.5 + 3 * st) * 2 * dt;
      f.tension += 1.6 * dt;
    } else {
      // a strong fish surges again in the middle of a run, without warning: the bar has to be watched
      if (f.kick > 0.9 && f.moodT > 0.5 && rng() < 0.55 * surge(st) * dt) {
        f.kick = 0;
        f.kickSize = 0.55 + 0.35 * rng();
      }
      // the lunge dies away in half a second
      const lunge = 1 + SURGE * surge(st) * (0.4 + 0.6 * f.stamina) * f.kickSize * Math.exp(-f.kick / 0.45);
      f.pull = runPull(st, f.stamina) * lunge;
      // it takes line as fast as it can swim; pressure holds some of it back
      const speed = (2.2 + 6.3 * Math.pow(st, 1.5)) * (0.5 + 0.5 * f.stamina) * Math.sqrt(sty.run);
      f.dist += speed * (1 - 0.72 * v) * dt;
    }
  } else {
    // not running: it hangs back against you and shakes its head, a little harder just before it goes
    f.pull = (0.16 + 0.22 * st * f.stamina * sty.dog) * (f.mood === 'warn' ? 1.25 : 1);
    // reeling brings it in: slowly against a strong fresh fish, easily once it is beaten
    const give = 1 - 0.55 * st * f.stamina * Math.min(1.6, sty.dog);
    f.dist -= (5.6 - 2.2 * st) * v * Math.max(0.25, give) * (tired ? 1.15 : 1) * dt;
  }
  if (f.landable || f.mood !== 'run') {
    const want = strainFor(v, f.pull);
    f.tension += (want - f.tension) * Math.min(1, (want > f.tension ? 2.6 : 4.5) * dt);
  }
  // Strain is what tires it, most of all strain held while it runs. (A bigger fight, on heavier tackle, has more to tire.)
  const work = (f.tension + (f.mood === 'run' ? 0.2 : 0)) * (f.mood === 'run' ? 1.7 : 0.75);
  f.stamina = clamp(f.stamina - (dt * work) / ((4 + 46 * Math.pow(st, 1.6)) * f.heft), 0, 1);
  // The line stands a moment at breaking strain, the bar hard over, before it parts.
  if (f.tension >= 1) {
    f.tension = Math.min(f.tension, 1.12);
    f.over += dt * (f.landable ? 1 : 3);
  } else f.over = Math.max(0, f.over - 0.5 * dt);
  if (f.over >= GRACE) f.result = f.landable ? 'snapped' : 'tooHeavy';
  else if (f.dist <= LANDED_AT && f.landable) f.result = 'landed';
  else if (f.dist >= f.maxDist) f.result = f.landable ? 'spooled' : 'tooHeavy';
  f.dist = Math.max(f.dist, LANDED_AT);
}
