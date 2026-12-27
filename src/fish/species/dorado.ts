/**
 * Gilded River Dorado (real model: the golden dorado, Salminus brasiliensis).
 * Modelled from the owner's pictures in `reference/dorado/` (one per class).
 *
 * The pictures show: a deep golden body with rows of small dark dots along
 * the scale rows; a large bony head with a heavy jaw and a big gill cover;
 * bright orange-red fins; a small fleshy adipose fin; a forked orange tail with
 * a black band running from the tail stalk into its middle rays; pink healed
 * scars on the Massive. The baby is silvery olive with a golden head; the
 * adult is gold; the Massive deep orange-gold with redder fins.
 *
 * Every number below was measured on the pictures (side view, head to the
 * left, total length = 1; see the top of `../form.ts`). Where the three
 * classes differ, a number is written `g.per(baby, adult, massive)`.
 *
 * The pictures show the mouth open with small teeth, and so does the model:
 * the lower jaw is dropped a little (the kit's `mouth.open`) so the small
 * sharp teeth of both jaws just show. The head is modelled in soft relief,
 * plate by plate, with no lines drawn on it; the healed scars of the Massive
 * are painted into the scales (pale, dull and a little puckered), not laid on.
 */
import { fbm, hash, mix, mixC, mulC, noise, noise3, ramp, smooth, spline, srgb, type C3, type Pts } from '../paintkit';
import { type BodyPoint, type FinPainter, type FinPoint, type Skin, type SpeciesDef } from '../form';
import { finPaint, type FinLook } from '../skin';

