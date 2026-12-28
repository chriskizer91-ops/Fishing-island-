/**
 * The fishing rods, made in code: one for each of the five levels, each a real kind of tackle and plainly better made
 * than the one before (the owner, 2026-12-28: "the way the rod looks matches the level of fishing rod that he has").
 *
 * - cane: a hand-cut cane pole. Knuckles, a slight natural crook, worn varnish, a rope-bound grip, the line tied on.
 * - light: a slim spinning rod. Split cork grips, a graphite reel seat, small chromed guides, a small spinning reel.
 * - boat: a stout inshore spinning rod. Black foam grips, an aluminium seat, anodised guides, a big black and gold reel.
 * - biggame: a stand-up trolling rod. Gimbal butt, long foam foregrip, roller guides on top, and a gold two-speed
 *   lever-drag reel sitting on top of the rod.
 * - chair: the fighting-chair rod. A bent aluminium butt with a gimbal, a heavy shaped foregrip, gold rollers all the
 *   way up a white blank, and a huge wide gold reel with a big drag lever and harness lugs.
 *
 * Everything is its true size, at every distance (decision 42). Only the blank may not thin away to nothing: the
 * drawing program keeps it at least `MIN_PX` dots across, so from the game's camera it is a fine line, like a rod
 * in a photograph, and the tip tapers to that hair and no further. The one thing not true to life is the grip where his
 * hands go: 0.0122 * `thick` metres in radius, the size the fisherman's fingers are made to close round.
 *
 * Where it came from: the spinning reel and the way the blank bows under load (worked out in the drawing program, so
 * it costs nothing) are from Sandcastle Cays (`src/render/fishingGear.ts`); the cane pole is the raft game's
 * (`raft-simulation/src/rod.js`). The big-game rods follow photographs of real ones.
 *
 * Rod space: butt at the origin, the rod along +x, its handle knob on the left (-z). A spinning rod's reel and guides
 * hang underneath (-y); a big-game reel and its guides sit on top (+y). Either way the rod bows toward -y when a fish
 * pulls (a rod with guides on top bends away from them), so -y is the side to turn toward the fish. One mesh, one draw
 * call.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { RodId } from '../game/tackle';
import { TAU, clamp, fract, grid, lin, mix, mixC, mulC, smooth, steps, tube, triangles, type C3, type V3 } from './build';
import { laterTexture, seeded, srgbByte, wrapNoise } from './closeup';
import { shine } from './catchBoats/light';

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
  light: { length: 2.0, thick: 1.6, bend: 1.3, reelOnTop: false },
  boat: { length: 2.15, thick: 1.9, bend: 1.1, reelOnTop: false },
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
  /** The reel's handle knob in rod space (where the other hand winds), or null for the cane pole. */
  readonly reelHandle: THREE.Vector3 | null;
  /** The reel and guides are on top (+y), not hanging below. The rod still bows toward -y. */
  readonly reelOnTop: boolean;
  readonly triangles: number;
  /** Bow the blank: 0 = straight, 1 = bent hard toward -y; negative bows it the other way. */
  setBend(amount: number): void;
  /** Where the line leaves the tip, in rod space, for the current bend. */
  tipLocal(out?: THREE.Vector3): THREE.Vector3;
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

/** The rod's paint: colours and how rough and metallic each corner is, a painted grain over the grips and the cane, and the bend. */
function rodMaterial(u: RodUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, map: rodSkin(), bumpMap: rodSkin(), bumpScale: 0.7 });
  m.name = 'rod';
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${BEND_HEAD}attribute vec2 rm;\nvarying vec2 vRm;`)
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>\n${bendGlsl(true)}\nobjectNormal.xy = mat2(cos(rodPh), sin(rodPh), -sin(rodPh), cos(rodPh)) * objectNormal.xy;\nvRm = rm;`,
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.xy = rodC;\ntransformed.z = rodP.z;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRm;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRm.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRm.y;');
  };
  m.customProgramCacheKey = () => 'props-rod-2';
  // (nothing in the game's sky is reflected by itself: this is the light the close-up boats shine with)
  shine([m]);
  m.envMapIntensity = 0.8;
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
  m.customProgramCacheKey = () => 'props-rod-depth';
  return m;
}

// ---------------------------------------------------------------------------
// The painted grain: one small picture in bands (cork, foam, cane, wound line, rope), multiplied over the colours
// and used as a bump. The first band is plain, for everything else.
// ---------------------------------------------------------------------------

const BANDS = 8;
const BAND_ROWS = 64;
const enum Band { Plain = 0, Cork = 1, Foam = 2, Cane = 3, Line = 4, Rope = 5 }
/** Metres along a part for one width of the picture, per band. */
const BAND_U = [1, 0.6, 0.5, 2, 0.12, 0.25];
/** The picture's v for a band, `s` = 0..1 round the part. */
const bandV = (b: Band, s: number): number => (b + (0.5 + clamp(s, 0, 1) * (BAND_ROWS - 1)) / BAND_ROWS) / BANDS;
const PLAIN: [number, number] = [0.5, bandV(Band.Plain, 0.5)];

let skin: THREE.DataTexture | null = null;
function rodSkin(): THREE.DataTexture {
  if (skin) return skin;
  const W = 512;
  skin = laterTexture(W, BANDS * BAND_ROWS, true, [255, 255, 255, 255], function* (d) {
    // cork's pits: small dark specks and a few larger holes, round on the grip (a dot of the picture is longer round
    // the grip than along it)
    const pits = new Float32Array(W * BAND_ROWS).fill(1), rnd = seeded(77);
    for (let i = 0; i < 1400; i++) {
      const cx = rnd() * W, cy = rnd() * (BAND_ROWS - 1), big = rnd() < 0.08 ? 2.4 : 1, ru = (0.9 + rnd() * 1.3) * big, rs = ru * 0.5, depth = 0.35 + 0.4 * rnd();
      for (let y = Math.floor(cy - rs - 1); y <= cy + rs + 1; y++) for (let x = Math.floor(cx - ru - 1); x <= cx + ru + 1; x++) {
        const k = 1 - Math.hypot((x - cx) / ru, (y - cy) / rs);
        if (k <= 0) continue;
        const o = (((y % (BAND_ROWS - 1)) + BAND_ROWS - 1) % (BAND_ROWS - 1)) * W + ((x % W) + W) % W;
        pits[o] = Math.min(pits[o], 1 - depth * Math.min(1, k * 2.5));
      }
    }
    for (let x = 0; x < W; x++) pits[(BAND_ROWS - 1) * W + x] = pits[x];
    yield;
    for (let band = 1; band <= Band.Rope; band++) {
      for (let row = 0; row < BAND_ROWS; row++) {
        // (the last row is the first again: round the part it joins up)
        const s = (row % (BAND_ROWS - 1)) / (BAND_ROWS - 1);
        for (let x = 0; x < W; x++) {
          const u = x / W;
          const v = grain(band as Band, u, s) * (band === Band.Cork ? pits[row * W + x] : 1);
          const o = ((band * BAND_ROWS + row) * W + x) * 4;
          d[o] = d[o + 1] = d[o + 2] = srgbByte(v);
        }
      }
      yield;
    }
  });
  return skin;
}
/** How light the grain is at (u along, s round), 0..1. Every pattern repeats exactly across u and s. */
function grain(band: Band, u: number, s: number): number {
  const n = (fu: number, fs: number, seed: number): number => wrapNoise(u * fu, s * fs, fu, fs, seed);
  switch (band) {
    case Band.Cork: {
      // granules, dark pits and filler, and the joins between the cork rings
      let v = 0.84 + 0.16 * n(128, 16, 1) - 0.1 * n(24, 3, 2);
      v *= 1 - 0.15 * smooth(0.6, 0.8, n(64, 8, 4));
      const ring = fract(u * 48);
      v *= ring < 0.04 ? 0.82 : 1;
      return v;
    }
    case Band.Foam:
      // closed-cell foam: a fine even speckle
      return 0.9 + 0.08 * n(384, 48, 5) - 0.05 * n(48, 6, 6);
    case Band.Cane: {
      // fibres along the cane, and the darker mottling of a cane hardened over a flame
      let v = 0.86 + 0.14 * n(6, 56, 7);
      const m = n(20, 4, 8) * 0.6 + n(60, 10, 9) * 0.4;
      v *= 1 - 0.45 * smooth(0.5, 0.72, m);
      return v;
    }
    case Band.Line: {
      // line wound criss-cross on a spool
      const a = Math.abs(fract(u * 120 + s * 7) - 0.5) * 2;
      const b = Math.abs(fract(u * 120 - s * 7) - 0.5) * 2;
      return 0.72 + 0.28 * Math.max(a, b) * (0.85 + 0.15 * n(64, 8, 10));
    }
    case Band.Rope: {
      // three twisted strands, each of fibres
      const st = Math.abs(fract(u * 96 + s * 3) - 0.5) * 2;
      return (0.62 + 0.38 * Math.sqrt(1 - st * st)) * (0.85 + 0.15 * n(256, 6, 11));
    }
    default:
      return 1;
  }
}

