/**
 * The fishing rods, made in code.
 *
 * One builder makes all five rods from a few numbers each (length, thickness,
 * colours, reel size): see `RODS` below.
 *
 * Where it came from:
 * - The rod with a reel is the spinning rod of Sandcastle Cays
 *   (`src/render/fishingGear.ts`, `rodModel`): butt cap, grips, reel seat,
 *   blank with thread wraps, line guides, tip ring, and the spinning reel
 *   (foot, body, spool, rotor, bail, handle). The way the blank bows under
 *   load (worked out in the drawing program, so it costs nothing) is from
 *   there too. Changed here: the layout stretches to any length, every part
 *   can be made thicker and recoloured, and the reel is one fixed piece.
 * - The cane pole is the raft game's rod (`raft-simulation/src/rod.js`,
 *   `makeRod`): a tapered cane with knuckles and a rope-bound grip, no reel.
 *
 * All rods are drawn thicker than a real one (1.5 to 2.8 times), because a
 * real rod is thinner than one dot of the screen from where the game looks.
 * On top of that, a rod more than 4 m from the camera is drawn fatter still
 * (up to 2.6 times at 10 m and beyond), so close up it looks right and from
 * the game camera it can still be seen.
 *
 * Rod space: butt at the origin, the rod along +x, the reel underneath (-y),
 * its handle on the left (-z). One mesh, one draw call.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { RodId } from '../game/tackle';
import { FOOT as REEL_FOOT, createReel } from './reel';
import { TAU, clamp, grid, lin, mix, mixC, smooth, steps, triangles, tube, type C3, type V3 } from './build';

/** The numbers that make one rod. */
export interface RodSpec {
  /** Butt to tip, metres. */
  length: number;
  /** How many times thicker than the real thing the rod is drawn. */
  thick: number;
  /** 'cane' = the bamboo pole (no reel, no guides); 'reel' = a rod with guides and a reel. */
  kind: 'cane' | 'reel';
  /** Colour of the blank (the long springy part). */
  blank: number;
  /** Colour of the thread wraps at each guide. */
  wrap: number;
  /** Colour of the grips. */
  grip: number;
  /** Metal trim colour (rings by the grip, reel details). */
  trim: number;
  /** Reel size: times the size of the small reel of Sandcastle Cays. */
  reel: number;
  /** Reel body colour. */
  reelBody: number;
  /** How far the tip swings round at full strain (radians). Whippy rods bend more. */
  bend: number;
}

/** The five rods. The fighting chair uses the big-game rod for now. */
export const RODS: Record<RodId, RodSpec> = {
  cane: { length: 2.9, thick: 1.5, kind: 'cane', blank: 0xc9a55a, wrap: 0x8a6a3a, grip: 0xb89a6a, trim: 0x6a5230, reel: 0, reelBody: 0, bend: 1.45 },
  light: { length: 2.0, thick: 1.9, kind: 'reel', blank: 0x1f4f7a, wrap: 0x9a2a24, grip: 0xd2a676, trim: 0xc9a24a, reel: 1.5, reelBody: 0x2a2d31, bend: 1.3 },
  boat: { length: 2.15, thick: 2.3, kind: 'reel', blank: 0x1d5a3c, wrap: 0xd8c27a, grip: 0x2c2c30, trim: 0xb9bdc2, reel: 1.9, reelBody: 0x3a4046, bend: 1.1 },
  biggame: { length: 2.1, thick: 2.8, kind: 'reel', blank: 0x1a1a1e, wrap: 0xc9a24a, grip: 0x26262a, trim: 0xd4a93c, reel: 2.3, reelBody: 0xc79a3c, bend: 0.9 },
  chair: { length: 2.1, thick: 2.8, kind: 'reel', blank: 0x1a1a1e, wrap: 0xc9a24a, grip: 0x26262a, trim: 0xd4a93c, reel: 2.3, reelBody: 0xc79a3c, bend: 0.9 },
};

