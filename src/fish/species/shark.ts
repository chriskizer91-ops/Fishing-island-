/**
 * Brackwater Bull Shark (real model: the bull shark, Carcharhinus leucas).
 * Modelled from the owner's pictures in `reference/shark/` (one per class, head to the left).
 *
 * What the pictures show, and how it changes with size:
 *   Baby          a slim torpedo, a big eye, a tall dorsal and a big tail for its size, light grey.
 *   Medium        the same shape, a little stouter, the eye smaller.
 *   Large         much deeper and heavier (deepest 0.29 of its length), the belly hanging.
 *   Massive       the Large's outline, a little deeper still, with one healed crescent bite on the flank.
 *   Supermassive  a grotesque barrel (deepest 0.40), a huge heavy head and chin, a dark grey back, its
 *                 hide criss-crossed with old bite scars, a bite out of the dorsal and the tip of the tail.
 * All five: a short blunt rounded snout; a small eye with no bright ring; the mouth under the snout with
 * rows of triangular teeth just showing; five gill slits and no gill cover; a big triangular first dorsal,
 * a small second dorsal and anal; broad pointed pectorals; the tail's upper lobe far longer than the lower,
 * with a notch under its tip. Smooth matte skin (no scales), grey above and white below, the line soft and
 * uneven.
 *
 * The kit's gill cover and scales are switched off: the head's rear edge is a plain straight line behind
 * the gill slits with no raised rim, and one painter does the head and the body alike (it ignores the
 * scale it is handed). The gill slits, the snout's pores and the folds of the skin are painted relief.
 *
 * Places are written as (s, y) measured on the pictures (y = 0 at the tip of the snout) and turned into
 * the kit's (s, up).
 */
import { cells3, clamp, fbm, mix, mixC, mulC, noise, noise3, smooth, spline, srgb, type C3, type Pts } from '../paintkit';
import { scar, type BodyPoint, type FinPainter, type FinPoint, type Mark, type Skin, type SpeciesDef } from '../form';

/** Stations along the body where the outline was measured on the five pictures; then each class's tail base. */
const ST = [0, 0.01, 0.02, 0.03, 0.045, 0.06, 0.08, 0.1, 0.125, 0.15, 0.175, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75];
/** Where the body ends and the tail fin begins: [baby, medium, large, massive, supermassive]. */
const TAIL_BASE = [0.765, 0.78, 0.785, 0.79, 0.83];
type Five = [number, number, number, number, number];
/** Height of the back above the tip of the snout, at each station and then at the tail base. Under the fins
 *  the back was carried on smoothly from either side. The Supermassive's picture is cut off at the snout, so its
 *  first four stations are drawn as the round dome the rest of its head implies. */
const TOP: Five[] = [
  [0.011, 0.01, 0.011, 0.011, 0.026],
  [0.016, 0.014, 0.014, 0.015, 0.035],
  [0.024, 0.021, 0.022, 0.022, 0.042],
  [0.03, 0.026, 0.027, 0.028, 0.048],
  [0.037, 0.033, 0.034, 0.037, 0.055],
  [0.044, 0.04, 0.042, 0.045, 0.067],
  [0.053, 0.048, 0.051, 0.055, 0.079],
  [0.06, 0.056, 0.061, 0.065, 0.088],
  [0.069, 0.066, 0.073, 0.077, 0.1],
  [0.076, 0.075, 0.085, 0.089, 0.113],
  [0.084, 0.082, 0.095, 0.098, 0.123],
  [0.09, 0.089, 0.104, 0.108, 0.134],
  [0.1, 0.099, 0.119, 0.122, 0.153],
  [0.109, 0.106, 0.131, 0.133, 0.163],
  [0.114, 0.108, 0.138, 0.14, 0.171],
  [0.113, 0.106, 0.138, 0.14, 0.173],
  [0.104, 0.099, 0.13, 0.132, 0.168],
  [0.087, 0.087, 0.114, 0.116, 0.152],
  [0.071, 0.076, 0.1, 0.102, 0.128],
  [0.06, 0.064, 0.085, 0.087, 0.107],
  [0.052, 0.055, 0.07, 0.074, 0.088],
  [0.044, 0.044, 0.057, 0.06, 0.074],
  [0.035, 0.031, 0.045, 0.047, 0.058],
  [0.033, 0.028, 0.041, 0.041, 0.042],
];
/** Height of the belly line (negative: below the tip of the snout). */
const BOT: Five[] = [
  [-0.011, -0.01, -0.011, -0.011, -0.03],
  [-0.017, -0.015, -0.016, -0.016, -0.043],
  [-0.025, -0.023, -0.024, -0.024, -0.054],
  [-0.032, -0.029, -0.03, -0.03, -0.065],
  [-0.05, -0.046, -0.045, -0.05, -0.085],
  [-0.06, -0.057, -0.06, -0.062, -0.108],
  [-0.068, -0.066, -0.073, -0.076, -0.13],
  [-0.074, -0.075, -0.084, -0.087, -0.149],
  [-0.08, -0.082, -0.095, -0.098, -0.168],
  [-0.085, -0.088, -0.104, -0.108, -0.184],
  [-0.088, -0.092, -0.112, -0.117, -0.196],
  [-0.091, -0.095, -0.12, -0.126, -0.205],
  [-0.094, -0.099, -0.138, -0.142, -0.222],
  [-0.097, -0.102, -0.148, -0.153, -0.232],
  [-0.098, -0.104, -0.155, -0.161, -0.237],
  [-0.096, -0.103, -0.156, -0.165, -0.236],
  [-0.089, -0.097, -0.151, -0.161, -0.229],
  [-0.078, -0.087, -0.137, -0.148, -0.217],
  [-0.068, -0.077, -0.12, -0.126, -0.197],
  [-0.059, -0.065, -0.097, -0.095, -0.168],
  [-0.05, -0.053, -0.073, -0.071, -0.134],
  [-0.04, -0.042, -0.053, -0.053, -0.098],
  [-0.025, -0.032, -0.038, -0.039, -0.072],
  [-0.022, -0.029, -0.03, -0.027, -0.046],
];
/** The outline of class k. In front of s = 0.03 the measured outline is filled out toward its height there, so
 *  the kit's rounded snout tip (`snout`) makes a blunt round nose, as the shading in the pictures shows, instead
 *  of a cone. */