// ---------------------------------------------------------------------------
// Making parts
// ---------------------------------------------------------------------------

interface Finish {
  rough: number;
  metal: number;
  col?: C3;
  /** It already has its own picture coordinates (a band of the grain). */
  ownUv?: boolean;
}
/** Readies a part to be joined to the rest: colour, how rough and metallic, picture coordinates, nothing else. */
function finish(g: THREE.BufferGeometry, f: Finish): THREE.BufferGeometry {
  const n = g.getAttribute('position').count;
  if (!g.index) g.setIndex([...Array(n).keys()]);
  const fill = (name: string, size: number, v: number[]): void => {
    const a = new Float32Array(n * size);
    for (let i = 0; i < n; i++) a.set(v, i * size);
    g.setAttribute(name, new THREE.BufferAttribute(a, size));
  };
  if (!g.getAttribute('rm')) fill('rm', 2, [f.rough, f.metal]);
  if (!g.getAttribute('rk')) fill('rk', 1, [0]);
  if (!g.getAttribute('rc')) fill('rc', 2, [0, 0]);
  if (f.col || !g.getAttribute('color')) fill('color', 3, f.col ?? [1, 1, 1]);
  if (!f.ownUv || !g.getAttribute('uv')) fill('uv', 2, PLAIN);
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'uv', 'rm', 'rk', 'rc'].includes(name)) g.deleteAttribute(name);
  g.clearGroups();
  return g;
}

/** One ring of a turned profile: where along, how far out, and its finish. */
interface Row {
  x: number;
  r: number;
  c: C3;
  rough: number;
  metal: number;
  band?: Band;
  /** Part of the blank: kept from thinning away. */
  keep?: boolean;
}
interface SpinOpts {
  nu?: number;
  /** Bumps out from the profile at (x, angle). */
  bump?: (x: number, a: number) => number;
  /** Colour and roughness changes at (x, angle). */
  tint?: (x: number, a: number) => number;
  rough?: (x: number, a: number, r: number) => number;
  /** The middle of the cross-section, off the x axis. */
  centre?: (x: number) => [number, number];
  /** Work the shading out from the shape (for bumpy parts). */
  smoothNormals?: boolean;
}
const CREASE = Math.cos((40 * Math.PI) / 180);
/**
 * A turned shape along x, from a profile of rows (x rising). Two rows at the same x make a step (a shoulder, an end);
 * where the profile turns sharply the shading breaks, as a machined edge does. A row of radius 0 closes an end.
 */
function spin(rows: Row[], o: SpinOpts = {}): THREE.BufferGeometry {
  const nu = o.nu ?? 10;
  // the profile's own normal for each segment, (along, out)
  const segN = (a: Row, b: Row): [number, number] => {
    const dx = b.x - a.x, dr = b.r - a.r, l = Math.hypot(dx, dr) || 1;
    return [-dr / l, dx / l];
  };
  interface Ring { row: Row; n: [number, number]; join: boolean }
  const rings: Ring[] = [];
  // (two rows in the same place change the colour there without a slope between them)
  const same = (a: Row, b: Row): boolean => Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.r - b.r) < 1e-9;
  for (let i = 0; i < rows.length; i++) {
    const L = i > 0 && !same(rows[i - 1], rows[i]) ? segN(rows[i - 1], rows[i]) : null;
    const R = i < rows.length - 1 && !same(rows[i], rows[i + 1]) ? segN(rows[i], rows[i + 1]) : null;
    if (L && R && L[0] * R[0] + L[1] * R[1] < CREASE) {
      rings.push({ row: rows[i], n: L, join: true }, { row: rows[i], n: R, join: true });
    } else {
      const a = L ?? R ?? [1, 0], b = R ?? L ?? [1, 0], l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
      rings.push({ row: rows[i], n: [(a[0] + b[0]) / l, (a[1] + b[1]) / l], join: true });
    }
  }
  const nv = rings.length * (nu + 1);
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), UV = new Float32Array(nv * 2);
  const RM = new Float32Array(nv * 2), RK = new Float32Array(nv), RC = new Float32Array(nv * 2);
  rings.forEach((g, j) => {
    const { row } = g;
    const [cy, cz] = o.centre ? o.centre(row.x) : [0, 0];
    for (let i = 0; i <= nu; i++) {
      const a = (TAU * i) / nu, k = j * (nu + 1) + i;
      const r = row.r > 0 ? row.r + (o.bump ? o.bump(row.x, a) : 0) : 0;
      P.set([row.x, cy + r * Math.cos(a), cz + r * Math.sin(a)], k * 3);
      N.set([g.n[0], g.n[1] * Math.cos(a), g.n[1] * Math.sin(a)], k * 3);
      C.set(mulC(row.c, o.tint ? o.tint(row.x, a) : 1), k * 3);
      const b = row.band ?? Band.Plain;
      UV.set(b === Band.Plain ? PLAIN : [row.x / BAND_U[b], bandV(b, i / nu)], k * 2);
      RM.set([o.rough ? o.rough(row.x, a, row.rough) : row.rough, row.metal], k * 2);
      RK[k] = row.keep ? 1 : 0;
      RC.set([cy, cz], k * 2);
    }
  });
  const idx: number[] = [];
  for (let j = 0; j < rings.length - 1; j++) {
    if (!rings[j].join || same(rings[j].row, rings[j + 1].row)) continue;
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
  g.setAttribute('rm', new THREE.BufferAttribute(RM, 2));
  g.setAttribute('rk', new THREE.BufferAttribute(RK, 1));
  g.setAttribute('rc', new THREE.BufferAttribute(RC, 2));
  g.setIndex(idx);
  if (o.smoothNormals) g.computeVertexNormals();
  return finish(g, { rough: 0, metal: 0, ownUv: true });
}
/** The same, turned about the z axis (a reel's spool) and moved to `at`. */
function spinZ(rows: Row[], at: V3, o: SpinOpts = {}): THREE.BufferGeometry {
  return spin(rows, o).rotateY(-Math.PI / 2).translate(at[0], at[1], at[2]);
}
/** Shorthand for a profile in one finish: [x, r] pairs. */
const prof = (pts: [number, number][], c: C3, rough: number, metal: number, band?: Band): Row[] => pts.map(([x, r]) => ({ x, r, c, rough, metal, band }));

/** A rod between two points, round or flattened (`flat` < 1 squashes it across `across`). */
function bar(a: V3, b: V3, r: number, c: C3, rough: number, metal: number, o: { flat?: number; across?: V3; nu?: number; caps?: boolean } = {}): THREE.BufferGeometry {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(...d);
  const g = tube({
    path: (t) => [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t],
    radius: (_t, ang) => r / Math.hypot(Math.cos(ang), Math.sin(ang) / (o.flat ?? 1)),
    nu: o.nu ?? 6,
    ts: [0, 1],
    caps: o.caps === false ? [0, 0] : [1, 1],
    capLen: Math.min(0.6, (len / r) * 0.2),
    ref: o.across ?? (Math.abs(d[1]) > 0.9 * len ? [1, 0, 0] : [0, 1, 0]),
  });
  return finish(g, { rough, metal, col: c });
}
/** A ring (a torus) in the plane at right angles to `axis` ('x' or 'z'). */
function ring(at: V3, R: number, r: number, axis: 'x' | 'z', c: C3, rough: number, metal: number, segs = 12, inner?: C3): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(R, r, 5, segs);
  if (axis === 'x') g.rotateY(Math.PI / 2);
  if (inner) {
    // the inside of a guide ring is its lining
    const p = g.getAttribute('position'), cols = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const rr = axis === 'x' ? Math.hypot(p.getY(i), p.getZ(i)) : Math.hypot(p.getX(i), p.getY(i));
      cols.set(rr < R - r * 0.2 ? inner : c, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  }
  g.translate(...at);
  return finish(g, { rough, metal, col: inner ? undefined : c });
}

