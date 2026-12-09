// What `body.js` and `rig.js` (brought over from Raft Simulation, plain JavaScript) offer, written down for TypeScript.
import type * as THREE from 'three';

/** One pose of the body, in the kit's own words (see the top of `../angler.ts` for the ones used). */
export interface Pose {
  hip: number[];
  hipR: number[];
  sp: number[];
  hd: number[];
  sh: number[];
  hR: number[];
  hL: number[];
  eR: number[];
  eL: number[];
  twR: number;
  twL: number;
  wrR: number[];
  wrL: number[];
  fR: number[];
  fL: number[];
  ftR: number[];
  ftL: number[];
  knR: number[];
  knL: number[];
  eyes: number;
  mouth: number;
  glow: number;
}
export interface Rig {
  root: THREE.Group;
  SK: Record<string, THREE.Bone>;
  /** Finger poses by name: relax, open, soft, fist, grip ... */
  FP: Record<string, number[]>;
  REST: Pose;
  animate(phase: number, walk: number, t: number, dt: number, run: number): void;
}
export interface Body {
  rig: Rig;
  meshes: THREE.SkinnedMesh[];
  glow: number;
  dispose(): void;
}
export function buildBody(D: unknown, opts?: { onBase?: (B: Pose, t: number, dt: number) => void; glow?: number }): Promise<Body>;
