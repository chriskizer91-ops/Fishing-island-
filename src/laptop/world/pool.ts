/**
 * The water beside the boat as a real surface (laptop edition): a square of it is simulated on the graphics chip, so
 * whatever breaks the surface sends out true waves that spread, cross, run round things and bounce off the boat.
 * From its slopes come two pictures the sea's own drawing program uses (`ocean.ts`):
 *  - `slopes`: how the surface tilts everywhere, with a light breeze's ripples added, and where there is foam;
 *  - `caustics`: the sunlight those slopes gather and spread on the bottom, the moving net of light.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/** Metres across, points across, and how fast the waves run (m/s). */
export const POOL = { size: 11, grid: 640, speed: 1.3 };
const SOURCES = 28;
const STEP = 1 / 60;

/** The breeze's ripples: directions, lengths and heights of a few dozen little waves, the same every time. */
const RIPPLES = 22;
const ripples = Array.from({ length: RIPPLES }, (_, i) => {
  const r = (n: number): number => { const s = Math.sin((i + 1) * 127.1 + n * 311.7) * 43758.5453; return s - Math.floor(s); };
  const len = 0.16 * Math.pow(8.5, i / (RIPPLES - 1)) * (0.85 + 0.3 * r(1)), a = -1.9 + (r(2) - 0.5) * 2.7, k = (Math.PI * 2) / len;
  return { x: Math.cos(a) * k, z: Math.sin(a) * k, w: Math.sqrt(9.8 * k + 7.4e-5 * k * k * k), s: 0.021 * Math.pow(len, 0.12) * (0.6 + 0.8 * r(3)), p: r(4) * 6.283 };
});
const f = (n: number): string => n.toFixed(4);

const FULL = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const HULL = /* glsl */ `
uniform vec4 uHull, uHullX;
// inside the boat, where there is no water (the same sum as in ocean.ts)
float inBoat(vec2 p) {
  if (uHull.y <= 0.0 || p.x < uHullX.x || p.x > uHullX.w) return 0.0;
  float b = max(0.0, (uHullX.y - p.x) / (uHullX.y - uHullX.x)), s = max(0.0, (p.x - uHullX.z) / (uHullX.w - uHullX.z));
  return abs(p.y - uHull.x) < uHull.y * (1.0 - pow(b, 2.2)) * (1.0 - (1.0 - uHull.z) * s * s) - 0.05 ? 1.0 : 0.0;
}`;

