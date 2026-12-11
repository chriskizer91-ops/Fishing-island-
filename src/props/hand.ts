/**
 * The hand that picks the fish up, modelled as one piece (owner, 2026-12-11: "a single hand, modelled, with
 * individual fingers"). Matched to the left hand in his video, reference/videos/catch-landing.mp4: a dark fingerless
 * glove over the palm, the back and the first bone of each finger, the thumb and the fingertips bare.
 *
 * How it is made: the hand is sculpted as a smooth solid (a signed distance field: palm, the pads at the base of the
 * thumb and the little finger, knuckles, finger bones, thumb and wrist, blended into one another), the glove is a thin
 * layer over it that stops partway up each finger, and the surface is cut out of that solid as a mesh. A skeleton of
 * sixteen bones (the wrist, three for each finger, three for the thumb) bends the skin at every joint.
 *
 * Hand space, at rest: the wrist at the origin, the fingers pointing along -z, the back of the hand up (+y), the palm
 * down (-y). It is a left hand: the thumb is on the +x side.
 */
import * as THREE from 'three';

/** Bend at each joint, in radians. Positive closes the hand. */
export interface HandPose {
  /** Index, middle, ring, little: [knuckle, middle joint, end joint, spread (+ away from the middle finger)]. */
  fingers: [number, number, number, number][];
  /** [across the palm at its base, out from the palm at its base, knuckle, end joint, turn of the thumb about itself] */
  thumb: [number, number, number, number, number];
}

interface Bone3 { base: THREE.Vector3; dirs: THREE.Vector3[]; lens: number[]; radii: number[] }

// ---------------------------------------------------------------------------------------------------------------
// The sculpt (metres)
// ---------------------------------------------------------------------------------------------------------------
const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const yawDir = (yaw: number, pitch = 0): THREE.Vector3 => V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));

/** Index to little: where the knuckle is, which way the finger points, its three bones, its radius at each joint. */
const FINGERS: Bone3[] = [
  { base: V(0.03, 0.0, -0.093), dirs: [], lens: [0.042, 0.024, 0.019], radii: [0.0097, 0.0089, 0.0081, 0.0071] },
  { base: V(0.0095, 0.0015, -0.099), dirs: [], lens: [0.046, 0.027, 0.02], radii: [0.0101, 0.0093, 0.0084, 0.0073] },
  { base: V(-0.0105, 0.0, -0.095), dirs: [], lens: [0.044, 0.026, 0.02], radii: [0.0095, 0.0087, 0.0079, 0.0069] },
  { base: V(-0.0295, -0.003, -0.085), dirs: [], lens: [0.034, 0.019, 0.017], radii: [0.0083, 0.0076, 0.0069, 0.0061] },
];
const FINGER_YAW = [0.11, 0.0, -0.1, -0.22];
FINGERS.forEach((f, i) => { f.dirs = [0, 1, 2].map(() => yawDir(FINGER_YAW[i], -0.02)); });
/** The thumb: its bone in the palm, then its two bones that show. */
const THUMB: Bone3 = {
  base: V(0.021, -0.011, -0.024),
  dirs: [V(0.6, -0.32, -0.73).normalize(), V(0.42, -0.26, -0.87).normalize(), V(0.36, -0.24, -0.9).normalize()],
  lens: [0.047, 0.033, 0.028],
  radii: [0.0135, 0.0114, 0.0104, 0.0088],
};
/** Which way the pad of the thumb faces at rest (toward the fingers and down). */
const THUMB_PAD = V(-0.72, -0.62, -0.3).normalize();
const GLOVE = 0.0016; // how thick the glove is
const HEM_FINGER = 0.78; // how far up the first bone of each finger the glove reaches
const HEM_THUMB = 0.55; // how far up the thumb's first showing bone

