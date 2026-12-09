// The owner's weight rules (docs/WEIGHT-RULES.md), checked: the roster, the
// class bands, first catches, repeat catches, records and the journal.
import { describe, expect, it } from 'vitest';
import {
  OZ,
  REPEAT_ODDS,
  RIVER_ROSTER,
  ROSTER,
  SEA_ROSTER,
  classOdds,
  babyOz,
  classBand,
  classOf,
  formatWeight,
  landFish,
  newJournal,
  rollFish,
  rulesFor,
  type Fish,
  type Journal,
  type Rng,
  type SpeciesId,
} from '../src/game/catch';

const lb = (p: number, o = 0): number => p * OZ + o;

/** A repeatable random number source. */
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

/** Lands the Baby so later rolls are repeat catches. */
function known(species: SpeciesId): Journal {
  const j = newJournal();
  landFish(j, rollFish(j, species, seeded(1), 'first'));
  return j;
}

const fish = (species: SpeciesId, oz: number, id: string): Fish => ({ id, species, oz, classIndex: rulesFor(species).classes.indexOf(classOf(species, oz)) });

describe('the roster', () => {
  it('has ten river fish with 36 species/class combinations (the owner\'s roster)', () => {
    expect(RIVER_ROSTER).toHaveLength(10);
    expect(RIVER_ROSTER.reduce((n, s) => n + s.classes.length, 0)).toBe(36);
    expect(RIVER_ROSTER.filter((s) => s.classes.length === 5).map((s) => s.id)).toEqual(['bass', 'catfish', 'arapaima']);
    expect(RIVER_ROSTER.every((s) => s.water === 'river')).toBe(true);
  });

  it('has ten sea fish, and twenty in all', () => {
    expect(SEA_ROSTER).toHaveLength(10);
    expect(SEA_ROSTER.every((s) => s.water === 'sea')).toBe(true);
    expect(SEA_ROSTER.reduce((n, s) => n + s.classes.length, 0)).toBe(38);
    expect(ROSTER).toHaveLength(20);
    expect(new Set(ROSTER.map((s) => s.id)).size).toBe(20);
  });

  it('gives every species a Massive class', () => {
    for (const s of ROSTER) expect(s.classes).toContain('massive');
  });

  it('ranks each water\'s species by their heaviest possible catch', () => {
    for (const roster of [RIVER_ROSTER, SEA_ROSTER]) {
      const caps = roster.map((s) => s.capOz);
      expect(caps).toEqual([...caps].sort((a, b) => a - b));
      expect(roster.map((s) => s.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    }
  });

  it('makes the arapaima the heaviest in the river and the shark the heaviest of all', () => {
    expect(rulesFor('catfish').capOz).toBe(lb(600));
    expect(rulesFor('arapaima').capOz).toBe(lb(900));
    expect(rulesFor('arapaima').capOz).toBe(rulesFor('catfish').capOz * 1.5);
    expect(Math.max(...RIVER_ROSTER.map((s) => s.capOz))).toBe(rulesFor('arapaima').capOz);
    expect(rulesFor('marlin').capOz).toBe(lb(1400));
    expect(rulesFor('shark').capOz).toBe(lb(2000));
    expect(Math.max(...ROSTER.map((s) => s.capOz))).toBe(rulesFor('shark').capOz);
    // the real bull shark record (about 698 lb) is a Massive, so the player has a real fish to compare with
    expect(classOf('shark', lb(698))).toBe('massive');
    // a first catch hints without giving away the ranking: the marlin baby outweighs the shark baby
    expect(babyOz('marlin')).toBeGreaterThan(babyOz('shark'));
  });

  it('has class bands that climb, with the cap inside the last one', () => {
    for (const s of ROSTER) {
      expect(s.minOz).toHaveLength(s.classes.length);
      for (let i = 1; i < s.minOz.length; i++) expect(s.minOz[i]).toBeGreaterThan(s.minOz[i - 1]);
      expect(s.capOz).toBeGreaterThanOrEqual(s.minOz[s.minOz.length - 1]);
    }
  });

  it('has the owner\'s first-catch weights', () => {
    const want: Partial<Record<SpeciesId, number>> = { bass: 2, arowana: 8, payara: lb(1), dorado: lb(2), ray: lb(3), wolffish: lb(4), tambaqui: lb(6), shovelnose: lb(8), catfish: lb(10), arapaima: lb(9) };
    for (const s of RIVER_ROSTER) expect(babyOz(s.id)).toBe(want[s.id]);
  });

  it('makes big fish three times likelier in home water, and the odds still add up', () => {
    for (const id of ['dorado', 'arapaima'] as SpeciesId[]) {
      const plain = classOdds(id);
      const home = classOdds(id, 3);
      expect(home.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
      const big = (o: number[]): number => o.slice(id === 'dorado' ? 2 : 3).reduce((a, b) => a + b, 0);
      expect(big(home)).toBeCloseTo(big(plain) * 3, 10);
      for (let i = 0; i < plain.length; i++) expect(home[i]).toBeGreaterThan(0);
    }
  });

  it('has odds that add up to 100%', () => {
    for (const odds of [REPEAT_ODDS.three, REPEAT_ODDS.five]) expect(odds.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
  });
});

describe('size classes belong to the species', () => {
  it('calls a 12 lb bass Massive and a 12 lb catfish a Baby', () => {
    expect(classOf('bass', lb(12))).toBe('massive');
    expect(classOf('catfish', lb(12))).toBe('baby');
  });

  it('puts the landmark weights in their classes', () => {
    expect(classOf('bass', 2)).toBe('baby');
    expect(classOf('bass', lb(1))).toBe('medium');
    expect(classOf('bass', lb(5))).toBe('large');
    expect(classOf('bass', lb(15))).toBe('supermassive');
    expect(classOf('catfish', lb(65))).toBe('medium');
    expect(classOf('catfish', lb(175))).toBe('large');
    expect(classOf('catfish', lb(350))).toBe('massive');
    expect(classOf('catfish', lb(600))).toBe('supermassive');
    expect(classOf('arapaima', lb(55))).toBe('medium');
    expect(classOf('arapaima', lb(200))).toBe('large');
    expect(classOf('arapaima', lb(440))).toBe('massive');
    expect(classOf('arapaima', lb(900))).toBe('supermassive');
    expect(classOf('arowana', lb(5))).toBe('adult');
    expect(classOf('arowana', lb(20))).toBe('massive');
    expect(classOf('shovelnose', lb(60))).toBe('adult');
    expect(classOf('shovelnose', lb(140))).toBe('massive');
  });

  it('ends each band one ounce below the next', () => {
    expect(classOf('catfish', lb(42))).toBe('medium');
    expect(classOf('catfish', lb(175, 15))).toBe('large');
    expect(classOf('catfish', lb(176))).toBe('massive');
    expect(classBand('catfish', 2)).toEqual([lb(100), lb(175, 15)]);
    expect(classBand('catfish', 4)).toEqual([lb(500), lb(600)]);
    expect(classBand('arapaima', 4)).toEqual([lb(600), lb(900)]);
  });
});

describe('the first catch', () => {
  it('is always the Baby at its exact weight, whatever the dice say', () => {
    for (const s of ROSTER) {
      for (let seed = 0; seed < 20; seed++) {
        const f = rollFish(newJournal(), s.id, seeded(seed));
        expect(f.oz).toBe(s.minOz[0]);
        expect(f.classIndex).toBe(0);
      }
    }
  });

  it('lands a 2 oz bass, a 10 lb catfish and a 9 lb arapaima on a fresh save, each its own discovery', () => {
    const j = newJournal();
    const rng = seeded(7);
    const cards = (['bass', 'catfish', 'arapaima'] as SpeciesId[]).map((id) => landFish(j, rollFish(j, id, rng)));
    expect(cards.map((c) => c.weight)).toEqual(['2 oz', '10 lb', '9 lb']);
    for (const c of cards) {
      expect(c.classLabel).toBe('Baby');
      expect(c.newSpecies).toBe(true);
      expect(c.discoveredText).toBe('1 of 5 sizes discovered');
      expect(c.personalBest).toBe(false);
    }
    expect(cards[1].name).toBe('Embertail Catfish');
  });

  it('is not used up by a fish that got away', () => {
    const j = newJournal();
    const rng = seeded(3);
    for (let i = 0; i < 5; i++) rollFish(j, 'catfish', rng); // hooked and lost, five times
    const f = rollFish(j, 'catfish', rng);
    expect(f.oz).toBe(lb(10));
    expect(landFish(j, f).newSpecies).toBe(true);
    // and only now do the dice come into it
    const weights = new Set(Array.from({ length: 50 }, () => rollFish(j, 'catfish', rng).oz));
    expect(weights.size).toBeGreaterThan(10);
  });
});

describe('repeat catches', () => {
  it('never leave the species\' range, and use the class the weight falls in', () => {
    for (const s of ROSTER) {
      const j = known(s.id);
      const rng = seeded(s.rank * 101 + (s.water === 'sea' ? 7 : 0));
      for (let i = 0; i < 4000; i++) {
        const f = rollFish(j, s.id, rng);
        expect(f.oz).toBeGreaterThanOrEqual(s.minOz[0]);
        expect(f.oz).toBeLessThanOrEqual(s.capOz);
        expect(Number.isInteger(f.oz)).toBe(true);
        expect(s.classes[f.classIndex]).toBe(classOf(s.id, f.oz));
      }
    }
  });

  it('can reach every species/class combination', () => {
    for (const s of ROSTER) {
      const j = known(s.id);
      const rng = seeded(s.rank * 7 + 1);
      const seen = new Set<number>();
      for (let i = 0; i < 20000 && seen.size < s.classes.length; i++) seen.add(rollFish(j, s.id, rng).classIndex);
      expect(seen.size).toBe(s.classes.length);
    }
  });

  it('can land exactly on the cap (600 lb catfish, 900 lb arapaima) and exactly on a band\'s floor', () => {
    for (const id of ['catfish', 'arapaima'] as SpeciesId[]) {
      const j = known(id);
      // dice that pick the last class, then the very top of its band
      const top: Rng = (() => {
        const seq = [0.9999, 0.999999999];
        let i = 0;
        return () => seq[i++ % 2];
      })();
      expect(rollFish(j, id, top).oz).toBe(rulesFor(id).capOz);
      const bottom: Rng = (() => {
        const seq = [0.9999, 0];
        let i = 0;
        return () => seq[i++ % 2];
      })();
      expect(rollFish(j, id, bottom).oz).toBe(rulesFor(id).minOz[4]);
    }
  });

  it('follow the odds: about 97% of repeat catfish are under 176 lb, about 1 in 500 is Supermassive', () => {
    const j = known('catfish');
    const rng = seeded(2026);
    const n = 200000;
    const counts = [0, 0, 0, 0, 0];
    for (let i = 0; i < n; i++) counts[rollFish(j, 'catfish', rng).classIndex]++;
    const share = counts.map((c) => c / n);
    expect(share[0]).toBeCloseTo(0.15, 2);
    expect(share[1]).toBeCloseTo(0.55, 2);
    expect(share[2]).toBeCloseTo(0.27, 2);
    expect(share[3]).toBeCloseTo(0.028, 2);
    expect(share[4]).toBeGreaterThan(0.001);
    expect(share[4]).toBeLessThan(0.003);
    expect(share[0] + share[1] + share[2]).toBeCloseTo(0.97, 2);
  });

  it('follow the odds for three-class species', () => {
    const j = known('dorado');
    const rng = seeded(11);
    const n = 100000;
    const counts = [0, 0, 0];
    for (let i = 0; i < n; i++) counts[rollFish(j, 'dorado', rng).classIndex]++;
    expect(counts[0] / n).toBeCloseTo(0.2, 2);
    expect(counts[1] / n).toBeCloseTo(0.77, 2);
    expect(counts[2] / n).toBeCloseTo(0.03, 2);
  });

  it('vary in weight inside one class', () => {
    const j = known('catfish');
    const rng = seeded(5);
    const medium = new Set<number>();
    for (let i = 0; i < 500; i++) {
      const f = rollFish(j, 'catfish', rng);
      if (f.classIndex === 1) medium.add(f.oz);
    }
    expect(medium.size).toBeGreaterThan(100);
  });
});

describe('records and the journal', () => {
  it('a heavier fish in a class already found beats the record and leaves the count alone', () => {
    const j = known('catfish');
    const a = landFish(j, fish('catfish', lb(42), 'a'));
    expect(a).toMatchObject({ classLabel: 'Medium', newClass: true, personalBest: true, discovered: 2, newSpecies: false });
    const b = landFish(j, fish('catfish', lb(60, 3), 'b'));
    expect(b).toMatchObject({ classLabel: 'Medium', newClass: false, personalBest: true, discovered: 2, weight: '60 lb 3 oz' });
    const c = landFish(j, fish('catfish', lb(30), 'c'));
    expect(c).toMatchObject({ newClass: false, personalBest: false, discovered: 2 });
    expect(j.species.catfish!.best.oz).toBe(lb(60, 3));
    expect(j.species.catfish!.first.oz).toBe(lb(10));
    expect(j.species.catfish!.landed).toBe(4);
  });

  it('counts classes even when one is skipped', () => {
    const j = known('arapaima');
    const card = landFish(j, fish('arapaima', lb(700), 'giant'));
    expect(card).toMatchObject({ classLabel: 'Supermassive', newClass: true, discoveredText: '2 of 5 sizes discovered' });
    expect(j.species.arapaima!.discovered).toEqual([0, 4]);
  });

  it('keeps each species\' record apart, and one heaviest catch overall', () => {
    const j = newJournal();
    const rng = seeded(9);
    landFish(j, rollFish(j, 'bass', rng));
    const bass = landFish(j, fish('bass', lb(12), 'big-bass'));
    expect(bass).toMatchObject({ classLabel: 'Massive', personalBest: true, heaviestEver: true });
    const cat = landFish(j, rollFish(j, 'catfish', rng));
    // a 10 lb Baby catfish: a new species, no species record to beat, and lighter than the 12 lb bass
    expect(cat).toMatchObject({ classLabel: 'Baby', weight: '10 lb', personalBest: false, heaviestEver: false, newSpecies: true });
    expect(j.heaviest).toMatchObject({ species: 'bass' });
    landFish(j, fish('catfish', lb(12), 'cat-12'));
    expect(j.species.catfish!.best.oz).toBe(lb(12));
    expect(j.species.bass!.best.oz).toBe(lb(12));
    // a tie doesn't take the overall record
    expect(j.heaviest).toMatchObject({ species: 'bass' });
  });

  it('counts a fish once, however many times it is landed', () => {
    const j = known('dorado');
    const f = fish('dorado', lb(24), 'same-fish');
    const first = landFish(j, f);
    const again = landFish(j, f);
    expect(first.counted).toBe(true);
    expect(again.counted).toBe(false);
    expect(again).toMatchObject({ newClass: false, personalBest: false, discovered: 2 });
    expect(j.species.dorado!.landed).toBe(2);
  });

  it('survives saving and loading', () => {
    const j = known('arapaima');
    landFish(j, fish('arapaima', lb(210), 'x'));
    const loaded = JSON.parse(JSON.stringify(j)) as Journal;
    expect(loaded).toEqual(j);
    expect(loaded.species.arapaima!.first.oz).toBe(lb(9));
    expect(loaded.species.arapaima!.best.oz).toBe(lb(210));
    // the fish landed just before the save is not counted again after loading
    expect(landFish(loaded, fish('arapaima', lb(210), 'x')).counted).toBe(false);
    // and the next arapaima is a repeat catch, not another first one
    const rng = seeded(4);
    expect(new Set(Array.from({ length: 40 }, () => rollFish(loaded, 'arapaima', rng).oz)).size).toBeGreaterThan(5);
  });
});

describe('writing a weight', () => {
  it('uses ounces under a pound, and leaves off zero ounces', () => {
    expect(formatWeight(2)).toBe('2 oz');
    expect(formatWeight(8)).toBe('8 oz');
    expect(formatWeight(lb(10))).toBe('10 lb');
    expect(formatWeight(lb(175, 15))).toBe('175 lb 15 oz');
    expect(formatWeight(lb(900))).toBe('900 lb');
  });
});
