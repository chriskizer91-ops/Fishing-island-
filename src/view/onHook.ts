/**
 * The bait as it is seen: on the line under the float, and in the little pictures of the bait box. A live fish on the
 * hook is one of the game's own small fish.
 */
import * as THREE from 'three';
import type { BaitId } from '../game/bait';
import { createBait, type BaitModelId } from '../props/baits';
import { disposeFish, fishModel, fishLength, wiggle } from './models';
import { paintStep } from '../fish/kit';

/** The fish that stands for each size of live bait: its kind, its size class, and how long it is drawn on the line (m). */
export const LIVE_FISH = { small: ['bass', 'baby', 0.55], middle: ['snook', 'adult', 0.85], big: ['tarpon', 'adult', 1.25] } as const;
type LiveId = keyof typeof LIVE_FISH;
const isLive = (id: BaitId): id is LiveId => id in LIVE_FISH;
/** Things on the hook are an inch or two long: they are drawn this much bigger, as the fish are, or no one would see them. */
const BIGGER = 5;

export class OnHook {
  readonly group = new THREE.Group();
  private readonly made = new Map<BaitId, THREE.Group>();
  private now: THREE.Group | null = null;
  private id: BaitId | null = null;

  private get(id: BaitId): THREE.Group | null {
    const had = this.made.get(id);
    if (had) return had;
    let o: THREE.Group;
    if (isLive(id)) {
      const [kind, cls, long] = LIVE_FISH[id];
      if (!paintStep(kind, cls, 'swim', 6)) return null; // (painted a little each time it is asked for)
      const fish = fishModel(kind, cls, 'swim');
      fish.scale.setScalar(long / fishLength(kind, cls));
      fish.position.y = -0.1;
      o = new THREE.Group();
      o.add(fish);
      o.userData.fish = fish;
    } else {
      o = createBait(id as BaitModelId);
      o.scale.setScalar(BIGGER);
    }
    o.traverse((m) => { m.castShadow = false; });
    this.made.set(id, o);
    return o;
  }

  /** Show this bait at a place (its hook's eye), or none. `lively` 0..1 is how much it swings and swims. */
  show(id: BaitId | null, at: THREE.Vector3 | null, time: number, lively: number): void {
    if (id !== this.id || (id && !this.now)) {
      if (this.now) this.group.remove(this.now);
      this.now = id ? this.get(id) : null;
      this.id = id;
      if (this.now) this.group.add(this.now);
    }
    this.group.visible = !!this.now && !!at;
    if (!this.now || !at) return;
    this.group.position.copy(at);
    this.group.rotation.set(Math.sin(time * 1.3) * 0.12, Math.sin(time * 0.7) * 0.8, Math.sin(time * 1.9) * (0.08 + 0.5 * lively));
    const fish = this.now.userData.fish as THREE.Object3D | undefined;
    if (fish) wiggle(fish as THREE.Group, time, 0.45 + 0.5 * lively);
  }
  dispose(): void {
    for (const o of this.made.values()) if (o.userData.fish) disposeFish(o.userData.fish as THREE.Group);
  }
}
