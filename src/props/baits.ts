/**
 * The seven natural baits, made in code, life size, each on its own fish hook: an earthworm, a pinch of bread, a raw
 * shrimp, a jungle fruit, a small blue crab, a big brown beetle and a minnow. They are made to look real (decision 40):
 * wet skins, uneven colour, thin parts that let the light through.
 *
 * - The hook's eye is at the origin and the bait hangs below it (-y). The side to look at faces +z.
 * - Lengths in here are millimetres; the finished shape is turned into metres at the end.
 * - A bait is one mesh of solid parts (the hook with them) and, where it has see-through parts (the shrimp's shell,
 *   fins), a second one: two draw calls at most. All of them are drawn by one drawing program and its see-through twin.
 * - Each corner carries how rough, how metallic, how wet and how thin it is (`fin`). The fine pattern (rings, scales,
 *   crumb) is one small painted picture for each bait, whose fourth channel is the height of the surface.
 * - A bait is made the first time it is asked for and its shape is shared by every copy after that.
 */
import * as THREE from 'three';
import { TAU, clamp, lin, mix, mixC, mulC, smooth, type C3, type V3 } from './build';
import { dataTexture, fbm3, noise3, seeded, srgbByte, wrapNoise } from './closeup';

export type BaitModelId = 'worm' | 'bread' | 'shrimp' | 'fruit' | 'crab' | 'beetle' | 'minnow';

// ---------------------------------------------------------------------------
// Small vector sums
// ---------------------------------------------------------------------------

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const size = (a: V3): number => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
const norm = (a: V3): V3 => { const l = size(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mixV = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
/** `n` + 1 even steps from a to b. */
const span = (a: number, b: number, n: number): number[] => Array.from({ length: n + 1 }, (_, i) => mix(a, b, i / n));
/** Steps from 0 to 1 that crowd together at both ends (for rounded ends). */
const eased = (n: number): number[] => Array.from({ length: n + 1 }, (_, i) => 0.5 - 0.5 * Math.cos((i / n) * Math.PI));

/** A smooth curve through points, walked at an even pace. */
class Track {
  private readonly p: V3[] = [];
  private readonly s: number[] = [];
  readonly length: number;
  constructor(pts: V3[], fine = 10) {
    const n = pts.length, at = (i: number): V3 => (i < 0 ? add(pts[0], sub(pts[0], pts[1])) : i >= n ? add(pts[n - 1], sub(pts[n - 1], pts[n - 2])) : pts[i]);
    for (let i = 0; i < n - 1; i++) {
      const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
      for (let k = i ? 1 : 0; k <= fine; k++) {
        const t = k / fine, t2 = t * t, t3 = t2 * t;
        const f = (j: 0 | 1 | 2): number => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3);
        this.p.push([f(0), f(1), f(2)]);
      }
    }
    let l = 0;
    this.p.forEach((q, i) => { if (i) l += size(sub(q, this.p[i - 1])); this.s.push(l); });
    this.length = l;
  }
  at(t: number): V3 {
    const want = clamp(t, 0, 1) * this.length;
    let lo = 0, hi = this.s.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.s[m] <= want) lo = m; else hi = m; }
    return mixV(this.p[lo], this.p[hi], (want - this.s[lo]) / (this.s[hi] - this.s[lo] || 1));
  }
  dir(t: number): V3 {
    const e = 0.6 / this.length;
    return norm(sub(this.at(t + e), this.at(t - e)));
  }
}

// ---------------------------------------------------------------------------
// The shapes: sheets of points with smooth shading, all in one pile
// ---------------------------------------------------------------------------

/** What a corner looks like. */
interface Look {
  col: C3;
  /** 0 mirror .. 1 matt */ rough: number;
  metal: number;
  /** a film of water or wax on top, 0..1 */ wet: number;
  /** how much light comes through from behind, 0..1 */ thin: number;
  /** how solid it is (only in the see-through mesh) */ alpha: number;
}
const look = (col: C3, rough = 0.5, wet = 0, thin = 0, metal = 0, alpha = 1): Look => ({ col, rough, metal, wet, thin, alpha });
type Paint = (s: number, a: number, p: V3, n: V3) => Look;
type Uv = (s: number, a: number, p: V3) => [number, number];
/** A place in the picture that means "no picture here": the shader leaves it out. */
const NO_UV: [number, number] = [-9, -9];

class Pile {
  private pos: number[] = [];
  private nrm: number[] = [];
  private col: number[] = [];
  private uvs: number[] = [];
  private fin: number[] = [];
  private idx: number[] = [];
  /** Turns and moves everything added from now on (millimetres). */
  place = new THREE.Matrix4();
  private readonly v = new THREE.Vector3();

  get empty(): boolean { return this.idx.length === 0; }

  /**
   * Rows of points (`rows` along, `cols` across; `round`: the last column is the first again) with smooth shading.
   * A closed shape finds its own outside; an open one faces `toward`.
   */
  sheet(rows: number, cols: number, round: boolean, at: (i: number, j: number) => V3, paint: (i: number, j: number, p: V3, n: V3) => Look, uv?: (i: number, j: number, p: V3) => [number, number], toward?: V3): void {
    const P: V3[] = [];
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) P.push(round && j === cols - 1 ? P[i * cols] : at(i, j));
    const N: V3[] = [];
    let out = 0;
    for (let i = 0; i < rows; i++) {
      const mid: V3 = [0, 0, 0];
      for (let j = 0; j < cols - 1; j++) for (let k = 0; k < 3; k++) mid[k] += P[i * cols + j][k] / (cols - 1);
      for (let j = 0; j < cols; j++) {
        const jl = j > 0 ? j - 1 : round ? cols - 2 : 0, jr = j < cols - 1 ? j + 1 : round ? 1 : cols - 1;
        const du = sub(P[i * cols + jr], P[i * cols + jl]);
        const dv = sub(P[Math.min(rows - 1, i + 1) * cols + j], P[Math.max(0, i - 1) * cols + j]);
        const n = cross(du, dv), l = size(n), most = size(du) * size(dv);
        N.push(l <= most * 1e-5 || most === 0 ? [0, 0, 0] : [n[0] / l, n[1] / l, n[2] / l]);
        if (toward) out += dot(n, toward);
        else if (round) out += dot(n, sub(P[i * cols + j], mid));
      }
    }
    // a row drawn to a point takes the mean of the nearest row that has a width
    for (let i = 0; i < rows; i++) {
      if (!N.slice(i * cols, i * cols + cols).some((n) => n[0] === 0 && n[1] === 0 && n[2] === 0)) continue;
      const step = i < rows / 2 ? 1 : -1, m: V3 = [0, 0, 0];
      let q = i;
      do { q += step; for (let j = 0; j < cols; j++) for (let k = 0; k < 3; k++) m[k] += N[q * cols + j][k]; } while (size(m) === 0 && q > 0 && q < rows - 1);
      const mean = norm(m);
      for (let j = 0; j < cols; j++) if (size(N[i * cols + j]) === 0) N[i * cols + j] = size(N[q * cols + j]) === 0 || i === 0 || i === rows - 1 ? mean : N[q * cols + j];
    }
    const flip = out < 0 ? -1 : 1, base = this.pos.length / 3;
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const k = i * cols + j, p = P[k], n: V3 = [N[k][0] * flip, N[k][1] * flip, N[k][2] * flip];
      const L = paint(i, j, p, n), t = uv ? uv(i, j, p) : NO_UV;
      this.v.set(...p).applyMatrix4(this.place);
      this.pos.push(this.v.x, this.v.y, this.v.z);
      this.v.set(...n).transformDirection(this.place);
      this.nrm.push(this.v.x, this.v.y, this.v.z);
      this.col.push(L.col[0], L.col[1], L.col[2], L.alpha);
      this.fin.push(L.rough, L.metal, L.wet, L.thin);
      this.uvs.push(t[0], t[1]);
    }
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols - 1; j++) {
      const a = base + i * cols + j, b = a + cols;
      // (a square with two corners in one place is one triangle)
      const top = P[i * cols + j] === P[i * cols + j + 1] || size(sub(P[i * cols + j], P[i * cols + j + 1])) < 1e-6;
      const end = size(sub(P[(i + 1) * cols + j], P[(i + 1) * cols + j + 1])) < 1e-6;
      if (flip > 0) { if (!top) this.idx.push(a, a + 1, b); if (!end) this.idx.push(a + 1, b + 1, b); }
      else { if (!top) this.idx.push(a, b, a + 1); if (!end) this.idx.push(a + 1, b, b + 1); }
    }
  }

  /**
   * A body along a track: `r` is how far the surface is from the middle at (s along, a round), as [toward `N`, toward
   * `side`]. `side` stays as near as it can to the direction given; without one it is carried round the bends from `start`.
   * a = 0 is toward N = side x along.
   */
  body(o: { track: Track; ts: number[]; sides: number; r: (s: number, a: number) => number | [number, number]; side?: V3; start?: V3; paint: Paint; uv?: Uv }): void {
    // (both ends are closed: a last row drawn in to the middle)
    const { track, sides } = o, ts = [o.ts[0], ...o.ts, o.ts[o.ts.length - 1]], F: { p: V3; n: V3; b: V3 }[] = [];
    let carry: V3 = o.side ?? o.start ?? [0, 0, 1];
    for (const t of ts) {
      const d = track.dir(t);
      const b = norm(sub(carry, d.map((x) => x * dot(carry, d)) as V3));
      if (!o.side) carry = b;
      F.push({ p: track.at(t), n: cross(b, d), b });
    }
    const ang = (j: number): number => (j / sides) * TAU;
    this.sheet(ts.length, sides + 1, true, (i, j) => {
      const f = F[i];
      if (i === 0 || i === ts.length - 1) return f.p;
      const a = ang(j), r = o.r(ts[i], a), [rn, rb] = typeof r === 'number' ? [r, r] : r;
      return add(add(f.p, f.n, Math.cos(a) * rn), f.b, Math.sin(a) * rb);
    }, (i, j, p, n) => o.paint(ts[i], ang(j), p, n), o.uv ? (i, j, p) => o.uv!(ts[i], ang(j), p) : undefined);
  }

  /** A ball or egg. */
  egg(c: V3, r: V3, L: Look | Paint, rows = 6, cols = 8): void {
    this.sheet(rows + 1, cols + 1, true, (i, j) => {
      const e = (i / rows) * Math.PI, a = (j / cols) * TAU;
      return [c[0] + r[0] * Math.sin(e) * Math.cos(a), c[1] + r[1] * Math.cos(e), c[2] + r[2] * Math.sin(e) * Math.sin(a)];
    }, (i, j, p, n) => (typeof L === 'function' ? L(i / rows, (j / cols) * TAU, p, n) : L));
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), n = this.pos.length / 3;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos).map((x) => x * 0.001), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nrm), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 4));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uvs), 2));
    g.setAttribute('fin', new THREE.BufferAttribute(new Float32Array(this.fin), 4));
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/** Where each bait's parts go: solid, and see-through. */
interface Parts { solid: Pile; sheer: Pile }

// ---------------------------------------------------------------------------
// The skin: one drawing program for every bait
// ---------------------------------------------------------------------------

