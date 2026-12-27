/**
 * What a boat in the landing close-up is, and the shape of its hull seen from above.
 *
 * The space every one of these boats is built in: x runs along the boat with the BOW TOWARD -X (to the right in the
 * outside view, which looks from the sea at the near side), y is up, +z is into the boat. The top of the near side's
 * outer edge, where the fisherman stands (x = 0), is the origin. His feet are on the floor at y = FLOOR, about half a
 * metre in from the edge, and the still water is at y = WATERLINE. He leans out over the near side and hauls fish over
 * it, so for x between -1.0 and 1.0 the near side must be what it is on all of them: no higher than y = 0, no thicker
 * than SIDE_THICK from its outer edge inward, nothing standing on it, and clear floor behind it for a metre (z).
 */
import * as THREE from 'three';

export type BoatKind = 'rowboat' | 'sailboat' | 'yacht';
export const FLOOR = -0.54;
export const WATERLINE = -0.52;
export const SIDE_THICK = 0.155;

/** The outline of the hull at the rail: straight sides between `bowFrom` and `sternFrom`, drawn in to a point at the bow and to `transom` of its width at the stern. */
export interface HullPlan { beam: number; bow: number; bowFrom: number; sternFrom: number; stern: number; transom: number }

export interface CatchBoat {
  group: THREE.Group;
  plan: HullPlan;
  /** Where the foot of his rod stands once it is out of his hands (a rod holder on the far side). */
  holder: THREE.Vector3;
}

/** Half the hull's width at x as a share of its full half beam (0 past the ends). The water's shader does the same sum. */
export function hullShare(p: HullPlan, x: number): number {
  if (x < p.bow || x > p.stern) return 0;
  const b = Math.max(0, (p.bowFrom - x) / (p.bowFrom - p.bow)), s = Math.max(0, (x - p.sternFrom) / (p.stern - p.sternFrom));
  return (1 - Math.pow(b, 2.2)) * (1 - (1 - p.transom) * s * s);
}
/** The outer edges of the rail at x: the near side's z and the far side's. */
export function hullEdges(p: HullPlan, x: number): { near: number; far: number } {
  const half = (p.beam / 2) * hullShare(p, x);
  return { near: p.beam / 2 - half, far: p.beam / 2 + half };
}
