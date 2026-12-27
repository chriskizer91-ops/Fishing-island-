/**
 * Greengold Mahi (real model: the mahi-mahi or dolphinfish, Coryphaena hippurus).
 * Modelled from the owner's pictures in `reference/mahi/` (one per class, head to the left).
 *
 * What the pictures show, and how it changes with size:
 *   Baby          slim, a small rounded head, a teal-green back, six soft dark green bars down the flank.
 *   Medium        slim, a rounded head that slopes evenly into the back; no bars.
 *   Large         deeper; the forehead starts to climb steeply (a young bull).
 *   Massive       the bull: a tall, blunt, nearly upright forehead, a deep body, an electric blue back.
 *   Supermassive  the Massive's shape a little longer in the head; a long healed slash across the forehead.
 * All five: one dorsal fin running from the nape to the tail stalk, deep blue; a long anal fin with a pointed
 * front lobe; a deeply forked yellow tail; a long scythe pectoral; long pelvics hanging under the throat;
 * an electric blue-green back running into a gold flank and a lemon-yellow belly, scattered with small
 * blue spots of every size; tiny scales; a mouth held a little open, pink inside.
 *
 * Laid out like `tarpon.ts`: classes, what changes with size, the solid, the skin. Places are written as
 * (s, y) measured on the pictures (y = 0 at the tip of the lower jaw) and turned into the kit's (s, up).
 */
import { cells3, clamp, fbm, hash, mix, mixC, mulC, noise, noise3, smooth, spline, srgb, type C3, type Pts } from '../paintkit';
import { scar, type BodyPoint, type FinPainter, type FinPoint, type Skin, type SpeciesDef } from '../form';
import { finPaint, type FinLook } from '../skin';

/** Stations along the body where the outline was measured on the five pictures. */
const ST = [0, 0.005, 0.01, 0.02, 0.03, 0.05, 0.07, 0.1, 0.13, 0.16, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.7, 0.76, 0.8];
/** Where the scaled body ends and the tail fin's rays begin. */
const TAIL_BASE = 0.83;
/** The back line (the base of the dorsal fin behind the nape), [baby, medium, large, massive, supermassive], then at TAIL_BASE. */
const TOP: number[][] = [
  [0.006, 0.008, 0.01, 0.012, 0.012],
  [0.02, 0.025, 0.03, 0.058, 0.045],
  [0.035, 0.04, 0.052, 0.098, 0.08],
  [0.055, 0.059, 0.087, 0.142, 0.12],
  [0.067, 0.072, 0.115, 0.165, 0.15],
  [0.083, 0.09, 0.145, 0.187, 0.174],
  [0.093, 0.1, 0.158, 0.198, 0.185],
  [0.1, 0.11, 0.168, 0.206, 0.193],
  [0.103, 0.113, 0.168, 0.2, 0.191],
  [0.102, 0.112, 0.161, 0.19, 0.183],
  [0.099, 0.108, 0.15, 0.176, 0.17],
  [0.096, 0.104, 0.137, 0.158, 0.155],
  [0.093, 0.1, 0.126, 0.141, 0.14],
  [0.087, 0.092, 0.112, 0.122, 0.122],
  [0.079, 0.084, 0.098, 0.105, 0.105],
  [0.069, 0.075, 0.084, 0.088, 0.088],
  [0.055, 0.06, 0.068, 0.07, 0.07],
  [0.045, 0.05, 0.057, 0.058, 0.058],
  [0.038, 0.043, 0.05, 0.05, 0.05],
  [0.038, 0.043, 0.05, 0.05, 0.05],
];
/** The belly line (the base of the anal fin behind s = 0.45). */
const BOT: number[][] = [
  [0, 0, 0, 0, 0],
  [-0.01, -0.011, -0.013, -0.015, -0.015],
  [-0.015, -0.016, -0.019, -0.023, -0.023],
  [-0.021, -0.022, -0.027, -0.03, -0.03],
  [-0.027, -0.027, -0.035, -0.038, -0.039],
  [-0.037, -0.036, -0.048, -0.052, -0.05],
  [-0.044, -0.043, -0.058, -0.064, -0.062],
  [-0.052, -0.049, -0.068, -0.076, -0.073],
  [-0.056, -0.052, -0.075, -0.082, -0.08],
  [-0.059, -0.054, -0.078, -0.083, -0.082],
  [-0.06, -0.055, -0.08, -0.086, -0.084],
  [-0.061, -0.055, -0.08, -0.087, -0.085],
  [-0.06, -0.054, -0.077, -0.085, -0.084],
  [-0.055, -0.047, -0.07, -0.08, -0.076],
  [-0.045, -0.037, -0.058, -0.068, -0.065],
  [-0.032, -0.025, -0.043, -0.05, -0.048],
  [-0.017, -0.009, -0.026, -0.03, -0.03],
  [-0.006, 0.001, -0.012, -0.015, -0.015],
  [0.0, 0.007, -0.001, 0.001, 0.001],
  [0.002, 0.009, 0.004, 0.005, 0.004],
];
/** The top of the dorsal fin (y), measured at these stations. */
const D_ST = [0.13, 0.16, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.78];
const D_TOP: number[][] = [
  [0.135, 0.149, 0.155, 0.148, 0.137, 0.127, 0.121, 0.114, 0.108, 0.102, 0.096, 0.088, 0.079, 0.066, 0.054],
  [0.141, 0.161, 0.175, 0.17, 0.158, 0.143, 0.13, 0.121, 0.114, 0.108, 0.101, 0.093, 0.084, 0.072, 0.062],
  [0.219, 0.238, 0.246, 0.237, 0.218, 0.197, 0.177, 0.162, 0.151, 0.14, 0.131, 0.122, 0.11, 0.095, 0.08],
  [0.216, 0.232, 0.24, 0.232, 0.215, 0.194, 0.172, 0.16, 0.15, 0.143, 0.135, 0.124, 0.111, 0.095, 0.084],
  [0.205, 0.222, 0.236, 0.232, 0.218, 0.198, 0.181, 0.163, 0.15, 0.143, 0.133, 0.122, 0.11, 0.095, 0.082],
];
/** The tail fin, measured at these stations: [upper lobe's top, its lower edge, lower lobe's upper edge, its bottom] (y). */
const T_ST = [0.9, 0.93, 0.96, 0.99];
const T_LOBES: number[][][] = [
  [[0.1026, 0.039, -0.0112, -0.0684], [0.1202, 0.0721, -0.047, -0.0844], [0.1325, 0.1031, -0.0785, -0.0962], [0.1394, 0.1287, -0.098, -0.1]],
  [[0.1129, 0.0534, -0.0092, -0.0682], [0.1292, 0.086, -0.0458, -0.088], [0.1414, 0.1155, -0.0799, -0.1033], [0.1485, 0.1404, -0.1083, -0.1129]],
  [[0.1371, 0.0638, -0.01, -0.0796], [0.1592, 0.1075, -0.0575, -0.1044], [0.1755, 0.1429, -0.0996, -0.1228], [0.1845, 0.1734, -0.1307, -0.1334]],
  [[0.1279, 0.0551, -0.0047, -0.08], [0.1486, 0.0998, -0.0494, -0.1019], [0.1642, 0.1346, -0.0899, -0.1211], [0.1731, 0.1648, -0.1247, -0.1341]],
  [[0.121, 0.0457, -0.0088, -0.0821], [0.1413, 0.0873, -0.0577, -0.1065], [0.1564, 0.1387, -0.0997, -0.1257], [0.1636, 0.1579, -0.1309, -0.1366]],
];

