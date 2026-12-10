/**
 * The land of each place: the home sandbar island, the jungle banks of the
 * river, the jungle ring round the lake, and the far jungle shore seen from
 * the island.
 *
 * The sand and the way its mesh is built (fine where you stand, coarser out
 * under the sea) follow the sailboat game's island (Sandcastle Cays,
 * `src/render/island.ts` and `scenery.ts`); the palms, bushes, grass and
 * rocks are that game's too (see `plants.ts`). The shape of the island and
 * the jungle are new for the fishing game.
 *
 * Everything here is fixed once built: only the leaves sway.
 */
import * as THREE from 'three';
import { Noise2D, mulberry32, smoothstep } from './noise';
import { SeaFloorMap } from './ocean';
import { boulder, bush, grassTuft, jungleCrown, mangrove, mergeWithSway, paint, palm, rgb, swayMaterial } from './plants';
import { createSandMaterial, type SandUniforms } from './sandMaterial';
import { mergeGeometries } from './sky';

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

/**
 * Where the water's edge of the island's front beach is at `x` (its z), or null beyond the ends of the island.
 * The angler walks this line.
 */
export function homeShoreZ(x: number): number | null {
  let inside = HOME.cz - 0.0075 * x * x, outside = inside - 60;
  if (homeInside(x, inside) <= 0) return null;
  for (let i = 0; i < 28; i++) {
    const mid = (inside + outside) / 2;
    if (homeInside(x, mid) > 0) inside = mid;
    else outside = mid;
  }
  return (inside + outside) / 2;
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

/** Turn a plant to face `yaw`, size it, and stand it at (x, y, z). */
function stand(g: THREE.BufferGeometry, x: number, y: number, z: number, yaw: number, scale = 1): THREE.BufferGeometry {
  g.rotateY(yaw);
  if (scale !== 1) g.scale(scale, scale, scale);
  g.translate(x, y, z);
  return g;
}

function homePlants(shared: LandShared): { plants: THREE.Mesh; rocks: THREE.Mesh } {
  const rand = mulberry32(2026);
  const parts: THREE.BufferGeometry[] = [];
  /** Pick a spot on the island that passes `ok` (tries until it finds one). */
  const spot = (ok: (x: number, z: number, inside: number) => boolean): [number, number] => {
    for (let n = 0; n < 400; n++) {
      const x = -40 + rand() * 82;
      const z = -10 + rand() * 46;
      if (ok(x, z, homeInside(x, z))) return [x, z];
    }
    return [20, 14];
  };
  // The middle of the island behind the angler is left open (the camera looks over it).
  const clear = (x: number, z: number, m: number) => Math.abs(x) > m || z > 26;

  // Coconut palms, leaning their own ways.
  const palms: [number, number][] = [];
  for (let p = 0; p < 12; p++) {
    const [x, z] = spot((px, pz, s) => s > 4.5 && clear(px, pz, 8.5) && palms.every(([qx, qz]) => Math.hypot(px - qx, pz - qz) > 4.5));
    palms.push([x, z]);
    const height = 5.5 + rand() * 3.2;
    parts.push(stand(palm(height, 0.1 + rand() * 0.22, rand), x, homeHeight(x, z) - 0.12, z, rand() * Math.PI * 2));
  }
  // Sea-grape bushes along the top of the beach.
  for (let b = 0; b < 16; b++) {
    const [x, z] = spot((px, pz, s) => s > 4 && clear(px, pz, 6.5));
    parts.push(stand(bush(rand, 0.8 + rand() * 0.8), x, homeHeight(x, z) - 0.05, z, rand() * Math.PI * 2));
  }
  // Tufts of beach grass.
  for (let t = 0; t < 110; t++) {
    const [x, z] = spot((px, pz, s) => s > 3 && clear(px, pz, 2.5));
    parts.push(stand(grassTuft(rand), x, homeHeight(x, z) - 0.02, z, rand() * Math.PI * 2, 1.2 + rand() * 0.9));
  }
  // A few mangroves with their feet in the water, at the two ends of the island and round the back.
  for (let m = 0; m < 7; m++) {
    const [x, z] = spot((px, pz, s) => s > -1.1 && s < 0.6 && (Math.abs(px) > 22 || pz > 24));
    parts.push(stand(mangrove(rand, 2.6 + rand() * 1.6), x, Math.max(homeHeight(x, z), -0.25) + 0.2, z, rand() * Math.PI * 2));
  }
  const plants = new THREE.Mesh(mergeWithSway(parts), swayMaterial(shared.time));
  plants.name = 'home island plants';
  plants.castShadow = true;
  plants.receiveShadow = true;
  for (const p of parts) p.dispose();

  // A few weathered boulders at the left end of the beach.
  const rocks: THREE.BufferGeometry[] = [];
  for (let r = 0; r < 6; r++) {
    const [x, z] = spot((px, pz, s) => s > -0.6 && s < 3 && px < -17 && pz < 14);
    const size = 0.35 + rand() * 0.7;
    rocks.push(stand(boulder(rand, size, 2), x, homeHeight(x, z) + size * 0.15, z, rand() * Math.PI * 2));
  }
  const rockMesh = new THREE.Mesh(mergeGeometries(rocks), new THREE.MeshLambertMaterial({ vertexColors: true }));
  rockMesh.name = 'home island rocks';
  rockMesh.castShadow = true;
  rockMesh.receiveShadow = true;
  for (const r of rocks) r.dispose();
  return { plants, rocks: rockMesh };
}

// ---------------------------------------------------------------------------
// The jungle: a wall of tree crowns along a shoreline
// ---------------------------------------------------------------------------

/** The rows of trees, from the water's edge back: how far inland, how big the crowns, how high, how far apart. */
const ROWS = [
  { off: 2, r: [2.6, 4.2], y: [1.8, 3.2], every: 4.5, trunk: 0, front: true },
  { off: 8, r: [4, 6.5], y: [7, 10.5], every: 5.5, trunk: 0.3, front: true },
  { off: 17, r: [5, 8], y: [13, 18], every: 6.5, trunk: 0, front: false },
  { off: 28, r: [6, 9], y: [19, 25], every: 8, trunk: 0, front: false },
  // now and then one giant stands clear above the rest
  { off: 22, r: [6, 9], y: [29, 36], every: 58, trunk: 1, front: true },
];

/**
 * A jungle shoreline following `path` (points x, z along the water's edge).
 * Inland is whichever side is away from the middle of the map, where the
 * angler is.
 */
function jungleBand(path: [number, number][], seed: number, scale = 1): THREE.Mesh {
  const rand = mulberry32(seed);
  const parts: THREE.BufferGeometry[] = [];
  // Lengths along the path, to walk it at an even pace.
  const lens = [0];
  for (let i = 1; i < path.length; i++) lens.push(lens[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const total = lens[lens.length - 1];
  /** The point `d` metres along the shoreline, pushed `off` metres inland. */
  const at = (d: number, off: number): [number, number] => {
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
    return [x + nx * off, z + nz * off];
  };

  const trunkCol = rgb(0x8f8878);
  for (const row of ROWS) {
    for (let d = rand() * row.every; d < total; d += row.every * (0.7 + rand() * 0.6)) {
      const [x, z] = at(d, (row.off + (rand() - 0.5) * 5) * scale);
      const radius = (row.r[0] + rand() * (row.r[1] - row.r[0])) * scale;
      const y = (row.y[0] + rand() * (row.y[1] - row.y[0])) * scale;
      const near = Math.hypot(x, z) < 330;
      const far = Math.hypot(x, z);
      // Rounder crowns where they are close enough to tell.
      const crown = jungleCrown(rand, radius, far < 240 && row.front ? 2 : far < 650 ? 1 : 0);
      crown.translate(x, y, z);
      parts.push(crown);
      // Pale trunks show under some crowns close to the water, and under the giants.
      if ((near || row.trunk === 1) && rand() < row.trunk) {
        const trunk = new THREE.CylinderGeometry(0.28 * scale, 0.42 * scale, y, 5, 1, true);
        trunk.deleteAttribute('uv');
        trunk.translate(x, y / 2, z);
        paint(trunk, (_x, ty) => {
          const k = 0.45 + 0.55 * Math.min(1, ty / 8);
          return [trunkCol[0] * k, trunkCol[1] * k, trunkCol[2] * k];
        });
        parts.push(trunk);
      }
    }
  }

  // The bank itself: a strip of dark mud at the water's edge, and a wall of
  // deep shade behind the first trees so no daylight shows between crowns.
  const mud = rgb(0x4d3f2c);
  const shade = rgb(0x0f2110);
  const strip = (offA: number, yA: number, offB: number, yB: number, colA: number[], colB: number[]) => {
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const n = Math.ceil(total / 24);
    for (let i = 0; i <= n; i++) {
      const d = (i / n) * total;
      const [ax, az] = at(d, offA);
      const [bx, bz] = at(d, offB);
      pos.push(ax, yA, az, bx, yB, bz);
      col.push(...colA, ...colB);
      if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    parts.push(g);
  };
  strip(-1.5, -0.8, 4 * scale, 1.4, mud, shade);
  strip(13 * scale, -0.5, 15 * scale, 13 * scale, shade, shade);

  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  // Far trees fade to a blue-grey a little darker than the sky behind them,
  // so a distant shore stays a shape on the horizon instead of dissolving.
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <fog_fragment>',
      `float jungleFog = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * vec3(0.74, 0.84, 0.92), jungleFog * 0.94);`,
    );
  };
  const mesh = new THREE.Mesh(mergeGeometries(parts), mat);
  for (const p of parts) p.dispose();
  mesh.name = 'jungle';
  return mesh;
}

// ---------------------------------------------------------------------------
// The places
// ---------------------------------------------------------------------------

/** Home island: the sandbar, its plants, and a far jungle shore on the left of the horizon. */
export function buildHome(shared: LandShared): Land {
  const group = new THREE.Group();
  group.name = 'home island';
  const ground = homeGround(shared);
  const { plants, rocks } = homePlants(shared);
  // The mainland: the river's far bank, running away to the left and ahead into the haze.
  const shore = jungleBand(
    [
      [-560, 330],
      [-420, 90],
      [-340, -130],
      [-265, -320],
      [-150, -470],
      [-10, -610],
      [150, -760],
    ],
    7,
  );
  group.add(ground, plants, rocks, shore);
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

/** A river: open water with a jungle bank far off on each side. */
export function buildRiver(halfWidth: number): Land {
  const group = new THREE.Group();
  group.name = 'river banks';
  for (const side of [-1, 1]) {
    const path: [number, number][] = [];
    for (let z = -760; z <= 760; z += 40) path.push([side * bankX(halfWidth, z, side), z]);
    group.add(jungleBand(path, side < 0 ? 11 : 12));
  }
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
export function buildLake(radius: number): Land {
  const group = new THREE.Group();
  group.name = 'lake shore';
  const path: [number, number][] = [];
  for (let i = 0; i <= 96; i++) {
    const ang = (i / 96) * Math.PI * 2;
    const r = lakeRadius(radius, ang);
    path.push([Math.cos(ang) * r, Math.sin(ang) * r]);
  }
  group.add(jungleBand(path, 21));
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
