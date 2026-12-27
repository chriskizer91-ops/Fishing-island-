import * as THREE from 'three';
import { createCatchRail } from '../closeup';
import type { CatchBoat, HullPlan } from './hull';

const PLAN: HullPlan = { beam: 1.55, bow: -2.35, bowFrom: -0.5, sternFrom: 0.9, stern: 1.95, transom: 0.72 };

/** (Until it has its own look: the plain wooden side, near and far.) */
export function createCatchRowboat(): CatchBoat {
  const group = new THREE.Group();
  const near = createCatchRail(), far = near.clone();
  far.position.z = PLAN.beam;
  far.rotation.y = Math.PI;
  group.add(near, far);
  return { group, plan: PLAN, holder: new THREE.Vector3(1.25, -0.2, PLAN.beam - 0.08) };
}
