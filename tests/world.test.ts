// Rods, boats, places and what swims at a spot (docs/GAME-RULES.md), checked.
import { describe, expect, it } from 'vitest';
import { OZ, ROSTER, babyOz, landFish, newJournal, rollFish, rulesFor, type Journal, type Rng, type SpeciesId } from '../src/game/catch';
import { BOATS, RODS, boatEarned, boatReaches, canLand, rodNeeded, type BoatId, type RodId } from '../src/game/tackle';
import { HOME_WATER, PLACES, place, placesOf } from '../src/game/places';
import { FISH_PER_SPOT, fillSpot } from '../src/game/spawn';

const lb = (p: number, o = 0): number => p * OZ + o;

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

/** A journal in which these species have had their first (Baby) catch. */
function knowing(...ids: SpeciesId[]): Journal {
  const j = newJournal();
  for (const id of ids) landFish(j, rollFish(j, id, seeded(1), `first-${id}`));
  return j;
}

describe('the rod decides the heaviest fish you can land', () => {
  it('has five rods: under 1 lb, 10 lb, 100 lb, 1,000 lb, then anything', () => {
    expect(RODS.map((r) => r.underOz)).toEqual([lb(1), lb(10), lb(100), lb(1000), Infinity]);
  });

  it('lands a fish just under its limit and loses one at it', () => {
    expect(canLand('cane', 15)).toBe(true);
    expect(canLand('cane', lb(1))).toBe(false);
    expect(canLand('light', lb(9, 15))).toBe(true);
    expect(canLand('light', lb(10))).toBe(false);
    expect(canLand('biggame', lb(999, 15))).toBe(true);
    expect(canLand('biggame', lb(1000))).toBe(false);
    expect(canLand('chair', lb(2000))).toBe(true);
  });

  it('meets new species in order of weight: ounces, single pounds, tens', () => {
    const firstMetWith = (rod: RodId): string[] => ROSTER.filter((s) => rodNeeded(babyOz(s.id)) === rod).map((s) => s.id).sort();
    expect(firstMetWith('cane')).toEqual(['arowana', 'bass', 'bonefish', 'snook']);
    expect(firstMetWith('light')).toEqual(['arapaima', 'barracuda', 'dorado', 'grouper', 'jack', 'mahi', 'payara', 'ray', 'sailfish', 'shovelnose', 'tambaqui', 'tarpon', 'wolffish']);
    expect(firstMetWith('boat')).toEqual(['catfish', 'marlin', 'shark']);
    expect(firstMetWith('biggame')).toEqual([]);
    expect(firstMetWith('chair')).toEqual([]);
  });

  it('needs a bigger rod for bigger sizes of a fish you already know', () => {
    expect(rodNeeded(lb(12))).toBe('boat'); // a Massive Peacock Bass
    expect(rodNeeded(lb(60))).toBe('boat'); // a Medium Arapaima
    expect(rodNeeded(lb(440))).toBe('biggame');
    expect(rodNeeded(lb(1400))).toBe('chair');
    // only the marlin and the shark ever need the fighting chair
    expect(ROSTER.filter((s) => s.capOz >= lb(1000)).map((s) => s.id).sort()).toEqual(['marlin', 'shark']);
  });
});

describe('boats', () => {
  it('go shore, row boat, sailboat, yacht', () => {
    expect(BOATS.map((b) => b.id)).toEqual(['shore', 'rowboat', 'sailboat', 'yacht']);
    expect(boatReaches('sailboat', 'rowboat')).toBe(true);
    expect(boatReaches('rowboat', 'sailboat')).toBe(false);
    expect(boatReaches('shore', 'shore')).toBe(true);
  });

  it('are earned by landing heavier fish', () => {
    const j = newJournal();
    expect(boatEarned(j)).toBe('shore');
    landFish(j, { id: 'a', species: 'bass', oz: 2, classIndex: 0 });
    expect(boatEarned(j)).toBe('shore');
    landFish(j, { id: 'b', species: 'snook', oz: 12, classIndex: 0 });
    expect(boatEarned(j)).toBe('rowboat');
    landFish(j, { id: 'c', species: 'tarpon', oz: lb(5), classIndex: 0 });
    expect(boatEarned(j)).toBe('sailboat');
    landFish(j, { id: 'd', species: 'catfish', oz: lb(65), classIndex: 1 });
    expect(boatEarned(j)).toBe('yacht');
  });

  it('can each be earned from the places the boat before it reaches, with a rod that can land the fish', () => {
    for (let i = 1; i < BOATS.length; i++) {
      const before: BoatId = BOATS[i - 1].id;
      const need = BOATS[i].earnedAtOz;
      const reachable = PLACES.filter((p) => boatReaches(before, p.boat)).flatMap((p) => p.fish);
      // some fish living there can weigh that much
      expect(reachable.some((id) => rulesFor(id).capOz >= need)).toBe(true);
    }
    // the row boat can be earned on the cane pole alone: a Baby snook from the home island
    expect(place('home').fish).toContain('snook');
    expect(canLand('cane', babyOz('snook'))).toBe(true);
    expect(babyOz('snook')).toBeGreaterThanOrEqual(BOATS[1].earnedAtOz);
  });
});

