/**
 * The view while he fishes: from behind and above him, over his right shoulder, looking out at the water (the owner's
 * choice, 2026-12-28). High enough to see the fish out to the longest cast, close enough that he, his rod and the boat
 * are in the picture. When a fish is on it comes down closer behind him and swings round to keep the fish ahead.
 *
 * He stands at (0, feet, 0) and fishes toward -z.
 */
import * as THREE from 'three';

export interface ChaseState {
  /** What is going on: lining up a cast, the float out, or a fish on. */
  mode: 'aim' | 'float' | 'fight';
  /** Where the float or the fish is, on the water. */
  at: THREE.Vector3;
  feet: number;
  /** Which way he is lining up a cast (0 = straight out, positive to the right). */
  aim: number;
  /** How far out this spot is fished, as a share of the usual (the further, the higher the view). */
  high: number;
  aspect: number;
}
const mix = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;

export class ChaseCam {
  private readonly eye = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly toEye = new THREE.Vector3();
  private readonly toLook = new THREE.Vector3();
  private fov = 50;
  private fresh = true;

  constructor(readonly camera: THREE.PerspectiveCamera) {}
  /** Jump to where the view should be, instead of gliding there (a new spot, the end of a landing). */
  cut(): void { this.fresh = true; }

  frame(dt: number, s: ChaseState): void {
    const tall = clamp((1.1 - s.aspect) / 0.6, 0, 1); // (1 = a phone held upright)
    const h = s.high;
    const angle = Math.atan2(s.at.x, Math.max(0.5, -s.at.z)), dist = Math.hypot(s.at.x, s.at.z);
    let up = mix(3.7 + 2.1 * h, 5.2 + 3.0 * h, tall), back = mix(5.4 + 1.6 * h, 6.6 + 2.2 * h, tall), side = mix(2.1, 1.5, tall);
    let swing = 0, ahead = mix(6.2 + 1.2 * h, 5.6 + 1.4 * h, tall), lookY = 0.4, fov = mix(50, 62, tall);
    let aimed = 0;
    if (s.mode === 'aim') {
      // (an upright phone is too narrow to hold every cast: the view turns with him)
      swing = s.aim * 0.34 * tall;
      aimed = s.aim * 0.7 * tall;
      fov = mix(50, 68, tall);
    } else if (s.mode === 'float') {
      swing = angle * 0.22;
      ahead = mix(ahead, clamp(dist * 0.62, 4, 13), 0.5);
      back *= 0.95;
    } else if (s.mode === 'fight') {
      // (round only part of the way: further, and the cabin would be in the way)
      swing = angle * 0.5;
      // (up again as the fish comes in, to see it over the boat's side)
      up *= mix(1.2, 0.74, clamp((dist - 2.5 * h) / (3.5 * h), 0, 1));
      back *= 0.8;
      side *= 0.85;
      ahead = clamp(dist * 0.62, 2.6, 11);
      lookY = 0.7;
      fov = mix(48, 62, tall);
    }
    const c = Math.cos(swing), n = Math.sin(swing);
    // (behind him along the way he is turned, and a little to his right)
    this.toEye.set(-n * back + c * side, s.feet + up, c * back + n * side);
    if (s.mode !== 'aim') aimed = mix(swing, angle, 0.55);
    this.toLook.set(Math.sin(aimed) * ahead, s.feet + lookY, -Math.cos(aimed) * ahead);
    const k = this.fresh ? 1 : 1 - Math.exp(-(s.mode === 'fight' ? 2.4 : 1.9) * dt);
    this.eye.lerp(this.toEye, k);
    this.look.lerp(this.toLook, k);
    this.fov = mix(this.fov, fov, k);
    this.fresh = false;
    const cam = this.camera;
    cam.position.copy(this.eye);
    cam.up.set(0, 1, 0);
    cam.lookAt(this.look);
    if (Math.abs(cam.fov - this.fov) > 0.01 || cam.aspect !== s.aspect) {
      cam.fov = this.fov;
      cam.aspect = s.aspect;
      cam.updateProjectionMatrix();
    }
  }
}
