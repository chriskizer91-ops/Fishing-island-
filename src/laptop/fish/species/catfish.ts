/**
 * Embertail Catfish (real model: the Amazon redtail catfish, Phractocephalus hemioliopterus). Laptop edition only.
 * Shape and markings at each size are measured on the owner's pictures in `reference/catfish/` (one per class, head to
 * the left); how it looks alive and wet comes from his video of a catch.
 *
 * What the pictures show growing with age:
 *   Baby          slim, big eye, orange fins, few spots, a crisp stripe.
 *   Medium        spots all over the back and head, tail orange-red. (The fish of the video.)
 *   Large         heavier shoulders, redder fins, the stripe's edges more broken.
 *   Massive       a huge head, a deep red tail, a pale belly, a scar on the cheek.
 *   Supermassive  enormous head and shoulders, folds of skin under the throat, the stripe breaking up over the shoulder
 *                 into a net of cream lines, a scar, and a notch out of the upper tail lobe.
 * All: a broad flat head with a wide mouth and pale lips, six whiskers, small high eyes, a dark olive-brown back with
 * small dark spots, a cream band along the side with black below it, fins black at the root and burning orange-red
 * outside. No scales: smooth wet skin.
 *
 * Laid out like the other species: classes, what changes with size, the solid, the skin. Places are written as (s, y)
 * measured on the pictures and turned into the kit's (s, up). The fins are written out as surfaces (`shape`).
 */
import { cells3, clamp, fbm, fract, hash, lut, mix, mixC, mulC, noise, noise3, outline, smooth, spline, srgb, type C3, type Pts } from '../../../fish/paintkit';
import { scar, type BodyPoint, type FinPainter, type FinPoint, type Skin, type SpeciesDef } from '../form';

/** Nearest and second-nearest of one random point per unit cell in the plane, and the nearest one's number. */
const near: [number, number, number] = [0, 0, 0];
function cells2(x: number, y: number, seed: number): void {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let a = 9;
  let b = 9;
  let id = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const dx = xi + i + 0.12 + 0.76 * hash(xi + i, yi + j, seed) - x;
      const dy = yi + j + 0.12 + 0.76 * hash(xi + i, yi + j, seed + 1) - y;
      const d = dx * dx + dy * dy;
      if (d < a) {
        b = a;
        a = d;
        id = hash(xi + i, yi + j, seed + 2);
      } else if (d < b) b = d;
    }
  }
  near[0] = Math.sqrt(a);
  near[1] = Math.sqrt(b);
  near[2] = id;
}

interface Fan {
  /** Where ray u leaves the body. */
  root: (u: number) => [number, number];
  /** The free edge, from the tip of the first ray to the tip of the last. */
  trail: Pts;
  /** The first and the last ray, root to tip, when they are curved. */
  first?: Pts;
  last?: Pts;
  rays: number;
  /** How deep the edge is torn between the rays, as a share of their length. */
  rag: number;
  /** How far it leaves its flat at (u, v). */
  off?: (u: number, v: number) => number;
  seed: number;
}

/** A fan of rays as a surface: each runs from its root to the free edge, those near the ends bent like the first and last ones. */
function fan(f: Fan): (u: number, v: number) => [number, number, number] {
  const T = outline(f.trail);
  const bend = (c: Pts | undefined): ((v: number) => [number, number]) | null => {
    if (!c) return null;
    const o = outline(c);
    const a = o.at(0);
    const b = o.at(1);
    return (v) => {
      const p = o.at(v);
      return [p[0] - mix(a[0], b[0], v), p[1] - mix(a[1], b[1], v)];
    };
  };
  const B0 = bend(f.first);
  const B1 = bend(f.last);
  return (u, v) => {
    const r = f.root(u);
    const t = T.at(u);
    const cell = u * f.rays;
    const id = Math.floor(cell);
    // (each ray stands out from the skin between; some are broken shorter)
    const between = Math.pow(0.5 + 0.5 * Math.cos(2 * Math.PI * (cell - id)), 1.4);
    const k = 1 - f.rag * between * smooth(0, 0.6 / f.rays, u) * smooth(1, 1 - 0.6 / f.rays, u) * (0.55 + 0.9 * hash(Math.round(cell), 1, f.seed)) - 0.25 * f.rag * (noise(cell * 3.1, 2, f.seed + 1) - 0.5);
    let x = mix(r[0], t[0], v * k);
    let y = mix(r[1], t[1], v * k);
    if (B0) {
      const w = Math.pow(1 - u, 2.4);
      const d = B0(v);
      x += d[0] * w;
      y += d[1] * w;
    }
    if (B1) {
      const w = Math.pow(u, 2.4);
      const d = B1(v);
      x += d[0] * w;
      y += d[1] * w;
    }
    // no fin is flat: slow waves toward the edge, and each ray standing a little proud of its neighbour
    const wave = 0.0035 * v * v * Math.sin(u * 7 + f.seed) + 0.0005 * v * (id % 2 ? 1 : -1) * Math.sin(Math.PI * (cell - id));
    return [x, y, (f.off ? f.off(u, v) : 0) + wave];
  };
}

