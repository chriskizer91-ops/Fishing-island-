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
 *
 * THE LAPTOP EDITION'S OWN EXTRAS (this copy of `src/fish/form.ts` only; the catfish uses them all):
 * `hero` more points and a larger skin for the close-up build, `wet` a wet scaleless skin with fins the sun
 * shines through, `sculpt` bumps and folds pushed into the body's own shape, a fin's `shape` (its surface
 * written out as a function), a whisker's `wave` and `taper`.
 *
 * EXTRAS YOU CAN ASK FOR. Each is optional: leave it out and the fish is built
 * exactly as before. `lab/kitdemo.ts` uses all of them; render it with
 *   node tools/fish-look.mjs lab/kitdemo.ts adult plate jaw threeq mid swim-1
 * (`jaw` is a close view of the head from in front and below).
 *
 *   An open mouth with teeth: `head.mouth.open` (see `OpenMouth`).
 *     open: { gape: 22, inside: 0xb0605a, throat: 0x2a0e0e,
 *             teeth: [{ jaw: 'upper', from: 0.012, to: 0.1, n: 11, len: [0.007, 0.004] },
 *                     { jaw: 'lower', from: 0.02, to: 0.1, n: 10, len: [0.006, 0.0035] }],
 *             fangs: [{ jaw: 'lower', at: 0.016, len: 0.026, width: 0.28, curve: 0.45, lean: 8 }] }
 *     The lower jaw is cut free along `mouth.line` and turned down `gape` degrees about the
 *     corner of the mouth, so draw the mouth line where the lips meet, front to corner. Teeth
 *     are placed along that line in s (one row = `n` teeth each side). `gape: 0` keeps the mouth
 *     shut; then give the teeth `inset` below 0 and `splay` below 0 so they stand on the
 *     outside of the lips and show (the wolffish). The light 'swim' build keeps the open jaw
 *     and the fangs but leaves out the rows of small teeth.
 *   Whiskers: `head.barbels` (see `Barbel`), e.g. a pair from the corner of the mouth:
 *     { at: [0.05, 0], len: 0.16, r: 0.0024, dir: [0.6, 0.1, 0.7], droop: 0.35, trail: 0.5, colour: 0x3a3a30, tip: 0xb0a890 }
 *     and a single chin barbel: { at: [0.065, -1], centre: true, len: 0.045, r: 0.0017, dir: [0.3, -1, 0], colour: 0xd8d0c0 }.
 *     They trail and sway as the fish swims. A whisker rooted on the lower jaw drops with it.
 *   See-through fins: any fin's `opacity` (one number, or [base, edge]); and/or the painter's
 *     own alpha, e.g. `finPaint({ ..., see: { web: 0.25, ray: 0.95, edge: 0.15 } })` for a
 *     clear web between solid rays. A hand-written painter returns `alpha` in its `Skin`.
 *     It is drawn as a fine dither (each screen pixel of the fin either drawn solid or left
 *     out, against a fixed 4 x 4 pattern), so the fish still writes depth and needs no sorting,
 *     under the water's surface too. Close up on a low-resolution screen the pattern can show
 *     as a fine mesh; below about 0.3 the fin reads as clearly see-through.
 *   Thin separate spines: `spines: { until: 1, n: 12, depth: 0.45, sharp: 0.8 }` on a median
 *     fin, and paint them where the kit puts them (spine k at u = k * until / n), e.g. with
 *     `finPaint({ ..., spines: { until: 1, n: 12, col: 0xd0d4c4 } })`.
 *   Which scale: a body painter can read `p.scale.row` and `p.scale.col` (whole numbers).
 */
