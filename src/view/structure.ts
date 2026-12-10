/**
 * What the fish hold near, drawn simply: boulders, weed beds, coral heads,
 * sunken wood, and floating weed far out. Each is a dark shape under the
 * water that an angler would cast to. Flat faces and plain colours, like the
 * boats and the hat; only the fish and the water are drawn finely.
 */
import * as THREE from 'three';
import type { StructureKind } from '../game/trips';

export interface StructureView {
  group: THREE.Group;
  /** True for something floating (it rides the surface); the rest sit on the bottom. */
  floats: boolean;
  update(time: number): void;
}

function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const mats = new Map<number, THREE.MeshStandardMaterial>();
function flat(color: number): THREE.MeshStandardMaterial {
  let m = mats.get(color);
  if (!m) mats.set(color, (m = new THREE.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0, flatShading: true })));
  return m;
}
const pick = <T>(rng: () => number, from: T[]): T => from[Math.min(from.length - 1, Math.floor(rng() * from.length))];
const BOULDER = new THREE.IcosahedronGeometry(1, 0);
const LUMP = new THREE.IcosahedronGeometry(1, 1);
const BLADE = new THREE.ConeGeometry(1, 1, 4);
BLADE.translate(0, 0.5, 0);
const PAD = new THREE.CircleGeometry(1, 7);
PAD.rotateX(-Math.PI / 2);

function boulders(g: THREE.Group, rng: () => number, r: number, n: number, colors: number[], tall = 0.55): void {
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * r * 0.8, size = r * (0.16 + rng() * 0.26);
    const m = new THREE.Mesh(BOULDER, flat(pick(rng, colors)));
    m.scale.set(size * (0.8 + rng() * 0.5), size * tall * (0.7 + rng() * 0.6), size * (0.8 + rng() * 0.5));
    m.position.set(Math.cos(a) * d, m.scale.y * 0.5, Math.sin(a) * d);
    m.rotation.y = rng() * 6.28;
    g.add(m);
  }
}

