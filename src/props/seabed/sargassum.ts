/**
 * Floating golden weed far out (sargassum): drifts of small leafy sprigs, each a tangle of narrow toothed leaves and
 * little round air bladders, gathered by the wind into patches strung along a line with open water between. Most of
 * it lies awash, just breaking the surface, the rest hanging a hand's breadth under it, darker.
 *
 * It rides the swell: the game sets it at the height of the water at its middle, and the drawing program lifts and
 * drops every corner by how much higher or lower the water is there, so a long drift bends over the waves.
 */
import * as THREE from 'three';
import { OPEN_WAVES, WAVES } from '../../world/ocean';
import { fbm3 } from '../closeup';
import { KEEP_NORMAL, Stack, clamp01, pick, swayTime, type Rnd } from './common';

const LEAVES = [0xa8782a, 0x9a6c24, 0xb28434, 0x8e6a26, 0xa07a2e, 0x86702c];
const OLD = [0x6e5222, 0x5e4a20, 0x76602a];
const BLADDER = [0x8a6420, 0x7a561c, 0x9a7028];

// the water's waves, for the drawing program: direction and number (dx, dz, k, w), height and phase
const ALL = [...WAVES.map((w) => ({ ...w, open: 0 })), ...OPEN_WAVES.map((w) => ({ ...w, open: 1 }))];
const uWave = { value: ALL.map((w) => new THREE.Vector4(w.dx, w.dz, w.k, w.w)) };
const uWaveA = { value: ALL.map((w) => new THREE.Vector2(w.amp, w.phase)) };

/**
 * How big the two kinds of waves are here, worked out from the height the game gives the drift each frame (it is
 * the water's own height at the middle): the sum of each kind there is known, so the sizes follow by least squares.
 */
const fit = { aa: 1, ab: 0, bb: 0.16, ay: 1, by: 0.16, near: 1, open: 0.4 };
function learn(x: number, z: number, t: number, y: number): void {
  let a = 0, b = 0;
  for (const w of ALL) {
    const v = w.amp * Math.sin(w.k * (w.dx * x + w.dz * z) - w.w * t + w.phase);
    if (w.open) b += v;
    else a += v;
  }
  const keep = 0.985;
  fit.aa = fit.aa * keep + a * a;
  fit.ab = fit.ab * keep + a * b;
  fit.bb = fit.bb * keep + b * b;
  fit.ay = fit.ay * keep + a * y;
  fit.by = fit.by * keep + b * y;
  const det = fit.aa * fit.bb - fit.ab * fit.ab;
  if (Math.abs(det) > 1e-6) {
    fit.near = Math.max(0, Math.min(1.5, (fit.ay * fit.bb - fit.by * fit.ab) / det));
    fit.open = Math.max(0, Math.min(1.5, (fit.by * fit.aa - fit.ay * fit.ab) / det));
  }
  ALL.forEach((w, i) => uWaveA.value[i].set(w.amp * (w.open ? fit.open : fit.near), w.phase));
}

