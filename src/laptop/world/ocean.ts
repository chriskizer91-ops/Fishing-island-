/**
 * LAPTOP EDITION. The sea of src/world/ocean.ts, with another way of drawing the water in the close-up of a catch
 * (`closeUp` below): it is given the simulated surface beside the boat (`pool.ts`) and bends what is under it as water
 * does, lets the sun's net of light play over the bottom, and mirrors sky and trees on every little slope.
 */
/**
 * The water. Brought over from the sailboat game (Sandcastle Cays,
 * `src/render/ocean.ts`), with a few things from the raft game's newer copy
 * of the same water (`raft-simulation/src/ocean.js`): light dancing on
 * whatever is just under the surface, the wash sliding up a beach, and the
 * sun's "burning road" when it is low.
 *
 * You can see into it. Whatever is under the surface (sand, a fish, a hull)
 * is drawn first into a small hidden picture; the water then shows that
 * picture, bent a little by the ripples and fading into the water's own
 * colour the deeper the thing lies. On top of that the surface reflects the
 * sky, sparkles where the sun hits it, and foams in a thin line wherever
 * something breaks it. At night anything that disturbs it glows.
 *
 * Changes for the fishing game:
 *  - How fast things fade is worked out from how DEEP they are (and the way
 *    light bends going into water), not from how far the line of sight runs
 *    under the surface. From the angler's low viewpoint that is what lets a
 *    fish two metres down, twenty metres out, still show as a shape with some
 *    of its colour. The clearness of each water is one setting (`absorb`).
 *  - Each place has its own water: colours, clearness, how big the waves are,
 *    how rippled the surface is (`WaterLook`).
 *  - Still water mirrors the trees on the bank (`bank`), not just the sky.
 *  - The squalls and the "sheltered behind an island" map are left out.
 *
 * The same wave numbers run on the processor (`heightAt`) for anything that
 * floats, so what you see is where things float.
 */
import * as THREE from 'three';
import { waterDetailTexture } from '../../world/paint';

const G = 9.8;

/** Chop and a longer swell that rolls in toward the angler (+z is behind them, where the beach is). */
export const WAVES = [
  { dir: [0.25, 1.0], len: 14, amp: 0.14, phase: 0.0 },
  { dir: [-1.0, 0.3], len: 7.5, amp: 0.075, phase: 1.7 },
  { dir: [-0.55, 0.8], len: 4.2, amp: 0.04, phase: 4.1 },
  { dir: [-0.9, -0.45], len: 2.4, amp: 0.018, phase: 2.6 },
].map(wave);

/** The open sea's long swell: only used out on blue water and the reef edge. */
export const OPEN_WAVES = [
  { dir: [-1.0, 0.12], len: 52, amp: 0.5, phase: 0.4 },
  { dir: [-0.85, -0.5], len: 33, amp: 0.27, phase: 2.2 },
  { dir: [-0.95, 0.38], len: 21, amp: 0.13, phase: 5.0 },
].map(wave);

function wave(w: { dir: number[]; len: number; amp: number; phase: number }) {
  const l = Math.hypot(w.dir[0], w.dir[1]);
  const k = (Math.PI * 2) / w.len;
  return { dx: w.dir[0] / l, dz: w.dir[1] / l, k, w: Math.sqrt(G * k), amp: w.amp, phase: w.phase };
}
const OPEN_SWELL_MAX = OPEN_WAVES.reduce((a, w) => a + w.amp, 0);

function sumWaves(list: typeof WAVES, x: number, z: number, t: number): number {
  let h = 0;
  for (const w of list) h += w.amp * Math.sin(w.k * (w.dx * x + w.dz * z) - w.w * t + w.phase);
  return h;
}

