// Casting, the fight and money, checked.
import { describe, expect, it } from 'vitest';
import { OZ, ROSTER, type Rng } from '../src/game/catch';
import { CAST, castDistance, castLanding, judgeCast } from '../src/game/cast';
import { fightStep, fightStrength, newFight, type FightResult } from '../src/game/fight';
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

type Bot = 'careful' | 'flatOut' | 'timid' | 'letsGo';
/**
 * careful: reels briskly, eases to half a fifth of a second after the fish tenses or runs. flatOut: never eases.
 * timid: always gentle. letsGo: reels briskly, and lets go altogether whenever the fish runs.
 */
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
    const want = bot === 'flatOut' ? 1 : bot === 'timid' ? 0.4 : seen ? (bot === 'letsGo' ? 0 : 0.5) : cruise;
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

  it('takes longer for bigger fish and on heavier tackle: seconds for a small one, a minute or two for a giant', () => {
    const small = tally(lb(2), 'light', 'careful').avg;
    const big = tally(lb(9), 'light', 'careful').avg;
    const giant = tally(lb(2000), 'chair', 'careful').avg;
    expect(small).toBeLessThan(25);
    expect(big).toBeGreaterThan(small * 1.5);
    expect(giant).toBeGreaterThan(big * 1.4);
    expect(giant).toBeGreaterThan(60);
    expect(giant).toBeLessThan(150);
  });

  it('a fish given its head takes all the line: letting go on every run lands the small ones and is spooled by the big', () => {
    expect(tally(lb(2), 'light', 'letsGo').landed).toBe(30);
    const big = tally(lb(1900), 'chair', 'letsGo');
    expect(big.landed).toBe(0);
    expect([...big.results]).toEqual(['spooled']);
  });

  it('the line stands a moment at breaking strain before it parts, and holds if he eases off in time', async () => {
    const { GRACE } = await import('../src/game/fight');
    const run = (letGoAfter: number): FightResult => {
      const rng = seeded(7);
      const f = newFight(lb(2000), 'chair', 30, rng);
      let over = 0;
      for (let i = 0; i < 60 * 200 && !f.result; i++) {
        if (f.tension >= 1) over += 1 / 60;
        fightStep(f, 1 / 60, f.mood === 'rest' ? 0.9 : over > letGoAfter ? 0.45 : 1, rng);
        if (over > letGoAfter && f.mood === 'rest') over = 0;
      }
      return f.result;
    };
    expect(run(GRACE * 0.25)).toBe('landed');
    expect(run(9)).toBe('snapped');
  });

  it('each kind of fish fights its own way: a cruiser takes more line than a bottom fish of the same strength', () => {
    const out = (style: { run: number; often: number; dog: number }): number => {
      let total = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const rng = seeded(seed);
        const f = newFight(lb(500), 'chair', 30, rng, 0.8, style);
        let most = 0;
        for (let i = 0; i < 60 * 300 && !f.result; i++) {
          fightStep(f, 1 / 60, f.mood === 'rest' ? 0.8 : 0.5, rng);
          most = Math.max(most, f.dist);
        }
        total += most;
      }
      return total / 20;
    };
    expect(out({ run: 1.3, often: 0.85, dog: 0.9 })).toBeGreaterThan(out({ run: 0.55, often: 0.8, dog: 1.6 }) + 5);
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