const smin = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** A tapered rod from a to a + dir*len, flattened top to bottom (`flat` < 1). Returns distance; `seg.t` the way along. */
const segT = { t: 0, side: 0 };
function rod(px: number, py: number, pz: number, a: THREE.Vector3, d: THREE.Vector3, len: number, ra: number, rb: number, flat: number): number {
  const vx = px - a.x, vy = py - a.y, vz = pz - a.z;
  let s = vx * d.x + vy * d.y + vz * d.z;
  segT.t = s / len;
  s = Math.max(0, Math.min(len, s));
  const u = s / len;
  // the back of a finger is flatter than its pad; it is slimmer between the joints than at them
  const oyRaw = vy - d.y * s;
  const oy = oyRaw / (oyRaw > 0 ? flat * 0.92 : Math.min(1, flat * 1.1));
  const ox = vx - d.x * s, oz = vz - d.z * s;
  const waist = 1 - 0.035 * Math.sin(Math.PI * u);
  return Math.sqrt(ox * ox + oy * oy + oz * oz) - (ra + (rb - ra) * u) * waist;
}
function ellipsoid(px: number, py: number, pz: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number): number {
  const x = (px - cx) / rx, y = (py - cy) / ry, z = (pz - cz) / rz;
  return (Math.sqrt(x * x + y * y + z * z) - 1) * Math.min(rx, ry, rz);
}

/** Where on the hand the nearest surface belongs: 0 the palm and wrist, 1..4 a finger, 5 the thumb; which bone; how far along it. */
const near = { part: 0, bone: 0, t: 0 };
const joints: THREE.Vector3[][] = [];
function jointsOf(b: Bone3): THREE.Vector3[] {
  const j = [b.base.clone()];
  for (let i = 0; i < 3; i++) j.push(j[i].clone().addScaledVector(b.dirs[i], b.lens[i]));
  return j;
}
FINGERS.forEach((f) => joints.push(jointsOf(f)));
joints.push(jointsOf(THUMB));
const ALL = [...FINGERS, THUMB];

/** The palm and wrist alone (gloved). */
function palmDist(x: number, y: number, z: number): number {
  // the palm: a rounded slab, narrower toward the wrist, its back gently arched
  const cz = -0.051, hz = 0.046;
  const along = Math.min(1, Math.max(0, (cz + hz - z) / (2 * hz))); // 0 at the wrist end, 1 at the knuckles
  const hw = 0.035 + 0.007 * along;
  const qx = Math.abs(x - 0.001) - (hw - 0.011), qy = Math.abs(y + 0.003 + 0.005 * ((x / 0.042) ** 2)) - (0.0125 - 0.011), qz = Math.abs(z - cz) - (hz - 0.011);
  const box = Math.sqrt(Math.max(qx, 0) ** 2 + Math.max(qy, 0) ** 2 + Math.max(qz, 0) ** 2) + Math.min(Math.max(qx, qy, qz), 0) - 0.011;
  let d = box;
  // the pads: under the thumb (big) and along the little-finger edge
  d = smin(d, ellipsoid(x, y, z, 0.022, -0.012, -0.036, 0.018, 0.0125, 0.029), 0.012);
  d = smin(d, ellipsoid(x, y, z, -0.029, -0.008, -0.047, 0.012, 0.0105, 0.033), 0.01);
  // a pad along the base of the fingers on the palm side
  d = smin(d, ellipsoid(x, y, z, 0.0, -0.009, -0.088, 0.04, 0.009, 0.012), 0.008);
  // the knuckles on the back
  for (const f of FINGERS) d = smin(d, ellipsoid(x, y, z, f.base.x, f.base.y + 0.0045, f.base.z + 0.003, 0.0085, 0.008, 0.009), 0.006);
  // the wrist, going on into the sleeve: an oval rod
  {
    const wz = Math.min(0.075, Math.max(0, z)), ox = x / 0.031, oy = (y + 0.003) / 0.021, oz = (z - wz) / 0.031;
    d = smin(d, (Math.sqrt(ox * ox + oy * oy + oz * oz) - 1) * 0.021, 0.022);
  }
  return d;
}

