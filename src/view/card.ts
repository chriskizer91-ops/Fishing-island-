/**
 * The picture on the catch card: the fish you just landed, as the real 3D
 * model, swimming in place (the owner's choice, 2026-12-09). It has its own
 * small canvas and its own camera, and uses the close-up build of the fish.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { disposeFish, fishLength, fishModel, prepareFish, releaseFish, wiggle } from '../fish/kit';
import type { Fish } from '../game/catch';
import { classId } from './swimmers';

export class CardView {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(28, 2, 0.01, 100);
  private fish: THREE.Group | null = null;
  private shown: { species: string; cls: string } | null = null;
  private ticket = 0;
  private clock = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.environment = new THREE.PMREMGenerator(this.renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.5;
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(-1.5, 4, -3);
    const fill = new THREE.DirectionalLight(0xbfe8f0, 0.5);
    fill.position.set(1, -2, -2);
    this.scene.add(key, fill, new THREE.HemisphereLight(0xffffff, 0x9fb8c0, 0.9));
  }

  /** Which build of the fish is on the card now (for the checks). */
  detail: 'none' | 'swim' | 'hero' = 'none';

  /**
   * Show this fish. The close-up skin takes a moment to paint, so the in-water
   * build goes on the card at once and is swapped for the close-up when it is ready.
   */
  async show(fish: Fish): Promise<void> {
    const cls = classId(fish);
    this.clear();
    const mine = this.ticket;
    this.put(fishModel(fish.species, cls, 'swim'), 'swim');
    this.frame(fishLength(fish.species, cls));
    this.shown = { species: fish.species, cls };
    await prepareFish(fish.species, cls, 'hero', 14);
    if (mine !== this.ticket) return;
    this.put(fishModel(fish.species, cls, 'hero'), 'hero');
  }

  private put(model: THREE.Group, detail: 'swim' | 'hero'): void {
    if (this.fish) {
      this.scene.remove(this.fish);
      disposeFish(this.fish);
    }
    this.fish = model;
    this.detail = detail;
    this.scene.add(model);
  }

  private frame(length: number): void {
    const w = this.canvas.clientWidth || 2, h = this.canvas.clientHeight || 1;
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // far enough back that the whole fish fits across the card with a little room
    const d = (length * 1.2) / (2 * Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect);
    this.camera.position.set(0, length * 0.06, -Math.max(d, length * 1.1));
    this.camera.near = length * 0.05;
    this.camera.far = length * 20;
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
  }

  update(dt: number): void {
    if (!this.fish) return;
    this.clock += dt;
    wiggle(this.fish, this.clock, 0.3);
    // head to the left, like the owner's pictures, turning a little toward and away from you
    this.fish.rotation.y = Math.sin(this.clock * 0.5) * 0.45;
    this.fish.position.y = Math.sin(this.clock * 0.9) * 0.01 * (this.fish.userData.length as number);
    this.renderer.render(this.scene, this.camera);
  }

  clear(): void {
    this.ticket++;
    if (this.fish) {
      this.scene.remove(this.fish);
      disposeFish(this.fish);
      this.fish = null;
    }
    this.detail = 'none';
    // the close-up skin is large; let it go once the card is closed
    if (this.shown) releaseFish(this.shown.species, this.shown.cls, 'hero');
    this.shown = null;
  }
}
