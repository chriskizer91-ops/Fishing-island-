/**
 * The raft, made in code.
 *
 * Where it came from: the raft of Raft Simulation (`raft-simulation/src/raft.js`):
 * square floor pieces 1.6 m across, each five weathered boards laid over two
 * logs and bound with rope. The mast with its boom, the sail lowered onto the
 * boom, the flag at the masthead and the steering oar are that game's sail
 * station (`src/stations.js`, `buildSail`). Sizes and wood colours are
 * the originals'.
 *
 * Changed here: in the raft game every board is its own object, so pieces can
 * be added and bitten off. This raft is one fixed raft of six pieces (three
 * wide, two deep) joined into a single shape, so it is one draw call (plus one
 * for the flag). The boards take their grain from a small painted picture
 * instead of the raft game's large plank pictures, and the raft sits a little
 * lower in the water.
 *
 * Raft space: metres, y up, the water at y = 0, the deck top at `RAFT_DECK_Y`.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Flag, TAU, hash, lin, mixC, mulC, plainUv, prim, triangles, tube, woodGrain, type C3 } from './build';

const TILE = 1.6;
const BOARDS = 5;
const BOARD_W = TILE / BOARDS;
const BOARD_L = TILE * 0.98;
const BOARD_T = 0.065;
const LOG_R = 0.19;
const LOG_Y = 0.05;
/** Height of the deck top above the water. */
export const RAFT_DECK_Y = LOG_Y + LOG_R + BOARD_T + 0.005;

/** The raft game's four plank colours (light and dark of each). */
const PLANK_TONES: [number, number][] = [
  [0x96704c, 0x684a30],
  [0x8c6c4e, 0x5c442e],
  [0xa2805c, 0x705438],
  [0x806852, 0x584636],
];

export interface RaftModel {
  group: THREE.Group;
  triangles: number;
  update(dt: number): void;
}

/** Makes sure a part has what the others have, so they can be joined. */
function ready(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  if (!out.getAttribute('normal')) out.computeVertexNormals();
  for (const name of Object.keys(out.attributes)) if (!['position', 'normal', 'color', 'uv'].includes(name)) out.deleteAttribute(name);
  return out;
}

