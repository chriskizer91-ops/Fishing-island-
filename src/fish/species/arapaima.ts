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
    const redMost = g.per(0.4, 0.4, 1, 1, 1);
    /** How much the red gathers into blotchy patches (old fish). */
    const blotch = g.per(0, 0.1, 0.3, 0.75, 0.9);
    /** How strongly each scale's light and dark show (the baby's scales are quiet). */
    const crisp = g.per(0.5, 0.75, 0.9, 1, 1);

    // =====================================================================
    // 2. The solid
    // =====================================================================
    // Side view. The back is nearly straight; the belly carries the depth,
    // deepest at s = 0.40 to 0.50. The head is a wedge: a straight forehead
    // rising gently to the nape, a heavy lower jaw dropping to the throat.
    const up = 0.42 * D; // how far the back is above the axis
    const dn = 0.58 * D; // how far the belly is below it
    const back: Pts = [
      [0, 0.3 * hd],
      [0.05, 0.36 * hd],
      [0.12, 0.43 * hd],
      [0.2, 0.5 * hd],
      [0.3, mix(0.5 * hd, up, 0.75)],
      [0.42, up],
      [0.6, 0.95 * up],
      [0.72, 0.74 * up],
      [0.82, 0.5 * up],
      [0.9, 0.54 * stalk],
      [0.925, 0.52 * stalk],
    ];
    const belly: Pts = [
      [0, 0.16 * hd],
      [0.03, -0.03 * hd],
      [0.08, -0.17 * hd],
      [0.16, -0.36 * hd],
      [0.245, -0.5 * hd],
      [0.33, -mix(0.5 * hd, dn, 0.7)],
      [0.45, -dn],
      [0.58, -0.95 * dn],
      [0.7, -0.72 * dn],
      [0.82, -0.43 * dn],
      [0.9, -0.47 * stalk],
      [0.925, -0.46 * stalk],
    ];
    // From above: a broad flat head, a round trunk (nearly as wide as deep), flattening to a blade at the tail.
    const width: Pts = [
      [0, 0.22 * hd],
      [0.04, 0.34 * hd],
      [0.1, 0.43 * hd],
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
      web: g.per(0x8a3a30, 0xa3342b, 0xb5302a, 0xb5302a, 0xad2c27),
      ray: 0x6e2420,
      base: g.per(0x5a3428, 0x6a2c24, 0x6e2420, 0x6e2420, 0x66201d),
      edge: g.per(0x9a4a3c, 0xc04a3a, 0xcc4a3a, 0xcc4a3a, 0xc4463a),
      flesh: 0.3,
    });
    const OLIVE_FIN = finPaint({ web: 0x8f8650, ray: 0xb9b083, base: 0x7c7646, edge: 0x5c5632, flesh: 0.2, rayShow: 0.7 });

    // =====================================================================
    // 3. The skin
    // =====================================================================
    const OLIVE = srgb(g.per(0x524d34, 0x59603c, 0x5f6b42, 0x5f6b42, 0x5a6540));
    const GOLD = srgb(g.per(0x7d7448, 0x968e55, 0xa39a5c, 0xa39a5c, 0xa0965a));
    const RIM = srgb(0x2f3a26);
    const BACK = srgb(g.per(0x34301f, 0x353a25, 0x363d27, 0x363d27, 0x323824));
    const CREAM = srgb(g.per(0xc4b68e, 0xd2c298, 0xd9c9a0, 0xd9c9a0, 0xd6c59c));
    const RED = srgb(g.per(0x8e3a2c, 0xc23a2c, 0xc8362a, 0xc8362a, 0xc03228));
    const RED_HOT = srgb(g.per(0x9a4030, 0xd2402c, 0xd2402c, 0xd2402c, 0xcc3c2a));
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
      r += blotch * (fbm(s * 13, upc * 2.2, 19, 2) - 0.45) * 1.3 * smooth(0, 0.25, r);
      r += (id - 0.5) * 0.3;
      return Math.min(1, Math.max(0, r)) * redMost;
    };

    const body = (p: BodyPoint): Skin => {
      const sc = p.scale!;
      const { lx, d, aa } = sc;
      const onBack = smooth(0.3, 0.95, mix(sc.cup, p.up, 0.5));
      const onBelly = smooth(-0.3, -0.82, mix(sc.cup, p.up, 0.5));

      // One scale: an olive middle, a golden light toward its rear, a dark rim.
      let col: C3 = mixC(OLIVE, BACK, onBack * 0.8);
      const glow = smooth(-0.1, 0.55, lx) * smooth(1.0, 0.72, d);
      col = mixC(col, mixC(GOLD, OLIVE, onBack * 0.6), glow * 0.85 * crisp);
      col = mulC(col, 0.9 + 0.2 * sc.id);

      // The red: a crescent on the rear rim that widens down the body until the scale is mostly red with a dark middle.
      const red = redOf(sc.cs, sc.cup, sc.id);
      if (red > 0) {
        const wide = mix(0.1, 0.95, red * red);
        const cres = smooth(1 - wide - 0.12 - aa, 1 - wide * 0.7, d) * smooth(-0.55, 0.05, lx + 0.6 * red);
        col = mixC(col, RED_MIDDLE, smooth(0.5, 1, red) * 0.6 * (1 - cres));
        col = mixC(col, mixC(RED, RED_HOT, red), cres * (0.55 + 0.45 * red));
      }

      // The belly: cream, the scales still there but faint.
      const belly = mulC(CREAM, 1 - 0.1 * smooth(0.6, 1, d) + 0.05 * glow);
      col = mixC(col, mixC(belly, mixC(RED, CREAM, 0.45), red * 0.55 * smooth(0.55, 1, d)), onBelly);

      // The thin dark rim, and the shadow this scale lies in under the one in front.
      const rim = smooth(1 - 0.085 - aa, 1 - 0.02, d) * (1 - 0.65 * onBelly);
      col = mixC(col, RIM, rim * 0.8 * mix(0.6, 1, crisp));
      col = mulC(col, 1 - (0.5 - 0.3 * onBelly) * sc.under * mix(0.6, 1, crisp));

      return {
        col,
        h: sc.h * mix(0.75, 1, crisp) * (1 - 0.35 * onBelly),
        rough: 0.46 - 0.14 * glow + 0.1 * onBelly,
        metal: mix(0.42, 0.1, Math.max(onBelly, red * 0.5)),
      };
    };

    const head = (p: BodyPoint): Skin => {
      const { s, up: u } = p;
      // Olive bronze, darker on top, with a golden sheen on the cheek and crown.
      let col: C3 = mixC(BRONZE, BACK, smooth(0.55, 1, u) * 0.55);
      const cheek = smooth(0.09, 0.16, s) * smooth(0.6, 0.2, u) * smooth(-0.5, -0.1, u);
      const crown = smooth(0.25, 0.7, u) * smooth(1.0, 0.75, u) * smooth(0.02, 0.1, s);
      const cloud = fbm(p.x * 26, p.y * 26 + p.z * 26, 5, 3);
      col = mixC(col, SHEEN, Math.min(1, cheek * 0.75 + crown * 0.4) * (0.45 + 0.6 * cloud) * mix(0.6, 1, crisp));
      // Pale pinkish tan below: the lower jaw, the throat, the lower edge of the gill cover.
      const jaw = smooth(mouthUp(s) - 0.02, mouthUp(s) - 0.5, u) * smooth(0.15, 0.085, s);
      const low = Math.max(smooth(-0.3, -0.75, u), jaw);
      col = mixC(col, mixC(TAN, PINK_TAN, smooth(0.3, 1, low)), low * 0.92);

      // Bone: plates with fine wrinkles and pits, and ridges fanning across the gill cover.
      const wr = noise3(p.x * 75, p.y * 150, p.z * 75, 3);
      const wrinkle = smooth(0.42, 0.5, wr) * smooth(0.58, 0.5, wr);
      const pit = smooth(0.3, 0.12, cells3(p.x * 150, p.y * 150, p.z * 150, 9)[0]) * smooth(-0.2, 0.3, u);
      const fan = Math.atan2(p.y - 0.01, 0.5 - 0.12 - p.x);
      const ridges = (0.5 + 0.5 * Math.sin(fan * 34 + 3 * cloud)) * smooth(0.12, 0.2, s) * smooth(-0.6, -0.2, u) * smooth(0.75, 0.4, u);
      const soft = smooth(0.0012, 0.0004, p.px); // only where the texture is fine enough to draw it
      col = mulC(col, 1 - (0.16 * wrinkle + 0.2 * pit + 0.1 * ridges) * soft * (1 - 0.5 * low));
      col = mulC(col, 0.92 + 0.16 * cloud);
      return {
        col,
        h: (0.0005 * wr - 0.0005 * wrinkle - 0.0006 * pit + 0.00045 * ridges) * soft,
        rough: 0.42 + 0.12 * low - 0.08 * cheek,
        metal: mix(0.36, 0.06, low),
      };
    };

    return {
      back,
      belly,
      width,
      boxTop: [[0, 2.6], [0.1, 3.2], [0.2, 3.0], [0.32, 2.4], [0.5, 2.2], [0.9, 2.0]],
      boxBelly: [[0, 2.3], [0.25, 2.2], [0.9, 2.0]],
      snout: { len: 0.035, round: 0.55 },
      tailBase: 0.925,

      head: {
        edge: [[-1, 0.15], [-0.75, 0.205], [-0.4, 0.238], [0, 0.245], [0.4, 0.236], [0.7, 0.215], [1, 0.195]],
        gill: { lift: 0.0055, from: -0.85, to: 0.6 },
        mouth: { line: mouthLine, lip: 0.0052, lipColour: 0xd8b99a, cut: 0.0028 },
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
            rays: 34,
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
            rays: 30,
            thick: 0.012,
            paint: RED_FIN,
          },
        ],
        tail: {
          root: 0.9,
          // a small round fan, about 0.085 long and 0.14 tall
          edge: [[0.9, -0.5 * stalk], [0.93, -0.058 * fin], [0.96, -0.07 * fin], [0.986, -0.05 * fin], [1.0, 0], [0.986, 0.05 * fin], [0.96, 0.07 * fin], [0.93, 0.058 * fin], [0.9, 0.5 * stalk]],
          rays: 22,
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
            rays: 12,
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

      // Very large scales: about 32 from the gill cover to the tail, 9 rows from belly to back.
      scales: { along: 34, rows: 9, from: 0.195, to: 0.925, shrink: 0.2, pinch: 0.15, relief: 0.055 },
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
