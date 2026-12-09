/**
 * Inkline Snook (real model: the common snook, Centropomus undecimalis).
 * Modelled from the owner's pictures in `reference/snook/` (one per class, head to the left).
 *
 * What the pictures show:
 *   a long, pike-like body with a pointed head, a concave brow and a jutting lower jaw;
 *   a bronze-olive back, a golden upper side, silver below; the black line (the lateral
 *   line) running from the top of the gill cover straight back into the middle of the
 *   forked tail; two dorsal fins, the first of eight raked spines with a pale membrane;
 *   yellow fins, brightest on the pelvic and anal fins.
 * Growing up:
 *   Baby     slim, a big eye, a thin line, paler fins, silvery all over with an olive back.
 *   Adult    deeper, golden on the upper side, a bold line, rich yellow fins.
 *   Massive  deep-bellied, a longer heavier head, a darker bronze back, greyer silver,
 *            olive-gold fins, a pink line on the cheek.
 * No scars or regrown scales show on any picture, so this fish has no trophy marks.
 *
 * Every number was measured on the pictures (side view, head to the left, total
 * length = 1, y = 0 at the tip of the lower jaw; see the top of `../form.ts`).
 * Where the classes differ, a number is written `P(baby, adult, massive)`.
 * The pictures show the mouth a little open; the model keeps it closed, as a
 * swimming fish holds it, with the lower jaw still jutting past the upper.
 */
import { fbm, hash, mix, mixC, mulC, noise3, smooth, spline, srgb, type C3, type Pts } from '../paintkit';
import type { BodyPoint, FinPainter, FinPoint, Skin, SpeciesDef } from '../form';
import { finPaint, type FinLook } from '../skin';

