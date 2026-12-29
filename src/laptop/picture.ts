/**
 * How the laptop edition's picture is put together: the scene is drawn with its full range of light, smoothed, and
 * then treated as a camera would: the brightest glints bloom a little, the light falls off toward the corners, the
 * colours are graded, and a trace of grain ties it together.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import type { World } from '../world/world';

export type Quality = 'best' | 'good' | 'fast';
const LOOK: Record<Quality, { ratio: number; samples: number; bloom: boolean }> = {
  best: { ratio: 2, samples: 4, bloom: true }, good: { ratio: 1.25, samples: 4, bloom: true }, fast: { ratio: 1, samples: 0, bloom: false },
};
const VERT = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
/** Only what is brighter than white, and a smaller picture of it. */
const BRIGHT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tIn;
uniform vec2 uTexel;
uniform float uOver;
void main() {
  vec3 c = vec3(0.0);
  float w = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 s = texture2D(tIn, vUv + vec2(float(x), float(y)) * uTexel).rgb;
    s = max(s - uOver, 0.0);
    // (one very bright dot must not flicker: it counts for less)
    float k = 1.0 / (1.0 + max(s.r, max(s.g, s.b)));
    c += s * k; w += k;
  }
  gl_FragColor = vec4(c / w, 1.0);
}`;
const GROW = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tIn, tWith;
uniform vec2 uTexel;
void main() {
  vec3 c = texture2D(tIn, vUv).rgb * 4.0;
  c += texture2D(tIn, vUv + uTexel * vec2(1.0, 0.0)).rgb * 2.0 + texture2D(tIn, vUv - uTexel * vec2(1.0, 0.0)).rgb * 2.0 + texture2D(tIn, vUv + uTexel * vec2(0.0, 1.0)).rgb * 2.0 + texture2D(tIn, vUv - uTexel * vec2(0.0, 1.0)).rgb * 2.0;
  c += texture2D(tIn, vUv + uTexel).rgb + texture2D(tIn, vUv - uTexel).rgb + texture2D(tIn, vUv + uTexel * vec2(1.0, -1.0)).rgb + texture2D(tIn, vUv + uTexel * vec2(-1.0, 1.0)).rgb;
  gl_FragColor = vec4(c / 16.0 + texture2D(tWith, vUv).rgb, 1.0);
}`;
const GRADE = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tIn, tBloom;
uniform vec2 uTexel;
uniform float uTime, uBloom, uExposure;
// ACES as fitted by Stephen Hill (three.js uses the same), so the colours made for the game hold
vec3 aces(vec3 c) {
  c = mat3(0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * (c * uExposure / 0.6);
  c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.432951) + 0.238081);
  return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0);
}
void main() {
  vec3 c = texture2D(tIn, vUv).rgb;
  // a little sharper, the way a camera delivers it (never on the brightest dots)
  vec3 n = texture2D(tIn, vUv + vec2(uTexel.x, 0.0)).rgb + texture2D(tIn, vUv - vec2(uTexel.x, 0.0)).rgb + texture2D(tIn, vUv + vec2(0.0, uTexel.y)).rgb + texture2D(tIn, vUv - vec2(0.0, uTexel.y)).rgb;
  vec3 d = c - n * 0.25;
  c = max(vec3(0.0), c + clamp(d, -0.12, 0.12) * 0.35);
  c += texture2D(tBloom, vUv).rgb * uBloom;
  vec2 q = vUv - 0.5;
  c *= 1.0 - dot(q, q) * 0.42;
  c = aces(c);
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0031308)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  // the grade: a gentle curve, deep tones a touch cool, light ones a touch warm
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);
  c += mix(vec3(-0.006, 0.002, 0.008), vec3(0.012, 0.005, -0.008), smoothstep(0.15, 0.85, l));
  c = mix(vec3(l), c, 0.96);
  float g = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  c += g * 0.018 * (1.0 - 0.6 * l);
  gl_FragColor = vec4(c, 1.0);
}`;

export class Picture {
  /** The graphics chip, as the browser names it. */
  readonly chip: string;
  private quality: Quality = 'best';
  private full: THREE.WebGLRenderTarget | null = null;
  private down: THREE.WebGLRenderTarget[] = [];
  private up: THREE.WebGLRenderTarget[] = [];
  private readonly quad = new FullScreenQuad();
  private readonly bright: THREE.ShaderMaterial;
  private readonly grow: THREE.ShaderMaterial;
  private readonly grade: THREE.ShaderMaterial;
  private readonly black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  private time = 0;
  /** Called before each picture is drawn. */
  before: () => void = () => undefined;
  /** Water in the air bends what is behind it: while there is any, it is given a picture of the scene without it. */
  glass: { object: THREE.Object3D; setScene(t: THREE.Texture, w: number, h: number): void } | null = null;
  private behind: THREE.WebGLRenderTarget | null = null;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly world: World, private readonly camera: THREE.PerspectiveCamera) {
    const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    this.chip = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)).replace(/^ANGLE \([^,]*, ([^,(]*).*$/, '$1').trim().slice(0, 60);
    this.black.needsUpdate = true;
    const mat = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
    this.bright = mat(BRIGHT, { tIn: { value: null }, uTexel: { value: new THREE.Vector2() }, uOver: { value: 1.4 } });
    this.grow = mat(GROW, { tIn: { value: null }, tWith: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.grade = mat(GRADE, { tIn: { value: null }, tBloom: { value: this.black }, uTexel: { value: new THREE.Vector2() }, uTime: { value: 0 }, uBloom: { value: 0.1 }, uExposure: { value: 1 } });
  }
  setQuality(q: Quality): void { this.quality = q; }
  resize(w: number, h: number, ratio: number): void {
    const look = LOOK[this.quality], pr = Math.min(look.ratio, ratio);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.world.resize(w, h, pr);
    const W = Math.floor(w * pr), H = Math.floor(h * pr);
    this.full?.dispose();
    this.behind?.dispose();
    this.behind = new THREE.WebGLRenderTarget(W >> 1, H >> 1, { type: THREE.HalfFloatType });
    for (const t of [...this.down, ...this.up]) t.dispose();
    this.full = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: look.samples });
    this.down = [];
    this.up = [];
    if (look.bloom) for (let i = 1; i <= 5; i++) {
      const t = (): THREE.WebGLRenderTarget => new THREE.WebGLRenderTarget(Math.max(2, W >> i), Math.max(2, H >> i), { type: THREE.HalfFloatType, depthBuffer: false });
      this.down.push(t());
      this.up.push(t());
    }
  }
  private pass(m: THREE.ShaderMaterial, from: THREE.Texture, to: THREE.WebGLRenderTarget | null): void {
    m.uniforms.tIn.value = from;
    const img = from.image as { width: number; height: number };
    (m.uniforms.uTexel.value as THREE.Vector2).set(1 / img.width, 1 / img.height);
    this.quad.material = m;
    this.renderer.setRenderTarget(to);
    this.quad.render(this.renderer);
  }
  render(dt: number): void {
    if (!this.full) return;
    this.time += dt;
    this.before();
    const r = this.renderer, g = this.glass;
    if (g && g.object.visible && this.behind) {
      const sea = (this.world.scene.getObjectByName('water') as THREE.Mesh).material as THREE.ShaderMaterial, screen = sea.uniforms.uScreen.value as THREE.Vector2, w = screen.x, h = screen.y;
      const shadows = r.shadowMap.autoUpdate;
      g.object.visible = false;
      screen.set(this.behind.width, this.behind.height);
      r.shadowMap.autoUpdate = false;
      r.setRenderTarget(this.behind);
      r.render(this.world.scene, this.camera);
      r.shadowMap.autoUpdate = shadows;
      screen.set(w, h);
      g.object.visible = true;
      g.setScene(this.behind.texture, this.behind.width, this.behind.height);
    }
    r.setRenderTarget(this.full);
    this.world.render(this.camera);
    let glow: THREE.Texture = this.black;
    if (this.down.length) {
      let from = this.full.texture;
      this.down.forEach((t, i) => { this.bright.uniforms.uOver.value = i ? 0 : 1.4; this.pass(this.bright, from, t); from = t.texture; });
      let last = this.down[this.down.length - 1].texture;
      for (let i = this.down.length - 2; i >= 0; i--) { this.grow.uniforms.tWith.value = this.down[i].texture; this.pass(this.grow, last, this.up[i]); last = this.up[i].texture; }
      glow = last;
    }
    this.grade.uniforms.tBloom.value = glow;
    this.grade.uniforms.uTime.value = this.time;
    this.grade.uniforms.uExposure.value = r.toneMappingExposure;
    this.pass(this.grade, this.full.texture, null);
  }
}
