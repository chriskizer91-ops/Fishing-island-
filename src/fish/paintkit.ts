/**
 * The paint kit: small maths, noise and colour helpers, smooth parametric
 * surfaces, and textures painted in code. Brought over from Sandcastle Cays
 * (`src/render/finds.ts`), where the fish, the shark and the beach finds are
 * all built with it. Nothing here loads an image file.
 */
import * as THREE from 'three';

export type V3 = [number, number, number];
export type C3 = [number, number, number];

// ---------------------------------------------------------------------------
// Small maths and colour helpers
// ---------------------------------------------------------------------------

export const TAU = Math.PI * 2;
export const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const fract = (x: number): number => x - Math.floor(x);
/** Smoothstep from e0 to e1 (e0 may be larger than e1 for a falling edge). */
export function smooth(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}
export const steps = (n: number): number[] => Array.from({ length: n + 1 }, (_, i) => i / n);

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scl = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3): number => Math.sqrt(dot(a, a));
export const norm = (a: V3): V3 => {
  const l = len(a);
  return l > 0 ? scl(a, 1 / l) : [0, 1, 0];
};

export function hash(i: number, j: number, seed: number): number {
  let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** Smooth value noise in [0, 1]. With px / py > 0 it repeats every px / py units. */
export function noise(x: number, y: number, seed: number, px = 0, py = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const w = (i: number, j: number): number =>
    hash(px > 0 ? ((i % px) + px) % px : i, py > 0 ? ((j % py) + py) % py : j, seed);
  return mix(mix(w(xi, yi), w(xi + 1, yi), sx), mix(w(xi, yi + 1), w(xi + 1, yi + 1), sx), sy);
}
export function fbm(x: number, y: number, seed: number, oct = 3, px = 0, py = 0): number {
  let s = 0;
  let amp = 0.5;
  let tot = 0;
  let f = 1;
  for (let o = 0; o < oct; o++) {
    s += amp * noise(x * f, y * f, seed + o * 17, px * f, py * f);
    tot += amp;
    amp *= 0.5;
    f *= 2;
  }
  return s / tot;
}

const hash3 = (i: number, j: number, k: number, seed: number): number =>
  hash(i ^ Math.imul(k | 0, 73856093), j ^ Math.imul(k | 0, 19349663), seed);
/** Smooth 3D value noise in [0, 1]. */
export function noise3(x: number, y: number, z: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const f = (t: number): number => t * t * (3 - 2 * t);
  const sx = f(x - xi);
  const sy = f(y - yi);
  const sz = f(z - zi);
  const w = (i: number, j: number, k: number): number => hash3(xi + i, yi + j, zi + k, seed);
  const a = mix(mix(w(0, 0, 0), w(1, 0, 0), sx), mix(w(0, 1, 0), w(1, 1, 0), sx), sy);
  const b = mix(mix(w(0, 0, 1), w(1, 0, 1), sx), mix(w(0, 1, 1), w(1, 1, 1), sx), sy);
  return mix(a, b, sz);
}
/** Cellular noise: distance to the nearest of one random point per unit cell, and that point's random id. */
export function cells3(x: number, y: number, z: number, seed: number): [number, number] {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  let best = 9;
  let id = 0;
  for (let k = -1; k <= 1; k++) {
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const cx = xi + i + hash3(xi + i, yi + j, zi + k, seed);
        const cy = yi + j + hash3(xi + i, yi + j, zi + k, seed + 1);
        const cz = zi + k + hash3(xi + i, yi + j, zi + k, seed + 2);
        const d = Math.hypot(x - cx, y - cy, z - cz);
        if (d < best) {
          best = d;
          id = hash3(xi + i, yi + j, zi + k, seed + 3);
        }
      }
    }
  }
  return [best, id];
}

const _c = new THREE.Color();
/** sRGB hex to linear RGB (vertex colours are linear). */
export function lin(hex: number): C3 {
  _c.setHex(hex);
  return [_c.r, _c.g, _c.b];
}
/** sRGB hex to sRGB 0..1 (painted textures are stored as sRGB). */
export function srgb(hex: number): C3 {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}
export const mixC = (a: C3, b: C3, t: number): C3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const mulC = (a: C3, k: number): C3 => [a[0] * k, a[1] * k, a[2] * k];
/** Mix through a list of colours, t in [0, 1]. */
export function ramp(cols: C3[], t: number): C3 {
  const x = clamp(t, 0, 1) * (cols.length - 1);
  const i = Math.min(Math.floor(x), cols.length - 2);
  return mixC(cols[i], cols[i + 1], x - i);
}

