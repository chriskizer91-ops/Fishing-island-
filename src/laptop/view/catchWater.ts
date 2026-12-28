/**
 * What breaks the surface: rings that run out across the water and bend the
 * light, white water that tears into lace and bubbles and melts away, and
 * spray: fine drops of many sizes, drawn as streaks along the way they fly.
 * It is used at two distances. While he fishes, seen from behind him, it is
 * the splash of the float, a fish running or leaping. In the landing, close
 * up, there is more: the surface bulging as the fish comes up through it, its
 * shade on the water, a crown thrown up as it comes out, and drips running
 * off it while it is held, each leaving a small ring where it lands.
 *
 * The rings, foam, bulge and shade are worked out in the water's own drawing
 * program (`world/ocean.ts`, the uFx uniforms). The spray is one extra draw.
 */
import * as THREE from 'three';
import type { HullPlan } from '../../props/catchBoats/hull';
import { CLOSE_FOAMS, CLOSE_RINGS } from '../world/ocean';
import { Pool } from '../world/pool';

interface Ring { x: number; z: number; age: number; size: number }
interface Foam { x: number; z: number; age: number; size: number }

const RING_LIFE = 3.2;
const FOAM_LIFE = 2.6;
const DROPS = 2600;

const DROP_VERT = /* glsl */ `
attribute vec4 iPos; // where, and its radius (m)
attribute vec4 iVel; // which way it flies (m/s), and how bright it is
uniform float uStretch, uPx, uHide;
varying vec2 vQ;
varying float vLen, vA;
void main() {
  vec3 c = (viewMatrix * vec4(iPos.xyz, 1.0)).xyz;
  vec3 v = (viewMatrix * vec4(iVel.xyz, 0.0)).xyz;
  vec3 vd = normalize(c);
  // a drop is a streak along the way it moves across the view, as a camera would catch it
  vec3 along = (v - dot(v, vd) * vd) * uStretch;
  float L = length(along);
  vec3 ax = L > 1.0e-5 ? along / L : vec3(0.0, 1.0, 0.0);
  vec3 side = normalize(cross(vd, ax)); // (this way round the quad faces the eye)
  // never thinner than about a pixel: a drop smaller than that is drawn fainter instead
  float rad = max(iPos.w, uPx * -c.z * 0.9);
  float hl = L * 0.5;
  vec3 p = c - along * 0.5 + side * position.x * rad + ax * position.y * (hl + rad);
  vQ = vec2(position.x, position.y * (hl + rad) / rad);
  vLen = hl / rad;
  vA = iVel.w * (0.45 + 0.55 * iPos.w / rad) / (1.0 + vLen * 0.04);
  // (one flying right past the eye would be a big white blot: gone before it gets there)
  vA *= smoothstep(0.2, 0.6, -c.z);
  gl_Position = uHide > 0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * vec4(p, 1.0);
}`;

