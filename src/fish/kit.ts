/**
 * The fish kit: builds a fish from a description of its species.
 *
 * A species is data: three outlines (the back, the belly and the width, each
 * a list of points from snout to tail), where the fins sit and how tall they
 * are, where the eye and mouth are, and a `paint` function that gives the
 * skin's colour at any point on the body. The kit turns that into a smooth
 * body mesh with a code-painted texture, a fin mesh, and a swimming flex done
 * in the vertex shader (no bones).
 *
 * This is the builder from Sandcastle Cays (`src/render/fish.ts`), brought
 * over as the starting point. Each species now lives in its own file under
 * `species/` and registers itself here, so several fish can be worked on at
 * once without touching the same file.
 *
 * `fishModel(kind)` gives a new Object3D at real size in metres: length along
 * +x with the head at +x, back up (+y), centred on its bounding box.
 * `wiggle(obj, time, amount)` flexes it: call every frame with the clock in
 * seconds; amount 0 is still, 0.3 a gentle swim, 1 a fish thrashing on the line.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  TAU,
  clamp,
  cross,
  fract,
  grid,
  hash,
  lin,
  mix,
  mixC,
  mulC,
  noise,
  norm,
  paintTexture,
  scl,
  smooth,
  srgb,
  steps,
  sub,
  add,
  dot,
  type C3,
  type V3,
} from './paintkit';

/** A species' name in the code, e.g. 'arapaima'. */
export type FishKind = string;

// ---------------------------------------------------------------------------
// Profiles
// ---------------------------------------------------------------------------

export type Pts = [number, number][];