// ---------------------------------------------------------------------------
// Curves through points
// ---------------------------------------------------------------------------

export type Pts = [number, number][];

/** Monotone cubic through the points (no overshoot), clamped at the ends. The first numbers must rise. */
export function spline(pts: Pts): (s: number) => number {
  const n = pts.length;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  if (n === 1) return () => ys[0];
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

/**
 * A smooth outline through 2D points that may turn back on itself (a fin's
 * rounded lobe, a forked tail). Returns the point at t in [0, 1], where t is
 * the share of the way along the outline, and the outline's length.
 */
export function outline(pts: Pts, per = 12): { at: (t: number) => [number, number]; length: number } {
  const n = pts.length;
  const P = (i: number): [number, number] => pts[clamp(i, 0, n - 1)];
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = P(i - 1);
    const p1 = P(i);
    const p2 = P(i + 1);
    const p3 = P(i + 2);
    // centripetal Catmull-Rom: no loops or overshoot at tight turns
    const k = (a: [number, number], b: [number, number]): number => Math.max(1e-6, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
    const t0 = 0;
    const t1 = t0 + k(p0, p1);
    const t2 = t1 + k(p1, p2);
    const t3 = t2 + k(p2, p3);
    for (let j = 0; j < per + (i === n - 2 ? 1 : 0); j++) {
      const t = t1 + ((t2 - t1) * j) / per;
      for (let c = 0; c < 2; c++) {
        const a1 = i === 0 ? p1[c] : (p0[c] * (t1 - t) + p1[c] * (t - t0)) / (t1 - t0);
        const a2 = (p1[c] * (t2 - t) + p2[c] * (t - t1)) / (t2 - t1);
        const a3 = i === n - 2 ? p2[c] : (p2[c] * (t3 - t) + p3[c] * (t - t2)) / (t3 - t2);
        const b1 = (a1 * (t2 - t) + a2 * (t - t0)) / (t2 - t0);
        const b2 = (a2 * (t3 - t) + a3 * (t - t1)) / (t3 - t1);
        (c === 0 ? xs : ys).push((b1 * (t2 - t) + b2 * (t - t1)) / (t2 - t1));
      }
    }
  }
  const m = xs.length;
  const acc = new Float64Array(m);
  for (let i = 1; i < m; i++) acc[i] = acc[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]);
  const total = acc[m - 1];
  return {
    length: total,
    at: (t: number): [number, number] => {
      const d = clamp(t, 0, 1) * total;
      let lo = 0;
      let hi = m - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (acc[mid] <= d) lo = mid;
        else hi = mid;
      }
      const f = acc[hi] > acc[lo] ? (d - acc[lo]) / (acc[hi] - acc[lo]) : 0;
      return [xs[lo] + (xs[hi] - xs[lo]) * f, ys[lo] + (ys[hi] - ys[lo]) * f];
    },
  };
}

// ---------------------------------------------------------------------------
// Geometry builders: parametric grids with smooth, exact normals
// ---------------------------------------------------------------------------

export interface GridSpec {
  /** Sample positions across (u) and along (v), each in [0, 1]. */
  us: number[];
  vs: number[];
  pos: (u: number, v: number) => V3;
  col?: (u: number, v: number, p: V3, n: V3) => C3;
  uv?: (u: number, v: number, p: V3) => [number, number];
  /** u = 0 and u = 1 are the same place (a closed loop). */
  wrapU?: boolean;
  /** Turn the surface inside out (if dP/du x dP/dv points inwards). */
  flip?: boolean;
}

/** Normal of a parametric surface by central differences, so it stays smooth across seams and low-poly rows. */
function gridNormal(s: GridSpec, u: number, v: number, nested = false): V3 {
  const e = 1e-4;
  const ua = s.wrapU ? u - e : Math.max(0, u - e);
  const ub = s.wrapU ? u + e : Math.min(1, u + e);
  const va = Math.max(0, v - e);
  const vb = Math.min(1, v + e);
  const du = sub(s.pos(ub, v), s.pos(ua, v));
  const dv = sub(s.pos(u, vb), s.pos(u, va));
  const n = cross(du, dv);
  const ln = len(n);
  const scale = len(du) * len(dv);
  if (scale === 0 || ln <= 1e-6 * scale) {
    // A pole: average the normals of a ring just beside it.
    if (nested) return [0, 0, 0];
    const vv = v < 0.5 ? v + 0.004 : v - 0.004;
    let acc: V3 = [0, 0, 0];
    for (let k = 0; k < 12; k++) acc = add(acc, gridNormal(s, (k + 0.5) / 12, vv, true));
    return norm(acc);
  }
  return scl(n, (s.flip ? -1 : 1) / ln);
}

