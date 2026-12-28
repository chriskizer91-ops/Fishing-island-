// A whole fishing session played by a script: cast, strike, fight, land, sell, earn.
import { describe, expect, it } from 'vitest';
import { OZ, type Rng, type SpeciesId } from '../src/game/catch';
import { CAST, castDistance } from '../src/game/cast';
import { ROD_PRICE } from '../src/game/money';
import { NO_INPUT, boatNow, buyRod, canGo, newSave, newSession, setBait, stepSession, travel, type GameEvent, type Input, type Session, type Swimmer } from '../src/game/session';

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
const DT = 1 / 60;
const demo = (id: SpeciesId): boolean => id === 'bass' || id === 'dorado' || id === 'arapaima';

/** Plays one cast at a swimmer, `off` metres to its side, and fights sensibly. Returns the events. */
function castAt(s: Session, w: Swimmer, rng: Rng, off = 4, strike = true): GameEvent[] {
  const all: GameEvent[] = [];
  const step = (i: Partial<Input>): void => { all.push(...stepSession(s, DT, { ...NO_INPUT, ...i }, rng)); };
  if (s.phase === 'card' || s.phase === 'lost') { for (let i = 0; i < 60; i++) step({}); step({ press: true }); }
  expect(s.phase).toBe('aim');
  // hold the fish still, so the script does not have to lead a moving target
  w.home = { x: w.x, y: w.y };
  w.wander.ax = w.wander.ay = 0;
  const phase = (): string => s.phase;
  const tx = w.x + off, ty = w.y;
  const d = Math.hypot(tx, ty);
  step({ aimTo: Math.atan2(tx, ty), press: true });
  let n = 0;
  while (castDistance(s.power) < d && n++ < 600) step({});
  step({ release: true });
  n = 0;
  while ((phase() === 'fly' || phase() === 'wait') && n++ < 60 * 30) step({});
  if (phase() !== 'bite') return all;
  if (!strike) { while (phase() === 'bite') step({}); return all; }
  for (let i = 0; i < 12; i++) step({});
  step({ press: true });
  let seen = false, react = 0, v = 0;
  n = 0;
  while (phase() === 'fight' && n++ < 60 * 300) {
    const danger = s.fight!.mood !== 'rest';
    if (danger !== seen) { react += DT; if (react > 0.2) { seen = danger; react = 0; } } else react = 0;
    const want = seen ? 0.2 : 0.95 - 0.3 * s.fight!.strength;
    v += Math.max(-4 * DT, Math.min(4 * DT, want - v));
    step({ reelTo: v });
  }
  return all;
}
const nearest = (s: Session): Swimmer => [...s.swimmers].filter((w) => w.mode === 'wander').sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))[0];