/** The whole hand, glove included; `near` says what the point is closest to. */
function handDist(x: number, y: number, z: number): number {
  const palm = palmDist(x, y, z) - GLOVE;
  near.part = 0; near.bone = 0; near.t = 0;
  // fingers: each a chain of three rods; separate from one another (no blending between fingers, only into the palm)
  let best = 1e9;
  for (let f = 0; f < 5; f++) {
    const b = ALL[f], J = joints[f], thumb = f === 4;
    const first = thumb ? 0 : 0;
    for (let i = first; i < 3; i++) {
      const flat = thumb ? 0.9 : 0.86;
      let d = rod(x, y, z, J[i], b.dirs[i], b.lens[i], b.radii[i], b.radii[i + 1], flat);
      const t = segT.t;
      // the glove: the palm-bone of the thumb, and the first showing bone of each up to its hem; a small rolled hem there
      const hem = thumb ? (i === 0 ? 2 : i === 1 ? HEM_THUMB : -1) : (i === 0 ? HEM_FINGER : -1);
      if (hem > 0) {
        const on = 1 - smoothstep(hem - 0.03, hem + 0.03, t);
        d -= GLOVE * on;
      }
      // the finger nail: a slight flat on top of the last bone
      if (i === 2) {
        const top = (y - (J[2].y + b.dirs[2].y * t * b.lens[2])) / b.radii[3];
        if (top > 0.55 && t > 0.3) d += (top - 0.55) * 0.0012;
      }
      // the joint knuckles, a little proud on the back
      if (i > 0 && !thumb) {
        const kx = x - J[i].x, ky = y - (J[i].y + b.radii[i] * 0.28), kz = z - J[i].z;
        d = smin(d, Math.sqrt(kx * kx + ky * ky * 1.6 + kz * kz * 1.3) - b.radii[i] * 0.74, 0.005);
      }
      if (d < best) { best = d; near.part = f + 1; near.bone = i; near.t = t; }
    }
  }
  const k = near.part === 5 ? 0.016 : 0.0085;
  if (palm < best + k) {
    const out = smin(palm, best, k);
    if (palm < best) { near.part = 0; near.bone = 0; near.t = 0; }
    return out;
  }
  return best;
}

