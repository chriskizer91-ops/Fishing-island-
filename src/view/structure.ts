/**
 * What the fish hold near, as it looks from a boat through clear water: a group of boulders with algae on their
 * tops, a bed of eelgrass or river weed, a patch of living coral on a rock base, a drowned tree, and far out a drift
 * line of golden floating weed. Made in code to look real (decision 40), from photographs of each; the pieces are in
 * `src/props/seabed/`.
 *
 * So an angler reads it at once and the fish stay the thing to see: everything is darker and duller than a fish,
 * with pale sand or open water between, and nothing comes nearer than half a metre to the surface, except the one
 * rock or branch that breaks it (no more than one to a structure).
 */
import * as THREE from 'three';
import type { StructureKind } from '../game/trips';
import { dice, matchWater, sandBed, swayTime, weedMaterial } from '../props/seabed/common';
import { buildRocks, SEA_ROCK } from '../props/seabed/rocks';
import { weedBed } from '../props/seabed/weed';
import { buildReef } from '../props/seabed/reef';
import { buildTree } from '../props/seabed/wood';
import { buildSargassum } from '../props/seabed/sargassum';

export interface StructureView {
  group: THREE.Group;
  /** True for something floating (it rides the surface); the rest sit on the bottom. */
  floats: boolean;
  update(time: number): void;
}

/** The nearest the top of anything (but the one piece that breaks the water) comes to the surface. */
const CLEAR = 0.55;
/** Where the bottom is set this deep it is out of sight, and each structure brings its own patch of it. */
const NO_BOTTOM = 2.9;

/** `radius` is how far it reaches, in metres as drawn. `rockColours` is no longer used: rocks are coloured as stone. */
export function buildStructure(kind: StructureKind, radius: number, seed: number, _rockColours?: number[]): StructureView {
  const rnd = dice(seed * 7919 + 13);
  const group = new THREE.Group();
  group.name = `structure:${kind}`;
  const r = radius;
  // what stands on the bottom (squashed to keep clear of the surface), the patch of sand, the one piece that breaks the water
  const body = new THREE.Group();
  group.add(body);
  let tall = 0.1;
  let bed: THREE.Mesh | null = null;
  let breaker: { mesh: THREE.Mesh; fit(depth: number): void } | null = null;
  let frame: ((time: number) => void) | null = null;
  if (kind === 'rocks') {
    const made = buildRocks(rnd, r, SEA_ROCK);
    body.add(...made.meshes);
    tall = made.tall;
    breaker = made.breaker;
    bed = sandBed(rnd, r * 1.8, 0xb8b09a, 0x4a4a3a);
  } else if (kind === 'weed') {
    // (eelgrass in the sea and river weed look alike from a boat; both are drawn as eelgrass)
    const g = weedBed(rnd, r, rnd() * Math.PI * 2, false);
    const m = new THREE.Mesh(g, weedMaterial(0.2, 0.05));
    m.name = 'structure:weed';
    body.add(m);
    tall = g.boundingBox!.max.y;
    bed = sandBed(rnd, r * 1.7, 0x7a7458, 0x30361f);
  } else if (kind === 'reef') {
    const made = buildReef(rnd, r);
    body.add(...made.meshes);
    tall = made.tall;
    bed = sandBed(rnd, r * 1.8, 0xe4ded0, 0x7a7262);
  } else if (kind === 'logs') {
    const made = buildTree(rnd, r);
    body.add(...made.meshes);
    tall = made.tall;
    breaker = made.breaker;
    bed = sandBed(rnd, r * 1.7, 0xd8d0b4, 0x4a4632);
  } else {
    const made = buildSargassum(rnd, r);
    group.add(made.mesh);
    frame = made.update;
  }
  if (bed) group.add(bed);
  if (breaker) group.add(breaker.mesh);
  group.traverse((o) => {
    o.castShadow = false;
    o.receiveShadow = false;
  });

  let fitted = NaN;
  return {
    group,
    floats: kind === 'weedline',
    update(time) {
      swayTime.value = time;
      matchWater(group.parent);
      if (frame) {
        frame(time);
        return;
      }
      // the depth is known once the game has set it on the bottom
      const depth = Math.max(0.8, -group.position.y);
      if (depth !== fitted) {
        fitted = depth;
        // keep clear of the surface: bed it deeper first (a third of its height at most), then squash what is left
        const room = depth - CLEAR;
        const sink = Math.min(Math.max(0, tall - room), tall * 0.3);
        body.position.y = -sink;
        body.scale.y = Math.min(1, (room + sink) / Math.max(0.01, tall));
        if (bed) bed.visible = depth >= NO_BOTTOM;
        breaker?.fit(depth);
      }
    },
  };
}
