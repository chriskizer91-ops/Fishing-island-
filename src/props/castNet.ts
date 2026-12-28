/**
 * The throwing net he catches bait with: a circle of fine pale nylon mesh, life size, with a cord of small leads round
 * its edge and a line from its middle back to his hand. Shaped after photographs of fishermen throwing one: it never
 * flies as a neat disc. The leads pull out into a few points, the mesh runs to each of them bunched up like a rope, and
 * hangs between them so thin that the sea shows through.
 *
 * All of the shape is worked out in the drawing program (`SHAPE` below), so set() only hands over a dozen numbers.
 *
 * The group's own space: the middle of the net is at the origin and the leads are below it (-y is the way they lead).
 * As the net opens out flat the middle rises a little and the leads come up to y = 0, so to lay it on the water put the
 * group at the height of the water. Sunk, the middle is at y = 0 again and the leads are about 1.6 m under it.
 */
import * as THREE from 'three';
import { dataTexture, wrapNoise } from './closeup';

export interface CastNet {
  readonly group: THREE.Group;
  /**
   * open 0 = gathered like a rope in the hand, 1 = a full circle; sink 0 = flat on or above the water, 1 = its lead line
   * has gone down and it hangs as a purse from the middle. Time in seconds (the wavering of the edge).
   */
  set(open: number, sink: number, time: number): void;
  readonly radius: number;
  /** Where the line from the middle runs to: his hand, in the group's own space. Change it in place whenever it moves. */
  readonly hand: THREE.Vector3;
}

const R = 1.8;
/** Pieces round the net, and one lead to each; and how many pleats the mesh falls into when it is not spread. */
const AROUND = 96, PLEATS = 17;
/** Rings from the middle to the leads. */
const RINGS = [0.007, 0.04, 0.09, 0.14, 0.2, (11 * 0.046) / 1.8, 0.35, 0.42, 0.49, (22 * 0.046) / 1.8, 0.63, 0.69, 0.76, 0.82, 0.88, 0.93, 0.97, 1];
/** One mesh of the net is about this tall and wide (m). The picture of it holds CELLS x CELLS of them. */
const CELL = 0.046, CELLS = 4;
/** A net is knotted with fewer meshes to the round nearer its middle: how many pictures go round, from this ring out. */
// (each begins at a row of knots, so every twine from further in runs on)
const BANDS = [{ from: 0, times: 14 }, { from: (11 * CELL) / R, times: 28 }, { from: (22 * CELL) / R, times: 56 }];
const TAU = Math.PI * 2;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (a: number, b: number, x: number): number => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---- the mesh, as a small picture that repeats ----

let mesh: THREE.DataTexture | null = null;
/** Twine and knots: how much of each point the twine covers (alpha), and its light and dark. */
function meshPicture(): THREE.DataTexture {
  if (mesh) return mesh;
  const N = 128, data = new Uint8Array(N * N * 4), per = N / CELLS;
  const wob = (i: number, j: number, salt: number): number => wrapNoise((i / N) * 8, (j / N) * 8, 8, 8, salt) - 0.5;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / per + wob(i, j, 71) * 0.16, v = (j + 0.5) / per + wob(i, j, 72) * 0.16;
    // two sets of slanting twine; how far this point is from the nearest of each, in dots
    const p = u + v, q = u - v;
    const dp = Math.abs(p - Math.round(p)) * per * 0.707, dq = Math.abs(q - Math.round(q)) * per * 0.707;
    const line = (d: number, w: number): number => clamp01(w + 0.5 - d);
    const thick = 1.05 + wob(i, j, 73) * 0.5;
    const knot = clamp01(2.7 - Math.hypot(dp, dq));
    const cover = Math.max(line(dp, thick), line(dq, thick), knot);
    const near = Math.min(dp, dq);
    // bright along the top of the twine, darker where it turns away and at the knots
    const tone = clamp01(1 - near * 0.12 - knot * 0.12 + wob(i, j, 74) * 0.3);
    const o = (j * N + i) * 4;
    data[o] = data[o + 1] = data[o + 2] = Math.round(255 * mix(0.72, 1, tone));
    data[o + 3] = Math.round(255 * cover);
  }
  mesh = dataTexture(data, N, N, false);
  mesh.anisotropy = 8;
  return mesh;
}

