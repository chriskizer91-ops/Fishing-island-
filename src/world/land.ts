/**
 * The land of each place: the home sandbar island, the jungle banks of the
 * river, the jungle ring round the lake, and the far jungle shore seen from
 * the island.
 *
 * The sand and the way its mesh is built (fine where you stand, coarser out
 * under the sea) follow the sailboat game's island (Sandcastle Cays,
 * `src/render/island.ts` and `scenery.ts`), and so do the boulders. The shape
 * of the island, its plants and the jungle are new for the fishing game,
 * made to look real after photographs of tropical rivers and beaches (the
 * plants are built in `plants.ts` from the leaf picture in `leaves.ts`).
 *
 * Each place's plants are one mesh and one drawing call: on the island
 * everything that grows or lies on the sand, and a jungle shore however long.
 * Trees near the angler get more cards than those in the haze.
 *
 * Everything here is fixed once built: only the leaves sway.
 */
import * as THREE from 'three';
import { Noise2D, mulberry32, smoothstep } from './noise';
import { SeaFloorMap } from './ocean';
import { CLUMPS, foliageMaterial, PLAIN, uvIn } from './leaves';
import { boulder, driftwood, rgb, fallenNut, grassTuft, jungleTree, mangrove, Mesher, palmTree, seaGrape, shell, vines, type C3, type TreeKind } from './plants';
import { createSandMaterial, type SandUniforms } from './sandMaterial';

/** One place's land, ready to add to the scene. */
export interface Land {
  group: THREE.Group;
  /** Things too far away to matter under the water or in shadows (hidden while the under-water picture is drawn). */
  far: THREE.Object3D[];
  /** Map of the sea floor for the water (null = deep water everywhere). */
  floor: SeaFloorMap | null;
  /** Height of the land at (x, z), or null where there is water. */
  groundHeight(x: number, z: number): number | null;
  /** Height of the bottom under the water at (x, z), where it is near enough to matter (left out = deep everywhere). */
  bottom?(x: number, z: number): number | null;
  dispose(): void;
}

/** What the land builders share: the clock for swaying leaves and the sand's settings. */
export interface LandShared {
  time: { value: number };
  sand: SandUniforms;
}

function disposeGroup(group: THREE.Group): void {
  const mats = new Set<THREE.Material>();
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.geometry.dispose();
      mats.add(m.material as THREE.Material);
    }
  });
  for (const m of mats) m.dispose();
}

// ---------------------------------------------------------------------------
// Home: a sandbar island at the river mouth
// ---------------------------------------------------------------------------

/** The water's edge crosses in front of the angler (who stands at 0, 0 facing -z) this far out. */
const SHORE_Z = -1.3;
const HOME = { cx: 1.5, a: 36, b: 15, cz: 0 };

/**
 * Roughly how many metres (x, z) is inside the island's shoreline; negative
 * out to sea. The island is a long low sandbar lying across behind the
 * angler, its two ends curving a little forward round a shallow cove.
 */
function homeInside(x: number, z: number): number {
  const zc = HOME.cz - 0.0075 * x * x;
  const u = (x - HOME.cx) / HOME.a;
  const v = (z - zc) / HOME.b;
  const r = Math.hypot(u, v);
  const ang = Math.atan2(v, u);
  const edge = 1 + 0.07 * Math.sin(ang * 3 + 0.6) + 0.04 * Math.sin(ang * 5 + 2.1);
  return (edge - r) * HOME.b * (1 + (0.6 * Math.abs(u)) / (r + 1e-3));
}
// Slide the island back until its shoreline passes just in front of the angler.
{
  let lo = 4;
  let hi = 30;
  for (let i = 0; i < 40; i++) {
    HOME.cz = (lo + hi) / 2;
    if (homeInside(0, SHORE_Z) > 0) lo = HOME.cz;
    else hi = HOME.cz;
  }
}

const dunes = new Noise2D(31);

/** Height of the island and the sea floor round it (metres; the water is at 0). */
export function homeHeight(x: number, z: number): number {
  const s = homeInside(x, z);
  if (s >= 0) {
    // A gentle beach rising to low dunes about two metres high.
    let h = 2.0 * (1 - Math.exp(-s / 14));
    h += 0.3 * dunes.fbm(x * 0.08, z * 0.08, 3) * smoothstep(2.5, 9, s);
    return h;
  }
  // Under water: a shelving beach, then a drop into the channel, deep enough
  // for fish two metres down a few metres from the angler's feet.
  const d = -s;
  const h = -(5 * (1 - Math.exp(-d / 8)) + 0.2 * d) * (0.45 + 0.55 * smoothstep(0, 2.5, d));
  return Math.max(-26, h);
}

