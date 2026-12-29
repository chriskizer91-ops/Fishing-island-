/**
 * The laptop edition's fishing rods (it takes the place of src/props/rod.ts in that build): the same five rods, at the
 * same sizes and in the same rod space, made to be looked at from a hand's breadth away, through his own eyes, beside
 * the owner's video of a catch (docs/DECISIONS.md 31, 42).
 *
 * - cane: a hand-cut cane pole. Knuckles, a slight natural crook, worn varnish, a rope-bound grip, the line tied on.
 * - light: a slim spinning rod. Split cork grips, silver guides, a small graphite and silver spinning reel.
 * - boat: the rod of the video. Cork butt, dark seat, steel locking ring, black foam foregrip, black guides, a black
 *   and graphite spinning reel with thin gold rings and silver line.
 * - biggame: a stand-up trolling rod. Gimbal butt, long foam foregrip, roller guides on top, a gold lever-drag reel.
 * - chair: the fighting-chair rod. A bent aluminium butt, gold rollers up a white blank, a huge wide gold reel.
 *
 * How it is made: everything turned on a lathe is a turned profile (`spin`); everything cast or forged, which runs
 * softly from one shape into the next (a reel's body and stem, the arms of its rotor, a crank), is given as a formula
 * for the distance to its surface and skinned (`carve`). Each corner carries its own colour, roughness, metal, varnish,
 * brushing and how much of the sky it can see (`bakeShade`), and one painted sheet holds the fine grain of every
 * surface: cork, foam, cane, wound line, rope, turned metal, varnish. All of it mirrors `reelLight`, a painted
 * surrounding of sky, sea, sunlit wood and the dark shape of the man himself.
 *
 * The reel really winds: `wind(angle)` turns the crank and its knob; on a spinning reel the rotor and the bail go round
 * with it, geared up, while the spool goes slowly in and out; on a big-game reel the spool turns. `reelHandle` is the
 * knob's place at that angle.
 *
 * Rod space: butt at the origin, the rod along +x, its handle knob on the left (-z). A spinning rod's reel and guides
 * hang underneath (-y); a big-game reel and its guides sit on top (+y). Either way the rod bows toward -y when a fish
 * pulls. The grip where his hand goes is 0.0122 * `thick` metres in radius; on the two spinning rods his hand now holds
 * the seat itself, with the reel's stem between his fingers, as in the video.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { RodId } from '../../game/tackle';
import { TAU, clamp, fract, hash, lin, mix, mixC, mulC, smooth, triangles, tube, type C3, type V3 } from '../../props/build';
import { laterTexture, paintedFirst, seeded, srgbByte, wrapNoise } from '../../props/closeup';

/** The numbers that make one rod (the parts themselves are in its builder below). */
export interface RodSpec {
  /** Butt to tip, metres. */
  length: number;
  /** How fat the grip is where his hands go: 0.0122 * thick metres in radius. */
  thick: number;
  /** How far the tip swings round at full strain (radians). Whippy rods bend more. */
  bend: number;
  /** The reel sits on top of the rod (a big-game reel), and so do the guides. */
  reelOnTop: boolean;
}

export const RODS: Record<RodId, RodSpec> = {
  cane: { length: 2.9, thick: 1.5, bend: 1.45, reelOnTop: false },
  light: { length: 2.0, thick: 1.3, bend: 1.3, reelOnTop: false },
  boat: { length: 2.15, thick: 1.42, bend: 1.1, reelOnTop: false },
  biggame: { length: 1.95, thick: 2.1, bend: 0.85, reelOnTop: true },
  chair: { length: 2.15, thick: 2.3, bend: 0.72, reelOnTop: true },
};

export interface RodModel {
  readonly id: RodId;
  readonly spec: RodSpec;
  /** Butt at the origin, along +x. */
  readonly group: THREE.Group;
  /** Where the upper hand holds the rod (metres from the butt). */
  readonly gripX: number;
  /** Where the lower hand holds it for a two-handed cast (metres from the butt). */
  readonly buttX: number;
  /**
   * The middle of the reel's handle knob in rod space (where the other hand winds), or null for the cane pole.
   * It is always the same vector, moved by `wind`: read it after calling `wind`, and clone it before changing it.
   */
  readonly reelHandle: THREE.Vector3 | null;
  /** The reel and guides are on top (+y), not hanging below. The rod still bows toward -y. */
  readonly reelOnTop: boolean;
  readonly triangles: number;
  /** Bow the blank: 0 = straight, 1 = bent hard toward -y; negative bows it the other way. */
  setBend(amount: number): void;
  /** Where the line leaves the tip, in rod space, for the current bend. */
  tipLocal(out?: THREE.Vector3): THREE.Vector3;
  /**
   * Turn the reel's handle to `angle` (radians, any number; growing = winding line in, falling = the handle going
   * back). Moves a few parts and `reelHandle`; costs nothing worth counting, so call it every frame.
   */
  wind(angle: number): void;
}

// ---------------------------------------------------------------------------
// The bend, and the blank kept from vanishing, in the drawing program
// ---------------------------------------------------------------------------

// How the blank bows: the angle grows toward the tip.
const BEND_POW = 1.7;
const BEND_STEPS = 8;
/** The blank is never drawn thinner than this many dots of the screen across. */
const MIN_PX = 1.3;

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

// `rk` marks the blank (1); `rc` is the middle of its cross-section, which a hand-cut cane has off the straight line.
// (How big one dot is, at this distance: from the projection and the height of the picture being drawn.)
const WIDE_GLSL = /* glsl */ `
if (rk > 0.5) {
  float rodD = distance(cameraPosition, (modelMatrix * vec4(rodP.x, rc, 1.0)).xyz);
  float rodDot = (projectionMatrix[3][3] > 0.5 ? 2.0 : 2.0 * rodD) / (projectionMatrix[1][1] * uViewH);
  float rodMin = ${(MIN_PX / 2).toFixed(3)} * rodDot / length(modelMatrix[0].xyz);
  vec2 rodO = rodP.yz - rc;
  float rodR = length(rodO);
  if (rodR > 1e-7 && rodR < rodMin) rodP.yz = rc + rodO * (rodMin / rodR);
}
`;
const bendGlsl = (wide: boolean): string => /* glsl */ `
vec3 rodP = position;
${wide ? WIDE_GLSL : ''}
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
const BEND_HEAD = 'uniform float uBend;\nuniform float uBendFrom;\nuniform float uBendLen;\nuniform float uBendPhi;\nuniform float uViewH;\nattribute float rk;\nattribute vec2 rc;\n';

interface RodUniforms {
  uBend: { value: number };
  uBendFrom: { value: number };
  uBendLen: { value: number };
  uBendPhi: { value: number };
  uViewH: { value: number };
}

// ---------------------------------------------------------------------------
// What the metal mirrors
// ---------------------------------------------------------------------------

let mirrored: THREE.DataTexture | null = null;
/**
 * Everything round a reel held over the side of a boat, as a picture of every direction, brighter than white where the
 * real thing is: a deep blue sky paling to the horizon, a few hard-edged bright clouds, the sea below on the far side
 * (-z), sunlit wood below on the near side, and the dark shape of the man leaning over it. Dark metal is nothing but
 * its reflections, so it is the edges between these that make it look like metal.
 */
function reelLight(): THREE.DataTexture {
  if (mirrored) return mirrored;
  const W = 512, H = 256, data = new Uint16Array(W * H * 4), half = THREE.DataUtils.toHalfFloat;
  const one = half(1);
  for (let y = 0; y < H; y++) {
    const el = ((y + 0.5) / H - 0.5) * Math.PI, up = Math.sin(el), flat = Math.cos(el);
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W, az = (u - 0.5) * TAU, dx = Math.cos(az) * flat, dz = Math.sin(az) * flat;
      let r: number, g: number, b: number;
      if (up > 0) {
        const k = Math.pow(1 - up, 2.6);
        r = mix(0.2, 1.05, k); g = mix(0.31, 1.2, k); b = mix(0.56, 1.38, k);
        const n = wrapNoise(u * 9, up * 4, 9, 1000, 41) * 0.65 + wrapNoise(u * 27, up * 13, 27, 1000, 42) * 0.35;
        const cloud = smooth(0.55, 0.63, n) * smooth(0.04, 0.2, up);
        r = mix(r, 3.1, cloud); g = mix(g, 3.15, cloud); b = mix(b, 3.3, cloud);
        // the man and his hat over the reel, on the near side: dark, with soft edges
        const near = dz + 0.12 * dx, man = smooth(0.42, 0.6, near + 0.1 * (wrapNoise(u * 24, up * 8, 24, 1000, 45) - 0.5)) * smooth(1.0, 0.9, up);
        r = mix(r, 0.035, man); g = mix(g, 0.035, man); b = mix(b, 0.04, man);
      } else {
        const deep = smooth(0, -0.7, up), glint = wrapNoise(u * 60, up * 26, 60, 1000, 46);
        r = mix(0.3, 0.02, deep); g = mix(0.62, 0.2, deep); b = mix(0.72, 0.23, deep);
        const g2 = smooth(0.78, 0.9, glint) * 1.2;
        r += g2; g += g2; b += g2;
        // the side of the boat and its boards, in the sun and in their own shade
        const wood = smooth(-0.02, 0.1, dz + 0.16 * (wrapNoise(u * 14, up * 5, 14, 1000, 47) - 0.5) + 0.05);
        const plank = 0.45 + 0.75 * smooth(0.35, 0.5, wrapNoise(u * 18, up * 11, 18, 1000, 48));
        r = mix(r, 1.35 * plank, wood); g = mix(g, 0.68 * plank, wood); b = mix(b, 0.27 * plank, wood);
      }
      const o = (y * W + x) * 4;
      data[o] = half(r); data[o + 1] = half(g); data[o + 2] = half(b); data[o + 3] = one;
    }
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return (mirrored = t);
}

// ---------------------------------------------------------------------------
// The paint: each corner's own finish, over the shared sheet of fine grain
// ---------------------------------------------------------------------------

/**
 * `rm` = how rough, how metallic; `fx` = how much varnish, how strongly brushed or turned (its shine runs out along u,
 * across the tool's marks), how much of the sky it sees, how strongly the grain shows.
 */
function tackleMaterial(u: RodUniforms | null): THREE.MeshPhysicalMaterial {
  const { colour, relief } = rodSkin();
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, map: colour, normalMap: relief, clearcoat: 1, clearcoatRoughness: 0.09, anisotropy: 0.5, envMap: reelLight() });
  m.name = u ? 'rod' : 'reel';
  m.onBeforeCompile = (shader) => {
    const decl = 'attribute vec2 rm;\nattribute vec4 fx;\nvarying vec2 vRm;\nvarying vec4 vFx;\n';
    if (u) {
      Object.assign(shader.uniforms, u);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${BEND_HEAD}${decl}`)
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>\n${bendGlsl(true)}\nobjectNormal.xy = mat2(cos(rodPh), sin(rodPh), -sin(rodPh), cos(rodPh)) * objectNormal.xy;\nvRm = rm;\nvFx = fx;`,
        )
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.xy = rodC;\ntransformed.z = rodP.z;');
    } else {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${decl}`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvRm = rm;\nvFx = fx;');
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRm;\nvarying vec4 vFx;')
      // (the relief sheet: its lean along u and v, and in blue how much rougher or smoother than usual)
      .replace('#include <roughnessmap_fragment>', 'vec4 rodRelief = texture2D(normalMap, vNormalMapUv);\nfloat roughnessFactor = clamp(vRm.x * mix(1.0, rodRelief.b * 2.0, min(1.0, vFx.w)), 0.03, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRm.y;')
      .replace('#include <normal_fragment_maps>', 'vec2 rodLean = (rodRelief.xy * 2.0 - 1.0) * vFx.w;\nnormal = normalize(tbn * vec3(rodLean, sqrt(max(0.05, 1.0 - dot(rodLean, rodLean)))));')
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        material.clearcoat = vFx.x;
        material.anisotropy = vFx.y;
        material.alphaT = mix(pow2(material.roughness), 1.0, pow2(vFx.y));
        vec3 rodT = tbn[0] - normal * dot(normal, tbn[0]);
        rodT = dot(rodT, rodT) > 1e-6 ? normalize(rodT) : normalize(cross(normal, vec3(0.31, 0.67, 0.67)));
        material.anisotropyT = rodT;
        material.anisotropyB = cross(normal, rodT);`,
      )
      .replace(
        '#include <aomap_fragment>',
        `float rodSees = vFx.z;
        reflectedLight.indirectDiffuse *= rodSees;
        clearcoatSpecularIndirect *= rodSees * rodSees;
        reflectedLight.indirectSpecular *= clamp(pow(saturate(dot(geometryNormal, geometryViewDir)) + rodSees, exp2(-16.0 * material.roughness - 1.0)) - 1.0 + rodSees, 0.0, 1.0);
        float rodSun = smoothstep(0.05, 0.55, rodSees);
        reflectedLight.directDiffuse *= rodSun;
        reflectedLight.directSpecular *= rodSun;
        clearcoatSpecularDirect *= rodSun;`,
      );
  };
  m.customProgramCacheKey = () => (u ? 'laptop-rod-1' : 'laptop-reel-1');
  return m;
}
/** Its shadow bends with it. */
function rodDepth(u: RodUniforms): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${BEND_HEAD}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${bendGlsl(false)}\ntransformed.xy = rodC;`);
  };
  m.customProgramCacheKey = () => 'laptop-rod-depth';
  return m;
}

// ---------------------------------------------------------------------------
// The sheet of grain: eight bands, one kind of surface each, joining up along (u) and round (v). One picture of
// colours to multiply by, one of relief (its lean, and how much rougher or smoother).
// ---------------------------------------------------------------------------

const BANDS = 8, SHEET = 2048, ROWS = SHEET / BANDS, PAD = 16, TURN = ROWS - 2 * PAD;
const enum Band { Paint = 0, Cork = 1, Foam = 2, Cane = 3, Line = 4, Rope = 5, Metal = 6, Blank = 7 }
/** Metres along a part for one width of the sheet, per band. */
const BAND_U = [0.4, 0.4, 0.4, 2, 0.05, 0.25, 0.12, 0.6];
/** The sheet's v for a band, `s` = 0..1 round the part. */
const bandV = (b: Band, s: number): number => (b * ROWS + PAD + clamp(s, 0, 1) * TURN) / SHEET;

/** A smooth random field over one band, `cu` by `cv` cells, that joins up with itself both ways. 0..1. */
function field(cu: number, cv: number, seed: number): Float32Array {
  const out = new Float32Array(SHEET * TURN), row = new Float32Array(cu + 1);
  const at = new Int32Array(SHEET), w = new Float32Array(SHEET);
  for (let x = 0; x < SHEET; x++) {
    const p = (x / SHEET) * cu, i = Math.floor(p), f = p - i;
    at[x] = i;
    w[x] = f * f * (3 - 2 * f);
  }
  for (let y = 0; y < TURN; y++) {
    const p = (y / TURN) * cv, j = Math.floor(p), f = p - j, k = f * f * (3 - 2 * f), j1 = (j + 1) % cv;
    for (let i = 0; i < cu; i++) row[i] = hash(i, j, seed) * (1 - k) + hash(i, j1, seed) * k;
    row[cu] = row[0];
    for (let x = 0, o = y * SHEET; x < SHEET; x++, o++) out[o] = row[at[x]] + (row[at[x] + 1] - row[at[x]]) * w[x];
  }
  return out;
}

