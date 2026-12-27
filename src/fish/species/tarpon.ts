/**
 * Silverking Tarpon (real model: the Atlantic tarpon, Megalops atlanticus).
 * Modelled from the owner's pictures in `reference/tarpon/` (one per class, head to the left).
 *
 * What the pictures show, and how it changes with size:
 *   Baby     slim (deepest 0.18 of its length), a shorter head, bright clean silver, a narrow olive back.
 *   Adult    much deeper (0.24), a longer head and bigger jaw, a broader olive-green back with gold glints.
 *   Massive  the adult's outline with a deeper belly, a darker bronze-green back with more gold, crinkled
 *            and mottled silver, a patch of small dull regrown scales low on the flank behind the middle,
 *            and a healed hook scar running back from the corner of the mouth.
 * All three: very large mirror-silver plate scales, each with a bright glint and a thin dark rim; a huge
 * upturned mouth whose heavy lower jaw juts in front of the snout; a long upper jaw bone reaching back
 * under the eye; a big eye in a silver ring; one sickle-shaped dorsal fin whose last ray trails out as a
 * long thread; a sickle-shaped anal fin with a long low rear lobe; a deeply forked tail; dusky grey fins.
 *
 * The pictures show the mouth open, and so does the model: the heavy lower jaw is dropped a little about the
 * corner of the mouth, so the upturned bucket mouth shows (the kit's `mouth.open`). The head is modelled in
 * soft relief, plate by plate (lower jaw, upper jaw bone, cheek, the bones of the gill cover), with no lines
 * drawn on it: the plates are domed and meet in soft creases, and their silver is a crinkled foil of small
 * flakes of colour.
 *
 * THE THREAD. The kit makes every fin as a filled sheet between the body and the fin's outline, so a free
 * thread from the tip of the dorsal (as in the pictures) would come out as a sail. Here it is a separate,
 * very thin fin whose rays all start at one point (the rear end of the dorsal's base), drawn as a nearly
 * straight line from there back and up to where the pictures put its tip. See `thread` below.
 *
 * Laid out like `bass.ts`: classes, what changes with size, the solid, the skin. Places are written as
 * (s, y) measured on the pictures (y = 0 at the tip of the lower jaw) and turned into the kit's (s, up).
 */
import { cells3, fbm, hash, mix, mixC, mulC, noise, noise3, ramp, smooth, spline, srgb, type C3, type Pts } from '../paintkit';
import { type BodyPoint, type FinPainter, type FinPoint, type Skin, type SpeciesDef } from '../form';
import { finPaint } from '../skin';

/** Stations along the body where the outline was measured on the three pictures. */
const ST = [0, 0.01, 0.02, 0.03, 0.04, 0.06, 0.08, 0.1, 0.12, 0.15, 0.18, 0.22, 0.26, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.74, 0.78, 0.82];
/** Where the scaled body ends and the tail fin's rays begin (the fleshy, scaled root of the tail). */
const TAIL_BASE = 0.865;
/** Scales counted along the side (about 40 on the adult picture). */
const SCALES_ALONG = 40;
/** Height of the back above the tip of the lower jaw, [baby, adult, massive], at each station, then at TAIL_BASE. */
const TOP: [number, number, number][] = [
  [0.012, 0.014, 0.012],
  [0.02, 0.023, 0.021],
  [0.027, 0.031, 0.028],
  [0.031, 0.036, 0.032],
  [0.031, 0.0365, 0.0322],
  [0.032, 0.0365, 0.0333],
  [0.0364, 0.0397, 0.0365],
  [0.0403, 0.0449, 0.043],
  [0.0443, 0.0523, 0.0505],
  [0.0516, 0.0638, 0.0634],
  [0.058, 0.0754, 0.0768],
  [0.0649, 0.088, 0.0902],
  [0.07, 0.098, 0.099],
  [0.0738, 0.1054, 0.1069],
  [0.0762, 0.1106, 0.1106],
  [0.0767, 0.1132, 0.1122],
  [0.0772, 0.1138, 0.1122],
  [0.076, 0.112, 0.111],
  [0.07, 0.108, 0.107],
  [0.059, 0.1033, 0.0967],
  [0.0492, 0.0843, 0.08],
  [0.0394, 0.0717, 0.065],
  [0.031, 0.0612, 0.0521],
  [0.0236, 0.0507, 0.0397],
  [0.0202, 0.0449, 0.0322],
  [0.026, 0.05, 0.038],
];
/** Height of the belly line (negative: below the tip of the lower jaw). */
const BOT: [number, number, number][] = [
  [-0.004, -0.004, -0.005],
  [-0.0197, -0.0223, -0.0247],
  [-0.031, -0.0355, -0.0376],
  [-0.04, -0.046, -0.0483],
  [-0.047, -0.0544, -0.0564],
  [-0.0595, -0.0686, -0.072],
  [-0.0684, -0.0791, -0.0827],
  [-0.0753, -0.087, -0.0908],
  [-0.0807, -0.0938, -0.0977],
  [-0.0866, -0.1017, -0.1058],
  [-0.0925, -0.108, -0.1128],
  [-0.0994, -0.1148, -0.1203],
  [-0.102, -0.12, -0.125],
  [-0.105, -0.1235, -0.128],
  [-0.106, -0.1248, -0.1284],
  [-0.105, -0.1253, -0.13],
  [-0.1, -0.1225, -0.128],
  [-0.0935, -0.1185, -0.1235],
  [-0.0895, -0.1127, -0.1171],
  [-0.0846, -0.1043, -0.1058],
  [-0.076, -0.09, -0.092],
  [-0.064, -0.067, -0.07],
  [-0.05, -0.047, -0.052],
  [-0.043, -0.035, -0.0403],
  [-0.0448, -0.037, -0.0424],
  [-0.05, -0.043, -0.049],
];
const outlineOf = (rows: [number, number, number][], k: number): Pts => [...ST, TAIL_BASE].map((s, i) => [s, rows[i][k]] as [number, number]);
/** The adult's outline: the head's plates were traced on the adult and are carried to the other classes by `up`. */
const A_TOP = spline(outlineOf(TOP, 1));
const A_BOT = spline(outlineOf(BOT, 1));
const A_GILL = 0.23;