export function grid(s: GridSpec): THREE.BufferGeometry {
  const nu = s.us.length;
  const nv = s.vs.length;
  const P = new Float32Array(nu * nv * 3);
  const N = new Float32Array(nu * nv * 3);
  const C = new Float32Array(nu * nv * 3);
  const UV = new Float32Array(nu * nv * 2);
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const u = s.us[i];
      const v = s.vs[j];
      const k = j * nu + i;
      const p = s.pos(u, v);
      const n = gridNormal(s, u, v);
      const c = s.col ? s.col(u, v, p, n) : ([1, 1, 1] as C3);
      const t = s.uv ? s.uv(u, v, p) : [u, v];
      P.set(p, k * 3);
      N.set(n, k * 3);
      C.set(c, k * 3);
      UV.set(t, k * 2);
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < nv - 1; j++) {
    for (let i = 0; i < nu - 1; i++) {
      const a = j * nu + i;
      const b = a + 1;
      const c = a + nu;
      const d = c + 1;
      if (s.flip) idx.push(a, c, b, b, c, d);
      else idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
  g.setIndex(idx);
  return g;
}

export interface TubeSpec {
  /** Centreline, t in [0, 1]. */
  path: (t: number) => V3;
  /** Radius at t, at angle a around the centreline (a = 0 is the side, a = -pi/2 the top). */
  radius: (t: number, a: number) => number;
  nu: number;
  /** Body rows, as t values in [0, 1]. */
  ts: number[];
  /** Extra rows for rounded end caps at the start and end (0 = open end). */
  caps?: [number, number];
  /** How far a cap bulges, as a share of the radius (1 = a half sphere). */
  capLen?: number;
  /** Reference "up" for the cross-section frame; must never be parallel to the path. */
  ref?: V3;
  closed?: boolean;
  col?: (t: number, a: number, p: V3, n: V3) => C3;
  uv?: (t: number, a: number, p: V3) => [number, number];
}

export function tube(s: TubeSpec): THREE.BufferGeometry {
  const [c0, c1] = s.caps ?? [0, 0];
  const CAP = 0.08;
  const v0 = c0 ? CAP : 0;
  const v1 = c1 ? 1 - CAP : 1;
  const ref = s.ref ?? [0, 1, 0];
  const capLen = s.capLen ?? 0.8;
  const P = (t: number): V3 => s.path(s.closed ? fract(t) : clamp(t, 0, 1));
  const at = (v: number): { t: number; k: number; ax: number } => {
    if (v < v0) {
      const al = (v / v0) * (Math.PI / 2);
      return { t: 0, k: Math.sin(al), ax: -capLen * Math.cos(al) };
    }
    if (v > v1) {
      const al = ((1 - v) / (1 - v1)) * (Math.PI / 2);
      return { t: 1, k: Math.sin(al), ax: capLen * Math.cos(al) };
    }
    return { t: v1 > v0 ? (v - v0) / (v1 - v0) : 0, k: 1, ax: 0 };
  };
  const frame = (t: number): [V3, V3, V3] => {
    const e = 1e-3;
    const T = norm(sub(P(t + e), P(t - e)));
    const side = norm(cross(T, ref));
    const up = cross(side, T);
    return [T, side, up];
  };
  const pos = (u: number, v: number): V3 => {
    const { t, k, ax } = at(v);
    const a = TAU * u;
    const [T, side, up] = frame(t);
    const r = s.radius(t, a);
    const dir = sub(scl(side, Math.cos(a)), scl(up, Math.sin(a)));
    return add(add(P(t), scl(T, ax * r)), scl(dir, r * k));
  };
  const vs: number[] = [];
  for (let i = 0; i < c0; i++) vs.push((i / c0) * v0);
  for (const t of s.ts) vs.push(v0 + t * (v1 - v0));
  for (let i = c1 - 1; i >= 0; i--) vs.push(1 - (i / c1) * (1 - v1));
  return grid({
    us: steps(s.nu),
    vs,
    pos,
    wrapU: true,
    col: s.col ? (u, v, p, n) => s.col!(at(v).t, TAU * u, p, n) : undefined,
    uv: s.uv ? (u, v, p) => s.uv!(at(v).t, TAU * u, p) : undefined,
  });
}

/** Adds a flat vertex colour (and a uv set if missing) to a three.js primitive so it can merge with grids. */
export function prim(g: THREE.BufferGeometry, col: C3): THREE.BufferGeometry {
  const n = g.getAttribute('position').count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set(col, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return g;
}

// ---------------------------------------------------------------------------
// Code-painted textures: DataTextures filled pixel by pixel at startup
// ---------------------------------------------------------------------------

export interface PaintOpts {
  wrapU?: boolean;
  wrapV?: boolean;
  /**
   * Build the smaller mipmap levels by hand, keeping the share of see-through
   * texels the same as at full size. For alpha-tested lace (a net), whose thin
   * strands would otherwise fade away when seen from afar.
   */
  keepCoverage?: boolean;
  /** 1 = one sample per texel; the default 2 takes 2 x 2 samples, so painted edges come out smooth. */
  samples?: number;
}

/** Hand-built mipmaps whose alpha-tested coverage (alpha > 0.5) matches level 0's. */
function coverageMips(data: Uint8Array, w: number, h: number): { data: Uint8Array; width: number; height: number }[] {
  const above = (d: Uint8Array, scale: number): number => {
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] * scale > 127.5) n++;
    return n / (d.length / 4);
  };
  const want = above(data, 1);
  const levels = [{ data, width: w, height: h }];
  let src = data;
  let sw = w;
  let sh = h;
  while (sw > 1 || sh > 1) {
    const dw = Math.max(1, sw >> 1);
    const dh = Math.max(1, sh >> 1);
    const box = new Float32Array(dw * dh * 4);
    for (let y = 0; y < dh; y++) {
      for (let x = 0; x < dw; x++) {
        for (let k = 0; k < 4; k++) {
          let s = 0;
          for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) s += src[((Math.min(sh - 1, y * 2 + j) * sw + Math.min(sw - 1, x * 2 + i)) * 4) + k];
          box[(y * dw + x) * 4 + k] = s / 4;
        }
      }
    }
    // Scale alpha so the same share of texels passes the alpha test as at full size.
    const round = new Uint8Array(box.length);
    for (let i = 0; i < box.length; i++) round[i] = clamp(Math.round(box[i]), 0, 255);
    let lo = 0;
    let hi = 8;
    for (let it = 0; it < 18; it++) {
      const mid = (lo + hi) / 2;
      if (above(round, mid) < want) lo = mid;
      else hi = mid;
    }
    const dst = new Uint8Array(box.length);
    for (let i = 0; i < box.length; i++) dst[i] = clamp(Math.round(i % 4 === 3 ? box[i] * hi : box[i]), 0, 255);
    levels.push({ data: dst, width: dw, height: dh });
    src = dst;
    sw = dw;
    sh = dh;
  }
  return levels;
}