interface Sheet {
  /** Height (in dots), colour, and how rough (1 = as the part says). */
  h: Float32Array;
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  k: Float32Array;
}
/** Marks scattered over a band: `each` is given the dot and how deep in the mark it is (1 = middle). */
function spots(n: number, size: () => [number, number], rnd: () => number, each: (o: number, k: number, id: number) => void): void {
  for (let i = 0; i < n; i++) {
    const cx = rnd() * SHEET, cy = rnd() * TURN, [ru, rv] = size(), id = rnd();
    for (let y = Math.floor(cy - rv); y <= cy + rv; y++) for (let x = Math.floor(cx - ru); x <= cx + ru; x++) {
      const k = 1 - Math.hypot((x - cx) / ru, (y - cy) / rv);
      if (k > 0) each((((y % TURN) + TURN) % TURN) * SHEET + (((x % SHEET) + SHEET) % SHEET), k, id);
    }
  }
}

function* paintBand(band: Band, s: Sheet): Generator {
  const N = SHEET * TURN, { h, r, g, b, k } = s;
  r.fill(1); g.fill(1); b.fill(1); k.fill(1); h.fill(0);
  const rnd = seeded(77 + band);
  const grey = (o: number, v: number): void => { r[o] = g[o] = b[o] = v; };
  switch (band) {
    case Band.Paint: {
      // smooth paint that has been handled and splashed: smears, dried salt, a few hair scratches
      const a = field(14, 9, 1), c = field(60, 34, 2), f = field(420, 200, 3);
      yield;
      for (let o = 0; o < N; o++) {
        const smear = smooth(0.45, 0.8, a[o] * 0.6 + c[o] * 0.4);
        k[o] = 0.8 + 0.75 * smear + 0.12 * f[o];
        grey(o, 0.97 - 0.05 * f[o]);
        h[o] = 0.1 * c[o] + 0.05 * f[o];
      }
      yield;
      for (let i = 0; i < 90; i++) {
        const y0 = rnd() * TURN, x0 = rnd() * SHEET, l = 8 + rnd() * 45, sl = (rnd() - 0.5) * 1.6;
        for (let j = 0; j < l; j++) { const o = ((Math.floor(y0 + sl * j) % TURN + TURN) % TURN) * SHEET + (Math.floor(x0 + j) % SHEET); h[o] -= 0.3; k[o] = 1.4; }
      }
      break;
    }
    case Band.Cork: {
      // cork: golden and mottled, in rings glued face to face, with pits and filler, darker where hands have been
      const m = field(48, 13, 1), n = field(170, 46, 2), f = field(900, 200, 3), d = field(9, 5, 4);
      yield;
      const RINGS = 32, tone = new Float32Array(RINGS);
      for (let i = 0; i < RINGS; i++) tone[i] = 0.9 + 0.2 * hash(i, 5, 9);
      for (let o = 0; o < N; o++) {
        const x = o % SHEET, w = (x / SHEET) * RINGS, i = Math.floor(w), e = Math.min(w - i, i + 1 - w) * (SHEET / RINGS);
        const joint = e < 1.6 ? 0.72 : 1, dirt = smooth(0.5, 0.78, d[o] * 0.7 + m[o] * 0.3);
        const v = (0.5 + 0.42 * n[o] + 0.3 * f[o] * n[o]) * tone[i] * joint * (1 - 0.42 * dirt);
        r[o] = v * (1.06 - 0.03 * m[o]); g[o] = v * (0.98 - 0.12 * m[o] - 0.1 * dirt); b[o] = v * (0.88 - 0.3 * m[o] - 0.16 * dirt);
        h[o] = 1.1 * n[o] + 0.9 * f[o] - (e < 1.6 ? 1.2 : 0);
        k[o] = 1 - 0.3 * dirt + 0.1 * f[o];
      }
      yield;
      spots(2600, () => { const q = (1 + rnd() ** 3 * 6) * (rnd() < 0.05 ? 2 : 1); return rnd() < 0.5 ? [q * 2.6, q * 0.45] : [q * 0.9, q * (0.5 + 0.7 * rnd())]; }, rnd, (o, q, id) => {
        const t = clamp(q * 2.6 - 1.1 * f[o], 0, 1) * (0.25 + 0.6 * id);
        r[o] *= 1 - t * 0.85; g[o] *= 1 - t * 0.95; b[o] *= 1 - t;
        h[o] -= 2.6 * t;
      });
      break;
    }
    case Band.Foam: {
      // closed-cell foam: a fine even grain, rubbed smooth and paler where a palm goes, with nicks
      const a = field(1000, 224, 1), a2 = field(520, 112, 2), c = field(11, 6, 3), d = field(46, 18, 4);
      yield;
      for (let o = 0; o < N; o++) {
        const worn = smooth(0.42, 0.78, c[o] * 0.68 + d[o] * 0.32);
        const cell = a[o] * 0.6 + a2[o] * 0.4;
        grey(o, 0.55 + 0.34 * cell + 0.42 * worn);
        r[o] *= 1 + 0.05 * worn;
        h[o] = (1.1 * a[o] + 0.35 * a2[o]) * (1 - 0.6 * worn) + 0.5 * d[o];
        k[o] = 1.08 - 0.5 * worn;
      }
      yield;
      spots(70, () => { const q = 2 + rnd() * 5; return [q * (1 + rnd() * 2), q * 0.6]; }, rnd, (o, q, id) => { h[o] -= 3 * q * id; const t = 1 - 0.45 * q; r[o] *= t; g[o] *= t; b[o] *= t; });
      break;
    }
    case Band.Cane: {
      // fibres along the cane, the darker mottling of a cane hardened over a flame, varnish worn through in patches
      const f = field(24, 210, 1), f2 = field(60, 90, 2), m = field(40, 8, 3), m2 = field(150, 22, 4), w = field(26, 5, 5);
      yield;
      for (let o = 0; o < N; o++) {
        const scorch = smooth(0.5, 0.74, m[o] * 0.6 + m2[o] * 0.4), bare = smooth(0.62, 0.8, w[o] * 0.75 + m2[o] * 0.25);
        const v = (0.8 + 0.14 * f[o] + 0.1 * f2[o]) * (1 - 0.5 * scorch) * (1 + 0.12 * bare);
        r[o] = v; g[o] = v * (1 - 0.08 * scorch); b[o] = v * (1 - 0.2 * scorch + 0.12 * bare);
        h[o] = 0.8 * f[o] + 0.4 * f2[o];
        k[o] = 0.85 + 0.9 * bare;
      }
      break;
    }
    case Band.Line: {
      // line laid on a spool in close turns, never quite even: some turns stand proud, some cross over the rest
      const wob = field(5, 6, 1), grp = field(46, 3, 2), fine = field(230, 4, 3), lay = field(16, 5, 4), glint = field(90, 40, 5);
      yield;
      const TURNS = 74, proud = new Float32Array(TURNS * 4);
      for (let i = 0; i < proud.length; i++) proud[i] = hash(i, 3, 21);
      for (let o = 0; o < N; o++) {
        const u = (o % SHEET) / SHEET, v = Math.floor(o / SHEET) / TURN;
        const p = u * TURNS + v + (wob[o] - 0.5) * 1.2, i = Math.floor(p), t = 2 * (p - i) - 1;
        // a second, looser lay at a slant, seen where it rides over the first
        const p2 = u * 40 - v * 3 + (lay[o] - 0.5) * 2.4, i2 = Math.floor(p2), t2 = 2 * (p2 - i2) - 1;
        const over = hash(((i2 % 40) + 40) % 40, 1, 33) > 0.8 && Math.abs(t2) < 0.55 ? 1 : 0;
        const round = Math.sqrt(Math.max(0, 1 - t * t)), up = proud[((i % TURNS) + TURNS) % TURNS];
        const body = over ? 1.1 * Math.sqrt(1 - t2 * t2) + 0.5 : round * 0.8 + up * 0.35;
        h[o] = 6 * body + 7 * grp[o] + 2 * fine[o];
        const shade = 0.42 + 0.4 * Math.min(1, body) + 0.16 * (grp[o] - 0.3) + 0.2 * (fine[o] - 0.4);
        grey(o, clamp(shade * 1.1, 0.12, 1));
        k[o] = 0.8 + 0.45 * glint[o] + (over ? -0.15 : 0);
      }
      break;
    }
    case Band.Rope: {
      // three twisted strands, each of fibres
      const f = field(700, 20, 1), d = field(20, 5, 2);
      yield;
      for (let o = 0; o < N; o++) {
        const u = (o % SHEET) / SHEET, v = Math.floor(o / SHEET) / TURN, st = Math.abs(fract(u * 96 + v * 3) - 0.5) * 2, q = Math.sqrt(1 - st * st);
        const t = (0.5 + 0.5 * q) * (0.76 + 0.3 * f[o]) * (0.75 + 0.4 * d[o]);
        r[o] = t; g[o] = t * 0.99; b[o] = t * (0.9 + 0.12 * d[o]);
        h[o] = 4 * q + 1.5 * f[o];
      }
      break;
    }
    case Band.Metal: {
      // turned metal: the tool's marks round the part (they run along v), smears of oil and water, small knocks
      const a = field(900, 2, 1), a2 = field(300, 1, 2), a3 = field(60, 1, 3), s1 = field(10, 9, 4), s2 = field(44, 30, 5), f = field(500, 200, 6);
      yield;
      for (let o = 0; o < N; o++) {
        const cut = a[o] * 0.5 + a2[o] * 0.35 + a3[o] * 0.15, smear = smooth(0.42, 0.75, s1[o] * 0.55 + s2[o] * 0.45);
        h[o] = 0.55 * cut;
        k[o] = 0.72 + 0.22 * cut + 0.55 * smear + 0.1 * f[o];
        grey(o, 0.86 + 0.14 * cut - 0.1 * smear);
      }
      yield;
      spots(120, () => { const q = 1 + rnd() * 2.4; return [q * 1.6, q]; }, rnd, (o, q, id) => { h[o] -= 1.4 * q * id; k[o] = 1.4; });
      break;
    }
    default: {
      // a rod's blank under its varnish: fine ridges round it from the tape it was rolled in, water dried in spots, dust
      const c = field(18, 7, 1), d = field(160, 34, 2), f = field(800, 200, 3), ridge = field(520, 1, 4);
      yield;
      for (let o = 0; o < N; o++) {
        const film = smooth(0.46, 0.74, c[o] * 0.6 + d[o] * 0.4);
        h[o] = 0.35 * ridge[o] + 0.25 * d[o];
        k[o] = 0.75 + 0.95 * film + 0.15 * f[o];
        grey(o, 0.72 + 0.16 * f[o] + 0.3 * film);
      }
      yield;
      spots(420, () => { const q = 1 + rnd() * 3.4; return [q * 1.4, q * 1.2]; }, rnd, (o, q, id) => { if (q < 0.45) { const t = 1 + 1.1 * id * smooth(0, 0.2, q); r[o] *= t; g[o] *= t; b[o] *= t; k[o] = 1.6; } });
    }
  }
}

let skin: { colour: THREE.DataTexture; relief: THREE.DataTexture } | null = null;
function rodSkin(): { colour: THREE.DataTexture; relief: THREE.DataTexture } {
  if (skin) return skin;
  let bumps!: Uint8Array;
  const colour = laterTexture(SHEET, SHEET, true, [220, 220, 220, 255], function* (d) {
    const N = SHEET * TURN, s: Sheet = { h: new Float32Array(N), r: new Float32Array(N), g: new Float32Array(N), b: new Float32Array(N), k: new Float32Array(N) };
    for (let band = 0 as Band; band < BANDS; band++) {
      yield* paintBand(band, s);
      yield;
      const { h, r, g, b, k } = s;
      for (let row = 0; row < ROWS; row++) {
        // (the rows past each edge are the ones from the other side: round the part it joins up)
        const y = (row - PAD + TURN) % TURN, o0 = y * SHEET, oa = ((y + TURN - 1) % TURN) * SHEET, ob = ((y + 1) % TURN) * SHEET;
        for (let x = 0; x < SHEET; x++) {
          const o = o0 + x, q = ((band * ROWS + row) * SHEET + x) * 4;
          d[q] = srgbByte(r[o]); d[q + 1] = srgbByte(g[o]); d[q + 2] = srgbByte(b[o]);
          const dx = (h[o0 + ((x + 1) & (SHEET - 1))] - h[o0 + ((x + SHEET - 1) & (SHEET - 1))]) * 0.25, dy = (h[ob + x] - h[oa + x]) * 0.25, l = 1 / Math.sqrt(dx * dx + dy * dy + 1);
          bumps[q] = 127.5 - 127.5 * dx * l; bumps[q + 1] = 127.5 - 127.5 * dy * l; bumps[q + 2] = Math.min(255, k[o] * 127.5);
        }
        if ((row & 63) === 63) yield;
      }
    }
  });
  const relief = laterTexture(SHEET, SHEET, false, [128, 128, 128, 255], function* () {});
  bumps = relief.image.data as Uint8Array;
  colour.anisotropy = relief.anisotropy = 8;
  return (skin = { colour, relief });
}

// ---------------------------------------------------------------------------
// Making parts
// ---------------------------------------------------------------------------

/** What a part is made of. */
interface Mat {
  c: C3;
  rough: number;
  metal: number;
  /** Varnish or a gloss coat over it, 0..1. */
  coat?: number;
  /** Turned or brushed: its shine runs out across the tool's marks. */
  turned?: number;
  band?: Band;
  /** How strongly the grain shows. */
  grain?: number;
}
const NAMES = ['position', 'normal', 'color', 'uv', 'rm', 'fx', 'rk', 'rc'];

/** Readies a part made elsewhere to be joined to the rest. `unit`: metres in one of its units. */
function finish(g: THREE.BufferGeometry, m: Mat, unit = 1): THREE.BufferGeometry {
  const p = g.getAttribute('position'), n = p.count, b = m.band ?? (m.metal > 0.5 ? Band.Metal : Band.Paint);
  if (!g.index) g.setIndex([...Array(n).keys()]);
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const put = (name: string, size: number, v: number[]): void => {
    const a = new Float32Array(n * size);
    for (let i = 0; i < n; i++) a.set(v, i * size);
    g.setAttribute(name, new THREE.BufferAttribute(a, size));
  };
  put('rm', 2, [m.rough, m.metal]);
  put('fx', 4, [m.coat ?? 0, m.turned ?? 0, 1, m.grain ?? 1]);
  put('color', 3, m.c);
  if (!g.getAttribute('rk')) put('rk', 1, [0]);
  if (!g.getAttribute('rc')) put('rc', 2, [0, 0]);
  // (laid on slantwise, so no face is quite edge on to it)
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) uv.set([((p.getX(i) + 0.31 * p.getZ(i)) * unit) / BAND_U[b], bandV(b, 0.5 + (p.getY(i) + 0.55 * p.getZ(i)) * unit * 5)], i * 2);
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  for (const name of Object.keys(g.attributes)) if (!NAMES.includes(name)) g.deleteAttribute(name);
  g.clearGroups();
  return g;
}

