/**
 * The species format: what a fish file in `species/` has to say.
 *
 * A species is a list of size classes (3 or 5, smallest first) and ONE
 * description of the fish, written as a function of the class: `form(g)`.
 * Most of the description is the same for every class. Where the classes
 * differ, the number is written with one value per class, right where it is
 * used:
 *
 *     const depth = g.per(0.12, 0.14, 0.155, 0.18, 0.21);   // Baby .. Supermassive
 *     const eye = g.grow(0.0105, 0.008);                    // a straight line from smallest to largest
 *
 * so a fish that gets deeper, redder and scarred as it grows is still one
 * file with no copies. `species/arapaima.ts` is the pattern to follow.
 *
 * MEASURING. Everything is measured on the side view, head to the LEFT, in
 * shares of the total length (snout tip to tail tip = 1):
 *   s    how far back from the snout tip: 0 = snout tip, 1 = tip of the tail fin.
 *   y    height in the side view, in body lengths; 0 is the fish's long axis,
 *        up is positive. The back and belly outlines are drawn in (s, y).
 *   up   a place ON the side, as a share of the way from the belly line to the
 *        back line at that s: -1 = on the belly line, 0 = halfway, +1 = on the
 *        back line. Marks, eyes, fins and mouths are placed with (s, up), so
 *        they stay put when a class makes the body deeper.
 * Lengths in metres appear only as each class's `length`.
 */
import type { C3, Pts } from './paintkit';

// ---------------------------------------------------------------------------
// Classes and growth
// ---------------------------------------------------------------------------

export interface SizeClass {
  /** Name in the code: 'baby', 'adult', 'massive', ... */
  id: string;
  /** Name the player sees. */
  name: string;
  /** Snout to tail tip, in metres, for a fish at this class's landmark weight. */
  length: number;
  /** Its length on the owner's plate, in any unit (pixels). Only the lab uses it, to stack the classes the way the plate does. */
  drawn?: number;
}

/** Handed to `form`: which class is being built, and helpers to vary numbers by class. */
export interface Growth extends SizeClass {
  /** 0 for the smallest class, up to count - 1. */
  index: number;
  count: number;
  /** 0 for the smallest class, 1 for the largest. */
  t: number;
  /** One value per class, smallest first. Must be given exactly `count` values. */
  per<T>(...byClass: T[]): T;
  /** A straight line from the smallest class's value to the largest's. */
  grow(smallest: number, largest: number): number;
}

export interface SpeciesDef {
  /** The owner's name for the fish. */
  name: string;
  /** Smallest first. */
  classes: SizeClass[];
  /** The class to show when none is asked for (default: the middle one). */
  typical?: string;
  /** Describes the fish of one class. Called once per class; keep it free of side effects. */
  form: (g: Growth) => Form;
}

// ---------------------------------------------------------------------------
// The fish
// ---------------------------------------------------------------------------

/** A place on the side of the fish: [s, up]. */
export type Spot = [number, number];

export interface Form {
  // ---- the solid -----------------------------------------------------------
  /** Back outline in the side view, [s, y] from the snout to `tailBase`. */
  back: Pts;
  /** Belly outline, [s, y] (y is negative below the axis). */
  belly: Pts;
  /** Half the width seen from above, [s, half-width]. */
  width: Pts;
  /**
   * How square the cross-section is along the body, [s, n], for the half above
   * the widest line and the half below it: 2 = an oval, 3 to 4 = flat-topped
   * and boxy (a broad flat head), 1.6 = pinched to a ridge. Default 2.
   */
  boxTop?: Pts;
  boxBelly?: Pts;
  /** The rounded tip of the snout: how far back the rounding reaches, and 0.5 = round .. 1 = pointed. */
  snout: { len: number; round: number };
  /** Where the body ends and the tail fin begins. */
  tailBase: number;

  head: Head;
  fins: {
    /** Fins on the back or belly ridge (dorsal, anal, adipose). */
    median: MedianFin[];
    tail: TailFin;
    /** Fins that come in pairs, one each side (pectoral, pelvic). */
    paired: PairedFin[];
  };

