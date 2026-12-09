/**
 * Sunspot Peacock Bass (real model: the butterfly peacock bass, Cichla ocellaris).
 * Modelled from the owner's pictures in `reference/bass/` (one per class, head to the left).
 *
 * What the pictures show growing with age:
 *   Baby          slim, silvery below and olive above, one black stripe from the gill to the tail, pale fins, no eye-spot.
 *   Medium        deeper, olive gold, the stripe broken up, three faint bars, orange-tinted lower fins and tail.
 *   Large         golden yellow, three bold black bars, the ringed eye-spot on the tail, red-orange lower fins and tail.
 *   Massive       the same, a little deeper, darker back, dark blotches on the gill cover.
 *   Supermassive  the hump on the forehead, thick lips, a darker olive back, smudged bars, deep orange belly.
 * No scars or regrown scales show on any picture, so this fish has no trophy marks.
 *
 * Laid out like `arapaima.ts`: classes, then what changes with size, the solid, the skin.
 * Most places are written as (s, y) measured on the pictures and turned into the kit's (s, up) by `upOf`.
 */
import { fbm, hash, mix, mixC, mulC, noise, noise3, smooth, spline, srgb, type C3, type Pts } from '../paintkit';
import type { BodyPoint, FinPainter, FinPoint, Skin, SpeciesDef } from '../form';

