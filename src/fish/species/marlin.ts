/**
 * Cobaltback Marlin (real model: the Atlantic blue marlin, Makaira nigricans).
 * Modelled from the owner's pictures in `reference/marlin/` (one per class, head to the left).
 *
 * What the pictures show, and how it changes with size:
 *   Baby, Medium   slim (deepest about 0.19 of the length), a tall pointed front dorsal lobe, a bright
 *                  cobalt back and vivid pale-blue bars of beads running down into the silver.
 *   Large          deeper (0.25), the lobe lower for its size, the bars thinner and fainter.
 *   Massive        deepest (0.27), a navy back with a bronze cheek and bronze-violet sheen where it
 *                  melts into the silver, faint broken bars, the tip of the bill worn pale.
 *   Supermassive   the Massive's outline, slate-navy and duller, the bars almost gone, a long healed
 *                  gash across the shoulder and a worn bill.
 * All five: a long round bill; the lower jaw a little shorter, the mouth a little open; a big dark eye;
 * a bronze cheek over a smooth gill cover; the front dorsal lobe tall and sickle-shaped with a low ridge
 * running back almost to the tail; a long narrow pectoral blade laid along the side; thin pelvic
 * streamers under the throat; a sickle anal fin; small second dorsal and anal fins; a thin tail stalk
 * with keels; a stiff, narrow crescent tail, its lower lobe the longer. Fine skin, no scales showing.
 *
 * Places are written as (s, y) measured on the Massive picture (y = 0 on the line through the tip of
 * the bill) and carried to the other classes by `fromM`: the head grows or shrinks along s (and sits
 * further back behind the longer bills of the Medium and Large) and a point keeps its `up` (its share of
 * the way from belly to back).
 */
import { cells3, fbm, hash, mix, outline, mixC, mulC, noise, noise3, smooth, spline, srgb, type C3, type Pts } from '../paintkit';
import { scar, type BodyPoint, type FinPainter, type FinPoint, type Skin, type SpeciesDef } from '../form';
import { finPaint } from '../skin';

/** Where the body ends and the tail fin begins. */
const TAIL_BASE = 0.86;
/** The rear edge of the gill cover on the Massive picture. */
const M_GILL = 0.228;

/** The Massive's back line, (s, y). Under the dorsal fin it is where the fin meets the body. */
const M_BACK: Pts = [
  [0, 0.0005], [0.006, 0.0042], [0.012, 0.0056], [0.02, 0.0068], [0.03, 0.0078], [0.04, 0.0085], [0.05, 0.0095],
  [0.06, 0.0107], [0.07, 0.0123], [0.08, 0.0149], [0.09, 0.0181], [0.1, 0.0213], [0.11, 0.0256], [0.12, 0.0309],
  [0.13, 0.0368], [0.14, 0.0427], [0.15, 0.051], [0.16, 0.0595], [0.18, 0.0755], [0.2, 0.0875], [0.22, 0.0965],
  [0.25, 0.1045], [0.28, 0.109], [0.31, 0.11], [0.35, 0.108], [0.4, 0.1025], [0.45, 0.0955], [0.5, 0.088],
  [0.55, 0.08], [0.6, 0.072], [0.65, 0.063], [0.7, 0.0525], [0.75, 0.0395], [0.79, 0.0285], [0.82, 0.0225],
  [0.84, 0.0205], [TAIL_BASE, 0.02],
];
/**
 * The Massive's belly line. In front of 0.027 it is the underside of the bill; behind, the lower jaw and
 * throat with the mouth SHUT: the picture's open jaw lifted back by the kit's drop (17 degrees about the
 * corner of the mouth at 0.105), so that opened again it lands where the picture has it.
 */
const M_BELLY: Pts = [
  [0, -0.0005], [0.006, -0.004], [0.012, -0.0053], [0.02, -0.006], [0.025, -0.0065], [0.028, -0.0078], [0.031, -0.0112],
  [0.035, -0.0152], [0.04, -0.0184], [0.045, -0.022], [0.05, -0.025], [0.06, -0.0328], [0.07, -0.041], [0.08, -0.0505],
  [0.09, -0.0598], [0.1, -0.0688], [0.11, -0.0765], [0.12, -0.0828], [0.13, -0.0885], [0.14, -0.0935],
  [0.16, -0.1015], [0.18, -0.1115], [0.2, -0.1195], [0.22, -0.1265], [0.25, -0.134], [0.28, -0.1395], [0.31, -0.1435],
  [0.35, -0.1465], [0.4, -0.146], [0.45, -0.1395], [0.5, -0.1285], [0.55, -0.114], [0.6, -0.095], [0.65, -0.074],
  [0.7, -0.0575], [0.75, -0.045], [0.79, -0.034], [0.82, -0.0285], [0.84, -0.0265], [TAIL_BASE, -0.026],
];
const MT = spline(M_BACK);
const MB = spline(M_BELLY);
const mUp = (s: number, y: number): number => (2 * y - MT(s) - MB(s)) / Math.max(1e-4, MT(s) - MB(s));