let mat: THREE.MeshStandardMaterial | null = null;
function weedMat(): THREE.MeshStandardMaterial {
  if (mat) return mat;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uWave = uWave;
    shader.uniforms.uWaveA = uWaveA;
    shader.uniforms.uSwayT = swayTime;
    const n = ALL.length;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
uniform vec4 uWave[${n}];
uniform vec2 uWaveA[${n}];
uniform float uSwayT;
float seaH(vec2 p) {
  float h = 0.0;
  for (int i = 0; i < ${n}; i++) h += uWaveA[i].x * sin(uWave[i].z * dot(uWave[i].xy, p) - uWave[i].w * uSwayT + uWaveA[i].y);
  return h;
}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  // as much higher or lower than at its middle as the water is here
  vec2 mid = modelMatrix[3].xz;
  vec2 here = (modelMatrix * vec4(transformed, 1.0)).xz;
  transformed.y += seaH(here) - seaH(mid);
}`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', KEEP_NORMAL);
  };
  m.customProgramCacheKey = () => 'sargassum';
  mat = m;
  return mat;
}

const c = new THREE.Color();
const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** One sprig: a tangle of narrow leaves and air bladders about `k` across, at (x, y, z). */
function sprig(st: Stack, rnd: Rnd, x: number, y: number, z: number, k: number, old: number): void {
  const leaves = 10 + Math.floor(rnd() * 5);
  for (let i = 0; i < leaves; i++) {
    const a = rnd() * Math.PI * 2, d = k * 0.5 * Math.sqrt(rnd());
    const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, py = y + (rnd() - 0.6) * 0.06;
    // a narrow leaf lying nearly flat, turned any way, tipped a little
    const h = rnd() * Math.PI * 2, L = k * (0.3 + rnd() * 0.25), W = L * (0.16 + rnd() * 0.1), tip = (rnd() - 0.5) * 0.8;
    const along = V(Math.cos(h), tip, Math.sin(h)).normalize(), across = V(-Math.sin(h), (rnd() - 0.5) * 0.5, Math.cos(h)).normalize();
    const nrm = V(0, 0, 0).crossVectors(across, along).normalize();
    if (nrm.y < 0) nrm.negate();
    nrm.multiplyScalar(0.5).add(V(0, 0.9, 0)).normalize();
    c.setHex(pick(rnd, rnd() < old ? OLD : LEAVES)).multiplyScalar(0.8 + rnd() * 0.35);
    // deeper leaves darker: the light has come through more of the mat
    if (py < y - 0.02) c.multiplyScalar(0.75);
    const b = st.vert(px - along.x * L * 0.5, py - along.y * L * 0.5, pz - along.z * L * 0.5, nrm.x, nrm.y, nrm.z, c);
    st.vert(px - across.x * W, py - across.y * W, pz - across.z * W, nrm.x, nrm.y, nrm.z, c);
    st.vert(px + along.x * L * 0.5, py + along.y * L * 0.5, pz + along.z * L * 0.5, nrm.x, nrm.y, nrm.z, c);
    st.vert(px + across.x * W, py + across.y * W, pz + across.z * W, nrm.x, nrm.y, nrm.z, c);
    st.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  // the air bladders: little round berries, a small pyramid each
  for (let i = 0, n = 3 + Math.floor(rnd() * 3); i < n; i++) {
    const a = rnd() * Math.PI * 2, d = k * 0.4 * Math.sqrt(rnd()), s = k * (0.035 + rnd() * 0.025);
    const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, py = y + 0.01 + rnd() * 0.02;
    c.setHex(pick(rnd, BLADDER));
    const b = st.vert(px, py + s, pz, 0, 1, 0, c);
    for (let j = 0; j < 3; j++) {
      const t = (j / 3) * Math.PI * 2 + a;
      st.vert(px + Math.cos(t) * s, py - s * 0.4, pz + Math.sin(t) * s, Math.cos(t), 0.5, Math.sin(t), c);
    }
    st.idx.push(b, b + 2, b + 1, b, b + 3, b + 2, b, b + 1, b + 3);
  }
}

/** The drift line, about `r` each way along the wind. */
export function buildSargassum(rnd: Rnd, r: number): { mesh: THREE.Mesh; update(time: number): void } {
  const st = new Stack(), s0 = Math.floor(rnd() * 999);
  // mats strung along a gently curving line, bigger toward its middle, with open water between
  const bow = (rnd() - 0.5) * 0.3;
  const lineAt = (u: number): number => bow * (1 - (u / r) ** 2) * r;
  const mats: { u: number; v: number; len: number; wide: number; turn: number }[] = [];
  for (let u = -r * 0.95; u < r * 0.95; ) {
    const mid = 1 - (u / r) ** 2;
    const len = r * (0.16 + rnd() * 0.3) * (0.5 + mid * 0.7);
    mats.push({ u: u + len / 2, v: lineAt(u) + (rnd() - 0.5) * r * 0.12, len, wide: len * (0.12 + rnd() * 0.16), turn: (rnd() - 0.5) * 0.4 });
    u += len * (1 + rnd() * 0.9);
  }
  let made = 0;
  const total = 620;
  const area = mats.reduce((a, m) => a + m.len * m.wide, 0);
  for (const m of mats) {
    const n = Math.round((total * 0.88 * m.len * m.wide) / area);
    const ca = Math.cos(m.turn), sa = Math.sin(m.turn);
    for (let i = 0, tries = 0; i < n && tries < n * 6; tries++) {
      // within an ellipse, its edge ragged; thick at its heart, thinning out
      const a = (rnd() - 0.5) * m.len, b = (rnd() - 0.5) * m.wide * 2;
      const e = (a / (m.len / 2)) ** 2 + (b / m.wide) ** 2;
      const rag = fbm3((m.u + a) * 1.4, s0, (m.v + b) * 1.4, s0, 3);
      if (e > 0.55 + rag * 0.7) continue;
      i++;
      const thick = clamp01(1 - e);
      const x = m.u + a * ca - b * sa, z = m.v + a * sa + b * ca;
      // (the thick of a mat rides up on itself, out of the water; its edges are awash)
      sprig(st, rnd, x, 0.012 + 0.04 * thick - (1 - thick) * 0.03 - rnd() * 0.015, z, 0.22 + rnd() * 0.16, 0.15 + (1 - thick) * 0.35);
      made++;
    }
  }
  // strays drifting off the mats, a little under the surface
  for (; made < total; made++) {
    const m = pick(rnd, mats), a = (rnd() - 0.5) * m.len * 1.8, b = (rnd() - 0.5) * m.wide * 4;
    sprig(st, rnd, m.u + a, -0.06 - rnd() * 0.12, m.v + b, 0.15 + rnd() * 0.1, 0.5);
  }
  const mesh = new THREE.Mesh(st.build(), weedMat());
  mesh.name = 'structure:sargassum';
  mesh.rotation.y = rnd() * Math.PI;
  // (bent in the drawing program, so its box must allow for the swell)
  mesh.geometry.boundingSphere!.radius += 1.5;
  let last = NaN;
  return {
    mesh,
    update(time) {
      const g = mesh.parent;
      if (g && Number.isFinite(last) && g.position.y !== 0) learn(g.position.x, g.position.z, last, g.position.y - 0.02);
      last = time;
      // it drifts and turns a little on the water
      mesh.position.x = Math.sin(time * 0.05 + s0) * 0.25;
      mesh.position.z = Math.cos(time * 0.04 + s0) * 0.25;
    },
  };
}