/** One ring of a turned profile: where along, how far out, and what it is made of. */
interface Row {
  x: number;
  r: number;
  m: Mat;
  /** Part of the blank: kept from thinning away. */
  keep?: boolean;
}
/** A profile in one material: [x, r] pairs, its corners rounded off by `soft`. */
function prof(pts: [number, number][], m: Mat, soft = 0): Row[] {
  const out: Row[] = [];
  pts.forEach(([x, r], i) => {
    const a = pts[i - 1], b = pts[i + 1];
    const la = a ? Math.hypot(a[0] - x, a[1] - r) : 0, lb = b ? Math.hypot(b[0] - x, b[1] - r) : 0;
    const d = Math.min(soft, la * 0.48, lb * 0.48);
    if (!a || !b || d < 1e-9) return void out.push({ x, r, m });
    const ua = [(a[0] - x) / la, (a[1] - r) / la], ub = [(b[0] - x) / lb, (b[1] - r) / lb];
    if (ua[0] * ub[0] + ua[1] * ub[1] < -0.985) return void out.push({ x, r, m });
    const n = d < 0.0009 * (la > 1 || lb > 1 ? 1000 : 1) ? 2 : 3;
    for (let j = 0; j <= n; j++) {
      const t = j / n, p = (1 - t) * (1 - t), q = t * t;
      out.push({ x: x + d * (p * ua[0] + q * ub[0]), r: r + d * (p * ua[1] + q * ub[1]), m });
    }
  });
  return out;
}
interface SpinOpts {
  nu?: number;
  /** Bumps out from the profile at (x, angle). */
  bump?: (x: number, a: number) => number;
  /** Lighter or darker at (x, angle). */
  tint?: (x: number, a: number) => number;
  /** The middle of the cross-section, off the x axis. */
  centre?: (x: number) => [number, number];
  /** Work the shading out from the shape (for bumpy parts). */
  smoothNormals?: boolean;
  unit?: number;
}
const CREASE = Math.cos((40 * Math.PI) / 180);
/**
 * A turned shape along x, from a profile of rows. Two rows at the same x make a step; where the profile turns sharply
 * the shading breaks, as a machined edge does. A row of radius 0 closes an end.
 */
function spin(rows: Row[], o: SpinOpts = {}): THREE.BufferGeometry {
  const nu = o.nu ?? 36, unit = o.unit ?? 1;
  const segN = (a: Row, b: Row): [number, number] => {
    const dx = b.x - a.x, dr = b.r - a.r, l = Math.hypot(dx, dr) || 1;
    return [-dr / l, dx / l];
  };
  interface Ring { row: Row; n: [number, number]; s: number }
  const rings: Ring[] = [];
  const same = (a: Row, b: Row): boolean => Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.r - b.r) < 1e-9;
  let s = 0;
  for (let i = 0; i < rows.length; i++) {
    if (i > 0) s += Math.hypot(rows[i].x - rows[i - 1].x, rows[i].r - rows[i - 1].r) * unit;
    const L = i > 0 && !same(rows[i - 1], rows[i]) ? segN(rows[i - 1], rows[i]) : null;
    const R = i < rows.length - 1 && !same(rows[i], rows[i + 1]) ? segN(rows[i], rows[i + 1]) : null;
    if (L && R && L[0] * R[0] + L[1] * R[1] < CREASE) rings.push({ row: rows[i], n: L, s }, { row: rows[i], n: R, s });
    else {
      const a = L ?? R ?? [1, 0], b = R ?? L ?? [1, 0], l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
      rings.push({ row: rows[i], n: [(a[0] + b[0]) / l, (a[1] + b[1]) / l], s });
    }
  }
  const nv = rings.length * (nu + 1);
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), UV = new Float32Array(nv * 2);
  const RM = new Float32Array(nv * 2), FX = new Float32Array(nv * 4), RK = new Float32Array(nv), RC = new Float32Array(nv * 2);
  rings.forEach((g, j) => {
    const { row } = g, { m } = row;
    const [cy, cz] = o.centre ? o.centre(row.x) : [0, 0];
    const b = m.band ?? (m.metal > 0.5 ? Band.Metal : Band.Paint);
    for (let i = 0; i <= nu; i++) {
      const a = (TAU * i) / nu, k = j * (nu + 1) + i;
      const r = row.r > 0 ? row.r + (o.bump ? o.bump(row.x, a) : 0) : 0;
      P.set([row.x, cy + r * Math.cos(a), cz + r * Math.sin(a)], k * 3);
      N.set([g.n[0], g.n[1] * Math.cos(a), g.n[1] * Math.sin(a)], k * 3);
      C.set(mulC(m.c, o.tint ? o.tint(row.x, a) : 1), k * 3);
      UV.set([g.s / BAND_U[b] + b * 0.37, bandV(b, i / nu)], k * 2);
      RM.set([m.rough, m.metal], k * 2);
      FX.set([m.coat ?? 0, m.turned ?? 0, 1, m.grain ?? 1], k * 4);
      RK[k] = row.keep ? 1 : 0;
      RC.set([cy, cz], k * 2);
    }
  });
  const idx: number[] = [];
  for (let j = 0; j < rings.length - 1; j++) {
    if (same(rings[j].row, rings[j + 1].row)) continue;
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      if (rings[j].row.r > 0) idx.push(a, b, c);
      if (rings[j + 1].row.r > 0) idx.push(b, d, c);
          }
  }
  const g = new THREE.BufferGeometry();
  const set = (name: string, a: Float32Array, n: number): void => void g.setAttribute(name, new THREE.BufferAttribute(a, n));
  set('position', P, 3); set('normal', N, 3); set('color', C, 3); set('uv', UV, 2); set('rm', RM, 2); set('fx', FX, 4); set('rk', RK, 1); set('rc', RC, 2);
  g.setIndex(idx);
  if (o.smoothNormals) {
    g.computeVertexNormals();
    // (the seam down the back joins up)
    const n = g.getAttribute('normal');
    for (let j = 0; j < rings.length; j++) {
      const a = j * (nu + 1), b = a + nu, v = new THREE.Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
      n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z);
    }
  }
  return g;
}
/** The same, turned about the z axis and moved to `at`. */
function spinZ(rows: Row[], at: V3, o: SpinOpts = {}): THREE.BufferGeometry {
  return spin(rows, o).rotateY(-Math.PI / 2).translate(at[0], at[1], at[2]);
}
/** The same, turned about any direction. */
function spinTo(rows: Row[], at: V3, dir: V3, o: SpinOpts = {}): THREE.BufferGeometry {
  return spin(rows, o).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(...dir).normalize())).translate(...at);
}

/** A rod between two points, round or flattened (`flat` < 1 squashes it across `across`). */
function bar(a: V3, b: V3, r: number, m: Mat, o: { flat?: number; across?: V3; nu?: number; caps?: boolean; unit?: number; r1?: number } = {}): THREE.BufferGeometry {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(...d);
  const g = tube({
    path: (t) => [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t],
    radius: (t, ang) => mix(r, o.r1 ?? r, t) / Math.hypot(Math.cos(ang), Math.sin(ang) / (o.flat ?? 1)),
    nu: o.nu ?? 10,
    ts: [0, 1],
    caps: o.caps === false ? [0, 0] : [2, 2],
    capLen: Math.min(0.6, (len / r) * 0.2),
    ref: o.across ?? (Math.abs(d[1]) > 0.9 * len ? [1, 0, 0] : [0, 1, 0]),
  });
  return finish(g, m, o.unit);
}
/** A bent wire of round section. */
function wire(path: (t: number) => V3, r: (t: number) => number, n: number, nu: number, m: Mat, ref: V3, unit = 1): THREE.BufferGeometry {
  return finish(tube({ path, radius: (t) => r(t), nu, ts: Array.from({ length: n + 1 }, (_, i) => i / n), caps: [2, 2], ref }), m, unit);
}
/** A ring (a torus) in the plane at right angles to `axis`. */
function ring(at: V3, R: number, r: number, axis: 'x' | 'z', m: Mat, segs = 28, tubeSegs = 8, unit = 1): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(R, r, tubeSegs, segs);
  if (axis === 'x') g.rotateY(Math.PI / 2);
  return finish(g.translate(...at), m, unit);
}

// ---- cast shapes: skinned from the distance to their surface ----

type Dist = (x: number, y: number, z: number) => number;
/** Two shapes run softly into one another, over about `k`. */
const blend = (a: number, b: number, k: number): number => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * 0.25; };
/** Distance to a rod from a to b whose radius goes from ra to rb. */
function limb(x: number, y: number, z: number, a: V3, b: V3, ra: number, rb: number): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - mix(ra, rb, t);
}
/** Skins a shape given by its distance, on a net of cells `h` wide between two corners; shaded from the formula itself. */
function carve(f: Dist, lo: V3, hi: V3, h: number, m: Mat, unit: number, tint?: (x: number, y: number, z: number) => number): THREE.BufferGeometry {
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1;
  const v = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1);
  const at = (i: number, j: number, k: number): number => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const d = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
      v[at(i, j, k)] = d;
      // (far from the surface the next few need no working out)
      const skip = Math.min(nx - 1 - i, Math.floor(Math.abs(d) / h * 0.7) - 2);
      for (let s = 0; s < skip; s++) v[at(++i, j, k)] = d;
    }
  }
  const pos: number[] = [], nor: number[] = [], e = h * 0.12;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let n = 0, sx = 0, sy = 0, sz = 0;
    const edge = (a: number, b: number, x: number, y: number, z: number, ax: number): void => {
      if (a < 0 === b < 0) return;
      const t = a / (a - b);
      sx += x + (ax === 0 ? t : 0); sy += y + (ax === 1 ? t : 0); sz += z + (ax === 2 ? t : 0); n++;
    };
    const o = at(i, j, k), Y = nx, Z = nx * ny;
    const c0 = v[o], c1 = v[o + 1], c2 = v[o + Y], c3 = v[o + Y + 1], c4 = v[o + Z], c5 = v[o + Z + 1], c6 = v[o + Z + Y], c7 = v[o + Z + Y + 1];
    const neg = +(c0 < 0) + +(c1 < 0) + +(c2 < 0) + +(c3 < 0) + +(c4 < 0) + +(c5 < 0) + +(c6 < 0) + +(c7 < 0);
    if (neg === 0 || neg === 8) continue;
    edge(c0, c1, 0, 0, 0, 0); edge(c2, c3, 0, 1, 0, 0); edge(c4, c5, 0, 0, 1, 0); edge(c6, c7, 0, 1, 1, 0);
    edge(c0, c2, 0, 0, 0, 1); edge(c1, c3, 1, 0, 0, 1); edge(c4, c6, 0, 0, 1, 1); edge(c5, c7, 1, 0, 1, 1);
    edge(c0, c4, 0, 0, 0, 2); edge(c1, c5, 1, 0, 0, 2); edge(c2, c6, 0, 1, 0, 2); edge(c3, c7, 1, 1, 0, 2);
    let x = lo[0] + (i + sx / n) * h, y = lo[1] + (j + sy / n) * h, z = lo[2] + (k + sz / n) * h, gx = 0, gy = 0, gz = 1;
    for (let r = 0; r < 3; r++) {
      gx = f(x + e, y, z) - f(x - e, y, z); gy = f(x, y + e, z) - f(x, y - e, z); gz = f(x, y, z + e) - f(x, y, z - e);
      const l = Math.hypot(gx, gy, gz) || 1;
      gx /= l; gy /= l; gz /= l;
      if (r === 2) break;
      const d = clamp(f(x, y, z), -h * 0.6, h * 0.6);
      x -= gx * d; y -= gy * d; z -= gz * d;
    }
    id[o] = pos.length / 3;
    pos.push(x, y, z);
    nor.push(gx, gy, gz);
  }
  const idx: number[] = [], Y = nx, Z = nx * ny;
  const quad = (a: number, b: number, c: number, d: number, flip: boolean): void => {
    const A = id[a], B = id[b], C = id[c], D = id[d];
    if (A < 0 || B < 0 || C < 0 || D < 0) return;
    if (flip) idx.push(A, C, B, A, D, C);
    else idx.push(A, B, C, A, C, D);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const o = at(i, j, k), s = v[o] < 0;
    if (s !== v[o + 1] < 0) quad(o - Y - Z, o - Z, o, o - Y, !s);
    if (s !== v[o + Y] < 0) quad(o - 1 - Z, o - 1, o, o - Z, !s);
    if (s !== v[o + Z] < 0) quad(o - 1 - Y, o - Y, o, o - 1, !s);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  finish(g, m, unit);
  if (tint) {
    const c = g.getAttribute('color');
    for (let i = 0; i < c.count; i++) { const t = tint(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); c.setXYZ(i, m.c[0] * t, m.c[1] * t, m.c[2] * t); }
  }
  return g;
}

/**
 * How much of the sky each corner of `parts` sees past `blocks` (and itself): the dark in the corners, which mirrored
 * light alone never has. Worked out on a net of cells `h` wide.
 */
function bakeShade(parts: THREE.BufferGeometry[], blocks: THREE.BufferGeometry[], h: number): void {
  const box = new THREE.Box3();
  for (const g of blocks) { g.computeBoundingBox(); box.union(g.boundingBox!); }
  const lo = box.min.clone().addScalar(-h * 2), size = box.getSize(new THREE.Vector3());
  const nx = Math.ceil(size.x / h) + 4, ny = Math.ceil(size.y / h) + 4, nz = Math.ceil(size.z / h) + 4, full = new Uint8Array(nx * ny * nz);
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  for (const g of blocks) {
    const p = g.getAttribute('position'), ix = g.index!;
    for (let t = 0; t < ix.count; t += 3) {
      A.fromBufferAttribute(p, ix.getX(t)).sub(lo); B.fromBufferAttribute(p, ix.getX(t + 1)).sub(lo); C.fromBufferAttribute(p, ix.getX(t + 2)).sub(lo);
      const n = Math.max(1, Math.ceil(Math.max(A.distanceTo(B), B.distanceTo(C), C.distanceTo(A)) / (h * 0.8)));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
        const a = i / n, b = j / n, c = 1 - a - b;
        full[(Math.floor((A.z * a + B.z * b + C.z * c) / h) * ny + Math.floor((A.y * a + B.y * b + C.y * c) / h)) * nx + Math.floor((A.x * a + B.x * b + C.x * c) / h)] = 1;
      }
    }
  }
  const D: V3[] = [];
  for (let i = 0; i < 40; i++) { const y = 1 - (2 * i + 1) / 40, a = i * 2.39996, r = Math.sqrt(1 - y * y); D.push([r * Math.cos(a), y, r * Math.sin(a)]); }
  const FAR = 13;
  for (const g of parts) {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), fx = g.getAttribute('fx');
    for (let i = 0; i < p.count; i++) {
      const Nx = n.getX(i), Ny = n.getY(i), Nz = n.getZ(i);
      const x = (p.getX(i) - lo.x) / h + Nx * 1.5, y = (p.getY(i) - lo.y) / h + Ny * 1.5, z = (p.getZ(i) - lo.z) / h + Nz * 1.5;
      let sum = 0, hid = 0;
      for (const [dx, dy, dz] of D) {
        const w = dx * Nx + dy * Ny + dz * Nz;
        if (w < 0.08) continue;
        sum += w;
        for (let s = 0.6; s < FAR; s += 1) {
          const cx = Math.floor(x + dx * s), cy = Math.floor(y + dy * s), cz = Math.floor(z + dz * s);
          if (cx < 0 || cy < 0 || cz < 0 || cx >= nx || cy >= ny || cz >= nz) break;
          if (full[(cz * ny + cy) * nx + cx]) { hid += w * (1 - 0.5 * (s / FAR)); break; }
        }
      }
      fx.setZ(i, fx.getZ(i) * clamp(1.08 - 1.18 * (hid / (sum || 1)), 0.04, 1));
    }
  }
}

class Parts {
  readonly list: THREE.BufferGeometry[] = [];
  add(...g: THREE.BufferGeometry[]): void { this.list.push(...g); }
  join(): THREE.BufferGeometry {
    const g = mergeGeometries(this.list);
    if (!g) throw new Error('rod: could not join the parts');
    return g;
  }
}

// ---------------------------------------------------------------------------
// The materials
// ---------------------------------------------------------------------------