export const CATFISH: SpeciesDef = {
  name: 'Embertail Catfish',
  typical: 'medium',
  // Lengths from the owner's notes (reference/catfish/notes.md), for a fish at each class's landmark weight.
  classes: [
    { id: 'baby', name: 'Baby', length: 0.6, drawn: 283 },
    { id: 'medium', name: 'Medium', length: 1.05, drawn: 437 },
    { id: 'large', name: 'Large', length: 1.45, drawn: 613 },
    { id: 'massive', name: 'Massive', length: 1.8, drawn: 792 },
    { id: 'supermassive', name: 'Supermassive', length: 2.15, drawn: 1070 },
  ],

  form: (g) => {
    // =====================================================================
    // 1. What changes with size (measured on the five pictures)
    // =====================================================================
    const S = [0, 0.02, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.65, 0.7, 0.75, 0.8];
    const BACK_Y = g.per(
      [0.012, 0.028, 0.043, 0.068, 0.083, 0.094, 0.097, 0.1, 0.102, 0.099, 0.082, 0.052, 0.045, 0.038, 0.032, 0.03],
      [0.002, 0.013, 0.026, 0.045, 0.058, 0.066, 0.071, 0.075, 0.074, 0.07, 0.054, 0.034, 0.028, 0.02, 0.014, 0.013],
      [0.0, 0.012, 0.028, 0.045, 0.06, 0.07, 0.079, 0.086, 0.088, 0.085, 0.066, 0.048, 0.042, 0.034, 0.025, 0.023],
      [0.0, 0.014, 0.032, 0.053, 0.068, 0.082, 0.092, 0.1, 0.103, 0.1, 0.084, 0.056, 0.046, 0.036, 0.024, 0.021],
      [0.018, 0.035, 0.058, 0.083, 0.103, 0.119, 0.133, 0.147, 0.153, 0.148, 0.128, 0.1, 0.089, 0.078, 0.066, 0.059],
    );
    const BELLY_Y = g.per(
      [-0.012, -0.032, -0.052, -0.076, -0.091, -0.1, -0.107, -0.11, -0.107, -0.101, -0.088, -0.062, -0.05, -0.04, -0.035, -0.036],
      [-0.032, -0.046, -0.062, -0.08, -0.092, -0.1, -0.106, -0.107, -0.104, -0.1, -0.09, -0.067, -0.055, -0.046, -0.045, -0.047],
      [-0.03, -0.046, -0.063, -0.082, -0.093, -0.1, -0.106, -0.108, -0.106, -0.101, -0.088, -0.068, -0.056, -0.045, -0.042, -0.046],
      [-0.038, -0.054, -0.071, -0.09, -0.1, -0.109, -0.118, -0.125, -0.126, -0.122, -0.109, -0.083, -0.069, -0.053, -0.047, -0.051],
      [-0.03, -0.056, -0.08, -0.108, -0.126, -0.139, -0.146, -0.149, -0.148, -0.142, -0.123, -0.089, -0.072, -0.047, -0.035, -0.037],
    );
    const tailBase = 0.82;
    /** Half its width from above: the head is wider than it is tall. */
    const fat = g.per(0.92, 1, 1.04, 1.12, 1.3);
    const HALF: Pts = [[0, 0.054], [0.015, 0.064], [0.03, 0.071], [0.06, 0.081], [0.1, 0.09], [0.15, 0.097], [0.2, 0.101], [0.25, 0.1], [0.3, 0.092], [0.35, 0.083], [0.4, 0.075], [0.5, 0.058], [0.6, 0.042], [0.7, 0.0275], [0.76, 0.0175], [0.8, 0.0085], [tailBase, 0.005]];

    /** The rear edge of the head at its furthest back. */
    const gill = g.per(0.315, 0.287, 0.298, 0.327, 0.334);
    const eyeS = g.per(0.15, 0.119, 0.115, 0.121, 0.129);
    const eyeY = g.per(0.024, 0.014, 0.012, 0.012, 0.036);
    const eyeR = g.per(0.0185, 0.0118, 0.0106, 0.0098, 0.0084);
    /** The mouth: its front, and its corner. */
    const mouthY = 0.5 * (BACK_Y[0] + BELLY_Y[0]);
    const corner = g.per(0.1, 0.094, 0.092, 0.095, 0.108);
    const cornerY = g.per(-0.034, -0.042, -0.043, -0.045, -0.036);
    /** On the head, the height of the border between the dark top and the cream underside, behind the mouth. */
    const creamY = g.per(-0.036, -0.034, -0.036, -0.045, -0.026);

    // The stripe: [s, middle, half its height].
    const STRIPE = g.per<[number, number, number][]>(
      [[0.33, 0.004, 0.012], [0.37, 0.006, 0.018], [0.45, 0.008, 0.021], [0.52, -0.006, 0.019], [0.6, -0.012, 0.018], [0.7, -0.012, 0.018], [0.78, -0.009, 0.022], [0.83, -0.011, 0.026]],
      [[0.275, -0.012, 0.012], [0.31, -0.009, 0.017], [0.4, -0.012, 0.021], [0.5, -0.02, 0.021], [0.6, -0.025, 0.019], [0.7, -0.025, 0.018], [0.78, -0.025, 0.02], [0.83, -0.025, 0.022]],
      [[0.305, -0.004, 0.009], [0.34, 0.001, 0.014], [0.4, 0.002, 0.017], [0.47, -0.01, 0.018], [0.54, -0.022, 0.019], [0.62, -0.022, 0.018], [0.7, -0.019, 0.016], [0.78, -0.024, 0.02], [0.83, -0.026, 0.023]],
      [[0.34, -0.004, 0.009], [0.38, 0.005, 0.013], [0.43, 0.008, 0.016], [0.48, -0.008, 0.016], [0.54, -0.027, 0.018], [0.6, -0.028, 0.018], [0.7, -0.021, 0.018], [0.78, -0.022, 0.023], [0.83, -0.026, 0.026]],
      [[0.35, 0.02, 0.012], [0.4, 0.04, 0.012], [0.45, 0.052, 0.012], [0.5, 0.026, 0.021], [0.55, 0.005, 0.018], [0.6, -0.004, 0.018], [0.66, 0.0, 0.013], [0.72, 0.007, 0.014], [0.78, 0.004, 0.02], [0.83, 0.002, 0.024]],
    );
    const ragged = g.per(0.5, 0.3, 0.95, 1.15, 1.35);
    /** How much of the belly under the black is pale (the small ones are black right down, as in the video). */
    const paleBelly = g.per(0.55, 0.0, 0.5, 0.85, 1);
    /** The net of cream lines over the shoulder of the oldest. */
    const net = g.per(0, 0, 0, 0.18, 1);
    const spotCell = g.per(0.0165, 0.0098, 0.0135, 0.015, 0.0155);
    const spotFill = g.per(0.72, 0.95, 0.95, 0.95, 0.97);
    const folds = g.per(0.2, 0.3, 0.45, 0.7, 1.1);

    // =====================================================================
    // 2. The solid
    // =====================================================================
    const back: Pts = S.map((s, i) => [s, BACK_Y[i]] as [number, number]);
    const belly: Pts = S.map((s, i) => [s, BELLY_Y[i]] as [number, number]);
    back.push([tailBase, BACK_Y[15] + 0.0005]);
    belly.push([tailBase, BELLY_Y[15] - 0.0005]);
    const top = lut(spline(back), 1024);
    const bottom = lut(spline(belly), 1024);
    // (the kit rounds the snout's tip off: the same rounding here, so heights near the mouth are true)
    const snout = { len: 0.03, round: 0.62 };
    const half = (s: number): number => 0.5 * (top(s) - bottom(s)) * (s < snout.len ? Math.pow(Math.max(1e-6, 1 - (1 - s / snout.len) ** 2), snout.round) : 1);
    const upOf = (s: number, y: number): number => clamp((y - 0.5 * (top(s) + bottom(s))) / half(s), -1, 1);
    const yOf = (s: number, up: number): number => 0.5 * (top(s) + bottom(s)) + up * half(s);
    const width: Pts = HALF.map(([s, w]) => [s, w * mix(1, fat, smooth(0.78, 0.4, s))]);
    const halfW = lut(spline(width), 512);
    const around = lut((s) => {
      const a = 0.5 * (top(s) - bottom(s));
      const b = halfW(s);
      return Math.PI * Math.sqrt(0.5 * (a * a + b * b));
    }, 256);

    // (nearly level round the broad front, then down to the corner)
    const mouthLine: Pts = [
      [0.0002, upOf(0.0002, mouthY)],
      [0.004, upOf(0.004, mix(mouthY, cornerY, 0.03))],
      [0.02, upOf(0.02, mix(mouthY, cornerY, 0.16))],
      [0.05, upOf(0.05, mix(mouthY, cornerY, 0.45))],
      [corner, upOf(corner, cornerY)],
    ];
    const mouthYs = lut((s) => yOf(clamp(s, 0.0002, corner), spline(mouthLine)(clamp(s, 0.0002, corner))), 512);
    const coverEdge: Pts = [
      [-1, gill - 0.075],
      [-0.75, gill - 0.045],
      [-0.4, gill - 0.012],
      [-0.05, gill],
      [0.3, gill - 0.008],
      [0.6, gill - 0.03],
      [0.85, gill - 0.065],
      [1, gill - 0.09],
    ];
    const coverS = lut((t) => spline(coverEdge)(t * 2 - 1), 256);
    const edgeAt = (up: number): number => coverS((up + 1) / 2);

    /** Folds of skin under the throat, as heights at s; shared by the shape and the paint. */
    const foldAt = (s: number, y: number): number => {
      if (s < 0.05 || s > gill + 0.05) return 0;
      const b = bottom(s);
      const t = (y - b) / Math.max(0.01, cornerY - b);
      if (t > 1.25) return 0;
      let m = 0;
      for (let k = 0; k < 4; k++) {
        const c = 0.18 + 0.23 * k + 0.1 * Math.sin(s * 21 + k * 1.7) + 0.05 * Math.sin(s * 53 + k * 3.1);
        const w = 0.05 + 0.02 * Math.sin(k * 5 + s * 30);
        const from = 0.09 + 0.03 * fract(k * 0.37);
        m = Math.max(m, Math.exp(-(((t - c) / w) ** 2)) * smooth(from, from + 0.07, s) * smooth(gill + 0.05, gill - 0.02, s) * (0.6 + 0.4 * Math.sin(s * 37 + k * 2.3)));
      }
      return m;
    };
    /** The short dark creases across the lower rear of the gill cover: 0..1. */
    const creaseAt = (s: number, up: number): number => {
      let m = 0;
      for (let k = 0; k < 3; k++) {
        const d = s - (edgeAt(up) - 0.017 - 0.021 * k - 0.012 * (up + 0.4) * (k + 1)) - 0.003 * Math.sin(up * 9 + k * 2);
        const lo = -0.82 + 0.1 * k;
        const hi = 0.12 - 0.22 * k;
        m = Math.max(m, Math.exp(-((d / (0.0034 - 0.0006 * k)) ** 2)) * smooth(lo, lo + 0.25, up) * smooth(hi, hi - 0.3, up) * (1 - 0.22 * k));
      }
      return m;
    };
    const sculpt = (s: number, up: number): number => {
      if (s > 0.62) return 0;
      const y = yOf(s, up);
      let d = 0;
      if (s < gill + 0.08) {
        // the brow over each eye, and the hollow in front of it
        const de = Math.hypot(s - eyeS, y - eyeY) / eyeR;
        if (de < 5) d += 0.0036 * Math.exp(-((de / 1.9) ** 2)) - 0.0008 * Math.exp(-(((de - 3) / 0.9) ** 2));
        // the strong jaw muscles either side of a shallow groove down the middle of the skull
        const skull = smooth(0.06, 0.12, s) * smooth(gill + 0.05, gill - 0.03, s);
        d -= 0.0034 * skull * Math.exp(-(((1 - up) / 0.035) ** 2));
        d += 0.003 * skull * Math.exp(-(((up - 0.72) / 0.2) ** 2)) * smooth(0.12, 0.2, s);
        // the gill cover's bulge, the dip behind it
        const ds = s - edgeAt(up);
        const flap = smooth(-0.9, -0.5, up) * smooth(0.85, 0.5, up);
        d += 0.0052 * flap * Math.exp(-(((ds + 0.045) / 0.03) ** 2));
        d -= 0.005 * flap * Math.exp(-(((ds - 0.014) / 0.014) ** 2));
        // the rolled lips, thick at the front
        const dm = y - mouthYs(s);
        if (s < corner + 0.03) {
          const f = smooth(corner + 0.03, corner - 0.02, s) * smooth(0, 0.012, s + 0.006);
          d += 0.0042 * f * (Math.exp(-(((dm - 0.0062) / 0.0048) ** 2)) + 0.8 * Math.exp(-(((dm + 0.0065) / 0.0048) ** 2)));
          d -= 0.0016 * f * Math.exp(-(((dm - 0.0155) / 0.004) ** 2));
        }
        d -= 0.0024 * creaseAt(s, up);
        d -= 0.0055 * folds * foldAt(s, y);
      }
      // soft slabs of muscle along the flank
      const fl = smooth(gill, gill + 0.08, s) * smooth(0.62, 0.5, s) * smooth(-0.95, -0.5, up) * smooth(0.8, 0.45, up);
      if (fl > 0) d += 0.0004 * fl * Math.sin((s - 0.05 * Math.abs(up + 0.1)) * 150);
      return d;
    };

    // ---- fins ----
    const line = (a: number, b: number) => (u: number): number => mix(a, b, u);
    // the sail on its back
    const dF = g.per(0.36, 0.32, 0.35, 0.37, 0.375);
    const dT = g.per(0.545, 0.505, 0.553, 0.565, 0.592);
    const dH = g.per(1.02, 1, 0.95, 0.86, 0.93);
    const dx = (x: number): number => dF + ((x - 0.32) / 0.185) * (dT - dF);
    const DP = (p: Pts): Pts => p.map(([x, h]) => [dx(x), h * dH]);
    const dRoot = line(dF, dT);
    const dorsal = fan({
      root: (u) => [dRoot(Math.pow(u, 0.9)), 0],
      first: DP([[0.32, 0], [0.345, 0.018], [0.38, 0.049], [0.42, 0.081], [0.46, 0.104], [0.498, 0.116]]),
      trail: DP([[0.498, 0.116], [0.508, 0.1], [0.516, 0.078], [0.52, 0.052], [0.519, 0.026], [0.51, 0.006]]),
      rays: 9,
      rag: 0.085,
      seed: 3,
    });
    // the little fatty fin behind it
    const aF = g.per(0.648, 0.612, 0.64, 0.655, 0.65);
    const aT = g.per(0.738, 0.702, 0.722, 0.736, 0.728);
    const aH = g.per(0.044, 0.037, 0.036, 0.033, 0.036);
    const AP = (p: Pts): Pts => p.map(([x, h]) => [mix(aF, aT, x), h * aH]);
    const adipose = fan({
      root: (u) => [mix(aF, aT, u), 0],
      first: AP([[0, 0], [0.25, 0.36], [0.55, 0.78], [0.86, 1]]),
      trail: AP([[0.86, 1], [1.02, 0.92], [1.12, 0.66], [1.13, 0.34], [1.02, 0.04]]),
      rays: 10,
      rag: 0.03,
      seed: 5,
    });
    const nF = g.per(0.65, 0.622, 0.648, 0.66, 0.65);
    const nT = g.per(0.742, 0.71, 0.738, 0.745, 0.752);
    const nH = g.per(0.052, 0.046, 0.043, 0.047, 0.062);
    const NP = (p: Pts): Pts => p.map(([x, h]) => [mix(nF, nT, x), h * nH]);
    const anal = fan({
      root: (u) => [mix(nF, nT, u), 0],
      first: NP([[0, 0], [0.25, 0.34], [0.6, 0.8], [0.88, 1]]),
      trail: NP([[0.88, 1], [1.02, 0.92], [1.1, 0.66], [1.1, 0.34], [1.02, 0.04]]),
      rays: 8,
      rag: 0.05,
      seed: 7,
    });
    // the tail: a shallow fork with pointed lobes, measured from the middle of the stalk
    const tU = g.per(1.09, 1, 1.05, 1.15, 1.3);
    const tL = g.per(0.98, 1, 1.07, 1.16, 1.4);
    const tk = (y: number): number => y * (y > 0 ? tU : tL);
    const TP = (p: Pts): Pts => p.map(([s, y]) => [s, tk(y)]);
    const hs = 0.5 * (top(0.775) - bottom(0.775)) * 0.96;
    const notch: Pts = g.index === 4 ? [[0.952, 0.05], [0.945, 0.057], [0.968, 0.061]] : [[0.951, 0.05]];
    const tail = fan({
      root: (u) => {
        const t = 2 * u - 1;
        return [0.775 + 0.032 * (1 - t * t), t * hs];
      },
      first: [[0.775, -hs], ...TP([[0.805, -0.046], [0.85, -0.079], [0.9, -0.104], [0.945, -0.116], [0.974, -0.113]])],
      last: [[0.775, hs], ...TP([[0.805, 0.055], [0.85, 0.081], [0.9, 0.099], [0.95, 0.108], [1, 0.104]])],
      trail: TP([[0.974, -0.113], [0.965, -0.09], [0.949, -0.06], [0.932, -0.03], [0.925, -0.004], [0.932, 0.02], ...notch, [0.975, 0.075], [1, 0.104]]),
      rays: 19,
      rag: 0.018,
      seed: 11,
      off: (u, v) => 0.006 * v * v * Math.sin(3.2 * u + 0.6),
    });
    const pL = g.per(0.155, 0.15, 0.17, 0.18, 0.195) / 0.172;
    const pectoral = fan({
      root: (u) => [0, mix(-0.017, 0.017, u) * pL],
      first: [[0, -0.017], [0.05, -0.036], [0.1, -0.05], [0.14, -0.056], [0.168, -0.054]].map(([a, c]) => [a * pL, c * pL] as [number, number]),
      trail: [[0.168, -0.054], [0.175, -0.034], [0.172, -0.008], [0.158, 0.02], [0.128, 0.045], [0.088, 0.055], [0.045, 0.045], [0.012, 0.02]].map(([a, c]) => [a * pL, c * pL] as [number, number]),
      rays: 11,
      rag: 0.03,
      seed: 13,
      // (cupped, its tip bent up by the water)
      off: (u, v) => 0.016 * v * v * (1 - u) - 0.012 * Math.sin(Math.PI * u) * v,
    });
    const vL = g.per(0.085, 0.08, 0.078, 0.08, 0.09) / 0.08;
    const pelvic = fan({
      root: (u) => [0, mix(-0.011, 0.011, u) * vL],
      first: [[0, -0.011], [0.03, -0.021], [0.06, -0.026], [0.079, -0.025]].map(([a, c]) => [a * vL, c * vL] as [number, number]),
      trail: [[0.079, -0.025], [0.083, -0.012], [0.08, 0.006], [0.068, 0.022], [0.044, 0.029], [0.015, 0.018]].map(([a, c]) => [a * vL, c * vL] as [number, number]),
      rays: 6,
      rag: 0.05,
      seed: 17,
      off: (u, v) => -0.006 * Math.sin(Math.PI * u) * v,
    });

    // =====================================================================
    // 3. The skin
    // =====================================================================
    const C = srgb;
    const BACK = C(g.per(0x5a4a2c, 0x725f4f, 0x64543c, 0x54462c, 0x4e4228));
    const WARM = C(g.per(0x6f5c34, 0x80694f, 0x755e3c, 0x6c5630, 0x6e5830));
    const COOL = C(g.per(0x4c4636, 0x60544b, 0x54493c, 0x463f32, 0x413a2e));
    const RIDGE = C(g.per(0x3c321f, 0x5a4c44, 0x43382c, 0x382e20, 0x342b1e));
    const SPOT = C(g.per(0x2a2114, 0x1d1510, 0x211a12, 0x1f1811, 0x1d1710));
    const BLACK = C(g.per(0x2a2018, 0x17130f, 0x1e1812, 0x221a13, 0x231a13));
    const CREAM = C(g.per(0xe9d49a, 0xf7e09c, 0xefd48e, 0xe7ca84, 0xe2c47c));
    const CREAM2 = C(g.per(0xdcbf7c, 0xe8c676, 0xd8b468, 0xcca964, 0xc69f5a));
    const THROAT = C(g.per(0xdccfae, 0xe4dcd0, 0xd8c8a4, 0xd2be94, 0xc8b080));
    const TAN = C(g.per(0xa08c6c, 0x8a7a62, 0x9c866a, 0x9a8364, 0x94805c));
    const PINK = C(0xd29a86);
    const CREASE = C(0x241b15);

    const strip = STRIPE.map((r) => r[0]);
    const mid = lut(spline(STRIPE.map((r) => [r[0], r[1]] as [number, number])), 512);
    const hgt = lut(spline(STRIPE.map((r) => [r[0], r[2]] as [number, number])), 512);
    const s0 = strip[0];

    const tailMid = 0.5 * (top(tailBase) + bottom(tailBase));
    const tailHot = C(g.per(0xe07018, 0xf04a06, 0xdc3806, 0xbc2412, 0xac1e14));
    /** Where the stalk turns into the tail: 0 skin .. 1 flame, at (s, height from the middle of the stalk). */
    const tailTurn = (s: number, y: number): number => {
      const k = y / hs;
      const at = 0.826 - 0.02 * k * k + 0.02 * (noise(k * 6 + 3, 1, 91) - 0.5) * 2 + 0.012 * (noise(k * 19, 2, 92) - 0.5) * 2;
      return smooth(at - 0.012, at + 0.012, s);
    };

    /** The whole skin, head and body: one painter, so there is no seam where they meet. */
    const paint = (p: BodyPoint, onHead: boolean): Skin => {
      const { s, up, x, y, z } = p;
      const v = p.q * around(s);
      const edge = edgeAt(up);
      const cloud = fbm(x * 7 + 3, v * 7, 3, 3);
      const mott = fbm(x * 38, v * 38, 7, 3);
      const fine = noise3(x * 420, y * 420, z * 420, 5);
      const grain = noise3(x * 1100, y * 1100, z * 1100, 9);

      // ---- the dark top ----
      let col = mixC(BACK, WARM, smooth(0.42, 0.78, cloud));
      col = mixC(col, COOL, smooth(0.5, 0.2, cloud) * 0.7);
      col = mixC(col, RIDGE, smooth(0.62, 1, up) * 0.55 * smooth(0.02, 0.2, s));
      col = mulC(col, 0.86 + 0.28 * mott);
      // the snout and the brow are rubbed paler
      col = mixC(col, WARM, smooth(0.09, 0.0, s) * 0.45);

      // ---- spots: fine dots over the head, bigger ones over the back ----
      const onBody = smooth(edge - 0.045, edge + 0.025, s);
      let sp = 0;
      if (onBody < 1) {
        const c = spotCell * mix(0.34, 0.6, smooth(0.03, 0.27, s));
        const [d, id] = cells3(x / c, y / c, z / c, 141);
        const r = (0.32 + 0.2 * fract(id * 37.1)) * (0.75 + 0.5 * noise3(x * 330, y * 330, z * 330, 143));
        const soft = Math.max(0.13, (0.8 * p.px) / c);
        sp = (1 - onBody) * (id < spotFill ? smooth(r + soft, r - soft, d) * (0.55 + 0.45 * fract(id * 91.7)) : 0) * smooth(0.0, 0.03, s) * mix(0.75, 1, smooth(0.04, 0.16, s));
      }
      let web = 0;
      if (onBody > 0) {
        // (a little longer than tall, smaller toward the tail and low on the side)
        const c = spotCell * mix(1, 0.72, smooth(0.45, 0.8, s));
        const wx = x + 0.004 * (noise(x * 130, v * 130, 21) - 0.5);
        const wy = v + 0.004 * (noise(x * 130, v * 130, 22) - 0.5);
        cells2(wx / (c * 1.12), wy / (c * 0.86), 101);
        const [d1, d2, id] = near;
        const r = (0.25 + 0.2 * fract(id * 53.3)) * (0.78 + 0.44 * noise(x * 420, v * 420, 23));
        const soft = Math.max(0.12, (0.8 * p.px) / c);
        const one = id < spotFill ? smooth(r + soft, r - soft, d1) * (0.62 + 0.38 * fract(id * 17.9)) : 0;
        // small specks fill the gaps
        cells2(wx / (c * 0.52), wy / (c * 0.46), 131);
        const two = near[2] < 0.5 ? smooth(0.34, 0.16, near[0]) * 0.4 : 0;
        sp = Math.max(sp, onBody * Math.max(one, two) * smooth(0.84, 0.7, s) * (0.72 + 0.28 * smooth(0.95, 0.6, up)));
        // the giraffe's net over an old fish's shoulder: cream where two dark patches meet
        if (net > 0) {
          const zone = net * smooth(s0 - 0.01, s0 + 0.03, s) * smooth(0.64, 0.46, s) * smooth(0.13, 0.085, y - 0.02 * (cloud - 0.5)) + 0.8 * net * smooth(0.5, 0.62, s) * smooth(0.024, 0.006, y - mid(s) - hgt(s));
          const strong = smooth(0.05, 0.0, y - mid(s) - hgt(s));
          web = clamp(zone, 0, 1) * smooth(0.13 + 0.16 * strong, 0.05 + 0.06 * strong, d2 - d1 + 0.12 * (noise(x * 300, v * 300, 35) - 0.5)) * smooth(0.32, 0.5, fbm(x * 26, v * 26, 31, 2) + 0.12 * strong) * smooth(-0.004, 0.002, y - mid(s)) * onBody;
        }
      }
      sp *= 0.75 + 0.45 * smooth(0.25, 0.7, fbm(x * 13, v * 13, 33, 2));
      col = mixC(col, mulC(SPOT, 0.85 + 0.3 * fine), Math.min(1, sp) * g.per(0.85, 0.88, 0.88, 0.9, 0.9));

      // ---- the stripe and the black under it ----
      const rag = 0.0035 * (fbm(x * 13, 3, 39, 2) - 0.5) * 2 + ragged * (0.0062 * (fbm(x * 44, y * 44 + 9, 41, 3) - 0.5) * 2 + 0.004 * (noise(x * 170, y * 170, 43) - 0.5) * 2);
      const m = mid(s);
      const h = hgt(s);
      const e = Math.max(0.0009, p.px);
      const above = y - (m + h) + rag;
      const under = y - (m - h) - 1.15 * rag - 0.0045 * ragged * (noise(x * 60, 5, 47) - 0.5);
      const start = smooth(-0.006, 0.012, s - s0 - 0.004 + 0.9 * rag + 0.012 * Math.abs((y - m) / h));
      const stop = smooth(0.834, 0.818, s + 1.2 * rag + 0.02 * Math.abs((y - m) / h));
      let band = smooth(e, -e, above) * smooth(-e, e, under) * (onHead ? 0 : 1) * start * stop;
      band = Math.max(band, web);
      // a cream collar behind the gill cover, down to the root of the fin
      if (!onHead && s < edge + 0.03) band = Math.max(band, 0.9 * smooth(0.016, 0.008, s - edge + 1.5 * rag) * smooth(m, m - 0.012, y) * smooth(-0.92, -0.75, up));
      const low = smooth(e, -e, under) * onBody;
      let black = mulC(BLACK, 0.8 + 0.5 * mott);
      black = mixC(black, BACK, 0.18 * smooth(0.55, 0.8, cloud));
      // (the belly under the black: pale in the big ones, with a torn edge)
      if (paleBelly > 0) {
        const yB = bottom(s) + g.per(0.03, 0, 0.026, 0.03, 0.034) * (0.45 + 0.55 * smooth(0.36, 0.6, s)) + 0.012 * (fbm(x * 24, v * 24, 51, 3) - 0.5) * 2;
        const pale = smooth(yB + 0.007, yB - 0.006, y) * smooth(0.84, 0.76, s) * paleBelly;
        black = mixC(black, mulC(TAN, 0.8 + 0.4 * mott), pale);
      }
      // toward the tail the black gives out and the cream runs to the belly line
      black = mixC(black, mulC(mixC(CREAM2, TAN, 0.45), 0.9 + 0.2 * mott), smooth(0.7, 0.79, s + 0.03 * (cloud - 0.5)) * g.per(0.85, 0.3, 0.8, 0.85, 0.85));
      col = mixC(col, black, low);
      // the back darkens just over the stripe
      col = mulC(col, 1 - 0.22 * smooth(0.007, 0.0, above) * smooth(-0.002, 0.001, above) * (1 - low) * onBody);
      const mid01 = clamp((y - (m - h)) / (2 * h), 0, 1);
      let cream = mixC(CREAM2, CREAM, smooth(0.05, 0.6, mid01) * (0.6 + 0.6 * mott));
      cream = mulC(cream, 0.93 + 0.12 * cloud + 0.05 * (fine - 0.5));
      col = mixC(col, cream, band);
      // its feeling line: a thread of pores along the stripe
      const side = Math.abs(y - (m + 0.32 * h) - 0.0012 * Math.sin(s * 60));
      const thread = smooth(0.0011, 0.0003, side) * smooth(gill + 0.02, gill + 0.08, s) * smooth(0.8, 0.74, s) * (0.35 + 0.65 * noise(s * 260, 1, 53));
      col = mixC(col, CREASE, thread * 0.42 * band);

      // ---- the cream underside of the head ----
      const yM = mouthYs(s);
      const lipBand = g.per(0.011, 0.0095, 0.013, 0.013, 0.014);
      const yC = s < corner ? yM + lipBand : mix(yM + lipBand, creamY, smooth(corner, corner + 0.05, s));
      const hr = 0.004 * (fbm(x * 60, y * 60, 61, 3) - 0.5) * 2 * (0.6 + 0.8 * ragged) * smooth(0.02, 0.1, s);
      const soft = 0.0016 + 0.004 * smooth(0.12, 0.25, s);
      const front = 1 - smooth(edge - 0.004, edge + 0.004 + 0.022 * smooth(-0.3, -0.9, up), s);
      let face = smooth(yC + soft, yC - soft, y + hr) * front;
      // the fleshy rear rim of the gill cover is cream too, streaked
      const rim = smooth(-0.03, -0.006, s - edge) * (s < edge ? 1 : 0) * smooth(creamY + 0.045, creamY + 0.02, y + 0.5 * hr) * smooth(0.3, 0.6, noise((s - edge) * 260, up * 5, 63) + 0.25);
      face = Math.max(face, 0.85 * rim);
      if (face > 0) {
        const down = smooth(yC - 0.008, yC - 0.026, y);
        let fc = mixC(mixC(CREAM2, CREAM, 0.5 + 0.5 * mott), THROAT, down);
        // blood under thin skin: pinker by the mouth and in the folds, greyer below
        fc = mixC(fc, PINK, 0.34 * smooth(0.02, 0.0, Math.abs(y - yM)) * smooth(corner + 0.05, corner - 0.02, s) + 0.16 * smooth(0.55, 0.75, cloud));
        fc = mixC(fc, COOL, 0.14 * down * smooth(0.45, 0.75, fbm(x * 22, v * 22, 67, 3)));
        fc = mulC(fc, 0.88 + 0.2 * mott);
        // a few stray freckles along the border
        fc = mixC(fc, BACK, 0.6 * sp * smooth(0.016, 0.0, yC - y) * smooth(0.1, 0.14, s));
        col = mixC(col, fc, face);
      }

      // ---- creases ----
      const cr = creaseAt(s, up);
      const fo = foldAt(s, y) * Math.min(1, 0.35 + folds);
      col = mixC(col, mulC(CREASE, 1.1), cr * 0.92);
      col = mixC(col, mulC(TAN, 0.62), fo * 0.55 * face);
      // the hollow the pectoral fin folds into
      const arm = Math.exp(-(((s - gill - 0.004) / 0.012) ** 2)) * smooth(0.1, -0.2, up) * smooth(-0.95, -0.7, up);
      col = mixC(col, CREASE, arm * 0.55 * (1 - band * 0.8));

      // the skin of the stalk gives way to the flame of the tail in points, in step with the fin's own paint
      if (s > 0.76) col = mixC(col, mulC(tailHot, 0.8 + 0.3 * mott), tailTurn(s, y - tailMid));
      const rough = 0.44 + 0.14 * (fbm(x * 30, v * 30, 71, 2) - 0.5) * 2 - 0.05 * sp + 0.05 * face;
      return {
        col: mulC(col, 0.965 + 0.07 * grain),
        h: 0.00026 * fine + 0.00012 * grain + 0.0006 * (noise3(x * 120, y * 120, z * 120, 13) - 0.5) * (onHead ? 1 : 0.55) + 0.0001 * sp - 0.0012 * cr - 0.0008 * fo - 0.0003 * thread,
        rough: clamp(rough, 0.2, 0.8),
        metal: 0,
      };
    };

    // ---- the fins' paint ----
    interface Look {
      /** The flame of the outer part (from, to), the dark root, and the pale rim of the leading ray. */
      hot: number;
      deep: number;
      dark: number;
      lead: number;
      /** How far out the dark reaches (0..1), and how raggedly. */
      reach: number;
      jag: number;
      /** Widths of the coloured first and last rays, in u. */
      first: number;
      last: number;
      /** Extra reach of the dark in the middle of the fan (the tail's dark wedge). */
      wedge?: number;
      thin: number;
      seed: number;
      /** The tail: its root wears the colours of the stalk. */
      join?: boolean;
    }
    const finSkin = (o: Look): FinPainter => {
      const HOT = C(o.hot);
      const DEEP = C(o.deep);
      const DARK = C(o.dark);
      const LEAD = C(o.lead);
      return (p: FinPoint): Skin => {
        const { u, v } = p;
        const cell = u * p.rays;
        const id = Math.floor(cell);
        const t = Math.abs(cell - id - 0.5);
        const aa = Math.max(p.du * p.rays, 0.012);
        // each ray splits in two, then in four
        const d1 = Math.abs(t - 0.23 * smooth(0.22 + 0.1 * hash(id, 1, o.seed), 0.62, v));
        const d2 = Math.abs(d1 - 0.105 * smooth(0.5, 0.9, v));
        const w = mix(0.1, 0.034, v);
        const ray = smooth(w + aa, w * 0.35, d2) * Math.min(1, (2.2 * w) / (w + aa));
        const strand = noise(cell * 4 + 0.5, v * 2.2, o.seed + 2);
        const run = fbm(cell * 5.3, v * 3 + id, o.seed + 3, 3);
        // the dark root climbs between the rays in long fingers; the rays carry the colour down into it
        const reach = o.reach + (o.wedge ?? 0) * Math.exp(-(((u - 0.5) / 0.2) ** 2)) + o.jag * (strand - 0.5) * 1.5 + 0.1 * o.jag * (noise(cell * 13, 3, o.seed + 4) - 0.5) - 0.14 * ray * smooth(0.05, 0.4, o.reach);
        const soft = 0.07 + 0.16 * o.jag;
        const dark = smooth(reach + soft, reach - soft, v);
        let col = mixC(HOT, DEEP, smooth(0.35, 0.75, run) * 0.75 + 0.25 * smooth(0.9, 0.3, v));
        // rays a shade deeper where they are lit from behind, the web between a little lighter
        col = mulC(col, 1 - (o.wedge === undefined ? 0.18 : 0.07) * ray + 0.12 * (run - 0.5));
        let dk = mulC(DARK, 0.8 + 0.5 * run);
        dk = mixC(dk, mixC(DARK, C(0x7d6c62), 0.55), ray * 0.42);
        col = mixC(col, dk, dark);
        // the thick first ray and the last thin one keep their colour right down
        const lead = smooth(o.first, o.first * 0.45, u) * smooth(0.0, 0.06, v);
        col = mixC(col, mulC(LEAD, 0.86 + 0.28 * run), lead * 0.95);
        if (o.last > 0) col = mixC(col, HOT, smooth(1 - o.last, 1 - 0.4 * o.last, u) * 0.8 * smooth(0.05, 0.2, v));
        // the very edge: worn and paler
        const rim = smooth(0.955, 0.995, v);
        col = mixC(col, mixC(HOT, C(0xf6c890), 0.35), rim * 0.4);
        // the skin of the body runs up on to its root
        let flesh = smooth(0.1 + 0.05 * strand, 0.0, v);
        if (o.join) {
          const [fs, fy] = tail(u, v);
          flesh = 1 - tailTurn(fs, fy);
          // dark above and below the end of the stripe, running out along the rays
          const kk = Math.abs(fy / hs);
          col = mixC(col, dk, 0.85 * smooth(0.875, 0.81, fs + 0.03 * (strand - 0.5) + 0.02 * (run - 0.5)) * smooth(0.45, 0.95, kk));
          if (flesh > 0) {
            // (grey-brown above, the end of the cream stripe in the middle, tan below)
            const sy = fy + tailMid;
            const m = mid(0.82);
            const h = hgt(0.82);
            let sk = mulC(mixC(BACK, DARK, 0.45), 0.8 + 0.4 * run);
            sk = mixC(sk, mulC(CREAM2, 0.9 + 0.2 * run), smooth(m + h + 0.002, m + h - 0.002, sy + 0.004 * (strand - 0.5)) * smooth(m - 1.15 * h, m - 0.95 * h, sy) * smooth(0.834, 0.818, fs + 0.012 * (run - 0.5)));
            col = mixC(col, sk, flesh);
          }
        } else col = mixC(col, mulC(DARK, 1.15), flesh * 0.8);
        const joint = smooth(0.2, 0.0, Math.abs(fract((v * p.len) / 0.0034 + 0.4 * id) - 0.5)) * smooth(0.25, 0.5, v) * ray;
        col = mulC(col, (1 - 0.1 * joint) * (0.94 + 0.12 * noise(u * p.span * 900, v * p.len * 900, o.seed + 6)));
        const hgt2 = (o.wedge === undefined ? 0.0004 : 0.0002) * ray * (1 - 0.45 * v) * (1 - flesh) + 0.0011 * lead - 0.0003 * smooth(0.2, 0.5, t) + 0.00012 * noise(u * p.span * 500, v * p.len * 500, o.seed + 7);
        return { col, h: hgt2, rough: 0.68 + 0.14 * (run - 0.5) + 0.04 * dark, metal: o.thin * (1 - flesh) * mix(1, 0.3, dark) * (1 - 0.35 * ray) * (1 - 0.6 * lead) };
      };
    };
    const HOT = g.per(0xf89020, 0xff590c, 0xfa500c, 0xe63c1a, 0xd82e1a);
    const DEEP = g.per(0xe86410, 0xf23c04, 0xe43404, 0xc02210, 0xb01a12);
    const SAIL = g.per(0xf89e2a, 0xff6810, 0xf87a14, 0xec6e1c, 0xea701e);
    const SAILD = g.per(0xe07018, 0xfa5008, 0xe65408, 0xcc4614, 0xc84614);
    const DARK = g.per(0x40281a, 0x1d1613, 0x2a1b15, 0x2e1c16, 0x2c1b16);
    const RED = g.per(0xd86a24, 0xf05a26, 0xcc4822, 0xb83a20, 0xb0341e);
    const REDD = g.per(0xb24a1a, 0xd03c18, 0x98321a, 0x842a1a, 0x7c261a);
    const LEAD = g.per(0xecb870, 0xec7c48, 0xe49a62, 0xdc9660, 0xd48e58);
    const low = { dark: DARK, lead: LEAD, first: 0.055, last: 0.05 };
    const SAIL_FIN = finSkin({ hot: SAIL, deep: SAILD, ...low, lead: g.per(0xf0b060, 0xf27a34, 0xeea050, 0xe89a4c, 0xe0924a), reach: g.per(0.5, 0.6, 0.53, 0.52, 0.52), jag: 0.36, first: 0.05, last: 0, thin: 0.9, seed: 301 });
    const FAT_FIN = finSkin({ hot: SAIL, deep: SAILD, ...low, lead: g.per(0xf0a040, 0xf26a24, 0xec8030, 0xe67a30, 0xe07830), reach: 0.42, jag: 0.5, first: 0.12, last: 0, thin: 0.6, seed: 311 });
    const TAIL_FIN = finSkin({ hot: HOT, deep: DEEP, ...low, lead: HOT, dark: g.per(0x5a3420, 0x3a251c, 0x43231a, 0x42201a, 0x3e1c18), reach: g.per(0.04, 0.08, 0.1, 0.14, 0.18), jag: 0.3, wedge: 0.04, join: true, first: 0.03, last: 0.03, thin: 0.9, seed: 321 });
    const ARM_FIN = finSkin({ hot: RED, deep: REDD, ...low, reach: g.per(0.62, 0.98, 0.62, 0.56, 0.54), jag: g.per(0.4, 0.2, 0.4, 0.45, 0.45), first: 0.06, thin: 0.55, seed: 331 });
    const LOW_FIN = finSkin({ hot: RED, deep: REDD, ...low, reach: g.per(0.55, 0.88, 0.6, 0.55, 0.5), jag: 0.4, thin: 0.55, seed: 341 });

    const flat: Pts = [[0, 0], [1, 0]]; // (these fins are written out as surfaces)
    const wk = g.per(0.72, 1, 1.05, 1.15, 1.35);
    const wl = g.per(1.05, 1, 1, 0.98, 1.05);
    const PALE = g.per(0xe0c8a0, 0xe6a074, 0xdcc096, 0xd8ba8c, 0xd2b080);
    const TIP = g.per(0xd8c4a4, 0xd8b098, 0xccb092, 0xc4a684, 0xbc9c78);

    return {
      back,
      belly,
      width,
      boxTop: [[0, 2.2], [0.05, 2.3], [0.15, 2.45], [0.25, 2.35], [0.4, 2.1], [0.6, 2.05], [tailBase, 2.0]],
      boxBelly: [[0, 2.3], [0.1, 2.5], [0.3, 2.5], [0.5, 2.3], [tailBase, 2.0]],
      snout,
      tailBase,

      head: {
        edge: coverEdge,
        gill: { lift: 0.0032, from: -0.95, to: 0.6 },
        mouth: {
          line: mouthLine,
          lip: 0.0052,
          lipColour: g.per(0xd8b480, 0xdcb48a, 0xd2ac7c, 0xcca678, 0xc49c6c),
          cut: 0.0012,
          open: { gape: g.per(5, 7, 6, 6, 5), inside: 0xb4605a, throat: 0x100505, depth: 0.95 },
        },
        eye: { at: [eyeS, upOf(eyeS, eyeY)], r: eyeR, pupil: 0.62, iris: g.per(0xa8461a, 0x8a6a24, 0x9a5a22, 0x96501e, 0x8a4a1c), ring: g.per(0xf0a860, 0xe6c65a, 0xe0a050, 0xd89848, 0xc88a44) },
        nostrils: [
          { at: [eyeS * 0.42, upOf(eyeS * 0.42, mix(mouthY, eyeY, 0.72))], r: 0.0026 },
          { at: [eyeS * 0.66, upOf(eyeS * 0.66, eyeY + 0.006)], r: 0.0022 },
        ],
        barbels: [
          // the long pair, from the ends of the upper lip: thick at the root, out to the side and down
          { at: [0.028, upOf(0.028, mouthYs(0.028) + 0.0055)], len: 0.27 * wl, r: 0.0046 * wk, dir: [-0.42, 0.12, 1], droop: 0.75, trail: 0.42, colour: PALE, tip: TIP, sway: 0.42, wave: 0.7, taper: [0.2, 0.55] },
          // two pairs under the chin
          { at: [0.062, upOf(0.062, mix(mouthYs(0.062), bottom(0.062), 0.55))], len: 0.155 * wl, r: 0.0031 * wk, dir: [0.05, -0.7, 0.75], droop: 0.45, trail: 0.7, colour: PALE, tip: TIP, sway: 0.5, wave: 0.8, taper: [0.2, 0.6] },
          { at: [0.044, upOf(0.044, mix(mouthYs(0.044), bottom(0.044), 0.88))], len: 0.11 * wl, r: 0.0026 * wk, dir: [-0.1, -0.9, 0.35], droop: 0.35, trail: 0.75, colour: PALE, tip: TIP, sway: 0.5, wave: 0.8, taper: [0.2, 0.6] },
        ],
      },

      fins: {
        median: [
          { name: 'dorsal', on: 'back', from: dF, to: dT, edge: flat, rake: 0, rays: 9, thick: 0.0052, paint: SAIL_FIN, shape: dorsal },
          { name: 'adipose', on: 'back', from: aF, to: aT, edge: flat, rake: 0, rays: 10, thick: 0.0056, paint: FAT_FIN, shape: adipose },
          { name: 'anal', on: 'belly', from: nF, to: nT, edge: flat, rake: 0, rays: 8, thick: 0.0045, paint: LOW_FIN, shape: anal },
        ],
        tail: { root: 0.775, edge: flat, rays: 19, thick: 0.0062, paint: TAIL_FIN, shape: tail },
        paired: [
          {
            name: 'pectoral',
            base: [[gill - 0.034, upOf(gill - 0.034, bottom(gill - 0.034) + 0.031)], [gill - 0.006, upOf(gill - 0.006, bottom(gill - 0.006) + 0.052)]],
            dir: [0.8, -0.3, 0.62],
            edge: flat,
            rays: 11,
            thick: 0.0062,
            paint: ARM_FIN,
            shape: pectoral,
          },
          {
            name: 'pelvic',
            base: [[aF - 0.125, -0.93], [aF - 0.098, -0.84]],
            dir: [0.82, -0.5, 0.34],
            edge: flat,
            rays: 6,
            thick: 0.0045,
            paint: LOW_FIN,
            shape: pelvic,
          },
        ],
      },

      // (no scales: the kit still lays a field, the skin never looks at it)
      scales: { along: 2, rows: 1, from: gill, to: tailBase, relief: 0, jitter: 0 },
      skin: { head: (p) => paint(p, true), body: (p) => paint(p, false) },
      marks: g.per(
        [],
        [],
        [],
        [scar([0.176, upOf(0.176, -0.056)], [0.226, upOf(0.226, -0.004)], 0.0062, 0xd69a8a)],
        [scar([0.217, upOf(0.217, -0.016)], [0.28, upOf(0.28, 0.042)], 0.0072, 0xd69a8a)],
      ),
      hero: {
        tex: [2048, 1536],
        around: 96,
        step: 0.0085,
        headStep: 0.0042,
        finCols: [900, 40, 150],
        finRows: [-0.12, 0.06, 0.16, 0.28, 0.42, 0.56, 0.7, 0.84, 0.94, 1],
        eye: [32, 5],
        whisker: [36, 10],
      },
      wet: { coat: 0.85, gloss: 0.24, glow: 1.0 },
      sculpt,
    };
  },
};
