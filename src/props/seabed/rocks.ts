/**
 * Boulders on the bottom, in a group as they lie in nature: two or three big ones bedded in together, middling ones
 * against them, small stones and cobbles round their feet. Shaped like the landing's rocks (`stone` in closeup.ts),
 * a little coarser as they are seen from further off: dark algae turf on their tops, bare stone on their sides.
 * Sometimes one big one breaks the surface, with a dark wet band and a fringe of weed at the waterline.
 */
import * as THREE from 'three';
import { stone, rockMaterial, paintedFirst, type Palette, type Shape } from '../closeup';
import { Stack, blade, clamp01, pick, weedMaterial, type Rnd } from './common';

/** What a bed of rocks looks like, for the sea, a river or a reef. */
export interface RockLook {
  tops: number[];
  sides: number[];
  crusts: number[];
  foot: number;
}
export const SEA_ROCK: RockLook = {
  tops: [0x1e251c, 0x252a1d, 0x1b211f, 0x2a2a1e],
  sides: [0x4e4c45, 0x44484a, 0x57514a, 0x403f3b],
  crusts: [0x7d7062, 0x80706a, 0x76776a],
  foot: 0x8d8670,
};
export const REEF_ROCK: RockLook = {
  tops: [0x8a8064, 0x928668, 0x7e7c5e, 0x9a8a6a],
  sides: [0xa89c88, 0xb0a08e, 0x9e9886, 0xb4a294],
  crusts: [0x9a7a78, 0x8e7c8a, 0xa08876],
  foot: 0xb0a48a,
};

export function palette(rnd: Rnd, look: RockLook): Palette {
  return {
    top: new THREE.Color(pick(rnd, look.tops)),
    side: new THREE.Color(pick(rnd, look.sides)),
    crust: new THREE.Color(pick(rnd, look.crusts)),
    foot: new THREE.Color(look.foot),
  };
}

export interface Placed { x: number; z: number; r: number; top: number }

/** A rounded, a blocky or a slab-like boulder of about half-size `k`. */
export function boulderShape(rnd: Rnd, k: number, tall: number): Shape {
  const kind = rnd();
  return kind < 0.4
    ? { sx: k * (0.95 + rnd() * 0.25), sy: k * tall * (0.75 + rnd() * 0.3), sz: k * (0.8 + rnd() * 0.2), bury: 0.35, rough: 1, cuts: 3, edge: 0.12, lean: 0.25 }
    : kind < 0.75
      ? { sx: k * (0.9 + rnd() * 0.2), sy: k * tall * (0.85 + rnd() * 0.35), sz: k * (0.75 + rnd() * 0.2), bury: 0.3, rough: 0.8, cuts: 4 + Math.floor(rnd() * 2), edge: 0.05, lean: 0.35 }
      : { sx: k * (1.1 + rnd() * 0.2), sy: k * tall * (0.55 + rnd() * 0.15), sz: k * (0.9 + rnd() * 0.15), bury: 0.35, rough: 0.9, cuts: 3, edge: 0.07, lean: 0.3 };
}

/**
 * Lay a group of boulders into `st`, within `r` of the middle. Returns where the bigger ones are (for weed, coral or
 * a breaking rock to go by them). `tall` is how high they stand for their width.
 */
export function boulderField(st: Stack, rnd: Rnd, r: number, look: RockLook, tall = 0.75, big = 3, mid = 5, small = 9): Placed[] {
  const placed: Placed[] = [];
  const free = (x: number, z: number, k: number, overlap: number): boolean => placed.every((p) => Math.hypot(p.x - x, p.z - z) > (p.r + k) * overlap);
  const lay = (k: number, detail: number, x: number, z: number, t: number): void => {
    const g = stone(rnd, detail, boulderShape(rnd, k, t), palette(rnd, look));
    g.rotateY(rnd() * Math.PI * 2);
    g.translate(x, 0, z);
    g.computeBoundingBox();
    st.take(g);
    placed.push({ x, z, r: k, top: g.boundingBox!.max.y });
    g.dispose();
  };
  // the big ones close together near the middle, as if they came down together
  const a0 = rnd() * Math.PI * 2;
  for (let i = 0; i < big; i++) {
    const k = r * (0.3 + rnd() * 0.12) * (i ? 0.8 : 1);
    for (let tries = 0; tries < 30; tries++) {
      const a = a0 + i * 2.1 + (rnd() - 0.5) * 1.2, d = i ? r * (0.3 + rnd() * 0.25) : r * rnd() * 0.15;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (free(x, z, k, 0.85) || tries === 29) {
        lay(k, i < 2 ? 10 : 8, x, z, tall);
        break;
      }
    }
  }
  // middling ones against them and out on their own
  for (let i = 0; i < mid; i++) {
    const k = r * (0.1 + rnd() * 0.09);
    for (let tries = 0; tries < 40; tries++) {
      const a = rnd() * Math.PI * 2, d = r * (0.3 + Math.sqrt(rnd()) * 0.62);
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (free(x, z, k, 0.9)) {
        lay(k, 6, x, z, tall * (0.8 + rnd() * 0.4));
        break;
      }
    }
  }
  // cobbles round their feet, more of them near the big ones
  for (let i = 0; i < small; i++) {
    const k = r * (0.03 + rnd() * rnd() * 0.06);
    for (let tries = 0; tries < 40; tries++) {
      const by = pick(rnd, placed), a = rnd() * Math.PI * 2, d = by.r * (1.05 + rnd() * 0.9);
      const x = by.x + Math.cos(a) * d, z = by.z + Math.sin(a) * d;
      if (Math.hypot(x, z) < r && free(x, z, k, 0.95)) {
        lay(k, 3, x, z, 0.6);
        break;
      }
    }
  }
  return placed;
}