/** Monotone cubic through the points (no overshoot), clamped at the ends. */
export function spline(pts: Pts): (s: number) => number {
  const n = pts.length;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  const m: number[] = new Array(n).fill(0);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const h = a * a + b * b;
    if (h > 9) {
      const t = 3 / Math.sqrt(h);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  return (s: number): number => {
    if (s <= xs[0]) return ys[0];
    if (s >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (i < n - 2 && s > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = (s - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

/** A fast lookup table of f on [0, 1]. */
export function lut(f: (s: number) => number, n = 1024): (s: number) => number {
  const a = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) a[i] = f(i / n);
  return (s: number): number => {
    const x = clamp(s, 0, 1) * n;
    const i = Math.min(n - 1, Math.floor(x));
    return a[i] + (a[i + 1] - a[i]) * (x - i);
  };
}

export interface MedianFin {
  /** Where along the body the fin's base runs (0 = snout, 1 = tail base). */
  s0: number;
  s1: number;
  /** Height along the base (u from front to back), in body lengths. */
  h: Pts;
  /** How far the rays lean back, at the front and at the back of the fin. */
  rake: [number, number];
  /** Spines with notches between them, over the front part of the fin. */
  spines?: { until: number; n: number; depth: number };
  rays: number;
  col: (u: number, v: number) => C3;
}

export interface PairedFin {
  s: number;
  /** Base, as heights on the side (sin of the angle round the body) at its two ends. */
  y0: number;
  y1: number;
  /** Fin length along the base (u from y0 to y1), in body lengths. */
  h: Pts;
  /** Direction the fin points: back, down, out. */
  dir: V3;
  rays: number;
  col: (u: number, v: number) => C3;
}

export interface Species {
  length: number;
  top: Pts;
  bot: Pts;
  wid: Pts;
  /** The rounded nose cap: its length (body lengths), and 0.5 = round .. 1 = pointed. */
  nose: number;
  noseRound: number;
  /** Narrowing toward the back ridge, and flatness of the sides (1 = oval, smaller = flatter). */
  keel: number;
  flat: number;
  mouth: { y: number; len: number; depth: number };
  eye: { s: number; y: number; r: number; iris: number; ring: number };
  /** Where the gill cover ends. */
  gill: number;
  dorsal: MedianFin[];
  anal: MedianFin[];
  caudal: { lobe: number; fork: number; span: number; rays: number; col: (u: number, v: number) => C3 };
  pectoral: PairedFin;
  pelvic: PairedFin;
  /** Body colour (sRGB) at s along the body, yn = height on the side (-1 belly .. 1 back), side = +1 right / -1 left. */
  paint: (s: number, yn: number, side: number, y: number) => C3;
  /** Metalness on the belly and on the back; roughness. */
  metal: [number, number];
  rough: number;
}

// ---------------------------------------------------------------------------
// Painting helpers the species share
// ---------------------------------------------------------------------------

const S3b2422 = srgb(0x3b2422);

/** A gradient between linear colours over v, the fin's base to its edge. */
export const finGrad = (base: number, edge: number, k = 1): ((u: number, v: number) => C3) => {
  const a = lin(base);
  const b = lin(edge);
  return (_u, v) => mixC(a, b, Math.pow(clamp(v, 0, 1), k));
};

/** Soft spots scattered on a jittered grid: returns 0..1 coverage. */
export function spots(a: number, b: number, seed: number, r0: number, r1: number, keep = 1): number {
  const ia = Math.floor(a);
  const ib = Math.floor(b);
  let best = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const ci = ia + i;
      const cj = ib + j;
      if (hash(ci, cj, seed + 3) > keep) continue;
      const cx = ci + 0.2 + 0.6 * hash(ci, cj, seed);
      const cy = cj + 0.2 + 0.6 * hash(ci, cj, seed + 1);
      const r = mix(r0, r1, hash(ci, cj, seed + 2));
      best = Math.max(best, smooth(r, r * 0.6, Math.hypot(a - cx, b - cy)));
    }
  }
  return best;
}

/** Faint overlapping scales: 0 inside a scale, up to 1 on its rear edge. */
export function scaleEdge(s: number, y: number, size: number): number {
  const a = s / size;
  const b = y / (size * 0.75);
  const row = Math.floor(b);
  const off = (row & 1) * 0.5;
  const fa = fract(a + off);
  const fb = fract(b) - 0.5;
  return smooth(0.22, 0.42, Math.hypot(fa - 0.15, fb * 1.25) * (fa > 0.15 ? 1 : 0.6));
}

/** Shading every fish shares: gill cover edge, mouth line, faint scales, a darker snout tip. */
export function common(c: C3, s: number, yn: number, y: number, sp: Species, scale = 0.035): C3 {
  let col = mulC(c, 1 - 0.07 * scaleEdge(s, y, scale) * smooth(sp.gill - 0.02, sp.gill + 0.06, s));
  // the gill cover: a soft darker crescent with a lighter rim just in front
  const gl = sp.gill - 0.035 * (1 - yn * yn);
  const dg = s - gl;
  const onSide = smooth(-0.95, -0.75, yn) * smooth(0.95, 0.75, yn);
  col = mulC(col, 1 - 0.14 * smooth(0.014, 0.0, Math.abs(dg)) * onSide);
  col = mulC(col, 1 + 0.07 * smooth(-0.04, -0.012, dg) * smooth(0.0, -0.012, dg) * onSide);
  // the mouth line
  const m = sp.mouth;
  col = mixC(col, S3b2422, smooth(0.05, 0.015, Math.abs(yn - m.y)) * smooth(m.len, m.len * 0.6, s) * 0.85);
  return col;
}

// ---------------------------------------------------------------------------
// The species list
// ---------------------------------------------------------------------------

const SPECIES = new Map<FishKind, Species>();

/** Adds a species to the kit (each file under `species/` is added in `species/index.ts`). */
export function registerSpecies(kind: FishKind, sp: Species): void {
  SPECIES.set(kind, sp);
  partsCache.delete(kind);
}

/** Every registered species, in the order they were added. */
export function fishKinds(): FishKind[] {
  return [...SPECIES.keys()];
}

/** Total length, snout to tail tips, in metres. */
export function fishLength(kind: FishKind): number {
  const sp = SPECIES.get(kind);
  if (!sp) throw new Error(`fish: unknown kind "${kind}"`);
  return sp.length;
}

// ---------------------------------------------------------------------------
// Building
// ---------------------------------------------------------------------------

/** Texture layout: the body over u in [0, BODY_U], the eye in a square at the top right. */
const BODY_U = 0.86;
const EYE_U = 0.9375;
const EYE_V = 0.125;
const EYE_RU = 0.055;
const EYE_RV = 0.11;
/** Length of the closed cap behind the tail stalk (hidden in the tail fin's base). */
const CAP = 0.014;

interface Shape {
  sp: Species;
  top: (s: number) => number;
  bot: (s: number) => number;
  wid: (s: number) => number;
}

function shapeOf(sp: Species): Shape {
  const nose = (s: number): number => {
    const t = Math.min(1, s / sp.nose);
    return Math.pow(Math.max(0, 1 - (1 - t) * (1 - t)), sp.noseRound);
  };
  const T = spline(sp.top);
  const B = spline(sp.bot);
  const W = spline(sp.wid);
  return { sp, top: lut((s) => T(s) * nose(s)), bot: lut((s) => B(s) * nose(s)), wid: lut((s) => W(s) * nose(s)) };
}

/** A point on the body (body length = 1): s from the snout (0) to the tail stalk (1, then a short closed cap), th round the body (0 = right side, pi/2 = back). */
function bodyPos(sh: Shape, s: number, th: number): V3 {
  let k = 1;
  let ss = s;
  if (s > 1) {
    k = Math.cos((Math.PI / 2) * Math.min(1, (s - 1) / CAP));
    ss = 1;
  }
  const sn = Math.sin(th);
  const c = Math.cos(th);
  const y = (sn >= 0 ? sh.top(ss) : sh.bot(ss)) * sn * k;
  const ac = Math.abs(c);
  let z = sh.wid(ss) * k * Math.sign(c) * Math.pow(ac, sh.sp.flat) * (1 - sh.sp.keel * Math.max(0, sn) ** 2);
  const m = sh.sp.mouth;
  if (ss < m.len) z *= 1 - m.depth * Math.exp(-(((sn - m.y) / 0.12) ** 2)) * smooth(m.len, m.len * 0.25, ss) * ac;
  return [1 - s, y, z];
}

function bodyNormal(sh: Shape, s: number, th: number): V3 {
  const e = 1e-3;
  const du = sub(bodyPos(sh, s, th + e), bodyPos(sh, s, th - e));
  const dv = sub(bodyPos(sh, s + e, th), bodyPos(sh, Math.max(0, s - e), th));
  return norm(cross(du, dv));
}

const BODY_VS = [
  0, 0.004, 0.012, 0.024, 0.04, 0.06, 0.084, 0.112, 0.145, 0.182, 0.222, 0.265, 0.31, 0.355, 0.4, 0.445, 0.49, 0.535, 0.58, 0.625, 0.67, 0.715,
  0.76, 0.805, 0.85, 0.89, 0.925, 0.955, 0.98, 1, 1 + CAP * 0.5, 1 + CAP * 0.85, 1 + CAP,
];

function buildBody(sh: Shape): THREE.BufferGeometry {
  // (rows handed to grid() in [0, 1]: it samples normals either side of each row, clamped to [0, 1])
  const top = 1 + CAP;
  return grid({
    us: steps(20),
    vs: BODY_VS.map((v) => v / top),
    wrapU: true,
    pos: (u, v) => bodyPos(sh, v * top, -Math.PI / 2 + TAU * u),
    uv: (u, v) => [Math.min(1, v * top) * BODY_U, u],
  });
}

/** An eye: a shallow glossy dome set into the side of the head, textured from the eye square. */
function buildEye(sh: Shape, side: 1 | -1): THREE.BufferGeometry {
  const e = sh.sp.eye;
  const th0 = Math.asin(clamp(e.y, -0.95, 0.95));
  const th = side > 0 ? th0 : Math.PI - th0;
  const C = bodyPos(sh, e.s, th);
  const N = bodyNormal(sh, e.s, th);
  const fwd = norm(sub([1, 0, 0], scl(N, N[0])));
  const up = norm(cross(N, fwd)).map((x) => x * side) as V3;
  const R = e.r;
  const bulge = 0.32 * R;
  const pos = (u: number, v: number): V3 => {
    const a = TAU * u;
    const off = add(scl(fwd, Math.cos(a) * R * v), scl(up, Math.sin(a) * R * v));
    return add(add(C, off), scl(N, bulge * (1 - v * v) - 0.18 * R * v * v));
  };
  // Orient it so the normals face out.
  const test = cross(sub(pos(0.26, 0.5), pos(0.24, 0.5)), sub(pos(0.25, 0.52), pos(0.25, 0.48)));
  return grid({
    us: steps(12),
    vs: [0, 0.35, 0.62, 0.84, 1],
    wrapU: true,
    flip: dot(test, N) < 0,
    pos,
    uv: (u, v) => [EYE_U + v * Math.cos(TAU * u) * EYE_RU, EYE_V + v * Math.sin(TAU * u) * EYE_RV],
  });
}

/** Fin rays: a greyscale tile, one ray per tile across (u), base to edge up (v). */
let rayTex: THREE.DataTexture | null = null;
function finRayTexture(): THREE.DataTexture {
  rayTex ??= paintTexture(
    'fish:rays',
    32,
    32,
    (u, v) => {
      const d = Math.abs(u - 0.5);
      let g = 1 - 0.2 * smooth(0.16, 0.04, d);
      // rays are jointed: little pale breaks along them
      g += 0.06 * smooth(0.04, 0.0, Math.abs(fract(v * 6 + 0.5 * u) - 0.5) - 0.42) * smooth(0.16, 0.04, d);
      g *= 0.96 + 0.04 * noise(u * 4, v * 16, 7, 4, 16);
      return [g, g, g];
    },
    { wrapU: true },
  );
  return rayTex;
}

interface FinGeoSpec {
  nu: number;
  vs: number[];
  pos: (u: number, v: number) => V3;
  rays: number;
  col: (u: number, v: number) => C3;
}

function finGeo(f: FinGeoSpec): THREE.BufferGeometry {
  // rows handed to grid() in [0, 1] (it samples normals either side of each row, clamped to [0, 1])
  const lo = f.vs[0];
  const hi = f.vs[f.vs.length - 1];
  const at = (v: number): number => lo + v * (hi - lo);
  return grid({
    us: steps(f.nu),
    vs: f.vs.map((v) => (v - lo) / (hi - lo)),
    pos: (u, v) => f.pos(u, at(v)),
    col: (u, v) => f.col(u, clamp(at(v), 0, 1)),
    uv: (u, v) => [u * f.rays, clamp(at(v), 0, 1)],
  });
}

/** Dorsal and anal fins: a membrane on the back or belly ridge, rays leaning back, a little pleated. */
function medianFin(sh: Shape, f: MedianFin, up: boolean): THREE.BufferGeometry {
  const H = spline(f.h);
  const sgn = up ? 1 : -1;
  const n = f.spines ? Math.max(16, Math.round(f.spines.n / f.spines.until) * 2) : Math.max(10, Math.round(f.rays * 0.9));
  const height = (u: number): number => {
    let h = H(u);
    if (f.spines && u < f.spines.until) {
      // notches between the spines
      const ph = (u / f.spines.until) * f.spines.n;
      h *= 1 - f.spines.depth * (0.5 - 0.5 * Math.cos(TAU * ph)) * smooth(0.0, 0.08, u);
    }
    return h;
  };
  return finGeo({
    nu: n,
    vs: [-0.08, 0.35, 0.7, 1],
    rays: f.rays,
    col: f.col,
    pos: (u, v) => {
      const s = mix(f.s0, f.s1, u);
      const b = bodyPos(sh, s, (sgn * Math.PI) / 2);
      const h = height(u);
      const rake = mix(f.rake[0], f.rake[1], u);
      const d = norm([-rake, sgn, 0]);
      const pleat = 0.0035 * Math.sin(u * f.rays * Math.PI) * clamp(v, 0, 1);
      return [b[0] + d[0] * h * v, b[1] - sgn * 0.004 + d[1] * h * v, pleat];
    },
  });
}

/** The tail fin, forked: u runs from the bottom lobe to the top lobe, v from the tail stalk to the trailing edge. */
function caudalFin(sh: Shape): THREE.BufferGeometry {
  const c = sh.sp.caudal;
  const yTop = sh.top(1) * 1.2;
  const yBot = -sh.bot(1) * 1.2;
  return finGeo({
    nu: 18,
    vs: [-0.1, 0.25, 0.5, 0.75, 1],
    rays: c.rays,
    col: c.col,
    pos: (u, v) => {
      const t = 2 * u - 1;
      // the outer rays start a little further forward, on the top and bottom of the tail stalk
      const base: V3 = [0.012 + 0.03 * t * t, mix(yBot, yTop, u), 0];
      const back = mix(c.fork, c.lobe, Math.pow(Math.abs(t), 0.75));
      // the lobes curve outward a little, and taper to points
      const yEdge = t * c.span * (1 - 0.12 * Math.pow(Math.abs(t), 6));
      const edge: V3 = [-back, (yTop + yBot) / 2 + yEdge, 0];
      const vv = clamp(v, -1, 1);
      const p = add(base, scl(sub(edge, base), vv));
      p[1] += Math.sign(t) * 0.05 * c.span * Math.sin(Math.PI * clamp(vv, 0, 1)) * Math.pow(Math.abs(t), 3);
      p[2] = 0.003 * Math.sin(u * c.rays * Math.PI) * clamp(vv, 0, 1);
      return p;
    },
  });
}

/** Pectoral and pelvic fins: paddles on each side, angled back along the body. */
function pairedFin(sh: Shape, f: PairedFin, side: 1 | -1): THREE.BufferGeometry {
  const H = spline(f.h);
  const th = (y: number): number => {
    const a = Math.asin(clamp(y, -0.999, 0.999));
    return side > 0 ? a : Math.PI - a;
  };
  const dir0 = norm([f.dir[0], f.dir[1], f.dir[2] * side]);
  // the rays fan out from the base, so the fin is a paddle rather than a strip
  const b0 = bodyPos(sh, f.s, th(f.y0));
  const b1 = bodyPos(sh, f.s, th(f.y1));
  const across = norm(sub(b1, b0));
  const dirAt = (u: number): V3 => norm(add(dir0, scl(across, (u - 0.5) * 1.1)));
  const g = finGeo({
    nu: Math.max(6, Math.round(f.rays * 0.8)),
    vs: [-0.05, 0.4, 0.75, 1],
    rays: f.rays,
    col: f.col,
    pos: (u, v) => {
      const y = mix(f.y0, f.y1, u);
      const b = bodyPos(sh, f.s + 0.01 * u, th(y));
      const n = bodyNormal(sh, f.s, th(y));
      const h = H(u);
      const vv = clamp(v, -1, 1);
      const dir = dirAt(u);
      const p = add(add(b, scl(n, -0.002)), scl(dir, h * vv));
      // bowed out a little from the body, and pleated between the rays
      const out = norm(cross([0, 1, 0], dir0)).map((x) => x * side) as V3;
      const vc = clamp(vv, 0, 1);
      return add(p, scl(out, 0.012 * h * Math.sin(Math.PI * vc) + 0.002 * Math.sin(u * f.rays * Math.PI) * vc));
    },
  });
  return g;
}

/** Body texture: painted in (s, angle) space, plus the eye in its square. */
function bodyTexture(kind: FishKind, sh: Shape): THREE.DataTexture {
  const sp = sh.sp;
  const iris = srgb(sp.eye.iris);
  const ring = srgb(sp.eye.ring);
  return paintTexture(
    `fish:${kind}`,
    256,
    128,
    (tu, tv) => {
      if (tu > (BODY_U + EYE_U - EYE_RU) / 2 + 0.005) {
        if (tv > 0.25) {
          // unused: the tail stalk's colours, so distant (blurred) views of the tail stay clean
          const th = -Math.PI / 2 + TAU * tv;
          const yn = Math.sin(th);
          return sp.paint(1, yn, Math.cos(th) >= 0 ? 1 : -1, yn * (yn >= 0 ? sh.top(1) : sh.bot(1)));
        }
        const r = Math.hypot((tu - EYE_U) / EYE_RU, (tv - EYE_V) / EYE_RV);
        const ang = Math.atan2((tv - EYE_V) / EYE_RV, (tu - EYE_U) / EYE_RU);
        let c: C3 = mixC(mulC(iris, 1.25), iris, smooth(0.45, 0.8, r));
        c = mixC(c, ring, smooth(0.62, 0.72, r) * smooth(0.86, 0.78, r) * (0.7 + 0.3 * Math.cos(ang * 9)));
        c = mixC(c, srgb(0x0b0a0c), smooth(0.46, 0.4, r)); // the pupil
        c = mixC(c, srgb(0x1a1612), smooth(0.86, 0.95, r)); // dark rim
        // a little white catch-light, up and to the front
        c = mixC(c, [1, 1, 1], smooth(0.15, 0.08, Math.hypot((tu - EYE_U) / EYE_RU - 0.22, (tv - EYE_V) / EYE_RV - 0.3)) * 0.9);
        return c;
      }
      const s = clamp(tu / BODY_U, 0, 1);
      const th = -Math.PI / 2 + TAU * tv;
      const yn = Math.sin(th);
      const side = Math.cos(th) >= 0 ? 1 : -1;
      const y = yn * (yn >= 0 ? sh.top(s) : sh.bot(s));
      return sp.paint(s, yn, side, y);
    },
    // One sample per texel: the patterns have soft edges already, and it paints four times faster.
    { wrapV: true, samples: 1 },
  );
}

interface FishParts {
  body: THREE.BufferGeometry;
  fins: THREE.BufferGeometry;
  map: THREE.DataTexture;
  length: number;
  /** x of the snout tip (the head end), after centring. */
  headX: number;
  mouth: THREE.Vector3;
  sp: Species;
}

const partsCache = new Map<FishKind, FishParts>();

function partsFor(kind: FishKind): FishParts {
  const hit = partsCache.get(kind);
  if (hit) return hit;
  const sp = SPECIES.get(kind);
  if (!sp) throw new Error(`fish: unknown kind "${kind}"`);
  const sh = shapeOf(sp);
  const bodyMerged = mergeGeometries([buildBody(sh), buildEye(sh, 1), buildEye(sh, -1)]);
  const finParts = [
    ...sp.dorsal.map((f) => medianFin(sh, f, true)),
    ...sp.anal.map((f) => medianFin(sh, f, false)),
    caudalFin(sh),
    pairedFin(sh, sp.pectoral, 1),
    pairedFin(sh, sp.pectoral, -1),
    pairedFin(sh, sp.pelvic, 1),
    pairedFin(sh, sp.pelvic, -1),
  ];
  const finsMerged = mergeGeometries(finParts);
  if (!bodyMerged || !finsMerged) throw new Error('fish: could not merge geometries');
  // Scale to real length, then centre on the bounding box.
  const box = new THREE.Box3();
  for (const g of [bodyMerged, finsMerged]) {
    g.computeBoundingBox();
    box.union(g.boundingBox!);
  }
  const k = sp.length / (box.max.x - box.min.x);
  const cx = ((box.min.x + box.max.x) / 2) * k;
  const cy = ((box.min.y + box.max.y) / 2) * k;
  for (const g of [bodyMerged, finsMerged]) {
    g.scale(k, k, k);
    g.translate(-cx, -cy, 0);
    g.computeBoundingBox();
    g.computeBoundingSphere();
  }
  const parts: FishParts = {
    body: bodyMerged,
    fins: finsMerged,
    map: bodyTexture(kind, sh),
    length: sp.length,
    headX: k - cx,
    mouth: new THREE.Vector3(k - cx, -cy, 0),
    sp,
  };
  partsCache.set(kind, parts);
  return parts;
}

// ---------------------------------------------------------------------------
// Materials, with the side-to-side flex in the vertex shader
// ---------------------------------------------------------------------------

const WIGGLE_VERT = /* glsl */ `
float fishXn = clamp((uWiggle.z - position.x) / uWiggle.w, 0.0, 1.0);
float fishPh = uWiggle.x - 5.2 * fishXn;
float fishA = uWiggle.y * uWiggle.w * (0.02 - 0.06 * fishXn + 0.2 * fishXn * fishXn);
float fishDA = uWiggle.y * uWiggle.w * (-0.06 + 0.4 * fishXn);
float fishSlope = -(fishDA * sin(fishPh) - 5.2 * fishA * cos(fishPh)) / uWiggle.w;
`;

function withWiggle(mat: THREE.MeshStandardMaterial, uniforms: { uWiggle: { value: THREE.Vector4 } }, extra?: (shader: THREE.WebGLProgramParametersWithUniforms) => void, key = 'fish'): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWiggle = uniforms.uWiggle;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uWiggle;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${WIGGLE_VERT}\nobjectNormal.x -= fishSlope * objectNormal.z;\nobjectNormal = normalize(objectNormal);`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z += fishA * sin(fishPh);');
    extra?.(shader);
  };
  mat.customProgramCacheKey = () => key;
}

function bodyMaterial(p: FishParts, uniforms: { uWiggle: { value: THREE.Vector4 } }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: p.map, roughness: p.sp.rough, metalness: 0.3 });
  m.name = 'fish:body';
  const metal = { value: new THREE.Vector3(p.sp.metal[0], p.sp.metal[1], p.sp.rough) };
  withWiggle(
    m,
    uniforms,
    (shader) => {
      shader.uniforms.uFishMetal = metal;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vFishUv;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFishUv = uv;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vFishUv;\nuniform vec3 uFishMetal;')
        // (roughness comes before metalness in the standard material's fragment shader)
        .replace(
          '#include <roughnessmap_fragment>',
          `float fishEye = step(${(BODY_U + 0.008).toFixed(3)}, vFishUv.x);
float fishBack = sin(-1.5707963 + 6.2831853 * vFishUv.y);
float roughnessFactor = mix(uFishMetal.z, 0.12, fishEye);`,
        )
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mix(mix(uFishMetal.x, uFishMetal.y, smoothstep(-0.5, 0.8, fishBack)), 0.0, fishEye);');
    },
    'fish-body',
  );
  return m;
}

function finMaterial(uniforms: { uWiggle: { value: THREE.Vector4 } }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: finRayTexture(), vertexColors: true, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.05 });
  m.name = 'fish:fins';
  withWiggle(m, uniforms, undefined, 'fish-fins');
  return m;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * A new fish at real size in metres: length along +x, head at +x, back up,
 * centred on its bounding box. `userData` holds `kind`, `length` (m) and
 * `mouth` (the snout tip, where a hook would be, in the fish's own space).
 * Geometry and textures are shared; call `disposeFish` when you drop one to
 * free its two materials.
 */
export function fishModel(kind: FishKind): THREE.Group {
  const p = partsFor(kind);
  const uniforms = { uWiggle: { value: new THREE.Vector4(0, 0, p.headX, p.length) } };
  const g = new THREE.Group();
  g.name = `fish:${kind}`;
  const body = new THREE.Mesh(p.body, bodyMaterial(p, uniforms));
  const fins = new THREE.Mesh(p.fins, finMaterial(uniforms));
  for (const m of [body, fins]) {
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
  g.userData = { kind, length: p.length, mouth: p.mouth.clone(), wiggle: uniforms.uWiggle.value, phase: 0, lastTime: NaN };
  return g;
}

/**
 * Flexes a fish's body and tail from side to side. Call it every frame with
 * the clock in seconds; amount 0 = still, 0.3 = a gentle swim, 1 = thrashing
 * on the line. It speeds up with the amount.
 */
export function wiggle(obj: THREE.Object3D, time: number, amount: number): void {
  const u = obj.userData as { wiggle?: THREE.Vector4; phase: number; lastTime: number };
  if (!u.wiggle) return;
  const a = clamp(amount, 0, 1.5);
  const dt = Number.isFinite(u.lastTime) ? clamp(time - u.lastTime, 0, 0.1) : 0;
  u.lastTime = time;
  u.phase = (u.phase + dt * (5 + 11 * Math.min(1, a))) % (TAU * 1000);
  u.wiggle.x = u.phase;
  u.wiggle.y = a;
}

/** Frees the materials of a fish made by `fishModel` (the shared geometry and textures stay). */
export function disposeFish(obj: THREE.Object3D): void {
  obj.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (m) for (const mat of Array.isArray(m) ? m : [m]) mat.dispose();
  });
}

/**
 * Build (and paint) these kinds now, so the first catch doesn't stutter: each
 * takes a few tens of milliseconds the first time. Call it at a quiet moment,
 * e.g. when the rod comes out.
 */
export function prepareFish(kinds: FishKind[] = fishKinds()): void {
  for (const k of kinds) partsFor(k);
}

/** Triangle count of a fish. */
export function fishTriangles(kind: FishKind): number {
  const p = partsFor(kind);
  return [p.body, p.fins].reduce((n, g) => n + (g.index ? g.index.count : g.getAttribute('position').count) / 3, 0);
}