export const BASS: SpeciesDef = {
  name: 'Sunspot Peacock Bass',
  // Lengths are proposals for a butterfly peacock bass of each class's landmark weight
  // (2 oz, 1 lb, 5 lb, 12 lb, 15 lb). `drawn` is the fish's length in pixels on each picture.
  classes: [
    { id: 'baby', name: 'Baby', length: 0.2, drawn: 328 },
    { id: 'medium', name: 'Medium', length: 0.31, drawn: 422 },
    { id: 'large', name: 'Large', length: 0.5, drawn: 601 },
    { id: 'massive', name: 'Massive', length: 0.65, drawn: 790 },
    { id: 'supermassive', name: 'Supermassive', length: 0.72, drawn: 945 },
  ],

  form: (g) => {
    // =====================================================================
    // 1. What changes with size (measured on the five pictures)
    // =====================================================================
    // The outline: height of the back and of the belly above the tip of the lower jaw (body lengths) at
    // fixed places along the fish. The Supermassive's forehead hump is the jump at s = 0.15 .. 0.25.
    const S = [0, 0.03, 0.06, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.7, 0.78];
    const BACK_Y = [
      g.per(0.012, 0.016, 0.02, 0.022, 0.03),
      g.per(0.048, 0.05, 0.055, 0.056, 0.066),
      g.per(0.065, 0.07, 0.074, 0.078, 0.09),
      g.per(0.079, 0.092, 0.097, 0.102, 0.116),
      g.per(0.095, 0.114, 0.124, 0.13, 0.162),
      g.per(0.11, 0.133, 0.144, 0.148, 0.186),
      g.per(0.118, 0.143, 0.152, 0.157, 0.196),
      g.per(0.12, 0.148, 0.156, 0.16, 0.178),
      g.per(0.118, 0.144, 0.152, 0.157, 0.168),
      g.per(0.106, 0.13, 0.138, 0.146, 0.157),
      g.per(0.088, 0.11, 0.118, 0.126, 0.14),
      g.per(0.068, 0.085, 0.095, 0.1, 0.112),
      g.per(0.053, 0.057, 0.076, 0.078, 0.086),
    ];
    const BELLY_Y = [
      -0.006,
      g.per(-0.03, -0.03, -0.032, -0.032, -0.034),
      g.per(-0.042, -0.042, -0.044, -0.046, -0.047),
      g.per(-0.055, -0.055, -0.056, -0.058, -0.058),
      g.per(-0.067, -0.069, -0.067, -0.07, -0.073),
      g.per(-0.073, -0.076, -0.071, -0.077, -0.078),
      g.per(-0.073, -0.081, -0.076, -0.078, -0.077),
      g.per(-0.076, -0.086, -0.078, -0.08, -0.08),
      g.per(-0.072, -0.09, -0.081, -0.08, -0.083),
      g.per(-0.067, -0.09, -0.079, -0.078, -0.081),
      g.per(-0.06, -0.083, -0.07, -0.07, -0.075),
      g.per(-0.04, -0.06, -0.045, -0.042, -0.045),
      g.per(-0.021, -0.036, -0.016, -0.013, -0.008),
    ];
    /** The body runs on into the fleshy root of the tail, which carries the eye-spot; the tail fin's rays start here. */
    const tailBase = 0.845;
    /** Where the gill cover ends. */
    const gill = g.per(0.29, 0.295, 0.29, 0.29, 0.3);
    /** The eye: where (s, y) and its radius. The baby's eye is big for its size. */
    const eyeS = g.per(0.118, 0.123, 0.12, 0.117, 0.124);
    const eyeY = g.per(0.03, 0.046, 0.052, 0.063, 0.082);
    const eyeR = g.per(0.026, 0.022, 0.019, 0.018, 0.017);
    /** The mouth: how high its front is, and where its corner is. The old fish have a bigger mouth and thick lips. */
    const mouthFrontY = g.per(0.004, 0.009, 0.012, 0.014, 0.022);
    const mouthEndS = g.per(0.072, 0.088, 0.098, 0.1, 0.11);
    const mouthEndY = g.per(-0.018, -0.013, -0.01, -0.008, 0.0);
    /** The lips: how far the mouth stands open at the front, and how thick each lip is. */
    const mouthGap = g.per(0.0011, 0.0015, 0.0019, 0.0021, 0.0026);
    const lipT = g.per(0.0042, 0.006, 0.0076, 0.0084, 0.0102);
    /** The spiny front dorsal: where its base runs and how tall its spines stand. */
    const spinyFrom = g.per(0.31, 0.29, 0.265, 0.27, 0.285);
    const spinyTo = g.per(0.575, 0.56, 0.555, 0.55, 0.56);
    const spinyH = g.per(0.084, 0.072, 0.074, 0.07, 0.06);
    /** The soft rear dorsal: its height, the end of its base, and how far its rounded lobe hangs back. */
    const softH = g.per(0.07, 0.08, 0.09, 0.07, 0.06);
    const softEnd = g.per(0.745, 0.76, 0.76, 0.765, 0.775);
    const softTip = g.per(0.775, 0.795, 0.795, 0.8, 0.815);
    /** The anal fin. */
    const analFrom = g.per(0.585, 0.575, 0.575, 0.58, 0.59);
    const analTo = g.per(0.725, 0.73, 0.735, 0.735, 0.74);
    const analH = g.per(0.066, 0.07, 0.074, 0.07, 0.074);
    /** The tail fin: its upper and lower corner heights from the middle of the stalk, and how deep its fork is
     *  (the young have a shallow fork; from Large on the trailing edge is straight). */
    const tailUp = g.per(0.118, 0.126, 0.138, 0.136, 0.14);
    const tailLow = g.per(0.112, 0.126, 0.136, 0.138, 0.144);
    const fork = g.per(0.035, 0.034, 0.006, 0.004, 0.0);

    // The pattern, class by class.
    /** The baby's black side stripe, and how much of it the medium keeps (as broken blotches). */
    const stripe = g.per(1, 0.4, 0, 0, 0);
    /** The three dark bars: strength, how ragged and smudged, and their centres. */
    const bars = g.per(0, 0.6, 1, 1, 0.75);
    const smudge = g.per(0.5, 0.8, 0.25, 0.3, 0.75);
    const barS = g.per([0.4, 0.54, 0.665], [0.405, 0.545, 0.655], [0.39, 0.535, 0.665], [0.385, 0.54, 0.67], [0.39, 0.555, 0.68]);
    const barW = g.per([0.02, 0.022, 0.018], [0.024, 0.026, 0.022], [0.022, 0.026, 0.018], [0.022, 0.026, 0.02], [0.028, 0.03, 0.025]);
    /** How far down each bar reaches, as a height y. */
    const barLow = g.per([0, -0.02, 0.01], [-0.01, -0.04, 0.0], [-0.03, -0.06, 0.0], [-0.02, -0.055, 0.0], [-0.03, -0.06, -0.01]);
    /** The ringed eye-spot on the tail root: strength (the medium has only a dark smudge) and size. */
    const ocellus = g.per(0, 0.4, 1, 1, 1);
    const ocS = g.per(0.83, 0.83, 0.828, 0.829, 0.83);
    const ocY = g.per(0.02, 0.016, 0.048, 0.05, 0.058);
    const ocR = g.per(0.012, 0.016, 0.018, 0.019, 0.021);
    /** Pale flecks over the flank (the medium is speckled all over). */
    const flecks = g.per(0.5, 0.9, 0.35, 0.3, 0.25);
    /** Dark blotches on the gill cover and behind the eye. */
    const headSpots = g.per(0, 0.5, 0.8, 1, 0.8);
    /** Where the olive top of the head starts (up): lower on the young, whose heads are olive down to the eye. */
    const headTop = g.per(-0.05, 0.05, 0.25, 0.25, 0.25);

    // =====================================================================
    // 2. The solid
    // =====================================================================
    const back: Pts = S.map((s, i) => [s, BACK_Y[i]] as [number, number]);
    const belly: Pts = S.map((s, i) => [s, BELLY_Y[i]] as [number, number]);
    // the stalk flares a little into the fleshy root of the tail
    back.push([tailBase, BACK_Y[12] + 0.006]);
    belly.push([tailBase, BELLY_Y[12] - 0.005]);
    const top = spline(back);
    const bottom = spline(belly);
    /** Turns a height y at s into the kit's `up` (-1 belly line .. +1 back line). */
    const upOf = (s: number, y: number): number => {
      const t = top(s);
      const b = bottom(s);
      return (2 * y - t - b) / (t - b);
    };
    // From above (from the real fish): half the width as a share of the depth. A deep, flat-sided body about
    // half as wide as it is deep; the head a little broader, the tail root a thin blade.
    const WIDE: Pts = [[0, 0.36], [0.05, 0.34], [0.12, 0.31], [0.22, 0.29], [0.3, 0.27], [0.42, 0.245], [0.55, 0.22], [0.68, 0.19], [0.78, 0.17], [0.82, 0.14], [tailBase, 0.1]];
    const width: Pts = WIDE.map(([s, k]) => [s, k * (top(s) - bottom(s))]);

    /** The mouth line, from between the lips at the front back to the corner under the eye. */
    const mouthLine: Pts = [
      [0.004, upOf(0.004, mouthFrontY)],
      [0.025, upOf(0.025, mouthFrontY + 0.002)],
      [0.05, upOf(0.05, mix(mouthFrontY, mouthEndY, 0.3))],
      [0.5 * (0.05 + mouthEndS) + 0.01, upOf(0.5 * (0.05 + mouthEndS) + 0.01, mix(mouthFrontY, mouthEndY, 0.72))],
      [mouthEndS, upOf(mouthEndS, mouthEndY)],
    ];
    /** The rear edge of the gill cover, throat (up -1) to nape (up +1). */
    const coverEdge: Pts = [
      [-1, gill - 0.1],
      [-0.7, gill - 0.045],
      [-0.35, gill - 0.01],
      [0, gill],
      [0.35, gill - 0.004],
      [0.7, gill - 0.03],
      [1, gill - 0.07],
    ];
    /** The front edge of the gill cover proper (the curved bone behind the cheek), at a given up. */
    const preop = (u: number): number => gill - 0.088 - 0.075 * Math.pow(smooth(-0.15, -1, u), 1.4) + 0.012 * smooth(0.4, 1, u);

    // ---- fins ----
    // Heights are written above the back or below the belly at the place of each point; tips of the spines
    // lean back from their roots, so the outline is where the tips are.
    const spinyEdge: Pts = [
      [spinyFrom, 0],
      [spinyFrom + 0.014, 0.42 * spinyH],
      [spinyFrom + 0.045, 0.82 * spinyH],
      [spinyFrom + 0.085, spinyH],
      [spinyFrom + 0.13, spinyH],
      [spinyFrom + 0.18, 0.86 * spinyH],
      [spinyFrom + 0.23, 0.72 * spinyH],
      [spinyTo - 0.005, 0.52 * spinyH],
      [spinyTo + 0.004, 0],
    ];
    const softEdge: Pts = [
      [spinyTo - 0.012, 0],
      [spinyTo + 0.008, 0.5 * softH],
      [spinyTo + 0.04, 0.82 * softH],
      [spinyTo + 0.085, softH],
      [mix(spinyTo + 0.085, softEnd, 0.6), 0.97 * softH],
      [softEnd, 0.78 * softH],
      [softTip - 0.008, 0.52 * softH],
      [softTip, 0.28 * softH],
      [softTip - 0.012, 0.08 * softH],
      [softEnd, 0],
    ];
    const analEdge: Pts = [
      [analFrom, 0],
      [analFrom + 0.012, 0.36 * analH],
      [analFrom + 0.045, 0.7 * analH],
      [analFrom + 0.09, 0.93 * analH],
      [analTo - 0.01, analH],
      [analTo + 0.014, 0.84 * analH],
      [analTo + 0.028, 0.5 * analH],
      [analTo + 0.026, 0.18 * analH],
      [analTo, 0],
    ];
    /** The tail stalk at the root of the tail fin, measured from its middle. */
    const tailRoot = 0.795;
    const halfStalk = 0.5 * (top(tailRoot) - bottom(tailRoot));
    const tailEdge: Pts = [
      [tailRoot, -halfStalk],
      [0.822, -0.46 * tailLow],
      [0.85, -0.66 * tailLow],
      [0.9, -0.88 * tailLow],
      [0.945, -0.98 * tailLow],
      [0.973, -tailLow],
      [0.992, -0.88 * tailLow],
      [1 - 0.35 * fork, -0.45 * tailLow],
      [1 - fork, -0.02],
      [1 - 0.35 * fork, 0.42 * tailUp],
      [0.992 - 0.4 * fork, 0.86 * tailUp],
      [0.97 - 0.3 * fork, tailUp],
      [0.94, 0.97 * tailUp],
      [0.9, 0.86 * tailUp],
      [0.85, 0.62 * tailUp],
      [0.822, 0.45 * tailUp],
      [tailRoot, halfStalk],
    ];

    // Fin colours by class: pale and clear on the baby, orange-tinted on the medium, red-orange from Large on.
    // The dorsal fins stay olive grey; the pectoral is a clear amber paddle.
    const RED = (web: number, ray: number, base: number, edge: number, seed: number, extra: Partial<FinLook> = {}): FinPainter =>
      bassFin({ web, ray, base, edge, seed, ...extra });
    const TAIL = RED(
      g.per(0xb8ae94, 0xc8904a, 0xa8381a, 0xa63416, 0xa0381a),
      g.per(0x8a7c5c, 0xa86a30, 0xe0642a, 0xe0602a, 0xd8602a),
      g.per(0x9c8e66, 0xa88a3c, 0xb0702a, 0xa86a2a, 0xb06a28),
      g.per(0xbcb39a, 0xd89a60, 0xb44a2c, 0xa8442c, 0xa45a40),
      11,
      { oliveTop: g.per(0, 0.3, 0.45, 0.4, 0.35), streak: 0.7 },
    );
    const ANAL = RED(
      g.per(0xc2b8a0, 0xc8905a, 0xbc3c18, 0xb63a18, 0xb43818),
      g.per(0x968a70, 0xb0703a, 0xf06a2c, 0xec682c, 0xe8642a),
      g.per(0xb8aa86, 0xd0a050, 0xe09030, 0xd88a2c, 0xe08428),
      g.per(0xbdb29c, 0xdca070, 0xd8582c, 0xd0542c, 0xcc5a30),
      23,
      { spine: { until: 0.22, n: 3, col: g.per(0xd8d0bc, 0xe8d0a8, 0xf0c49c, 0xecc098, 0xe8b890) } },
    );
    const PELVIC = RED(
      g.per(0xc4baa2, 0xd8a46c, 0xc8401a, 0xc03c18, 0xc43c18),
      g.per(0x9a8e74, 0xc07a40, 0xf27434, 0xee7032, 0xf06c30),
      g.per(0xc0b292, 0xdcb070, 0xe8a040, 0xe09838, 0xe89030),
      g.per(0xc4baa4, 0xe8b488, 0xe0603a, 0xd85c38, 0xd8603a),
      31,
      { lead: g.per(0.4, 0.6, 0.8, 0.8, 0.8) },
    );
    const SPINY = bassFin({
      web: g.per(0xb0a68e, 0x9c8e60, 0x8e7e52, 0x92804e, 0x7e6c44),
      ray: g.per(0x6e624a, 0x5c5030, 0x4a4026, 0x4e4428, 0x463a22),
      base: g.per(0x7a6c4c, 0x6e6236, 0x5a5430, 0x5a5230, 0x544a2a),
      edge: g.per(0xc0b8a2, 0xb49a68, 0xae8c58, 0xb08a52, 0x9c7a4a),
      spine: { until: 1, n: 15, col: g.per(0x6e6450, 0x5a4e32, 0x463c24, 0x4a3e24, 0x403420) },
      seed: 41,
    });
    const SOFT = bassFin({
      web: g.per(0xb8ae96, 0xa89a70, 0x8a7a54, 0x7c6a48, 0x6a583a),
      ray: g.per(0x857a62, 0x6c6040, 0x5a4c30, 0x52422a, 0x463622),
      base: g.per(0x7a6c4c, 0x6e6236, 0x5a5430, 0x5a5230, 0x544a2a),
      edge: g.per(0xb2a890, 0xb0a07a, 0xa4906a, 0x9a8460, 0x8a7454),
      seed: 43,
      streak: 0.8,
    });
    const PECTORAL = bassFin({
      web: g.per(0xc4baa0, 0xd8b070, 0xe8a848, 0xe8a444, 0xe09440),
      ray: g.per(0x9a8e72, 0xb08850, 0xc07a32, 0xc07632, 0xb86a2c),
      base: g.per(0xb0a080, 0xc8a050, 0xd8a038, 0xd89a34, 0xd08a30),
      edge: g.per(0xc8bea6, 0xe0bc8c, 0xe8b070, 0xe4aa6a, 0xdc9c5c),
      seed: 53,
      streak: 0.45,
    });

    // =====================================================================
    // 3. The skin
    // =====================================================================
    const C = srgb;
    const BACK = C(g.per(0x4a4226, 0x4c4628, 0x4a4c2c, 0x424026, 0x484224));
    const BACK_LIGHT = C(g.per(0x76683c, 0x8a7834, 0x7c7436, 0x726a32, 0x726430));
    const GOLD = C(g.per(0xb09a58, 0xd4a82c, 0xd8a814, 0xd8a418, 0xcc9628));
    const LOW = C(g.per(0xd4cdb6, 0xeac060, 0xeeac22, 0xeea41c, 0xe68c0c));
    const BELLY = C(g.per(0xe2e0d8, 0xe2d2aa, 0xeacf9c, 0xe8c894, 0xdeb07a));
    /** How plainly the net of scale edges shows (hardly at all on the baby). */
    const net = g.per(0.25, 0.45, 0.75, 0.8, 0.85);
    const BAR = C(g.per(0x2c291e, 0x4a4224, 0x2e2a16, 0x2c2814, 0x3e3618));
    const FLECK = C(g.per(0xe4dcc0, 0xf2e2a8, 0xf6dc80, 0xf4d878, 0xeac878));
    const RIM = C(g.per(0x5a5444, 0x5e5430, 0x6a5418, 0x684e16, 0x5c4218));
    const SHEEN = C(g.per(0xe8e6dc, 0xf0e2b0, 0xfce49a, 0xfce094, 0xf4d08a));
    const ROOT = C(g.per(0xb0a688, 0xc08a48, 0xc04a1c, 0xbc461a, 0xb8481c)); // the fleshy root of the tail
    const OC_DARK = C(0x14110c);
    const OC_RING = C(g.per(0xd8c890, 0xc8a050, 0xffd83a, 0xffd43a, 0xffcc40));
    const HEAD_TOP = C(g.per(0x5a5232, 0x605834, 0x5c5836, 0x545030, 0x4e4628));
    const CHEEK = C(g.per(0xcfc8b0, 0xdcb444, 0xe8b014, 0xf0b414, 0xe49a1a));
    const CHEEK_LOW = C(g.per(0xe0dacb, 0xe4c478, 0xeab048, 0xeaac44, 0xe0a050));
    const LIPS = C(g.per(0xcfc6b2, 0xd2c09a, 0xd8b88c, 0xd8b48a, 0xccaa84));
    const LIP_DARK = C(g.per(0x8c8470, 0x8e7c58, 0x8a7048, 0x8a6c46, 0x7e6240));
    const MEMBRANE = C(g.per(0xd8c0b0, 0xe0a888, 0xe88a5a, 0xe68658, 0xe07c50));
    const SPOT = C(g.per(0x403a28, 0x4a4428, 0x3a3820, 0x34321c, 0x38341c));
    const metalBase = g.per(0.14, 0.08, 0.06, 0.05, 0.04);
    const G = 900; // fineness of the grain

    const barStrength = (s: number, y: number, up: number, k: number): number => {
      const c = barS[k] - 0.006 * up; // the bars lean a touch: their lower ends a little further back
      const w = barW[k] * (1 + 0.5 * smudge * (fbm(s * 40 + k * 7, y * 40, 71 + k, 2) - 0.5));
      const wav = (0.012 + 0.012 * smudge) * (fbm(y * 28 + k * 3.1, s * 10, 73 + k, 3) - 0.5);
      const d = Math.abs(s - c + wav);
      const soft = 0.004 + 0.012 * smudge;
      const across = smooth(w + soft, w - soft, d);
      const lowY = barLow[k];
      const down = smooth(lowY - 0.03 - 0.02 * smudge, lowY + 0.01, y + 0.015 * (fbm(s * 30, y * 30 + k, 79, 2) - 0.5));
      return across * down;
    };

    const body = (p: BodyPoint): Skin => {
      const sc = p.scale!;
      const { lx, ly, d, aa, id } = sc;
      const s = p.s;
      const y = p.y;
      const h = mix(sc.cup, p.up, 0.55);
      // large painterly clouds, so no two parts of the flank are quite the same
      const cloud = fbm(p.x * 9, (p.y + 0.5 * p.z) * 9, 3, 3);
      const cloud2 = fbm(p.x * 26 + 5, (p.y + 0.5 * p.z) * 26, 7, 3);
      const grain = noise3(p.x * G, p.y * G, p.z * G, 3);
      const hh = h + 0.22 * (cloud - 0.5) + 0.08 * (id - 0.5);

      // Bands down the side: dark olive back, gold upper flank, orange-gold lower flank, pale belly.
      let col: C3 = mixC(LOW, GOLD, smooth(-0.5, 0.1, hh));
      col = mixC(col, BACK_LIGHT, smooth(0.38, 0.74, hh));
      col = mixC(col, BACK, smooth(0.62, 0.98, hh) * (0.75 + 0.5 * (cloud2 - 0.5)));
      col = mixC(col, BELLY, smooth(-0.7, -0.96, hh));
      // the colours deepen toward the tail and lighten behind the head
      col = mulC(col, 0.94 + 0.12 * cloud + 0.06 * smooth(0.6, 0.3, s));

      // One scale: one colour decision, brighter at its middle and in a sheen toward its free edge.
      const tone = 0.86 + 0.26 * id + 0.1 * (fbm(lx * 1.5 + id * 31, ly * 1.5 + id * 17, 33, 2) - 0.5);
      col = mulC(col, tone * (0.94 + 0.12 * grain));
      const glint = smooth(0.75, 0.15, d) * smooth(-0.6, 0.4, lx) * smooth(0.3, 0.75, cloud2 + 0.3 * id);
      col = mixC(col, SHEEN, glint * 0.22 * (1 - smooth(0.3, 0.9, hh)));

      let darkness = 0;
      // The baby's black stripe (and the medium's broken remains of it), from the gill to the tail root.
      if (stripe > 0) {
        const sy = 0.027 - 0.006 * smooth(0.3, 0.85, s) + 0.003 * (fbm(s * 30, 1, 81, 2) - 0.5);
        const sw = 0.0112 * (1 + 0.25 * (fbm(s * 45, 3, 83, 2) - 0.5));
        let st = smooth(sw + 0.003, sw - 0.002, Math.abs(y - sy)) * smooth(0.28, 0.33, s) * smooth(0.87, 0.84, s);
        if (stripe < 1) st *= smooth(0.45, 0.62, fbm(s * 22, y * 22, 85, 2)) * 1.6;
        darkness = Math.min(1, st) * Math.min(1, stripe * 1.1);
        col = mixC(col, BAR, darkness);
        // a gold band above it
        col = mixC(col, mulC(GOLD, 1.1), smooth(0.02, 0.0, Math.abs(y - sy - 0.022)) * smooth(0.3, 0.4, s) * 0.35 * stripe);
      }

      // The three dark bars, built scale by scale with ragged, smudged edges.
      if (bars > 0) {
        // mostly by the scale's own place, so the edges of a bar step from scale to scale
        const bs = mix(sc.cs, s, 0.3) + 0.006 * (id - 0.5);
        let bar = 0;
        for (let k = 0; k < 3; k++) bar = Math.max(bar, barStrength(bs, y, h, k));
        // patches inside a bar where the dark breaks up
        bar *= 1 - 0.45 * smudge * smooth(0.5, 0.75, cloud2 + 0.25 * (id - 0.5));
        // a dark smudge behind the top of the gill cover
        bar = Math.max(bar, 0.7 * smooth(0.035, 0.012, Math.hypot(s - gill - 0.012, (y - top(s) * 0.55) * 0.9)) * (0.6 + 0.4 * cloud));
        darkness = Math.min(1, bar * bars);
        col = mixC(col, mulC(BAR, 0.8 + 0.35 * id + 0.2 * cloud2), darkness);
        // the old fish: a dark wash over the back
        col = mulC(col, 1 - 0.18 * smudge * smooth(0.35, 0.9, hh) * bars);
      }

      // Pale flecks: a scale here and there with a bright spot.
      const fl = smooth(0.82, 0.9, hash(Math.floor(sc.cs * 400), Math.floor(sc.cup * 50 + 50), 91)) * smooth(0.55, 0.15, d) * flecks * smooth(0.85, 0.2, hh) * smooth(-0.85, -0.4, hh);
      col = mixC(col, FLECK, fl * 0.75);

      // The eye-spot on the tail root: a black disc in a gold ring, fading into orange round it.
      // The end of the body is the fleshy root of the tail fin: past the stalk it takes the fin's colour, with
      // rays fanning out from the stalk, so the fin seems to start on the stalk as in the pictures.
      const r = Math.hypot(s - ocS, (y - ocY) * 0.95) + 0.0015 * (noise(s * 300, y * 300, 95) - 0.5);
      const ringW = 0.36 * ocR;
      const yc = 0.5 * (top(tailBase) + bottom(tailBase));
      const fan = Math.atan2(y - yc, s - tailRoot + 0.02);
      const rayLine = 0.5 + 0.5 * Math.cos(fan * 34 + 2 * noise(fan * 9, 1, 99));
      const finZone = smooth(0.812, 0.846, s + 0.02 * smooth(0.3, 1, Math.abs(h))) * (ocellus > 0 ? smooth(ocR + ringW, ocR + ringW * 1.8, r) : 1);
      col = mixC(col, mulC(ROOT, 0.84 + 0.26 * rayLine), finZone * 0.9);
      // The eye-spot on the tail root: a black disc in a bright gold ring with a thin dark rim.
      if (ocellus > 0) {
        const soft = Math.max(0.0012, p.px);
        const ring = smooth(ocR - soft, ocR + soft, r) * smooth(ocR + ringW + soft, ocR + ringW - soft, r);
        const core = smooth(ocR + soft, ocR - soft, r);
        const outer = smooth(ocR + ringW - soft, ocR + ringW + soft, r) * smooth(ocR + ringW + 3 * soft, ocR + ringW + soft, r);
        const full = ocellus >= 1 ? 1 : 0;
        col = mixC(col, mulC(OC_RING, 0.92 + 0.2 * noise(Math.atan2(y - ocY, s - ocS) * 4, 1, 97)), ring * (full ? 1 : 0.15));
        col = mulC(col, 1 - 0.45 * outer * full);
        col = mixC(col, OC_DARK, core * (full ? 0.97 : 0.55));
      }

      // The rim: a dark line round the free edge of each scale, a thin bright line inside it, and the shadow
      // the scale lies in under the rim of the one in front. Gives the fine net the pictures show.
      const line = Math.max(0.05, 1.2 * aa);
      const rim = smooth(1 - 1.8 * line - aa, 1 - 0.3 * line, d) * smooth(-0.5, 0.2, lx);
      const bright = smooth(1 - 4.5 * line, 1 - 2.6 * line, d) * smooth(1 - 1.6 * line, 1 - 2.4 * line, d) * smooth(-0.2, 0.4, lx);
      // (how strong each rim is wanders over the body, so the net is not an even tiling)
      const rimK = net * (0.35 + 0.9 * smooth(0.25, 0.75, cloud2 + 0.35 * (id - 0.5)));
      col = mixC(col, mulC(SHEEN, 0.9), bright * 0.18 * net * (1 - 0.6 * smooth(0.6, 1, hh)));
      col = mixC(col, mulC(RIM, 0.8 + 0.4 * cloud), Math.min(1, rim * rimK * (1 - finZone) * (0.6 - 0.3 * smooth(-0.7, -1, hh))));
      col = mulC(col, 1 - 0.38 * net * sc.under);

      return {
        col,
        h: sc.h * (0.35 + 0.65 * net) * (1 - 0.3 * smooth(-0.7, -1, hh)),
        rough: 0.5 - 0.12 * glint + 0.06 * cloud,
        metal: mix(metalBase, 0.03, Math.max(smooth(0.5, 1, hh), darkness)) * (1 - 0.3 * rim),
      };
    };

    const mouthUp = spline(mouthLine);
    const coverS = spline(coverEdge);
    /**
     * Small scales on the cheek and gill cover (a peacock bass has them; drawing them also stops the head
     * looking like a smooth helmet next to the scaled body). Laid out in the side view on a staggered,
     * jittered grid of spacing `size`; each scale's rear rim lies over the one behind, as on the body.
     */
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
        if (best < 1) return { d: best, lx: bl, id: bid }; // the front-most scale that covers the point is on top
      }
      return { d: 1, lx: 1, id: 0.5 };
    };

    const head = (p: BodyPoint): Skin => {
      const { s, up: u, y } = p;
      const fine = smooth(0.0016, 0.0005, p.px); // 1 where the texture is fine enough to draw small things
      const cloud = fbm(p.x * 30, (p.y + 0.5 * p.z) * 30, 5, 3);
      const cloud2 = fbm(p.x * 70 + 9, (p.y + 0.5 * p.z) * 70, 15, 3);
      const grain = noise3(p.x * G, p.y * G, p.z * G, 3);
      const edge = coverS(u);
      const pre = preop(u);
      const onCover = smooth(pre - 0.002, pre + 0.002, s); // behind the curved bone: the gill cover
      const sc = Math.min(s, mouthEndS);
      const mu = mouthUp(sc);
      // The mouth, worked in heights y: the line between the lips, a slightly open gap (the kit's lip band,
      // painted dark), a thick rolled lip above and below it, and the upper jaw bone above the top lip,
      // widening back to a rounded end just past the corner of the mouth.
      const half = 0.5 * (top(s) - bottom(s));
      const yM = 0.5 * (top(s) + bottom(s)) + mu * half;
      const alongM = smooth(0, mouthEndS, s);
      const toCorner = smooth(mouthEndS + 0.004, mouthEndS - 0.012, s) * smooth(0.0, 0.006, s);
      const gh = mouthGap * (1 - alongM);
      const LT = lipT * mix(1, 0.6, alongM);
      const dy = y - yM;
      const tU = (dy - gh) / LT;
      const tL = (-dy - gh) / (0.9 * LT);
      const band = (x: number): number => smooth(-0.15, 0.1, x) * smooth(1.15, 0.9, x);
      const upLip = band(tU) * toCorner;
      const lowLip = band(tL) * toCorner;
      const roll = Math.max(upLip * Math.sin(Math.PI * Math.min(1, Math.max(0, tU))), lowLip * Math.sin(Math.PI * Math.min(1, Math.max(0, tL))));
      const lipCrease = Math.max(smooth(0.3, 0.0, Math.abs(tU - 1.05)), smooth(0.3, 0.0, Math.abs(tL - 1.05))) * toCorner;
      const maxEnd = mouthEndS + 0.014;
      const maxH = lipT * mix(0.5, 1.6, alongM ** 1.5);
      const tX = (dy - gh - LT) / maxH;
      const endRound = Math.max(0, tX - 0.3) ** 2 * 0.01;
      const inMaxS = smooth(maxEnd + 0.002, maxEnd - 0.004, s + endRound) * smooth(0.006, 0.016, s);
      const onMax = smooth(-0.2, 0.05, tX) * smooth(1.1, 0.9, tX) * inMaxS;
      const maxLine = smooth(0.25, 0.04, Math.abs(tX - 1)) * inMaxS + smooth(0.003, 0.0008, Math.abs(s + endRound - maxEnd + 0.002)) * smooth(1.1, 0.8, tX) * smooth(-0.3, 0.1, tX);
      // the lower jaw: pale under the mouth, fading back into the cheek and throat
      // the lower jaw: its outline runs on from the lower lip, back and down to the gill cover; pale below it
      const yCorner = 0.5 * (top(mouthEndS) + bottom(mouthEndS)) + mouthUp(mouthEndS) * 0.5 * (top(mouthEndS) - bottom(mouthEndS));
      const yJ = s < mouthEndS ? yM - gh - LT : yCorner - 0.6 * LT - 0.32 * (s - mouthEndS);
      const onJaw = smooth(yJ + 0.002, yJ - 0.008, y) * smooth(pre - 0.005, mouthEndS + 0.01, s);

      // Colour: the body's own bands carried forward, olive on top, the cheek yellow, lips and throat pale.
      const hh = u + 0.2 * (cloud - 0.5);
      let col: C3 = mixC(CHEEK_LOW, CHEEK, smooth(-0.75, -0.2, hh));
      col = mixC(col, HEAD_TOP, smooth(headTop, headTop + 0.5, hh) * (0.85 + 0.3 * (cloud2 - 0.5)));
      col = mixC(col, BACK, smooth(0.65, 1, hh) * 0.7);
      // between eye and snout, above the jaw: a duskier olive
      col = mixC(col, HEAD_TOP, smooth(eyeS - 0.01, eyeS - 0.05, s) * smooth(-0.1, 0.4, tX) * smooth(mouthEndS + 0.02, mouthEndS, s) * 0.45);
      col = mixC(col, LIPS, Math.max(onJaw * 0.45, onMax * 0.35, smooth(-0.82, -0.98, u) * 0.4));
      // the lips: pale rolls, lit along their middle, with a dark crease outside them
      col = mixC(col, mulC(LIPS, 0.78 + 0.32 * roll + 0.08 * (cloud2 - 0.5)), Math.max(upLip, lowLip) * 0.92);
      col = mulC(col, 1 - 0.35 * lipCrease);
      // the soft pinkish skin along the rear edge of the gill cover, lowest down
      col = mixC(col, MEMBRANE, smooth(edge - 0.008, edge - 0.002, s) * smooth(0.3, -0.2, u) * smooth(-1, -0.8, u) * 0.6);

      // small scales on the cheek (behind and below the eye) and on the gill cover
      const onCheek = smooth(eyeS + 0.2 * eyeR, eyeS + 1.4 * eyeR, s) * smooth(-0.75, -0.45, u) * smooth(0.55, 0.3, u) * (1 - onMax) * (1 - onJaw);
      const scaled = Math.max(onCheek, onCover * smooth(-0.9, -0.7, u) * smooth(0.95, 0.75, u)) * fine;
      let hs = 0;
      if (scaled > 0.01) {
        const hsc = headScale(s, y, onCover > 0.5 ? 0.0068 : 0.005);
        const rimW = Math.max(0.1, p.px / 0.006);
        const rimL = smooth(1 - 1.6 * rimW, 1 - 0.3 * rimW, hsc.d) * smooth(-0.5, 0.2, hsc.lx);
        col = mulC(col, 1 + scaled * (0.1 * (hsc.id - 0.5) + 0.06 * smooth(0.7, 0.1, hsc.d) * smooth(-0.6, 0.4, hsc.lx)));
        col = mixC(col, RIM, rimL * scaled * net * (0.4 + 0.4 * cloud2));
        hs = scaled * (0.00035 * smooth(-0.8, 0.9, hsc.lx) * (1 - hsc.d * hsc.d) - 0.0002 * rimL);
      }

      // dark blotches on the gill cover and behind the eye (larger fish), broken and uneven
      const blot = smooth(0.6, 0.7, fbm(p.x * 55, p.y * 55, 21, 3) + 0.1 * (cloud2 - 0.5)) * smooth(eyeS + 0.02, eyeS + 0.06, s) * smooth(-0.2, 0.2, u) * smooth(0.95, 0.7, u);
      col = mixC(col, SPOT, blot * headSpots * 0.8);
      col = mulC(col, (0.9 + 0.2 * cloud) * (0.95 + 0.1 * grain * fine));

      // Structure: the curved bone in front of the gill cover (a lit ridge behind a dark crease), the groove round
      // the upper jaw bone, the fold under the lower jaw, growth lines on the gill cover.
      const inPre = smooth(-0.95, -0.8, u) * smooth(0.85, 0.6, u);
      const dPre = s - pre;
      const crease = smooth(0.0018, 0.0005, Math.abs(dPre + 0.001)) * inPre;
      const ridge = smooth(0.005, 0.001, Math.abs(dPre - 0.0035)) * inPre;
      const jawLine = smooth(0.0028, 0.0008, Math.abs(y - yJ)) * smooth(mouthEndS - 0.02, mouthEndS + 0.004, s) * smooth(pre - 0.004, pre - 0.03, s);
      const growth = smooth(0.55, 0.9, 0.5 + 0.5 * Math.sin((edge - s) * 900 + 6 * cloud)) * onCover * smooth(edge - 0.003, edge - 0.03, s) * fine * 0.4;
      const bump = (0.5 + 0.5 * Math.sin(s * 380 + 3 * cloud2) * Math.sin(u * 20 + 2 * cloud)) * smooth(0.12, 0.25, s) * smooth(0.3, 0.9, u);
      const hump = smooth(0.6, 1, g.t);
      col = mulC(col, 1 - 0.4 * crease - 0.35 * Math.min(1, maxLine) - 0.25 * jawLine - 0.08 * growth + 0.1 * ridge - 0.06 * bump * hump);
      col = mixC(col, LIP_DARK, 0.3 * Math.min(1, maxLine));

      return {
        col,
        h:
          0.00012 * grain * fine +
          hs -
          0.0008 * crease +
          0.0006 * ridge -
          0.0006 * Math.min(1, maxLine) -
          0.0004 * jawLine +
          0.0004 * onMax +
          lipT * 0.16 * roll -
          0.0005 * lipCrease -
          0.00015 * growth +
          0.0003 * bump * hump,
        rough: 0.48 + 0.12 * Math.max(onJaw, onMax),
        metal: mix(metalBase * 0.6, 0.02, Math.max(onJaw, onMax, smooth(0.4, 1, u))),
      };
    };

    return {
      back,
      belly,
      width,
      boxTop: [[0, 2.2], [0.1, 2.3], [0.22, 2.2], [0.35, 1.95], [0.6, 1.9], [tailBase, 1.8]],
      boxBelly: [[0, 2.4], [0.15, 2.5], [0.3, 2.2], [0.6, 2.0], [tailBase, 1.8]],
      snout: { len: 0.022, round: 0.55 },
      tailBase,

      head: {
        edge: coverEdge,
        gill: { lift: 0.0022, from: -0.85, to: 0.7 },
        // (the kit's lip band is made the width of the open gap and painted dark: the inside of the mouth)
        mouth: { line: mouthLine, lip: mouthGap, lipColour: 0x4a2a22, cut: 0.0024 },
        eye: {
          at: [eyeS, upOf(eyeS, eyeY)],
          r: eyeR,
          pupil: g.per(0.5, 0.5, 0.48, 0.46, 0.46),
          iris: g.per(0xb87a20, 0xc06a18, 0xa83418, 0x9c2c16, 0x8a2614),
          ring: g.per(0xf0c060, 0xf0b040, 0xe89040, 0xe08838, 0xd87c34),
        },
        nostrils: [{ at: [0.072, upOf(0.072, eyeY + 0.008)], r: 0.0024 }],
      },

      fins: {
        median: [
          {
            name: 'dorsal-spines',
            on: 'back',
            from: spinyFrom,
            to: spinyTo,
            edge: spinyEdge,
            rake: 0.32,
            rays: 15,
            thick: 0.006,
            spines: { until: 1, n: 15, depth: 0.3 },
            paint: SPINY,
          },
          {
            name: 'dorsal-soft',
            on: 'back',
            from: spinyTo - 0.012,
            to: softEnd,
            edge: softEdge,
            rake: 0.45,
            rays: 22,
            thick: 0.006,
            paint: SOFT,
          },
          {
            name: 'anal',
            on: 'belly',
            from: analFrom,
            to: analTo,
            edge: analEdge,
            rake: 0.45,
            rays: 14,
            thick: 0.006,
            spines: { until: 0.22, n: 3, depth: 0.25 },
            paint: ANAL,
          },
        ],
        tail: {
          root: tailRoot,
          edge: tailEdge,
          rays: 18,
          thick: 0.007,
          paint: TAIL,
        },
        paired: [
          {
            name: 'pectoral',
            // high on the side right behind the gill cover: a clear rounded paddle pointing back
            base: [[gill + 0.006, upOf(gill + 0.006, -0.014)], [gill + 0.002, upOf(gill + 0.002, 0.016)]],
            dir: [1, 0.08, 0.24],
            edge: [[0, -0.013], [0.05, -0.028], [0.11, -0.032], [0.148, -0.02], [0.16, 0.0], [0.152, 0.016], [0.105, 0.026], [0.05, 0.022], [0, 0.013]],
            rays: 14,
            thick: 0.003,
            paint: PECTORAL,
          },
          {
            name: 'pelvic',
            // under the pectoral: a long triangle hanging back and down, its first ray the longest
            base: [[gill - 0.004, -0.97], [gill + 0.024, -0.92]],
            dir: [1, -0.6, 0.22],
            edge: [[0, -0.013], [0.07, -0.019], [0.122, -0.013], [0.14, -0.005], [0.124, 0.012], [0.085, 0.03], [0.04, 0.038], [0, 0.017]],
            rays: 6,
            thick: 0.003,
            paint: PELVIC,
          },
        ],
      },

      // Small scales, about 80 along the side and some 32 rows round one side.
      scales: { along: 80, rows: 32, from: gill - 0.05, to: tailBase, shrink: 0.3, pinch: -0.15, lap: [1.05, 0.85], relief: 0.018, jitter: 0.25, seed: 5 },
      skin: { head, body },
      marks: [],
    };
  },
};