/** Short tufts of algae on the tops of the rocks (the weed material, swaying a little). */
export function tufts(st: Stack, rnd: Rnd, on: Placed[], n: number, scale: number): void {
  const root = new THREE.Color(), tip = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const p = pick(rnd, on);
    const a = rnd() * Math.PI * 2, d = p.r * Math.sqrt(rnd()) * 0.55;
    const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
    // (a little under the top, so the root is buried in the stone)
    const y = p.top * (1 - (d / p.r) ** 2 * 0.5) - 0.03;
    root.setHex(pick(rnd, [0x2a2c14, 0x302a12, 0x23301a]));
    tip.setHex(pick(rnd, [0x6a6224, 0x5c6a2a, 0x7a5a22, 0x4e5a22]));
    for (let b = 0, m = 4 + Math.floor(rnd() * 6); b < m; b++) {
      blade(st, {
        x: x + (rnd() - 0.5) * 0.12, y, z: z + (rnd() - 0.5) * 0.12,
        heading: rnd() * Math.PI * 2, lean: 0.2 + rnd() * 0.5, curl: 0.6 + rnd() * 0.8,
        length: scale * (0.12 + rnd() * 0.22), width: 0.025 + rnd() * 0.02, segs: 3,
        root, tip, phase: rnd() * 6.28, twist: (rnd() - 0.5) * 2,
      });
    }
  }
}

const cW = new THREE.Color();
const DRY = new THREE.Color(0x6e675c), WET = new THREE.Color(0x24221c), FRINGE = new THREE.Color(0x4a4a1c);
/**
 * A boulder big enough to break the surface: built a unit high, then stood from the bottom to just above the water
 * once the depth is known, and coloured for it: dry and pale above, a dark wet band where the swell washes, a fringe
 * of brown weed just under the waterline, and below that like the rest.
 */
export function breakingRock(rnd: Rnd, r: number, look: RockLook): { mesh: THREE.Mesh; fit(depth: number): void } {
  const k = 0.5;
  const g = stone(rnd, 10, { sx: k * 1.1, sy: 1, sz: k * 0.9, bury: 0.15, rough: 0.9, cuts: 4, edge: 0.06, lean: 0.25 }, palette(rnd, look));
  g.rotateY(rnd() * Math.PI * 2);
  g.computeBoundingBox();
  const top = g.boundingBox!.max.y;
  const under = (g.getAttribute('color') as THREE.BufferAttribute).array.slice() as Float32Array;
  const mesh = new THREE.Mesh(g, rockMaterial());
  paintedFirst(mesh);
  mesh.name = 'structure:breaker';
  const a = rnd() * Math.PI * 2, d = r * (0.25 + rnd() * 0.3);
  mesh.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
  return {
    mesh,
    fit(depth) {
      // it stands this tall above the water, and is as wide as a rock that tall would be
      const above = 0.18 + rnd() * 0.12, height = depth + above;
      const wide = (height * 0.45) / k;
      mesh.scale.set(wide, height / top, wide);
      const p = g.getAttribute('position') as THREE.BufferAttribute, c = g.getAttribute('color') as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const y = (p.getY(i) * height) / top - depth; // height above the water
        cW.setRGB(under[i * 3], under[i * 3 + 1], under[i * 3 + 2]);
        cW.lerp(FRINGE, clamp01(1 - Math.abs(y + 0.12) / 0.12) * 0.8);
        cW.lerp(WET, clamp01((y + 0.06) / 0.06) * (1 - clamp01((y - 0.1) / 0.08)));
        // dry stone above, flecked pale with salt
        const dry = clamp01((y - 0.1) / 0.08);
        if (dry > 0) cW.lerp(DRY, dry).multiplyScalar(0.85 + 0.3 * ((i * 2654435761) % 1000) / 1000);
        c.setXYZ(i, cW.r, cW.g, cW.b);
      }
      c.needsUpdate = true;
    },
  };
}

/** The rocks of a spot. */
export function buildRocks(rnd: Rnd, r: number, look: RockLook): { meshes: THREE.Mesh[]; tall: number; breaker: ReturnType<typeof breakingRock> | null } {
  const st = new Stack();
  const placed = boulderField(st, rnd, r, look, 0.75);
  const rocks = new THREE.Mesh(st.build(), rockMaterial());
  paintedFirst(rocks);
  rocks.name = 'structure:rocks';
  const tuft = new Stack();
  tufts(tuft, rnd, placed, 26 + Math.floor(r * 4), Math.min(1.4, r * 0.4));
  const weed = new THREE.Mesh(tuft.build({ sway: true }), weedMaterial(0.14, 0));
  weed.name = 'structure:turf';
  const tall = Math.max(...placed.map((p) => p.top));
  return { meshes: [rocks, weed], tall, breaker: r > 1.9 && rnd() < 0.5 ? breakingRock(rnd, r, look) : null };
}