// ---------------------------------------------------------------------------------------------------------------
// Cutting the surface out of the solid (surface nets), and binding it to the bones
// ---------------------------------------------------------------------------------------------------------------
function* geometrySteps(cell: number): Generator<void, { geo: THREE.BufferGeometry; part: Uint8Array; bone: Uint8Array; t: Float32Array }> {
  const x0 = -0.058, x1 = 0.1, y0 = -0.06, y1 = 0.03, z0 = -0.215, z1 = 0.068;
  const nx = Math.ceil((x1 - x0) / cell) + 1, ny = Math.ceil((y1 - y0) / cell) + 1, nz = Math.ceil((z1 - z0) / cell) + 1;
  const field = new Float32Array(nx * ny * nz);
  const at = (i: number, j: number, k: number): number => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) field[at(i, j, k)] = handDist(x0 + i * cell, y0 + j * cell, z0 + k * cell);
    }
    yield;
  }
  // one vertex in each cell the surface passes through
  const cellVert = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cv = (i: number, j: number, k: number): number => i + (nx - 1) * (j + (ny - 1) * k);
  const pos: number[] = [];
  const corners = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const val = new Float64Array(8);
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        let inside = 0;
        for (let c = 0; c < 8; c++) {
          val[c] = field[at(i + corners[c][0], j + corners[c][1], k + corners[c][2])];
          if (val[c] < 0) inside++;
        }
        if (inside === 0 || inside === 8) continue;
        let sx = 0, sy = 0, sz = 0, n = 0;
        for (const [a, b] of edges) {
          if ((val[a] < 0) === (val[b] < 0)) continue;
          const u = val[a] / (val[a] - val[b]);
          sx += corners[a][0] + (corners[b][0] - corners[a][0]) * u;
          sy += corners[a][1] + (corners[b][1] - corners[a][1]) * u;
          sz += corners[a][2] + (corners[b][2] - corners[a][2]) * u;
          n++;
        }
        cellVert[cv(i, j, k)] = pos.length / 3;
        pos.push(x0 + (i + sx / n) * cell, y0 + (j + sy / n) * cell, z0 + (k + sz / n) * cell);
      }
    }
    if (k % 8 === 0) yield;
  }
  // a quad across every grid edge the surface crosses, joining the four cells round it
  const idx: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean): void => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c);
    else idx.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const inHere = field[at(i, j, k)] < 0;
        if (inHere !== field[at(i + 1, j, k)] < 0) quad(cellVert[cv(i, j - 1, k - 1)], cellVert[cv(i, j, k - 1)], cellVert[cv(i, j, k)], cellVert[cv(i, j - 1, k)], !inHere);
        if (inHere !== field[at(i, j + 1, k)] < 0) quad(cellVert[cv(i - 1, j, k - 1)], cellVert[cv(i - 1, j, k)], cellVert[cv(i, j, k)], cellVert[cv(i, j, k - 1)], !inHere);
        if (inHere !== field[at(i, j, k + 1)] < 0) quad(cellVert[cv(i - 1, j - 1, k)], cellVert[cv(i, j - 1, k)], cellVert[cv(i, j, k)], cellVert[cv(i - 1, j, k)], !inHere);
      }
    }
  }
  // settle each vertex onto the surface, take its normal from the solid, and note what part of the hand it is on
  const count = pos.length / 3;
  const nor = new Float32Array(count * 3), part = new Uint8Array(count), bone = new Uint8Array(count), tt = new Float32Array(count);
  const e = cell * 0.25;
  for (let v = 0; v < count; v++) {
    if (v % 1500 === 0) yield;
    let x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    for (let it = 0; it < 2; it++) {
      const d = handDist(x, y, z);
      const gx = handDist(x + e, y, z) - handDist(x - e, y, z), gy = handDist(x, y + e, z) - handDist(x, y - e, z), gz = handDist(x, y, z + e) - handDist(x, y, z - e);
      const gl = Math.hypot(gx, gy, gz) || 1;
      x -= (d * gx) / gl; y -= (d * gy) / gl; z -= (d * gz) / gl;
      if (it === 1) { nor[v * 3] = gx / gl; nor[v * 3 + 1] = gy / gl; nor[v * 3 + 2] = gz / gl; }
    }
    pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;
    handDist(x, y, z);
    part[v] = near.part; bone[v] = near.bone; tt[v] = near.t;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setIndex(idx);
  return { geo, part, bone, t: tt };
}

/** What the hand is made of at each vertex: 0 glove, 1 skin, 2 nail. */
function surfaceOf(part: number, bone: number, t: number, p: THREE.Vector3): number {
  if (part === 0) return 0;
  const thumb = part === 5;
  const hem = thumb ? (bone === 0 ? 2 : bone === 1 ? HEM_THUMB : -1) : bone === 0 ? HEM_FINGER : -1;
  if (hem > 0 && t < hem - 0.004) return 0;
  if (bone === 2 && t > 0.45) {
    const b = ALL[part - 1], J = joints[part - 1];
    const axis = J[2].clone().addScaledVector(b.dirs[2], Math.max(0, Math.min(1, t)) * b.lens[2]);
    const off = p.clone().sub(axis);
    const up = thumb ? THUMB_PAD.clone().negate() : V(0, 1, 0);
    up.addScaledVector(b.dirs[2], -up.dot(b.dirs[2])).normalize();
    const r = b.radii[3];
    if (t > 0.48 && off.dot(up) > r * 0.62 && Math.abs(off.dot(up.clone().cross(b.dirs[2]).normalize())) < r * 0.62) return 2;
  }
  return 1;
}

export interface ModelHand {
  group: THREE.Group;
  mesh: THREE.SkinnedMesh;
  /** The wrist bone: move and turn this to place the hand. */
  root: THREE.Bone;
  /** Bend the joints. */
  pose(p: HandPose): void;
  /** How many triangles the hand is made of. */
  triangles: number;
}

