import * as THREE from 'three';
import { createCatchRail } from '../closeup';
import type { CatchBoat, HullPlan } from './hull';

const PLAN: HullPlan = { beam: 2.8, bow: -6.2, bowFrom: -1.4, sternFrom: 0.8, stern: 2.2, transom: 0.68 };

/** (Until it has its own look: the plain wooden side, near and far.) */
export function createCatchSailboat(): CatchBoat {
  const group = new THREE.Group();
  const near = createCatchRail(), far = near.clone();
  far.position.z = PLAN.beam;
  far.rotation.y = Math.PI;
  group.add(near, far);
  return { group, plan: PLAN, holder: new THREE.Vector3(1.25, -0.2, PLAN.beam - 0.08) };
}