class Parts {
  readonly list: THREE.BufferGeometry[] = [];
  add(...g: THREE.BufferGeometry[]): void {
    this.list.push(...g);
  }
  join(): THREE.BufferGeometry {
    const g = mergeGeometries(this.list);
    if (!g) throw new Error('rod: could not join the parts');
    return g;
  }
}

// ---------------------------------------------------------------------------
// The blank and its guides
// ---------------------------------------------------------------------------

interface BlankLook {
  /** Where the blank leaves the foregrip, and its radius there and at the tip. */
  x0: number;
  r0: number;
  r1: number;
  len: number;
  col: C3;
  rough: number;
  metal: number;
  /** Thread over each guide's feet, and the thin band at each end of a wrap. */
  wrap: C3;
  trim: C3;
}
const blankR = (b: BlankLook, x: number): number => mix(b.r0, b.r1, Math.pow(clamp((x - b.x0) / (b.len - b.x0), 0, 1), 0.85));

/** The blank's profile from the foregrip to the tip, with a thread wrap over each [from, to]. */
function blankRows(b: BlankLook, wraps: [number, number][], tipX: number): Row[] {
  const rows: Row[] = [];
  const plain = (x: number): Row => ({ x, r: blankR(b, x), c: b.col, rough: b.rough, metal: b.metal, keep: true });
  const xs = new Set<number>();
  for (let x = b.x0; x < tipX; x += 0.07) xs.add(x);
  xs.add(tipX);
  const ws = wraps.map(([a, c]): [number, number] => [a, Math.min(c, tipX - 0.003)]).sort((p, q) => p[0] - q[0]);
  for (const w of ws) for (let x = w[0]; x <= w[1]; x += 0.03) xs.add(x);
  const sorted = [...xs].sort((p, q) => p - q).filter((x) => !ws.some((w) => x > w[0] - 0.002 && x < w[1] + 0.002));
  let wi = 0;
  for (const x of [...sorted, Infinity]) {
    while (wi < ws.length && ws[wi][1] < x) {
      const [w0, w1] = ws[wi++];
      // a thread wrap: up a step, the trim band, the thread, the trim band, down again
      const t = 0.0012, wr = (x: number): number => blankR(b, x) + 0.0006;
      const band = (x: number, c: C3, rough: number, metal: number): Row => ({ x, r: wr(x), c, rough, metal, keep: true });
      rows.push(plain(w0), band(w0, b.trim, 0.3, 0.6), band(w0 + t, b.trim, 0.3, 0.6), band(w0 + t, b.wrap, 0.3, 0), band(w1 - t, b.wrap, 0.3, 0), band(w1 - t, b.trim, 0.3, 0.6), band(w1, b.trim, 0.3, 0.6), plain(w1));
    }
    if (x < Infinity) rows.push(plain(x));
  }
  // the end of the blank, closed inside the tip-top
  rows.push({ x: tipX, r: 0, c: b.col, rough: b.rough, metal: b.metal, keep: true });
  return rows;
}

interface GuideLook {
  frame: C3;
  lining: C3;
  /** 1 = on top, -1 = underneath. */
  side: number;
  /** Two feet (a heavy guide) or one. */
  double: boolean;
  /** How stout the frame is (1 = a light rod's). */
  stout?: number;
}
/** A ring guide: the lined ring on its frame, standing `h` off the blank's middle. Returns the stretch its feet cover. */
function ringGuide(P: Parts, b: BlankLook, x: number, r: number, h: number, g: GuideLook): [number, number] {
  const s = g.side, rb = blankR(b, x), tw = (0.0006 + r * 0.13) * Math.sqrt(g.stout ?? 1);
  P.add(ring([x, s * h, 0], r + tw * 0.4, tw, 'x', g.frame, 0.25, 0.85, r > 0.008 ? 14 : 10, g.lining));
  const low = s * (h - r - tw * 0.6), reach = (h - rb) * 0.55 + 0.004;
  // (a frame is pressed from strip: thin seen from the side, broad seen from the front)
  const legR = (0.0003 + h * 0.007) * (g.stout ?? 1);
  const leg = (dx: number): THREE.BufferGeometry =>
    bar([x + dx * 0.15, low, 0], [x + dx, s * (rb + legR * 0.5), 0], legR, g.frame, 0.25, 0.85, { flat: 2.6, across: [0, 0, 1], nu: 4 });
  const foot = (fx: number): THREE.BufferGeometry => bar([fx - 0.006, s * (rb + 0.0002), 0], [fx + 0.006, s * (rb + 0.0002), 0], 0.0007, g.frame, 0.3, 0.8, { flat: 0.5, nu: 4 });
  P.add(leg(-reach), foot(x - reach));
  if (g.double) P.add(leg(reach), foot(x + reach));
  else P.add(bar([x - reach * 0.5, s * (rb + 0.0008), 0], [x - r * 0.1, low, 0], legR * 0.8, g.frame, 0.25, 0.85, { flat: 2.6, across: [0, 0, 1], nu: 4 }));
  return [x - reach - 0.009, x + (g.double ? reach + 0.009 : 0.004)];
}

interface RollerLook {
  frame: C3;
  roller: C3;
  /** Size, times a 50 lb class roller. */
  k: number;
}
/** A roller guide on top of the blank: two side plates, the roller between them, a foot along the blank. Returns the stretch its foot covers. */
function rollerGuide(P: Parts, b: BlankLook, x: number, h: number, o: RollerLook, tip = false): [number, number] {
  const k = o.k, rb = blankR(b, x), rr = 0.0052 * k, rw = 0.011 * k, pt = 0.0014 * k, bw = (tip ? 0.01 : 0.012) * k;
  // the side plates: a tapering web rising from the foot to round ends about the roller's axle
  // (slender, with a hole through: a cast frame, not a slab)
  const shape = new THREE.Shape(), top = rr * 1.15, fwd = tip ? 1.4 : 1;
  shape.moveTo(-bw, 0);
  shape.lineTo(bw * fwd, 0);
  shape.quadraticCurveTo(bw * 0.2 * fwd, h * 0.35, top, h);
  shape.absarc(0, h, top, 0, Math.PI, false);
  shape.quadraticCurveTo(-bw * 0.2, h * 0.35, -bw, 0);
  if (h > rr * 3.2) shape.holes.push(new THREE.Path().absellipse(0, h * 0.36, bw * 0.28, Math.min(h * 0.2, h - rr * 2.6 - h * 0.36), 0, TAU, true));
  for (const zs of [-1, 1]) {
    const g = new THREE.ExtrudeGeometry(shape, { depth: pt, bevelEnabled: false, curveSegments: 4 });
    g.translate(0, 0, -pt / 2).translate(x, rb * 0.5, zs * (rw / 2 + pt / 2 + 0.0006));
    P.add(finish(g, { rough: 0.28, metal: 0.9, col: o.frame }));
  }
  // the roller (grooved for the line) and its axle ends
  P.add(spinZ(prof([[-rw / 2, 0], [-rw / 2, rr], [-rw / 4, rr * 0.9], [0, rr * 0.72], [rw / 4, rr * 0.9], [rw / 2, rr], [rw / 2, 0]], o.roller, 0.2, 0.95), [x, rb * 0.5 + h, 0], { nu: 10 }));
  const az = rw / 2 + pt + 0.0012;
  P.add(spinZ(prof([[-az, 0], [-az, rr * 0.45], [az, rr * 0.45], [az, 0]], o.frame, 0.3, 0.9), [x, rb * 0.5 + h, 0], { nu: 8 }));
  // the foot along the blank (or, at the tip, a sleeve over the blank's end)
  const f0 = x - bw * 1.4, f1 = x + bw * (tip ? 0.6 : 1.4);
  if (tip) P.add(spin(prof([[f0 - 0.02, 0], [f0 - 0.02, rb + 0.0012], [x + bw * 0.5, rb + 0.0016], [x + bw * 0.5, 0]], o.frame, 0.28, 0.9), { nu: 10 }));
  else P.add(bar([f0, rb + 0.0006, 0], [f1, rb + 0.0006, 0], 0.0022 * k, o.frame, 0.28, 0.9, { flat: 0.35, nu: 6 }));
  return [f0 - 0.004, f1 + 0.004];
}

// ---------------------------------------------------------------------------
// The spinning reel (Sandcastle Cays), hung under the rod
// ---------------------------------------------------------------------------

