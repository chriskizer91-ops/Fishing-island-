// Casting, the fight and money, checked.
import { describe, expect, it } from 'vitest';
import { OZ, ROSTER, type Rng } from '../src/game/catch';
import { CAST, castDistance, castLanding, judgeCast } from '../src/game/cast';
import { bestReel, fightStep, fightStrength, newFight, type Fight, type FightResult } from '../src/game/fight';
import { TEMPERS, temperOf, type Move } from '../src/game/temper';
import { ROD_PRICE, fishValue, nextRod } from '../src/game/money';
import { RODS, type RodId } from '../src/game/tackle';

const lb = (p: number): number => p * OZ;
function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Bot = 'careful' | 'flatOut' | 'timid';
/** careful: reels briskly, eases off a fifth of a second after the fish tenses or runs. flatOut: never eases. timid: always gentle. */
function play(oz: number, rodId: RodId, bot: Bot, seed: number, dist0 = 35): { result: FightResult; time: number } {
  const rng = seeded(seed);
  const f = newFight(oz, rodId, dist0, rng);
  const dt = 1 / 60;
  let seen = false, react = 0, v = 0, n = 0;
  const cruise = 0.95 - 0.3 * f.strength;
  while (!f.result && n++ < 60 * 600) {
    const danger = f.mood !== 'rest';
    if (danger !== seen) {
      react += dt;
      if (react > 0.2) { seen = danger; react = 0; }
    } else react = 0;
    const want = bot === 'flatOut' ? 1 : bot === 'timid' ? 0.4 : seen ? 0.2 : cruise;
    v += Math.max(-4 * dt, Math.min(4 * dt, want - v)); // a hand takes a moment to move the slider
    fightStep(f, dt, v, rng);
  }
  return { result: f.result, time: f.time };
}
function tally(oz: number, rodId: RodId, bot: Bot, n = 30): { landed: number; avg: number; results: Set<FightResult> } {
  let landed = 0, total = 0;
  const results = new Set<FightResult>();
  for (let seed = 1; seed <= n; seed++) {
    const r = play(oz, rodId, bot, seed);
    results.add(r.result);
    if (r.result === 'landed') { landed++; total += r.time; }
  }
  return { landed, avg: landed ? total / landed : 0, results };
}

describe('casting', () => {
  it('reaches from 8 m to 58 m', () => {
    expect(castDistance(0)).toBe(CAST.near);
    expect(castDistance(1)).toBe(CAST.far);
    expect(castDistance(7)).toBe(CAST.far);
    const l = castLanding(0.5, 0);
    expect(l.x).toBeCloseTo(0, 6);
    expect(l.y).toBeCloseTo(33, 6);
    expect(castLanding(1, Math.PI / 2).x).toBeCloseTo(58, 6);
  });

  it('scares a fish it lands on, interests a fish it lands near, and is ignored far from any', () => {
    const fishes = [{ x: 0, y: 30 }, { x: 20, y: 50 }];
    expect(judgeCast(1, 30, fishes)).toEqual({ what: 'spooked', fish: fishes[0] });
    expect(judgeCast(5, 30, fishes)).toEqual({ what: 'interested', fish: fishes[0] });
    expect(judgeCast(18, 45, fishes).fish).toBe(fishes[1]);
    expect(judgeCast(-25, 12, fishes)).toEqual({ what: 'nothing', fish: null });
    expect(judgeCast(0, 0, [])).toEqual({ what: 'nothing', fish: null });
  });
});