const GOLD: Mat = { c: [0.82, 0.43, 0.1], rough: 0.22, metal: 1, turned: 0.45, coat: 0.15 };
const SILVER: Mat = { c: [0.63, 0.65, 0.68], rough: 0.2, metal: 1, turned: 0.45 };
const STEEL: Mat = { c: [0.5, 0.52, 0.56], rough: 0.3, metal: 1, turned: 0.6 };
/** Blackened, polished metal: a reel's arms and crank. */
const DARK: Mat = { c: [0.075, 0.084, 0.104], rough: 0.3, metal: 1, coat: 0.4, band: Band.Paint, grain: 0.7 };
/** The same, off the lathe. */
const TURNED: Mat = { c: [0.047, 0.053, 0.068], rough: 0.24, metal: 1, turned: 0.6, coat: 0.25, grain: 0.6 };
/** A casting, blackened and lacquered. */
const BLACK: Mat = { c: [0.038, 0.042, 0.052], rough: 0.36, metal: 0.9, coat: 0.6, band: Band.Paint, grain: 0.8 };
const RUBBER: Mat = { c: [0.017, 0.017, 0.018], rough: 0.55, metal: 0, band: Band.Foam, grain: 0.35 };
const SOOT: Mat = { c: [0.004, 0.004, 0.004], rough: 0.9, metal: 0 };
const CORK: Mat = { c: [0.58, 0.3, 0.115], rough: 0.7, metal: 0, band: Band.Cork };
const FOAM: Mat = { c: [0.054, 0.052, 0.05], rough: 0.62, metal: 0, band: Band.Foam, grain: 0.65 };
const BRAID: Mat = { c: [0.15, 0.162, 0.18], rough: 0.34, metal: 0.7, turned: 0.62, band: Band.Line, grain: 0.8 };
const STRAND: Mat = { c: [0.86, 0.88, 0.9], rough: 0.4, metal: 0, coat: 0.5, grain: 0 };
const dye = (m: Mat, c: C3): Mat => ({ ...m, c });

// ---------------------------------------------------------------------------
// The blank and its guides
// ---------------------------------------------------------------------------

interface BlankLook {
  /** Where the blank leaves the foregrip, and its radius there and at the tip. */
  x0: number;
  r0: number;
  r1: number;
  len: number;
  m: Mat;
  /** Thread over each guide's feet, and the thin band at each end of a wrap. */
  wrap: Mat;
  trim: Mat;
}
const blankR = (b: BlankLook, x: number): number => mix(b.r0, b.r1, Math.pow(clamp((x - b.x0) / (b.len - b.x0), 0, 1), 0.85));

/** The blank from the foregrip to the tip, with a thread wrap over each [from, to], under a swell of clear varnish. */
function blank(b: BlankLook, wraps: [number, number][], tipX: number, nu: number): THREE.BufferGeometry {
  const rows: Row[] = [];
  const plain = (x: number): Row => ({ x, r: blankR(b, x), m: b.m, keep: true });
  const xs = new Set<number>();
  for (let x = b.x0; x < tipX; x += 0.04) xs.add(x);
  xs.add(tipX);
  const ws = wraps.map(([a, c]): [number, number] => [a, Math.min(c, tipX - 0.003)]).sort((p, q) => p[0] - q[0]);
  const sorted = [...xs].sort((p, q) => p - q).filter((x) => !ws.some((w) => x > w[0] - 0.002 && x < w[1] + 0.002));
  let wi = 0;
  for (const x of [...sorted, Infinity]) {
    while (wi < ws.length && ws[wi][1] < x) {
      const [w0, w1] = ws[wi++], t = 0.0011, len = w1 - w0;
      const lift = (x: number): number => 0.00025 + (0.0004 + 0.05 * b.r0) * Math.pow(Math.max(0, Math.sin((Math.PI * (x - w0)) / len)), 0.45);
      const on = (x: number, m: Mat): Row => ({ x, r: blankR(b, x) + lift(x), m, keep: true });
      rows.push(plain(w0 - 0.0002), on(w0, b.trim), on(w0 + t, b.trim), on(w0 + t, b.wrap));
      for (let i = 1; i < 6; i++) rows.push(on(mix(w0 + t, w1 - t, 0.5 - 0.5 * Math.cos((Math.PI * i) / 6)), b.wrap));
      rows.push(on(w1 - t, b.wrap), on(w1 - t, b.trim), on(w1, b.trim), plain(w1 + 0.0002));
    }
    if (x < Infinity) rows.push(plain(x));
  }
  rows.push({ x: tipX, r: 0, m: b.m, keep: true }); // (closed inside the tip-top)
  return spin(rows, { nu });
}

interface GuideLook {
  frame: Mat;
  lining: Mat;
  /** 1 = on top, -1 = underneath. */
  side: number;
  /** Two feet (a heavy guide) or one. */
  double: boolean;
  /** How stout the frame is (1 = a light rod's). */
  stout?: number;
}
/** A ring guide: the lined ring on its bent wire frame, standing `h` off the blank's middle. Returns the stretch its feet cover. */
function ringGuide(P: Parts, b: BlankLook, x: number, r: number, h: number, g: GuideLook): [number, number] {
  const s = g.side, rb = blankR(b, x), k = Math.sqrt(g.stout ?? 1), tw = (0.0006 + r * 0.1) * k, big = r > 0.007;
  P.add(ring([x, s * h, 0], r + tw * 0.9, tw * 0.75, 'x', g.frame, big ? 34 : 18, 6), ring([x, s * h, 0], r + tw * 0.28, tw * 0.62, 'x', g.lining, big ? 34 : 18, 6));
  const reach = (h - rb) * 0.6 + 0.004, legR = (0.00055 + h * 0.008) * k;
  // two wires from the foot, spreading to hold the ring by its sides
  const legs = (dx: number, spread: number): void => {
    for (const z of [-1, 1]) {
      const end: V3 = [x + dx * 0.04, s * (h - r * (1 - spread)), z * (r + tw) * Math.sqrt(1 - (1 - spread) ** 2)];
      const foot: V3 = [x + dx, s * (rb + legR), z * legR * 0.8];
      P.add(wire((t) => {
        const q = t * t * (3 - 2 * t);
        return [mix(foot[0], end[0], t), mix(foot[1], end[1], 0.35 * q + 0.65 * t), mix(foot[2], end[2], 0.7 * q + 0.3 * t)];
      }, () => legR, big ? 6 : 3, big ? 6 : 4, g.frame, [0.3, 0, 1]));
    }
    P.add(bar([x + dx * 0.96, s * (rb + 0.0004), 0], [x + dx * 0.96 + Math.sign(dx) * 0.013, s * (rb + 0.0003), 0], 0.0013 * k, g.frame, { flat: 0.4, nu: 6 }));
  };
  legs(-reach, 0.95);
  if (g.double) legs(reach * 0.8, 0.25);
  return [x - reach - 0.015, g.double ? x + reach * 0.8 + 0.015 : x - reach + 0.002];
}

interface RollerLook {
  frame: Mat;
  roller: Mat;
  /** Size, times a 50 lb class roller. */
  k: number;
}
/** A roller guide on top of the blank: two side plates, the roller between them, a foot along the blank. Returns the stretch its foot covers. */
function rollerGuide(P: Parts, b: BlankLook, x: number, h: number, o: RollerLook, tip = false): [number, number] {
  const k = o.k, rb = blankR(b, x), rr = 0.0052 * k, rw = 0.011 * k, pt = 0.0012 * k, bw = (tip ? 0.01 : 0.012) * k;
  const shape = new THREE.Shape(), top = rr * 1.15, fwd = tip ? 1.4 : 1;
  shape.moveTo(-bw, 0);
  shape.lineTo(bw * fwd, 0);
  shape.quadraticCurveTo(bw * 0.2 * fwd, h * 0.35, top, h);
  shape.absarc(0, h, top, 0, Math.PI, false);
  shape.quadraticCurveTo(-bw * 0.2, h * 0.35, -bw, 0);
  if (h > rr * 3.2) shape.holes.push(new THREE.Path().absellipse(0, h * 0.36, bw * 0.28, Math.min(h * 0.2, h - rr * 2.6 - h * 0.36), 0, TAU, true));
  for (const zs of [-1, 1]) {
    const g = new THREE.ExtrudeGeometry(shape, { depth: pt, bevelEnabled: true, bevelSize: pt * 0.3, bevelThickness: pt * 0.3, bevelSegments: 2, curveSegments: 8 });
    g.translate(0, 0, -pt / 2).translate(x, rb * 0.5, zs * (rw / 2 + pt / 2 + 0.0006));
    P.add(finish(g, o.frame));
  }
  // the roller (grooved for the line) and its axle's screw heads
  const at: V3 = [x, rb * 0.5 + h, 0];
  P.add(spinZ([...prof([[-rw / 2, 0], [-rw / 2, rr], [-rw / 4, rr * 0.9], [0, rr * 0.72], [rw / 4, rr * 0.9], [rw / 2, rr], [rw / 2, 0]], o.roller, 0.0004)], at, { nu: 20 }));
  const az = rw / 2 + pt + 0.0014;
  P.add(spinZ(prof([[-az, 0], [-az, rr * 0.5], [az, rr * 0.5], [az, 0]], o.roller, 0.0005), at, { nu: 14 }));
  const f0 = x - bw * 1.4, f1 = x + bw * (tip ? 0.6 : 1.4);
  if (tip) P.add(spin(prof([[f0 - 0.02, 0], [f0 - 0.02, rb + 0.0012], [x + bw * 0.5, rb + 0.0016], [x + bw * 0.5, 0]], o.frame, 0.0006), { nu: 18 }));
  else P.add(bar([f0, rb + 0.0006, 0], [f1, rb + 0.0006, 0], 0.0022 * k, o.frame, { flat: 0.35, nu: 8 }));
  return [f0 - 0.004, f1 + 0.004];
}

/** The line itself, from guide to guide out to the tip: [x, how far off the blank's middle]. Bends with the rod; never thinner than a dot. */
function runLine(P: Parts, pts: [number, number][]): void {
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], n = Math.max(2, Math.ceil((x1 - x0) / 0.07));
    const at = (x: number): [number, number] => [mix(y0, y1, (x - x0) / (x1 - x0)), 0];
    P.add(spin(Array.from({ length: n + 1 }, (_, j) => ({ x: mix(x0, x1, j / n), r: 0.00022, m: STRAND, keep: true })), { nu: 4, centre: at }));
  }
}

/** Drops of water standing on a round part between x0 and x1. */
function drops(P: Parts, n: number, x0: number, x1: number, rAt: (x: number) => number, seed: number, c: C3 = [0.02, 0.022, 0.025], size = 1): void {
  const rnd = seeded(seed), m: Mat = { c, rough: 0.05, metal: 0, coat: 1, grain: 0 };
  for (let i = 0; i < n; i++) {
    const x = mix(x0, x1, rnd()), a = rnd() * TAU, r = (0.0005 + 0.0014 * rnd() ** 2.2) * size, long = 1 + rnd() * 0.7;
    const g = new THREE.SphereGeometry(r, 7, 3, 0, TAU, 0, Math.PI / 2).scale(long, 0.55, 1).translate(0, -r * 0.06, 0);
    P.add(finish(g, m).translate(0, rAt(x), 0).rotateX(a).translate(x, 0, 0));
  }
}

// ---------------------------------------------------------------------------
// The reels: what stands still, and what turns
// ---------------------------------------------------------------------------

/** A reel's moving parts, each about its own axle, in rod space. */
interface Reel {
  /** The crank and its knob, about the axle through `hub` (along z). */
  crank: THREE.BufferGeometry;
  hub: V3;
  /** The knob's middle, from the hub, at rest. */
  knob: V3;
  /** A spinning reel: the rotor with its arms, bail and roller, about the axle through `axle` (along x). */
  rotor: THREE.BufferGeometry | null;
  /** The spool: on a spinning reel it goes in and out along the axle; on a big-game reel it turns about z. */
  spool: THREE.BufferGeometry;
  axle: V3;
  /** Turns of the rotor or the spool for one of the handle. */
  gear: number;
  /** How far the spool goes in and out. */
  stroke: number;
  /** Where the line leaves the reel (from `axle`, at rest); on a spinning reel it goes round with the rotor. */
  leaves: V3;
}

interface SpinReelLook {
  k: number;
  body: Mat;
  arms: Mat;
  spool: Mat;
  lip: Mat;
  trim: Mat;
  plate: Mat;
  line: Mat;
  knob: Mat;
}

// Drawn in millimetres, at the size of a real 4000 reel: the rotor's axle along x with the rotor's back at 0, the rod
// above at +y, the handle at -z.
const HUB: V3 = [-24, -4, 0], FOOT_X = -8, FOOT_Y = 63, ARM = 56, OUT = -18, KNOB_Z = -72 + OUT;

function reelBody(x: number, y: number, z: number): number {
  const hx = x - HUB[0], hy = y - HUB[1], ax = Math.hypot(hx, hy) - 19, az = Math.abs(z) - 12.5;
  const gear = Math.min(Math.max(ax + 3.2, az + 3.2), 0) + Math.hypot(Math.max(ax + 3.2, 0), Math.max(az + 3.2, 0)) - 3.2;
  const neck = Math.max(Math.hypot(y, z) - 17.5 + 0.12 * Math.max(0, -x - 6), x + 2.2, -30 - x);
  const tail = limb(x, y, z * 1.25, [-26, -5, 0], [-46, 1, 0], 16.5, 8.5);
  let d = blend(gear, neck, 7);
  d = blend(d, tail, 9);
  const w = 1.45;
  const stem = Math.min(limb(x, y, z * w, [-31, 10, 0], [-28.5, 33, 0], 10.5, 7.2), limb(x, y, z * w, [-28.5, 33, 0], [-15, 55, 0], 7.2, 6.4), limb(x, y, z * w, [-15, 55, 0], [-9, 62, 0], 6.4, 7.6));
  d = blend(d, stem / 1.2, 17);
  const fx = Math.abs(x - FOOT_X) / 31, foot = Math.max(Math.abs(y - FOOT_Y) - 2.6 * (1 - 0.6 * fx * fx), Math.hypot(Math.max(0, Math.abs(x - FOOT_X) - 26), z * 1.0) - 6.2);
  return blend(d, foot, 5);
}

function rotorArms(x: number, y: number, z: number): number {
  const q = Math.abs(z), ay = Math.abs(y);
  // out along the base, round the corner and up: how far off that line, and how wide and thick it is there
  let off: number, w: number, th: number;
  if (x < 16 && q > 28) { off = Math.hypot(q - 28, x - 16) - 12; const a = Math.atan2(16 - x, q - 28); w = mix(10.6, 12.8, a / 1.571); th = 5; }
  else if (q <= 28 && x < 30) { off = 4 - x; w = mix(17, 12.8, q / 28); th = 5; }
  else { off = q - 40 - (x - 16) * 0.045; w = mix(10.6, 7, clamp((x - 16) / 28, 0, 1)); th = mix(5, 3.6, clamp((x - 16) / 28, 0, 1)); }
  const rd = 3.1, a = Math.abs(off) - th + rd, b = ay - w + rd;
  let d = Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0)) - rd;
  d = Math.max(d, x - 45);
  // a shallow channel down the outside, so its two edges stand up and catch the light
  const chan = Math.max(ay - w + 3.4, th - 0.9 - off);
  d = -blend(-d, chan, 3);
  // the round bosses the bail turns on
  const bx = Math.hypot(x - 45, y) - 7.4, bz = Math.abs(q - 41.4) - 3.2;
  d = blend(d, Math.min(Math.max(bx + 1.6, bz + 1.6), 0) + Math.hypot(Math.max(bx + 1.6, 0), Math.max(bz + 1.6, 0)) - 1.6, 3);
  // the dish they grow out of
  const cr = Math.hypot(y, z) - 23.5 + 0.35 * Math.max(0, 3 - x), cx = Math.abs(x - 4.2) - 4.6;
  return blend(d, Math.min(Math.max(cr + 2, cx + 2), 0) + Math.hypot(Math.max(cr + 2, 0), Math.max(cx + 2, 0)) - 2, 5);
}

