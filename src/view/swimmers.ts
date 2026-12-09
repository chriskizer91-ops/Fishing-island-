/**
 * The fish in the water: one 3D model per fish the session says is there,
 * moved, turned and made to swim every frame.
 *
 * The session works on a flat map (x to the right, y out over the water); the
 * world has y up and the water running away along -z, so a fish at (x, y),
 * `depth` under the surface, is drawn at (x, water - depth, -y).
 */
import * as THREE from 'three';
import { disposeFish, fishKinds, fishLength, fishModel, wiggle } from '../fish/kit';
import '../fish/species/index';
import { rulesFor, type Fish, type SpeciesId } from '../game/catch';
import type { Swimmer } from '../game/session';

/** Whether a species has a 3D model yet. */
export function hasModel(species: SpeciesId): boolean {
  return fishKinds().includes(species);
}
/** The model class for a fish (the kit's class ids are the rules' class names). */
export function classId(fish: Fish): string {
  return rulesFor(fish.species).classes[fish.classIndex];
}
/** How long this one fish is in real life (m): its class's length, a little longer the heavier it is within the class. */
export function realLength(fish: Fish): number {
  const min = rulesFor(fish.species).minOz[fish.classIndex];
  return fishLength(fish.species, classId(fish)) * Math.min(1.45, Math.cbrt(Math.max(1, fish.oz / min)));
}
/**
 * How long a fish is drawn in the water (m). Small fish are drawn bigger than
 * life, or a 2 oz fish 30 m away would be a speck; giants are drawn true.
 * The catch card shows every fish at its real proportions.
 */
export function shownLength(fish: Fish): number {
  const real = realLength(fish);
  return Math.max(real, 0.5 + 0.84 * real);
}

/**
 * The least a fish may measure on screen, as a share of its distance from the
 * eye: beyond about 10 m a small fish is drawn bigger still, the way the float is.
 */
const LEAST_SIGHT = 0.055;

interface View { obj: THREE.Group; swimmer: Swimmer; length: number; model: number }

export class SwimmerViews {
  readonly group = new THREE.Group();
  private readonly views = new Map<string, View>();

  /** Make the models match the session's list of fish and put each where the session says it is. */
  sync(swimmers: Swimmer[], time: number, waterHeight: (x: number, z: number) => number, eye?: THREE.Vector3): void {
    const seen = new Set<string>();
    for (const w of swimmers) {
      seen.add(w.fish.id);
      let v = this.views.get(w.fish.id);
      if (!v) {
        const obj = fishModel(w.fish.species, classId(w.fish), 'swim');
        const length = shownLength(w.fish);
        v = { obj, swimmer: w, length, model: fishLength(w.fish.species, classId(w.fish)) };
        this.views.set(w.fish.id, v);
        this.group.add(obj);
      }
      const x = w.x, z = -w.y;
      // keep the whole fish under the surface: at least a third of its own depth of body below the water
      const length = eye ? Math.max(v.length, LEAST_SIGHT * Math.hypot(x - eye.x, z - eye.z, eye.y)) : v.length;
      v.obj.scale.setScalar(length / v.model);
      const depth = Math.max(w.depth, length * 0.12 + 0.12);
      v.obj.position.set(x, waterHeight(x, z) - depth, z);
      v.obj.rotation.y = w.heading;
      v.obj.visible = w.alpha > 0.03;
      wiggle(v.obj, time, w.effort);
    }
    for (const [id, v] of this.views) {
      if (seen.has(id)) continue;
      this.group.remove(v.obj);
      disposeFish(v.obj);
      this.views.delete(id);
    }
  }

  /** Where a fish's mouth is in the world (for the line), or null if it has no model here. */
  mouth(id: string, out: THREE.Vector3): THREE.Vector3 | null {
    const v = this.views.get(id);
    if (!v) return null;
    const m = v.obj.userData.mouth as THREE.Vector3 | undefined;
    if (m) out.copy(m);
    else out.set(0, 0, 0);
    return v.obj.localToWorld(out);
  }

  clear(): void {
    this.sync([], 0, () => 0);
  }
}