/** `radius` is how far it reaches, in metres as drawn. `rockColours` are the colours of a bed of rocks. */
export function buildStructure(kind: StructureKind, radius: number, seed: number, rockColours = [0x6f6c61, 0x85806f, 0x5b594f, 0x7a735f]): StructureView {
  const rng = dice(seed * 7919 + 13);
  const group = new THREE.Group();
  group.name = `structure:${kind}`;
  const sway: { o: THREE.Object3D; p: number; k: number }[] = [];
  const r = radius;
  if (kind === 'rocks') {
    boulders(group, rng, r, 7 + Math.floor(rng() * 3), rockColours);
  } else if (kind === 'weed') {
    const greens = [0x2f7d4a, 0x3f9a4c, 0x1f6a3e, 0x4fa85a];
    for (let i = 0; i < 13; i++) {
      const clump = new THREE.Group();
      const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * r * 0.85;
      clump.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
      for (let b = 0; b < 5; b++) {
        const blade = new THREE.Mesh(BLADE, flat(pick(rng, greens)));
        blade.scale.set(r * 0.035, r * (0.22 + rng() * 0.3), r * 0.035);
        blade.position.set((rng() - 0.5) * r * 0.16, 0, (rng() - 0.5) * r * 0.16);
        blade.rotation.set((rng() - 0.5) * 0.5, 0, (rng() - 0.5) * 0.5);
        clump.add(blade);
      }
      group.add(clump);
      sway.push({ o: clump, p: rng() * 6.28, k: 0.16 + rng() * 0.12 });
    }
    boulders(group, rng, r * 0.7, 3, [0x5b594f, 0x6f6c61], 0.4);
  } else if (kind === 'reef') {
    boulders(group, rng, r, 5, [0x7b6f5c, 0x8d806a], 0.5);
    const corals = [0xd9756a, 0xe0a04a, 0x9a6fc0, 0xe6d3a3, 0x4fb0a8, 0xd65f8f];
    for (let i = 0; i < 9; i++) {
      const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * r * 0.8, size = r * (0.1 + rng() * 0.16);
      const m = new THREE.Mesh(LUMP, flat(pick(rng, corals)));
      m.scale.set(size, size * (0.5 + rng() * 0.5), size);
      m.position.set(Math.cos(a) * d, r * 0.1 + m.scale.y * 0.5, Math.sin(a) * d);
      group.add(m);
    }
    // sea fans: thin and upright, turning a little with the water
    for (let i = 0; i < 5; i++) {
      const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * r * 0.75;
      const fan = new THREE.Mesh(BLADE, flat(pick(rng, [0xc0507a, 0xd98a3a, 0x7d5fb0])));
      fan.scale.set(r * 0.13, r * (0.22 + rng() * 0.14), r * 0.012);
      fan.position.set(Math.cos(a) * d, r * 0.1, Math.sin(a) * d);
      fan.rotation.y = rng() * 3.14;
      group.add(fan);
      sway.push({ o: fan, p: rng() * 6.28, k: 0.12 });
    }
  } else if (kind === 'logs') {
    const browns = [0x5a3d25, 0x4a3220, 0x6b4a2c];
    for (let i = 0; i < 3; i++) {
      const len = r * (1.1 + rng() * 0.6), thick = r * (0.05 + rng() * 0.03);
      const log = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(thick * 0.75, thick, len, 7), flat(pick(rng, browns)));
      trunk.rotation.z = Math.PI / 2;
      log.add(trunk);
      for (let b = 0; b < 3; b++) {
        const stub = new THREE.Mesh(new THREE.CylinderGeometry(thick * 0.25, thick * 0.45, len * (0.16 + rng() * 0.14), 5), flat(pick(rng, browns)));
        stub.position.set((rng() - 0.3) * len * 0.7, thick, 0);
        stub.rotation.set((rng() - 0.5) * 1.6, 0, (rng() - 0.5) * 1.2);
        log.add(stub);
      }
      // the root end
      const root = new THREE.Mesh(BOULDER, flat(0x3f2b1b));
      root.scale.setScalar(thick * 2.1);
      root.position.x = len / 2;
      log.add(root);
      log.position.set((rng() - 0.5) * r * 0.6, thick + i * thick * 1.2, (rng() - 0.5) * r * 0.6);
      log.rotation.set(0, rng() * Math.PI, (rng() - 0.5) * 0.25);
      group.add(log);
    }
  } else {
    // floating weed: a drift line of golden mats on the surface
    const golds = [0xb89a3a, 0x8c7a2c, 0xc9ab4a, 0x9c8a3a];
    for (let i = 0; i < 26; i++) {
      const along = (rng() - 0.5) * 2 * r, across = (rng() - 0.5) * r * 0.5 * (1 - Math.abs(along) / (r * 1.3));
      const pad = new THREE.Mesh(PAD, new THREE.MeshStandardMaterial({ color: pick(rng, golds), roughness: 0.9, flatShading: true, transparent: true, opacity: 0.92, depthWrite: false }));
      pad.scale.set(r * (0.06 + rng() * 0.1), 1, r * (0.05 + rng() * 0.08));
      pad.position.set(along, 0, across);
      pad.rotation.y = rng() * 6.28;
      pad.renderOrder = 5;
      group.add(pad);
      sway.push({ o: pad, p: rng() * 6.28, k: 0 });
    }
    group.rotation.y = (rng() - 0.5) * 0.8;
  }
  group.traverse((o) => { o.castShadow = false; });
  const home = sway.map((w) => ({ x: w.o.position.x, z: w.o.position.z, rx: w.o.rotation.x, rz: w.o.rotation.z }));
  return {
    group,
    floats: kind === 'weedline',
    update(time) {
      sway.forEach((w, i) => {
        if (w.k) {
          // weed and fans lean with the water, each in its own time
          w.o.rotation.x = home[i].rx + Math.sin(time * 0.9 + w.p) * w.k;
          w.o.rotation.z = home[i].rz + Math.cos(time * 0.7 + w.p * 1.3) * w.k;
        } else {
          // floating mats drift a little
          w.o.position.x = home[i].x + Math.sin(time * 0.3 + w.p) * 0.12;
          w.o.position.z = home[i].z + Math.cos(time * 0.25 + w.p) * 0.12;
        }
      });
    },
  };
}
