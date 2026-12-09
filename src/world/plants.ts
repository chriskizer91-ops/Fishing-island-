/**
 * Plants and rocks, all made from simple shapes in code.
 *
 * The coconut palm, its fronds, the sea-grape bush, the beach grass, the
 * boulder and the "leaves sway in the breeze" trick are brought over from the
 * sailboat game (Sandcastle Cays, `src/render/scenery.ts`).
 *
 * New for the fishing game (at the bottom of the file): a mangrove standing
 * on its arching roots, and the lumpy tree crowns the far jungle is built
 * from.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { mergeGeometries } from './sky';
import { Noise2D } from './noise';

/** The sailboat game's plant and rock colours. */
const PALETTE = {
  rock: 0xc2b7a0,
  rockDark: 0x857a69,
  grass: 0x6fae4a,
  grassDark: 0x4f8f36,
  leaf: 0x4f9d3c,
  leafLight: 0x86c45a,
  trunk: 0x8b7257,
  coconut: 0x7a5a32,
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

/** A rock's rough shape (an ellipsoid), so the water knows how shallow it is above it. */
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

function withSway(g: THREE.BufferGeometry, swayFn: (x: number, y: number, z: number) => number): THREE.BufferGeometry {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const s = new Float32Array(pos.count);
  for (let v = 0; v < pos.count; v++) s[v] = swayFn(pos.getX(v), pos.getY(v), pos.getZ(v));
  g.setAttribute('sway', new THREE.BufferAttribute(s, 1));
  return g;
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

/** One palm frond: a drooping rib with saw-toothed leaflets. */
export function frond(length: number, droop: number, rand: () => number): THREE.BufferGeometry {
  const segs = 14;
  const pos: number[] = [];
  const idx: number[] = [];
  const cols: number[] = [];
  const leaf = rgb(PALETTE.leaf);
  const leafLight = rgb(PALETTE.leafLight);
  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    const x = t * length;
    const y = Math.sin(t * Math.PI * 0.55) * length * 0.25 - t * t * droop;
    // Leaflets: wide in the middle, jagged edge.
    const w = Math.sin(Math.PI * Math.min(1, t * 1.15)) * length * 0.2 * (s % 2 === 0 ? 1 : 0.62);
    const fold = w * 0.35;
    pos.push(x, y + fold, -w, x, y, 0, x, y + fold, w);
    const k = 0.35 + 0.65 * t;
    for (let c = 0; c < 3; c++) {
      const col: [number, number, number] = [0, 0, 0];
      for (let q = 0; q < 3; q++) col[q] = leaf[q] + (leafLight[q] - leaf[q]) * (c === 1 ? k * 0.6 : k);
      cols.push(...col);
    }
  }
  for (let s = 0; s < segs; s++) {
    const a = s * 3;
    const b = a + 3;
    idx.push(a, a + 1, b, a + 1, b + 1, b, a + 1, a + 2, b + 1, a + 2, b + 2, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  void rand;
  return g;
}

/** A coconut palm, curving up from (0,0,0) and leaning toward +x. */
export function palm(height: number, lean: number, rand: () => number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trunkCol = rgb(PALETTE.trunk);
  // Curved, ringed trunk.
  const pts: THREE.Vector3[] = [];
  for (let s = 0; s <= 16; s++) {
    const t = s / 16;
    pts.push(new THREE.Vector3(lean * height * t * t, height * t, 0));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const trunk = new THREE.TubeGeometry(curve, 16, 0.12, 7, false);
  const tp = trunk.getAttribute('position') as THREE.BufferAttribute;
  for (let v = 0; v < tp.count; v++) {
    const y = tp.getY(v);
    const t = y / height;
    const ring = 1 + 0.08 * Math.max(0, Math.sin(y * 9));
    const taper = 1.35 - 0.5 * t;
    const c = curve.getPoint(Math.max(0, Math.min(1, t)));
    tp.setX(v, c.x + (tp.getX(v) - c.x) * taper * ring);
    tp.setZ(v, c.z + (tp.getZ(v) - c.z) * taper * ring);
  }
  trunk.computeVertexNormals();
  paint(trunk, (_x, y) => {
    const k = 0.85 + 0.15 * Math.sin(y * 9);
    return [trunkCol[0] * k, trunkCol[1] * k, trunkCol[2] * k];
  });
  withSway(trunk, (_x, y) => Math.max(0, y / height - 0.6) * 0.8);
  trunk.deleteAttribute('uv');
  parts.push(trunk);
  const top = curve.getPoint(1);
  // Fronds radiating from the crown.
  const count = 9 + Math.floor(rand() * 3);
  for (let f = 0; f < count; f++) {
    const len = 2.1 + rand() * 0.8;
    const g = frond(len, 0.9 + rand() * 0.7, rand);
    g.rotateZ(-0.15 + rand() * 0.5);
    g.rotateY((f / count) * Math.PI * 2 + rand() * 0.3);
    g.translate(top.x, top.y, top.z);
    withSway(g, (x, _y, z) => Math.min(1.4, Math.hypot(x - top.x, z - top.z) * 0.55));
    parts.push(g);
  }
  // Coconuts: a bunch of 3-5 green, olive and brown nuts hanging under the crown, among the
  // frond bases. Their sizes and colours come from the palm's own size, not from `rand`, so
  // the islands' plants and rocks stay exactly where they were.
  const seed = Math.floor(height * 997 + lean * 7919);
  const pick = (k: number): number => {
    const s = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453;
    return s - Math.floor(s);
  };
  const nuts = 3 + Math.floor(pick(1) * 2.999);
  const nutCols = [rgb(0x6f8a2e), rgb(0x85862f), rgb(PALETTE.coconut)];
  for (let c = 0; c < nuts; c++) {
    const r = 0.1 + 0.03 * pick(10 + c);
    const g = new THREE.SphereGeometry(r, 7, 5);
    g.deleteAttribute('uv');
    g.scale(1, 1.15, 1); // a little egg-shaped, hanging stem-up
    const a = (c / nuts) * Math.PI * 2 + pick(20 + c) * 0.9;
    const out = 0.12 + 0.06 * pick(30 + c);
    const drop = 0.17 + 0.08 * pick(40 + c) + (c % 2) * 0.07;
    const cy = top.y - drop;
    g.translate(top.x + Math.cos(a) * out, cy, top.z + Math.sin(a) * out);
    const t = pick(50 + c);
    const col = nutCols[t < 0.45 ? 0 : t < 0.8 ? 1 : 2];
    // lighter on top where the sun catches it, darker underneath
    paint(g, (_x, y) => {
      const k = 0.72 + 0.32 * Math.min(1, Math.max(0, (y - cy) / (2.3 * r) + 0.5));
      return [col[0] * k, col[1] * k, col[2] * k];
    });
    withSway(g, () => 0.4);
    parts.push(g);
  }
  return mergeWithSway(parts);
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

/** A sea-grape bush: a cluster of round leafy blobs. */
export function bush(rand: () => number, size: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const n = 5 + Math.floor(rand() * 4);
  const a = rgb(PALETTE.grassDark);
  const b = rgb(PALETTE.leafLight);
  for (let k = 0; k < n; k++) {
    const ico = new THREE.IcosahedronGeometry(size * (0.45 + rand() * 0.35), 1);
    ico.deleteAttribute('normal');
    ico.deleteAttribute('uv');
    const g = mergeVertices(ico);
    // Leafy lumps, then smooth shading so it reads as foliage, not facets.
    const gp = g.getAttribute('position') as THREE.BufferAttribute;
    const seed = rand() * 100;
    for (let v = 0; v < gp.count; v++) {
      const x = gp.getX(v);
      const y = gp.getY(v);
      const z = gp.getZ(v);
      const k = 1 + 0.12 * Math.sin(x * 9 + seed) * Math.sin(z * 8 - seed) + 0.06 * Math.sin(y * 13 + seed);
      gp.setXYZ(v, x * k, y * k * 0.85, z * k);
    }
    g.computeVertexNormals();
    const ang = rand() * Math.PI * 2;
    const r = rand() * size * 0.7;
    g.translate(Math.cos(ang) * r, size * (0.25 + rand() * 0.45), Math.sin(ang) * r);
    const t = rand();
    paint(g, (_x, y) => {
      const k2 = Math.min(1, Math.max(0, y / (size * 1.3))) * 0.6 + t * 0.4;
      return [a[0] + (b[0] - a[0]) * k2, a[1] + (b[1] - a[1]) * k2, a[2] + (b[2] - a[2]) * k2];
    });
    withSway(g, (_x, y) => Math.max(0, y) * 0.25);
    parts.push(g);
  }
  return mergeWithSway(parts);
}

/** Tufts of beach grass. */
export function grassTuft(rand: () => number): THREE.BufferGeometry {
  const pos: number[] = [];
  const cols: number[] = [];
  const g1 = rgb(PALETTE.grass);
  const g2 = rgb(PALETTE.leafLight);
  const blades = 7 + Math.floor(rand() * 5);
  for (let b = 0; b < blades; b++) {
    const ang = rand() * Math.PI * 2;
    const h = 0.25 + rand() * 0.3;
    const lean = 0.08 + rand() * 0.12;
    const bx = Math.cos(ang) * 0.04;
    const bz = Math.sin(ang) * 0.04;
    const px = -Math.sin(ang) * 0.015;
    const pz = Math.cos(ang) * 0.015;
    pos.push(bx - px, 0, bz - pz, bx + px, 0, bz + pz, bx + Math.cos(ang) * lean, h, bz + Math.sin(ang) * lean);
    cols.push(...g1, ...g1, ...g2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.computeVertexNormals();
  withSway(g, (_x, y) => y * 1.5);
  return g;
}


// ---------------------------------------------------------------------------
// New for the fishing game
// ---------------------------------------------------------------------------

/**
 * A mangrove: a low, dark, glossy-leaved crown standing over the water on a
 * cage of arching roots. Its foot is at (0, 0, 0); the roots reach down to
 * about half a metre below that, so it can stand in the shallows.
 */
export function mangrove(rand: () => number, size: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const rootCol = rgb(0x6b5a48);
  const rootDark = rgb(0x3d342b);
  const crownY = size * 0.55;
  // Arching prop roots: each leaves the trunk part-way up and curves out and down into the water.
  const roots = 9 + Math.floor(rand() * 5);
  for (let r = 0; r < roots; r++) {
    const ang = (r / roots) * Math.PI * 2 + rand() * 0.5;
    const reach = size * (0.35 + rand() * 0.4);
    const from = crownY * (0.45 + rand() * 0.5);
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s <= 5; s++) {
      const t = s / 5;
      // out quickly, then down: a quarter-circle arch
      const out = Math.sin(t * Math.PI * 0.5) * reach;
      const y = from - (1 - Math.cos(t * Math.PI * 0.5)) * (from + 0.55);
      pts.push(new THREE.Vector3(Math.cos(ang) * out, y, Math.sin(ang) * out));
    }
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 5, size * 0.022 + 0.02, 4, false);
    tube.deleteAttribute('uv');
    paint(tube, (_x, y) => {
      const k = Math.min(1, Math.max(0, y / crownY + 0.3));
      return [rootDark[0] + (rootCol[0] - rootDark[0]) * k, rootDark[1] + (rootCol[1] - rootDark[1]) * k, rootDark[2] + (rootCol[2] - rootDark[2]) * k];
    });
    withSway(tube, () => 0);
    parts.push(tube);
  }
  // A short twisted trunk up into the leaves.
  const trunk = new THREE.CylinderGeometry(size * 0.035 + 0.03, size * 0.05 + 0.04, crownY, 6);
  trunk.deleteAttribute('uv');
  trunk.translate(0, crownY * 0.6, 0);
  paint(trunk, () => rootCol);
  withSway(trunk, () => 0);
  parts.push(trunk);
  // The crown: wide, low, dark green lumps.
  const a = rgb(0x2f5a2c);
  const b = rgb(0x5f9a45);
  const lumps = 6 + Math.floor(rand() * 4);
  for (let k = 0; k < lumps; k++) {
    const rad = size * (0.3 + rand() * 0.22);
    const ico = new THREE.IcosahedronGeometry(rad, 1);
    ico.deleteAttribute('normal');
    ico.deleteAttribute('uv');
    const g = mergeVertices(ico);
    const gp = g.getAttribute('position') as THREE.BufferAttribute;
    const seed = rand() * 100;
    for (let v = 0; v < gp.count; v++) {
      const x = gp.getX(v);
      const y = gp.getY(v);
      const z = gp.getZ(v);
      const kk = 1 + 0.14 * Math.sin((x / rad) * 5 + seed) * Math.sin((z / rad) * 4 - seed);
      gp.setXYZ(v, x * kk, y * kk * 0.62, z * kk);
    }
    g.computeVertexNormals();
    const ang = rand() * Math.PI * 2;
    const r = rand() * size * 0.5;
    const cy = crownY + size * (0.12 + rand() * 0.3);
    g.translate(Math.cos(ang) * r, cy, Math.sin(ang) * r);
    const t = rand();
    paint(g, (_x, y) => {
      const k2 = Math.min(1, Math.max(0, (y - cy) / rad + 0.45)) * 0.7 + t * 0.3;
      return [a[0] + (b[0] - a[0]) * k2, a[1] + (b[1] - a[1]) * k2, a[2] + (b[2] - a[2]) * k2];
    });
    withSway(g, (_x, y) => Math.max(0, y - crownY) * 0.12);
    parts.push(g);
  }
  return mergeWithSway(parts);
}

/** Jungle greens, darkest to lightest: a crown is shaded from the first (underneath) toward one of the others (on top). */
const JUNGLE = [0x16301a, 0x2c5a26, 0x3f7a2e, 0x5a9238, 0x7aa644];

/**
 * One tree crown of the far jungle: a lumpy ball, dark underneath and lit on
 * top. `detail` 1 is for trees a few hundred metres off, 0 for the haze.
 */
export function jungleCrown(rand: () => number, radius: number, detail: number): THREE.BufferGeometry {
  const ico = new THREE.IcosahedronGeometry(1, detail);
  ico.deleteAttribute('normal');
  ico.deleteAttribute('uv');
  const g = mergeVertices(ico);
  const gp = g.getAttribute('position') as THREE.BufferAttribute;
  const seed = rand() * 100;
  const squash = 0.55 + rand() * 0.3;
  const wide = 0.9 + rand() * 0.35;
  for (let v = 0; v < gp.count; v++) {
    const x = gp.getX(v);
    const y = gp.getY(v);
    const z = gp.getZ(v);
    const k = 1 + 0.2 * Math.sin(x * 4.1 + seed) * Math.sin(z * 3.7 - seed) + 0.1 * Math.sin(y * 6 + seed * 2);
    gp.setXYZ(v, x * k * radius * wide, y * k * radius * squash, z * k * radius * wide);
  }
  g.computeVertexNormals();
  const dark = rgb(JUNGLE[0]);
  const light = rgb(JUNGLE[1 + Math.floor(rand() * 3.999)]);
  const h = radius * squash;
  paint(g, (_x, y) => {
    const k = Math.min(1, Math.max(0, y / h * 0.6 + 0.55));
    return [dark[0] + (light[0] - dark[0]) * k, dark[1] + (light[1] - dark[1]) * k, dark[2] + (light[2] - dark[2]) * k];
  });
  return g;
}