import type { C3, Pts } from '../../fish/paintkit';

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
  /**
   * Half the width seen from above, [s, half-width], in body lengths like `back` and `belly`.
   * It is HALF the full width. Species files usually write it as a share of the depth at that s
   * (`k * (top(s) - bottom(s))`, see `bass.ts`): then k = 0.5 makes the body as wide as it is deep
   * (round), 0.25 half as wide as deep (flat-sided).
   */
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
  /**
   * How it swims (optional). 'tail' (default): the body and tail sweep from side to side.
   * 'ripple': a ray. Waves run from front to back along the edges of a flat disc (the wider a
   * point is from the middle line, the more it rises and falls) and only the thin tail behind
   * about s = 0.45 sways from side to side.
   */
  swim?: 'tail' | 'ripple';
  /** Trophy marks of this one fish: scars, regrown scales. Painted over the skin. */
  marks?: Mark[];
  /** (laptop) How finely the close-up build is made, where it differs from the usual 'hero' (see `DetailSpec` in shape.ts). */
  hero?: Partial<{ tex: [number, number]; around: number; step: number; headStep: number; finCols: [number, number, number]; finRows: number[]; eye: [number, number]; whisker: [number, number] }>;
  /**
   * (laptop) A wet, scaleless skin: a clear film over it (`coat` 0..1, `gloss` its roughness) in which the sun glints.
   * The skin painters' `metal` then means something else: how much sunlight comes through from behind (thin fins).
   */
  wet?: { coat: number; gloss: number; glow: number };
  /** (laptop) How far the skin is pushed out from the smooth body at (s, up), body lengths. Keep it 0 on the ridges under the fins. */
  sculpt?: (s: number, up: number) => number;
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
    /** An open mouth with teeth (optional; leave out for a shut mouth drawn as a line). See `OpenMouth`. */
    open?: OpenMouth;
  };
  /** Whiskers (barbels): thin tapering strands rooted on the head. Optional. See `Barbel`. */
  barbels?: Barbel[];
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

/**
 * An open mouth. The lower jaw (everything below the mouth line, in front of
 * its corner) is cut free along `mouth.line` and swung down about the corner
 * of the mouth; the throat skin behind the corner stretches to follow. The
 * gap is lined with a mouth cavity painted `inside`, darkening to `throat`.
 * The upper jaw, snout and eye do not move.
 *
 * Draw the mouth line as for a shut mouth (from the front of the snout back to
 * the corner): it becomes the edge of both lips. The kit's lip band
 * (`lip`, `lipColour`) is painted along both edges, so keep `lip` small.
 */
export interface OpenMouth {
  /** How far the lower jaw drops, in degrees. 0 = shut (the teeth can still show over the lips); 10 = parted; 25 = wide open. */
  gape: number;
  /** Colour of the inside of the mouth (gums, palate, tongue). */
  inside: number;
  /** Colour deep in the throat (default: `inside` much darker). */
  throat?: number;
  /** How far the cavity reaches in behind the lips, as a share of the mouth's length (default 0.8). */
  depth?: number;
  /** Rows of teeth along the jaws. */
  teeth?: ToothRow[];
  /** Single big teeth (one each side), e.g. the payara's two lower fangs. */
  fangs?: Fang[];
}

/** What every tooth has: its shape and how it sits in the jaw. Lengths in body lengths. */
export interface ToothShape {
  /** Which jaw it grows from. Upper teeth point down, lower teeth up (before `lean` and `splay`). */
  jaw: 'upper' | 'lower';
  /** Width at the root, as a share of the length (default 0.4; 0.2 = a needle, 0.6 = a stubby cone). */
  width?: number;
  /** How much the tooth hooks back toward the throat along its length: 0 = straight, 1 = a strong hook (default 0.3). */
  curve?: number;
  /** Tilt in the side view, degrees: + toward the snout, - toward the throat (default 0: straight across the gap). */
  lean?: number;
  /** Tilt across, degrees: + leaning in toward the middle of the mouth, - leaning out over the lip (default 8). */
  splay?: number;
  /** How far inside the lip edge the root stands, body lengths (default 0.4 x the root's width). Negative = on the outside of the lip. */
  inset?: number;
  /** Colour (default ivory 0xece4cc). The root is tinted with the mouth's `inside` colour and the tip is a little see-through-pale. */
  colour?: number;
}

