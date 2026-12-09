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
 * The pictures show the mouth open; this model keeps it closed, as a swimming fish holds it.
 *
 * THE THREAD. The kit makes every fin as a filled sheet between the body and the fin's outline, so a free
 * thread from the tip of the dorsal (as in the pictures) would come out as a sail. Here it is a separate,
 * very thin fin whose rays all start at one point (the rear end of the dorsal's base), drawn as a nearly
 * straight line from there back and up to where the pictures put its tip. See `thread` below.
 *
 * Laid out like `bass.ts`: classes, what changes with size, the solid, the skin. Places are written as
 * (s, y) measured on the pictures (y = 0 at the tip of the lower jaw) and turned into the kit's (s, up).
 */
import { cells3, fbm, hash, mix, mixC, mulC, noise, noise3, smooth, spline, srgb, type C3, type Pts } from '../paintkit';
import { regrown, scar, type BodyPoint, type FinPainter, type FinPoint, type Skin, type SpeciesDef } from '../form';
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
    const mouthYs: Pts = [
      [0.005, 0.011],
      [0.026, 0.002],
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
    /** The front edge of the upper jaw, from the snout tip down and back to where it meets the lower jaw. */
    const UPPER_JAW = adultLine([[0.028, 0.034], [0.034, 0.02], [0.04, 0.006], [0.046, -0.006], [0.052, -0.016]]);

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
    const RIM = C(g.per(0x9a9080, 0x948a78, 0x8c826e)); // a soft warm grey hairline
    const RIM_GOLD = C(g.per(0xd8c48c, 0xd4bc80, 0xd4b470));
    const FIN_ROOT = C(g.per(0xb0a898, 0xaca494, 0xaca290));
    const G = 1200; // fineness of the grain
    /** The scales' own relief (the kit's adds growth rings the pictures do not have): about the spacing of a scale. */
    const SC_FROM = gill - 0.03;
    const pitchAt = (s: number): number => ((TAIL_BASE - SC_FROM) / SCALES_ALONG) * (1 - 0.28 * smooth(SC_FROM, TAIL_BASE, s));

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
      // Each scale is one colour decision: a pastel tint of its own, brighter or a little duller.
      const tint = TINTS[Math.min(4, Math.floor(hash(Math.floor(sc.cs * 300), Math.floor(sc.cup * 40 + 40), 17) * 5))];
      col = mixC(col, tint, (0.42 + 0.25 * cloud2) * (1 - 0.6 * smooth(-0.6, -0.95, h)));
      col = mulC(col, 0.93 + 0.12 * id + 0.05 * (cloud - 0.5));
      // The tint shifts across the plate too, like mother of pearl.
      const shift = fbm(lx * 1.4 + id * 29, ly * 1.4 + id * 13, 41, 2);
      col = mixC(col, shift > 0.5 ? TINTS[(Math.floor(id * 5) + 2) % 5] : TINTS[(Math.floor(id * 5) + 4) % 5], 0.3 * smooth(0.05, 0.25, Math.abs(shift - 0.5)));
      // The mirror: a bright glint across the front middle of each scale, strongest in broad bright bands.
      const gx = (lx + 0.2 + 0.2 * (id - 0.5)) / 0.8;
      const gy = ly / 0.75;
      const gd = Math.hypot(gx, gy);
      const band = 0.55 + 0.45 * smooth(0.35, 0.7, cloud2 + 0.25 * Math.sin(h * 6 + 1));
      const glint = smooth(1.0, 0.1, gd) * band * (0.5 + 0.6 * id);
      // a little star of light at its heart
      const star = smooth(0.2, 0.0, Math.min(Math.abs(gx) * 4 + Math.abs(gy) * 0.8, Math.abs(gy) * 4 + Math.abs(gx) * 0.8)) * smooth(0.6, 0.1, gd) * band * fine;
      col = mixC(col, GLINT, Math.min(1, 0.55 * glint + 0.7 * star));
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
      const tealK = smooth(0.4, 0.75, id + 0.4 * (cloud2 - 0.5));
      let bk: C3 = mixC(OLIVE, TEAL, tealK * 0.6);
      bk = mixC(bk, GOLD, smooth(0.62, 0.92, 1 - id + 0.5 * (cloud - 0.5)) * bronze * 0.75);
      bk = mixC(bk, BACK_TOP, topness * 0.7);
      bk = mulC(bk, 0.85 + 0.3 * id);
      const bglint = smooth(0.85, 0.1, gd) * (0.35 + 0.5 * id);
      bk = mixC(bk, mixC(TEAL, GOLD, 0.35 + 0.5 * bronze), bglint * 0.55 * (1 - 0.4 * topness));
      bk = mixC(bk, mulC(bk, 1.6), fan * 0.3);
      col = mixC(col, bk, backness);
      // a seam of warm bronze where the back grades into the silver
      col = mixC(col, BRONZE, smooth(0.0, 0.5, backness) * smooth(1, 0.5, backness) * bronze * 0.5 * (0.6 + 0.8 * cloud2));

      // The rim of each scale: a thin, soft warm-grey hairline (gold on the back) and a faint shadow under the
      // rim of the scale in front. In the light swim build the rims fade so no dark net shows.
      const line = Math.max(0.03, 0.9 * aa);
      const rim = smooth(1 - line - aa, 1 - 0.2 * line, d) * smooth(-0.7, 0.1, lx);
      const hair = smooth(1 - 3.4 * line, 1 - 2.2 * line, d) * smooth(1 - 0.9 * line, 1 - 1.7 * line, d) * smooth(-0.4, 0.3, lx);
      col = mixC(col, RIM_GOLD, hair * mix(0.25, 0.6, backness) * sharp);
      col = mixC(col, mixC(mulC(RIM, 0.8 + 0.3 * cloud), mulC(GOLD, 0.8), backness * 0.6), rim * mix(0.15, 0.55, sharp) * (1 - 0.3 * smooth(-0.6, -1, h)));
      col = mulC(col, 1 - 0.12 * sc.under);
      // the last scales run onto the root of the tail fin and take on its colour
      const root = smooth(TAIL_BASE - 0.03, TAIL_BASE, s);
      col = mixC(col, FIN_ROOT, root * 0.5);

      // the plate's relief: rising from where it comes out under its neighbours to a rounded rear rim
      const plate = 0.7 * lx + 0.3 * d * d - 0.2 * smooth(0.8, 1, d) + 0.1 * (id - 0.5);
      const hPlate = 0.016 * pitchAt(s) * plate * (1 - 0.3 * smooth(-0.7, -1, h));
      return {
        col,
        h: hPlate + 0.00003 * fan + 0.000015 * crinkle * crink * fine,
        rough: mix(0.32, 0.46, backness) - 0.12 * glint + 0.06 * rim,
        metal: mix(mix(0.3, 0.5, glint), 0.1, backness) * (1 - 0.5 * root),
      };
    };

    // ---- the head ----
    const HEAD_TOP = C(g.per(0x4e4a2c, 0x464424, 0x4a4620));
    const HEAD_GOLD = C(g.per(0xa89254, 0xa88c4a, 0xb08a3c));
    const PEARL = C(g.per(0xe6e4e2, 0xe2dfdc, 0xdedad2));
    const COVER = C(g.per(0xdcdee2, 0xd6d8de, 0xd2d4d4));
    const JAW = C(g.per(0xe2dccf, 0xdcd4c4, 0xd6ccb8));
    const DUSK = C(g.per(0x8a8a74, 0x82826a, 0x868266));
    const GROOVE = C(g.per(0x6a6250, 0x645c48, 0x625840));
    const CANAL_PINK = C(g.per(0xc8a4a0, 0xc4948c, 0xc08a84));
    const RING = C(g.per(0xe8e8e4, 0xe4e4e0, 0xe0e0d8));
    const MOUTH_IN = C(g.per(0x4a2c28, 0x4a2a26, 0x46281f));
    const MOUTH_DEEP = C(0x1e1412);
    const HEAD_TINTS = [TINTS[0], TINTS[1], TINTS[2], TINTS[3]];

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
    /** Height of a polyline at s (for lines that run along the fish), or NaN outside it. */
    const polyY = (pts: Pts, s: number): number => {
      for (let i = 0; i + 1 < pts.length; i++) {
        const [s0, y0] = pts[i];
        const [s1, y1] = pts[i + 1];
        if ((s - s0) * (s - s1) <= 0 && s0 !== s1) return mix(y0, y1, (s - s0) / (s1 - s0));
      }
      return NaN;
    };
    /** Where a line that runs up and down is (its s) at height y, or NaN outside it. */
    const polyS = (pts: Pts, y: number): number => {
      for (let i = 0; i + 1 < pts.length; i++) {
        const [s0, y0] = pts[i];
        const [s1, y1] = pts[i + 1];
        if ((y - y0) * (y - y1) <= 0 && y0 !== y1) return mix(s0, s1, (y - y0) / (y1 - y0));
      }
      return NaN;
    };
    const maxTopY = (s: number): number => {
      const v = polyY(MAX_TOP, s);
      return Number.isNaN(v) ? (s < MAX_TOP[0][0] ? MAX_TOP[0][1] : mouthEndY) : v;
    };
    const preopS = (y: number): number => {
      const v = polyS(PREOP.slice(0, 5), y);
      return Number.isNaN(v) ? (y > PREOP[0][1] ? PREOP[0][0] : PREOP[4][0]) : v;
    };
    const roof = (s: number): number => mix(0.42, 0.66, smooth(0.02, 0.09 * hk, s)) - 0.18 * smooth(0.13 * hk, gill - 0.02, s);
    const preTop = PREOP[0];

    const head = (p: BodyPoint): Skin => {
      const { s, up: u, y } = p;
      const fine = smooth(0.0014, 0.0005, p.px);
      const lw = Math.max(0.0011, 1.1 * p.px); // the width of a drawn line
      const cloud = fbm(p.x * 30, (p.y + 0.5 * p.z) * 30, 5, 3);
      const cloud2 = fbm(p.x * 80 + 9, (p.y + 0.5 * p.z) * 80, 15, 3);
      const grain = noise3(p.x * G, p.y * G, p.z * G, 3);
      const edge = coverS(u);

      // Which plate a point is on.
      const yM = mouthY(Math.min(s, mouthEndS));
      const yMT = maxTopY(s);
      const onMax = smooth(yMT + 0.002, yMT - 0.002, y) * smooth(yM - 0.002, yM + 0.002, y) * smooth(mouthEndS + 0.004, mouthEndS - 0.001, s);
      const onJaw = smooth(yM + 0.001, yM - 0.003, y) * smooth(mouthEndS + 0.03 * hk, mouthEndS + 0.005, s);
      const yJF = polyY(JAW_FOOT, s);
      const throat = Number.isNaN(yJF) ? smooth(-0.6, -0.85, u) * smooth(0.05 * hk, 0.12 * hk, s) : smooth(yJF + 0.002, yJF - 0.002, y);
      const pS = preopS(y);
      const onCover = smooth(pS - 0.002, pS + 0.002, s) * smooth(edge + 0.002, edge - 0.002, s) * smooth(-0.82, -0.6, u);
      const orbS = polyS(ORBIT_BACK, y);
      const behindOrbit = Number.isNaN(orbS) ? (s > 0.1 * hk ? 1 : 0) : smooth(-0.002, 0.002, s - orbS);
      const onPre = behindOrbit * smooth(pS + 0.002, pS - 0.002, s) * smooth(0.05, 0.03, y - yMT + 0.03) * (1 - throat);
      const ex = (s - eyeS) / eyeR;
      const ey = (y - eyeY) / eyeR;
      const eyeD = Math.hypot(ex, ey);
      // The open front of the bucket mouth: between the lower jaw's upper edge, the front of the upper jaw, and the face.
      const ujS = polyS(UPPER_JAW, y);
      const gape = Number.isNaN(ujS) ? 0 : smooth(yM + 0.001, yM + 0.003, y) * smooth(ujS - 0.0005, ujS - 0.003, s) * smooth(0.0, 0.004, s);
      const gapeDeep = gape > 0 ? gape * smooth(0.0, 0.012, Math.min(y - yM, ujS - s)) : 0;
      const ujRim = Number.isNaN(ujS) ? 0 : smooth(0.003, 0.0006, Math.abs(s - ujS - 0.0012)) * smooth(yM, yM + 0.004, y);
      const lowLip = smooth(0.0035, 0.0006, Math.abs(y - yM + 0.0015)) * smooth(0.045 * hk, 0.03 * hk, s);

      // Colour: bright pearly plates, warm gold-olive on top, the lower jaw and throat a creamier pearl.
      let col: C3 = mixC(PEARL, mulC(PEARL, 0.9), smooth(0.4, 0.7, cloud));
      col = mixC(col, COVER, onCover * 0.6);
      col = mixC(col, JAW, Math.max(onJaw, throat) * 0.7);
      // pastel lights in the pearl, as on the body
      const tint = HEAD_TINTS[Math.max(0, Math.min(3, Math.floor(cloud2 * 4)))];
      col = mixC(col, tint, 0.32 * smooth(0.0, 0.25, Math.abs(cloud2 - 0.5)) + 0.12);
      // warm gold and olive over the top of the head and the snout, a gold patch above the gill cover
      const r = roof(s) + 0.06 * (cloud - 0.5);
      col = mixC(col, HEAD_GOLD, smooth(r - 0.22, r, u) * 0.65);
      col = mixC(col, HEAD_TOP, smooth(r, r + 0.22, u) * 0.85);
      const patch = smooth(0.03, 0.012, Math.hypot((s - (gill - 0.035)) * 0.8, (u - 0.62) * hh(s) * 0.7)) * (0.6 + 0.4 * cloud2);
      col = mixC(col, HEAD_GOLD, patch * 0.55);
      // the dusky skin behind the upper jaw bone, between it and the bones behind the eye
      const dusk = smooth(yMT + 0.012, yMT - 0.002, y) * smooth(yM - 0.01, yM + 0.004, y) * smooth(0.075 * hk, 0.09 * hk, s) * (1 - behindOrbit) * (1 - onMax);
      col = mixC(col, DUSK, dusk * 0.7);
      // the silver ring round the eye, with a fine dark outer line
      const ring = smooth(0.95, 1.08, eyeD) * smooth(1.42, 1.3, eyeD);
      col = mixC(col, mulC(RING, 0.95 + 0.1 * cloud2), ring * 0.85);
      const ringLine = smooth(0.12, 0.03, Math.abs(eyeD - 1.44)) * fine;
      // the pearl is crinkled into fine cells (old fish more so)
      const ck = cells3(p.x * 200, p.y * 200, p.z * 200, 21);
      const crink = smooth(0.0, 0.4, ck[1] - ck[0]);
      col = mulC(col, (0.94 + 0.12 * cloud) * (1 + fine * (0.03 + 0.05 * crinkle) * (crink - 0.5)) * (0.97 + 0.06 * grain * fine));

      // Fine radiating lines: on the gill cover from its upper front corner, on the plates behind the eye from the eye.
      const coverA = Math.atan2(y - preTop[1], s - preTop[0]);
      const coverLines = smooth(0.6, 0.95, 0.5 + 0.5 * Math.sin(coverA * 70 + 4 * cloud)) * onCover * smooth(0.004, 0.015, Math.hypot(s - preTop[0], y - preTop[1])) * fine;
      const eyeA = Math.atan2(ey, ex);
      const preLines = smooth(0.6, 0.95, 0.5 + 0.5 * Math.sin(eyeA * 40 + 3 * cloud)) * Math.max(onPre, behindOrbit * smooth(1.6, 2.2, eyeD) * smooth(pS, pS - 0.004, s) * smooth(-0.5, -0.1, u + 0.3)) * smooth(1.5, 2.0, eyeD) * fine;
      // The gill cover's ridged rim: a few ridges running along its free edge.
      const toEdge = edge - s;
      const ridges = (0.5 + 0.5 * Math.sin((toEdge / Math.max(0.0012, 0.0016 * hk)) * Math.PI)) * smooth(0.012, 0.007, toEdge) * smooth(-0.001, 0.0015, toEdge) * smooth(-0.85, -0.6, u) * smooth(0.8, 0.5, u) * fine;
      // The ribbed gill membrane under the jaw: close arcs along the throat.
      let branch = 0;
      for (const b of BRANCH) branch = Math.max(branch, smooth(lw * 1.3, lw * 0.3, polyD(b, s, y)));
      branch *= smooth(edge + 0.002, edge - 0.006, s);

      // Grooves between the plates (dark, with a lit lip on the side the light comes from).
      const dMax = polyD(MAX_TOP, s, y);
      const dPre = polyD(PREOP, s, y);
      const dOrb = polyD(ORBIT_BACK, s, y);
      const dJaw = polyD(JAW_FOOT, s, y);
      const groove = Math.max(smooth(lw * 1.6, lw * 0.3, dMax), smooth(lw * 1.5, lw * 0.3, dOrb) * 0.8, smooth(lw * 1.7, lw * 0.3, dPre), smooth(lw * 1.4, lw * 0.3, dJaw) * 0.8, ringLine * 0.6);
      const lit = Math.max(smooth(0.004, 0.001, Math.abs(dPre - 0.0025)) * smooth(-0.002, 0.002, s - pS), smooth(0.0035, 0.001, Math.abs(dMax - 0.0022)) * smooth(yMT, yMT - 0.004, y), ujRim, lowLip);
      const canal = smooth(lw * 1.3, lw * 0.35, polyD(CANAL, s, y)) * fine;
      col = mulC(col, 1 - 0.1 * coverLines - 0.1 * preLines - 0.12 * ridges);
      col = mixC(col, GROOVE, groove * 0.75);
      col = mixC(col, mulC(GROOVE, 1.3), branch * 0.5);
      col = mixC(col, CANAL_PINK, canal * 0.7);
      col = mulC(col, 1 + 0.15 * lit);
      // the open mouth: dark red-brown inside, near black deep in
      col = mixC(col, mixC(MOUTH_IN, MOUTH_DEEP, gapeDeep), gape * 0.95);
      const edgeBand = smooth(-0.01, -0.003, s - edge) * smooth(-0.85, -0.5, u) * smooth(0.85, 0.5, u);

      // the plates are gently domed
      const dome = onCover * Math.sin(Math.PI * Math.min(1, Math.max(0, (s - pS) / Math.max(0.01, edge - pS)))) * smooth(-0.8, -0.3, u) * smooth(0.95, 0.5, u);
      return {
        col,
        h:
          0.0018 * dome + 0.0009 * onMax + 0.0006 * onJaw - 0.0008 * groove - 0.0004 * branch + 0.0004 * lit + 0.0003 * edgeBand + 0.0004 * ring +
          0.00012 * ridges - 0.00004 * (coverLines + preLines) - 0.0012 * gapeDeep - 0.0004 * gape + 0.00002 * crink * fine + 0.00003 * grain * fine,
        rough: 0.3 + 0.14 * smooth(r - 0.1, r + 0.1, u) + 0.12 * groove + 0.25 * gape,
        metal: mix(0.32, 0.08, Math.max(smooth(r - 0.1, r + 0.1, u), groove, gape, dusk)),
      };
    };

    return {
      back,
      belly,
      width,
      boxTop: [[0, 2.0], [0.06, 2.2], [0.15, 2.2], [0.3, 2.1], [0.6, 2.0], [TAIL_BASE, 1.9]],
      boxBelly: [[0, 2.2], [0.06, 2.3], [0.15, 2.1], [0.3, 1.9], [0.6, 1.85], [TAIL_BASE, 1.9]],
      snout: { len: 0.012, round: 0.5 },
      tailBase: TAIL_BASE,

      head: {
        edge: coverEdge,
        gill: { lift: 0.003, from: -0.82, to: 0.75 },
        mouth: { line: mouthLine, lip: g.per(0.0022, 0.0026, 0.0028), lipColour: g.per(0xb8b2a8, 0xb2aca0, 0xaca492), cut: 0.002 },
        eye: {
          at: [eyeS, upOf(eyeS, eyeY)],
          r: eyeR,
          pupil: g.per(0.46, 0.44, 0.44),
          iris: g.per(0xb87a2c, 0xb87428, 0xb06c24),
          ring: g.per(0xf0c060, 0xeeb850, 0xe8b048),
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
            edge: [
              [0, -0.008],
              [0.065 * pect, -0.0125 * pect],
              [0.128 * pect, 0.0],
              [0.088 * pect, 0.024 * pect * pectLow],
              [0.076 * pect, 0.05 * pect * pectLow],
              [0.043 * pect, 0.035 * pect * pectLow],
              [0.022 * pect, 0.02 * pect],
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
              [0.047 * pelv, -0.008 * pelv],
              [0.103 * pelv, 0.0],
              [0.078 * pelv, 0.026 * pelv],
              [0.052 * pelv, 0.04 * pelv],
              [0.037 * pelv, 0.041 * pelv],
              [0.008 * pelv, 0.009 * pelv],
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
      // 4. Trophy marks: the Massive's regrown scales and healed hook scar
      // =====================================================================
      marks: g.per(
        [],
        [],
        [
          regrown([0.665, upOf(0.665, -0.006)], [0.04, 0.32], 0x968680, 'both'),
          scar([mouthEndS + 0.002, upOf(mouthEndS + 0.002, mouthEndY - 0.001)], [mouthEndS + 0.022, upOf(mouthEndS + 0.022, mouthEndY - 0.024)], 0.0032, 0xc8968c),
        ],
      ),
    };

    /** A spot traced on the adult, carried to this class. */
    function fromAdultSpot(s: number, y: number): [number, number] {
      const [s2, y2] = fromAdult(s, y);
      return [s2, upOf(s2, y2)];
    }
  },
};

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