interface SpinReelLook {
  body: C3;
  trim: C3;
  spool: C3;
  line: C3;
  knob: C3;
  /** A round paddle of a knob (small reels) or a long T-bar (big ones). */
  tee: boolean;
}
/** Where its foot sits, in the reel's own units (it was drawn for a rod with the seat here). */
const FOOT: V3 = [0.265, -0.0108, 0];
const REEL_X = 0.252;
const REEL_Y = -0.066;
/** The knob, in the reel's own units. */
const KNOB: V3 = [REEL_X, REEL_Y - 0.044, -0.047];

function spinningReel(o: SpinReelLook): THREE.BufferGeometry {
  const P = new Parts();
  const { body, trim } = o;
  const dark = mixC(body, [0, 0, 0], 0.35);
  const silver = lin(0xc8ccd0);
  // foot on the reel seat, and the stem down to the body
  P.add(bar([0.236, -0.0108, 0], [0.294, -0.0108, 0], 0.0055, body, 0.35, 0.5, { flat: 0.3, across: [0, 1, 0] }));
  P.add(
    finish(
      tube({ path: (t) => [mix(0.264, REEL_X + 0.006, t) - 0.006 * Math.sin(Math.PI * t), mix(-0.012, REEL_Y + 0.014, t), 0], radius: (t, a) => mix(0.0042, 0.0072, t) * (Math.abs(Math.cos(a)) > 0.5 ? 0.6 : 1), nu: 8, ts: [0, 0.3, 0.6, 1], ref: [0, 0, 1] }),
      { rough: 0.35, metal: 0.5, col: body },
    ),
  );
  // the body: the gearbox, rounded, fatter at the back, a trim line round it and a cover on each side
  const bodyRows: Row[] = prof([[REEL_X - 0.027, 0], [REEL_X - 0.026, 0.008], [REEL_X - 0.02, 0.017], [REEL_X - 0.008, 0.0205], [REEL_X + 0.004, 0.02], [REEL_X + 0.011, 0.0175], [REEL_X + 0.016, 0.012], [REEL_X + 0.016, 0]], body, 0.3, 0.5);
  bodyRows[4].c = bodyRows[5].c = trim;
  P.add(spin(bodyRows, { nu: 16 }).scale(1, 1, 0.92).translate(0, REEL_Y, 0));
  P.add(spinZ(prof([[-0.0045, 0], [-0.0035, 0.012], [0, 0.0135], [0, 0]], trim, 0.3, 0.6), [REEL_X - 0.002, REEL_Y, -0.0165], { nu: 12 }));
  P.add(spinZ(prof([[0, 0], [0, 0.0135], [0.0035, 0.012], [0.0045, 0]], dark, 0.3, 0.6), [REEL_X - 0.002, REEL_Y, 0.0165], { nu: 12 }));
  // the rotor: a cup round the back of the spool, two arms, the bail wire and its line roller
  P.add(spin(prof([[0.266, 0], [0.266, 0.011], [0.274, 0.016], [0.282, 0.0225], [0.29, 0.0232], [0.29, 0.0205]], dark, 0.3, 0.55), { nu: 14 }).translate(0, REEL_Y, 0));
  for (const zs of [1, -1]) P.add(bar([0.28, REEL_Y + zs * 0.022, 0], [0.305, REEL_Y + zs * 0.0262, 0], 0.0026, dark, 0.3, 0.55, { nu: 5 }));
  P.add(
    finish(
      tube({
        path: (t) => {
          const a = -Math.PI / 2 + Math.PI * t;
          return [0.305 + 0.005 * Math.sin(Math.PI * t), REEL_Y + 0.0262 * Math.sin(-a), 0.0262 * Math.cos(a) * 1.04];
        },
        radius: () => 0.0011,
        nu: 4,
        ts: [0, 0.12, 0.25, 0.37, 0.5, 0.62, 0.75, 0.87, 1],
        ref: [1, 0, 0],
      }),
      { rough: 0.15, metal: 1, col: silver },
    ),
  );
  P.add(spin(prof([[0.299, 0], [0.299, 0.003], [0.309, 0.003], [0.309, 0]], silver, 0.2, 1), { nu: 6 }).translate(0, REEL_Y + 0.0262, 0));
  // the spool: a skirt, line wound on it, its lip, and the drag knob in front
  const sx0 = 0.288, sx1 = 0.314;
  P.add(
    spin(
      [
        ...prof([[sx0 - 0.004, 0.0222], [sx0, 0.0222], [sx0 + 0.0015, 0.0214], [sx0 + 0.0015, 0.0196]], o.spool, 0.25, 0.7),
        ...prof([[sx0 + 0.0015, 0.0196], [sx1 - 0.0025, 0.0198]], o.line, 0.5, 0, Band.Line),
        ...prof([[sx1 - 0.0025, 0.0198], [sx1 - 0.0025, 0.0215], [sx1 + 0.001, 0.0218], [sx1 + 0.002, 0.0175], [sx1 + 0.002, 0.009]], o.spool, 0.25, 0.7),
        ...prof([[sx1 + 0.002, 0.009], [sx1 + 0.003, 0.0076], [sx1 + 0.004, 0.0076]], trim, 0.3, 0.7),
        ...prof([[sx1 + 0.004, 0.0076], [sx1 + 0.011, 0.0074], [sx1 + 0.0125, 0.006], [sx1 + 0.0125, 0]], dark, 0.45, 0.3),
      ],
      { nu: 16, bump: (x, a) => (x > sx1 + 0.004 && x < sx1 + 0.011 ? 0.0005 * Math.max(0, Math.cos(a * 9)) : 0) },
    ).translate(0, REEL_Y, 0),
  );
  // the handle on the left: hub, crank arm and the knob
  const hx = REEL_X - 0.002, hy = REEL_Y;
  P.add(spinZ(prof([[-0.012, 0], [-0.012, 0.0055], [-0.004, 0.0058], [0, 0.007], [0, 0]], trim, 0.3, 0.75), [hx, hy, -0.02]));
  P.add(bar([hx, hy, -0.033], [hx, hy - 0.044, -0.035], 0.0036, mixC(dark, silver, 0.3), 0.25, 0.8, { flat: 0.4, across: [0, 0, 1], nu: 6 }));
  P.add(bar([hx, KNOB[1], -0.034], [hx, KNOB[1], KNOB[2] + (o.tee ? 0 : 0.002)], 0.0016, silver, 0.25, 0.9, { nu: 5 }));
  if (o.tee) P.add(bar([hx - 0.016, KNOB[1], KNOB[2] - 0.002], [hx + 0.016, KNOB[1], KNOB[2] - 0.002], 0.0062, o.knob, 0.6, 0, { flat: 0.65, across: [0, 0, 1], nu: 8 }));
  else P.add(spinZ(prof([[0, 0], [0, 0.0055], [0.004, 0.0068], [0.014, 0.007], [0.018, 0.0058], [0.019, 0]], o.knob, 0.6, 0), [hx, KNOB[1], -0.039 - 0.019]));
  return P.join();
}

// ---------------------------------------------------------------------------
// The big-game reel (two-speed, lever drag), sitting on top of the rod
// ---------------------------------------------------------------------------