function bailLevers(x: number, y: number, z: number): number {
  if (z < 0) {
    const zc = -47.2 + clamp((x - 50) / 18, 0, 1) * 4.2;
    const arm = Math.min(limb(x, y, zc + (z - zc) * 1.75, [45, 0, zc], [57, 1.5, zc], 6.6, 5), limb(x, y, zc + (z - zc) * 1.6, [57, 1.5, zc], [67, 4, zc], 5, 4.6));
    return blend(arm / 1.5, Math.hypot(x - 68, (y - 3.5) * 1.05, z + 42) - 5.4, 4);
  }
  const zc = 47.2 - clamp((x - 50) / 14, 0, 1) * 3;
  const arm = limb(x, y, zc + (z - zc) * 1.75, [45, 0, zc], [60, 1.5, zc], 6.4, 3.6);
  return blend(arm / 1.5, Math.hypot(x - 62.5, y - 2.4, z - 43.6) - 4.7, 4);
}

function crankShape(x: number, y: number, z: number): number {
  // (its arm hangs toward -y at rest)
  const ball = Math.hypot(x, y * 0.94, z + 47) - 8.9;
  const P: V3[] = [[0, -3, -47], [0, -10, -52.5], [0, -21, -61], [0, -36, -68.5], [0, -ARM + 3, -73.4]], R = [7.6, 6.2, 4.7, 4, 4.6];
  let arm = 1e9;
  for (let i = 0; i < 4; i++) arm = Math.min(arm, limb(x * 0.86, y, z, P[i], P[i + 1], R[i], R[i + 1]));
  return blend(blend(ball, arm, 6), Math.hypot(x, y + ARM, (z + 56 - OUT) * 0.9) - 5.6, 5);
}

/** Hangs a spinning reel from the seat, its foot's top at `foot` (its middle, metres); adds what stands still to `P`. */
function spinningReel(P: Parts, foot: V3, o: SpinReelLook): Reel {
  const U = 0.001 * o.k, unit = { unit: U };
  const place = (g: THREE.BufferGeometry, at: V3): THREE.BufferGeometry => g.scale(U, U, U).translate(...at);
  const axle: V3 = [foot[0] - FOOT_X * U, foot[1] - (FOOT_Y + 1.6) * U, 0];
  const S = (g: Mat, k = 1): Mat => ({ ...g, grain: k });

  // --- what stands still: the body, its plate down the back, the bearing on each side, screws
  const still: THREE.BufferGeometry[] = [];
  still.push(carve(reelBody, [-60, -28, -17], [26, 67, 17], 2.1, o.body, U));
  const guard = (grow: number): Dist => (x, y, z) => Math.min(limb(x, y, z, [-54, -12, 0], [-47, 14, 0], 10 + grow, 9 + grow), limb(x, y, z, [-47, 14, 0], [-37, 34, 0], 9 + grow, 5 + grow), limb(x, y, z, [-37, 34, 0], [-23, 56, 0], 5 + grow, 2.6 + grow));
  const g0 = guard(0);
  still.push(carve((x, y, z) => Math.max(reelBody(x, y, z) - 0.95, g0(x, y, z)), [-60, -24, -17], [-16, 60, 17], 1.65, o.plate, U));
  still.push(spinZ([
    ...prof([[-10, 0], [-10, 9.2], [-22.5, 9.4]].reverse() as [number, number][], S(o.spool), 0.5).reverse(),
  ], HUB, { nu: 40, ...unit }));
  const stack: Row[] = [
    ...prof([[-23, 0], [-23, 9.3], [-20.4, 9.6]], S(SILVER), 0.6), ...prof([[-20.4, 9.6], [-20.4, 11.6], [-17.4, 11.9]], S(TURNED), 0.6),
    ...prof([[-17.4, 11.9], [-17.4, 13.5], [-15, 13.9]], S(o.trim === GOLD ? dye(SILVER, [0.5, 0.45, 0.38]) : SILVER), 0.6), ...prof([[-15, 13.9], [-15, 15], [-12.2, 15.6], [-10, 15.6]], S(TURNED), 0.6),
  ];
  still.push(spinZ(stack, HUB, { nu: 48, ...unit }));
  still.push(spinZ([...prof([[11, 14.4], [13.4, 14], [13.4, 10]], S(TURNED), 0.6), ...prof([[13.4, 9.4], [16.5, 9], [18, 6], [18.4, 0]], S(SILVER), 1.2)], HUB, { nu: 36, ...unit }));
  // the neck's ring, just behind the rotor
  still.push(spin([...prof([[-4, 17], [-4, 18.6], [-1.6, 18.6], [-1.6, 12]], S(o.trim), 0.4)], { nu: 48, ...unit }));
  for (const [x, y] of [[-13.5, 9.5], [-33, 12], [-16, -13]]) {
    let z = -20;
    while (z < 0 && reelBody(x, y, z) > 0) z += 0.1;
    still.push(spinZ([...prof([[0, 0], [0, 1.2]], SOOT), ...prof([[0, 1.2], [-0.45, 1.5], [-0.5, 2.5], [0.8, 3]], S(DARK), 0.3)], [x, y, z], { nu: 14, ...unit }));
  }

  // --- the rotor: the dish and arms, the drum inside the skirt, the bail with its roller
  const drum = spin([...prof([[8.6, 12], [8.6, 21], [10, 21.6], [27, 21.4], [27, 10]], S(o.spool), 0.8)], { nu: 56, ...unit });
  const arms = carve(rotorArms, [-3, -26, -47], [55, 26, 47], 1.7, o.arms, U);
  const levers = carve(bailLevers, [36, -9, -53], [75, 11, 53], 1.6, o.arms, U);
  const rotor = [drum, arms, levers];
  for (const s of [-1, 1]) rotor.push(spinZ(prof(s < 0 ? [[-1.6, 0], [-1.6, 2.6], [-0.9, 3.3], [1, 3.3]] : [[-1, 3.3], [0.9, 3.3], [1.6, 2.6], [1.6, 0]], S(SILVER), 0.4), [46, 0, s * 50.6], { nu: 20, ...unit }));
  const RO: V3 = [68.5, 0, -41.6];
  rotor.push(spinTo([...prof([[6, 0], [6, 4.4], [7.2, 4.4], [8.2, 3.1], [9.6, 2.9], [10.8, 3.3], [11.6, 4.4], [12.4, 4.6]], S(SILVER), 0.4), ...prof([[12.4, 4.6], [13.4, 4.7], [17, 3], [20.5, 1.5], [21.5, 0]], S(o.arms), 0.8)], RO, [0, 1, 0], { nu: 24, ...unit }));
  const a0 = Math.atan2(19, 41.6), a1 = Math.PI - 0.06;
  rotor.push(wire((t) => {
    const a = mix(a0, a1, t), R = mix(mix(45.7, 43.8, t), 48.5, Math.pow(Math.sin(Math.PI * t), 0.8));
    return [mix(68.5, 62.5, t * t) + 5 * Math.sin(Math.PI * t), R * Math.sin(a), -R * Math.cos(a)];
  }, (t) => mix(1.25, 0.8, smooth(0, 0.12, t)), 36, 8, { ...S(SILVER), turned: 0, rough: 0.14 }, [1, 0, 0], U));

  // --- the spool: skirt, its rings and slots, line, lip, drag knob
  const spoolRows: Row[] = [
    ...prof([[21, 22.5], [20, 23.4], [20, 28.6], [21.6, 28.8], [22.4, 27.8]], S(o.lip), 0.5),
    ...prof([[22.4, 27.8], [22.6, 27.2], [32.6, 27.2]], S(o.spool), 0.3),
    ...prof([[32.6, 27.2], [32.8, 27.7], [33.6, 27.7], [33.8, 27.3]], S(o.trim), 0.15),
    ...prof([[33.8, 27.3], [34.6, 27.2]], S(o.spool)),
    ...prof([[34.6, 27.2], [34.8, 28.2], [35.8, 28.4]], S(SILVER), 0.3),
    ...prof([[35.8, 28.4], [42.6, 28.2], [43.4, 27.2]], S(o.spool), 0.6),
    ...prof([[43.4, 27.2], [43.8, 26.2], [43.8, 24.4]], S(o.trim), 0.3),
  ];
  // the line on it: wound a little fuller in the middle, its surface never quite true
  const LN = 30;
  for (let i = 0; i <= LN; i++) {
    const t = i / LN, lay = (hash(i, 2, 7) - 0.5) * 0.24 + (hash(i >> 2, 3, 7) - 0.5) * 0.34;
    spoolRows.push({ x: mix(43.8, 64.4, t), r: mix(24.5, 23.1, t) + 0.35 * Math.sin(Math.PI * t) + (i === 0 || i === LN ? 0 : lay), m: { ...o.line, c: mulC(o.line.c, 0.6 + 0.8 * hash(i, 9, 7)) } });
  }
  spoolRows.push(
    ...prof([[64.4, 23.1], [64.6, 24.6], [66.2, 27.2], [67.4, 27.7], [68.4, 26.6], [68.9, 25.2]], S(o.lip), 0.35),
    ...prof([[68.9, 25.2], [69.4, 23.8], [69.4, 22.4]], S(SILVER), 0.5),
    ...prof([[69.4, 22.4], [68.4, 21.8], [68.2, 18.4]], S(o.spool), 0.4),
    ...prof([[68.2, 18.4], [70.4, 18.2], [71, 17.2]], S(o.trim), 0.3),
    ...prof([[71, 17.2], [73.4, 16.6], [76, 14], [77.4, 9], [77.8, 0]], S(o.spool), 1.4),
  );
  const drag = spin(spoolRows, { nu: 50, ...unit });
  const spool = [drag];
  // the grip across the drag knob
  spool.push(carve((x, y, z) => { const a = Math.abs(z) - 13.5 + 0.02 * y * y, b = Math.abs(y) - 3.4 + 0.25 * Math.max(0, x - 74), c = Math.hypot(x - 62, z * 0.55) - 19; const m = Math.max(a, b, c, 70 - x); return m; }, [72, -8, -18], [84, 8, 18], 1.5, S(o.arms), U));
  // slots round the skirt, each with a bright cut edge
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.35) * TAU) / 8, n = 14, pos: number[] = [27.6, 0, 0], idx: number[] = [], R = 27.27;
    const pt = (t: number, w: number, l: number, r: number): V3 => { const c = Math.cos(t), q = Math.sin(t), da = (w * q) / R; return [27.6 + l * c, r * Math.cos(a + da), r * Math.sin(a + da)]; };
    pos.splice(0, 3, 27.6, R * Math.cos(a), R * Math.sin(a));
    for (let j = 0; j <= n; j++) { pos.push(...pt((TAU * j) / n, 1.75, 4.4, R + 0.02)); if (j > 0) idx.push(0, j, j + 1); }
    const hole = new THREE.BufferGeometry();
    hole.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    hole.setIndex(idx);
    hole.computeVertexNormals();
    if (hole.getAttribute('normal').getY(0) * Math.cos(a) + hole.getAttribute('normal').getZ(0) * Math.sin(a) < 0) { hole.setIndex(idx.map((_, q) => idx[q % 3 === 1 ? q + 1 : q % 3 === 2 ? q - 1 : q])); hole.computeVertexNormals(); }
    spool.push(finish(hole, SOOT, U));
    spool.push(finish(tube({ path: (t) => pt(TAU * t, 1.8, 4.45, R), radius: () => 0.17, nu: 4, ts: Array.from({ length: n + 1 }, (_, j) => j / n), ref: [0, Math.cos(a), Math.sin(a)] }), S(o.trim), U));
  }

  // --- the crank (about the hub's axle)
  const crank = [
    spinZ([...prof([[-41, 6.6], [-41, 7], [-23.2, 7.8], [-23.2, 3]], S(o.spool), 0.4)], [0, 0, 0], { nu: 36, ...unit }),
    spinZ([...prof([[-43.4, 5], [-43.2, 7.3], [-42.2, 7.5], [-41.2, 7.3], [-41, 6]], S(SILVER), 0.3)], [0, 0, 0], { nu: 36, ...unit }),
    carve(crankShape, [-10, -ARM - 8, -82], [10, 11, -36], 1.45, o.arms, U),
    spinZ([...prof([[-62.6, 0], [-62.6, 3.6], [-60, 4.3], [-59, 4.3], [-58.6, 2]], S(SILVER), 0.4)], [0, -ARM, OUT], { nu: 22, ...unit }),
    spinZ([
      ...prof([[-85.4, 0], [-85.2, 6.4], [-84.6, 7.6]], S(TURNED), 0.5), ...prof([[-84.6, 7.6], [-84.9, 8.4], [-84.2, 9]], S(o.trim), 0.2),
      ...prof([[-84.2, 9], [-82.6, 10.8], [-79, 12.4], [-74.5, 12.7], [-70, 11.4], [-66.5, 8.4], [-64, 5.9], [-61.5, 5.2], [-61.4, 0]], S(o.knob, 0.35), 3),
    ], [0, -ARM, OUT], { nu: 36, ...unit }),
  ];
  const cup = [drum, drag];
  bakeShade(still, [...still, spin(prof([[0, 0], [0, 23], [9, 23.5], [9, 0]], SOOT), { nu: 24 })], 2.2);
  bakeShade(rotor, [...rotor, ...cup], 2.2);
  bakeShade(spool, [...cup, spool[1], arms, spin(prof([[0, 0], [0, 24], [9, 24]], SOOT), { nu: 24 })], 1.9);
  bakeShade(crank, [...crank, still[4]], 2);
  const join = (l: THREE.BufferGeometry[]): THREE.BufferGeometry => { const q = new Parts(); q.add(...l); return q.join(); };
  // (the stack of rings was drawn about the hub already)
  P.add(place(join(still), axle));
  const hub: V3 = [axle[0] + HUB[0] * U, axle[1] + HUB[1] * U, 0];
  return {
    crank: place(join(crank), [0, 0, 0]), hub, knob: [0, -ARM * U, KNOB_Z * U],
    rotor: place(join(rotor), [0, 0, 0]), spool: place(join(spool), [0, 0, 0]), axle, gear: 5.2, stroke: 4 * U,
    leaves: [71.4 * U, 9.6 * U, -41.6 * U],
  };
}