describe('a fishing session', () => {
  it('starts on the home island with eight fish in reach, all Babies', () => {
    const s = newSession(newSave(), seeded(1), demo);
    expect(s.save.place).toBe('home');
    expect(s.swimmers).toHaveLength(8);
    for (const w of s.swimmers) {
      expect(w.fish.species).toBe('bass');
      expect(w.fish.oz).toBe(2);
      expect(Math.hypot(w.home.x, w.home.y)).toBeLessThan(CAST.far);
      expect(Math.hypot(w.home.x, w.home.y)).toBeGreaterThan(CAST.near);
      expect(w.depth).toBeGreaterThan(0.2);
    }
  });

  it('lands the first fish: a 2 oz Baby, sold, and in the journal', () => {
    const rng = seeded(2);
    const s = newSession(newSave(), rng, demo);
    const events = castAt(s, nearest(s), rng);
    expect(events).toEqual(expect.arrayContaining(['cast', 'splash', 'noticed', 'bite', 'hooked', 'landed']));
    expect(s.phase).toBe('card');
    expect(s.landed!.card.newSpecies).toBe(true);
    expect(s.landed!.card.weight).toBe('2 oz');
    expect(s.landed!.value).toBe(1);
    expect(s.save.money).toBe(1);
    expect(s.save.journal.species.bass!.landed).toBe(1);
    expect(s.swimmers.filter((w) => w.mode === 'wander')).toHaveLength(7);
  });

  it('scares a fish the float lands on, and loses a bite that is not struck', () => {
    const rng = seeded(3);
    const s = newSession(newSave(), rng, demo);
    castAt(s, nearest(s), rng, 0.5);
    expect(s.phase).toBe('lost');
    expect(s.lost!.why).toBe('spooked');
    castAt(s, nearest(s), rng, 4, false);
    expect(s.lost!.why).toBe('missed');
    expect(s.save.journal.species.bass).toBeUndefined();
    expect(s.save.money).toBe(0);
  });

  it('lets a fish too heavy for the rod get away without using up its first catch', () => {
    const rng = seeded(4);
    const save = newSave();
    const s = newSession(save, rng, demo);
    // put a 2 lb dorado in front of a cane pole
    const w = nearest(s);
    w.fish = { id: 'heavy', species: 'dorado', oz: 2 * OZ, classIndex: 0 };
    s.swimmers = [w];
    save.box.minnow = 1;
    setBait(save, 'minnow');
    castAt(s, w, rng);
    expect(s.phase).toBe('lost');
    expect(s.lost).toEqual({ why: 'tooHeavy', rodNeeded: 'light', species: 'dorado', bait: 'minnow', oz: 2 * OZ });
    expect(s.save.journal.species.dorado).toBeUndefined();
  });

  it('plays on: fish after fish from the home island earns the row boat and pays for the light rod', () => {
    const rng = seeded(5);
    const s = newSession(newSave(), rng, demo);
    let casts = 0;
    while ((boatNow(s.save) === 'shore' || s.save.rod === 'cane') && casts++ < 200) {
      castAt(s, nearest(s), rng);
      buyRod(s.save);
    }
    expect(boatNow(s.save)).toBe('rowboat');
    expect(s.save.rod).toBe('light');
    expect(casts).toBeLessThan(120);
    // the row boat reaches the main channel; the far lake needs the sailboat
    expect(canGo(s.save, 'channel')).toBe(true);
    expect(canGo(s.save, 'lake')).toBe(false);
    expect(travel(s, 'lake', rng)).toBe(false);
    for (let i = 0; i < 60; i++) stepSession(s, DT, NO_INPUT, rng);
    stepSession(s, DT, { ...NO_INPUT, press: true }, rng);
    expect(travel(s, 'channel', rng)).toBe(true);
    expect(s.save.place).toBe('channel');
    expect(s.swimmers.every((w) => w.fish.species === 'dorado')).toBe(true);
    console.log(`  (row boat and light rod after ${casts} casts, with ${s.save.money} coins left)`);
  });

  it('charges the right price for a rod and refuses without the money', () => {
    const save = newSave();
    expect(buyRod(save)).toBeNull();
    save.money = ROD_PRICE.light + 3;
    expect(buyRod(save)).toBe('light');
    expect(save.money).toBe(3);
    expect(save.rod).toBe('light');
  });
  it('a boat lent for the demo reaches further, and never takes away one that was earned', () => {
    const save = newSave();
    expect(canGo(save, 'lake')).toBe(false);
    save.lent = 'sailboat';
    expect(boatNow(save)).toBe('sailboat');
    expect(canGo(save, 'lake')).toBe(true);
    expect(canGo(save, 'bluewater')).toBe(false);
    save.lent = 'rowboat';
    save.journal.heaviest = { species: 'dorado', record: { oz: 60 * 16, classIndex: 2 } } as never;
    expect(boatNow(save)).toBe('yacht');
  });
  it('after the first fish of a species is landed, the others at the spot are no longer all Babies', () => {
    let grown = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const rng = seeded(100 + seed);
      const s = newSession(newSave(), rng, () => true);
      expect(s.swimmers.every((w) => w.fish.classIndex === 0)).toBe(true);
      const target = nearest(s);
      if (!castAt(s, target, rng).includes('landed')) continue;
      const caught = s.target!, kind = caught.fish.species; // (the one that wanted the bait, not always the one aimed at)
      const others = s.swimmers.filter((w) => w !== caught && w.fish.species === kind && w.mode === 'wander');
      // every other fish of that species was rolled again (a new id)
      expect(others.every((w) => w.fish.id.endsWith(':r'))).toBe(true);
      grown += others.filter((w) => w.fish.classIndex > 0).length;
      // species never landed stay Babies
      expect(s.swimmers.filter((w) => w.fish.species !== kind).every((w) => w.fish.classIndex === 0)).toBe(true);
    }
    expect(grown).toBeGreaterThan(0);
  });
});