export const MARLIN: SpeciesDef = {
  name: 'Cobaltback Marlin',
  // Lengths, bill tip to tail tips, for a blue marlin at each class's landmark weight (20, 60, 250, 700,
  // 1200 lb), from the real fish's weight to lower-jaw fork length curve (W kg = 1.32e-5 x L cm ^ 2.98):
  // 0.91, 1.31, 2.12, 3.0, 3.59 m to the fork. The pictures' bill and tail lobes add about a fifth more.
  classes: [
    { id: 'baby', name: 'Baby', length: 1.1 },
    { id: 'medium', name: 'Medium', length: 1.57 },
    { id: 'large', name: 'Large', length: 2.55 },
    { id: 'massive', name: 'Massive', length: 3.6 },
    { id: 'supermassive', name: 'Supermassive', length: 4.3 },
  ],

  form: (g) => {
    // =====================================================================
    // 1. What changes with size (measured on the five pictures)
    // =====================================================================
    /**
     * The head against the Massive's: the bill's extra length (the whole head sits that much further
     * back), and how long the head is from the tip of the lower jaw to the gill cover. Measured on the
     * pictures: the eye at 0.104, 0.142, 0.143, 0.123, 0.12 and the gill cover's edge at 0.205, 0.245,
     * 0.243, 0.228, 0.232. The Medium and Large have the longest bills; the Baby the shortest head.
     */
    const billX = g.per(0, 0.022, 0.024, 0, 0);
    const headK = g.per(0.88, 0.97, 0.95, 1, 1.02);
    /** Depth for its length, as a share of the Massive's: head, trunk, tail stalk. */
    const headF = g.per(0.82, 0.78, 0.86, 1, 1.0);
    const trunkF = g.per(0.72, 0.75, 0.93, 1, 1.03);
    const stalkF = g.per(0.88, 0.95, 1, 1, 1.05);
    /** The eye: where along, and its radius (the dark socket ring round it is painted on). */
    const eyeS = g.per(0.104, 0.142, 0.143, 0.123, 0.12);
    const eyeR = g.per(0.0118, 0.0114, 0.0108, 0.0104, 0.0102);
    /** The front dorsal lobe: start of the base, the tip (s and height above the back). */
    const dFrom = g.per(0.19, 0.212, 0.215, 0.19, 0.2);
    const dTipS = g.per(0.293, 0.299, 0.296, 0.266, 0.28);
    const dH = g.per(0.15, 0.132, 0.118, 0.11, 0.105);
    /** The first anal fin: start of its base, its tip (s and depth below the belly). */
    const aFrom = g.per(0.54, 0.565, 0.555, 0.555, 0.555);
    const aTipS = g.per(0.612, 0.644, 0.636, 0.646, 0.644);
    const aH = g.per(0.078, 0.082, 0.1, 0.11, 0.106);
    /** The tail's lobes, from the middle of the stalk. */
    const lobeUp = g.per(0.148, 0.142, 0.15, 0.155, 0.153);
    const lobeLow = g.per(0.152, 0.158, 0.174, 0.183, 0.176);
    /** The paired fins' lengths. */
    const pectL = g.per(0.27, 0.26, 0.255, 0.245, 0.24);
    const pelvL = g.per(0.135, 0.125, 0.115, 0.104, 0.098);
    /** How bright the bars are, how much bronze there is, and how worn the old fish is. */
    const bars = g.per(1, 0.92, 0.7, 0.52, 0.26);
    const bronze = g.per(0.55, 0.45, 0.45, 0.75, 0.85);
    const wear = g.per(0, 0, 0.2, 0.65, 1);
    /** How open the mouth is (degrees), as the pictures hold it. */
    const gape = g.per(17, 17, 17, 17, 16);

    // =====================================================================
    // 2. The solid
    // =====================================================================
    /** Carries a Massive s to this class: the head (in front of the gill cover) scales by `hk`. */
    const J = 0.028; // the tip of the lower jaw on the Massive
    const headS = (s: number): number => (s < J ? (s * (J + billX)) / J : J + billX + (s - J) * headK);
    const warp = (s: number): number => mix(headS(s), s, smooth(0.2, 0.42, s));
    /** The rear edge of the gill cover. */
    const gill = warp(M_GILL);
    /** Depth factor along the body. */
    const F = (s: number): number => mix(mix(mix(1, headF, smooth(0.035, 0.12, s)), trunkF, smooth(0.16, 0.3, s)), stalkF, smooth(0.68, 0.82, s));
    const back: Pts = M_BACK.map(([s, y]) => [warp(s), y * F(s)]);
    const belly: Pts = M_BELLY.map(([s, y]) => [warp(s), y * F(s)]);
    const top = spline(back);
    const bottom = spline(belly);
    const cen = (s: number): number => 0.5 * (top(s) + bottom(s));
    const hh = (s: number): number => Math.max(0.0004, 0.5 * (top(s) - bottom(s)));
    const upOf = (s: number, y: number): number => (y - cen(s)) / hh(s);
    /** A Massive (s, y) carried to this class, as (s, y). */
    const fromM = (s: number, y: number): [number, number] => {
      const s2 = warp(s);
      return [s2, cen(s2) + mUp(s, y) * hh(s2)];
    };
    const lineM = (pts: Pts): Pts => pts.map(([s, y]) => fromM(s, y));
    /** A Massive (s, y) carried to this class, as a spot (s, up). */
    const spotM = (s: number, y: number): [number, number] => {
      const [s2, y2] = fromM(s, y);
      return [s2, upOf(s2, y2)];
    };

    // From above (from the real fish): the bill round, the head narrow, the body a little under half as
    // wide as deep, the tail stalk wider than deep at its keels.
    const WIDE: Pts = [[0, 0.5], [0.03, 0.47], [0.05, 0.32], [0.08, 0.245], [0.12, 0.215], [0.2, 0.235], [0.3, 0.265], [0.45, 0.265], [0.6, 0.28], [0.7, 0.31], [0.78, 0.37], [0.82, 0.42], [0.845, 0.41], [TAIL_BASE, 0.32]];
    const width: Pts = WIDE.map(([s, w]) => [s, w * (top(s) - bottom(s))]);

    /** The closed mouth: the underside of the upper jaw, from the tip of the lower jaw back to the corner. */
    const MOUTH_M: Pts = [[0.029, -0.0072], [0.04, -0.0082], [0.05, -0.0097], [0.06, -0.0113], [0.07, -0.0138], [0.08, -0.0168], [0.09, -0.0205], [0.1, -0.0236], [0.105, -0.025]];
    const mouthYs = lineM(MOUTH_M);
    const mouthLine: Pts = mouthYs.map(([s, y]) => [s, upOf(s, y)]);
    const mouthY = spline(mouthYs);
    const mouthEndS = mouthYs[mouthYs.length - 1][0];

    /** The rear edge of the gill cover, throat (up -1) to nape (up +1): a broad round arc. */
    const coverEdge: Pts = [
      [-1, warp(0.155)],
      [-0.8, warp(0.186)],
      [-0.55, warp(0.207)],
      [-0.25, warp(0.222)],
      [0.05, gill],
      [0.35, warp(0.224)],
      [0.6, warp(0.212)],
      [0.82, warp(0.193)],
      [1, warp(0.176)],
    ];
    const coverS = spline(coverEdge);

    // The head's bones, traced on the Massive picture as (s, y).
    /** The preopercle: a crescent behind and below the eye. */
    const PREOP = smoothLine(lineM([[0.158, 0.034], [0.171, 0.016], [0.18, -0.004], [0.181, -0.022], [0.173, -0.039], [0.157, -0.049], [0.139, -0.047], [0.128, -0.04]]));
    /** The upper jaw bone: a fleshy fold along the mouth from under the eye to its rounded end past the corner. */
    const MAXILLA = smoothLine(lineM([[0.07, -0.0105], [0.095, -0.0165], [0.115, -0.022], [0.132, -0.027], [0.141, -0.031]]));
    /** Folds of the gill membrane under the throat, from below the jaw back to the gill opening. */
    const BRANCH = [0, 1, 2, 3, 4].map((i) => {
      const j = (hash(i, 3, 91) - 0.5) * 0.0009;
      const a = 0.118 + 0.006 * i + 0.006 * hash(i, 1, 91);
      return smoothLine(lineM([[a, -0.054 - 0.0064 * i + j], [0.148 + 0.003 * i, -0.067 - 0.0062 * i + j], [0.176, -0.074 - 0.006 * i + j], [0.197 - 0.005 * i - 0.003 * hash(i, 2, 91), -0.077 - 0.0054 * i]]));
    });

    // ---- fins ----
    const ridgeH = (s: number): number => 0.016 * smooth(0.36, 0.3, s) + 0.0085 * smooth(0.69, 0.4, s) * trunkF + 0.002;
    const dorsalEdge: Pts = [
      [dFrom, 0],
      [mix(dFrom, dTipS, 0.2), 0.19 * dH],
      [mix(dFrom, dTipS, 0.45), 0.46 * dH],
      [mix(dFrom, dTipS, 0.7), 0.73 * dH],
      [mix(dFrom, dTipS, 0.9), 0.93 * dH],
      [dTipS, dH],
      // the deep hollow behind the lobe, then the low ridge running back
      [dTipS + 0.004, 0.84 * dH],
      [dTipS + 0.011, 0.58 * dH],
      [dTipS + 0.021, 0.41 * dH],
      [dTipS + 0.034, 0.3 * dH],
      [dTipS + 0.055, 0.2 * dH],
      [0.35, 0.016 + 0.002],
      [0.4, ridgeH(0.4)],
      [0.47, ridgeH(0.47)],
      [0.55, ridgeH(0.55)],
      [0.62, ridgeH(0.62)],
      [0.67, 0.6 * ridgeH(0.67)],
      [0.69, 0],
    ];
    const dorsal2Edge: Pts = [[0.714, 0], [0.724, 0.006], [0.736, 0.0105], [0.747, 0.0118], [0.755, 0.008], [0.763, 0.0035], [0.768, 0]];
    const analEdge: Pts = [
      [aFrom, 0],
      [mix(aFrom, aTipS, 0.3), 0.06 * aH],
      [mix(aFrom, aTipS, 0.55), 0.14 * aH],
      [mix(aFrom, aTipS, 0.75), 0.36 * aH],
      [mix(aFrom, aTipS, 0.9), 0.7 * aH],
      [aTipS, aH],
      [aTipS - 0.003, 0.82 * aH],
      [aTipS - 0.005, 0.58 * aH],
      [aTipS - 0.004, 0.36 * aH],
      [aTipS + 0.002, 0.18 * aH],
      [aTipS + 0.01, 0.06 * aH],
      [aTipS + 0.016, 0],
    ];
    const anal2Edge: Pts = [[0.712, 0], [0.722, 0.007], [0.733, 0.0135], [0.739, 0.016], [0.746, 0.011], [0.757, 0.005], [0.767, 0]];
    /** The tail: a stiff narrow crescent, the lower lobe the longer. */
    const tailRoot = 0.836;
    const halfStalk = 0.5 * (top(tailRoot) - bottom(tailRoot));
    const tailEdge: Pts = [
      [tailRoot, -halfStalk],
      [0.851, -0.2 * lobeLow],
      [0.872, -0.31 * lobeLow],
      [0.9, -0.49 * lobeLow],
      [0.937, -0.74 * lobeLow],
      [0.968, -0.92 * lobeLow],
      [0.999, -lobeLow],
      [0.984, -0.86 * lobeLow],
      [0.954, -0.58 * lobeLow],
      [0.927, -0.31 * lobeLow],
      [0.912, -0.12 * lobeLow],
      [0.906, -0.002],
      [0.909, 0.13 * lobeUp],
      [0.922, 0.4 * lobeUp],
      [0.95, 0.72 * lobeUp],
      // (the Supermassive's upper lobe has an old bite out of its rear edge)
      ...(g.index === 4 ? ([[0.958, 0.775 * lobeUp], [0.953, 0.81 * lobeUp], [0.957, 0.835 * lobeUp], [0.966, 0.85 * lobeUp]] as Pts) : []),
      [0.976, 0.92 * lobeUp],
      [0.995, lobeUp],
      [0.972, 0.96 * lobeUp],
      [0.94, 0.85 * lobeUp],
      [0.9, 0.62 * lobeUp],
      [0.872, 0.34 * lobeUp],
      [0.852, 0.2 * lobeUp],
      [tailRoot, halfStalk],
    ];

    // Fin colours from the pictures: cobalt, brighter on the young fish, slate-navy on the oldest.
    const FIN_WEB = g.per(0x1e3ca8, 0x1e3696, 0x22327a, 0x223068, 0x2a2e48);
    const FIN_RAY = g.per(0x3a62e0, 0x365ad0, 0x3450b0, 0x324a98, 0x3a4262);
    const FIN_EDGE = g.per(0x2a44a8, 0x283e98, 0x2a3a80, 0x28366c, 0x30344a);
    const FIN_BASE = g.per(0x122660, 0x122254, 0x141e44, 0x141c38, 0x181a2a);
    const DORSAL = marlinFin(FIN_WEB, FIN_RAY, FIN_BASE, FIN_EDGE, 3, 0.1);
    const SMALL = marlinFin(FIN_WEB, FIN_RAY, FIN_BASE, FIN_EDGE, 5, 0.2);
    const TAIL = marlinFin(FIN_WEB, FIN_RAY, FIN_BASE, FIN_EDGE, 7, 0.08);
    const ANAL = marlinFin(mixHex(FIN_WEB, 0x8a90b0, 0.25), FIN_RAY, FIN_BASE, FIN_EDGE, 9, 0.12);
    const PECT = marlinFin(g.per(0x2a2e5c, 0x2a2c58, 0x2c2c50, 0x2e2c48, 0x34323e), 0x14142a, 0x2c2c40, 0x6a6a90, 11, 0.06);
    const PELV = marlinFin(FIN_WEB, FIN_RAY, FIN_BASE, FIN_EDGE, 13, 0.05);

    // =====================================================================
    // 3. The skin
    // =====================================================================
    const C = srgb;
    const BACK_DEEP = C(g.per(0x020828, 0x020620, 0x020518, 0x020412, 0x05060e));
    const BACK = C(g.per(0x05208a, 0x041a72, 0x04144e, 0x040f40, 0x0a1026));
    const COBALT = C(g.per(0x1e50cc, 0x1e48b8, 0x1e3c94, 0x1e367e, 0x283458));
    // (on the young fish the seam is bright cobalt; violet on the old)
    const VIOLET = C(g.per(0x2a60d4, 0x2a5ac8, 0x3654a8, 0x524a72, 0x504a5c));
    const seamK = g.per(0.75, 0.7, 0.55, 0.4, 0.4);
    const BRONZE = C(g.per(0x8a7458, 0x86705a, 0x84705c, 0x96785a, 0x8c7860));
    const SILVER_HI = C(g.per(0xd0dcea, 0xccd8e6, 0xc8d2de, 0xc6d0dc, 0xc0c4ca));
    const SILVER = C(g.per(0xaebcd0, 0xaab8cc, 0xa8b2c4, 0xa8b0c0, 0xa8acb4));
    const LOWER = C(g.per(0xd6d8de, 0xd4d6dc, 0xd2d3d8, 0xd2d2d4, 0xcccbca));
    const BELLY = C(g.per(0xeaeaea, 0xe8e8e8, 0xe6e4e2, 0xe4e2de, 0xdedad4));
    const BAR = C(g.per(0x90c8f4, 0x8cc0f0, 0x90b8e4, 0x90b0d8, 0x8ea0c0));
    const BAR_SILVER = C(g.per(0xb4d0ff, 0xb0ccf8, 0xb8c8ec, 0xbcc6e0, 0xbcc2d0));
    const TINTS = [C(0xe4d4e4), C(0xd0d8f0), C(0xe6e0c8), C(0xd4e4e6)]; // faint pink, blue, gold, green lights in the silver

    /** Where the dark back gives way to the silver, in `up`: high on the head, lower toward the tail. */
    // (the young fish are dark further down their sides)
    const darkLow = g.per(0.14, 0.14, 0.1, 0.03, 0);
    const darkUp0 = spline([[0, 0.7], [warp(0.1), 0.62], [warp(0.16), 0.52], [warp(0.22), 0.46], [0.3, 0.4], [0.45, 0.34], [0.6, 0.28], [0.72, 0.2], [TAIL_BASE, 0.06]]);
    const darkUpAt = (s: number): number => darkUp0(s) - darkLow * smooth(0.2, 0.32, s);

    /** The bars: about sixteen, a little unevenly spaced, from behind the gill cover to the tail stalk. */
    const BAR_S: number[] = [];
    {
      let s = warp(0.262) + 0.004;
      let k = 0;
      while (s < 0.8) {
        BAR_S.push(s + 0.004 * (noise(k * 1.7, 0.5, 71) - 0.5));
        s += mix(0.0335, 0.03, smooth(0.3, 0.8, s));
        k++;
      }
    }
    const barGap = 0.033;

    /** The colour of the skin anywhere (head and body share it, so they meet without a seam). */
    const flank = (p: BodyPoint): { col: C3; back: number; h: number } => {
      const { s, up } = p;
      const cloud = fbm(p.x * 6, (p.y + 0.6 * p.z) * 6, 3, 3);
      const cloud2 = fbm(p.x * 24 + 7, (p.y + 0.6 * p.z) * 24, 9, 3);
      const fine = smooth(0.0016, 0.0005, p.px);
      const darkUp = darkUpAt(s) + 0.07 * (cloud - 0.5);
      const backness = smooth(darkUp - 0.2, darkUp + 0.24, up);
      const topness = smooth(darkUp + 0.15, 1.02, up);

      // The silver, from the pale belly up to a brighter band under the dark back.
      let col: C3 = mixC(BELLY, LOWER, smooth(-0.92, -0.55, up));
      col = mixC(col, SILVER, smooth(-0.5, 0.0, up));
      col = mixC(col, SILVER_HI, smooth(-0.15, 0.15, up) * smooth(darkUp, darkUp - 0.3, up) * 0.7);
      // faint pastel lights drifting through it, like mother of pearl
      const tq = fbm(p.x * 40 + 3, (p.y + 0.5 * p.z) * 40, 13, 2);
      col = mixC(col, TINTS[Math.min(3, Math.floor(tq * 4))], 0.16 * smooth(0.06, 0.22, Math.abs(tq - 0.5)) * smooth(-0.85, -0.3, up));
      col = mulC(col, 0.96 + 0.08 * cloud + 0.04 * (cloud2 - 0.5));
      // long faint streaks in the silver, as the light runs along the muscle under it
      const streak = fbm(p.x * 7 + 5, (p.y + 0.4 * p.z) * 70, 15, 3);
      col = mulC(col, 1 + 0.09 * (streak - 0.5) * smooth(0.6, 0.1, up));

      // The back: cobalt over navy, darkest along the top, with a soft cobalt sheen that comes and goes.
      let bk: C3 = mixC(BACK, BACK_DEEP, topness * 0.85);
      bk = mixC(bk, COBALT, smooth(0.45, 0.8, cloud2 + 0.3 * (cloud - 0.5)) * g.per(0.6, 0.55, 0.5, 0.4, 0.3) * (1 - 0.6 * topness));
      bk = mulC(bk, 0.9 + 0.2 * cloud);
      // bronze and violet where the back melts into the silver, strongest on the shoulder
      const seam = smooth(darkUp - 0.3, darkUp - 0.04, up) * smooth(darkUp + 0.28, darkUp + 0.02, up);
      const fore = mix(1, 0.35, smooth(0.3, 0.75, s));
      col = mixC(col, bk, backness);
      col = mixC(col, VIOLET, seam * smooth(darkUp - 0.08, darkUp + 0.12, up) * seamK);
      col = mixC(col, BRONZE, seam * smooth(darkUp + 0.1, darkUp - 0.1, up) * bronze * fore * (0.6 + 0.5 * cloud) * 0.6);

      // The bars: pale blue, each a line of soft beads, fading in and out along its length.
      let bar = 0;
      if (s > BAR_S[0] - 0.01 && s < 0.82) {
        const slope = -0.006 * (up - 0.3);
        let k = 0;
        let best = 9;
        for (let i = 0; i < BAR_S.length; i++) {
          const dd = Math.abs(s - BAR_S[i] - slope);
          if (dd < best) {
            best = dd;
            k = i;
          }
        }
        if (best < 0.012) {
          const ds = s - BAR_S[k] - slope + 0.0012 * (noise(up * 9, k, 73) - 0.5);
          const halfW = mix(0.0022, 0.003, smooth(0.9, 0.1, up)) * mix(0.7, 1, bars);
          // a soft glow along the bar, and on it a string of uneven beads
          const glowL = smooth(halfW * 2.6 + p.px, halfW * 0.6, Math.abs(ds));
          const pitch = 0.0066;
          const tb = p.y / pitch;
          const i0 = Math.floor(tb);
          let bead = 0;
          for (let i = i0 - 1; i <= i0 + 1; i++) {
            const hc = hash(i, k, 81);
            const cy = i + 0.5 + 0.5 * (hash(i, k, 83) - 0.5);
            const cs = 0.45 * halfW * (hash(i, k, 85) - 0.5);
            const r = halfW * mix(0.75, 1.35, hc);
            const dd = Math.hypot((tb - cy) * pitch, ds - cs);
            bead = Math.max(bead, smooth(r + p.px, r * 0.35, dd) * mix(0.55, 1, hash(i, k, 87)));
          }
          // close up: a thin line of beads that runs together in places; further off a soft pale line
          const core = smooth(halfW * 1.1 + p.px, halfW * 0.35, Math.abs(ds));
          const line = mix(glowL * 0.8, Math.max(bead * 0.9, core * (0.35 + 0.4 * noise(p.y * 160, k, 89)), 0.22 * glowL), fine);
          // how strong this bar is along its length: strong on the dark back, fading down into the silver
          const reach = mix(-0.6, -0.15, 1 - bars);
          const along = smooth(reach - 0.25, reach + 0.25, up) * smooth(1.0, 0.82, up);
          const fade = smooth(0.25, 0.65, noise(k * 2.3 + 11, up * 2.2, 77) * 0.7 + 0.3 * noise(k * 5.1, up * 6, 79) + 0.15);
          bar = line * along * fade * bars * mix(0.8, 1, smooth(0.8, 0.5, s));
          bar *= 1 - 0.5 * smooth(barGap * 0.45, barGap * 0.5, best);
        }
      }
      col = mixC(col, mixC(BAR_SILVER, BAR, backness), Math.min(1, bar * mix(0.55, 0.8, backness)));

      // Fine skin: a soft pebbling that only shows close up, and faint ripples over the muscle blocks.
      // (the scales are long thin plates buried in the skin: the pebbling is drawn out along the body)
      const ck = cells3(p.x * 360, p.y * 640, p.z * 640, 5);
      const peb = smooth(0, 0.5, ck[1] - ck[0]) * (0.5 + 0.5 * cloud2);
      const grain = noise3(p.x * 1500, p.y * 1500, p.z * 1500, 3);
      col = mulC(col, 1 + fine * (0.035 * (peb - 0.5) + 0.03 * (grain - 0.5)));
      const myo = Math.sin((s + 0.25 * Math.abs(up - 0.05)) * 190) * smooth(0.25, 0.35, s) * smooth(0.82, 0.7, s);
      const h = fine * (0.000038 * peb + 0.000012 * grain) + 0.000012 * myo * cloud;
      return { col, back: backness, h };
    };

    /** The dusky skin round the root of the pectoral fin. */
    const [pecS, pecY] = fromM(0.252, -0.056);
    const body = (p: BodyPoint): Skin => {
      const f = flank(p);
      const dp = Math.hypot((p.s - pecS) / 0.024, (p.y - pecY) / 0.012);
      f.col = mulC(f.col, 1 - 0.32 * smooth(1.3, 0.25, dp));
      const stalk = smooth(0.8, TAIL_BASE, p.s);
      // the keels on the tail stalk catch the light
      const keel = smooth(0.25, 0.0, Math.abs(p.up + 0.02)) * stalk;
      const col = mulC(f.col, 1 + 0.12 * keel);
      // the groove the dorsal fin folds down into: dull, so the top of the back has no bright seam
      const groove = smooth(0.86, 0.99, p.up) * smooth(0.17, 0.22, p.s) * smooth(0.72, 0.66, p.s);
      return {
        col: mulC(col, 1 - 0.35 * groove),
        h: f.h + 0.0007 * keel,
        rough: mix(0.34, 0.38, f.back) + 0.3 * groove + 0.1 * (fbm(p.x * 40, p.y * 40, 21, 2) - 0.5),
        // the back's blue is a sheen too (it is in the light the skin throws back), so it stays blue in a white light
        metal: mix(0.32, 0.42, f.back) * (1 - 0.55 * smooth(-0.2, -0.95, p.up)),
      };
    };

    // ---- the head ----
    const CHEEK = C(g.per(0x9e9080, 0x988068, 0x8a7058, 0xb4946c, 0xa28c72));
    const BILL_TOP = C(g.per(0x1a2450, 0x1c2448, 0x22263e, 0x262634, 0x2a2830));
    const BILL_LOW = C(g.per(0x6e6a78, 0x66647a, 0x5e5a6a, 0x5e5660, 0x5c5658));
    const WORN = C(0xb8ac98);
    const JAW = C(g.per(0xc8cace, 0xc4c6cc, 0xbcbcc0, 0xbab4b0, 0xb0aaa6));
    const FOLD = C(g.per(0x8c8e9c, 0x888898, 0x80808c, 0x847e80, 0x7c7878));

    /** Distance from (s, y) to a polyline, and which side of it (+1 left of its direction). */
    let side = 1;
    const polyD = (pts: Pts, s: number, y: number): number => {
      let best = 9;
      for (let i = 0; i + 1 < pts.length; i++) {
        const [s0, y0] = pts[i];
        const [s1, y1] = pts[i + 1];
        const bx = s1 - s0;
        const by = y1 - y0;
        const t = Math.max(0, Math.min(1, ((s - s0) * bx + (y - y0) * by) / (bx * bx + by * by)));
        const dd = Math.hypot(s - s0 - bx * t, y - y0 - by * t);
        if (dd < best) {
          best = dd;
          side = bx * (y - y0) - by * (s - s0) >= 0 ? 1 : -1;
        }
      }
      return best;
    };
    const billEnd = warp(0.095);
    const eyeY = 0;

    const head = (p: BodyPoint): Skin => {
      const { s, up: u, y } = p;
      const f = flank(p);
      let col = f.col;
      let h = f.h;
      let rough = mix(0.34, 0.4, f.back);
      let metal = mix(0.3, 0.4, f.back);
      const fine = smooth(0.0014, 0.0005, p.px);
      const cloud = fbm(p.x * 30, (p.y + 0.5 * p.z) * 30, 5, 3);
      const edge = coverS(u);
      const yM = mouthY(Math.min(s, mouthEndS));
      const below = smooth(yM + 0.001, yM - 0.002, y) * smooth(mouthEndS + 0.012, mouthEndS - 0.004, s);
      /** the lower jaw's own bone: below the mouth, fading out softly toward the throat */
      const jawBone = below * smooth(mouthEndS + 0.01, mouthEndS - 0.04, s) * smooth(-0.95, -0.6, u + 0.5 * smooth(warp(0.09), warp(0.05), s));

      // the bronze cheek behind and below the eye, over the gill cover
      const ck = smooth(warp(0.112), warp(0.15), s) * smooth(edge + 0.01, edge - 0.02, s) * smooth(-0.4, 0.05, u) * smooth(0.72, 0.25, u);
      col = mixC(col, mulC(CHEEK, 0.9 + 0.2 * cloud), ck * 0.75 * (0.5 + 0.5 * bronze));

      // the bill: dark on top, paler beneath, its skin rough like fine sandpaper; worn pale at the tip
      const billK = smooth(billEnd, billEnd - 0.03, s);
      const billCol = mixC(BILL_LOW, BILL_TOP, smooth(-0.6, 0.5, u));
      col = mixC(col, mulC(billCol, 0.92 + 0.16 * cloud), billK * (1 - below));
      const sand = noise3(p.x * 2600, p.y * 2600, p.z * 2600, 17);
      const worn = smooth(0.03 * wear, 0.0, s) * wear;
      col = mixC(col, mulC(WORN, 0.85 + 0.3 * sand), worn * 0.85);
      h += billK * fine * 0.00002 * sand;
      rough = mix(rough, 0.55 + 0.2 * worn, billK * (1 - below));
      metal = mix(metal, 0.05, billK);

      // the lower jaw: pale silver, a little darker toward its tip
      const jawCol = mixC(JAW, BILL_LOW, smooth(warp(0.07), warp(0.035), s) * 0.5);
      col = mixC(col, mulC(jawCol, 0.94 + 0.12 * cloud), jawBone * 0.6);

      // The bones as soft relief: each plate's rim raised a little, its far side falling into a soft
      // shadowed hollow, with no line drawn on.
      const dPre = polyD(PREOP, s, y);
      const preSide = side;
      // (the plate in front of the crescent is the raised one; behind it the gill cover dips under its rim)
      const preEnds = smooth(0.74, 0.5, u) * smooth(-0.62, -0.4, u);
      const preRim = smooth(0.011, 0.0, dPre) * (preSide < 0 ? 1 : 0.25) * preEnds;
      const preHollow = smooth(0.01, 0.002, dPre) * smooth(0, 0.002, dPre) * (preSide > 0 ? 1 : 0) * preEnds;
      h += 0.0009 * preRim * preRim - 0.0005 * preHollow;
      col = mulC(col, 1 - 0.1 * preHollow + 0.05 * preRim * smooth(0.002, 0.005, dPre));

      // the gill cover is gently domed, with faint lines fanning back across it
      const coverK = smooth(edge - 0.003, edge - 0.012, s) * (preSide > 0 ? 1 : 0) * smooth(-0.85, -0.55, u) * smooth(0.75, 0.45, u);
      const t = Math.max(0, Math.min(1, (s - warp(0.15)) / Math.max(0.01, edge - warp(0.15))));
      const dome = coverK * Math.sin(Math.PI * t);
      const ang = Math.atan2(y - fromM(0.17, 0.0)[1], s - fromM(0.15, 0.0)[0]);
      const striae = (0.5 + 0.5 * Math.sin(ang * 70 + 9 * cloud)) * coverK * fine * smooth(0.3, 0.8, t) * (0.4 + 0.6 * cloud);
      h += 0.0012 * dome + 0.00002 * striae;
      col = mulC(col, 1 - 0.015 * striae);

      // the upper jaw bone: a fleshy fold along the mouth, ending in a rounded lobe past the corner
      const dMax = polyD(MAXILLA, s, y);
      const maxW = mix(0.003, 0.0065, smooth(warp(0.07), warp(0.13), s));
      const maxK = smooth(maxW, 0.2 * maxW, dMax) * smooth(warp(0.06), warp(0.1), s);
      h += 0.00045 * maxK * maxK;
      col = mixC(col, mulC(FOLD, 1.1 + 0.1 * cloud), maxK * 0.25 * (1 - billK));
      // the crease round it
      const maxCrease = smooth(maxW * 1.5, maxW * 1.05, dMax) * smooth(maxW * 0.75, maxW * 1.05, dMax) * smooth(warp(0.08), warp(0.11), s);
      h -= 0.0005 * maxCrease;
      col = mulC(col, 1 - 0.12 * maxCrease);

      // the folds of the gill membrane under the throat
      let bd = 9;
      for (const b of BRANCH) bd = Math.min(bd, polyD(b, s, y));
      const fan = smooth(edge + 0.004, edge - 0.012, s) * smooth(-0.35, -0.65, u);
      const fanIn = fan * smooth(warp(0.112), warp(0.14), s);
      const branch = smooth(0.0026, 0.0, bd) * fanIn * (0.55 + 0.45 * noise(s * 300, y * 300, 93));
      // each fold rounded, the skin between them sinking into a soft shadow
      h += 0.0008 * branch * branch * (3 - 2 * branch);
      col = mulC(col, 1 - 0.14 * fanIn * smooth(0.0012, 0.0026, bd) * smooth(0.006, 0.0035, bd) + 0.05 * branch);

      // the eye sits in a smooth bony ring, a little raised
      const de = Math.hypot(s - eyeS, y - eyeY) / eyeR;
      h += 0.0002 * smooth(2.8, 1.8, de) * smooth(1.1, 1.7, de);
      col = mulC(col, 1 - 0.06 * smooth(1.7, 1.25, de) * smooth(1.0, 1.2, de));

      rough += 0.04 * branch;
      return { col, h, rough, metal };
    };

    return {
      back,
      belly,
      width,
      boxTop: [[0, 2.0], [0.05, 2.0], [0.15, 2.1], [0.4, 2.1], [0.7, 1.95], [0.8, 1.7], [TAIL_BASE, 1.55]],
      boxBelly: [[0, 2.0], [0.05, 1.75], [0.12, 1.7], [0.2, 1.85], [0.4, 2.05], [0.7, 1.9], [0.8, 1.7], [TAIL_BASE, 1.55]],
      snout: { len: 0.006, round: 0.55 },
      tailBase: TAIL_BASE,

      head: {
        edge: coverEdge,
        gill: { lift: 0.0013, from: -0.85, to: 0.62 },
        mouth: {
          line: mouthLine,
          lip: g.per(0.0018, 0.0018, 0.0017, 0.0016, 0.0016),
          lipColour: g.per(0xa8a8b4, 0xa4a4b0, 0x9e9ca4, 0x9a9494, 0x948e8c),
          cut: 0.0012,
          open: { gape, inside: 0x8a5658, throat: 0x2a1418, depth: 0.85 },
        },
        eye: {
          at: [eyeS, upOf(eyeS, eyeY)],
          r: eyeR,
          pupil: 0.52,
          iris: g.per(0x8a6434, 0x866032, 0x7e5a2e, 0x7a562c, 0x74522a),
          ring: g.per(0xc89a50, 0xc4964c, 0xbc8e46, 0xb48842, 0xac823e),
        },
        nostrils: [
          { at: spotM(0.1, 0.009), r: 0.0012 },
          { at: spotM(0.106, 0.011), r: 0.001 },
        ],
      },

      fins: {
        median: [
          { name: 'dorsal', on: 'back', from: dFrom, to: 0.69, edge: dorsalEdge, rake: 0.42, rays: 42, thick: 0.005, paint: DORSAL },
          { name: 'dorsal2', on: 'back', from: 0.714, to: 0.766, edge: dorsal2Edge, rake: 0.4, rays: 7, thick: 0.003, paint: SMALL },
          { name: 'anal', on: 'belly', from: aFrom, to: aTipS + 0.014, edge: analEdge, rake: 0.4, rays: 13, thick: 0.004, paint: ANAL },
          { name: 'anal2', on: 'belly', from: 0.712, to: 0.765, edge: anal2Edge, rake: 0.4, rays: 7, thick: 0.003, paint: SMALL },
        ],
        tail: { root: tailRoot, edge: tailEdge, rays: 34, thick: 0.007, paint: TAIL },
        paired: [
          {
            name: 'pectoral',
            // a long narrow blade from low behind the gill cover, laid back along the side
            base: [spotM(0.241, -0.046), spotM(0.249, -0.064)],
            dir: [1, -0.23, g.per(0.12, 0.12, 0.16, 0.12, 0.17)],
            edge: [
              [0, -0.0075],
              [0.05 * pectL / 0.245, -0.0078],
              [0.11 * pectL / 0.245, -0.006],
              [0.17 * pectL / 0.245, -0.0025],
              [0.215 * pectL / 0.245, 0.0012],
              [pectL, 0.0055],
              [0.205 * pectL / 0.245, 0.0085],
              [0.14 * pectL / 0.245, 0.012],
              [0.08 * pectL / 0.245, 0.0148],
              [0.035 * pectL / 0.245, 0.0152],
              [0.01, 0.012],
              [0, 0.0075],
            ],
            rays: 16,
            thick: 0.0035,
            paint: PECT,
          },
          {
            name: 'pelvic',
            // a thin streamer hanging back from under the throat
            base: [spotM(0.226, -0.128), spotM(0.233, -0.131)],
            dir: [0.86, -1, 0.22],
            edge: [
              [0, -0.0028],
              [0.3 * pelvL, -0.0026],
              [0.7 * pelvL, -0.0012],
              [pelvL, 0],
              [0.7 * pelvL, 0.0014],
              [0.3 * pelvL, 0.0026],
              [0, 0.003],
            ],
            rays: 3,
            thick: 0.0018,
            paint: PELV,
          },
        ],
      },

      // The scales are long, thin and buried in the skin: the painters draw none of them.
      scales: { along: 90, rows: 24, from: gill - 0.02, to: TAIL_BASE, relief: 0, jitter: 0.1, seed: 41 },
      skin: { head, body },

      // =====================================================================
      // 4. Trophy marks: the long healed gash across the Supermassive's shoulder (the Massive's age shows in its worn bill)
      // =====================================================================
      marks: g.per(
        [],
        [],
        [],
        [],
        [
          scar(spotM(0.236, -0.046), spotM(0.334, 0.088), 0.0058, 0xb09a92),
          scar(spotM(0.25, -0.036), spotM(0.326, 0.068), 0.0016, 0xbc9c96),
          scar(spotM(0.548, -0.045), spotM(0.556, -0.078), 0.0022, 0xb4aaaa),
        ],
      ),
    };
  },
};

