// Bait: who eats what, the net, the live well, and the way up from the cane pole.
import { describe, expect, it } from 'vitest';
import { OZ, ROSTER, classBand, type Fish, type Rng } from '../src/game/catch';
import { BAITS, BOX_HOLDS, bait, liveSize, netHaul, taste, type BaitId } from '../src/game/bait';
import { PLACES, place } from '../src/game/places';
import { NET, NO_INPUT, baitLeft, buyBait, boatHere, canKeep, goFree, goTrip, goals, judgeBait, keepForBait, newSave, newSession, setBait, stepSession, travel, type Session } from '../src/game/session';
import { BOATS, RODS, canLand } from '../src/game/tackle';
import { FREE, TRIPS, fillTrip, ownTrip, type TripId } from '../src/game/trips';

const lb = (n: number): number => n * OZ;
function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ids = BAITS.map((b) => b.id);
const eats = (f: Pick<Fish, 'species' | 'oz' | 'classIndex'>): BaitId[] => ids.filter((b) => taste(f, b) !== 'no');

describe('who eats what', () => {
  it('every kind, at every size it can be, eats something, and from a pound up has something it loves', () => {
    for (const s of ROSTER) s.classes.forEach((_, i) => {
      for (const oz of classBand(s.id, i)) {
        const fish = { species: s.id, oz, classIndex: i };
        expect(eats(fish).length, `${s.id} ${oz / 16} lb`).toBeGreaterThan(0);
        if (oz >= OZ) expect(ids.some((b) => taste(fish, b) === 'loves'), `${s.id} ${oz / 16} lb`).toBe(true);
      }
    });
  });
  it('bought bait is never a favourite, and never tempts a big fish', () => {
    for (const s of ROSTER) for (const b of BAITS.filter((x) => x.kind === 'bought')) {
      const top = s.classes.length - 1;
      expect(taste({ species: s.id, oz: s.minOz[0], classIndex: 0 }, b.id)).not.toBe('loves');
      if (s.capOz > lb(60)) expect(taste({ species: s.id, oz: s.capOz, classIndex: top }, b.id)).toBe('no');
    }
  });
  it('big fish want big bait', () => {
    const marlin = (oz: number): string[] => (['small', 'middle', 'big'] as const).map((b) => taste({ species: 'marlin', oz, classIndex: 2 }, b));
    expect(marlin(lb(19))).toEqual(['loves', 'takes', 'no']);
    expect(marlin(lb(100))).toEqual(['takes', 'loves', 'takes']);
    expect(marlin(lb(900))).toEqual(['no', 'takes', 'loves']);
  });
  it('every Baby can be tempted with bait you can have by the time you can reach it', () => {
    for (const p of PLACES) for (const id of p.fish) {
      const s = ROSTER.find((r) => r.id === id)!;
      const have = ids.filter((b) => bait(b).kind !== 'gathered' || PLACES.some((q) => q.net.includes(b)));
      expect(eats({ species: id, oz: s.minOz[0], classIndex: 0 }).some((b) => have.includes(b)), `${id} at ${p.id}`).toBe(true);
    }
    // and on the first day, with nothing but worms, something at home bites
    expect(place('home').fish.some((id) => taste({ species: id, oz: 4, classIndex: 0 }, 'worm') !== 'no')).toBe(true);
  });
  it('each open spot starts with a bait that most of its fish take', () => {
    for (const t of TRIPS) {
      const save = newSave(), s = newSession(save, seeded(9));
      goTrip(s, t.id as TripId, seeded(3));
      let yes = 0, all = 0;
      for (let i = 0; i < 40; i++) for (const f of fillTrip(t, seeded(i), 'k' + i)) { all++; expect(eats(f).length, `${f.species} ${f.oz / 16}`).toBeGreaterThan(0); if (taste(f, save.hook) !== 'no') yes++; }
      expect(yes / all, t.id).toBeGreaterThan(0.55);
    }
  });
});