/** Grid lines: evenly spaced inside [innerMin, innerMax], then wider and wider apart outside (from the sailboat game). */
function axisCoords(innerMin: number, innerMax: number, step: number, outer: number, growth: number): number[] {
  const out: number[] = [];
  for (let v = innerMin; v <= innerMax + 1e-6; v += step) out.push(v);
  let s = step;
  let v = out[out.length - 1];
  const end = v + outer;
  while (v < end) {
    s *= growth;
    v += s;
    out.push(v);
  }
  s = step;
  v = innerMin;
  const neg: number[] = [];
  while (v > innerMin - outer) {
    s *= growth;
    v -= s;
    neg.push(v);
  }
  return [...neg.reverse(), ...out];
}

function homeGround(shared: LandShared): THREE.Mesh {
  const xs = axisCoords(-46, 50, 0.7, 115, 1.22);
  const zs = axisCoords(-12, 38, 0.7, 115, 1.22);
  const nx = xs.length;
  const nz = zs.length;
  const pos = new Float32Array(nx * nz * 3);
  const nrm = new Float32Array(nx * nz * 3);
  const attr = new Uint8Array(nx * nz * 4);
  const tint = new Float32Array(nx * nz * 4);
  const grass = rgb(0x6fae4a);
  const grassDark = rgb(0x4f8f36);
  const patch = new Noise2D(77);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x = xs[i];
      const z = zs[j];
      const v = i + j * nx;
      const h = homeHeight(x, z);
      const e = 0.3;
      const hx = homeHeight(x + e, z) - homeHeight(x - e, z);
      const hz = homeHeight(x, z + e) - homeHeight(x, z - e);
      const l = Math.hypot(hx, 2 * e, hz);
      pos.set([x, h, z], v * 3);
      nrm.set([-hx / l, (2 * e) / l, -hz / l], v * 3);
      // How wet the sand is: soaked under water, damp just above it, dry up the beach.
      attr.set([h <= 0 ? 255 : 20 + 200 * (1 - smoothstep(0, 0.42, h)), 150, 240, 0], v * 4);
      // Beach grass creeps over the tops of the dunes, in patches.
      const n = patch.fbm(x * 0.22, z * 0.22, 3) * 0.5 + 0.5;
      const g = smoothstep(1.0, 1.45, h + (n - 0.5) * 0.9);
      const c = n > 0.5 ? grass : grassDark;
      tint.set([c[0], c[1], c[2], g * 0.85], v * 4);
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = i + j * nx;
      idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('sandAttr', new THREE.BufferAttribute(attr, 4, true));
  g.setAttribute('landTint', new THREE.BufferAttribute(tint, 4));
  g.setIndex(new THREE.Uint32BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  const mesh = new THREE.Mesh(g, createSandMaterial(true, shared.sand).material);
  mesh.name = 'home island ground';
  mesh.receiveShadow = true;
  return mesh;
}

/** The camera keeps out of these: he stands at (0, 0) and the view while he fishes is behind him, up to about 10 m back. */
const clearOfView = (x: number, z: number, m: number): boolean => Math.abs(x) > m || z > 13;

/**
 * Everything that grows or lies on the island, in one mesh: a grove of coconut palms along the top of the beach
 * leaning out toward the water, sea-grape bushes and dune grass under them, a few small trees further in, driftwood,
 * fallen nuts, shells and pebbles at the tide line, mangroves at the two ends, and boulders on the left.
 */
function homePlants(shared: LandShared): THREE.Mesh {
  const rand = mulberry32(2026);
  const m = new Mesher();
  /** Pick a spot on the island that passes `ok` (tries until it finds one). */
  const spot = (ok: (x: number, z: number, inside: number) => boolean): [number, number] => {
    for (let n = 0; n < 400; n++) {
      const x = -40 + rand() * 82;
      const z = -10 + rand() * 46;
      if (ok(x, z, homeInside(x, z))) return [x, z];
    }
    return [20, 14];
  };
  /** Which way is out to sea from (x, z): away from the middle of the island. */
  const seaward = (x: number, z: number): number => Math.atan2(z - (HOME.cz - 0.0075 * x * x), (x - HOME.cx) * 0.4);

  // A few small broad-leaved trees in the middle of the island, behind the palms.
  for (let t = 0; t < 9; t++) {
    const [x, z] = spot((px, pz, s) => s > 9 && clearOfView(px, pz, 10));
    const h = 4 + rand() * 2.5;
    jungleTree(m, rand, x, homeHeight(x, z), z, { kind: rand() < 0.6 ? 'big' : 'fine', height: h, radius: 2.2 + rand() * 1.4, lean: [0, 0], detail: 2, tint: [0.85 + rand() * 0.3, 0.95, 0.75], trunk: true, cards: 7 });
  }
  // Coconut palms, leaning their own ways but mostly out over the beach.
  const palms: [number, number][] = [];
  for (let p = 0; p < 22; p++) {
    const [x, z] = spot((px, pz, s) => s > 4 && clearOfView(px, pz, 7) && palms.every(([qx, qz]) => Math.hypot(px - qx, pz - qz) > 3.6));
    palms.push([x, z]);
    const yaw = seaward(x, z) + (rand() - 0.5) * 1.6;
    palmTree(m, rand, x, homeHeight(x, z) - 0.1, z, { height: 7 + rand() * 5, lean: 0.05 + rand() * 0.3, yaw, detail: 2 });
    // nuts fallen round its foot
    for (let c = Math.floor(rand() * 3.5); c > 0; c--) {
      const a = rand() * 6.28, d = 0.6 + rand() * 2;
      const nx = x + Math.cos(a) * d, nz = z + Math.sin(a) * d;
      if (homeInside(nx, nz) > 1.5) fallenNut(m, rand, nx, homeHeight(nx, nz), nz);
    }
  }
  // Sea-grape bushes along the top of the beach.
  for (let b = 0; b < 24; b++) {
    const [x, z] = spot((px, pz, s) => s > 3.5 && clearOfView(px, pz, 5.5));
    seaGrape(m, rand, x, homeHeight(x, z) - 0.1, z, 0.8 + rand() * 0.9);
  }
  // Tufts of dune grass.
  for (let t = 0; t < 120; t++) {
    const [x, z] = spot((px, pz, s) => s > 2.2 && clearOfView(px, pz, 2));
    grassTuft(m, rand, x, homeHeight(x, z), z, 0.45 + rand() * 0.4);
  }
  // Driftwood above the tide line.
  for (let d = 0; d < 6; d++) {
    const [x, z] = spot((px, pz, s) => s > 0.8 && s < 4.5 && clearOfView(px, pz, 2.5));
    driftwood(m, rand, x, z, 1.4 + rand() * 2.6, homeHeight);
  }
  // Shells and pebbles where the waves leave them.
  for (let k = 0; k < 70; k++) {
    const [x, z] = spot((px, pz, s) => s > -0.4 && s < 2.2 && Math.abs(px) < 26);
    shell(m, rand, x, homeHeight(x, z), z);
  }
  // A few mangroves with their feet in the water, at the two ends of the island and round the back.
  for (let k = 0; k < 7; k++) {
    const [x, z] = spot((px, pz, s) => s > -1.1 && s < 0.6 && (Math.abs(px) > 22 || pz > 24));
    mangrove(m, rand, x, Math.max(homeHeight(x, z), -0.25) + 0.2, z, 2.6 + rand() * 1.6);
  }
  // A few weathered boulders at the left end of the beach.
  for (let r = 0; r < 6; r++) {
    const [x, z] = spot((px, pz, s) => s > -0.6 && s < 3 && px < -17 && pz < 14);
    const size = 0.35 + rand() * 0.7;
    const g = boulder(rand, size, 2);
    g.rotateY(rand() * Math.PI * 2);
    g.translate(x, homeHeight(x, z) + size * 0.15, z);
    m.add(g);
    g.dispose();
  }
  const mesh = new THREE.Mesh(m.geometry(), foliageMaterial(shared.time, false));
  mesh.name = 'home island plants';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// ---------------------------------------------------------------------------
// The jungle: a wall of trees along a shoreline
// ---------------------------------------------------------------------------

/** Leaf colours of the jungle's kinds of tree (multiplying the picture's greens): dark, middling, yellow-green, blue-green, olive. */
const GREENS: C3[] = [
  [0.72, 0.85, 0.68],
  [1, 1, 0.82],
  [1.3, 1.22, 0.7],
  [0.78, 0.95, 0.92],
  [1.12, 1.0, 0.66],
];

/** The rows of the jungle from the water's edge back: what grows there, how far in, how high, how big, how far apart. */
interface Row {
  kinds: TreeKind[];
  off: [number, number];
  height: [number, number];
  radius: [number, number];
  every: number;
  /** How far the crowns reach out over the water. */
  reach: [number, number];
  trunk: number;
}
const ROWS: Row[] = [
  // bushes and small trees at the water's edge, spilling out over it
  { kinds: ['bush'], off: [-0.5, 2.5], height: [1.8, 4.2], radius: [3, 4.6], every: 4.2, reach: [0.8, 2.8], trunk: 0 },
  // the front trees, many leaning out over the water, a pale trunk showing here and there
  { kinds: ['broad', 'broad', 'big', 'fine'], off: [4, 9], height: [7.5, 11], radius: [3.8, 5.6], every: 6.5, reach: [0.5, 3.5], trunk: 0.35 },
  { kinds: ['broad', 'big', 'fine'], off: [11, 18], height: [12, 17], radius: [6, 8.5], every: 6.3, reach: [0, 1], trunk: 0 },
  { kinds: ['broad', 'broad', 'fine'], off: [21, 30], height: [15, 26], radius: [7, 10.5], every: 7.5, reach: [0, 0], trunk: 0 },
  // now and then a giant stands clear above the rest
  { kinds: ['emergent'], off: [14, 24], height: [27, 35], radius: [9, 12], every: 60, reach: [0, 0], trunk: 1 },
];

/** How much a tree this far from the angler is worth drawing: 2 near, 1 further, 0 in the haze. */
const detailAt = (d: number): number => (d < 280 ? 2 : d < 520 ? 1 : 0);

/**
 * A jungle shoreline following `path` (points x, z along the water's edge). Inland is whichever side is away from
 * the middle of the map, where the angler is. A tall uneven wall of trees of many kinds standing at the water's edge,
 * palms among them, creepers hanging to the water, a mud bank at their foot and deep shade between the trunks.
 */
function jungleBand(paths: [number, number][][], seed: number, time: { value: number }): THREE.Mesh {
  const m = new Mesher();
  paths.forEach((path, i) => shoreline(m, path, seed + i));
  const mesh = new THREE.Mesh(m.geometry(), foliageMaterial(time, true));
  mesh.name = 'jungle';
  return mesh;
}

function shoreline(m: Mesher, path: [number, number][], seed: number): void {
  const rand = mulberry32(seed);
  const lens = [0];
  for (let i = 1; i < path.length; i++) lens.push(lens[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const total = lens[lens.length - 1];
  /** The point `d` metres along the shoreline, pushed `off` metres inland, and which way inland is. */
  const at = (d: number, off: number): [number, number, number, number] => {
    let i = 1;
    while (i < path.length - 1 && lens[i] < d) i++;
    const t = (d - lens[i - 1]) / Math.max(1e-6, lens[i] - lens[i - 1]);
    const x = path[i - 1][0] + (path[i][0] - path[i - 1][0]) * t;
    const z = path[i - 1][1] + (path[i][1] - path[i - 1][1]) * t;
    let nx = -(path[i][1] - path[i - 1][1]);
    let nz = path[i][0] - path[i - 1][0];
    const l = Math.hypot(nx, nz) || 1;
    nx /= l;
    nz /= l;
    if (nx * x + nz * z < 0) {
      nx = -nx;
      nz = -nz;
    }
    return [x + nx * off, z + nz * off, nx, nz];
  };
  const pick = <T>(a: T[]): T => a[Math.floor(rand() * a.length)];
  const span = (r: [number, number]): number => r[0] + rand() * (r[1] - r[0]);
  const patch = new Noise2D(seed + 5);

  for (const row of ROWS) {
    for (let d = rand() * row.every; d < total; ) {
      const [x0, z0] = at(d, 0);
      const detail = detailAt(Math.hypot(x0, z0));
      // (far off, fewer and bigger trees: the haze hides the difference)
      const thin = detail === 0 ? 1.3 : 1;
      d += row.every * thin * (0.7 + rand() * 0.6);
      if (detail === 0 && row.kinds[0] === 'bush' && rand() < 0.5) continue;
      const [x, z, nx, nz] = at(d, span(row.off));
      const kind = pick(row.kinds);
      const radius = span(row.radius) * (detail === 0 ? 1.3 : 1);
      const reach = span(row.reach);
      // some stretches of the shore are yellower or bluer than others, and every tree differs a little from the next
      const g = GREENS[Math.floor(Math.abs(patch.noise(d * 0.004, seed) * 2.2 + rand() * 2.6)) % GREENS.length];
      const k = 0.85 + rand() * 0.3;
      const flush = rand() < 0.025 ? ([1.5, 0.95, 0.62] as C3) : null; // a tree in new reddish leaf
      jungleTree(m, rand, x, row.kinds[0] === 'bush' ? 0.2 : 1.1, z, {
        kind,
        height: span(row.height),
        radius,
        lean: [-nx * reach, -nz * reach],
        detail,
        tint: flush ?? [g[0] * k, g[1] * k, g[2] * k],
        trunk: (detail >= 2 || kind === 'emergent') && rand() < row.trunk,
        buttress: kind !== 'bush' && row.off[0] < 10 && rand() < 0.3,
        // (the trees at the front are the ones you look at: elsewhere a few cards fewer do)
        cards: detail >= 2 ? (row === ROWS[1] ? 5 : row === ROWS[0] ? 4 : 3) : 3,
      });
      // creepers hanging from the front trees down to the water
      if (detail >= 2 && row.kinds.length === 4 && rand() < 0.4) {
        const [vx, vz] = at(d, -reach + 1);
        vines(m, vx, vz, 6 + rand() * 4, 0.4 + rand() * 1.5, 1.4 + rand() * 1.8, [-nx, -nz], [1.1, 1.15, 0.9]);
      }
    }
  }
  // palms scattered among the trees, some leaning far out over the water, a few standing above the canopy
  for (let d = rand() * 20; d < total; d += 25 + rand() * 35) {
    const [x0, z0] = at(d, 0);
    const detail = detailAt(Math.hypot(x0, z0) + 30);
    if (detail === 0 && rand() < 0.5) continue;
    const off = rand() < 0.35 ? rand() * 3 : 4 + rand() * 14;
    const [x, z, nx, nz] = at(d, off);
    palmTree(m, rand, x, 1, z, { height: 9 + rand() * 10 + off * 0.4, lean: off < 3 ? 0.2 + rand() * 0.35 : rand() * 0.15, yaw: Math.atan2(-nz, -nx) + (rand() - 0.5), detail: Math.max(0, detail - 1), frond: 4 + rand() });
  }

  // Deep shade between the trunks behind the first trees, so no daylight shows through the jungle: two hedges of
  // dark leafy cards (a ragged top, not a wall's straight one) with a low dark strip at their foot.
  for (const [off, high] of [[9, 9], [19, 15]]) {
    for (let d = rand() * 4; d < total; d += 5 + rand() * 3) {
      const [x, z, nx, nz] = at(d, off + rand() * 3);
      const w = 9 + rand() * 4, h = high * (0.75 + rand() * 0.5), base = m.count, k = 0.3 + rand() * 0.15;
      for (let j = 0; j <= 1; j++) for (let i = 0; i <= 1; i++) {
        const s = (i - 0.5) * w;
        m.vert([x - nz * s, -1 + h * j, z + nx * s], [-nx * 0.7, 0.7, -nz * 0.7], uvIn(CLUMPS[1], i, 0.1 + 0.9 * j), [0.6 * k, 0.75 * k, 0.55 * k]);
      }
      m.quad(base, base + 1, base + 3, base + 2);
    }
  }
  // The bank itself: mud at the water's edge (wet and dark, drier and paler above, sandy in places).
  const strips: [number, number][][] = [
    [[-3, -0.8], [-0.5, 0.15], [1.5, 0.75], [5, 1.25]],
    [[10, 0], [10.5, 2.5]],
  ];
  const n = Math.ceil(total / 8);
  for (const [si, strip] of strips.entries()) {
    const base = m.count;
    for (let i = 0; i <= n; i++) {
      const d = (i / n) * total;
      const sandy = smoothstep(0.25, 0.55, patch.noise(d * 0.012, 3.3) * 0.5 + 0.5);
      for (const [j, [off, y0]] of strip.entries()) {
        const [x, z, nx, nz] = at(d, off);
        let y = y0;
        let c: C3;
        if (si === 0) {
          const wet: C3 = [0.07, 0.055, 0.035], dry: C3 = [0.17 + 0.2 * sandy, 0.13 + 0.13 * sandy, 0.075 + 0.07 * sandy], grass: C3 = [0.05, 0.075, 0.025];
          c = j === 0 ? wet : j === 1 ? mixC(wet, dry, 0.5) : j === 2 ? dry : grass;
        } else {
          // (the wall's top wanders, and is hidden behind the crowns in front of it)
          if (j === 1) y *= 0.75 + 0.4 * (patch.noise(d * 0.03, si * 7) * 0.5 + 0.5);
          c = [0.018, 0.03, 0.011];
        }
        const nrm: [number, number, number] = si === 0 ? [-nx * 0.35, 1, -nz * 0.35] : [-nx, 0.25, -nz];
        const l = Math.hypot(nrm[0], nrm[1], nrm[2]);
        m.vert([x, y, z], [nrm[0] / l, nrm[1] / l, nrm[2] / l], uvIn(PLAIN, (i % 64) / 64, j / 3), c);
      }
    }
    const w = strip.length;
    for (let i = 0; i < n; i++) for (let j = 0; j < w - 1; j++) m.quad(base + i * w + j, base + (i + 1) * w + j, base + (i + 1) * w + j + 1, base + i * w + j + 1);
  }
}

const mixC = (a: C3, b: C3, t: number): C3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---------------------------------------------------------------------------
// The places
// ---------------------------------------------------------------------------

/** Home island: the sandbar, its plants, and a far jungle shore on the left of the horizon. */
export function buildHome(shared: LandShared): Land {
  const group = new THREE.Group();
  group.name = 'home island';
  const ground = homeGround(shared);
  const plants = homePlants(shared);
  // The mainland: the river's far bank, running away to the left and ahead into the haze.
  const shore = jungleBand(
    [[
      [-560, 330],
      [-420, 90],
      [-340, -130],
      [-265, -320],
      [-150, -470],
      [-10, -610],
      [150, -760],
    ]],
    7,
    shared.time,
  );
  group.add(ground, plants, shore);
  const floor = new SeaFloorMap(homeHeight, 0, 10, 220, 220);
  return {
    group,
    far: [shore],
    floor,
    groundHeight(x, z) {
      const h = homeHeight(x, z);
      return h > 0 ? h : null;
    },
    bottom(x, z) {
      const h = homeHeight(x, z);
      return h < 0 ? h : null;
    },
    dispose() {
      disposeGroup(group);
      floor.dispose();
    },
  };
}

/** How far the river bank is from the middle of the channel at `z` (it wanders a little). */
function bankX(halfWidth: number, z: number, side: number): number {
  return halfWidth + 0.12 * halfWidth * Math.sin(z / 140 + side * 1.7) + 0.05 * halfWidth * Math.sin(z / 57 + side);
}

/** Stands in for the game's clock where a place is built without one (the leaves then keep still). */
const STILL = { value: 0 };

/** A river: open water with a jungle bank far off on each side. */
export function buildRiver(halfWidth: number, shared?: LandShared): Land {
  const group = new THREE.Group();
  group.name = 'river banks';
  const sides = [-1, 1].map((side) => {
    const path: [number, number][] = [];
    for (let z = -760; z <= 760; z += 40) path.push([side * bankX(halfWidth, z, side), z]);
    return path;
  });
  group.add(jungleBand(sides, 11, shared?.time ?? STILL));
  return {
    group,
    far: [...group.children],
    floor: null,
    groundHeight(x, z) {
      return Math.abs(x) > bankX(halfWidth, z, Math.sign(x)) + 3 ? 1.2 : null;
    },
    dispose() {
      disposeGroup(group);
    },
  };
}

/** How far the lake shore is from the middle, looking in direction `ang` (it has bays and points). */
function lakeRadius(radius: number, ang: number): number {
  return radius * (1 + 0.12 * Math.sin(ang * 2 + 1) + 0.08 * Math.sin(ang * 3) + 0.05 * Math.sin(ang * 5 + 2));
}

/** A forest lake: still water with jungle all the way round. */
export function buildLake(radius: number, shared?: LandShared): Land {
  const group = new THREE.Group();
  group.name = 'lake shore';
  const path: [number, number][] = [];
  for (let i = 0; i <= 96; i++) {
    const ang = (i / 96) * Math.PI * 2;
    const r = lakeRadius(radius, ang);
    path.push([Math.cos(ang) * r, Math.sin(ang) * r]);
  }
  group.add(jungleBand([path], 21, shared?.time ?? STILL));
  return {
    group,
    far: [...group.children],
    floor: null,
    groundHeight(x, z) {
      return Math.hypot(x, z) > lakeRadius(radius, Math.atan2(z, x)) + 3 ? 1.2 : null;
    },
    dispose() {
      disposeGroup(group);
    },
  };
}

/** Open water: no land at all. */
export function buildOpenWater(): Land {
  return { group: new THREE.Group(), far: [], floor: null, groundHeight: () => null, dispose() {} };
}