const restQuat = (forward: THREE.Vector3, up: THREE.Vector3): THREE.Quaternion => {
  const z = forward.clone().negate().normalize();
  const y = up.clone().addScaledVector(z, -up.dot(z)).normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
};

/** Builds the hand. `cell` is how fine the surface is cut (metres); 0.0016 gives about 60 000 triangles. `sleeve` adds the jacket sleeve. */
export function createModelHand(cell = 0.0016, sleeve = true, glove = true): ModelHand {
  const steps = modelHandSteps(cell, sleeve, glove);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}

/**
 * The same hand, shaped a few milliseconds at a time between frames (about a second and a half of work in all), so
 * the game does not stop while it is made. Resolves with the hand when it is done.
 */
export function buildModelHand(budgetMs = 6, cell = 0.0016, sleeve = true, glove = true): Promise<ModelHand> {
  const steps = modelHandSteps(cell, sleeve, glove);
  return new Promise((resolve) => {
    const slice = (): void => {
      const until = performance.now() + budgetMs;
      while (performance.now() < until) {
        const r = steps.next();
        if (r.done) { resolve(r.value); return; }
      }
      setTimeout(slice, 0);
    };
    slice();
  });
}

function* modelHandSteps(cell: number, sleeve: boolean, glove: boolean): Generator<void, ModelHand> {
  const { geo, part, bone, t } = yield* geometrySteps(cell);
  // bones: the wrist, then three for each finger and three for the thumb, each pointing down its bone (-z) with its
  // back up (+y), so that bending a joint is a turn about its own x
  const root = new THREE.Bone();
  root.name = 'wrist';
  const bones: THREE.Bone[] = [root];
  const chains: THREE.Bone[][] = [];
  const rests: THREE.Quaternion[][] = [];
  ALL.forEach((b, f) => {
    const thumb = f === 4;
    const chain: THREE.Bone[] = [], rest: THREE.Quaternion[] = [];
    let parent: THREE.Bone = root, parentWorld = new THREE.Quaternion();
    for (let i = 0; i < 3; i++) {
      const bn = new THREE.Bone();
      bn.name = `${thumb ? 'thumb' : ['index', 'middle', 'ring', 'little'][f]}${i}`;
      const up = thumb ? THUMB_PAD.clone().negate() : V(0, 1, 0);
      const world = restQuat(b.dirs[i], up);
      const local = parentWorld.clone().invert().multiply(world);
      if (i === 0) bn.position.copy(b.base);
      else bn.position.set(0, 0, -b.lens[i - 1]);
      bn.quaternion.copy(local);
      parent.add(bn);
      chain.push(bn);
      rest.push(local.clone());
      bones.push(bn);
      parent = bn;
      parentWorld = world;
    }
    chains.push(chain);
    rests.push(rest);
  });
  // skin weights: each vertex follows the bone it lies on, half-and-half with the next one right at each joint
  const count = part.length;
  const si = new Uint16Array(count * 4), sw = new Float32Array(count * 4);
  const p = new THREE.Vector3();
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  const boneIndex = (f: number, i: number): number => 1 + f * 3 + i;
  const surface = new Uint8Array(count);
  for (let v = 0; v < count; v++) {
    p.fromBufferAttribute(posAttr, v);
    surface[v] = surfaceOf(part[v], bone[v], t[v], p);
    const ws: [number, number][] = [];
    if (part[v] === 0) {
      // on the palm: near a knuckle it starts to go with that finger; the pad under the thumb goes partly with the thumb
      ws.push([0, 1]);
      let bestF = -1, bestS = 0, bestD = 1e9;
      for (let f = 0; f < 4; f++) {
        const b = FINGERS[f];
        const off = p.clone().sub(b.base);
        const s = off.dot(b.dirs[0]);
        const lat = off.addScaledVector(b.dirs[0], -s).length();
        if (lat < bestD) { bestD = lat; bestF = f; bestS = s; }
      }
      if (bestF >= 0 && bestD < FINGERS[bestF].radii[0] * 1.7) {
        const w = 0.5 * smoothstep(-0.014, 0, bestS);
        if (w > 0) { ws[0][1] = 1 - w; ws.push([boneIndex(bestF, 0), w]); }
      }
      const toThumb = p.distanceTo(V(0.024, -0.014, -0.036));
      const wt = 0.55 * (1 - smoothstep(0.012, 0.03, toThumb));
      if (wt > 0) { ws.forEach((x) => { x[1] *= 1 - wt; }); ws.push([boneIndex(4, 0), wt]); }
    } else {
      const f = part[v] - 1, i = bone[v], b = ALL[f];
      const s = t[v] * b.lens[i], blend = b.radii[i] * 0.9;
      let here = 1;
      if (s < blend) {
        const w = 0.5 * (1 - smoothstep(0, blend, s));
        ws.push([i === 0 ? (f === 4 ? 0 : 0) : boneIndex(f, i - 1), w]);
        here -= w;
      }
      if (i < 2 && s > b.lens[i] - blend) {
        const w = 0.5 * smoothstep(b.lens[i] - blend, b.lens[i], s);
        ws.push([boneIndex(f, i + 1), w]);
        here -= w;
      }
      ws.push([boneIndex(f, i), here]);
    }
    ws.sort((a, b) => b[1] - a[1]);
    let total = 0;
    for (let j = 0; j < 4 && j < ws.length; j++) total += ws[j][1];
    for (let j = 0; j < 4; j++) {
      si[v * 4 + j] = j < ws.length ? ws[j][0] : 0;
      sw[v * 4 + j] = j < ws.length ? ws[j][1] / total : 0;
    }
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  // colours: the skin colour (nails paler) and the cloth colour at every vertex, and how far each vertex is past the
  // glove's edge; the edge itself is found for every pixel, so it is a clean line wherever the triangles fall
  const skinCol = new Float32Array(count * 3), clothCol = new Float32Array(count * 3), edge = new Float32Array(count);
  const tint = new THREE.Color();
  for (let v = 0; v < count; v++) {
    p.fromBufferAttribute(posAttr, v);
    const f = part[v] - 1, i = bone[v];
    if (surface[v] === 2) tint.setHex(0xdcae9a);
    else tint.setHex(0xd7a687).lerp(new THREE.Color(0xcf8f78), i === 2 && f >= 0 ? 0.35 * t[v] : 0);
    skinCol[v * 3] = tint.r; skinCol[v * 3 + 1] = tint.g; skinCol[v * 3 + 2] = tint.b;
    // the cloth: very dark, the strap round the wrist a little lighter
    tint.setHex(p.z > 0.03 && p.z < 0.047 ? 0x3d4046 : 0x2a2c30);
    clothCol[v * 3] = tint.r; clothCol[v * 3 + 1] = tint.g; clothCol[v * 3 + 2] = tint.b;
    // millimetres past the hem (negative: under the glove)
    let e = -10;
    if (part[v] > 0) {
      const thumb = f === 4, b = ALL[f];
      const hem = thumb ? (i === 0 ? 2 : i === 1 ? HEM_THUMB : -1) : i === 0 ? HEM_FINGER : -1;
      e = hem > 0 ? Math.max(-10, Math.min(10, (t[v] - hem) * b.lens[i] * 1000)) : 10;
    }
    // (a bare hand: skin all over)
    edge[v] = glove ? e : 10;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(skinCol, 3));
  geo.setAttribute('cloth', new THREE.BufferAttribute(clothCol, 3));
  geo.setAttribute('hem', new THREE.BufferAttribute(edge, 1));
  const index = geo.getIndex() as THREE.BufferAttribute;
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  material.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 cloth;\nattribute float hem;\nvarying vec3 vCloth;\nvarying float vHem;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCloth = cloth;\nvHem = hem;\nvRest = position;');
    sh.vertexShader = sh.vertexShader.replace('varying float vHem;', 'varying float vHem;\nvarying vec3 vRest;');
    // the cloth is knitted: a fine rib running up the hand and a mottle, both in the hand's own space so they stay on it
    const noise = `
      float hHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float hNoise(vec3 x) {
        vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hHash(i), hHash(i + vec3(1,0,0)), f.x), mix(hHash(i + vec3(0,1,0)), hHash(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(hHash(i + vec3(0,0,1)), hHash(i + vec3(1,0,1)), f.x), mix(hHash(i + vec3(0,1,1)), hHash(i + vec3(1,1,1)), f.x), f.y), f.z);
      }`;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCloth;\nvarying float vHem;\nvarying vec3 vRest;' + noise)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float bare = smoothstep(-0.2, 0.2, vHem);
        float rib = 0.5 + 0.5 * sin(vRest.x * 1900.0 + hNoise(vRest * 300.0) * 2.0);
        float mottle = hNoise(vRest * 160.0) * 0.6 + hNoise(vRest * 700.0) * 0.4;
        float ribFade = clamp(1.0 - fwidth(vRest.x * 1900.0) * 0.4, 0.0, 1.0);
        vec3 cloth = vCloth * (0.86 + 0.22 * mottle) * (1.0 - 0.12 * rib * ribFade);
        float skinMottle = hNoise(vRest * 420.0);
        diffuseColor.rgb = mix(cloth, diffuseColor.rgb * (0.95 + 0.08 * skinMottle), bare);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.97, 0.5 + 0.1 * skinMottle, bare);');
  };
  const mesh = new THREE.SkinnedMesh(geo, material);
  mesh.name = 'hand';
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  mesh.add(root);
  mesh.bind(new THREE.Skeleton(bones));
  // the jacket sleeve, on the wrist bone: an olive cloth tube with soft folds, its cuff turned over the glove's wrist
  if (sleeve) {
    const geoS = new THREE.CylinderGeometry(1, 1, 1, 40, 24, true);
    const ps = geoS.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < ps.count; i++) {
      const a = Math.atan2(ps.getZ(i), ps.getX(i)), h = ps.getY(i) + 0.5; // 0 at the cuff, 1 at the far end
      const len = 0.28, z = 0.028 + h * len;
      const r = 0.041 + 0.012 * h + 0.0035 * Math.sin(a * 3 + h * 9) + 0.002 * Math.sin(a * 7 - h * 23) + (h < 0.12 ? 0.003 : 0);
      ps.setXYZ(i, Math.cos(a) * r * 1.08, Math.sin(a) * r * 0.82 - 0.003, z);
    }
    geoS.computeVertexNormals();
    const jacket = new THREE.Mesh(geoS, new THREE.MeshStandardMaterial({ color: 0x5b5f45, roughness: 0.95, side: THREE.DoubleSide }));
    jacket.name = 'sleeve';
    jacket.castShadow = true;
    root.add(jacket);
  }
  const group = new THREE.Group();
  group.add(mesh);
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
  return {
    group,
    mesh,
    root,
    triangles: index.count / 3,
    pose(pz) {
      for (let f = 0; f < 4; f++) {
        const [mcp, pip, dip, spread] = pz.fingers[f];
        const side = f < 1 ? 1 : f > 1 ? -1 : 0;
        chains[f][0].quaternion.copy(rests[f][0]).multiply(qa.setFromAxisAngle(Y, -side * spread)).multiply(qb.setFromAxisAngle(X, -mcp));
        chains[f][1].quaternion.copy(rests[f][1]).multiply(qa.setFromAxisAngle(X, -pip));
        chains[f][2].quaternion.copy(rests[f][2]).multiply(qa.setFromAxisAngle(X, -dip));
      }
      const [across, out, mcp, ip, turn] = pz.thumb;
      chains[4][0].quaternion.copy(rests[4][0]).multiply(qa.setFromAxisAngle(Y, out)).multiply(qb.setFromAxisAngle(X, -across)).multiply(qa.setFromAxisAngle(Z, turn));
      chains[4][1].quaternion.copy(rests[4][1]).multiply(qa.setFromAxisAngle(X, -mcp));
      chains[4][2].quaternion.copy(rests[4][2]).multiply(qa.setFromAxisAngle(X, -ip));
    },
  };
}