interface BigReelLook {
  /** Side plate radius, the gap between the plates, and how thick each plate is. */
  R: number;
  W: number;
  pt: number;
  /** How full the spool is (radius of the line). */
  full: number;
  gold: Mat;
  line: Mat;
  /** How long the drag lever is, as a share of R. */
  lever: number;
}
/** A two-speed, lever-drag reel about `c` (the spool's middle), sitting on top of the rod; adds what stands still to `P`. */
function bigReel(P: Parts, c: V3, seatR: number, o: BigReelLook): Reel {
  const { R, W, pt, gold } = o, zp = W / 2 + pt, e = 0.0005;
  const still: THREE.BufferGeometry[] = [], deep = dye(gold, mulC(gold.c, 0.75));
  const plate = (s: number): void => {
    // from the inside of the plate, over its rounded rim, in across its face: turned steps, a dark inlaid ring
    const pts = (l: [number, number][], m: Mat, soft = e): Row[] => prof(l.map(([d, r]): [number, number] => [s * (W / 2 + d), r * R]), m, soft);
    const rows = [
      ...pts([[0, 0.9], [0, 0.985], [0.0012, 1], [pt * 0.42, 1]], gold), ...pts([[pt * 0.42, 1], [pt * 0.46, 0.985], [pt * 0.54, 0.985], [pt * 0.58, 1]], deep, 0.0002),
      ...pts([[pt * 0.58, 1], [pt - 0.0012, 1], [pt, 0.97], [pt, 0.86]], gold), ...pts([[pt, 0.86], [pt - 0.0014, 0.85], [pt - 0.0014, 0.66], [pt, 0.65]], { ...TURNED, rough: 0.3 }),
      ...pts([[pt, 0.65], [pt + 0.0008, 0.64], [pt + 0.0008, 0.5]], gold),
      ...(s < 0 ? pts([[pt + 0.0008, 0.5], [pt + R * 0.12, 0.42], [pt + R * 0.15, 0.36], [pt + R * 0.15, 0]], gold, 0.002)
        : [...pts([[pt + 0.0008, 0.5], [pt + 0.0002, 0.48], [pt + 0.0002, 0.36]], deep), ...pts([[pt + 0.0002, 0.36], [pt + 0.005, 0.33], [pt + 0.006, 0.2]], gold, 0.001), ...pts([[pt + 0.006, 0.2], [pt + 0.0105, 0.18], [pt + 0.0115, 0.1], [pt + 0.0115, 0]], SILVER, 0.001)]),
    ];
    still.push(spinZ(s < 0 ? rows.reverse() : rows, c, { nu: 80 }));
    // small screws round the rim
    for (let i = 0; i < 6; i++) {
      const a = 0.4 + (i * TAU) / 6, at: V3 = [c[0] + 0.915 * R * Math.cos(a), c[1] + 0.915 * R * Math.sin(a), s * zp];
      const q: Row[] = [...prof([[-0.0002, 0], [-0.0002, 0.0009]], SOOT), ...prof([[-0.0002, 0.0009], [0.0009, 0.0012], [0.0009, 0.0021], [0, 0.0026]], SILVER, 0.0003)];
      still.push(spinTo(q, [at[0], at[1], at[2]], [0, 0, s], { nu: 12 }));
    }
  };
  plate(-1);
  plate(1);
  // the frame between the plates: turned pillars, and a broad one under the line that takes the foot
  for (const deg of [20, 150, 205, -22]) {
    const a = (deg * Math.PI) / 180, r = 0.93 * R, q = R * 0.052;
    still.push(spinZ(prof([[-W / 2 - 0.001, q * 1.5], [-W / 2 + 0.003, q * 1.5], [-W / 2 + 0.006, q], [W / 2 - 0.006, q], [W / 2 - 0.003, q * 1.5], [W / 2 + 0.001, q * 1.5]], gold, 0.002), [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a), 0], { nu: 20 }));
  }
  const sill = carve((x, y, z) => { const r = Math.hypot(x, y), b = Math.abs(r - 0.93 * R) - 0.0019, d = Math.max(b, Math.abs(Math.atan2(-y, x) - 1.62) * r - 0.52 * R, Math.abs(z) - W / 2 - 0.0005); return blend(d, Math.max(Math.hypot(x / 1.0, z * 1.5) - R * 0.42 - 0.2 * Math.max(0, -y - R), y + 0.94 * R, -R * 0.99 - (c[1] - R - seatR) - y), 0.006); }, [-R * 0.75, -c[1] + seatR - 0.002, -W / 2 - 0.004], [R * 0.75, -R * 0.55, W / 2 + 0.004], R * 0.035, gold, 1);
  still.push(sill.translate(...c));
  const fy = seatR + 0.0035;
  still.push(bar([c[0] - R, fy, 0], [c[0] + R, fy, 0], 0.0068, gold, { flat: 0.45, across: [0, 1, 0], nu: 16 }));
  // harness lugs on top of both plates
  for (const s of [-1, 1]) {
    const a = 1.75, at: V3 = [c[0] + (R + 0.0035) * Math.cos(a), c[1] + (R + 0.0035) * Math.sin(a), s * (zp - pt * 0.5)];
    still.push(ring(at, R * 0.15, R * 0.05, 'z', gold, 30, 10));
  }
  // the drag lever on the handle side, over its toothed quadrant
  const zl = -zp - 0.003, quad = (t: number): V3 => { const a = mix(0.5, 2.0, t); return [c[0] + R * 0.86 * Math.cos(a), c[1] + R * 0.86 * Math.sin(a), zl + 0.0012]; };
  still.push(wire(quad, () => R * 0.042, 24, 10, SILVER, [0, 0, 1]));
  for (let i = 0; i < 15; i++) { const p = quad(i / 14); still.push(spinZ(prof([[-R * 0.056, 0], [-R * 0.056, R * 0.014], [0, R * 0.014]], SOOT), p, { nu: 6 })); }
  const la = 1.25, lr = R * o.lever, dir: V3 = [Math.cos(la), Math.sin(la), 0], lz = zl - 0.0035;
  const lever = carve((x, y, z) => {
    const u = x * dir[0] + y * dir[1], v = -x * dir[1] + y * dir[0], w = mix(R * 0.15, R * 0.075, clamp(u / lr, 0, 1));
    const a = Math.hypot(Math.max(0, -u, u - lr), v) - w, b = Math.abs(z + 0.004 * smooth(0.5 * lr, lr, u)) - 0.0019;
    return Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0)) - 0.0006;
  }, [-R * 0.25, -R * 0.25, -0.009], [lr * dir[0] + R * 0.2, lr * dir[1] + R * 0.2, 0.004], 0.0014, { ...DARK, c: [0.12, 0.125, 0.14] }, 1);
  still.push(lever.translate(c[0], c[1], lz));
  const lEnd: V3 = [c[0] + lr * dir[0], c[1] + lr * dir[1], lz - 0.005];
  still.push(spinZ(prof([[-R * 0.3, 0], [-R * 0.3, R * 0.1], [-R * 0.18, R * 0.13], [0, R * 0.09], [0.001, 0]], RUBBER, 0.0025), lEnd, { nu: 20 }));
  // the handle's own bearing, low and forward of the middle, where the gears are
  const zb = -zp - R * 0.15, hub: V3 = [c[0] + R * 0.2, c[1] - R * 0.22, 0];
  still.push(spinZ([...prof([[zb - 0.0045, 0], [zb - 0.0045, R * 0.2], [zb - 0.001, R * 0.22]], SILVER, 0.0006), ...prof([[zb - 0.001, R * 0.22], [zb - 0.001, R * 0.27], [zb + R * 0.13, R * 0.31]], gold, 0.001)], hub, { nu: 40 }));

  // the spool: flanges and a barrel of line, laid in close turns and humped a little where it was guided on
  const f = o.full, h2 = W / 2 - 0.0012, N = 80, rows: Row[] = [
    ...prof([[-h2 - 0.0004, 0], [-h2 - 0.0004, R * 0.87], [-h2 + 0.0006, R * 0.885], [-h2 + 0.0016, R * 0.87], [-h2 + 0.0034, f]], deep, 0.0004),
  ];
  for (let i = 0; i <= N; i++) {
    const t = i / N, lay = i === 0 || i === N ? -0.001 : (hash(i, 2, 7) - 0.5) * 0.0004 + (hash(i >> 2, 3, 7) - 0.5) * 0.0007 + 0.0012 * Math.sin(3 * Math.PI * t) ** 2;
    rows.push({ x: mix(-h2 + 0.0034, h2 - 0.0034, t), r: f + lay - 0.0006, m: o.line });
  }
  rows.push(...prof([[h2 - 0.0034, f], [h2 - 0.0016, R * 0.87], [h2 - 0.0006, R * 0.885], [h2 + 0.0004, R * 0.87], [h2 + 0.0004, 0]], deep, 0.0004));
  const spool = [spinZ(rows, [0, 0, 0], { nu: 72 })];

  // the crank: a flat bar with a counterweight's end and lightening holes, and a big round-ended power knob
  const cl = R * 1.5, za = zb - 0.009, ca = -1.2, kl = R * 0.92, kr = R * 0.25;
  const arm = carve((x, y, z) => {
    const w = mix(R * 0.17, R * 0.1, clamp(Math.abs(y) / cl, 0, 1)) + R * 0.05 * smooth(R * 0.3, 0, Math.abs(y));
    let a = Math.hypot(x, y - clamp(y, -0.36 * cl, cl)) - w;
    for (const q of [0.34, 0.5, 0.65]) a = -blend(-a, Math.hypot(x, y - q * cl) - R * 0.062 * (1.25 - 0.4 * q), 0.0008);
    const b = Math.abs(z + 0.0045 * smooth(0.2 * cl, 0.75 * cl, y)) - R * 0.04;
    return Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0)) - 0.0009;
  }, [-R * 0.27, -0.36 * cl - R * 0.24, -0.011], [R * 0.27, cl + R * 0.24, 0.0055], R * 0.026, { ...STEEL, turned: 0.3 }, 1).rotateZ(ca - Math.PI / 2).translate(0, 0, za);
  const kx = cl * Math.cos(ca), ky = cl * Math.sin(ca), kz = za - 0.0075;
  const crank = [
    arm,
    spinZ([...prof([[za - 0.0075, 0], [za - 0.0075, R * 0.12], [za - 0.0065, R * 0.14], [za - 0.001, R * 0.15]], SILVER, 0.0008)], [0, 0, 0], { nu: 6 }),
    spinZ(prof([[za - 0.0035, 0], [za - 0.0035, R * 0.18], [za + 0.006, R * 0.17], [za + 0.006, 0]], gold, 0.0008), [0, 0, 0], { nu: 30 }),
    spinZ([
      ...prof([[kz - kl, 0], [kz - kl, kr * 0.62], [kz - kl + 0.0015, kr * 0.72]], SILVER, 0.0006),
      ...prof([[kz - kl + 0.0015, kr * 0.72], [kz - kl + 0.004, kr * 0.98], [kz - kl * 0.72, kr * 1.12], [kz - kl * 0.4, kr * 0.98], [kz - kl * 0.12, kr * 0.92], [kz - 0.003, kr * 0.66]], { ...RUBBER, grain: 0.6 }, 0.006),
      ...prof([[kz - 0.003, kr * 0.66], [kz - 0.002, kr * 0.6], [kz + 0.003, kr * 0.45], [kz + 0.003, 0]], gold, 0.0006),
    ], [kx, ky, 0], { nu: 40 }),
  ];
  const at = (g: THREE.BufferGeometry, p: V3): THREE.BufferGeometry => g.clone().translate(...p);
  const all = [...still, at(spool[0], c)];
  bakeShade(still, all, 0.0026);
  const mine = still.map((g) => at(g, [-c[0], -c[1], -c[2]]));
  bakeShade(spool, [mine[0], mine[7], ...spool], 0.0026);
  bakeShade(crank, [...crank, ...still.slice(-1).map((g) => at(g, [-hub[0], -hub[1], 0]))], 0.0024);
  P.add(...still);
  const q = new Parts();
  q.add(...crank);
  return { crank: q.join(), hub, knob: [kx, ky, kz - kl / 2], rotor: null, spool: spool[0], axle: c, gear: 2.4, stroke: 0, leaves: [f * 0.42, f * 0.91, 0] };
}

// ---------------------------------------------------------------------------
// The five rods
// ---------------------------------------------------------------------------

interface Built {
  geo: THREE.BufferGeometry;
  gripX: number;
  buttX: number;
  bendFrom: number;
  /** Where the line leaves the tip (straight rod). */
  tipX: number;
  tipY: number;
  reel: Reel | null;
  /** The first guide the line goes to from the reel (straight rod): x, y. */
  first: [number, number];
}

/** A knurled ring (a locking nut): ridges round it. */
const knurl = (n: number, deep = 0.0005) => (_x: number, a: number): number => -deep * Math.pow(0.5 - 0.5 * Math.cos(a * n), 3);
/** The hood that holds a reel's foot: the seat swells over it, underneath (or on top). */
const hood = (x0: number, x1: number, side: number, h: number) => (x: number, a: number): number => (x < x0 || x > x1 ? 0 : h * smooth(-0.1, 1, Math.cos(a) * side) * smooth(x0, x0 + 0.012, x) * smooth(x1, x1 - 0.008, x));
/** Rows close enough to show a hood's swell. */
const swell = (x0: number, x1: number, r: number): [number, number][] => Array.from({ length: 10 }, (_, i) => [mix(x0, x1, i / 9), r]);

/** A spinning rod's ring tip-top: a tube over the end of the blank and a small lined ring. Returns how far below the ring sits. */
function tipTop(P: Parts, b: BlankLook, L: number, tr: number, th: number, g: GuideLook, wraps: [number, number][]): void {
  P.add(ring([L + 0.003, -th, 0], tr + 0.0009, 0.0007, 'x', g.frame, 16, 5), ring([L + 0.003, -th, 0], tr + 0.0004, 0.0006, 'x', g.lining, 16, 5));
  P.add(spin(prof([[L - 0.015, 0], [L - 0.015, b.r1 + 0.0007], [L + 0.001, b.r1 + 0.001], [L + 0.001, 0]], g.frame, 0.0003), { nu: 14 }));
  for (const z of [-1, 1]) P.add(bar([L - 0.006, -b.r1, 0], [L + 0.0025, -th, z * (tr + 0.0008)], 0.0006, g.frame, { nu: 6 }));
  wraps.push([L - 0.026, L - 0.015]);
}
type Guide = [x: number, r: number, h: number];