/** The tail's leading edges in front of the fork, at s = 0.84, 0.86, 0.88: [upper edge, lower edge] (y). */
const T_FRONT: number[][][] = [
  [[0.0545, -0.0246], [0.071, -0.0401], [0.0876, -0.055]],
  [[0.0697, -0.0168], [0.0849, -0.0346], [0.0992, -0.0524]],
  [[0.0828, -0.0206], [0.1012, -0.0406], [0.1202, -0.0611]],
  [[0.0764, -0.0275], [0.0946, -0.0457], [0.1117, -0.0639]],
  [[0.0701, -0.0234], [0.0873, -0.0431], [0.1049, -0.0639]],
];

export const MAHI: SpeciesDef = {
  name: 'Greengold Mahi',
  // Lengths (snout to the tips of the tail) for a mahi at each class's first weight in docs/WEIGHT-RULES.md
  // (1, 3, 15, 40 and 75 lb), from the real fish's length-to-weight curve (about W kg = 0.000014 x fork cm ^ 2.92,
  // so 35, 51, 88, 124 and 154 cm to the fork), and the fork at 0.89 of the whole length as in the pictures.
  classes: [
    { id: 'baby', name: 'Baby', length: 0.39 },
    { id: 'medium', name: 'Medium', length: 0.57 },
    { id: 'large', name: 'Large', length: 1.0 },
    { id: 'massive', name: 'Massive', length: 1.39 },
    { id: 'supermassive', name: 'Supermassive', length: 1.73 },
  ],
  typical: 'medium',

  form: (g) => {
    const k = g.index;
    // =====================================================================
    // 1. What changes with size (measured on the five pictures)
    // =====================================================================
    /** The rear edge of the gill cover: the head grows longer with size. */
    const gill = g.per(0.155, 0.17, 0.19, 0.2, 0.2);
    /** The eye (s, y) and its radius. */
    const eyeS = g.per(0.066, 0.068, 0.077, 0.081, 0.082);
    const eyeY = g.per(0.023, 0.022, 0.029, 0.036, 0.034);
    const eyeR = g.per(0.0112, 0.0108, 0.0106, 0.0108, 0.0106);
    /** The corner of the mouth. */
    const mouthEndS = g.per(0.052, 0.056, 0.061, 0.066, 0.066);
    const mouthEndY = g.per(-0.006, -0.006, -0.004, 0.0, -0.001);
    /** The dorsal fin: where it starts on the nape and where it ends on the tail stalk. */
    const dFrom = g.per(0.095, 0.103, 0.092, 0.106, 0.1);
    const dTo = g.per(0.79, 0.79, 0.795, 0.805, 0.8);
    /** The anal fin: where it starts, and how deep its front lobe hangs. */
    const aFrom = g.per(0.465, 0.43, 0.46, 0.47, 0.47);
    const aLobe = g.per(0.04, 0.045, 0.05, 0.052, 0.055);
    /** The pectoral's length and the pelvics'. */
    const pect = g.per(0.145, 0.17, 0.175, 0.185, 0.185);
    const pelv = g.per(0.1, 0.105, 0.115, 0.122, 0.124);
    /** How blue the back is (the bull's is electric blue; the young are teal-green). */
    const blue = g.per(0.35, 0.55, 0.75, 0.95, 0.9);
    /** Where the blue-green back gives way to the gold flank (in `up`). */
    const band = g.per(0.4, 0.36, 0.36, 0.34, 0.34);
    /** How warm (orange-gold) the middle of the flank is. */
    const warm = g.per(0.15, 0.35, 0.5, 0.65, 0.6);
    /** The baby's dark bars. */
    const bars = g.per(1, 0, 0, 0, 0);
    /** How much older, duller skin shows (the Supermassive). */
    const age = g.per(0, 0, 0.1, 0.2, 0.45);

    // =====================================================================
    // 2. The solid
    // =====================================================================
    const back: Pts = [...ST, TAIL_BASE].map((s, i) => [s, TOP[i][k]] as [number, number]);
    const belly: Pts = [...ST, TAIL_BASE].map((s, i) => [s, BOT[i][k]] as [number, number]);
    const top = spline(back);
    const bottom = spline(belly);
    const cen = (s: number): number => 0.5 * (top(s) + bottom(s));
    const hh = (s: number): number => Math.max(0.003, 0.5 * (top(s) - bottom(s)));
    /** Turns a height y at s into the kit's `up` (-1 belly line .. +1 back line). */
    const upOf = (s: number, y: number): number => (y - cen(s)) / hh(s);
    const spot = (s: number, y: number): [number, number] => [s, upOf(s, y)];

    // From above (from the real fish): a strongly flattened body. Half the width as a share of the depth: the
    // bull's tall forehead is a narrow blade, the trunk a little under a third as wide as it is deep, the
    // tail stalk rounder.
    const headK = g.per(0.26, 0.25, 0.2, 0.165, 0.17);
    const WIDE: Pts = [
      [0, 0.36],
      [0.02, headK + 0.05],
      [0.06, headK],
      [0.12, headK * 0.97],
      [0.2, 0.19],
      [0.3, 0.18],
      [0.45, 0.17],
      [0.6, 0.17],
      [0.72, 0.19],
      [0.8, 0.24],
      [TAIL_BASE, 0.22],
    ];
    const width: Pts = WIDE.map(([s, w]) => [s, w * (top(s) - bottom(s))]);

    /** The mouth line: from the front of the snout, sloping down and back to the corner. */
    const mouthYs: Pts = [
      [0.004, g.per(0.005, 0.006, 0.008, 0.012, 0.012)],
      [0.02, g.per(0.002, 0.003, 0.005, 0.008, 0.008)],
      [0.04, g.per(-0.002, -0.002, 0.001, 0.004, 0.004)],
      [mouthEndS, mouthEndY],
    ];
    const mouthLine: Pts = mouthYs.map(([s, y]) => spot(s, y));
    const mouthY = spline(mouthYs);
    /** The rear edge of the gill cover, throat (up -1) to nape (up +1). Above the opening it runs forward over the nape. */
    const coverEdge: Pts = [
      [-1, gill - 0.075],
      [-0.75, gill - 0.034],
      [-0.45, gill - 0.009],
      [-0.1, gill],
      [0.25, gill - 0.006],
      [0.6, gill - 0.028],
      [1, gill - 0.065],
    ];
    const coverS = spline(coverEdge);

    // ---- fins ----
    const dTop = spline(D_ST.map((s, i) => [s, D_TOP[k][i]] as [number, number]));
    const dH = (s: number): number => Math.max(0.002, 1.08 * (dTop(s) - top(s)));
    // the front rays rise quickly from the nape; the last ones end in a short, nearly upright trailing edge
    const dorsalEdge: Pts = [
      [dFrom, 0],
      [dFrom + 0.008, 0.3 * dH(0.13)],
      [mix(dFrom, 0.13, 0.6), 0.75 * dH(0.13)],
      ...D_ST.map((s) => [s, dH(s)] as [number, number]),
      [dTo - 0.008, 0.78 * dH(0.78)],
      [dTo - 0.002, 0.45 * dH(0.78)],
      [dTo, 0],
    ];
    const ae = aFrom + 0.06;
    const analEdge: Pts = [
      [aFrom, 0],
      [aFrom + 0.02, 0.45 * aLobe],
      [aFrom + 0.045, 0.88 * aLobe],
      [aFrom + 0.06, aLobe],
      [aFrom + 0.064, 0.84 * aLobe],
      [aFrom + 0.072, 0.62 * aLobe],
      [ae + 0.05, 0.44 * aLobe],
      [mix(ae, 0.78, 0.6), 0.36 * aLobe],
      [0.775, 0.28 * aLobe],
      [0.79, 0.2 * aLobe],
      [0.797, 0],
    ];
    /** The tail: two long narrow lobes in a deep fork, drawn from the five pictures' measurements. */
    const tailRoot = 0.808;
    const mid = cen(TAIL_BASE);
    const halfStalk = 0.5 * (top(tailRoot) - bottom(tailRoot));
    const L = T_LOBES[k];
    const yUp = (i: number, j: number): number => L[i][j] - mid;
    const tipUp: [number, number] = [0.998, mix(L[3][0], L[3][1], 0.5) + 0.004 - mid];
    const tipLo: [number, number] = [g.per(0.982, 0.996, 0.996, 0.995, 0.995), mix(L[3][2], L[3][3], 0.5) - 0.003 - mid];
    const crotch: [number, number] = [g.per(0.888, 0.886, 0.886, 0.885, 0.886), mix(L[0][1], L[0][2], 0.5) - mid];
    const tailEdge: Pts = [
      [tailRoot, -halfStalk],
      ...[0, 1, 2].map((i) => [0.84 + 0.02 * i, T_FRONT[k][i][1] - mid] as [number, number]),
      ...T_ST.slice(0, 3).map((s, i) => [s, yUp(i, 3)] as [number, number]),
      ...(k === 0 ? [] : [[0.99, yUp(3, 3)] as [number, number]]),
      tipLo,
      ...(k === 0 ? [] : [[0.985, yUp(3, 2)] as [number, number]]),
      ...[2, 1, 0].map((i) => [T_ST[i], yUp(i, 2)] as [number, number]),
      crotch,
      ...[0, 1, 2, 3].map((i) => [T_ST[i], yUp(i, 1)] as [number, number]),
      tipUp,
      ...[3, 2, 1, 0].map((i) => [T_ST[i] - (i === 3 ? 0.002 : 0), yUp(i, 0)] as [number, number]),
      ...[2, 1, 0].map((i) => [0.84 + 0.02 * i, T_FRONT[k][i][0] - mid] as [number, number]),
      [tailRoot, halfStalk],
    ];

    // Fins. The dorsal: deep royal blue, its rays lit blue-green. The pectoral: olive gold, clear between
    // rays that run blue toward its edge. The rest: yellow, the anal edged blue along its base.
    const DORSAL = mahiFin({ web: g.per(0x1a4690, 0x18429a, 0x163c9c, 0x16389c, 0x183690), ray: g.per(0x2a7ab8, 0x2a72c0, 0x2a68c4, 0x2a62c4, 0x2a5cb8), base: g.per(0x1f6c8c, 0x1d5e98, 0x1a50a0, 0x1a4aa4, 0x1a4698), edge: g.per(0x163c80, 0x16388a, 0x14348c, 0x14308c, 0x142e84), flesh: 0.08, streak: 0.12, rayWide: 1.3, rayShow: 0.85, relief: 0.6, rough: 0.5 }, { glint: 0x3c9cc8, glintK: 0.16, seed: 3 });
    const PECT = mahiFin({ web: 0x9aa858, ray: 0x4a8478, base: 0xc8b448, edge: 0x5a90b8, flesh: 0.12, streak: 0.4, rayWide: 1.4, rayShow: 0.85, relief: 0.6, rough: 0.42 }, { glint: 0x4aa8d8, glintK: 0.25, edgeBlue: 0.55, seed: 5 });
    const PELV = mahiFin({ web: 0xe4c02c, ray: 0xd2a822, base: 0xe8c840, edge: 0xd8c860, flesh: 0.14, streak: 0.15, rayWide: 1.2, relief: 0.5, rough: 0.48 }, { glint: 0xfff0a0, glintK: 0.14, lead: 0x3a78b8, seed: 7 });
    const ANAL = mahiFin({ web: 0xe2bc26, ray: 0xcea220, base: 0xe0bc34, edge: 0xdcc65a, flesh: 0.1, streak: 0.15, rayWide: 1.3, relief: 0.55, rough: 0.46 }, { glint: 0xfff0a0, glintK: 0.14, baseBlue: 0.6, lead: 0x3a78b8, seed: 9 });
    const TAIL = mahiFin({ web: 0xe2b822, ray: 0xcc9c1c, base: 0xd8b02c, edge: 0xd8c050, flesh: 0.1, streak: 0.15, rayWide: 1.3, relief: 0.6, rough: 0.44 }, { glint: 0xfff0a0, glintK: 0.14, baseBlue: 0.35, seed: 11 });

    // =====================================================================
    // 3. The skin
    // =====================================================================
    const C = srgb;
    const BLUE_TOP = mixC(C(0x1c5e7c), C(0x163a98), blue); // along the dorsal's base
    const BLUE = mixC(C(0x1f8084), C(0x1a56b0), blue); // the back
    const TEAL = mixC(C(0x2a9a78), C(0x1f88a8), blue * 0.7); // the upper side
    const GREEN = C(0x4aa64e); // green scales where the back meets the gold
    const OLIVE = C(0x8aa828);
    const GOLD = C(0xe0aa12);
    const GOLD_WARM = C(0xdc8a0e);
    const YELLOW = C(0xe8c218);
    const CREAM = C(0xecd468);
    const SPOT = [C(0x1a3cd0), C(0x1430a8), C(0x1d56c8), C(0x10288a)];
    const SPECK = C(0x2a6a48);
    const FLECK_G = C(0x5cb860);
    const FLECK_C = C(0x3aa890);
    const BAR = C(0x2c7a50);
    const G = 900; // fineness of the grain
    /** Lighter or darker by `k`, the way gold skin does it: darker gold runs toward amber, not toward olive. */
    const warmK = (c: C3, k: number, goldness: number): C3 => {
      if (k >= 1 || goldness <= 0) return mulC(c, k);
      const w = goldness;
      return [c[0] * mix(k, Math.sqrt(k), w), c[1] * k, c[2] * mix(k, k * k, w)];
    };

    /** The colour of the skin at height `u` on the side (before spots), and how green-blue it is (0 gold .. 1 blue). */
    const ground = (u: number, s: number, id: number, cloud: number, cloud2: number, aa: number): { col: C3; dark: number } => {
      // where the back gives way to the gold, wandering a little; a touch lower toward the tail stalk
      const b = band + 0.1 * (cloud - 0.5) - 0.06 * smooth(0.55, 0.8, s) + 0.06 * smooth(0.3, 0.18, s);
      // each scale decides for itself near the edge of the gold (a mosaic), blending to a smooth mix where scales are too small to draw
      const t = smooth(b - 0.1, b + 0.22, u);
      const pick = smooth(id - 0.1, id + 0.1, 1.2 * t - 0.1);
      const green = mix(pick, t, smooth(0.12, 0.45, aa));
      // gold side: lemon below, a warm orange-gold band along the middle, gold above
      let gold = mixC(YELLOW, GOLD, smooth(-0.35, 0.15, u + 0.1 * (cloud2 - 0.5)));
      gold = mixC(gold, GOLD_WARM, warm * smooth(-0.45, -0.1, u) * smooth(0.35, 0.0, u) * (0.6 + 0.6 * cloud2) * 0.55);
      gold = mixC(gold, CREAM, smooth(-0.65, -0.97, u) * 0.6);
      gold = mixC(gold, OLIVE, smooth(b - 0.35, b, u) * 0.35);
      // blue-green side: green at the edge of the gold, teal above, blue along the top
      let bg = mixC(GREEN, TEAL, smooth(b - 0.05, b + 0.25, u + 0.12 * (id - 0.5)));
      bg = mixC(bg, BLUE, smooth(b + 0.12, 0.8, u + 0.1 * (cloud - 0.5)));
      bg = mixC(bg, BLUE_TOP, smooth(0.72, 1.0, u));
      return { col: mixC(gold, bg, green), dark: green };
    };

    /**
     * Scattered round spots in the side view: one chance of a spot per cell of a jittered grid `c` wide, each its
     * own size (mostly small, a few large) and its own blue. Returns how much spot covers (x, y), and the spot's id.
     */
    const spotsAt = (x: number, y: number, c: number, seed: number, chance: number, rLo: number, rHi: number, px: number): [number, number] => {
      const xi = Math.floor(x / c);
      const yi = Math.floor(y / c);
      let best = 0;
      let bid = 0;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const a = xi + i;
          const b = yi + j;
          if (hash(a, b, seed) > chance) continue;
          const cx = (a + 0.1 + 0.8 * hash(a, b, seed + 1)) * c;
          const cy = (b + 0.1 + 0.8 * hash(a, b, seed + 2)) * c;
          const r = c * mix(rLo, rHi, Math.pow(hash(a, b, seed + 3), 2.4));
          const dx = x - cx;
          const dy = y - cy;
          let d = Math.hypot(dx, dy) / r;
          if (d > 1.6) continue;
          // not quite round
          const an = Math.atan2(dy, dx);
          d *= 1 + 0.06 * Math.sin(an * 2 + hash(a, b, seed + 4) * 6.3) + 0.04 * Math.sin(an * 5 + hash(a, b, seed + 6) * 6.3);
          const soft = Math.max(0.18, (1.2 * px) / r);
          const m = smooth(1 + soft, 1 - soft, d) * Math.min(1, r / Math.max(1e-6, 0.8 * px));
          if (m > best) {
            best = m;
            bid = hash(a, b, seed + 5);
          }
        }
      }
      return [best, bid];
    };
    /** The blue spots and the fine dark green specks, laid over the colour `col` at height `u`. */
    const spotted = (col: C3, x: number, y: number, u: number, s: number, px: number, onHead: number): C3 => {
      // spots from the lower edge of the blue back down past the middle of the side, fewer low down
      const where = smooth(-0.6, -0.2, u) * smooth(band + 0.35, band + 0.05, u) * smooth(0.06, 0.1, s) * smooth(0.8, 0.7, s);
      if (where <= 0) return col;
      const [m, id] = spotsAt(x, y, 0.0092, 71, 0.6 * where * (1 - 0.35 * onHead), 0.12, 0.34, px);
      if (m > 0) {
        const sc = SPOT[Math.min(3, Math.floor(id * 4))];
        // a faint pale rim, and a slightly darker heart
        col = mixC(col, mulC(sc, 0.92 + 0.16 * id), m * (0.9 - 0.1 * onHead));
      }
      const [m2] = spotsAt(x + 0.31, y + 0.17, 0.0055, 83, 0.5 * where, 0.08, 0.26, px);
      if (m2 > 0) col = mixC(col, mixC(SPOT[2], SPECK, smooth(-0.1, 0.3, u)), m2 * 0.45);
      return col;
    };

    const body = (p: BodyPoint): Skin => {
      const sc = p.scale!;
      const { d, aa, id } = sc;
      const s = p.s;
      const u = mix(sc.cup, p.up, 0.6);
      const cloud = fbm(p.x * 9, (p.y + 0.4 * p.z) * 9, 3, 3);
      const cloud2 = fbm(p.x * 26 + 5, (p.y + 0.4 * p.z) * 26, 7, 3);
      const grain = noise3(p.x * G, p.y * G, p.z * G, 3);
      const fine = smooth(0.0012, 0.0004, p.px);
      const sharp = smooth(0.3, 0.1, aa);

      // the mosaic of tiny scales: green and gold side by side where the back meets the flank
      const cell = cells3(p.x * 300, p.y * 300, p.z * 300, 17);
      const pebble = smooth(0.0, 0.55, cell[0]) * fine;
      const gr = ground(u, s, cell[1], cloud, cloud2, p.px * 300);
      let col = gr.col;
      // each scale a touch lighter or darker, and shifted a little toward gold, green or blue: the living shimmer
      // on the blue back, scattered single scales catch the light green, cyan or gold: the fine mosaic of the pictures
      const shift = hash(Math.floor(cell[1] * 9973), 3, 5);
      const iri = shift < 0.3 ? FLECK_G : shift < 0.55 ? FLECK_C : shift < 0.62 ? GOLD : BLUE_TOP;
      const fleck = gr.dark * (0.18 + 0.42 * smooth(0.6, 0.85, hash(Math.floor(cell[1] * 7919), 5, 9))) * mix(1, 0.55, smooth(0.8, 1, u));
      col = mixC(col, iri, fleck * mix(0.45, 1, sharp));
      const goldish = 1 - gr.dark;
      col = warmK(col, (0.96 + 0.08 * cell[1] * fine + 0.04 * (1 - fine)) * (0.95 + 0.1 * cloud) * (1 - 0.04 * pebble), goldish);
      // the baby's bars: soft dark green bands down the side, fading below the middle
      if (bars > 0) {
        const BARS = [0.26, 0.346, 0.418, 0.514, 0.594, 0.685];
        let bar = 0;
        for (const b of BARS) {
          const w = 0.011 + 0.003 * Math.sin(b * 40);
          bar = Math.max(bar, smooth(w, w * 0.35, Math.abs(s - b + 0.006 * (cloud2 - 0.5) + 0.01 * (u - 0.3))));
        }
        bar *= smooth(-0.6, 0.0, u) * smooth(1.05, 0.8, u);
        col = mixC(col, mixC(BAR, mulC(col, 0.55), 0.3), bar * 0.62 * bars);
      }
      col = spotted(col, p.x, p.y, u, s, p.px, 0);
      // the scales themselves: tiny, a soft shadow under each rim and a faint lit edge, barely there
      col = warmK(col, 1 - 0.05 * sc.under * sharp, goldish);
      col = mulC(col, 1 + 0.03 * smooth(0.6, 0.95, d) * smooth(-0.2, 0.5, sc.lx) * sharp);
      // countershading: the top of the back a shade darker, the belly a shade lighter
      col = mulC(col, 1 - 0.2 * smooth(0.55, 1, p.up) + 0.08 * smooth(-0.4, -1, p.up));
      // older fish: a little duller and blotchier
      col = warmK(col, 1 - age * 0.12 * smooth(0.45, 0.75, cloud2), goldish);
      col = warmK(col, 0.97 + 0.06 * grain * fine, goldish);
      // the last scales run onto the root of the tail fin
      col = mixC(col, mixC(GOLD, TEAL, smooth(-0.2, 0.6, p.up)), smooth(TAIL_BASE - 0.025, TAIL_BASE, s) * 0.35);

      const blueness = gr.dark;
      return {
        col,
        h: sc.h * 0.2 + 0.00003 * pebble + 0.00002 * grain * fine,
        rough: mix(0.33, 0.3, blueness) + 0.06 * sc.under + 0.05 * cloud2 + 0.1 * smooth(0.7, 1, p.up),
        metal: mix(0.1, 0.26, blueness) * (0.8 + 0.4 * id) * (1 - 0.5 * smooth(-0.6, -0.95, p.up)),
      };
    };

    // ---- the head ----
    // The bones of the head are placed in a frame carried from the bull: across from the eye to the gill cover's
    // edge, and up and down in shares of the head's depth there.
    const D = top(gill) - bottom(gill);
    const H = (a: number, b: number): [number, number] => [eyeS + a * (gill - eyeS), eyeY + b * D];
    /** The preopercle: an arc down behind the eye and forward under the cheek. */
    const PREOP: Pts = smoothLine([H(0.33, 0.16), H(0.52, 0.02), H(0.6, -0.08), H(0.56, -0.2), H(0.42, -0.27), H(0.18, -0.3), H(0.02, -0.28)]);
    /** The upper jaw bone's upper edge: from the snout back above the mouth to its broad rounded end. */
    const MAX_TOP: Pts = smoothLine([
      [0.008, mouthY(0.008) + 0.013],
      [0.03, mouthY(0.03) + 0.014],
      [mouthEndS - 0.008, mouthEndY + 0.017],
      [mouthEndS + 0.006, mouthEndY + 0.012],
      [mouthEndS + 0.011, mouthEndY + 0.002],
      [mouthEndS + 0.008, mouthEndY - 0.006],
      [mouthEndS, mouthEndY - 0.008],
    ]);
    /** The lower edge of the lower jaw, chin to under the corner of the mouth. */
    const JAW_FOOT: Pts = smoothLine([
      [0.004, mouthY(0.004) - 0.012],
      [0.03, mouthY(0.03) - 0.016],
      [mouthEndS, mouthEndY - 0.024],
      [mouthEndS + 0.03, mouthEndY - 0.036],
    ]);
    const polyD = (pts: Pts, s: number, y: number): number => {
      let best = 9;
      for (let i = 0; i + 1 < pts.length; i++) {
        const [s0, y0] = pts[i];
        const [s1, y1] = pts[i + 1];
        const bx = s1 - s0;
        const by = y1 - y0;
        const t = clamp(((s - s0) * bx + (y - y0) * by) / (bx * bx + by * by), 0, 1);
        const dd = Math.hypot(s - s0 - bx * t, y - y0 - by * t);
        if (dd < best) best = dd;
      }
      return best;
    };
    /** Signed side of a polyline (+ on the left going along it). */
    const polySide = (pts: Pts, s: number, y: number): number => {
      let best = 9;
      let sign = 1;
      for (let i = 0; i + 1 < pts.length; i++) {
        const [s0, y0] = pts[i];
        const [s1, y1] = pts[i + 1];
        const bx = s1 - s0;
        const by = y1 - y0;
        const t = clamp(((s - s0) * bx + (y - y0) * by) / (bx * bx + by * by), 0, 1);
        const dd = Math.hypot(s - s0 - bx * t, y - y0 - by * t);
        if (dd < best) {
          best = dd;
          sign = bx * (y - y0) - by * (s - s0) >= 0 ? 1 : -1;
        }
      }
      return best * sign;
    };
    const HEAD_TOP = mixC(C(0x2a8a7a), C(0x2270b0), blue * 0.8);
    const HEAD_GREEN = C(0x5aa040);
    const STREAK = C(0x1f5e58);
    const CHEEK = C(0xe8c424);
    const JAW = C(0xf0d460);
    const THROAT = C(0xf2dc70);
    const LIP_UP = C(0x6a9a52);
    const W = g.per(1.15, 1.05, 1, 0.95, 0.95); // relief width scale (the young head is smaller and smoother)

    const head = (p: BodyPoint): Skin => {
      const { s, up: u, y } = p;
      const fine = smooth(0.0014, 0.0005, p.px);
      const cloud = fbm(p.x * 22, (p.y + 0.4 * p.z) * 22, 5, 3);
      const cloud2 = fbm(p.x * 60 + 9, (p.y + 0.4 * p.z) * 60, 15, 3);
      const grain = noise3(p.x * G, p.y * G, p.z * G, 3);
      const edge = coverS(u);
      const ex = (s - eyeS) / eyeR;
      const ey = (y - eyeY) / eyeR;
      const eyeD = Math.hypot(ex, ey);

      // The ground colour, as on the body but with the green reaching lower over the head (to the eye).
      const cell = cells3(p.x * 420, p.y * 420, p.z * 420, 17);
      const aaC = p.px * 420;
      // On the head the blue-green comes down the whole tall forehead to just above the eye, and the cheek and
      // jaws below are gold: height is measured from that line (band at it, +1 on top, -1 underneath).
      const near = smooth(edge - 0.035, edge, s);
      const yb = mix(eyeY + 0.9 * eyeR, cen(s) + band * hh(s), smooth(eyeS + 0.02, edge, s)) + 0.004 * (cloud - 0.5);
      const hHead = y > yb ? band + ((1 - band) * (y - yb)) / Math.max(0.004, top(s) - yb) : band - ((1 + band) * (yb - y)) / Math.max(0.004, yb - bottom(s));
      // the face stays green-teal up its front; the full blue only comes in over the crown toward the nape
      const hc = hHead > band ? band + (hHead - band) * mix(0.62, 1, smooth(eyeS, edge + 0.02, s)) : hHead;
      const hu = mix(hc, u, near);
      const gr = ground(hu, s, cell[1], cloud, cloud2, aaC);
      let col = gr.col;
      // gold and green scales scattered through the teal of the forehead (the face's mosaic)
      const fl = hash(Math.floor(cell[1] * 7919), 7, 3);
      col = mixC(col, fl < 0.5 ? HEAD_GREEN : GOLD, gr.dark * smooth(0.45, 0.8, Math.abs(fl - 0.5) * 2) * 0.55 * smooth(1.0, 0.6, hu) * smooth(0.0012, 0.0004, p.px));
      col = mixC(col, HEAD_TOP, smooth(0.6, 0.98, hu + 0.1 * (cloud - 0.5)) * 0.6);
      col = mixC(col, HEAD_GREEN, smooth(0.1, 0.45, u) * smooth(0.85, 0.55, u) * smooth(gill, eyeS, s) * 0.25);
      // the dark teal streak through the eye, toward the snout (clearest on the young)
      const ys = mix(eyeY, mouthY(0.01) + 0.01, smooth(eyeS, 0.01, s));
      const streak = smooth(0.012, 0.004, Math.abs(y - ys - 0.002)) * smooth(0.0, 0.02, s) * smooth(eyeS + 0.035, eyeS + 0.005, s) * (1 - smooth(0.9, 1.4, 2 - eyeD));
      col = mixC(col, STREAK, streak * g.per(0.55, 0.5, 0.4, 0.3, 0.3));

      // Plates: the cheek and gill cover gold; the lower jaw and throat paler; the upper lip olive green.
      const yM = mouthY(Math.min(s, mouthEndS));
      const below = smooth(yM + 0.002, yM - 0.004, y) * smooth(mouthEndS + 0.035, mouthEndS + 0.005, s);
      const throat = smooth(-0.55, -0.85, u) * smooth(0.02, 0.06, s);
      const cheek = smooth(0.2, -0.1, u) * smooth(eyeS - 0.01, eyeS + 0.02, s) * (1 - throat);
      col = mixC(col, CHEEK, cheek * 0.35);
      col = mixC(col, JAW, below * 0.6);
      col = mixC(col, THROAT, throat * 0.7 * (1 - near));
      const maxSide = polySide(MAX_TOP, s, y);
      const onMax = smooth(0.0015, -0.0015, maxSide) * smooth(yM - 0.001, yM + 0.002, y) * smooth(mouthEndS + 0.013, mouthEndS + 0.008, s);
      col = mixC(col, LIP_UP, onMax * 0.45);
      col = spotted(col, p.x, p.y, hu, s, p.px, 1);

      // Soft relief, the way the light finds the bones: the gill cover domed, a soft groove round the
      // preopercle with its lip lit, the upper jaw bone a raised plate, the lower jaw's foot, folds on the throat.
      const dPre = polySide(PREOP, s, y);
      const preG = smooth(0.007 * W, 0.0, Math.abs(dPre + 0.0015)) * (0.7 + 0.6 * cloud2);
      const preLip = smooth(0.006 * W, 0.0, -dPre) * smooth(-0.0008, 0.0015, -dPre);
      const behindPre = smooth(0.0, 0.004, -dPre);
      const cover = behindPre * smooth(edge + 0.002, edge - 0.006, s) * smooth(-0.85, -0.6, u) * smooth(0.65, 0.35, u);
      const dome = cover * Math.sin(Math.PI * clamp((s - (edge - 0.07)) / 0.07, 0, 1));
      const maxEdge = smooth(0.0035 * W, 0.0005, Math.abs(maxSide)) * smooth(mouthEndS + 0.014, mouthEndS + 0.006, s) * smooth(0.004, 0.012, s);
      const jawFoot = smooth(0.004 * W, 0.0006, polyD(JAW_FOOT, s, y));
      const jawBulge = below * smooth(0.0, 0.006, polyD(JAW_FOOT, s, y)) * smooth(-0.006, 0.0, -polySide(JAW_FOOT, s, y) - 0.0);
      // the throat's folds: arcs that follow the belly line under the gill cover
      const fu = (u + 1) / 0.32;
      const folds = (0.5 + 0.5 * Math.cos(fu * Math.PI * 2 * 2.5 + 2 * (cloud - 0.5))) * smooth(-0.55, -0.72, u) * smooth(edge, edge - 0.08, s) * smooth(mouthEndS + 0.01, mouthEndS + 0.04, s) * fine;
      // the cheek bulges a little under and behind the eye
      const cheekB = smooth(2.6, 0.8, Math.hypot((s - eyeS - 0.02) / (0.035 * W), (y - eyeY + 0.025) / (0.03 * W)));
      // the bony ridge over the eye and the socket's lower rim
      const brow = smooth(0.5, 0, Math.abs(eyeD - 1.75)) * smooth(-0.2, 0.6, ey / Math.max(1e-6, eyeD));
      // pebbly skin, as on the body
      const pebble = smooth(0.0, 0.5, cell[0]) * fine;
      const goldish = 1 - gr.dark;
      col = warmK(col, 1 - 0.16 * preG + 0.1 * preLip - 0.14 * maxEdge - 0.1 * jawFoot - 0.07 * folds + 0.05 * dome, goldish);
      col = warmK(col, (0.95 + 0.1 * cell[1]) * (0.95 + 0.1 * cloud) * (0.97 + 0.06 * grain * fine), goldish);
      col = warmK(col, 1 - 0.06 * pebble, goldish);
      // the skin right round the eye a little darker (the bone of the socket)
      col = mixC(col, mulC(HEAD_GREEN, 0.8), 0.45 * smooth(1.9, 1.2, eyeD));
      col = mulC(col, 1 - 0.1 * smooth(1.5, 1.1, eyeD));
      return {
        col,
        h:
          0.0022 * dome + 0.0016 * cheekB + 0.0012 * onMax - 0.0011 * preG + 0.0005 * preLip - 0.001 * maxEdge - 0.0008 * jawFoot + 0.0006 * jawBulge -
          0.00045 * folds + 0.0006 * brow + 0.00004 * pebble + 0.00002 * grain * fine,
        rough: 0.34 + 0.06 * cloud2 + 0.06 * throat + 0.08 * pebble,
        metal: mix(0.12, 0.26, gr.dark) * (1 - 0.5 * throat),
      };
    };

    return {
      back,
      belly,
      width,
      // the bull's forehead narrows to a keel; the belly is round
      boxTop: [[0, 2.0], [0.04, g.per(1.9, 1.9, 1.75, 1.6, 1.65)], [0.12, g.per(1.9, 1.9, 1.8, 1.7, 1.75)], [0.3, 1.9], [0.6, 1.95], [TAIL_BASE, 2.0]],
      boxBelly: [[0, 2.0], [0.1, 2.1], [0.3, 2.1], [0.6, 2.0], [TAIL_BASE, 2.0]],
      snout: { len: 0.01, round: 0.55 },
      tailBase: TAIL_BASE,

      head: {
        edge: coverEdge,
        gill: { lift: 0.0012, from: -0.82, to: 0.2 },
        mouth: {
          line: mouthLine,
          lip: g.per(0.003, 0.003, 0.0033, 0.0035, 0.0035),
          lipColour: g.per(0xb8b464, 0xb4b060, 0xb0aa5c, 0xaca458, 0xa69c54),
          cut: 0.0016,
          open: {
            gape: g.per(14, 15, 16, 18, 18),
            inside: 0x8c4842,
            throat: 0x1c0808,
            depth: 0.85,
            teeth: [
              { jaw: 'upper', from: 0.006, to: mouthEndS - 0.012, n: 18, len: [0.0016, 0.001], width: 0.45, curve: 0.4, colour: 0xd8d0bc, jitter: 0.4 },
              { jaw: 'lower', from: 0.006, to: mouthEndS - 0.014, n: 16, len: [0.0014, 0.0009], width: 0.45, curve: 0.4, colour: 0xd8d0bc, jitter: 0.4 },
            ],
          },
        },
        eye: {
          at: spot(eyeS, eyeY),
          r: eyeR,
          pupil: 0.46,
          iris: g.per(0xc89428, 0xcc9226, 0xd08e24, 0xd08a22, 0xc88420),
          ring: g.per(0xf4d060, 0xf4cc58, 0xf2c650, 0xf0c04a, 0xecb844),
        },
        nostrils: [
          { at: spot(eyeS * 0.58, eyeY + 0.003), r: 0.0009 },
          { at: spot(eyeS * 0.7, eyeY + 0.005), r: 0.0008 },
        ],
      },

      fins: {
        median: [
          { name: 'dorsal', on: 'back', from: dFrom, to: dTo, edge: dorsalEdge, rake: 0.6, rays: 64, thick: 0.0045, paint: DORSAL },
          { name: 'anal', on: 'belly', from: aFrom, to: 0.797, edge: analEdge, rake: 0.45, rays: 28, thick: 0.004, paint: ANAL },
        ],
        tail: { root: tailRoot, edge: tailEdge, rays: 34, thick: 0.007, paint: TAIL },
        paired: [
          {
            name: 'pectoral',
            // behind the gill cover just below the middle: a long scythe sweeping back, its upper edge straight
            base: [spot(gill + 0.022, mix(bottom(gill), top(gill), 0.3)), spot(gill + 0.016, mix(bottom(gill), top(gill), 0.42))],
            dir: [1, 0.1, 0.2],
            edge: [
              [0, -0.016],
              [0.2 * pect, -0.019],
              [0.45 * pect, -0.014],
              [0.72 * pect, -0.004],
              [0.92 * pect, 0.007],
              [pect, 0.013],
              [0.9 * pect, 0.017],
              [0.6 * pect, 0.02],
              [0.3 * pect, 0.02],
              [0, 0.016],
            ],
            rays: 19,
            thick: 0.0028,
            paint: PECT,
          },
          {
            name: 'pelvic',
            // under the throat below the pectoral: a long blade hanging down and back
            base: [spot(gill + 0.004, mix(bottom(gill + 0.004), top(gill + 0.004), 0.02)), spot(gill + 0.02, mix(bottom(gill + 0.02), top(gill + 0.02), 0.05))],
            dir: [1, -1, 0.25],
            edge: [
              [0, -0.011],
              [0.3 * pelv, -0.02],
              [0.7 * pelv, -0.017],
              [pelv, -0.002],
              [0.85 * pelv, 0.014],
              [0.45 * pelv, 0.022],
              [0, 0.011],
            ],
            rays: 6,
            thick: 0.0028,
            paint: PELV,
          },
        ],
      },

      // Tiny scales (about 150 along the side in the real fish), barely there: the kit lays them out and the
      // body's painter keeps their rims faint.
      scales: { along: 150, rows: g.per(28, 28, 32, 34, 34), from: gill - 0.02, to: TAIL_BASE, shrink: 0.3, pinch: 0.05, lap: [1.05, 0.85], relief: 0.006, jitter: 0.2, seed: 41 },
      skin: { head, body },

      // =====================================================================
      // 4. Trophy marks: the Supermassive's long healed slash across the forehead
      // =====================================================================
      marks: g.per([], [], [], [], [scar(spot(0.168, 0.176), spot(0.03, 0.074), 0.007, 0x9a7268)]),
    };
  },
};