/** Poses to start from. */
export const HAND_POSES: Record<string, HandPose> = {
  flat: { fingers: [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], thumb: [0, 0, 0, 0, 0] },
  relaxed: { fingers: [[0.3, 0.45, 0.25, 0.02], [0.35, 0.55, 0.3, 0], [0.42, 0.6, 0.32, 0.03], [0.5, 0.65, 0.35, 0.06]], thumb: [0.15, 0.1, 0.15, 0.25, 0] },
  reaching: { fingers: [[0.12, 0.2, 0.12, 0.12], [0.15, 0.25, 0.15, 0], [0.2, 0.3, 0.18, 0.1], [0.26, 0.35, 0.2, 0.18]], thumb: [-0.1, 0.25, 0.1, 0.15, 0] },
  lipGrip: { fingers: [[0.35, 0.45, 0.3, 0.02], [0.45, 0.72, 0.48, 0], [0.52, 0.76, 0.5, 0.03], [0.45, 0.5, 0.35, 0.07]], thumb: [-0.32, 0.24, 0.53, 0.24, 1.0] },
  fist: { fingers: [[1.35, 1.65, 0.9, 0], [1.4, 1.7, 0.95, 0], [1.45, 1.7, 0.95, 0], [1.5, 1.7, 0.95, 0]], thumb: [0.9, -0.2, 0.6, 0.6, 0.6] },
};