describe('places', () => {
  it('give every one of the twenty fish somewhere to live', () => {
    for (const s of ROSTER) expect(placesOf(s.id).length).toBeGreaterThan(0);
  });

  it('give every fish a home water it actually lives in', () => {
    for (const s of ROSTER) expect(placesOf(s.id)).toContain(HOME_WATER[s.id]);
  });

  it('start on the home island, on foot, with fish the cane pole can land', () => {
    const home = place('home');
    expect(home.boat).toBe('shore');
    for (const id of home.fish) expect(canLand('cane', babyOz(id))).toBe(true);
  });

  it('keep river fish in fresh water and sea fish in salt, except the shark, which goes up the river', () => {
    for (const p of PLACES) {
      if (p.water === 'mouth') continue;
      for (const id of p.fish) if (id !== 'shark') expect(rulesFor(id).water).toBe(p.water);
    }
    expect(placesOf('shark')).toEqual(expect.arrayContaining(['mangroves', 'bends', 'reef']));
  });
});

describe('what is in the water at a spot', () => {
  it('holds eight fish, all of species that live there', () => {
    const fish = fillSpot(newJournal(), 'channel', seeded(3), 'channel:1');
    expect(fish).toHaveLength(FISH_PER_SPOT);
    for (const f of fish) expect(place('channel').fish).toContain(f.species);
  });

  it('shows only Babies of a species you have never landed', () => {
    for (let seed = 0; seed < 30; seed++) {
      for (const f of fillSpot(newJournal(), 'bends', seeded(seed), `bends:${seed}`)) {
        expect(f.classIndex).toBe(0);
        expect(f.oz).toBe(babyOz(f.species));
      }
    }
  });

  it('shows bigger sizes only of the species you have landed', () => {
    const j = knowing('catfish');
    const rng = seeded(8);
    let bigCatfish = 0;
    for (let n = 0; n < 200; n++) {
      for (const f of fillSpot(j, 'bends', rng, `bends:${n}`)) {
        if (f.species === 'catfish') bigCatfish += f.classIndex > 0 ? 1 : 0;
        else expect(f.classIndex).toBe(0);
      }
    }
    expect(bigCatfish).toBeGreaterThan(100);
  });

  it('gives each fish an id that survives a reload, so a landed fish counts once', () => {
    const j = knowing('dorado');
    const a = fillSpot(j, 'channel', seeded(5), 'channel:2:day4');
    const b = fillSpot(j, 'channel', seeded(5), 'channel:2:day4');
    expect(b).toEqual(a);
    const card = landFish(j, a[0]);
    expect(card.counted).toBe(true);
    expect(landFish(j, b[0]).counted).toBe(false);
  });

  it('has a Massive in view about 1 visit in 5, and about every second visit in home water', () => {
    // dorado: home water is the main channel. Compare with payara's share there (not its... it is also home), so use the forest for payara.
    const j = knowing('payara', 'arowana', 'bass');
    const share = (placeId: 'forest' | 'channel', only: SpeciesId, journal: Journal): number => {
      const rng = seeded(77);
      let big = 0;
      let all = 0;
      for (let n = 0; n < 6000; n++) {
        for (const f of fillSpot(journal, placeId, rng, `${placeId}:${n}`)) {
          if (f.species !== only) continue;
          all++;
          if (rulesFor(only).classes[f.classIndex] === 'massive') big++;
        }
      }
      return big / all;
    };
    // payara in the forest (not its home water): the plain 3%
    const away = share('forest', 'payara', j);
    expect(away).toBeGreaterThan(0.024);
    expect(away).toBeLessThan(0.036);
    // payara in the main channel (its home water): three times that
    const home = share('channel', 'payara', knowing('payara', 'dorado', 'ray'));
    expect(home).toBeGreaterThan(0.08);
    expect(home).toBeLessThan(0.1);
    // with eight fish of one kind in view: 1 - 0.97^8 is about 1 in 5; 1 - 0.91^8 is about 1 in 2
    expect(1 - Math.pow(1 - 0.03, FISH_PER_SPOT)).toBeCloseTo(0.216, 2);
    expect(1 - Math.pow(1 - 0.09, FISH_PER_SPOT)).toBeCloseTo(0.53, 2);
  });
});
