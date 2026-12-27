/**
 * Boulderback Grouper (real model: the Atlantic goliath grouper, Epinephelus itajara).
 * Modelled from the owner's pictures in `reference/grouper/` (one per class, head to the left).
 *
 * What the pictures show growing with age:
 *   Baby          slimmer, tawny yellow-brown, five strong dark bars, a big eye, spots large for its size.
 *   Medium        barrel-bodied, olive, the bars still clear but breaking into blotches low on the side.
 *   Large         the bars fading to soft smudges, more olive; a broad flat head.
 *   Massive       a barrel of a body, the bars almost gone, olive grey above, a huge head and lips.
 *   Supermassive  the bars back as dark ragged blotches, greyer, healed scars on the head, a pale patch of
 *                 healed skin on the side and a notch out of the tail.
 * All: a huge broad head, a wide mouth with thick lips (shown open) and the lower jaw jutting, a big rounded
 * upper jaw bone behind the corner of the mouth, folds of skin under the jaw, a small eye, small rough scales,
 * dense small dark spots on the head and fins, fleshy rounded fins, a low spiny dorsal running into a tall
 * rounded soft dorsal, and a round tail.
 *
 * Laid out like `bass.ts`: classes, what changes with size, the solid, the skin. Places are written as
 * (s, y) measured on the pictures (y = 0 at the front of the lower lip) and turned into the kit's (s, up).
 */
import { cells3, fbm, hash, lut, mix, mixC, mulC, noise, noise3, smooth, spline, srgb, type C3, type Pts } from '../paintkit';
import { regrown, scar, type BodyPoint, type FinPainter, type FinPoint, type Skin, type SpeciesDef } from '../form';
import { finPaint, type FinLook } from '../skin';

