/**
 * Plants, rocks and the odds and ends of a beach, made in code.
 *
 * Leaves are pictures with holes (`leaves.ts`) on cards bent round each crown, their normals pointing out from the
 * middle of the crown so it lights softly, like a real one, from a sunlit top to a dark underside. Trunks, roots and
 * driftwood are tubes wrapped in bark from the same picture, and everything here goes into one `Mesher`, so a whole
 * shore is one mesh and one drawing call. Every builder takes a `detail` (2 near, 1 a few hundred metres off, 0 in the
 * haze) and spends triangles only where they can be seen.
 *
 * The boulder and the "leaves sway in the breeze" trick are from the sailboat game (Sandcastle Cays,
 * `src/render/scenery.ts`); the rest is new for the fishing game, after photographs of tropical rivers and beaches.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { mergeGeometries } from './sky';
import { Noise2D } from './noise';
import { BARK, CLUMPS, FROND, GRASS, PALM_BARK, PLAIN, VINE, uvIn, type Rect } from './leaves';

/** The sailboat game's rock colours. */
const PALETTE = {
  rock: 0xc2b7a0,
  rockDark: 0x857a69,
};

const color = new THREE.Color();
export function rgb(hex: number): [number, number, number] {
  color.setHex(hex);
  return [color.r, color.g, color.b];
}

