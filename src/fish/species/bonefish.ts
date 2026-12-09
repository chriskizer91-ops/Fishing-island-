/**
 * Greyghost Bonefish (real model: the bonefish, Albula vulpes).
 * Modelled from the owner's pictures in `reference/bonefish/` (one per class, head to the left).
 *
 * What the pictures show growing with age:
 *   Baby     long and slim (deepest 0.16 of its length), olive-green back over bright silver, ten soft dark
 *            saddles across the back from the nape to the tail stalk, only faint lines along the scale rows.
 *   Adult    deeper (0.22), the saddles gone; dark lines run along the scale rows over the upper flank,
 *            bluish silver below, a brighter head.
 *   Massive  deeper still (0.23), a darker back, the lines finer and crisper, a cream-tan belly, a small
 *            branching scar behind the pectoral fin and a bite out of the lower lobe of the tail.
 * Every class: a long conical snout over a small pink-lipped mouth, a large eye, a big silver gill cover
 * with a dark rim, one tall swept dorsal fin in the middle of the back, a deeply forked tail, a long low
 * pectoral blade, pelvic fins under the dorsal, a small swept anal fin; fins translucent grey-brown.
 *
 * Laid out like `bass.ts`: classes, then what changes with size, the solid, the skin.
 * Places are written as (s, y) measured on the pictures (y = 0 at the snout tip) and turned into the kit's
 * (s, up) by `upOf`.
 */
import { fbm, hash, mix, mixC, mulC, noise3, smooth, spline, srgb, type C3, type Pts } from '../paintkit';
import { scar, type BodyPoint, type Skin, type SpeciesDef } from '../form';
import { finPaint } from '../skin';