// height, speed, foam and how new the foam is
const SIM = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tState;
uniform vec4 uBox; // middle x, z, metres across, one cell (uv)
uniform float uDt, uSpeed;
uniform int uCount;
uniform vec4 uSrc[SOURCES]; // x, z, radius, push (m/s)
uniform vec4 uSrcB[SOURCES]; // foam, 1 = a ring of it, unused
${HULL}
void main() {
  vec2 p = uBox.xy + (vUv - 0.5) * uBox.z;
  vec4 s = texture2D(tState, vUv);
  float e = uBox.w;
  vec4 a = texture2D(tState, vUv + vec2(e, 0.0)), b = texture2D(tState, vUv - vec2(e, 0.0)), c = texture2D(tState, vUv + vec2(0.0, e)), d = texture2D(tState, vUv - vec2(0.0, e));
  float cell = uBox.z * e;
  // (against the boat's side the water stands: the wave comes back)
  if (inBoat(p + vec2(cell, 0.0)) > 0.5) a.rg = s.rg;
  if (inBoat(p - vec2(cell, 0.0)) > 0.5) b.rg = s.rg;
  if (inBoat(p + vec2(0.0, cell)) > 0.5) c.rg = s.rg;
  if (inBoat(p - vec2(0.0, cell)) > 0.5) d.rg = s.rg;
  vec4 lap = (a + b + c + d - 4.0 * s) / (cell * cell);
  float v = s.g + (uSpeed * uSpeed * lap.r + 0.0042 * lap.g) * uDt;
  // it dies away, sooner toward the edge of the square, so nothing comes back from there
  vec2 q = abs(vUv - 0.5) * 2.0;
  float rim = smoothstep(0.8, 1.0, max(q.x, q.y));
  v *= exp(-uDt * (0.3 + 9.0 * rim));
  float h = (s.r + v * uDt) * exp(-uDt * (0.15 + 6.0 * rim));
  // foam spreads a little and melts
  float foam = max(0.0, (s.b + 0.0016 * lap.b * uDt) * exp(-uDt * 0.62) - uDt * 0.012), fresh = s.a * exp(-uDt * 2.6);
  for (int i = 0; i < SOURCES; i++) {
    if (i >= uCount) break;
    vec4 r = uSrc[i];
    vec2 o = p - r.xy;
    float d2 = dot(o, o) / (r.z * r.z);
    if (d2 > 12.0) continue;
    v += r.w * (1.0 - d2) * exp(-d2) / (1.0 + 14.0 * abs(s.r)); // (the higher it stands already, the less it gives)
    if (uSrcB[i].x > 0.0) {
      // (never a neat disc or hoop: its outline is torn, thick here and thin there)
      float an = atan(o.y, o.x), rag = 0.16 * sin(an * 3.0 + r.x * 9.0) + 0.12 * sin(an * 7.0 + r.y * 13.0) + 0.07 * sin(an * 17.0 + r.x * 31.0);
      d2 = pow(max(0.0, sqrt(d2) + rag), 2.0);
      float w = uSrcB[i].y > 0.5 ? exp(-pow((sqrt(d2) - 1.0) / 0.2, 2.0)) * (0.35 + 0.65 * smoothstep(-0.5, 0.8, sin(an * 2.0 + r.y * 7.0) + 0.6 * sin(an * 5.0 + r.x * 5.0))) : exp(-d2 * d2);
      foam = min(1.4, foam + uSrcB[i].x * w);
      fresh = min(1.0, fresh + uSrcB[i].x * w);
    }
  }
  h = clamp(h, -0.35, 0.35);
  if (inBoat(p) > 0.5) { h = 0.0; v = 0.0; foam = 0.0; fresh = 0.0; }
  gl_FragColor = vec4(h, clamp(v, -6.0, 6.0), foam, fresh);
}`;

const SLOPES = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tState;
uniform vec4 uBox;
uniform float uTime, uBreeze;
void main() {
  vec2 p = uBox.xy + (vUv - 0.5) * uBox.z;
  float e = uBox.w, cell = uBox.z * e;
  vec4 s = texture2D(tState, vUv);
  vec2 g = vec2(texture2D(tState, vUv + vec2(e, 0.0)).r - texture2D(tState, vUv - vec2(e, 0.0)).r, texture2D(tState, vUv + vec2(0.0, e)).r - texture2D(tState, vUv - vec2(0.0, e)).r) / (2.0 * cell);
  // the breeze comes in slow patches
  float gust = 0.75 + 0.35 * sin(p.x * 0.7 + 1.7 * sin(p.y * 0.4 + uTime * 0.21) + uTime * 0.3) * sin(p.y * 0.6 - uTime * 0.23);
  vec2 w = vec2(0.0);
  // (one set of waves is bent by the last, or their crossing would show a pattern)
  vec2 o = p;
${ripples.map((r) => `  { float c = ${f(r.s)} * cos(${f(r.x)} * o.x + ${f(r.z)} * o.y - ${f(r.w)} * uTime + ${f(r.p)}); w += c * vec2(${f(r.x / Math.hypot(r.x, r.z))}, ${f(r.z / Math.hypot(r.x, r.z))}); o += c * vec2(${f(-r.z / Math.hypot(r.x, r.z))}, ${f(r.x / Math.hypot(r.x, r.z))}) * 0.9; }`).join('\n')}
  gl_FragColor = vec4(g + w * gust * uBreeze, s.b, s.a);
}`;