/** A rounded boulder: a sphere pushed in and out by noise. */
export function boulder(rand: () => number, size: number, detail = 3): THREE.BufferGeometry {
  const ico = new THREE.IcosahedronGeometry(1, detail);
  ico.deleteAttribute('normal');
  ico.deleteAttribute('uv');
  const g = mergeVertices(ico);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const n = new Noise2D(Math.floor(rand() * 1e6));
  const cols = new Float32Array(pos.count * 3);
  const light = rgb(PALETTE.rock);
  const dark = rgb(PALETTE.rockDark);
  const sx = 0.8 + rand() * 0.5;
  const sz = 0.8 + rand() * 0.5;
  for (let v = 0; v < pos.count; v++) {
    const x = pos.getX(v);
    const y = pos.getY(v);
    const z = pos.getZ(v);
    // Weathered limestone: lumpy, with sharper ridges and pitted hollows.
    const ridge = 1 - Math.abs(n.noise(x * 2.6 - y, z * 2.6 + y * 1.3));
    const r = 1 + 0.16 * n.noise(x * 1.7 + y, z * 1.7 - y) + 0.08 * ridge * ridge + 0.05 * n.noise(x * 6.1, y * 6.1 + z);
    pos.setXYZ(v, x * r * size * sx, y * r * size * 0.62, z * r * size * sz);
    let t = 0.55 + 0.45 * n.noise(x * 3 + 10, z * 3 + y * 2);
    // Pits and lichen speckles.
    const pit = n.noise(x * 9 + 3, z * 9 - y * 7);
    if (pit > 0.45) t *= 0.62;
    // Paler on top where the sun bleaches it, darker low down where spray and algae reach.
    t *= 0.78 + 0.32 * Math.min(1, Math.max(0, y * 0.5 + 0.6));
    const warm = 0.03 * n.noise(x * 1.3 + 7, z * 1.3);
    for (let c = 0; c < 3; c++) cols[v * 3 + c] = Math.max(0, dark[c] + (light[c] - dark[c]) * t + (c === 0 ? warm : c === 2 ? -warm : 0));
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.computeVertexNormals();
  return g;
}


/** Vertex shader patch that makes leaves sway in the breeze. */
export function swayMaterial(time: { value: number }): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute float sway;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float ph = position.x * 0.35 + position.z * 0.27;
transformed.x += sway * (sin(uTime * 1.3 + ph) * 0.06 + sin(uTime * 2.9 + ph * 2.0) * 0.025);
transformed.z += sway * cos(uTime * 1.1 + ph) * 0.05;
transformed.y += sway * sin(uTime * 2.1 + ph) * 0.02;`,
      );
  };
  return mat;
}

export function paint(g: THREE.BufferGeometry, fn: (x: number, y: number, z: number) => [number, number, number]): THREE.BufferGeometry {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const c = new Float32Array(pos.count * 3);
  for (let v = 0; v < pos.count; v++) {
    const [r, gg, b] = fn(pos.getX(v), pos.getY(v), pos.getZ(v));
    c[v * 3] = r;
    c[v * 3 + 1] = gg;
    c[v * 3 + 2] = b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

export function mergeWithSway(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  for (const p of parts) {
    if (p.getAttribute('uv')) p.deleteAttribute('uv');
  }
  const merged = mergeGeometries(parts);
  const sway = new Float32Array(merged.getAttribute('position').count);
  let o = 0;
  for (const p of parts) {
    const s = p.getAttribute('sway') as THREE.BufferAttribute;
    for (let v = 0; v < s.count; v++) sway[o + v] = s.getX(v);
    o += s.count;
  }
  merged.setAttribute('sway', new THREE.BufferAttribute(sway, 1));
  return merged;
}


// ---------------------------------------------------------------------------
// Building many plants into one mesh
// ---------------------------------------------------------------------------

export type C3 = [number, number, number];
type V3 = [number, number, number];
const norm = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** Positions, normals, picture coordinates, colours and sway, gathered for one mesh. */
export class Mesher {
  readonly p: number[] = [];
  readonly n: number[] = [];
  readonly t: number[] = [];
  readonly c: number[] = [];
  readonly s: number[] = [];
  readonly l: number[] = [];
  readonly i: number[] = [];
  /** The lobe the next vertices belong to (its middle and radius), so the shader can light them as one round mass. */
  lobe: [number, number, number, number] = [0, 0, 0, 0];
  get count(): number {
    return this.p.length / 3;
  }
  vert(p: V3, n: V3, uv: [number, number], c: C3, sway = 0): number {
    this.p.push(p[0], p[1], p[2]);
    this.n.push(n[0], n[1], n[2]);
    this.t.push(uv[0], uv[1]);
    this.c.push(c[0], c[1], c[2]);
    this.s.push(sway);
    this.l.push(this.lobe[0], this.lobe[1], this.lobe[2], this.lobe[3]);
    return this.count - 1;
  }
  quad(a: number, b: number, c: number, d: number): void {
    this.i.push(a, b, c, a, c, d);
  }
  /** A ready geometry with positions, normals and colours (a rock), coloured only by its vertex colours. */
  add(g: THREE.BufferGeometry, sway = 0): void {
    const pos = g.getAttribute('position'), nrm = g.getAttribute('normal'), col = g.getAttribute('color');
    const o = this.count, uv = uvIn(PLAIN, 0.5, 0.5);
    for (let v = 0; v < pos.count; v++) {
      this.vert([pos.getX(v), pos.getY(v), pos.getZ(v)], [nrm.getX(v), nrm.getY(v), nrm.getZ(v)], [uv[0] + (v % 7) * 0.05, uv[1]], col ? [col.getX(v), col.getY(v), col.getZ(v)] : [1, 1, 1], sway);
    }
    if (g.index) for (let k = 0; k < g.index.count; k++) this.i.push(o + g.index.getX(k));
    else for (let k = 0; k < pos.count; k++) this.i.push(o + k);
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('sway', new THREE.Float32BufferAttribute(this.s, 1));
    g.setAttribute('lobe', new THREE.Float32BufferAttribute(this.l, 4));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

// ---------------------------------------------------------------------------
// Crowns, trunks, fronds
// ---------------------------------------------------------------------------

/** One rounded mass of leaves: its middle and its three radii. A crown is a few of them. */
export interface Lobe {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
}
export interface CrownLook {
  /** Which clump of the picture (`CLUMP` in leaves.ts). */
  clump: number;
  tint: C3;
  /** Cards on each lobe, and how many squares each card is bent from (1 = a plain quad). */
  cards: number;
  seg: number;
  /** How far the outermost leaves move in the wind. */
  sway: number;
  /** Card size (1 = as wide as the lobe). */
  size?: number;
}

/**
 * Each lobe is a few big leafy cards crossing near its middle, each facing a different way and curved back at its
 * edges like a dome, so from any side their ragged outlines add up to one full mass of leaves. They are shaded dark
 * toward the underside and the middle of the lobe, as a crown shades itself.
 */
export function crown(m: Mesher, rnd: () => number, lobes: Lobe[], look: CrownLook): void {
  const rect = CLUMPS[look.clump];
  for (const L of lobes) {
    const turn = rnd() * 6.28;
    m.lobe = [L.x, L.y, L.z, (L.rx + L.ry + L.rz) / 3];
    for (let k = 0; k < look.cards; k++) {
      const yy = 1 - (1.55 * (k + 0.5)) / look.cards;
      const ring = Math.sqrt(Math.max(0, 1 - yy * yy)), th = k * GOLDEN + turn + rnd() * 0.5;
      const d = norm([Math.cos(th) * ring + (rnd() - 0.5) * 0.25, yy + (rnd() - 0.5) * 0.2, Math.sin(th) * ring + (rnd() - 0.5) * 0.25]);
      card(m, rnd, L, d, 0.2 + rnd() * 0.3, (look.size ?? 1) * (0.9 + rnd() * 0.25), rect, look);
    }
  }
  m.lobe = [0, 0, 0, 0];
}

function card(m: Mesher, rnd: () => number, L: Lobe, d: V3, shell: number, size: number, rect: Rect, look: CrownLook): void {
  const P: V3 = [L.x + d[0] * L.rx * shell, L.y + d[1] * L.ry * shell, L.z + d[2] * L.rz * shell];
  const nE = norm([d[0] / L.rx, d[1] / L.ry, d[2] / L.rz]);
  let t1 = Math.abs(nE[1]) > 0.97 ? ([1, 0, 0] as V3) : norm(cross([0, 1, 0], nE));
  let t2 = cross(nE, t1);
  const a = (rnd() - 0.5) * 1.1, ca = Math.cos(a), sa = Math.sin(a);
  [t1, t2] = [
    [t1[0] * ca + t2[0] * sa, t1[1] * ca + t2[1] * sa, t1[2] * ca + t2[2] * sa],
    [t2[0] * ca - t1[0] * sa, t2[1] * ca - t1[1] * sa, t2[2] * ca - t1[2] * sa],
  ];
  // (as wide as the lobe each way it lies: a card standing up on a flat lobe is wider than it is tall)
  const rh = (L.rx + L.rz) / 2, rm = (L.rx + L.ry + L.rz) / 3;
  const h1 = 1.05 * size * (Math.abs(t1[1]) * L.ry + (1 - Math.abs(t1[1])) * rh);
  const h2 = 1.05 * size * (Math.abs(t2[1]) * L.ry + (1 - Math.abs(t2[1])) * rh);
  const bend = 0.3 * rm;
  const flip = rnd() < 0.5, seg = look.seg, base = m.count;
  // (the light and shade of the lobe are worked out for each pixel by the shader, from where it lies in the lobe, so
  // overlapping cards shade as one mass; the colour only varies a little card to card)
  const jit = 0.94 + rnd() * 0.12;
  const tint: C3 = [look.tint[0] * jit * (0.97 + rnd() * 0.06), look.tint[1] * jit, look.tint[2] * jit * (0.95 + rnd() * 0.1)];
  for (let j = 0; j <= seg; j++) {
    for (let i = 0; i <= seg; i++) {
      const fu = i / seg, fv = j / seg, su = fu * 2 - 1, sv = fv * 2 - 1, back = -bend * (su * su + sv * sv) * 0.5;
      const q: V3 = [P[0] + t1[0] * su * h1 + t2[0] * sv * h2 + nE[0] * back, P[1] + t1[1] * su * h1 + t2[1] * sv * h2 + nE[1] * back, P[2] + t1[2] * su * h1 + t2[2] * sv * h2 + nE[2] * back];
      const rel: V3 = [(q[0] - L.x) / L.rx, (q[1] - L.y) / L.ry, (q[2] - L.z) / L.rz];
      const len = Math.hypot(rel[0], rel[1], rel[2]) || 1;
      m.vert(q, norm(rel), uvIn(rect, flip ? 1 - fu : fu, fv), tint, look.sway * smooth(-0.5, 1, rel[1] / len) * Math.min(1, len));
    }
  }
  for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) {
    const a0 = base + j * (seg + 1) + i;
    m.quad(a0, a0 + 1, a0 + seg + 2, a0 + seg + 1);
  }
}

/**
 * A tube along `pts` (a trunk, a limb, a root, a log), `radius(t)` thick at each point (t 0..1 along it), wrapped in
 * `rect` of the picture: its length runs along u, `uLen` metres to the whole strip.
 */
export function tube(m: Mesher, pts: V3[], radius: (t: number) => number, sides: number, rect: Rect, tint: C3, uLen: number, sway: (t: number) => number = () => 0, dark = 1): void {
  const cum = [0];
  for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1], pts[k][2] - pts[k - 1][2]));
  const total = cum[cum.length - 1] || 1, base = m.count;
  // (each starts somewhere different along the strip, so neighbours do not match)
  const off = Math.abs(pts[0][0] * 0.37 + pts[0][2] * 0.11) % Math.max(1e-3, 1 - total / uLen);
  for (let k = 0; k < pts.length; k++) {
    const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
    const T = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const N = norm(cross(T, Math.abs(T[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const B = cross(T, N);
    const t = cum[k] / total, r = radius(t), u = Math.min(1, off + cum[k] / uLen);
    // (darker near the ground, where it is damp and in shade)
    const k2 = dark * (0.55 + 0.45 * smooth(0, 2.5, pts[k][1] - pts[0][1] + 0.3));
    for (let s = 0; s <= sides; s++) {
      const ang = (s / sides) * Math.PI * 2, c = Math.cos(ang), sn = Math.sin(ang);
      const dir: V3 = [N[0] * c + B[0] * sn, N[1] * c + B[1] * sn, N[2] * c + B[2] * sn];
      m.vert([pts[k][0] + dir[0] * r, pts[k][1] + dir[1] * r, pts[k][2] + dir[2] * r], dir, uvIn(rect, u, s / sides), [tint[0] * k2, tint[1] * k2, tint[2] * k2], sway(t));
    }
  }
  for (let k = 0; k < pts.length - 1; k++) for (let s = 0; s < sides; s++) {
    const a0 = base + k * (sides + 1) + s;
    m.quad(a0, a0 + sides + 1, a0 + sides + 2, a0 + 1);
  }
}

/** Points along a gentle curve from `a` to `b` that leaves `a` going straight up and bows `bow` metres sideways. */
export function bent(a: V3, b: V3, n: number, bow: V3 = [0, 0, 0], rise = 0): V3[] {
  const out: V3[] = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n, s = Math.sin(Math.PI * t), e = 1 - (1 - t) * (1 - t);
    out.push([a[0] + (b[0] - a[0]) * e + bow[0] * s, a[1] + (b[1] - a[1]) * (t + rise * s) + bow[1] * s, a[2] + (b[2] - a[2]) * e + bow[2] * s]);
  }
  return out;
}

/** A lump (a coconut, a shell, a stone): a squashed ball, `w` round and `h` up, coloured `col`, roughened by `rough`. */
export function lump(m: Mesher, at: V3, r: V3, yaw: number, col: C3, w: number, h: number, rough = 0, seed = 0): void {
  const base = m.count, cy = Math.cos(yaw), sy = Math.sin(yaw);
  for (let j = 0; j <= h; j++) {
    const el = (j / h - 0.5) * Math.PI;
    for (let i = 0; i <= w; i++) {
      const az = (i / w) * Math.PI * 2;
      const ux = Math.cos(el) * Math.cos(az), uy = Math.sin(el), uz = Math.cos(el) * Math.sin(az);
      const bump = 1 + rough * (Math.sin(az * 3 + seed) * Math.sin(el * 4 + seed * 2) * 0.6 + Math.sin(az * 7 - seed) * 0.4);
      const x = ux * r[0] * bump, y = uy * r[1] * bump, z = uz * r[2] * bump;
      const n = norm([(ux / r[0]) * cy - (uz / r[2]) * sy, uy / r[1], (ux / r[0]) * sy + (uz / r[2]) * cy]);
      const k = 0.7 + 0.3 * (uy * 0.5 + 0.5);
      m.vert([at[0] + x * cy - z * sy, at[1] + y, at[2] + x * sy + z * cy], n, uvIn(PLAIN, i / w, j / h), [col[0] * k, col[1] * k, col[2] * k]);
    }
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const a0 = base + j * (w + 1) + i;
    m.quad(a0, a0 + w + 1, a0 + w + 2, a0 + 1);
  }
}

// ---------------------------------------------------------------------------
// Palms
// ---------------------------------------------------------------------------

export interface PalmLook {
  /** Height of the top of the trunk (m), how far it leans over (share of the height) and which way. */
  height: number;
  lean: number;
  yaw: number;
  detail: number;
  /** Frond length (m). */
  frond?: number;
}

/**
 * A coconut palm: a slender ringed trunk, swollen at the foot, curving up from (x, y, z) and leaning toward `yaw`;
 * a crown of long arching fronds (young ones standing up, old ones hanging, now and then a dead brown one down
 * against the trunk) and a bunch of nuts under them.
 */
export function palmTree(m: Mesher, rnd: () => number, x: number, y: number, z: number, o: PalmLook): void {
  const H = o.height, dx = Math.cos(o.yaw), dz = Math.sin(o.yaw);
  const segs = o.detail >= 2 ? 10 : o.detail === 1 ? 4 : 3;
  const sides = o.detail >= 2 ? 8 : o.detail === 1 ? 5 : 4;
  const wob = rnd() * 6.28;
  const pts: V3[] = [];
  for (let k = 0; k <= segs; k++) {
    const t = k / segs, out = o.lean * H * (t * 0.6 + 0.4 * t * t) * (1 - 0.25 * t), side = 0.05 * H * Math.sin(t * 3 + wob) * t;
    pts.push([x + dx * out - dz * side, y + H * t * (1 - 0.06 * o.lean), z + dz * out + dx * side]);
  }
  const top = pts[pts.length - 1];
  const r0 = 0.15 + 0.03 * rnd();
  tube(m, pts, (t) => r0 * (1 + 0.65 * Math.exp(-t * 16)) * (1 - 0.3 * t), sides, PALM_BARK, [1, 1, 1], H * (0.9 + rnd() * 0.2), (t) => Math.max(0, t - 0.55) * 0.5);
  // the green crown shaft and the bunch of nuts under the fronds
  if (o.detail >= 1) {
    tube(m, [[top[0], top[1] - 0.5, top[2]], [top[0], top[1] + 0.05, top[2]], [top[0], top[1] + 0.35, top[2]]], (t) => r0 * (1.15 + 0.25 * Math.sin(t * 3)), sides, PALM_BARK, [0.6, 0.7, 0.45], 3, () => 0.3);
    const nuts = o.detail >= 2 ? 4 + Math.floor(rnd() * 5) : 0;
    for (let c = 0; c < nuts; c++) {
      const a = (c / nuts) * 6.28 + rnd(), r = 0.2 + rnd() * 0.08, ripe = rnd();
      const col: C3 = ripe < 0.5 ? [0.16, 0.2, 0.04] : ripe < 0.8 ? [0.26, 0.22, 0.05] : [0.17, 0.09, 0.035];
      lump(m, [top[0] + Math.cos(a) * r, top[1] - 0.1 - rnd() * 0.28, top[2] + Math.sin(a) * r], [0.12, 0.14, 0.12], a, col, 5, 3, 0.05, c);
    }
  }
  const nf = o.detail >= 2 ? 17 + Math.floor(rnd() * 5) : o.detail === 1 ? 11 : 7;
  const fl = o.frond ?? H * 0.42 + 0.8;
  const spin = rnd() * 6.28;
  for (let f = 0; f < nf; f++) {
    const k = f / (nf - 1);
    const az = spin + f * GOLDEN * 2 + (rnd() - 0.5) * 0.3;
    const elev = 1.05 - 1.35 * k + (rnd() - 0.5) * 0.3;
    const len = fl * (0.72 + 0.28 * Math.min(1, k * 1.6)) * (0.9 + rnd() * 0.2);
    const old = k > 0.75 && rnd() < 0.45;
    const tint: C3 = old ? [1.45, 1.2, 0.62] : [0.9 + rnd() * 0.2, 1, 0.85 + rnd() * 0.2];
    frond(m, top, az, elev, 0.25 + 0.7 * k + rnd() * 0.15, len, o.detail >= 2 ? 5 : o.detail === 1 ? 3 : 2, tint, rnd);
  }
  // dead fronds hanging down against the trunk
  if (o.detail >= 1) {
    const dead = rnd() < 0.7 ? 1 + Math.floor(rnd() * 2) : 0;
    for (let f = 0; f < dead; f++) frond(m, [top[0], top[1] - 0.15, top[2]], rnd() * 6.28, -1.25 + rnd() * 0.25, 0.05, fl * 0.75, o.detail >= 2 ? 4 : 2, [2.6, 1.55, 0.7], rnd);
  }
}

/**
 * One frond: its midrib leaves the crown at `elev` (radians above level) toward `az`, arches and sags by `droop`;
 * the leaflets hang down from it on both sides (an upside-down V), as on a coconut palm.
 */
function frond(m: Mesher, top: V3, az: number, elev: number, droop: number, len: number, segs: number, tint: C3, rnd: () => number): void {
  const dh: V3 = [Math.cos(az), 0, Math.sin(az)], side: V3 = [-Math.sin(az), 0, Math.cos(az)];
  const W = len * 0.33, hang = W * (0.22 + rnd() * 0.12), twist = (rnd() - 0.5) * 0.6, base = m.count;
  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    const h = len * t * Math.cos(elev), v = len * t * Math.sin(elev) - droop * len * t * t;
    const P: V3 = [top[0] + dh[0] * h, top[1] + v, top[2] + dh[2] * h];
    const tw = twist * t, ct = Math.cos(tw), st = Math.sin(tw);
    const sd: V3 = [side[0] * ct, st, side[2] * ct];
    const drop = hang * (0.6 + 0.6 * t);
    const T = norm([dh[0] * Math.cos(elev), Math.sin(elev) - 2 * droop * t, dh[2] * Math.cos(elev)]);
    let up = norm(cross(sd, T));
    if (up[1] < 0) up = [-up[0], -up[1], -up[2]];
    const out = norm([P[0] - top[0] + up[0], P[1] - top[1] + 0.6 + up[1], P[2] - top[2] + up[2]]);
    const n = norm([up[0] + out[0], up[1] + out[1], up[2] + out[2]]);
    const k = 0.7 + 0.3 * t;
    const c: C3 = [tint[0] * k, tint[1] * k, tint[2] * k];
    const sw = 0.3 + 1.2 * t;
    for (const e of [-1, 0, 1]) {
      const w = (e * W) / 2, dd = e === 0 ? 0 : drop;
      m.vert([P[0] + sd[0] * w, P[1] + sd[1] * w - dd, P[2] + sd[2] * w], n, uvIn(FROND, t, (e + 1) / 2), c, sw);
    }
  }
  for (let s = 0; s < segs; s++) {
    const a0 = base + s * 3;
    m.quad(a0, a0 + 3, a0 + 4, a0 + 1);
    m.quad(a0 + 1, a0 + 4, a0 + 5, a0 + 2);
  }
}

// ---------------------------------------------------------------------------
// Beach plants and things on the sand
// ---------------------------------------------------------------------------

/** A sea-grape bush: a dense rounded shrub of big round leaves on a few twisted reddish stems. */
export function seaGrape(m: Mesher, rnd: () => number, x: number, y: number, z: number, size: number, detail = 2): void {
  const lobes: Lobe[] = [];
  const n = 3 + Math.floor(rnd() * 3);
  for (let k = 0; k < n; k++) {
    const a = rnd() * 6.28, d = k === 0 ? 0 : size * (0.35 + rnd() * 0.35);
    const rx = size * (0.42 + rnd() * 0.22);
    lobes.push({ x: x + Math.cos(a) * d, y: y + rx * 0.62 + size * rnd() * 0.3, z: z + Math.sin(a) * d, rx, ry: rx * 0.72, rz: rx * (0.85 + rnd() * 0.3) });
  }
  if (detail >= 2) {
    for (const L of lobes.slice(0, 3)) tube(m, bent([L.x + (x - L.x) * 0.5, y - 0.05, L.z + (z - L.z) * 0.5], [L.x, L.y, L.z], 3, [(rnd() - 0.5) * 0.3, 0, (rnd() - 0.5) * 0.3]), (t) => 0.045 * (1 - 0.5 * t), 4, BARK, [0.9, 0.62, 0.5], 4);
  }
  const g = rnd();
  crown(m, rnd, lobes, { clump: 3, tint: [0.9 + g * 0.25, 1, 0.75 + g * 0.2], cards: detail >= 2 ? 7 : 4, seg: detail >= 2 ? 2 : 1, sway: 0.12 });
}

/** A tuft of dune grass: three crossed cards of blades, bent outward at the top. */
export function grassTuft(m: Mesher, rnd: () => number, x: number, y: number, z: number, size: number): void {
  const a0 = rnd() * 3, dry = rnd();
  const tint: C3 = dry < 0.3 ? [1.25, 1.1, 0.9] : [0.95 + rnd() * 0.2, 1, 0.9];
  for (let c = 0; c < 3; c++) {
    const a = a0 + (c * Math.PI) / 3, ca = Math.cos(a), sa = Math.sin(a);
    const w = size * (1 + rnd() * 0.4), h = size * (0.55 + rnd() * 0.3), base = m.count;
    for (let j = 0; j <= 2; j++) {
      const t = j / 2, flare = 1 + 0.35 * t * t;
      for (let i = 0; i <= 1; i++) {
        const s = (i - 0.5) * w * flare;
        const n = norm([-sa * 0.35 + s * ca * 0.3, 1, ca * 0.35 + s * sa * 0.3]);
        const k = 0.6 + 0.4 * t;
        m.vert([x + ca * s, y - 0.04 + h * t, z + sa * s], n, uvIn(GRASS, i, t), [tint[0] * k, tint[1] * k, tint[2] * k], t * t * 0.7);
      }
    }
    for (let j = 0; j < 2; j++) m.quad(base + j * 2, base + j * 2 + 1, base + j * 2 + 3, base + j * 2 + 2);
  }
}

/** A piece of driftwood bleached silver, lying half sunk in the sand, a stub or two of branch on it. */
export function driftwood(m: Mesher, rnd: () => number, x: number, z: number, len: number, ground: (x: number, z: number) => number): void {
  const a = rnd() * 6.28, ca = Math.cos(a), sa = Math.sin(a), r = 0.07 + rnd() * 0.08, bow = (rnd() - 0.5) * len * 0.25;
  const pts: V3[] = [];
  for (let k = 0; k <= 6; k++) {
    const t = k / 6 - 0.5, px = x + ca * t * len - sa * bow * (1 - 4 * t * t), pz = z + sa * t * len + ca * bow * (1 - 4 * t * t);
    pts.push([px, ground(px, pz) + r * 0.35, pz]);
  }
  const bleach: C3 = [1.45, 1.38, 1.25];
  tube(m, pts, (t) => r * (1.15 - 0.4 * t) * (1 + 0.15 * Math.sin(t * 17)), 6, BARK, bleach, len * 1.5);
  for (let b = 0; b < 2; b++) {
    const p = pts[2 + b * 2], ba = a + (rnd() < 0.5 ? 1 : -1) * (0.6 + rnd() * 0.6), l = 0.3 + rnd() * 0.5;
    tube(m, [p, [p[0] + Math.cos(ba) * l, p[1] + 0.1 + rnd() * 0.25, p[2] + Math.sin(ba) * l]], (t) => r * 0.5 * (1 - 0.6 * t), 5, BARK, bleach, 2);
  }
}

/** A coconut fallen on the sand: brown, green or dark with age, sunk a little. */
export function fallenNut(m: Mesher, rnd: () => number, x: number, y: number, z: number): void {
  const age = rnd();
  const col: C3 = age < 0.25 ? [0.2, 0.22, 0.05] : age < 0.75 ? [0.22, 0.13, 0.06] : [0.1, 0.075, 0.05];
  lump(m, [x, y + 0.07, z], [0.13, 0.1, 0.11], rnd() * 6.28, col, 6, 4, 0.06, rnd() * 9);
}

/** Shells and pebbles strewn at the tide line. */
export function shell(m: Mesher, rnd: () => number, x: number, y: number, z: number): void {
  const pebble = rnd() < 0.45, s = pebble ? 0.03 + rnd() * 0.06 : 0.025 + rnd() * 0.035;
  const col: C3 = pebble ? (rnd() < 0.5 ? [0.32, 0.3, 0.27] : [0.5, 0.46, 0.4]) : rnd() < 0.5 ? [0.95, 0.88, 0.78] : [0.9, 0.7, 0.6];
  lump(m, [x, y + s * 0.15, z], [s * 1.3, s * (pebble ? 0.55 : 0.4), s], rnd() * 6.28, col, 4, 3, pebble ? 0.12 : 0.18, rnd() * 9);
}

/**
 * A mangrove: a low dark crown of small glossy leaves on a cage of arching prop roots. Its foot is at (x, y, z); the
 * roots reach about half a metre below that, so it can stand in the shallows.
 */
export function mangrove(m: Mesher, rnd: () => number, x: number, y: number, z: number, size: number): void {
  const crownY = size * 0.55;
  const roots = 9 + Math.floor(rnd() * 5);
  for (let r = 0; r < roots; r++) {
    const ang = (r / roots) * Math.PI * 2 + rnd() * 0.5, reach = size * (0.35 + rnd() * 0.4), from = crownY * (0.45 + rnd() * 0.5);
    const pts: V3[] = [];
    for (let s = 0; s <= 5; s++) {
      const t = s / 5, out = Math.sin(t * Math.PI * 0.5) * reach, h = from - (1 - Math.cos(t * Math.PI * 0.5)) * (from + 0.55);
      pts.push([x + Math.cos(ang) * out, y + h, z + Math.sin(ang) * out]);
    }
    tube(m, pts, () => size * 0.02 + 0.02, 4, BARK, [0.75, 0.6, 0.5], 4, undefined, 0.8);
  }
  tube(m, bent([x, y, z], [x, y + crownY * 1.2, z], 3, [0.2, 0, 0.1]), (t) => (size * 0.05 + 0.04) * (1 - 0.4 * t), 6, BARK, [0.75, 0.62, 0.52], 3);
  const lobes: Lobe[] = [];
  const n = 4 + Math.floor(rnd() * 3);
  for (let k = 0; k < n; k++) {
    const a = rnd() * 6.28, d = rnd() * size * 0.5, rx = size * (0.32 + rnd() * 0.2);
    lobes.push({ x: x + Math.cos(a) * d, y: y + crownY + size * (0.15 + rnd() * 0.3), z: z + Math.sin(a) * d, rx, ry: rx * 0.62, rz: rx });
  }
  crown(m, rnd, lobes, { clump: 0, tint: [0.75, 0.85, 0.7], cards: 6, seg: 2, sway: 0.1 });
}

// ---------------------------------------------------------------------------
// Jungle trees
// ---------------------------------------------------------------------------

/** The kinds of tree on a jungle shore. */
export type TreeKind = 'broad' | 'big' | 'fine' | 'bush' | 'emergent';
export interface TreeLook {
  kind: TreeKind;
  /** Height of the middle of the crown, its radius, and how far (x, z) the crown is pushed out from over the foot. */
  height: number;
  radius: number;
  lean: [number, number];
  detail: number;
  tint: C3;
  /** Draw the trunk (it is hidden behind other trees in the back rows). */
  trunk: boolean;
  /** Buttress roots at its foot. */
  buttress?: boolean;
  /** Cards on each lobe, for trees seen close (more than 8 are bent as well). */
  cards?: number;
}

/**
 * One jungle tree standing at (x, y, z): a trunk forking into limbs, and a crown of several lobes shaped for its kind:
 * a dome (broad, big), a flat open umbrella (fine, emergent), or a low mound spilling out over the water (bush).
 */
export function jungleTree(m: Mesher, rnd: () => number, x: number, y: number, z: number, o: TreeLook): void {
  const R = o.radius, H = o.height, d = o.detail;
  const cx = x + o.lean[0], cz = z + o.lean[1];
  const tall = o.kind === 'emergent', open = o.kind === 'fine' || tall;
  const lobes: Lobe[] = [];
  const n = (tall ? 6 : 3) + Math.floor(rnd() * (d >= 1 && o.kind !== 'bush' ? 2.5 : 1.6));
  for (let k = 0; k < n; k++) {
    // a main mass with smaller ones round it and a little lower, overlapping into one crown
    const a = rnd() * 6.28, dist = k === 0 ? 0 : R * (open ? 0.5 + rnd() * 0.35 : 0.3 + rnd() * 0.3);
    const r = R * (k === 0 ? 0.7 : 0.45 + rnd() * 0.2) * (open ? 0.85 : 1);
    // (a bush's outer lobes slump down to the water, as the growth along a river bank hangs into it)
    const ly = o.kind === 'bush' && k > 0 ? Math.max(y + 0.3, H - R * (0.3 + rnd() * 0.5)) : H + (k === 0 ? R * 0.1 : -(0.1 + rnd() * 0.35) * R * (open ? 0.5 : 1));
    lobes.push({ x: cx + Math.cos(a) * dist, y: ly, z: cz + Math.sin(a) * dist, rx: r, ry: r * (open ? 0.55 : 0.75 + rnd() * 0.15), rz: r });
  }
  if (o.trunk) {
    const bark: C3 = open ? [1.25, 1.22, 1.15] : [0.9, 0.85, 0.78];
    const top: V3 = [cx, H - R * (open ? 0.3 : 0.45), cz];
    const rt = Math.max(0.12, R * (tall ? 0.08 : 0.06));
    tube(m, bent([x, y - 0.3, z], top, d >= 2 ? 4 : 2, [(rnd() - 0.5) * R * 0.2, 0, (rnd() - 0.5) * R * 0.2]), (t) => rt * (1 + 0.5 * Math.exp(-t * 8)) * (1 - 0.35 * t), d >= 2 ? 5 : 4, BARK, bark, 16);
    // limbs up into the lobes
    if (d >= 2) {
      for (const L of lobes.slice(1, 3)) tube(m, bent(top, [L.x, L.y - L.ry * 0.3, L.z], 2, [0, R * 0.1, 0]), (t) => rt * 0.55 * (1 - 0.5 * t), 4, BARK, bark, 16);
    }
    if (o.buttress && d >= 2) {
      const fins = 4 + Math.floor(rnd() * 2);
      for (let f = 0; f < fins; f++) {
        const a = (f / fins) * 6.28 + rnd() * 0.5, reach = rt * (3 + rnd() * 2.5), hgt = rt * (6 + rnd() * 5);
        const ca = Math.cos(a), sa = Math.sin(a), b0 = m.count, nn: V3 = [-sa, 0, ca];
        // a thin wall of root: from up the trunk down and out to the ground, curving in
        for (let s = 0; s <= 3; s++) {
          const t = s / 3, out = rt * 0.6 + (reach - rt * 0.6) * t, h = hgt * (1 - t) * (1 - t);
          for (const [yy, uu] of [[y - 0.3, 0], [y + h, 1]] as [number, number][]) {
            const k = 0.55 + 0.4 * uu;
            m.vert([x + ca * out, yy, z + sa * out], nn, uvIn(BARK, t * 0.2, uu * 0.3), [0.8 * k, 0.76 * k, 0.68 * k]);
          }
        }
        for (let s = 0; s < 3; s++) m.quad(b0 + s * 2, b0 + s * 2 + 2, b0 + s * 2 + 3, b0 + s * 2 + 1);
      }
    }
  }
  const clump = o.kind === 'big' ? 0 : open ? 2 : o.kind === 'bush' ? (rnd() < 0.5 ? 0 : 1) : 1;
  const cards = o.cards ?? (d >= 2 ? 5 : d === 1 ? 4 : 3);
  crown(m, rnd, lobes, { clump, tint: o.tint, cards, seg: o.cards && o.cards > 5 ? 2 : 1, sway: d >= 2 ? 0.15 : 0, size: d === 0 ? 1.15 : 1 });
}

/**
 * A curtain of creepers hanging from `top` down to `bottom` metres above the water, `w` wide, facing along `face`
 * (toward the water), sagging a little outward in the middle.
 */
export function vines(m: Mesher, x: number, z: number, top: number, bottom: number, w: number, face: [number, number], tint: C3): void {
  const sx = -face[1], sz = face[0], base = m.count, rows = 3;
  const n = norm([face[0], 0.5, face[1]]);
  for (let j = 0; j <= rows; j++) {
    // (narrowing toward the bottom, where fewer strands reach)
    const t = j / rows, y = top + (bottom - top) * t, out = Math.sin(t * Math.PI) * 0.5, ww = w * (1 - 0.35 * t), k = 0.75 + 0.25 * (1 - t);
    for (let i = 0; i <= 1; i++) {
      const s = (i - 0.5) * ww;
      m.vert([x + sx * s + face[0] * out, y, z + sz * s + face[1] * out], n, uvIn(VINE, t, i), [tint[0] * k, tint[1] * k, tint[2] * k], 0.15 * t);
    }
  }
  for (let j = 0; j < rows; j++) m.quad(base + j * 2, base + j * 2 + 1, base + j * 2 + 3, base + j * 2 + 2);
}