interface BigReelLook {
  /** Side plate radius, the gap between the plates, and how thick each plate is. */
  R: number;
  W: number;
  pt: number;
  /** How full the spool is (radius of the line). */
  full: number;
  gold: C3;
  line: C3;
  /** How long the drag lever is, as a share of R. */
  lever: number;
}
/** Builds it about `c` (the spool's middle); returns the knob of its handle. */
function bigReel(P: Parts, c: V3, seatR: number, o: BigReelLook): THREE.Vector3 {
  const { R, W, pt, gold } = o;
  const black = lin(0x141414), silver = lin(0xc9ccd0), dull = mulC(gold, 0.82);
  const zp = W / 2 + pt;
  const boss = 0.18 * R;
  // the frame and spool in one turning: the handle side's gear boss, its side plate (machined rings on its face, a
  // rounded rim), the spool's flange, the line, the other flange and side plate, and the two-speed button
  const face = (z0: number, sgn: number): Row[] => {
    // from the middle outward on one plate's outer face (sgn = -1 is the handle side)
    const rs: [number, number][] = [[z0, R * 0.58], [z0 + sgn * 0.0012, R * 0.58], [z0 + sgn * 0.0012, R * 0.78], [z0, R * 0.78], [z0, R * 0.9]];
    return prof(sgn < 0 ? rs : rs.reverse(), dull, 0.3, 0.9);
  };
  const rim = (zin: number, zout: number): [number, number][] => {
    const d = Math.sign(zin - zout);
    return [[zout, R * 0.96], [zout + d * 0.0025, R], [zin - d * 0.002, R], [zin, R * 0.965]];
  };
  const rows: Row[] = [
    ...prof([[-zp - boss, 0], [-zp - boss, 0.009 * (R / 0.05)], [-zp - boss * 0.7, R * 0.42], [-zp - 0.003, R * 0.5], [-zp, R * 0.58]], gold, 0.28, 0.9),
    ...face(-zp, -1),
    ...prof(rim(-W / 2, -zp), gold, 0.26, 0.92),
    ...prof([[-W / 2, R * 0.965], [-W / 2, o.full + 0.004], [-W / 2 + 0.003, o.full + 0.004], [-W / 2 + 0.003, o.full]], gold, 0.3, 0.9),
    ...prof([[-W / 2 + 0.003, o.full], [W / 2 - 0.003, o.full]], o.line, 0.45, 0, Band.Line),
    ...prof([[W / 2 - 0.003, o.full], [W / 2 - 0.003, o.full + 0.004], [W / 2, o.full + 0.004], [W / 2, R * 0.965]], gold, 0.3, 0.9),
    ...prof(rim(W / 2, zp).reverse(), gold, 0.26, 0.92),
    ...face(zp, 1),
    ...prof([[zp, R * 0.35], [zp + 0.004, R * 0.3], [zp + 0.004, R * 0.16]], gold, 0.28, 0.9),
    ...prof([[zp + 0.004, R * 0.16], [zp + 0.009, R * 0.14], [zp + 0.01, 0.0]], silver, 0.2, 1),
  ];
  P.add(spinZ(rows, c, { nu: 24 }));
  // the frame between the plates: a gold drum round the back and the bottom, open at the front and top where the
  // line goes on, with a rounded bar along each edge of the opening
  const A0 = (-28 * Math.PI) / 180, A1 = (128 * Math.PI) / 180 - TAU;
  for (const [rs, flip] of [[R * 0.93, false], [R * 0.9, true]] as const) {
    const g = grid({ us: steps(12), vs: [0, 1], pos: (u, v) => { const a = mix(A1, A0, u); return [c[0] + rs * Math.cos(a), c[1] + rs * Math.sin(a), mix(-W / 2, W / 2, v)]; }, flip });
    P.add(finish(g, { rough: 0.26, metal: 0.92, col: flip ? dull : gold }));
  }
  for (const a of [A0, A1]) {
    const rr = R * 0.915;
    P.add(bar([c[0] + rr * Math.cos(a), c[1] + rr * Math.sin(a), -W / 2], [c[0] + rr * Math.cos(a), c[1] + rr * Math.sin(a), W / 2], R * 0.04, gold, 0.26, 0.92, { nu: 8, caps: false }));
  }
  // the foot: a stand from the frame down onto the reel seat, a plate along the seat, and the clamp's two hoods
  const fy = seatR + 0.004;
  P.add(
    finish(
      tube({ path: (t) => [c[0], mix(fy, c[1] - R * 0.7, t), 0], radius: (_t, a) => 1 / Math.hypot(Math.cos(a) / (R * 0.55), Math.sin(a) / (R * 0.2)), nu: 10, ts: [0, 1], ref: [0, 0, 1] }),
      { rough: 0.3, metal: 0.9, col: gold },
    ),
  );
  P.add(bar([c[0] - R * 1.0, fy, 0], [c[0] + R * 1.0, fy, 0], 0.004, gold, 0.3, 0.9, { flat: 0.35, across: [0, 1, 0], nu: 8 }));
  // the drag lever on the handle side: a quadrant marked out on the plate, the lever arm and its knob
  const zl = -zp - 0.003;
  const quad: V3[] = [];
  for (let i = 0; i <= 6; i++) {
    const a = mix(0.55, 1.95, i / 6);
    quad.push([c[0] + R * 0.84 * Math.cos(a), c[1] + R * 0.84 * Math.sin(a), zl + 0.0015]);
  }
  for (let i = 0; i < 6; i++) P.add(bar(quad[i], quad[i + 1], R * 0.05, dull, 0.3, 0.9, { flat: 0.4, across: [0, 0, 1], nu: 5, caps: false }));
  const la = 1.25, lr = R * o.lever;
  const lEnd: V3 = [c[0] + lr * Math.cos(la), c[1] + lr * Math.sin(la), zl - 0.002];
  P.add(bar([c[0], c[1], zl - 0.002], lEnd, R * 0.085, silver, 0.2, 0.95, { flat: 0.35, across: [0, 0, 1], nu: 8 }));
  P.add(spinZ(prof([[0, 0], [0, R * 0.12], [R * 0.25, R * 0.13], [R * 0.32, 0]], black, 0.55, 0), [lEnd[0], lEnd[1], lEnd[2] - R * 0.3]));
  // the handle: crank arm with a counterweight end, and a big rubber power knob
  const ca = -1.2, cl = R * 1.5, zc = -zp - boss - 0.004;
  const kx = c[0] + cl * Math.cos(ca), ky = c[1] + cl * Math.sin(ca);
  P.add(spinZ(prof([[0, 0], [0, R * 0.22], [0.006, R * 0.2], [0.006, 0]], silver, 0.2, 1), [c[0], c[1], zc - 0.002]));
  P.add(bar([c[0] - 0.3 * cl * Math.cos(ca), c[1] - 0.3 * cl * Math.sin(ca), zc - 0.004], [kx, ky, zc - 0.004], R * 0.11, silver, 0.2, 0.95, { flat: 0.3, across: [0, 0, 1], nu: 8 }));
  const kl = R * 0.95, kr = R * 0.24;
  const kz0 = zc - 0.007;
  P.add(spinZ(prof([[0, 0], [0, kr * 0.5], [0.003, kr * 0.5], [0.004, kr * 0.9], [kl * 0.2, kr], [kl * 0.8, kr * 1.02], [kl - 0.003, kr * 0.9], [kl, 0]], black, 0.65, 0), [kx, ky, kz0 - kl], { nu: 12 }));
  // harness lugs on top of both plates, for the clips of a stand-up harness
  for (const zs of [-1, 1]) {
    const a = 1.75;
    P.add(ring([c[0] + (R + 0.004) * Math.cos(a), c[1] + (R + 0.004) * Math.sin(a), zs * (zp - pt * 0.5)], R * 0.16, R * 0.05, 'z', gold, 0.25, 0.9, 10));
  }
  return new THREE.Vector3(kx, ky, kz0 - kl / 2);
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
  reelHandle: THREE.Vector3 | null;
}

/** A knurled ring (a locking nut): ridges round it. */
const knurl = (n: number) => (_x: number, a: number): number => 0.0005 * Math.max(0, Math.cos(a * n));

