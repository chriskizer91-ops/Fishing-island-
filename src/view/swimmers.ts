/**
 * The fish in the water: one 3D model per fish the session says is there,
 * moved, turned and made to swim every frame.
 *
 * The session works on a flat map (x to the right, y out over the water); the
 * world has y up and the water running away along -z, so a fish at (x, y),
 * `depth` under the surface, is drawn at (x, water - depth, -y).
 */
import * as THREE from 'three';
import { paintStep } from '../fish/kit';
import { disposeFish, fishLength, fishModel, hasFish, isPicture, wiggle } from './models';
import { rulesFor, type Fish, type SpeciesId } from '../game/catch';
import type { Swimmer } from '../game/session';
import type { JumpStyle } from '../game/temper';

/** Whether a species has a 3D model yet. */
export function hasModel(species: SpeciesId): boolean {
  return hasFish(species);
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
 * How long a fish is drawn while he fishes (m): he and the boat are drawn half as big again as life, and small fish
 * bigger still, because the fish are what the player is there to see.
 */
export function topLength(fish: Fish): number {
  return Math.min(6.6, 1.25 + 1.3 * realLength(fish));
}

/**
 * The least a fish may measure on screen, as a share of its distance from the
 * eye: beyond about 10 m a small fish is drawn bigger still, the way the float is.
 */
const LEAST_SIGHT = 0.055;

interface View { obj: THREE.Group; swimmer: Swimmer; length: number; model: number; shade: THREE.Mesh | null; heading: number; roll: number; lean: number; leap: number; /** How this jump goes: its kind, which way it turns, how high, and whether it is watched in slow motion. */ style: JumpStyle; turn: number; high: number; slow: boolean; rise: number; /** 1 = on the line: kept outside the boat. */ clear: number; /** 0 to 1 over its first half second, as it swims into view. */ born: number }

/** For the view from above. `floor` is the height of the bottom at a place, or null where it is out of reach. */
export interface TopView {
  spread: number;
  dt: number;
  floor: (x: number, z: number) => number | null;
  /** Where it is seen from. */
  eye: THREE.Vector3;
  /** How far in front of him the open water starts (the boat's side, or past the wet sand). */
  edge: number;
}
/** From above, a fish's depth in the rules is drawn this many times deeper, so the big ones are dim shapes well down. */
const DEEPEN = 2.4;
/** Seconds a leap lasts. */
const LEAP = 0.95;

// a fish's shadow on the bottom, for the view from above: a soft dark shape under and a little to one side of it
const SHADE_GEO = new THREE.CircleGeometry(0.5, 20);

export class SwimmerViews {
  readonly group = new THREE.Group();
  private readonly views = new Map<string, View>();
  /** Water thrown up since the last look (a leap, a fish turning at the surface): the game draws the rings and makes the sound. */
  readonly splashes: { x: number; z: number; size: number }[] = [];

  /** Whether a fish is in the air at the top of a leap (the game slows time for it). */
  leaping(): boolean {
    for (const v of this.views.values()) if (v.slow && v.leap > LEAP * 0.12 && v.leap < LEAP * 0.8) return true;
    return false;
  }
  /** Make a fish jump clear of the water, in the way of its kind. `slow`: watched in slow motion. */
  leap(id: string, style: JumpStyle = 'arc', slow = false): void {
    const v = this.views.get(id);
    if (!v) return;
    v.leap = 1e-4;
    v.style = style;
    v.turn = Math.random() < 0.5 ? -1 : 1;
    v.high = (0.75 + 0.5 * Math.random()) * (style === 'heave' ? 0.35 : style === 'greyhound' ? 0.5 : style === 'tailwalk' ? 0.8 : 1);
    v.slow = slow;
  }

  /** Make the models match the session's list of fish and put each where the session says it is. */
  /**
   * `top` is the view from straight above: its `spread` draws the rules' distances smaller (a rule-metre is shown
   * as less than a metre), the fish are drawn at `topLength`, they lean into their turns, and each has a shadow under
   * it. Small fish ride just under the surface where their colours show; big fish keep well down and are dim shapes
   * until something brings them up. Without it, `eye` keeps far fish from shrinking to specks, for a camera
   * standing behind the angler.
   */
  sync(swimmers: Swimmer[], time: number, waterHeight: (x: number, z: number) => number, eye?: THREE.Vector3 | null, top?: TopView): void {
    const seen = new Set<string>();
    let busy = false;
    const spread = top ? top.spread : 1, dt = top ? top.dt : 0;
    for (const w of swimmers) {
      seen.add(w.fish.id);
      let v = this.views.get(w.fish.id);
      if (!v) {
        // a fish not painted yet is painted a little each frame, one fish at a time, and swims in when it is ready
        if (busy) continue;
        if (!isPicture(w.fish.species) && !paintStep(w.fish.species, classId(w.fish), 'swim', 7)) {
          busy = true;
          continue;
        }
        const obj = fishModel(w.fish.species, classId(w.fish), 'swim');
        obj.rotation.order = 'YXZ';
        (obj.userData.fx as THREE.Vector4 | undefined)?.set(0, 0, 1, 0); // (marked, so the water shows it clearly)
        // from above the sun's own shadows land far off on the bottom and read as other fish: each fish gets a plain one of its own instead
        if (top) {
          obj.userData.shadows = false;
          obj.traverse((o) => { o.castShadow = false; });
        }
        const length = top ? topLength(w.fish) : shownLength(w.fish);
        let shade: THREE.Mesh | null = null;
        if (top) {
          shade = new THREE.Mesh(SHADE_GEO, new THREE.MeshBasicMaterial({ color: 0x04222c, transparent: true, opacity: 0.34, depthWrite: false }));
          shade.rotation.order = 'YXZ';
          shade.rotation.x = -Math.PI / 2;
          this.group.add(shade);
        }
        // each fish carries itself a little to one side, so some of its flank and its colours show from above; a picture
        // fish, whose back is plain, a little more; a flat fish (the ray) not at all
        const side = this.views.size % 2 ? 1 : -1;
        const lean = obj.userData.flat ? 0 : side * 0.16;
        v = { obj, swimmer: w, length, model: fishLength(w.fish.species, classId(w.fish)), shade, heading: w.heading, roll: 0, lean, leap: 0, style: 'arc', turn: 1, high: 1, slow: false, born: 0, clear: 0, rise: 2 + Math.random() * 9 };
        this.views.set(w.fish.id, v);
        this.group.add(obj);
      }
      const x = w.x * spread;
      let z = -w.y * spread;
      if (top) {
        // (his feet are inboard: the last metres of line are drawn outside the boat's side, or past the wet sand)
        v.clear += ((w.mode === 'hooked' ? 1 : 0) - v.clear) * Math.min(1, 3 * dt);
        z += (-Math.hypot(z, top.edge + 0.3 + 0.45 * v.length) - z) * v.clear;
      }
      const length = eye ? Math.max(v.length, LEAST_SIGHT * Math.hypot(x - eye.x, z - eye.z, eye.y)) : v.length;
      if (v.born < 1) v.born = top ? Math.min(1, v.born + dt * 1.6) : 1;
      v.obj.scale.setScalar((length / v.model) * (0.35 + 0.65 * v.born));
      // keep the whole fish under the surface: at least a third of its own depth of body below the water
      const least = top ? length * 0.1 + 0.1 : length * 0.12 + 0.12;
      let depth = Math.max(w.depth, least);
      const wy = waterHeight(x, z);
      if (top) {
        depth = least + Math.max(0, w.depth - 0.35) * DEEPEN;
        const bottom = top.floor(x, z);
        if (bottom !== null) depth = Math.min(depth, Math.max(least, wy - bottom - 0.2 - length * 0.08));
      }
      let y = wy - depth;
      v.obj.visible = w.alpha > 0.03;
      v.obj.rotation.set(0, w.heading, 0);
      if (top) {
        // lean into a turn, and rock a little, so a flank catches the light now and then
        let turn = w.heading - v.heading;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        v.heading = w.heading;
        const want = v.lean + Math.max(-0.5, Math.min(0.5, dt > 0 ? (turn / dt) * 0.35 : 0)) + 0.14 * Math.sin(time * 0.9 + v.model * 7);
        v.roll += (want - v.roll) * Math.min(1, 3 * dt);
        v.obj.rotation.x = v.roll;
        if (v.leap > 0) {
          // a leap: out of the water nose first, over in a roll, and back in with a crash
          if (v.leap <= 1e-4) this.splashes.push({ x, z, size: 0.6 + length * 0.25 });
          v.leap += dt;
          const k = Math.min(1, v.leap / LEAP), arc = Math.sin(Math.PI * k);
          y = wy - depth * (1 - arc) + arc * (0.5 + length * 0.42) * v.high;
          const r = v.obj.rotation;
          if (v.style === 'tailwalk') {
            // up on its tail, thrashing from side to side along the top of the water
            const stand = Math.min(1, k * 5, (1 - k) * 5);
            r.z = 1.15 * stand - 0.5 * (1 - stand) * Math.sign(k - 0.5);
            r.y += v.turn * 0.55 * Math.sin(v.leap * 19) * stand;
            r.x = v.roll + 0.35 * Math.sin(v.leap * 23);
          } else if (v.style === 'cartwheel') {
            // head over tail, with a twist
            r.z = 1.1 - k * (2 * Math.PI + 1.7);
            r.x = v.roll + v.turn * arc * 0.9;
          } else if (v.style === 'greyhound') {
            // long and low, skipping away over the top
            r.z = Math.cos(Math.PI * k) * 0.6;
            r.x = v.roll + 0.2 * Math.sin(v.leap * 17);
          } else if (v.style === 'heave') {
            // too heavy to clear it: head and shoulders out, over on its side, and down
            y = wy - depth * (1 - arc) + arc * length * 0.04;
            r.z = 0.45 * arc + 0.3 * Math.cos(Math.PI * k);
            r.x = v.roll + v.turn * arc * 1.1;
          } else {
            r.z = Math.cos(Math.PI * k) * 0.95;
            r.x = v.roll + v.turn * arc * 0.5;
            r.y += 0.25 * Math.sin(v.leap * 21);
          }
          if (k >= 1) {
            v.leap = 0;
            this.splashes.push({ x, z, size: 0.9 + length * 0.35 });
          }
        } else if (w.mode === 'wander' && depth < least + 0.25 && (v.rise -= dt) <= 0) {
          // a fish at the surface turns and leaves a ring
          v.rise = 5 + Math.random() * 12;
          this.splashes.push({ x, z, size: 0.25 + length * 0.07 });
        }
        if (v.shade) {
          // its shadow: under it and a little aside, fainter the deeper it is, standing off when it leaps
          const up = Math.max(0, y - wy);
          v.shade.visible = v.obj.visible;
          v.shade.position.set(x + 0.2 + length * 0.07 + up * 0.6, Math.min(wy - 0.05, wy - depth - 0.3 - length * 0.1), z + 0.25 + length * 0.09 + up * 0.5);
          v.shade.rotation.y = w.heading;
          v.shade.scale.set(length * 0.9, length * 0.17, 1);
          (v.shade.material as THREE.MeshBasicMaterial).opacity = 0.34 * w.alpha * Math.max(0.25, 1 - depth / 3.5);
        }
      }
      // Drawn along the line of sight through its place on the surface: a fish well down would otherwise look much nearer
      // than it is, and a float dropped beside it would land far from it.
      const k = top ? THREE.MathUtils.clamp((wy - y) / Math.max(1, top.eye.y - wy), 0, 1) : 0;
      const px = top ? (x - top.eye.x) * k : 0, pz = top ? (z - top.eye.z) * k : 0;
      v.obj.position.set(x + px, y, z + pz);
      if (v.shade) { v.shade.position.x += px; v.shade.position.z += pz; }
      wiggle(v.obj, time, v.leap > 0 ? 1 : w.effort);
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