export const SNOOK: SpeciesDef = {
  name: 'Inkline Snook',
  // Lengths (snout to tail tip) for a common snook at each class's landmark weight
  // (12 oz, 3 lb, 40 lb), from the real fish's length-to-weight curve. Proposals.
  classes: [
    { id: 'baby', name: 'Baby', length: 0.36 },
    { id: 'adult', name: 'Adult', length: 0.55 },
    { id: 'massive', name: 'Massive', length: 1.18 },
  ],

  form: (g) => {
    const P = (a: number, b: number, c: number): number => g.per(a, b, c);
    const PP = (a: Pts, b: Pts, c: Pts): Pts => g.per(a, b, c);

    // =====================================================================
    // 1. The outline (measured on the three pictures)
    // =====================================================================
    // Back and belly heights at these stations, [baby, adult, massive]. Under the fins the
    // line is drawn on from either side, as it shows through the fin's base on the pictures.
    const ST = [0, 0.012, 0.025, 0.04, 0.07, 0.1, 0.14, 0.18, 0.22, 0.26, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.74, 0.78, 0.8];
    const TOP: [number, number, number][] = [
      [0.003, 0.003, 0.003],
      [0.012, 0.012, 0.012],
      [0.024, 0.027, 0.026],
      [0.0317, 0.0364, 0.035],
      [0.0414, 0.0461, 0.0447],
      [0.0539, 0.0584, 0.0566],
      [0.069, 0.0793, 0.0747],
      [0.0847, 0.0986, 0.098],
      [0.0983, 0.1141, 0.1244],
      [0.108, 0.1243, 0.1456],
      [0.1145, 0.1313, 0.1595],
      [0.1155, 0.135, 0.1735],
      [0.1125, 0.1345, 0.1776],
      [0.106, 0.131, 0.1724],
      [0.0995, 0.1245, 0.1635],
      [0.094, 0.1184, 0.1502],
      [0.0845, 0.108, 0.14],
      [0.0715, 0.0955, 0.1235],
      [0.0533, 0.0805, 0.1016],
      [0.0452, 0.0702, 0.0902],
      [0.0425, 0.0643, 0.0804],
      [0.0447, 0.0648, 0.0778],
    ];
    const BOT: [number, number, number][] = [
      [-0.002, -0.002, -0.002],
      [-0.0135, -0.013, -0.015],
      [-0.0215, -0.019, -0.023],
      [-0.0273, -0.0252, -0.0292],
      [-0.0387, -0.0348, -0.0401],
      [-0.0468, -0.0418, -0.0473],
      [-0.056, -0.0509, -0.0587],
      [-0.062, -0.0563, -0.0675],
      [-0.0669, -0.0611, -0.069],
      [-0.0695, -0.0648, -0.0742],
      [-0.071, -0.0675, -0.077],
      [-0.0715, -0.069, -0.0805],
      [-0.0717, -0.0702, -0.084],
      [-0.069, -0.0702, -0.0866],
      [-0.0642, -0.0665, -0.0825],
      [-0.0587, -0.0595, -0.0726],
      [-0.0525, -0.0545, -0.064],
      [-0.0425, -0.042, -0.047],
      [-0.0236, -0.0195, -0.018],
      [-0.0181, -0.0064, -0.0054],
      [-0.0149, -0.0038, 0.0008],
      [-0.0158, -0.0043, 0.0013],
    ];
    /** The body runs on into the fleshy, scaled root of the tail; the tail fin's rays start at `tailRoot`. */
    const tailBase = 0.845;
    const tailRoot = 0.8;
    const back: Pts = ST.map((s, i) => [s, g.per(...TOP[i])]);
    const belly: Pts = ST.map((s, i) => [s, g.per(...BOT[i])]);
    // the stalk flares into the root of the tail
    back.push([tailBase, P(0.052, 0.0705, 0.0835)]);
    belly.push([tailBase, P(-0.022, -0.0095, -0.0035)]);
    const top = spline(back);
    const bottom = spline(belly);
    /** Turns a height y at s into the kit's `up` (-1 belly line .. +1 back line). */
    const upOf = (s: number, y: number): number => (2 * y - top(s) - bottom(s)) / (top(s) - bottom(s));
    const cen = (s: number): number => 0.5 * (top(s) + bottom(s));
    // From above (from the real fish): half the width as a share of the depth. A pointed head,
    // a body a little more than a third as wide as deep, the Massive's belly fuller; a thick stalk.
    const wk = P(0.95, 1, 1.08);
    const WIDE: Pts = [[0, 0.5], [0.04, 0.44], [0.1, 0.42], [0.2, 0.4], [0.3, 0.385 * wk], [0.45, 0.355 * wk], [0.6, 0.33], [0.72, 0.34], [0.78, 0.36], [0.815, 0.24], [tailBase, 0.09]];
    const width: Pts = WIDE.map(([s, k]) => [s, k * (top(s) - bottom(s))]);

    // =====================================================================
    // 2. The head
    // =====================================================================
    /** The point of the gill cover (its rearmost reach) and how high it is; the Massive's head is longer. */
    const gill = P(0.257, 0.264, 0.3);
    const flapY = P(0.03, 0.04, 0.059);
    const hs = P(0.95, 1, 1.2);
    const flapUp = upOf(gill, flapY);
    /** The rear edge of the gill cover, throat (up -1) to nape (up +1). */
    const coverEdge: Pts = [
      [-1, gill - 0.07 * hs],
      [-0.72, gill - 0.046 * hs],
      [-0.42, gill - 0.024 * hs],
      [-0.12, gill - 0.007 * hs],
      [flapUp, gill],
      [0.45, gill - 0.012 * hs],
      [0.7, gill - 0.03 * hs],
      [0.88, gill - 0.046 * hs],
      [1, gill - 0.058 * hs],
    ];
    const coverS = spline(coverEdge);
    /** The curved bone in front of the gill cover (preopercle), at a given up: upright, its foot swept forward. */
    const preS = P(0.18, 0.178, 0.197);
    const preop = (u: number): number => preS - 0.008 * smooth(0, 1, u) - 0.032 * hs * Math.pow(smooth(-0.35, -1, u), 1.3);
    /** The eye: where (s, y) and its radius. The baby's eye is big for its size. */
    const eyeS = P(0.107, 0.096, 0.113);
    const eyeY = P(0.029, 0.0345, 0.038);
    const eyeR = P(0.0185, 0.0138, 0.0125);
    /** The closed mouth: from just above the jutting lower jaw's tip, sloping down and back to its corner under the eye. */
    const mouthEndS = P(0.1, 0.092, 0.12);
    const mouthEndY = P(-0.009, -0.01, -0.009);
    const mouthFrontY = P(0.004, 0.004, 0.005);
    const mouthLine: Pts = [
      [0.004, upOf(0.004, mouthFrontY)],
      [0.02, upOf(0.02, mouthFrontY + 0.001)],
      [0.045, upOf(0.045, mix(mouthFrontY, mouthEndY, 0.3))],
      [0.5 * (0.045 + mouthEndS) + 0.008, upOf(0.5 * (0.045 + mouthEndS) + 0.008, mix(mouthFrontY, mouthEndY, 0.7))],
      [mouthEndS, upOf(mouthEndS, mouthEndY)],
    ];
    const mouthUp = spline(mouthLine);
    /** How far the lips stand open, and how thick each is. The Massive's mouth is heavy-lipped. */
    const mouthGap = P(0.0009, 0.0011, 0.0016);
    const lipT = P(0.0042, 0.0054, 0.0074);

    // =====================================================================
    // 3. The fins (heights above the back or below the belly at each place)
    // =====================================================================
    // The first dorsal: eight raked spines; the outline is where their tips are.
    const spiny: Pts = PP(
      [[0.327, 0], [0.338, 0.012], [0.354, 0.034], [0.408, 0.086], [0.438, 0.09], [0.463, 0.078], [0.479, 0.06], [0.49, 0.045], [0.5, 0.027], [0.511, 0.009], [0.516, 0]],
      [[0.31, 0], [0.318, 0.022], [0.353, 0.05], [0.409, 0.085], [0.438, 0.085], [0.463, 0.064], [0.481, 0.05], [0.497, 0.036], [0.508, 0.018], [0.518, 0]],
      [[0.345, 0], [0.355, 0.012], [0.371, 0.034], [0.415, 0.06], [0.446, 0.065], [0.471, 0.058], [0.487, 0.046], [0.502, 0.031], [0.515, 0.016], [0.528, 0]],
    );
    // The second dorsal: a sharp triangle, its tip leaning back, its rear corner hanging free over the back.
    const soft: Pts = PP(
      [[0.546, 0], [0.56, 0.0127], [0.58, 0.033], [0.6, 0.051], [0.62, 0.0675], [0.64, 0.081], [0.66, 0.092], [0.668, 0.094], [0.68, 0.072], [0.7, 0.044], [0.72, 0.022], [0.73, 0.01], [0.718, 0.005], [0.69, 0]],
      [[0.551, 0], [0.56, 0.007], [0.58, 0.026], [0.6, 0.044], [0.62, 0.0615], [0.64, 0.077], [0.66, 0.09], [0.675, 0.096], [0.69, 0.087], [0.7, 0.069], [0.72, 0.043], [0.74, 0.024], [0.752, 0.011], [0.742, 0.006], [0.72, 0.003], [0.705, 0]],
      [[0.565, 0], [0.57, 0.0074], [0.58, 0.018], [0.6, 0.0366], [0.62, 0.0545], [0.64, 0.072], [0.66, 0.0865], [0.67, 0.091], [0.68, 0.076], [0.7, 0.0574], [0.72, 0.04], [0.74, 0.0114], [0.745, 0.006], [0.722, 0.004], [0.7, 0]],
    );
    const softEnd = P(0.69, 0.705, 0.7);
    // The anal fin: three spines in front, a pointed lower corner, a hollow rear edge.
    const anal: Pts = PP(
      [[0.563, 0], [0.57, 0.008], [0.58, 0.017], [0.6, 0.032], [0.62, 0.045], [0.64, 0.063], [0.66, 0.077], [0.68, 0.088], [0.687, 0.088], [0.69, 0.06], [0.695, 0.035], [0.703, 0.018], [0.708, 0.008], [0.7, 0]],
      [[0.6, 0], [0.61, 0.009], [0.62, 0.018], [0.64, 0.038], [0.66, 0.05], [0.68, 0.068], [0.7, 0.087], [0.715, 0.098], [0.725, 0.096], [0.72, 0.074], [0.716, 0.055], [0.72, 0.034], [0.73, 0.018], [0.737, 0.009], [0.718, 0]],
      [[0.6, 0], [0.61, 0.009], [0.62, 0.021], [0.64, 0.04], [0.66, 0.054], [0.68, 0.075], [0.7, 0.096], [0.718, 0.107], [0.728, 0.104], [0.722, 0.075], [0.72, 0.055], [0.728, 0.034], [0.74, 0.014], [0.746, 0.006], [0.72, 0]],
    );
    const analFrom = anal[0][0];
    const analTo = anal[anal.length - 1][0];
    // The tail: a deep fork, the lobes pointed; y from the middle of the stalk.
    const tailEdge: Pts = PP(
      [[tailRoot, -0.031], [0.84, -0.047], [0.88, -0.07], [0.92, -0.09], [0.95, -0.102], [0.975, -0.107], [0.987, -0.101], [0.98, -0.086], [0.96, -0.05], [0.94, -0.022], [0.926, 0.0], [0.94, 0.021], [0.96, 0.048], [0.98, 0.078], [0.993, 0.106], [0.998, 0.12], [0.99, 0.125], [0.97, 0.12], [0.94, 0.106], [0.9, 0.084], [0.86, 0.059], [0.82, 0.037], [tailRoot, 0.03]],
      [[tailRoot, -0.035], [0.84, -0.049], [0.88, -0.072], [0.92, -0.096], [0.96, -0.114], [0.985, -0.121], [0.997, -0.118], [0.99, -0.095], [0.97, -0.062], [0.95, -0.028], [0.935, 0.002], [0.95, 0.033], [0.97, 0.065], [0.99, 0.098], [1.0, 0.12], [0.993, 0.125], [0.97, 0.12], [0.94, 0.109], [0.9, 0.087], [0.86, 0.061], [0.82, 0.039], [tailRoot, 0.034]],
      [[tailRoot, -0.038], [0.84, -0.053], [0.88, -0.078], [0.92, -0.104], [0.96, -0.121], [0.985, -0.126], [1.0, -0.119], [0.99, -0.096], [0.97, -0.055], [0.955, -0.026], [0.945, 0.0], [0.955, 0.025], [0.97, 0.056], [0.985, 0.095], [0.994, 0.12], [0.985, 0.128], [0.96, 0.123], [0.92, 0.1035], [0.88, 0.075], [0.84, 0.051], [tailRoot, 0.038]],
    );
    // The paired fins, measured as (s, y) on the pictures.
    /** The pectoral: a long pointed blade, low on the side right behind the gill cover, pointing back and a little up. */
    const pecLow: [number, number] = [P(0.262, 0.27, 0.3), P(-0.036, -0.022, -0.016)];
    const pecHigh: [number, number] = [P(0.252, 0.262, 0.29), P(-0.01, 0.002, 0.01)];
    const pecLen = P(0.148, 0.148, 0.152);
    const pecRise = P(0.2, 0.16, 0.2);
    /** The pelvic: a long triangle hanging back and down from under the pectoral, its first ray the longest. */
    const pelFrom = P(0.262, 0.286, 0.296);
    const pelTo = P(0.287, 0.315, 0.322);
    const pelLen = P(0.118, 0.128, 0.124);

    // =====================================================================
    // 4. The pattern
    // =====================================================================
    /** The black line: its height along the body, its width, and where it starts and ends. */
    const lineY = spline(
      PP(
        [[0.25, 0.0446], [0.3, 0.0449], [0.34, 0.0433], [0.4, 0.0382], [0.46, 0.0322], [0.52, 0.0268], [0.6, 0.0222], [0.68, 0.0187], [0.76, 0.0171], [0.84, 0.0162], [0.93, 0.0135]],
        [[0.235, 0.0735], [0.28, 0.0678], [0.32, 0.066], [0.36, 0.0618], [0.4, 0.0589], [0.44, 0.054], [0.48, 0.0476], [0.52, 0.0424], [0.56, 0.0386], [0.6, 0.0362], [0.66, 0.0326], [0.72, 0.0316], [0.8, 0.0319], [0.86, 0.033], [0.93, 0.032]],
        [[0.265, 0.0905], [0.3, 0.0828], [0.34, 0.0815], [0.38, 0.0828], [0.42, 0.081], [0.46, 0.0752], [0.5, 0.067], [0.54, 0.0613], [0.58, 0.0561], [0.62, 0.0508], [0.66, 0.0473], [0.7, 0.0447], [0.74, 0.0426], [0.8, 0.0413], [0.86, 0.0425], [0.93, 0.041]],
      ),
    );
    const lineFrom = P(0.25, 0.235, 0.265);
    const lineW = P(0.0058, 0.0088, 0.0104);

    // Colours, measured on the pictures (a little lighter than the shaded edges there, as the game lights the model itself).
    const C = srgb;
    const BACK = C(P(0x3e3214, 0x302208, 0x261806));
    const UPPER = C(P(0x645626, 0x604410, 0x4e3812));
    const GOLD = C(P(0x948656, 0x94782e, 0x7c6636));
    const ABOVE = C(P(0xb8b4a6, 0xb4a47e, 0x9e8e6c));
    const SILVER = C(P(0xc8c8ce, 0xc4c0be, 0xb0aca6));
    const LOWER = C(P(0xdcdce0, 0xdcd6cc, 0xccc4b6));
    const BELLY = C(P(0xeceae6, 0xece2d2, 0xe0d6c2));
    /** Each scale's bright middle and the dark line round it, on the silver and on the gold. */
    const SHINE = C(P(0xe2e6f4, 0xe2e2f0, 0xd2d2dc));
    const SHINE_GOLD = C(P(0xd8c890, 0xe8c460, 0xc8a050));
    const RIM = C(P(0x6c6656, 0x6a604e, 0x5a5242));
    const RIM_BACK = C(P(0x3a3020, 0x34281a, 0x2a2014));
    const INK = C(0x141210);
    /** The scaled root of the tail, where the body runs into the fin: olive gold above, pale yellow below. */
    const ROOT_HIGH = C(P(0x9a8c58, 0x8c7430, 0x7a6430));
    const ROOT_LOW = C(P(0xccc49a, 0xc4ac68, 0xaa9a6a));
    /** How plainly the net of scale edges shows, and how much gold sparkles on the upper side. */
    const net = P(0.45, 0.55, 0.6);
    const sparkle = P(0.55, 0.8, 0.5);
    // The head
    const HEAD_TOP = C(P(0x4a3e1c, 0x3a2c10, 0x2e220c));
    const HEAD_GOLD = C(P(0x86743a, 0x94742a, 0x7a6026));
    const CHEEK = C(P(0xdcd6ca, 0xe4dccc, 0xe0d8c6));
    const COVER = C(P(0xb4ac98, 0xb0a07e, 0x9c8c6c));
    const THROAT = C(P(0xd4cec4, 0xd6ccbc, 0xc4b8a4));
    const LIPS = C(P(0xd8c8bc, 0xdcc0b0, 0xd4b4a2));
    const PINK = C(P(0xd8a49c, 0xd89c94, 0xd8908a));
    const BONE_LINE = C(P(0x5c5240, 0x5a4c36, 0x4a3e2c));
    const metalBase = P(0.22, 0.2, 0.18);
    const G = 900; // fineness of the grain

    // ---- the fins' colours ----
    const TAIL = snookFin(
      { web: P(0xd2c282, 0xb89a3a, 0xa08636), ray: P(0xb0a060, 0x987a1c, 0x806a1c), base: P(0xa89a6a, 0x8c7a3c, 0x786634), edge: P(0xdcd2b0, 0xd0b058, 0xb89a50), streak: 0.15, rayWide: 1.3, rayShow: 0.95 },
      { line: true, lineW: lineW * 0.8 },
    );
    const ANAL = snookFin(
      { web: P(0xdcc884, 0xe2ac2a, 0xcca030), ray: P(0xc8b45c, 0xc89010, 0xb08812), base: P(0xc8bc90, 0xd0a648, 0xbc9a4c), edge: P(0xe6dcbc, 0xf2cc72, 0xdcbc68), streak: 0.15, rayWide: 1.3, rayShow: 0.95 },
      { spines: 3, until: 0.26, spineCol: P(0xe8e0c4, 0xf0d890, 0xe0c890) },
    );
    const PELVIC = snookFin(
      { web: P(0xe0c466, 0xe6b028, 0xd6a826), ray: P(0xc8ac48, 0xcc9408, 0xb88c0c), base: P(0xd0c49a, 0xdcbc70, 0xccb070), edge: P(0xeadcb0, 0xf8d47a, 0xeccc6c), streak: 0.15, rayWide: 1.3, rayShow: 0.95 },
      { lead: 0.8, spineCol: P(0xeee6cc, 0xf6e0a0, 0xecd498) },
    );
    const PECTORAL = snookFin(
      { web: P(0xc4b482, 0xb09650, 0x947a42), ray: P(0xa89860, 0x8c7232, 0x765e2a), base: P(0xd0c8aa, 0xc8b484, 0xb4a078), edge: P(0xd8ccaa, 0xc8ac6c, 0xae9460), streak: 0.15, rayWide: 1.2, rayShow: 0.95 },
      {},
    );
    const SOFT = snookFin(
      { web: P(0xcabd8e, 0xb89a4e, 0x9c864c), ray: P(0xa89a64, 0x917a30, 0x7a6630), base: P(0x9c8e60, 0x806a34, 0x6c5a30), edge: P(0xdcd2b4, 0xd2b468, 0xb89e60), streak: 0.15, rayWide: 1.3, rayShow: 0.95 },
      {},
    );
    const SPINY = snookFin(
      { web: P(0xd4cdb4, 0xc8b894, 0xae9e7a), ray: P(0xb0a070, 0x9c8450, 0x80704c), base: P(0x948660, 0x7c6a3a, 0x665634), edge: P(0xe0dac6, 0xd8ccac, 0xbcae8c), streak: 0.15, rayShow: 0 },
      { spines: 9, until: 1, spineCol: P(0x8a7034, 0x6a4c14, 0x4c3818), spineLight: P(0xe8dcb0, 0xf0d88a, 0xc8b078) },
    );

    // =====================================================================
    // 5. The skin
    // =====================================================================
    /** The black line's strength at (s, y), with soft ends and edges stepped a little from scale to scale. */
    const inkLine = (s: number, y: number, wob: number, px: number): number => {
      const ly = lineY(s);
      const ends = smooth(lineFrom - 0.004, lineFrom + 0.02, s) * smooth(0.95, 0.9, s);
      const w = lineW * (0.5 + 0.5 * smooth(lineFrom, lineFrom + 0.06, s)) * (1 - 0.35 * smooth(0.78, 0.93, s)) * (1 + 0.12 * wob) * 0.6;
      const soft = Math.max(0.0007, px);
      return smooth(w + soft, w - soft, Math.abs(y - ly + 0.0012 * wob)) * ends;
    };

    const body = (p: BodyPoint): Skin => {
      const sc = p.scale!;
      const { lx, d, aa, id } = sc;
      const s = p.s;
      const y = p.y;
      const cloud = fbm(p.x * 9, (p.y + 0.5 * p.z) * 9, 3, 3);
      const cloud2 = fbm(p.x * 26 + 5, (p.y + 0.5 * p.z) * 26, 7, 3);
      const grain = noise3(p.x * G, p.y * G, p.z * G, 3);
      // Height on the side measured from the black line: 0 on the line, 1 on the back line, -1 on the belly line.
      const ly = lineY(Math.max(s, lineFrom));
      const t = top(s);
      const b = bottom(s);
      // (the scale's own centre, mostly, so the bands step from scale to scale)
      const yy = mix(y, cen(s) + sc.cup * 0.5 * (t - b), 0.45);
      const a = yy >= ly ? (yy - ly) / Math.max(1e-4, t - ly) : -(ly - yy) / Math.max(1e-4, ly - b);
      const aj = a + 0.12 * (cloud - 0.5) + 0.05 * (id - 0.5);

      // Bands: pale belly, silver flank, silvery gold just above the line, golden olive, bronze back.
      let col: C3 = mixC(SILVER, LOWER, smooth(-0.35, -0.75, aj));
      col = mixC(col, BELLY, smooth(-0.75, -0.95, aj));
      col = mixC(col, ABOVE, smooth(-0.02, 0.08, aj));
      col = mixC(col, GOLD, smooth(0.15, 0.4, aj));
      col = mixC(col, UPPER, smooth(0.35, 0.62, aj));
      col = mixC(col, BACK, smooth(0.6, 0.95, aj) * (0.85 + 0.3 * (cloud2 - 0.5)));
      // the tail stalk's root takes on the fins' olive gold
      col = mixC(col, mixC(ROOT_LOW, ROOT_HIGH, smooth(-0.3, 0.5, aj)), smooth(0.79, 0.84, s) * 0.85);
      col = mulC(col, 0.95 + 0.1 * cloud);

      // One scale: one colour decision, brighter at its middle (silver below, gold above).
      const tone = 0.88 + 0.22 * id + 0.08 * (fbm(lx * 1.5 + id * 31, sc.ly * 1.5 + id * 17, 33, 2) - 0.5);
      col = mulC(col, tone * (0.95 + 0.1 * grain));
      const mid = smooth(0.8, 0.2, d) * smooth(-0.7, 0.3, lx);
      const shineCol = mixC(SHINE, SHINE_GOLD, smooth(0.0, 0.45, aj));
      col = mixC(col, shineCol, mid * (0.18 + 0.2 * smooth(0.4, 0.9, cloud2 + 0.3 * id)) * (1 - 0.85 * smooth(0.3, 0.8, aj)));
      // gold sparkle: a scale here and there on the upper side lit gold
      const spk = smooth(0.7, 0.85, hash(Math.floor(sc.cs * 500), Math.floor(sc.cup * 60 + 60), 91)) * smooth(0.65, 0.1, d) * smooth(0.05, 0.3, aj) * smooth(1.0, 0.7, aj);
      col = mixC(col, SHINE_GOLD, spk * sparkle * 0.6);

      // The black line along the side.
      const wob = fbm(s * 60, 1.5, 81, 2) - 0.5 + 0.6 * (id - 0.5);
      const ink = inkLine(s, y, wob, p.px);
      col = mixC(col, mulC(INK, 0.9 + 0.3 * grain), ink * 0.96);

      // The net: a dark line round the free edge of each scale, a bright line inside it, and the
      // shadow under the rim of the scale in front.
      const line = Math.max(0.05, 1.2 * aa);
      const rim = smooth(1 - 1.8 * line - aa, 1 - 0.3 * line, d) * smooth(-0.5, 0.2, lx);
      const bright = smooth(1 - 4.5 * line, 1 - 2.6 * line, d) * smooth(1 - 1.6 * line, 1 - 2.4 * line, d) * smooth(-0.2, 0.4, lx);
      const rimK = net * (0.45 + 0.8 * smooth(0.25, 0.75, cloud2 + 0.35 * (id - 0.5)));
      const rimCol = mixC(RIM, RIM_BACK, smooth(0.2, 0.8, aj));
      col = mixC(col, shineCol, bright * 0.2 * net);
      col = mixC(col, rimCol, Math.min(1, rim * rimK * 0.7 * (1 - 0.4 * smooth(-0.7, -1, aj))));
      col = mulC(col, 1 - 0.32 * net * sc.under);

      return {
        col,
        h: sc.h * (0.4 + 0.6 * net) * (1 - 0.3 * smooth(-0.7, -1, aj)),
        rough: 0.4 - 0.1 * mid + 0.06 * cloud + 0.25 * smooth(0.1, 0.7, aj) + 0.2 * ink,
        metal: mix(metalBase, 0.04, Math.max(smooth(0.05, 0.5, aj), ink)) * (1 - 0.3 * rim),
      };
    };

    /** Small scales on the cheek and gill cover, laid on a staggered, jittered grid in the side view. */
    const headScale = (s: number, y: number, size: number): { d: number; lx: number; id: number } => {
      const i0 = Math.floor(s / size);
      for (let i = i0 - 1; i <= i0 + 1; i++) {
        const off = (i & 1) * 0.5;
        const j0 = Math.floor(y / size - off);
        let best = 9;
        let bl = 0;
        let bid = 0;
        for (let j = j0 - 1; j <= j0 + 1; j++) {
          const id = hash(i, j, 61);
          const cs = (i + 0.5 + 0.25 * (hash(i, j, 62) - 0.5)) * size;
          const cy = (j + 0.5 + off + 0.25 * (id - 0.5)) * size;
          const dx = (s - cs) / (1.05 * size);
          const dy = (y - cy) / (0.85 * size);
          const r = Math.hypot(dx, dy);
          if (r < best) {
            best = r;
            bl = dx;
            bid = id;
          }
        }
        if (best < 1) return { d: best, lx: bl, id: bid };
      }
      return { d: 1, lx: 1, id: 0.5 };
    };

    const head = (p: BodyPoint): Skin => {
      const { s, up: u, y } = p;
      const fine = smooth(0.0016, 0.0005, p.px);
      const cloud = fbm(p.x * 30, (p.y + 0.5 * p.z) * 30, 5, 3);
      const cloud2 = fbm(p.x * 70 + 9, (p.y + 0.5 * p.z) * 70, 15, 3);
      const grain = noise3(p.x * G, p.y * G, p.z * G, 3);
      const edge = coverS(u);
      const pre = preop(u);
      const onCover = smooth(pre - 0.002, pre + 0.002, s);
      // The mouth, worked in heights y: the line between the lips, a slightly open gap, a rolled lip above and
      // below, and the long upper jaw bone above the top lip, ending in a rounded end past the corner.
      const t = top(s);
      const b = bottom(s);
      const sc = Math.min(s, mouthEndS);
      const yM = 0.5 * (top(sc) + bottom(sc)) + mouthUp(sc) * 0.5 * (top(sc) - bottom(sc));
      const alongM = smooth(0, mouthEndS, s);
      const toCorner = smooth(mouthEndS + 0.004, mouthEndS - 0.01, s) * smooth(0.0, 0.006, s);
      const gh = mouthGap * (1 - 0.6 * alongM);
      const LT = lipT * mix(1, 0.65, alongM);
      const dy = y - yM;
      const tU = (dy - gh) / LT;
      const tL = (-dy - gh) / (0.9 * LT);
      const band = (x: number): number => smooth(-0.15, 0.1, x) * smooth(1.15, 0.9, x);
      const upLip = band(tU) * toCorner * smooth(0.008, 0.02, s); // the upper lip starts behind the lower jaw's tip
      const lowLip = band(tL) * toCorner;
      const roll = Math.max(upLip * Math.sin(Math.PI * Math.min(1, Math.max(0, tU))), lowLip * Math.sin(Math.PI * Math.min(1, Math.max(0, tL))));
      const lipCrease = Math.max(smooth(0.3, 0.0, Math.abs(tU - 1.05)) * smooth(0.008, 0.02, s), smooth(0.3, 0.0, Math.abs(tL - 1.05))) * toCorner;
      const maxEnd = mouthEndS + 0.012 * hs;
      const maxH = lipT * mix(0.6, 1.9, alongM ** 1.5);
      const tX = (dy - gh - LT) / maxH;
      const endRound = Math.max(0, tX - 0.3) ** 2 * 0.01;
      const inMaxS = smooth(maxEnd + 0.002, maxEnd - 0.004, s + endRound) * smooth(0.012, 0.024, s);
      const onMax = smooth(-0.2, 0.05, tX) * smooth(1.1, 0.9, tX) * inMaxS;
      const maxLine = smooth(0.25, 0.04, Math.abs(tX - 1)) * inMaxS + smooth(0.003, 0.0008, Math.abs(s + endRound - maxEnd + 0.002)) * smooth(1.1, 0.8, tX) * smooth(-0.3, 0.1, tX);
      // the lower jaw: its outline runs on from the lower lip, back and down to the throat; pale below it
      const yCorner = 0.5 * (top(mouthEndS) + bottom(mouthEndS)) + mouthUp(mouthEndS) * 0.5 * (top(mouthEndS) - bottom(mouthEndS));
      const yJ = s < mouthEndS ? yM - gh - LT : yCorner - 0.6 * LT - 0.3 * (s - mouthEndS);
      const onJaw = smooth(yJ + 0.002, yJ - 0.008, y) * smooth(pre + 0.01, pre - 0.01, s);

      // Colour: olive bronze on top, a golden band through the eye, a silver-white cheek, a pale throat.
      const hh = u + 0.15 * (cloud - 0.5);
      const eyeUp = upOf(eyeS, eyeY);
      let col: C3 = mixC(THROAT, CHEEK, smooth(-0.9, -0.55, hh));
      col = mixC(col, HEAD_GOLD, smooth(eyeUp - 0.5, eyeUp - 0.05, hh) * (0.8 + 0.3 * (cloud2 - 0.5)));
      col = mixC(col, HEAD_TOP, smooth(eyeUp - 0.05, eyeUp + 0.35, hh));
      col = mixC(col, BACK, smooth(0.75, 1, hh) * 0.6);
      // the gill cover: duller silver gold with a golden upper part
      col = mixC(col, mixC(COVER, HEAD_GOLD, smooth(-0.1, 0.5, hh)), onCover * smooth(-0.85, -0.5, hh) * smooth(0.95, 0.75, hh) * 0.75);
      // a pale band along its free rear edge (the soft rim)
      const nearEdge = smooth(edge - 0.012 * hs, edge - 0.004, s) * smooth(edge + 0.001, edge - 0.001, s);
      col = mixC(col, mulC(CHEEK, 0.98), nearEdge * 0.65 * smooth(0.95, 0.6, u));
      // the lips and jaw: pale, the lips faintly pink
      col = mixC(col, LIPS, Math.max(onJaw * 0.55, onMax * 0.3));
      col = mixC(col, mulC(LIPS, 0.8 + 0.3 * roll + 0.08 * (cloud2 - 0.5)), Math.max(upLip, lowLip) * 0.9);
      col = mulC(col, 1 - 0.3 * lipCrease);
      // the pink line across the cheek and gill cover (the Massive and the adult)
      const pinkK = P(0.25, 0.6, 1);
      const pl = Math.abs(y - (eyeY - 0.03 * hs + (s - preS) * 0.75));
      const pink = smooth(0.003, 0.0008, pl) * smooth(preS - 0.012, preS + 0.004, s) * smooth(edge - 0.005, edge - 0.025, s) * (0.6 + 0.4 * cloud2);
      col = mixC(col, PINK, pink * pinkK * 0.8);
      // the soft pinkish skin low on the rear edge of the gill cover
      col = mixC(col, PINK, smooth(edge - 0.008, edge - 0.002, s) * smooth(0.0, -0.4, u) * smooth(-1, -0.75, u) * 0.4);

      // small scales on the cheek and the gill cover
      const onCheek = smooth(eyeS + 0.4 * eyeR, eyeS + 1.6 * eyeR, s) * smooth(-0.7, -0.4, u) * smooth(eyeUp + 0.1, eyeUp - 0.15, u) * (1 - onMax) * (1 - onJaw);
      const scaled = Math.max(onCheek, onCover * smooth(-0.85, -0.6, u) * smooth(0.95, 0.75, u)) * fine;
      let hsr = 0;
      if (scaled > 0.01) {
        const hsc = headScale(s, y, onCover > 0.5 ? 0.0062 : 0.0048);
        const rimW = Math.max(0.1, p.px / 0.006);
        const rimL = smooth(1 - 1.6 * rimW, 1 - 0.3 * rimW, hsc.d) * smooth(-0.5, 0.2, hsc.lx);
        col = mulC(col, 1 + scaled * (0.1 * (hsc.id - 0.5) + 0.08 * smooth(0.7, 0.1, hsc.d) * smooth(-0.6, 0.4, hsc.lx)));
        col = mixC(col, RIM, rimL * scaled * net * (0.35 + 0.35 * cloud2));
        hsr = scaled * (0.00035 * smooth(-0.8, 0.9, hsc.lx) * (1 - hsc.d * hsc.d) - 0.0002 * rimL);
      }
      col = mulC(col, (0.92 + 0.16 * cloud) * (0.95 + 0.1 * grain * fine));

      // Structure: the curved bone in front of the gill cover (a lit ridge behind a dark groove), the groove round
      // the upper jaw bone, the fold under the lower jaw, a groove along the rim of the gill cover, the head's ridges.
      const inPre = smooth(-0.92, -0.75, u) * smooth(0.85, 0.6, u);
      const dPre = s - pre;
      const crease = smooth(0.0018, 0.0005, Math.abs(dPre + 0.001)) * inPre;
      const ridge = smooth(0.005, 0.001, Math.abs(dPre - 0.0035)) * inPre;
      const rimGroove = smooth(0.0016, 0.0004, Math.abs(s - (edge - 0.012 * hs))) * smooth(-0.9, -0.6, u) * smooth(0.9, 0.6, u);
      const jawLine = smooth(0.0026, 0.0008, Math.abs(y - yJ)) * smooth(mouthEndS - 0.03, mouthEndS + 0.004, s) * smooth(pre - 0.004, pre - 0.03, s);
      const growth = smooth(0.55, 0.9, 0.5 + 0.5 * Math.sin((edge - s) * 900 + 6 * cloud)) * onCover * smooth(edge - 0.003, edge - 0.03, s) * fine * 0.3;
      col = mulC(col, 1 - 0.38 * crease - 0.32 * Math.min(1, maxLine) - 0.25 * jawLine - 0.3 * rimGroove - 0.06 * growth + 0.1 * ridge);
      col = mixC(col, BONE_LINE, 0.3 * Math.min(1, maxLine + rimGroove));

      return {
        col,
        h: 0.00012 * grain * fine + hsr - 0.0008 * crease + 0.0006 * ridge - 0.0006 * Math.min(1, maxLine) - 0.0004 * jawLine - 0.0005 * rimGroove + 0.0004 * onMax + lipT * 0.16 * roll - 0.0005 * lipCrease - 0.00012 * growth,
        rough: 0.42 + 0.2 * smooth(eyeUp - 0.2, eyeUp + 0.4, u) + 0.12 * Math.max(onJaw, onMax),
        metal: mix(metalBase * 0.8, 0.03, Math.max(onJaw, onMax, smooth(0.4, 1, u))),
      };
    };

    // The pectoral and pelvic in the kit's terms.
    const pecBase: [[number, number], [number, number]] = [
      [pecLow[0], upOf(pecLow[0], pecLow[1])],
      [pecHigh[0], upOf(pecHigh[0], pecHigh[1])],
    ];
    const pecHalf = 0.5 * Math.hypot(pecHigh[0] - pecLow[0], pecHigh[1] - pecLow[1]);
    const pelHalf = 0.5 * (pelTo - pelFrom) * 0.62;

    return {
      back,
      belly,
      width,
      boxTop: [[0, 2.3], [0.1, 2.4], [0.22, 2.2], [0.35, 2.0], [0.6, 1.9], [tailBase, 1.9]],
      boxBelly: [[0, 2.3], [0.15, 2.4], [0.3, 2.3], [0.6, 2.1], [tailBase, 1.9]],
      snout: { len: 0.03, round: 0.62 },
      tailBase,

      head: {
        edge: coverEdge,
        gill: { lift: 0.0018, from: -0.85, to: 0.75 },
        // (the kit's lip band is made the width of the open gap and painted dark: the inside of the mouth)
        mouth: { line: mouthLine, lip: mouthGap, lipColour: 0x6a3a34, cut: 0.0022 },
        eye: {
          at: [eyeS, upOf(eyeS, eyeY)],
          r: eyeR,
          pupil: P(0.6, 0.5, 0.52),
          iris: P(0xc8a040, 0xc0882c, 0xa87428),
          ring: P(0xf0d070, 0xf0c060, 0xe0b058),
        },
        nostrils: [{ at: [eyeS - 0.032 * hs, upOf(eyeS - 0.032 * hs, eyeY + 0.006)], r: 0.0018 }],
      },

      fins: {
        median: [
          {
            name: 'dorsal-spines',
            on: 'back',
            from: spiny[0][0],
            to: spiny[spiny.length - 1][0],
            edge: spiny,
            rake: 0.36,
            rays: 9,
            thick: 0.005,
            spines: { until: 1, n: 9, depth: 0.55 },
            paint: SPINY,
          },
          {
            name: 'dorsal-soft',
            on: 'back',
            from: soft[0][0],
            to: softEnd,
            edge: soft,
            rake: 0.5,
            rays: 24,
            thick: 0.005,
            paint: SOFT,
          },
          {
            name: 'anal',
            on: 'belly',
            from: analFrom,
            to: analTo,
            edge: anal,
            rake: 0.42,
            rays: 18,
            thick: 0.005,
            spines: { until: 0.26, n: 3, depth: 0.12 },
            paint: ANAL,
          },
        ],
        tail: {
          root: tailRoot,
          edge: tailEdge,
          rays: 36,
          thick: 0.006,
          paint: TAIL,
        },
        paired: [
          {
            name: 'pectoral',
            base: pecBase,
            dir: [1, pecRise, 0.26],
            edge: [[0, -pecHalf], [0.04, -0.021], [0.09, -0.02], [0.13 * (pecLen / 0.148), -0.01], [pecLen, 0.004], [0.14 * (pecLen / 0.148), 0.014], [0.09, 0.02], [0.04, 0.019], [0, pecHalf]],
            rays: 18,
            thick: 0.003,
            paint: PECTORAL,
          },
          {
            name: 'pelvic',
            base: [[pelFrom, -0.96], [pelTo, -0.93]],
            dir: [1, -0.8, 0.18],
            edge: [[0, -pelHalf], [0.06, -0.019], [0.11 * (pelLen / 0.128), -0.015], [pelLen, -0.006], [0.122 * (pelLen / 0.128), 0.008], [0.09, 0.024], [0.045, 0.028], [0, pelHalf]],
            rays: 10,
            thick: 0.003,
            paint: PELVIC,
          },
        ],
      },

      // Small scales: about 95 along the side and 34 rows round one side.
      scales: { along: 95, rows: 34, from: gill - 0.04, to: tailBase, shrink: 0.3, pinch: -0.1, lap: [1.25, 0.72], relief: 0.014, jitter: 0.2, seed: 9 },
      skin: { head, body },
      marks: [],
    };
  },
};