/** The light rod: a slim spinning rod with split cork grips and a small reel. */
function buildLight(s: RodSpec): Built {
  const P = new Parts();
  const L = s.length, G = 0.0122 * s.thick;
  const cork = lin(0xc49a6c), rubber = lin(0x2a2622), seat = lin(0x1c1f24), chrome = lin(0xbfc4ca), gunmetal = lin(0x5a5e64);
  const b: BlankLook = { x0: 0.52, r0: 0.0056, r1: 0.001, len: L, col: lin(0x1a2a3c), rough: 0.22, metal: 0.35, wrap: lin(0x101214), trim: chrome };
  const gripX = 0.395, buttX = 0.12;
  const handle: Row[] = [
    ...prof([[0, 0], [0, 0.0165], [0.004, 0.0188], [0.012, 0.0192]], rubber, 0.75, 0),
    ...prof([[0.012, 0.0192], [0.05, 0.0196], [buttX, G * 0.9], [0.2, 0.0188], [0.262, 0.0172], [0.27, 0.0165]], cork, 0.85, 0, Band.Cork),
    ...prof([[0.27, 0.0165], [0.276, 0.0165], [0.276, 0.0142]], chrome, 0.25, 0.9),
    // the reel seat: graphite, a sliding hood at the back, a knurled nut in front
    ...prof([[0.276, 0.0142], [0.29, 0.0142], [0.29, 0.0136], [0.356, 0.0136], [0.356, 0.015]], seat, 0.35, 0.2),
    ...prof([[0.356, 0.015], [0.372, 0.0158], [0.372, 0.0176]], gunmetal, 0.3, 0.8),
    ...prof([[0.372, 0.0176], [0.38, 0.0205], [0.386, G], [gripX + 0.045, G], [0.47, 0.0175], [0.505, 0.0128], [0.516, 0.0105]], cork, 0.85, 0, Band.Cork),
    ...prof([[0.516, 0.0105], [0.516, 0.0072], [0.52, 0.0066]], chrome, 0.25, 0.9),
  ];
  P.add(spin(handle, { nu: 14, bump: (x, a) => (x > 0.357 && x < 0.371 ? knurl(14)(x, a) : 0) }));
  const gl: GuideLook = { frame: chrome, lining: lin(0x2a2c30), side: -1, double: false };
  const wraps: [number, number][] = [];
  const GUIDES: [number, number, number, boolean][] = [
    [0.8, 0.0125, 0.058, true],
    [1.05, 0.0085, 0.038, false],
    [1.27, 0.0063, 0.027, false],
    [1.46, 0.005, 0.021, false],
    [1.63, 0.0042, 0.016, false],
    [1.78, 0.0036, 0.013, false],
    [1.9, 0.0032, 0.0105, false],
  ];
  for (const [x, r, h, dbl] of GUIDES) wraps.push(ringGuide(P, b, x, r, h, { ...gl, double: dbl }));
  // the tip-top: a little ring on a tube over the end of the blank
  const tr = 0.0025, th = 0.0048;
  P.add(ring([L + 0.003, -th, 0], tr + 0.0007, 0.0008, 'x', chrome, 0.25, 0.85, 10, gl.lining));
  P.add(spin(prof([[L - 0.012, 0], [L - 0.012, b.r1 + 0.0007], [L + 0.001, b.r1 + 0.0009], [L + 0.001, 0]], chrome, 0.25, 0.9), { nu: 8 }));
  P.add(bar([L - 0.004, -b.r1, 0], [L + 0.002, -th + tr, 0], 0.0006, chrome, 0.25, 0.9, { nu: 4 }));
  wraps.push([L - 0.022, L - 0.012]);
  // the hook keeper, just ahead of the foregrip
  P.add(ring([0.55, -0.0072, 0], 0.0026, 0.0006, 'z', chrome, 0.25, 0.9, 8));
  wraps.push([0.538, 0.548]);
  P.add(spin(blankRows(b, wraps, L - 0.001), { nu: 8 }));
  // the reel, hung from the seat
  const reelHandle = hangReel(P, 1.25, [0.323, -0.0138, 0], { body: lin(0x8c9096), trim: lin(0xb89a5e), spool: lin(0xb6bbc1), line: lin(0x9cc08e), knob: lin(0x2a2a2c), tee: false });
  return { geo: P.join(), gripX, buttX, bendFrom: b.x0, tipX: L + 0.003, tipY: -th, reelHandle };
}

/** Grows the Sandcastle reel about its foot and hangs it from the seat at `foot`; returns its knob. */
function hangReel(P: Parts, k: number, foot: V3, look: SpinReelLook): THREE.Vector3 {
  const g = spinningReel(look);
  g.translate(-FOOT[0], -FOOT[1], -FOOT[2]).scale(k, k, k).translate(...foot);
  P.add(g);
  return new THREE.Vector3(...KNOB).sub(new THREE.Vector3(...FOOT)).multiplyScalar(k).add(new THREE.Vector3(...foot));
}

/** The boat rod: a stout inshore spinning rod, black foam grips, an aluminium seat, anodised guides, a big reel. */
function buildBoat(s: RodSpec): Built {
  const P = new Parts();
  const L = s.length, G = 0.0122 * s.thick;
  const foam = lin(0x1d1d1f), rubber = lin(0x1a1818), anod = lin(0x3a4654), gold = lin(0xc9a045), steel = lin(0x9ea4aa);
  const b: BlankLook = { x0: 0.607, r0: 0.0078, r1: 0.0016, len: L, col: lin(0x23302a), rough: 0.2, metal: 0.3, wrap: lin(0x0e0f10), trim: gold };
  const gripX = 0.445, buttX = 0.13;
  const handle: Row[] = [
    ...prof([[0, 0], [0, 0.017], [0.004, 0.021], [0.016, 0.0225]], rubber, 0.8, 0),
    ...prof([[0.016, 0.0225], [0.05, 0.0232], [buttX, G * 0.9], [0.24, 0.0232], [0.292, 0.0205], [0.3, 0.019]], foam, 0.8, 0, Band.Foam),
    // a grey band through the rear grip, and the aluminium seat with its two knurled rings
    ...prof([[0.3, 0.019], [0.3, 0.0172], [0.31, 0.0172], [0.31, 0.0195], [0.325, 0.0198], [0.325, 0.0165]], anod, 0.3, 0.85),
    ...prof([[0.325, 0.0165], [0.405, 0.0165]], steel, 0.32, 0.85),
    ...prof([[0.405, 0.0165], [0.405, 0.0198], [0.42, 0.0195], [0.42, 0.019]], anod, 0.3, 0.85),
    ...prof([[0.42, 0.019], [0.43, 0.0235], [0.437, G], [gripX + 0.05, G], [0.53, 0.0225], [0.585, 0.0158], [0.6, 0.0135]], foam, 0.8, 0, Band.Foam),
    ...prof([[0.6, 0.0135], [0.6, 0.0092], [0.607, 0.0088]], gold, 0.25, 0.9),
  ];
  P.add(spin(handle, { nu: 14, bump: (x, a) => ((x > 0.31 && x < 0.325) || (x > 0.405 && x < 0.42) ? knurl(16)(x, a) : 0) }));
  const gl: GuideLook = { frame: lin(0x30363e), lining: lin(0x8e9296), side: -1, double: true, stout: 1.3 };
  const wraps: [number, number][] = [];
  const GUIDES: [number, number, number][] = [
    [0.86, 0.015, 0.064],
    [1.12, 0.0105, 0.044],
    [1.35, 0.0078, 0.032],
    [1.55, 0.0062, 0.025],
    [1.73, 0.0052, 0.02],
    [1.88, 0.0045, 0.016],
    [2.02, 0.004, 0.013],
  ];
  for (const [x, r, h] of GUIDES) wraps.push(ringGuide(P, b, x, r, h, gl));
  const tr = 0.0032, th = 0.0065;
  P.add(ring([L + 0.003, -th, 0], tr + 0.0008, 0.0009, 'x', gl.frame, 0.25, 0.85, 10, gl.lining));
  P.add(spin(prof([[L - 0.015, 0], [L - 0.015, b.r1 + 0.0008], [L + 0.001, b.r1 + 0.001], [L + 0.001, 0]], gl.frame, 0.25, 0.9), { nu: 8 }));
  P.add(bar([L - 0.005, -b.r1, 0], [L + 0.002, -th + tr, 0], 0.0008, gl.frame, 0.25, 0.9, { nu: 4 }));
  wraps.push([L - 0.026, L - 0.015]);
  P.add(ring([0.64, -0.0098, 0], 0.0032, 0.0007, 'z', steel, 0.25, 0.9, 8));
  wraps.push([0.627, 0.638]);
  P.add(spin(blankRows(b, wraps, L - 0.001), { nu: 8 }));
  const reelHandle = hangReel(P, 1.65, [0.365, -0.0172, 0], { body: lin(0x17181a), trim: gold, spool: lin(0xb08a3a), line: lin(0xb8c24a), knob: lin(0x1c1c1e), tee: true });
  return { geo: P.join(), gripX, buttX, bendFrom: b.x0, tipX: L + 0.003, tipY: -th, reelHandle };
}

