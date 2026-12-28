/**
 * Shared by everything the fish hold near (rocks, weed, reef, drowned trees, floating weed): a stack of geometry
 * that becomes one mesh, ribbons of weed that bend with the swell in the drawing program, tubes for wood and coral
 * branches, and the patch of sand each one sits on where the real bottom is out of sight.
 */
import * as THREE from 'three';
import { fbm3, paintedFirst, sandSkin, weld } from '../closeup';

export type Rnd = () => number;
export function dice(seed: number): Rnd {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pick = <T>(rnd: Rnd, from: T[]): T => from[Math.min(from.length - 1, Math.floor(rnd() * from.length))];
export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Triangles gathered piece by piece and made into one geometry at the end (one drawing call). */
export class Stack {
  pos: number[] = [];
  nrm: number[] = [];
  col: number[] = [];
  uv: number[] = [];
  /** How much a corner bends with the water (0 at a root), its own timing, and the length of what it is on. */
  sway: number[] = [];
  /** Which pattern the corner wears (coral only). */
  pat: number[] = [];
  idx: number[] = [];
  get count(): number {
    return this.pos.length / 3;
  }
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: THREE.Color, u = 0, v = 0, bend = 0, phase = 0, len = 0, pat = 0): number {
    this.pos.push(x, y, z);
    this.nrm.push(nx, ny, nz);
    this.col.push(c.r, c.g, c.b);
    this.uv.push(u, v);
    this.sway.push(bend, phase, len);
    this.pat.push(pat);
    return this.count - 1;
  }
  /** Add a finished geometry (with normals and colours) as it is. */
  take(g: THREE.BufferGeometry, bend = 0, pat = 0): void {
    const p = g.getAttribute('position') as THREE.BufferAttribute, n = g.getAttribute('normal') as THREE.BufferAttribute;
    const c = g.getAttribute('color') as THREE.BufferAttribute | undefined, t = g.getAttribute('uv') as THREE.BufferAttribute | undefined;
    const base = this.count, ix = g.getIndex();
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nrm.push(n.getX(i), n.getY(i), n.getZ(i));
      if (c) this.col.push(c.getX(i), c.getY(i), c.getZ(i));
      else this.col.push(1, 1, 1);
      this.uv.push(t ? t.getX(i) : 0, t ? t.getY(i) : 0);
      this.sway.push(bend, 0, 0);
      this.pat.push(pat);
    }
    if (ix) for (let i = 0; i < ix.count; i++) this.idx.push(base + ix.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
  }
  build(extras: { sway?: boolean; pat?: boolean } = {}): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (extras.sway) g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.sway, 3));
    if (extras.pat) g.setAttribute('aPat', new THREE.Float32BufferAttribute(this.pat, 1));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