/** The light rod: a slim spinning rod, its cork in two pieces with the blank showing between, a small graphite and silver reel. */
function buildLight(s: RodSpec): Built {
  const P = new Parts();
  const L = s.length, G = 0.0122 * s.thick, gripX = 0.345, buttX = 0.1;
  const seat: Mat = { c: [0.02, 0.022, 0.026], rough: 0.4, metal: 0.25, coat: 0.5 }, chrome = { ...SILVER, turned: 0.2 };
  const deep: Mat = { c: [0.012, 0.03, 0.062], rough: 0.32, metal: 0.55, coat: 1, band: Band.Blank, grain: 0.8 };
  const b: BlankLook = { x0: 0.486, r0: 0.0062, r1: 0.001, len: L, m: deep, wrap: { c: [0.006, 0.008, 0.014], rough: 0.3, metal: 0.1, coat: 1, grain: 0.3 }, trim: SILVER };
  P.add(spin([
    ...prof([[0, 0], [0, 0.0148], [0.012, 0.0158]], RUBBER, 0.003), ...prof([[0.012, 0.0158], [0.0125, 0.0163], [0.0145, 0.0163], [0.015, 0.0158]], SILVER, 0.0003),
    ...prof([[0.015, 0.0158], [0.05, 0.0164], [buttX, G * 0.9], [0.142, 0.0128], [0.152, 0.0095], [0.153, 0.0074]], CORK, 0.012),
    ...prof([[0.153, 0.0074], [0.155, 0.0084], [0.157, 0.0074]], SILVER, 0.0003), ...prof([[0.157, 0.0074], [0.222, 0.0073]], deep), ...prof([[0.222, 0.0073], [0.224, 0.0084], [0.226, 0.0074]], SILVER, 0.0003),
    ...prof([[0.226, 0.0074], [0.227, 0.01], [0.236, 0.0138], [0.25, 0.0148], [0.268, 0.0146]], CORK, 0.004),
    ...prof([[0.268, 0.0146], [0.268, 0.0152], [0.274, 0.0152], [0.274, 0.0146]], SILVER, 0.0005),
    // the seat, his hand's own size, the reel's foot under two hoods
    ...prof([[0.274, 0.0146], [0.29, G - 0.0006], ...swell(0.3, 0.332, G), ...swell(0.358, 0.384, G), [0.386, G - 0.0004]], seat, 0),
    ...prof([[0.386, 0.0152], [0.386, 0.0166], [0.388, 0.0172], [0.399, 0.0172], [0.401, 0.0166], [0.401, 0.0142]], STEEL, 0.0006),
    ...prof([[0.401, 0.0142], [0.403, 0.0142], [0.403, 0.0152]], RUBBER), ...prof([[0.403, 0.0152], [0.409, 0.0162], [0.425, 0.0162], [0.455, 0.0138], [0.472, 0.0112], [0.481, 0.0088]], CORK, 0.006),
    ...prof([[0.481, 0.0088], [0.481, 0.0094], [0.485, 0.0088], [0.486, 0.0064]], SILVER, 0.0005),
  ], { nu: 36, bump: (x, a) => (x > 0.3885 && x < 0.3985 ? knurl(28)(x, a) : hood(0.302, 0.33, -1, 0.0032)(x, a) + hood(0.36, 0.383, -1, 0.0032)(x, a)) }));
  const gl: GuideLook = { frame: chrome, lining: { c: [0.03, 0.032, 0.038], rough: 0.12, metal: 0.2, coat: 1, grain: 0 }, side: -1, double: false };
  const wraps: [number, number][] = [[0.4885, 0.503], [0.52, 0.534]];
  const G0: Guide[] = [[0.79, 0.0125, 0.06], [1.05, 0.0085, 0.038], [1.27, 0.0063, 0.027], [1.46, 0.005, 0.021], [1.63, 0.0042, 0.016], [1.78, 0.0036, 0.013], [1.9, 0.0032, 0.0105]];
  G0.forEach(([x, r, h], i) => wraps.push(ringGuide(P, b, x, r, h, { ...gl, double: i === 0 })));
  const tr = 0.0025, th = 0.0048;
  tipTop(P, b, L, tr, th, gl, wraps);
  P.add(ring([0.527, -0.0082, 0], 0.0026, 0.0006, 'z', chrome, 16, 6)); // the hook keeper
  P.add(blank(b, wraps, L - 0.001, 16));
  drops(P, 60, 0.49, 1.0, (x) => blankR(b, x), 5, [0.02, 0.03, 0.05], 0.8);
  runLine(P, [...G0.map(([x, r, h]): [number, number] => [x, -h - r * 0.55]), [L + 0.003, -th - tr * 0.6]]);
  const grey: Mat = { c: [0.13, 0.138, 0.15], rough: 0.36, metal: 0.95, coat: 0.6 };
  const reel = spinningReel(P, [gripX, -G - 0.0005, 0], {
    k: 0.88, body: grey, arms: { ...DARK, c: [0.17, 0.18, 0.2] }, spool: { ...TURNED, c: [0.1, 0.108, 0.125] }, lip: SILVER, trim: SILVER, plate: BLACK,
    line: { ...BRAID, c: [0.2, 0.235, 0.215] }, knob: RUBBER,
  });
  return { geo: P.join(), gripX, buttX, bendFrom: b.x0, tipX: L + 0.003, tipY: -th - tr * 0.6, reel, first: [G0[0][0], -G0[0][2] - G0[0][1] * 0.55] };
}

/** The boat rod, the one in the owner's video: cork butt, dark seat, steel locking ring, black foam, black guides, a black and gold reel. */
function buildBoat(s: RodSpec): Built {
  const P = new Parts();
  const L = s.length, G = 0.0122 * s.thick, gripX = 0.365, buttX = 0.13;
  const seat: Mat = { c: [0.011, 0.013, 0.018], rough: 0.42, metal: 0.3, coat: 0.45 };
  const coal: Mat = { c: [0.06, 0.061, 0.068], rough: 0.38, metal: 0.7, coat: 1, band: Band.Blank };
  const b: BlankLook = { x0: 0.517, r0: 0.0088, r1: 0.0016, len: L, m: coal, wrap: { c: [0.004, 0.0065, 0.016], rough: 0.3, metal: 0.1, coat: 1, grain: 0.3 }, trim: { ...SILVER, c: [0.75, 0.68, 0.55] } };
  P.add(spin([
    ...prof([[0, 0], [0, 0.0165], [0.018, 0.0178]], RUBBER, 0.004), ...prof([[0.018, 0.0178], [0.0185, 0.0183], [0.0215, 0.0183], [0.022, 0.0178]], SILVER, 0.0004),
    ...prof([[0.022, 0.0178], [0.05, 0.0181], [buttX, 0.0166], [0.2, 0.0168], [0.258, 0.0176], [0.262, 0.0172]], CORK, 0.02),
    ...prof([[0.262, 0.0166], [0.262, 0.0184], [0.272, 0.0184], [0.273, 0.0178], [0.276, 0.0178], [0.277, 0.0184], [0.288, 0.018], [0.292, G]], seat, 0.0008),
    ...prof([[0.292, G], ...swell(0.318, 0.35, G), ...swell(0.38, 0.411, G), [0.414, G - 0.0003]], seat),
    // the steel ring that locks the reel on
    ...prof([[0.414, 0.0166], [0.414, 0.0181], [0.4155, 0.0189], [0.4195, 0.0189], [0.42, 0.0185]], STEEL, 0.0005), ...prof([[0.42, 0.0185], [0.434, 0.0185]], STEEL), ...prof([[0.434, 0.0185], [0.4345, 0.0189], [0.4375, 0.0189], [0.439, 0.0181], [0.439, 0.017]], STEEL, 0.0005),
    ...prof([[0.439, 0.017], [0.4405, 0.017]], RUBBER),
    ...prof([[0.4405, 0.017], [0.4405, 0.0197], [0.452, 0.0204], [0.48, 0.0204], [0.5095, 0.0192], [0.5105, 0.0098]], FOAM, 0.0045),
    ...prof([[0.5105, 0.0098], [0.5105, 0.0121], [0.5135, 0.0117], [0.515, 0.0101], [0.517, 0.009]], GOLD, 0.0007),
  ], { nu: 36, bump: (x, a) => (x > 0.4205 && x < 0.4335 ? 0 : hood(0.32, 0.348, -1, 0.0036)(x, a) + hood(0.382, 0.4105, -1, 0.0036)(x, a)) }));
  const gl: GuideLook = { frame: { ...DARK, c: [0.03, 0.033, 0.04], rough: 0.32, coat: 0.6 }, lining: { c: [0.02, 0.021, 0.025], rough: 0.1, metal: 0.3, coat: 1, grain: 0 }, side: -1, double: true, stout: 1.3 };
  const wraps: [number, number][] = [[0.5175, 0.541], [0.566, 0.592]];
  const G0: Guide[] = [[0.86, 0.015, 0.066], [1.12, 0.0105, 0.044], [1.35, 0.0078, 0.032], [1.55, 0.0062, 0.025], [1.73, 0.0052, 0.02], [1.88, 0.0045, 0.016], [2.02, 0.004, 0.013]];
  for (const [x, r, h] of G0) wraps.push(ringGuide(P, b, x, r, h, gl));
  const tr = 0.0032, th = 0.0065;
  tipTop(P, b, L, tr, th, gl, wraps);
  P.add(ring([0.579, -0.0118, 0], 0.0032, 0.0007, 'z', gl.frame, 16, 6));
  P.add(blank(b, wraps, L - 0.001, 16));
  drops(P, 90, 0.52, 1.2, (x) => blankR(b, x), 7);
  drops(P, 18, 0.452, 0.503, (x) => mix(0.0203, 0.0194, smooth(0.48, 0.506, x)), 8, [0.03, 0.03, 0.032]);
  drops(P, 10, 0.421, 0.433, () => 0.0185, 9, [0.25, 0.26, 0.28], 0.7);
  runLine(P, [...G0.map(([x, r, h]): [number, number] => [x, -h - r * 0.55]), [L + 0.003, -th - tr * 0.6]]);
  const reel = spinningReel(P, [gripX, -G - 0.0005, 0], { k: 1.1, body: BLACK, arms: DARK, spool: TURNED, lip: GOLD, trim: GOLD, plate: { ...SILVER, c: [0.3, 0.31, 0.34], rough: 0.26, turned: 0 }, line: BRAID, knob: RUBBER });
  return { geo: P.join(), gripX, buttX, bendFrom: b.x0, tipX: L + 0.003, tipY: -th - tr * 0.6, reel, first: [G0[0][0], -G0[0][2] - G0[0][1] * 0.55] };
}

/** The big-game rod: stand-up tackle with a gimbal butt, roller guides on top and a gold lever-drag reel. */
function buildBigGame(s: RodSpec): Built {
  const P = new Parts();
  const L = s.length, G = 0.0122 * s.thick;
  const alu: Mat = { ...STEEL, c: [0.6, 0.62, 0.64] };
  const b: BlankLook = { x0: 0.738, r0: 0.0118, r1: 0.004, len: L, m: { c: [0.02, 0.021, 0.025], rough: 0.34, metal: 0.5, coat: 1, band: Band.Blank }, wrap: { c: [0.004, 0.004, 0.005], rough: 0.3, metal: 0.1, coat: 1, grain: 0.3 }, trim: GOLD };
  const gripX = 0.5, buttX = 0.13, cx = 0.37, seatR = 0.0175;
  P.add(spin([
    // the gimbal: an aluminium cap, slotted across to sit on the pin of a belt or a chair
    ...prof([[0, 0], [0, 0.0205], [0.035, 0.0205]], alu, 0.002),
    ...prof([[0.035, 0.0205], [0.035, 0.025], [0.05, 0.0262], [buttX, G * 0.9], [0.24, 0.0258], [0.245, 0.021]], FOAM, 0.004),
    ...prof([[0.245, 0.021], [0.247, 0.0216], [0.283, 0.0216], [0.285, 0.021]], alu, 0.0006),
    // the seat: gold, a knurled ring at each end and a hood over each end of the reel's foot
    ...prof([[0.285, 0.021], [0.286, 0.0226], [0.304, 0.0226], [0.305, seatR]], GOLD, 0.0006), ...prof([[0.305, seatR], [cx - 0.058, seatR], [cx - 0.058, seatR + 0.005], [cx - 0.044, seatR + 0.005], [cx - 0.044, seatR], [cx + 0.044, seatR], [cx + 0.044, seatR + 0.005], [cx + 0.058, seatR + 0.005], [cx + 0.058, seatR], [0.435, seatR]], GOLD, 0.0008),
    ...prof([[0.435, seatR], [0.436, 0.0226], [0.454, 0.0226], [0.455, 0.021]], GOLD, 0.0006),
    ...prof([[0.455, 0.021], [0.4555, 0.0232], [0.468, 0.0245], [0.48, G], [gripX + 0.07, G], [0.64, 0.0245], [0.722, 0.0195], [0.73, 0.013]], FOAM, 0.006),
    ...prof([[0.73, 0.013], [0.73, 0.0165], [0.734, 0.0158], [0.738, 0.012]], GOLD, 0.0008),
  ], { nu: 56, bump: (x, a) => ((x > 0.2865 && x < 0.3035) || (x > 0.4365 && x < 0.4535) ? knurl(30, 0.0009)(x, a) : 0) }));
  gimbalSlots(P, [0, 0, 0], [1, 0, 0], 0.0205);
  const wraps: [number, number][] = [[0.7385, 0.765]];
  const rl: RollerLook = { frame: { ...SILVER, turned: 0 }, roller: SILVER, k: 1 };
  wraps.push(rollerGuide(P, b, 0.88, 0.034, rl), rollerGuide(P, b, 1.11, 0.028, { ...rl, k: 0.9 }));
  const gl: GuideLook = { frame: { ...SILVER, turned: 0 }, lining: { ...STEEL, c: [0.2, 0.21, 0.23] }, side: 1, double: true, stout: 1.8 };
  const G0: Guide[] = [[1.33, 0.0078, 0.024], [1.52, 0.0068, 0.02], [1.69, 0.006, 0.017], [1.83, 0.0054, 0.015]];
  for (const [x, r, h] of G0) wraps.push(ringGuide(P, b, x, r, h, gl));
  const tipH = 0.016, tipR = 0.0052 * 0.95;
  wraps.push(rollerGuide(P, b, L - 0.008, tipH, { ...rl, k: 0.95 }, true));
  P.add(blank(b, wraps, L - 0.001, 16));
  drops(P, 70, 0.745, 1.3, (x) => blankR(b, x), 11);
  const over = (x: number, h: number, k: number): [number, number] => [x, blankR(b, x) * 0.5 + h + 0.0052 * k * 0.8];
  const tipX = L - 0.008 + tipR * 0.6, tipY = blankR(b, L) * 0.5 + tipH + tipR * 0.8, first = over(0.88, 0.034, 1);
  runLine(P, [first, over(1.11, 0.028, 0.9), ...G0.map(([x, , h]): [number, number] => [x, h]), [tipX, tipY]]);
  const reel = bigReel(P, [cx, seatR + 0.012 + 0.048, 0], seatR, { R: 0.048, W: 0.074, pt: 0.009, full: 0.04, gold: GOLD, line: { ...BRAID, c: [0.012, 0.07, 0.22], metal: 0.35, rough: 0.4, coat: 0.15 }, lever: 1.0 });
  return { geo: P.join(), gripX, buttX, bendFrom: b.x0, tipX, tipY, reel, first };
}

/** The slot across a gimbal's end, at `at`, facing back along -dir. */
function gimbalSlots(P: Parts, at: V3, dir: V3, r: number): void {
  for (const ang of [0, Math.PI / 2]) {
    const u: V3 = [0, Math.cos(ang), Math.sin(ang)];
    const p = (k: number): V3 => [at[0] - dir[0] * 0.0004 + u[0] * k, at[1] - dir[1] * 0.0004 + u[1] * k, at[2] + u[2] * k];
    P.add(bar(p(-r * 0.8), p(r * 0.8), 0.0022, SOOT, { flat: 0.35, across: dir, nu: 6 }));
  }
}

