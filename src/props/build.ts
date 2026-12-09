/**
 * Small building helpers shared by the props (rod, float, raft).
 *
 * The maths, colour helpers and the two shape builders (`grid` and `tube`) are
 * brought over from Sandcastle Cays (`src/render/finds.ts`), where the fishing
 * rod and the float were built with them. `woodGrain` and `Flag` are new.
 */
import * as THREE from 'three';

export type V3 = [number, number, number];
export type C3 = [number, number, number];

export const TAU = Math.PI * 2;
export const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const fract = (x: number): number => x - Math.floor(x);
/** A smooth step from e0 to e1. */
export function smooth(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}
export const steps = (n: number): number[] => Array.from({ length: n + 1 }, (_, i) => i / n);

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scl = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3): number => Math.sqrt(dot(a, a));
const norm = (a: V3): V3 => {
  const l = len(a);
  return l > 0 ? scl(a, 1 / l) : [0, 1, 0];
};

/** A repeatable random number in 0..1 from two whole numbers and a seed. */
export function hash(i: number, j: number, seed: number): number {
  let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** Smooth noise in 0..1. With px / py > 0 it repeats every px / py units. */
export function noise(x: number, y: number, seed: number, px = 0, py = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const w = (i: number, j: number): number => hash(px > 0 ? ((i % px) + px) % px : i, py > 0 ? ((j % py) + py) % py : j, seed);
  return mix(mix(w(xi, yi), w(xi + 1, yi), sx), mix(w(xi, yi + 1), w(xi + 1, yi + 1), sx), sy);
}

const _c = new THREE.Color();
/** A colour written the usual way (0xRRGGBB) as the numbers the model's corners carry. */
export function lin(hex: number): C3 {
  _c.setHex(hex);
  return [_c.r, _c.g, _c.b];
}
export const mixC = (a: C3, b: C3, t: number): C3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const mulC = (a: C3, k: number): C3 => [a[0] * k, a[1] * k, a[2] * k];

// ---------------------------------------------------------------------------
// Shapes from formulas, with smooth, exact shading
// ---------------------------------------------------------------------------

export interface GridSpec {
  /** Sample positions across (u) and along (v), each in 0..1. */
  us: number[];
  vs: number[];
  pos: (u: number, v: number) => V3;
  col?: (u: number, v: number, p: V3, n: V3) => C3;
  uv?: (u: number, v: number, p: V3) => [number, number];
  /** u = 0 and u = 1 are the same place (a closed loop). */
  wrapU?: boolean;
  /** Turn the surface inside out. */
  flip?: boolean;
}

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
    // a pole: average the directions of a ring just beside it
    if (nested) return [0, 0, 0];
    const vv = v < 0.5 ? v + 0.004 : v - 0.004;
    let acc: V3 = [0, 0, 0];
    for (let k = 0; k < 12; k++) acc = add(acc, gridNormal(s, (k + 0.5) / 12, vv, true));
    return norm(acc);
  }
  return scl(n, (s.flip ? -1 : 1) / ln);
}

/** A sheet of triangles laid over a surface given by a formula. */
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
      P.set(p, k * 3);
      N.set(n, k * 3);
      C.set(s.col ? s.col(u, v, p, n) : [1, 1, 1], k * 3);
      UV.set(s.uv ? s.uv(u, v, p) : [u, v], k * 2);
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
  /** Centre line, t in 0..1. */
  path: (t: number) => V3;
  /** Radius at t, at angle a around the centre line. */
  radius: (t: number, a: number) => number;
  /** Sides around. */
  nu: number;
  /** Rows along, as t values in 0..1. */
  ts: number[];
  /** Extra rows for rounded ends at the start and the end (0 = open end). */
  caps?: [number, number];
  /** How far a rounded end bulges, as a share of the radius. */
  capLen?: number;
  /** An "up" for the cross-section; must never point along the path. */
  ref?: V3;
  col?: (t: number, a: number, p: V3, n: V3) => C3;
  uv?: (t: number, a: number, p: V3) => [number, number];
}