export const DORADO: SpeciesDef = {
  name: 'Gilded River Dorado',
  // Lengths (snout to tail tip) for a fish at each class's first weight in docs/WEIGHT-RULES.md
  // (2 lb, 8 lb, 52 lb), from the real golden dorado's length-to-weight curve. Proposals.
  classes: [
    { id: 'baby', name: 'Baby', length: 0.4, drawn: 486 },
    { id: 'adult', name: 'Adult', length: 0.65, drawn: 818 },
    { id: 'massive', name: 'Massive', length: 1.15, drawn: 1248 },
  ],

  form: (g) => {
    // =====================================================================
    // 1. What changes with size (measured on the three pictures)
    // =====================================================================
    /** One value per class, smallest first. */
    const P = (a: number, b: number, c: number): number => g.per(a, b, c);
    /** The rear edge of the gill cover. */
    const gill = P(0.246, 0.248, 0.256);
    /** Head features are placed for the adult and moved with the gill cover. */
    const hk = gill / 0.248;
    /** Dorsal fin height and pectoral size (the baby's fins are a little larger for its length). */
    const dorsalH = P(1.12, 1, 0.93);
    const analH = P(1.0, 1, 0.97);
    const pect = P(0.95, 1, 1.07);
    const pelvic = P(0.95, 1, 1.03);
    /** Tail: the height of each lobe, and how far the band reaches into the middle rays. */
    const lobeUp = P(0.127, 0.133, 0.135);
    const lobeDown = P(0.128, 0.141, 0.148);
    const bandReach = P(0.7, 0.86, 0.82);
    /** Scale rows round one side (a scale is about 1/105 of the length in every class, so a deeper fish has more rows). */
    const scaleRows = P(22, 24, 24);
    /** Rows of dots: from which `up` to which, and how dark. The baby has a few broken lines; the adults many rows. */
    const dotLo = P(-0.38, -0.62, -0.66);
    const dotHi = P(0.55, 0.78, 0.8);
    const dotInk = P(0.95, 0.92, 0.95);

    // =====================================================================
    // 2. The solid
    // =====================================================================
    // Side view; y = 0 at the closed snout. A deep, salmon-like body: the back
    // climbs from a long, straight-browed head to its highest point at the
    // dorsal fin, then falls away; the belly is deepest just behind the
    // pectoral fins and rises steeply along the anal fin to a deep tail stalk.
    // Measured at these stations, [baby, adult, massive]:
    const ST = [0, 0.025, 0.05, 0.075, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.52, 0.59, 0.65, 0.7, 0.75, 0.79, 0.815];
    const TOP: [number, number, number][] = [
      [0.012, 0.016, 0.015],
      [0.035, 0.032, 0.033],
      [0.048, 0.046, 0.0445],
      [0.06, 0.057, 0.054],
      [0.069, 0.0665, 0.063],
      [0.083, 0.0836, 0.0814],
      [0.094, 0.097, 0.099],
      [0.103, 0.104, 0.11],
      [0.108, 0.109, 0.116],
      [0.111, 0.1105, 0.119],
      [0.113, 0.112, 0.12],
      [0.116, 0.113, 0.125],
      [0.105, 0.103, 0.114],
      [0.089, 0.087, 0.096],
      [0.078, 0.0726, 0.0854],
      [0.07, 0.0616, 0.075],
      [0.062, 0.051, 0.064],
      [0.054, 0.0455, 0.058],
      [0.052, 0.0445, 0.0565],
    ];
    const BOT: [number, number, number][] = [
      [-0.014, -0.012, -0.014],
      [-0.036, -0.03, -0.033],
      [-0.048, -0.045, -0.048],
      [-0.058, -0.057, -0.06],
      [-0.067, -0.068, -0.072],
      [-0.08, -0.088, -0.092],
      [-0.089, -0.1, -0.103],
      [-0.095, -0.107, -0.11],
      [-0.098, -0.112, -0.115],
      [-0.098, -0.114, -0.116],
      [-0.097, -0.112, -0.1125],
      [-0.095, -0.108, -0.11],
      [-0.09, -0.101, -0.104],
      [-0.077, -0.096, -0.097],
      [-0.066, -0.087, -0.088],
      [-0.054, -0.072, -0.072],
      [-0.034, -0.05, -0.05],
      [-0.023, -0.041, -0.037],
      [-0.022, -0.04, -0.036],
    ];
    const back: Pts = ST.map((s, i) => [s, g.per(...TOP[i])]);
    const belly: Pts = ST.map((s, i) => [s, g.per(...BOT[i])]);
    const top = spline(back);
    const bottom = spline(belly);
    /** Half the depth, and the middle, at s (for turning `up` into body lengths). */
    const hh = (s: number): number => Math.max(0.004, (top(s) - bottom(s)) / 2);
    const cen = (s: number): number => (top(s) + bottom(s)) / 2;
    const stalkMid = cen(0.815);
    const stalk = top(0.815) - bottom(0.815);
    // From above (from the real fish): a narrow, salmon-like body, the head a little broader.
    // (half the width as a share of the depth: the full width is about half the depth through the body)
    const WIDE: Pts = [[0, 0.46], [0.05, 0.4], [0.1, 0.36], [0.18, 0.33], [0.25, 0.3], [0.35, 0.27], [0.45, 0.25], [0.6, 0.22], [0.72, 0.2], [0.815, 0.19]];
    const width: Pts = WIDE.map(([s, k]) => [s, k * (top(s) - bottom(s))]);

    /** The closed mouth: from the front of the snout, sloping down and back to its corner under the rear of the eye. */
    const mouthEnd = P(0.106, 0.118, 0.124);
    const mouthLow = P(-0.4, -0.34, -0.32);
    const mouthLine: Pts = [
      [0.003, 0.02],
      [0.02, -0.05],
      [0.045, -0.13],
      [0.075, mix(-0.13, mouthLow, 0.55)],
      [mouthEnd, mouthLow],
    ];
    const mouthUp = spline(mouthLine);
    /** The rear edge of the gill cover, from the throat (up -1) to the nape (up +1). */
    const coverEdge: Pts = [
      [-1, gill - 0.08],
      [-0.85, gill - 0.045],
      [-0.45, gill - 0.012],
      [0.05, gill],
      [0.3, gill - 0.004],
      [0.6, gill - 0.022],
      [0.85, gill - 0.05],
      [1, gill - 0.07],
    ];
    const coverS = spline(coverEdge);
    /** The front bone of the gill cover (preopercle): a double arc a little ahead of the cover's edge. */
    const preEdge: Pts = [
      [-1, 0.128 * hk],
      [-0.85, 0.15 * hk],
      [-0.7, 0.172 * hk],
      [-0.4, 0.195 * hk],
      [0, 0.201 * hk],
      [0.4, 0.197 * hk],
      [0.7, 0.188 * hk],
      [1, 0.172 * hk],
    ];
    const preS = spline(preEdge);
    const eyeAt: [number, number] = [P(0.089, 0.087, 0.093), P(0.34, 0.45, 0.45)];
    const eyeR = P(0.019, 0.0145, 0.0135);

    // ---- fins ----
    // Colours of the fins, base to edge: the baby's paler and more yellow, the Massive's redder.
    const FIN_BASE = srgb(P(0xeeae5c, 0xf2a024, 0xf09016));
    const FIN_MID = srgb(P(0xeb8a3a, 0xee700c, 0xec640c));
    const FIN_EDGE = srgb(P(0xe0662a, 0xe05206, 0xc8360c));
    const BAND = srgb(0x231c14);

    // =====================================================================
    // 3. The skin
    // =====================================================================
    // Measured on the pictures: back, upper side, middle, lower side, belly.
    const BACK = srgb(P(0x56442a, 0x4c3a1c, 0x5a4422));
    const UPPER = srgb(P(0x9c8c62, 0x94783a, 0xa8823a));
    const MIDDLE = srgb(P(0xbcb4a2, 0xe6c264, 0xd8a03a));
    const LOWER = srgb(P(0xd0c8b6, 0xe6a82c, 0xe08e18));
    const BELLY = srgb(P(0xd8d2c4, 0xeaae32, 0xe48e16));
    /** A scale's bright middle, and the dark line round it. */
    const SHINE = srgb(P(0xeeeadc, 0xfbe08a, 0xf8c650));
    const GOLD = srgb(P(0xd8c27a, 0xf2c444, 0xf2b030));
    const RIM = srgb(P(0x4a4232, 0x5a3e14, 0x5e3a0c));
    const DOT = srgb(0x1e1912);
    /** Gold and orange warmth that comes and goes in broad patches (the painter's glaze). */
    const WARM = srgb(P(0xc8a050, 0xf0a020, 0xec7c10));
    const COOL = srgb(P(0x8c8a78, 0xa89048, 0xa07a30));
    const TAIL_ROOT = srgb(P(0xd89a48, 0xe6a030, 0xe88a18));

    // the scale rows, to know which row a scale is in (the dots sit on every other row)
    const PINCH = -0.25;
    const LAP_Y = 0.82;
    const rowOf = (q: number, ly: number): number => Math.round((q + (PINCH * Math.sin(2 * Math.PI * q)) / (2 * Math.PI)) * scaleRows - ly * LAP_Y);

    /** The Massive's healed scars, [from, to, width] with the ends as (s, up): a long slash high behind the head,
     *  two small nicks in the middle of the side, and one low behind the pelvic fin. */
    type Slash = [[number, number], [number, number], number];
    const SCARS: Slash[] = g.per<Slash[]>(
      [],
      [],
      [
        [[0.312, 0.92], [0.272, 0.5], 0.0052],
        [[0.394, 0.36], [0.404, 0.12], 0.0034],
        [[0.358, 0.16], [0.386, -0.02], 0.003],
        [[0.522, -0.75], [0.585, -0.3], 0.0042],
      ],
    ).map(([a, b, w]): Slash => [[a[0], cen(a[0]) + hh(a[0]) * a[1]], [b[0], cen(b[0]) + hh(b[0]) * b[1]], w]);
    const HEALED = srgb(P(0xd8c8a8, 0xe0bc90, 0xd8aa86));
    /** How much of a healed scar is at a point (0 = none), and where along it: the scar's own slight ridge. */
    const scarAt = (s: number, y: number, px: number): number => {
      let k = 0;
      for (const [[s0, y0], [s1, y1], w] of SCARS) {
        const bx = s1 - s0;
        const by = y1 - y0;
        const t = Math.max(0, Math.min(1, ((s - s0) * bx + (y - y0) * by) / (bx * bx + by * by)));
        // the slash wanders a little and tapers to nothing at both ends
        const dd = Math.hypot(s - s0 - bx * t, y - y0 - by * t) + w * 0.35 * (noise(t * 7, s * 40, 61) - 0.5);
        const wh = 0.5 * w * Math.sin(Math.PI * Math.min(1, Math.max(0, t * 1.08 - 0.04))) ** 0.7;
        k = Math.max(k, smooth(wh + Math.max(0.0012, 1.2 * px), wh * 0.3, dd) * (0.7 + 0.3 * noise(t * 25, 3, 63)));
      }
      return k;
    };

    const body = (p: BodyPoint): Skin => {
      const sc = p.scale!;
      const { lx, ly, d, aa, id } = sc;
      const h = mix(sc.cup, p.up, 0.4);
      const fine = smooth(0.0016, 0.0006, p.px);
      const scarK = SCARS.length ? scarAt(p.s, p.y, p.px) : 0;

      // Body colour, back to belly, broken by broad glazes of warmer and cooler gold.
      const hv = h + 0.08 * (fbm(p.x * 14, p.y * 30, 3, 2) - 0.5);
      let col = hv < -0.05 ? ramp([BELLY, LOWER, MIDDLE], smooth(-0.95, -0.05, hv)) : ramp([MIDDLE, UPPER, BACK], smooth(-0.05, 0.92, hv));
      const glaze = fbm(p.x * 7 + 3, (p.y + 0.4 * p.z) * 9, 11, 3);
      col = mixC(col, WARM, smooth(0.5, 0.75, glaze) * 0.35 * smooth(0.9, 0.2, h));
      col = mixC(col, COOL, smooth(0.45, 0.25, glaze) * 0.25);
      // brush strokes along the body, and the fish's own blotches
      const stroke = noise3(p.x * 30, p.y * 140, p.z * 140, 5);
      col = mulC(col, 0.94 + 0.12 * stroke);

      // One scale. High on the side the scales are dark olive with a gold diamond in the middle of each
      // (a net of dark lines with gold in its holes); lower down they are gold, the rims only faintly darker,
      // with pale flecks where a scale catches the light. Each scale is its own colour decision, and the
      // diamonds are uneven in size and shape so the net does not look tiled.
      const backness = smooth(0.2, 0.85, h);
      const lowness = smooth(0.0, -0.8, h);
      const blot = fbm(lx * 1.3 + id * 41, ly * 1.3 + id * 13, 23, 2);
      const patchy = fbm(p.x * 22 + 7, (p.y + p.z) * 22, 13, 2); // some stretches of scales brighter than others
      const dia = Math.abs(lx - 0.15 - 0.2 * (id - 0.5)) * (0.9 + 0.3 * blot) + Math.abs(ly) * (1.05 - 0.2 * id);
      const holeR = mix(0.55, 0.75, id) * mix(0.94, 1.04, patchy);
      const hole = smooth(holeR + 0.12 + aa, holeR - 0.1 - aa, dia);
      // the net high on the back
      col = mixC(col, mulC(RIM, 0.85 + 0.3 * blot), backness * (1 - hole) * 0.75);
      col = mixC(col, mixC(GOLD, SHINE, 0.25 * id), backness * hole * mix(0.45, 0.7, id) * mix(0.85, 1, patchy) * smooth(1.02, 0.6, h));
      // lower: gold scales with soft rims and bright flecks on a few
      const rimSoft = smooth(0.66, 1.0, d) * (1 - backness) * mix(0.2, 0.08, lowness) * (0.6 + 0.8 * patchy) * P(0.45, 1, 1);
      col = mixC(col, RIM, rimSoft);
      const fleck = smooth(0.72, 0.95, id * 0.85 + patchy * 0.25) * hole * (1 - backness) * (1 - 0.5 * lowness);
      col = mixC(col, SHINE, fleck * 0.55);
      col = mulC(col, 0.9 + 0.2 * id + 0.08 * (blot - 0.5));
      col = mulC(col, 1 - 0.18 * sc.under);
      const shine = Math.max(fleck, hole * backness * 0.5);

      // The dots: a small dark diamond on the exposed part of every scale of every other row,
      // in rows along the side. Each dot a little different, and some rows broken.
      const row = rowOf(p.q, ly);
      let dot = 0;
      if ((row & 1) === 0 && sc.cup > dotLo - 0.1 && sc.cup < dotHi + 0.1) {
        const inRows = smooth(dotLo - 0.1, dotLo + 0.08, sc.cup) * smooth(dotHi + 0.1, dotHi - 0.1, sc.cup);
        // the baby's dots join into dashes; along the tail stalk the rows fade into the band
        const keep = smooth(0.04, 0.1, hash(Math.round(sc.cs * 400), row, 17)) * smooth(gill - 0.01, gill + 0.03, sc.cs) * smooth(0.82, 0.74, sc.cs);
        const dx = (lx - 0.38 - 0.12 * (hash(row, Math.round(sc.cs * 400), 19) - 0.5)) / (0.34 + 0.1 * id);
        const dy = ly / (0.44 + 0.1 * id);
        const r = Math.pow(Math.pow(Math.abs(dx), 1.3) + Math.pow(Math.abs(dy), 1.3), 1 / 1.3) + 0.25 * (noise(lx * 3 + id * 50, ly * 3, 29) - 0.5);
        const soft = Math.max(0.12, 1.5 * aa);
        dot = smooth(1 + soft, 1 - soft, r) * inRows * keep * dotInk * (0.75 + 0.3 * id) * (1 - 0.8 * scarK);
        col = mixC(col, mulC(DOT, 0.85 + 0.4 * blot), dot);
      }

      // The black band: from the middle of the tail stalk forward, thinning to a dark line along the side.
      const bandUp = 0.08;
      const bw = mix(0.03, 0.3, smooth(0.62, 0.815, p.s)) * (0.85 + 0.3 * noise(p.s * 60, 2, 31));
      const band = smooth(bw + 0.07, bw - 0.04, Math.abs(p.up - bandUp)) * smooth(P(0.25, 0.58, 0.6), 0.8, p.s) * (0.85 + 0.15 * stroke);
      col = mixC(col, mulC(BAND, 0.9 + 0.4 * blot), band * 0.92);
      // the last scales warm into the orange root of the tail fin
      col = mixC(col, TAIL_ROOT, smooth(0.78, 0.84, p.s) * (1 - band) * 0.7);
      // healed scars: the scales there grew back small and dull, a paler, faintly pink gold, a little puckered
      const pucker = scarK > 0 ? noise((p.s * 900) | 0, p.y * 900, 67) : 0;
      if (scarK > 0) col = mixC(col, mulC(HEALED, 0.88 + 0.2 * pucker), scarK * 0.72);

      return {
        col,
        h: mix(sc.h * (1 - 0.3 * smooth(-0.6, -0.95, h)), 0.00008 + 0.00008 * pucker, scarK * 0.8) + 0.00004 * stroke * fine,
        rough: 0.48 - 0.14 * shine + 0.15 * Math.max(dot, band) + 0.18 * scarK,
        metal: mix(0.26, 0.08, Math.max(dot, band, 0.6 * backness)) * (0.8 + 0.4 * id) * (1 - 0.6 * scarK),
      };
    };

    // ---- the head ----
    // Modelled, not drawn: each bone is a plate with a rounded rim, a little domed, and the plates meet in soft
    // creases the light finds (only a little darker deep in them). The gold has a fine, uneven grain.
    const HEAD_TOP = srgb(P(0x5a4c30, 0x5a4826, 0x5c4622));
    const NAPE = srgb(P(0x857448, 0x86702e, 0x8c6a28));
    const CHEEK = srgb(P(0xe4b848, 0xf0b418, 0xe2960e));
    const CHEEK_HI = srgb(P(0xf6e2a0, 0xfcd858, 0xf8be2c));
    const COVER = srgb(P(0xcca648, 0xdeaa2a, 0xc8861a));
    const COVER_DARK = srgb(P(0x8e7c46, 0x8e6e26, 0x7e5a1a)); // the darker olive gold high on the gill cover
    const SNOUT = srgb(P(0x9a8452, 0x9c7a32, 0x8e6a30));
    const JAW = srgb(P(0xd2b888, 0xeab44c, 0xe4a63a));
    const THROAT = srgb(P(0xdcd0ba, 0xeec060, 0xeab24a));
    const OLIVE = srgb(P(0x8a8050, 0x8a7a3c, 0x7c6a34));
    const CREASE = srgb(P(0x6a5428, 0x7a5414, 0x6e440e));
    const SPECK = srgb(0x2e2416);
    /** The preopercle: a narrow raised band just in front of the gill cover. */
    const preW = 0.009 * hk;

    /** A plate's rim: 0 on its edge, rising round to 1 a distance w inside. */
    const bevel = (d: number, w: number): number => (d <= 0 ? 0 : d >= w ? 1 : Math.sin((0.5 * Math.PI * d) / w));
    /** A soft crease along a line at distance d. */
    const crease = (d: number, w: number): number => Math.exp(-((d / w) ** 2));

    const head = (p: BodyPoint): Skin => {
      const { s, up: u } = p;
      const H = hh(s);
      const fine = smooth(0.0014, 0.0005, p.px); // 1 where the texture is fine enough to draw small things
      const cw = Math.max(0.0016, 1.6 * p.px); // the width of a crease: never narrower than the texture shows softly
      const cloud = fbm(p.x * 30, (p.y + p.z) * 30, 5, 3);
      const cloud2 = fbm(p.x * 75 + 9, (p.y + p.z) * 75, 15, 3);
      const grain = noise3(p.x * 300, p.y * 300, p.z * 300, 3);

      // ---- where the plates are (distances in body lengths) ----
      const edge = coverS(u);
      const pre = preS(u);
      const dEdge = s - edge;
      const mu = mouthUp(Math.min(s, mouthEnd)) - (s > mouthEnd ? (s - mouthEnd) * 4 : 0);
      const roof = mix(0.42, 0.7, smooth(0.02, gill, s)) + 0.04 * (cloud - 0.5);
      const ex = (s - eyeAt[0]) / eyeR;
      const ey = ((u - eyeAt[1]) * H) / eyeR;
      const eyeD = Math.hypot(ex, ey);
      // the maxilla: a long bone lying along the top of the mouth, its rear end rounded under the eye
      const maxTop = mu + mix(0.18, 0.32, smooth(0.0, mouthEnd, s));
      const maxIn = Math.min((u - mu) * H, (maxTop - u) * H, mouthEnd + 0.003 - s);
      const onMax = smooth(-0.0008, 0.0008, maxIn) * smooth(0.004, 0.01, s);
      // the heavy lower jaw: below the mouth, its lower edge a fold running back and up toward the preopercle
      const jawLine = mu - mix(0.3, 0.42, smooth(0.0, 0.15, s));
      const jawIn = Math.min((mu - u) * H, (u - jawLine) * H, pre - preW - s);
      const onJaw = smooth(-0.0008, 0.0008, jawIn);
      // the preopercle band, and the gill cover behind it (the subopercle under a curved seam)
      const dPre = s - pre;
      const preIn = Math.min(dPre + preW, -dPre) * smooth(-1.02, -0.9, u) * smooth(1.02, 0.8, u);
      const onPre = smooth(-0.0006, 0.0006, preIn);
      const subU = mix(-0.5, -0.64, smooth(pre, edge, s));
      const coverIn = Math.min(dPre, -dEdge);
      const onCover = smooth(-0.0008, 0.0008, coverIn) * smooth(-0.95, -0.8, u);
      const opIn = Math.min(coverIn, (u - subU) * H);
      const subIn = Math.min(coverIn, (subU - u) * H);
      // the cheek: the bones under and behind the eye, between the upper jaw and the preopercle
      const ioS = mix(eyeAt[0] + 0.03 * hk, mouthEnd + 0.012 * hk, smooth(eyeAt[1], mu + 0.15, u)) + 0.012 * hk * Math.sin(Math.PI * smooth(eyeAt[1] + 0.1, mu + 0.1, u));
      const cheekIn = Math.min(pre - preW - s, (u - Math.max(maxTop, jawLine + 0.1)) * H, (eyeD - 2.15) * eyeR, (roof - u) * H + 0.01);
      const onCheek = smooth(-0.0008, 0.0008, cheekIn);

      // ---- relief ----
      const maxB = bevel(maxIn, 0.003 * hk) * onMax;
      const jawB = bevel(jawIn, 0.006 * hk) * onJaw;
      const preB = bevel(preIn, 0.45 * preW) * onPre;
      const opB = bevel(opIn, 0.012 * hk) * onCover;
      const subB = bevel(subIn, 0.005 * hk) * onCover;
      const cheekB = bevel(cheekIn, 0.008 * hk) * onCheek;
      const orbitRim = smooth(1.05, 1.4, eyeD) * smooth(2.3, 1.6, eyeD);
      const cr = Math.max(
        crease((u - maxTop) * H, cw) * smooth(mouthEnd + 0.006, mouthEnd - 0.004, s) * smooth(0.012, 0.03, s),
        0.9 * crease(Math.abs(eyeD - 2.15 - 0.15 * (cloud - 0.5)) * eyeR, cw) * smooth(-0.6, 0.3, ex) * smooth(1.2, 0.2, ey),
        0.8 * crease(s - ioS, cw) * smooth(eyeAt[1] + 0.15, eyeAt[1], u) * smooth(mu + 0.05, mu + 0.15, u),
        crease(dPre, cw) * smooth(-1.05, -0.85, u) * smooth(1.0, 0.75, u),
        0.8 * crease(dPre + preW, cw) * smooth(-1.05, -0.85, u) * smooth(1.0, 0.75, u),
        0.8 * crease((u - jawLine) * H, cw * 1.2) * smooth(0.02, 0.045, s) * smooth(pre - 0.005, pre - 0.03, s),
        0.6 * crease((u - subU) * H, cw) * onCover,
      );

      // ---- colour ----
      // bright gold cheek and cover, olive-brown skull roof, pale gold jaw and throat
      let col: C3 = mixC(CHEEK, CHEEK_HI, smooth(0.5, 0.85, cloud) * 0.45);
      col = mixC(col, OLIVE, (0.15 + 0.4 * smooth(0.4, 0.7, cloud2)) * P(0.35, 0.8, 0.7) * smooth(0.0, 0.5, u) * smooth(0.05, 0.1, s));
      col = mixC(col, COVER, onCover * (0.6 + 0.4 * smooth(-0.2, 0.5, u)));
      // the gill cover darker olive gold high up and toward its rim, in a soft cloud
      col = mixC(col, COVER_DARK, onCover * smooth(-0.1, 0.55, u) * smooth(0.2, 0.9, (s - pre) / Math.max(0.01, edge - pre)) * (0.45 + 0.3 * cloud2));
      col = mixC(col, NAPE, smooth(roof - 0.25, roof, u) * 0.75);
      col = mixC(col, HEAD_TOP, smooth(roof - 0.05, roof + 0.18, u));
      col = mixC(col, SNOUT, smooth(0.05, 0.02, s) * smooth(mu, mu + 0.2, u) * 0.75);
      col = mixC(col, JAW, onJaw * 0.8);
      col = mixC(col, THROAT, smooth(-0.75, -0.95, u) * 0.8);
      col = mixC(col, mixC(CHEEK, CHEEK_HI, 0.4), onMax * 0.55);
      // fine dark specks on the skull roof and snout
      const speck = smooth(0.7, 0.82, noise3(p.x * 420, p.y * 420, p.z * 420, 41)) * smooth(roof - 0.2, roof + 0.1, u) * fine;
      col = mixC(col, SPECK, speck * 0.3);
      // the gold's grain: an uneven glitter, and on the gill cover faint growth streaks running out from the front
      const cx = (s - pre) / Math.max(0.01, edge - pre);
      const streak = noise(Math.atan2(u - 0.55, cx * 1.4 + 0.05) * 26 + 4 * cloud, cx * 3, 37);
      const glitter = smooth(0.62, 0.9, noise3(p.x * 700, p.y * 700, p.z * 700, 11)) * fine;
      col = mulC(col, (0.9 + 0.2 * cloud) * (0.96 + 0.08 * grain * fine) * (1 + 0.08 * (streak - 0.5) * onCover * fine) * (1 + 0.12 * glitter * (1 - smooth(roof - 0.1, roof + 0.1, u))));
      // deep in the creases a little darker and warmer
      col = mixC(col, mulC(CREASE, 0.9 + 0.2 * cloud), cr * 0.28);
      col = mulC(col, 1 - 0.12 * cr - 0.08 * smooth(0.0, 0.004, dEdge + 0.004) * smooth(-0.002, -0.0, dEdge) * onCover);

      const topK = smooth(roof, roof + 0.2, u);
      return {
        col,
        h:
          0.0009 * maxB +
          0.0013 * jawB +
          0.0011 * preB +
          0.0018 * opB +
          0.0006 * subB +
          0.0011 * cheekB +
          0.0004 * orbitRim * (eyeR / 0.0145) +
          0.00012 * streak * onCover * fine +
          0.00004 * glitter +
          0.0001 * grain * fine,
        rough: 0.36 + 0.1 * onJaw + 0.14 * topK + 0.1 * cr - 0.08 * glitter,
        metal: mix(0.3, 0.08, Math.max(0.5 * onJaw, topK, cr)) * (0.9 + 0.2 * cloud2),
      };
    };
    return {
      back,
      belly,
      width,
      boxTop: [[0, 2.3], [0.1, 2.3], [0.25, 2.1], [0.45, 1.95], [0.815, 2.0]],
      boxBelly: [[0, 2.2], [0.2, 2.2], [0.45, 2.05], [0.815, 2.0]],
      snout: { len: 0.025, round: 0.6 },
      tailBase: 0.815,

      head: {
        edge: coverEdge,
        gill: { lift: 0.003, from: -0.88, to: 0.75 },
        mouth: {
          line: mouthLine,
          lip: 0.0036,
          lipColour: P(0xc8ae84, 0xe2b058, 0xd8a040),
          cut: 0.002,
          // Shut, the small sharp teeth of both jaws standing just outside the lips so they show (as in the
          // pictures, where the mouth is open). The lining is still built, pink, for the day the jaw is dropped:
          // `gape` above 0 opens it, but at present the kit's mouth lining leaves one side of a narrow gap see-through.
          open: {
            gape: 0,
            inside: P(0xb86c62, 0xb0625a, 0xa85850),
            throat: 0x2a1010,
            depth: 0.8,
            teeth: [
              { jaw: 'upper', from: 0.015, to: 0.042, n: 3, len: [0.0034, 0.0024], width: 0.6, curve: 0.35, lean: -10, inset: -0.0009, splay: -18, jitter: 0.4, colour: 0xe2d8c0 },
              { jaw: 'lower', from: 0.019, to: 0.048, n: 3, len: [0.003, 0.0022], width: 0.6, curve: 0.3, lean: -8, inset: -0.0009, splay: -18, jitter: 0.4, colour: 0xe2d8c0 },
            ],
            // a few at the front, a little bigger, that the light build keeps too
            fangs: [
              { jaw: 'upper', at: 0.008, len: 0.0044, width: 0.55, curve: 0.35, lean: -6, inset: -0.0009, splay: -16, colour: 0xe2d8c0 },
              { jaw: 'lower', at: 0.011, len: 0.004, width: 0.55, curve: 0.3, inset: -0.0009, splay: -16, colour: 0xe2d8c0 },
            ],
          },
        },
        // a big black pupil in a deep amber iris; the ring round the pupil only a little brighter than the iris
        eye: { at: eyeAt, r: eyeR, pupil: P(0.52, 0.5, 0.5), iris: P(0xa87424, 0xa46618, 0x9c5c14), ring: P(0xd4a24c, 0xd49a3c, 0xce9034) },
        nostrils: [{ at: [0.043 * hk, 0.6], r: P(0.0032, 0.0028, 0.0026) }],
      },

      fins: {
        median: [
          {
            name: 'dorsal',
            on: 'back',
            from: 0.448,
            to: 0.587,
            // a tall, swept fin: a long leading edge to a high point, then a short, slightly hollow trailing edge
            edge: [[0.448, 0], [0.47, 0.028 * dorsalH], [0.5, 0.05 * dorsalH], [0.53, 0.066 * dorsalH], [0.555, 0.078 * dorsalH], [0.572, 0.084 * dorsalH], [0.577, 0.068 * dorsalH], [0.582, 0.046 * dorsalH], [0.589, 0.025 * dorsalH], [0.598, 0.008], [0.587, 0]],
            rake: 0.7,
            rays: 24,
            thick: 0.006,
            paint: orangeFin({ base: FIN_BASE, mid: FIN_MID, edge: FIN_EDGE, seed: 3, flesh: 0.1 }),
          },
          {
            name: 'adipose',
            on: 'back',
            from: 0.728,
            to: 0.766,
            // a small fleshy lobe with no rays, its rounded end lifted
            edge: [[0.728, 0], [0.736, 0.008], [0.75, 0.0135], [0.765, 0.0165], [0.776, 0.014], [0.779, 0.007], [0.77, 0]],
            rake: 0,
            rays: 1,
            thick: 0.004,
            paint: adiposeFin(FIN_BASE, FIN_MID),
          },
          {
            name: 'anal',
            on: 'belly',
            from: 0.605,
            to: 0.742,
            edge: [[0.605, 0], [0.64, 0.03 * analH], [0.68, 0.056 * analH], [0.712, 0.075 * analH], [0.721, 0.07 * analH], [0.733, 0.046 * analH], [0.748, 0.022 * analH], [0.762, 0.006], [0.742, 0]],
            rake: 0.55,
            rays: 22,
            thick: 0.005,
            paint: orangeFin({ base: FIN_BASE, mid: FIN_MID, edge: FIN_EDGE, seed: 5, flesh: 0.1 }),
          },
        ],
        tail: {
          root: 0.795,
          // a deep fork: long pointed lobes, the lower one a little the longer, the notch at 0.934
          edge: [
            [0.8, -0.5 * stalk],
            [0.83, -0.052 - 0.1 * (lobeDown - 0.141)],
            [0.87, -0.083 * (lobeDown / 0.141)],
            [0.92, -0.114 * (lobeDown / 0.141)],
            [0.96, -0.133 * (lobeDown / 0.141)],
            [0.99, -lobeDown],
            [0.975, -0.105 * (lobeDown / 0.141)],
            [0.958, -0.062 * (lobeDown / 0.141)],
            [0.944, -0.028],
            [0.934, -0.002],
            [0.946, 0.03],
            [0.962, 0.068 * (lobeUp / 0.133)],
            [0.98, 0.104 * (lobeUp / 0.133)],
            [1.0, lobeUp],
            [0.96, 0.123 * (lobeUp / 0.133)],
            [0.91, 0.1 * (lobeUp / 0.133)],
            [0.86, 0.072 * (lobeUp / 0.133)],
            [0.825, 0.05],
            [0.8, 0.5 * stalk],
          ],
          rays: 46,
          thick: 0.012,
          paint: orangeFin({ base: FIN_BASE, mid: FIN_MID, edge: FIN_EDGE, seed: 7, flesh: 0.06, band: { col: BAND, reach: bandReach } }),
        },
        paired: [
          {
            name: 'pectoral',
            // low behind the gill cover: a long blade pointing back and down, its lower ray the longest
            base: [[gill - 0.004, -0.84], [gill + 0.002, -0.62]],
            dir: [1, -0.33, 0.24],
            // (a paddle with a gently rounded trailing edge, no corners)
            edge: [
              [0, -0.009],
              [0.05 * pect, -0.02 * pect],
              [0.1 * pect, -0.029 * pect],
              [0.122 * pect, -0.032 * pect],
              [0.13 * pect, -0.026 * pect],
              [0.128 * pect, -0.012 * pect],
              [0.123 * pect, 0.006 * pect],
              [0.115 * pect, 0.022 * pect],
              [0.104 * pect, 0.029 * pect],
              [0.08 * pect, 0.026 * pect],
              [0.04 * pect, 0.016 * pect],
              [0, 0.009],
            ],
            rays: 18,
            thick: 0.003,
            paint: orangeFin({ base: FIN_BASE, mid: FIN_MID, edge: FIN_EDGE, seed: 11, flesh: 0.12 }),
          },
          {
            name: 'pelvic',
            base: [[0.447, -0.96], [0.468, -0.84]],
            dir: [1, -0.36, 0.24],
            edge: [
              [0, -0.006],
              [0.05 * pelvic, -0.017 * pelvic],
              [0.088 * pelvic, -0.026 * pelvic],
              [0.097 * pelvic, -0.022 * pelvic],
              [0.093 * pelvic, -0.008 * pelvic],
              [0.084 * pelvic, 0.008 * pelvic],
              [0.075 * pelvic, 0.02 * pelvic],
              [0.064 * pelvic, 0.026 * pelvic],
              [0.035 * pelvic, 0.016 * pelvic],
              [0, 0.006],
            ],
            rays: 14,
            thick: 0.0025,
            paint: orangeFin({ base: FIN_BASE, mid: FIN_MID, edge: FIN_EDGE, seed: 13, flesh: 0.12 }),
          },
        ],
      },

      // Small scales, about 1/105 of the length, in many rows; the outer rows broader (pinch below zero)
      // so that, seen from the side, the rows look evenly spaced as in the pictures.
      scales: { along: 60, rows: scaleRows, from: gill - 0.02, to: 0.815, shrink: 0.12, pinch: PINCH, lap: [1.05, LAP_Y], relief: 0.02, jitter: 0.12, seed: 21 },
      skin: { head, body },

      // (the Massive's healed scars are painted into the scales by `body`, see SCARS)
    };
  },
};