const run = (s: Session, secs: number, rng: Rng, first: Partial<typeof NO_INPUT> = {}): string[] => {
  const out: string[] = [];
  for (let i = 0; i < secs * 30; i++) out.push(...stepSession(s, 1 / 30, i ? NO_INPUT : { ...NO_INPUT, ...first }, rng));
  return out;
};
/** One still fish of a kind, 20 m out, and a cast 4 m beside it. */
function castAtOne(species: Fish['species'], oz: number, on: BaitId, seed = 1): Session {
  const rng = seeded(seed), save = newSave(), s = newSession(save, rng);
  save.box = { minnow: 2, crab: 2, shrimp: 2 };
  save.hook = on;
  const w = s.swimmers[0];
  w.fish = { id: 'one', species, oz, classIndex: 0 };
  Object.assign(w, { x: 0, y: 20, home: { x: 0, y: 20 } });
  w.wander.ax = w.wander.ay = 0;
  s.swimmers = [w];
  run(s, 6, rng, { cast: { aim: Math.atan2(4, 20), power: (Math.hypot(4, 20) - 8) / 50 } });
  return s;
}

describe('bait on the hook', () => {
  it('a fish turns away from what it does not eat, stays in the water, and is remembered', () => {
    const s = castAtOne('snook', 12, 'worm');
    expect(s.phase).toBe('lost');
    expect(s.lost!.why).toBe('refused');
    expect(s.swimmers[0].mode).toBe('wander');
    expect(s.save.tastes.snook).toEqual({ worm: 'no' });
  });
  it('takes what it eats, which uses it up, even if the strike is missed', () => {
    const s = castAtOne('snook', 12, 'shrimp');
    expect(['bite', 'lost']).toContain(s.phase);
    expect(s.save.tastes.snook).toEqual({ shrimp: 'takes' });
    run(s, 3, seeded(2));
    expect(s.lost!.why).toBe('missed');
    expect(baitLeft(s.save, 'shrimp')).toBe(1);
  });
  it('a favourite draws a fish from further off', () => {
    const s = castAtOne('bonefish', 6, 'worm');
    s.phase = 'aim';
    Object.assign(s.swimmers[0], { x: 0, y: 20, mode: 'wander' });
    s.save.hook = 'shrimp';
    expect(judgeBait(s, 11, 20).what).toBe('nothing');
    s.save.hook = 'crab';
    expect(judgeBait(s, 11, 20).what).toBe('interested');
  });
  it('worms never run out, and neither does anything on an open spot', () => {
    const save = newSave();
    expect(baitLeft(save, 'worm')).toBe(Infinity);
    expect(setBait(save, 'crab')).toBe(false);
    save.trip = 'beach';
    expect(ids.every((b) => baitLeft(save, b) === Infinity)).toBe(true);
  });
  it('is bought by the packet, up to a full box', () => {
    const save = newSave();
    expect(buyBait(save, 'shrimp')).toBe(false);
    save.money = 1000;
    let packs = 0;
    while (buyBait(save, 'shrimp')) packs++;
    expect(save.box.shrimp).toBe(BOX_HOLDS);
    expect(save.money).toBe(1000 - packs * bait('shrimp').price!);
    expect(buyBait(save, 'crab')).toBe(false);
  });
});

