/**
 * Crimsonscale Arapaima (real model: the arapaima or pirarucu, Arapaima gigas).
 * Modelled from the owner's plate as described in `reference/arapaima.md`.
 *
 * THE PATTERN FOR A SPECIES FILE (copy this file to start a new fish):
 *   1. `classes`: the size classes, smallest first, with real lengths.
 *   2. `form(g)`: ONE description of the fish. Where the classes differ, write
 *      `g.per(a, b, c, d, e)` (one value per class) or `g.grow(small, big)`.
 *      Read the top of `../form.ts` for how places are measured (s, y, up).
 *   3. Inside `form`, in this order: numbers that change with size; the solid
 *      (outlines, head, fins); the skin painters; trophy marks.
 *   4. Add the fish to `index.ts`, then look at it: `node tools/fish-look.mjs arapaima`.
 */
import { cells3, fbm, mix, mixC, mulC, noise3, smooth, spline, srgb, type C3, type Pts } from '../paintkit';
import { regrown, scar, type BodyPoint, type Skin, type SpeciesDef } from '../form';
import { finPaint } from '../skin';

export const ARAPAIMA: SpeciesDef = {
  name: 'Crimsonscale Arapaima',
  classes: [
    { id: 'baby', name: 'Baby', length: 0.75, drawn: 375 },
    { id: 'medium', name: 'Medium', length: 1.3, drawn: 595 },
    { id: 'large', name: 'Large', length: 2.0, drawn: 835 },
    { id: 'massive', name: 'Massive', length: 2.6, drawn: 1040 },
    { id: 'supermassive', name: 'Supermassive', length: 3.2, drawn: 1207 },
  ],

  form: (g) => {
    // =====================================================================
    // 1. What changes with size
    // =====================================================================
    /** Greatest body depth (the plate: a slim dart growing into a log). */
    const D = g.per(0.12, 0.14, 0.155, 0.18, 0.21);
    /** Depth of the head at the gill cover: heads grow slower than bodies. */
    const hd = 0.036 + 0.52 * D;
    /** Depth of the tail stalk. */
    const stalk = g.per(0.044, 0.048, 0.052, 0.056, 0.06);
    /** Fin height, as a share of the full-grown fin. */
    const fin = g.per(0.68, 0.8, 0.9, 1, 1);
    /** Where the dorsal and anal fins start (further back on the baby). */
    const dorsal0 = g.per(0.66, 0.625, 0.605, 0.6, 0.6);
    const anal0 = g.per(0.685, 0.65, 0.635, 0.63, 0.63);
    /** The red: where on the body it starts, where it is at full strength, and how strong it can get. */
    const redFrom = g.per(0.86, 0.6, 0.5, 0.45, 0.4);
    const redFull = g.per(1.0, 1.02, 0.8, 0.7, 0.64);
    const redMost = g.per(0.45, 0.55, 1, 1, 1);
    /** How much the red gathers into blotchy patches (old fish). */
    const blotch = g.per(0, 0.1, 0.3, 0.75, 0.9);
    /** How strongly each scale's light and dark show (the baby's scales are quiet). */
    const crisp = g.per(0.5, 0.75, 0.9, 1, 1);

    // =====================================================================
    // 2. The solid
    // =====================================================================
    // Side view. A torpedo: the back is nearly straight from the nape to the
    // dorsal fin, the belly a long shallow curve, deepest at s = 0.40 to 0.50.
    // The head is a wedge: a straight forehead rising gently to the nape, a
    // heavy lower jaw dropping to the throat.
    const up = 0.47 * D; // how far the back is above the axis
    const dn = 0.53 * D; // how far the belly is below it
    const back: Pts = [
      [0, 0.3 * hd],
      [0.05, 0.36 * hd],
      [0.12, 0.44 * hd],
      [0.2, 0.53 * hd],
      [0.3, mix(0.56 * hd, up, 0.8)],
      [0.42, up],
      [0.6, 0.96 * up],
      [0.72, 0.78 * up],
      [0.82, 0.52 * up],
      [0.9, 0.52 * stalk],
      [0.925, 0.5 * stalk],
    ];
    const belly: Pts = [
      [0, -0.1 * hd],
      [0.03, -0.19 * hd],
      [0.08, -0.28 * hd],
      [0.16, -0.37 * hd],
      [0.245, -0.44 * hd],
      [0.33, -mix(0.44 * hd, dn, 0.72)],
      [0.45, -dn],
      [0.58, -0.96 * dn],
      [0.7, -0.76 * dn],
      [0.82, -0.47 * dn],
      [0.9, -0.5 * stalk],
      [0.925, -0.5 * stalk],
    ];
    // From above: a broad flat head, a round trunk (nearly as wide as deep), flattening to a blade at the tail.
    const width: Pts = [
      [0, 0.2 * hd],
      [0.04, 0.31 * hd],
      [0.1, 0.42 * hd],
      [0.18, 0.5 * hd],
      [0.245, 0.53 * hd],
      [0.36, 0.44 * D],
      [0.5, 0.43 * D],
      [0.65, 0.33 * D],
      [0.8, 0.2 * D],
      [0.9, 0.115 * D],
      [0.925, 0.1 * D],
    ];

    /** The mouth line: from the top front of the snout back and down to its corner under the eye. */
    const mouthLine: Pts = [
      [0.005, 0.95],
      [0.02, 0.72],
      [0.045, 0.42],
      [0.075, 0.08],
      [0.095, -0.12],
    ];

    // Fins. The long low dorsal and anal sit far back and end in rounded
    // lobes that hang over the tail stalk; with the small round tail they
    // make one red fringe round the back end of the fish.
    const RED_FIN = finPaint({
      web: g.per(0x74342c, 0x98322a, 0xab2e28, 0xab2e28, 0xa42a25),
      ray: g.per(0x4e2620, 0x64221e, 0x68221e, 0x68221e, 0x621e1b),
      base: g.per(0x4c3024, 0x622a22, 0x6a2420, 0x6a2420, 0x62201d),
      edge: g.per(0x84463a, 0xb44436, 0xc04638, 0xc04638, 0xb84236),
      flesh: 0.3,
    });
    const OLIVE_FIN = finPaint({ web: 0x8f8650, ray: 0xb9b083, base: 0x7c7646, edge: 0x5c5632, flesh: 0.2, rayShow: 0.7 });

    // =====================================================================
    // 3. The skin
    // =====================================================================
    const OLIVE = srgb(g.per(0x4b4631, 0x555a3a, 0x5c6740, 0x5c6740, 0x56603d));
    const GOLD = srgb(g.per(0x696240, 0x8e8752, 0x9f965a, 0x9f965a, 0x998f56));
    const RIM = srgb(0x2f3a26);
    const BACK = srgb(g.per(0x34301f, 0x353a25, 0x363d27, 0x363d27, 0x323824));
    const CREAM = srgb(g.per(0xa59b78, 0xcbbc93, 0xd6c69d, 0xd6c69d, 0xd2c199));
    const RED = srgb(g.per(0x7c3428, 0xb83428, 0xbe3228, 0xbe3228, 0xb62e26));
    const RED_HOT = srgb(g.per(0x883a2c, 0xc83c2a, 0xc83c2a, 0xc83c2a, 0xc23828));
    const RED_MIDDLE = srgb(0x4a4a30);
    const BRONZE = srgb(g.per(0x5c5a36, 0x66663a, 0x6b6a3a, 0x6b6a3a, 0x67663a));
    const SHEEN = srgb(0xb89a4e);
    const TAN = srgb(0xc9a57c);
    const PINK_TAN = srgb(0xd8b99a);
    const mouthUp = spline(mouthLine);

    /** How red the scale whose middle is at (s, up) is: 0 = none, 1 = mostly red. */
    const redOf = (s: number, upc: number, id: number): number => {
      // the red runs furthest forward on the lower and middle side; the top of the back stays olive longest
      const where = s - 0.17 * smooth(0.15, 0.95, upc) - 0.04 * smooth(-0.65, -1, upc);
      let r = smooth(redFrom, redFull, where);
      if (r <= 0) return 0;
      // on old fish the red gathers into patches: solid inside them, back to thin crescents between
      const patch = smooth(0.38, 0.6, fbm(s * 11, upc * 2.4, 19, 2));
      r *= mix(1, 0.25 + 1.1 * patch, blotch);
      r += (id - 0.5) * 0.3 * smooth(0, 0.3, r);
      return Math.min(1, Math.max(0, r)) * redMost;
    };

    const body = (p: BodyPoint): Skin => {
      const sc = p.scale!;
      const { lx, d, aa } = sc;
      const onBack = smooth(0.25, 0.92, mix(sc.cup, p.up, 0.5));
      const onBelly = smooth(-0.3, -0.82, mix(sc.cup, p.up, 0.5));

      // One scale: an olive middle that lightens to gold toward its rear, a
      // fine pale line just inside its rim, then the thin dark rim itself.
      let col: C3 = mixC(OLIVE, BACK, onBack * 0.85);
      const glow = smooth(0.0, 0.75, lx) * smooth(1.0, 0.55, d * d);
      col = mixC(col, mixC(GOLD, OLIVE, onBack * 0.55), glow * 0.75 * crisp);
      col = mulC(col, 0.88 + 0.24 * sc.id);

      // The red: a crescent on the rear rim that widens down the body until the scale is mostly red with a dark middle.
      const red = redOf(sc.cs, sc.cup, sc.id);
      if (red > 0) {
        const wide = mix(0.1, 0.78, red * red);
        const cres = smooth(1 - wide - 0.09 - aa, 1 - wide + 0.05, 0.6 * lx + 0.4 * d);
        col = mixC(col, RED_MIDDLE, smooth(0.4, 1, red) * 0.75 * (1 - cres));
        const hot = mixC(RED, RED_HOT, red * (0.5 + 0.5 * glow));
        col = mixC(col, mulC(hot, 0.8 + 0.22 * sc.id), cres * (0.65 + 0.35 * red));
      }

      // The belly: cream, the scales still there but faint.
      const belly = mulC(CREAM, 0.97 + 0.06 * glow);
      col = mixC(col, mixC(belly, mixC(RED, CREAM, 0.5), red * 0.5 * smooth(0.5, 1, d)), onBelly);

      // The rim and the shadow this scale lies in, under the rim of the one in front.
      const quiet = mix(0.55, 1, crisp) * (1 - 0.6 * onBelly);
      const line = Math.max(0.05, 1.1 * aa);
      col = mulC(col, 1 + 0.2 * quiet * smooth(1 - 3.2 * line, 1 - 1.7 * line, d) * smooth(1 - 0.8 * line, 1 - 1.5 * line, d) * smooth(-0.2, 0.3, lx));
      col = mixC(col, RIM, smooth(1 - line - aa, 1 - 0.3 * line, d) * 0.85 * quiet);
      col = mulC(col, 1 - 0.55 * sc.under * quiet);

      return {
        col,
        h: sc.h * mix(0.75, 1, crisp) * (1 - 0.35 * onBelly),
        rough: 0.5 - 0.12 * glow + 0.08 * onBelly,
        metal: mix(0.34, 0.08, Math.max(onBelly, red * 0.6)),
      };
    };

    const head = (p: BodyPoint): Skin => {
      const { s, up: u } = p;
      // Olive bronze, darker on top, with a golden sheen on the cheek and crown.
      let col: C3 = mixC(BRONZE, BACK, smooth(0.5, 1, u) * 0.6);
      const cheek = smooth(0.09, 0.17, s) * smooth(0.65, 0.2, u) * smooth(-0.55, -0.1, u);
      const crown = smooth(0.25, 0.7, u) * smooth(1.0, 0.78, u) * smooth(0.02, 0.1, s);
      const cloud = fbm(p.x * 26, p.y * 26 + p.z * 26, 5, 3);
      col = mixC(col, SHEEN, Math.min(1, cheek * 0.7 + crown * 0.35) * (0.4 + 0.7 * cloud) * mix(0.6, 1, crisp));
      // Pale pinkish tan below: the lower jaw, the throat, the lower edge of the gill cover.
      const jaw = smooth(mouthUp(s) + 0.02, mouthUp(s) - 0.45, u) * smooth(0.16, 0.09, s);
      const low = Math.max(smooth(-0.35, -0.8, u), jaw);
      col = mixC(col, mixC(TAN, PINK_TAN, smooth(0.35, 1, low)), low * 0.9);

      // Bone, where the texture is fine enough to draw it: a fine grain, small
      // pits on the skull, ridges fanning over the gill cover, and the crease
      // of the cheek plate curving down behind the eye.
      const fine = smooth(0.0012, 0.0004, p.px);
      const grain = noise3(p.x * 260, p.y * 260, p.z * 260, 3);
      const pit = smooth(0.2, 0.1, cells3(p.x * 130, p.y * 130, p.z * 130, 9)[0]) * smooth(0.15, 0.6, u) * fine;
      const fa = Math.atan2(u - 0.3, (s - 0.165) * 14);
      const fr = Math.hypot(u - 0.3, (s - 0.165) * 14);
      const fan = (0.5 + 0.5 * Math.sin(fa * 38 + 9 * cloud)) * (0.4 + 0.6 * noise3(p.x * 60, p.y * 60, p.z * 60, 13)) * smooth(0.15, 0.5, fr) * smooth(0.17, 0.2, s) * smooth(-0.75, -0.4, u) * smooth(0.6, 0.35, u) * fine;
      const cs = 0.15 + 0.035 * (u + 0.15) * (u + 0.15) + 0.004 * (cloud - 0.5);
      const along = smooth(-0.8, -0.55, u) * smooth(0.55, 0.3, u);
      const crease = smooth(0.0022, 0.0006, Math.abs(s - cs)) * along;
      const creaseLit = smooth(0.006, 0.002, Math.abs(s - cs + 0.004)) * along;
      col = mulC(col, (0.93 + 0.14 * cloud) * (0.97 + 0.06 * grain * fine));
      // faint wrinkles across the cheek and crown
      const wr = noise3(p.x * 55, p.y * 160, p.z * 55, 17);
      const wrinkle = smooth(0.25, 0.5, wr) * smooth(0.75, 0.5, wr) * Math.max(cheek, crown) * fine;
      col = mulC(col, 1 - (0.22 * pit + 0.08 * fan + 0.09 * wrinkle) * (1 - 0.5 * low) - 0.22 * crease + 0.06 * creaseLit);
      return {
        col,
        h: 0.00012 * grain * fine - 0.0005 * pit + 0.00025 * fan - 0.0003 * wrinkle - 0.0006 * crease + 0.0004 * creaseLit,
        rough: 0.44 + 0.1 * low - 0.08 * cheek,
        metal: mix(0.3, 0.05, low),
      };
    };

    return {
      back,
      belly,
      width,
      boxTop: [[0, 2.5], [0.1, 2.9], [0.2, 2.8], [0.32, 2.4], [0.5, 2.2], [0.9, 2.0]],
      boxBelly: [[0, 2.3], [0.25, 2.2], [0.9, 2.0]],
      snout: { len: 0.038, round: 0.5 },
      tailBase: 0.925,

      head: {
        edge: [[-1, 0.15], [-0.75, 0.205], [-0.4, 0.238], [0, 0.245], [0.4, 0.236], [0.7, 0.215], [1, 0.195]],
        gill: { lift: 0.0055, from: -0.85, to: 0.6 },
        mouth: { line: mouthLine, lip: 0.0036, lipColour: 0xe2c8ac, cut: 0.0022 },
        eye: { at: [0.08, 0.42], r: g.grow(0.0105, 0.008), pupil: 0.5, iris: 0x2b2618, ring: 0xd0b060 },
        nostrils: [
          { at: [0.027, 0.93], r: 0.0021 },
          { at: [0.043, 0.9], r: 0.0024 },
        ],
      },

      fins: {
        median: [
          {
            name: 'dorsal',
            on: 'back',
            from: dorsal0,
            to: 0.895,
            edge: [[dorsal0, 0], [dorsal0 + 0.012, 0.028 * fin], [dorsal0 + 0.05, 0.044 * fin], [0.8, 0.053 * fin], [0.875, 0.06 * fin], [0.905, 0.054 * fin], [0.918, 0.034 * fin], [0.914, 0.012 * fin], [0.895, 0]],
            rake: 0.3,
            rays: 46,
            thick: 0.012,
            paint: RED_FIN,
          },
          {
            name: 'anal',
            on: 'belly',
            from: anal0,
            to: 0.89,
            edge: [[anal0, 0], [anal0 + 0.012, 0.028 * fin], [anal0 + 0.05, 0.044 * fin], [0.8, 0.053 * fin], [0.872, 0.06 * fin], [0.902, 0.054 * fin], [0.915, 0.034 * fin], [0.91, 0.012 * fin], [0.89, 0]],
            rake: 0.3,
            rays: 42,
            thick: 0.012,
            paint: RED_FIN,
          },
        ],
        tail: {
          root: 0.9,
          // a small round fan, about 0.085 long and 0.14 tall
          edge: [[0.9, -0.5 * stalk], [0.93, -0.058 * fin], [0.96, -0.07 * fin], [0.986, -0.05 * fin], [1.0, 0], [0.986, 0.05 * fin], [0.96, 0.07 * fin], [0.93, 0.058 * fin], [0.9, 0.5 * stalk]],
          rays: 28,
          thick: 0.09 * D,
          paint: RED_FIN,
        },
        paired: [
          {
            name: 'pectoral',
            // low on the body right behind the gill cover: a rounded paddle pointing back and down
            base: [[0.252, -0.68], [0.258, -0.42]],
            dir: [1, -0.4, 0.3],
            edge: [[0, -0.012], [0.035 * fin, -0.024], [0.078 * fin, -0.027], [0.104 * fin, -0.017], [0.11 * fin, 0], [0.1 * fin, 0.014], [0.065 * fin, 0.02], [0.03 * fin, 0.018], [0, 0.012]],
            rays: 15,
            thick: 0.004,
            paint: OLIVE_FIN,
          },
          {
            name: 'pelvic',
            base: [[0.575, -0.99], [0.582, -0.84]],
            dir: [1, -0.45, 0.22],
            edge: [[0, -0.007], [0.02 * fin, -0.013], [0.042 * fin, -0.012], [0.05 * fin, 0], [0.04 * fin, 0.009], [0.02 * fin, 0.01], [0, 0.007]],
            rays: 7,
            thick: 0.003,
            paint: OLIVE_FIN,
          },
        ],
      },

      // Very large scales: about 32 along the side from the gill cover to the tail. Rows are counted right round
      // one side, belly line to back line; in the side view the outer rows are foreshortened and 8 or 9 show.
      // (The slim baby is given fewer rows so its scales keep their shape.)
      scales: { along: 34, rows: g.per(8, 9, 10, 11, 12), from: 0.195, to: 0.925, shrink: 0.2, pinch: 0.12 },
      skin: { head, body },

      // =====================================================================
      // 4. Trophy marks: how an angler knows this one fish
      // =====================================================================
      marks: g.per(
        [],
        [],
        [],
        // Massive: one long healed slash on the upper flank
        [scar([0.47, 0.4], [0.57, -0.1], 0.0075)],
        // Supermassive: scales regrown over an old wound behind the gill cover, and a short scar high on the back
        [regrown([0.3, -0.22], [0.04, 0.34]), scar([0.432, 0.84], [0.468, 0.6], 0.0055)],
      ),
    };
  },
};