export interface RodModel {
  readonly id: RodId;
  readonly spec: RodSpec;
  /** Butt at the origin, along +x, reel below. */
  readonly group: THREE.Group;
  /** Where the upper hand holds the rod (metres from the butt). */
  readonly gripX: number;
  /** Where the lower hand holds it for a two-handed cast (metres from the butt). */
  readonly buttX: number;
  /** The reel's handle knob in rod space (where the other hand winds), or null for the cane pole. */
  readonly reelHandle: THREE.Vector3 | null;
  readonly triangles: number;
  /** Bow the blank: 0 = straight, 1 = bent hard toward its underside; negative bows it the other way. */
  setBend(amount: number): void;
  /** Where the line leaves the tip, in rod space, for the current bend. */
  tipLocal(out?: THREE.Vector3): THREE.Vector3;
}

// How the blank bows: the angle grows toward the tip.
const BEND_POW = 1.7;
const BEND_STEPS = 8;

/** Where a point of the straight rod goes when it bends (the same sum the drawing program does). */
function bentPoint(x: number, y: number, bend: number, from: number, len: number, phi: number, out: THREE.Vector2): THREE.Vector2 {
  const t = x - from;
  if (t <= 0 || bend === 0) return out.set(x, y);
  const q = t / len;
  let ax = 0;
  let ay = 0;
  for (let i = 0; i < BEND_STEPS; i++) {
    const ph = -bend * phi * Math.pow(((i + 0.5) / BEND_STEPS) * q, BEND_POW);
    ax += Math.cos(ph);
    ay += Math.sin(ph);
  }
  ax *= t / BEND_STEPS;
  ay *= t / BEND_STEPS;
  const ph = -bend * phi * Math.pow(q, BEND_POW);
  return out.set(from + ax - Math.sin(ph) * y, ay + Math.cos(ph) * y);
}

/** Past this distance from the camera the rod is drawn fatter, so it does not thin away to nothing (metres), and the most it fattens. */
const FAT_FROM = 4;
const FAT_MAX = 2.6;

const BEND_GLSL = /* glsl */ `
vec3 rodP = position;
rodP.yz *= clamp(distance(cameraPosition, (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz) / ${FAT_FROM.toFixed(1)}, 1.0, ${FAT_MAX.toFixed(1)});
float rodT = rodP.x - uBendFrom;
float rodPh = 0.0;
vec2 rodC = rodP.xy;
if (rodT > 0.0 && uBend != 0.0) {
  float q = rodT / uBendLen;
  vec2 acc = vec2(0.0);
  for (int i = 0; i < ${BEND_STEPS}; i++) {
    float ph = -uBend * uBendPhi * pow((float(i) + 0.5) / ${BEND_STEPS.toFixed(1)} * q, ${BEND_POW.toFixed(4)});
    acc += vec2(cos(ph), sin(ph));
  }
  acc *= rodT / ${BEND_STEPS.toFixed(1)};
  rodPh = -uBend * uBendPhi * pow(q, ${BEND_POW.toFixed(4)});
  rodC = vec2(uBendFrom + acc.x - sin(rodPh) * rodP.y, acc.y + cos(rodPh) * rodP.y);
}
`;

interface BendUniforms {
  uBend: { value: number };
  uBendFrom: { value: number };
  uBendLen: { value: number };
  uBendPhi: { value: number };
}