// A fine sheet of points, each moved to where the sun's ray through it meets the bottom; each little triangle is as
// bright as it has been squeezed.
const LIGHT_V = /* glsl */ `
uniform sampler2D tSlopes;
uniform vec3 uSun; // the way the light travels
uniform float uFar; // how far down the light is gathered, as a share of the square
varying vec2 vOld, vNew;
void main() {
  vec2 at = position.xy;
  vec2 g = textureLod(tSlopes, at, 1.0).rg;
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 r = refract(uSun, n, 0.752), r0 = refract(uSun, vec3(0.0, 1.0, 0.0), 0.752);
  vec2 to = at + (r.xz / -r.y - r0.xz / -r0.y) * uFar;
  vOld = at;
  vNew = to;
  gl_Position = vec4(to * 2.0 - 1.0, 0.0, 1.0);
}`;
const LIGHT_F = /* glsl */ `
varying vec2 vOld, vNew;
void main() {
  vec2 a = dFdx(vOld), b = dFdy(vOld), c = dFdx(vNew), d = dFdy(vNew);
  float was = abs(a.x * b.y - a.y * b.x), now = abs(c.x * d.y - c.y * d.x);
  gl_FragColor = vec4(vec3(min(was / max(now, 1.0e-9), 7.0)), 1.0);
}`;

interface Wave { x: number; z: number; r: number; push: number; beat: number; dies: number; age: number; foam: number; ring: boolean }

export class Pool {
  readonly slopes: THREE.WebGLRenderTarget;
  readonly caustics: THREE.WebGLRenderTarget;
  /** Middle x, z and metres across, for the sea's drawing program. */
  readonly box = new THREE.Vector4(0, 0, POOL.size, 1 / POOL.grid);
  private a: THREE.WebGLRenderTarget;
  private b: THREE.WebGLRenderTarget;
  private readonly quad = new FullScreenQuad();
  private readonly sim: THREE.ShaderMaterial;
  private readonly tilt: THREE.ShaderMaterial;
  private readonly light: THREE.Mesh;
  private readonly lightScene = new THREE.Scene();
  private readonly lightCam = new THREE.OrthographicCamera();
  private readonly waves: Wave[] = [];
  private readonly once: { x: number; z: number; r: number; push: number; foam: number; ring: boolean }[] = [];
  private left = 0;
  private time = 0;

  constructor(private readonly renderer: THREE.WebGLRenderer, hull: THREE.IUniform, hullX: THREE.IUniform) {
    const fine = renderer.extensions.has('OES_texture_float_linear') && renderer.extensions.has('EXT_color_buffer_float');
    const plain = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false } as const;
    const state = (): THREE.WebGLRenderTarget => new THREE.WebGLRenderTarget(POOL.grid, POOL.grid, { ...plain, type: fine ? THREE.FloatType : THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.a = state();
    this.b = state();
    this.slopes = new THREE.WebGLRenderTarget(1024, 1024, { ...plain, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 });
    this.caustics = new THREE.WebGLRenderTarget(1024, 1024, { ...plain, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
    const mat = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({ vertexShader: FULL, fragmentShader, uniforms, defines: { SOURCES }, depthTest: false, depthWrite: false });
    this.sim = mat(SIM, {
      tState: { value: null }, uBox: { value: this.box }, uDt: { value: STEP / 3 }, uSpeed: { value: POOL.speed }, uCount: { value: 0 },
      uSrc: { value: Array.from({ length: SOURCES }, () => new THREE.Vector4()) }, uSrcB: { value: Array.from({ length: SOURCES }, () => new THREE.Vector4()) }, uHull: hull, uHullX: hullX,
    });
    this.tilt = mat(SLOPES, { tState: { value: null }, uBox: { value: this.box }, uTime: { value: 0 }, uBreeze: { value: 1 } });
    const n = 420, pos = new Float32Array((n + 1) * (n + 1) * 3), idx = new Uint32Array(n * n * 6);
    for (let j = 0, k = 0; j <= n; j++) for (let i = 0; i <= n; i++) { pos[k++] = i / n; pos[k++] = j / n; pos[k++] = 0; }
    for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const o = i + j * (n + 1);
      idx.set([o, o + 1, o + n + 1, o + 1, o + n + 2, o + n + 1], k);
      k += 6;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.light = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      vertexShader: LIGHT_V, fragmentShader: LIGHT_F, uniforms: { tSlopes: { value: this.slopes.texture }, uSun: { value: new THREE.Vector3(0, -1, 0) }, uFar: { value: 0.1 } },
      depthTest: false, depthWrite: false, side: THREE.DoubleSide, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    }));
    this.light.frustumCulled = false;
    this.lightScene.add(this.light);
  }

