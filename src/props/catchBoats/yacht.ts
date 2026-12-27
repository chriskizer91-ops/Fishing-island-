import * as THREE from 'three';
import { createCatchRail } from '../closeup';
import type { CatchBoat, HullPlan } from './hull';

const PLAN: HullPlan = { beam: 4.1, bow: -9.5, bowFrom: -2.6, sternFrom: 1.0, stern: 2.6, transom: 0.88 };

/** (Until it has its own look: the plain wooden side, near and far.) */
export function createCatchYacht(): CatchBoat {
  const group = new THREE.Group();
  const near = createCatchRail(), far = near.clone();
  far.position.z = PLAN.beam;
  far.rotation.y = Math.PI;
  group.add(near, far);
  return { group, plan: PLAN, holder: new THREE.Vector3(1.25, -0.2, PLAN.beam - 0.08) };
}