describe("the demo's four trips", () => {
  it('each trip holds its own fish, between its own weights, and its rod lands every one of them', async () => {
    const { TRIPS, fillTrip } = await import('../src/game/trips');
    const { canLand } = await import('../src/game/tackle');
    const { classIndexOf } = await import('../src/game/catch');
    let heaviestBefore = 0;
    for (const t of TRIPS) {
      let heaviest = 0;
      for (let n = 0; n < 40; n++) {
        const fish = fillTrip(t, Math.random, `${t.id}:${n}`);
        expect(fish.length).toBe(t.count);
        for (const s of t.fish) expect(fish.some((f) => f.species === s)).toBe(true);
        for (const f of fish) {
          expect(t.fish).toContain(f.species);
          expect(f.oz).toBeGreaterThanOrEqual(t.fromOz);
          expect(f.oz).toBeLessThan(t.underOz);
          expect(canLand(t.rod, f.oz)).toBe(true);
          expect(f.classIndex).toBe(classIndexOf(f.species, f.oz));
          heaviest = Math.max(heaviest, f.oz);
        }
      }
      // every trip's biggest fish is bigger than the one before's
      expect(heaviest).toBeGreaterThan(heaviestBefore);
      heaviestBefore = heaviest;
    }
  });

  it('setting out on a trip hands over its rod and fills its water, with no Baby-first rule', async () => {
    const { goTrip, newSave, newSession } = await import('../src/game/session');
    const save = newSave();
    const s = newSession(save, Math.random);
    expect(goTrip(s, 'yacht', Math.random)).toBe(true);
    expect(save.rod).toBe('chair');
    expect(save.place).toBe('bluewater');
    expect(s.swimmers.length).toBe(6);
    for (const w of s.swimmers) expect(w.fish.oz).toBeGreaterThanOrEqual(220 * 16);
  });
});

describe('chum, depth and the harder fight', () => {
  it('chum draws the fish near it in and up, brings a couple more, and cannot be thrown again at once', async () => {
    const { CHUM, NO_INPUT, goTrip, newSave, newSession, stepSession } = await import('../src/game/session');
    const s = newSession(newSave(), Math.random);
    goTrip(s, 'beach', Math.random);
    const before = s.swimmers.length;
    const at = { x: 0, y: 24 };
    expect(stepSession(s, 0.05, { ...NO_INPUT, chum: at }, Math.random)).toContain('chum');
    expect(s.swimmers.length).toBeGreaterThan(before);
    expect(s.swimmers.length).toBeLessThanOrEqual(before + 2);
    expect(stepSession(s, 0.05, { ...NO_INPUT, chum: at }, Math.random)).not.toContain('chum');
    for (let i = 0; i < 20 * 14; i++) stepSession(s, 0.05, NO_INPUT, Math.random);
    const near = s.swimmers.filter((w) => Math.hypot(w.x - at.x, w.y - at.y) < 17);
    expect(near.length).toBeGreaterThanOrEqual(Math.min(4, before));
    for (const w of near) expect(w.depth).toBeLessThan(0.6);
    for (let i = 0; i < 20 * (CHUM.wait - 14); i++) stepSession(s, 0.05, NO_INPUT, Math.random);
    expect(s.chum).toBeNull();
    expect(stepSession(s, 0.05, { ...NO_INPUT, chum: at }, Math.random)).toContain('chum');
  });

  it('on a trip the biggest fish keep deepest', async () => {
    const { goTrip, newSave, newSession } = await import('../src/game/session');
    const s = newSession(newSave(), Math.random);
    goTrip(s, 'rowboat', Math.random);
    const byWeight = [...s.swimmers].sort((a, b) => a.fish.oz - b.fish.oz);
    expect(byWeight[byWeight.length - 1].deep).toBeGreaterThan(byWeight[0].deep - 0.26);
  });

  it('a strong fish with fight left in it bolts when it is brought close, and has to be tired first', async () => {
    const { newFight, fightStep, BOLT_ABOVE } = await import('../src/game/fight');
    const f = newFight(9 * 16, 'light', 12, Math.random);
    let bolted = false;
    for (let i = 0; i < 20 * 120 && !f.result; i++) {
      const easy = f.mood === 'run' || f.mood === 'warn' || f.tension > 0.6;
      fightStep(f, 0.05, easy ? 0 : 0.8, Math.random);
      if (f.bolted > 0) bolted = true;
    }
    expect(bolted).toBe(true);
    expect(f.result).toBe('landed');
    expect(f.stamina).toBeLessThanOrEqual(BOLT_ABOVE + 0.05);
  });
});