/** The fighting-chair rod: a bent aluminium butt, a heavy foregrip, gold rollers all the way up and a huge reel. */
function buildChair(s: RodSpec): Built {
  const P = new Parts();
  const L = s.length, G = 0.0122 * s.thick;
  const alu: Mat = { ...STEEL, c: [0.62, 0.64, 0.66], turned: 0.35 };
  const b: BlankLook = { x0: 0.91, r0: 0.0142, r1: 0.0048, len: L, m: { c: [0.74, 0.71, 0.64], rough: 0.4, metal: 0, coat: 1, band: Band.Blank, grain: 0.35 }, wrap: { c: [0.005, 0.005, 0.006], rough: 0.3, metal: 0.1, coat: 1, grain: 0.3 }, trim: GOLD };
  const gripX = 0.63, buttX = 0.32, cx = 0.48, seatR = 0.02;
  // The bent butt: straight from the gimbal, curving at the reel so the rod above points lower than the butt.
  // It ends on the axis at BX, heading along +x; its gimbal end is at the origin's x, below the axis.
  const BX = 0.37, BEND = 0.21, BR = 0.16, br = 0.0215;
  const a1: [number, number] = [BX - BR * Math.sin(BEND), -BR + BR * Math.cos(BEND)];
  const straight = a1[0] / Math.cos(BEND);
  const E: [number, number] = [a1[0] - straight * Math.cos(BEND), a1[1] - straight * Math.sin(BEND)];
  const arc = BR * BEND, total = straight + arc;
  // (turned straight, then laid along the bend)
  const lay = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
    const p = g.getAttribute('position'), n = g.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      const d = p.getX(i), y = p.getY(i), ang = d <= straight ? BEND : BEND * (1 - (d - straight) / arc), ca = Math.cos(ang), sa = Math.sin(ang);
      const mx = d <= straight ? E[0] + d * Math.cos(BEND) : BX - BR * sa, my = d <= straight ? E[1] + d * Math.sin(BEND) : -BR + BR * ca;
      p.setXY(i, mx - sa * y, my + ca * y);
      n.setXY(i, ca * n.getX(i) - sa * n.getY(i), sa * n.getX(i) + ca * n.getY(i));
    }
    return g;
  };
  const s0 = straight * 0.5, s1 = straight * 0.96, ribs: Row[] = [], RIB = 0.0125;
  for (let x = s0; x < s1; x += RIB / 5) ribs.push({ x, r: G * 0.9 - 0.0018 + 0.0018 * Math.sqrt(Math.abs(Math.sin(((x - s0) / RIB) * Math.PI))), m: RUBBER });
  P.add(lay(spin([
    ...prof([[0, 0], [0, br + 0.0012], [0.03, br + 0.0012], [0.031, br]], alu, 0.0015), ...prof([[0.031, br], [s0, br]], alu),
    { x: s0, r: br, m: RUBBER }, ...ribs, { x: s1, r: G * 0.9 - 0.0018, m: RUBBER }, { x: s1, r: br, m: RUBBER },
    ...prof([[s1, br], [straight, br], [straight + arc * 0.33, br], [straight + arc * 0.66, br], [total, br]], alu),
  ], { nu: 40 })));
  gimbalSlots(P, [E[0], E[1], 0], [Math.cos(BEND), Math.sin(BEND), 0], br + 0.0012);
  P.add(spin([
    ...prof([[BX - 0.004, 0], [BX - 0.004, br], [0.385, br]], alu),
    ...prof([[0.385, br], [0.386, 0.0256], [0.404, 0.0256], [0.405, seatR]], GOLD, 0.0007),
    ...prof([[0.405, seatR], [cx - 0.07, seatR], [cx - 0.07, seatR + 0.006], [cx - 0.055, seatR + 0.006], [cx - 0.055, seatR], [cx + 0.055, seatR], [cx + 0.055, seatR + 0.006], [cx + 0.07, seatR + 0.006], [cx + 0.07, seatR], [0.565, seatR]], GOLD, 0.0009),
    ...prof([[0.565, seatR], [0.566, 0.0256], [0.584, 0.0256], [0.585, 0.024]], GOLD, 0.0007),
    // the foregrip, shaped for two hands: full where his hand goes, a waist, a second swell, a long taper
    ...prof([[0.585, 0.024], [0.5855, 0.026], [0.6, 0.0272], [0.612, G], [gripX + 0.04, G], [0.72, G * 0.9], [0.78, G * 0.95], [0.84, G * 0.86], [0.892, 0.0218], [0.9, 0.0155]], FOAM, 0.008),
    ...prof([[0.9, 0.0155], [0.9, 0.0195], [0.905, 0.0186], [0.91, 0.0146]], GOLD, 0.0009),
  ], { nu: 56, bump: (x, a) => ((x > 0.3865 && x < 0.4035) || (x > 0.5665 && x < 0.5835) ? knurl(32, 0.001)(x, a) : 0) }));
  const wraps: [number, number][] = [[0.9105, 0.94]];
  const rl: RollerLook = { frame: { ...GOLD, turned: 0 }, roller: SILVER, k: 1.3 };
  const ROLLERS: [number, number, number][] = [[1.04, 0.05, 1.35], [1.25, 0.04, 1.25], [1.44, 0.033, 1.15], [1.61, 0.028, 1.1], [1.76, 0.024, 1.05], [1.9, 0.021, 1.0], [2.02, 0.019, 0.95]];
  for (const [x, h, k] of ROLLERS) wraps.push(rollerGuide(P, b, x, h, { ...rl, k }));
  const tipH = 0.019, tipK = 1.05, tipR = 0.0052 * tipK;
  wraps.push(rollerGuide(P, b, L - 0.01, tipH, { ...rl, k: tipK }, true));
  P.add(blank(b, wraps, L - 0.001, 20));
  drops(P, 70, 0.93, 1.5, (x) => blankR(b, x), 13, [0.5, 0.48, 0.44]);
  const tipX = L - 0.01 + tipR * 0.6, tipY = blankR(b, L) * 0.5 + tipH + tipR * 0.8;
  const over = ROLLERS.map(([x, h, k]): [number, number] => [x, blankR(b, x) * 0.5 + h + 0.0052 * k * 0.8]);
  runLine(P, [...over, [tipX, tipY]]);
  const R = 0.064;
  const reel = bigReel(P, [cx, seatR + 0.014 + R, 0], seatR, { R, W: 0.13, pt: 0.012, full: 0.056, gold: GOLD, line: { ...BRAID, c: [0.025, 0.085, 0.035], metal: 0.35, rough: 0.4, coat: 0.15 }, lever: 1.15 });
  return { geo: P.join(), gripX, buttX, bendFrom: b.x0, tipX, tipY, reel, first: over[0] };
}

/** The cane pole: a cut cane with its knuckles, a slight crook, worn varnish and a rope grip. */
function buildCane(s: RodSpec): Built {
  const P = new Parts();
  const L = s.length;
  const cane = lin(0xb98a3c), knuckle = lin(0x74522a), rope = lin(0x9c8258), green = lin(0xa9a455);
  const wood: Mat = { c: cane, rough: 0.42, metal: 0, coat: 0.35, band: Band.Cane }, cord: Mat = { c: rope, rough: 0.92, metal: 0, band: Band.Rope };
  const G0 = 0.05, G1 = 0.46, PITCH = 0.0046;
  // knuckles of the cane, further apart up the pole
  const nodes: number[] = [];
  for (let x = 0.55, gap = 0.27; x < L - 0.12; x += gap, gap *= 1.035) nodes.push(x);
  const nodeAt = (x: number): number => {
    let k = 0;
    for (const n of nodes) k = Math.max(k, 1 - Math.abs(x - n) / 0.011);
    return k;
  };
  const caneR = (x: number): number => mix(0.015, 0.0026, Math.pow(x / L, 0.85));
  // a natural crook: off the straight line in the middle, true at both ends
  const centre = (x: number): [number, number] => [0.02 * Math.sin((Math.PI * x) / L) * smooth(0.45, 1.4, x), -0.014 * Math.sin((Math.PI * x) / L) * smooth(0.45, 1.4, x)];
  const xs = new Set<number>([0, 0.003, G0 - 0.002]);
  for (let x = G0; x <= G1 + 1e-9; x += PITCH / 6) xs.add(Math.round(x * 1e5) / 1e5);
  for (const n of nodes) for (const d of [-0.016, -0.011, -0.007, -0.004, -0.0015, 0, 0.0015, 0.004, 0.007, 0.011, 0.016]) xs.add(Math.round((n + d) * 1e5) / 1e5);
  for (let x = G1 + 0.04; x < L; x += 0.05) xs.add(Math.round(x * 1e5) / 1e5);
  xs.add(L - 0.002);
  const sorted = [...xs].filter((x) => x >= 0 && x <= L).sort((p, q) => p - q);
  const inGrip = (x: number): boolean => x >= G0 && x <= G1;
  const rows: Row[] = [{ x: 0, r: 0, m: { ...wood, c: mulC(cane, 1.1), rough: 0.8, coat: 0 } }];
  for (const x of sorted) {
    if (inGrip(x)) rows.push({ x, r: caneR(x) + 0.0045, m: cord });
    else rows.push({ x, r: caneR(x) * (1 + 0.14 * nodeAt(x)) * (x < 0.004 ? 0.96 : 1), m: { ...wood, c: mixC(mixC(cane, knuckle, nodeAt(x) * 0.85), green, 0.3 * smooth(0.45, 1, x / L)) }, keep: x > G1 });
  }
  rows.push({ x: L - 0.002, r: 0, m: wood, keep: true });
  P.add(spin(rows, {
    nu: 24,
    centre,
    bump: (x, a) => {
      if (!inGrip(x)) return 0;
      // the rope wound round in a spiral, a turn every PITCH
      const f = fract((x - G0) / PITCH - a / TAU);
      return 0.0014 * Math.sqrt(Math.max(0, 1 - (2 * f - 1) * (2 * f - 1)));
    },
    tint: (x, a) => (inGrip(x) ? 0.55 + 0.5 * Math.sqrt(Math.max(0, 1 - (2 * fract((x - G0) / PITCH - a / TAU) - 1) ** 2)) : 1),
    smoothNormals: true,
  }));
  // a whipping of cord at each end of the rope, the line tied on at the tip and a few turns of it down the pole
  const [ty, tz] = centre(L);
  for (const [x0, x1] of [[G0 - 0.012, G0 + 0.004], [G1 - 0.004, G1 + 0.012]]) P.add(spin(prof([[x0, 0], [x0, caneR(x0) + 0.0054], [x1, caneR(x1) + 0.0054], [x1, 0]], dye(cord, mulC(rope, 0.7)), 0.001), { nu: 24, centre }));
  P.add(spin(prof([[L - 0.05, 0], [L - 0.05, caneR(L - 0.05) + 0.0007], [L - 0.03, caneR(L - 0.03) + 0.0007], [L - 0.03, 0]], { ...BRAID, metal: 0 }, 0.0003), { nu: 12, centre }));
  P.add(ring([L + 0.002, ty - 0.0035, tz], 0.0042, 0.0012, 'x', cord, 14, 6));
  drops(P, 30, 0.6, 1.4, caneR, 17, [0.3, 0.22, 0.1]);
  return { geo: P.join(), gripX: 0.36, buttX: 0.12, bendFrom: 0.55, tipX: L + 0.002, tipY: ty - 0.0035 - 0.004, reel: null, first: [0, 0] };
}

// ---------------------------------------------------------------------------

const BUILD: Record<RodId, (s: RodSpec) => Built> = { cane: buildCane, light: buildLight, boat: buildBoat, biggame: buildBigGame, chair: buildChair };
const cache = new Map<RodId, Built>();
const viewport = new THREE.Vector4();
let reelPaint: THREE.MeshPhysicalMaterial | null = null, linePaint: THREE.MeshStandardMaterial | null = null, lineShape: THREE.CylinderGeometry | null = null;

/** A new rod of the given kind (the shape is shared between rods of a kind; each has its own bend and its own handle). */
export function createRod(id: RodId): RodModel {
  const spec = RODS[id];
  let b = cache.get(id);
  if (!b) {
    b = BUILD[id](spec);
    cache.set(id, b);
  }
  const built = b, reel = built.reel;
  const u: RodUniforms = { uBend: { value: 0 }, uBendFrom: { value: built.bendFrom }, uBendLen: { value: spec.length - built.bendFrom }, uBendPhi: { value: spec.bend }, uViewH: { value: 720 } };
  const group = new THREE.Group();
  group.name = `rod:${id}`;
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    return m;
  };
  const mesh = add(built.geo, tackleMaterial(u), `rod-${id}`);
  mesh.frustumCulled = false; // it bends in the drawing program, so its box on file is not where it is drawn
  mesh.customDepthMaterial = rodDepth(u);
  // (how tall the picture being drawn is, for keeping the blank and the line a dot or so wide)
  paintedFirst(mesh);
  const paintDone = mesh.onBeforeRender;
  mesh.onBeforeRender = (renderer, ...rest) => {
    paintDone.call(mesh, renderer, ...rest);
    u.uViewH.value = Math.max(1, renderer.getCurrentViewport(viewport).w);
  };

  const reelHandle = reel ? new THREE.Vector3() : null;
  let crank: THREE.Mesh | null = null, rotor: THREE.Mesh | null = null, spool: THREE.Mesh | null = null, strand: THREE.Mesh | null = null;
  let tris = triangles(built.geo);
  if (reel) {
    reelPaint ??= tackleMaterial(null);
    crank = add(reel.crank, reelPaint, 'reel-crank');
    crank.position.set(...reel.hub);
    spool = add(reel.spool, reelPaint, 'reel-spool');
    spool.position.set(...reel.axle);
    if (reel.rotor) { rotor = add(reel.rotor, reelPaint, 'reel-rotor'); rotor.position.set(...reel.axle); }
    for (const g of [reel.crank, reel.spool, reel.rotor]) if (g) tris += triangles(g);
    // the line from the reel to the first guide
    linePaint ??= new THREE.MeshStandardMaterial({ color: new THREE.Color(...STRAND.c), roughness: 0.4, envMap: reelLight() });
    lineShape ??= new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
    strand = add(lineShape, linePaint, 'reel-line');
    strand.receiveShadow = false;
    strand.frustumCulled = false;
    const eye = new THREE.Vector3(), here = new THREE.Vector3();
    const s = strand;
    s.onBeforeRender = (renderer, _scene, camera) => {
      const cam = camera as THREE.PerspectiveCamera;
      if (!cam.isPerspectiveCamera) return;
      const h = Math.max(1, renderer.getCurrentViewport(viewport).w), d = eye.setFromMatrixPosition(cam.matrixWorld).distanceTo(here.setFromMatrixPosition(s.matrixWorld));
      const r = Math.max(0.00022, ((MIN_PX / 2) * 2 * d) / (cam.projectionMatrix.elements[5] * h));
      if (Math.abs(r - s.scale.x) > r * 0.03) { s.scale.x = s.scale.z = r; s.updateWorldMatrix(false, false); s.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, s.matrixWorld); }
    };
  }
  const tmp = new THREE.Vector2(), from = new THREE.Vector3(), to = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let turned = 0;
  /** Lay the line from where the reel gives it out to where the first guide is, as the rod is bent now. */
  const layLine = (): void => {
    if (!reel || !strand) return;
    from.set(...reel.leaves);
    if (rotor) from.applyAxisAngle(to.set(1, 0, 0), rotor.rotation.x);
    else from.z = 0.36 * (reel.spool.boundingBox ? reel.spool.boundingBox.max.z * 2 : 0.07) * Math.sin(turned * 0.11);
    from.add(to.set(...reel.axle));
    bentPoint(built.first[0], built.first[1], u.uBend.value, built.bendFrom, spec.length - built.bendFrom, spec.bend, tmp);
    to.set(tmp.x, tmp.y, 0);
    strand.position.copy(from).add(to).multiplyScalar(0.5);
    to.sub(from);
    strand.scale.set(0.0004, to.length(), 0.0004);
    strand.quaternion.setFromUnitVectors(up, to.normalize());
  };
  const wind = (angle: number): void => {
    if (!reel || !crank || !spool || !reelHandle) return;
    turned = angle;
    // (winding in, the knob goes over the top away from him: toward the tip)
    crank.rotation.z = -angle;
    const c = Math.cos(angle), s = Math.sin(angle), [x, y, z] = reel.knob;
    reelHandle.set(reel.hub[0] + x * c + y * s, reel.hub[1] - x * s + y * c, z);
    if (rotor) {
      rotor.rotation.x = (REST + angle * reel.gear) % TAU;
      spool.position.x = reel.axle[0] + reel.stroke * Math.sin(angle * 0.37);
    } else spool.rotation.z = (-angle * reel.gear) % TAU;
    layLine();
  };
  if (reel) { reel.spool.computeBoundingBox(); wind(0); }
  return {
    id,
    spec,
    group,
    gripX: built.gripX,
    buttX: built.buttX,
    reelHandle,
    reelOnTop: spec.reelOnTop,
    triangles: tris,
    setBend(amount: number) {
      u.uBend.value = clamp(amount, -1, 1.15);
      layLine();
    },
    tipLocal(out = new THREE.Vector3()) {
      bentPoint(built.tipX, built.tipY, u.uBend.value, built.bendFrom, spec.length - built.bendFrom, spec.bend, tmp);
      return out.set(tmp.x, tmp.y, 0);
    },
    wind,
  };
}
/** How the rotor stands before the first turn. */
const REST = 0;