// ---- the shape ----

/**
 * netAt(a, s) is where the piece of net at angle a and s of the way from the middle to the leads is now.
 *  - The line from the middle to the leads bends evenly from uLean.x to uLean.x + uLean.y (0 = level, 90 degrees = hanging).
 *  - Round the circle there are five uneven points (`lobe` 0) with slack between them (`lobe` 1). The mesh crowds
 *    toward the points.
 *  - What is left over, because a net pulled in has more mesh than there is room for, stands up in pleats.
 */
const SHAPE = /* glsl */ `
uniform vec4 uLean;   // lean at the middle, how much more by the leads, height of the middle, one side ahead of the other
uniform vec4 uCrowd;  // how far the slack falls short of the points, crowding toward them, slack blown back, waver
uniform vec2 uClock;  // seconds, how much of the pleats stand up
vec3 netAt(float a, float s) {
  float w = a + 0.29 * sin(a + 1.1) + 0.13 * sin(2.0 * a + 0.4);
  float dw = 1.0 + 0.29 * cos(a + 1.1) + 0.26 * cos(2.0 * a + 0.4);
  float lobe = 0.5 - 0.5 * cos(5.0 * w);
  float own = 0.72 + 0.28 * sin(1.7 + 2.0 * a) + 0.16 * sin(3.0 * a);
  // bunched toward the points, in several strands; the bunches curl a little on their way out, for he throws it spinning
  float strands = 0.55 * uCrowd.y;
  float a2 = a - uCrowd.y * 0.2 * sin(5.0 * w) - strands / 19.0 * sin(19.0 * a + 1.5 * sin(4.0 * a) + 2.0);
  a2 += uClock.y * ((0.34 + 0.14 * sin(2.0 * a + 0.7)) * sin(2.9 * s + 0.5 + 0.8 * sin(a + 2.0)) + 0.05 * sin(9.0 * s + 3.0 * a));
  float squeeze = abs(1.0 - uCrowd.y * cos(5.0 * w) * dw);
  float t = uClock.x;
  float lean0 = uLean.x + uLean.w * cos(a - 0.9);
  float h = 0.5 * uLean.y * s;
  float mid = lean0 + h;
  float chord = ${R.toFixed(2)} * s * (1.0 - h * h / 6.0);
  float r = chord * cos(mid), y = -chord * sin(mid);
  r *= 1.0 - uCrowd.x * own * lobe * (0.35 + 0.65 * s);
  float back = sin(3.1416 * min(s * 0.92, 1.0));
  y += uCrowd.z * (0.35 + lobe) * back * own;
  // the leads run ahead unevenly, and the edge ripples
  float s3 = s * s * s;
  y += uCrowd.w * s3 * (sin(3.0 * a - t * 3.1) + 0.7 * sin(7.0 * a + 1.3 + t * 4.3) + 0.45 * sin(13.0 * a - t * 6.1));
  r += uCrowd.w * s3 * (0.8 * sin(5.0 * a + 2.0 + t * 2.7) + 0.5 * sin(11.0 * a - t * 3.9));
  // pleats
  // gathered in the hand it is lumpy, and twists
  float rope = smoothstep(1.25, 1.52, mid);
  r *= 1.0 + rope * (0.22 * sin(11.0 * s + 2.0 * a) + 0.12 * sin(23.0 * s - a) + 0.35 * smoothstep(0.5, 0.0, s));
  r += rope * 0.013 * (1.0 - s);
  a2 += rope * 1.6 * s;
  float room = clamp(abs(r) * squeeze / (${R.toFixed(2)} * s), 0.0, 1.0);
  float uneven = 0.75 + 0.35 * sin(4.0 * a + 0.6) + 0.2 * sin(9.0 * a + 2.0);
  float amp = uneven * min(${R.toFixed(2)} * s * ${(Math.PI / 2 / PLEATS).toFixed(4)} * sqrt(1.0 - room * room), 0.02 * s + 0.42 * abs(r)) * uClock.y;
  float at = ${PLEATS.toFixed(1)} * a + 1.1 * sin(3.0 * a + s * 1.4) + 0.9 * sin(5.0 * a + 1.0) + 0.25 * sin(t * 2.3 + 3.0 * a);
  float fold = (sin(at) + 0.3 * sin(2.0 * at + 1.0 + 2.0 * s)) * amp;
  float m = lean0 + uLean.y * s;
  r += fold * sin(m);
  y += fold * cos(m) + smoothstep(1.2, 1.5, mid) * s * (0.09 * sin(5.0 * a + 1.0) + 0.05 * sin(12.0 * a));
  // a hanging net is never quite straight
  float hang = smoothstep(0.9, 1.45, mid) * s;
  vec3 p = vec3(r * cos(a2), y + uLean.z, r * sin(a2));
  p.x += hang * 0.07 * sin(2.4 * s + t * 1.1);
  p.z += hang * 0.05 * sin(3.1 * s + 1.0 + t * 0.9);
  return p;
}
`;