/** A picture `W` by `H`: linear colour to multiply over the corners' colour, and a height 0..1. */
function picture(W: number, H: number, at: (u: number, v: number, out: [number, number, number, number]) => void): THREE.DataTexture {
  const d = new Uint8Array(W * H * 4), o: [number, number, number, number] = [1, 1, 1, 0.5];
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) {
    at((x + 0.5) / W, (y + 0.5) / H, o);
    d[i] = srgbByte(o[0]);
    d[i + 1] = srgbByte(o[1]);
    d[i + 2] = srgbByte(o[2]);
    d[i + 3] = clamp(Math.round(o[3] * 255), 0, 255);
  }
  return dataTexture(d, W, H, true);
}

let lightOnce: THREE.DataTexture | null = null;
/**
 * The light all round, for what is wet or polished to shine with (the game's sky is not reflected by itself): a bright
 * sky with a few big soft clouds, soft dark shapes of land, going gently over into dim green water. No hard horizon: on a berry it would show
 * as a stripe.
 */
function softLight(): THREE.DataTexture {
  if (lightOnce) return lightOnce;
  const W = 64, H = 32, d = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const up = Math.sin(((y + 0.5) / H - 0.5) * Math.PI), sky = smooth(-0.35, 0.3, up), i = (y * W + x) * 4;
    const cloud = smooth(0.52, 0.75, wrapNoise((x / W) * 7, up * 3 + 5, 7, 99, 41)) * smooth(0, 0.4, up);
    const land = smooth(0.42, 0.62, wrapNoise((x / W) * 6, up * 2, 6, 99, 47)) * smooth(0.55, 0.05, Math.abs(up - 0.02));
    let c = mixC(mixC([0.1, 0.14, 0.13], [0.2, 0.19, 0.14], smooth(-0.3, -1, up)), mixC(mixC([0.62, 0.7, 0.76], [0.24, 0.4, 0.62], smooth(0.1, 0.9, up)), [1, 0.99, 0.96], cloud), sky);
    c = mixC(c, [0.05, 0.075, 0.06], 0.85 * land);
    for (let k = 0; k < 3; k++) d[i + k] = Math.round(c[k] * 255);
    d[i + 3] = 255;
  }
  lightOnce = dataTexture(d, W, H, false);
  lightOnce.mapping = THREE.EquirectangularReflectionMapping;
  return lightOnce;
}