describe('the fight', () => {
  it('is harder the nearer a fish is to the rod\'s limit', () => {
    expect(fightStrength(2, 'cane')).toBeLessThan(fightStrength(14, 'cane'));
    expect(fightStrength(14, 'cane')).toBeGreaterThan(fightStrength(14, 'boat'));
    expect(fightStrength(lb(90), 'boat')).toBeGreaterThan(fightStrength(lb(90), 'biggame'));
    for (const r of RODS) for (const oz of [1, 16, 160, 1600, 16000, 32000]) {
      const s = fightStrength(oz, r.id);
      expect(s).toBeGreaterThanOrEqual(0.05);
      expect(s).toBeLessThanOrEqual(1);
    }
  });

  it('lets anyone land the very first fish: a 2 oz bass on the cane pole cannot break the line', () => {
    for (const bot of ['careful', 'flatOut', 'timid'] as Bot[]) {
      const t = tally(2, 'cane', bot);
      expect(t.landed).toBe(30);
      expect(t.avg).toBeLessThan(25);
    }
  });

  it('rewards easing off: a careful angler lands a fish near the rod\'s limit, one who never eases breaks the line', () => {
    const cases: [number, RodId][] = [[14, 'cane'], [lb(9), 'light'], [lb(90), 'boat'], [lb(900), 'biggame'], [lb(2000), 'chair']];
    for (const [oz, rodId] of cases) {
      expect(tally(oz, rodId, 'careful').landed).toBe(30);
      const reckless = tally(oz, rodId, 'flatOut');
      expect(reckless.landed).toBe(0);
      expect([...reckless.results]).toEqual(['snapped']);
    }
  });

  it('takes longer for bigger fish, and never drags on', () => {
    const small = tally(lb(2), 'light', 'careful').avg;
    const big = tally(lb(9), 'light', 'careful').avg;
    const giant = tally(lb(2000), 'chair', 'careful').avg;
    expect(big).toBeGreaterThan(small);
    expect(giant).toBeGreaterThan(20);
    expect(giant).toBeLessThan(170);
  });

  it('gives each better rod something of its own', () => {
    const run = (rodId: RodId, reel: number, lean: boolean, mood: 'run' | 'rest'): ReturnType<typeof newFight> => {
      const f = newFight(lb(300), rodId, 35, seeded(3), 0.7);
      f.mood = mood; f.moodT = 9; f.landable = true;
      for (let i = 0; i < 60; i++) fightStep(f, 1 / 60, reel, seeded(4), lean);
      return f;
    };
    // the drag of the boat rod builds strain more slowly than the light rod's
    expect(run('boat', 0.8, false, 'run').tension).toBeLessThan(run('light', 0.8, false, 'run').tension);
    // low gear tires a resting fish more than the same slow wind on a one-speed reel, for less strain
    expect(run('biggame', 0.5, false, 'rest').stamina).toBeLessThan(run('boat', 0.5, false, 'rest').stamina);
    expect(run('biggame', 0.5, false, 'rest').tension).toBeLessThan(run('boat', 0.5, false, 'rest').tension);
    // leaning back in the harness gives it less line, and takes breath; without a harness it does nothing
    const held = run('chair', 0.8, true, 'run'), free = run('chair', 0.8, false, 'run');
    expect(held.dist).toBeLessThan(free.dist);
    expect(held.tension).toBeLessThan(free.tension);
    expect(held.breath).toBeLessThan(1);
    expect(run('biggame', 0.8, true, 'run').braced).toBe(false);
  });

  it('lets him lean back only as long as he has breath', () => {
    const f = newFight(lb(900), 'chair', 35, seeded(5), 0.8);
    f.mood = 'run'; f.moodT = 99;
    let held = 0;
    for (let i = 0; i < 60 * 4; i++) { fightStep(f, 1 / 60, 0.1, seeded(6), true); if (f.braced) held += 1 / 60; }
    expect(held).toBeGreaterThan(2);
    expect(held).toBeLessThan(3.6);
  });

  it('breaks the line on a fish too heavy for the rod, whatever you do', () => {
    for (const bot of ['careful', 'flatOut', 'timid'] as Bot[]) {
      for (let seed = 1; seed <= 20; seed++) {
        const r = play(lb(1), 'cane', bot, seed);
        expect(r.result).toBe('tooHeavy');
        expect(r.time).toBeLessThan(12);
      }
    }
    // just under the limit is a real fight, not a lost cause
    expect(tally(15, 'cane', 'careful').landed).toBe(30);
  });
});