interface Shared { [name: string]: THREE.IUniform }

/**
 * The net in the water. The sea is not see-through to things drawn after it, and what is drawn before it is taken for the
 * bottom (with foam round it, as at a shore), so the net stays out of the sea's own picture of what is under it
 * (`uHidden`) and is drawn over the water instead: below the surface it takes the depth of the spot on the surface it is
 * seen through (so a boat or a rock in front still hides it), fades and turns green with depth, and sways a little
 * as the ripples pass.
 */
const WATER_HEAD = /* glsl */ `
uniform float uHidden, uLevel;
varying float vUnder;
`;
const WATER_PLACE = /* glsl */ `
{
  vec4 seat = modelMatrix * vec4(transformed, 1.0);
  vUnder = uLevel - seat.y;
  float deep = clamp(vUnder * 3.0, 0.0, 1.0);
  seat.xz += deep * 0.022 * vec2(sin(seat.z * 5.0 + uClock.x * 2.3), sin(seat.x * 4.3 - uClock.x * 1.9));
  gl_Position = projectionMatrix * viewMatrix * seat;
  // (a little above the water, so that a swell passing under the edge of the net does not swallow it)
  float over = uLevel + clamp(distance(cameraPosition, seat.xyz) * 0.05, 0.12, 0.5), drop = cameraPosition.y - seat.y;
  if (seat.y < over && cameraPosition.y > over + 0.05) {
    vec4 skin = projectionMatrix * viewMatrix * vec4(mix(cameraPosition, seat.xyz, (cameraPosition.y - over) / drop), 1.0);
    gl_Position.z = skin.z / skin.w * gl_Position.w;
  }
  if (uHidden > 0.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
}`;
const WATER_TINT = /* glsl */ `
{
  float below = max(vUnder, 0.0);
  outgoingLight *= exp(-below * vec3(1.15, 0.24, 0.2)) * mix(1.0, 0.82, smoothstep(0.0, 0.1, below));
  diffuseColor.a *= exp(-below * 0.42) * mix(1.0, 0.85, smoothstep(0.0, 0.1, below));
}
`;

function watch(m: THREE.Mesh, hidden: THREE.IUniform<number>, dot: THREE.IUniform<number>, level: THREE.IUniform<number>): void {
  const view = new THREE.Vector4();
  m.frustumCulled = false; // (its shape is only known to the drawing program)
  m.onBeforeRender = (renderer, _scene, camera) => {
    const into = renderer.getRenderTarget();
    hidden.value = into !== null && into.depthTexture !== null ? 1 : 0;
    // on the water, the surface is where the group is; in the air, the sea is at 0
    const y = m.matrixWorld.elements[13];
    level.value = y * clamp01((0.6 - y) / 0.2);
    renderer.getCurrentViewport(view);
    // half the width of one dot of the screen, a metre away
    dot.value = 1 / Math.max(1, camera.projectionMatrix.elements[5] * view.w);
  };
}

function netMaterial(u: Shared): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xf6f2e2, map: meshPicture(), roughness: 0.42, metalness: 0, side: THREE.DoubleSide, transparent: true, depthWrite: false });
  mat.forceSinglePass = true;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec3 aNet; // angle, how far out, evening out of the bands
