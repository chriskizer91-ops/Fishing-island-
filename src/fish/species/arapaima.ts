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
    /** The trunk: how far the back stands above the tip of the snout, and how far the belly hangs below it. */
    const T = g.per(0.081, 0.08, 0.087, 0.1, 0.113);
    const B = g.per(0.06, 0.069, 0.061, 0.064, 0.085);
    /** Greatest body depth. The baby is a slim dart; the Supermassive a log. */
    const D = T + B;
    /** The tail stalk: its depth, and how far its middle sits above the tip of the snout. */
    const stalk = 0.073;
    const mid = g.per(0.01, 0.005, 0.007, 0.011, 0.0165);
    /** Where the gill cover ends. */
    const gill = g.per(0.225, 0.232, 0.24, 0.24, 0.255);
    /** The dorsal and anal fins: where they start (further back on the young), where their rear lobes end, the anal's height. */
    const dorsal0 = g.per(0.655, 0.645, 0.612, 0.6, 0.594);
    const anal0 = dorsal0 + g.per(0, -0.017, 0.025, 0.028, 0.028);
    const finEnd = g.per(0.9, 0.896, 0.915, 0.897, 0.9);
    const analH = g.per(0.72, 0.9, 0.72, 0.7, 1);
    const dorsalH = g.per(1, 0.95, 0.95, 1, 0.96);
    /** How steeply the pectoral fin points down. */
    const pectoralDown = g.per(0.38, 0.4, 0.32, 0.3, 0.38);
    /** Tail fin height and pelvic fin length (the baby has a small tail and long pelvics). */
    const tailH = g.per(0.87, 0.89, 0.91, 0.95, 1);
    const pelvic = g.per(0.075, 0.065, 0.06, 0.056, 0.055);
    /** Scales: counted along the side, and rows round one side. A scale is the same size for the fish's
     *  length in every class (about 1/48 of it), so a deeper fish has more rows, not bigger scales. */
    const scalesAlong = g.per(36, 35, 36, 36, 37);
    const scaleRows = g.per(9, 9, 9, 10, 12);
    /** Overall darkness of the skin (the baby is a dark olive brown). */
    const tone = g.per(0.64, 0.96, 1, 1, 0.97);
    /** The red: where on the body it starts, where it is at full strength, and how strong it can get. */
    const redFrom = g.per(0.5, 0.5, 0.5, 0.44, 0.42);
    const redFull = g.per(1.2, 0.95, 0.82, 0.8, 0.72);
    const redMost = g.per(0.3, 0.7, 0.95, 1, 1);
    /** How much the red gathers into blotchy patches (old fish). */
    const blotch = g.per(0, 0.1, 0.3, 0.6, 0.7);

    // =====================================================================
    // 2. The solid
    // =====================================================================
    // Side view, y = 0 at the tip of the snout. A long cylinder: the head is
    // a wedge whose forehead climbs in a straight ramp to the nape, the back
    // then runs nearly straight to the dorsal fin, and the body stays deep
    // right to the short, deep tail stalk. In the pictures the head and the
    // tail end are the same size (for the fish's length) in every class; only
    // the trunk between them fills out, so the trunk is written with T and B
    // and the two ends mostly with plain numbers.
    const back: Pts = [
      [0, g.per(0.021, 0.019, 0.021, 0.02, 0.016)],
      [0.05, 0.024],
      [0.1, 0.022 + 0.16 * T],
      [0.15, 0.012 + 0.44 * T],
      [0.2, 0.76 * T],
      [0.245, 0.87 * T],
      [0.3, 0.94 * T],
      [0.4, T],
      [0.5, T],
      [0.6, 0.98 * T],
      [0.74, 0.045 + 0.39 * T],
      [0.84, 0.04 + 0.265 * T],
      [0.905, mid + 0.5 * stalk],
      [0.925, mid + 0.5 * stalk],
    ];
    const belly: Pts = [
      [0, -0.014],
      [0.05, -0.033],
      [0.1, -0.03 - 0.2 * B],
      [0.15, -0.02 - 0.45 * B],
      [0.2, -0.012 - 0.64 * B],
      [0.245, -0.006 - 0.8 * B],
      [0.3, -0.95 * B],
      [0.4, -B],
      [0.5, -B],
      [0.6, -0.99 * B],
      [0.74, -0.038 - 0.22 * B],
      [0.84, -0.044],
      [0.905, mid - 0.5 * stalk],
      [0.925, mid - 0.5 * stalk],
    ];
    // From above (not shown on the plate; from the real fish): half the width, as a share of the depth
    // at that place. A broad flat head, a round trunk nearly as wide as it is deep, a blade at the tail.
    const top = spline(back);
    const bottom = spline(belly);
    const WIDE: Pts = [[0, 0.86], [0.04, 0.8], [0.1, 0.68], [0.18, 0.52], [0.245, 0.47], [0.36, 0.44], [0.5, 0.43], [0.65, 0.37], [0.8, 0.33], [0.9, 0.34], [0.925, 0.31]];
    const width: Pts = WIDE.map(([s, k]) => [s, k * (top(s) - bottom(s))]);

    /** The mouth line: from the front of the snout, sloping gently back and down to its corner under the eye. */
    const mouthLine: Pts = [
      [0.004, 0.4],
      [0.02, 0.3],
      [0.05, 0.05],
      [0.075, -0.13],
      [0.093, -0.25],
    ];
    /** The rear edge of the gill cover, from the throat (up -1) to the nape (up +1). */
    const coverEdge: Pts = [
      [-1, gill - 0.1],
      [-0.75, gill - 0.042],
      [-0.4, gill - 0.008],
      [0, gill],
      [0.4, gill - 0.012],
      [0.7, gill - 0.04],
      [1, gill - 0.07],
    ];

    // Fins. The dorsal and anal are long, low fringes set far back, their
    // thick rays swept hard back, ending in rounded lobes just short of the
    // tail; with the round tail they make one dark red fringe round the back end.
    const RED_FIN = finPaint({
      web: g.per(0x2c1a12, 0x32160e, 0x34140c, 0x34140c, 0x32140c),
      ray: g.per(0x662a1a, 0x842816, 0x8c2a16, 0x8c2a16, 0x882816),
      base: g.per(0x2a2016, 0x3a1c14, 0x401c14, 0x401c14, 0x3c1a13),
      edge: g.per(0x4a2018, 0x6a2418, 0x702418, 0x702418, 0x6a2218),
      flesh: 0.16,
      streak: 0.55,
      rayWide: 2.4,
      relief: 0.55,
      rough: 0.78,
    });
    const TAIL_FIN = finPaint({
      web: g.per(0x34160e, 0x36140c, 0x38140c, 0x38140c, 0x36140c),
      ray: g.per(0x862c18, 0x922c16, 0x9a2c16, 0x9a2c16, 0x962a16),
      base: g.per(0x32201a, 0x3c1c14, 0x441c14, 0x441c14, 0x401a13),
      edge: g.per(0x5a2018, 0x6a2218, 0x702218, 0x702218, 0x6a2018),
      flesh: 0.14,
      streak: 0.55,
      rayWide: 2.4,
      relief: 0.55,
      rough: 0.78,
    });
    const OLIVE_FIN = finPaint({ web: mulHex(0x685430, tone), ray: mulHex(0x8a7040, tone), base: mulHex(0x6a5832, tone), edge: mulHex(0x544426, tone), flesh: 0.14, streak: 0.35, rayWide: 1.8, rayShow: 0.55, relief: 0.6, rough: 0.66 });

    // =====================================================================
    // 3. The skin
    // =====================================================================
    const K = (hex: number): C3 => mulC(srgb(hex), tone);
    const K2 = (hex: number): C3 => mulC(srgb(hex), mix(1, tone, 0.35)); // (the pale underside darkens less)
    const OLIVE = K(0x584a1e); // a scale's middle
    const OLIVE_DEEP = K(0x3a3518); // its darker mottling
    const OLIVE_LIGHT = K(0x7e6626); // and its golden patches
    const BACK = K(0x3e3a1c); // the top of the back
    const FLANK = K2(0x9c7c42); // the lower side: warmer and paler
    const BELLY = K2(0xd0aa64); // the belly line
    const GOLD = K2(0xa89044); // the bright line inside a scale's rim
    const RUST = K2(0xb45a2c); // the same line low on the side and toward the tail
    const RIM = K(0x1e1a10);
    const RED = srgb(g.per(0x7a2c1a, 0x962616, 0x9a2414, 0x9a2414, 0x962214));
    const RED_DEEP = srgb(g.per(0x4e2014, 0x621c12, 0x641c12, 0x641c12, 0x601a12));
    const RED_HOT = srgb(g.per(0x9a4024, 0xb83a1e, 0xc03a1c, 0xc03a1c, 0xb8381c));
    const RED_MIDDLE = K(0x33261a); // the dark middle of a red scale
    const TAIL_ROOT = srgb(g.per(0x32201a, 0x3c1c14, 0x441c14, 0x441c14, 0x401a13));
    const BRONZE = K(0x7c5824); // the head: bronze, gold where the light catches, olive patches
    const SHEEN = K(0xa67e34);
    const HEAD_OLIVE = K(0x5c5226);
    const PATINA = K(0x566660); // the grey-green bloom on the gill cover
    const TAN = K2(0xb48c4e); // lips, lower jaw and throat
    const PINK_TAN = K2(0xc09666);
    const FLECK = K(0xa04a30);
    const mouthUp = spline(mouthLine);
    const coverS = spline(coverEdge);
    const G = scalesAlong * 14; // fineness of the grain on a scale

    /** How red the scale whose middle is at (s, up) is: 0 = none, 1 = its whole rear half. */
    const redOf = (s: number, upc: number, id: number): number => {
      // the red runs furthest forward on the lower and middle side; the top of the back stays olive longest
      const where = s - 0.06 * smooth(0.25, 0.95, upc) + 0.03 * smooth(0.1, -0.6, upc);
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
      const { lx, ly, d, aa, id } = sc;
      const h = mix(sc.cup, p.up, 0.5); // height on the side, part by scale and part by point so bands follow the scales softly
      const onBack = smooth(0.45, 1, h);
      const low = smooth(0, -0.75, h);
      const onBelly = smooth(-0.7, -0.98, h);

      // One scale: olive, with darker and golden blotches of its own and a fine grain.
      const blot = fbm(lx * 1.7 + id * 37, ly * 1.7 + id * 11, 31, 3);
      const grain = noise3(p.x * G, p.y * G, p.z * G, 3);
      let col: C3 = mixC(OLIVE, OLIVE_DEEP, smooth(0.42, 0.72, blot) * 0.85);
      col = mixC(col, OLIVE_LIGHT, smooth(0.45, 0.2, blot) * 0.5);
      col = mixC(col, BACK, onBack * 0.25);
      col = mixC(col, FLANK, low * 0.75);
      col = mixC(col, BELLY, onBelly * 0.9 * (1 - 0.6 * smooth(redFrom, redFull, sc.cs))); // (the pale belly fades out under the red)
      const rise = smooth(-0.2, 0.9, lx); // lighter toward the free edge
      col = mulC(col, (0.86 + 0.28 * id) * (0.9 + 0.2 * rise) * (0.92 + 0.16 * grain));

      // The red: a ragged crescent on the rear rim that widens down the body, with splashes further in.
      const red = redOf(sc.cs, sc.cup, id);
      const rear = 0.65 * lx + 0.35 * d;
      if (red > 0) {
        const n = fbm(lx * 2.6 + id * 53, ly * 2.6 + id * 29, 37, 3);
        const inner = 1 - mix(0.05, 0.5, red * red) * (0.45 + 1.1 * n);
        const cres = smooth(inner - 0.08 - 0.5 * aa, inner + 0.05 + 0.5 * aa, rear);
        const splash = smooth(0.58, 0.7, n) * smooth(0.35, 1, red) * 0.6;
        const m = Math.max(cres, splash) * (1 - 0.5 * onBelly);
        col = mixC(col, RED_MIDDLE, Math.max(smooth(0.3, 1, red), smooth(redFrom, redFull, sc.cs)) * 0.62 * (1 - onBelly));
        const hot = mixC(RED_DEEP, RED, smooth(0.2, 0.7, n + 0.5 * (rear - inner)));
        col = mixC(col, mulC(hot, (0.85 + 0.3 * id) * (0.9 + 0.2 * grain)), m * (0.75 + 0.25 * red));
      }

      // The rim: a fine bright line (gold above, rust below and toward the tail, red where the scale is red),
      // a hair-thin dark edge, and the shadow this scale lies in under the rim of the one in front.
      const line = Math.max(0.035, 1.1 * aa);
      const bright = smooth(1 - 4.2 * line, 1 - 2.2 * line, d) * smooth(1 - 0.6 * line, 1 - 1.6 * line, d) * smooth(-0.3, 0.3, lx);
      const rimCol = mixC(mixC(GOLD, RUST, Math.max(low, smooth(0.45, 0.8, sc.cs)) * 0.9), RED_HOT, smooth(0.05, 0.5, red));
      col = mixC(col, rimCol, bright * (0.8 + 0.2 * smooth(-0.2, 0.5, h) - 0.2 * onBack) * (1 - 0.35 * smooth(0.05, 0.15, aa)));
      col = mixC(col, RIM, smooth(1 - line - aa, 1 - 0.2 * line, d) * (0.7 - 0.3 * onBelly));
      col = mulC(col, 1 - (0.42 - 0.15 * onBelly) * sc.under);
      // the last scales darken into the fleshy root of the tail fin
      col = mixC(col, TAIL_ROOT, smooth(0.89, 0.925, p.s) * 0.75);

      return {
        col,
        h: sc.h * (1 - 0.3 * onBelly),
        rough: 0.56 - 0.08 * rise + 0.08 * blot + 0.14 * red,
        metal: mix(0.16, 0.02, Math.max(onBelly, red)),
      };
    };

    const head = (p: BodyPoint): Skin => {
      const { s, up: u } = p;
      const fine = smooth(0.0012, 0.0004, p.px); // 1 where the texture is fine enough to draw small things
      const cloud = fbm(p.x * 26, (p.y + p.z) * 26, 5, 3);
      const cloud2 = fbm(p.x * 60 + 9, (p.y + p.z) * 60, 15, 3);
      const grain = noise3(p.x * 260, p.y * 260, p.z * 260, 3);

      // The plates of the head. `arcS` is the rear edge of the cheek plate, an arc a little ahead of the
      // gill cover's own edge; `jawTop` is the line from the corner of the mouth back along the cheek's
      // lower edge, with the pale lower jaw under it; `roof` is the edge of the flat skull roof.
      const edge = coverS(u);
      const arcS = edge - 0.047 + 0.012 * u * u - 0.003 * (cloud - 0.5);
      const onCover = smooth(arcS - 0.0015, arcS + 0.0015, s);
      const jawTop = s < 0.093 ? mouthUp(s) : mix(-0.25, -0.56, smooth(0.093, gill - 0.07, s));
      const roof = mix(0.5, 0.74, smooth(0.09, gill, s));

      // Bronze, gold where it catches the light, olive patches; the skull roof darker.
      let col: C3 = mixC(BRONZE, SHEEN, smooth(0.35, 0.75, cloud) * 0.6);
      col = mixC(col, HEAD_OLIVE, smooth(0.4, 0.66, cloud2) * 0.7);
      col = mixC(col, BACK, smooth(roof, 1, u) * 0.4);
      // the gill cover: a grey-green bloom across its middle
      col = mixC(col, PATINA, onCover * smooth(0.3, 0.6, cloud2 + 0.3 * cloud) * smooth(-0.65, -0.25, u) * smooth(0.7, 0.2, u) * 0.5);

      // Pale pinkish tan: the lips and lower jaw, the throat, the bottom of the gill cover and a band along its edge.
      const jaw = smooth(jawTop + 0.03, jawTop - 0.08, u) * smooth(arcS + 0.004, arcS - 0.004, s);
      const upperLip = smooth(mouthUp(s) + 0.42, mouthUp(s) + 0.12, u) * smooth(0.1, 0.07, s) * 0.75;
      const band = smooth(edge - 0.011, edge - 0.006, s) * smooth(0.55, 0.1, u);
      const under = onCover * smooth(-0.45, -0.8, u);
      const pale = Math.min(1, Math.max(jaw, upperLip, band * 0.85, under, smooth(-0.8, -0.97, u)));
      col = mixC(col, mixC(TAN, PINK_TAN, smooth(0.3, 0.9, pale) * (0.4 + 0.6 * cloud)), pale * 0.78);
      // flecked and veined with red
      const fleck = smooth(0.64, 0.74, fbm(p.x * 150, (p.y + p.z) * 150, 41, 2)) * pale * fine;
      const vein = smooth(0.04, 0.0, Math.abs(fbm(p.x * 45, (p.y + p.z) * 45, 43, 2) - 0.5)) * Math.max(band, under * 0.6) * fine;
      col = mixC(col, FLECK, Math.min(1, fleck * 0.55 + vein * 0.45));

      // Bone: creases between the plates, wrinkles fanning back across the cheek, growth lines on the
      // gill cover, folds along the lower jaw, and small pits on the skull roof.
      const between = smooth(-0.92, -0.7, u) * smooth(0.9, 0.6, u);
      const crease = Math.max(
        smooth(0.0018, 0.0005, Math.abs(s - arcS)) * between,
        smooth(0.03, 0.008, Math.abs(u - jawTop)) * smooth(0.092, 0.1, s) * (1 - onCover),
        smooth(0.03, 0.008, Math.abs(u - roof)) * smooth(0.095, 0.115, s) * smooth(edge - 0.004, edge - 0.02, s) * 0.7,
      );
      const lit = smooth(0.006, 0.002, Math.abs(s - arcS + 0.004)) * between;
      // the thick lips: a fold above the upper one and below the lower one
      const mu = mouthUp(Math.min(s, 0.093));
      const lipFold = Math.max(smooth(0.09, 0.02, Math.abs(u - mu - 0.36)), 0.6 * smooth(0.12, 0.03, Math.abs(u - mu + 0.46))) * smooth(0.1, 0.086, s) * smooth(0.002, 0.012, s) * fine;
      const ex = (s - 0.085) * 9;
      const ey = u - 0.3;
      const wrinkle = smooth(0.62, 0.9, 0.5 + 0.5 * Math.sin(Math.atan2(ey, ex) * 17 + 9 * cloud)) * smooth(0.3, 0.7, Math.hypot(ex, ey)) * smooth(0.4, 0.62, cloud2 + 0.2) * (1 - onCover) * (1 - jaw) * smooth(roof, roof - 0.15, u) * fine;
      const cx = (s - arcS) * 60;
      const rings = 0.5 * smooth(0.6, 0.92, 0.5 + 0.5 * Math.sin(Math.hypot(cx, u * 2.2 - 0.2) * 9 + 5 * cloud)) * onCover * (1 - band) * fine * 0.7;
      const fold = smooth(0.55, 0.95, 0.5 + 0.5 * Math.sin((u - jawTop) * 26 + 4 * cloud)) * jaw * smooth(0.1, 0.14, s) * fine;
      const pit = smooth(0.2, 0.1, cells3(p.x * 130, p.y * 130, p.z * 130, 9)[0]) * smooth(roof - 0.05, roof + 0.15, u) * fine;
      col = mulC(col, (0.88 + 0.24 * cloud) * (0.95 + 0.1 * grain * fine));
      col = mulC(col, 1 - 0.16 * wrinkle - 0.12 * rings - 0.14 * fold - 0.12 * pit - 0.45 * crease - 0.2 * lipFold + 0.14 * lit);
      return {
        col,
        h: 0.0001 * grain * fine - 0.00035 * wrinkle - 0.00025 * rings - 0.0003 * fold - 0.0001 * pit - 0.0008 * crease - 0.0006 * lipFold + 0.0005 * lit + 0.0006 * band,
        rough: 0.5 + 0.1 * pale,
        metal: mix(0.2, 0.04, pale),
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
        edge: coverEdge,
        gill: { lift: 0.0045, from: -0.85, to: 0.62 },
        mouth: { line: mouthLine, lip: 0.0066, lipColour: mulHex(0xb89466, mix(1, tone, 0.35)), cut: 0.0028 },
        eye: { at: [0.0805, 0.36], r: g.grow(0.0104, 0.0096), pupil: 0.5, iris: 0x3a2616, ring: 0xb08a40 },
        nostrils: [{ at: [0.0525, 0.6], r: 0.0021 }],
      },

      fins: {
        median: [
          {
            name: 'dorsal',
            on: 'back',
            from: dorsal0,
            to: finEnd - 0.012,
            edge: [[dorsal0, 0], [dorsal0 + 0.05, 0.014 * dorsalH], [dorsal0 + 0.1, 0.026 * dorsalH], [dorsal0 + 0.15, 0.035 * dorsalH], [0.86, 0.042 * dorsalH], [finEnd - 0.02, 0.041 * dorsalH], [finEnd - 0.005, 0.031 * dorsalH], [finEnd, 0.015 * dorsalH], [finEnd - 0.012, 0]],
            rake: 1.4,
            rays: 52,
            thick: 0.009,
            paint: RED_FIN,
          },
          {
            name: 'anal',
            on: 'belly',
            from: anal0,
            to: 0.896,
            edge: [[anal0, 0], [anal0 + 0.03, 0.017 * analH], [anal0 + 0.08, 0.03 * analH], [anal0 + 0.13, 0.039 * analH], [0.855, 0.042 * analH], [0.888, 0.04 * analH], [0.903, 0.03 * analH], [0.908, 0.014 * analH], [0.896, 0]],
            rake: 1.4,
            rays: 46,
            thick: 0.009,
            paint: RED_FIN,
          },
        ],
        tail: {
          root: 0.9,
          // a round fan, about 0.09 long and 0.145 tall, its lower half a little the larger
          edge: [
            [0.9, -0.5 * stalk],
            [0.925, -0.073 * tailH],
            [0.95, -0.082 * tailH],
            [0.975, -0.069 * tailH],
            [0.991, -0.047 * tailH],
            [1.0, -0.006],
            [0.991, 0.038 * tailH],
            [0.975, 0.055 * tailH],
            [0.95, 0.0625 * tailH],
            [0.925, 0.057 * tailH],
            [0.9, 0.5 * stalk],
          ],
          rays: 46,
          thick: 0.1 * D,
          paint: TAIL_FIN,
        },
        paired: [
          {
            name: 'pectoral',
            // low on the body right behind the gill cover: a broad rounded paddle pointing back and down
            base: [[gill - 0.012, -0.9], [gill - 0.004, -0.58]],
            dir: [1, -pectoralDown, 0.22],
            edge: [[0, -0.015], [0.035, -0.031], [0.075, -0.036], [0.1, -0.026], [0.108, -0.006], [0.1, 0.012], [0.07, 0.021], [0.035, 0.02], [0, 0.015]],
            rays: 18,
            thick: 0.004,
            paint: OLIVE_FIN,
          },
          {
            name: 'pelvic',
            base: [[0.565, -0.99], [0.576, -0.86]],
            dir: [1, -0.22, 0.15],
            edge: [[0, -0.008], [0.4 * pelvic, -0.016], [0.8 * pelvic, -0.016], [pelvic, -0.004], [0.85 * pelvic, 0.008], [0.4 * pelvic, 0.01], [0, 0.008]],
            rays: 9,
            thick: 0.003,
            paint: OLIVE_FIN,
          },
        ],
      },

      // Very large scales, about as tall as they are long. `rows` counts right round one side, belly line to
      // back line; the outer rows are made broader (pinch below zero) so that, seen from the side where they
      // are foreshortened, the rows look evenly spaced as on the plate (8 or 9 show on the Supermassive).
      scales: { along: scalesAlong, rows: scaleRows, from: gill - 0.06, to: 0.92, shrink: 0.18, pinch: -0.3 },
      skin: { head, body },

      // =====================================================================
      // 4. Trophy marks: how an angler knows this one fish
      // =====================================================================
      marks: g.per(
        [],
        [],
        [],
        // Massive: one long healed slash across the flank, from upper front to lower back
        [scar([0.452, 0.56], [0.572, -0.24], 0.0052)],
        // Supermassive: scales regrown over an old wound behind the gill cover, and a short scar high on the back
        [regrown([0.3, -0.1], [0.04, 0.32]), scar([0.432, 0.7], [0.462, 0.44], 0.0036)],
      ),
    };
  },
};

/** A colour darkened or lightened as a whole (for fins, which take colours as numbers). */
function mulHex(hex: number, k: number): number {
  const c = (sh: number): number => Math.min(255, Math.round(((hex >> sh) & 255) * k));
  return (c(16) << 16) | (c(8) << 8) | c(0);
}