  /** Still water, its middle at (x, z). */
  begin(x: number, z: number): void {
    this.box.x = x;
    this.box.y = z;
    this.waves.length = this.once.length = 0;
    const was = this.renderer.getRenderTarget(), colour = this.renderer.getClearColor(new THREE.Color()), alpha = this.renderer.getClearAlpha();
    this.renderer.setClearColor(0, 0);
    for (const t of [this.a, this.b]) { this.renderer.setRenderTarget(t); this.renderer.clear(); }
    this.renderer.setClearColor(colour, alpha);
    this.renderer.setRenderTarget(was);
  }

  /**
   * Something breaks the surface at (x, z): `r` across (m), `push` how hard (m/s). It bobs `beat` times a second, dying
   * away in about `dies` seconds, so a train of rings runs out from it. `foam` 0..1 is left where it was thrashed.
   */
  splash(x: number, z: number, r: number, push: number, beat = 2.2, dies = 0.45, foam = 0, ring = false): void {
    if (this.waves.length > 16) this.waves.shift();
    this.waves.push({ x, z, r: Math.max(0.035, r), push, beat, dies, age: 0, foam, ring });
  }
  /** A push for this one moment (a drop landing, a body moving through the surface). */
  touch(x: number, z: number, r: number, push: number, foam = 0, ring = false): void {
    if (this.once.length < 64) this.once.push({ x, z, r: Math.max(0.03, r), push, foam, ring });
  }

  private draw(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget): void {
    this.quad.material = m;
    this.renderer.setRenderTarget(to);
    this.quad.render(this.renderer);
  }

  /** Move the water on by `dt` seconds. */
  update(dt: number): void {
    const r = this.renderer, was = r.getRenderTarget(), auto = r.autoClear;
    r.autoClear = false;
    this.left = Math.min(this.left + dt, STEP * 4);
    const u = this.sim.uniforms;
    while (this.left >= STEP * 0.999) {
      this.left -= STEP;
      this.time += STEP;
      const src = u.uSrc.value as THREE.Vector4[], srcB = u.uSrcB.value as THREE.Vector4[];
      let n = 0;
      for (let i = this.waves.length - 1; i >= 0; i--) {
        const w = this.waves[i];
        if (n < SOURCES) {
          src[n].set(w.x, w.z, w.r, w.push * STEP * 9 * Math.cos(w.age * w.beat * 6.283) * Math.exp(-w.age / w.dies));
          srcB[n++].set(w.age === 0 ? w.foam : 0, w.ring ? 1 : 0, 0, 0);
        }
        w.age += STEP;
        if (w.age > w.dies * 4) this.waves.splice(i, 1);
      }
      while (this.once.length && n < SOURCES) {
        const o = this.once.shift()!;
        src[n].set(o.x, o.z, o.r, o.push);
        srcB[n++].set(o.foam, o.ring ? 1 : 0, 0, 0);
      }
      for (let k = 0; k < 3; k++) { // (three small steps: at two the finest waves would run away)
        u.uCount.value = k ? 0 : n;
        u.tState.value = this.a.texture;
        this.draw(this.sim, this.b);
        [this.a, this.b] = [this.b, this.a];
      }
    }
    r.autoClear = auto;
    r.setRenderTarget(was);
  }

  /**
   * Make the two pictures, once before each frame is drawn: the slopes, with this much breeze, and the light on the
   * bottom for a sun in this direction, gathered `depth` metres down.
   */
  paint(breeze: number, sunDir: THREE.Vector3, depth: number): void {
    this.tilt.uniforms.tState.value = this.a.texture;
    this.tilt.uniforms.uTime.value = this.time;
    this.tilt.uniforms.uBreeze.value = breeze;
    const before = this.renderer.getRenderTarget();
    this.draw(this.tilt, this.slopes);
    this.renderer.setRenderTarget(before);
    const r = this.renderer, was = r.getRenderTarget(), m = this.light.material as THREE.ShaderMaterial, colour = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha();
    (m.uniforms.uSun.value as THREE.Vector3).copy(sunDir).negate();
    m.uniforms.uFar.value = depth / POOL.size;
    r.setRenderTarget(this.caustics);
    r.setClearColor(0, 1);
    r.clear();
    r.render(this.lightScene, this.lightCam);
    r.setClearColor(colour, alpha);
    r.setRenderTarget(was);
  }
}