varying vec4 vNet;
varying vec3 vNetW;
${WATER_HEAD}${SHAPE}`)
      .replace('#include <beginnormal_vertex>', `
const float DA = ${(TAU / AROUND / 2).toFixed(5)};
vec3 netP = netAt(aNet.x, aNet.y);
vec3 netA = netAt(aNet.x + DA, aNet.y) - netAt(aNet.x - DA, aNet.y);
vec3 netS = netAt(aNet.x, aNet.y + 0.012) - netAt(aNet.x, max(aNet.y - 0.012, 0.004));
vec3 objectNormal = normalize(cross(netS, netA) + vec3(0.0, 1.0e-6, 0.0));
// how many times over the mesh lies here: what there is of it, by the room it has
float layers = ${R.toFixed(2)} * aNet.y * 2.0 * DA / max(length(netA), 0.002);
vNet = vec4(aNet.xy, clamp(layers, 0.75, 9.0), aNet.z);`)
      .replace('#include <begin_vertex>', `vec3 transformed = netP;
vNetW = (modelMatrix * vec4(netP, 1.0)).xyz;`)
      .replace('#include <project_vertex>', `#include <project_vertex>${WATER_PLACE}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
${WATER_HEAD}uniform vec2 uClock;
varying vec4 vNet;
varying vec3 vNetW;
float netHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`)
      .replace('#include <map_fragment>', `
vec4 twine = texture2D(map, vMapUv);
// threads lying side by side where the mesh is bunched (faded out before they are finer than a dot)
float thr = vNet.x * 61.0 + 2.0 * sin(vNet.x * 9.0 + vNet.y * 3.0), thr2 = vNet.x * 173.0 + 3.0 * sin(vNet.y * 5.0 + vNet.x * 7.0);
float strand = sin(thr) * clamp(1.6 - fwidth(thr) * 0.9, 0.0, 1.0) * 0.6 + sin(thr2) * clamp(1.6 - fwidth(thr2) * 0.9, 0.0, 1.0) * 0.4;
float crowd = smoothstep(1.3, 3.5, vNet.z);
float many = vNet.z * vNet.w * (1.0 + 0.55 * strand * crowd);
// (a dot that is part twine: the more layers, the less gets past)
// (far off, where the meshes blur together, the haze is thickened: the eye makes more of thin bright twine than its width)
vec2 wide = fwidth(vMapUv) * 32.0;
float blur = smoothstep(0.7, 5.0, max(wide.x, wide.y));
diffuseColor.a = 1.0 - pow(1.0 - min(twine.a, 0.985), max(many, 0.3) * mix(1.35, 2.7, blur));
diffuseColor.rgb *= twine.rgb * mix(vec3(1.0), vec3(1.0, 0.965, 0.87), crowd) * (1.0 + 0.24 * strand * crowd);
if (diffuseColor.a < 0.004) discard;`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
{ // round twine catches the light from most sides, whichever way the net itself faces
  vec3 above = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  normal = normalize(normal + above * 0.7);
  nonPerturbedNormal = normal;
}`)
      .replace('#include <opaque_fragment>', `{ // wet nylon: a few knots flash as they turn through the sun
  vec2 g = vMapUv * ${(CELLS / 2).toFixed(1)}, id = floor(g);
  float px = max(max(abs(dFdx(g.x)) + abs(dFdy(g.x)), abs(dFdx(g.y)) + abs(dFdy(g.y))), 1.0e-4);
  vec2 off = fract(g) - 0.5;
  float seed = netHash(id + 7.0);
  float turn = sin(seed * 40.0 + dot(normal, vec3(9.0, 13.0, 7.0)) + dot(vNetW, vec3(2.1, 3.3, 1.7)) + uClock.x * (0.8 + 1.7 * seed));
  float flash = smoothstep(0.93, 1.0, turn) * step(0.72, netHash(id + 31.0)) * smoothstep(0.24, 0.0, length(off)) * clamp(1.2 - px * 1.4, 0.0, 1.0);
  outgoingLight += vec3(1.0, 0.97, 0.88) * flash * 1.6;
  diffuseColor.a = max(diffuseColor.a, flash * 0.9);
}
${WATER_TINT}#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'cast-net';
  return mat;
}

/** The lead line: cord and leads, each corner tied to the edge of the net. */
function leadMaterial(u: Shared): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.5, metalness: 0, transparent: true });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aLead; // the pieces of edge it lies between, how far along, way round the cord
attribute float aThick;
uniform float uDot;
${WATER_HEAD}${SHAPE}`)
      .replace('#include <beginnormal_vertex>', `
vec3 from = netAt(aLead.x, 1.0), to = netAt(aLead.y, 1.0);
vec3 along = normalize(to - from + vec3(1.0e-5, 0.0, 0.0));
vec3 across = normalize(cross(along, vec3(0.21, 0.94, 0.27)));
vec3 objectNormal = across * cos(aLead.w) + cross(across, along) * sin(aLead.w);
vec3 leadP = mix(from, to, aLead.z);`)
      .replace('#include <begin_vertex>', `
float leadFar = -(modelViewMatrix * vec4(leadP, 1.0)).z;
vec3 transformed = leadP + objectNormal * max(aThick, leadFar * uDot * (aThick > 0.004 ? 1.15 : 0.6));`)
      .replace('#include <project_vertex>', `#include <project_vertex>${WATER_PLACE}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
${WATER_HEAD}`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
normal = normalize(normal + 1.1 * normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)); // (light off the sea all round it)
nonPerturbedNormal = normal;`)
      .replace('#include <opaque_fragment>', `${WATER_TINT}#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'cast-net-leads';
  return mat;
}

