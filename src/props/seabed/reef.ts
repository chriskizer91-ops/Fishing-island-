/**
 * A patch reef (photographs: reef 0, 6, 17, 39, 48, 58, 67, 74, 75, 82): low mounds of old coral rock, crusted pink
 * and grey and furred with olive turf, and on them the living colonies in their natural colours, mostly tans, olives,
 * dull golds and browns with a few purples and blues: brain coral domes with their winding grooves, lumpy boulder
 * coral, flat tables on short stalks, elkhorn's flattened antlers and staghorn thickets, sea fans and sea rods that
 * sway, and tube and barrel sponges. Sand shows between the mounds.
 */
import * as THREE from 'three';
import { fbm3, laterTexture, rockMaterial, paintedFirst, seeded, stone, wrapNoise } from '../closeup';
import { KEEP_NORMAL, Stack, ball, clamp01, pick, swayChunk, swayTime, tube, type Rnd } from './common';
import { REEF_ROCK, boulderShape, palette, type Placed } from './rocks';

// what each colony wears (the aPat attribute)
const PLAIN = 0, BRAIN = 1, POLYPS = 2, ROUGH = 3;

// ---- coral skin: grooves, polyps and roughness on a square that repeats, laid on from three sides ----

let coralMat: THREE.MeshStandardMaterial | null = null;
function coralSkin(): THREE.DataTexture {
  const N = 256;
  return laterTexture(N, N, false, [128, 128, 128, 255], function* (data) {
    const rnd = seeded(77);
    // polyps: little cups packed close
    const cells: [number, number][] = [];
    for (let i = 0; i < 900; i++) cells.push([rnd() * N, rnd() * N]);
    const grid = new Map<number, number[]>();
    cells.forEach(([x, y], i) => {
      const k = Math.floor(x / 16) + Math.floor(y / 16) * 16;
      (grid.get(k) ?? grid.set(k, []).get(k)!).push(i);
    });
    for (let y = 0; y < N; y++) {
      if ((y & 15) === 15) yield;
      for (let x = 0; x < N; x++) {
        const u = x / N, v = y / N;
        // brain coral: the contour lines of a smooth noise are its grooves, winding and never crossing
        let n = 0, amp = 0.5;
        for (let o = 0; o < 3; o++) {
          const P = 4 << o;
          n += amp * wrapNoise(u * P, v * P, P, P, 31 + o);
          amp *= 0.5;
        }
        const groove = Math.abs(Math.sin(n * 34));
        // the nearest polyp
        let near = 99;
        const cx = Math.floor(x / 16), cy = Math.floor(y / 16);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const k = ((cx + dx + 16) % 16) + ((cy + dy + 16) % 16) * 16;
          for (const i of grid.get(k) ?? []) {
            let ex = Math.abs(cells[i][0] - x), ey = Math.abs(cells[i][1] - y);
            if (ex > N / 2) ex = N - ex;
            if (ey > N / 2) ey = N - ey;
            near = Math.min(near, Math.hypot(ex, ey));
          }
        }
        const cup = near < 2.2 ? 0.15 : near < 4.5 ? 1 : 0.55;
        const rough = wrapNoise(u * 32, v * 32, 32, 32, 41) * 0.6 + wrapNoise(u * 64, v * 64, 64, 64, 43) * 0.4;
        const i = (y * N + x) * 4;
        data[i] = Math.round(255 * Math.pow(groove, 0.7));
        data[i + 1] = Math.round(255 * cup);
        data[i + 2] = Math.round(255 * rough);
        data[i + 3] = 255;
      }
    }
  });
}
function coralMaterial(): THREE.MeshStandardMaterial {
  if (coralMat) return coralMat;
  const skin = coralSkin();
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, side: THREE.DoubleSide });
  const ch = swayChunk(0.1, 0);
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uSwayT = swayTime;
    shader.uniforms.tCoral = { value: skin };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${ch.common}\nattribute float aPat;\nvarying float vPat;\nvarying vec3 vCP;\nvarying vec3 vCN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvPat = aPat;\nvCP = position;\nvCN = normal;\n${ch.vertex}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D tCoral;