export const TARPON: SpeciesDef = {
  name: 'Silverking Tarpon',
  // Lengths are proposals for a tarpon of each class's landmark weight (5 lb, 25 lb, 220 lb), snout to the
  // tips of the tail, from the real fish's length-to-weight curve (a 220 lb tarpon is about 2.15 m to the fork).
  // The owner's three pictures are each drawn to fill the frame, so the classes are stacked to true scale.
  classes: [
    { id: 'baby', name: 'Baby', length: 0.75 },
    { id: 'adult', name: 'Adult', length: 1.25 },
    { id: 'massive', name: 'Massive', length: 2.35 },
  ],

  form: (g) => {
    const k = g.index;
    // =====================================================================
    // 1. What changes with size (measured on the three pictures)
    // =====================================================================
    /** The rear edge of the gill cover. The baby's head is shorter for its length. */
    const gill = g.per(0.2, 0.23, 0.222);
    const hk = gill / A_GILL;
    /** The eye: where (s, y) and its radius (the iris and its dark rim; the silver ring round it is painted). */
    const eyeS = g.per(0.0927, 0.099, 0.098);
    const eyeY = g.per(0.014, 0.0207, 0.017);
    const eyeR = g.per(0.0108, 0.0128, 0.0124);
    /** The corner of the mouth, at the rounded end of the long upper jaw bone. */
    const mouthEndS = g.per(0.1, 0.109, 0.105);
    const mouthEndY = g.per(-0.05, -0.057, -0.057);
    /** The dorsal fin: start of its base, its tip (s and height above the back), end of its base. */
    const dFrom = g.per(0.462, 0.475, 0.4725);
    const dTipS = g.per(0.58, 0.582, 0.5825);
    const dH = g.per(0.08, 0.079, 0.074);
    const dTo = g.per(0.598, 0.61, 0.602);
    /** Where the thread ends: s and height y. */
    const threadS = g.per(0.75, 0.728, 0.736);
    const threadY = g.per(0.131, 0.174, 0.165);
    /** The anal fin: start of its base, its tip (s, depth below the belly), and how far its low rear lobe trails. */
    const aFrom = g.per(0.614, 0.6075, 0.628);
    const aTipS = g.per(0.695, 0.695, 0.716);
    const aH = g.per(0.088, 0.114, 0.116);
    const aLobe = g.per(0.743, 0.766, 0.764);
    /** The tail fin: upper and lower lobe heights from the middle of the stalk. */
    const lobeUp = g.per(0.117, 0.141, 0.136);
    const lobeLow = g.per(0.131, 0.156, 0.154);
    /** The paired fins: pectoral size and how deep its lower corner hangs; pelvic place and size. */
    const pect = g.per(0.97, 1, 1.07);
    const pectLow = g.per(0.72, 1, 1);
    const pelvS = g.per(0.415, 0.399, 0.41);
    const pelv = g.per(0.84, 1, 1.03);
    /** Scales: counted along the side, and rows round one side (the scales are about the same size for
     *  the fish's length in every class, so the slimmer baby has fewer rows). */
    const scaleRows = g.per(8, 10, 10);
    /** Where the olive back gives way to the silver (in `up`): the baby's back band is narrow. */
    const bandUp = g.per(0.6, 0.58, 0.6);
    /** How crinkled and mottled the silver is (the Massive's scales are old and worn). */
    const crinkle = g.per(0.2, 0.35, 0.85);
    /** How far the lower jaw is dropped, degrees (the bucket mouth a little open, as in the pictures). */
    const gape = g.per(8, 9, 10);
    /** How much gold and bronze there is in the back (the Massive's back is bronze green). */
    const bronze = g.per(0.35, 0.5, 0.85);

    // =====================================================================
    // 2. The solid
    // =====================================================================
    const back = outlineOf(TOP, k);
    const belly = outlineOf(BOT, k);
    const top = spline(back);
    const bottom = spline(belly);
    const cen = (s: number): number => 0.5 * (top(s) + bottom(s));
    const hh = (s: number): number => Math.max(0.003, 0.5 * (top(s) - bottom(s)));
    /** Turns a height y at s into the kit's `up` (-1 belly line .. +1 back line). */
    const upOf = (s: number, y: number): number => (y - cen(s)) / hh(s);
    /** Carries a point traced on the adult's head to this class: s grows with the head, the height keeps its `up`. */
    const fromAdult = (s: number, y: number): [number, number] => {
      const up = (2 * y - A_TOP(s) - A_BOT(s)) / (A_TOP(s) - A_BOT(s));
      const s2 = s * hk;
      return [s2, cen(s2) + up * hh(s2)];
    };
    const adultLine = (pts: Pts): Pts => pts.map(([s, y]) => fromAdult(s, y));

    // From above (from the real fish): half the width as a share of the depth. A flat-sided fish, the full
    // width a little under half the depth; the broad lower jaw makes the front of the head a little wider.
    const WIDE: Pts = [[0, 0.36], [0.03, 0.34], [0.08, 0.3], [0.15, 0.27], [0.22, 0.25], [0.3, 0.24], [0.4, 0.23], [0.5, 0.22], [0.6, 0.21], [0.7, 0.205], [0.78, 0.21], [0.82, 0.2], [TAIL_BASE, 0.14]];
    const width: Pts = WIDE.map(([s, w]) => [s, w * (top(s) - bottom(s))]);

    /** The mouth line: the lower edge of the long upper jaw bone, from the top of the jutting chin back and
     *  down to the corner of the mouth below and behind the eye. */
    // (it starts on the very top of the chin, so the whole chin drops with the jaw and the short upper jaw
    // ends in a wedge set back above it)
    const mouthYs: Pts = [
      [0.002, top(0.002)],
      [0.013, top(0.013)],
      [0.019, top(0.019) - 0.008],
      [0.03, 0.0],
      [0.05, -0.015],
      [0.08, -0.035],
      [mouthEndS, mouthEndY],
    ];
    const mouthLine: Pts = mouthYs.map(([s, y]) => [s, upOf(s, y)]);
    const mouthY = spline(mouthYs);
    /** The rear edge of the gill cover, throat (up -1) to nape (up +1). */
    const coverEdge: Pts = [
      [-1, gill - 0.085],
      [-0.8, gill - 0.036],
      [-0.45, gill - 0.008],
      [0, gill],
      [0.4, gill - 0.008],
      [0.7, gill - 0.026],
      [1, gill - 0.042],
    ];
    const coverS = spline(coverEdge);

    // The bones of the head, traced on the adult picture as (s, y).
    /** The upper edge of the long upper jaw bone (maxilla), from the snout to its rounded end at the corner of the mouth. */
    const MAX_TOP = adultLine([[0.027, 0.031], [0.05, 0.021], [0.083, -0.004], [0.104, -0.035], [0.111, -0.051], [0.109, -0.058]]);
    /** The rear edge of the bones under and behind the eye. */
    const ORBIT_BACK = adultLine([[0.111, -0.052], [0.118, -0.04], [0.115, -0.012], [0.117, 0.016], [0.125, 0.036], [0.135, 0.045]]);
    /** The preopercle: an L, down the front of the gill cover and forward along its foot. */
    const PREOP = adultLine([[0.149, 0.04], [0.162, 0.022], [0.168, 0.0], [0.169, -0.033], [0.163, -0.057], [0.147, -0.072], [0.124, -0.076]]);
    /** The fine pink canal line inside the preopercle (painted pink in all three pictures). */
    const CANAL = adultLine([[0.112, -0.056], [0.128, -0.05], [0.145, -0.038], [0.158, -0.022]]);
    /** The lower margin of the lower jaw plate, from the chin back under the corner of the mouth. */
    const JAW_FOOT = adultLine([[0.006, -0.006], [0.034, -0.039], [0.078, -0.061], [0.112, -0.071], [0.13, -0.078]]);
    /** The gill membranes: arcs along the throat from under the jaw back to the foot of the gill cover. */
    const BRANCH = [0, 1, 2, 3, 4, 5, 6].map((i) => adultLine([[0.118 + 0.003 * i, -0.079 - 0.0042 * i], [0.16, -0.077 - 0.0048 * i], [0.195, -0.071 - 0.0052 * i], [0.222, -0.061 - 0.0058 * i]]));
    /** The rear edge of the preopercle: the band between it and PREOP is the raised bone in front of the gill cover. */
    const PREOP_B = adultLine([[0.159, 0.043], [0.173, 0.023], [0.179, 0.0], [0.18, -0.035], [0.173, -0.064], [0.154, -0.082], [0.126, -0.086]]);
    /** The seam across the lower gill cover (the subopercle below it). */
    const SUBOP = adultLine([[0.174, -0.06], [0.188, -0.069], [0.204, -0.072], [0.217, -0.068], [0.228, -0.057]]);

    // ---- fins ----
    const dorsalEdge: Pts = [
      [dFrom, 0],
      [mix(dFrom, dTipS, 0.3), 0.33 * dH],
      [mix(dFrom, dTipS, 0.6), 0.66 * dH],
      [mix(dFrom, dTipS, 0.85), 0.91 * dH],
      [dTipS - 0.002, 0.995 * dH],
      [dTipS + 0.001, dH],
      // the deeply hollow trailing edge, then a low strip along the back to the end of the base
      [dTipS - 0.006, 0.85 * dH],
      [dTipS - 0.012, 0.62 * dH],
      [dTipS - 0.015, 0.45 * dH],
      [dTipS - 0.012, 0.28 * dH],
      [dTipS - 0.003, 0.13 * dH],
      [dTipS + 0.008, 0.05 * dH],
      [dTo, 0],
    ];
    /**
     * The thread: the dorsal's last ray. A separate fin whose base is a short stretch of the back under the
     * dorsal, so all its rays start from one place; its outline runs out along the thread and back a hair's
     * breadth away, so the sheet between them is no wider than the thread. It must stay close to a straight
     * line from its root, or the sheet shows. Its first part runs inside the dorsal (hidden there, being
     * thinner), so it seems to spring from the hollow of the dorsal's trailing edge.
     */
    const threadRoot = mix(dFrom, dTipS, 0.62);
    const threadEdge: Pts = [];
    {
      const s0 = threadRoot;
      const y0 = top(s0) - 0.002;
      const N = 16;
      const at = (t: number): [number, number] => {
        const s = mix(s0, threadS, t);
        // a gentle sag in its outer half, as in the pictures
        const y = mix(y0, threadY, t) + 0.008 * Math.sin(Math.PI * t) - 0.004 * Math.sin(Math.PI * smooth(0.45, 1, t));
        return [s, y];
      };
      const w = (t: number): number => mix(0.0028, 0.0007, t);
      threadEdge.push([s0 - 0.004, 0]);
      for (let i = 1; i <= N; i++) {
        const t = i / N;
        const [s, y] = at(t);
        threadEdge.push([s, y - top(Math.min(s, TAIL_BASE)) + 0.5 * w(t)]);
      }
      for (let i = N; i >= 1; i--) {
        const t = i / N;
        const [s, y] = at(t);
        threadEdge.push([s - 0.0012 * (1 - t), y - top(Math.min(s, TAIL_BASE)) - 0.5 * w(t)]);
      }
      threadEdge.push([s0, 0]);
    }
    const analEdge: Pts = [
      [aFrom, 0],
      [mix(aFrom, aTipS, 0.31), 0.28 * aH],
      [mix(aFrom, aTipS, 0.63), 0.64 * aH],
      [aTipS - 0.006, 0.95 * aH],
      [aTipS, aH],
      [aTipS - 0.004, 0.83 * aH],
      [aTipS - 0.002, 0.57 * aH],
      [aTipS + 0.006, 0.34 * aH],
      [aTipS + 0.024, 0.2 * aH],
      [aTipS + 0.05, 0.11 * aH],
      [aLobe, 0.055 * aH],
      [aLobe - 0.006, 0.02 * aH],
      [aLobe - 0.016, 0],
    ];
    /** The tail: a deep fork, long pointed lobes, the lower a little the longer; edges in shares of the lobes. */
    const tailRoot = 0.835;
    const halfStalk = 0.5 * (top(tailRoot) - bottom(tailRoot));
    const tailEdge: Pts = [
      [tailRoot, -halfStalk],
      [0.86, -0.33 * lobeLow],
      [0.904, -0.55 * lobeLow],
      [0.952, -0.82 * lobeLow],
      [0.985, -0.96 * lobeLow],
      [0.999, -lobeLow],
      [0.978, -0.74 * lobeLow],
      [0.952, -0.43 * lobeLow],
      [0.93, -0.16 * lobeLow],
      [0.92, -0.005],
      [0.926, 0.13 * lobeUp],
      [0.945, 0.37 * lobeUp],
      [0.968, 0.67 * lobeUp],
      [0.99, 0.93 * lobeUp],
      [0.998, lobeUp],
      [0.98, 0.95 * lobeUp],
      [0.952, 0.86 * lobeUp],
      [0.904, 0.63 * lobeUp],
      [0.86, 0.37 * lobeUp],
      [tailRoot, halfStalk],
    ];

    // Fin colours from the pictures: a dusky grey-brown web, darker brown rays with silvery streaks.
    const FIN = { web: g.per(0x9c8e7a, 0x968874, 0x988a72), ray: g.per(0x56483a, 0x524436, 0x564634), sheen: g.per(0xb8b2a6, 0xb4aea2, 0xb8b0a0), pale: g.per(0xccc4b4, 0xc8c0ae, 0xc6bca8) };
    const DORSAL = tarponFin({ ...FIN, seed: 3, lead: 0.8 });
    const ANAL = tarponFin({ ...FIN, seed: 5, lead: 0.5 });
    const TAIL = tarponFin({ ...FIN, seed: 7, dark: 0.25 });
    const PECT = tarponFin({ ...FIN, seed: 11, lead: 0.6 });
    const PELV = tarponFin({ ...FIN, seed: 13, lead: 0.5 });
    const THREAD = threadPaint(g.per(0x4e4a3c, 0x4c4a3a, 0x504a36));

    // =====================================================================
    // 3. The skin
    // =====================================================================
    const C = srgb;
    // The back: dark olive green, each scale glinting teal or gold with a gold edge.
    const BACK_TOP = C(g.per(0x262818, 0x1e2414, 0x222210));
    const OLIVE = C(g.per(0x3e4224, 0x343e1e, 0x383a16));
    const TEAL = C(g.per(0x1c4a44, 0x18483f, 0x1e4636));
    const GOLD = C(g.per(0x9a8440, 0xa08a3c, 0xa8822c));
    const BRONZE = C(g.per(0xb8a466, 0xb8a05e, 0xbc9a4c));
    // The silver: bright pearly plates, each with a pastel tint of its own; the belly warm cream-white.
    const SILVER_HI = C(g.per(0xeeeef0, 0xeaeaee, 0xe8e8e8));
    const SILVER = C(g.per(0xdcdde2, 0xd6d8e0, 0xd4d6d8));
    const SILVER_LO = C(g.per(0xe0dee0, 0xdcdadc, 0xd8d6d4));
    const BELLY = C(g.per(0xece6da, 0xeae2d4, 0xe2d8c6));
    const TINTS = [C(0xe8d0dc), C(0xd8cce8), C(0xc8d8ee), C(0xece0b8), C(0xd6e6e4)]; // pink, lilac, pale blue, pale gold, pale green
    const GLINT = C(0xffffff);
    /** The drift of colour over the silver: pale blue, lilac, pink, pale gold, pale green and back. */
    const FLOW = [TINTS[2], TINTS[1], TINTS[0], TINTS[3], TINTS[4], TINTS[2]];
    const RIM = C(g.per(0x9a9080, 0x948a78, 0x8c826e)); // a soft warm grey hairline
    const RIM_GOLD = C(g.per(0xd8c48c, 0xd4bc80, 0xd4b470));
    const FIN_ROOT = C(g.per(0xb0a898, 0xaca494, 0xaca290));
    const G = 1200; // fineness of the grain
    /** The scales' own relief (the kit's adds growth rings the pictures do not have): about the spacing of a scale. */
    const SC_FROM = gill - 0.03;
    const pitchAt = (s: number): number => ((TAIL_BASE - SC_FROM) / SCALES_ALONG) * (1 - 0.28 * smooth(SC_FROM, TAIL_BASE, s));

    /** The Massive's old wound (null on the others): where, and its half size in s and in up. */
    const WOUND = g.per(null, null, { s: 0.665, up: upOf(0.665, -0.006), rs: 0.04, ru: 0.32 });
    const WOUND_C = C(0xbcb6ac);

    const body = (p: BodyPoint): Skin => {
      const sc = p.scale!;
      const { lx, ly, d, aa, id } = sc;
      const s = p.s;
      const h = mix(sc.cup, p.up, 0.3);
      const cloud = fbm(p.x * 8, (p.y + 0.5 * p.z) * 8, 3, 3);
      const cloud2 = fbm(p.x * 22 + 5, (p.y + 0.5 * p.z) * 22, 7, 3);
      const grain = noise3(p.x * G, p.y * G, p.z * G, 3);
      const fine = smooth(0.0016, 0.0005, p.px);
      /** 1 where the texture is fine enough to draw a hairline (close-up build), toward 0 in the light swim build. */
      const sharp = smooth(0.16, 0.05, aa);

      // How far into the olive back this scale is: decided by the scale's own place, grading over about two rows.
      const bandAt = bandUp + 0.04 * (cloud - 0.5) + 0.04 * smooth(0.55, 0.8, s) - 0.04 * smooth(0.3, 0.2, s);
      const hc = sc.cup + 0.04 * (id - 0.5);
      const backness = smooth(bandAt - 0.22, bandAt + 0.12, hc);
      const topness = smooth(bandAt + 0.12, 1, hc);

      // The silver, band by band: bright upper flank, pearly middle, paler lower side, warm creamy belly.
      let col: C3 = mixC(SILVER, SILVER_HI, smooth(-0.1, 0.35, h) * smooth(bandAt, bandAt - 0.35, h));
      col = mixC(col, SILVER_LO, smooth(-0.2, -0.6, h));
      col = mixC(col, BELLY, smooth(-0.6, -0.95, h));
      // The pastel colour flows over the scales in broad drifts (as light does over polished silver) rather than
      // jumping from scale to scale; each scale only nudges it a little, and is a little brighter or duller.
      const flow = fbm(p.x * 7 + 11, (p.y + 0.5 * p.z) * 7, 19, 3) + 0.35 * (cloud2 - 0.5) + 0.06 * (id - 0.5);
      col = mixC(col, ramp(FLOW, smooth(0.22, 0.78, flow)), (0.34 + 0.16 * cloud2) * (1 - 0.6 * smooth(-0.6, -0.95, h)));
      col = mulC(col, 0.95 + 0.07 * id + 0.05 * (cloud - 0.5));
      // The tint shifts a little across the plate too, like mother of pearl.
      const shift = fbm(lx * 1.4 + id * 29, ly * 1.4 + id * 13, 41, 2);
      col = mixC(col, shift > 0.5 ? TINTS[(Math.floor(id * 5) + 2) % 5] : TINTS[(Math.floor(id * 5) + 4) % 5], 0.12 * smooth(0.05, 0.25, Math.abs(shift - 0.5)));
      // The mirror: a bright glint across the front middle of each scale, strongest in broad bright bands.
      const gx = (lx + 0.2 + 0.2 * (id - 0.5)) / 0.8;
      const gy = ly / 0.75;
      const gd = Math.hypot(gx, gy);
      const band = 0.55 + 0.45 * smooth(0.35, 0.7, cloud2 + 0.25 * Math.sin(h * 6 + 1));
      const glint = smooth(1.0, 0.1, gd) * band * (0.6 + 0.4 * id);
      // a little star of light at its heart
      const star = smooth(0.2, 0.0, Math.min(Math.abs(gx) * 4 + Math.abs(gy) * 0.8, Math.abs(gy) * 4 + Math.abs(gx) * 0.8)) * smooth(0.6, 0.1, gd) * band * fine;
      col = mixC(col, GLINT, Math.min(1, 0.5 * glint + 0.45 * star));
      // Fine lines fanning across the plate from its buried front edge.
      const fanA = Math.atan2(ly * 0.9, lx + 1.25);
      const fan = smooth(0.55, 0.95, 0.5 + 0.5 * Math.sin(fanA * 34 + 3 * id)) * smooth(-0.9, -0.2, lx) * smooth(1, 0.7, d) * fine;
      col = mulC(col, 1 - 0.09 * fan);
      // Old fish: the plates clouded within, and a fine crinkle.
      const mott = fbm(lx * 1.8 + id * 31, ly * 1.8 + id * 17, 23, 3);
      col = mulC(col, 1 + 0.22 * crinkle * (mott - 0.5));
      const ck = cells3(p.x * 320, p.y * 320, p.z * 320, 9);
      const crink = smooth(0.0, 0.45, ck[1] - ck[0]);
      col = mulC(col, 1 + crinkle * fine * (0.07 * (crink - 0.5) + 0.04 * (grain - 0.5)));

      // The back: dark olive green over the top, each scale glinting teal or gold, its edge gold.
      // (teal and gold drift along the back in broad patches; each scale only nudges them)
      const tealK = smooth(0.35, 0.75, flow + 0.25 * (id - 0.5));
      let bk: C3 = mixC(OLIVE, TEAL, tealK * 0.6);
      bk = mixC(bk, GOLD, smooth(0.55, 0.9, 1 - flow + 0.3 * (cloud - 0.5) + 0.2 * (id - 0.5)) * bronze * 0.75);
      bk = mixC(bk, BACK_TOP, topness * 0.7);
      bk = mulC(bk, 0.9 + 0.18 * id);
      const bglint = smooth(0.85, 0.1, gd) * (0.35 + 0.5 * id);
      bk = mixC(bk, mixC(TEAL, GOLD, 0.35 + 0.5 * bronze), bglint * 0.55 * (1 - 0.4 * topness));
      bk = mixC(bk, mulC(bk, 1.6), fan * 0.3);
      col = mixC(col, bk, backness);
      // a seam of warm bronze where the back grades into the silver
      col = mixC(col, BRONZE, smooth(0.0, 0.5, backness) * smooth(1, 0.5, backness) * bronze * 0.5 * (0.6 + 0.8 * cloud2));

      // The rim of each scale: a thin, soft warm-grey hairline (gold on the back) and a faint shadow under the
      // rim of the scale in front. In the light swim build the rims fade so no dark net shows.
      const line = Math.max(0.03, 0.9 * aa);
      // The Massive's old wound, low on the flank behind the middle: the silver there grew back dull and
      // crinkled in small uneven flakes, its plates' rims faint. A soft, ragged patch, not a sharp one.
      let wound = 0;
      if (WOUND) {
        const e = 1 - ((s - WOUND.s) / WOUND.rs) ** 2 - ((p.up - WOUND.up) / WOUND.ru) ** 2 + 0.6 * (fbm(s * 60, p.up * 8, 77, 2) - 0.5);
        wound = smooth(-0.1, 0.5, e);
      }
      const rimK = 1 - 0.6 * wound;
      const rim = smooth(1 - line - aa, 1 - 0.2 * line, d) * smooth(-0.7, 0.1, lx);
      const hair = smooth(1 - 3.4 * line, 1 - 2.2 * line, d) * smooth(1 - 0.9 * line, 1 - 1.7 * line, d) * smooth(-0.4, 0.3, lx);
      col = mixC(col, RIM_GOLD, hair * mix(0.18, 0.55, backness) * sharp * rimK);
      col = mixC(col, mixC(mulC(RIM, 0.8 + 0.3 * cloud), mulC(GOLD, 0.8), backness * 0.6), rim * mix(0.12, 0.42, sharp) * (1 - 0.3 * smooth(-0.6, -1, h)) * (0.75 + 0.5 * cloud2) * rimK);
      col = mulC(col, 1 - 0.12 * sc.under);
      if (wound > 0) {
        const wc = cells3(p.x * 700, p.y * 700, p.z * 700, 43);
        const flake = smooth(0.0, 0.3, wc[0]);
        col = mixC(col, mulC(WOUND_C, 0.86 + 0.22 * wc[1] - 0.08 * (1 - flake) * fine), wound * 0.65);
      }
      // the last scales run onto the root of the tail fin and take on its colour
      const root = smooth(TAIL_BASE - 0.03, TAIL_BASE, s);
      col = mixC(col, FIN_ROOT, root * 0.5);

      // the plate's relief: rising from where it comes out under its neighbours to a rounded rear rim
      const plate = 0.7 * lx + 0.3 * d * d - 0.2 * smooth(0.8, 1, d) + 0.1 * (id - 0.5);
      const hPlate = 0.016 * pitchAt(s) * plate * (1 - 0.3 * smooth(-0.7, -1, h));
      return {
        col,
        h: hPlate * (1 - 0.5 * wound) + 0.00003 * fan + 0.000015 * crinkle * crink * fine + 0.00004 * wound * fine * (grain - 0.5),
        rough: mix(0.32, 0.46, backness) - 0.12 * glint + 0.06 * rim + 0.2 * wound,
        metal: mix(mix(0.3, 0.5, glint), 0.1, backness) * (1 - 0.5 * root) * (1 - 0.5 * wound),
      };
    };

    // ---- the head ----
    // Modelled, not drawn: every bone is a plate with a rounded rim, domed a little, and the plates meet in soft
    // creases that the light finds (a crease is only a little darker, the way a groove in polished metal is).
    // The silver is a crinkled foil: broad drifts of pastel colour with small flakes in them, each tilted its own way.
    const HEAD_TOP = C(g.per(0x4e4a2c, 0x464424, 0x4a4620));
    const HEAD_GOLD = C(g.per(0xa89254, 0xa88c4a, 0xb08a3c));
    const PEARL = C(g.per(0xdcdcda, 0xd8d6d2, 0xd4d0c8));
    const COVER = C(g.per(0xccd2da, 0xc6ccd6, 0xc2c8ce)); // the gill cover: a cooler, bluer silver
    const JAW = C(g.per(0xe0d8c6, 0xdad0bc, 0xd4c8ae)); // the lower jaw and throat: a warmer, creamier pearl
    const DUSK = C(g.per(0x6c6e56, 0x66684e, 0x68664a)); // the dark skin between the upper jaw bone and the cheek
    const CANAL_PINK = C(g.per(0xc8a4a0, 0xc4948c, 0xc08a84));
    const SOCKET = C(g.per(0x8e906e, 0x888a66, 0x868460)); // the skin round the eye: olive silver
    const SCAR_C = C(0xcbb9ae);
    const TEAL_HEAD = C(g.per(0x3e5a44, 0x3a5840, 0x40563a));
    const FLAKE = [TINTS[0], TINTS[1], TINTS[2], TINTS[3], TINTS[4], C(0xf4f2ee)];
    const DRIFT = [TINTS[2], TINTS[1], TINTS[0], TINTS[3], TINTS[4], TINTS[2]];
    /** The healed hook scar of the Massive, back from the corner of the mouth (0 = none). */
    const hookScar = g.per(0, 0, 1);
    const SC_A: [number, number] = [mouthEndS + 0.002, mouthEndY - 0.002];
    const SC_B: [number, number] = [mouthEndS + 0.021, mouthEndY - 0.022];

    /** Distance from (s, y) to a polyline. */
    const polyD = (pts: Pts, s: number, y: number): number => {
      let best = 9;
      for (let i = 0; i + 1 < pts.length; i++) {
        const [s0, y0] = pts[i];
        const [s1, y1] = pts[i + 1];
        const bx = s1 - s0;
        const by = y1 - y0;
        const t = Math.max(0, Math.min(1, ((s - s0) * bx + (y - y0) * by) / (bx * bx + by * by)));
        const dd = Math.hypot(s - s0 - bx * t, y - y0 - by * t);
        if (dd < best) best = dd;
      }
      return best;
    };
    /** Signed distance from (s, y) to a polyline: positive on its left as it is drawn (for PREOP, behind and below it). */
    const polySD = (pts: Pts, s: number, y: number): number => {
      let best = 9;
      let sg = 1;
      for (let i = 0; i + 1 < pts.length; i++) {
        const [s0, y0] = pts[i];
        const [s1, y1] = pts[i + 1];
        const bx = s1 - s0;
        const by = y1 - y0;
        const t = Math.max(0, Math.min(1, ((s - s0) * bx + (y - y0) * by) / (bx * bx + by * by)));
        const dd = Math.hypot(s - s0 - bx * t, y - y0 - by * t);
        if (dd < best) {
          best = dd;
          sg = bx * (y - y0) - by * (s - s0) >= 0 ? 1 : -1;
        }
      }
      return best * sg;
    };
    /** Height of a polyline at s (for lines that run along the fish), held at its ends. */
    const polyY = (pts: Pts, s: number): number => {
      if (s <= pts[0][0]) return pts[0][1];
      for (let i = 0; i + 1 < pts.length; i++) {
        const [s0, y0] = pts[i];
        const [s1, y1] = pts[i + 1];
        if ((s - s0) * (s - s1) <= 0 && s0 !== s1) return mix(y0, y1, (s - s0) / (s1 - s0));
      }
      return pts[pts.length - 1][1];
    };
    /** Where a line that runs up and down is (its s) at height y, held at its ends. */
    const polyS = (pts: Pts, y: number): number => {
      for (let i = 0; i + 1 < pts.length; i++) {
        const [s0, y0] = pts[i];
        const [s1, y1] = pts[i + 1];
        if ((y - y0) * (y - y1) <= 0 && y0 !== y1) return mix(s0, s1, (y - y0) / (y1 - y0));
      }
      const a = pts[0];
      const b = pts[pts.length - 1];
      return Math.abs(y - a[1]) < Math.abs(y - b[1]) ? a[0] : b[0];
    };
    const maxTopY = (s: number): number => (s > MAX_TOP[MAX_TOP.length - 1][0] ? mouthEndY : polyY(MAX_TOP, s));
    /** The preopercle's width (the gap between its two edges). */
    const preW = polyD(PREOP_B, PREOP[2][0], PREOP[2][1]);
    const roof = (s: number): number => mix(0.42, 0.66, smooth(0.02, 0.09 * hk, s)) - 0.18 * smooth(0.13 * hk, gill - 0.02, s);
    /** A plate's rim: 0 on its edge, rising round to 1 a distance w inside. */
    const bevel = (d: number, w: number): number => (d <= 0 ? 0 : d >= w ? 1 : Math.sin((0.5 * Math.PI * d) / w));
    /** A soft crease along a line at distance d. */
    const crease = (d: number, w: number): number => Math.exp(-((d / w) ** 2));

    const head = (p: BodyPoint): Skin => {
      const { s, up: u, y } = p;
      const fine = smooth(0.0014, 0.0005, p.px);
      const cw = Math.max(0.0016, 1.6 * p.px); // the width of a crease: never narrower than the texture can show softly
      const cloud = fbm(p.x * 30, (p.y + 0.5 * p.z) * 30, 5, 3);
      const cloud2 = fbm(p.x * 80 + 9, (p.y + 0.5 * p.z) * 80, 15, 3);
      const grain = noise3(p.x * G, p.y * G, p.z * G, 3);
      const edge = coverS(u);

      // ---- the plates: where each is, and how far in from its rim ----
      // the mouth line, carried on back past the corner as the top of the lower jaw's hinge
      const yM = s <= mouthEndS ? mouthY(s) : mouthEndY - 0.6 * (s - mouthEndS);
      const yMT = maxTopY(s);
      const yJF = polyY(JAW_FOOT, s);
      const orbS = polyS(ORBIT_BACK, y);
      // in front of the preopercle (up its upright part, or above its foot), and behind its rear edge
      const sdP = polySD(PREOP, s, y);
      const sdPB = polySD(PREOP_B, s, y);
      const frontPre = -sdP;
      const dP = Math.abs(sdP);
      const dPB = Math.abs(sdPB);
      // (the band fades out at its upper end, under the nape)
      const inPre = smooth(preW * 1.25, preW * 1.02, dP + dPB) * smooth(PREOP[0][1] + 0.002, PREOP[0][1] - 0.012, y);
      // the lower jaw: below the mouth line, above its foot, in front of the preopercle
      const jawIn = Math.min(yM - y, y - yJF, frontPre + 0.004);
      const onJaw = smooth(-0.0008, 0.0008, jawIn);
      // the long upper jaw bone, its rear end rounded
      const maxEnd = mouthEndS + 0.002 - s;
      const maxIn = Math.min(y - yM, yMT - y, maxEnd);
      const onMax = smooth(-0.0008, 0.0008, maxIn);
      // the cheek: behind the bones round the eye, in front of the preopercle, above the jaw
      // (behind the corner of the mouth the cheek reaches down to the top of the jaw's hinge, so no gap is left between them)
      const cheekIn = Math.min(s - orbS, frontPre, y - (s > mouthEndS ? yM : Math.max(yM, yMT)));
      const onCheek = smooth(-0.0008, 0.0008, cheekIn) * smooth(0.75, 0.45, u);
      // the gill cover: behind the preopercle, in front of its free edge; the subopercle under the seam
      const subY = polyY(SUBOP, s);
      const coverIn = Math.min(sdPB, edge - s);
      const onCover = smooth(-0.0008, 0.0008, coverIn) * smooth(-0.86, -0.62, u) * (1 - inPre);
      const opIn = Math.min(coverIn, y - subY);
      const subIn = Math.min(coverIn, subY - y);
      // the throat under the jaw: the gill membrane folded in overlapping strips
      const throat = smooth(yJF + 0.001, yJF - 0.001, y) * (1 - onCover);
      const ex = (s - eyeS) / eyeR;
      const ey = (y - eyeY) / eyeR;
      const eyeD = Math.hypot(ex, ey);

      // ---- relief ----
      const jawB = bevel(jawIn, 0.006 * hk) * onJaw;
      const jawT = Math.max(0, Math.min(1, (y - yJF) / Math.max(0.004, yM - yJF)));
      const maxB = bevel(maxIn, 0.0035 * hk) * onMax;
      const cheekB = bevel(cheekIn, 0.007 * hk) * onCheek;
      const preB = bevel(Math.min(dP, dPB), 0.5 * preW) * inPre;
      const opB = bevel(opIn, 0.012 * hk) * onCover;
      const subB = bevel(subIn, 0.005 * hk) * onCover;
      // the strips of the gill membrane: each rises from under the one above to a rounded lower edge
      const b0 = polyY(BRANCH[0], s);
      const gap = Math.max(0.002, polyY(BRANCH[1], s) - b0);
      const k = (b0 - y) / -gap;
      const strip = throat * smooth(-0.5, 0.2, k) * smooth(7.5, 6.5, k);
      const fk = k - Math.floor(k);
      const strips = strip * (smooth(0, 0.85, fk) * smooth(1, 0.86, fk));
      // the rim of the socket round the eye
      const rimEye = smooth(1.05, 1.35, eyeD) * smooth(2.1, 1.45, eyeD);

      // the creases between plates (for the darkening deep in them)
      const cr = Math.max(
        crease(polyD(MAX_TOP, s, y), cw),
        0.8 * crease(polyD(ORBIT_BACK, s, y), cw),
        crease(dP, cw),
        0.8 * crease(dPB, cw),
        0.8 * crease(polyD(JAW_FOOT, s, y), cw * 1.2),
        0.6 * crease(polyD(SUBOP, s, y), cw) * onCover,
        0.5 * crease(Math.abs(eyeD - 1.06) * eyeR, cw),
      );

      // ---- colour ----
      // the pearl, cooler on the gill cover, warmer on the jaw and throat
      let col: C3 = PEARL;
      col = mixC(col, COVER, onCover * 0.75);
      col = mixC(col, JAW, Math.max(onJaw, throat) * 0.7);
      // broad drifts of pastel colour flowing over the plates
      const drift = fbm(p.x * 16 + 3, (p.y + 0.5 * p.z) * 16, 27, 3);
      col = mixC(col, ramp(DRIFT, smooth(0.25, 0.75, drift)), 0.3 + 0.12 * cloud2);
      // the foil's flakes: each a little tint and brightness of its own (only where the texture can hold them)
      // (each flake is tilted its own way, so they catch the light one by one)
      const fo = foil(s * 260, (y + 0.4 * p.z) * 260, 21);
      const fid = fo.id;
      const tiltX = hash(Math.floor(fid * 9973), 1, 5) - 0.5;
      const tiltY = hash(Math.floor(fid * 9973), 2, 5) - 0.5;
      const flk = (0.35 + 0.65 * fine) * (0.7 + 0.3 * onCover);
      const flSoft = smooth(0.0, 0.3, fo.edge);
      col = mixC(col, FLAKE[Math.min(5, Math.floor(fid * 6))], 0.1 * flk * flSoft);
      col = mulC(col, 1 + flk * 0.08 * (fid - 0.5) * flSoft);
      // warm gold and olive over the top of the head and the snout, a gold patch above the gill cover
      const r = roof(s) + 0.06 * (cloud - 0.5);
      const topK = smooth(r, r + 0.22, u);
      col = mixC(col, HEAD_GOLD, smooth(r - 0.22, r, u) * 0.6);
      col = mixC(col, HEAD_TOP, topK * 0.85);
      // the olive is flecked too: small flakes of gold and green, some darker
      const flTop = smooth(r - 0.1, r + 0.15, u) * (0.4 + 0.6 * fine);
      col = mixC(col, fid > 0.5 ? mulC(HEAD_GOLD, 0.9) : TEAL_HEAD, flTop * 0.28 * smooth(0.15, 0.5, Math.abs(fid - 0.5)));
      col = mulC(col, 1 - flTop * 0.12 * smooth(0.7, 0.95, cloud2));
      const patch = smooth(0.03, 0.012, Math.hypot((s - (gill - 0.035)) * 0.8, (u - 0.62) * hh(s) * 0.7)) * (0.6 + 0.4 * cloud2);
      col = mixC(col, HEAD_GOLD, patch * 0.5);
      // the dusky skin behind the upper jaw bone, under the eye
      const dusk = smooth(yMT + 0.012, yMT - 0.002, y) * smooth(yM - 0.006, yM + 0.004, y) * smooth(0.075 * hk, 0.09 * hk, s) * smooth(0.004, -0.002, s - orbS) * smooth(mouthEndS + 0.002, mouthEndS - 0.006, s) * (1 - onMax);
      col = mixC(col, DUSK, dusk * 0.75);
      // the socket: olive silver skin standing a little proud round the eye
      col = mixC(col, mixC(SOCKET, HEAD_GOLD, 0.3 * smooth(0, 1, ey)), rimEye * 0.55);
      col = mulC(col, 1 - 0.14 * rimEye);
      // the fine pink canal in the preopercle
      const canal = crease(polyD(CANAL, s, y), Math.max(0.0012, 1.2 * p.px)) * fine;
      col = mixC(col, CANAL_PINK, canal * 0.3);
      // the grain of old silver, and the creases a little darker
      col = mulC(col, (0.95 + 0.1 * cloud) * (0.97 + 0.06 * grain * fine) * (1 - 0.16 * cr) * (1 - 0.1 * strip * (1 - fk)));

      // ---- the healed hook scar: a pale, dull, slightly raised seam, its edges soft and wandering ----
      let scarK = 0;
      if (hookScar > 0) {
        const bx = SC_B[0] - SC_A[0];
        const by = SC_B[1] - SC_A[1];
        const t = Math.max(0, Math.min(1, ((s - SC_A[0]) * bx + (y - SC_A[1]) * by) / (bx * bx + by * by)));
        const dd = Math.hypot(s - SC_A[0] - bx * t, y - SC_A[1] - by * t) + 0.0008 * (noise(t * 9, 2, 71) - 0.5);
        const w = 0.0016 * Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.04)) ** 0.5;
        scarK = smooth(w + Math.max(0.0008, p.px), Math.max(0, w - 0.0012), dd) * (0.75 + 0.25 * noise(t * 30, 5, 73));
        col = mixC(col, mulC(SCAR_C, 0.95 + 0.1 * cloud2), scarK * 0.5);
      }

      return {
        col,
        h:
          0.0012 * jawB * (0.75 + 0.25 * Math.sin(Math.PI * jawT)) +
          0.0009 * maxB +
          0.0009 * cheekB +
          0.0012 * preB +
          0.0016 * opB +
          0.0007 * subB +
          0.00035 * strips +
          0.0003 * rimEye * (eyeR / 0.012) +
          0.00016 * (tiltX * fo.dx + tiltY * fo.dy) * smooth(0.0, 0.25, fo.edge) * flk * fine +
          0.00002 * grain * fine +
          0.00012 * scarK,
        rough: mix(0.26, 0.42, topK) + 0.1 * cr + 0.08 * dusk + 0.25 * scarK,
        metal: mix(0.5, 0.12, Math.max(topK, dusk)) * (1 - 0.3 * cr) * (1 - 0.6 * scarK),
      };
    };
    return {
      back,
      belly,
      width,
      boxTop: [[0, 2.0], [0.06, 2.2], [0.15, 2.2], [0.3, 2.1], [0.6, 2.0], [TAIL_BASE, 1.9]],
      boxBelly: [[0, 2.2], [0.06, 2.3], [0.15, 2.1], [0.3, 1.9], [0.6, 1.85], [TAIL_BASE, 1.9]],
      snout: { len: 0.026, round: 1 },
      tailBase: TAIL_BASE,

      head: {
        edge: coverEdge,
        gill: { lift: 0.003, from: -0.82, to: 0.75 },
        mouth: {
          line: mouthLine,
          lip: g.per(0.0022, 0.0026, 0.0028),
          lipColour: g.per(0xb8b2a8, 0xb2aca0, 0xaca492),
          cut: 0.002,
          // the lower jaw dropped a little: the bucket mouth open, dark red-brown inside (no teeth to speak of)
          open: { gape: gape, inside: g.per(0x462824, 0x422620, 0x3e241e), throat: 0x140a08, depth: 0.9 },
        },
        // a big dark pupil in a bronze-gold iris; the thin ring round the pupil only a little paler than the iris
        eye: {
          at: [eyeS, upOf(eyeS, eyeY)],
          r: eyeR,
          pupil: g.per(0.5, 0.49, 0.48),
          iris: g.per(0x9c6a26, 0x986422, 0x925e20),
          ring: g.per(0xc89848, 0xc49040, 0xbe8a3c),
        },
        nostrils: [
          { at: [0.058 * hk, upOf(0.058 * hk, eyeY + 0.008)], r: 0.0018 },
          { at: [0.068 * hk, upOf(0.068 * hk, eyeY + 0.006)], r: 0.0016 },
        ],
      },

      fins: {
        median: [
          { name: 'dorsal', on: 'back', from: dFrom, to: dTo, edge: dorsalEdge, rake: 0.55, rays: 13, thick: 0.006, paint: DORSAL },
          { name: 'thread', on: 'back', from: threadRoot - 0.004, to: threadRoot, edge: threadEdge, rake: 0, rays: 2, thick: 0.0008, paint: THREAD },
          { name: 'anal', on: 'belly', from: aFrom, to: aLobe - 0.016, edge: analEdge, rake: 0.5, rays: 20, thick: 0.006, paint: ANAL },
        ],
        tail: { root: tailRoot, edge: tailEdge, rays: 30, thick: 0.008, paint: TAIL },
        paired: [
          {
            name: 'pectoral',
            // low behind the gill cover: a long blade pointing back and a little down, its upper ray the longest
            base: [fromAdultSpot(0.229, -0.067), fromAdultSpot(0.243, -0.087)],
            dir: [1, -0.25, 0.25],
            // (a long leading edge to a fine point, then a smooth, gently hollow trailing edge round a rounded lower corner)
            edge: [
              [0, -0.008],
              [0.04 * pect, -0.0118 * pect],
              [0.085 * pect, -0.0105 * pect],
              [0.116 * pect, -0.0055 * pect],
              [0.128 * pect, -0.001 * pect],
              [0.118 * pect, 0.006 * pect * pectLow],
              [0.1 * pect, 0.018 * pect * pectLow],
              [0.084 * pect, 0.031 * pect * pectLow],
              [0.071 * pect, 0.042 * pect * pectLow],
              [0.058 * pect, 0.045 * pect * pectLow],
              [0.044 * pect, 0.038 * pect * pectLow],
              [0.024 * pect, 0.022 * pect],
              [0, 0.009],
            ],
            rays: 14,
            thick: 0.003,
            paint: PECT,
          },
          {
            name: 'pelvic',
            // on the belly under the front of the dorsal: a triangle hanging steeply back and down
            base: [[pelvS, -0.97], [pelvS + 0.019, -0.9]],
            dir: [1, -1.36, 0.3],
            edge: [
              [0, -0.007],
              [0.047 * pelv, -0.0085 * pelv],
              [0.09 * pelv, -0.004 * pelv],
              [0.103 * pelv, 0.0],
              [0.094 * pelv, 0.01 * pelv],
              [0.078 * pelv, 0.024 * pelv],
              [0.062 * pelv, 0.035 * pelv],
              [0.047 * pelv, 0.041 * pelv],
              [0.034 * pelv, 0.038 * pelv],
              [0.014 * pelv, 0.018 * pelv],
              [0, 0.008],
            ],
            rays: 10,
            thick: 0.003,
            paint: PELV,
          },
        ],
      },

      // Very large plate scales: about 40 along the side, 8 to 10 rows round one side (the body's own painter
      // draws their relief, without the kit's growth rings). The outer rows are made
      // broader (pinch below zero) so that, seen from the side, the rows look evenly spaced as in the pictures.
      scales: { along: SCALES_ALONG, rows: scaleRows, from: gill - 0.03, to: TAIL_BASE, shrink: 0.28, pinch: -0.15, lap: [1.08, 0.92], relief: 0.02, jitter: 0.1, seed: 31 },
      skin: { head, body },

      // =====================================================================
      // 4. Trophy marks: the Massive's old wound and healed hook scar are painted by `body` (WOUND) and
      //    `head` (hookScar), soft and worn into the silver rather than laid over it.
      // =====================================================================
    };

    /** A spot traced on the adult, carried to this class. */
    function fromAdultSpot(s: number, y: number): [number, number] {
      const [s2, y2] = fromAdult(s, y);
      return [s2, upOf(s2, y2)];
    }
  },
};