const balls = new Map<number, THREE.BufferGeometry>();
/** A smooth ball of radius 1 whose triangles share their corners (made once for each fineness), to be copied and bent. */
export function ball(detail: number): THREE.BufferGeometry {
  let b = balls.get(detail);
  if (!b) {
    const src = new THREE.IcosahedronGeometry(1, detail);
    balls.set(detail, (b = weld(src)));
    src.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', (b.getAttribute('position') as THREE.BufferAttribute).clone());
  g.setIndex(b.getIndex());
  return g;
}

// ---- moving with the water, in the drawing program ----

/** One clock for everything that sways (they all share their materials). */
export const swayTime = { value: 0 };
/**
 * The swell rolls in from the open water (the same way as the longest of the water's own waves), and what grows on
 * the bottom is pushed to and fro by it: every blade in the same rhythm, a little later the further along the swell it
 * stands, so a bed waves together; a quicker flutter of its own on top. `lean` is a steady lean the same way (a
 * river's current).
 */
export function swayChunk(amp: number, lean: number): { common: string; vertex: string } {
  return {
    common: `uniform float uSwayT;
attribute vec3 aSway;`,
    vertex: `{
  vec3 sw = (modelMatrix * vec4(transformed, 1.0)).xyz;
  float surge = sin(uSwayT * 1.9 - dot(sw.xz, vec2(0.11, 0.44)) + aSway.y * 0.6);
  float flutter = sin(uSwayT * 3.1 + aSway.y * 6.283) * 0.3;
  float d = ((surge + flutter) * ${amp.toFixed(3)} + ${lean.toFixed(3)}) * aSway.x * aSway.z;
  transformed.xz += vec2(0.24, 0.97) * d;
  transformed.y -= d * d / max(aSway.z, 0.05) * 0.5 * aSway.x;
}`,
  };
}

/**
 * Thin things seen from both sides (blades, leaves, fans) keep the normal they were given on both faces, instead of
 * having it turned over on the back face: theirs lean up toward the light, so a bed is lit as a whole.
 */
export const KEEP_NORMAL = `#include <normal_fragment_begin>
normal = normalize(vNormal);
nonPerturbedNormal = normal;`;

// ---- ribbons of weed ----

const up = new THREE.Vector3(0, 1, 0);
const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3(), tmpS = new THREE.Vector3(), tmpN = new THREE.Vector3();
const cA = new THREE.Color();

export interface Blade {
  x: number; y: number; z: number;
  /** Which way it leans (radians about the up axis), how far from upright at the root, and how much more by the tip. */
  heading: number; lean: number; curl: number;
  length: number; width: number; segs: number;
  root: THREE.Color; tip: THREE.Color;
  phase: number;
  /** How much the flat of the blade turns along it. */
  twist: number;
}
/**
 * One narrow blade of weed: a ribbon that rises and curves over, rounded at the tip. Its normals lean up so a bed is
 * lit softly as a whole, not blade by blade.
 */
export function blade(st: Stack, b: Blade): void {
  const dir = tmpA.set(Math.cos(b.heading), 0, Math.sin(b.heading));
  const side0 = tmpB.set(-dir.z, 0, dir.x);
  const p = tmpC.set(b.x, b.y, b.z);
  const step = b.length / b.segs;
  let first = -1;
  for (let j = 0; j <= b.segs; j++) {
    const s = j / b.segs;
    const th = b.lean + b.curl * s * s;
    // the flat of the blade turns slowly about its length
    const tw = b.twist * s;
    tmpS.copy(side0).multiplyScalar(Math.cos(tw)).addScaledVector(dir, Math.sin(tw) * 0.6).normalize();
    const w = b.width * 0.5 * (s < 0.8 ? 1 - s * 0.25 : (1 - s) / 0.2 * 0.8);
    // the tangent here, and a normal between the blade's own face and straight up
    const tx = Math.sin(th) * dir.x, ty = Math.cos(th), tz = Math.sin(th) * dir.z;
    tmpN.set(ty * tmpS.z - tz * tmpS.y, tz * tmpS.x - tx * tmpS.z, tx * tmpS.y - ty * tmpS.x);
    if (tmpN.y < 0) tmpN.negate();
    tmpN.multiplyScalar(0.45).addScaledVector(up, 0.75).normalize();
    cA.copy(b.root).lerp(b.tip, Math.pow(s, 0.8));
    const bend = Math.pow(s, 1.6);
    const i = st.vert(p.x - tmpS.x * w, p.y - tmpS.y * w, p.z - tmpS.z * w, tmpN.x, tmpN.y, tmpN.z, cA, 0, s, bend, b.phase, b.length);
    st.vert(p.x + tmpS.x * w, p.y + tmpS.y * w, p.z + tmpS.z * w, tmpN.x, tmpN.y, tmpN.z, cA, 1, s, bend, b.phase, b.length);
    if (j === 0) first = i;
    p.x += tx * step;
    p.y += ty * step;
    p.z += tz * step;
  }
  for (let j = 0; j < b.segs; j++) {
    const a = first + j * 2;
    st.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
}

const weedMats = new Map<string, THREE.MeshStandardMaterial>();
/** Weed of any kind: vertex colours, both sides, swaying (`amp` of its length each way, `lean` a steady push). */
export function weedMaterial(amp = 0.16, lean = 0): THREE.MeshStandardMaterial {
  const key = `${amp}:${lean}`;
  let m = weedMats.get(key);
  if (m) return m;
  m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0, side: THREE.DoubleSide });
  const ch = swayChunk(amp, lean);
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uSwayT = swayTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${ch.common}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${ch.vertex}`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', KEEP_NORMAL);
  };
  m.customProgramCacheKey = () => `weed:${key}`;
  weedMats.set(key, m);
  return m;
}

// ---- tubes: wood and coral branches ----

export interface TubeOpts {
  /** Corners round the tube. */
  sides: number;
  /** The radius at each point of the path. */
  radius: (s: number, i: number) => number;
  /** The colour at a point (where along, which way the surface faces). */
  colour: (out: THREE.Color, s: number, n: THREE.Vector3, p: THREE.Vector3) => void;
  /** Close the far end (a broken end shows its pale wood). */
  capEnd?: THREE.Color | null;
  /** How far round the bark texture repeats, per metre. */
  uvScale?: number;
  bend?: (s: number) => number;
  phase?: number;
  pat?: number;
  /** Lumps in the surface, as a share of the radius. */
  rough?: number;
  seed?: number;
}
const tN = new THREE.Vector3(), tB = new THREE.Vector3(), tT = new THREE.Vector3(), tP = new THREE.Vector3(), tQ = new THREE.Vector3(), tR = new THREE.Vector3();
const cT = new THREE.Color();
/** A tapering tube along a path of points (a branch, a root, a trunk), carried round its bends without twisting. */
export function tube(st: Stack, path: THREE.Vector3[], o: TubeOpts): void {
  const n = path.length, S = o.sides, base = st.count, uvk = o.uvScale ?? 2.5;
  let along = 0, len = 0;
  for (let i = 1; i < n; i++) len += path[i].distanceTo(path[i - 1]);
  // a starting frame square to the first stretch
  tT.subVectors(path[1], path[0]).normalize();
  tN.set(0, 1, 0);
  if (Math.abs(tT.y) > 0.9) tN.set(1, 0, 0);
  tB.crossVectors(tT, tN).normalize();
  tN.crossVectors(tB, tT).normalize();
  for (let i = 0; i < n; i++) {
    if (i > 0) along += path[i].distanceTo(path[i - 1]);
    const s = len > 0 ? along / len : 0;
    const t2 = tQ.subVectors(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]).normalize();
    // carry the frame on (parallel transport)
    const k = t2.dot(tN);
    tN.addScaledVector(t2, -k).normalize();
    tB.crossVectors(t2, tN).normalize();
    tT.copy(t2);
    const r = o.radius(s, i);
    for (let j = 0; j <= S; j++) {
      const a = (j / S) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      tR.set(0, 0, 0).addScaledVector(tN, ca).addScaledVector(tB, sa);
      const lump = o.rough ? 1 + (fbm3(path[i].x * 6 + ca, path[i].y * 6 + sa, path[i].z * 6, o.seed ?? 3, 2) - 0.5) * o.rough * 2 : 1;
      tP.copy(path[i]).addScaledVector(tR, r * lump);
      o.colour(cT, s, tR, tP);
      const circ = Math.max(1, Math.round(2 * Math.PI * r * uvk));
      st.vert(tP.x, tP.y, tP.z, tR.x, tR.y, tR.z, cT, (j / S) * circ, along * uvk, o.bend ? o.bend(s) : 0, o.phase ?? 0, len, o.pat ?? 0);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < S; j++) {
    const a = base + i * (S + 1) + j, b = a + S + 1;
    st.idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  if (o.capEnd) {
    // the broken end: a little cone of pale wood
    const last = path[n - 1], r = o.radius(1, n - 1);
    const c = st.vert(last.x + tT.x * r * 0.5, last.y + tT.y * r * 0.5, last.z + tT.z * r * 0.5, tT.x, tT.y, tT.z, o.capEnd, 0.5, 0, o.bend ? o.bend(1) : 0, o.phase ?? 0, len, o.pat ?? 0);
    const ring = base + (n - 1) * (S + 1);
    const ci = st.count;
    for (let j = 0; j <= S; j++) {
      const q = ring + j;
      st.vert(st.pos[q * 3], st.pos[q * 3 + 1], st.pos[q * 3 + 2], tT.x, tT.y, tT.z, o.capEnd, 0, 0, o.bend ? o.bend(1) : 0, o.phase ?? 0, len, o.pat ?? 0);
    }
    for (let j = 0; j < S; j++) st.idx.push(c, ci + j, ci + j + 1);
  }
}

/** A path that wanders: from `from`, `n` steps of `step` along `dir`, turning a little each step and drooping or rising. */
export function wander(rnd: Rnd, from: THREE.Vector3, dir: THREE.Vector3, n: number, step: number, turn: number, rise = 0): THREE.Vector3[] {
  const out = [from.clone()];
  const d = dir.clone().normalize(), p = from.clone();
  for (let i = 0; i < n; i++) {
    d.x += (rnd() - 0.5) * turn;
    d.y += (rnd() - 0.5) * turn * 0.6 + rise;
    d.z += (rnd() - 0.5) * turn;
    d.normalize();
    p.addScaledVector(d, step);
    out.push(p.clone());
  }
  return out;
}

// ---- the patch of bottom each one sits on ----

let bedMat: THREE.MeshStandardMaterial | null = null;
/** The water's own colours and light (from the mesh named 'water'), for the beds to fade into. */
const water = { deep: { value: new THREE.Color(0x0b5f86) }, shallow: { value: new THREE.Color(0x1aa39a) }, sun: { value: new THREE.Vector3(0, 1, 0) }, day: { value: 1 } };
let waterMesh: THREE.Mesh | null = null;
/** Keep the beds' idea of the water up to date (`scene` is where the structures are). */
export function matchWater(scene: THREE.Object3D | null): void {
  if (!waterMesh || !waterMesh.parent) waterMesh = (scene?.getObjectByName('water') as THREE.Mesh | undefined) ?? null;
  const u = (waterMesh?.material as THREE.ShaderMaterial | undefined)?.uniforms;
  if (!u?.uDeep || !u.uShallow) return;
  water.deep.value.copy(u.uDeep.value);
  water.shallow.value.copy(u.uShallow.value);
  if (u.uSunDir) water.sun.value.copy(u.uSunDir.value);
  if (u.uDay) water.day.value = u.uDay.value;
}

/**
 * Where the bottom is too deep to be drawn, each structure brings its own patch of it: pale sand under and between
 * its pieces, going to rubble and dark weed turf further out, then sloping away. It tells the water how much of it to
 * show (in the hidden picture's alpha), less and less toward its edge, so it melts into the deep with no edge. Where the real bottom is drawn this is hidden.
 */
export function sandBed(rnd: Rnd, r: number, sand = 0xffffff, rubble = 0x6d6a56): THREE.Mesh {
  const rings = 12, seg = 48, s0 = Math.floor(rnd() * 1000);
  const st = new Stack();
  const cS = new THREE.Color(sand), cR = new THREE.Color(rubble), c = new THREE.Color();
  const fade: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const k = i / rings;
    for (let j = 0; j < (i ? seg : 1); j++) {
      const a = (j / seg) * Math.PI * 2;
      const edge = 0.75 + 0.5 * fbm3(Math.cos(a) * 1.3, Math.sin(a) * 1.3, 0, s0, 3);
      const rad = r * k * edge;
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      const n = fbm3(x * 0.8, 0, z * 0.8, s0 + 3, 3);
      // sand in the middle, in drifts; rubble and turf further out
      c.copy(cS).lerp(cR, clamp01((k - 0.3) * 1.8 + (n - 0.5) * 2));
      // and blotched darker here and there with turf and shade
      c.multiplyScalar(0.78 + fbm3(x * 0.9, 5, z * 0.9, s0 + 7, 2) * 0.4);
      const out = clamp01((k - 0.45) / 0.55 + (n - 0.5) * 0.5);
      // level under the structure, then falling gently away
      const y = 0.03 + (n - 0.5) * 0.06 * (1 - out) - out * out * Math.min(1.5, r * 0.3);
      st.vert(x, y, z, 0, 1, 0, c, x / 2.5, z / 2.5);
      fade.push(i === rings ? 1 : out);
    }
  }
  st.idx.push(...Array.from({ length: seg }, (_, j) => [0, 1 + ((j + 1) % seg), 1 + j]).flat());
  for (let i = 1; i < rings; i++) {
    const a = 1 + (i - 1) * seg, b = 1 + i * seg;
    for (let j = 0; j < seg; j++) {
      const q = (j + 1) % seg;
      st.idx.push(a + j, a + q, b + j, a + q, b + q, b + j);
    }
  }
  const g = st.build();
  g.setAttribute('aOut', new THREE.Float32BufferAttribute(fade, 1));
  if (!bedMat) {
    const skin = sandSkin();
    bedMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: skin.map, normalMap: skin.normal, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 1, metalness: 0 });
    bedMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aOut;\nvarying float vOut;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOut = aOut;');
      // (only in the hidden picture of what is under the water, which is drawn without tone mapping: 1 is plain bottom,
      // down to 0.6 where the water is to show nothing but itself, as if there were no bottom at all)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vOut;')
        .replace('#include <fog_fragment>', `#include <fog_fragment>
#ifndef TONE_MAPPING
gl_FragColor.a = 1.0 - 0.4 * smoothstep(0.0, 0.92, vOut);
#endif`);
    };
    bedMat.customProgramCacheKey = () => 'seabed';
  }
  const m = new THREE.Mesh(g, bedMat);
  paintedFirst(m);
  m.name = 'structure:bed';
  return m;
}