// ---------------------------------------------------------------------------
// The fins' painters
// ---------------------------------------------------------------------------

interface OrangeFin {
  base: C3;
  mid: C3;
  edge: C3;
  seed: number;
  flesh: number;
  /** The black band along the tail's middle rays: its colour and how far out it reaches (share of the ray). */
  band?: { col: C3; reach: number };
}

/**
 * Orange fins: yellow-orange at the base, deepening to red-orange at the edge,
 * with darker rays that are NOT evenly spaced: each wanders a little, some are
 * thicker, and they split at different heights. The rays and their relief come
 * from the kit's `finPaint` (drawn in greys); the colour is laid over them.
 */
function orangeFin(o: OrangeFin): FinPainter {
  const look: FinLook = { web: 0xd0d0d0, ray: 0x8c8c8c, base: 0xc4c4c4, edge: 0xe0e0e0, flesh: o.flesh, streak: 0.22, rayWide: 1.3, rayShow: 0.6, relief: 0.8, rough: 0.5 };
  const grey = finPaint(look);
  const ref = 0xd0 / 255;
  const Q: FinPoint = { u: 0, v: 0, rays: 0, du: 0, dv: 0, span: 0, len: 0 };
  return (p: FinPoint): Skin => {
    // wander the rays: a slow sideways drift that changes along each ray, plus uneven spacing
    const n = p.rays;
    const drift = (noise(p.u * n * 0.45 + o.seed, p.v * 1.6, o.seed) - 0.5) * 1.1 + (noise(p.u * n * 0.13, 0.5, o.seed + 1) - 0.5) * 1.6;
    Q.u = Math.min(1, Math.max(0, p.u + drift / n));
    Q.v = p.v;
    Q.rays = n;
    Q.du = p.du;
    Q.dv = p.dv;
    Q.span = p.span;
    Q.len = p.len;
    const sk = grey(Q);
    const k = sk.col[0] / ref;
    // colour: base to edge, with broad patches that are more yellow or more red
    const patch = fbm(p.u * 3 + o.seed, p.v * 2.5, o.seed + 7, 3);
    const t = Math.min(1, Math.max(0, p.v * 1.05 + 0.3 * (patch - 0.5)));
    let col = t < 0.45 ? mixC(o.base, o.mid, smooth(0, 0.45, t)) : mixC(o.mid, o.edge, smooth(0.45, 1, t));
    const id = Math.floor(Q.u * n);
    col = mulC(col, k * (0.94 + 0.12 * hash(id, 1, o.seed)));
    // the thin outer margin a little translucent and paler, ragged
    const rag = 0.97 - 0.05 * noise(p.u * n * 2.3, 0.5, o.seed + 3);
    col = mixC(col, mulC(o.edge, 1.15), smooth(rag - 0.05, rag, p.v) * 0.35);
    let rough = sk.rough;
    if (o.band) {
      // the black band: wide across the stalk at the root, narrowing into the middle rays
      const w = mix(0.1, 0.02, smooth(0, o.band.reach, p.v)) * (0.85 + 0.3 * noise(p.v * 7, 1, o.seed + 9));
      const b = smooth(w + 0.04, w - 0.01, Math.abs(p.u - 0.5)) * smooth(o.band.reach + 0.12, o.band.reach - 0.1, p.v);
      col = mixC(col, mulC(o.band.col, 0.8 + 0.5 * k * patch), b * 0.95);
      rough += 0.1 * b;
    }
    return { col, h: sk.h, rough, metal: 0.03 };
  };
}

/** The adipose fin: a small fleshy lobe, no rays, mottled orange. */
function adiposeFin(base: C3, mid: C3): FinPainter {
  return (p: FinPoint): Skin => {
    const m = noise((p.u * p.span) / 0.004, (p.v * p.len) / 0.004, 51);
    let col = mixC(base, mid, smooth(0.1, 0.9, p.v) * 0.8 + 0.15 * (m - 0.5));
    col = mulC(col, 0.92 + 0.14 * m - 0.12 * smooth(0.85, 1, p.v));
    return { col, h: 0.0003 * m - 0.0004 * p.v * p.v, rough: 0.5, metal: 0.04 };
  };
}