/** The rod's paint: a colour, a shine and a "metalness" on every corner, and the bend. */
function rodMaterial(u: BendUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0 });
  m.name = 'rod';
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uBend;\nuniform float uBendFrom;\nuniform float uBendLen;\nuniform float uBendPhi;\nattribute vec2 rm;\nvarying vec2 vRm;')
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>\n${BEND_GLSL}\nobjectNormal.xy = mat2(cos(rodPh), sin(rodPh), -sin(rodPh), cos(rodPh)) * objectNormal.xy;\nvRm = rm;`,
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.xy = rodC;\ntransformed.z = rodP.z;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRm;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRm.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRm.y;');
  };
  m.customProgramCacheKey = () => 'props-rod';
  return m;
}

/** Sets how rough and how metallic a part is, and strips everything the rod's paint doesn't use. */
function part(g: THREE.BufferGeometry, rough: number, metal: number, col?: C3): THREE.BufferGeometry {
  const n = g.getAttribute('position').count;
  const a = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    a[i * 2] = rough;
    a[i * 2 + 1] = metal;
  }
  g.setAttribute('rm', new THREE.BufferAttribute(a, 2));
  if (col || !g.getAttribute('color')) {
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.set(col ?? [1, 1, 1], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  }
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.index) g.setIndex([...Array(n).keys()]);
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'rm'].includes(name)) g.deleteAttribute(name);
  return g;
}

// ---------------------------------------------------------------------------
// The rod with a reel (Sandcastle Cays), stretched to any length
// ---------------------------------------------------------------------------

/** Length of the Sandcastle Cays rod the layout below was drawn for, and where its handle ends. */
const SRC_LENGTH = 1.8;
const SRC_HANDLE = 0.432;
/** Guides of the original: position along the rod, ring radius, how far the ring hangs below the blank. */
const GUIDES: [number, number, number][] = [
  [0.66, 0.0125, 0.044],
  [0.92, 0.0085, 0.031],
  [1.14, 0.0062, 0.023],
  [1.34, 0.005, 0.018],
  [1.52, 0.0042, 0.015],
  [1.67, 0.0036, 0.012],
];
const TIP_RING: [number, number] = [0.0028, 0.0045];
const REEL_X = 0.252;
const REEL_Y = -0.066;

interface Built {
  geo: THREE.BufferGeometry;
  gripX: number;
  buttX: number;
  bendFrom: number;
  tipY: number;
  reelHandle: THREE.Vector3 | null;
  /** With a separate modelled reel: where its foot goes, and how much it is grown. */
  reelFoot?: THREE.Vector3;
  reelSize?: number;
}

/** `modelled`: leave the reel out of the rod's one shape, for the detailed reel of the close view (`reel.ts`) to hang there. */
function buildReelRod(s: RodSpec, modelled = false): Built {
  const T = s.thick;
  const L = s.length;
  // the handle grows a little with the thickness; the blank takes up the rest of the length
  const hs = 1 + (T - 1) * 0.28;
  const f = (x: number): number => (x <= SRC_HANDLE ? x * hs : SRC_HANDLE * hs + ((x - SRC_HANDLE) / (SRC_LENGTH - SRC_HANDLE)) * (L - SRC_HANDLE * hs));
  const Tg = 1 + (T - 1) * 0.75; // guides grow a little less than the blank
  const parts: THREE.BufferGeometry[] = [];

  const blankR = (x: number): number => mix(0.0062, 0.0021, Math.pow(clamp((x - 0.43) / (SRC_LENGTH - 0.43), 0, 1), 0.85));
  const wraps = [...GUIDES.map((g) => g[0]), SRC_LENGTH - 0.006];
  const halfOf = (w: number): number => (w > SRC_LENGTH - 0.01 ? 0.012 : 0.016 + 0.01 * (1 - w / SRC_LENGTH));
  const wrapAt = (x: number): number => {
    for (const w of wraps) {
      const d = Math.abs(x - w);
      const half = halfOf(w);
      if (d < half) return 1;
    }
    return 0;
  };
  const R = (x: number): number => {
    if (x < 0.012) return 0.0128;
    if (x < 0.215) return 0.0128 + 0.0012 * Math.sin((Math.PI * (x - 0.012)) / 0.203);
    if (x < 0.226) return 0.0119;
    if (x < 0.305) return 0.0104;
    if (x < 0.318) return 0.0122;
    if (x < 0.42) return mix(0.0118, 0.0097, (x - 0.318) / 0.102);
    if (x < 0.432) return 0.0086;
    return blankR(x) + (wrapAt(x) ? 0.00045 : 0);
  };
  const xs: number[] = [0, 0.006, 0.0118, 0.0122, 0.06, 0.11, 0.16, 0.2148, 0.2152, 0.2258, 0.2262, 0.3048, 0.3052, 0.3178, 0.3182, 0.37, 0.4198, 0.4202, 0.4318, 0.4322];
  for (const w of wraps) {
    const half = halfOf(w);
    xs.push(w - half - 0.0002, w - half + 0.0002, w + half - 0.0002, w + half + 0.0002);
  }
  for (let x = 0.5; x < SRC_LENGTH; x += 0.14) xs.push(x);
  xs.push(SRC_LENGTH);
  const sorted = [...new Set(xs.filter((x) => x >= 0 && x <= SRC_LENGTH).map((x) => Math.round(x * 1e5) / 1e5))].sort((a, b) => a - b);
  const grip = lin(s.grip);
  const rubber = lin(0x2a2622);
  const seat = lin(0x23272b);
  const metalDark = lin(0x3a3c3e);
  const trim = lin(s.trim);
  const blank = lin(s.blank);
  const wrap = lin(s.wrap);
  const isGrip = (x: number): boolean => (x >= 0.012 && x < 0.215) || (x >= 0.318 && x < 0.42);
  const isMetal = (x: number): boolean => (x >= 0.215 && x < 0.226) || (x >= 0.305 && x < 0.318) || (x >= 0.42 && x < 0.432) || (x > SRC_HANDLE && wrapAt(x) === 2);
  const body = tube({
    path: (t) => [f(t * SRC_LENGTH), 0, 0],
    radius: (t) => R(t * SRC_LENGTH) * T,
    nu: round(7),
    ts: sorted.map((x) => x / SRC_LENGTH),
    caps: [2, 0],
    capLen: 0.5,
    ref: [0, 1, 0],
    col: (t) => {
      const x = t * SRC_LENGTH;
      if (x < 0.012) return rubber;
      if (isGrip(x)) return mixC(grip, mixC(grip, [0, 0, 0], 0.25), 0.5 + 0.5 * Math.sin(x * 400)); // faint rings, like cork discs
      if (x < 0.226) return trim;
      if (x < 0.305) return seat;
      if (x < 0.318) return metalDark;
      if (x < 0.432) return trim;
      const w = wrapAt(x);
      return w === 1 ? wrap : w === 2 ? trim : blank;
    },
  });
  {
    const pos = body.getAttribute('position');
    const rm = new Float32Array(pos.count * 2);
    const inv = (px: number): number => (px <= SRC_HANDLE * hs ? px / hs : SRC_HANDLE + ((px - SRC_HANDLE * hs) / (L - SRC_HANDLE * hs)) * (SRC_LENGTH - SRC_HANDLE));
    for (let i = 0; i < pos.count; i++) {
      const x = inv(pos.getX(i));
      rm[i * 2] = isGrip(x) ? 0.9 : x < 0.012 ? 0.8 : isMetal(x) ? 0.4 : 0.25;
      rm[i * 2 + 1] = isMetal(x) ? 0.5 : 0;
    }
    body.setAttribute('rm', new THREE.BufferAttribute(rm, 2));
    parts.push(part(body, 0, 0).setAttribute('rm', new THREE.BufferAttribute(rm, 2)));
  }

  // Guides: a ring (dark frame, pale lining) on two slanting legs under the blank.
  const ring = (x: number, r: number, below: number, segs: number): void => {
    const g = new THREE.TorusGeometry(r, (0.0009 + r * 0.09) * T * 0.9, 4, segs);
    g.rotateY(Math.PI / 2);
    g.translate(x, -below, 0);
    const p = g.getAttribute('position');
    const c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) c.set(Math.hypot(p.getY(i) + below, p.getZ(i)) < r ? lin(0xd8d4cc) : lin(0x2e3236), i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    parts.push(part(g, 0.25, 0.8));
  };
  for (const [gx, gr, gb] of GUIDES) {
    const x = f(gx);
    const r = gr * Tg;
    const below = gb * Tg + blankR(gx) * (T - 1);
    ring(x, r, below, r > 0.009 ? 10 : 7);
    const top = -blankR(gx) * T * 0.6;
    for (const [dx, side] of [
      [0.012 * Tg + r * 0.6, 1],
      [-0.012 * Tg - r * 0.9, -1],
    ] as const) {
      const a: V3 = [x + side * r * 0.15, -below + r * 0.92, 0];
      const b: V3 = [x + dx, top, 0];
      parts.push(part(tube({ path: (t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), 0], radius: () => 0.0009 * T, nu: round(3), ts: [0, 1], ref: [0, 0, 1] }), 0.3, 0.8, lin(0x2e3236)));
    }
  }
  const tipBelow = TIP_RING[1] * Tg + 0.002 * (T - 1);
  ring(L + 0.002, TIP_RING[0] * Tg, tipBelow, 7);

  // The reel, grown about its foot and hung under the reel seat.
  let reelHandle: THREE.Vector3 | null = null;
  if (s.reel > 0) {
    const k = s.reel;
    const F0 = new THREE.Vector3(0.265, -0.0108, 0);
    const F1 = new THREE.Vector3(f(0.265), -0.0104 * T - 0.0008 * k, 0);
    if (!modelled) {
      const reel = buildReel(lin(s.reelBody), trim);
      reel.translate(-F0.x, -F0.y, -F0.z).scale(k, k, k).translate(F1.x, F1.y, F1.z);
      parts.push(reel);
    }
    reelHandle = new THREE.Vector3(REEL_X, REEL_Y - 0.044, -0.045).sub(F0).multiplyScalar(k).add(F1);
    if (modelled) {
      const geo = mergeGeometries(parts);
      if (!geo) throw new Error('rod: could not join the parts');
      return { geo, gripX: f(0.345), buttX: f(0.1), bendFrom: f(0.47), tipY: -tipBelow, reelHandle, reelFoot: F1, reelSize: k };
    }
  }
  const geo = mergeGeometries(parts);
  if (!geo) throw new Error('rod: could not join the parts');
  return { geo, gripX: f(0.345), buttX: f(0.1), bendFrom: f(0.47), tipY: -tipBelow, reelHandle };
}

/** The spinning reel of Sandcastle Cays: foot and stem, body, spool with line on it, rotor with its bail, and the handle. */
function buildReel(bodyCol: C3, trim: C3): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const dark = mixC(bodyCol, [0, 0, 0], 0.15);
  const silver = lin(0xc8ccd0);
  const along = (x0: number, x1: number, r: (x: number) => number, nu: number, xs: number[], col: (x: number) => C3): THREE.BufferGeometry =>
    tube({ path: (t) => [mix(x0, x1, t), 0, 0], radius: (t) => r(mix(x0, x1, t)), nu, ts: xs.map((x) => (x - x0) / (x1 - x0)), col: (t) => col(mix(x0, x1, t)), ref: [0, 1, 0] });
  // foot on the reel seat, and the stem down to the body
  parts.push(part(tube({ path: (t) => [mix(0.232, 0.298, t), -0.0108, 0], radius: (_t, a) => (Math.abs(Math.sin(a)) > 0.7 ? 0.0012 : 0.0055), nu: round(6), ts: [0, 0.5, 1], caps: [1, 1], capLen: 0.4, ref: [0, 1, 0] }), 0.35, 0.4, bodyCol));
  parts.push(
    part(
      tube({ path: (t) => [mix(0.262, REEL_X + 0.004, t), mix(-0.012, REEL_Y + 0.012, t), 0], radius: (t, a) => mix(0.0045, 0.0068, t) * (Math.abs(Math.cos(a)) > 0.5 ? 0.62 : 1), nu: round(6), ts: [0, 1], ref: [0, 0, 1] }),
      0.35,
      0.4,
      bodyCol,
    ),
  );
  // the body: a rounded housing, fatter at the back
  parts.push(
    part(
      grid({
        us: steps(round(10)),
        vs: steps(round(6)),
        wrapU: true,
        pos: (u, v) => {
          const th = TAU * u;
          const ph = Math.PI * v;
          const sx = Math.cos(ph);
          const r = Math.sin(ph);
          return [REEL_X + (sx < 0 ? 0.024 : 0.018) * sx, REEL_Y + 0.02 * r * Math.sin(th), 0.0185 * r * Math.cos(th)];
        },
        col: (_u, v) => (Math.abs(v - 0.62) < 0.09 ? trim : bodyCol),
      }),
      0.3,
      0.45,
    ),
  );
  // the spool, with pale line wound on it, and its front face
  const sx0 = 0.287;
  const sx1 = 0.313;
  const spool = along(
    sx0,
    sx1 + 0.002,
    (x) => (x < sx0 + 0.003 ? 0.0215 : x > sx1 - 0.002 ? 0.0218 : 0.0192),
    12,
    [sx0, sx0 + 0.0028, sx0 + 0.0032, sx1 - 0.0022, sx1 - 0.0018, sx1 + 0.002],
    (x) => (x > sx0 + 0.003 && x < sx1 - 0.002 ? lin(0xe4ecd8) : trim),
  );
  spool.translate(0, REEL_Y, 0);
  parts.push(part(spool, 0.4, 0.3));
  const face = new THREE.CircleGeometry(0.0216, 12);
  face.rotateY(Math.PI / 2);
  face.translate(sx1 + 0.002, REEL_Y, 0);
  parts.push(part(face, 0.4, 0.5, trim));
  // the rotor: a cup, two arms and the bail wire round the spool
  const cup = along(0.268, 0.288, (x) => mix(0.012, 0.0235, smooth(0.268, 0.282, x)), 10, [0.268, 0.276, 0.284, 0.288], (x) => (x > 0.285 ? trim : dark));
  cup.translate(0, REEL_Y, 0);
  parts.push(part(cup, 0.3, 0.5));
  for (const side of [1, -1]) {
    parts.push(part(tube({ path: (t) => [mix(0.282, 0.304, t), REEL_Y + side * mix(0.022, 0.0262, t), 0], radius: () => 0.0028, nu: round(4), ts: [0, 1], caps: [0, 1], ref: [0, 0, 1] }), 0.3, 0.5, dark));
  }
  parts.push(
    part(
      tube({
        path: (t) => {
          const a = -Math.PI / 2 + Math.PI * t;
          return [0.304 + 0.004 * Math.sin(Math.PI * t), REEL_Y + 0.0262 * Math.sin(-a), 0.0262 * Math.cos(a) * 1.04];
        },
        radius: () => 0.0013,
        nu: round(3),
        ts: steps(8),
        ref: [1, 0, 0],
      }),
      0.2,
      0.9,
      silver,
    ),
  );
  // the handle on the left: hub, crank arm and a wooden knob
  const hx = REEL_X;
  const hy = REEL_Y;
  parts.push(part(tube({ path: (t) => [hx, hy, mix(-0.018, -0.03, t)], radius: () => 0.0055, nu: round(6), ts: [0, 1], caps: [0, 1], capLen: 0.4, ref: [0, 1, 0] }), 0.3, 0.7, mixC(dark, trim, 0.3)));
  parts.push(
    part(tube({ path: (t) => [hx, hy - 0.044 * t, -0.031], radius: (_t, a) => (Math.abs(Math.cos(a)) > 0.6 ? 0.0016 : 0.0034), nu: round(6), ts: [0, 1], caps: [1, 1], capLen: 0.5, ref: [0, 0, 1] }), 0.3, 0.7, dark),
  );
  parts.push(
    part(
      tube({ path: (t) => [hx, hy - 0.044, mix(-0.032, -0.051, t)], radius: (t) => 0.0052 * (0.8 + 0.25 * Math.sin(Math.PI * t)), nu: round(6), ts: [0, 0.5, 1], caps: [0, 2], capLen: 0.5, ref: [0, 1, 0] }),
      0.55,
      0,
      lin(0xa8743e),
    ),
  );
  return mergeGeometries(parts)!;
}

// ---------------------------------------------------------------------------
// The cane pole (the raft game's rod)
// ---------------------------------------------------------------------------

function buildCanePole(s: RodSpec): Built {
  const L = s.length;
  const T = s.thick;
  const cane = lin(s.blank);
  const node = lin(s.wrap);
  const rope = lin(s.grip);
  const GRIP0 = 0.05;
  const GRIP1 = 0.4;
  // knuckles of the cane, closer together toward the tip
  const nodes: number[] = [];
  for (let x = 0.52, gap = 0.34; x < L - 0.1; x += gap, gap *= 0.93) nodes.push(x);
  const nodeAt = (x: number): number => {
    let k = 0;
    for (const n of nodes) k = Math.max(k, 1 - Math.abs(x - n) / 0.012);
    return Math.max(0, k);
  };
  const xs = new Set<number>([0, 0.02, GRIP0, GRIP1, GRIP1 + 0.004, L]);
  for (let x = GRIP0; x < GRIP1; x += 0.0175) xs.add(Math.round(x * 1e4) / 1e4); // the turns of the rope
  for (const n of nodes) for (const d of [-0.014, -0.005, 0.005, 0.014]) xs.add(Math.round((n + d) * 1e4) / 1e4);
  for (let x = 0.5; x < L; x += 0.2) xs.add(Math.round(x * 1e4) / 1e4);
  const sorted = [...xs].filter((x) => x >= 0 && x <= L).sort((a, b) => a - b);
  const inGrip = (x: number): boolean => x >= GRIP0 && x <= GRIP1;
  const body = tube({
    path: (t) => [t * L, 0, 0],
    radius: (t) => {
      const x = t * L;
      const r = mix(0.016, 0.0045, Math.pow(x / L, 0.9)) * T;
      if (inGrip(x)) return r + 0.0035 + 0.0022 * Math.abs(Math.sin(((x - GRIP0) / 0.035) * Math.PI));
      return r * (1 + 0.16 * nodeAt(x));
    },
    nu: round(7),
    ts: sorted.map((x) => x / L),
    caps: [2, 1],
    capLen: 0.4,
    ref: [0, 1, 0],
    col: (t, a) => {
      const x = t * L;
      if (inGrip(x)) return mulRope(rope, x);
      const streak = 0.9 + 0.1 * Math.sin(a * 3 + x * 5);
      const c = mixC(cane, node, nodeAt(x) * 0.8);
      // greener toward the thin end, like a cut cane
      return mixC([c[0] * streak, c[1] * streak, c[2] * streak], lin(0xa9a455), 0.35 * smooth(0.5, 1, x / L));
    },
  });
  const parts = [part(body, 0.6, 0)];
  // a little loop of cord at the tip, where the line is tied
  const loop = new THREE.TorusGeometry(0.007 * T, 0.0018 * T, 4, 8);
  loop.rotateY(Math.PI / 2);
  loop.translate(L + 0.004, -0.004 * T, 0);
  parts.push(part(loop, 0.9, 0, rope));
  return { geo: mergeGeometries(parts)!, gripX: 0.36, buttX: 0.1, bendFrom: 0.55, tipY: -0.004 * T, reelHandle: null };
}
const mulRope = (c: C3, x: number): C3 => {
  const k = 0.82 + 0.18 * Math.abs(Math.sin((x / 0.035) * Math.PI));
  return [c[0] * k, c[1] * k, c[2] * k];
};

// ---------------------------------------------------------------------------

const cache = new Map<string, Built>();
/** How many times more sides each round part gets (more for the life-size rod seen close up). */
let ROUNDER = 1;
const round = (n: number): number => Math.round(n * ROUNDER);

/**
 * A new rod of the given kind (the shape is shared between rods of a kind; each has its own bend). `life`: drawn at
 * its real thickness with a reel of a real size, for the close view of the catch, where it is a hand's length from
 * his eyes; otherwise thickened to be seen from the game's camera far above.
 */
export function createRod(id: RodId, life = false): RodModel {
  const spec = life && RODS[id].kind === 'reel' ? { ...RODS[id], thick: 1.15, reel: Math.min(RODS[id].reel, 1.6) } : RODS[id];
  const key = `${id}${life ? ':life' : ''}`;
  let b = cache.get(key);
  if (!b) {
    ROUNDER = life ? 3 : 1;
    b = spec.kind === 'cane' ? buildCanePole(spec) : buildReelRod(spec, life);
    ROUNDER = 1;
    cache.set(key, b);
  }
  const built = b;
  const u: BendUniforms = { uBend: { value: 0 }, uBendFrom: { value: built.bendFrom }, uBendLen: { value: spec.length - built.bendFrom }, uBendPhi: { value: spec.bend } };
  const mesh = new THREE.Mesh(built.geo, rodMaterial(u));
  mesh.name = `rod-${id}`;
  mesh.frustumCulled = false; // it bends in the drawing program, so its box on file is not where it is drawn
  mesh.castShadow = true;
  const group = new THREE.Group();
  group.name = `rod:${id}`;
  group.add(mesh);
  if (built.reelFoot && built.reelSize) {
    // (the close view's reel is modelled on its own: it hangs from the handle, which never bends)
    const reel = createReel(spec.reelBody);
    reel.scale.setScalar(built.reelSize);
    reel.position.copy(built.reelFoot).addScaledVector(REEL_FOOT, -built.reelSize);
    group.add(reel);
  }
  const tmp = new THREE.Vector2();
  return {
    id,
    spec,
    group,
    gripX: built.gripX,
    buttX: built.buttX,
    reelHandle: built.reelHandle,
    triangles: triangles(built.geo),
    setBend(amount: number) {
      u.uBend.value = clamp(amount, -1, 1.15);
    },
    tipLocal(out = new THREE.Vector3()) {
      bentPoint(spec.length + 0.002, built.tipY, u.uBend.value, built.bendFrom, spec.length - built.bendFrom, spec.bend, tmp);
      return out.set(tmp.x, tmp.y, 0);
    },
  };
}