  // ---- the surface -----------------------------------------------------------
  /** The scale pattern behind the head. The kit lays the scales out and hands each skin point its scale. */
  scales: ScaleSpec;
  skin: {
    /** The bony head, in front of `head.edge`. `p.scale` is null here. */
    head: (p: BodyPoint) => Skin;
    /** The scaled body. `p.scale` is the scale this point is on. */
    body: (p: BodyPoint) => Skin;
  };
  /** Trophy marks of this one fish: scars, regrown scales. Painted over the skin. */
  marks?: Mark[];
}

export interface Head {
  /**
   * The rear edge of the head, [up, s] from the throat (up = -1) to the nape
   * (up = +1): bone in front of it, scales behind. Its middle part is the rear
   * edge of the gill cover.
   */
  edge: Pts;
  /** The gill cover's free rim: how far it stands proud of the body (body lengths), and between which `up` it is a loose flap. */
  gill: { lift: number; from: number; to: number };
  mouth: {
    /** The mouth line, [s, up] from the front of the snout to the corner of the mouth. */
    line: Pts;
    /** Width of the lips either side of the line, body lengths. */
    lip: number;
    lipColour: number;
    /** How deep the mouth line is cut in (body lengths). */
    cut: number;
  };
  eye: {
    at: Spot;
    /** Radius, body lengths. */
    r: number;
    /** The pupil's share of the radius. */
    pupil: number;
    iris: number;
    /** The thin bright ring round the pupil. */
    ring: number;
  };
  nostrils: { at: Spot; r: number }[];
}

/** What a fin is painted like. `finPaint` (in skin.ts) makes one from colours. */
export type FinPainter = (p: FinPoint) => Skin;

interface FinCommon {
  /** Number of rays drawn. */
  rays: number;
  /** Half the thickness at its fleshy base, body lengths. It tapers to a thin edge. */
  thick: number;
  paint: FinPainter;
}

export interface MedianFin extends FinCommon {
  name: string;
  on: 'back' | 'belly';
  /** Where its base runs along the ridge. */
  from: number;
  to: number;
  /**
   * Its free edge, [s, height above the ridge], from the front of the base to
   * the back of it. The outline may hang over past the end of the base (a
   * rounded rear lobe): just draw it.
   */
  edge: Pts;
  /** How much the rays lean back: 0 = upright, 0.5 = strongly swept. */
  rake: number;
  /** Notches between hard spines over the front share of the fin. */
  spines?: { until: number; n: number; depth: number };
}

export interface TailFin extends FinCommon {
  /** Where its rays start (a little in front of `tailBase`, inside the tail stalk). */
  root: number;
  /**
   * Its outline, [s, y] with y measured from the middle of the tail stalk,
   * from the lower corner of the stalk round the trailing edge to the upper
   * corner. A fan, a fork or a crescent: just draw it.
   */
  edge: Pts;
}

export interface PairedFin extends FinCommon {
  name: string;
  /** The two ends of its base on the side of the body. */
  base: [Spot, Spot];
  /** Which way it points: [back, up, out from the body]. */
  dir: [number, number, number];
  /**
   * Its outline in its own flat, [along, across] in body lengths: `along` is
   * the distance out from the base the way it points, `across` runs from the
   * first end of the base (negative) to the second (positive).
   */
  edge: Pts;
}

export interface ScaleSpec {
  /** Scales counted along the side from `from` to `to`. */
  along: number;
  /** Rows counted from the belly line up to the back line (a whole number). */
  rows: number;
  from: number;
  to: number;
  /** How much shorter the scales are at the tail than at the front: 0.2 = a fifth shorter. */
  shrink?: number;
  /** How much smaller the rows are on the belly and back ridges than on the middle of the side (default 0.15).
   *  Below zero makes them larger instead, so the rows look evenly spaced in a side view, where the
   *  ridges are seen edge-on. */
  pinch?: number;
  /** A scale's plate: half its length and half its height, in units of the spacing. Bigger = more overlap.
   *  Default [1, 0.85]: tall rounded arcs, each showing one spacing of its length. [1.1, 0.7] = long tongues.
   *  Height at most 1. */
  lap?: [number, number];
  /** Height of a scale's rear step over the next scale, as a share of the scale's length. */
  relief?: number;
  /** How uneven the scales are (0 = a perfect grid). */
  jitter?: number;
  seed?: number;
}

// ---------------------------------------------------------------------------
// Painting
// ---------------------------------------------------------------------------