const DROP_FRAG = /* glsl */ `
uniform vec3 uLight;
varying vec2 vQ;
varying float vLen, vA;
void main() {
  float dy = max(abs(vQ.y) - vLen, 0.0);
  float d = length(vec2(vQ.x, dy));
  float body = 1.0 - smoothstep(0.45, 1.0, d);
  if (body <= 0.0) discard;
  // a drop is a little lens: a hot glint in the middle, its rim darker than what is behind it
  float core = 1.0 - smoothstep(0.0, 0.6, d);
  vec3 col = uLight * mix(0.4, 2.2, core * core * clamp(vA * 1.4, 0.0, 1.0));
  gl_FragColor = vec4(col, body * clamp(vA, 0.0, 1.0) * (0.6 + 0.4 * core));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class CatchWater {
  private readonly u: Record<string, THREE.IUniform>;
  private readonly rings: Ring[] = [];
  private readonly foams: Foam[] = [];
  // the drops: position, velocity, radius, brightness, age
  private readonly px = new Float32Array(DROPS);
  private readonly py = new Float32Array(DROPS);
  private readonly pz = new Float32Array(DROPS);
  private readonly vx = new Float32Array(DROPS);
  private readonly vy = new Float32Array(DROPS);
  private readonly vz = new Float32Array(DROPS);
  private readonly pr = new Float32Array(DROPS);
  private readonly pb = new Float32Array(DROPS);
  private readonly ring = new Uint8Array(DROPS);
  private live = 0;
  private readonly iPos: THREE.InstancedBufferAttribute;
  private readonly iVel: THREE.InstancedBufferAttribute;
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly dropMat: THREE.ShaderMaterial;
  readonly drops: THREE.Mesh;
  /** A soft light from behind the angler, only during the landing. */
  private readonly fill: THREE.DirectionalLight;
  private exposure = 1;
  on = false;
  /** The simulated water beside the boat. */
  readonly pool: Pool;
  /** Seen from further off, everything is drawn this many times as large, or it would be lost. */
  private grain = 1;

  constructor(private readonly scene: THREE.Scene, private readonly renderer: THREE.WebGLRenderer, private readonly waterHeight: (x: number, z: number) => number) {
    const water = scene.getObjectByName('water') as THREE.Mesh;
    this.u = (water.material as THREE.ShaderMaterial).uniforms;
    this.pool = new Pool(renderer, this.u.uHull, this.u.uHullX);
    this.u.tSlopes.value = this.pool.slopes.texture;
    this.u.tLight.value = this.pool.caustics.texture;
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
    this.geo.setIndex([0, 1, 2, 2, 1, 3]);
    this.iPos = new THREE.InstancedBufferAttribute(new Float32Array(DROPS * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.iVel = new THREE.InstancedBufferAttribute(new Float32Array(DROPS * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('iPos', this.iPos);
    this.geo.setAttribute('iVel', this.iVel);
    this.geo.instanceCount = 0;
    this.dropMat = new THREE.ShaderMaterial({
      vertexShader: DROP_VERT,
      fragmentShader: DROP_FRAG,
      uniforms: { uStretch: { value: 1 / 60 }, uPx: { value: 0.002 }, uHide: { value: 0 }, uLight: { value: new THREE.Color(1.5, 1.6, 1.7) } },
      transparent: true,
      depthWrite: false,
    });
    this.drops = new THREE.Mesh(this.geo, this.dropMat);
    this.drops.name = 'catch:spray';
    this.drops.frustumCulled = false;
    this.drops.renderOrder = 5;
    // (kept out of the water's under-the-surface picture, or it would show again, bent, under the surface)
    this.drops.onBeforeRender = (r, _s, cam) => {
      this.dropMat.uniforms.uHide.value = r.getRenderTarget() ? 1 : 0;
      const pc = cam as THREE.PerspectiveCamera;
      r.getDrawingBufferSize(size);
      this.dropMat.uniforms.uPx.value = (2 * Math.tan(((pc.fov ?? 60) * Math.PI) / 360)) / Math.max(1, size.y);
      this.dropMat.uniformsNeedUpdate = true;
    };
    // the fill is always there (so no drawing program has to be rebuilt when it comes on), but dark until a landing
    this.fill = new THREE.DirectionalLight(0xdbe9f2, 0);
    this.fill.name = 'catch:fill';
    scene.add(this.drops, this.fill, this.fill.target);
    this.far();
  }

  /** The landing starts: the water's close-up effects on, and the light for the close-up. */
  begin(eye: THREE.Vector3): void {
    if (this.on) return;
    this.clear();
    this.on = true;
    this.u.uFx.value = 1;
    this.u.uFxK.value = 1;
    this.grain = 1;
    this.pool.begin(eye.x * 0, -4.2);
    (this.u.uPool.value as THREE.Vector4).set(this.pool.box.x, this.pool.box.y, this.pool.box.z, 1);
    this.exposure = this.renderer.toneMappingExposure;
    this.fill.intensity = 0.55;
    this.fill.position.set(eye.x - 1.5, eye.y + 2.5, eye.z + 6);
    this.fill.target.position.set(eye.x, eye.y - 1.2, eye.z - 2);
  }

  /** The landing is over: everything back as it was. */
  end(): void {
    if (!this.on) return;
    this.on = false;
    (this.u.uPool.value as THREE.Vector4).w = 0;
    this.clear();
    this.renderer.toneMappingExposure = this.exposure;
    this.fill.intensity = 0;
    (this.u.uDome.value as THREE.Vector4).set(0, 0, 1, 0);
    (this.u.uShade.value as THREE.Vector4).set(0, 0, 0, 0);
    this.far();
  }
  /** As it is seen from behind him while he fishes. */
  private far(): void {
    this.u.uFx.value = 0.4;
    this.u.uFxK.value = this.grain = 2.4;
  }
  private clear(): void {
    this.rings.length = this.foams.length = 0;
    this.live = 0;
    this.geo.instanceCount = 0;
    this.push();
  }

  /** Something breaking the surface while he fishes: 0.2 a fish turning just under it, 1 a strong tail, 2 and up a big fish falling back in. */
  splash(x: number, z: number, size: number): void {
    const y = this.waterHeight(x, z);
    this.addRing(x, z, Math.min(2.4, 0.25 + size));
    if (size > 0.8) this.addRing(x + 0.3 * size, z - 0.2 * size, 0.6 * size);
    if (size > 0.4) {
      this.addFoam(x, z, 0.12 + size * 0.26);
      this.spray(x, y, z, Math.round(26 + 70 * Math.min(2.5, size)), 0.75 + 0.5 * size, 0.14 + 0.25 * size);
    }
  }

  /** A ring spreading from (x, z); size 1 is a fish's tail slapping the surface, 0.15 a drop. */
  addRing(x: number, z: number, size: number): void {
    if (this.on) {
      // (a true push on the simulated water; a drop is one touch, anything bigger bobs and sends a train of rings)
      if (size < 0.3) this.pool.touch(x, z, 0.03 + size * 0.05, -0.05 - size * 0.5);
      else this.pool.splash(x, z, 0.09 + 0.09 * size, -0.05 * size, 2.6 - 0.5 * Math.min(2, size), 0.35 + 0.12 * size);
      return;
    }
    if (this.rings.length >= CLOSE_RINGS) {
      // make room by dropping the one with least left in it
      let worst = 0, least = Infinity;
      this.rings.forEach((r, i) => {
        const left = r.size * Math.exp(-1.1 * r.age) * (1 - r.age / RING_LIFE);
        if (left < least) { least = left; worst = i; }
      });
      if (least > size) return;
      this.rings.splice(worst, 1);
    }
    this.rings.push({ x, z, age: 0, size });
  }

  /** White water at (x, z), about `size` metres across. */
  addFoam(x: number, z: number, size: number): void {
    if (this.on) return void this.pool.touch(x, z, 0.1 + size * 0.7, 0, 0.75);
    if (this.foams.length >= CLOSE_FOAMS) {
      let oldest = 0;
      this.foams.forEach((f, i) => { if (f.age > this.foams[oldest].age) oldest = i; });
      this.foams.splice(oldest, 1);
    }
    this.foams.push({ x, z, age: 0, size });
  }

  /** The surface bulging round something coming up through it (height in metres; 0 for none). */
  dome(x: number, z: number, radius: number, height: number): void {
    (this.u.uDome.value as THREE.Vector4).set(x, z, Math.max(0.05, radius), height);
  }

  /** The shade of something held over the water: a soft oval `half` metres long along (dx, dz). */
  shade(x: number, z: number, half: number, strength: number, dx: number, dz: number): void {
    (this.u.uShade.value as THREE.Vector4).set(x, z, Math.max(0.05, half), strength);
    const l = Math.hypot(dx, dz) || 1;
    (this.u.uShadeDir.value as THREE.Vector2).set(dx / l, dz / l);
  }

  /** One drop: where, how fast, its radius (m), how bright (0..1), and whether it leaves a ring where it lands. */
  drop(x: number, y: number, z: number, vx: number, vy: number, vz: number, r: number, bright = 0.8, ring = false): void {
    if (this.live >= DROPS) return;
    const k = this.live++;
    this.px[k] = x; this.py[k] = y; this.pz[k] = z;
    this.vx[k] = vx; this.vy[k] = vy; this.vz[k] = vz;
    this.pr[k] = r * this.grain; this.pb[k] = bright; this.ring[k] = ring ? 1 : 0;
  }

  /** Spray thrown up from (x, y, z): `n` drops, mostly fine, a few big; `power` about 1 for a strong tail slap. */
  spray(x: number, y: number, z: number, n: number, power: number, spread = 0.12): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, d = Math.random();
      const big = Math.random() < 0.25;
      const r = big ? 0.003 + Math.random() * 0.005 : 0.001 + Math.random() * Math.random() * 0.003;
      // (the fine ones fly faster and further)
      const s = power * (big ? 0.6 : 1) * (0.5 + Math.random());
      this.drop(x + Math.cos(a) * d * spread, y + 0.01, z + Math.sin(a) * d * spread, Math.cos(a) * (0.3 + d) * s, (1.4 + Math.random() * 2.4) * s, Math.sin(a) * (0.3 + d) * s, r, 0.45 + Math.random() * 0.55, big && Math.random() < 0.5);
    }
  }

  /**
   * The crown of water thrown up all round a fish as it is pulled out: drops leaving the outline of its body
   * (`len` metres long, lying along (dx, dz)) up and outward, and a sheet carried up with it.
   */
  crown(x: number, y: number, z: number, len: number, dx: number, dz: number, lift: number): void {
    const l = Math.hypot(dx, dz) || 1;
    const ax = dx / l, az = dz / l;
    for (let i = 0; i < 220; i++) {
      const a = Math.random() * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      // a point on an oval round the body, and the way out from it
      const ex = c * len * 0.5, ez = s * len * 0.14;
      const wx = x + ax * ex - az * ez, wz = z + az * ex + ax * ez;
      const ox = ax * c * 0.4 - az * s, oz = az * c * 0.4 + ax * s;
      const sheet = Math.random() < 0.35; // carried up with the fish
      const sp = sheet ? 0.15 + Math.random() * 0.3 : 0.4 + Math.random() * 0.9;
      const up = sheet ? lift * (0.5 + Math.random() * 0.6) : 1.2 + Math.random() * 1.8;
      const r = Math.random() < 0.3 ? 0.003 + Math.random() * 0.006 : 0.001 + Math.random() * 0.0025;
      this.drop(wx, y + 0.01, wz, ox * sp, up, oz * sp, r, 0.5 + Math.random() * 0.5, r > 0.002 && Math.random() < 0.3);
    }
    this.addRing(x, z, 1.4 + len * 0.4);
    this.addRing(x + ax * len * 0.3, z + az * len * 0.3, 0.9);
    this.addRing(x - ax * len * 0.3, z - az * len * 0.3, 0.9);
    this.addFoam(x, z, 0.2 + len * 0.3);
  }

  /** A fish falling back in (or tearing itself out): `size` 1 = a metre of fish, going the way (dx, dz). */
  crash(x: number, y: number, z: number, size: number, dx: number, dz: number, strength: number): void {
    const k = strength * (0.5 + 0.5 * size), p = this.pool;
    // a hollow punched in the water that closes and rebounds, and the ring of white it leaves
    p.splash(x, z, 0.17 + 0.17 * size, -3.3 * k, 1.3, 0.6, 0);
    p.splash(x + dx * 0.2 * size, z + dz * 0.2 * size, 0.1 + 0.08 * size, -1.5 * k, 2.3, 0.4, 0);
    p.touch(x, z, 0.12 + 0.16 * size, 0, 0.95 * strength);
    p.touch(x + dx * 0.25 * size, z + dz * 0.25 * size, 0.3 + 0.26 * size, 0, 0.6 * strength, true);
    this.spray(x, y, z, Math.round(260 * k), 1.25 * Math.sqrt(k), 0.16 + 0.22 * size);
  }

  /** Just before a frame is drawn. */
  paint(): void {
    if (this.on) this.pool.paint((this.u.uRipple.value as number) * 0.5 + 0.55, this.u.uSunDir.value as THREE.Vector3, this.u.uFocus.value as number);
  }
  /** Per frame. */
  update(dt: number): void {
    if (this.on) this.pool.update(dt);
    for (let i = this.rings.length - 1; i >= 0; i--) if ((this.rings[i].age += dt) > RING_LIFE) this.rings.splice(i, 1);
    for (let i = this.foams.length - 1; i >= 0; i--) if ((this.foams[i].age += dt) > FOAM_LIFE) this.foams.splice(i, 1);
    // the drops fly, slowed a little by the air, and go when they reach the water
    const pos = this.iPos.array as Float32Array, vel = this.iVel.array as Float32Array;
    let n = 0;
    for (let k = 0; k < this.live; k++) {
      const drag = Math.exp(-dt * (0.4 + 0.0006 / Math.max(0.0004, this.pr[k])));
      this.vx[k] *= drag;
      this.vz[k] *= drag;
      this.vy[k] = this.vy[k] * drag - 9.8 * dt;
      this.px[k] += this.vx[k] * dt;
      this.py[k] += this.vy[k] * dt;
      this.pz[k] += this.vz[k] * dt;
      if (this.vy[k] < 0 && this.py[k] < this.waterHeight(this.px[k], this.pz[k])) {
        if (this.ring[k]) this.addRing(this.px[k], this.pz[k], 0.12 + (this.pr[k] / this.grain) * 40);
        continue;
      }
      // (keep it: packed down over the gone ones)
      this.px[n] = this.px[k]; this.py[n] = this.py[k]; this.pz[n] = this.pz[k];
      this.vx[n] = this.vx[k]; this.vy[n] = this.vy[k]; this.vz[n] = this.vz[k];
      this.pr[n] = this.pr[k]; this.pb[n] = this.pb[k]; this.ring[n] = this.ring[k];
      pos[n * 4] = this.px[n]; pos[n * 4 + 1] = this.py[n]; pos[n * 4 + 2] = this.pz[n]; pos[n * 4 + 3] = this.pr[n];
      vel[n * 4] = this.vx[n]; vel[n * 4 + 1] = this.vy[n]; vel[n * 4 + 2] = this.vz[n]; vel[n * 4 + 3] = this.pb[n];
      n++;
    }
    this.live = n;
    this.geo.instanceCount = n;
    this.iPos.clearUpdateRanges();
    this.iVel.clearUpdateRanges();
    this.iPos.addUpdateRange(0, n * 4);
    this.iVel.addUpdateRange(0, n * 4);
    this.iPos.needsUpdate = this.iVel.needsUpdate = n > 0;
    this.push();
  }

  /** Light and exposure for the close-up (undone by `end`). */
  /** Keep the sea out of the boat, whose rail's outer edge is at z = `edge` (null = no boat). */
  hull(p: HullPlan | null, edge = 0): void {
    const h = this.u.uHull.value as THREE.Vector4;
    if (!p) return void h.set(0, 0, 0, 0);
    h.set(edge + p.beam / 2, p.beam / 2, p.transom, -9);
    (this.u.uHullX.value as THREE.Vector4).set(p.bow + 0.05, p.bowFrom, p.sternFrom, p.stern - 0.05);
  }
  /** The height below which the sea runs on under the hull (in a trough of the swell its straight sides stand clear). */
  hullFoot(y: number): void { (this.u.uHull.value as THREE.Vector4).w = y; }
  /** Turn the close-up's soft light to shine from `from` on `at`. */
  light(from: THREE.Vector3, at: THREE.Vector3, strength: number): void {
    this.fill.intensity = strength;
    this.fill.position.copy(from);
    this.fill.position.y += 0.8;
    this.fill.target.position.copy(at);
  }
  setExposure(k: number): void {
    this.renderer.toneMappingExposure = this.exposure * k;
  }

  private push(): void {
    (this.u.uFxN.value as THREE.Vector2).set(this.rings.length, this.foams.length);
    const rs = this.u.uRings.value as THREE.Vector4[], fs = this.u.uFoams.value as THREE.Vector4[];
    for (let i = 0; i < CLOSE_RINGS; i++) {
      const r = this.rings[i];
      if (r) rs[i].set(r.x, r.z, r.age, r.size);
      else rs[i].w = 0;
    }
    for (let i = 0; i < CLOSE_FOAMS; i++) {
      const f = this.foams[i];
      if (f) fs[i].set(f.x, f.z, f.age, f.size);
      else fs[i].w = 0;
    }
  }
}

const size = new THREE.Vector2();