// ---------------------------------------------------------------------------
// The fins: the kit's ray painter, with hard spines, a pale leading ray and the tail's black line on top
// ---------------------------------------------------------------------------

interface FinExtra {
  /** Hard spines over the front share `until` of the fin, at the tips of the kit's notches (u = k * until / n). */
  spines?: number;
  until?: number;
  spineCol?: number;
  /** The bright highlight down each spine. */
  spineLight?: number;
  /** A pale, stout first ray (the pelvic's spine). */
  lead?: number;
  /** The tail: the black line runs on along the middle rays, thinning out. */
  line?: boolean;
  lineW?: number;
}

function snookFin(look: FinLook, x: FinExtra): FinPainter {
  const soft = finPaint(look);
  const spineCol = srgb(x.spineCol ?? look.ray);
  const spineLight = srgb(x.spineLight ?? x.spineCol ?? look.edge);
  const INK = srgb(0x161411);
  return (p: FinPoint): Skin => {
    const out = soft(p);
    let col = out.col;
    let h = out.h;
    let rough = out.rough;
    const { u, v } = p;
    if (x.spines && x.until) {
      const n = x.spines;
      const until = x.until;
      if (u < until + 0.05) {
        const ph = (u / until) * n;
        const k = Math.round(ph);
        const dd = ph - k;
        const daa = Math.max(p.du * (n / until), 0.025);
        const w = mix(0.16, 0.06, v) * (0.85 + 0.3 * hash(k, 5, 17));
        const m = smooth(w + daa, Math.max(0, w - daa * 0.5), Math.abs(dd)) * Math.min(1, (2.2 * w) / (w + daa)) * (k > 0 && k < n + (until < 1 ? 1 : 0) ? 1 : 0);
        // a tube: dark at its sides, a bright line down its front half
        const across = dd / Math.max(1e-4, w);
        const lit = smooth(0.7, 0.0, Math.abs(across + 0.25));
        const sc = mixC(mulC(spineCol, 0.85 + 0.25 * hash(k, 6, 17)), spineLight, lit * 0.55);
        col = mixC(col, sc, m * 0.95);
        h += 0.0011 * m * (1 - 0.5 * v);
        rough -= 0.12 * m;
      }
    }
    if (x.lead) {
      const m = smooth(0.07, 0.02, u) * smooth(0.0, 0.15, v);
      col = mixC(col, mulC(spineCol, 1.05), x.lead * m);
      h += 0.0004 * m;
    }
    if (x.line) {
      // the black line along the middle rays of the tail, from the stalk to near the fork, thinning to nothing
      const w = (x.lineW ?? 0.008) / Math.max(0.02, p.span) * 0.5 * (1 - 0.8 * smooth(0.2, 0.95, v));
      const soft2 = Math.max(p.du, 0.004);
      const m = smooth(w + soft2, Math.max(0, w - soft2), Math.abs(u - 0.5 - 0.01 * (1 - v))) * smooth(0.95, 0.6, v);
      col = mixC(col, INK, m * 0.92);
    }
    return { col, h, rough, metal: out.metal };
  };
}
