// A whole fishing session played by a script: cast, strike, fight, land, sell, earn.
import { describe, expect, it } from 'vitest';
import { OZ, type Rng, type SpeciesId } from '../src/game/catch';
import { CAST, castDistance } from '../src/game/cast';
import { ROD_PRICE } from '../src/game/money';
import { FLOAT_WAIT, NO_INPUT, atEdge, boatNow, buyRod, canGo, goTrip, newSave, newSession, stepSession, travel, type GameEvent, type Input, type Session, type Swimmer } from '../src/game/session';
import { WAYS, trip } from '../src/game/trips';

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
  w.group = null;
  w.home = { x: w.x, y: w.y };
  w.wander.ax = w.wander.ay = 0;
  const phase = (): string => s.phase;
  const tx = w.x + off - s.at.x, ty = w.y - s.at.y;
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
    const want = seen ? 0.5 : 0.95 - 0.3 * s.fight!.strength;
    v += Math.max(-4 * DT, Math.min(4 * DT, want - v));
    step({ reelTo: v });
  }
  return all;
}
const nearest = (s: Session): Swimmer => [...s.swimmers].filter((w) => w.mode === 'wander' && w.wary <= 0).sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))[0];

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
    // the float lands on a fish: it bolts and is wary for a while, and the float is wound in with no more said
    const scared = nearest(s);
    expect(castAt(s, scared, rng, 0.5)).toContain('spooked');
    expect(s.phase).toBe('aim');
    expect(scared.mode).toBe('flee');
    expect(scared.wary).toBeGreaterThan(5);
    for (let i = 0; i < 60 * 3; i++) stepSession(s, DT, NO_INPUT, rng);
    expect(scared.mode).toBe('wander');
    expect(s.swimmers).toContain(scared);
    castAt(s, nearest(s), rng, 4, false);
    expect(s.phase).toBe('lost');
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
    castAt(s, w, rng);
    expect(s.phase).toBe('lost');
    expect(s.lost).toEqual({ why: 'tooHeavy', rodNeeded: 'light', species: 'dorado' });
    expect(s.save.journal.species.dorado).toBeUndefined();
  });

  it('plays on: fish after fish from the home island earns the raft and pays for the light rod', () => {
    const rng = seeded(5);
    const s = newSession(newSave(), rng, demo);
    let casts = 0;
    while ((boatNow(s.save) === 'shore' || s.save.rod === 'cane') && casts++ < 200) {
      castAt(s, nearest(s), rng);
      buyRod(s.save);
    }
    expect(boatNow(s.save)).toBe('raft');
    expect(s.save.rod).toBe('light');
    expect(casts).toBeLessThan(120);
    // the raft reaches the main channel; the far lake needs the small sailboat
    expect(canGo(s.save, 'channel')).toBe(true);
    expect(canGo(s.save, 'lake')).toBe(false);
    expect(travel(s, 'lake', rng)).toBe(false);
    for (let i = 0; i < 60; i++) stepSession(s, DT, NO_INPUT, rng);
    stepSession(s, DT, { ...NO_INPUT, press: true }, rng);
    expect(travel(s, 'channel', rng)).toBe(true);
    expect(s.save.place).toBe('channel');
    expect(s.swimmers.every((w) => w.fish.species === 'dorado')).toBe(true);
    console.log(`  (raft and light rod after ${casts} casts, with ${s.save.money} coins left)`);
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
    save.lent = 'sloop';
    expect(boatNow(save)).toBe('sloop');
    expect(canGo(save, 'lake')).toBe(true);
    expect(canGo(save, 'bluewater')).toBe(false);
    save.lent = 'raft';
    save.journal.heaviest = { species: 'dorado', record: { oz: 60 * 16, classIndex: 2 } } as never;
    expect(boatNow(save)).toBe('catamaran');
  });
  it('after the first fish of a species is landed, the others at the spot are no longer all Babies', () => {
    let grown = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const rng = seeded(100 + seed);
      const s = newSession(newSave(), rng, () => true);
      expect(s.swimmers.every((w) => w.fish.classIndex === 0)).toBe(true);
      const target = nearest(s);
      if (!castAt(s, target, rng).includes('landed')) continue;
      const kind = target.fish.species;
      const others = s.swimmers.filter((w) => w !== target && w.fish.species === kind && w.mode === 'wander');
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
    expect(s.swimmers.length).toBe(trip('yacht').count);
    for (const w of s.swimmers) expect(w.fish.oz).toBeGreaterThanOrEqual(220 * 16);
  });
});