// ---------------------------------------------------------------------------
// The fins: rays that are not quite even, hard spines, and painterly membranes
// ---------------------------------------------------------------------------

interface FinLook {
  web: number;
  ray: number;
  base: number;
  edge: number;
  seed: number;
  /** Hard spines over the front share `until` of the fin (n of them, at the tips of the notches the kit cuts). */
  spine?: { until: number; n: number; col: number };
  /** How streaky the membrane is along the rays. */
  streak?: number;
  /** A pale leading edge (the pelvic's first ray). */
  lead?: number;
  /** The tail's upper root is olive like the back. */
  oliveTop?: number;
}

/**
 * A fin painter for this fish (the kit's `finPaint` draws rays evenly spaced and all alike).
 * Each soft ray here sits a little off its even place, wanders gently, has its own width and splits
 * at its own length; the membrane between is clouded and streaked. Spines are thick, pale and tapered.
 */
function bassFin(o: FinLook): FinPainter {
  const web = srgb(o.web);
  const ray = srgb(o.ray);
  const base = srgb(o.base);
  const edge = srgb(o.edge);
  const spineCol = o.spine ? srgb(o.spine.col) : ray;
  const streak = o.streak ?? 0.6;
  const OLIVE = srgb(0x7a7040);
  return (p: FinPoint): Skin => {
    const { u, v } = p;
    const seed = o.seed;
    const aa = Math.max(p.du * p.rays, 0.02);
    let rayM = 0;
    let spineM = 0;
    let rid = 0;
    const sp = o.spine;
    const inSpine = sp && u < sp.until ? smooth(sp.until, sp.until - 0.03, u) : 0;
    if (sp && inSpine > 0) {
      // spines at the notch tips: spine k is at u = k * until / n
      const ph = (u / sp.until) * sp.n;
      const k = Math.round(ph);
      const dd = Math.abs(ph - k);
      const daa = Math.max(p.du * (sp.n / sp.until), 0.03);
      const w = mix(0.1, 0.03, v) * (0.8 + 0.4 * hash(k, 5, seed));
      // (a line finer than a texture dot is drawn fainter, not wider)
      spineM = smooth(w + daa, Math.max(0, w - daa * 0.5), dd) * Math.min(1, (2.2 * w) / (w + daa)) * (k > 0 && k <= sp.n ? 1 : 0);
      rid = k;
    }
    if (!sp || u >= sp.until - 0.03) {
      const cell = u * p.rays;
      const i0 = Math.floor(cell);
      for (let k = i0 - 1; k <= i0 + 1; k++) {
        if (k < 0 || k >= p.rays) continue;
        const c = k + 0.5 + 0.3 * (hash(k, 1, seed) - 0.5) + 0.1 * (noise(k * 1.7, v * 2.2, seed) - 0.5) * v;
        const split = smooth(0.35 + 0.3 * hash(k, 3, seed), 0.9, v);
        const w = Math.min(0.32, mix(0.13, 0.06, v) * (0.7 + 0.6 * hash(k, 2, seed))) * (1 - 0.3 * split);
        const dist = Math.abs(Math.abs(cell - c) - 0.15 * split);
        const m = smooth(w + aa, w * 0.3, dist) * Math.min(1, (2.4 * w) / (w + aa));
        if (m > rayM) {
          rayM = m;
          rid = k;
        }
      }
      rayM *= 1 - inSpine;
    }

    // The membrane: clouded, with streaks running out along the rays, lighter toward the edge.
    const cloud = noise((u * p.span) / 0.03 + seed, (v * p.len) / 0.03, seed + 1);
    const str = noise(u * p.rays * 3.1 + seed, v * 3, seed + 2) * 0.6 + noise(u * p.rays * 9, v * 11, seed + 3) * 0.4;
    let col: C3 = mixC(web, edge, smooth(0.5, 1, v) * 0.55);
    col = mulC(col, (0.9 + 0.2 * cloud) * (1 - 0.25 * streak + 0.5 * streak * str));
    if (o.oliveTop) col = mixC(col, OLIVE, o.oliveTop * smooth(0.75, 1, u) * smooth(0.7, 0.1, v));
    // the soft rays: their own shade each, jointed toward the tip
    const joint = smooth(0.18, 0.0, Math.abs((((v * p.len) / 0.005 + 7.3 * hash(rid, 8, seed)) % 1) - 0.5)) * smooth(0.3, 0.6, v) * smooth(0.01, 0.004, p.dv * p.len * 200);
    const rc = mulC(ray, (0.85 + 0.3 * hash(rid, 4, seed)) * (0.9 + 0.2 * str));
    col = mixC(col, rc, rayM * 0.85 * (1 - 0.35 * joint));
    // the spines: pale, with a dark line along their rear side
    col = mixC(col, mulC(spineCol, 0.88 + 0.24 * hash(rid, 6, seed)), spineM * 0.95);
    // a pale leading edge
    if (o.lead) col = mixC(col, mulC(spineCol === ray ? edge : spineCol, 1.15), o.lead * smooth(0.06, 0.0, u) * smooth(0.0, 0.2, v));
    // the fleshy base, faintly mottled like small scales
    const flesh = smooth(0.14, 0.03, v);
    const mott = noise((u * p.span) / 0.006, (v * p.len) / 0.005, seed + 7);
    col = mixC(col, mulC(base, 0.86 + 0.28 * mott), flesh);
    // a thin, slightly ragged edge
    const rag = 0.975 - 0.04 * noise(u * p.rays * 1.7, 0.5, seed + 9);
    col = mixC(col, mulC(edge, 1.08), smooth(rag - 0.06, rag, v) * 0.5);

    const h = 0.0006 * rayM * (1 - 0.4 * v) + 0.0012 * spineM * (1 - 0.5 * v) - 0.0002 * (1 - Math.max(rayM, spineM)) * (1 - flesh) + 0.0004 * mott * flesh;
    return { col, h, rough: 0.68 + 0.12 * flesh - 0.1 * spineM, metal: 0.0 };
  };
}