varying float vPat;
varying vec3 vCP;
varying vec3 vCN;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec3 cw = pow(abs(normalize(vCN)), vec3(4.0));
cw /= cw.x + cw.y + cw.z;
vec2 ca = vCP.yz * 1.6, cb = vCP.xz * 1.6 + 0.37, cc = vCP.xy * 1.6 + 0.71;
vec4 ct = texture2D(tCoral, ca) * cw.x + texture2D(tCoral, cb) * cw.y + texture2D(tCoral, cc) * cw.z;
// the grooves of a brain coral, the cups of polyps, or only a rough surface
float cH = vPat > 2.5 ? ct.b : vPat > 1.5 ? ct.g : vPat > 0.5 ? ct.r : ct.b * 0.5 + 0.25;
diffuseColor.rgb *= 0.55 + cH * 0.6;`)
      .replace('#include <normal_fragment_begin>', KEEP_NORMAL)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
  float dhx = dFdx(cH), dhy = dFdy(cH);
  vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
  float det = dot(dpx, r1);
  vec3 grad = sign(det) * (dhx * r1 + dhy * r2) * 0.04;
  normal = normalize(abs(det) * normal - grad);
}`);
  };
  m.customProgramCacheKey = () => 'coral';
  coralMat = m;
  return m;
}

// ---- the colours of living coral ----
const TANS = [0xac8c70, 0xa08068, 0xb89478, 0x907460];
const OLIVES = [0x8c8060, 0x948462, 0x7e7658, 0x9c8660];
const GOLDS = [0xbc9862, 0xae8a5c, 0xc4a070];
const BROWNS = [0x7a6048, 0x86684e, 0x6a5440];
const PURPLES = [0x5a3c62, 0x6a4470, 0x4c3a5e];
const BLUES = [0x4a6280, 0x56708a];