/** A row of teeth along one jaw, mirrored on both sides. */
export interface ToothRow extends ToothShape {
  /** Where the row runs, in s along the mouth line (front first). */
  from: number;
  to: number;
  /** Teeth in the row on EACH side. */
  n: number;
  /** Tooth length, body lengths: one number, or [at the front of the row, at the back]. */
  len: number | [number, number];
  /** How uneven the row is (lengths and spacing), 0..1 (default 0.25). */
  jitter?: number;
}

/** One big tooth each side. */
export interface Fang extends ToothShape {
  /** Where it stands, in s along the mouth line. */
  at: number;
  /** Length, body lengths. */
  len: number;
}

/**
 * A whisker (barbel): a thin tapering strand rooted on the head that trails
 * and sways a little as the fish swims. Mirrored on both sides unless
 * `centre` is set.
 */
export interface Barbel {
  /** Where its root is on the head, [s, up]. With `centre` only `s` and `up` = -1 (chin) or +1 (snout top) make sense. */
  at: Spot;
  /** A single barbel on the middle line (under the chin) instead of a pair. */
  centre?: boolean;
  /** Length along the strand, and radius at the root, body lengths. It tapers to a fine rounded tip. */
  len: number;
  r: number;
  /** Which way it leaves the head: [back, up, out from the body], as for paired fins (any length). */
  dir: [number, number, number];
  /** How much it bends down under its own weight along its length: 0 = stiff and straight, 1 = hangs (default 0.3). */
  droop?: number;
  /** How much it curves back toward the tail along its length, 0..1 (default 0.2). */
  trail?: number;
  /** Colour at the root, and at the tip (default: the root colour, lighter). */
  colour: number;
  tip?: number;
  /** How much it sways when the fish swims: 0 = rigid, 1 = usual (default 1). */
  sway?: number;
  /** (laptop) How far it wanders from a clean curve, 0..1 (default 0). */
  wave?: number;
  /** (laptop) Radius at the tip as a share of the root's (default 0.18), and how soon it thins (default 0.8; smaller = sooner). */
  taper?: [number, number];
}

/** What a fin is painted like. `finPaint` (in skin.ts) makes one from colours. */
export type FinPainter = (p: FinPoint) => Skin;

interface FinCommon {
  /** Number of rays drawn. */
  rays: number;
  /** Half the thickness at its fleshy base, body lengths. It tapers to a thin edge. */
  thick: number;
  paint: FinPainter;
  /**
   * See-through fin (optional; default solid). 0 = invisible .. 1 = solid. One number for the
   * whole fin, or [at the base, at the free edge]. Multiplies the painter's own `alpha` (see
   * `Skin.alpha`, and `finPaint`'s `see` for clearer web between the rays). Drawn by fine
   * dithering, so the fish still hides what is behind it in depth order (see the top of this file).
   */
  opacity?: number | [number, number];
  /**
   * (laptop) The whole fin written out as a surface, used instead of `edge` for its shape (`edge` is still needed for the
   * rest of the format): u along the base, v from the base (0) to the free edge (1). A median fin gives [s, height above
   * the ridge, sideways]; the tail [s, y from the middle of the stalk, sideways]; a paired fin [out along `dir`, across,
   * lift off its flat]. Draw notches between the rays by shortening it at v = 1.
   */
  shape?: (u: number, v: number) => [number, number, number];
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
  /**
   * Notches between hard spines over the front share `until` of the fin: `n` spines, the
   * edge dipping `depth` (a share of the height) between them. With `sharp` (0..1) each spine
   * is a thin spike standing above a membrane that dips in a curve between spines, on a mesh
   * fine enough to show every spine (close-up build); 1 = needle spikes, 0.5 = slim points.
   * Without `sharp` the notches are soft waves (a saw edge when there are many).
   */
  spines?: { until: number; n: number; depth: number; sharp?: number };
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
  /** Fins only: how solid the fin is here, 0 = clear .. 1 = solid (default 1). The body ignores it. */
  alpha?: number;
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
  /** Which scale this is: its row (0 on the belly line up to `rows` on the back line) and its number along the side (0 at `from`). Inside a regrown patch these count the small scales instead. */
  row: number;
  col: number;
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