describe('the net and the live well', () => {
  it('the net brings three to six of what lives there, and then has to dry', () => {
    const rng = seeded(4), s = newSession(newSave(), rng);
    const seen = run(s, NET.back + 0.3, rng, { net: true });
    expect(seen).toEqual(expect.arrayContaining(['net', 'netLands', 'netUp']));
    const got = Object.entries(s.save.box);
    expect(got.every(([b]) => place('home').net.includes(b as BaitId))).toBe(true);
    const n = got.reduce((a, [, v]) => a + v, 0);
    expect(n).toBeGreaterThanOrEqual(3);
    expect(n).toBeLessThanOrEqual(6);
    expect(run(s, 1, rng, { net: true })).not.toContain('net');
    // moving on with the net still out does not lose what is in it
    s.netWait = 0;
    const had = Object.values(s.save.box).reduce((x, v) => x + v, 0);
    run(s, 0.5, rng, { net: true });
    expect(travel(s, 'home', rng)).toBe(true);
    expect(Object.values(s.save.box).reduce((x, v) => x + v, 0)).toBeGreaterThanOrEqual(had + 3);
    for (const p of PLACES) expect(Object.keys(netHaul(p.net, rng)).length).toBeGreaterThan(0);
  });
  it('a small catch can be kept for bait instead of sold, as many as there is room for', () => {
    const s = newSession(newSave(), seeded(5));
    const land = (oz: number, value: number): void => {
      s.save.money += value;
      s.landed = { fish: { id: 'f' + Math.random(), species: 'jack', oz, classIndex: 0 }, card: { counted: true } as never, value, newBoat: null, time: 1 };
    };
    land(lb(2), 8);
    expect(keepForBait(s)).toBe(true);
    expect(s.save.money).toBe(0);
    expect(keepForBait(s)).toBe(false); // (once is enough)
    expect(baitLeft(s.save, 'middle')).toBe(1);
    land(lb(2), 8);
    s.save.money = 3; // (its coins are spent)
    expect(canKeep(s)).toBe(false);
    s.save.money = 0;
    land(lb(25), 80);
    expect(canKeep(s)).toBe(false); // too big for a hook
    for (let i = 0; i < 2; i++) { land(8, 1); expect(keepForBait(s)).toBe(true); }
    land(8, 1);
    expect(canKeep(s)).toBe(false); // the bucket is full
    expect([liveSize(8), liveSize(lb(2)), liveSize(lb(7)), liveSize(lb(20))]).toEqual(['small', 'middle', 'big', null]);
  });
  it('says what he is working toward', () => {
    const g = goals(newSave());
    expect(g.rod!.id).toBe('light');
    expect(g.boat!.id).toBe('rowboat');
  });
});

describe('free play', () => {
  it('any place, with any rod and any boat, has its own fish in it, and the rod lands them if it can', () => {
    for (const p of PLACES) for (const r of RODS) {
      const t = ownTrip({ ...FREE, place: p.id, rod: r.id, boat: 'yacht' });
      const fits = p.fish.some((id) => canLand(r.id, ROSTER.find((x) => x.id === id)!.minOz[0]));
      const fish = fillTrip(t, seeded(7), 'k');
      expect(fish).toHaveLength(8);
      for (const f of fish) {
        expect(p.fish).toContain(f.species);
        if (fits) expect(canLand(r.id, f.oz), `${f.species} ${f.oz} on the ${r.id} at ${p.id}`).toBe(true);
      }
    }
  });
  it('gives what was picked, puts a bait on that something there wants, and earns nothing', () => {
    for (const p of PLACES) for (const b of BOATS) {
      if (b.id === 'shore' && p.id !== 'home') continue;
      const save = newSave(), s = newSession(save, seeded(1));
      expect(goFree(s, { ...FREE, place: p.id, boat: b.id, rod: 'chair' }, seeded(2))).toBe(true);
      expect([save.place, save.rod, boatHere(save)]).toEqual([p.id, 'chair', b.id]);
      for (const r of RODS) {
        goFree(s, { ...FREE, place: p.id, boat: b.id, rod: r.id }, seeded(5));
        run(s, 0.5, seeded(6));
        for (const w of s.swimmers) for (const n of [w.x, w.y, w.depth, w.heading, w.deep]) expect(Number.isFinite(n), `${p.id} ${r.id}`).toBe(true);
      }
      goFree(s, { ...FREE, place: p.id, boat: b.id, rod: 'chair' }, seeded(2));
      expect(s.swimmers.some((w) => taste(w.fish, save.hook) !== 'no')).toBe(true);
      expect(baitLeft(save, 'crab')).toBe(Infinity);
      expect(run(s, 1, seeded(3), { net: true })).not.toContain('net');
    }
  });
});