export const BONEFISH: SpeciesDef = {
  name: 'Greyghost Bonefish',
  // Lengths are proposals: snout to tail tip for a real bonefish at each class's landmark weight
  // (4 oz, 1 lb, 13 lb), from the bonefish's length-to-weight curve (fork length about 21, 33 and 75 cm).
  classes: [
    { id: 'baby', name: 'Baby', length: 0.235 },
    { id: 'adult', name: 'Adult', length: 0.37 },
    { id: 'massive', name: 'Massive', length: 0.84 },
  ],

  form: (g) => {
    const P = (a: number, b: number, c: number): number => g.per(a, b, c);

    // =====================================================================
    // 1. What changes with size (measured on the three pictures)
    // =====================================================================
    /** Where the body ends and the tail fin begins (the scales run on over the root of the tail). */
    const tailBase = 0.84;
    // The outline: height of the back and of the belly above the snout tip (body lengths).
    const S = [0, 0.025, 0.05, 0.075, 0.1, 0.125, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.82, tailBase];
    const BACK_Y: [number, number, number][] = [
      [0.005, 0.005, 0.005],
      [0.0235, 0.03, 0.0286],
      [0.038, 0.0496, 0.0462],
      [0.051, 0.0656, 0.0613],
      [0.062, 0.0795, 0.0743],
      [0.0706, 0.0917, 0.0868],
      [0.0776, 0.1019, 0.0982],
      [0.089, 0.1184, 0.119],
      [0.096, 0.1296, 0.1319],
      [0.101, 0.1371, 0.1408],
      [0.1044, 0.1424, 0.147],
      [0.1072, 0.1455, 0.1515],
      [0.1065, 0.1445, 0.1515],
      [0.1, 0.137, 0.144],
      [0.092, 0.126, 0.1314],
      [0.083, 0.1157, 0.121],
      [0.0756, 0.1035, 0.1086],
      [0.0667, 0.0907, 0.094],
      [0.0578, 0.0768, 0.0795],
      [0.0508, 0.0688, 0.0717],
      [0.0512, 0.0692, 0.0722],
      [0.0525, 0.0705, 0.0745],
    ];
    const BELLY_Y: [number, number, number][] = [
      [-0.005, -0.005, -0.005],
      [-0.022, -0.02, -0.02],
      [-0.031, -0.0336, -0.0343],
      [-0.034, -0.0389, -0.0379],
      [-0.0374, -0.0437, -0.0431],
      [-0.041, -0.0491, -0.0483],
      [-0.0434, -0.0539, -0.054],
      [-0.0488, -0.0613, -0.0639],
      [-0.0533, -0.0677, -0.0722],
      [-0.0558, -0.0715, -0.0774],
      [-0.0568, -0.0725, -0.0805],
      [-0.0555, -0.0709, -0.08],
      [-0.0535, -0.0675, -0.0765],
      [-0.0485, -0.0605, -0.0705],
      [-0.0419, -0.0496, -0.0613],
      [-0.0369, -0.0373, -0.0478],
      [-0.031, -0.026, -0.0385],
      [-0.0205, -0.0125, -0.0215],
      [-0.0112, 0.0016, -0.0016],
      [-0.0092, 0.0059, 0.0016],
      [-0.0097, 0.0052, 0.0008],
      [-0.0108, 0.0042, -0.002],
    ];
    /** The rear edge of the gill cover. */
    const gill = P(0.205, 0.215, 0.22);
    /** The eye: where (s, y) and its radius. The baby's eye is big for its size. */
    const eyeS = P(0.105, 0.1025, 0.11);
    const eyeY = P(0.031, 0.0445, 0.0455);
    const eyeR = P(0.0215, 0.0183, 0.0168);
    /** The mouth: under the snout, its corner well in front of the eye. */
    const mouthEndS = P(0.064, 0.0715, 0.077);
    const mouthEndY = P(-0.021, -0.0197, -0.02);
    /** The two nostrils on each side, (s, y). */
    const nostrilA: [number, number] = [P(0.055, 0.057, 0.062), P(0.029, 0.041, 0.043)];
    const nostrilB: [number, number] = [P(0.024, 0.025, 0.027), P(0.013, 0.02, 0.02)];

    /** The dorsal fin: its outline [s, height above the back], from the front of its base to the back. */
    const dorsalEdge: Pts = g.per<Pts>(
      [[0.405, 0], [0.42, 0.018], [0.44, 0.044], [0.46, 0.068], [0.48, 0.088], [0.5, 0.103], [0.511, 0.107], [0.516, 0.097], [0.521, 0.07], [0.53, 0.048], [0.54, 0.031], [0.55, 0.017], [0.559, 0.006], [0.565, 0]],
      [[0.403, 0], [0.42, 0.025], [0.44, 0.048], [0.46, 0.069], [0.48, 0.087], [0.5, 0.101], [0.506, 0.104], [0.511, 0.095], [0.517, 0.066], [0.528, 0.038], [0.54, 0.0235], [0.55, 0.012], [0.558, 0]],
      [[0.4, 0], [0.42, 0.031], [0.44, 0.053], [0.46, 0.072], [0.48, 0.0875], [0.492, 0.094], [0.497, 0.084], [0.502, 0.067], [0.51, 0.051], [0.52, 0.037], [0.53, 0.025], [0.54, 0.0135], [0.55, 0]],
    );
    /** The anal fin, [s, depth below the belly]: small, swept, its rear tip hanging free. */
    const analEdge: Pts = g.per<Pts>(
      [[0.645, 0], [0.66, 0.0154], [0.68, 0.035], [0.7, 0.052], [0.711, 0.059], [0.716, 0.046], [0.72, 0.024], [0.728, 0.01], [0.734, 0.004], [0.728, 0]],
      [[0.635, 0], [0.65, 0.0135], [0.67, 0.0345], [0.69, 0.056], [0.704, 0.064], [0.71, 0.065], [0.714, 0.046], [0.719, 0.018], [0.727, 0.009], [0.732, 0.004], [0.725, 0]],
      [[0.64, 0], [0.66, 0.017], [0.68, 0.0395], [0.7, 0.06], [0.711, 0.069], [0.716, 0.05], [0.72, 0.022], [0.729, 0.011], [0.735, 0.004], [0.73, 0]],
    );
    /** The tail: the height of each lobe from the middle of the stalk, where the lobe tips are, and the notch of the fork. */
    const lobeUp = P(0.115, 0.138, 0.137);
    const lobeDown = P(0.115, 0.134, 0.141);
    const tipUpS = P(0.996, 0.995, 1.0);
    const tipDownS = P(0.999, 1.0, 0.995);
    const notchS = P(0.905, 0.912, 0.905);
    const notchY = P(0, -0.001, -0.003);
    /** The pectoral fin's base (y of its two ends), its length; the pelvic fin's front, its length. */
    const pectY = g.per<[number, number]>([-0.012, -0.04], [-0.013, -0.043], [-0.013, -0.044]);
    const pectL = P(0.116, 0.12, 0.124);
    const pelvicS = P(0.442, 0.446, 0.456);
    const pelvicL = P(0.1, 0.118, 0.112);

    // The pattern, class by class.
    /** The baby's soft dark saddles across the back: strength and centres. */
    const saddles = P(1, 0, 0);
    const SADDLE_S = [0.23, 0.293, 0.352, 0.419, 0.489, 0.559, 0.626, 0.699, 0.769, 0.831];
    /** Dark lines along the scale rows: where (up), how dark each one, and how thick. */
    const lineUp = g.per<number[]>([0.12, 0.3, 0.5, 0.68], [0.1, 0.26, 0.45, 0.61, 0.76, 0.88], [0.08, 0.24, 0.4, 0.55, 0.7, 0.84]);
    const lineInk = g.per<number[]>([0.18, 0.3, 0.3, 0.2], [0.35, 1, 1, 0.9, 0.55, 0.3], [0.5, 1, 1, 1, 0.8, 0.55]);
    const lineW = P(0.03, 0.034, 0.024);

    // =====================================================================
    // 2. The solid
    // =====================================================================
    const back: Pts = S.map((s, i) => [s, g.per(...BACK_Y[i])] as [number, number]);
    const belly: Pts = S.map((s, i) => [s, g.per(...BELLY_Y[i])] as [number, number]);
    const top = spline(back);
    const bottom = spline(belly);
    /** Turns a height y at s into the kit's `up` (-1 belly line .. +1 back line). */
    const upOf = (s: number, y: number): number => {
      const t = top(s);
      const b = bottom(s);
      return (2 * y - t - b) / (t - b);
    };
    // From above (from the real fish): a rounded torpedo, about 0.6 as wide as it is deep, the conical
    // head a little broader, the stalk rounder than in most fish.
    const WIDE: Pts = [[0, 0.44], [0.05, 0.41], [0.1, 0.38], [0.2, 0.345], [0.3, 0.325], [0.45, 0.305], [0.6, 0.29], [0.72, 0.29], [0.8, 0.28], [tailBase, 0.17]];
    const width: Pts = WIDE.map(([s, k]) => [s, k * (top(s) - bottom(s))]);

    /** The mouth line: from under the tip of the snout back to the corner, well in front of the eye. */
    const mouthLine: Pts = [
      [0.006, upOf(0.006, -0.0045)],
      [0.02, upOf(0.02, -0.0105)],
      [0.035, upOf(0.035, mix(-0.0105, mouthEndY, 0.45))],
      [0.5 * (0.035 + mouthEndS), upOf(0.5 * (0.035 + mouthEndS), mix(-0.0105, mouthEndY, 0.78))],
      [mouthEndS, upOf(mouthEndS, mouthEndY)],
    ];
    /** The rear edge of the gill cover, throat (up -1) to nape (up +1). */
    const coverEdge: Pts = [
      [-1, gill - 0.05],
      [-0.8, gill - 0.03],
      [-0.45, gill - 0.007],
      [-0.1, gill],
      [0.25, gill - 0.004],
      [0.55, gill - 0.02],
      [0.8, gill - 0.045],
      [1, gill - 0.065],
    ];
    /** The curved bone in front of the gill cover (preopercle): its rear edge at a given up. */
    const preop = (u: number): number => gill - 0.036 - 0.034 * Math.pow(smooth(-0.3, -1, u), 1.3) - 0.026 * smooth(0.35, 1, u);

    /** The tail stalk at the root of the tail fin, measured from its middle. */
    const tailRoot = 0.805;
    const yc = 0.5 * (top(tailBase) + bottom(tailBase));
    const halfStalk = 0.5 * (top(tailRoot) - bottom(tailRoot));
    const stalkOff = 0.5 * (top(tailRoot) + bottom(tailRoot)) - yc;
    // A deep fork: each lobe a long pointed blade, its outer edge almost straight, its inner edge straight
    // from the notch to the tip. The Massive has a bite out of the inner edge of its lower lobe.
    const inner = (t: number): number => t + 0.05 * Math.sin(Math.PI * t);
    const lowInner: Pts = [0.8, 0.55, 0.3].map((t) => [mix(notchS, tipDownS, t), notchY - inner(t) * (lobeDown + notchY)] as [number, number]);
    // The bite, as measured on the Massive's picture (heights above the snout tip): the inner edge of the lower
    // lobe drops in a step about 0.02 deep at s = 0.95 .. 0.96, then runs on to the tip lower than before.
    // (The picture also shows a tiny hook over the step; the kit's fin is too coarse for it.)
    const bite: Pts = (
      [
        [0.99, -0.098],
        [0.98, -0.0845],
        [0.975, -0.0765],
        [0.97, -0.0688],
        [0.963, -0.069],
        [0.959, -0.064],
        [0.956, -0.052],
        [0.953, -0.042],
        [0.95, -0.0364],
        [0.94, -0.0192],
        [0.928, -0.0018],
      ] as Pts
    ).map(([s, y]) => [s, y - yc] as [number, number]);
    const tailEdge: Pts = [
      [tailRoot, stalkOff - halfStalk],
      [0.85, -0.41 * lobeDown],
      [0.9, -0.67 * lobeDown],
      [0.95, -0.9 * lobeDown],
      [tipDownS - 0.012, -0.975 * lobeDown],
      [tipDownS, -lobeDown],
      ...(g.index === 2 ? bite : lowInner),
      [notchS + 0.004, notchY - 0.006],
      [notchS, notchY],
      [notchS + 0.004, notchY + 0.006],
      ...[0.3, 0.55, 0.8].map((t) => [mix(notchS, tipUpS, t), notchY + inner(t) * (lobeUp - notchY)] as [number, number]),
      [tipUpS, lobeUp],
      [tipUpS - 0.012, 0.975 * lobeUp],
      [0.95, 0.9 * lobeUp],
      [0.9, 0.66 * lobeUp],
      [0.85, 0.385 * lobeUp],
      [tailRoot, stalkOff + halfStalk],
    ];

    // ---- fin colours (measured on the pictures): the baby's pale and translucent; from the adult on dark slate
    // grey with darker rays, the tail darkest (near charcoal toward its tips and edge), the paired fins with a
    // paler pinkish base ----
    const DORSAL = finPaint({
      web: P(0xa8a49e, 0x8a8680, 0x7e7a76),
      ray: P(0x6e6862, 0x504a46, 0x46403e),
      base: P(0x767c58, 0x5e6448, 0x50563e),
      edge: P(0x8c8680, 0x625c58, 0x544e4c),
      flesh: 0.12,
      rayShow: 0.8,
      streak: 0.12,
      rayWide: 1.3,
    });
    const TAIL = finPaint({
      web: P(0x8a8480, 0x6c6668, 0x625c5c),
      ray: P(0x5c5652, 0x403a3a, 0x383232),
      base: P(0x9a9894, 0x7e7c7c, 0x726c6c),
      edge: P(0x6e6864, 0x48423f, 0x403a38),
      flesh: 0.1,
      rayShow: 0.85,
      streak: 0.12,
      rayWide: 1.3,
    });
    const PECTORAL = finPaint({
      web: P(0x8c847c, 0x78716c, 0x6e6864),
      ray: P(0x5e5650, 0x443e3a, 0x3e3834),
      base: P(0xc4b2aa, 0xa89890, 0x9c8c84),
      edge: P(0x7a726c, 0x5c5652, 0x56504c),
      flesh: 0.18,
      rayShow: 0.85,
      streak: 0.12,
      rayWide: 1.2,
    });
    const LOWFIN = finPaint({
      web: P(0xaaa4a0, 0x7e7874, 0x76706c),
      ray: P(0x76706a, 0x4a4440, 0x443e3a),
      base: P(0xd0c0b8, 0xb4a49c, 0xa8988e),
      edge: P(0x9a948e, 0x66605c, 0x5c5654),
      flesh: 0.18,
      rayShow: 0.8,
      streak: 0.12,
      rayWide: 1.3,
    });

    // =====================================================================
    // 3. The skin
    // =====================================================================
    const C = srgb;
    const BACK = C(P(0x50563a, 0x46503a, 0x38402e));
    const OLIVE = C(P(0x6c7248, 0x5a6448, 0x505a46));
    const UPPER = C(P(0x9a9c80, 0x8a9690, 0x8e9898));
    const SILVER = C(P(0xc2c6c2, 0xbcc4cc, 0xacb3b8));
    const LOW = C(P(0xb8bec2, 0xd0d1d4, 0xc4c2bc));
    const BELLY = C(P(0xd2cbbc, 0xd0cac4, 0xc6baa6));
    /** The cool blue-silver in the middle of the scales, and the warm yellow glints. */
    const BLUE = C(P(0xa4b8cc, 0xa2b8d0, 0x98aabc));
    const WARM = C(P(0xd8d098, 0xd4cc9c, 0xc8bc8c));
    const SHEEN = C(0xf0f2f2);
    const RIM = C(P(0x6a6658, 0x625e54, 0x58544c));
    /** The scale edges on the upper half: dark, which gives the pictures their contrast. */
    const RIM_DARK = C(P(0x3c4030, 0x30362a, 0x2a2e24));
    const LINE = C(P(0x3a443e, 0x1e2a32, 0x1a242c));
    /** The light middles of the scales on the olive back (yellow-green glints). */
    const BACK_HI = C(P(0x8e9466, 0x84906a, 0x66725a));
    const SADDLE = C(0x41452c);
    const TAIL_ROOT = C(P(0x948e8a, 0x767272, 0x6a6464));
    const net = P(0.6, 0.75, 0.85);
    const G = 900; // fineness of the grain

    const body = (p: BodyPoint): Skin => {
      const sc = p.scale!;
      const { lx, d, aa, id } = sc;
      const s = p.s;
      const h = mix(sc.cup, p.up, 0.5);
      const cloud = fbm(p.x * 9, (p.y + 0.5 * p.z) * 9, 3, 3);
      const cloud2 = fbm(p.x * 26 + 5, (p.y + 0.5 * p.z) * 26, 7, 3);
      const grain = noise3(p.x * G, p.y * G, p.z * G, 3);
      const hh = h + 0.12 * (cloud - 0.5) + 0.06 * (id - 0.5);

      // Bands down the side: olive back, grey-green upper flank, silver middle, pale belly.
      let col: C3 = mixC(LOW, SILVER, smooth(-0.6, 0.0, hh));
      col = mixC(col, UPPER, smooth(0.25, 0.6, hh));
      col = mixC(col, OLIVE, smooth(0.4, 0.72, hh));
      col = mixC(col, BACK, smooth(0.68, 0.95, hh) * (0.8 + 0.4 * (cloud2 - 0.5)));
      col = mixC(col, BELLY, smooth(-0.62, -0.92, hh));
      col = mulC(col, 0.95 + 0.1 * cloud);

      // One scale: one colour decision. Blue-silver in its middle, a warm glint toward its free edge here and there.
      const tone = 0.9 + 0.2 * id + 0.08 * (fbm(lx * 1.5 + id * 31, sc.ly * 1.5 + id * 17, 33, 2) - 0.5);
      col = mulC(col, tone * (0.95 + 0.1 * grain));
      const mid = smooth(0.85, 0.2, d) * smooth(0.75, -0.1, hh) * smooth(-0.95, -0.5, hh);
      col = mixC(col, BLUE, mid * (0.25 + 0.3 * smooth(0.3, 0.8, cloud2 + 0.3 * (id - 0.5))));
      const warm = smooth(0.62, 0.8, fbm(p.x * 14 + 3, (p.y + p.z) * 14, 19, 2) + 0.2 * (id - 0.5)) * smooth(-0.6, 0.2, lx) * smooth(1.0, 0.4, hh);
      col = mixC(col, WARM, warm * 0.35);
      const glint = smooth(0.75, 0.15, d) * smooth(-0.4, 0.5, lx) * smooth(0.55, 0.85, cloud2 + 0.35 * id);
      col = mixC(col, SHEEN, glint * 0.35 * (1 - smooth(0.4, 0.9, hh)));
      // on the olive back each scale has a lighter yellow-green middle, so the scales show there too
      const backness = smooth(0.5, 0.85, hh);
      col = mixC(col, mulC(BACK_HI, 0.85 + 0.3 * id), backness * smooth(0.95, 0.3, d) * smooth(-0.7, 0.3, lx) * (0.1 + 0.2 * cloud2));

      let darkness = 0;
      // The baby's saddles: soft olive-black bars from the back down to the middle of the side.
      if (saddles > 0) {
        const bs = mix(sc.cs, s, 0.45) + 0.004 * (fbm(p.y * 60, s * 20, 41, 2) - 0.5);
        let bar = 0;
        for (const c of SADDLE_S) {
          const w = 0.0068 * (1 + 0.25 * (fbm(c * 50, p.up * 3, 43, 2) - 0.5)) * mix(0.8, 1.1, smooth(0.2, 0.9, h));
          bar = Math.max(bar, smooth(w + 0.0055, w - 0.003, Math.abs(bs - c)));
        }
        const reach = smooth(0.12, 0.55, h + 0.08 * (cloud - 0.5)) * smooth(0.2, 0.26, s) * smooth(0.86, 0.835, s);
        darkness = bar * reach * saddles * (0.8 + 0.2 * id);
        col = mixC(col, mulC(SADDLE, 0.85 + 0.3 * cloud2), darkness * 0.82);
      }

      // Dark lines along the scale rows: a dark dash in the middle of each scale of the row, run together.
      const lh = mix(sc.cup, p.up, 0.5);
      let ink = 0;
      for (let k = 0; k < lineUp.length; k++) {
        const band = smooth(lineW + 0.016, lineW - 0.01, Math.abs(lh - lineUp[k] + 0.012 * (fbm(s * 30, k * 3.1, 47, 2) - 0.5)));
        ink = Math.max(ink, band * lineInk[k]);
      }
      // the lines start behind the gill cover, run to the tail stalk and fade a little between
      ink *= smooth(gill + 0.01, gill + 0.06, s) * smooth(0.84, 0.78, s) * (0.75 + 0.35 * smooth(0.25, 0.7, cloud2 + 0.3 * (id - 0.5)));
      ink = Math.min(1, ink * (0.7 + 0.45 * smooth(1.05, 0.4, d)));
      col = mixC(col, mulC(LINE, 0.85 + 0.3 * id), ink * 0.92);
      darkness = Math.max(darkness, ink);

      // The rim: a thin dark line round the free edge of each scale, a bright line inside it, and the shadow
      // under the rim of the scale in front. The fine net the pictures show all over the side.
      const line = Math.max(0.035, 1.1 * aa);
      const rim = smooth(1 - 1.8 * line - aa, 1 - 0.3 * line, d) * smooth(-0.5, 0.2, lx);
      const bright = smooth(1 - 4.5 * line, 1 - 2.6 * line, d) * smooth(1 - 1.6 * line, 1 - 2.4 * line, d) * smooth(-0.2, 0.4, lx);
      col = mixC(col, SHEEN, bright * 0.12 * net * (1 - 0.6 * smooth(0.6, 1, hh)));
      // (how plain each rim is wanders over the body, so the net does not look like an even tiling)
      const rimK = net * (0.25 + 0.5 * smooth(0.25, 0.75, cloud2 + 0.4 * (id - 0.5))) * (1 - 0.5 * smooth(-0.45, -0.95, hh));
      const upperRim = smooth(0.05, 0.5, hh);
      col = mixC(col, mulC(mixC(RIM, RIM_DARK, upperRim), 0.85 + 0.3 * cloud), Math.min(1, rim * rimK * (1 + 0.9 * upperRim)));
      col = mulC(col, 1 - 0.22 * net * sc.under);

      // The end of the body is the fleshy root of the tail fin: past the stalk it takes the fin's grey, with
      // rays fanning out from the stalk, so the fin seems to start on the stalk as in the pictures.
      const yMid = 0.5 * (top(tailBase) + bottom(tailBase));
      const fan = Math.atan2(p.y - yMid, s - tailRoot + 0.03);
      const rayLine = 0.5 + 0.5 * Math.cos(fan * 60);
      // (the scales run right onto the root of the tail and only give way to rays over its rounded end)
      const finZone = smooth(0.838, 0.864, s + 0.01 * smooth(0.3, 1, Math.abs(p.up)));
      col = mixC(col, mulC(TAIL_ROOT, 0.84 + 0.24 * rayLine), finZone * 0.9);

      const silver = smooth(0.7, 0.2, hh) * (1 - darkness) * (1 - finZone);
      return {
        col,
        h: sc.h * (0.4 + 0.6 * net) * (1 - 0.3 * smooth(-0.7, -1, hh)) * (1 - 0.7 * finZone) + 0.0003 * rayLine * finZone,
        rough: 0.42 - 0.14 * glint - 0.06 * silver + 0.1 * darkness,
        metal: mix(0.1, 0.38, silver) * (1 - 0.3 * rim),
      };
    };

    // ---- the head ----
    const HEAD_TOP = C(P(0x5a6038, 0x545a34, 0x4e5434));
    const SNOUT = C(P(0x727a4e, 0x6a7048, 0x60664a));
    /** The mouth and lower jaw: pinkish grey. */
    const JAW = C(P(0xc0aca0, 0xad9a8d, 0xaa9a8c));
    const SHADE = C(P(0x6a6e66, 0x60666a, 0x56585a));
    /** Where the eye is, as a height up the side. */
    const eyeUp = upOf(eyeS, eyeY);
    const CHEEK = C(P(0xc8ccc8, 0xdee2e4, 0xc0c2c2));
    const CHEEK_BLUE = C(P(0xa8b8c4, 0xb4c4d0, 0xa0acb8));
    const CHEEK_WARM = C(P(0xd0c8a8, 0xd8d0b0, 0xc4bca0));
    const THROAT = C(P(0xd4ccc4, 0xd8d2cc, 0xc8beb2));
    const LIP = C(P(0xd8bab0, 0xccaaa0, 0xb08c86));
    const LIP_DARK = C(P(0x9a7c74, 0x8c6c64, 0x74585a));
    const BONE_LINE = C(P(0x4e4e48, 0x4a4a46, 0x44443e));
    const MEMBRANE = C(P(0xd8c6c0, 0xdcc8c2, 0xccb8b2));
    const mouthUp = spline(mouthLine);
    const coverS = spline(coverEdge);

    /** Small silvery plates on the cheek and gill cover, laid out in the side view (a staggered, jittered grid). */
    const plate = (s: number, y: number, size: number): { d: number; lx: number; id: number } => {
      const i0 = Math.floor(s / size);
      for (let i = i0 - 1; i <= i0 + 1; i++) {
        const off = (i & 1) * 0.5;
        const j0 = Math.floor(y / size - off);
        let best = 9;
        let bl = 0;
        let bid = 0;
        for (let j = j0 - 1; j <= j0 + 1; j++) {
          const id = hash(i, j, 61);
          const cs = (i + 0.5 + 0.3 * (hash(i, j, 62) - 0.5)) * size;
          const cy = (j + 0.5 + off + 0.3 * (id - 0.5)) * size;
          const dx = (s - cs) / (1.05 * size);
          const dy = (y - cy) / (0.8 * size);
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
      const lw = Math.max(0.0011, 1.2 * p.px); // the width of a drawn line
      const cloud = fbm(p.x * 30, (p.y + 0.5 * p.z) * 30, 5, 3);
      const cloud2 = fbm(p.x * 70 + 9, (p.y + 0.5 * p.z) * 70, 15, 3);
      const grain = noise3(p.x * G, p.y * G, p.z * G, 3);
      const edge = coverS(u);
      const pre = preop(u);
      const onCover = smooth(pre - 0.002, pre + 0.002, s);
      // where the olive top of the head gives way to the silver side: low on the snout, just over the eye, then the nape
      // (measured on the pictures: down to the nostrils in front of the eye, round the top half of the eye, then up to the nape)
      const roof = mix(0.02, eyeUp + 0.06, smooth(0.0, eyeS, s)) + (0.66 - eyeUp) * smooth(eyeS, eyeS + 0.06, s) + 0.06 * (cloud - 0.5);

      // The mouth, in heights y: the upper lip a thick pink roll above the line, the lower lip under it.
      const sc = Math.min(s, mouthEndS);
      const half = 0.5 * (top(s) - bottom(s));
      const yM = 0.5 * (top(s) + bottom(s)) + mouthUp(sc) * half;
      const toCorner = smooth(mouthEndS + 0.004, mouthEndS - 0.008, s);
      const LT = P(0.0095, 0.0092, 0.0088) * mix(1, 0.7, smooth(0, mouthEndS, s));
      const dy = y - yM;
      const upLip = smooth(-0.001, 0.0005, dy) * smooth(LT + 0.0015, LT - 0.0005, dy) * toCorner;
      const lowLip = smooth(0.0008, -0.0004, dy) * smooth(-0.7 * LT - 0.0012, -0.7 * LT + 0.0004, dy) * toCorner * smooth(0.016, 0.026, s);
      const lipEdge = Math.max(smooth(lw * 1.6, lw * 0.3, Math.abs(dy - LT)) * toCorner, smooth(lw * 1.6, lw * 0.3, Math.abs(dy + 0.7 * LT)) * toCorner * smooth(0.016, 0.026, s));
      // the snout's tip is pale and fleshy
      const tip = smooth(0.03, 0.008, Math.hypot(s, 0.6 * (y + 0.002)));

      // Colour: silver cheek with blue and warm patches, olive top, pale throat.
      let col: C3 = mixC(CHEEK, CHEEK_BLUE, smooth(0.45, 0.75, cloud) * 0.6);
      col = mixC(col, CHEEK_WARM, smooth(0.55, 0.8, cloud2) * 0.35);
      col = mixC(col, THROAT, smooth(-0.55, -0.9, u) * 0.7);
      col = mixC(col, mixC(SNOUT, HEAD_TOP, smooth(0.02, eyeS, s)), smooth(roof - 0.14, roof + 0.06, u));
      col = mixC(col, HEAD_TOP, smooth(roof, roof + 0.3, u) * 0.85);
      // the mouth and lower jaw, pinkish grey under the lips
      const yJaw = 0.5 * (top(s) + bottom(s)) + mouthUp(Math.min(s, mouthEndS)) * 0.5 * (top(s) - bottom(s));
      const jaw = smooth(0.002, -0.002, y - yJaw) * smooth(mouthEndS + 0.035, mouthEndS + 0.005, s) * smooth(-0.85, -0.6, u + 0.3 * smooth(0.04, 0.0, s));
      col = mixC(col, JAW, jaw * 0.75);
      col = mixC(col, LIP, tip * 0.55);

      // small plates over the cheek and gill cover (the pictures show the head finely mottled, not smooth)
      const plated = smooth(roof - 0.05, roof - 0.25, u) * smooth(0.02, 0.05, s) * (1 - Math.max(upLip, lowLip)) * fine;
      let hs = 0;
      if (plated > 0.01) {
        const pl = plate(s, y, onCover > 0.5 ? 0.0062 : 0.0048);
        const rimW = Math.max(0.1, p.px / 0.005);
        const rimL = smooth(1 - 1.6 * rimW, 1 - 0.3 * rimW, pl.d) * smooth(-0.5, 0.2, pl.lx);
        col = mulC(col, 1 + plated * (0.3 * (pl.id - 0.5) + 0.16 * smooth(0.7, 0.1, pl.d) * smooth(-0.6, 0.4, pl.lx)));
        col = mixC(col, mulC(SHADE, 0.9), rimL * plated * 0.45);
        hs = plated * (0.0003 * smooth(-0.8, 0.9, pl.lx) * (1 - pl.d * pl.d) - 0.00015 * rimL);
      }

      // the lips
      col = mixC(col, mulC(LIP, 0.9 + 0.15 * cloud2), Math.max(upLip, lowLip) * 0.95);
      col = mixC(col, LIP_DARK, lipEdge * 0.5);

      // The gill cover: its dark rim with a thin bright line just in front, the soft membrane behind it low down,
      // the curved preopercle line, and a gentle shine over the cover.
      const inEdge = smooth(-1.02, -0.9, u) * smooth(0.95, 0.75, u);
      const dEdge = s - edge;
      const rimLine = smooth(lw * 2.2, lw * 0.6, Math.abs(dEdge + 0.002)) * inEdge;
      const rimLit = smooth(0.004, 0.001, Math.abs(dEdge + 0.006)) * inEdge;
      const membrane = smooth(-0.004, -0.0005, dEdge) * smooth(0.3, -0.3, u) * inEdge;
      const inPre = smooth(-0.92, -0.75, u) * smooth(0.82, 0.62, u);
      const dPre = s - pre;
      const preLine = smooth(lw * 1.8, lw * 0.4, Math.abs(dPre)) * inPre;
      const preLit = smooth(0.004, 0.001, Math.abs(dPre - 0.003)) * inPre;
      const cx = (s - pre) / Math.max(0.01, edge - pre);
      const dome = onCover * Math.sin(Math.PI * Math.min(1, Math.max(0, cx))) * smooth(-0.85, -0.4, u) * smooth(0.85, 0.4, u);
      col = mixC(col, MEMBRANE, membrane * 0.6);
      // soft dark shading round the eye and along the front of the preopercle
      const eyeD = Math.hypot(s - eyeS, y - eyeY) / eyeR;
      const eyeShade = smooth(2.5, 1.15, eyeD) * (0.7 + 0.3 * cloud);
      const preShade = smooth(-0.016, -0.004, dPre) * smooth(0.001, -0.001, dPre) * inPre;
      col = mixC(col, SHADE, Math.max(eyeShade * 0.45, preShade * 0.35));
      col = mixC(col, BONE_LINE, Math.max(rimLine * 0.85, preLine * 0.55));
      col = mulC(col, (1 + 0.12 * rimLit + 0.08 * preLit + 0.06 * dome) * (0.93 + 0.14 * cloud) * (0.96 + 0.08 * grain * fine));

      const silver = smooth(roof, roof - 0.3, u) * (1 - Math.max(upLip, lowLip, tip));
      return {
        col,
        h: 0.0001 * grain * fine + hs + 0.0012 * dome - 0.0006 * rimLine + 0.0003 * rimLit - 0.0004 * preLine + 0.0003 * preLit + 0.0012 * Math.max(upLip, lowLip) * (1 - lipEdge),
        rough: 0.36 + 0.18 * Math.max(upLip, lowLip, tip) - 0.08 * dome,
        metal: mix(0.08, 0.34, silver),
      };
    };

    return {
      back,
      belly,
      width,
      boxTop: [[0, 2.1], [0.1, 2.15], [0.3, 2.1], [0.6, 2.0], [tailBase, 2.0]],
      boxBelly: [[0, 2.0], [0.1, 2.2], [0.35, 2.3], [0.6, 2.1], [tailBase, 2.0]],
      snout: { len: 0.026, round: 0.62 },
      tailBase,

      head: {
        edge: coverEdge,
        gill: { lift: 0.0026, from: -0.88, to: 0.72 },
        mouth: { line: mouthLine, lip: 0.0016, lipColour: P(0x6a4a46, 0x60423e, 0x56403c), cut: 0.0018 },
        eye: {
          at: [eyeS, upOf(eyeS, eyeY)],
          r: eyeR,
          pupil: 0.52,
          iris: P(0x8c6024, 0x86602a, 0x7c5a2c),
          ring: P(0xdcb460, 0xd8b064, 0xd0a868),
        },
        nostrils: [
          { at: [nostrilA[0], upOf(nostrilA[0], nostrilA[1])], r: P(0.0028, 0.0025, 0.0024) },
          { at: [nostrilB[0], upOf(nostrilB[0], nostrilB[1])], r: P(0.0022, 0.002, 0.0019) },
        ],
      },

      fins: {
        median: [
          {
            name: 'dorsal',
            on: 'back',
            from: dorsalEdge[0][0],
            to: dorsalEdge[dorsalEdge.length - 1][0],
            edge: dorsalEdge,
            rake: 0.32,
            rays: 17,
            thick: 0.005,
            paint: DORSAL,
          },
          {
            name: 'anal',
            on: 'belly',
            from: analEdge[0][0],
            to: analEdge[analEdge.length - 1][0],
            edge: analEdge,
            rake: 0.4,
            rays: 9,
            thick: 0.004,
            paint: LOWFIN,
          },
        ],
        tail: {
          root: tailRoot,
          edge: tailEdge,
          rays: 36,
          thick: 0.007,
          paint: TAIL,
        },
        paired: [
          {
            name: 'pectoral',
            // low behind the gill cover: a long pointed blade lying back along the side, its upper ray the longest
            // (measured on the side view: the base runs steeply down and a little back, the upper edge bows up
            // to the tip, the lower edge runs straight back to it)
            base: [
              [gill + 0.006, upOf(gill + 0.006, pectY[0])],
              [gill + 0.014, upOf(gill + 0.014, pectY[1])],
            ],
            dir: [1, 0.24, 0.22],
            edge: [
              [0, -0.0146],
              [0.02, -0.0172],
              [0.046 * (pectL / 0.116), -0.0158],
              [0.09 * (pectL / 0.116), -0.0098],
              [pectL - 0.005, -0.0035],
              [pectL, 0],
              [0.1 * (pectL / 0.116), 0.0062],
              [0.08 * (pectL / 0.116), 0.0118],
              [0.04, 0.0145],
              [0, 0.0146],
            ],
            rays: 16,
            thick: 0.0025,
            paint: PECTORAL,
          },
          {
            name: 'pelvic',
            // under the dorsal fin: a triangle hanging back and down, its first ray the longest
            base: [
              [pelvicS, -0.93],
              [pelvicS + 0.016, -0.86],
            ],
            dir: [1, -0.6, 0.4],
            edge: [
              [0, -0.006],
              [0.05, -0.012],
              [pelvicL - 0.006, -0.0165],
              [pelvicL, -0.014],
              [0.88 * pelvicL, 0.0],
              [0.72 * pelvicL, 0.016],
              [0.58 * pelvicL, 0.03],
              [0.4 * pelvicL, 0.026],
              [0, 0.008],
            ],
            rays: 10,
            thick: 0.0025,
            paint: LOWFIN,
          },
        ],
      },

      // Large silvery scales: about 56 along the side, 20 to 22 rows round one side (the same scale size in
      // every class, so the deeper fish has more rows). Outer rows broader so the rows look even from the side.
      scales: { along: 56, rows: P(20, 22, 22), from: gill - 0.012, to: tailBase, shrink: 0.22, pinch: -0.2, lap: [1.12, 0.78], relief: 0.02, jitter: 0.16, seed: 9 },
      skin: { head, body },

      // =====================================================================
      // 4. Trophy marks: the Massive's small branching scar behind the pectoral fin
      // =====================================================================
      marks: g.per(
        [],
        [],
        [
          scar([0.366, upOf(0.366, -0.011)], [0.388, upOf(0.388, -0.022)], 0.0026, 0xccc0b8),
          scar([0.388, upOf(0.388, -0.022)], [0.41, upOf(0.41, -0.006)], 0.0024, 0xccc0b8),
          scar([0.386, upOf(0.386, -0.021)], [0.394, upOf(0.394, -0.037)], 0.002, 0xccc0b8),
        ],
      ),
    };
  },
};