/** Play a fish of its own kind, with the reel wherever `hand` says, a third of a second late. */
function playKind(id: (typeof ROSTER)[number]['id'], seed: number, hand: (f: Fight) => number, st = 0.75): Fight {
  const rng = seeded(seed), dt = 1 / 60, sp = ROSTER.find((s) => s.id === id)!;
  const f = newFight(sp.minOz[1], 'chair', 30, rng, st, temperOf(id, 1));
  const late: number[] = [];
  let v = 0;
  for (let n = 0; !f.result && n < 60 * 400; n++) {
    late.push(hand(f));
    const want = late[Math.max(0, late.length - 20)];
    v += Math.max(-4 * dt, Math.min(4 * dt, want - v));
    fightStep(f, dt, v, rng);
  }
  return f;
}
describe('each kind of fish in its own way', () => {
  it('lets a player who answers each move rightly land every kind', () => {
    for (const s of ROSTER) for (let seed = 1; seed <= 8; seed++) expect([s.id, playKind(s.id, seed, bestReel).result]).toEqual([s.id, 'landed']);
  });
  it('never lets a great jumper come in without a leap', () => {
    for (const id of ['marlin', 'sailfish', 'tarpon', 'mahi', 'dorado', 'arowana', 'payara', 'barracuda'] as const) {
      for (let seed = 1; seed <= 8; seed++) expect([id, playKind(id, seed, bestReel).jumped]).toEqual([id, true]);
    }
  });
  it('is mostly lost by one who only reels, whatever the fish does', () => {
    let landed = 0, all = 0;
    for (const s of ROSTER) for (let seed = 1; seed <= 6; seed++) { all++; if (playKind(s.id, seed, () => 0.85).result === 'landed') landed++; }
    expect(landed / all).toBeLessThan(0.3);
  });
  it('gives no two kinds the same habits, and every kind a line in the journal', () => {
    const habits = ROSTER.map((s) => { const t = TEMPERS[s.id]; return JSON.stringify([t.first, t.moves, t.runs, t.speed, t.jumps]); });
    expect(new Set(habits).size).toBe(ROSTER.length);
    for (const s of ROSTER) expect(TEMPERS[s.id].says.length).toBeGreaterThan(20);
  });
  const at = (move: Move, reel: number, secs: number): Fight => {
    const f = newFight(lb(60), 'boat', 30, seeded(2), 0.75, temperOf('snook'));
    f.mood = 'run'; f.move = move; f.moveLen = f.moodT = 20; f.jumps = 20;
    for (let i = 0; i < secs * 60 && !f.result; i++) fightStep(f, 1 / 60, reel, seeded(3));
    return f;
  };
  it('asks a different answer of each move', () => {
    expect(at('jump', 0.7, 2).hook).toBeLessThan(at('jump', 0.05, 2).hook); // slack for a jump
    expect(at('charge', 0.2, 1).hook).toBeLessThan(at('charge', 1, 1).hook); // wind fast when it comes at him
    expect(at('dive', 0.2, 3).move).toBe('snag'); // let go toward cover, it gets in
    expect(at('dive', 0.95, 3).move).toBe('dive'); // held, it does not
    expect(at('dive', 0.95, 3).result).toBe('');
    expect(at('snag', 0.7, 2).line).toBeLessThan(1); // pulling saws the line
    expect(at('snag', 0, 3).move === 'snag' && at('snag', 0, 3).mood === 'run').toBe(false); // slack lets it out
    expect(at('roll', 0.9, 1).line).toBeLessThan(at('roll', 0.25, 1).line);
  });
});

describe('money', () => {
  it('pays by weight and type, with a bonus for the rare sizes', () => {
    expect(fishValue({ id: 'a', species: 'bass', oz: 2, classIndex: 0 })).toBe(1);
    expect(fishValue({ id: 'b', species: 'dorado', oz: lb(10), classIndex: 1 })).toBe(60);
    expect(fishValue({ id: 'c', species: 'catfish', oz: lb(10), classIndex: 0 })).toBe(30);
    // the same weight is worth more as a Massive
    expect(fishValue({ id: 'd', species: 'dorado', oz: lb(40), classIndex: 2 })).toBe(Math.round(40 * 6 * 1.5));
    for (const s of ROSTER) expect(fishValue({ id: 'x', species: s.id, oz: s.minOz[0], classIndex: 0 })).toBeGreaterThanOrEqual(1);
  });

  it('prices each rod above the last, and a handful of fish from the step below can pay for it', () => {
    const prices = RODS.map((r) => ROD_PRICE[r.id]);
    expect(prices[0]).toBe(0);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    expect(nextRod('cane')).toBe('light');
    expect(nextRod('chair')).toBeNull();
    // a 12 oz snook (the best first catch on the cane pole) is worth a few coins; the light rod costs fewer than ten of them
    const snook = fishValue({ id: 's', species: 'snook', oz: 12, classIndex: 0 });
    expect(ROD_PRICE.light / snook).toBeLessThan(10);
  });
});