const gx = new THREE.Vector3(), gy = new THREE.Vector3(), gz = new THREE.Vector3(), gm = new THREE.Matrix4(), tipAt = new THREE.Vector3();
/**
 * Puts the hand on a fish the way the owner asked (2026-12-11): the thumb inside its mouth, the hand underneath it
 * holding it up. The palm is up under the fish's throat, the fingers reach across under it and curl up its far side,
 * the wrist and forearm come from his side, and the thumb points forward along under the chin and into the mouth.
 * Give the mouth (world), which way the fish's head points, which way its back is, and which way is toward him (all
 * world, at right angles). `inside` is how far the thumb tip goes in past the lips (m). Pose the hand first
 * (HAND_POSES.lipGrip).
 */
export function placeLipGrip(hand: ModelHand, mouth: THREE.Vector3, ahead: THREE.Vector3, up: THREE.Vector3, toward: THREE.Vector3, inside = 0.022): void {
  // the thumb side toward the fish's head, the palm up under it, the wrist toward him; then the forearm swung a little
  // toward the head (`yaw`) and dropped a little (`drop`), so it comes up from below his side as in the video
  const yaw = 0.2, drop = 0.12;
  gz.copy(toward).multiplyScalar(Math.cos(yaw)).addScaledVector(ahead, Math.sin(yaw));
  gx.copy(ahead).multiplyScalar(Math.cos(yaw)).addScaledVector(toward, -Math.sin(yaw));
  gy.copy(up).multiplyScalar(-Math.cos(drop)).addScaledVector(gz, -Math.sin(drop));
  gz.multiplyScalar(Math.cos(drop)).addScaledVector(up, -Math.sin(drop));
  gm.makeBasis(gx, gy, gz);
  hand.group.quaternion.setFromRotationMatrix(gm);
  // the thumb tip in the mouth, just over the lower jaw
  hand.pose(HAND_POSES.lipGrip);
  hand.group.position.set(0, 0, 0);
  hand.group.updateMatrixWorld(true);
  hand.mesh.skeleton.bones[15].localToWorld(tipAt.set(0, 0, -0.024));
  hand.group.position.copy(mouth).sub(tipAt).addScaledVector(ahead, -inside).addScaledVector(up, -0.004).addScaledVector(toward, -0.006);
}