/** The hand line, and the plastic ring the mesh is gathered to. */
function lineMaterial(u: Shared): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0, transparent: true });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aLine; // how far along, way round, thickness, height (the ring)
uniform vec3 uHand;
uniform float uDot;
${WATER_HEAD}${SHAPE}
vec3 lineAt(float t) {
  vec3 from = vec3(0.0, uLean.z + 0.05, 0.0);
  float far = distance(uHand, from), mid = 4.0 * t * (1.0 - t);
  vec3 p = mix(from, uHand, t);
  p.y -= mid * far * 0.09;
  float loose = mid * min(far, 4.0) * 0.012;
  p.x += loose * (sin(t * 9.0 - uClock.x * 4.0) + 0.6 * sin(t * 19.0 + uClock.x * 5.0));
  p.y += loose * 0.8 * sin(t * 13.0 + 1.0 - uClock.x * 4.6);
  return p;
}`)
      .replace('#include <beginnormal_vertex>', `
bool isRing = aLine.w > -0.5;
vec3 lineP = isRing ? vec3(0.0, uLean.z + aLine.w, 0.0) : lineAt(aLine.x);
vec3 along = isRing ? vec3(0.0, 1.0, 0.0) : normalize(lineAt(aLine.x + 0.01) - lineAt(aLine.x - 0.01) + vec3(0.0, 1.0e-5, 0.0));
vec3 across = normalize(cross(along, vec3(0.93, 0.13, 0.34)));
vec3 objectNormal = across * cos(aLine.y) + cross(along, across) * sin(aLine.y);`)
      .replace('#include <begin_vertex>', `
float lineFar = -(modelViewMatrix * vec4(lineP, 1.0)).z;
vec3 transformed = lineP + objectNormal * max(aLine.z, isRing ? 0.0 : lineFar * uDot * 1.15);`)
      .replace('#include <project_vertex>', `#include <project_vertex>${WATER_PLACE}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