export const GROUPER: SpeciesDef = {
  name: 'Boulderback Grouper',
  // Lengths, snout to tail tip, for a goliath grouper at each class's smallest weight (8, 25, 120, 350 and
  // 600 lb), from the usual length-weight rule for the species (weight in grams = 0.0128 x length in cm
  // to the power 3.05): 61, 89, 149, 211 and 253 cm. Rounded, and a little shorter for the two giants,
  // whose pictures are deeper and fatter than the average fish the rule describes.
  classes: [
    { id: 'baby', name: 'Baby', length: 0.6 },
    { id: 'medium', name: 'Medium', length: 0.88 },
    { id: 'large', name: 'Large', length: 1.45 },
    { id: 'massive', name: 'Massive', length: 2.0 },
    { id: 'supermassive', name: 'Supermassive', length: 2.4 },
  ],

  form: (g) => {
    // =====================================================================
    // 1. What changes with size (measured on the five pictures)
    // =====================================================================
    // The outline: height of the back and of the belly above the front of the lower lip, at fixed places.
    // Under the fins the line is read where the body meets the fin.
    const S = [0, 0.012, 0.03, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.7, 0.76, 0.8];
    const BACK_Y = [
      0, // (set below from the mouth)
      g.per(0.043, 0.057, 0.063, 0.068, 0.071),
      g.per(0.054, 0.069, 0.075, 0.079, 0.081),
      g.per(0.066, 0.084, 0.091, 0.095, 0.096),
      g.per(0.092, 0.11, 0.117, 0.122, 0.12),
      g.per(0.117, 0.136, 0.142, 0.149, 0.144),
      g.per(0.137, 0.161, 0.168, 0.173, 0.167),
      g.per(0.15, 0.178, 0.188, 0.195, 0.186),
      g.per(0.156, 0.192, 0.2, 0.208, 0.202),
      g.per(0.158, 0.2, 0.21, 0.217, 0.215),
      g.per(0.152, 0.198, 0.205, 0.213, 0.214),
      g.per(0.135, 0.182, 0.186, 0.195, 0.198),
      g.per(0.11, 0.152, 0.156, 0.163, 0.165),
      g.per(0.092, 0.128, 0.132, 0.138, 0.138),
      g.per(0.084, 0.116, 0.119, 0.124, 0.124),
    ];
    const BELLY_Y = [
      g.per(-0.002, -0.004, -0.002, -0.001, -0.003),
      g.per(-0.026, -0.028, -0.029, -0.031, -0.032),
      g.per(-0.035, -0.036, -0.038, -0.04, -0.04),
      g.per(-0.043, -0.043, -0.045, -0.049, -0.047),
      g.per(-0.061, -0.063, -0.066, -0.07, -0.066),
      g.per(-0.074, -0.077, -0.08, -0.084, -0.078),
      g.per(-0.084, -0.089, -0.096, -0.097, -0.092),
      g.per(-0.088, -0.095, -0.104, -0.104, -0.098),
      g.per(-0.09, -0.097, -0.108, -0.11, -0.103),
      g.per(-0.092, -0.1, -0.11, -0.118, -0.107),
      g.per(-0.084, -0.093, -0.107, -0.119, -0.106),
      g.per(-0.068, -0.075, -0.083, -0.09, -0.082),
      g.per(-0.045, -0.05, -0.055, -0.056, -0.05),
      g.per(-0.03, -0.026, -0.03, -0.03, -0.026),
      g.per(-0.022, -0.002, -0.004, -0.001, 0.003),
    ];
    /** The stalk flares into the fleshy root of the tail; the tail's rays start a little in front. */
    const tailBase = 0.835;
    const tailRoot = 0.815;
    /** Where the gill cover ends (the tip of its upper flap). */
    const gill = g.per(0.288, 0.33, 0.345, 0.36, 0.356);
    /** The head scales with the gill cover; the pictures' heads differ mostly in length. */
    const hk = gill / 0.36;
    /** The eye: where (s, y) and its radius. The baby's is big for its size. */
    const eyeS = g.per(0.105, 0.12, 0.125, 0.13, 0.134);
    const eyeY = g.per(0.06, 0.084, 0.09, 0.098, 0.1);
    const eyeR = g.per(0.0148, 0.0136, 0.013, 0.0126, 0.0122);
    /** The mouth: the line where the lips meet (its height and its corner) and the rear end of the upper jaw bone. */
    const mouthY = g.per(0.014, 0.022, 0.025, 0.028, 0.03);
    const corner = g.per(0.072, 0.086, 0.093, 0.098, 0.102);
    const maxEnd = g.per(0.132, 0.158, 0.168, 0.175, 0.18);
    /** Thickness of each lip at the front. */
    const lipT = g.per(0.018, 0.024, 0.027, 0.03, 0.033);
    /** How far the jaw drops (degrees): the pictures all show the mouth a little open. */
    const gape = g.per(18, 20, 21, 22, 22);
    /** The fins along the ridges. */
    const spinyFrom = g.per(0.29, 0.3, 0.292, 0.29, 0.3);
    const spinyTo = g.per(0.5, 0.5, 0.495, 0.495, 0.5);
    const spinyH = g.per(0.044, 0.04, 0.038, 0.036, 0.036);
    const softH = g.per(0.1, 0.085, 0.09, 0.095, 0.086);
    const softEnd = g.per(0.785, 0.79, 0.79, 0.792, 0.795);
    const analFrom = g.per(0.57, 0.6, 0.61, 0.617, 0.62);
    const analH = g.per(0.088, 0.085, 0.087, 0.088, 0.086);
    const pecS = g.per(0.272, 0.318, 0.328, 0.336, 0.338);
    const pecL = g.per(0.17, 0.17, 0.17, 0.17, 0.163);
    const pelS = g.per(0.235, 0.275, 0.282, 0.29, 0.29);
    const tailH = g.per(0.128, 0.13, 0.132, 0.134, 0.134);
    /** How much wider than the average fish (the old ones are barrels). */
    const fat = g.per(0.92, 0.98, 1, 1.04, 1.07);

    // The pattern, class by class.
    /** The dark bars: their middles along the body, their strength, and how ragged and broken they are. */
    const barS = g.per(
      [0.402, 0.505, 0.595, 0.684, 0.765],
      [0.372, 0.448, 0.515, 0.595, 0.658, 0.712, 0.79],
      [0.375, 0.46, 0.55, 0.64, 0.705, 0.76],
      [0.37, 0.45, 0.52, 0.62, 0.69, 0.75, 0.8],
      [0.355, 0.415, 0.495, 0.535, 0.618, 0.725, 0.805],
    );
    const barW = g.per(0.024, 0.02, 0.026, 0.026, 0.02);
    const bars = g.per(1, 0.92, 0.6, 0.5, 0.9);
    const ragged = g.per(0.2, 0.45, 0.75, 0.8, 0.6);
    /** The dark saddle on the nape, and the dark smudge across the cheek, of the young. */
    const nape = g.per(0.6, 0.45, 0.25, 0.2, 0.35);
    /** The spots: their spacing (body lengths) and size as a share of it. The young have fewer, larger ones. */
    const spotCell = g.per(0.018, 0.016, 0.015, 0.0145, 0.0145);
    const spotR = g.per(0.25, 0.23, 0.22, 0.22, 0.22);

    // =====================================================================
    // 2. The solid
    // =====================================================================
    // The pictures show the mouth open. The model is built shut and the kit swings the lower jaw down by
    // `gape` about the corner of the mouth, so the chin is lifted back to where it was before the jaw dropped.
    const lift = (s: number): number => Math.max(0, corner - s) * Math.sin((gape * Math.PI) / 180) * 0.95;
    BACK_Y[0] = mouthY + 0.024 * hk;
    BELLY_Y[0] = mouthY - 0.016 * hk - lift(0);
    const back: Pts = S.map((s, i) => [s, BACK_Y[i]] as [number, number]);
    const belly: Pts = S.map((s, i) => [s, BELLY_Y[i] + lift(s)] as [number, number]);
    back.push([tailBase, BACK_Y[14] + 0.007]);
    belly.push([tailBase, BELLY_Y[14] - 0.006]);
    const top = spline(back);
    const bottom = spline(belly);
    /** Turns a height y at s into the kit's `up` (-1 belly line .. +1 back line). */
    const upOf = (s: number, y: number): number => {
      const t = top(s);
      const b = bottom(s);
      return (2 * y - t - b) / (t - b);
    };
    // From above (from the real fish): half the width as a share of the depth. A huge broad flat head,
    // a thick round trunk, a stout stalk.
    const WIDE: Pts = [[0, 0.95], [0.012, 0.76], [0.03, 0.6], [0.06, 0.52], [0.1, 0.48], [0.15, 0.45], [0.25, 0.41], [0.35, 0.37], [0.45, 0.34], [0.55, 0.32], [0.65, 0.29], [0.75, 0.25], [0.8, 0.21], [tailBase, 0.18]];
    const width: Pts = WIDE.map(([s, k]) => [s, k * (s < 0.2 ? 1 : fat) * (top(s) - bottom(s))]);
    const halfW = spline(width);
    /** Distance round the side from the belly line to the back line (for patterns that must not stretch). */
    const around = lut((s) => {
      const a = 0.5 * (top(s) - bottom(s));
      const b = halfW(s);
      return Math.PI * Math.sqrt(0.5 * (a * a + b * b));
    }, 256);

    /** The mouth line: where the lips meet, from the front of the snout back to the corner. */
    const mouthLine: Pts = [
      [0.002, upOf(0.002, mouthY + 0.004 * hk)],
      [0.03, upOf(0.03, mouthY + 0.004)],
      [0.06, upOf(0.06, mouthY + 0.001)],
      [corner, upOf(corner, mouthY - 0.003)],
    ];
    /** The rear edge of the gill cover, throat (up -1) to nape (up +1); the flap's tip is a little above the middle. */
    const coverEdge: Pts = [
      [-1, gill - 0.1 * hk],
      [-0.7, gill - 0.068 * hk],
      [-0.35, gill - 0.038 * hk],
      [0, gill - 0.012 * hk],
      [0.25, gill],
      [0.5, gill - 0.022 * hk],
      [0.75, gill - 0.052 * hk],
      [1, gill - 0.088 * hk],
    ];
    /** The front edge of the gill cover (the curved bone behind the cheek), its s at a given up. */
    const preEdge = spline([
      [-1, gill - 0.2 * hk],
      [-0.65, gill - 0.16 * hk],
      [-0.5, gill - 0.12 * hk],
      [-0.33, gill - 0.092 * hk],
      [-0.06, gill - 0.09 * hk],
      [0.36, gill - 0.11 * hk],
      [0.83, gill - 0.16 * hk],
      [1, gill - 0.18 * hk],
    ]);

    // ---- fins ----
    // Heights are written above the back or below the belly at the place of each point.
    const spinyEdge: Pts = [
      [spinyFrom, 0],
      [spinyFrom + 0.012, 0.5 * spinyH],
      [spinyFrom + 0.035, 0.85 * spinyH],
      [spinyFrom + 0.07, spinyH],
      [spinyFrom + 0.12, 0.96 * spinyH],
      [spinyTo - 0.03, 0.9 * spinyH],
      [spinyTo, 0.95 * spinyH],
      [spinyTo + 0.006, 0],
    ];
    const softEdge: Pts = [
      [spinyTo - 0.01, 0],
      [spinyTo, 0.38 * softH],
      [spinyTo + 0.04, 0.6 * softH],
      [spinyTo + 0.09, 0.85 * softH],
      [spinyTo + 0.145, softH],
      [spinyTo + 0.2, 0.97 * softH],
      [softEnd - 0.03, 0.82 * softH],
      [softEnd - 0.005, 0.6 * softH],
      [softEnd + 0.014, 0.36 * softH],
      [softEnd + 0.016, 0.15 * softH],
      [softEnd, 0],
    ];
    const analTo = analFrom + 0.15;
    const analEdge: Pts = [
      [analFrom, 0],
      [analFrom + 0.01, 0.38 * analH],
      [analFrom + 0.035, 0.72 * analH],
      [analFrom + 0.075, 0.95 * analH],
      [analFrom + 0.115, analH],
      [analTo + 0.005, 0.95 * analH],
      [analTo + 0.03, 0.75 * analH],
      [analTo + 0.048, 0.48 * analH],
      [analTo + 0.05, 0.22 * analH],
      [analTo + 0.035, 0.06 * analH],
      [analTo + 0.015, 0],
    ];
    const halfStalk = 0.5 * (top(tailRoot) - bottom(tailRoot));
    const tailMid = 0.5 * (top(tailRoot) + bottom(tailRoot));
    /** A round fan. The Supermassive has a notch bitten out of its upper rear edge. */
    const notch = g.index === 4;
    const T = (s: number, k: number): [number, number] => [s, k * tailH];
    const tailEdge: Pts = [
      [tailRoot, -halfStalk],
      T(0.85, -0.71),
      T(0.9, -0.95),
      T(0.94, -1),
      T(0.968, -0.9),
      T(0.988, -0.6),
      T(0.998, -0.2),
      T(1.0, 0.08),
      ...(notch
        ? [T(0.994, 0.34), T(0.966, 0.44), T(0.948, 0.56), T(0.958, 0.68), T(0.972, 0.76), T(0.962, 0.9)]
        : [T(0.994, 0.42), T(0.982, 0.7), T(0.965, 0.9)]),
      T(0.94, 0.99),
      T(0.9, 0.94),
      T(0.85, 0.7),
      [tailRoot, halfStalk],
    ];

    // =====================================================================
    // 3. The skin
    // =====================================================================
    const C = srgb;
    // Body colours: golden olive-brown, greyer on the back, a little paler and warmer low down.
    const BACK = C(g.per(0x8a6828, 0x725a2c, 0x66562e, 0x665634, 0x625638));
    const FLANK = C(g.per(0xa47a22, 0x906c26, 0x886a28, 0x8a6a2c, 0x7c6230));
    const LOW = C(g.per(0xae8630, 0x9a7834, 0x967634, 0x947436, 0x886c3a));
    const BELLY = C(g.per(0xb49040, 0xa48444, 0x9e8046, 0x9a7c48, 0x907a4c));
    const GREY = C(g.per(0x8a7650, 0x7a6c50, 0x726a52, 0x746a54, 0x706a58)); // the cooler patches
    const YELLOW = C(g.per(0xc0921e, 0xac8424, 0xa28228, 0xa08030, 0x947632)); // the warmer ones
    const BAR = C(g.per(0x2e2414, 0x30271a, 0x3a3020, 0x3c3224, 0x30281c));
    const SPOT = C(g.per(0x261d12, 0x221a12, 0x221b13, 0x221b14, 0x201a13));
    const LIP = C(g.per(0xa68444, 0x9c7e46, 0x947a46, 0x967a48, 0x8a7448));
    const THROAT = C(g.per(0xa08040, 0x907444, 0x8a7244, 0x866e46, 0x7e6a46));
    const PINK = C(0xc09a8a); // where the lips turn in toward the mouth
    const PALE = C(0xc8b07c); // the rims of the scales where they catch the light
    /** How thick the lips are, beyond the head's size (the old fish have the heaviest). */
    const lipK = g.per(0.85, 0.92, 0.96, 1, 1.08);
    const G = 1100; // fineness of the grain

    /** Dark spots on a jittered grid: some cells empty, sizes and darkness varied, edges a little ragged. */
    const spotField = (x: number, y: number, cell: number, rk: number, fill: number, seed: number, aa: number): number => {
      const fx = x / cell;
      const fy = y / cell;
      const i0 = Math.floor(fx);
      const j0 = Math.floor(fy);
      let m = 0;
      for (let j = j0 - 1; j <= j0 + 1; j++) {
        for (let i = i0 - 1; i <= i0 + 1; i++) {
          if (hash(i, j, seed) > fill) continue;
          const cx = i + 0.15 + 0.7 * hash(i, j, seed + 1);
          const cy = j + 0.15 + 0.7 * hash(i, j, seed + 2);
          const sz = hash(i, j, seed + 3);
          const r = rk * (0.55 + 0.9 * sz * sz);
          const ang = 6.283 * hash(i, j, seed + 4);
          const dx = fx - cx;
          const dy = fy - cy;
          const a = (dx * Math.cos(ang) + dy * Math.sin(ang)) * 0.85;
          const b = (dy * Math.cos(ang) - dx * Math.sin(ang)) * 1.12;
          const d = Math.hypot(a, b) * (1 + 0.28 * (noise(fx * 6, fy * 6, seed + 5) - 0.5));
          const soft = Math.max(0.05, aa / cell);
          const v = smooth(r + soft, r - soft, d) * (0.55 + 0.45 * hash(i, j, seed + 6));
          if (v > m) m = v;
        }
      }
      return m;
    };

    /**
     * Dark spots laid out in space rather than on the skin, for the head, whose skin turns every way: each
     * spot is a small ball and the skin shows where it cuts through it, so they never stretch, and how deep
     * the cut is varies their size naturally.
     */
    const spots3 = (p: BodyPoint, cell: number, fill: number, seed: number): number => {
      const [d, id] = cells3(p.x / cell, p.y / cell, p.z / cell, seed);
      if (id > fill) return 0;
      const k = (id / fill) * 7.31;
      const r = (0.3 + 0.16 * (k - Math.floor(k))) * (1 + 0.3 * (noise3(p.x / cell * 4, p.y / cell * 4, p.z / cell * 4, seed + 1) - 0.5));
      const soft = Math.max(0.06, p.px / cell);
      return smooth(r + soft, r - soft, d) * (0.6 + 0.4 * hash(Math.floor(id * 1e6), 1, seed));
    };

    /** The bars at (s, height on the side), 0..1, ragged and broken into blotches. */
    const barField = (s: number, h: number, v: number): number => {
      if (bars <= 0) return 0;
      let m = 0;
      const wob = 0.018 * ragged * (fbm(v * 22, s * 9, 71, 3) - 0.5) + 0.006 * (fbm(v * 70, s * 40, 72, 2) - 0.5);
      for (let k = 0; k < barS.length; k++) {
        const c = barS[k] + 0.012 * h + wob + 0.008 * (hash(k, 3, 73) - 0.5) * h;
        const w = barW * (0.8 + 0.4 * hash(k, 1, 74)) * (1 + 0.6 * ragged * (fbm(v * 30 + k * 7, s * 30, 75, 2) - 0.5));
        const soft = 0.006 + 0.01 * ragged;
        let b = smooth(w + soft, w - soft, Math.abs(s - c));
        // the bars fade toward the belly; on older fish they break into blotches low on the side
        b *= smooth(-0.85, -0.35, h + 0.2 * (hash(k, 2, 76) - 0.5));
        b *= 1 - ragged * 0.75 * smooth(0.45, 0.68, fbm(s * 38 + k, v * 38, 77, 3) + 0.15 * smooth(0.4, -0.5, h));
        m = Math.max(m, b);
      }
      return m * bars;
    };

    /** The skin colour before the spots: shared by the head and the body so they meet without a seam. */
    const ground = (p: BodyPoint, v: number, hh: number): C3 => {
      const cloud = fbm(p.x * 6, v * 6, 3, 3);
      const cloud2 = fbm(p.x * 18 + 5, v * 18, 7, 3);
      const warm = fbm(p.x * 4 + 11, v * 4, 9, 2);
      let col: C3 = mixC(LOW, FLANK, smooth(-0.75, -0.1, hh));
      col = mixC(col, BACK, smooth(0.15, 0.85, hh));
      col = mixC(col, BELLY, smooth(-0.72, -0.98, hh) * 0.8);
      col = mixC(col, GREY, smooth(0.45, 0.72, cloud) * 0.45);
      col = mixC(col, YELLOW, smooth(0.5, 0.78, warm) * 0.35 * smooth(0.9, -0.3, hh));
      return mulC(col, 0.86 + 0.28 * cloud2);
    };

    /** One small scale: its own tone, a pale rim where its free edge catches the light, a dark seam, and the
     *  shadow it lies in under the scale in front. `lx` runs from its covered front (-1) to its free rim (+1). */
    const scaleLook = (col: C3, d: number, lx: number, id: number, under: number, aa: number, k: number): C3 => {
      const line = Math.max(0.07, 1.3 * aa);
      // (each scale a little different: its tone, how much light its rim catches, a mottle across it)
      const mott = noise(lx * 2.2 + id * 41, d * 2.2 + id * 13, 17);
      let c = mulC(col, 1 + k * (0.26 * id - 0.13 + 0.14 * (mott - 0.5)));
      const catchL = smooth(0.25, 0.85, hash(Math.floor(id * 977), 3, 19));
      const rimB = smooth(0.62 - line, 0.86, d) * smooth(1.0, 0.92 - 0.5 * line, d) * smooth(-0.3, 0.6, lx);
      c = mixC(c, mulC(PALE, 0.8 + 0.35 * id), rimB * (0.03 + 0.26 * catchL * catchL * catchL) * k);
      const seam = smooth(0.9 - line, 1.0, d) * smooth(-0.8, 0.2, lx);
      return mulC(c, 1 - k * (0.2 * seam + 0.2 * under));
    };

    const body = (p: BodyPoint): Skin => {
      const sc = p.scale!;
      const s = p.s;
      const v = p.q * around(s);
      const h = mix(sc.cup, p.up, 0.6);
      const hh = h + 0.18 * (fbm(p.x * 9, v * 9, 13, 2) - 0.5);
      const grain = noise3(p.x * G, p.y * G, p.z * G, 3);
      let col = ground(p, v, hh);

      // the bars, decided mostly scale by scale so their edges step along the scales
      const bar = barField(mix(sc.cs, s, 0.4), h, v);
      // a dark saddle over the nape, behind the head
      const sad = nape * smooth(0.035, 0.012, Math.abs(s - gill)) * smooth(0.1, 0.6, h) * (0.6 + 0.4 * fbm(v * 30, s * 30, 79, 2));
      const dark = Math.min(1, Math.max(bar, sad));
      col = mixC(col, mulC(BAR, 0.85 + 0.3 * fbm(p.x * 40, v * 40, 81, 2)), dark * 0.92);

      col = scaleLook(col, sc.d, sc.lx, sc.id, sc.under, sc.aa, 1 - 0.4 * dark);
      col = mulC(col, 0.94 + 0.12 * grain);

      // the spots: dense above, thinning out low on the side, few on the belly
      const dens = mix(0.3, 0.9, smooth(-0.85, 0.1, h)) * (1 - 0.3 * smooth(0.72, 0.82, s));
      const sp = spotField(p.x, v, spotCell, spotR, dens, 101, p.px);
      const sp2 = spotField(p.x, v, spotCell * 0.62, spotR * 0.7, dens * 0.45, 131, p.px) * smooth(-0.5, 0.3, h);
      col = mixC(col, mulC(SPOT, 0.9 + 0.3 * grain), Math.max(sp, 0.75 * sp2) * 0.95);

      // the fleshy root of the tail darkens toward the fin
      col = mulC(col, 1 - 0.05 * smooth(0.8, 0.84, s));

      return {
        col,
        h: sc.h + 0.00004 * grain,
        rough: 0.7 - 0.12 * smooth(0.6, 0.85, sc.d) * smooth(-0.3, 0.4, sc.lx),
        metal: 0.05 * (1 - dark),
      };
    };

    const mouthUp = spline(mouthLine);
    const coverS = spline(coverEdge);

    /** Small scales sunk in the skin of the head, on a staggered jittered grid; d = 0 middle .. 1 rim. */
    const headScale = (x: number, y: number, size: number): { d: number; lx: number; id: number } => {
      const i0 = Math.floor(x / size);
      let best = 9;
      let bl = 0;
      let bid = 0;
      for (let i = i0 - 1; i <= i0 + 1; i++) {
        const off = (i & 1) * 0.5;
        const j0 = Math.floor(y / size - off);
        for (let j = j0 - 1; j <= j0 + 1; j++) {
          const id = hash(i, j, 61);
          const cs = (i + 0.5 + 0.3 * (hash(i, j, 62) - 0.5)) * size;
          const cy = (j + 0.5 + off + 0.3 * (id - 0.5)) * size;
          const dx = (x - cs) / (1.05 * size);
          const dy = (y - cy) / (0.78 * size);
          const r = Math.hypot(dx, dy);
          if (r < best) {
            best = r;
            bl = -dx; // (x grows toward the head; a scale's free rim is at its rear)
            bid = id;
          }
        }
      }
      return { d: Math.min(1, best), lx: bl, id: bid };
    };

    /** A fleshy roll lying along a line: 0 off it, 1 along its middle; `t` is the signed share of its half-width. */
    const tube = (t: number): number => (Math.abs(t) < 1 ? Math.pow(1 - t * t, 0.6) : 0);

    const head = (p: BodyPoint): Skin => {
      const { s, up: u, y } = p;
      const v = p.q * around(s);
      // (the texture is coarse along the fish at the very tip of the blunt snout: keep the small detail off it)
      const tip = smooth(0.011, 0.003, s);
      const fine = smooth(0.0028, 0.0012, p.px) * (1 - tip);
      const cloud = fbm(p.x * 30, v * 30, 5, 3);
      const grain = noise3(p.x * G, p.y * G, p.z * G, 3);

      // ---- where things are ----
      const edge = coverS(u);
      const pre = preEdge(u);
      const onCover = smooth(pre - 0.003, pre + 0.003, s);
      // the mouth line as a height
      const sm = Math.min(s, corner);
      const yM = 0.5 * (top(sm) + bottom(sm)) + mouthUp(sm) * 0.5 * (top(sm) - bottom(sm));
      const yC = yM; // (at the corner, for s past it)
      // The upper lip and the jaw bone behind it are one long thick roll: from the snout back along the
      // mouth, then on past the corner and down to a rounded end. The lower lip is a second roll under it.
      const along = smooth(0, corner, s);
      const past = smooth(corner, maxEnd, s);
      const wU = hk * (0.02 + 0.004 * along + 0.006 * Math.sin(Math.PI * Math.min(1, past * 1.3))) * lipK;
      const yU = s <= corner ? yM + wU * 0.95 : mix(yC + wU * 0.95, mouthY - 0.018 * hk, Math.pow(past, 1.3));
      const endU = Math.max(0, s - (maxEnd - wU)) / wU;
      const tU = Math.hypot((y - yU) / wU, endU);
      const upRoll = tube(tU) * smooth(0.0, 0.01, s + 0.01);
      const wL = hk * mix(0.019, 0.013, along) * lipK;
      const yL = yM - wL * 0.95;
      const endL = Math.max(0, s - (corner + 0.006 * hk)) / wL;
      const tL = Math.hypot((y - yL) / wL, endL);
      // (where the two meet, the upper roll lies over the lower)
      const lowRoll = tube(tL) * (1 - smooth(0.6, 0.95, upRoll + 0.2 * smooth(1.1, 0.9, tU)));
      const lip = Math.max(upRoll, lowRoll);
      // the groove round each roll
      const grooveU = smooth(0.32, 0, Math.abs(tU - 1.08)) * (1 - lowRoll) * smooth(0.0, 0.015, s);
      const grooveL = smooth(0.32, 0, Math.abs(tL - 1.08)) * (1 - upRoll) * (y < yL ? 1 : 0.4);
      // the inner edge of each lip turns pink toward the mouth
      const pinkU = smooth(-0.55, -0.95, (y - yU) / wU) * upRoll * smooth(corner + 0.004, corner - 0.01, s) * smooth(0.004, 0.014, s);
      const pinkL = smooth(0.55, 0.95, (y - yL) / wL) * lowRoll * smooth(0.004, 0.014, s);
      const inner = Math.max(pinkU, pinkL);

      // the edge of the lower jaw: under the lower lip, then back below the jaw bone and down to the throat
      const yJ = s < corner ? yL - wL : mix(yL - wL, bottom(s) + 0.45 * (yC - bottom(s)), smooth(corner, pre, s));
      const underJaw = smooth(yJ + 0.004, yJ - 0.006, y);
      // three long folds of skin under the jaw, running back and parting toward the gill cover
      const tf = (y - bottom(s)) / Math.max(0.01, yJ - bottom(s));
      const foldZone = underJaw * smooth(0.04, 0.1, s) * smooth(edge + 0.005, edge - 0.03, s);
      let folds = 0;
      let foldLit = 0;
      for (let k = 0; k < 3; k++) {
        const c = 0.3 + 0.24 * k + 0.05 * (fbm(s * 30 + k * 5, 1, 83 + k, 2) - 0.5);
        const fwid = 0.09 * (0.8 + 0.4 * smooth(0.08, 0.25, s));
        const dd = tf - c;
        folds = Math.max(folds, smooth(fwid, 0, Math.abs(dd)) * smooth(0.05 + 0.04 * k, 0.14 + 0.05 * k, s));
        foldLit = Math.max(foldLit, smooth(2.5 * fwid, fwid, dd) * smooth(fwid, 1.5 * fwid, dd) * smooth(0.05 + 0.04 * k, 0.14 + 0.05 * k, s));
      }
      folds *= foldZone;
      foldLit *= foldZone;

      // the curved bone in front of the gill cover: a soft groove with a rounded ridge behind it
      const inPre = smooth(-0.97, -0.75, u) * smooth(0.95, 0.75, u);
      const dPre = s - pre;
      const preGroove = smooth(0.007 * hk, 0, Math.abs(dPre + 0.001)) * inPre;
      const preRidge = smooth(0.012 * hk, 0.002, Math.abs(dPre - 0.006 * hk)) * inPre;
      // the gill cover's own rounded bulge
      const coverBulge = onCover * smooth(edge + 0.002, edge - 0.035, s) * smooth(-0.95, -0.4, u) * smooth(0.95, 0.5, u);
      // the soft ring of flesh round the eye
      const eyeD = Math.hypot((s - eyeS) / (2.4 * eyeR), (y - eyeY) / (2.1 * eyeR));
      const brow = smooth(1.6, 0.9, eyeD) * smooth(0.6, 1.0, eyeD);

      // ---- colour ----
      const hh = u + 0.15 * (cloud - 0.5);
      let col = ground(p, v, hh);
      col = mixC(col, THROAT, underJaw * 0.5 * smooth(-0.2, -0.8, u));
      col = mixC(col, LIP, lip * 0.5);
      // the dark bars and smudges of the young carry onto the head: one down through the eye and one across the cheek
      if (nape > 0) {
        const cheekBar = smooth(0.03 * hk, 0.012, Math.abs(s - (eyeS + 0.07 * hk) - 0.02 * (u - 0.3))) * smooth(-0.6, -0.1, u) * smooth(0.9, 0.5, u);
        const eyeBar = smooth(0.022 * hk, 0.008, Math.abs(s - eyeS + 0.015 * (u - 0.3))) * smooth(-0.2, 0.3, u);
        const nb = Math.max(cheekBar * 0.7, eyeBar * 0.5) * (0.5 + 0.5 * fbm(s * 50, u * 8, 85, 2));
        col = mixC(col, BAR, Math.min(1, nb * nape * (1 - lip)));
      }

      // small sunk scales all over the head, the lips included; smaller toward the snout
      let hs = 0;
      if (fine > 0.01) {
        const size = mix(0.0042, 0.0075, smooth(0.02, 0.3, s)) * (onCover > 0.5 ? 1.1 : 1);
        // (where the snout and chin face forward the scales are laid out on the front face, so they keep their shape)
        const fw = smooth(0.034, 0.012, s);
        const one = (hsc: { d: number; lx: number; id: number }): [C3, number] => {
          const under = smooth(-0.35, -0.95, hsc.lx) * smooth(0.6, 0.95, hsc.d);
          return [
            scaleLook(col, hsc.d, hsc.lx, hsc.id, under, p.px / size, 0.7 * (1 - 0.7 * inner)),
            (1 - inner) * 0.00016 * (smooth(-0.9, 0.6, hsc.lx) * (1 - hsc.d * hsc.d) - 0.6 * under),
          ];
        };
        let [sc, sh] = fw < 1 ? one(headScale(p.x, v, size)) : [col, 0];
        if (fw > 0) {
          const [fc, fh] = one(headScale(p.z + 3, p.y, size));
          sc = mixC(sc, fc, fw);
          sh = mix(sh, fh, fw);
        }
        col = mixC(col, sc, fine);
        hs = fine * sh;
      }

      // the spots: dense over the whole head, smaller on the lips
      const dens = mix(0.88, 0.62, Math.max(lip, underJaw * 0.6));
      const sp = spots3(p, spotCell * mix(0.52, 0.44, lip), dens, 141);
      col = mixC(col, mulC(SPOT, 0.9 + 0.3 * grain), sp * 0.88 * (1 - inner) * (1 - 0.8 * tip));
      col = mixC(col, PINK, inner * 0.8);

      // ---- shape: light and shadow from the relief, a little darker in the deepest folds ----
      const crease = Math.max(grooveU, grooveL * 0.9, preGroove * 0.6, folds * 0.9);
      col = mulC(col, (0.93 + 0.14 * cloud) * (0.96 + 0.08 * grain * fine));
      col = mulC(col, 1 - 0.42 * crease + 0.05 * foldLit + 0.04 * preRidge + 0.08 * lip * smooth(-0.2, 0.6, u - mouthUp(sm)));

      const H =
        0.32 * (wU * tube(tU) * (upRoll > 0 ? 1 : 0) + wL * lowRoll) -
        0.0011 * hk * crease -
        0.0016 * hk * folds +
        0.0005 * hk * foldLit +
        0.0007 * hk * preRidge +
        0.002 * hk * coverBulge * (1 - coverBulge * 0.5) +
        0.0006 * hk * brow +
        hs +
        0.00005 * grain * fine;
      return {
        col,
        h: H,
        rough: 0.66 - 0.1 * lip - 0.16 * inner,
        metal: 0.03,
      };
    };

    // ---- fin painters: the kit's rays and fleshy base, then the spots ----
    // `fan`: how much wider the fin is at its free edge than at its base. The kit's `span` is its width 0.6 of
    // the way out; with this the spots keep their shape from the base to the edge.
    // `stretch`: how much the spots must be shortened along the rays to come out round (raked rays run longer than the fin is tall).
    const spotted = (look: FinLook, seed: number, cell: number, edgeLight: number, fan: number, stretch = 1): FinPainter => {
      const inner = finPaint(look);
      const PALE = C(0xc8b088);
      return (p: FinPoint): Skin => {
        const sk = inner(p);
        const wide = (1 + (fan - 1) * p.v) / (1 + (fan - 1) * 0.6);
        const fx = p.u * p.span * wide;
        const fy = p.v * p.len * stretch;
        const aa = Math.max(p.du * p.span * wide, p.dv * p.len);
        const sp = spotField(fx, fy, cell, spotR * 1.05, 0.92, seed, aa) * smooth(0.04, 0.14, p.v) * smooth(0.99, 0.9, p.v);
        sk.col = mixC(sk.col, mulC(SPOT, 0.85 + 0.3 * hash(Math.floor(fx / cell), Math.floor(fy / cell), seed + 9)), sp * 0.85);
        // a pale thin rim on the soft fins
        sk.col = mixC(sk.col, PALE, edgeLight * smooth(0.93, 0.99, p.v) * 0.5);
        return sk;
      };
    };
    const FIN = (web: number, ray: number, base: number, edge: number): Omit<FinLook, 'flesh'> => ({ web, ray, base, edge, streak: 0.15, rayWide: 1.6, rayShow: 0.5, relief: 0.9, rough: 0.7 });
    const finTone = g.per(1.0, 0.92, 0.88, 0.86, 0.82);
    const T3 = (hex: number): number => mulHex(hex, finTone);
    const SOFT_FIN = spotted({ ...FIN(T3(0x8e6a28), T3(0x7a5a24), T3(0x84682e), T3(0xa08040)), flesh: 0.22 }, 201, spotCell * 0.7, 0.4, 1.4, 1.7);
    const SPINY_FIN = spotted({ ...FIN(T3(0x8a6828), T3(0x7a5a24), T3(0x84682e), T3(0x9c7e40)), flesh: 0.2, spines: { until: 1, n: 11, col: T3(0xa08446) } }, 211, spotCell * 0.7, 0.2, 1.1);
    const TAIL_FIN = spotted({ ...FIN(T3(0x846428), T3(0x6e5222), T3(0x7e642c), T3(0x9c7e42)), flesh: 0.14 }, 221, spotCell * 0.75, 0.45, 2.6, 1.35);
    const PEC_FIN = spotted({ ...FIN(T3(0x947030), T3(0x7e5e28), T3(0x8a6c34), T3(0xa88a4c)), flesh: 0.18 }, 231, spotCell * 0.68, 0.5, 3.5);
    const PEL_FIN = spotted({ ...FIN(T3(0x8c6a2c), T3(0x765824), T3(0x8a6c34), T3(0xa08444)), flesh: 0.18 }, 241, spotCell * 0.68, 0.4, 3.5);

    return {
      back,
      belly,
      width,
      boxTop: [[0, 2.6], [0.1, 2.9], [0.22, 2.7], [0.35, 2.3], [0.6, 2.15], [tailBase, 2.0]],
      boxBelly: [[0, 2.4], [0.15, 2.6], [0.3, 2.4], [0.6, 2.2], [tailBase, 2.0]],
      snout: { len: 0.016, round: 1.0 },
      tailBase,

      head: {
        edge: coverEdge,
        gill: { lift: 0.0018, from: -0.5, to: 0.7 },
        mouth: {
          line: mouthLine,
          lip: 0.0025,
          lipColour: 0xa88a74,
          cut: 0.002,
          open: { gape, inside: 0xb07a70, throat: 0x2a1210, depth: 0.85 },
        },
        eye: {
          at: [eyeS, upOf(eyeS, eyeY)],
          r: eyeR,
          pupil: 0.5,
          iris: g.per(0x8a5420, 0x7c4c1e, 0x74461c, 0x70441c, 0x6a421c),
          ring: g.per(0xd0a050, 0xc89848, 0xc09044, 0xb88a42, 0xb08440),
        },
        nostrils: [
          { at: [eyeS - 0.032 * hk, upOf(eyeS - 0.032 * hk, eyeY + 0.002)], r: 0.0022 * hk },
          { at: [eyeS - 0.02 * hk, upOf(eyeS - 0.02 * hk, eyeY + 0.004)], r: 0.0016 * hk },
        ],
      },

      fins: {
        median: [
          {
            name: 'dorsal-spines',
            on: 'back',
            from: spinyFrom,
            to: spinyTo,
            edge: spinyEdge,
            rake: 0.35,
            rays: 11,
            thick: 0.006,
            spines: { until: 1, n: 11, depth: 0.42, sharp: 0.6 },
            paint: SPINY_FIN,
          },
          {
            name: 'dorsal-soft',
            on: 'back',
            from: spinyTo - 0.01,
            to: softEnd,
            edge: softEdge,
            rake: 0.45,
            rays: 18,
            thick: 0.008,
            paint: SOFT_FIN,
          },
          {
            name: 'anal',
            on: 'belly',
            from: analFrom,
            to: analTo + 0.015,
            edge: analEdge,
            rake: 0.45,
            rays: 11,
            thick: 0.008,
            spines: { until: 0.2, n: 3, depth: 0.2 },
            paint: SOFT_FIN,
          },
        ],
        tail: {
          root: tailRoot,
          edge: tailEdge.map(([s, yy]) => [s, yy + (yy === halfStalk || yy === -halfStalk ? 0 : 0)] as [number, number]),
          rays: 18,
          thick: 0.012,
          paint: TAIL_FIN,
        },
        paired: [
          {
            name: 'pectoral',
            // a big round fan set low behind the gill cover, pointing back
            base: [[pecS + 0.004, upOf(pecS + 0.004, -0.004 * hk)], [pecS, upOf(pecS, 0.05 * hk)]],
            dir: [1, -0.12, 0.17],
            edge: [
              [0, -0.024],
              [0.04 * pecL / 0.17, -0.05],
              [0.09 * pecL / 0.17, -0.075],
              [0.135 * pecL / 0.17, -0.078],
              [0.162 * pecL / 0.17, -0.052],
              [pecL, -0.012],
              [0.165 * pecL / 0.17, 0.03],
              [0.14 * pecL / 0.17, 0.064],
              [0.095 * pecL / 0.17, 0.08],
              [0.045 * pecL / 0.17, 0.062],
              [0, 0.026],
            ],
            rays: 18,
            thick: 0.006,
            paint: PEC_FIN,
          },
          {
            name: 'pelvic',
            // under the pectoral: a long rounded paddle hanging back and down
            base: [[pelS, -0.97], [pelS + 0.026, -0.9]],
            dir: [1, -0.6, 0.18],
            edge: [[0, -0.014], [0.05, -0.024], [0.1, -0.024], [0.128, -0.01], [0.13, 0.008], [0.11, 0.028], [0.06, 0.036], [0.02, 0.03], [0, 0.016]],
            rays: 6,
            thick: 0.005,
            paint: PEL_FIN,
          },
        ],
      },

      // Small rough scales: about 80 along the side and 50 rows round one side.
      scales: {
        along: g.per(66, 72, 78, 80, 80),
        rows: g.per(40, 44, 48, 50, 50),
        from: gill - 0.05,
        to: tailBase,
        shrink: 0.25,
        pinch: -0.1,
        lap: [1.05, 0.82],
        relief: 0.014,
        jitter: 0.42,
        seed: 7,
      },
      skin: { head, body },

      // =====================================================================
      // 4. Trophy marks
      // =====================================================================
      marks: g.per(
        [],
        [],
        [],
        [],
        // Supermassive: two healed slashes on the head, a pale patch of healed skin on the side
        [
          scar([eyeS + 0.02, upOf(eyeS + 0.02, 0.17)], [eyeS + 0.075, upOf(eyeS + 0.075, 0.13)], 0.0042, 0x9c7c6a),
          scar([0.205, upOf(0.205, 0.085)], [0.26, upOf(0.26, 0.03)], 0.0038, 0x9c7c6a),
          regrown([0.64, upOf(0.64, 0.068)], [0.04, 0.14], 0xa89078),
        ],
      ),
    };
  },
};

/** A colour darkened or lightened as a whole (for fins, which take colours as numbers). */
function mulHex(hex: number, k: number): number {
  const c = (sh: number): number => Math.min(255, Math.round(((hex >> sh) & 255) * k));
  return (c(16) << 16) | (c(8) << 8) | c(0);
}