export function buildRaft(): RaftModel {
  const parts: THREE.BufferGeometry[] = [];
  const rnd = (i: number, j: number): number => hash(i, j, 91);
  const bark = lin(0x6a5038);
  const wet: C3 = [0.5, 0.68, 0.52];
  const ropeCol = lin(0xb59c6c);

  // One log: slightly uneven, darker and greener where it sits in the water.
  const log = (x: number, z0: number, z1: number, seed: number): void => {
    const g = tube({
      path: (t) => [x, LOG_Y, z0 + (z1 - z0) * t],
      radius: (t, a) => LOG_R * (1 + 0.04 * Math.sin(t * 9 + a * 3 + seed)) * (1 - 0.05 * t),
      nu: 9,
      ts: [0, 0.33, 0.66, 1],
      caps: [1, 1],
      capLen: 0.12,
      ref: [0, 1, 0],
      col: (_t, _a, p) => {
        const w = Math.min(1, Math.max(0, (0.03 - p[1]) / 0.14));
        const c = mulC(bark, 0.85 + 0.3 * rnd(seed, 3));
        return [c[0] * (1 - w * (1 - wet[0])), c[1] * (1 - w * (1 - wet[1])), c[2] * (1 - w * (1 - wet[2]))];
      },
      uv: (t, a) => [t * 1.5 + seed * 0.37, (a / TAU) * 2],
    });
    parts.push(ready(g));
    // the pale cut ends
    for (const [z, face] of [
      [z0 - 0.02, Math.PI],
      [z1 + 0.02, 0],
    ] as const) {
      const end = new THREE.CircleGeometry(LOG_R * 0.9, 9);
      end.rotateY(face);
      end.translate(x, LOG_Y, z);
      parts.push(ready(plainUv(prim(end, lin(0xb89a70)))));
    }
  };

  // A rope binding round a log: a band with lighter and darker turns.
  const lashing = (x: number, z: number): void => {
    const g = tube({
      path: (t) => [x, LOG_Y, z - 0.055 + 0.11 * t],
      radius: (t) => LOG_R + 0.012 + 0.012 * Math.abs(Math.sin(t * Math.PI * 3)),
      nu: 8,
      ts: [0, 0.17, 0.33, 0.5, 0.67, 0.83, 1],
      ref: [0, 1, 0],
      col: (t) => mulC(ropeCol, 0.7 + 0.4 * Math.abs(Math.sin(t * Math.PI * 3))),
    });
    parts.push(ready(plainUv(g)));
  };

  // The six floor pieces.
  let seed = 0;
  for (let i = -1; i <= 1; i++) {
    for (let j = 0; j <= 1; j++) {
      const cx = i * TILE;
      const cz = (j - 0.5) * TILE;
      for (const lx of [-0.3, 0.3]) {
        log(cx + lx * TILE, cz - TILE * 0.495, cz + TILE * 0.495, seed++);
        for (const rz of [-0.33, 0.33]) lashing(cx + lx * TILE, cz + rz * TILE);
      }
      for (let b = 0; b < BOARDS; b++) {
        const r = (k: number): number => rnd(seed, k) - 0.5;
        seed++;
        const tone = PLANK_TONES[Math.floor(rnd(seed, 9) * 4)];
        const col = mixC(lin(tone[0]), lin(tone[1]), 0.25 + 0.5 * rnd(seed, 5));
        const g = new THREE.BoxGeometry(BOARD_L, BOARD_T, BOARD_W - 0.028);
        // grain along the board; each board takes a different strip of the picture
        const uv = g.getAttribute('uv');
        for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 0.9 + rnd(seed, 1), uv.getY(k) * 0.22 + rnd(seed, 2));
        g.rotateY(r(3) * 0.036 + (rnd(seed, 4) < 0.5 ? Math.PI : 0));
        g.rotateX(r(6) * 0.024);
        g.translate(cx + r(7) * 0.06, RAFT_DECK_Y - BOARD_T / 2 + r(8) * 0.012, cz - TILE / 2 + BOARD_W * (b + 0.5));
        parts.push(ready(prim(g, mulC(col, 1.3))));
      }
    }
  }

  // The mast with its boom, the sail lowered and tied along the boom, and the steering oar (the raft game's sail station).
  const bamboo = lin(0xc2a25e);
  const cloth = lin(0xb4a584);
  // The mast stands at the front left corner, out of the way of the cast; it is shorter than the raft game's (3.4 m
  // against 4.4 m) so that it and its flag hide less of the water from the game camera.
  const MX = -1.75;
  const MZ = -0.95;
  const pole = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, col: C3, nu = 7): void => {
    const g = tube({
      path: (t) => [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t],
      radius: (t) => r0 + (r1 - r0) * t,
      nu,
      ts: [0, 0.5, 1],
      caps: [1, 1],
      capLen: 0.3,
      ref: Math.abs(b.y - a.y) > Math.hypot(b.x - a.x, b.z - a.z) ? [1, 0, 0] : [0, 1, 0],
      // bamboo: a darker ring every so often
      col: (t) => mulC(col, Math.abs(((t * a.distanceTo(b)) % 0.42) - 0.21) < 0.012 ? 0.6 : 1),
    });
    parts.push(ready(plainUv(g)));
  };
  const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
  const D = RAFT_DECK_Y;
  const MAST_H = 3.4;
  pole(V(MX, D - 0.05, MZ), V(MX, D + MAST_H, MZ), 0.06, 0.045, bamboo, 8);
  pole(V(MX, D + MAST_H - 0.05, MZ), V(MX, D + MAST_H + 0.6, MZ), 0.022, 0.016, bamboo, 5);
  // boom and yard, running back along the left-hand side of the raft
  const BX = MX + 0.07;
  pole(V(BX, D + 1.0, MZ - 0.05), V(BX, D + 1.0, MZ + 1.55), 0.045, 0.036, bamboo);
  pole(V(BX, D + 1.2, MZ + 0.02), V(BX, D + 1.2, MZ + 1.3), 0.036, 0.03, bamboo);
  // the lowered sail: a lumpy roll of cloth between them, with a blue patch showing and three ties
  const roll = tube({
    path: (t) => [BX, D + 1.1 - 0.03 * Math.sin(t * Math.PI), MZ + 0.06 + 1.3 * t],
    radius: (t, a) => 0.085 * (1 + 0.16 * Math.sin(t * 17 + a * 2) + 0.08 * Math.sin(a * 5 + t * 6)) * (0.7 + 0.3 * Math.sin(t * Math.PI)),
    nu: 8,
    ts: Array.from({ length: 9 }, (_, i) => i / 8),
    caps: [1, 1],
    capLen: 0.5,
    ref: [0, 1, 0],
    col: (t, a) => (t > 0.55 && t < 0.72 && Math.cos(a) > 0 ? lin(0x3f74a8) : mulC(cloth, 0.85 + 0.2 * Math.sin(a * 3 + t * 9))),
  });
  parts.push(ready(plainUv(roll)));
  for (const t of [0.15, 0.5, 0.85]) {
    const tie = new THREE.TorusGeometry(0.105, 0.012, 4, 8);
    tie.scale(1, 1.25, 1);
    tie.translate(BX, D + 1.1, MZ + 0.06 + 1.3 * t);
    parts.push(ready(plainUv(prim(tie, ropeCol))));
  }
  // rope bindings up the mast
  for (let k = 0; k < 3; k++) {
    const lash = new THREE.TorusGeometry(0.066, 0.014, 4, 8);
    lash.rotateX(Math.PI / 2);
    lash.translate(MX, D + 1.0 + k * 0.1, MZ);
    parts.push(ready(plainUv(prim(lash, ropeCol))));
  }
  // two stays from the mast down to the deck
  pole(V(MX, D + 2.9, MZ), V(MX - 0.55, D, MZ + 1.2), 0.01, 0.01, ropeCol, 4);
  pole(V(MX, D + 2.9, MZ), V(MX + 1.3, D, MZ - 0.5), 0.01, 0.01, ropeCol, 4);
  // the steering oar, trailing off the right-hand end on a little crutch
  pole(V(1.5, D + 0.75, 0.55), V(3.6, D - 0.36, 0.74), 0.026, 0.022, bamboo, 6);
  pole(V(2.25, D - 0.02, 0.6), V(2.25, D + 0.4, 0.6), 0.03, 0.026, bamboo, 6);
  const blade = new THREE.BoxGeometry(0.62, 0.26, 0.03);
  blade.rotateZ(Math.atan2(-1.11, 2.1));
  blade.translate(3.5, D - 0.3, 0.73);
  parts.push(ready(plainUv(prim(blade, mulC(bamboo, 0.8)))));
  // a crate to sit on and keep the tackle in
  const crate = new THREE.BoxGeometry(0.5, 0.36, 0.4);
  const cuv = crate.getAttribute('uv');
  for (let k = 0; k < cuv.count; k++) cuv.setXY(k, cuv.getX(k) * 0.5 + 0.3, cuv.getY(k) * 0.5 + 0.3);
  crate.rotateY(0.3);
  crate.translate(1.75, D + 0.18, -0.75);
  parts.push(ready(prim(crate, mulC(lin(PLANK_TONES[2][0]), 1.3))));

  const geo = mergeGeometries(parts);
  if (!geo) throw new Error('raft: could not join the parts');
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: woodGrain(), roughness: 0.86, metalness: 0 });
  mat.name = 'raft';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'raft';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const group = new THREE.Group();
  group.name = 'raft';
  group.add(mesh);

  // a pennant at the masthead, streaming to the right (the raft game's flag, made smaller)
  const flag = new Flag(0.6, 0.3, 0xd8402c, 0xf2efe6, true);
  flag.mesh.position.set(MX + 0.02, D + MAST_H + 0.42, MZ);
  group.add(flag.mesh);

  return {
    group,
    triangles: triangles(geo) + triangles(flag.mesh.geometry),
    update(dt) {
      flag.update(dt);
    },
  };
}