/** What the skin is like at one point. */
export interface Skin {
  /** Colour, sRGB 0..1 (use `srgb(0x6b6a3a)`). */
  col: C3;
  /** Relief: height above the smooth body, in body lengths. Becomes the bumps the light catches. */
  h: number;
  /** 0 = mirror smooth, 1 = chalky. */
  rough: number;
  /** 0 = skin or bone, 1 = polished metal. Fish scales: about 0.2 to 0.5. */
  metal: number;
}

/** A point on the body, handed to the skin painters. The same object is reused: do not keep it. */
export interface BodyPoint {
  s: number;
  /** -1 on the belly line .. +1 on the back line (see the top of this file). */
  up: number;
  /** Share of the way round the body from the belly's midline (0) to the back's midline (1), measured on the skin. */
  q: number;
  /** Where the point is in space, in body lengths: x toward the head, y up, z out from the middle (always positive). Use for noise that must not stretch. */
  x: number;
  y: number;
  z: number;
  /** Size of one texture dot here, in body lengths: make painted edges at least this soft. */
  px: number;
  /** The scale this point is on (null on the head). */
  scale: ScaleSample | null;
}

/** The scale a body point lies on. The same object is reused: do not keep it. */
export interface ScaleSample {
  /** Across the scale from front to back: 0 at its middle, +1 at its free rear rim. */
  lx: number;
  /** Across the scale from its lower side (-1) to its upper side (+1). */
  ly: number;
  /** 0 at the scale's middle .. 1 on its rim. */
  d: number;
  /** 0..1: how deep this point is in the shadow under the rim of the scale in front. */
  under: number;
  /** A random number 0..1 that belongs to this one scale. */
  id: number;
  /** Where the scale's middle is: its s and its up. Colour by these so a scale is one colour decision. */
  cs: number;
  cup: number;
  /** The scale's relief here (body lengths): add it to `Skin.h`. */
  h: number;
  /** Size of a texture dot in the units of `d`: make painted edges on the scale at least this soft. */
  aa: number;
  /** 0..1 inside a patch of regrown scales (a trophy mark). */
  regrown: number;
}

/** A point on a fin, handed to the fin painter. Reused: do not keep it. */
export interface FinPoint {
  /** Along the base: 0 at the front (or lower) end, 1 at the back (or upper) end. */
  u: number;
  /** 0 at the base .. 1 at the free edge. */
  v: number;
  /** Number of rays in this fin. */
  rays: number;
  /** Size of a texture dot, in the units of u and of v. */
  du: number;
  dv: number;
  /** Length of the fin's base and of the ray through this point, in body lengths. */
  span: number;
  len: number;
}

// ---------------------------------------------------------------------------
// Trophy marks
// ---------------------------------------------------------------------------

/** Which side a mark is on. 'left' is the side the plates show (head to the left). */
export type MarkSide = 'left' | 'right' | 'both';

export type Mark =
  | {
      kind: 'scar';
      /** A healed slash from one spot to another. */
      from: Spot;
      to: Spot;
      /** Width, body lengths. */
      width: number;
      colour?: number;
      side?: MarkSide;
    }
  | {
      kind: 'regrown';
      /** A patch of smaller, paler, uneven scales that grew back over an old wound. */
      at: Spot;
      /** Half its size: [along the body in s, up the side in `up`]. */
      size: [number, number];
      colour?: number;
      side?: MarkSide;
    };

/** A healed scar (a pale slash with a thin dark edge). */
export const scar = (from: Spot, to: Spot, width: number, colour?: number, side?: MarkSide): Mark => ({ kind: 'scar', from, to, width, colour, side });
/** A patch of regrown scales. */
export const regrown = (at: Spot, size: [number, number], colour?: number, side?: MarkSide): Mark => ({ kind: 'regrown', at, size, colour, side });

/** Builds the `Growth` handed to `form` for class number `index`. */
export function growthOf(def: SpeciesDef, index: number): Growth {
  const c = def.classes[index];
  const count = def.classes.length;
  const t = count > 1 ? index / (count - 1) : 0;
  return {
    ...c,
    index,
    count,
    t,
    per: <T>(...byClass: T[]): T => {
      if (byClass.length !== count) throw new Error(`fish: per() was given ${byClass.length} values for ${count} classes`);
      return byClass[index];
    },
    grow: (a: number, b: number): number => a + (b - a) * t,
  };
}
