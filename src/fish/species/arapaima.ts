/**
 * Crimsonscale Arapaima (real model: the arapaima or pirarucu, Arapaima gigas).
 * Modelled from the owner's pictures in `reference/arapaima/` (one per class, and the whole plate);
 * `reference/arapaima/notes.md` describes them in words.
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
    { id: 'baby', name: 'Baby', length: 0.75, drawn: 380 },
    { id: 'medium', name: 'Medium', length: 1.3, drawn: 596 },
    { id: 'large', name: 'Large', length: 2.0, drawn: 837 },
    { id: 'massive', name: 'Massive', length: 2.6, drawn: 1042 },
    { id: 'supermassive', name: 'Supermassive', length: 3.2, drawn: 1207 },
  ],

  form: (g) => {
    // =====================================================================
    // 1. What changes with size (measured on the five pictures)
    // =====================================================================
    /** Greatest body depth. The baby is a slim dart; the Supermassive a log. */
    const D = g.per(0.139, 0.15, 0.148, 0.167, 0.198);
    /** Depth of the tail stalk (the baby's is deep for its size). */
    const stalk = g.per(0.072, 0.068, 0.067, 0.074, 0.089);
    /** Where the gill cover ends, and where the dorsal and anal fins start (further back on the young). */
    const gill = g.per(0.225, 0.232, 0.24, 0.24, 0.255);
    const dorsal0 = g.per(0.665, 0.648, 0.622, 0.6, 0.594);
    const anal0 = dorsal0 + 0.028;
    /** Tail fin height and pelvic fin length (the baby has a small tail and long pelvics). */
    const tailH = g.per(0.88, 0.92, 0.96, 1, 1);
    const pelvic = g.per(0.085, 0.07, 0.06, 0.056, 0.055);
    /** Scales: counted along the side, and rows round one side (the painter gives the young fewer, larger scales). */
    const scalesAlong = g.per(29, 30, 31, 33, 34);
    const scaleRows = g.per(8, 8, 9, 10, 10);
    /** Overall darkness of the skin (the baby is a dark olive brown). */
    const tone = g.per(0.74, 0.96, 1, 1, 0.97);
    /** The red: where on the body it starts, where it is at full strength, and how strong it can get. */
    const redFrom = g.per(0.8, 0.56, 0.5, 0.46, 0.42);
    const redFull = g.per(1.1, 1.0, 0.82, 0.74, 0.7);
    const redMost = g.per(0.3, 0.62, 0.95, 1, 1);
    /** How much the red gathers into blotchy patches (old fish). */
    const blotch = g.per(0, 0.1, 0.3, 0.6, 0.7);

    // =====================================================================
    // 2. The solid
    // =====================================================================
    // Side view, y = 0 at the tip of the snout. A long cylinder: the head is
    // a wedge whose forehead climbs in a straight ramp to the nape, the back
    // then runs nearly straight to the dorsal fin, and the body stays deep
    // right to the short, deep tail stalk.
    const mid = 0.053 * D; // height of the middle of the tail stalk
    const back: Pts = [
      [0, 0.1 * D],
      [0.05, 0.14 * D],
      [0.1, 0.22 * D],
      [0.15, 0.33 * D],
      [0.2, 0.43 * D],
      [0.245, 0.5 * D],
      [0.3, 0.535 * D],
      [0.4, 0.568 * D],
      [0.5, 0.568 * D],
      [0.6, 0.555 * D],
      [0.72, 0.455 * D],
      [0.8, 0.375 * D],
      [0.86, mid + 0.6 * stalk],
      [0.905, mid + 0.5 * stalk],
      [0.925, mid + 0.49 * stalk],
    ];
    const belly: Pts = [
      [0, -0.1 * D],
      [0.05, -0.19 * D],
      [0.1, -0.26 * D],
      [0.15, -0.3 * D],
      [0.2, -0.345 * D],
      [0.245, -0.385 * D],
      [0.3, -0.41 * D],
      [0.4, -0.432 * D],
      [0.5, -0.432 * D],
      [0.6, -0.425 * D],
      [0.72, -0.34 * D],
      [0.8, -0.27 * D],
      [0.86, mid - 0.6 * stalk],
      [0.905, mid - 0.5 * stalk],
      [0.925, mid - 0.49 * stalk],
    ];
    // From above (not shown on the plate; from the real fish): a broad flat
    // head, a round trunk nearly as wide as it is deep, flattening to a blade at the tail.
    const width: Pts = [
      [0, 0.13 * D],
      [0.04, 0.21 * D],
      [0.1, 0.3 * D],
      [0.18, 0.37 * D],
      [0.245, 0.41 * D],
      [0.36, 0.44 * D],
      [0.5, 0.43 * D],
      [0.65, 0.35 * D],
      [0.8, 0.22 * D],
      [0.9, 0.13 * D],
      [0.925, 0.115 * D],
    ];

    /** The mouth line: from the middle of the snout's front, sloping back and down to its corner under the eye. */
    const mouthLine: Pts = [
      [0.004, 0.22],
      [0.025, 0.08],
      [0.055, -0.22],
      [0.08, -0.47],
      [0.095, -0.58],
    ];

    // Fins. The dorsal and anal are long, low fringes set far back, their
    // rays swept hard back, ending in rounded lobes that hang over the tail
    // stalk; with the round tail they make one red fringe round the back end.
    const RED_FIN = finPaint({
      web: g.per(0x40261c, 0x5a2a20, 0x64291f, 0x64291f, 0x5e271e),
      ray: g.per(0x6e3524, 0x9a4230, 0xa8442e, 0xa8442e, 0xa2402c),
      base: g.per(0x33271b, 0x48281c, 0x50261c, 0x50261c, 0x4c241b),
      edge: g.per(0x5a2e20, 0x863a2a, 0x8e3a28, 0x8e3a28, 0x883628),
      flesh: 0.2,
      streak: 0.5,
    });
    const TAIL_FIN = finPaint({
      web: g.per(0x58281c, 0x6a2a1e, 0x6e2a1e, 0x6e2a1e, 0x68281e),
      ray: g.per(0x94402a, 0xa8452e, 0xb0462e, 0xb0462e, 0xaa422c),
      base: g.per(0x3c241a, 0x4c261c, 0x54261c, 0x54261c, 0x50241b),
      edge: g.per(0x6a2e20, 0x7c3022, 0x803022, 0x803022, 0x7a2e22),
      flesh: 0.16,
      streak: 0.5,
    });
    const OLIVE_FIN = finPaint({ web: mulHex(0x64502e, tone), ray: mulHex(0x9a7c4a, tone), base: mulHex(0x6e5a36, tone), edge: mulHex(0x4c3e24, tone), flesh: 0.14, streak: 0.4 });

    // =====================================================================
    // 3. The skin
    // =====================================================================
    const K = (hex: number): C3 => mulC(srgb(hex), tone);
    const OLIVE = K(0x4d4c30); // a scale's middle
    const OLIVE_DEEP = K(0x38382a); // its darker mottling
    const BACK = K(0x35321f); // the top of the back
    const FLANK = K(0x6c5a36); // the lower side: warmer and paler
    const BELLY = K(0x9a8558); // the belly line
    const GOLD = K(0x94824a); // the bright line inside a scale's rim
    const RUST = K(0x9a5634); // the same line low on the side and toward the tail
    const RIM = K(0x241f14);
    const RED = srgb(g.per(0x7a3a26, 0xa63c28, 0xae3a28, 0xae3a28, 0xa83626));
    const RED_HOT = srgb(g.per(0x8a4028, 0xc04a30, 0xc8482e, 0xc8482e, 0xc0442c));
    const RED_MIDDLE = K(0x3a2a1c); // the dark middle of a red scale
    const BRONZE = K(0x7c6a34);
    const SHEEN = K(0xb4964a);
    const PLATE = K(0x645e40); // the gill cover: greyer, greener
    const PATINA = K(0x5e6a58);
    const TAN = K(0xb89468);
    const PINK_TAN = K(0xcaa884);
    const FLECK = K(0xb0583c);
    const mouthUp = spline(mouthLine);

    /** How red the scale whose middle is at (s, up) is: 0 = none, 1 = its whole rear half. */
    const redOf = (s: number, upc: number, id: number): number => {
      // the red runs furthest forward on the lower and middle side; the top of the back stays olive longest
      const where = s - 0.14 * smooth(0.2, 0.95, upc) + 0.03 * smooth(0.1, -0.6, upc);
      let r = smooth(redFrom, redFull, where);
      if (r <= 0) return 0;
      // on old fish the red gathers into patches: heavy inside them, back to thin crescents between
      const patch = smooth(0.36, 0.62, fbm(s * 12, upc * 2.6, 19, 2));
      r *= mix(1, 0.35 + 0.95 * patch, blotch);
      r += (id - 0.5) * 0.3 * smooth(0, 0.3, r);
      return Math.min(1, Math.max(0, r)) * redMost;
    };

    const body = (p: BodyPoint): Skin => {
      const sc = p.scale!;
      const { lx, d, aa } = sc;
      const h = mix(sc.cup, p.up, 0.6); // height on the side, part by scale and part by point so bands follow the scales softly
      const onBack = smooth(0.35, 0.95, h);
      const low = smooth(0.05, -0.7, h);
      const onBelly = smooth(-0.62, -0.97, h);

      // One scale: mottled olive, a little lighter toward its rear.
      const mottle = fbm(p.x * 95 + sc.id * 40, (p.y + p.z) * 95, 31, 3);
      let col: C3 = mixC(OLIVE, OLIVE_DEEP, smooth(0.35, 0.7, mottle) * 0.8);
      col = mixC(col, BACK, onBack * 0.75);
      col = mixC(col, FLANK, low * 0.8);
      col = mixC(col, BELLY, onBelly * 0.85);
      const lit = smooth(-0.1, 0.8, lx) * smooth(1.0, 0.5, d * d);
      col = mulC(col, (0.84 + 0.3 * sc.id) * (0.92 + 0.22 * lit));

      // The red: a crescent on the rear rim that widens down the body until it takes the rear half of the scale.
      const red = redOf(sc.cs, sc.cup, sc.id);
      const rear = 0.6 * lx + 0.4 * d;
      if (red > 0) {
        const wide = mix(0.08, 0.62, red * red);
        const cres = smooth(1 - wide - 0.1 - aa, 1 - wide + 0.04, rear) * (0.75 + 0.5 * mottle);
        col = mixC(col, RED_MIDDLE, smooth(0.3, 1, red) * 0.6 * (1 - cres) * (1 - onBelly));
        const hot = mixC(RED, RED_HOT, smooth(1 - wide * 0.5, 1, rear) * 0.7 + 0.3 * red);
        col = mixC(col, mulC(hot, 0.8 + 0.3 * sc.id), Math.min(1, cres) * (0.7 + 0.3 * red) * (1 - 0.4 * onBelly));
      }

      // The rim: a fine bright line (gold above, rust below and toward the tail, red where the scale is red),
      // a thin dark edge, and the shadow this scale lies in under the rim of the one in front.
      const line = Math.max(0.045, 1.1 * aa);
      const bright = smooth(1 - 3.4 * line, 1 - 2 * line, d) * smooth(1 - 0.7 * line, 1 - 1.6 * line, d) * smooth(-0.3, 0.2, lx);
      const rimCol = mixC(mixC(GOLD, RUST, Math.max(low, smooth(0.45, 0.8, sc.cs)) * 0.85), RED_HOT, smooth(0.05, 0.5, red));
      col = mixC(col, rimCol, bright * (0.75 - 0.3 * onBack));
      col = mixC(col, RIM, smooth(1 - line - aa, 1 - 0.3 * line, d) * (0.8 - 0.35 * onBelly));
      col = mulC(col, 1 - (0.5 - 0.2 * onBelly) * sc.under);

      return {
        col,
        h: sc.h * (1 - 0.3 * onBelly),
        rough: 0.52 - 0.1 * lit + 0.06 * onBelly,
        metal: mix(0.3, 0.1, Math.max(onBelly, red * 0.6)),
      };
    };

    const head = (p: BodyPoint): Skin => {
      const { s, up: u } = p;
      const fine = smooth(0.0012, 0.0004, p.px); // 1 where the texture is fine enough to draw small things
      const cloud = fbm(p.x * 30, (p.y + p.z) * 30, 5, 3);
      const grain = noise3(p.x * 240, p.y * 240, p.z * 240, 3);

      // The plates of the head, front to back: the cheek (bronze, gold where the light catches),
      // then behind the arc of the cheek plate's rear edge the gill cover (greyer, with a green bloom).
      const arcS = gill - 0.058 + 0.02 * (1 - (u + 0.05) * (u + 0.05) * 1.6) + 0.003 * (cloud - 0.5);
      const onCover = smooth(arcS - 0.002, arcS + 0.002, s);
      let col: C3 = mixC(BRONZE, SHEEN, smooth(0.3, 0.75, cloud) * 0.55 * smooth(-0.5, 0.2, u));
      col = mixC(col, BACK, smooth(0.6, 1, u) * 0.45);
      const cover = mixC(mixC(PLATE, PATINA, smooth(0.4, 0.7, cloud) * 0.6), BRONZE, smooth(0.25, 0.75, u) * 0.6);
      col = mixC(col, cover, onCover);

      // Pale pinkish tan below: the lips and lower jaw (a long strip under the cheek), the throat,
      // and the lower and rear margin of the gill cover. Flecked with red.
      const jawTop = s < 0.095 ? mouthUp(s) : mix(-0.58, -0.72, smooth(0.095, gill - 0.05, s));
      const jaw = smooth(jawTop + 0.04, jawTop - 0.1, u) * smooth(gill - 0.02, gill - 0.06, s);
      const upperLip = smooth(mouthUp(s) + 0.5, mouthUp(s) + 0.1, u) * smooth(0.1, 0.06, s) * 0.7;
      const margin = smooth(-0.02, -0.004, s - gill + 0.02 * u * u + 0.06 * smooth(-0.3, -1, u)) * smooth(0.5, 0.0, u);
      const pale = Math.min(1, Math.max(jaw, upperLip, margin * 0.8, smooth(-0.72, -0.95, u)));
      col = mixC(col, mixC(TAN, PINK_TAN, smooth(0.3, 0.9, pale) * (0.5 + 0.5 * cloud)), pale * 0.92);
      const fleck = smooth(0.62, 0.74, fbm(p.x * 150, (p.y + p.z) * 150, 41, 2)) * pale * fine;
      col = mixC(col, FLECK, fleck * 0.6);

      // Bone: ridges fanning back from the eye across the cheek, growth lines round the gill cover,
      // small pits on the skull, and the creases between the plates.
      const ex = (s - 0.085) * 9;
      const ey = u - 0.25;
      const ang = Math.atan2(ey, ex);
      const rad = Math.hypot(ex, ey);
      const ridge = (0.5 + 0.5 * Math.sin(ang * 26 + 6 * cloud)) * smooth(0.25, 0.6, rad) * (1 - onCover) * smooth(-0.75, -0.4, u) * smooth(0.07, 0.11, s) * (1 - jaw) * fine;
      const cx = (s - (gill - 0.03)) * 16;
      const cy = u - 0.1;
      const rings = (0.5 + 0.5 * Math.sin(Math.hypot(cx, cy) * 34 + 5 * cloud)) * onCover * smooth(0.25, 0.6, Math.hypot(cx, cy)) * fine;
      const pit = smooth(0.2, 0.1, cells3(p.x * 130, p.y * 130, p.z * 130, 9)[0]) * smooth(0.3, 0.7, u) * fine;
      const arc = Math.abs(s - arcS);
      const along = smooth(-0.85, -0.6, u) * smooth(0.75, 0.5, u);
      const crease = Math.max(smooth(0.002, 0.0006, arc) * along, smooth(0.035, 0.008, Math.abs(u - jawTop)) * smooth(0.09, 0.1, s) * smooth(arcS + 0.004, arcS - 0.004, s));
      const creaseLit = smooth(0.006, 0.002, Math.abs(s - arcS - 0.004)) * along;
      col = mulC(col, (0.9 + 0.2 * cloud) * (0.96 + 0.08 * grain * fine));
      col = mulC(col, 1 - 0.12 * ridge - 0.1 * rings - 0.22 * pit - 0.42 * crease + 0.12 * creaseLit);
      return {
        col,
        h: 0.0001 * grain * fine + 0.0003 * ridge + 0.00025 * rings - 0.0005 * pit - 0.0007 * crease + 0.0005 * creaseLit,
        rough: 0.46 + 0.08 * pale,
        metal: mix(0.3, 0.05, pale),
      };
    };

    return {
      back,
      belly,
      width,
      boxTop: [[0, 2.4], [0.1, 2.8], [0.2, 2.7], [0.32, 2.3], [0.5, 2.15], [0.9, 2.0]],
      boxBelly: [[0, 2.3], [0.25, 2.2], [0.9, 2.0]],
      snout: { len: 0.03, round: 0.5 },
      tailBase: 0.92,

      head: {
        edge: [[-1, gill - 0.1], [-0.75, gill - 0.042], [-0.4, gill - 0.008], [0, gill], [0.4, gill - 0.012], [0.7, gill - 0.04], [1, gill - 0.07]],
        gill: { lift: 0.0055, from: -0.85, to: 0.62 },
        mouth: { line: mouthLine, lip: 0.0058, lipColour: 0xc9a682, cut: 0.0028 },
        eye: { at: [0.081, 0.28], r: g.grow(0.0094, 0.0088), pupil: 0.5, iris: 0x4a3420, ring: 0xc8a050 },
        nostrils: [{ at: [0.05, 0.74], r: 0.0024 }],
      },

      fins: {
        median: [
          {
            name: 'dorsal',
            on: 'back',
            from: dorsal0,
            to: 0.897,
            edge: [[dorsal0, 0], [dorsal0 + 0.03, 0.013], [dorsal0 + 0.1, 0.025], [0.8, 0.037], [0.86, 0.045], [0.89, 0.043], [0.906, 0.031], [0.909, 0.014], [0.897, 0]],
            rake: 0.85,
            rays: 64,
            thick: 0.009,
            paint: RED_FIN,
          },
          {
            name: 'anal',
            on: 'belly',
            from: anal0,
            to: 0.895,
            edge: [[anal0, 0], [anal0 + 0.03, 0.013], [anal0 + 0.09, 0.025], [0.8, 0.038], [0.86, 0.041], [0.89, 0.039], [0.905, 0.028], [0.908, 0.012], [0.895, 0]],
            rake: 0.85,
            rays: 58,
            thick: 0.009,
            paint: RED_FIN,
          },
        ],
        tail: {
          root: 0.9,
          // a round fan, about 0.09 long and 0.145 tall
          edge: [
            [0.9, -0.5 * stalk],
            [0.925, -0.064 * tailH],
            [0.95, -0.0725 * tailH],
            [0.976, -0.066 * tailH],
            [0.993, -0.044 * tailH],
            [1.0, 0],
            [0.993, 0.044 * tailH],
            [0.976, 0.066 * tailH],
            [0.95, 0.0725 * tailH],
            [0.925, 0.064 * tailH],
            [0.9, 0.5 * stalk],
          ],
          rays: 40,
          thick: 0.1 * D,
          paint: TAIL_FIN,
        },
        paired: [
          {
            name: 'pectoral',
            // low on the body right behind the gill cover: a broad rounded paddle pointing back and down
            base: [[gill - 0.008, -0.76], [gill + 0.004, -0.46]],
            dir: [1, -0.62, 0.3],
            edge: [[0, -0.013], [0.04, -0.027], [0.09, -0.031], [0.118, -0.021], [0.126, -0.002], [0.115, 0.014], [0.08, 0.022], [0.035, 0.02], [0, 0.013]],
            rays: 18,
            thick: 0.004,
            paint: OLIVE_FIN,
          },
          {
            name: 'pelvic',
            base: [[0.565, -0.99], [0.576, -0.86]],
            dir: [1, -0.28, 0.2],
            edge: [[0, -0.007], [0.4 * pelvic, -0.013], [0.85 * pelvic, -0.011], [pelvic, 0], [0.8 * pelvic, 0.008], [0.4 * pelvic, 0.009], [0, 0.007]],
            rays: 9,
            thick: 0.003,
            paint: OLIVE_FIN,
          },
        ],
      },

      // Very large scales, about as tall as they are long. `rows` counts right round one side, belly line to
      // back line; the outer rows are made broader (pinch below zero) so that, seen from the side where they
      // are foreshortened, the rows look evenly spaced as on the plate (8 or 9 show on the Supermassive).
      scales: { along: scalesAlong, rows: scaleRows, from: gill - 0.06, to: 0.92, shrink: 0.26, pinch: -0.3 },
      skin: { head, body },

      // =====================================================================
      // 4. Trophy marks: how an angler knows this one fish
      // =====================================================================
      marks: g.per(
        [],
        [],
        [],
        // Massive: one long healed slash across the flank, from upper front to lower back
        [scar([0.452, 0.56], [0.572, -0.24], 0.0062)],
        // Supermassive: scales regrown over an old wound behind the gill cover, and a short scar high on the back
        [regrown([0.3, 0.02], [0.038, 0.36]), scar([0.432, 0.7], [0.462, 0.42], 0.0042)],
      ),
    };
  },
};

/** A colour darkened or lightened as a whole (for fins, which take colours as numbers). */
function mulHex(hex: number, k: number): number {
  const c = (sh: number): number => Math.min(255, Math.round(((hex >> sh) & 255) * k));
  return (c(16) << 16) | (c(8) << 8) | c(0);
}