/** A polyline traced through a few points made smooth: many points along a curve through them. */
function smoothLine(pts: Pts): Pts {
  const o = outline(pts);
  const out: Pts = [];
  for (let i = 0; i <= 48; i++) out.push(o.at(i / 48));
  return out;
}

/** Two colours mixed, as a hex number. */
function mixHex(a: number, b: number, t: number): number {
  const ch = (x: number, k: number): number => (x >> k) & 255;
  const m = (k: number): number => Math.round(mix(ch(a, k), ch(b, k), t)) << k;
  return m(16) | m(8) | m(0);
}

/**
 * Cobalt fins: the kit's rays and web in the fin's colours, with an electric blue sheen that runs in
 * long streaks along the rays and comes and goes, as on a living marlin.
 */
function marlinFin(web: number, ray: number, base: number, edge: number, seed: number, flesh: number): FinPainter {
  const fp = finPaint({ web, ray, base, edge, flesh, streak: 0.3, rayWide: 1.5, rayShow: 0.75, relief: 0.8, rough: 0.36 });
  const GLOW = srgb(0x6c8cff);
  return (p: FinPoint): Skin => {
    const sk = fp(p);
    const n = p.rays;
    const str = 0.65 * noise(p.u * n * 1.1 + seed, p.v * 3.5, seed) + 0.35 * noise(p.u * n * 2.3, p.v * 9, seed + 1);
    const glow = smooth(0.52, 0.85, str) * smooth(0.05, 0.3, p.v);
    sk.col = mixC(sk.col, GLOW, glow * 0.22);
    sk.col = mulC(sk.col, 0.92 + 0.16 * noise(p.u * 3 + seed, p.v * 2, seed + 2));
    sk.metal = 0.1 + 0.12 * glow;
    sk.rough = Math.max(0.28, sk.rough - 0.08 * glow);
    return sk;
  };
}