function skin(map: THREE.DataTexture, sheer: boolean, bump: number): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, map, bumpMap: map, bumpScale: bump, clearcoat: 1, clearcoatRoughness: 0.12, transparent: sheer, side: sheer ? THREE.DoubleSide : THREE.FrontSide });
  m.name = sheer ? 'bait-sheer' : 'bait';
  const HAS = 'step(-1.0, vMapUv.x)';
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 fin;\nvarying vec4 vFin;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFin = fin;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vFin;')
      // the picture's colour, and its height from the fourth channel
      .replace('#include <map_fragment>', `diffuseColor.rgb *= mix(vec3(1.0), texture2D(map, vMapUv).rgb, ${HAS});`)
      .replace('#include <bumpmap_pars_fragment>', THREE.ShaderChunk.bumpmap_pars_fragment.replace(/\)\.x/g, ').w'))
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFin.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFin.y;')
      // (three.js dulls whatever curves sharply from dot to dot; things this small would lose every glint)
      .replace('#include <lights_physical_fragment>', `${THREE.ShaderChunk.lights_physical_fragment.replace('float geometryRoughness = max( max( dxy.x, dxy.y ), dxy.z );', 'float geometryRoughness = 0.3 * min(0.6, max( max( dxy.x, dxy.y ), dxy.z ));')}
material.clearcoat *= vFin.z;
${sheer ? '{ float edge = 1.0 - abs(dot(normal, normalize(vViewPosition)));\ndiffuseColor.a = mix(diffuseColor.a, 1.0, 0.55 * edge * edge * edge); }' : ''}`)
      // light from behind comes through thin parts, and softens the shadow side of flesh
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
{
  vec3 thinCol = diffuseColor.rgb * (0.75 + 0.5 * diffuseColor.rgb) * vFin.w;
  float thinDot;
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
    thinDot = dot(normal, directionalLights[ i ].direction);
    reflectedLight.directDiffuse += thinCol * directionalLights[ i ].color * RECIPROCAL_PI * (0.8 * saturate(-thinDot) + 0.35 * saturate(1.0 - abs(thinDot)));
  }
  #pragma unroll_loop_end
}
#endif`)
      // a glint on something see-through is not see-through
      .replace('#include <opaque_fragment>', `${sheer ? 'diffuseColor.a = clamp(diffuseColor.a + dot(totalSpecular, vec3(0.4)), 0.0, 1.0);' : ''}\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => (sheer ? 'props-bait-sheer' : 'props-bait');
  m.envMap = softLight();
  m.envMapIntensity = 0.9;
  return m;
}

// ---------------------------------------------------------------------------
// The hook
// ---------------------------------------------------------------------------

interface HookSpec {
  /** Eye to the bottom of the bend, how wide the bend is, wire thickness. */
  len: number; gape: number; wire: number;
  /** How far the point rises above the bottom of the bend. */
  rise: number;
  /** Which way the point is from the shank: 0 = +x, a quarter turn = +z (toward whoever looks). */
  yaw?: number;
  bronze?: boolean;
}
/** A J hook with its eye at the origin: ringed eye, long shank, round bend, a needle point and a barb. */
function hook(P: Pile, h: HookSpec): void {
  const keep = P.place.clone();
  P.place = keep.clone().multiply(new THREE.Matrix4().makeRotationY(-(h.yaw ?? 0)));
  const w = h.wire, R = h.gape / 2, eye = w * 1.35, y0 = -h.len + R, tip = -h.len + h.rise;
  const base = h.bronze ? lin(0x8d6a40) : lin(0xd2d6da), dark = h.bronze ? lin(0x4a3521) : lin(0x7d848a);
  const paint: Paint = (_s, a, p) => {
    const k = clamp(0.25 + 0.6 * noise3(p[0] * 0.9, p[1] * 0.5, p[2] * 0.9 + a, 5) - 0.3 * smooth(-h.len * 0.5, 0, p[1]), 0, 1);
    return look(mixC(dark, base, 0.35 + 0.65 * k), h.bronze ? 0.3 : 0.2, 0.2, 0, 0.95);
  };
  // the wire: shank, bend, point
  const pts: V3[] = [[0, -eye, 0], [0, -eye - w * 2, 0], [0, y0 * 0.5, 0], [0, y0 + R * 0.35, 0]];
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI + (i / 8) * Math.PI;
    pts.push([R + R * Math.cos(a), y0 + R * Math.sin(a), 0]);
  }
  pts.push([h.gape + w * 0.1, mix(y0, tip, 0.5), 0], [h.gape - w * 0.1, tip, 0]);
  const track = new Track(pts, 8), L = track.length, sharp = 3.6 * w / L;
  const bent = 1 - (h.len - eye - R) / L;
  const ts = [0, 0.02, 0.2, ...span(1 - bent, 1 - bent + (Math.PI * R) / L, 12), ...span(1 - sharp, 1, 4)].sort((a, b) => a - b);
  P.body({
    track, ts, sides: 8, side: [0, 0, 1], paint,
    // (forged a little flat round the bend)
    r: (s) => {
      const taper = s > 1 - sharp ? Math.pow((1 - s) / sharp, 0.75) : 1, forged = smooth(1 - bent, 1 - bent + 0.1, s) * (1 - smooth(1 - sharp * 2, 1 - sharp, s));
      return [(w / 2) * taper * (1 + 0.12 * forged), (w / 2) * taper * (1 - 0.14 * forged)];
    },
  });
  // the eye: the wire bent round on itself, thinner where it closes
  P.sheet(19, 8, true, (i, j) => {
    const a = -Math.PI / 2 + (i / 18) * TAU, q = (j / 7) * TAU, r = w * 0.42, ring = eye + r * Math.cos(q);
    return [ring * Math.cos(a), ring * Math.sin(a), r * Math.sin(q)];
  }, (i, j, p, n) => paint(0, j, p, n));
  // the barb: a sliver cut up out of the wire on the inside of the point, leaning back down the wire
  const top: V3 = [h.gape - w * 0.35, tip - w * 2.6, 0], out: V3 = [h.gape - w * 1.75, tip - w * 5.2, 0];
  P.body({ track: new Track([top, mixV(top, out, 0.5), out], 4), ts: [0, 0.35, 0.7, 1], sides: 5, side: [0, 0, 1], paint, r: (s) => [w * 0.34 * (1 - s), w * 0.26 * (1 - s) + 0.001] });
  P.place = keep;
}

// ---------------------------------------------------------------------------
// The baits
// ---------------------------------------------------------------------------

/** An earthworm, threaded on in loops with both ends free: a purple-brown back, paler flesh below, a pale saddle. */
function worm({ solid }: Parts): THREE.DataTexture {
  // (drawn out at 11 cm for the sake of round numbers; made 8 cm long, hook and all)
  solid.place = new THREE.Matrix4().makeScale(0.725, 0.725, 0.725);
  hook(solid, { len: 30, gape: 12, wire: 1.15, rise: 14.5, bronze: true });
  const track = new Track([
    [-14, -31, 2], [-14.5, -25.5, 3.5], [-11.5, -19.5, 3.5], [-6, -15.5, 2], [0, -14.5, 0], [5, -16.5, -2.5], [4.5, -20.5, -3], [0, -22, 0], [-4.8, -24, 2.6], [-6, -28.5, 3.2],
    [-2, -32, 2], [3, -30.8, -0.4], [8, -29, -2.6], [13.8, -28, -2.2], [15.6, -24.5, 0.5], [12, -22.5, 0.4], [8, -23.5, 3.2], [6.8, -28, 4.6], [8.6, -33.5, 3.6], [7, -39, 1.8], [9.5, -43.5, 1.6],
  ]);
  const back = lin(0x6e2c2c), under = lin(0xcf8472), head = lin(0x46191f), saddle = lin(0xcf8468), gut = lin(0x4b2d28);
  // s = 0 is the head
  const sad = (s: number): number => smooth(0.2, 0.225, s) * (1 - smooth(0.315, 0.335, s));
  const fat = (s: number): number => {
    const ends = Math.pow(clamp(s / 0.03, 0, 1), 0.42) * Math.pow(clamp((1 - s) / 0.035, 0, 1), 0.45);
    const squeeze = 1 + 0.12 * Math.sin(s * 21 + 1) * Math.sin(s * 8.3) + 0.07 * Math.sin(s * 47) - 0.2 * smooth(0.12, 0, s) - 0.22 * smooth(0.75, 1, s);
    return 1.95 * ends * squeeze * (1 + 0.16 * sad(s));
  };
  const n = 128;
  solid.body({
    track, ts: [0.003, 0.008, 0.016, 0.024, ...span(0.032, 0.965, n), 0.975, 0.985, 0.993, 0.998], sides: 14, start: [-1, 0, 0],
    // (never quite even; the picture does the rings)
    r: (s, a) => { const r = fat(s) * (0.96 + 0.08 * noise3(s * 38, 0, 0, 2)); return [r * (Math.cos(a) > 0 ? 0.92 : 1), r]; },
    paint: (s, a, p) => {
      const top = 0.5 - 0.5 * Math.cos(a), blot = noise3(p[0] * 0.7, p[1] * 0.7, p[2] * 0.7, 3);
      let c = mixC(under, back, smooth(0.12, 0.6, top + (blot - 0.5) * 0.35));
      c = mixC(c, head, 0.75 * smooth(0.14, 0.01, s) * (0.4 + 0.6 * top));
      c = mixC(c, under, 0.4 * smooth(0.6, 1, s));
      // what it has eaten shows through toward the tail
      c = mixC(c, gut, 0.45 * smooth(0.4, 0.55, s) * smooth(0.55, 0.85, noise3(s * 40, 0, 0, 8)) * (1 - top * 0.5));
      c = mixC(c, saddle, 0.85 * sad(s) * (0.6 + 0.4 * top));
      return look(mulC(c, 0.8 + 0.4 * blot), 0.32, 1, 0.4);
    },
    uv: (s, a) => [(s * track.length) / 8.8, a / TAU],
  });
  // rings: a pale crest, a dark crease
  return picture(256, 32, (u, v, o) => {
    const ring = u * 10, f = ring - Math.floor(ring), id = Math.floor(ring);
    const crease = Math.pow(Math.abs(f - 0.5) * 2, 6), fine = Math.pow(Math.abs(((f * 3) % 1) - 0.5) * 2, 4);
    const deep = 0.45 + 0.55 * wrapNoise(id, 3 + v * 4, 10, 4, 7), t = 1 - 0.36 * crease * deep - 0.06 * fine + (wrapNoise(id * 1.7, v * 6, 17, 6, 4) - 0.5) * 0.3;
    o[0] = t + 0.05 * (1 - crease); o[1] = t * (1 - 0.1 * crease); o[2] = t * (1 - 0.06 * crease);
    o[3] = 0.75 - 0.65 * crease - 0.15 * fine;
  });
}

/** A pinch of bread torn from a loaf and squeezed round the hook: soft open crumb, a strip of brown crust. */
function bread({ solid }: Parts): THREE.DataTexture {
  hook(solid, { len: 26, gape: 11, wire: 1.05, rise: 13.5 });
  const crumb = lin(0xf0dcb0), deep = lin(0x9a7038), crust = lin(0x94602c), brown = lin(0x5a3012);
  const c: V3 = [3.4, -20.5, 0], R: V3 = [9.2, 8.4, 6.6];
  // the crust is on the lower left, a cap of the ball
  const cd = norm([-0.62, -0.72, 0.3]);
  const side = (d: V3): number => dot(d, cd) + (noise3(d[0] * 3, d[1] * 3, d[2] * 3, 12) - 0.5) * 0.3;
  const holes: { d: V3; r: number; k: number }[] = [];
  const rnd = seeded(77);
  for (let i = 0; i < 46; i++) {
    const z = rnd() * 2 - 1, a = rnd() * TAU, q = Math.sqrt(1 - z * z);
    holes.push({ d: [q * Math.cos(a), z, q * Math.sin(a)], r: 0.06 + 0.2 * rnd() * rnd(), k: 0.5 + 0.5 * rnd() });
  }
  const pits = (d: V3): number => {
    let m = 0;
    for (const h of holes) { const x = d[0] - h.d[0], y = d[1] - h.d[1], z = d[2] - h.d[2], q = (x * x + y * y + z * z) / (h.r * h.r); if (q > 1.7) continue; const e = Math.sqrt(q); m = Math.max(m, h.k * h.r * 5 * (1 - smooth(0.35, 1.3, e))); }
    return m;
  };
  const rows = 42, cols = 44, cave = new Float32Array((rows + 1) * (cols + 1));
  solid.sheet(rows + 1, cols + 1, true, (i, j) => {
    const e = (i / rows) * Math.PI, a = (j / cols) * TAU, d: V3 = [Math.sin(e) * Math.cos(a), Math.cos(e), Math.sin(e) * Math.sin(a)];
    const k = smooth(0.42, 0.56, side(d));
    const lump = fbm3(d[0] * 1.5 + 4, d[1] * 1.5, d[2] * 1.5, 21, 2) - 0.5, torn = Math.abs(noise3(d[0] * 3, d[1] * 3, d[2] * 3, 23) - 0.5) * 2, nub = noise3(d[0] * 6.5, d[1] * 6.5, d[2] * 6.5, 25) - 0.5;
    const hole = pits(d) * (1 - k);
    cave[i * (cols + 1) + j] = hole + (1 - k) * (0.5 - torn) * 0.5;
    const r = 0.94 + lump * 0.75 + (torn * 0.26 + nub * 0.12 - hole * 0.26) * (1 - k) + 0.03 * k;
    return [c[0] + R[0] * d[0] * r, c[1] + R[1] * d[1] * r, c[2] + R[2] * d[2] * r];
  }, (i, j, p) => {
    const d = norm([(p[0] - c[0]) / R[0], (p[1] - c[1]) / R[1], (p[2] - c[2]) / R[2]]), q = side(d);
    const k = smooth(0.465, 0.505, q), in_ = clamp(cave[i * (cols + 1) + (j % cols)], 0, 1), t = noise3(p[0] * 0.5, p[1] * 0.5, p[2] * 0.5, 31);
    return look(mulC(mixC([1, 1, 1], [0.62, 0.45, 0.27], 0.9 * in_ * (1 - k)), 0.9 + 0.12 * t), mix(0.95, 0.6, k), 0, mix(0.4, 0, k));
  }, (i, j) => [j / cols, i / rows]);
  // loose bits of crumb about to drop off
  for (const [x, y, z, r] of [[11.8, -25.2, 3.2, 1.5], [-3.4, -14.9, 3.4, 1.3], [7.2, -28, 2, 1.2], [0.4, -13.2, 1.5, 1.2], [10.6, -15.6, 2.6, 1.3]] as const) {
    const e0 = rnd() * 9;
    solid.sheet(8, 10, true, (i, j) => {
      const e = (i / 7) * Math.PI, a = (j / 9) * TAU, d: V3 = [Math.sin(e) * Math.cos(a), Math.cos(e), Math.sin(e) * Math.sin(a)], q = r * (0.65 + 0.75 * noise3(d[0] * 1.8 + e0, d[1] * 2.2, d[2] * 2.2, 6));
      return [x + d[0] * q * 1.25, y + d[1] * q, z + d[2] * q];
    }, (_i, _j, p) => look(mulC([1, 0.96, 0.88], 0.75 + 0.35 * noise3(p[0] * 1.4, p[1] * 1.4, p[2] * 1.4, 6)), 0.95, 0, 0.4), (i, j) => [0.8 + (j / 9) * 0.15, 0.15 + (i / 7) * 0.15]);
  }
  // painted all round: the crust with its sharp torn edge, open pores of every size in the crumb
  const W = 192, H = 96, open = new Float32Array(W * H);
  for (let n = 0; n < 420; n++) {
    const cy = rnd() * 2 - 1, ca = rnd() * TAU, cq = Math.sqrt(1 - cy * cy), cx = cq * Math.cos(ca), cz = cq * Math.sin(ca), r = 0.022 + 0.085 * Math.pow(rnd(), 3), long = 0.6 + 0.8 * rnd();
    const v0 = (Math.acos(cy) / Math.PI) * H, dv = (r * 1.5 / Math.PI) * H, du = Math.min(W / 2, (r * 1.5 / TAU / Math.max(0.05, cq)) * W);
    for (let y = Math.max(0, Math.floor(v0 - dv)); y <= Math.min(H - 1, v0 + dv); y++) for (let x = Math.floor((ca / TAU) * W - du); x <= (ca / TAU) * W + du; x++) {
      const e = ((y + 0.5) / H) * Math.PI, a = ((x + 0.5) / W) * TAU, sy = (Math.cos(e) - cy) * long, sx = Math.sin(e) * Math.cos(a) - cx, sz = Math.sin(e) * Math.sin(a) - cz;
      const i = y * W + ((x + W) % W), q = Math.sqrt(sx * sx + sy * sy + sz * sz) / r;
      if (q < 1.3) open[i] = Math.max(open[i], (0.55 + 0.45 * smooth(0.02, 0.06, r)) * (1 - smooth(0.45, 1.3, q)));
    }
  }
  return picture(W, H, (u, v, o) => {
    const e = v * Math.PI, a = u * TAU, x = Math.sin(e) * Math.cos(a), y = Math.cos(e), z = Math.sin(e) * Math.sin(a);
    let q = side([x, y, z]);
    if (Math.abs(q - 0.485) < 0.04) q += (noise3(x * 16, y * 16, z * 16, 61) - 0.5) * 0.05;
    const k = smooth(0.475, 0.495, q);
    // (turned off the axes, or the pores would come out square)
    const X = 0.36 * x + 0.48 * y - 0.8 * z, Y = -0.8 * x + 0.6 * y, Z = 0.48 * x + 0.64 * y + 0.6 * z;
    const small = noise3(X * 17, Y * 17, Z * 17, 63);
    if (k < 1) {
      const pore = open[Math.floor(v * H) * W + Math.floor(u * W)], web = 0.86 + 0.22 * small;
      // (the crumb goes golden just under the crust)
      const c = mixC(mulC(mixC(crumb, lin(0xd39a52), 0.7 * smooth(0.36, 0.48, q)), web), deep, 0.8 * pore);
      o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; o[3] = 0.6 + 0.4 * small - 0.8 * pore;
    }
    if (k > 0) {
      const c = mulC(mixC(crust, brown, smooth(0.35, 0.75, noise3(X * 7, Y * 7, Z * 7, 62) * 0.5 + noise3(x * 2.5, y * 2.5, z * 2.5, 64) * 0.5)), 0.85 + 0.3 * small);
      for (let i = 0; i < 3; i++) o[i] = mix(k < 1 ? o[i] : c[i], c[i], k);
      o[3] = 0.75 + 0.12 * small;
    }
  });
}

/** A raw shrimp threaded on from the tail, curled round the bend: glassy grey-pink shell over paler meat. */
function shrimp({ solid, sheer }: Parts): THREE.DataTexture {
  hook(solid, { len: 41, gape: 17, wire: 1.35, rise: 19 });
  // along the middle of the body, from the root of the tail fan to the face; the belly is on the inside of the curl
  const track = new Track([[-2.6, -13], [-1.6, -20], [-0.2, -28], [4, -36.5], [12, -42.2], [21.5, -42], [29.5, -37.6], [34, -33.5]].map(([x, y]) => [x, y, 0] as V3));
  const Z: V3 = [0, 0, 1], HEAD = 0.6;
  const depth = (s: number): number => mix(2.5, 5, smooth(0, 0.55, s)) + 0.8 * smooth(0.55, 0.72, s) - 2.6 * smooth(0.78, 1, s);
  // the six rings of the tail: each widens toward its back edge and laps over the next
  const seg = (s: number): number => { const q = clamp(s / HEAD, 0, 0.9999) * 6; return 1 - (q - Math.floor(q)); };
  const shape = (s: number, a: number, k: number): [number, number] => {
    const lap = s < HEAD ? 0.93 + 0.13 * Math.pow(seg(s), 0.7) : 1.05 - 0.05 * smooth(HEAD, HEAD + 0.08, s);
    const end = Math.pow(clamp((1 - s) / 0.07, 0, 1), 0.5), d = depth(s) * lap * k * end;
    return [d * (Math.cos(a) > 0 ? 0.94 : 1), d * 0.8];
  };
  const grey = lin(0x8f8a84), pink = lin(0xd08a78), rust = lin(0x8a4434), meat = lin(0x98948c), vein = lin(0x2e211b), blue = lin(0x4c5a66);
  // the meat inside, with the dark vein along the back and the dark gland in the head
  sheer.body({
    track, ts: [0, 0.01, 0.03, ...span(0.07, 0.93, 26), 0.97, 0.99, 1], sides: 10, side: Z,
    r: (s, a) => { const [d, w] = shape(s, a, 0.8), e = Math.pow(clamp(s / 0.03, 0, 1), 0.5); return [d * e, w * e]; },
    paint: (s, a, p) => {
      const top = -Math.cos(a), t = noise3(p[0] * 0.6, p[1] * 0.6, p[2] * 0.6, 14);
      let c = mixC(meat, pink, 0.28 * t + 0.14 * smooth(0.5, 0, s));
      c = mixC(c, vein, 0.85 * smooth(0.78, 0.92, top) * smooth(0.05, 0.12, s));
      c = mixC(c, mixC(lin(0x57452c), lin(0x8a4a2c), t), 0.85 * smooth(0.66, 0.74, s) * smooth(0.96, 0.84, s) * smooth(-0.35, 0.3, top + (t - 0.5) * 0.5));
      return look(c, 0.5, 0.3, 0.75, 0, mix(0.66, 0.86, smooth(0.6, 0.75, s)));
    },
  });
  // the shell
  const rows: number[] = [];
  for (let i = 0; i < 6; i++) rows.push(...[0.005, 0.12, 0.4, 0.75, 0.98].map((f) => ((i + f) / 6) * HEAD));
  rows.push(...span(HEAD + 0.004, 0.93, 11), 0.955, 0.975, 0.99, 1);
  sheer.body({
    track, ts: rows, sides: 16, side: Z,
    // (the side plates hang down past the belly)
    r: (s, a) => { const [d, w] = shape(s, a, 1), flap = s < HEAD ? 0 : 0.1 * smooth(0.2, 0.8, Math.cos(a)); return [d, w * (1 + flap)]; },
    paint: (s, a, p) => {
      const top = 0.5 - 0.5 * Math.cos(a), edge = s < HEAD ? smooth(0.82, 1, seg(s)) : smooth(0.05, 0, s - HEAD), t = noise3(p[0] * 0.8, p[1] * 0.8, p[2] * 0.8, 9);
      let c = mixC(grey, pink, 0.08 + 0.34 * t);
      c = mixC(c, blue, 0.5 * smooth(0.55, 1, top) + (s < HEAD ? 0.35 * smooth(0.55, 0.9, seg(s)) : 0));
      c = mixC(c, rust, 0.75 * edge);
      return look(c, 0.3, 1, 0.5, 0, 0.3 + 0.4 * edge + 0.16 * top + (s > HEAD ? 0.12 : 0));
    },
    uv: (s, a) => [s * 4.8, (a / TAU) * 2],
  });
  // the tail fan: a spike in the middle and two blades each side, dark red-blue at the edges
  const root = track.at(0), back: V3 = track.dir(0).map((x) => -x) as V3;
  // (spread half toward whoever looks: edge on, a fan is a stick)
  const out = norm(add(cross(Z, back), Z, 1.3)), fan = norm(cross(back, out));
  const blade = (P: Pile, turn: number, lift: number, len: number, wide: number): void => {
    const d = norm(add(add(back, fan, turn), out, lift)), across = norm(cross(d, out)), start = add(root, back, -0.6);
    P.sheet(6, 5, false, (i, j) => {
      const s = i / 5, q = j / 2 - 1, w = wide * Math.pow(Math.sin(Math.PI * mix(0.12, 0.9, s)), 0.8);
      return add(add(add(start, d, len * s * (1 - 0.1 * q * q * s)), across, q * w), out, (0.5 - q * q) * 0.7 * s + turn * turn * s * 0.8);
    }, (i, j) => {
      const s = i / 5, q = Math.abs(j / 2 - 1), rim = Math.max(smooth(0.6, 1, s), 0.4 * smooth(0.4, 1, q) * s);
      return look(mixC(mixC(pink, grey, 0.65), mixC(rust, blue, 0.45 * s), 0.15 + 0.85 * rim), 0.35, 1, 0.8, 0, 0.62 + 0.32 * rim + (j === 2 ? 0.15 : 0));
    });
  };
  blade(sheer, 0, 0.12, 9.5, 1.5);
  for (const k of [-1, 1]) { blade(sheer, k * 0.42, -0.05, 11, 2.3); blade(sheer, k * 0.95, -0.12, 11.5, 2.6); }
  // the beak over the eyes, saw-toothed on top
  const nose = track.at(0.9), fwd = track.dir(0.95), up = norm(cross(fwd, Z)), high = add(nose, up, depth(0.9) * 0.92);
  const backUp: V3 = up;
  sheer.sheet(15, 3, false, (i, j) => {
    const s = i / 14, p = add(add(high, fwd, -5 + 17 * s), backUp, 0.6 * Math.sin(s * 2.6) - 1.6 * s + 0.5 * s * s * 4);
    return j === 0 ? add(p, backUp, (i % 2 ? 1.15 : 0.35) * (1 - s * 0.75)) : j === 1 ? add(p, Z, 0.01) : add(p, backUp, -1.1 * (1 - s) - 0.1);
  }, (_i, j) => look(mixC(pink, rust, j === 0 ? 0.8 : 0.35), 0.35, 1, 0.6, 0, 0.85));
  // black eyes on short stalks
  const face = track.at(0.955);
  for (const k of [-1, 1]) {
    const e = add(add(add(face, fwd, 2.6), up, 1.5), Z, k * 3.3);
    solid.egg(e, [1.45, 1.45, 1.45], look([0.006, 0.006, 0.008], 0.12, 1), 6, 9);
    solid.body({ track: new Track([add(face, Z, k * 1.2), mixV(face, e, 0.6), e], 3), ts: [0, 0.5, 1], sides: 5, r: () => 0.7, paint: () => look(pink, 0.4, 0.8, 0.5) });
  }
  // two long feelers sweeping back under it, four short ones, and the scales beside them
  const hair = (pts: V3[], r0: number, c0: C3, c1: C3, n: number): void => {
    solid.body({ track: new Track(pts, 6), ts: span(0, 1, n), sides: 3, r: (s) => r0 * (1 - 0.8 * s) + 0.03, paint: (s) => look(mixC(c0, c1, s), 0.4, 0.7, 0.7) });
  };
  const feel = lin(0xb0584a), feelEnd = lin(0xd9a08e);
  for (const k of [-1, 1]) {
    const f = add(add(face, fwd, 2.4), Z, k * 1.7), [x, y] = f;
    hair([f, [x + 4, y + 0.8, k * 3.2], [x + 7.2, y - 3.6, k * 4.2], [x + 6.4 + k, y - 11, k * 4.6], [x + 0.5 + k * 2, y - 19, k * 5], [x - 10, y - 24.5 + k * 1.6, k * 5.4], [x - 21, y - 25 + k * 2.6, k * 4], [x - 30, y - 21 + k * 3, k * 3]], 0.42, feel, feelEnd, 30);
    hair([f, [x + 4, y + 3, k * 1.6], [x + 8, y + 5, k * 2.4], [x + 11.5, y + 5.4, k * 3.4]], 0.28, feel, feelEnd, 6);
    hair([f, [x + 4, y + 2, k * 2.4], [x + 8, y + 2.2, k * 3.6], [x + 11, y + 1, k * 4.6]], 0.26, feel, feelEnd, 6);
    sheer.sheet(4, 3, false, (i, j) => add(add(add(f, fwd, (i / 3) * 6.5), up, (j - 1) * 1.1 * Math.sin(0.5 + (i / 3) * 2.2)), Z, k * (0.4 + (i / 3) * 1.2)), () => look(mixC(grey, pink, 0.5), 0.3, 1, 0.8, 0, 0.6));
  }
  // walking legs under the head, thin and jointed, and swimming paddles under the tail
  for (let i = 0; i < 5; i++) for (const k of [-1, 1]) {
    const s = 0.645 + i * 0.05, p = track.at(s), d = track.dir(s), belly = norm(cross(Z, d)), w = depth(s) * 0.8;
    const a = add(add(p, belly, w), Z, k * 1.5), lean = 0.5 - i * 0.14 + (k > 0 ? 0.08 : 0), L = 1 - Math.abs(i - 2.4) * 0.09;
    const knee = add(add(add(a, belly, 4.6 * L), Z, k * 2.6), d, lean * 4 + 1.6), low = add(add(add(knee, belly, 4.4 * L), Z, k * -0.4), d, lean * 5 - 2.2), toe = add(add(low, belly, 3 * L), d, -1.8);
    solid.body({ track: new Track([a, mixV(a, knee, 0.55), knee, mixV(knee, low, 0.6), low, toe], 4), ts: span(0, 1, 9), sides: 4, r: (q) => 0.62 * (1 - 0.72 * q) * (1 + 0.25 * Math.sin(q * 14)), paint: (q) => look(mixC(mixC(pink, grey, 0.35), rust, 0.25 + 0.5 * q), 0.35, 0.9, 0.7) });
  }
  for (let i = 0; i < 5; i++) for (const k of [-1, 1]) {
    const s = ((i + 1.55) / 6) * HEAD, p = track.at(s), d = track.dir(s), belly = norm(cross(Z, d)), w = depth(s) * 0.82;
    const a = add(add(p, belly, w), Z, k * depth(s) * 0.42), long = 4.4 + i * 0.6;
    sheer.sheet(4, 3, false, (r, j) => { const q = r / 3; return add(add(add(a, belly, long * q), d, -1.9 * q + (j - 1) * 1.35 * Math.sin(0.5 + q * 2.2)), Z, k * 1.3 * q); }, (r) => look(mixC(mixC(grey, pink, 0.4), rust, (r / 3) * 0.6), 0.35, 1, 0.9, 0, 0.55 + 0.1 * r));
  }
  // specks of colour in the shell
  return picture(128, 128, (u, v, o) => {
    const a = wrapNoise(u * 44, v * 40, 44, 40, 6), b = wrapNoise(u * 14, v * 12, 14, 12, 7), dot_ = smooth(0.8, 0.95, a) * (0.4 + 0.9 * b);
    const t = 0.95 + 0.16 * (b - 0.5);
    o[0] = t - 0.5 * dot_; o[1] = t - 0.62 * dot_; o[2] = t - 0.58 * dot_;
    o[3] = 0.5 + 0.12 * b + 0.12 * wrapNoise(u * 60, v * 50, 60, 50, 8);
  });
}

/** A camu-camu: a dark red-purple jungle berry with a waxy bloom, the hook through its cheek. */
function fruit({ solid }: Parts): THREE.DataTexture {
  hook(solid, { len: 33, gape: 16, wire: 1.3, rise: 21, yaw: 0.6 });
  const keep = solid.place.clone();
  solid.place = keep.clone().multiply(new THREE.Matrix4().makeTranslation(2.4, -25, 0.6)).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.42, 0, 0.36)));
  const R = 12.6, dark = lin(0x4a0a1c), red = lin(0xa3142a), pale = lin(0xd0643c), wood = lin(0x7a5a38), cut = lin(0xd0b482);
  const rows = 26, cols = 34;
  const radial = (e: number, a: number): number => {
    const top = Math.exp(-Math.pow(e / 0.24, 2)), end = Math.exp(-Math.pow((Math.PI - e) / 0.16, 2));
    return R * (1 - 0.13 * top - 0.05 * end + 0.022 * (noise3(Math.cos(a) * 1.4 + 3, e * 1.2, Math.sin(a) * 1.4, 4) - 0.5) * 2 * Math.sin(e));
  };
  solid.sheet(rows + 1, cols + 1, true, (i, j) => {
    const e = eased(rows)[i] * Math.PI, a = (j / cols) * TAU, r = radial(e, a);
    return [r * Math.sin(e) * Math.cos(a), r * Math.cos(e) * 0.96, r * Math.sin(e) * Math.sin(a)];
  }, (i, j, p) => {
    const e = eased(rows)[i] * Math.PI;
    const t = fbm3(p[0] * 0.085 + 2, p[1] * 0.085, p[2] * 0.085, 17, 3);
    // riper on one side; a paler shoulder that never saw the sun
    const ripe = smooth(0.3, 0.66, t + 0.012 * p[0] - 0.008 * p[1]);
    let c = mixC(red, dark, ripe);
    c = mixC(c, pale, 0.5 * smooth(0.36, 0.22, t - 0.006 * p[1]));
    c = mixC(c, mulC(dark, 0.6), 0.6 * Math.exp(-Math.pow(e / 0.2, 2)));
    return look(c, 0.45, 0.6, 0.1);
  }, (i, j) => [(j / cols) * 2, eased(rows)[i]]);
  // the stalk it broke from: a dry collar and a short stub, pale where it snapped
  const y = R * 0.83;
  solid.sheet(4, 13, true, (i, j) => {
    const a = (j / 12) * TAU, w = [0.4, 1.7, 2.3 + 0.5 * Math.cos(a * 5), 1.6][i];
    return [w * Math.cos(a), y + [1.0, 0.95, 0.7 + 0.2 * Math.cos(a * 5), 0.1][i], w * Math.sin(a)];
  }, (i) => look(mulC(wood, i === 2 ? 0.55 : 0.9), 0.9));
  solid.body({
    track: new Track([[0, y - 0.4, 0], [0.2, y + 2, 0.1], [0.9, y + 4.4, 0.2], [2, y + 6.6, 0.1]], 5), ts: [0, 0.2, 0.45, 0.7, 0.9, 0.995, 1], sides: 9,
    r: (s, a) => (s === 1 ? 0.8 : 1) * (0.7 + 0.3 * smooth(0.6, 1, s) + 0.3 * smooth(0.25, 0, s)) * (1 + 0.1 * Math.sin(a * 3)),
    paint: (s, a) => look(s === 1 ? cut : mulC(mixC(wood, lin(0x5b6a34), 0.4 * smooth(0.1, 0.7, s)), 0.8 + 0.3 * noise3(a * 2, s * 9, 0, 3)), 0.85),
  });
    solid.place = keep;
  // the bruise where the hook comes out, dark and wet with juice
  const [hx, hy, hz] = [9.9, -31.6, 6.8], hn = norm([hx - 2.4, hy + 25, hz - 0.6]), h1 = norm(cross(hn, [0, 1, 0])), h2 = cross(hn, h1);
  solid.sheet(4, 13, true, (i, j) => {
    const a = (j / 12) * TAU, q = [0, 0.8, 1.5, 2.1][i] * (0.85 + 0.3 * noise3(Math.cos(a) * 2, Math.sin(a) * 2, 1, 8)), up = [0.3, 0.45, 0.35, -0.25][i];
    const c = add([2.4, -25, 0.6], hn, R + up);
    return add(add(c, h1, Math.cos(a) * q), h2, Math.sin(a) * q);
  }, (i) => look(mixC(lin(0x2a0408), dark, i / 3), 0.2, 1), undefined, hn);
  // the bloom, rubbed off in streaks, and pale pin-pricks
  return picture(128, 128, (u, v, o) => {
    const wide = Math.max(0.15, Math.sin(v * Math.PI));
    const b = wrapNoise(u * 5, v * 5, 5, 99, 3) * 0.55 + wrapNoise(u * 14, v * 12, 14, 99, 5) * 0.3 + wrapNoise(u * 60, v * 26, 60, 99, 6) * 0.15;
    const rub = smooth(0.55, 0.75, wrapNoise(u * 9 + v * 5, v * 30, 9, 99, 9));
    const bloom = smooth(0.42, 0.7, b) * (1 - 0.7 * rub);
    // one speck to a square of a grid, not in every square
    const gu = u * 34, gv = v * 30, iu = Math.floor(gu), iv = Math.floor(gv), has = wrapNoise(iu, iv, 34, 99, 12);
    const px = 0.25 + 0.5 * wrapNoise(iu, iv, 34, 99, 13), py = 0.25 + 0.5 * wrapNoise(iu, iv, 34, 99, 14);
    const spot = has > 0.5 ? 1 - smooth(0.08, 0.2, Math.hypot((gu - iu - px) * wide, gv - iv - py)) : 0;
    // (the picture multiplies, and the skin is very dark: the numbers go over the top of 1 only as far as they can)
    o[0] = clamp(0.62 + 0.3 * bloom + 0.38 * spot, 0, 1); o[1] = clamp(0.4 + 0.6 * bloom + 0.6 * spot, 0, 1); o[2] = clamp(0.4 + 0.6 * bloom + 0.3 * spot, 0, 1);
    o[3] = 0.5 - 0.3 * spot + 0.1 * b;
  });
}

/** A small blue crab hung by the back of its shell: olive above, blue legs and claws, red-orange finger tips. */
function crab({ solid }: Parts): THREE.DataTexture {
  hook(solid, { len: 36, gape: 18, wire: 1.5, rise: 19, yaw: 1.25 });
  const keep = solid.place.clone();
  // in here: x across, y toward the claws, z up out of its back. Hung so, the claws are at the bottom.
  solid.place = keep.clone().multiply(new THREE.Matrix4().makeTranslation(-3, -37, 6.5)).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.12, 0.1, 0.13))).multiply(new THREE.Matrix4().makeRotationZ(Math.PI));
  const olive = lin(0x6a6c40), brown = lin(0x4c4629), teal = lin(0x46646a), blue = lin(0x276aa6), cream = lin(0xe2d6b6), red = lin(0xc4441e), purple = lin(0x5e2348), sand = lin(0xb9a25e);
  // the shell's outline, right half, front to back: teeth between the eyes, nine along the front edge, the long spine
  const half: [number, number][] = [[0, 9.4], [1.6, 10.6], [3, 9.4], [4.8, 10.8], [6.6, 8.6], [8.6, 10.6], [9.6, 9.2], [11.3, 9.9], [12, 8.3], [13.8, 8.7], [14.3, 7], [16.2, 7.1], [16.5, 5.4], [18.4, 5.1], [18.5, 3.5], [20.3, 2.9], [20.6, 1.4], [26, 0], [20.4, -1.6], [18.6, -3.8], [16.2, -6.6], [13.2, -9.4], [10.4, -11], [6, -11.6], [0, -11.9]];
  const ring: V3[] = [...half.map(([x, y]) => [x, y * 1.13, 0] as V3), ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y * 1.13, 0] as V3)];
  const cols = ring.length, soft = (j: number): V3 => {
    // the same outline without its teeth
    const p = ring[j % cols], a = Math.atan2(p[1] + 1, p[0]), c = Math.cos(a), s = Math.sin(a);
    return s < 0 && Math.abs(p[0]) < 19 ? p : [20 * Math.sign(c) * Math.pow(Math.abs(c), 0.8), -1 + 11 * Math.sign(s) * Math.pow(Math.abs(s), 0.8), 0];
  };
  const dome = (x: number, y: number, k: number): number => {
    // raised in the middle and over the gills, with the H-shaped furrow between
    const ax = Math.abs(x), furrow = Math.exp(-Math.pow((ax - 5.6 - 0.05 * y * y * 0.5) / 1.1, 2)) * smooth(8, 3, Math.abs(y + 1));
    const cut = Math.exp(-Math.pow((y - 1.2 + ax * 0.12) / 0.9, 2)) * smooth(17, 9, ax);
    return 5.2 * Math.pow(1 - Math.pow(k, 2.2), 0.9) + (1 - k) * (0.6 * noise3(x * 0.35, y * 0.35, 2, 5) - 1.0 * furrow - 0.7 * cut);
  };
  const ks = [0, 0.16, 0.32, 0.48, 0.62, 0.74, 0.84, 0.92, 0.97, 1];
  solid.sheet(ks.length, cols + 1, true, (i, j) => {
    const k = ks[i], p = mixV(soft(j), ring[j % cols], smooth(0.7, 1, k)), x = p[0] * k, y = p[1] * k;
    return [x, y, dome(x, y, k)];
  }, (i, _j, p) => {
    const k = ks[i], ax = Math.abs(p[0]), t = fbm3(p[0] * 0.16 + 9, p[1] * 0.16, 0, 33, 3);
    const furrow = Math.exp(-Math.pow((ax - 5.6 - 0.025 * p[1] * p[1]) / 1.2, 2)) * smooth(8, 3, Math.abs(p[1] + 1));
    let c = mixC(brown, olive, smooth(0.25, 0.5, t));
    c = mixC(c, teal, 0.4 * smooth(0.5, 0.72, t) + 0.5 * smooth(0.75, 1, k) * smooth(6, -6, p[1]));
    const cut = Math.exp(-Math.pow((p[1] - 1.2 + ax * 0.12) / 0.8, 2)) * smooth(17, 9, ax);
    c = mixC(c, mulC(brown, 0.55), 0.7 * Math.max(furrow, cut * 0.8));
    c = mixC(c, sand, 0.4 * smooth(0.55, 0.8, noise3(p[0] * 0.4, p[1] * 0.4, 7, 35)) * (1 - furrow));
    c = mixC(c, sand, 0.55 * smooth(0.93, 1, k) * (p[1] > 0 ? 1 : 0.4));
    c = mixC(c, red, 0.6 * smooth(21, 25, ax));
    return look(c, 0.36, 1, 0.05);
  }, (_i, _j, p) => [p[0] / 40 + 0.5, p[1] / 40 + 0.5]);
  // underneath: cream, with the folded tail
  solid.sheet(5, cols + 1, true, (i, j) => {
    const k = [1, 0.93, 0.7, 0.35, 0][i], p = mixV(soft(j), ring[j % cols], smooth(0.85, 1, k));
    return [p[0] * k, p[1] * k, -6 * Math.pow(1 - Math.pow(k, 3), 0.7)];
  }, (i, _j, p) => look(mulC(mixC(cream, teal, 0.3 * smooth(12, 20, Math.abs(p[0]))), 0.55 + 0.4 * (i / 4)), 0.5, 0.6));
  // face: eyes on stalks in their sockets, small feelers, mouth plates
  for (const k of [-1, 1]) {
    solid.body({ track: new Track([[k * 4.4, 8, 0], [k * 5.8, 10, 0.8], [k * 6.8, 11.6, 1.7]], 3), ts: [0, 0.5, 1], sides: 6, r: () => 0.85, paint: () => look(sand, 0.4, 0.7) });
    solid.egg([k * 7, 11.8, 1.9], [1.05, 1.2, 1.05], look([0.01, 0.009, 0.008], 0.15, 1), 5, 7);
    solid.body({ track: new Track([[k * 2.6, 9.6, -0.6], [k * 3.2, 12.8, 0.2], [k * 4.6, 15.6, 0.8]], 3), ts: [0, 0.5, 1], sides: 3, r: (s) => 0.3 * (1 - s) + 0.05, paint: () => look(red, 0.5) });
    solid.egg([k * 1.7, 8.6, -2.6], [1.7, 1.6, 1.3], look(mulC(cream, 0.8), 0.5, 0.6), 4, 6);
  }
  // a leg or an arm: pieces between joints, each thickest near its far end and drawn in at the joint
  const limb = (pts: V3[], w: number[], flat: number, side: V3, paint: (piece: number, q: number, n: V3) => C3, sides = 7, pointed = true): void => {
    const last = pts.length - 2;
    for (let i = 0; i <= last; i++) {
      const a = pts[i], b = pts[i + 1], m = add(mixV(a, b, 0.55), side, 0), end = pointed && i === last;
      solid.body({
        track: new Track([a, m, b], 2), ts: end ? [0, 0.12, 0.4, 0.75, 1] : [0, 0.1, 0.35, 0.72, 0.93, 1], sides, side,
        r: (s) => {
          const r = w[i] * (end ? (s < 0.12 ? 0.75 + 2.1 * s : 1 - Math.pow((s - 0.12) / 0.88, 1.3)) : (s < 0.1 ? 0.7 + 1.77 * s : s > 0.93 ? 1.1 - 5 * (s - 0.93) : 0.85 + 0.27 * s));
          return [Math.max(0, r), Math.max(0, r * flat)];
        },
        paint: (s, _a, p, n) => look(mulC(mixC(paint(i, s, n), olive, 0.6 * smooth(0.45, 0.75, noise3(p[0] * 0.6, p[1] * 0.6, p[2] * 0.6, 43))), 0.7 + 0.55 * noise3(p[0] * 0.5, p[1] * 0.5, p[2] * 0.5, 41)), 0.45, 0.6, 0.08),
      });
    }
  };
  // three pairs of walking legs and the pair with paddles
  const legCol = (i: number, s: number, n: V3): C3 => {
    let c = mixC(mixC(cream, teal, 0.55), mixC(blue, olive, 0.25 + 0.25 * i * 0.4), smooth(-0.5, 0.3, n[2]));
    c = mixC(c, lin(0xc87a3a), 0.65 * Math.max(smooth(0.86, 1, s), smooth(0.1, 0, s)));
    return i === 3 ? mixC(c, mixC(blue, red, 0.35), smooth(0.2, 1, s)) : c;
  };
  for (const k of [-1, 1]) {
    const legs: [number, number, number, number][] = [[2.5, 0.62, 1, 1.2], [-1.5, 0.3, 1.06, 2.2], [-5, 0.02, 0.98, 1.4]];
    legs.forEach(([y, ang, len, sag], n) => {
      const j = (n + (k > 0 ? 1 : 0)) % 2 ? 0.14 : -0.06, go = (from: V3, a: number, l: number, dz: number): V3 => [from[0] + k * Math.cos(a) * l * len, from[1] + Math.sin(a) * l * len, from[2] + dz];
      const p0: V3 = [k * 13.5, y, -2.6], p1 = go(p0, ang + j, 11.5, 3.4), p2 = go(p1, ang + j + 0.35, 4.4, 0.2), p3 = go(p2, ang + j + 0.75, 8, -sag - 2), p4 = go(p3, ang + j + 1.05, 8.6, -sag - 1.5);
      limb([p0, p1, p2, p3, p4], [1.85, 1.65, 1.5, 1.05], 0.62, [0, 0.3, 1], legCol, 6);
    });
    const b0: V3 = [k * 11.5, -8.4, -2.2], b1: V3 = [k * 18.4, -12, 0.4], b2: V3 = [k * 21.6, -15.6, 0.8], b3: V3 = [k * 22.4, -20.6, 0.4];
    limb([b0, b1, b2, b3], [1.8, 1.65, 1.9], 0.62, [0, 0, 1], (i, s, n) => legCol(Math.min(i, 2), s, n), 6, false);
    // the paddle
    solid.body({ track: new Track([b3, [k * 22.9, -24, 0.2], [k * 22, -29.4, 0]], 4), ts: [0, 0.12, 0.35, 0.6, 0.82, 0.95, 1], sides: 8, side: [0, 0, 1], r: (s) => [3.3 * Math.pow(Math.sin(Math.PI * mix(0.1, 1, s)), 0.7), 0.5], paint: (s, a) => look(mixC(mixC(blue, teal, 0.4), purple, 0.35 * smooth(0.5, 1, s) + 0.3 * Math.abs(Math.cos(a))), 0.4, 0.8, 0.35) });
  }
  // the claws: long arms folded in, one hand a little open
  for (const k of [-1, 1]) {
    const open = k > 0 ? 0.3 : 0.14, up = k > 0 ? 1.4 : 0;
    const a0: V3 = [k * 10, 6, -2.4], a1: V3 = [k * 21, 14.5 + up, 0.5], a2: V3 = [k * 22.4, 20.5 + up, 1.4];
    limb([a0, a1, a2], [2.7, 3], 0.78, [0, 0, 1], (i, s, n) => mixC(mixC(cream, mixC(blue, olive, 0.45), smooth(-0.4, 0.25, n[2])), lin(0xc87a3a), 0.6 * smooth(0.85, 1, s) * (i ? 0.6 : 1)), 8, false);
    // two or three pale spines on the arm
    for (const q of [0.45, 0.75]) {
      const b = add(mixV(a0, a1, q), [-k * 1.4, 2.2, 0.6]);
      solid.body({ track: new Track([b, add(b, [-k * 0.4, 1.0, 0.2]), add(b, [-k * 0.6, 2, 0.4])], 2), ts: [0, 0.5, 1], sides: 4, r: (s) => 0.7 * (1 - s), paint: () => look(cream, 0.4, 0.6) });
    }
    const d = norm([-k * 0.42, 1, 0.12]), across = norm(cross([0, 0, 1], d)), palm = add(a2, d, 12.5);
    const handCol = (s: number, n: V3): C3 => mixC(mixC(cream, mixC(blue, olive, 0.4), smooth(0.05, 0.75, n[2] + 0.35 * dot(n, across) * k)), mixC(blue, olive, 0.4), 0.5 * smooth(0.35, 0, s));
    solid.body({
      track: new Track([add(a2, d, 0.4), add(add(a2, d, 6), across, -k * 0.5), palm], 5), ts: [0, 0.06, 0.18, 0.36, 0.58, 0.78, 0.92, 1], sides: 12, side: [0, 0, 1],
      r: (s) => { const r = 2 + 2.5 * Math.sin(Math.min(1, s * 1.25) * 1.9) - 0.9 * smooth(0.85, 1, s); return [r * (s < 0.06 ? 0.6 + 6 * s : 1), r * 0.72 * (s < 0.06 ? 0.6 + 6 * s : 1)]; },
      // (ridges along the hand)
      paint: (s, a, p, n) => look(mulC(handCol(s, n), (0.68 + 0.6 * noise3(p[0] * 0.45, p[1] * 0.45, p[2] * 0.45, 42)) * (1 - 0.1 * Math.pow(Math.abs(Math.sin(a * 2)), 8))), 0.38, 0.8, 0.06),
    });
    // the fixed finger and the one that moves
    for (const f of [-1, 1]) {
      const spread = f > 0 ? open + 0.1 : -0.06, from = add(add(palm, across, f * 1.75), d, f > 0 ? -1.1 : -0.6);
      const e = norm(add(d, across, spread + f * 0.12)), mid = add(add(from, e, 6.6), across, f * 1.1), end = add(add(from, e, 12.4), across, -f * 1.0);
      solid.body({
        track: new Track([from, mid, end], 6), ts: [0, 0.1, 0.22, 0.34, 0.46, 0.58, 0.7, 0.82, 0.92, 1], sides: 7, side: [0, 0, 1],
        r: (s, a) => { const r = 1.95 * Math.pow(1 - s, 0.62) + 0.02, tooth = -Math.cos(a) * f > 0.6 ? 0.42 * Math.pow(Math.abs(Math.sin(s * 22)), 0.7) * (1 - s) : 0; return [r + tooth, r * 0.78]; },
        paint: (s, a, _p, n) => {
          const bite = smooth(0.4, 0.9, -Math.cos(a) * f);
          return look(mixC(mixC(mixC(handCol(0.8, n), red, smooth(0.15, 0.55, s)), purple, smooth(0.78, 1, s)), cream, 0.7 * bite * (1 - smooth(0.7, 0.95, s))), 0.35, 0.85, 0.12);
        },
      });
    }
  }
  solid.place = keep;
  // the shell's grain: fine bumps, pale freckles, dark mottle
  return picture(128, 128, (u, v, o) => {
    const m = wrapNoise(u * 7, v * 7, 7, 7, 3) * 0.6 + wrapNoise(u * 17, v * 17, 17, 17, 4) * 0.4;
    const gv = v * 42, iv = Math.floor(gv), gu = u * 42 + (iv % 2) * 0.5, iu = Math.floor(gu);
    const px = 0.2 + 0.6 * wrapNoise(iu, iv, 42, 42, 5), py = 0.2 + 0.6 * wrapNoise(iu, iv, 42, 42, 6), e = Math.hypot(gu - iu - px, gv - iv - py);
    const bump = 1 - smooth(0.1, 0.42, e), pale = wrapNoise(iu, iv, 42, 42, 8) > 0.66 ? bump : 0;
    const t = 0.6 + 0.5 * m;
    o[0] = t + 0.3 * pale; o[1] = t + 0.28 * pale; o[2] = t + 0.18 * pale;
    o[3] = 0.35 + 0.5 * bump + 0.2 * m;
  });
}

/** A big brown jungle beetle, hooked through the back: polished chestnut wing cases, near-black neck shield, small horn. */
function beetle({ solid }: Parts): THREE.DataTexture {
  hook(solid, { len: 33, gape: 16, wire: 1.3, rise: 17.5, yaw: 1.2 });
  const keep = solid.place.clone();
  // in here: y toward the tail, x across, z up out of its back; turned so it hangs head up
  solid.place = keep.clone().multiply(new THREE.Matrix4().makeTranslation(-3.6, -30, 5.2)).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.1, 0.2, 0.16))).multiply(new THREE.Matrix4().makeRotationZ(Math.PI));
  const chest = lin(0x4a1d0d), warm = lin(0x7a3a14), dark = lin(0x160805), rust = lin(0x8a5426), belly = lin(0x3a1a0c);
  // the wing cases: each half a dome, meeting at the seam
  const wide = (v: number): number => 9.9 * (0.88 + 0.12 * Math.sin(Math.min(1, v / 0.6) * Math.PI * 0.5)) * Math.pow(1 - Math.pow(clamp((v - 0.5) / 0.5, 0, 1), 2.6), 0.5);
  const high = (v: number): number => (4.6 + 2.8 * Math.sin(Math.PI * clamp(v * 0.72 + 0.16, 0, 1))) * Math.pow(1 - Math.pow(clamp((v - 0.45) / 0.55, 0, 1), 3), 0.5);
  const vs = [0, 0.03, 0.1, 0.2, 0.32, 0.45, 0.58, 0.7, 0.8, 0.88, 0.94, 0.98, 1];
  for (const k of [-1, 1]) {
    solid.sheet(vs.length, 12, false, (i, j) => {
      const v = vs[i], u = j / 11, a = u * 1.78, seam = Math.exp(-Math.pow(u / 0.045, 2)), lip = smooth(0.06, 0, v);
      return [k * (wide(v) * Math.pow(Math.sin(Math.min(a, Math.PI / 2)), 0.86) * (a > Math.PI / 2 ? 0.985 : 1) + 0.05), -1.5 + 25 * v, (high(v) - 0.7 * seam - 0.8 * lip) * Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.86)];
    }, (i, j, p) => {
      const v = vs[i], u = j / 11, t = fbm3(p[0] * 0.13, p[1] * 0.13, p[2] * 0.13 + k * 3, 51, 2);
      let c = mixC(chest, warm, smooth(0.35, 0.7, t) * 0.8);
      c = mixC(c, dark, 0.75 * Math.max(smooth(0.1, 0, u), smooth(0.8, 1, u), smooth(0.08, 0, v)) + 0.3 * smooth(0.75, 1, v));
      return look(c, 0.3, 1, 0.04);
    }, (i, j) => [j / 11, vs[i]], [0, 0, 1]);
  }
  // the little shield between them
  solid.sheet(4, 5, false, (i, j) => { const s = i / 3, q = j / 2 - 1; return [q * 2.6 * (1 - s * s), -1.4 + 4.4 * s, 5.7 + 1.5 * s - 0.5 * q * q]; }, () => look(dark, 0.25, 1), undefined, [0, 0, 1]);
  // belly: ringed, hairy brown
  solid.body({ track: new Track([[0, -2, -0.6], [0, 10, -0.8], [0, 24, -0.4]], 4), ts: [0, 0.04, 0.12, ...span(0.2, 0.9, 10), 0.97, 1], sides: 12, side: [1, 0, 0], r: (s) => { const e = Math.pow(Math.sin(Math.PI * mix(0.02, 0.985, s)), 0.45), r = 1 + 0.03 * Math.sin(s * 60); return [5 * e * r, 8.9 * e]; }, paint: (s) => look(mulC(mixC(belly, rust, 0.12 + 0.12 * Math.sin(s * 60)), 0.9), 0.55, 0.4) });
  // a fringe of rusty hair where the neck shield meets the wing cases
  const rnd = seeded(5);
  for (let i = 0; i < 40; i++) {
    const a = mix(-1.35, 1.35, i / 39) + (rnd() - 0.5) * 0.06, x = Math.sin(a) * 8.7, z = Math.cos(a) * 5.4;
    solid.sheet(2, 2, false, (r, j) => [x + (j - 0.5) * 0.6 * (1 - r), -2.9 + r * (1.5 + rnd()), z + r * 0.9], () => look(mulC(rust, 0.8 + 0.5 * rnd()), 0.8), undefined, [0, 0, 1]);
  }
  // the neck shield
  solid.body({
    track: new Track([[0, -1.8, 0.2], [0, -7, 0.4], [0, -13.4, -0.4]], 5), ts: [0, 0.015, 0.05, 0.12, 0.22, 0.35, 0.5, 0.65, 0.78, 0.89, 0.96, 0.99, 1], sides: 20, side: [1, 0, 0],
    r: (s, a) => {
      const e = Math.pow(clamp(s / 0.06, 0, 1), 0.45) * Math.pow(clamp((1 - s) / 0.05, 0, 1), 0.45), w = (9.3 - 4.6 * Math.pow(s, 1.9)) * e, up = -Math.cos(a);
      const h = (up > 0 ? 6.4 + 1.3 * Math.sin(s * 2.6) - 2.9 * Math.pow(s, 2.2) - 0.8 * Math.exp(-Math.pow((s - 0.72) / 0.1, 2)) * smooth(0.7, 1, up) : 5.2 - 1.6 * s) * e;
      return [h, w];
    },
    paint: (s, a, p) => look(mixC(mixC(dark, chest, 0.28 + 0.35 * noise3(p[0] * 0.2, p[1] * 0.2, 1, 9)), dark, 0.7 * smooth(0.1, 0, s) + 0.5 * smooth(0.7, 1, s) + 0.3 * smooth(0, 0.6, Math.cos(a))), 0.24, 1),
  });
  // head, a small curved horn, jaws, eyes
  solid.body({ track: new Track([[0, -12, -1.2], [0, -15, -1.7], [0, -18.2, -2.8]], 4), ts: [0, 0.1, 0.3, 0.55, 0.8, 0.94, 1], sides: 10, side: [1, 0, 0], r: (s) => { const e = Math.pow(clamp((1 - s) / 0.2, 0, 1), 0.5); return [2.5 * e * (1 - 0.35 * s), 3.7 * e * (1 - 0.3 * s)]; }, paint: () => look(dark, 0.32, 0.9) });
  solid.body({ track: new Track([[0, -16, -0.6], [0, -18.2, 1.2], [0, -19.4, 4], [0, -18.7, 6.8]], 5), ts: span(0, 1, 7), sides: 7, side: [1, 0, 0], r: (s) => [1.35 * (1 - s * 0.88), 1.2 * (1 - s * 0.88)], paint: (s) => look(mixC(chest, dark, 0.4 + 0.6 * s), 0.25, 1) });
  for (const k of [-1, 1]) {
    solid.egg([k * 3.5, -14.6, -1.2], [0.95, 1.1, 1], look([0.012, 0.008, 0.006], 0.12, 1), 5, 7);
    solid.body({ track: new Track([[k * 1.4, -17.4, -3], [k * 2, -19.4, -3.4], [k * 0.9, -20.6, -3.5]], 3), ts: [0, 0.5, 1], sides: 5, r: (s) => 0.8 * (1 - 0.8 * s), paint: () => look(dark, 0.3, 0.8) });
    // feelers: a bent thread of beads with a three-leafed club
    const f = new Track([[k * 3.2, -16.4, -1.8], [k * 5.2, -17.8, -1], [k * 6.4, -19.6, 0.2], [k * 8, -20.6, 1]], 4);
    solid.body({ track: f, ts: span(0, 1, 14), sides: 4, r: (s) => 0.36 + 0.14 * Math.sin(s * 44), paint: () => look(rust, 0.4, 0.6, 0.3) });
    for (const q of [-1, 0, 1]) solid.egg(add(f.at(1), [k * (1.1 + 0.2 * q), -0.2 + q * 0.66, 0.2 + q * 0.3]), [1.35, 0.36, 0.65], look(lin(0x8a4a1c), 0.5, 0.4, 0.4), 4, 6);
  }
  // six legs: thigh, saw-edged shin, a string of small foot joints and two claws
  const legs: { root: V3; knee: V3; ankle: V3; foot: V3 }[] = [
    { root: [5, -8.5, -3.6], knee: [12, -12.4, -0.6], ankle: [15.2, -19.6, -2.4], foot: [18.8, -25.2, -4] },
    { root: [5.5, 1, -4.4], knee: [13.8, -0.6, -1], ankle: [19.6, 4.2, -3.4], foot: [23, 10.6, -5] },
    { root: [5, 6.5, -4.2], knee: [13.4, 9.6, -1.4], ankle: [17.4, 18, -3.4], foot: [17.6, 26.4, -4.8] },
  ];
  legs.forEach((g, n) => {
    for (const k of [-1, 1]) {
      const w = (p: V3, d = 0): V3 => [k * (p[0] + d), p[1] + (k > 0 ? 0.9 : -0.7) * (d ? 1 : 0), p[2]];
      const root = w(g.root), knee = w(g.knee, k > 0 ? 0.5 : -0.4), ankle = w(g.ankle, k > 0 ? 1.4 : -1), foot = w(g.foot, k > 0 ? 2 : -1.6);
      const L = (s: number): Look => look(mixC(dark, chest, 0.35 + 0.3 * s), 0.28, 0.9);
      solid.body({ track: new Track([root, mixV(root, knee, 0.5), knee], 3), ts: [0, 0.15, 0.5, 0.85, 1], sides: 6, side: [0, 0, 1], r: (s) => { const r = 1.75 * Math.pow(Math.sin(Math.PI * mix(0.16, 0.88, s)), 0.6); return [r, r * 0.65]; }, paint: L });
      solid.body({ track: new Track([knee, mixV(knee, ankle, 0.5), ankle], 3), ts: [0, 0.1, 0.45, 0.85, 1], sides: 6, side: [0, 0, 1], r: (s) => { const r = 0.75 + 0.75 * s; return [r * (s > 0.99 ? 0.6 : 1), r * 0.6]; }, paint: L });
      const d = norm(sub(ankle, knee)), outw = norm(cross([0, 0, 1], d)), q = dot(outw, [k, n === 0 ? -1 : 0.6, 0]) > 0 ? 1 : -1;
      for (const at of n === 0 ? [0.35, 0.65, 0.95] : [0.55, 0.97]) {
        const b = add(mixV(knee, ankle, at), outw, q * 0.6);
        solid.body({ track: new Track([b, add(add(b, outw, q * 0.9), d, 0.4), add(add(b, outw, q * 1.9), d, 1)], 2), ts: [0, 0.5, 1], sides: 4, r: (s) => 0.55 * (1 - s), paint: () => L(0) });
      }
      const bow = add(mixV(ankle, foot, 0.5), outw, q * 0.9), T = new Track([ankle, bow, foot], 4), e = T.dir(1);
      solid.body({ track: T, ts: span(0, 1, 11), sides: 5, r: (s) => 0.42 + 0.17 * Math.sin(s * TAU * 5 - 1.2), paint: () => L(0) });
      for (const c of [-1, 1]) solid.body({ track: new Track([foot, add(add(foot, e, 1), outw, c * 0.8), add(add(foot, e, 1.9), outw, c * 0.7)], 2), ts: [0, 0.5, 1], sides: 3, r: (s) => 0.26 * (1 - s) + 0.03, paint: () => L(0) });
    }
  });
  solid.place = keep;
  // the wing cases' grooves: rows of pin-pricks, very shallow, and fine scratches
  return picture(128, 256, (u, v, o) => {
    const row = u * 9, f = Math.abs(row - Math.floor(row) - 0.5) * 2, groove = smooth(0.72, 1, f), prick = groove * smooth(0.2, 0.9, Math.sin(v * TAU * 34 + Math.floor(row + 0.5) * 1.7));
    const m = wrapNoise(u * 6, v * 12, 6, 12, 3), streak = wrapNoise(u * 40, v * 6, 40, 6, 4);
    const t = 0.86 + 0.22 * m - 0.1 * groove - 0.28 * prick + 0.08 * (streak - 0.5);
    o[0] = t; o[1] = t; o[2] = t;
    o[3] = 0.7 - 0.12 * groove - 0.4 * prick;
  });
}

/** A minnow hooked through the lips, hanging: dark back, silver side with a dusky stripe, clear fins. */
function minnow({ solid, sheer }: Parts): THREE.DataTexture {
  hook(solid, { len: 21, gape: 9.6, wire: 0.95, rise: 12 });
  // (the numbers below put the lips at y = -27; the fish is lifted as a whole to sit in the bend)
  solid.place = new THREE.Matrix4().makeTranslation(-0.7, 6, 0);
  sheer.place = solid.place;
  // from the snout down to the root of the tail; its back is toward +x
  const track = new Track([[5.4, -23.6], [5.6, -29.5], [5.8, -40], [4.8, -52], [2.6, -63], [0.2, -72]].map(([x, y]) => [x, y, 0] as V3)), Z: V3 = [0, 0, 1];
  const curve = (t: number, pts: [number, number][]): number => {
    for (let i = 1; i < pts.length; i++) if (t <= pts[i][0]) return mix(pts[i - 1][1], pts[i][1], smooth(0, 1, (t - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0])) * 0.5 + 0.5 * ((t - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0])));
    return pts[pts.length - 1][1];
  };
  const back = (t: number): number => curve(t, [[0, 0], [0.008, 0.9], [0.03, 1.6], [0.1, 3], [0.2, 4.3], [0.38, 5.2], [0.6, 4.4], [0.82, 2.4], [0.94, 2], [1, 2.2]]);
  const front = (t: number): number => curve(t, [[0, 0], [0.008, 0.8], [0.03, 1.5], [0.1, 3], [0.22, 4.7], [0.4, 5.7], [0.58, 4.8], [0.8, 2.5], [0.94, 1.9], [1, 2.2]]);
  const thick = (t: number): number => curve(t, [[0, 0], [0.008, 0.9], [0.03, 1.5], [0.12, 2.7], [0.25, 3.3], [0.42, 3.4], [0.65, 2.5], [0.85, 1.2], [1, 0.45]]);
  solid.body({
    track, ts: [0, 0.008, 0.018, 0.03, 0.05, 0.075, 0.1, 0.13, 0.16, 0.19, 0.215, 0.23, ...span(0.27, 1, 17)], sides: 20, side: Z,
    r: (t, a) => {
      // the edge of the gill cover stands a little proud
      const gill = 1 + 0.05 * smooth(0.17, 0.212, t) * smooth(0.235, 0.215, t) * smooth(0.85, 0.3, Math.abs(Math.cos(a)));
      return [Math.cos(a) > 0 ? back(t) : front(t), thick(t) * gill];
    },
    paint: (t, a) => {
      const side = smooth(0.62, 0.25, Math.cos(a)) * smooth(-1.02, -0.7, Math.cos(a));
      return look([1, 1, 1], mix(0.5, 0.25, side), 0.9, 0.06, 0.78 * side * smooth(0, 0.1, t));
    },
    uv: (t, a) => [t, a / TAU],
  });
  // the sore place where the wire goes in and comes out
  for (const k of [-1, 1]) solid.egg([5.5 + k * 1.95, -27 + 0.1, 0], [0.45, 0.95, 0.95], look(lin(0x6a1c16), 0.4, 0.9), 4, 7);
  // eyes: silver-gold ring, black middle, set in the head
  const ec = add(track.at(0.105), cross(Z, track.dir(0.105)), 0.7);
  for (const k of [-1, 1]) {
    solid.sheet(6, 15, true, (i, j) => {
      const e = [0, 0.3, 0.52, 0.56, 0.85, 1.25][i], a = (j / 14) * TAU;
      return [ec[0] + 2 * Math.sin(e) * Math.cos(a), ec[1] + 2 * Math.sin(e) * Math.sin(a), k * (1.35 + 1.45 * Math.cos(e))];
    }, (i, _j, p) => (i < 3 ? look([0.004, 0.004, 0.006], 0.08, 1) : look(mixC(lin(0xe8dcae), lin(0x8a7a4a), i === 5 ? 1 : smooth(ec[1] - 1, ec[1] + 2, p[1]) * 0.6), 0.25, 1, 0, 0.6)));
  }
  // a fin: rays fanned out from a line on the body, clear skin between
  const clearFin = lin(0xc8c2a4), rayCol = lin(0x6e664a);
  const fin = (a: V3, b: V3, ta: V3, tb: V3, rays: number, tint: C3, edge: (q: number) => number, bend: V3 = [0, 0, 0]): void => {
    const cols = rays * 2 + 1;
    sheer.sheet(4, cols, false, (i, j) => {
      const q = j / (cols - 1), s = i / 3, from = mixV(a, b, q), to = mixV(from, mixV(ta, tb, q), edge(q) * (j % 2 ? 1 : 0.955) * (0.965 + 0.05 * noise3(j * 0.7, a[1], 0, 3)));
      return add(add(mixV(from, to, s), bend, s * s), Z, (j % 2 ? 0.06 : -0.06));
    }, (i, j) => look(mixC(j % 2 ? rayCol : clearFin, tint, 0.4), 0.35, 0.9, 0.9, 0, (j % 2 ? 0.66 : 0.38) * (1 - 0.3 * (i / 3))));
  };
  const on = (t: number, up: number): V3 => { const p = track.at(t), n = cross(Z, track.dir(t)); return add(p, n, up > 0 ? back(t) * 0.92 : -front(t) * 0.92); };
  const from = (t: number, up: number, along: number, out: number, z = 0): V3 => { const p = on(t, up), d = track.dir(t), n = cross(Z, d); return add(add(add(p, d, along), n, up * out), Z, z); };
  const olive = lin(0x7a7450), gold = lin(0xc88a48);
  fin(on(0.46, 1), on(0.6, 1), from(0.46, 1, 5.5, 7.2), from(0.6, 1, 3.4, 2.6), 8, olive, (q) => 1 - 0.1 * Math.sin(q * Math.PI));
  fin(on(0.64, -1), on(0.77, -1), from(0.64, -1, 5, 5.8), from(0.77, -1, 3.4, 2.2), 8, gold, (q) => 1 - 0.12 * Math.sin(q * Math.PI));
  for (const k of [-1, 1]) {
    // (belly fins, and the breast fins behind the gill covers)
    const v0 = add(on(0.47, -1), Z, k * 1.2), v1 = add(on(0.5, -1), Z, k * 1.6);
    fin(v0, v1, from(0.47, -1, 4.4, 3.8, k * 2.8), from(0.5, -1, 5.4, 0.8, k * 2.6), 6, gold, () => 1);
    const c = track.at(0.235), n = cross(Z, track.dir(0.235)), p0 = add(add(c, n, -2.3), Z, k * 2.9), p1 = add(add(c, n, -3.5), Z, k * 2.3), d = track.dir(0.3);
    fin(p0, p1, add(add(add(p0, d, 8), n, -1.0), Z, k * 2.4), add(add(add(p1, d, 5.4), n, -3.4), Z, k * 2.2), 7, gold, (q) => 1 - 0.1 * q);
  }
  // the forked tail
  const e = track.at(1), d = track.dir(1), n = cross(Z, d), root = (k: number): V3 => add(add(e, d, -0.8), n, k * 2.1);
  for (const k of [-1, 1]) {
    fin(root(k), add(add(e, d, -0.6), n, 0), add(add(e, d, 10.6), n, k * 7.4), add(add(e, d, 5), n, k * 0.35), 9, olive, () => 1, [0, 0, k * 0.8]);
  }
  // the painted side: v is the way round, 0 the back, 0.5 the belly
  const bk = lin(0x3b4230), bk2 = lin(0x6b7350), silver: C3 = [0.8, 0.84, 0.85], stripe = lin(0x4a6470), white: C3 = [0.95, 0.92, 0.86], rosy = lin(0xe0a88a);
  return picture(256, 128, (u, v, o) => {
    const h = Math.abs(v - 0.5) * 2; // 1 the back, 0 the belly
    const m = wrapNoise(u * 18, v * 10, 18, 10, 3), fine = wrapNoise(u * 60, v * 40, 60, 40, 4);
    let c = mixC(mixC(white, silver, smooth(0.1, 0.32, h)), bk2, smooth(0.6, 0.72, h + (m - 0.5) * 0.06));
    c = mixC(c, bk, smooth(0.7, 0.88, h));
    // (a breath of rose and blue in the silver)
    if (h > 0.25 && h < 0.65) {
      const w = wrapNoise(u * 9, v * 14, 9, 14, 8);
      c = mixC(c, w > 0.5 ? [0.72, 0.8, 0.92] : [0.95, 0.8, 0.8], 0.35 * smooth(0.5, 0.75, Math.abs(w - 0.5) * 2 + 0.3) * smooth(0.25, 0.4, h) * smooth(0.65, 0.5, h));
    }
    // the dusky stripe from the eye to the tail, ending in a spot
    const st = Math.exp(-Math.pow((h - 0.56 + 0.05 * Math.sin(u * 3)) / 0.06, 2)) * smooth(0.02, 0.3, u);
    c = mixC(c, stripe, 0.62 * st);
    c = mixC(c, lin(0x20262a), 0.75 * Math.exp(-Math.pow((u - 0.965) / 0.025, 2) - Math.pow((h - 0.5) / 0.16, 2)));
    let height = 0.5;
    if (u > 0.225) {
      // scales in lapping rows, each with a dark back edge
      const rowsN = 15, a = (u - 0.225) * 50, b = v * rowsN * 2, ib = Math.floor(b), fb = b - ib - 0.5, x = a + (ib % 2) * 0.5 + fb * fb * 1.6, fx = x - Math.floor(x);
      const rim = smooth(0.62, 0.86, fx) * smooth(1, 0.94, fx), k = 0.35 + 0.65 * smooth(0.2, 0.75, h);
      const each = wrapNoise(Math.floor(x), ib, 46, rowsN * 2, 6);
      c = mulC(c, (0.86 + 0.3 * each) * (1 - 0.34 * rim * k));
      height = 0.75 - 0.45 * rim;
    } else {
      // the head: smooth, brassy cheek, the gill cover's edge, nostril
      c = mixC(c, rosy, 0.3 * smooth(0.11, 0.17, u) * smooth(0.6, 0.35, h));
      const edge = u - (0.212 - 0.09 * Math.pow(h - 0.42, 2) * 4);
      c = mulC(c, 1 - 0.7 * Math.exp(-Math.pow(edge / 0.006, 2)) * smooth(0.85, 0.7, h));
      c = mulC(c, 1 - 0.35 * Math.exp(-Math.pow((u - 0.15 + 0.1 * Math.pow(h - 0.4, 2)) / 0.004, 2)) * smooth(0.6, 0.45, h));
      c = mulC(c, 1 - 0.7 * smooth(0.012, 0.006, Math.hypot(u - 0.045, (h - 0.72) * 0.12)));
      // the mouth, a slanting slit
      c = mulC(c, 1 - 0.85 * Math.exp(-Math.pow((h - 0.47 + u * 2.2) / 0.045, 2)) * smooth(0.075, 0.055, u));
    }
    const t = 0.94 + 0.12 * fine;
    o[0] = c[0] * t; o[1] = c[1] * t; o[2] = c[2] * t; o[3] = height;
  });
}

// ---------------------------------------------------------------------------

/** How strongly the picture's height shows. */
const BAITS: Record<BaitModelId, { make: (p: Parts) => THREE.DataTexture; bump: number }> = {
  worm: { make: worm, bump: 1.2 },
  bread: { make: bread, bump: 2.6 },
  shrimp: { make: shrimp, bump: 0.35 },
  fruit: { make: fruit, bump: 0.3 },
  crab: { make: crab, bump: 0.7 },
  beetle: { make: beetle, bump: 0.6 },
  minnow: { make: minnow, bump: 0.5 },
};
interface Made { geo: THREE.BufferGeometry; mat: THREE.Material; order: number }
const made = new Map<BaitModelId, Made[]>();

/** A bait on its hook, life size in metres: the hook's eye at the origin, the bait below it (-y), its best side to +z. */
export function createBait(id: BaitModelId): THREE.Group {
  let parts = made.get(id);
  if (!parts) {
    const p: Parts = { solid: new Pile(), sheer: new Pile() }, spec = BAITS[id], map = spec.make(p);
    parts = [{ geo: p.solid.build(), mat: skin(map, false, spec.bump), order: 0 }];
    if (!p.sheer.empty) parts.push({ geo: p.sheer.build(), mat: skin(map, true, spec.bump), order: 1 });
    made.set(id, parts);
  }
  const group = new THREE.Group();
  group.name = `bait:${id}`;
  for (const q of parts) {
    const mesh = new THREE.Mesh(q.geo, q.mat);
    mesh.name = q.order ? 'bait-sheer' : 'bait-solid';
    mesh.renderOrder = q.order;
    group.add(mesh);
  }
  return group;
}