// ---------------------------------------------------------------------------
// The foil of the head
// ---------------------------------------------------------------------------

/** One flake of the head's foil: where the point is from the flake's middle (in cells), the flake's own number, and how near its edge the point is (0 on the edge). */
const FOIL = { dx: 0, dy: 0, id: 0, edge: 1 };
/** The flakes: an uneven cell pattern on (x, y), one cell per unit. */
function foil(x: number, y: number, seed: number): typeof FOIL {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let d1 = 9;
  let d2 = 9;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = xi + i + 0.15 + 0.7 * hash(xi + i, yi + j, seed);
      const cy = yi + j + 0.15 + 0.7 * hash(xi + i, yi + j, seed + 1);
      const d = Math.hypot(x - cx, y - cy);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        FOIL.dx = x - cx;
        FOIL.dy = y - cy;
        FOIL.id = hash(xi + i, yi + j, seed + 2);
      } else if (d < d2) d2 = d;
    }
  }
  FOIL.edge = d2 - d1;
  return FOIL;
}

// ---------------------------------------------------------------------------
// The fins' painters
// ---------------------------------------------------------------------------

interface TarponFin {
  web: number;
  ray: number;
  sheen: number;
  /** The paler colour at the fin's base. */
  pale: number;
  seed: number;
  /** A pale, beaded leading ray (the dorsal's is dotted white in the pictures). */
  lead?: number;
  /** How much darker the outer part of the fin is (the tail's trailing edge). */
  dark?: number;
}