/** A polyline through the points, rounded off (Catmull-Rom, eight pieces between each pair). */
function smoothLine(pts: Pts): Pts {
  const out: Pts = [];
  const P = (i: number): [number, number] => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
    for (let k = 0; k < 8; k++) {
      const t = k / 8;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (j: 0 | 1): number => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// ---------------------------------------------------------------------------
// The fins' painter
// ---------------------------------------------------------------------------

interface MahiFin {
  /** The colour of the light that plays along the rays. */
  glint: number;
  glintK: number;
  seed: number;
  /** A blue edge (the pectoral's). */
  edgeBlue?: number;
  /** A blue band along the base (the anal fin's, the tail's root). */
  baseBlue?: number;
  /** A blue leading ray. */
  lead?: number;
}

/** The kit's fin painter, with light playing along the rays and blue touches where the mahi has them. */
function mahiFin(look: FinLook, o: MahiFin): FinPainter {
  const base = finPaint(look);
  const glint = srgb(o.glint);
  const BLUE = srgb(0x2a5ec8);
  const lead = o.lead !== undefined ? srgb(o.lead) : null;
  return (p: FinPoint): Skin => {
    const sk = base(p);
    let col = sk.col;
    // each ray a rounded rod: its crest catches the light in long runs, the web either side stays dark
    const n = p.rays;
    const cell = p.u * n;
    const t = cell - Math.floor(cell) - 0.5;
    const id = Math.floor(cell);
    const aa = Math.max(p.du * n, 0.02);
    const crest = smooth(0.2 + aa, 0.04, Math.abs(t + 0.04)) * Math.min(1, 0.25 / aa);
    const run = smooth(0.35, 0.75, noise(id * 2.7 + o.seed, p.v * 2.5, o.seed) * 0.7 + noise(id * 5.1, p.v * 9, o.seed + 1) * 0.3);
    const streak = crest * (0.35 + 0.65 * run);
    col = mixC(col, glint, streak * o.glintK * 2.2);
    if (o.edgeBlue) col = mixC(col, BLUE, smooth(0.55, 0.95, p.v) * o.edgeBlue * (0.7 + 0.3 * run));
    if (o.baseBlue) {
      // blue speckles crowding toward the base
      const sp = smooth(0.62, 0.75, noise((p.u * p.span) / 0.004, (p.v * p.len) / 0.004, o.seed + 7));
      col = mixC(col, BLUE, Math.max(smooth(0.25, 0.05, p.v) * 0.35, sp * smooth(0.5, 0.1, p.v)) * o.baseBlue);
    }
    if (lead) col = mixC(col, lead, smooth(0.06, 0.015, p.u) * 0.6);
    col = mulC(col, (0.95 + 0.1 * noise(p.u * 4 + o.seed, p.v * 3, o.seed + 2)) * (1 - 0.12 * smooth(0.1, 0.4, Math.abs(t)) * Math.min(1, 0.25 / aa)));
    return { ...sk, col, metal: 0.03 + 0.08 * streak, rough: sk.rough - 0.05 * streak };
  };
}