const c1 = new THREE.Color(), c2 = new THREE.Color();
const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** A dome or lumpy mound on a ball of corners: a brain coral, boulder coral or a sponge's base. */
function dome(st: Stack, rnd: Rnd, x: number, y: number, z: number, k: number, tall: number, colour: number, pat: number, lumpy: number): void {
  const g = ball(pat === BRAIN ? 5 : 3);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const s = Math.floor(rnd() * 999);
  const col = new Float32Array(p.count * 3);
  // each colony a shade of its own
  c1.setHex(colour).multiplyScalar(0.85 + rnd() * 0.3);
  const freq = lumpy > 0.5 ? 3.4 : 2.2;
  for (let i = 0; i < p.count; i++) {
    const v = V(p.getX(i), p.getY(i), p.getZ(i));
    const lump = 1 + (fbm3(v.x * freq, v.y * freq, v.z * freq, s, 2) - 0.5) * lumpy;
    v.multiplyScalar(lump);
    // the underside tucked in, its foot flared onto the rock
    if (v.y < 0) v.y *= 0.25;
    p.setXYZ(i, x + v.x * k, y + v.y * k * tall, z + v.z * k);
    // paler on top where the light is, dark down in the folds and at the foot, blotched
    const blot = fbm3(v.x * 1.5 + x, v.y * 1.5, v.z * 1.5 + z, s + 3, 2);
    c2.copy(c1).multiplyScalar((0.42 + clamp01(v.y) * 0.62 + (lump - 1) * 0.9) * (0.75 + blot * 0.5));
    col.set([c2.r, c2.g, c2.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  st.take(g, 0, pat);
  g.dispose();
}

/** A table coral: a wide flat plate with a ragged rim on a short stalk, paler at its growing edge. */
function table(st: Stack, rnd: Rnd, x: number, y: number, z: number, k: number, colour: number): void {
  const seg = 28, rings = 4, s = Math.floor(rnd() * 999), h = k * (0.35 + rnd() * 0.2);
  c1.setHex(colour);
  // the stalk
  tube(st, [V(x, y - 0.05, z), V(x, y + h * 0.6, z), V(x, y + h, z)], { sides: 6, radius: (t) => k * (0.12 - t * 0.04), colour: (o) => o.copy(c1).multiplyScalar(0.6), pat: ROUGH });
  // the plate: top and bottom, a little domed, rim ragged
  const base = st.count, edge: number[] = [];
  for (let side = 0; side < 2; side++) {
    for (let i = 0; i <= rings; i++) {
      const t = i / rings;
      for (let j = 0; j < (i ? seg : 1); j++) {
        const a = (j / seg) * Math.PI * 2;
        const rr = k * t * (0.7 + 0.55 * fbm3(Math.cos(a) * 2.2, Math.sin(a) * 2.2, 0, s, 3)) * (1 + (i === rings ? (rnd() - 0.5) * 0.25 : 0));
        const yy = y + h + (1 - t * t) * k * 0.08 - (side ? k * 0.04 * (1 - t) + 0.015 : 0);
        c2.copy(c1).multiplyScalar(side ? 0.45 : 0.8 + t * 0.35);
        if (!side && i === rings) c2.lerp(new THREE.Color(0xc8bc96), 0.35);
        st.vert(x + Math.cos(a) * rr, yy, z + Math.sin(a) * rr, 0, side ? -1 : 1, 0, c2, 0, 0, 0, 0, 0, ROUGH);
        if (i === rings) edge.push(st.count - 1);
      }
    }
  }
  const per = 1 + rings * seg;
  for (let side = 0; side < 2; side++) {
    const o = base + side * per;
    for (let j = 0; j < seg; j++) st.idx.push(o, o + 1 + ((j + 1) % seg), o + 1 + j);
    for (let i = 1; i < rings; i++) {
      const a = o + 1 + (i - 1) * seg, b = o + 1 + i * seg;
      for (let j = 0; j < seg; j++) {
        const q = (j + 1) % seg;
        if (side) st.idx.push(a + j, b + j, a + q, a + q, b + j, b + q);
        else st.idx.push(a + j, a + q, b + j, a + q, b + q, b + j);
      }
    }
  }
  // the rim joining top and bottom
  for (let j = 0; j < seg; j++) {
    const q = (j + 1) % seg;
    st.idx.push(edge[j], edge[seg + j], edge[q], edge[q], edge[seg + j], edge[seg + q]);
  }
}

/** Branching coral, grown from a point: staghorn round and pointed, elkhorn broad and flattened. */
function branches(st: Stack, rnd: Rnd, x: number, y: number, z: number, k: number, colour: number, elkhorn: boolean): void {
  c1.setHex(colour);
  const tipCol = new THREE.Color(colour).lerp(new THREE.Color(0xd8ccaa), 0.45);
  const grow = (from: THREE.Vector3, dir: THREE.Vector3, len: number, r0: number, depth: number): void => {
    const n = 3;
    const path = [from.clone()];
    const d = dir.clone(), p = from.clone();
    for (let i = 0; i < n; i++) {
      d.x += (rnd() - 0.5) * 0.4;
      d.z += (rnd() - 0.5) * 0.4;
      d.y += elkhorn ? 0.05 : 0.12;
      d.normalize();
      p.addScaledVector(d, len / n);
      path.push(p.clone());
    }
    const flat = elkhorn ? 1.9 : 1;
    tube(st, path, {
      sides: elkhorn ? 6 : 4,
      radius: (s) => r0 * (1 - s * (depth > 1 ? 0.6 : 0.3)),
      colour: (o, s, nn) => o.copy(c1).lerp(tipCol, depth === 0 ? s * s : 0).multiplyScalar(0.75 + clamp01(nn.y) * 0.35),
      pat: POLYPS,
    });
    // elkhorn is flattened: squash the ring we just made toward its own plane
    if (elkhorn) {
      const end = st.count, start = end - (n + 1) * 7; // (six sides, seven corners round)
      for (let i = start; i < end; i++) st.pos[i * 3 + 1] = path[0].y + (st.pos[i * 3 + 1] - path[0].y) / flat;
    }
    if (depth > 0) {
      const forks = elkhorn ? 3 : 2;
      for (let f = 0; f < forks; f++) {
        const nd = d.clone().applyAxisAngle(V(0, 1, 0), (f - (forks - 1) / 2) * (elkhorn ? 0.9 : 0.7) + (rnd() - 0.5) * 0.4);
        nd.y += elkhorn ? 0.1 : 0.3;
        grow(p, nd.normalize(), len * (0.7 + rnd() * 0.2), r0 * 0.72, depth - 1);
      }
    }
  };
  const stems = elkhorn ? 5 + Math.floor(rnd() * 2) : 7 + Math.floor(rnd() * 3);
  for (let i = 0; i < stems; i++) {
    const a = (i / stems) * Math.PI * 2 + rnd() * 0.5;
    const d = V(Math.cos(a), elkhorn ? 0.45 + rnd() * 0.3 : 0.8 + rnd() * 0.8, Math.sin(a)).normalize();
    grow(V(x + Math.cos(a) * k * 0.1, y, z + Math.sin(a) * k * 0.1), d, k * (elkhorn ? 0.42 : 0.4), k * (elkhorn ? 0.09 : 0.05), 1);
  }
}

/** A sea fan: a flat net of fine branches in one upright plane, swaying with the swell. */
function seaFan(st: Stack, rnd: Rnd, x: number, y: number, z: number, k: number, colour: number): void {
  c1.setHex(colour);
  const a = rnd() * Math.PI, ax = V(Math.cos(a), 0, Math.sin(a));
  const nn = V(-ax.z, 0, ax.x);
  // the fan's net: ribbons from the holdfast spreading up and out, joined across by shorter ones
  const ribs = 9 + Math.floor(rnd() * 5);
  const lines: THREE.Vector3[][] = [];
  for (let i = 0; i < ribs; i++) {
    const t = (i / (ribs - 1)) * 2 - 1;
    const pts: THREE.Vector3[] = [];
    for (let j = 0; j <= 6; j++) {
      const s = j / 6;
      const spread = t * Math.sin(s * 1.4) * k * 0.75;
      pts.push(V(x, y, z).addScaledVector(ax, spread + (rnd() - 0.5) * k * 0.04).add(V(0, s * k * (1 - Math.abs(t) * 0.25), 0)));
    }
    lines.push(pts);
  }
  const ribbon = (p0: THREE.Vector3, p1: THREE.Vector3, w: number, s0: number, s1: number): void => {
    const up = V(0, 0, 0).subVectors(p1, p0).normalize(), across = V(0, 0, 0).crossVectors(up, nn).normalize().multiplyScalar(w);
    c2.copy(c1).multiplyScalar(0.8 + rnd() * 0.3);
    const b = st.vert(p0.x - across.x, p0.y - across.y, p0.z - across.z, nn.x, nn.y, nn.z, c2, 0, 0, s0, 0, k, ROUGH);
    st.vert(p0.x + across.x, p0.y + across.y, p0.z + across.z, nn.x, nn.y, nn.z, c2, 0, 0, s0, 0, k, ROUGH);
    st.vert(p1.x - across.x, p1.y - across.y, p1.z - across.z, nn.x, nn.y, nn.z, c2, 0, 0, s1, 0, k, ROUGH);
    st.vert(p1.x + across.x, p1.y + across.y, p1.z + across.z, nn.x, nn.y, nn.z, c2, 0, 0, s1, 0, k, ROUGH);
    st.idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
  };
  for (const pts of lines) for (let j = 0; j < 6; j++) ribbon(pts[j], pts[j + 1], k * 0.012 * (1.6 - j * 0.15), (j / 6) ** 1.5, ((j + 1) / 6) ** 1.5);
  for (let i = 0; i < ribs - 1; i++) for (let j = 2; j <= 6; j += 1) if (rnd() < 0.6) ribbon(lines[i][j], lines[i + 1][j], k * 0.008, (j / 6) ** 1.5, (j / 6) ** 1.5);
}

/** A sea rod or plume: a bush of thin upright branches, swaying. */
function seaRod(st: Stack, rnd: Rnd, x: number, y: number, z: number, k: number, colour: number): void {
  c1.setHex(colour);
  for (let i = 0, n = 6 + Math.floor(rnd() * 5); i < n; i++) {
    const a = rnd() * Math.PI * 2, lean = 0.15 + rnd() * 0.35;
    const d = V(Math.cos(a) * lean, 1, Math.sin(a) * lean).normalize();
    const path: THREE.Vector3[] = [];
    const len = k * (0.6 + rnd() * 0.5);
    for (let j = 0; j <= 5; j++) path.push(V(x, y, z).addScaledVector(d, (j / 5) * len).add(V(0, 0, 0)));
    tube(st, path, { sides: 4, radius: (s) => k * 0.025 * (1 - s * 0.6), colour: (o) => o.copy(c1).multiplyScalar(0.85 + rnd() * 0.2), bend: (s) => s ** 1.5, phase: rnd(), pat: POLYPS });
  }
}

/** A tube or barrel sponge: a hollow cylinder open at the top, thick-walled. */
function sponge(st: Stack, rnd: Rnd, x: number, y: number, z: number, k: number, colour: number, tubes: number): void {
  c1.setHex(colour);
  for (let i = 0; i < tubes; i++) {
    const a = rnd() * Math.PI * 2, d = tubes > 1 ? k * 0.25 : 0;
    const bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d, h = k * (tubes > 1 ? 0.8 + rnd() * 0.7 : 0.9), rr = k * (tubes > 1 ? 0.16 : 0.42);
    const lean = V((rnd() - 0.5) * 0.3, 1, (rnd() - 0.5) * 0.3).normalize();
    const path = [0, 0.25, 0.5, 0.75, 1].map((t) => V(bx, y - 0.04, bz).addScaledVector(lean, t * h));
    tube(st, path, { sides: 10, radius: (s) => rr * (tubes > 1 ? 1 : 0.8 + s * 0.4), colour: (o, s) => o.copy(c1).multiplyScalar(0.7 + s * 0.35), pat: POLYPS });
    // the dark hollow inside the rim
    const top = path[4], inner = st.count;
    c2.copy(c1).multiplyScalar(0.25);
    st.vert(top.x, top.y - h * 0.3, top.z, 0, 1, 0, c2);
    const ringStart = inner - 11;
    for (let j = 0; j < 10; j++) st.idx.push(inner, ringStart + j + 1, ringStart + j);
  }
}

/** The reef, `r` across: its rock base and the living coral crowded on it, and coral heads out on the sand. */
export function buildReef(rnd: Rnd, r: number): { meshes: THREE.Mesh[]; tall: number } {
  const rock = new Stack(), coral = new Stack();
  // the rock: a few low wide mounds with sand between, and rubble
  const mounds: Placed[] = [];
  const a0 = rnd() * Math.PI * 2;
  for (let i = 0, n = 4 + Math.floor(rnd() * 2); i < n; i++) {
    const k = r * (i === 0 ? 0.3 : 0.15 + rnd() * 0.08);
    const a = a0 + i * 2.4 + rnd() * 0.6, d = i === 0 ? 0 : r * (0.4 + rnd() * 0.3);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const sh = boulderShape(rnd, k, 0.34);
    sh.rough = 1.3;
    const g = stone(rnd, i < 2 ? 7 : 5, sh, palette(rnd, REEF_ROCK));
    g.rotateY(rnd() * 6.28);
    g.translate(x, 0, z);
    g.computeBoundingBox();
    rock.take(g);
    mounds.push({ x, z, r: k, top: g.boundingBox!.max.y });
    g.dispose();
  }
  for (let i = 0; i < 10; i++) {
    const a = rnd() * Math.PI * 2, d = r * (0.3 + rnd() * 0.7), k = r * (0.02 + rnd() * 0.04);
    const g = stone(rnd, 1, { sx: k * 1.3, sy: k * 0.6, sz: k, bury: 0.35, rough: 1, cuts: 2, edge: 0.06, lean: 0.2 }, palette(rnd, REEF_ROCK));
    g.translate(Math.cos(a) * d, 0, Math.sin(a) * d);
    rock.take(g);
    g.dispose();
  }
  // the height of the rock at a point, to sit coral on it
  const rp = rock.pos;
  const surface = (x: number, z: number): number => {
    let best = 0;
    for (let i = 0; i < rp.length; i += 3) {
      const dx = rp[i] - x, dz = rp[i + 2] - z;
      if (dx * dx + dz * dz < 0.03) best = Math.max(best, rp[i + 1]);
    }
    return best - 0.05;
  };
  // where the colonies go: packed over the mounds, a few out on the sand, none quite on top of another
  const taken: [number, number, number][] = [];
  const spot = (k: number): [number, number, number] => {
    let x = 0, z = 0;
    for (let tries = 0; tries < 25; tries++) {
      if (rnd() < 0.8) {
        const m = pick(rnd, mounds), a = rnd() * Math.PI * 2, d = m.r * Math.sqrt(rnd()) * 1.05;
        x = m.x + Math.cos(a) * d;
        z = m.z + Math.sin(a) * d;
      } else {
        const a = rnd() * Math.PI * 2, d = r * (0.2 + rnd() * 0.75);
        x = Math.cos(a) * d;
        z = Math.sin(a) * d;
      }
      if (taken.every(([tx, tz, tk]) => Math.hypot(tx - x, tz - z) > (tk + k) * 0.7)) break;
    }
    taken.push([x, z, k]);
    return [x, surface(x, z), z];
  };
  const k0 = Math.min(1.1, r * 0.17);
  const kinds: [number, (k: number) => void][] = [
    // boulder coral: lumpy lobed mounds, olive and dull gold (photograph 48)
    [9, (k) => { const [x, y, z] = spot(k); dome(coral, rnd, x, y, z, k, 0.65, pick(rnd, [...OLIVES, ...GOLDS, ...TANS]), POLYPS, 0.9); }],
    // brain coral: smooth domes, tan and olive, their grooves painted on
    [4, (k) => { const [x, y, z] = spot(k); dome(coral, rnd, x, y, z, k * 0.9, 0.7, pick(rnd, [...TANS, ...OLIVES, ...BROWNS]), BRAIN, 0.12); }],
    [2, (k) => { const [x, y, z] = spot(k * 1.1); table(coral, rnd, x, y, z, k * 1.15, pick(rnd, [...TANS, ...BROWNS, ...OLIVES])); }],
    [3, (k) => { const [x, y, z] = spot(k * 1.4); branches(coral, rnd, x, y, z, k * 1.8, pick(rnd, [...GOLDS, ...TANS]), true); }],
    [8, (k) => { const [x, y, z] = spot(k); branches(coral, rnd, x, y, z, k * 1.4, pick(rnd, [...TANS, ...GOLDS, ...TANS, ...BROWNS, ...BLUES]), false); }],
    [5, (k) => { const [x, y, z] = spot(k * 0.6); seaFan(coral, rnd, x, y, z, k * 1.3, pick(rnd, [...PURPLES, ...PURPLES, 0x8a5a30])); }],
    [4, (k) => { const [x, y, z] = spot(k * 0.6); seaRod(coral, rnd, x, y, z, k * 1.4, pick(rnd, [0x5a4030, 0x6a4a3a, 0x4e3a44])); }],
    [4, (k) => { const [x, y, z] = spot(k * 0.7); sponge(coral, rnd, x, y, z, k * 0.8, pick(rnd, [0x5a3a5e, 0x7a4a2a, 0x8a7a3a, 0x6a3a3a]), rnd() < 0.3 ? 1 : 3); }],
  ];
  for (const [n, make] of kinds) for (let i = 0; i < n; i++) make(k0 * (0.4 + rnd() * 0.4));
  const rocks = new THREE.Mesh(rock.build(), rockMaterial());
  paintedFirst(rocks);
  rocks.name = 'structure:reef-rock';
  const cg = coral.build({ sway: true, pat: true });
  // (its skin is painted in spare moments; until then it is plain)
  const live = new THREE.Mesh(cg, coralMaterial());
  live.name = 'structure:coral';
  return { meshes: [rocks, live], tall: Math.max(cg.boundingBox!.max.y, ...mounds.map((m) => m.top)) };
}