/** The big-game rod: stand-up tackle with a gimbal butt, roller guides on top and a gold lever-drag reel. */
function buildBigGame(s: RodSpec): Built {
  const P = new Parts();
  const L = s.length, G = 0.0122 * s.thick;
  const foam = lin(0x181819), alu = lin(0xb4b8bc), gold = lin(0xd6a035), black = lin(0x121212);
  const b: BlankLook = { x0: 0.738, r0: 0.0118, r1: 0.004, len: L, col: lin(0x0f1012), rough: 0.18, metal: 0.25, wrap: lin(0x0b0b0c), trim: gold };
  const gripX = 0.5, buttX = 0.13, cx = 0.37, seatR = 0.0175;
  const handle: Row[] = [
    // the gimbal: an aluminium cap, slotted across to sit on the pin of a belt or a chair
    ...prof([[0, 0], [0, 0.017], [0.003, 0.0205], [0.035, 0.0205]], alu, 0.3, 0.9),
    ...prof([[0.035, 0.0205], [0.035, 0.024], [0.045, 0.026], [buttX, G * 0.9], [0.235, 0.026], [0.245, 0.0235], [0.245, 0.021]], foam, 0.8, 0, Band.Foam),
    ...prof([[0.245, 0.021], [0.285, 0.021], [0.285, 0.0225]], alu, 0.3, 0.9),
    // the seat: gold, a knurled ring at each end and a hood over each end of the reel's foot
    ...prof([[0.285, 0.0225], [0.305, 0.0225], [0.305, seatR], [cx - 0.058, seatR], [cx - 0.058, seatR + 0.004], [cx - 0.044, seatR + 0.004], [cx - 0.044, seatR], [cx + 0.044, seatR], [cx + 0.044, seatR + 0.004], [cx + 0.058, seatR + 0.004], [cx + 0.058, seatR], [0.435, seatR], [0.435, 0.0225], [0.455, 0.0225], [0.455, 0.0235]], gold, 0.28, 0.9),
    ...prof([[0.455, 0.0235], [0.468, 0.03], [0.475, G], [gripX + 0.07, G], [0.64, 0.028], [0.71, 0.0195], [0.73, 0.0175]], foam, 0.8, 0, Band.Foam),
    ...prof([[0.73, 0.0175], [0.73, 0.0132], [0.738, 0.0128]], gold, 0.25, 0.92),
  ];
  P.add(spin(handle, { nu: 16, bump: (x, a) => ((x > 0.285 && x < 0.305) || (x > 0.435 && x < 0.455) ? knurl(18)(x, a) : 0) }));
  gimbalSlots(P, [0, 0, 0], [1, 0, 0], 0.0205, black);
  const wraps: [number, number][] = [];
  const rl: RollerLook = { frame: lin(0xc8ccd2), roller: lin(0xe0e2e4), k: 1 };
  wraps.push(rollerGuide(P, b, 0.88, 0.034, rl));
  wraps.push(rollerGuide(P, b, 1.11, 0.028, { ...rl, k: 0.9 }));
  const gl: GuideLook = { frame: lin(0xc8ccd2), lining: lin(0x6e7276), side: 1, double: true, stout: 1.8 };
  for (const [x, r, h] of [[1.33, 0.0078, 0.024], [1.52, 0.0068, 0.02], [1.69, 0.006, 0.017], [1.83, 0.0054, 0.015]] as [number, number, number][]) wraps.push(ringGuide(P, b, x, r, h, gl));
  const tipH = 0.016, tipR = 0.0052 * 0.95;
  wraps.push(rollerGuide(P, b, L - 0.008, tipH, { ...rl, k: 0.95 }, true));
  P.add(spin(blankRows(b, wraps, L - 0.001), { nu: 10 }));
  const reelHandle = bigReel(P, [cx, seatR + 0.012 + 0.048, 0], seatR, { R: 0.048, W: 0.074, pt: 0.009, full: 0.04, gold, line: lin(0x2f73c8), lever: 1.0 });
  return { geo: P.join(), gripX, buttX, bendFrom: b.x0, tipX: L - 0.008 + tipR * 0.6, tipY: blankR(b, L) * 0.5 + tipH + tipR * 0.8, reelHandle };
}

/** The slot across a gimbal's end, at `at`, facing back along -dir. */
function gimbalSlots(P: Parts, at: V3, dir: V3, r: number, c: C3): void {
  for (const ang of [0, Math.PI / 2]) {
    const u: V3 = [0, Math.cos(ang), Math.sin(ang)];
    const p = (k: number): V3 => [at[0] - dir[0] * 0.0004 + u[0] * k, at[1] - dir[1] * 0.0004 + u[1] * k, at[2] + u[2] * k];
    P.add(bar(p(-r * 0.8), p(r * 0.8), 0.0022, c, 0.6, 0.2, { flat: 0.35, across: dir, nu: 4 }));
  }
}

/** The fighting-chair rod: a bent aluminium butt, a heavy foregrip, gold rollers all the way up and a huge reel. */
function buildChair(s: RodSpec): Built {
  const P = new Parts();
  const L = s.length, G = 0.0122 * s.thick;
  const hyp = lin(0x161617), alu = lin(0xc2c6ca), gold = lin(0xd9a238), black = lin(0x101010), rubber = lin(0x1c1b1a);
  const b: BlankLook = { x0: 0.91, r0: 0.0142, r1: 0.0048, len: L, col: lin(0xe9e6de), rough: 0.2, metal: 0.05, wrap: lin(0x0d0d0e), trim: gold };
  const gripX = 0.63, buttX = 0.32, cx = 0.48, seatR = 0.02;
  // The bent butt: straight from the gimbal, curving at the reel so the rod above points lower than the butt.
  // It ends on the axis at BX, heading along +x; its gimbal end is at the origin's x, below the axis.
  const BX = 0.37, BEND = 0.21, BR = 0.16, br = 0.0215;
  const a1: [number, number] = [BX - BR * Math.sin(BEND), -BR + BR * Math.cos(BEND)];
  const straight = a1[0] / Math.cos(BEND);
  const E: [number, number] = [a1[0] - straight * Math.cos(BEND), a1[1] - straight * Math.sin(BEND)];
  const arc = BR * BEND, total = straight + arc;
  const along = (d: number): V3 => {
    if (d <= straight) return [E[0] + d * Math.cos(BEND), E[1] + d * Math.sin(BEND), 0];
    const ang = BEND * (1 - (d - straight) / arc);
    return [BX - BR * Math.sin(ang), -BR + BR * Math.cos(ang), 0];
  };
  // a rubber sleeve on the butt where the lower hand goes, ridged
  const s0 = straight * 0.5, s1 = straight * 0.96;
  const sleeve = (d: number): number => (d > s0 && d < s1 ? G * 0.9 - 0.0015 + 0.0015 * Math.abs(Math.sin(((d - s0) / 0.015) * Math.PI)) : 0);
  const ts = [0, 0.004, 0.03];
  for (let d = 0.04; d < total; d += 0.025) ts.push(d);
  for (let d = s0; d <= s1; d += 0.005) ts.push(d);
  ts.push(s0 - 0.001, s0 + 0.001, s1 - 0.001, s1 + 0.001, total);
  const tsU = [...new Set(ts.map((d) => Math.round(clamp(d, 0, total) * 1e5) / 1e5))].sort((p, q) => p - q);
  P.add(
    finish(
      tube({
        path: (t) => along(t * total),
        radius: (t) => {
          const d = t * total;
          return Math.max(br + (d < 0.03 ? 0.0012 : 0), sleeve(d));
        },
        nu: 12,
        ts: tsU.map((d) => Math.min(1, d / total)),
        caps: [2, 0],
        capLen: 0.15,
        ref: [0, 0, 1],
        col: (t) => {
          const d = t * total;
          return sleeve(d) > 0 ? rubber : d < 0.03 ? mulC(alu, 0.9) : alu;
        },
      }),
      { rough: 0.3, metal: 0.9 },
    ),
  );
  {
    // (the sleeve is rubber, not metal)
    const g = P.list[P.list.length - 1], pos = g.getAttribute('position'), rm = g.getAttribute('rm');
    const x0 = along(s0)[0] - 0.001, x1 = along(s1)[0] + 0.001;
    for (let i = 0; i < pos.count; i++) if (pos.getX(i) > x0 && pos.getX(i) < x1) rm.setXY(i, 0.85, 0);
  }
  gimbalSlots(P, [E[0], E[1], 0], [Math.cos(BEND), Math.sin(BEND), 0], br + 0.0012, black);
  const handle: Row[] = [
    ...prof([[BX - 0.004, 0], [BX - 0.004, br], [0.385, br], [0.385, 0.0255]], alu, 0.3, 0.9),
    ...prof([[0.385, 0.0255], [0.405, 0.0255], [0.405, seatR], [cx - 0.07, seatR], [cx - 0.07, seatR + 0.005], [cx - 0.055, seatR + 0.005], [cx - 0.055, seatR], [cx + 0.055, seatR], [cx + 0.055, seatR + 0.005], [cx + 0.07, seatR + 0.005], [cx + 0.07, seatR], [0.565, seatR], [0.565, 0.0255], [0.585, 0.0255], [0.585, 0.026]], gold, 0.28, 0.9),
    // the foregrip, shaped for two hands: full where his hand goes, a waist, a second swell, a long taper
    ...prof([[0.585, 0.026], [0.6, 0.031], [0.612, G], [gripX + 0.04, G], [0.72, G * 0.9], [0.78, G * 0.95], [0.84, G * 0.86], [0.885, 0.022], [0.9, 0.02]], hyp, 0.75, 0, Band.Foam),
    ...prof([[0.9, 0.02], [0.9, 0.016], [0.91, 0.0152]], gold, 0.25, 0.92),
  ];
  P.add(spin(handle, { nu: 14, bump: (x, a) => ((x > 0.385 && x < 0.405) || (x > 0.565 && x < 0.585) ? knurl(14)(x, a) : 0) }));
  const wraps: [number, number][] = [];
  const rl: RollerLook = { frame: gold, roller: lin(0xd8dadc), k: 1.3 };
  const ROLLERS: [number, number, number][] = [
    [1.04, 0.05, 1.35],
    [1.25, 0.04, 1.25],
    [1.44, 0.033, 1.15],
    [1.61, 0.028, 1.1],
    [1.76, 0.024, 1.05],
    [1.9, 0.021, 1.0],
    [2.02, 0.019, 0.95],
  ];
  for (const [x, h, k] of ROLLERS) wraps.push(rollerGuide(P, b, x, h, { ...rl, k }));
  const tipH = 0.019, tipK = 1.05, tipR = 0.0052 * tipK;
  wraps.push(rollerGuide(P, b, L - 0.01, tipH, { ...rl, k: tipK }, true));
  P.add(spin(blankRows(b, wraps, L - 0.001), { nu: 10 }));
  const R = 0.064;
  const reelHandle = bigReel(P, [cx, seatR + 0.014 + R, 0], seatR, { R, W: 0.13, pt: 0.012, full: 0.056, gold, line: lin(0x3c5c3e), lever: 1.15 });
  return { geo: P.join(), gripX, buttX, bendFrom: b.x0, tipX: L - 0.01 + tipR * 0.6, tipY: blankR(b, L) * 0.5 + tipH + tipR * 0.8, reelHandle };
}

