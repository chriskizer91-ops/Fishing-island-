/** How the laptop edition's picture is put together (this first version only draws the scene). */
import * as THREE from 'three';
import type { World } from '../world/world';

export type Quality = 'best' | 'good' | 'fast';
export class Picture {
  /** The graphics chip, as the browser names it. */
  readonly chip: string;
  private quality: Quality = 'best';
  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly world: World, private readonly camera: THREE.PerspectiveCamera) {
    const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    this.chip = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)).replace(/^ANGLE \((.*?)(, D3D.*| Direct3D.*|, OpenGL.*)?\)$/, '$1').slice(0, 70);
  }
  setQuality(q: Quality): void { this.quality = q; }
  resize(w: number, h: number, ratio: number): void {
    const pr = Math.min(this.quality === 'best' ? 2 : this.quality === 'good' ? 1.25 : 1, ratio);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.world.resize(w, h, pr);
  }
  render(_dt: number): void { this.world.render(this.camera); }
}