describe('a bigger water to explore', () => {
  const run = (s: Session, seconds: number, input: Partial<Input> = {}, rng: Rng = Math.random): GameEvent[] => {
    const all: GameEvent[] = [];
    for (let i = 0; i < seconds * 20; i++) all.push(...stepSession(s, 0.05, { ...NO_INPUT, ...input }, rng));
    return all;
  };
  const start = (id: 'beach' | 'rowboat' | 'sailboat' | 'yacht', rng: Rng, shore: Session['shore'] = null): Session => {
    const s = newSession(newSave(), rng);
    goTrip(s, id, rng, shore);
    return s;
  };

  it('on foot you walk the line of the beach, as far as its ends and no further', () => {
    const shore = (x: number): number => -x * x / 2000;
    const s = start('beach', seeded(21), shore);
    expect(Math.hypot(s.at.x, s.at.y)).toBe(0);
    run(s, 3, { move: { x: 1, y: 1 } });
    expect(s.at.x).toBeGreaterThan(20);
    expect(s.at.y).toBeCloseTo(shore(s.at.x), 5);
    run(s, 60, { move: { x: 1, y: 0 } });
    expect(s.at.x).toBe(trip('beach').roam.x1);
    expect(atEdge(s)).toBe(true);
    // the aim keeps to the arc out from the beach
    run(s, 0.1, { aimTo: 3 });
    expect(s.aim).toBe(CAST.maxAim);
  });

  it('a boat goes where it is steered, turns its bow that way, glides on, and stops at the edge of its water', () => {
    const s = start('rowboat', seeded(22));
    run(s, 4, { move: { x: 0, y: 1 } });
    expect(s.at.y).toBeGreaterThan(25);
    expect(Math.abs(s.at.x)).toBeLessThan(0.001);
    expect(Math.abs(s.heading)).toBeLessThan(0.1);
    const y = s.at.y;
    run(s, 2);
    expect(s.at.y).toBeGreaterThan(y + 1);
    run(s, 6);
    expect(Math.hypot(s.vel.x, s.vel.y)).toBe(0);
    run(s, 90, { move: { x: -1, y: 0 } });
    expect(s.at.x).toBe(trip('rowboat').roam.x0);
    expect(atEdge(s)).toBe(true);
    // from a boat he can cast all the way round
    run(s, 0.1, { aimTo: 3 });
    expect(s.aim).toBeCloseTo(3, 5);
  });

  it('a tap on the water takes him there, and a cast is made from where he now is', () => {
    const s = start('sailboat', seeded(23));
    run(s, 0.05, { goTo: { x: 60, y: -40 } });
    run(s, 30);
    expect(Math.hypot(s.at.x - 60, s.at.y + 40)).toBeLessThan(4);
    expect(s.dest).toBeNull();
    run(s, 0.05, { cast: { power: 0.5, aim: Math.PI } });
    expect(s.land.x).toBeCloseTo(s.at.x, 3);
    expect(s.land.y).toBeCloseTo(s.at.y - castDistance(0.5), 3);
  });

  it('the fish are spread over the whole water in the groups they live in, the small near the start and the big far out', () => {
    for (const id of ['beach', 'rowboat', 'sailboat', 'yacht'] as const) {
      const rng = seeded(30 + id.length), t = trip(id);
      const s = start(id, rng);
      expect(s.swimmers).toHaveLength(t.count);
      for (const sp of t.fish) expect(s.swimmers.some((w) => w.fish.species === sp)).toBe(true);
      for (const w of s.swimmers) {
        expect(w.x).toBeGreaterThanOrEqual(t.water.x0);
        expect(w.x).toBeLessThanOrEqual(t.water.x1);
        expect(w.y).toBeGreaterThanOrEqual(t.water.y0);
        expect(w.y).toBeLessThanOrEqual(t.water.y1);
        expect(w.group).not.toBeNull();
      }
      // something within a cast or two of the start, and most of the fish further off than a single cast
      const near = (r: number): number => s.swimmers.filter((w) => Math.hypot(w.x, w.y) < r).length;
      expect(near(75)).toBeGreaterThanOrEqual(1);
      expect(near(CAST.far)).toBeLessThan(t.count / 2);
      // the heavier half of the fish lives further out than the lighter half
      const by = [...s.swimmers].sort((a, b) => a.fish.oz - b.fish.oz);
      const far = (ws: Swimmer[]): number => ws.reduce((n, w) => n + Math.hypot(w.x, id === 'beach' ? w.y * 2 : w.y), 0) / ws.length;
      expect(far(by.slice(by.length / 2))).toBeGreaterThan(far(by.slice(0, by.length / 2)));
      // schooling fish are in schools; fish of cover are alone
      const sizes = s.groups.map((g) => s.swimmers.filter((w) => w.group === g));
      expect(sizes.some((m) => m.length >= 3 && WAYS[m[0].fish.species].habit === 'school')).toBe(true);
      for (const m of sizes) if (WAYS[m[0].fish.species].habit === 'ambush' || WAYS[m[0].fish.species].habit === 'bottom') expect(m).toHaveLength(1);
    }
  });

  it('a school travels together, and every fish keeps to the water', () => {
    const rng = seeded(41);
    const s = start('beach', rng, () => 0);
    const school = s.groups.map((g) => s.swimmers.filter((w) => w.group === g)).find((m) => m.length >= 3)!;
    const from = { x: school[0].group!.x, y: school[0].group!.y };
    let moved = 0;
    for (let k = 0; k < 40; k++) {
      run(s, 3, {}, rng);
      const g = school[0].group!;
      moved = Math.max(moved, Math.hypot(g.x - from.x, g.y - from.y));
      for (const w of school) expect(Math.hypot(w.x - g.x, w.y - g.y)).toBeLessThan(26);
      for (const w of s.swimmers) {
        expect(w.y).toBeGreaterThanOrEqual(5.9);
        expect(Math.abs(w.x)).toBeLessThanOrEqual(-trip('beach').water.x0);
      }
    }
    expect(moved).toBeGreaterThan(10);
  });

  it('a boat driven over fish scares them off, school and all; they come back wary and take no bait for a while', () => {
    const rng = seeded(42);
    const s = start('rowboat', rng);
    const school = s.groups.map((g) => s.swimmers.filter((w) => w.group === g)).find((m) => m.length >= 3)!;
    const g = school[0].group!;
    // drive straight at them
    let scared = false, told = false;
    for (let i = 0; i < 20 * 60 && !scared; i++) {
      const dx = g.x - s.at.x, dy = g.y - s.at.y, d = Math.hypot(dx, dy);
      told = stepSession(s, 0.05, { ...NO_INPUT, move: { x: dx / d, y: dy / d } }, rng).includes('ranOver') || told;
      scared = school.some((w) => w.mode === 'flee');
    }
    expect(scared).toBe(true);
    // (and the player is told what he did)
    expect(told).toBe(true);
    run(s, 3, {}, rng);
    for (const w of school.filter((w) => w.wary > 0)) expect(w.mode).toBe('wander');
    expect(school.filter((w) => w.wary > 0).length).toBeGreaterThanOrEqual(1);
    expect(s.swimmers).toHaveLength(trip('rowboat').count);
    // a float beside a wary fish is left alone
    const w = school.find((x) => x.wary > 0)!;
    w.wary = 30;
    w.group = null;
    w.home = { x: w.x, y: w.y };
    w.wander.ax = w.wander.ay = 0;
    s.swimmers = [w];
    s.vel = { x: 0, y: 0 };
    s.at = { x: w.x, y: w.y - 30 };
    run(s, 0.05, { cast: { power: (30 - 4 - CAST.near) / (CAST.far - CAST.near), aim: 0 } }, rng);
    expect(run(s, 4, {}, rng)).not.toContain('noticed');
  });

  it('a float left lying is taken by a fish that comes by, is wound in when asked, and otherwise comes back after a while', () => {
    const rng = seeded(43);
    const s = start('rowboat', rng);
    const w = s.swimmers[0];
    w.group = null;
    w.wander.ax = w.wander.ay = 0;
    s.swimmers = [w];
    // nothing near: it lies there until he winds it in
    w.x = w.home.x = 100; w.y = w.home.y = 100;
    run(s, 0.05, { cast: { power: 0.4, aim: 0 } }, rng);
    run(s, 3, {}, rng);
    expect(s.phase).toBe('wait');
    expect(run(s, 0.05, { press: true }, rng)).toContain('reeledIn');
    expect(s.phase).toBe('aim');
    // left alone, it comes back by itself
    run(s, 0.05, { cast: { power: 0.4, aim: 0 } }, rng);
    expect(run(s, FLOAT_WAIT + 3, {}, rng)).toContain('nothing');
    expect(s.phase).toBe('aim');
    // a fish whose rounds bring it past takes it
    run(s, 0.05, { cast: { power: 0.4, aim: 0 } }, rng);
    run(s, 2.5, {}, rng);
    expect(s.phase).toBe('wait');
    w.home = { x: s.land.x + 3, y: s.land.y };
    w.x = s.land.x + 13; w.y = s.land.y;
    w.heading = 0;
    expect(run(s, 9, {}, rng)).toContain('noticed');
  });

  it('a fish sees a float ahead of it from further off than one behind its tail', async () => {
    const { seenFrom, judgeCast } = await import('../src/game/cast');
    const fish = { x: 0, y: 0, heading: 0 };
    expect(seenFrom(fish, 10, 0)).toBeLessThan(seenFrom(fish, 0, 10));
    expect(seenFrom(fish, 0, 10)).toBeLessThan(seenFrom(fish, -10, 0));
    expect(judgeCast(10.5, 0, [fish]).what).toBe('interested');
    expect(judgeCast(-10.5, 0, [fish]).what).toBe('nothing');
    expect(judgeCast(-1, 0, [fish]).what).toBe('spooked');
  });

  it('a fish landed or lost for good is replaced somewhere out of sight, so the water never empties', () => {
    const rng = seeded(44);
    const s = start('beach', rng, () => 0);
    const count = trip('beach').count;
    for (let n = 0; n < 6; n++) {
      const w = [...s.swimmers].filter((x) => x.mode === 'wander').sort((a, b) => Math.hypot(a.x - s.at.x, a.y - s.at.y) - Math.hypot(b.x - s.at.x, b.y - s.at.y))[0];
      // (walk to within a cast of it first)
      while (Math.abs(w.x - s.at.x) > 15) run(s, 0.05, { move: { x: Math.sign(w.x - s.at.x), y: 0 } }, rng);
      run(s, 0.5, {}, rng);
      castAt(s, w, rng);
      if (s.phase !== 'card' && s.phase !== 'lost') continue;
      // (the fish that took it may be another than the one cast to)
      const took = s.target!;
      const kind = took.fish.species;
      run(s, 1.5, {}, rng);
      run(s, 0.05, { press: true }, rng);
      expect(s.phase).toBe('aim');
      expect(s.swimmers).toHaveLength(count);
      expect(s.swimmers).not.toContain(took);
      const fresh = s.swimmers[s.swimmers.length - 1];
      expect(fresh.fish.species).toBe(kind);
      expect(Math.hypot(fresh.x - s.at.x, fresh.y - s.at.y)).toBeGreaterThan(55);
      for (const g of s.groups) expect(s.swimmers.some((x) => x.group === g)).toBe(true);
    }
  });
});

