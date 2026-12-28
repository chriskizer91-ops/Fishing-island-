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
 * What a fish does when it is not resting is one of its moves (`temper.ts` says which fish does what). Each move has
 * its own right answer, the one an angler would give: ease off for a jump, hold hard against a dive for cover, give
 * slack to one that is snagged, reel fast at one that charges. Answered well, a move tires the fish; answered badly,
 * it costs strain, or works the hook loose, or wears the line.
 *
 * No drawing in here: the numbers can be tested on their own.
 */
import { OZ, type Rng } from './catch';
import { LOW_GEAR, canLand, rod, type RodId } from './tackle';
import { PLAIN, type JumpStyle, type Move, type Temper } from './temper';

export type FightResult = '' | 'landed' | 'snapped' | 'spooled' | 'tooHeavy' | 'threw' | 'cut';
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
  temper: Temper;
  /** What it is doing while its mood is 'run', the seconds it has been at it, and how long it means to be. */
  move: Move;
  /** What it is about to do (chosen while its mood is 'warn', so that it can be seen coming). */
  next: Move;
  moveAge: number;
  moveLen: number;
  /** How it jumps this time. */
  leap: JumpStyle;
  /** In a jump: whether it is out of the water now, and how many jumps are still to come. */
  air: boolean;
  jumps: number;
  /** It has seen him, close in, and is about to bolt. */
  shy: boolean;
  /** It has jumped in this fight. */
  jumped: boolean;
  /** How many moves it has made. */
  moves: number;
  /** How firmly the hook holds, and how sound the line is (1 = as new, 0 = gone). */
  hook: number;
  line: number;
  /** How near it is to its cover in a dive, to being worked free of it, or to being broken loose from the bottom (0..1). */
  gain: number;
  /** The player is giving it the right answer just now (for the words on the screen), and how many moves he has answered well in a row. */
  right: boolean;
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
export function newFight(oz: number, rodId: RodId, dist0: number, rng: Rng, strength: number = fightStrength(oz, rodId), temper: Temper = PLAIN): Fight {
  return {
    oz, rod: rodId, strength,
    dist: dist0, dist0, maxDist: dist0 + 20 + 10 * strength + rod(rodId).feel.spool, tough: toughness(oz) * temper.lasts, breath: 1, braced: false,
    tension: 0.15, stamina: 1,
    mood: 'rest', moodT: temper === PLAIN ? 1.4 + rng() * 1.5 : 0.9 + rng() * 0.5,
    side: rng() < 0.5 ? -1 : 1, sideT: 2,
    time: 0, landable: canLand(rodId, oz), result: '', bolted: 0,
    temper, move: 'run', next: 'run', moveAge: 0, moveLen: 0, leap: temper.leaps[0], air: false, jumps: 0, shy: false, jumped: false, moves: 0, hook: 1, line: 1, gain: 0, right: false,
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

/** One jump: seconds in the air, and from one to the next in a string of them. */
export const JUMP = { air: 0.95, every: 1.35 };
/** The reel must be slower than this for the line to be slack enough in a jump. */
export const BOW = 0.28;
/** Seconds a player has to answer a jump before a tight line costs him. */
export const REACT = 0.4;

const surge = (st: number): number => clamp((st - BOLT_STRENGTH) / (1 - BOLT_STRENGTH), 0, 1);

/** Seconds he can lean back for, and seconds to get his breath back. */
export const BRACE = { lasts: 2.6, rests: 6 };

/** A fish known for its leaps never comes in without one: if it has not jumped yet, that is what it does next. */
const mustJump = (f: Fight): boolean => !f.jumped && f.temper.moves.some((m) => m.move === 'jump' && m.often >= 2);

/** What it will do next: one of the moves of its kind, the likelier ones oftener, some only while it is fresh or only once it is tired. */
function choose(f: Fight, rng: Rng): Move {
  if (!f.landable || f.strength < 0.2) return 'run'; // (nothing to this rod: it can only tug)
  if (f.moves++ === 0) return f.temper.first;
  if (mustJump(f)) return 'jump';
  const able = f.temper.moves.filter((m) => f.stamina <= (m.below ?? 1) && f.stamina >= (m.above ?? 0) && (m.move !== 'charge' || f.dist > 16) && (m.move !== 'dive' || f.dist > 7));
  let sum = able.reduce((n, m) => n + m.often, 0) * rng();
  for (const m of able) if ((sum -= m.often) <= 0) return m.move;
  return 'run';
}

function begin(f: Fight, move: Move, rng: Rng, jolt: number): void {
  const st = f.strength;
  f.mood = 'run';
  f.move = move;
  f.moveAge = 0;
  f.gain = 0;
  f.air = false;
  f.leap = f.temper.leaps[Math.floor(rng() * f.temper.leaps.length)];
  const run = (0.7 + 1.3 * st) * (0.4 + 0.6 * f.stamina) * (0.9 + 0.1 * f.tough) * f.temper.runs;
  if (move === 'jump') {
    f.jumped = true;
    // (a fresh fish strings them together)
    f.jumps = Math.max(1, Math.round(f.temper.jumps * (0.35 + 0.65 * f.stamina) * (0.7 + 0.6 * rng())));
    f.moveLen = f.jumps * JUMP.every;
  } else f.moveLen = move === 'run' ? run : move === 'sound' ? run * 1.3 : move === 'shake' ? 1.6 + 1.1 * rng() : move === 'charge' ? 1.8 + 0.8 * rng() : move === 'dive' ? 2.3 + 0.7 * rng() : move === 'circle' ? 4.5 + 2 * rng() : move === 'gulp' ? 1.5 : move === 'roll' ? 2 + 0.8 * rng() : 10;
  f.moodT = f.moveLen;
  if (move === 'run' || move === 'sound' || move === 'dive') f.tension += jolt;
  if (rng() < 0.6) f.side = -f.side;
  f.sideT = f.moodT + 1;
}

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
  // (a jolt of strain when it lunges, the harder the stronger the fish; none from a fish that is nothing to this rod:
  // the very first Baby cannot break the line however it is played)
  const jolt = f.landable ? SURGE * surge(st) * (0.4 + 0.6 * f.stamina) * feel.jolt : 0;
  f.moodT -= dt;
  if (tired && f.landable) { f.mood = 'rest'; f.air = false; }
  else if (f.moodT <= 0) {
    if (f.mood === 'rest') {
      f.mood = 'warn';
      f.next = choose(f, rng);
      f.moodT = 0.55;
    } else if (f.mood === 'warn') {
      begin(f, f.next, rng, jolt);
      if (f.shy) {
        if (f.move === 'run' || f.move === 'sound') f.moodT = f.moveLen = 0.9 + 1.5 * st;
        f.bolted = dt;
        f.shy = false;
      }
    }
    else {
      f.mood = 'rest';
      f.air = false;
      f.moodT = (1.8 + rng() * 2.2) * (1.6 - 0.5 * st) * (1 + (1 - f.stamina) * 0.9);
    }
  }
  // A fish with fight left in it will not be led to the bank: close in, it sees you and bolts. It has to be tired first.
  if (f.bolted > 0) f.bolted += dt;
  // (a fish that is nothing to this rod has no say in it: anyone can lead the very first Baby in)
  if (f.landable && st > BOLT_STRENGTH && f.mood !== 'run' && !f.shy && f.stamina > BOLT_ABOVE && f.dist < BOLT_WITHIN + 5 * st) {
    // (it starts, and then it goes: the player has a moment to let up)
    f.shy = true;
    f.mood = 'warn';
    f.next = mustJump(f) ? 'jump' : f.temper.close;
    f.moodT = 0.3;
  }
  f.sideT -= dt;
  if (f.sideT <= 0) {
    f.side = -f.side;
    f.sideT = 2.2 + rng() * 2.6;
  }
  const reelSpeed = ((6 - 2.8 * st) * feel.haul) / (1 + 0.13 * (f.tough - 1)); // metres of line a second at full speed
  if (f.temper.swerves && f.mood === 'run' && f.sideT > 0.9) f.sideT = 0.9;
  f.right = false;
  if (f.mood === 'run') doMove(f, dt, v, reelSpeed);
  else {
    // reeling faster brings it in sooner and tires it sooner, but leaves less room when it next runs
    // low gear: a slow wind that pulls harder, for less strain
    const low = feel.lowGear && v > 0.03 && v <= LOW_GEAR;
    f.dist -= reelSpeed * v * (tired ? 1.2 : 1) * (low ? 1.25 : 1) * dt;
    if (low) f.stamina -= (dt * 0.3) / ((3 + 20 * st) * f.tough);
    const target = v < 0.03 ? 0.04 : 0.06 + (0.2 + 0.45 * st) * Math.pow(v, 1.2) * (low ? 0.75 : 1);
    f.tension += (target - f.tension) * Math.min(1, 2.5 * dt);
  }
  f.stamina = clamp(f.stamina - (dt * f.tension) / ((3 + 20 * st) * f.tough), 0, 1);
  f.hook = clamp(f.hook, 0, 1);
  f.line = clamp(f.line, 0, 1);
  if (f.tension >= 1) f.result = f.landable ? 'snapped' : 'tooHeavy';
  else if (f.hook <= 0) f.result = 'threw';
  else if (f.line <= 0) f.result = 'cut';
  else if (f.dist <= LANDED_AT && f.landable) f.result = 'landed';
  else if (f.dist >= f.maxDist) f.result = f.landable ? 'spooled' : 'tooHeavy';
  f.dist = Math.max(f.dist, LANDED_AT);
}

/** What its move does this moment, against what the player is doing. */
function doMove(f: Fight, dt: number, v: number, reelSpeed: number): void {
  const st = f.strength, feel = rod(f.rod).feel;
  const runSpeed = (1.5 + 3 * st) * f.temper.speed;
  /** How hard a wrong answer costs: a fish that is nothing to this rod can shake nothing loose. */
  const bite = clamp((st - 0.2) / 0.4, 0, 1);
  /** What a move well answered takes out of it. */
  const tire = (k: number): void => { f.stamina -= (dt * k) / ((2 + 9 * st) * f.tough); };
  const toward = (target: number, rate: number): void => { f.tension += (target - f.tension) * Math.min(1, rate * dt); };
  /** Holding a running fish: the strain builds with how hard he holds, and falls when he lets it go. */
  const build = (k: number, give = 0.9): void => {
    f.tension = Math.max(0.18, f.tension + ((0.3 + 0.95 * st) * k * feel.drag * v * (f.braced ? 0.45 : 1) - give * Math.max(0, 1 - v / 0.55)) * dt);
  };
  f.moveAge += dt;
  // (close in, whatever else it does it also gets away from him)
  if (f.bolted > 0 && f.bolted <= f.moveLen + dt && f.move !== 'run' && f.move !== 'sound' && f.move !== 'snag') f.dist += (1.2 + 1.6 * st) * dt;
  if (!f.landable) {
    // more fish than the rod can hold: it just goes, and the line parts
    f.dist += runSpeed * 2 * dt;
    f.tension += 1.6 * dt;
    return;
  }
  switch (f.move) {
    case 'run':
    case 'sound': {
      // it takes line; the harder you reel against it, the less it takes and the faster the strain builds
      // (leaning back in the harness holds it: it gets half the line, wears itself out on him, and the strain builds slowly)
      const down = f.move === 'sound';
      tire(f.braced ? 1.3 : 1);
      f.dist += runSpeed * (down ? 0.75 : 1) * (1 - 0.75 * v) * (f.braced ? 0.4 : 1) * dt;
      build(down ? 1.12 : 1);
      f.right = v < 0.4 || f.braced;
      break;
    }
    case 'jump': {
      f.air = f.moveAge % JUMP.every < JUMP.air && f.moveAge < f.jumps * JUMP.every - (JUMP.every - JUMP.air) + 1e-6;
      f.dist += (f.air ? 0.6 : 0.5 * runSpeed * (1 - 0.75 * v)) * dt;
      const pull = f.braced ? 1 : v;
      if (f.air && pull > BOW && f.moveAge > REACT) {
        // on a tight line its whole weight falls on the hook
        f.tension += (0.35 + 0.75 * st) * (pull - BOW) * 1.5 * dt;
        f.hook -= bite * f.temper.throws * (pull - BOW) * 0.85 * dt;
      } else {
        // bowed to: nothing for it to throw its weight against, and a jump costs it dear
        toward(0.14, 5);
        if (f.air) tire(2.1);
        f.right = pull <= BOW;
      }
      break;
    }
    case 'shake': {
      // it wrenches its head from side to side: the strain comes in thumps. Slack lets the hook fall out; hard reeling adds to the thumps
      const thump = Math.sin(f.moveAge * 15) * (0.14 + 0.2 * st);
      toward(0.3 + 0.1 * st + 0.62 * v * (f.braced ? 0.6 : 1) + thump, 9);
      f.dist += 0.4 * (1 - v) * dt;
      f.right = v >= 0.1 && v <= 0.55;
      if (v < 0.1) f.hook -= bite * f.temper.throws * 0.3 * dt;
      tire(f.right ? 1.5 : 0.6);
      break;
    }
    case 'charge': {
      // straight at him, faster than a slow reel can follow: a slack line drops the hook
      f.dist -= (4.5 + 3 * st) * dt;
      const slack = Math.max(0, 0.72 - v);
      toward(slack > 0 ? 0.02 : 0.32, 6);
      f.hook -= bite * f.temper.throws * slack * 0.5 * dt;
      f.right = slack === 0;
      if (f.right) tire(1.6);
      if (f.dist < 9) f.moodT = 0;
      break;
    }
    case 'dive': {
      // for the rocks, the roots or the weed: here he must hold it, and hold it hard, or lose it in there
      const held = v * (f.braced ? 1.6 : 1);
      f.gain = clamp(f.gain + (dt / (2.3 - 0.8 * st)) * (1 - held * 1.5), 0, 1);
      f.dist += runSpeed * 0.45 * (1 - 0.9 * Math.min(1, held)) * dt;
      // (held hard it strains the line almost to breaking, but a sound line takes it)
      toward(0.2 + (0.36 + 0.24 * st) * v * (0.7 + 0.3 * feel.drag), 2.5);
      f.right = held >= 0.62;
      tire(f.right ? 1.8 : 0.5);
      if (f.gain >= 1) {
        f.move = 'snag';
        f.moveAge = 0;
        f.gain = 0;
        f.moodT = f.moveLen = 60;
      }
      break;
    }
    case 'snag': {
      // round a rock: pulling only saws the line through. Given slack, it thinks itself safe and swims out
      if (v > 0.08) {
        f.line -= bite * v * 0.3 * dt;
        toward(0.45 + 0.45 * v, 4);
        f.gain = Math.max(0, f.gain - 0.3 * dt);
      } else {
        toward(0.03, 5);
        f.gain += dt / 2.6;
        f.right = true;
      }
      if (f.gain >= 1) f.moodT = 0;
      break;
    }
    case 'hug': {
      // flat on the bottom like a stone: a tug does nothing and a hard pull breaks the line; a long steady one lifts it
      toward(0.1 + (0.72 + 0.35 * st) * v * (f.braced ? 0.85 : 1), 3);
      f.right = f.tension > 0.42 && f.tension < 0.86;
      f.gain = clamp(f.gain + (f.right ? dt / 2.8 : -dt / 5), 0, 1);
      tire(f.right ? 1.1 : 0.2);
      if (f.gain >= 1) f.moodT = 0;
      break;
    }
    case 'circle': {
      // round and round, broadside on: line is only won while it swings toward him
      const swing = Math.sin(f.moveAge * 2.1);
      f.dist += (swing < 0 ? 0.9 * (1 - 0.6 * v) : -reelSpeed * v * 1.15 * swing) * dt;
      toward(0.12 + (0.28 + 0.4 * st) * v - 0.12 * swing, 3);
      f.right = v > 0.35 && swing > -0.2;
      tire(v > 0.35 ? 1.2 : 0.5);
      break;
    }
    case 'roll': {
      // round and round in the line: a hard pull drags its rough skin along it, and a slack one tangles it worse
      toward(0.2 + (0.3 + 0.35 * st) * v, 4);
      f.dist += 0.4 * (1 - v) * dt;
      f.right = v >= 0.08 && v <= 0.45;
      if (v > 0.45) f.line -= bite * (v - 0.45) * 0.42 * dt;
      tire(f.right ? 1.4 : 0.6);
      break;
    }
    case 'gulp': {
      // it has to come up for air: for that moment it can be hurried
      toward(0.1 + 0.5 * v, 4);
      f.dist -= reelSpeed * v * 1.3 * dt;
      f.right = v > 0.5;
      tire(f.right ? 2.6 : -0.6);
      break;
    }
  }
}

/** Where a good angler would have the reel just now (for the scripted players that check the game). */
export function bestReel(f: Fight): number {
  if (f.mood === 'warn') return 0.3;
  if (f.mood === 'rest') return f.tension > 0.65 ? 0.3 : 0.75;
  switch (f.move) {
    case 'jump': return 0.05;
    case 'shake': return 0.3;
    case 'charge': return 1;
    case 'dive': return 0.95;
    case 'snag': return 0;
    case 'hug': return f.tension > 0.7 ? 0.35 : 0.6;
    case 'circle': return 0.6;
    case 'gulp': return 0.9;
    case 'roll': return 0.25;
    default: return 0.15;
  }
}