${WATER_HEAD}`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
normal = normalize(normal + 1.1 * normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)); // (light off the sea all round it)
nonPerturbedNormal = normal;`)
      .replace('#include <opaque_fragment>', `${WATER_TINT}#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'cast-net-line';
  return mat;
}

// ---- the pieces ----

function finish(g: THREE.BufferGeometry, count: number, index: number[]): THREE.BufferGeometry {
  // (the real places are worked out while drawing; these only say how many corners there are)
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3).fill(0.577), 3));
  g.setIndex(index);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -0.4, 0), 4);
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-2, -2, -2), new THREE.Vector3(2, 1, 2));
  return g;
}

function netGeometry(): THREE.BufferGeometry {
  const net: number[] = [], uv: number[] = [], index: number[] = [];
  let prev = -1;
  const row = (s: number, times: number): number => {
    const start = net.length / 3;
    // meshes here are this wide; where they are narrow there is more twine, and the bands are evened out against it
    const wide = (TAU * R * s) / (times * CELLS), dense = Math.hypot(wide, CELL) / (wide * CELL), usual = Math.SQRT2 / CELL;
    const even = Math.min(1.5, Math.max(0.5, (usual / dense) * mix(1.7, 1, smooth(0, 0.45, s))));
    for (let i = 0; i <= AROUND; i++) {
      net.push((i / AROUND) * TAU, s, even);
      uv.push((i / AROUND) * times, (s * R) / (CELL * CELLS));
    }
    return start;
  };
  for (const band of BANDS) {
    const to = BANDS[BANDS.indexOf(band) + 1]?.from ?? 1;
    prev = -1;
    for (const s of RINGS) {
      if (s < band.from || s > to) continue;
      const here = row(s, band.times);
      if (prev >= 0) for (let i = 0; i < AROUND; i++) index.push(prev + i, here + i, here + i + 1, prev + i, here + i + 1, prev + i + 1);
      prev = here;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('aNet', new THREE.Float32BufferAttribute(net, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return finish(g, net.length / 3, index);
}

function leadGeometry(): THREE.BufferGeometry {
  const lead: number[] = [], thick: number[] = [], col: number[] = [], index: number[] = [];
  const cord = new THREE.Color(0xb9b498), grey = new THREE.Color(0x3f4347), pale = new THREE.Color(0x85898b), c = new THREE.Color();
  const SIDES = 3;
  let n = 0;
  for (let i = 0; i < AROUND; i++) {
    const a0 = (i / AROUND) * TAU, a1 = ((i + 1) / AROUND) * TAU, own = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1, big = 0.9 + own * 0.25;
    c.copy(grey).lerp(pale, own * own); // (rubbed bright, or dull)
    for (const [at, r, isLead] of [[0, 0.003, 0], [0.32, 0.0085 * big, 1], [0.66, 0.0085 * big, 1], [1, 0.003, 0]] as const) {
      for (let k = 0; k <= SIDES; k++) {
        lead.push(a0, a1, at, (k / SIDES) * TAU);
        thick.push(r);
        const of = isLead ? c : cord;
        col.push(of.r, of.g, of.b);
      }
    }
    for (let j = 0; j < 3; j++) for (let k = 0; k < SIDES; k++) {
      const p = n + j * (SIDES + 1) + k, q = p + SIDES + 1;
      index.push(p, q, q + 1, p, q + 1, p + 1);
    }
    n += 4 * (SIDES + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('aLead', new THREE.Float32BufferAttribute(lead, 4));
  g.setAttribute('aThick', new THREE.Float32BufferAttribute(thick, 1));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return finish(g, n, index);
}

function lineGeometry(): THREE.BufferGeometry {
  const line: number[] = [], col: number[] = [], index: number[] = [];
  let n = 0;
  const tube = (rings: { t: number; r: number; y: number; c: THREE.Color }[], sides: number): void => {
    rings.forEach((q, j) => {
      for (let k = 0; k <= sides; k++) {
        line.push(q.t, (k / sides) * TAU, q.r, q.y);
        col.push(q.c.r, q.c.g, q.c.b);
        if (j && k) index.push(n - sides - 2, n, n - 1, n - sides - 2, n - sides - 1, n);
        n++;
      }
    });
  };
  const rope = new THREE.Color(0xd9d5c0), white = new THREE.Color(0xcfd0c4), dull = new THREE.Color(0x9a9a88);
  tube(Array.from({ length: 61 }, (_, i) => ({ t: i / 60, r: 0.0028, y: -1, c: rope })), 3);
  // (the ring: a small sleeve with the mesh whipped round it in twine)
  tube([[0.011, -0.012], [0.016, 0], [0.0135, 0.008], [0.0165, 0.014], [0.012, 0.022], [0.0145, 0.03], [0.011, 0.04], [0.0035, 0.048]].map(([r, y], i) => ({ t: 0, r, y, c: i % 2 ? white : dull })), 10);
  const g = new THREE.BufferGeometry();
  g.setAttribute('aLine', new THREE.Float32BufferAttribute(line, 4));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return finish(g, n, index);
}

// ---- how it opens ----

/** What the shape is at four moments of the opening; in between it is a smooth curve through them. */
const AT = [0, 0.15, 0.5, 1];
const OPENING = {
  lean: [1.525, 1.36, 0.5, 0.015],
  bend: [0, -0.3, 0.42, 0.15],
  ahead: [0, 0.16, 0.2, 0.03],
  short: [0, 0.34, 0.46, 0.2],
  crowd: [0.2, 0.6, 0.85, 0.62],
  slack: [0, 0.05, 0.16, 0.07],
  waver: [0.006, 0.025, 0.045, 0.028],
  pleat: [1, 0.85, 0.6, 0.45],
};
function slope(v: number[], j: number): number {
  const a = Math.max(0, j - 1), b = Math.min(AT.length - 1, j + 1);
  return (v[b] - v[a]) / (AT[b] - AT[a]);
}
function along(v: number[], x: number): number {
  let i = 0;
  while (i < AT.length - 2 && x > AT[i + 1]) i++;
  const x0 = AT[i], x1 = AT[i + 1], w = x1 - x0, t = (x - x0) / w;
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * v[i] + (t3 - 2 * t2 + t) * w * slope(v, i) + (3 * t2 - 2 * t3) * v[i + 1] + (t3 - t2) * w * slope(v, i + 1);
}

export function createCastNet(): CastNet {
  const hand = new THREE.Vector3(0, 0.9, 3);
  const lean = new THREE.Vector4(), crowd = new THREE.Vector4(), clock = new THREE.Vector2();
  const hidden = { value: 0 }, dot = { value: 0.002 }, level = { value: 0 };
  const u: Shared = { uLean: { value: lean }, uCrowd: { value: crowd }, uClock: { value: clock }, uHidden: hidden, uDot: dot, uLevel: level, uHand: { value: hand } };

  const group = new THREE.Group();
  group.name = 'cast net';
  const net = new THREE.Mesh(netGeometry(), netMaterial(u));
  const leads = new THREE.Mesh(leadGeometry(), leadMaterial(u));
  const line = new THREE.Mesh(lineGeometry(), lineMaterial(u));
  for (const m of [net, leads, line]) watch(m, hidden, dot, level);
  // (after the sea, and the cord over the mesh)
  net.renderOrder = 3;
  leads.renderOrder = line.renderOrder = 4;
  group.add(net, leads, line);

  function set(open: number, sink: number, time: number): void {
    const o = clamp01(open), k = clamp01(sink);
    // sinking: it settles flat first, then the leads go down, and draw together at the end
    const flat = smooth(0, 0.12, k), down = clamp01((k - 0.05) / 0.95);
    lean.x = mix(mix(along(OPENING.lean, o), 0.01, flat), 0.5, down * down);
    lean.y = mix(mix(along(OPENING.bend, o), 0.02, flat), 1.35, down);
    const h = lean.y / 2;
    lean.z = R * (1 - (h * h) / 6) * Math.sin(lean.x + h) * smooth(0.5, 1, o) * (1 - flat);
    lean.w = along(OPENING.ahead, o) * (1 - flat);
    crowd.x = mix(along(OPENING.short, o), 0.13, flat);
    crowd.y = mix(along(OPENING.crowd, o), 0.35, down);
    crowd.z = along(OPENING.slack, o) * (1 - flat);
    crowd.w = mix(along(OPENING.waver, o), mix(0.012, 0.03, down), flat);
    clock.x = time;
    clock.y = mix(along(OPENING.pleat, o), mix(0.3, 0.6, down), flat);
  }
  set(0, 0, 0);
  return { group, set, radius: R, hand };
}