describe('chum, depth and the harder fight', () => {
  it('chum draws the fish near it in and up, brings a couple more, and cannot be thrown again at once', async () => {
    const { CHUM, NO_INPUT, goTrip, newSave, newSession, stepSession } = await import('../src/game/session');
    const s = newSession(newSave(), Math.random);
    goTrip(s, 'beach', Math.random);
    const before = s.swimmers.length;
    // (thrown where a school is)
    const school = s.groups.find((g) => s.swimmers.filter((w) => w.group === g).length >= 3)!;
    const at = { x: school.x, y: school.y };
    expect(stepSession(s, 0.05, { ...NO_INPUT, chum: at }, Math.random)).toContain('chum');
    expect(s.swimmers.length).toBeGreaterThan(before);
    expect(s.swimmers.length).toBeLessThanOrEqual(before + 2);
    expect(stepSession(s, 0.05, { ...NO_INPUT, chum: at }, Math.random)).not.toContain('chum');
    for (let i = 0; i < 20 * 14; i++) stepSession(s, 0.05, NO_INPUT, Math.random);
    const near = s.swimmers.filter((w) => Math.hypot(w.x - at.x, w.y - at.y) < 17);
    expect(near.length).toBeGreaterThanOrEqual(3);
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
    // (hooked close in, so it is still fresh when it sees the bank)
    const f = newFight(9 * 16, 'light', 6, Math.random);
    let bolted = false;
    for (let i = 0; i < 20 * 120 && !f.result; i++) {
      const easy = f.mood === 'run' || f.mood === 'warn' || f.tension > 0.8;
      fightStep(f, 0.05, easy ? 0.45 : 0.8, Math.random);
      if (f.bolted > 0) bolted = true;
    }
    expect(bolted).toBe(true);
    expect(f.result).toBe('landed');
    expect(f.stamina).toBeLessThanOrEqual(BOLT_ABOVE + 0.05);
  });
});