/**
 * Paints a w x h RGBA texture (not cached); fn gets (u, v) in [0, 1] and
 * returns sRGB colour 0..1 (and optional alpha). Also used by the fish and
 * the fishing gear.
 */
export function paintTexture(name: string, w: number, h: number, fn: (u: number, v: number) => number[], opts: PaintOpts = {}): THREE.DataTexture {
  const data = new Uint8Array(w * h * 4);
  const acc = [0, 0, 0, 0];
  const ns = opts.samples ?? 2;
  const wgt = 255 / (ns * ns);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      acc.fill(0);
      for (let sy = 0; sy < ns; sy++) {
        for (let sx = 0; sx < ns; sx++) {
          const c = fn((x + (sx + 0.5) / ns) / w, (y + (sy + 0.5) / ns) / h);
          acc[0] += c[0];
          acc[1] += c[1];
          acc[2] += c[2];
          acc[3] += c.length > 3 ? c[3] : 1;
        }
      }
      const o = (y * w + x) * 4;
      for (let k = 0; k < 4; k++) data[o + k] = clamp(Math.round(acc[k] * wgt), 0, 255);
    }
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.name = name;
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = opts.wrapU ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.wrapT = opts.wrapV ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 4;
  if (opts.keepCoverage) {
    t.mipmaps = coverageMips(data, w, h) as unknown as typeof t.mipmaps;
    t.generateMipmaps = false;
  } else {
    t.generateMipmaps = true;
  }
  t.needsUpdate = true;
  return t;
}