/**
 * Dusky grey-brown fins with silvery streaks along the rays. The rays and their relief come from the kit's
 * `finPaint`; the colour is laid over them with long silvery streaks that wander from ray to ray.
 */
function tarponFin(o: TarponFin): FinPainter {
  const grey = finPaint({ web: 0xc8c8c8, ray: 0x7a7a7a, base: 0xb4b4b4, edge: 0xd8d8d8, flesh: 0.08, streak: 0.15, rayWide: 1.7, rayShow: 0.75, relief: 0.8, rough: 0.5 });
  const ref = 0xc8 / 255;
  const web = srgb(o.web);
  const ray = srgb(o.ray);
  const sheen = srgb(o.sheen);
  const pale = srgb(o.pale);
  const LEAD = srgb(0xe8e4d8);
  return (p: FinPoint): Skin => {
    const sk = grey(p);
    const kk = sk.col[0] / ref;
    // base colour: the web, pulled toward the ray colour where the grey painter drew rays
    let col: C3 = mixC(ray, web, Math.min(1, Math.max(0, (kk - 0.62) / 0.38)));
    // long silver streaks along the rays
    const n = p.rays;
    const str = noise(p.u * n * 1.0 + o.seed, p.v * 3, o.seed) * 0.65 + noise(p.u * n * 2.0, p.v * 7, o.seed + 1) * 0.35;
    const streak = smooth(0.5, 0.85, str);
    col = mixC(col, sheen, streak * 0.22);
    // a paler base, where the fin meets the body
    col = mixC(col, pale, smooth(0.3, 0.02, p.v) * 0.6);
    col = mulC(col, 0.9 + 0.2 * noise(p.u * 3 + o.seed, p.v * 2.5, o.seed + 2));
    if (o.dark) col = mulC(col, 1 - o.dark * smooth(0.55, 1, p.v));
    if (o.lead) {
      // the first ray: pale, broken into beads toward its tip
      const lead = smooth(0.05, 0.015, p.u) * smooth(0.02, 0.12, p.v);
      const bead = smooth(0.25, 0.6, Math.sin((p.v * p.len) / 0.0035) * 0.5 + 0.5);
      col = mixC(col, LEAD, lead * o.lead * (0.35 + 0.65 * bead));
    }
    return { col, h: sk.h, rough: 0.46 - 0.1 * streak, metal: 0.08 + 0.15 * streak };
  };
}

/** The thread: a single dark olive-brown ray with a faint silver sheen. */
function threadPaint(hex: number): FinPainter {
  const c = srgb(hex);
  const hi = srgb(0x9a9884);
  return (p: FinPoint): Skin => {
    const col = mixC(c, hi, 0.3 * smooth(0.5, 0.9, noise(p.v * 30, 1, 91)));
    return { col, h: 0, rough: 0.4, metal: 0.2 };
  };
}