/** The cane pole (the raft game's rod): a cut cane with its knuckles, a slight crook, worn varnish and a rope grip. */
function buildCane(s: RodSpec): Built {
  const P = new Parts();
  const L = s.length;
  const cane = lin(0xc9a55a), knuckle = lin(0x8a6a3a), rope = lin(0xb8a27a), green = lin(0xa9a455);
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
  for (let x = G0; x <= G1 + 1e-9; x += PITCH / 3) xs.add(Math.round(x * 1e5) / 1e5);
  for (const n of nodes) for (const d of [-0.016, -0.008, -0.003, 0, 0.003, 0.008, 0.016]) xs.add(Math.round((n + d) * 1e5) / 1e5);
  for (let x = G1 + 0.04; x < L; x += 0.09) xs.add(Math.round(x * 1e5) / 1e5);
  xs.add(L - 0.002);
  const sorted = [...xs].filter((x) => x >= 0 && x <= L).sort((p, q) => p - q);
  const inGrip = (x: number): boolean => x >= G0 && x <= G1;
  const rows: Row[] = [{ x: 0, r: 0, c: mulC(cane, 1.15), rough: 0.8, metal: 0 }];
  for (const x of sorted) {
    if (inGrip(x)) rows.push({ x, r: caneR(x) + 0.0045, c: rope, rough: 0.95, metal: 0, band: Band.Rope });
    else rows.push({ x, r: caneR(x) * (1 + 0.14 * nodeAt(x)) * (x < 0.004 ? 0.96 : 1), c: mixC(mixC(cane, knuckle, nodeAt(x) * 0.85), green, 0.3 * smooth(0.45, 1, x / L)), rough: 0.35, metal: 0, band: Band.Cane, keep: x > G1 });
  }
  rows.push({ x: L - 0.002, r: 0, c: cane, rough: 0.5, metal: 0, keep: true });
  P.add(
    spin(rows, {
      nu: 10,
      centre,
      bump: (x, a) => {
        if (!inGrip(x)) return 0;
        // the rope wound round in a spiral, a turn every PITCH
        const f = fract((x - G0) / PITCH - a / TAU);
        return 0.0014 * Math.sqrt(Math.max(0, 1 - (2 * f - 1) * (2 * f - 1)));
      },
      // the varnish worn off where hands go, and in patches near the butt
      rough: (x, a, r) => (inGrip(x) ? r : r + 0.4 * smooth(0.55, 0.75, wrapNoise(x * 9, (a / TAU) * 3, 1000, 3, 21)) * (1 - smooth(0.6, 1.6, x))),
      tint: (x, a) => (inGrip(x) ? 1 : 1 + 0.12 * smooth(0.55, 0.75, wrapNoise(x * 9, (a / TAU) * 3, 1000, 3, 21)) * (1 - smooth(0.6, 1.6, x))),
      smoothNormals: true,
    }),
  );
  // a whipping of cord at each end of the rope, the line tied on at the tip and a few turns of it down the pole
  const [ty, tz] = centre(L);
  for (const [x0, x1] of [[G0 - 0.012, G0 + 0.004], [G1 - 0.004, G1 + 0.012]]) {
    P.add(spin(prof([[x0, 0], [x0, caneR(x0) + 0.0054], [x1, caneR(x1) + 0.0054], [x1, 0]], mulC(rope, 0.7), 0.95, 0, Band.Rope), { nu: 10, centre }));
  }
  const line = lin(0xd8dccc);
  P.add(spin(prof([[L - 0.05, 0], [L - 0.05, caneR(L - 0.05) + 0.0007], [L - 0.03, caneR(L - 0.03) + 0.0007], [L - 0.03, 0]], line, 0.4, 0, Band.Line), { nu: 8, centre }));
  P.add(ring([L + 0.002, ty - 0.0035, tz], 0.0042, 0.0012, 'x', rope, 0.9, 0, 8));
  return { geo: P.join(), gripX: 0.36, buttX: 0.12, bendFrom: 0.55, tipX: L + 0.002, tipY: ty - 0.0035 - 0.004, reelHandle: null };
}

// ---------------------------------------------------------------------------

const BUILD: Record<RodId, (s: RodSpec) => Built> = { cane: buildCane, light: buildLight, boat: buildBoat, biggame: buildBigGame, chair: buildChair };
const cache = new Map<RodId, Built>();
const viewport = new THREE.Vector4();

/** A new rod of the given kind (the shape is shared between rods of a kind; each has its own bend). */
export function createRod(id: RodId): RodModel {
  const spec = RODS[id];
  let b = cache.get(id);
  if (!b) {
    b = BUILD[id](spec);
    cache.set(id, b);
  }
  const built = b;
  const u: RodUniforms = { uBend: { value: 0 }, uBendFrom: { value: built.bendFrom }, uBendLen: { value: spec.length - built.bendFrom }, uBendPhi: { value: spec.bend }, uViewH: { value: 720 } };
  const mesh = new THREE.Mesh(built.geo, rodMaterial(u));
  mesh.name = `rod-${id}`;
  mesh.frustumCulled = false; // it bends in the drawing program, so its box on file is not where it is drawn
  mesh.castShadow = true;
  mesh.customDepthMaterial = rodDepth(u);
  // (how tall the picture being drawn is, for keeping the blank a dot or so wide)
  mesh.onBeforeRender = (renderer) => {
    u.uViewH.value = Math.max(1, renderer.getCurrentViewport(viewport).w);
  };
  const group = new THREE.Group();
  group.name = `rod:${id}`;
  group.add(mesh);
  const tmp = new THREE.Vector2();
  return {
    id,
    spec,
    group,
    gripX: built.gripX,
    buttX: built.buttX,
    reelHandle: built.reelHandle,
    reelOnTop: spec.reelOnTop,
    triangles: triangles(built.geo),
    setBend(amount: number) {
      u.uBend.value = clamp(amount, -1, 1.15);
    },
    tipLocal(out = new THREE.Vector3()) {
      bentPoint(built.tipX, built.tipY, u.uBend.value, built.bendFrom, spec.length - built.bendFrom, spec.bend, tmp);
      return out.set(tmp.x, tmp.y, 0);
    },
  };
}