function smoothstep(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * How big the waves are over a sea floor at height `floor` (metres, water
 * level = 0): nothing over the beach, gentle in the shallows, full size in
 * deep water. The water's drawing program computes exactly the same thing.
 */
export function swellAt(floor: number): number {
  const shore = smoothstep(0.32, -0.1, floor);
  const deep = smoothstep(-5, -14, floor);
  return shore * (0.42 + 0.58 * deep);
}

/** The height of the sea floor and land around a place, as a picture the water can read (so waves die at the beach). */
export class SeaFloorMap {
  readonly tex: THREE.DataTexture;
  readonly rect: THREE.Vector4;
  /**
   * @param floorAt height of the sea floor and land (metres)
   * @param size    metres covered, centred on (cx, cz)
   */
  constructor(
    readonly floorAt: (x: number, z: number) => number,
    cx: number,
    cz: number,
    size: number,
    res: number,
  ) {
    const data = new Uint16Array(res * res);
    const x0 = cx - size / 2;
    const z0 = cz - size / 2;
    for (let zi = 0; zi < res; zi++) {
      for (let xi = 0; xi < res; xi++) {
        const x = x0 + ((xi + 0.5) / res) * size;
        const z = z0 + ((zi + 0.5) / res) * size;
        data[xi + zi * res] = THREE.DataUtils.toHalfFloat(floorAt(x, z));
      }
    }
    this.tex = new THREE.DataTexture(data, res, res, THREE.RedFormat, THREE.HalfFloatType);
    this.tex.magFilter = THREE.LinearFilter;
    this.tex.minFilter = THREE.LinearFilter;
    this.tex.wrapS = this.tex.wrapT = THREE.ClampToEdgeWrapping;
    this.tex.needsUpdate = true;
    this.rect = new THREE.Vector4(x0, z0, size, size);
  }
  /** Is (x, z) on the map? Off it, the water is taken to be deep. */
  covers(x: number, z: number): boolean {
    return x > this.rect.x && z > this.rect.y && x < this.rect.x + this.rect.z && z < this.rect.y + this.rect.w;
  }
  dispose(): void {
    this.tex.dispose();
  }
}

/** How the water of one place looks and moves. Colours are ordinary (sRGB) hex colours. */
export interface WaterLook {
  /** The water's own colour where it is deep. */
  deep: number;
  /** The colour of light coming up through thin wave crests. */
  shallow: number;
  /** How quickly red, green and blue light are lost per metre of water. Small numbers = clear water. */
  absorb: [number, number, number];
  /** Size of the everyday waves (1 = the sailboat game's lagoon and sea). */
  swell: number;
  /** Size of the long ocean swell (0 = none). */
  openSwell: number;
  /** How rippled the surface is (1 = sea breeze, 0.2 = nearly a mirror). */
  ripple: number;
  /** How much of the sky's glare is left on the water near the angler (1 = all of it, 0.4 = polarised sunglasses). */
  glare: number;
  /** Wind in metres a second; above about 8 the sea shows whitecaps. */
  wind: number;
  /** Trees the still water should mirror: a ring round a lake, or a bank down each side of a river. */
  bank?: { kind: 'ring' | 'sides'; distance: number; height: number; color: number };
}

const f = (n: number) => n.toFixed(5);
/** The waves' heights, for moving the mesh up and down. */
const glslHeights = (list: typeof WAVES) => list.map((w) => `h += ${f(w.amp)} * sin(${f(w.k)} * (${f(w.dx)} * p.x + ${f(w.dz)} * p.y) - ${f(w.w)} * t + ${f(w.phase)});`).join('\n  ');
/**
 * The waves' slopes, for shading each pixel. A wave that has become smaller
 * than a pixel (far away) is faded out, so the far sea never crawls or shows
 * a criss-cross pattern.
 */
const glslSlopes = (list: typeof WAVES) =>
  list
    .map(
      (w) => `{
    float th = ${f(w.k)} * (${f(w.dx)} * p.x + ${f(w.dz)} * p.y) - ${f(w.w)} * t + ${f(w.phase)};
    float c = ${f(w.amp * w.k)} * cos(th) * (1.0 - smoothstep(0.7, 2.0, fwidth(th)));
    s += c * vec2(${f(w.dx)}, ${f(w.dz)});
  }`,
    )
    .join('\n');

const VERT = /* glsl */ `
uniform float uTime, uSwell, uOpenSwell;
uniform sampler2D tFloor;
uniform vec4 uFloorRect;
varying vec3 vWorld;
varying float vH;
varying float vViewZ;
varying float vFloor;
varying float vHo;
varying float vAmp;

float waves(vec2 p, float t) {
  float h = 0.0;
  ${glslHeights(WAVES)}
  return h;
}
float openWaves(vec2 p, float t) {
  float h = 0.0;
  ${glslHeights(OPEN_WAVES)}
  return h;
}

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec2 fuv = (wp.xz - uFloorRect.xy) / uFloorRect.zw;
  float floorH = (fuv.x > 0.0 && fuv.y > 0.0 && fuv.x < 1.0 && fuv.y < 1.0) ? texture2D(tFloor, fuv).r : -30.0;
  float shore = 1.0 - smoothstep(-0.1, 0.32, floorH);
  float amp = shore * (0.42 + 0.58 * (1.0 - smoothstep(-14.0, -5.0, floorH))) * uSwell;
  vAmp = amp;
  // The mesh is fine near the viewer and coarse far away, where it could not
  // follow the small waves: there the surface lies flat and the waves are
  // only shaded (in the other half of this program).
  float camDist = length(wp.xz - cameraPosition.xz);
  float h = waves(wp.xz, uTime) * amp * (1.0 - smoothstep(50.0, 85.0, camDist));
  float oamp = uOpenSwell * (1.0 - smoothstep(110.0, 260.0, camDist));
  float oh = oamp > 0.0 ? openWaves(wp.xz, uTime) : 0.0;
  wp.y += h + oh * oamp;
  vH = h;
  vHo = oh / ${f(OPEN_SWELL_MAX)} * step(0.001, oamp);
  vFloor = floorH;
  vWorld = wp.xyz;
  vec4 mv = viewMatrix * wp;
  vViewZ = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
#include <packing>
uniform float uTime, uNear, uFar, uFogDensity, uRefract, uGlow, uDay, uWind, uRipple, uGlare, uOpenSwell;
uniform vec2 uScreen;
uniform vec3 uSunDir, uSunColor, uDeep, uShallow, uFogColor, uAbsorb, uBankColor;
uniform vec4 uBank; // kind (0 none, 1 ring, 2 both sides), distance, tree height, unused
uniform sampler2D tDetail, tScene, tDepth;
uniform samplerCube tSky;
// What breaks the surface (view/catchWater.ts): rings, foam, a bulge and a shadow. uFx is 1 in the landing, close up;
// 0.4 while fishing, seen from further off (rings and foam only, drawn uFxK times as large); 0 = none.
uniform float uFx, uFxK;
uniform vec2 uFxN; // how many rings and patches of foam there are
uniform vec4 uRings[RINGS]; // x, z, age (s), size
uniform vec4 uFoams[FOAMS]; // x, z, age (s), size
uniform vec4 uDome; // x, z, radius, height
uniform vec4 uShade; // x, z, half length, strength
uniform vec2 uShadeDir;
uniform vec4 uHull; // the inside of the boat in the landing, where there is no sea: its middle (z), half its beam (0 = no boat), its transom's share of that, and the height below which the sea runs on whole, under the hull
// the water beside the boat (pool.ts)
uniform sampler2D tSlopes, tLight;
uniform vec4 uPool; // middle x, z, metres across, 1 while it is there
uniform mat4 uSee; // the camera, world to screen
uniform vec3 uMilk; // the light that the water itself sends back
uniform vec3 uTake; // how much of each colour a metre of it takes
uniform float uFocus; // how far down the net of light was gathered (m)
uniform vec4 uHullX; // its bow, where its sides start to draw in to it, where they start to draw in to the stern, its stern (x)
varying vec3 vWorld;
varying float vH;
varying float vViewZ;
varying float vFloor;
varying float vHo;
varying float vAmp;

vec2 waveSlopes(vec2 p, float t) {
  vec2 s = vec2(0.0);
  ${glslSlopes(WAVES)}
  return s;
}
vec2 openSlopes(vec2 p, float t) {
  vec2 s = vec2(0.0);
  ${glslSlopes(OPEN_WAVES)}
  return s;
}

// Rings spreading from where something broke the surface: a short train of
// small waves that runs out, widens and dies. Returns the surface's slope.
vec2 ringSlopes(vec2 p) {
  vec2 g = vec2(0.0);
  for (int i = 0; i < RINGS; i++) {
    if (float(i) >= uFxN.x) break;
    vec4 r = uRings[i];
    if (r.w <= 0.0) continue;
    vec2 d = (p - r.xy) / uFxK;
    float dl = length(d);
    float front = r.z * (0.32 + 0.34 * r.w);
    float w = 0.05 + 0.1 * r.w + 0.12 * r.z;
    float x = dl - front;
    if (x > w * 2.5 || x < -w * 5.0) continue;
    float lam = 0.07 + 0.11 * r.w + 0.05 * r.z;
    float env = exp(-x * x / (w * w * (x < 0.0 ? 5.0 : 1.0)));
    float a = r.w * 0.005 * exp(-1.1 * r.z) / sqrt(1.0 + front * 2.5) * smoothstep(0.0, 0.08, r.z);
    float ph = x / lam * 6.2832;
    float s = a * env * cos(ph) * 6.2832 / lam * (1.0 - smoothstep(0.6, 1.6, fwidth(ph)));
    g += s * d / max(dl, 1.0e-3);
  }
  // a bulge of water lifted round something coming up through the surface
  if (uDome.w != 0.0) {
    vec2 d = p - uDome.xy;
    float h = uDome.w * exp(-dot(d, d) / (uDome.z * uDome.z));
    g += -2.0 * h * d / (uDome.z * uDome.z);
  }
  return g;
}

// White water left where it was thrashed: thick at first, then torn into ever smaller islands with bubbly holes in
// them, faint threads between and loose bubbles round it, spreading as it melts away. (The noise is turned and scaled
// differently for each layer, and moved for each patch, so it never shows as a repeat.)
float foamAt(vec2 p) {
  float f = 0.0;
  for (int i = 0; i < FOAMS; i++) {
    if (float(i) >= uFxN.y) break;
    vec4 q = uFoams[i];
    if (q.w <= 0.0) continue;
    vec2 d = (p - q.xy) / uFxK;
    float R = q.w * (0.45 + 0.75 * (1.0 - exp(-q.z * 1.8)));
    float dl = length(d);
    if (dl > R * 1.5) continue;
    vec2 pa = mat2(0.8, -0.6, 0.6, 0.8) * d * 2.2 + q.xy * 0.71;
    vec2 pb = mat2(-0.5, 0.87, -0.87, -0.5) * d * 5.1 + q.xy * 1.3;
    float n1 = texture2D(tDetail, pa * 0.45).a;
    float n2 = texture2D(tDetail, pb).a;
    float n3 = texture2D(tDetail, d * 13.0 + q.xy * 2.1).a;
    float life = exp(-q.z * 1.2);
    // a ragged outline
    float edge = 1.0 - smoothstep(0.3, 1.0, (dl + (n1 - 0.5) * R * 1.1) / R);
    if (edge <= 0.0) continue;
    // how much is still covered: nearly all of it at first, then smaller and smaller islands
    float cover = edge * (0.12 + 0.72 * life);
    float isl = smoothstep(1.0 - cover - 0.05, 1.0 - cover + 0.09, n2 * 0.7 + n1 * 0.3);
    // bubbly holes in it as it ages, and thinner
    float body = isl * (0.5 + 0.5 * smoothstep(0.3, 0.7, n3)) * mix(1.0, smoothstep(0.35, 0.6, n3), 0.8 * (1.0 - life)) * (0.45 + 0.45 * life);
    // faint threads along the islands' edges, and loose bubbles round it
    float rim = isl * (1.0 - isl) * 1.6 * (1.0 - life) * edge;
    float bub = smoothstep(0.76, 0.8, n3) * smoothstep(0.1, 0.8, edge) * (0.25 + 0.3 * life);
    float a = max(body, max(rim, bub));
    f = max(f, a * smoothstep(0.0, 0.05, q.z) * (1.0 - smoothstep(1.2, 2.6, q.z)));
  }
  return f;
}

float sceneViewZ(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  // Nothing there at all (open water with no floor): as far away as can be.
  if (d > 0.99999) return 1.0e6;
  return -perspectiveDepthToViewZ(d, uNear, uFar);
}

// Does the mirrored line of sight from p, going in direction r, run into the
// trees on the bank? Returns how much (0..1) and how far away they are.
vec2 bankMirror(vec3 p, vec3 r) {
  if (uBank.x < 0.5) return vec2(0.0);
  float rl = length(r.xz);
  if (rl < 1.0e-4) return vec2(0.0);
  vec2 dir = r.xz / rl;
  float d;
  if (uBank.x < 1.5) {
    float b = dot(p.xz, dir);
    float disc = b * b - dot(p.xz, p.xz) + uBank.y * uBank.y;
    if (disc < 0.0) return vec2(0.0);
    d = -b + sqrt(disc);
  } else {
    if (abs(dir.x) < 1.0e-3) return vec2(0.0);
    d = (sign(dir.x) * uBank.y - p.x) / dir.x;
  }
  if (d < 0.0) return vec2(0.0);
  float hitY = r.y / rl * d;
  vec2 hp = p.xz + dir * d;
  // A lumpy tree line, so the mirror image has a broken top like the real one.
  float top = uBank.z * (0.78 + 0.16 * sin(hp.x * 0.13 + hp.y * 0.11) + 0.1 * sin(hp.x * 0.047 - hp.y * 0.061 + 1.3));
  return vec2(1.0 - smoothstep(top * 0.86, top * 1.06, hitY), d);
}

// ---------------------------------------------------------------- the close-up
float lace(vec2 p, float cover, float fresh) {
  // torn white water: thick and lumpy when it is new; then holes open and widen in it till only threads are left
  vec2 bend = (texture2D(tDetail, p * 0.23 + 0.13).xy - 0.5) * 0.5;
  vec2 q = p + bend;
  float a = texture2D(tDetail, q * 0.62).a, b = texture2D(tDetail, q * 1.37 + 0.37).a, c = texture2D(tDetail, q * 3.3 + bend).a, e = texture2D(tDetail, p * 9.0).a;
  // (threads run where two of the noises cross; the fewer the foam, the thinner they are)
  float cross1 = abs(a - b), cross2 = abs(b - c);
  float wide = mix(0.012, 0.2, smoothstep(0.05, 0.9, cover));
  float web = max(1.0 - smoothstep(wide * 0.45, wide, cross1), (1.0 - smoothstep(wide * 0.3, wide * 0.7, cross2)) * smoothstep(0.25, 0.7, cover));
  float some = smoothstep(0.03, 0.22, cover + (a - 0.5) * 0.3);
  float solid = smoothstep(0.62, 1.05, cover + (b - 0.5) * 0.9 + (c - 0.5) * 0.4);
  return clamp(max(web * some, solid) * (0.62 + 0.5 * (e - 0.35)) * mix(0.8, 1.0, fresh), 0.0, 1.0);
}
float bubbles(vec2 p, float cover, out vec2 lean) {
  // single bubbles afloat: little domes, bright on the side of the sun
  lean = vec2(0.0);
  float got = 0.0;
  for (int k = 0; k < 2; k++) {
    float cells = k == 0 ? 17.0 : 31.0;
    vec2 g = p * cells, i = floor(g);
    vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i, vec2(269.5, 183.3)), dot(i, vec2(419.2, 371.9)), dot(i, vec2(71.7, 157.3))) + float(k) * 7.7) * 43758.5453);
    float R = 0.1 + 0.26 * h.z * h.z;
    vec2 d = g - i - (0.3 + 0.4 * h.xy);
    float l = length(d) / R;
    if (l < 1.0 && h.w < cover * 1.5) { lean = d / R; got = 1.0 - smoothstep(0.75, 1.0, l) * 0.6; }
  }
  return got;
}
vec3 closeUp(vec3 V, float dist, vec2 waveSlope) {
  vec2 at = (vWorld.xz - uPool.xy) / uPool.z + 0.5;
  vec2 rim = abs(at - 0.5) * 2.0;
  float here = uPool.w * (1.0 - smoothstep(0.82, 0.98, max(rim.x, rim.y)));
  vec4 pool = here > 0.0 ? texture2D(tSlopes, at) : vec4(0.0);
  // (out of the simulated square, the sea's own small waves)
  vec2 dA = texture2D(tDetail, vWorld.xz * 0.11 + vec2(uTime * 0.018, uTime * 0.011)).xy - 0.5, dB = texture2D(tDetail, vWorld.xz * 0.37 + vec2(-uTime * 0.021, uTime * 0.03)).xy - 0.5;
  vec2 beyond = -(dA * 0.5 + dB * 0.36) * (1.0 - smoothstep(20.0, 160.0, dist) * 0.8);
  vec2 g = waveSlope * 0.6 + mix(beyond, pool.xy, here);
  // (what is finer than the simulation can hold: a skin of tiny wrinkles, stretched on the waves)
  vec2 fine = texture2D(tDetail, vWorld.xz * 1.9 + pool.xy * 0.2 + vec2(uTime * 0.05, -uTime * 0.04)).xy - 0.5;
  g += fine * 0.045 / (1.0 + dist * 0.15);
  vec3 N = normalize(vec3(-g.x, 1.0, -g.y));

  // --- under it. The scene's picture is what would be seen without any water: from the point seen straight through a
  // flat surface to the one seen through this slope, light is moved sideways, the more the deeper the thing lies.
  vec2 uv = gl_FragCoord.xy / uScreen;
  float z0 = sceneViewZ(uv);
  bool inFront = z0 < vViewZ - 0.01;
  float per = dist / vViewZ; // (metres along the line of sight for each metre of depth in the picture)
  float below = inFront ? 0.0 : min((z0 - vViewZ) * per * max(V.y, 0.02), 30.0);
  vec3 flat3 = refract(-V, vec3(0.0, 1.0, 0.0), 0.752), bent = refract(-V, N, 0.752);
  vec2 aside = bent.xz / -bent.y - flat3.xz / -flat3.y;
  vec3 hit = vWorld - V * (below / max(V.y, 0.02));
  vec2 uv2 = uv;
  if (!inFront && below < 29.0) {
    for (int k = 0; k < 2; k++) {
      vec4 c = uSee * vec4(hit.x + aside.x * min(below, 4.0), hit.y, hit.z + aside.y * min(below, 4.0), 1.0);
      vec2 t = c.xy / c.w * 0.5 + 0.5;
      float z1 = sceneViewZ(t);
      if (z1 < vViewZ) { aside *= 0.4; continue; } // (something standing in front of the water)
      uv2 = t;
      float b1 = min((z1 - vViewZ) * per * max(V.y, 0.02), 30.0);
      // (a fish in the way is less deep than what is behind it: it is bent less)
      if (b1 < below) { below = b1; hit = vWorld - V * (below / max(V.y, 0.02)); } else break;
    }
  }
  vec4 seen = texture2D(tScene, uv2);
  float zz = sceneViewZ(uv2);
  below = zz > 1.0e5 ? 30.0 : max(0.0, (zz - vViewZ) * per * V.y);
  bool body = seen.a < 0.5; // (the fish marks itself)
  vec3 behind = seen.rgb;
  float sinIn = sqrt(max(0.0, 1.0 - V.y * V.y)), cosUnder = sqrt(1.0 - sinIn * sinIn * 0.5625);
  // the net of light: where the sun's ray that ends here came through the surface
  vec3 floorAt = vec3(vWorld.x - V.x / max(V.y, 0.02) * below, vWorld.y - below, vWorld.z - V.z / max(V.y, 0.02) * below);
  vec3 ray = refract(-uSunDir, vec3(0.0, 1.0, 0.0), 0.752);
  vec2 lit = (floorAt.xz - ray.xz / -ray.y * below - uPool.xy) / uPool.z + 0.5;
  float blur = clamp(abs(below - uFocus) * 1.1, 0.0, 3.0);
  vec2 lr = abs(lit - 0.5) * 2.0;
  float net = mix(1.0, textureLod(tLight, lit, blur).r, here * (1.0 - smoothstep(0.8, 0.97, max(lr.x, lr.y))));
  float soft = mix(1.0, textureLod(tLight, at, 3.4).r, here);
  float close = smoothstep(0.0, uFocus * 0.6, below);
  behind *= mix(1.0, 0.42 + 0.72 * net, close * uDay * (body ? 0.45 : 1.0));
  // down and up again through the water
  float path = below * (1.0 / cosUnder + 0.75);
  vec3 left = exp(-uTake * path * (body ? 0.6 : 1.0));
  float murk = 1.0 - exp(-path * 0.2);
  vec3 milk = uMilk * uDay * (0.72 + 0.3 * soft) * (1.0 + 0.9 * dot(g, normalize(uSunDir.xz)));
  vec3 under = behind * left + milk * murk * (body ? 0.55 : 1.0);
  if (uShade.w > 0.0 && !body) {
    vec2 d = vWorld.xz - uShade.xy;
    vec2 e = vec2(dot(d, uShadeDir), dot(d, vec2(-uShadeDir.y, uShadeDir.x))) / (uShade.z * vec2(1.0, 0.32));
    under *= 1.0 - uShade.w * (1.0 - smoothstep(0.2, 1.0, length(e)));
  }

  // --- on it: the sky, the bank's trees, the sun
  float NdV = max(dot(normalize(mix(N, vec3(0.0, 1.0, 0.0), 0.7 * smoothstep(2.5, 22.0, dist))), V), 0.0);
  float fres = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
  // (what a real sky gives back from many directions at once is paler than any one of them)
  // (further off, many slopes share one dot of the picture: what they mirror runs together)
  vec3 Nm = normalize(mix(N, vec3(0.0, 1.0, 0.0), 0.8 * smoothstep(2.5, 22.0, dist)));
  vec3 R = reflect(-V, Nm);
  R.y = abs(R.y);
  vec3 refl = textureCube(tSky, R).rgb;
  refl = mix(vec3(dot(refl, vec3(0.3, 0.5, 0.2))) * vec3(0.95, 1.0, 1.04), refl, 0.45);
  vec2 bank = bankMirror(vWorld, R);
  if (bank.x > 0.0) refl = mix(refl, uBankColor * 0.5, bank.x * 0.92);
  refl = min(refl, vec3(0.95)); // (the sun itself is added below, sharp)
  vec3 col = mix(under, refl, fres * 0.9);
  // (broad soft light on the slopes that lean to the sky's bright side: what makes a ring show as a band)
  float sheen = smoothstep(0.02, 0.32, dot(g, -normalize(V.xz + 1.0e-4))) ;
  col += min(refl, vec3(0.9)) * sheen * 0.16;
  vec3 H = normalize(V + uSunDir);
  // (the skin's finest wrinkles break the sun up: a scatter of sparks that come and go, not one white patch)
  vec2 w1 = texture2D(tDetail, vWorld.xz * 5.3 + vec2(uTime * 0.11, uTime * 0.07)).xy - 0.5, w2 = texture2D(tDetail, vWorld.xz * 12.7 - vec2(uTime * 0.13, -uTime * 0.09)).xy - 0.5;
  vec3 Ns = normalize(N + vec3(w1.x + w2.x * 0.8, 0.0, w1.y + w2.y * 0.8) * 0.16);
  float NdH = max(dot(Ns, H), 0.0);
  col += uSunColor * (pow(NdH, 5200.0) * 16.0 + pow(max(dot(N, H), 0.0), 260.0) * 0.07) * step(0.0, uSunDir.y);

  // --- foam and bubbles
  float cover = pool.z * here;
  float white = cover > 0.004 ? lace(vWorld.xz, cover, pool.w) : 0.0;
  vec2 lean;
  float bub = cover > 0.004 ? bubbles(vWorld.xz, smoothstep(0.01, 0.3, cover) * 0.5, lean) : 0.0;
  vec3 day = (uSunColor * 0.55 + vec3(0.3, 0.42, 0.5)) * uDay;
  // (it shades itself: brighter toward the sun, bluer in its hollows)
  float lump = texture2D(tDetail, vWorld.xz * 6.1).a - texture2D(tDetail, vWorld.xz * 6.1 + uSunDir.xz * 0.012).a;
  col = mix(col, day * (0.82 + lump * 1.6), white * 0.92);
  if (bub > 0.0) {
    float spark = pow(max(0.0, dot(normalize(vec3(lean.x, 0.8, lean.y)), H)), 60.0);
    float ringed = smoothstep(0.55, 0.95, length(lean));
    col = mix(col, day * (0.5 + 0.4 * ringed), bub * (0.3 + 0.5 * ringed)) + uSunColor * spark * 5.0;
  }
  // a thin bright line where a body stands in the water
  if (!inFront) col += refl * 0.35 * (1.0 - smoothstep(0.0, 0.012, below)) * here;
  return col;
}

void main() {
  if (uHull.y > 0.0 && vWorld.y > uHull.w && vWorld.x > uHullX.x && vWorld.x < uHullX.w) {
    // (the same sum as hullShare in src/props/catchBoats/hull.ts)
    float b = max(0.0, (uHullX.y - vWorld.x) / (uHullX.y - uHullX.x)), s = max(0.0, (vWorld.x - uHullX.z) / (uHullX.w - uHullX.z));
    if (abs(vWorld.z - uHull.x) < uHull.y * (1.0 - pow(b, 2.2)) * (1.0 - (1.0 - uHull.z) * s * s) - 0.047) discard;
  }
  vec3 toCam = cameraPosition - vWorld;
  float dist = length(toCam);
  vec3 V = toCam / dist;

  if (uFx > 0.5) {
    vec2 ws = waveSlopes(vWorld.xz, uTime) * vAmp;
    if (uOpenSwell > 0.0) ws += openSlopes(vWorld.xz, uTime) * uOpenSwell;
    vec3 c = closeUp(V, dist, ws);
    c = mix(c, uFogColor, 1.0 - exp(-uFogDensity * uFogDensity * dist * dist));
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }

  // Two scrolling layers of small ripples on top of the waves (calmer over the sand).
  float calm = (0.45 + 0.55 * (1.0 - smoothstep(-2.5, 0.1, vFloor))) * uRipple;
  vec2 uvA = vWorld.xz * 0.11 + vec2(uTime * 0.018, uTime * 0.011);
  vec2 uvB = vWorld.xz * 0.37 + vec2(-uTime * 0.021, uTime * 0.03);
  vec4 dA = texture2D(tDetail, uvA);
  vec4 dB = texture2D(tDetail, uvB);
  vec2 bump = (dA.xy * 2.0 - 1.0) * 0.5 + (dB.xy * 2.0 - 1.0) * 0.32;
  bump *= 1.0 - smoothstep(20.0, 160.0, dist) * 0.8;
  // A third, much broader layer: slow patches of rougher and smoother water,
  // so the far sea does not show the waves' regular criss-cross.
  vec4 dC = texture2D(tDetail, vWorld.xz * 0.017 + vec2(uTime * 0.004, -uTime * 0.003));
  bump += (dC.xy * 2.0 - 1.0) * 0.42 * (1.0 - smoothstep(250.0, 900.0, dist));
  bump *= calm;
  // The tilt of the waves themselves, worked out for this exact spot.
  vec2 slope = waveSlopes(vWorld.xz, uTime) * vAmp;
  if (uOpenSwell > 0.0) slope += openSlopes(vWorld.xz, uTime) * uOpenSwell;
  vec2 ringG = vec2(0.0);
  float froth = 0.0;
  if (uFx > 0.0) {
    ringG = ringSlopes(vWorld.xz);
    slope += ringG;
    froth = foamAt(vWorld.xz);
  }
  vec3 N = normalize(vec3(bump.x - slope.x, 1.0, bump.y - slope.y));

  float NdV = max(dot(N, V), 0.0);
  float fresnel = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
  // Close in, cut the sky's glare on the surface, the way an angler's
  // polarised sunglasses do, so fish show through. Further out the sea
  // mirrors the sky as it did in the earlier games.
  fresnel *= mix(uGlare, 1.0, smoothstep(28.0, 110.0, dist));

  float sunUp = clamp(uSunDir.y * 2.0, 0.2, 1.0);
  float lightLvl = mix(0.08, 1.0, uDay);

  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  vec3 refl = textureCube(tSky, R).rgb;
  // Still water mirrors the trees on the bank.
  vec2 bank = bankMirror(vWorld, R);
  if (bank.x > 0.0) {
    float bf = 1.0 - exp(-uFogDensity * uFogDensity * bank.y * bank.y);
    refl = mix(refl, mix(uBankColor * sunUp * lightLvl, uFogColor, bf), bank.x);
  }

  // What is under the surface: the picture of the scene behind it, bent a
  // little by the ripples.
  vec2 suv = gl_FragCoord.xy / uScreen;
  vec2 off = N.xz * uRefract / max(1.0, dist * 0.15) - ringG * 0.05 / max(1.0, dist * 0.3);
  // (a fish marks itself in the picture's alpha, by less than a half. It lies just under the surface, so the ripples
  // bend it far less than the bottom, and the water over its back is clear, not foam)
  bool marked = false;
  if (uFx > 0.0) {
    vec2 near = off * 0.28;
    if (texture2D(tScene, suv + near).a < 0.5) { marked = true; off = near; }
    else if (texture2D(tScene, suv + off).a < 0.5) off = near;
  }
  float behindZ = sceneViewZ(suv + off);
  if (behindZ < vViewZ) { off = vec2(0.0); behindZ = sceneViewZ(suv); marked = false; }
  float thick = behindZ - vViewZ;
  bool inFront = thick < -0.05;
  thick = inFront ? 60.0 : max(thick, 0.0);
  vec4 seen = texture2D(tScene, suv + off);
  vec3 behind = seen.rgb;
  // How far below the surface the thing behind it lies (not how far along the
  // line of sight), and how far light travels through water to reach the eye
  // from there. Light bends steeply downward as it enters water, so even at a
  // low viewing angle that path is only about one and a half times the depth.
  float below = inFront ? 60.0 : max(0.0, thick * max(V.y, 0.0) * dist / vViewZ);
  float sinIn = sqrt(max(0.0, 1.0 - V.y * V.y));
  float cosUnder = sqrt(1.0 - sinIn * sinIn * 0.5625);
  float path = below / cosUnder;
  // (while he fishes, the water takes less from the fish than from all else under it: they are what an angler looks for,
  // and what his eye picks out; and a patch of bottom fades where it asks to, by an alpha between a half and one)
  bool lookedFor = marked && uFx < 0.5;
  vec3 absorb = exp(-uAbsorb * path * (lookedFor ? 0.42 : 1.0));
  if (lookedFor) behind *= 1.18;
  if (!marked) absorb *= clamp((seen.a - 0.6) / 0.4, 0.0, 1.0);
  float shallows = 1.0 - smoothstep(0.2, 3.5, below);

  // Sunlight focused by the ripples dances on whatever is close under the surface.
  if (shallows > 0.0) {
    float ca = texture2D(tDetail, vWorld.xz * 0.55 + vec2(uTime * 0.045, uTime * 0.03)).a;
    float cb = texture2D(tDetail, vWorld.xz * 0.83 - vec2(uTime * 0.036, -uTime * 0.041)).a;
    float caustic = pow(clamp(1.0 - abs(ca - cb) * 3.2, 0.0, 1.0), 6.0);
    behind *= 1.0 + caustic * shallows * smoothstep(0.03, 0.5, below) * 0.7 * uDay * uRipple;
  }

  if (marked) {
    // on a fish just under the surface, a finer net of light, and the water's own colour over it
    float fa = texture2D(tDetail, vWorld.xz * 1.6 + vec2(uTime * 0.09, uTime * 0.06)).a;
    float fb = texture2D(tDetail, vWorld.xz * 2.3 - vec2(uTime * 0.07, -uTime * 0.08)).a;
    float fc = pow(clamp(1.0 - abs(fa - fb) * 3.5, 0.0, 1.0), 5.0);
    behind *= (1.0 + fc * 0.4 * uDay) * mix(vec3(1.0), vec3(0.86, 0.95, 0.97), smoothstep(0.02, 0.5, below));
  }

  float lowSun = 1.0 - smoothstep(0.08, 0.5, uSunDir.y);
  vec3 body = uDeep * sunUp * lightLvl;
  // Light scattering up through thin crests on the far side of a wave.
  float back = pow(max(dot(-V, uSunDir) * 0.5 + 0.5, 0.0), 3.0);
  float crestH = vH * 3.0 + vHo * 0.9;
  body += uShallow * clamp(crestH + 0.25, 0.0, 1.3) * (0.35 + back * 0.8) * lightLvl * lightLvl;
  vec3 under = behind * absorb + body * (1.0 - absorb);
  if (uFx > 0.5 && uShade.w > 0.0 && !marked) {
    // the shade of a fish held up over the water
    vec2 d = vWorld.xz - uShade.xy;
    vec2 e = vec2(dot(d, uShadeDir), dot(d, vec2(-uShadeDir.y, uShadeDir.x))) / (uShade.z * vec2(1.0, 0.32));
    under *= 1.0 - uShade.w * (1.0 - smoothstep(0.2, 1.0, length(e)));
  }

  if (uFx > 0.0) {
    // rings show as bands of light and shade bent into the water, and a little sky on their slopes
    float rl = length(ringG);
    under *= 1.0 + clamp(dot(ringG, normalize(uSunDir.xz + vec2(1.0e-4))) * 2.5, -0.22, 0.3);
    fresnel = min(1.0, fresnel + rl * 0.35);
  }
  vec3 col = mix(under, refl, fresnel);

  vec3 Hh = normalize(V + uSunDir);
  float NdH = max(dot(N, Hh), 0.0);
  // The sun's glitter: pin-sharp sparkles, and at a low sun a broad burning road to the horizon.
  col += uSunColor * (pow(NdH, 1600.0) * 26.0 + pow(NdH, 200.0) * (0.3 + 0.9 * lowSun) + pow(NdH, 40.0) * 0.16 * lowSun) * smoothstep(0.0, 0.1, uSunDir.y);

  // Foam where things break the surface (the beach, a hull, a fish's back), and on the tallest crests.
  float fn = dA.a * 0.6 + texture2D(tDetail, vWorld.xz * 0.9 + uTime * 0.03).a * 0.4;
  float edge = 1.0 - smoothstep(0.0, 0.03 + fn * 0.06, thick);
  edge *= smoothstep(0.3, 0.6, fn + 0.2) * 0.85 * (1.0 - smoothstep(25.0, 60.0, dist));
  // close up in the landing (a fish's back, a hand in the water) only a thin bright waterline where things break the surface
  if (uFx > 0.5) edge = (1.0 - smoothstep(0.0, 0.002 + fn * 0.004, thick)) * 0.5;
  float crest = smoothstep(0.2, 0.34, vH + (fn - 0.5) * 0.12) * smoothstep(0.58, 0.82, fn);
  // Whitecaps: breaking crests scattered over the sea once the wind passes about 15 knots.
  float cover = clamp((uWind - 8.0) / 14.0, 0.0, 0.32);
  float whitecap = 0.0;
  if (cover > 0.0) {
    vec2 wuv = vWorld.xz * 0.045 + vec2(uTime * 0.035, uTime * 0.004);
    float wn = texture2D(tDetail, wuv).a * 0.65 + texture2D(tDetail, wuv * 2.7 + 0.3).a * 0.35;
    whitecap = smoothstep(1.0 - cover, 1.06 - cover * 0.6, wn) * (0.45 + 0.55 * smoothstep(-0.2, 0.55, vHo + vH * 2.0));
    whitecap *= 1.0 - smoothstep(120.0, 600.0, dist) * 0.6;
  }
  // On a beach the water's edge surges up and slides back, leaving lace.
  float wash = 0.0;
  if (vFloor > -1.5 && !inFront) {
    float surge = 0.16 + 0.12 * sin(uTime * 0.8 + vWorld.x * 0.21 + vWorld.z * 0.17);
    wash = (1.0 - smoothstep(surge * 0.4, surge, below)) * smoothstep(0.28, 0.62, fn + 0.12);
    wash += (1.0 - smoothstep(0.0, 0.55, below)) * smoothstep(0.62, 0.86, fn) * 0.5;
    wash *= 1.0 - smoothstep(22.0, 85.0, dist);
  }
  // (and no wash or crest foam over it: the shallows over its back are only shallow because the fish is there)
  if (marked) wash = crest = 0.0;
  // (nor over anything held up well clear of the sand in the landing, a hand or a sleeve)
  if (uFx > 0.5 && below < vWorld.y - vFloor - 0.12) wash = 0.0;
  float foam = clamp(edge + crest * 0.45 + whitecap * 0.75 + wash * 0.65 + froth, 0.0, 1.0);
  vec3 foamCol = vec3(0.95, 0.98, 1.0) * (0.55 + 0.45 * sunUp) * lightLvl + uSunColor * 0.08;
  // At night anything that disturbs the water lights it up.
  foamCol = mix(foamCol, vec3(0.2, 1.5, 1.7), uGlow);
  foam *= mix(1.0, 1.0 - smoothstep(20.0, 70.0, dist), uGlow);
  col = mix(col, foamCol, foam * 0.92);

  float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
  col = mix(col, uFogColor, fog);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/**
 * The water's mesh: squares `step` metres across out to `fine` metres from
 * the middle, then each row wider than the last, out to the horizon.
 */
function oceanGrid(step: number, fine: number, outer: number): THREE.BufferGeometry {
  const half: number[] = [];
  for (let v = 0; v <= fine + 1e-6; v += step) half.push(v);
  let s = step;
  while (half[half.length - 1] < outer) {
    s *= 1.14;
    half.push(half[half.length - 1] + s);
  }
  const line = [...half.slice(1).reverse().map((v) => -v), ...half];
  const n = line.length;
  const pos = new Float32Array(n * n * 3);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) pos.set([line[i], 0, line[j]], (i + j * n) * 3);
  }
  const idx = new Uint32Array((n - 1) * (n - 1) * 6);
  let o = 0;
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = i + j * n;
      idx.set([a, a + n, a + 1, a + 1, a + n, a + n + 1], o);
      o += 6;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  return geo;
}

/** How many rings and patches of foam the close-up of a landing can put on the water at once. */
export const CLOSE_RINGS = 14;
export const CLOSE_FOAMS = 8;

/** The finely meshed water reaches this far from its middle (metres). */
const FINE = 70;
/** ...and its middle sits this far in front of the viewer, where they are looking. */
const AHEAD = 22;

export class Ocean {
  readonly mesh: THREE.Mesh;
  readonly uniforms: Record<string, THREE.IUniform>;
  private step: number;
  private floor: SeaFloorMap | null = null;
  private noFloor: THREE.DataTexture;
  private swell = 1;
  private openSwell = 0;

  /** @param step size of the water mesh's squares near the viewer, in metres (smaller = smoother waves, more work) */
  constructor(sunDir: THREE.Vector3, sunColor: THREE.Color, fogColor: THREE.Color, step = 1) {
    const geo = oceanGrid(step, FINE, 1400);
    this.step = step;
    // Where there is no map of the floor, the water is simply deep.
    this.noFloor = new THREE.DataTexture(new Uint16Array([THREE.DataUtils.toHalfFloat(-30)]), 1, 1, THREE.RedFormat, THREE.HalfFloatType);
    this.noFloor.needsUpdate = true;
    this.uniforms = {
      uTime: { value: 0 },
      uSwell: { value: 1 },
      uOpenSwell: { value: 0 },
      uWind: { value: 6.5 },
      uRipple: { value: 1 },
      uGlare: { value: 0.45 },
      uGlow: { value: 0 },
      uDay: { value: 1 },
      uNear: { value: 0.1 },
      uFar: { value: 2000 },
      uScreen: { value: new THREE.Vector2(1, 1) },
      uRefract: { value: 0.03 },
      uSunDir: { value: sunDir },
      uSunColor: { value: sunColor },
      // The sailboat game's sea: red light is soaked up fast, blue-green
      // travels far, so pale sand under clear water reads turquoise and depth reads blue.
      uDeep: { value: new THREE.Color(0x0b5f86) },
      uShallow: { value: new THREE.Color(0x1aa39a) },
      uAbsorb: { value: new THREE.Vector3(0.42, 0.085, 0.07) },
      uBank: { value: new THREE.Vector4(0, 100, 25, 0) },
      uBankColor: { value: new THREE.Color(0x1d3a1a) },
      uFogColor: { value: fogColor },
      uFogDensity: { value: 0.003 },
      tDetail: { value: waterDetailTexture() },
      tScene: { value: null },
      tDepth: { value: null },
      tSky: { value: null },
      tFloor: { value: this.noFloor },
      uFloorRect: { value: new THREE.Vector4(0, 0, 1, 1) },
      uFx: { value: 0 },
      uFxK: { value: 1 },
      uFxN: { value: new THREE.Vector2() },
      uRings: { value: Array.from({ length: CLOSE_RINGS }, () => new THREE.Vector4()) },
      uFoams: { value: Array.from({ length: CLOSE_FOAMS }, () => new THREE.Vector4()) },
      uDome: { value: new THREE.Vector4(0, 0, 1, 0) },
      uShade: { value: new THREE.Vector4() },
      uShadeDir: { value: new THREE.Vector2(1, 0) },
      uHull: { value: new THREE.Vector4() },
      uHullX: { value: new THREE.Vector4() },
      tSlopes: { value: null },
      tLight: { value: null },
      uPool: { value: new THREE.Vector4(0, 0, 1, 0) },
      uSee: { value: new THREE.Matrix4() },
      uMilk: { value: new THREE.Color(0x2b777c) },
      uTake: { value: new THREE.Vector3(0.6, 0.17, 0.15) },
      uFocus: { value: 1.7 },
    };
    const mat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, defines: { RINGS: CLOSE_RINGS, FOAMS: CLOSE_FOAMS } });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = 'water';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  /** Switch to another place's water. */
  setLook(look: WaterLook, floor: SeaFloorMap | null): void {
    const u = this.uniforms;
    (u.uDeep.value as THREE.Color).setHex(look.deep);
    (u.uShallow.value as THREE.Color).setHex(look.shallow);
    (u.uAbsorb.value as THREE.Vector3).fromArray(look.absorb);
    this.swell = look.swell;
    this.openSwell = look.openSwell;
    u.uSwell.value = look.swell;
    u.uOpenSwell.value = look.openSwell;
    u.uRipple.value = look.ripple;
    u.uGlare.value = look.glare;
    u.uWind.value = look.wind;
    const b = look.bank;
    (u.uBank.value as THREE.Vector4).set(b ? (b.kind === 'ring' ? 1 : 2) : 0, b?.distance ?? 100, b?.height ?? 25, 0);
    if (b) (u.uBankColor.value as THREE.Color).setHex(b.color);
    this.floor = floor;
    u.tFloor.value = floor ? floor.tex : this.noFloor;
    if (floor) (u.uFloorRect.value as THREE.Vector4).copy(floor.rect);
    else (u.uFloorRect.value as THREE.Vector4).set(0, 0, 1, 1);
  }

  /** Height of the water surface at x, z and time t, as drawn (metres above the mean level). */
  heightAt(x: number, z: number, t: number): number {
    const floorH = this.floor && this.floor.covers(x, z) ? this.floor.floorAt(x, z) : -30;
    let h = sumWaves(WAVES, x, z, t) * swellAt(floorH) * this.swell;
    if (this.openSwell > 0) h += sumWaves(OPEN_WAVES, x, z, t) * this.openSwell;
    return h;
  }

  setSources(sceneTex: THREE.Texture, depth: THREE.DepthTexture, sky: THREE.CubeTexture): void {
    this.uniforms.tScene.value = sceneTex;
    this.uniforms.tDepth.value = depth;
    this.uniforms.tSky.value = sky;
  }

  /** Per frame: the time, the camera's range and where the viewer is. */
  frame(t: number, cam: THREE.Camera, screenW: number, screenH: number): void {
    const u = this.uniforms;
    u.uTime.value = t;
    const p = cam as THREE.PerspectiveCamera;
    u.uNear.value = p.near ?? 0.1;
    u.uFar.value = p.far ?? 2000;
    (u.uScreen.value as THREE.Vector2).set(screenW, screenH);
    (u.uSee.value as THREE.Matrix4).multiplyMatrices(p.projectionMatrix, cam.matrixWorldInverse);
    // Follow the viewer (a little ahead of them) in whole grid steps so the surface doesn't swim.
    const e = cam.matrixWorld.elements;
    const fl = Math.hypot(e[8], e[10]) || 1;
    const cx = e[12] - (e[8] / fl) * AHEAD;
    const cz = e[14] - (e[10] / fl) * AHEAD;
    this.mesh.position.set(Math.round(cx / this.step) * this.step, 0, Math.round(cz / this.step) * this.step);
  }

  setLight(day: number, glow: number, fogDensity: number): void {
    this.uniforms.uDay.value = day;
    this.uniforms.uGlow.value = glow;
    this.uniforms.uFogDensity.value = fogDensity;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.noFloor.dispose();
  }
}