/** A tube along a path: rods, ropes, legs, logs. */
export function tube(s: TubeSpec): THREE.BufferGeometry {
  const [c0, c1] = s.caps ?? [0, 0];
  const CAP = 0.08;
  const v0 = c0 ? CAP : 0;
  const v1 = c1 ? 1 - CAP : 1;
  const ref = s.ref ?? [0, 1, 0];
  const capLen = s.capLen ?? 0.8;
  const P = (t: number): V3 => s.path(clamp(t, 0, 1));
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

/** Gives a ready-made three.js shape one flat colour, so it can be joined to the others. */
export function prim(g: THREE.BufferGeometry, col: C3): THREE.BufferGeometry {
  const n = g.getAttribute('position').count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set(col, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return g;
}

/** Number of triangles in a shape. */
export function triangles(g: THREE.BufferGeometry): number {
  return (g.index ? g.index.count : g.getAttribute('position').count) / 3;
}

// ---------------------------------------------------------------------------
// Wood grain, painted by a formula
// ---------------------------------------------------------------------------

let grainTex: THREE.DataTexture | null = null;
/**
 * A small grey picture of wood grain (streaks along u, a few darker rings),
 * multiplied over the colour of boards and logs. The corner (0, 0) is plain
 * white, for parts that should keep their flat colour (rope, cloth).
 */
export function woodGrain(): THREE.DataTexture {
  if (grainTex) return grainTex;
  const W = 128;
  const H = 64;
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const v = y / H;
      let g = 1;
      if (x > 3 || y > 3) {
        const warp = noise(u * 4, v * 3, 7, 4, 3) * 0.12;
        const ring = 0.5 + 0.5 * Math.sin((v + warp) * TAU * 7 + noise(u * 6, v * 20, 3, 6, 20) * 2.5);
        const fine = noise(u * 10, v * 64, 5, 10, 64);
        const blotch = noise(u * 3, v * 4, 11, 3, 4);
        g = 0.72 + 0.16 * fine + 0.1 * blotch - 0.16 * Math.pow(ring, 4);
      }
      const b = Math.round(clamp(g, 0, 1) * 255);
      data.set([b, b, b, 255], (y * W + x) * 4);
    }
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  grainTex = t;
  return t;
}
/** Points a shape's picture corner at the plain white patch of `woodGrain`. */
export function plainUv(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.getAttribute('position').count;
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2).fill(0.008), 2));
  return g;
}

// ---------------------------------------------------------------------------
// A little flag that waves by itself
// ---------------------------------------------------------------------------

/** A pennant on a staff: hoist (the edge on the staff) at the object's origin, flying toward +X until the wind is turned. */
export class Flag {
  readonly mesh: THREE.Mesh;
  private t = 0;
  private readonly pos: Float32Array;
  private static readonly NX = 8;
  private static readonly NY = 3;

  /** `length` and `height` in metres; `pointed` makes a pennant, otherwise a square flag. */
  constructor(
    private length: number,
    private height: number,
    colour: number,
    stripe: number,
    private pointed = true,
  ) {
    const NX = Flag.NX;
    const NY = Flag.NY;
    const n = (NX + 1) * (NY + 1);
    this.pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const a = lin(colour);
    const b = lin(stripe);
    const idx: number[] = [];
    for (let j = 0; j <= NY; j++) {
      for (let i = 0; i <= NX; i++) {
        const k = j * (NX + 1) + i;
        col.set(j === 1 || j === 2 ? (i < 3 ? b : a) : a, k * 3);
        if (i < NX && j < NY) idx.push(k, k + 1, k + NX + 1, k + 1, k + NX + 2, k + NX + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }));
    this.mesh.name = 'flag';
    this.mesh.frustumCulled = false;
    this.update(0);
  }

  update(dt: number): void {
    this.t += dt;
    const NX = Flag.NX;
    const NY = Flag.NY;
    const t = this.t;
    for (let j = 0; j <= NY; j++) {
      for (let i = 0; i <= NX; i++) {
        const u = i / NX;
        const v = j / NY - 0.5;
        const k = (j * (NX + 1) + i) * 3;
        const taper = this.pointed ? 1 - u : 1;
        // a wave running out along the cloth, bigger toward the free end, and a slow droop
        const w = u * (0.16 * Math.sin(u * 7 - t * 6.5) + 0.07 * Math.sin(u * 13 - t * 9.1 + v * 3));
        this.pos[k] = u * this.length * (1 - 0.06 * Math.abs(Math.sin(t * 1.3)));
        this.pos[k + 1] = v * this.height * taper - u * u * this.length * (0.16 + 0.05 * Math.sin(t * 0.9));
        this.pos[k + 2] = w * this.length;
      }
    }
    const g = this.mesh.geometry;
    g.getAttribute('position').needsUpdate = true;
    g.computeVertexNormals();
  }
}