const BLUNT = [0.72, 0.84, 0.93];
const outlineOf = (rows: Five[], k: number): Pts =>
  [...ST, TAIL_BASE[k]].map((s, i) => [s, i < 3 ? Math.max(Math.abs(rows[i][k]), BLUNT[i] * Math.abs(rows[3][k])) * Math.sign(rows[3][k]) : rows[i][k]] as [number, number]);

export const SHARK: SpeciesDef = {
  name: 'Brackwater Bull Shark',
  // Lengths, snout to the tip of the tail, for a bull shark at each class's landmark weight (12, 50, 250,
  // 600 and 1200 lb). A bull shark weighs about 9.4 kg x (length in m) cubed (a 2.4 m fish is about 130 kg),
  // which gives 0.83, 1.34 and 2.29 m for the first three. The Massive and Supermassive are far stouter than
  // an ordinary fish of their length (deepest 0.30 and 0.40 of the length against 0.21), so they reach their
  // weight shorter: 2.95 m (the real record fish, about 700 lb, was near 3.4 m) and 3.5 m.
  classes: [
    { id: 'baby', name: 'Baby', length: 0.83 },
    { id: 'medium', name: 'Medium', length: 1.34 },
    { id: 'large', name: 'Large', length: 2.29 },
    { id: 'massive', name: 'Massive', length: 2.95 },
    { id: 'supermassive', name: 'Supermassive', length: 3.5 },
  ],
  // the class caught most often
  typical: 'medium',

  form: (g) => {
    const k = g.index;
    // =====================================================================
    // 1. What changes with size (measured on the five pictures)
    // =====================================================================
    const TB = TAIL_BASE[k];
    /** The eye: where (s, y) and its radius. The baby's eye is much bigger for its length. */
    const eyeS = g.per(0.077, 0.069, 0.073, 0.073, 0.085);
    const eyeY = g.per(0.004, 0.003, 0.007, 0.009, 0.0);
    const eyeR = g.per(0.0092, 0.0075, 0.0066, 0.0064, 0.0058);
    /** The five gill slits: the first and the last, in s. */
    const gill0 = g.per(0.19, 0.178, 0.193, 0.195, 0.2);
    const gill1 = g.per(0.243, 0.226, 0.243, 0.245, 0.262);
    /** The mouth: its front under the snout and its corner. */
    const mouthS0 = g.per(0.046, 0.044, 0.043, 0.042, 0.038);
    const mouthS1 = g.per(0.096, 0.09, 0.1, 0.1, 0.104);
    /** The pectoral fin: where its base starts, its length, how far it hangs. */
    const pectS = g.per(0.238, 0.215, 0.232, 0.235, 0.252);
    const pectL = g.per(0.2, 0.205, 0.2, 0.2, 0.185);
    /** The first dorsal: start of its base, its peak (s, height above the back), the free rear tip. */
    const d0 = g.per(0.3, 0.29, 0.3, 0.3, 0.35);
    const dA = g.per(0.44, 0.41, 0.425, 0.425, 0.448);
    const dH = g.per(0.118, 0.108, 0.1, 0.1, 0.072);
    const dT = g.per(0.478, 0.462, 0.47, 0.47, 0.49);
    /** The second dorsal, the anal and the pelvics: where each starts. */
    const d2 = g.per(0.612, 0.64, 0.652, 0.655, 0.7);
    const an = g.per(0.648, 0.68, 0.696, 0.7, 0.74);
    const pv = g.per(0.53, 0.552, 0.595, 0.6, 0.648);
    /** The tail, from the middle of the stalk: the upper lobe's tip, the notch under it, the fork between the
     *  lobes and the lower lobe's tip, as (s, y). */
    const tipU: [number, number] = g.per([1, 0.142], [1, 0.146], [1, 0.143], [1, 0.141], [0.985, 0.085]);
    const notch: [number, number] = g.per([0.963, 0.096], [0.965, 0.1], [0.957, 0.094], [0.955, 0.09], [0.94, 0.098]);
    const fork: [number, number] = g.per([0.832, -0.004], [0.852, -0.008], [0.857, -0.008], [0.858, -0.008], [0.895, -0.03]);
    const tipL: [number, number] = g.per([0.866, -0.124], [0.872, -0.128], [0.89, -0.122], [0.893, -0.123], [0.948, -0.165]);
    /** Half the width as a share of the depth through the trunk (the big ones are barrels). */
    const girth = g.per(0.36, 0.37, 0.38, 0.38, 0.42);
    /** Colour: the grey of the back, and how dark it goes on the top (the Supermassive is charcoal). */
    const greyHex = g.per(0x7c7773, 0x77726e, 0x726d69, 0x6e6965, 0x56534f);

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
    const line = (pts: Pts): Pts => pts.map(([s, y]) => [s, upOf(s, y)]);

    // From above (the real fish): a smooth torpedo, widest a little behind the pectorals, the head a broad
    // rounded shovel wider than it is deep, the stalk a little narrower than deep. Written as shares of the
    // greatest half-width, so the outline from above stays smooth however the belly hangs in the side view.
    const depth = (s: number): number => top(s) - bottom(s);
    const wMax = girth * depth(0.4);
    const PLAN: Pts = [[0, 0.22], [0.02, 0.38], [0.05, 0.52], [0.1, 0.66], [0.15, 0.77], [0.2, 0.86], [0.25, 0.92], [0.3, 0.97], [0.36, 1], [0.42, 1], [0.48, 0.97], [0.54, 0.9], [0.6, 0.8], [0.66, 0.67]];
    const width: Pts = [...PLAN.map(([s, f]) => [s, f * wMax] as [number, number]), [0.72, 0.5 * (0.67 * wMax + 0.44 * depth(0.76))], [TB - 0.02, 0.42 * depth(TB - 0.02)], [TB, 0.4 * depth(TB)]];

    /** The mouth line: from its front under the snout, curving back and up to the corner below and behind the eye. */
    const mouthLine: Pts = [
      [mouthS0, -0.93],
      [mix(mouthS0, mouthS1, 0.3), -0.72],
      [mix(mouthS0, mouthS1, 0.65), -0.62],
      [mouthS1, -0.58],
    ];
    /** The head's rear edge: a plain line behind the gill slits (no gill cover). */
    const headEnd = gill1 + 0.02;
    const coverEdge: Pts = [
      [-1, headEnd],
      [1, headEnd],
    ];

    // ---- fins ----
    const ridge = (s: number): number => top(Math.min(s, TB));
    const dorsalEdge: Pts = [
      [d0, 0],
      [mix(d0, dA, 0.25), 0.3 * dH],
      [mix(d0, dA, 0.55), 0.62 * dH],
      [mix(d0, dA, 0.82), 0.88 * dH],
      [dA - 0.006, 0.985 * dH],
      [dA, dH],
      [dA + 0.003, 0.96 * dH],
      // the trailing edge, hollowed, down to the free rear tip that lies back over the body
      [dA + 0.008, 0.72 * dH],
      [mix(dA, dT, 0.5) + 0.004, 0.36 * dH],
      [dT - 0.012, 0.12 * dH],
      [dT, 0.04 * dH],
      [dT - 0.006, 0.0],
      [dT - 0.03, 0],
    ];
    if (k === 4) {
      // the Supermassive: a bite taken out of the trailing edge, below the peak
      const at = (t: number): [number, number] => [mix(dA + 0.004, mix(dA, dT, 0.5) + 0.004, t), mix(0.9 * dH, 0.36 * dH, t)];
      const a = at(0.08);
      const b = at(0.62);
      dorsalEdge.splice(7, 1, a, [a[0] - 0.012, a[1] - 0.008], [mix(a[0], b[0], 0.5) - 0.02, mix(a[1], b[1], 0.5)], [b[0] - 0.012, b[1] + 0.006], b);
    }
    const small = (s0: number, len: number, h: number): Pts => [
      [s0, 0],
      [s0 + 0.35 * len, 0.6 * h],
      [s0 + 0.62 * len, 0.97 * h],
      [s0 + 0.66 * len, h],
      [s0 + 0.7 * len, 0.9 * h],
      [s0 + 0.78 * len, 0.45 * h],
      [s0 + 0.86 * len, 0.18 * h],
      [s0 + 1.02 * len, 0.05 * h],
      [s0 + 1.05 * len, 0.0],
      [s0 + 0.78 * len, 0],
    ];
    const d2Len = g.per(0.085, 0.075, 0.075, 0.075, 0.075);
    const anLen = g.per(0.065, 0.055, 0.055, 0.055, 0.05);

    // the tail: rays from the stalk to an outline running from the stalk's lower corner round the lower lobe,
    // up the long trailing edge, round the notch and the tip, and back along the upper lobe's leading edge
    const tailRoot = TB - 0.02;
    const h0 = 0.5 * (top(tailRoot) - bottom(tailRoot));
    const sc = cen(TB);
    const [sU, yU0] = tipU;
    const [sN, yN0] = notch;
    const [sF, yF0] = fork;
    const [sL, yL0] = tipL;
    const yU = yU0 - sc;
    const yN = yN0 - sc;
    const yF = yF0 - sc;
    const yL = yL0 - sc;
    const tailEdge: Pts = [
      [tailRoot, -h0],
      [mix(tailRoot, sL, 0.3), mix(-h0, yL, 0.26)],
      [mix(tailRoot, sL, 0.62), mix(-h0, yL, 0.6)],
      [mix(tailRoot, sL, 0.88), mix(-h0, yL, 0.9)],
      [sL - 0.004, yL * 0.995],
      [sL, yL],
      [sL - 0.004, yL * 0.94],
      [mix(sL, sF, 0.4) + 0.003, mix(yL, yF, 0.4)],
      [mix(sL, sF, 0.75) + 0.002, mix(yL, yF, 0.75)],
      [sF, yF],
      [mix(sF, sN, 0.25) - 0.003, mix(yF, yN, 0.25)],
      [mix(sF, sN, 0.55) - 0.005, mix(yF, yN, 0.55)],
      [mix(sF, sN, 0.82) - 0.003, mix(yF, yN, 0.82)],
      [sN, yN],
    ];
    if (k === 4) {
      // the Supermassive's tip was bitten off: a ragged edge from the notch up to the leading edge
      tailEdge.push([sN + 0.014, yN - 0.006], [sN + 0.03, yN - 0.012], [sU - 0.012, yU + 0.006], [sU, yU + 0.012], [sU - 0.006, yU + 0.024], [sU - 0.022, yU + 0.026], [sU - 0.03, yU + 0.04]);
      const lead = (t: number): [number, number] => [mix(sU - 0.03, tailRoot, t), mix(yU + 0.04, h0, t)];
      tailEdge.push(lead(0.3), lead(0.6), lead(0.85), [tailRoot, h0]);
    } else {
      // the terminal lobe: a short blade beyond the notch, out to the tip
      tailEdge.push(
        [sN + 0.008, yN + 0.004],
        [mix(sN, sU, 0.5) + 0.004, mix(yN, yU, 0.5)],
        [sU - 0.002, yU - 0.006],
        [sU, yU],
        [sU - 0.008, yU + 0.004],
      );
      const lead = (t: number): [number, number] => [mix(sU - 0.008, tailRoot, t), mix(yU + 0.004, h0 + 0.002, t) + 0.004 * Math.sin(Math.PI * t)];
      tailEdge.push(lead(0.2), lead(0.45), lead(0.7), lead(0.9), [tailRoot, h0]);
    }

    // =====================================================================
    // 3. The skin
    // =====================================================================
    const GREY = srgb(greyHex);
    const GREY_TOP = mulC(GREY, 0.8);
    const GREY_BROWN = mulC(srgb(0x7a6e64), (greyHex & 255) / 0x6e);
    const WHITE = srgb(g.per(0xe2dcd2, 0xded8ce, 0xdcd5ca, 0xdad3c8, 0xcfc6ba));
    const CREAM = srgb(0xd4c6b6);
    const PINK = srgb(0xc9a89a);
    const SLIT = srgb(0x6a4e4a);
    const SLIT_DEEP = srgb(0x3a2422);
    const PORE = srgb(0x4a403c);
    const LINE_LO = g.per(-0.08, -0.1, -0.12, -0.12, -0.3);
    const gillS = [0, 1, 2, 3, 4].map((i) => mix(gill0, gill1, i / 4 - (i === 4 ? 0.03 : 0)));
    const eyeUp = upOf(eyeS, eyeY);
    const NOSE_S = g.per(0.028, 0.026, 0.026, 0.026, 0.024);
    const NOSE_U = -0.7;
    // the eye's centre in space, to undo the pale ring the kit paints round the socket
    const wideAt = spline(width);
    const eyeX = 0.5 - eyeS;
    const eyeYc = cen(eyeS) + hh(eyeS) * eyeUp;
    const BOX_TOP: Pts = [[0, 2.3], [0.12, 2.25], [0.3, 2.05], [TB, 2.0]];
    const eU = 2 / spline(BOX_TOP)(eyeS);
    const eyeZ = wideAt(eyeS) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(eyeUp), 2 / eU)), eU / 2);

    /** Height of the line between the grey and the white, in `up`, at s: up under the eye on the head, down
     *  the flank, and low on the tail stalk; wavering and broken a little. */
    const lineAt = (s: number, x: number, y: number): number => {
      let l = LINE_LO + 0.1 * smooth(0.16, 0.06, s) - 0.12 * smooth(0.5, TB, s) + 0.05 * smooth(0.2, 0.3, s) * smooth(0.42, 0.32, s);
      l += 0.1 * (fbm(x * 6, y * 6 + 3, 71, 3) - 0.5) + 0.07 * (fbm(x * 30, y * 30, 73, 2) - 0.5);
      return l;
    };

    /**
     * The gill slits at (s, up), as relief: each is a narrow crease (`core`) under the rolled rear edge of
     * the skin in front of it (`lip`, a soft swelling that drops sharply into the crease), and the skin
     * behind it climbs gently back out (`hollow`).
     */
    const slits = (s: number, u: number, px: number): { core: number; lip: number; hollow: number } => {
      let core = 0;
      let lip = 0;
      let hollow = 0;
      if (s < gill0 - 0.02 || s > gill1 + 0.02) return { core, lip, hollow };
      for (let i = 0; i < 5; i++) {
        // each slit bows back a little in its middle; the middle three are the longest, the last the shortest
        const topU = 0.36 - 0.06 * Math.abs(i - 2) - (i === 4 ? 0.08 : 0);
        const lowU = -0.62 + 0.05 * Math.abs(i - 2) + (i === 4 ? 0.06 : 0);
        const t = (u - lowU) / (topU - lowU);
        if (t < -0.2 || t > 1.2) continue;
        const sx = gillS[i] + 0.004 * Math.sin(Math.PI * clamp(t, 0, 1)) - 0.004 * t;
        const ds = s - sx;
        // shallow at both ends, deepest a little below the middle
        const along = smooth(-0.12, 0.2, t) * smooth(1.12, 0.8, t);
        const w = Math.max(0.0013, px * 1.2);
        core = Math.max(core, smooth(w, 0.15 * w, Math.abs(ds)) * along);
        lip = Math.max(lip, smooth(-0.0075, -0.0004, ds) * smooth(0.0003, -0.0003, ds) * along);
        hollow = Math.max(hollow, smooth(0, 0.0012, ds) * smooth(0.0065, 0.0012, ds) * along);
      }
      return { core, lip, hollow };
    };

    const skin = (p: BodyPoint): Skin => {
      const { s, up: u, x, y, z } = p;
      const fine = smooth(0.0016, 0.0005, p.px);
      // grey above, white below
      const l = lineAt(s, x, y + z);
      // a wide soft change, not a band: the last of the grey fades out slowly toward the belly
      // (on the narrow snout the change is spread wider, so the nose shades round instead of meeting in an edge)
      const kw = Math.max(1, 0.035 / hh(s));
      const wl = smooth(l + 0.24 * kw, l - 0.16 * kw, u);
      const white = wl * wl * (1.6 - 0.6 * wl);
      let col: C3 = mixC(GREY, GREY_TOP, smooth(0.05, 0.97, u));
      // a faint warm brown cast in patches on the back
      col = mixC(col, GREY_BROWN, 0.35 * smooth(0.45, 0.7, fbm(x * 5 + 11, (y + z) * 5, 75, 3)));
      // a slightly darker seam just above the line, and a paler streak on the flank toward the tail
      col = mulC(col, 1 - 0.035 * smooth(l + 0.4, l + 0.18, u) * smooth(l + 0.02, l + 0.18, u));
      col = mixC(col, mixC(GREY, WHITE, 0.45), 0.5 * smooth(0.42, 0.6, s) * smooth(TB + 0.02, 0.65, s) * smooth(l + 0.3, l + 0.12, u) * smooth(l + 0.02, l + 0.1, u));
      let bel: C3 = mixC(WHITE, CREAM, 0.4 * smooth(0.4, 0.75, fbm(x * 14, (y + z) * 14, 77, 2)));
      // the throat and the underside of the snout a little warmer
      bel = mixC(bel, mixC(CREAM, PINK, 0.3), 0.45 * smooth(0.2, 0.06, s));
      col = mixC(col, bel, white);
      // the tip of the snout: thinner skin, a little paler and warmer
      col = mixC(col, mixC(col, PINK, 0.5), 0.3 * smooth(0.02, 0.003, s));

      // natural variation at three scales: broad clouds, smaller blotches and the grain of the denticles
      const cloud = fbm(x * 7, (y + z) * 7 + 5, 79, 3);
      const blot = fbm(x * 28 + 4, (y + z) * 28, 81, 2);
      // (the denticles' grain runs a little along the body)
      const grain = noise3(x * 500, y * 1000, z * 1000, 83);
      // faint fibrous streaks in the hide, running back and a little down along the body
      const streak = fbm(x * 110 + (y + z) * 40, (y + z) * 240 - x * 60, 99, 3);
      col = mulC(col, (0.91 + 0.18 * cloud) * (0.95 + 0.1 * blot) * (0.96 + 0.08 * grain * fine) * (0.965 + 0.07 * streak));
      // the hide is not a smooth balloon: low uneven swellings a few denticle-rows across break up the light
      const ripple = fbm(x * 70 + 7, (y + z) * 70 + y * 20, 97, 3);
      // a faint cooler or warmer cast here and there
      const hue = fbm(x * 4 + 30, (y + z) * 4, 89, 2) - 0.5;
      col = [col[0] * (1 + 0.04 * hue), col[1], col[2] * (1 - 0.04 * hue)];

      // the gill slits: the crease dark red-brown inside, the rolled lip in front of it a touch paler
      const gs = slits(s, u, p.px);
      const coarse = smooth(0.0016, 0.004, p.px);
      gs.core *= 1 - 0.55 * coarse;
      col = mulC(col, 1 + 0.05 * gs.lip - 0.06 * gs.hollow);
      col = mixC(col, mixC(SLIT, SLIT_DEEP, gs.core * gs.core), 0.42 * gs.core * gs.core);

      // the pores of the sense organs: fine dark pinpricks over the snout, thickest under it
      let pore = 0;
      let nose = 0;
      let bump = 0;
      if (s < 0.13) {
        const [d, id] = cells3(x * 300, y * 300, z * 300, 85);
        const zone = smooth(0.1, 0.03, s) * mix(0.25, 1, smooth(0.1, -0.7, u)) * (id < 0.5 ? 1 : 0);
        pore = smooth(0.19, 0.1, d) * zone * fine;
        col = mixC(col, PORE, 0.32 * pore);
        // the nostrils: oblique slits under the snout, each half covered by a flap of skin
        const nx = (s - NOSE_S) / 0.0075;
        const ny = (u - NOSE_U) / 0.09;
        const a = nx * 0.9 + ny * 0.45;
        const b = -nx * 0.45 + ny * 0.9;
        const r = Math.hypot(a, b * 2.6);
        nose = smooth(1.05, 0.7, r);
        const flap = smooth(1.5, 1.0, r) * smooth(-0.6, 0.3, b);
        col = mixC(col, PORE, 0.55 * nose * smooth(0.2, -0.5, b));
        col = mulC(col, 1 + 0.06 * flap * (1 - nose));
        bump = -0.0008 * nose * smooth(0.3, -0.4, b) + 0.0003 * flap * (1 - nose);
      }

      // the eye: undo the kit's pale ring round the socket, and shade the socket softly
      if (s < eyeS + 0.04 && s > eyeS - 0.04) {
        const de = Math.hypot(x - eyeX, y - eyeYc, z - eyeZ) / eyeR;
        col = mulC(col, 1 / (1 + 0.22 * smooth(1.9, 1.5, de) * smooth(1.08, 1.3, de)));
        bump -= eyeR * 0.2 * smooth(2, 1.4, de) * smooth(0.95, 1.3, de);
        // the eyelid: a soft low swelling round the socket
        bump += eyeR * 0.06 * smooth(2.4, 1.3, de) * smooth(1.0, 1.25, de);
      }

      // the denticles: a fine even grain like sandpaper, matte
      const h = bump + 0.00006 * grain * fine - 0.0022 * gs.core + 0.0024 * gs.lip - 0.0011 * gs.hollow - 0.00015 * pore + 0.00012 * (cloud - 0.5) + 0.00022 * (blot - 0.5) + 0.00045 * (ripple - 0.5) + 0.00018 * (streak - 0.5);
      return {
        col,
        h,
        rough: 0.76 + 0.08 * blot - 0.06 * white + 0.1 * gs.core,
        metal: 0,
      };
    };

    // ---- fin painter: the same skin, the free edges darker and thinner ----
    const finPainter = (seed: number, lower: number): FinPainter => (p: FinPoint): Skin => {
      const { u, v } = p;
      const across = u * p.span;
      const out = v * p.len;
      const cloud = fbm(across * 30 + seed, out * 30, 91 + seed, 3);
      const grain = noise(across * 700, out * 700, 93 + seed);
      // the root takes the body's colour; the bottom fins are pale at the root
      let col: C3 = mixC(GREY, mixC(GREY, WHITE, 0.55), lower * smooth(0.35, 0, v));
      // dusky toward the free edge and the tip, a thin lighter rim right on the edge
      col = mulC(col, 1 - 0.18 * smooth(0.45, 1, v) - 0.08 * smooth(0.55, 1, u) * smooth(0.2, 0.9, v));
      col = mixC(col, mulC(GREY, 1.12), 0.4 * smooth(0.95, 1, v));
      // faint streaks running out along the fin (the fibres inside it)
      const fib = noise(u * p.rays * 3, v * 3, 95 + seed);
      col = mulC(col, (0.92 + 0.14 * cloud) * (0.97 + 0.06 * grain) * (0.97 + 0.05 * fib * smooth(0.15, 0.5, v)));
      return { col, h: 0.00003 * grain + 0.00006 * fib, rough: 0.74 + 0.08 * cloud, metal: 0 };
    };
    const FIN_TOP = finPainter(1, 0);
    const FIN_LOW = finPainter(5, 1);
    const FIN_TAIL = finPainter(9, 0.3);

    // =====================================================================
    // 4. Trophy marks: healed bites, drawn as a chain of short scars along each crescent
    // =====================================================================
    const SCAR = 0xb48c84;
    /** A healed bite: a chain of short scars along a crescent (s, y), with the tooth marks as small nicks on its inner side. */
    const bite = (pts: Pts, w: number, centre: [number, number]): Mark[] => {
      const out: Mark[] = [];
      const ln = line(pts);
      for (let i = 0; i < ln.length - 1; i++) {
        out.push(scar(ln[i] as [number, number], ln[i + 1] as [number, number], w * (0.8 + 0.4 * Math.sin(i * 2.3 + 1)), SCAR));
        const [s0, y0] = pts[i];
        const [s1, y1] = pts[i + 1];
        for (const f of i % 3 === 2 ? [0.4] : [0.2, 0.7]) {
          const sm = mix(s0, s1, f);
          const ym = mix(y0, y1, f);
          const dx = centre[0] - sm;
          const dy = centre[1] - ym;
          const L = Math.hypot(dx, dy) || 1;
          const n = w * (0.7 + 0.45 * Math.sin(i * 5.1 + f * 7));
          const sa = sm + (dx / L) * w * 0.4;
          const ya = ym + (dy / L) * w * 0.4;
          out.push(scar([sa, upOf(sa, ya)], [sa + (dx / L) * n, upOf(sa + (dx / L) * n, ya + (dy / L) * n)], w * 0.6, SCAR));
        }
      }
      return out;
    };
    const arc = (cs: number, cy: number, rs: number, ry: number, a0: number, a1: number, n = 6): Pts =>
      Array.from({ length: n + 1 }, (_, i) => {
        const a = mix(a0, a1, i / n);
        return [cs + rs * Math.cos(a), cy + ry * Math.sin(a)] as [number, number];
      });
    const crescent = (cs: number, cy: number, rs: number, ry: number, a0: number, a1: number, w: number, n = 6): Mark[] => bite(arc(cs, cy, rs, ry, a0, a1, n), w, [cs, cy]);
    const marks: Mark[] = g.per(
      [],
      [],
      [],
      // Massive: one healed crescent bite on the flank behind the dorsal
      crescent(0.528, 0.03, 0.04, 0.048, 1.45, -1.55, 0.0034),
      // Supermassive: many old bites and slashes
      [
        ...crescent(0.548, 0.016, 0.052, 0.066, 1.5, -1.45, 0.0055, 7),
        ...crescent(0.44, -0.035, 0.05, 0.055, -0.35, -2.5, 0.005),
        ...crescent(0.33, 0.07, 0.035, 0.05, 2.2, 3.9, 0.0045, 4),
        scar([0.105, upOf(0.105, 0.058)], [0.14, upOf(0.14, 0.073)], 0.003, SCAR),
        scar([0.1, upOf(0.1, 0.018)], [0.135, upOf(0.135, 0.032)], 0.003, SCAR),
        scar([0.12, upOf(0.12, -0.085)], [0.15, upOf(0.15, -0.07)], 0.0028, SCAR),
        scar([0.315, upOf(0.315, 0.035)], [0.35, upOf(0.35, 0.02)], 0.003, SCAR),
        scar([0.69, upOf(0.69, -0.005)], [0.715, upOf(0.715, 0.012)], 0.0028, SCAR),
      ],
    );

    return {
      back,
      belly,
      width,
      // a rounded back and a flatter underside, the head broad and flat below
      boxTop: BOX_TOP,
      boxBelly: [[0, 2.7], [0.1, 2.6], [0.2, 2.3], [0.4, 2.1], [TB, 2.0]],
      snout: { len: g.per(0.034, 0.034, 0.036, 0.036, 0.042), round: 0.5 },
      tailBase: TB,

      head: {
        edge: coverEdge,
        gill: { lift: 0, from: 0, to: 0 },
        mouth: {
          line: mouthLine,
          lip: 0.001,
          lipColour: 0xcfc4b8,
          cut: 0.0006,
          open: {
            // parted just enough to show the teeth, as in the pictures
            gape: g.per(9, 8, 7, 6, 8),
            inside: 0x74504c,
            throat: 0x2a1412,
            depth: 0.5,
            teeth: [
              // the upper teeth: broad triangles; the lower: narrower and more upright
              { jaw: 'upper', from: mouthS0 + 0.007, to: mouthS1 - 0.008, n: 8, len: [0.0145, 0.0075], width: 0.85, curve: 0.05, lean: -10, splay: -5, inset: 0.0002, jitter: 0.35, colour: 0xe4dac6 },
              { jaw: 'lower', from: mouthS0 + 0.009, to: mouthS1 - 0.01, n: 9, len: [0.011, 0.006], width: 0.42, curve: 0.1, lean: 3, splay: 0, jitter: 0.35, colour: 0xe4dac6 },
            ],
          },
        },
        // a dull dark olive iris, no bright ring
        eye: { at: [eyeS, eyeUp], r: eyeR, pupil: 0.48, iris: 0x6c6a3e, ring: 0x5a5836 },
        nostrils: [],
      },

      fins: {
        median: [
          { name: 'dorsal', on: 'back', from: d0, to: dT - 0.03, edge: dorsalEdge, rake: 0.55, rays: 30, thick: 0.0075, paint: FIN_TOP },
          { name: 'dorsal2', on: 'back', from: d2, to: d2 + 0.78 * d2Len, edge: small(d2, d2Len, g.per(0.036, 0.036, 0.038, 0.038, 0.03)), rake: 0.6, rays: 14, thick: 0.004, paint: FIN_TOP },
          { name: 'anal', on: 'belly', from: an, to: an + 0.78 * anLen, edge: small(an, anLen, g.per(0.03, 0.034, 0.034, 0.034, 0.03)), rake: 0.6, rays: 14, thick: 0.004, paint: FIN_LOW },
        ],
        tail: { root: tailRoot, edge: tailEdge, rays: 40, thick: 0.016, paint: FIN_TAIL },
        paired: [
          {
            name: 'pectoral',
            // low on the side under the last gill slits: a broad pointed blade, spread out and down
            base: [[pectS, -0.58], [pectS + 0.075, -0.7]],
            dir: [0.62, -0.7, 1],
            // in its own flat: the convex leading edge out to a pointed tip swept back, the hollow trailing edge
            // back to a short free corner by the body
            edge: [
              [0, -0.04],
              [0.25 * pectL, -0.036],
              [0.5 * pectL, -0.024],
              [0.72 * pectL, -0.004],
              [0.88 * pectL, 0.02],
              [0.97 * pectL, 0.044],
              [pectL, 0.056],
              [0.95 * pectL, 0.06],
              [0.8 * pectL, 0.062],
              [0.6 * pectL, 0.069],
              [0.4 * pectL, 0.077],
              [0.2 * pectL, 0.084],
              [0.08 * pectL, 0.08],
              [0, 0.042],
            ],
            rays: 24,
            thick: 0.012,
            paint: FIN_TOP,
          },
          {
            name: 'pelvic',
            // a broad low triangle hanging down and back, its free rear corner pointed
            base: [[pv, -0.84], [pv + 0.045, -0.95]],
            dir: [0.85, -0.85, 0.4],
            edge: [[0, -0.014], [0.03, -0.016], [0.062, -0.006], [0.074, 0.006], [0.058, 0.018], [0.028, 0.028], [0.016, 0.03], [0, 0.016]],
            rays: 14,
            thick: 0.0045,
            paint: FIN_LOW,
          },
        ],
      },

      // (no scales: the kit still asks for a layout, which the painter ignores)
      scales: { along: 8, rows: 2, from: headEnd, to: TB, relief: 0, jitter: 0 },
      skin: { head: skin, body: skin },
      marks,
    };
  },
};

