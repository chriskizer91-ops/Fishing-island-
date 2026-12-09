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
 * How long a fish is drawn when the game looks straight down on the water (m): bigger again, because from
 * above the whole view is only a few boat-lengths across and the fish are what the player is there to see.
 */
export function topLength(fish: Fish): number {
  return Math.min(5.4, 2 + realLength(fish));
}

/**
 * The least a fish may measure on screen, as a share of its distance from the
 * eye: beyond about 10 m a small fish is drawn bigger still, the way the float is.
 */
const LEAST_SIGHT = 0.055;

interface View { obj: THREE.Group; swimmer: Swimmer; length: number; model: number; shade: THREE.Mesh | null; heading: number; roll: number; lean: number }

// a fish's shadow on the bottom, for the view from above: a soft dark shape under and a little to one side of it
const SHADE_GEO = new THREE.CircleGeometry(0.5, 20);

export class SwimmerViews {
  readonly group = new THREE.Group();
  private readonly views = new Map<string, View>();

  /** Make the models match the session's list of fish and put each where the session says it is. */
  /**
   * `top` is the view from straight above: `spread` draws the rules' distances smaller (a rule-metre is shown
   * as less than a metre), the fish are drawn at `topLength`, they ride just under the surface so their
   * colours show, lean into their turns, and each has a shadow on the bottom. Without it, `eye` keeps far fish
   * from shrinking to specks, for a camera standing behind the angler.
   */
  sync(swimmers: Swimmer[], time: number, waterHeight: (x: number, z: number) => number, eye?: THREE.Vector3 | null, top = false, spread = 1, dt = 0): void {
    const seen = new Set<string>();
    for (const w of swimmers) {
      seen.add(w.fish.id);
      let v = this.views.get(w.fish.id);
      if (!v) {
        const obj = fishModel(w.fish.species, classId(w.fish), 'swim');
        obj.rotation.order = 'YXZ';
        // from above the sun's own shadows land far off on the bottom and read as other fish: each fish gets a plain one of its own instead
        if (top) obj.traverse((o) => { o.castShadow = false; });
        const length = top ? topLength(w.fish) : shownLength(w.fish);
        let shade: THREE.Mesh | null = null;
        if (top) {
          shade = new THREE.Mesh(SHADE_GEO, new THREE.MeshBasicMaterial({ color: 0x04222c, transparent: true, opacity: 0.34, depthWrite: false }));
          shade.rotation.order = 'YXZ';
          shade.rotation.x = -Math.PI / 2;
          this.group.add(shade);
        }
        v = { obj, swimmer: w, length, model: fishLength(w.fish.species, classId(w.fish)), shade, heading: w.heading, roll: 0, lean: this.views.size % 2 ? 0.34 : -0.34 };
        this.views.set(w.fish.id, v);
        this.group.add(obj);
      }
      const x = w.x * spread, z = -w.y * spread;
      const length = eye ? Math.max(v.length, LEAST_SIGHT * Math.hypot(x - eye.x, z - eye.z, eye.y)) : v.length;
      v.obj.scale.setScalar(length / v.model);
      // keep the whole fish under the surface: at least a third of its own depth of body below the water
      const least = length * 0.12 + 0.12;
      const depth = top ? least + Math.max(0, w.depth - 1.3) : Math.max(w.depth, least);
      const wy = waterHeight(x, z);
      v.obj.position.set(x, wy - depth, z);
      v.obj.rotation.y = w.heading;
      v.obj.visible = w.alpha > 0.03;
      if (top) {
        // lean into a turn, and rock a little, so a flank catches the light now and then
        let turn = w.heading - v.heading;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        v.heading = w.heading;
        // (each fish also carries itself a little to one side, so some of its flank and its colours show from above)
        const want = v.lean + Math.max(-0.5, Math.min(0.5, dt > 0 ? (turn / dt) * 0.35 : 0)) + 0.14 * Math.sin(time * 0.9 + v.model * 7);
        v.roll += (want - v.roll) * Math.min(1, 3 * dt);
        v.obj.rotation.x = v.roll;
        if (v.shade) {
          v.shade.visible = v.obj.visible;
          v.shade.position.set(x + 0.2 + length * 0.07, wy - depth - 0.3 - length * 0.1, z + 0.25 + length * 0.09);
          v.shade.rotation.y = w.heading;
          v.shade.scale.set(length * 0.9, length * 0.17, 1);
          (v.shade.material as THREE.MeshBasicMaterial).opacity = 0.34 * w.alpha;
        }
      }
      wiggle(v.obj, time, w.effort);
    }
    for (const [id, v] of this.views) {
      if (seen.has(id)) continue;
      this.group.remove(v.obj);
      disposeFish(v.obj);
      if (v.shade) {
        this.group.remove(v.shade);
        (v.shade.material as THREE.Material).dispose();
      }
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
