/**
 * The row boat of the landing close-up: an old 4.3 m clinker dinghy, the same boat as `createRowBoat` in
 * src/props/tripBoats.ts seen up close. Teal paint chalked by the sun and chipped along the plank edges, a pale cream
 * gunwale worn bare on top, and inside bent ribs with copper roves, a stringer, three thwarts with knees, floor boards
 * with a little water under them, the oars along the far side, a coil of rope with its painter to the bow ring, and a
 * red bait bucket. Built in the space of ./hull.ts; the planks follow the hull's own lines, so they taper and sweep
 * up toward the stem the way real ones do.
 *
 * Three pictures, painted in code after the game starts: the paint of every plank outside and in (laid along the
 * whole boat once, so nothing repeats), the wood (the gunwale's own strip, weathered wood, oar wood), and how rough
 * each of them is. The colour pictures carry their height in alpha, for the bumps.
 */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { arc, fbm3, laterTexture, noise3, paintedFirst, roundRect, seeded, srgbByte, wrapNoise, type Profile } from '../closeup';
import { shine } from './light';
import { FLOOR, WATERLINE, hullShare, type CatchBoat, type HullPlan } from './hull';

const PLAN: HullPlan = { beam: 1.55, bow: -2.35, bowFrom: -0.5, sternFrom: 0.9, stern: 1.95, transom: 0.72 };
const C = PLAN.beam / 2;
const WL = WATERLINE;
const STRAKES = 9;
/** The paint picture is laid along the boat from U0, ULEN metres long. */
const U0 = -2.45, ULEN = 4.5;
/** Rows of the paint picture: 32 for each plank outside, the rest shared by the planks inside. */
const OUT_ROWS = 32, IN0 = 288, IN_ROWS = (512 - IN0) / STRAKES;
const BOW_X = -2.336;

const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

// ---- the hull's lines ----

/** Half the width at the rail. */
const half = (x: number): number => C * hullShare(PLAN, x);
/** The sheer: level where he stands, rising a little to the bow and less to the stern. */
const sheer = (x: number): number => (x < -1 ? 0.14 * ((-1 - x) / 1.35) ** 2 : x > 1 ? 0.06 * ((x - 1) / 0.95) ** 2 : 0);
/** The bottom of the planking on the centre line: flat amidships, the forefoot rounding up into the stem at the waterline, a gentle run up to the transom. */
function keel(x: number): number {
  if (x < -0.6) {
    const t = clamp((-0.6 - x) / (-0.6 - (BOW_X + 0.006)));
    return WL - 0.27 * Math.pow(Math.max(0, 1 - Math.pow(t, 2.2)), 1 / 2.2);
  }
  return x > 1 ? -0.79 + 0.15 * ((x - 1) / 0.95) ** 1.7 : -0.79;
}
/** How square the turn of the bilge is: round amidships, a V in the forefoot, flatter aft. */
const bilge = (x: number): number => 2.4 - 0.9 * smooth(-1, -2.3, x) + 0.4 * smooth(1, 1.95, x);
/** The transom leans aft at the top; everything near it is sheared to match. */
const rake = (x: number, y: number): number => -0.065 * (sheer(x) - y) * smooth(1.25, 1.95, x);

interface Sec { d: number[]; y: number[]; nd: number[]; ny: number[]; g: number[]; len: number }
/** The hull's cross-section at x, from the top of the planking down to the keel, as the outside of the planks' upper edges (half-breadth d, height y). */
function section(x: number): Sec {
  // (at the waterline it keeps to the plan where the rake has moved it, so the water meets it all round)
  const hw = half(x), yt = sheer(x) - 0.016, dt = Math.max(0, hw - 0.022), dw = Math.max(0, half(x + rake(x, WL)) - 0.04);
  const depth = Math.max(0, WL - keel(x)), e = bilge(x);
  const d: number[] = [], y: number[] = [];
  for (let i = 0; i <= 7; i++) { const k = i / 7; d.push(dt + (dw - dt) * Math.pow(k, 1.3)); y.push(yt + (WL - yt) * k); }
  for (let i = 1; i <= 18; i++) {
    const th = (i / 18) * Math.PI * 0.5;
    d.push(dw * Math.pow(Math.cos(th), 2 / e));
    y.push(WL - depth * Math.pow(Math.sin(th), 2 / e));
  }
  const n = d.length, g = [0], nd: number[] = [], ny: number[] = [];
  for (let i = 1; i < n; i++) g.push(g[i - 1] + Math.hypot(d[i] - d[i - 1], y[i] - y[i - 1]));
  const len = g[n - 1] || 1e-6;
  for (let i = 0; i < n; i++) {
    g[i] /= len;
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    let td = d[b] - d[a], ty = y[b] - y[a];
    const l = Math.hypot(td, ty);
    if (l < 1e-9) { td = 0; ty = -1; } else { td /= l; ty /= l; }
    nd.push(-ty);
    ny.push(td);
  }
  return { d, y, nd, ny, g, len };
}
/** The point at girth fraction g of a section (0 at the top, 1 at the keel), with its outward normal. */
function at(s: Sec, g: number): { d: number; y: number; nd: number; ny: number } {
  g = clamp(g);
  let lo = 0, hi = s.g.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s.g[m] > g) hi = m; else lo = m; }
  const t = s.g[hi] > s.g[lo] ? (g - s.g[lo]) / (s.g[hi] - s.g[lo]) : 0;
  const nd = mix(s.nd[lo], s.nd[hi], t), ny = mix(s.ny[lo], s.ny[hi], t), l = Math.hypot(nd, ny) || 1;
  return { d: mix(s.d[lo], s.d[hi], t), y: mix(s.y[lo], s.y[hi], t), nd: nd / l, ny: ny / l };
}
/** The half-breadth of the planking's outside at height y. */
function breadthAt(s: Sec, y: number): number {
  for (let i = 1; i < s.y.length; i++) if (s.y[i] <= y) {
    const t = (y - s.y[i - 1]) / (s.y[i] - s.y[i - 1] || 1);
    return mix(s.d[i - 1], s.d[i], clamp(t));
  }
  return 0;
}

/** Where the ribs stand (shared with the paint, which puts its rivets there). */
const RIBS: number[] = [];
for (let x = -2.02; x <= 1.8; x += 0.235) RIBS.push(Math.round(x * 1000) / 1000);
/** Thwarts: one toward the bow, the rowing thwart just aft of him (clear of his feet), the stern seat. */
const THWARTS = [-1.45, 1.13, 1.68];
const SEAT = -0.27;
const OARLOCK = 1.45;

// ---- building ----

/** A frame of a sweep: where it is and the two directions the profile is drawn along. */
interface Frame { p: THREE.Vector3; a: THREE.Vector3; c: THREE.Vector3 }

/**
 * A profile drawn along a row of frames, smooth all round: `uv` gets the length along and the distance round the
 * profile (metres), `tint` the frame and point. With `caps` both ends are closed.
 */
function sweep(frames: Frame[], prof: Profile | ((i: number) => Profile), uv: (along: number, round: number) => [number, number], tint: (i: number, j: number) => number = () => 1, caps = false): THREE.BufferGeometry {
  const get = typeof prof === 'function' ? prof : (): Profile => prof;
  const first = get(0), m = first.length, F = frames.length, row = m + 1;
  let area = 0;
  for (let j = 0; j < m; j++) { const p = first[j], q = first[(j + 1) % m]; area += p[0] * q[1] - q[0] * p[1]; }
  const flipP = area < 0;
  const nv = F * row + (caps ? 2 * m : 0);
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uvs = new Float32Array(nv * 2), col = new Float32Array(nv * 3);
  const capTris = caps ? 2 * (m - 2) : 0, idx = new Uint32Array(((F - 1) * m * 2 + capTris) * 3);
  let along = 0, o = 0, ti = 0;
  const profs: Profile[] = [];
  for (let i = 0; i < F; i++) {
    const f = frames[i], P = f.p, A = f.a, Cc = f.c;
    if (i > 0) along += P.distanceTo(frames[i - 1].p);
    let q = get(i);
    if (flipP) q = q.slice().reverse();
    profs.push(q);
    let s = 0;
    for (let j = 0; j <= m; j++, o++) {
      const k = j % m, a = q[(k - 1 + m) % m], b = q[(k + 1) % m];
      if (j > 0) s += Math.hypot(q[k][0] - q[j - 1][0], q[k][1] - q[j - 1][1]);
      const ta = b[0] - a[0], tc = b[1] - a[1], qa = q[k][0], qc = q[k][1];
      pos[o * 3] = P.x + A.x * qa + Cc.x * qc; pos[o * 3 + 1] = P.y + A.y * qa + Cc.y * qc; pos[o * 3 + 2] = P.z + A.z * qa + Cc.z * qc;
      let nx = A.x * tc - Cc.x * ta, ny = A.y * tc - Cc.y * ta, nz = A.z * tc - Cc.z * ta;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      nor[o * 3] = nx; nor[o * 3 + 1] = ny; nor[o * 3 + 2] = nz;
      const w = uv(along, s);
      uvs[o * 2] = w[0]; uvs[o * 2 + 1] = w[1];
      col[o * 3] = col[o * 3 + 1] = col[o * 3 + 2] = tint(i, k);
    }
  }
  for (let i = 0; i < F - 1; i++) for (let j = 0; j < m; j++) {
    const A = i * row + j, B = A + 1, D = A + row, E = D + 1;
    idx[ti++] = A; idx[ti++] = D; idx[ti++] = B; idx[ti++] = B; idx[ti++] = D; idx[ti++] = E;
  }
  const runs: [number, number][] = [[0, ti / 3]];
  if (caps) for (const end of [0, F - 1]) {
    const f = frames[end], q = profs[end], o0 = o;
    const t = f.p.clone().sub(frames[end === 0 ? 1 : end - 1].p).normalize();
    const tri = THREE.ShapeUtils.triangulateShape(q.map(([a, c]) => new THREE.Vector2(a, c)), []);
    for (const [a, c] of q) {
      pos[o * 3] = f.p.x + f.a.x * a + f.c.x * c; pos[o * 3 + 1] = f.p.y + f.a.y * a + f.c.y * c; pos[o * 3 + 2] = f.p.z + f.a.z * a + f.c.z * c;
      nor[o * 3] = t.x; nor[o * 3 + 1] = t.y; nor[o * 3 + 2] = t.z;
      const w = uv(along * (end ? 1 : 0), Math.abs(a + c));
      uvs[o * 2] = w[0]; uvs[o * 2 + 1] = w[1];
      col[o * 3] = col[o * 3 + 1] = col[o * 3 + 2] = tint(end, 0) * 0.9;
      o++;
    }
    const t0 = ti / 3;
    for (const [a, b, c] of tri.slice(0, m - 2)) { idx[ti++] = o0 + a; idx[ti++] = o0 + b; idx[ti++] = o0 + c; }
    runs.push([t0, ti / 3]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(ti === idx.length ? idx : idx.slice(0, ti), 1));
  return orient(g, runs);
}

/** Wind each run of triangles (index ranges, in triangles) the way most of its corners' normals say. */
function orient(g: THREE.BufferGeometry, runs: [number, number][]): THREE.BufferGeometry {
  const p = g.getAttribute('position').array as Float32Array, n = g.getAttribute('normal').array as Float32Array, ix = g.getIndex()!.array as Uint32Array;
  for (const [t0, t1] of runs) {
    let vote = 0;
    for (let t = t0 * 3; t < t1 * 3; t += 3) {
      const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      vote += (uy * vz - uz * vy) * (n[a] + n[b] + n[c]) + (uz * vx - ux * vz) * (n[a + 1] + n[b + 1] + n[c + 1]) + (ux * vy - uy * vx) * (n[a + 2] + n[b + 2] + n[c + 2]);
    }
    if (vote < 0) for (let t = t0 * 3; t < t1 * 3; t += 3) { const k = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = k; }
  }
  return g;
}

/** A grid of points (rows across, columns along) as triangles facing the way `out` says, its normals worked out from its shape. */
function grid(cols: number, rows: number, pos: (i: number, j: number) => [number, number, number], uv: (i: number, j: number) => [number, number], tint: (i: number, j: number) => number, out: () => THREE.Vector3): THREE.BufferGeometry {
  const n = cols * rows, P = new Float32Array(n * 3), U = new Float32Array(n * 2), K = new Float32Array(n * 3), idx = new Uint32Array((cols - 1) * (rows - 1) * 6);
  for (let i = 0, o = 0; i < cols; i++) for (let j = 0; j < rows; j++, o++) {
    const p = pos(i, j), w = uv(i, j);
    P[o * 3] = p[0]; P[o * 3 + 1] = p[1]; P[o * 3 + 2] = p[2];
    U[o * 2] = w[0]; U[o * 2 + 1] = w[1];
    K[o * 3] = K[o * 3 + 1] = K[o * 3 + 2] = tint(i, j);
  }
  let t = 0;
  for (let i = 0; i < cols - 1; i++) for (let j = 0; j < rows - 1; j++) {
    const A = i * rows + j, B = (i + 1) * rows + j;
    idx[t++] = A; idx[t++] = B; idx[t++] = A + 1; idx[t++] = A + 1; idx[t++] = B; idx[t++] = B + 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  g.setAttribute('color', new THREE.BufferAttribute(K, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  // which way is out, checked at the middle of the grid
  const mid = Math.floor(cols / 2) * rows + Math.floor(rows / 2), nn = g.getAttribute('normal');
  if (new THREE.Vector3().fromBufferAttribute(nn, mid).dot(out()) < 0) {
    for (let k = 0; k < idx.length; k += 3) { const q = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = q; }
    g.computeVertexNormals();
  }
  return g;
}

/** A solid made by three's extruder, put in place by `to`, welded so its bevels shade smoothly, given `uv` and a tint. */
function solid(geo: THREE.BufferGeometry, to: (v: THREE.Vector3) => void, uv: (v: THREE.Vector3) => [number, number], tint: number, mirror = false): THREE.BufferGeometry {
  geo.deleteAttribute('uv');
  geo.deleteAttribute('normal');
  const g = mergeVertices(geo, 1e-5);
  geo.dispose();
  const p = g.getAttribute('position') as THREE.BufferAttribute, v = new THREE.Vector3();
  const U: number[] = [];
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    to(v);
    p.setXYZ(i, v.x, v.y, v.z);
    const w = uv(v);
    U.push(w[0], w[1]);
  }
  if (mirror) {
    const ix = Array.from(g.getIndex()!.array);
    for (let t = 0; t < ix.length; t += 3) { const k = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = k; }
    g.setIndex(ix);
  }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(p.count * 3).fill(tint), 3));
  g.computeVertexNormals();
  return g;
}

/** Only the attributes a material's merged mesh shares. */
function keep(g: THREE.BufferGeometry, names: string[]): THREE.BufferGeometry {
  for (const k of Object.keys(g.attributes)) if (!names.includes(k)) g.deleteAttribute(k);
  if (names.includes('color') && !g.getAttribute('color')) g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(1), 3));
  if (!g.index) g.setIndex(Array.from({ length: g.getAttribute('position').count }, (_, i) => i));
  return g;
}
/** Multiply a piece's colours (white if it has none) by (r, g, b). */
function tinted(g: THREE.BufferGeometry, r: number, gg: number, b: number): THREE.BufferGeometry {
  const n = g.getAttribute('position').count, old = g.getAttribute('color')?.array as Float32Array | undefined, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    c[i * 3] = r * (old ? old[i * 3] : 1); c[i * 3 + 1] = gg * (old ? old[i * 3 + 1] : 1); c[i * 3 + 2] = b * (old ? old[i * 3 + 2] : 1);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

// texture rows of the wood picture: the gunwale's strip, weathered wood, oar wood
const CAP0 = 0, CAP_ROWS = 128, OLD0 = 128, OLD_ROWS = 256, OAR0 = 384, OAR_ROWS = 128;
const OLD_U = 2.0, OLD_V = 0.5, OAR_U = 2.4, OAR_V = 0.25;
/** The gunwale's strip covers CAP_U metres from CAP_X0 and repeats (finer than once along the boat: it is the nearest thing to his eyes). */
const CAP_X0 = -0.6, CAP_U = 2.25;
const capU = (x: number): number => (x - CAP_X0) / CAP_U;

/** The gunwale's section, out from the rail's outer edge (a) and up from the sheer (c): a capping with a well-rounded outer edge over an outwale. */
function capProfile(): { p: Profile; round: number[] } {
  const p: Profile = [], round: number[] = [];
  const mark = (k: number): void => { while (round.length < p.length) round.push(k); };
  p.push([0.022, -0.066]);
  arc(p, 0.009, -0.06, 0.006, -Math.PI / 2, -Math.PI, 2);
  mark(0.6);
  p.push([0.003, -0.03]);
  arc(p, 0.005, -0.026, 0.003, Math.PI, Math.PI / 2 + 0.3, 1);
  mark(0.3);
  arc(p, 0.015, -0.015, 0.015, Math.PI, Math.PI / 2, 6);
  mark(1);
  for (let k = 1; k < 6; k++) p.push([0.015 + ((0.08 - 0.015) * k) / 6, -0.0006 * (1 - Math.sin((Math.PI * k) / 6))]);
  mark(0);
  arc(p, 0.08, -0.008, 0.008, Math.PI / 2, 0, 3);
  mark(0.7);
  arc(p, 0.085, -0.021, 0.003, 0, -Math.PI / 2, 1);
  mark(0.2);
  p.push([0.024, -0.024]);
  mark(0);
  // (drawn clockwise above: turned round so the sweep and the painter agree on where each row is)
  p.reverse();
  round.reverse();
  return { p, round };
}

// ---- the pictures ----

/** Wood grain in a picture that wraps: rings across, wandering; weathered so the hard late wood stands proud. */
function* paintWoodBand(data: Uint8Array, rd: Uint8Array, row0: number, rows: number, lenU: number, lenV: number, seed: number, oar: boolean): Generator {
  const W = 1024;
  const pu = (c: number): number => Math.max(1, Math.round(c * lenU)), pv = (c: number): number => Math.max(1, Math.round(c * lenV));
  const R = Math.round(lenV * (oar ? 210 : 120));
  const rnd = seeded(seed);
  // dark checks along the grain, and a few knots
  const checks: [number, number, number, number][] = [];
  for (let k = 0; k < (oar ? 6 : 70); k++) checks.push([rnd() * W, rnd() * rows, (0.02 + rnd() * rnd() * 0.25) * (W / lenU), 0.4 + rnd() * 0.6]);
  const knots: [number, number, number][] = [];
  if (!oar) for (let k = 0; k < 7; k++) knots.push([rnd() * W, rnd() * rows, 3 + rnd() * 5]);
  for (let r = 0; r < rows; r++) {
    if ((r & 3) === 3) yield;
    const vy = r / rows;
    for (let x = 0; x < W; x++) {
      const ux = x / W;
      const warp = wrapNoise(ux * pu(0.7), vy * pv(6), pu(0.7), pv(6), seed) * 3 + wrapNoise(ux * pu(3), vy * pv(30), pu(3), pv(30), seed + 1) * 0.7;
      let kn = 0;
      for (const [kx, ky, kr] of knots) {
        let dx = x - kx; if (dx > W / 2) dx -= W; if (dx < -W / 2) dx += W;
        const d = Math.hypot(dx / (kr * 2.2), (r - ky) / kr);
        if (d < 3) kn = Math.max(kn, Math.exp(-d * d));
      }
      const g = vy * R + warp + kn * 2.5;
      const ring = g - Math.floor(g), late = Math.pow(ring, 3);
      const fibre = wrapNoise(ux * pu(300), vy * pv(2), pu(300), pv(2), seed + 2);
      const tone = wrapNoise(ux * pu(1.2), vy * pv(4), pu(1.2), pv(4), seed + 3);
      const grey = wrapNoise(ux * pu(2.5), vy * pv(10), pu(2.5), pv(10), seed + 4);
      let cr: number, cg: number, cb: number, h: number, ro: number;
      if (oar) {
        // ash, oiled long ago: pale, straight grained, amber where the oil has held
        const amber = smooth(0.35, 0.75, tone);
        cr = mix(0.5, 0.42, amber) * (1 - 0.18 * late) * (0.94 + 0.12 * fibre);
        cg = mix(0.42, 0.29, amber) * (1 - 0.22 * late) * (0.94 + 0.12 * fibre);
        cb = mix(0.3, 0.15, amber) * (1 - 0.25 * late) * (0.94 + 0.12 * fibre);
        h = 0.5 + late * 0.12 + fibre * 0.05;
        ro = 0.5 + (1 - amber) * 0.25;
      } else {
        // weathered: grey-brown, silvered in patches, the late wood dark and standing proud
        const silver = smooth(0.4, 0.8, grey);
        const t = 0.85 + tone * 0.3;
        cr = mix(0.31, 0.33, silver) * t * (1 - 0.35 * late) * (0.92 + 0.16 * fibre);
        cg = mix(0.25, 0.31, silver) * t * (1 - 0.38 * late) * (0.92 + 0.16 * fibre);
        cb = mix(0.18, 0.27, silver) * t * (1 - 0.4 * late) * (0.92 + 0.16 * fibre);
        h = 0.45 + late * 0.35 + fibre * 0.08 + kn * 0.1;
        ro = 0.82 + fibre * 0.08;
      }
      for (const [sx, sy, sl, deep] of checks) {
        let dx = x - sx; if (dx < 0) dx += W;
        if (dx < sl && Math.abs(r - sy - dx * 0.01) < 0.8) { const k = deep * Math.sin((dx / sl) * Math.PI); cr *= 1 - 0.7 * k; cg *= 1 - 0.7 * k; cb *= 1 - 0.7 * k; h -= 0.35 * k; }
      }
      const o = ((row0 + r) * W + x) * 4;
      data[o] = srgbByte(cr); data[o + 1] = srgbByte(cg); data[o + 2] = srgbByte(cb); data[o + 3] = clamp(h) * 255;
      rd[o + 1] = clamp(ro) * 255;
    }
  }
}

/** The gunwale's strip: cream paint over wood, worn bare along the top and the rounded edge, wet down the outside. */
function* paintCap(data: Uint8Array, rd: Uint8Array, prof: Profile, round: number[]): Generator {
  const W = 1024;
  const n = prof.length, cum = [0];
  for (let i = 1; i <= n; i++) cum.push(cum[i - 1] + Math.hypot(prof[i % n][0] - prof[i - 1][0], prof[i % n][1] - prof[i - 1][1]));
  const per = cum[n];
  for (let r = 0; r < CAP_ROWS; r++) {
    if ((r & 3) === 3) yield;
    // where this row is round the section, and which way it faces
    const s = clamp((r + 0.5 - 1) / (CAP_ROWS - 2)) * per;
    let i = 0;
    while (i < n - 1 && cum[i + 1] < s) i++;
    const a = prof[i], b = prof[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const k = clamp((s - cum[i]) / l);
    let na = (b[1] - a[1]) / l, nc = -(b[0] - a[0]) / l;
    // (outward is away from the middle of the section)
    if (na * (a[0] - 0.045) + nc * (a[1] + 0.03) < 0) { na = -na; nc = -nc; }
    const rr = mix(round[i], round[(i + 1) % n], k);
    const top = smooth(0.7, 0.95, nc), outer = smooth(0.5, 0.9, -na), under = smooth(0.5, 0.9, -nc), aPos = mix(a[0], b[0], k);
    for (let x = 0; x < W; x++) {
      const X = CAP_X0 + ((x + 0.5) / W) * CAP_U;
      // (the noise along it fades into its own start where the strip repeats)
      const wrapK = smooth(CAP_U - 0.3, CAP_U, X - CAP_X0);
      const field = (q: number, f: (X: number) => number): number => (q > 0 ? mix(f(X), f(X - CAP_U), q) : f(X));
      const big = field(wrapK, (X) => fbm3(X * 1.4, aPos * 6, 3.3, 21, 2)), flake = field(wrapK, (X) => fbm3(X * 16, aPos * 70, 1.1, 22, 3));
      const fine = field(wrapK, (X) => noise3(X * 90, aPos * 300, 0.3, 23));
      const grainN = field(wrapK, (X) => noise3(X * 1.5, aPos * 150 + noise3(X * 0.6, aPos * 12, 2, 24) * 4, 0.7, 25));
      // growth rings cut through by the rounded top: wavy lines running along the rail
      const ringG = aPos * 140 + field(wrapK, (X) => fbm3(X * 0.9, aPos * 8, 5.5, 27, 2)) * 5;
      const late = smooth(0.62, 0.92, ringG - Math.floor(ringG)) * (0.7 + 0.3 * grainN);
      const check = smooth(0.012, 0, Math.abs(field(wrapK, (X) => noise3(X * 3, aPos * 60, 8.5, 28)) - 0.5)) * smooth(0.55, 0.7, big + fine * 0.1);
      // rubbed: where he hauls fish over, at the oarlocks
      const rub = field(wrapK, (X) => Math.max(smooth(0.7, 0.2, Math.abs(X)) * 0.7, smooth(0.35, 0.1, Math.abs(X - OARLOCK))));
      const wear = top * (0.4 + (big - 0.5) * 1.1 + rub * 0.25) + rr * (0.4 + rub * 0.3) + outer * 0.04 + (flake - 0.5) * 0.35 - under * 0.4;
      const bare = smooth(0.46, 0.54, wear + (grainN - 0.5) * 0.5);
      const chip = smooth(0.8, 0.83, flake + rr * 0.12 + outer * 0.05) * (1 - bare);
      const t = 0.9 + big * 0.2;
      let cr = 0.66 * t, cg = 0.53 * t, cb = 0.32 * t;
      // a shade of dirt in the paint toward the inside and underneath
      const grime = under * 0.35 + smooth(0.06, 0.088, aPos) * (1 - top) * 0.15;
      cr *= 1 - grime; cg *= 1 - grime * 1.05; cb *= 1 - grime * 1.1;
      // bare: weathered to a silvery grey-brown, the hard grain darker and standing proud
      const wt = (0.85 + fine * 0.3) * (1 - 0.6 * check) * (0.92 + 0.16 * big);
      const wr = (0.36 - 0.17 * late) * wt, wg = (0.32 - 0.15 * late) * wt, wb = (0.26 - 0.12 * late) * wt;
      cr = mix(cr, wr, Math.max(bare, chip)); cg = mix(cg, wg, Math.max(bare, chip)); cb = mix(cb, wb, Math.max(bare, chip));
      // wet down the outside, with runs; damp patches along the top by the outer edge
      const col = Math.floor(x / 5), hc = noise3(col * 7.31, 1.5, 0.5, 26);
      let wet = outer * (0.55 + big * 0.35);
      if (top > 0.5) wet = Math.max(wet, smooth(0.035, 0.012, aPos) * smooth(0.45, 0.75, big) * 0.8);
      if (outer > 0.3 && hc < 0.15) wet = Math.max(wet, 0.95);
      const dk = 1 - 0.42 * wet;
      cr *= dk; cg *= dk; cb *= dk * 0.96;
      let h = 0.58 - Math.max(bare, chip) * 0.14 + bare * late * 0.3 - chip * 0.08 + fine * 0.03 - check * bare * 0.3;
      let ro = mix(0.5, 0.82, Math.max(bare, chip));
      ro = mix(ro, 0.16, wet);
      h += wet * 0.02;
      const o = ((CAP0 + r) * W + x) * 4;
      data[o] = srgbByte(cr); data[o + 1] = srgbByte(cg); data[o + 2] = srgbByte(cb); data[o + 3] = clamp(h) * 255;
      rd[o + 1] = clamp(ro) * 255;
    }
  }
}

/**
 * The planks' paint, outside and in, laid along the whole boat. Each texel knows where on the hull it is, so the
 * waterline, the wet, the chalking where the sun falls and the rubbing at the oarlocks land where they would.
 */
function* paintHull(data: Uint8Array, rd: Uint8Array): Generator {
  const W = 1024, H = 512, rnd = seeded(902);
  // scrapes: thin strokes along the outside planks, a few long, most short, more toward the ends where boats bump
  const scr = new Float32Array(W * H);
  for (let n = 0; n < 80; n++) {
    let x = rnd() * W;
    if (rnd() < 0.5) x = rnd() < 0.5 ? rnd() * W * 0.22 : W * (0.8 + rnd() * 0.15);
    const k = Math.floor(rnd() * rnd() * 5), y = k * OUT_ROWS + 2 + rnd() * (OUT_ROWS - 4), len = 4 + rnd() * rnd() * 90, ang = (rnd() - 0.5) * 0.12, deep = 0.35 + rnd() * 0.65;
    for (let i = 0; i < len; i++) {
      const px = Math.floor(x + i) % W, py = Math.floor(y + i * ang);
      if (py < k * OUT_ROWS + 1 || py >= (k + 1) * OUT_ROWS - 1) break;
      const v = deep * Math.min(1, Math.min(i, len - i) / 3);
      scr[py * W + px] = Math.max(scr[py * W + px], v);
    }
  }
  yield;
  for (let cx = 0; cx < W; cx++) {
    if ((cx & 3) === 3) yield;
    const x = U0 + ((cx + 0.5) / W) * ULEN;
    const sec = section(clamp(x, BOW_X, PLAN.stern)), plankW = sec.len / STRAKES;
    let rib = 1e9;
    for (const r of RIBS) rib = Math.min(rib, Math.abs(x - r));
    // runs of water down the outside from the gunwale, each its own length
    const run = noise3(cx * 0.37, 0.5, 2.5, 31) < 0.22 ? 0.06 + noise3(cx * 0.21, 4.5, 1.5, 32) * 0.3 : 0;
    for (let r = 0; r < H; r++) {
      const inside = r >= IN0;
      let k: number, f: number;
      if (!inside) { k = Math.floor(r / OUT_ROWS); f = (r - k * OUT_ROWS - 1) / (OUT_ROWS - 3); }
      else { const q = r - IN0; k = Math.min(STRAKES - 1, Math.floor(q / IN_ROWS)); f = (q - k * IN_ROWS - 1) / (IN_ROWS - 3); }
      const fc = clamp(f), y = at(sec, (k + fc) / STRAKES).y, across = (k + fc) * plankW;
      const big = fbm3(x * 1.3, across * 2.2, k * 0.37 + (inside ? 9 : 0), 11, 3);
      const flake = fbm3(x * 7, across * 30, k * 3.1 + (inside ? 50 : 0), 12, 3);
      const patch = fbm3(x * 2.6, across * 7, k * 1.7 + (inside ? 20 : 0), 18, 2);
      const fine = noise3(x * 70, across * 150, k + 0.5, 13);
      const grain = noise3(x * 2.2, across * 240 + noise3(x * 0.7, across * 25, k, 9) * 6, k * 5.3, 14);
      const late = Math.pow(grain, 2.5);
      const woodR = (0.15 - 0.05 * late) * (0.82 + fine * 0.3), woodG = (0.13 - 0.045 * late) * (0.82 + fine * 0.3), woodB = (0.105 - 0.04 * late) * (0.82 + fine * 0.3);
      const sc = scr[r * W + cx];
      let cr: number, cg: number, cb: number, h: number, ro: number;
      if (!inside) {
        // chips mostly along the planks' lower edges, in clusters where the paint is failing, and where things rub
        const edge = smooth(0.86, 0.995, f) + 0.3 * smooth(0.08, 0, f);
        const rub = Math.max(smooth(0.28, 0.06, Math.abs(x - OARLOCK)) * smooth(-0.24, -0.06, y), smooth(0.5, 0.15, Math.abs(x)) * smooth(-0.16, -0.04, y) * 0.55, smooth(-2.05, -2.3, x) * smooth(-0.12, 0.05, y));
        const thr = 0.835 - edge * 0.26 - smooth(0.58, 0.74, patch) * 0.12 - rub * 0.3, cv = flake + (fine - 0.5) * 0.04;
        const bare = smooth(thr - 0.012, thr + 0.012, cv), primer = smooth(thr - 0.032, thr - 0.02, cv);
        // teal, chalked by the sun most on the upper planks, in brush streaks along the grain
        const chalk = clamp(0.05 + (big - 0.45) * 1.1 + 0.3 * smooth(-0.4, 0, y)) * 0.6;
        const streak = (0.93 + 0.14 * noise3(x * 0.9, across * 110, k, 15)) * (0.84 + 0.16 * smooth(WL, -0.05, y)) * (0.9 + 0.2 * patch);
        // (the grain shows through old paint: thinner and paler on the raised lines; and the lip of the plank above shades the top of each one)
        const through = (0.95 + 0.1 * grain) * (1 - 0.16 * smooth(0.09, 0, f));
        cr = mix(0.024, 0.085, chalk) * streak * through; cg = mix(0.135, 0.19, chalk) * streak * through; cb = mix(0.165, 0.215, chalk) * streak * through;
        // paint cracked along the grain where it is oldest
        const crackN = noise3(x * 1.1, across * 95 + noise3(x * 2, across * 10, k, 17) * 3, k * 2.1, 16);
        const crack = smooth(0.03, 0, Math.abs(crackN - 0.5)) * smooth(0.45, 0.7, big) * (1 - primer);
        cr *= 1 - 0.4 * crack; cg *= 1 - 0.4 * crack; cb *= 1 - 0.4 * crack;
        const pr = 0.3 * (0.88 + fine * 0.2), pg = 0.31 * (0.88 + fine * 0.2), pb = 0.29 * (0.88 + fine * 0.2);
        // rubbed thin: the primer and the wood come through softly, not in flakes
        const thin = rub * smooth(0.35, 0.75, big + fine * 0.2) * 0.75;
        cr = mix(cr, mix(pr, woodR, 0.5), thin); cg = mix(cg, mix(pg, woodG, 0.5), thin); cb = mix(cb, mix(pb, woodB, 0.5), thin);
        cr = mix(mix(cr, pr, primer), woodR, bare); cg = mix(mix(cg, pg, primer), woodG, bare); cb = mix(mix(cb, pb, primer), woodB, bare);
        // scrapes along the side from jetties and other boats
        cr = mix(cr, pr, sc * 0.5); cg = mix(cg, pg, sc * 0.5); cb = mix(cb, pb, sc * 0.5);
        h = 0.6 - primer * 0.06 - bare * 0.12 + bare * late * 0.15 - crack * 0.12 + (streak - 1) * 0.3 - sc * 0.08 + (grain - 0.5) * 0.1;
        ro = mix(0.42 + chalk * 0.45, 0.85, Math.max(primer * 0.6, bare));
        // copper rivets through the lands at every rib, a green weep running down from each
        const across0 = (k + 0.86) * plankW;
        const nail = Math.hypot(rib / 0.0035, (across - across0) / 0.0035);
        if (nail < 1.3) { const kk = smooth(1.3, 0.6, nail); cr = mix(cr, 0.09, kk * 0.6); cg = mix(cg, 0.14, kk * 0.6); cb = mix(cb, 0.11, kk * 0.6); h += kk * 0.18; }
        if (rib < 0.004 && across > across0 && across < across0 + 0.06) { const kk = (1 - rib / 0.004) * (1 - (across - across0) / 0.06) * 0.35; cr = mix(cr, 0.05, kk); cg = mix(cg, 0.13, kk); cb = mix(cb, 0.1, kk); }
        // the waterline: weed and slime below it, wet above, runs from the gunwale
        // (a band of slime just under the water; deeper down the paint goes on, filmed green)
        const yw = y + (fine - 0.5) * 0.02 + (big - 0.5) * 0.035;
        const g = smooth(WL + 0.02, WL - 0.03, yw) * mix(1, 0.35, smooth(WL - 0.08, WL - 0.2, yw));
        const sl = 0.6 + 0.4 * flake;
        cr = mix(cr, 0.04 * sl, g * 0.7); cg = mix(cg, 0.085 * sl, g * 0.7); cb = mix(cb, 0.055 * sl, g * 0.7);
        let wet = smooth(WL + 0.15 + (big - 0.5) * 0.1, WL + 0.01, y);
        if (run > 0 && y > sheer(x) - 0.016 - run) wet = Math.max(wet, 0.8 * smooth(sheer(x) - 0.016 - run, sheer(x) - run * 0.6, y));
        wet = Math.max(wet, g);
        const dk = 1 - 0.38 * wet;
        cr *= dk; cg *= dk; cb *= dk;
        ro = mix(ro, 0.14, wet);
        h += g * (fine - 0.5) * 0.2;
      } else {
        // inside: the same teal, paler and faded, worn to wood low down where boots go, grime on every ledge
        const thr = 0.84 - smooth(0.85, 1, f) * 0.1 - smooth(-0.32, -0.5, y) * 0.18 - smooth(0.6, 0.74, patch) * 0.1, cv = flake + (fine - 0.5) * 0.04;
        const bare = smooth(thr - 0.012, thr + 0.012, cv), primer = smooth(thr - 0.03, thr - 0.02, cv);
        const fade = clamp(0.5 + (big - 0.5) * 0.6 + 0.2 * smooth(-0.35, 0, y));
        cr = mix(0.05, 0.17, fade); cg = mix(0.16, 0.25, fade); cb = mix(0.18, 0.25, fade);
        // grime in patches, and dark runs where rain and spray have dripped down from the gunwale
        const dirt = smooth(0.5, 0.75, patch) * 0.25 + (run > 0 ? 0.3 * smooth(sheer(x) - 0.03 - run * 1.6, sheer(x) - 0.03, y) : 0);
        cr *= 1 - dirt; cg *= 1 - dirt * 1.05; cb *= 1 - dirt * 1.15;
        const pr = 0.38 * (0.88 + fine * 0.2);
        cr = mix(mix(cr, pr, primer), woodR, bare); cg = mix(mix(cg, pr, primer), woodG, bare); cb = mix(mix(cb, pr * 0.92, primer), woodB, bare);
        const ledge = smooth(0.14, 0, f) * (0.45 + 0.55 * big) * (y < -0.2 ? 1 : 0.4);
        cr = mix(cr, 0.09, ledge * 0.7); cg = mix(cg, 0.075, ledge * 0.7); cb = mix(cb, 0.05, ledge * 0.7);
        if (ledge > 0.4 && fine > 0.9) { cr = 0.3; cg = 0.27; cb = 0.21; }
        const stain = smooth(-0.44, -0.62, y + (big - 0.5) * 0.06);
        cr = mix(cr, 0.06, stain * 0.8); cg = mix(cg, 0.06, stain * 0.8); cb = mix(cb, 0.035, stain * 0.8);
        h = 0.6 - primer * 0.06 - bare * 0.12 + bare * late * 0.15 + ledge * 0.05;
        ro = mix(mix(0.62, 0.85, bare), 0.28, stain);
      }
      const o = (r * W + cx) * 4;
      data[o] = srgbByte(cr); data[o + 1] = srgbByte(cg); data[o + 2] = srgbByte(cb); data[o + 3] = clamp(h) * 255;
      rd[o] = clamp(ro) * 255;
    }
  }
}

/** A standard material whose colour picture also carries its height (alpha), and whose roughness is one channel of `rough`. */
function skinMaterial(map: THREE.Texture, rough: THREE.Texture, channel: 'r' | 'g', bump: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: bump, roughnessMap: rough, roughness: 1, metalness: 0, vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <bumpmap_pars_fragment>', THREE.ShaderChunk.bumpmap_pars_fragment.replaceAll(').x', ').a'))
      .replace('#include <roughnessmap_fragment>', THREE.ShaderChunk.roughnessmap_fragment.replace('texelRoughness.g', `texelRoughness.${channel}`));
  };
  m.customProgramCacheKey = () => `catch-rowboat-${channel}`;
  return m;
}

/** Laid rope: three strands twisting round it, the grooves between them dark. `uv.x` counts turns along the rope. */
function ropeMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xe6d5a8, roughness: 0.92, metalness: 0, vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRope;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRope = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRope;')
      .replace('#include <color_fragment>', `#include <color_fragment>
float rTw = fract((vRope.x + vRope.y) * 3.0);
float rGroove = smoothstep(0.0, 0.22, rTw) * smoothstep(1.0, 0.78, rTw);
float rH = rGroove * 0.6 + 0.4 * sin(rTw * 3.14159);
diffuseColor.rgb *= 0.5 + 0.5 * rGroove;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
  float dhx = dFdx(rH), dhy = dFdy(rH);
  vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
  float det = dot(dpx, r1);
  vec3 grad = sign(det) * (dhx * r1 + dhy * r2) * 0.006;
  normal = normalize(abs(det) * normal - grad);
}`);
  };
  m.customProgramCacheKey = () => 'catch-rope';
  return m;
}

// ---- the boat ----

export function createCatchRowboat(): CatchBoat {
  const group = new THREE.Group();
  group.name = 'catch:rowboat';
  const rnd = seeded(4317);
  const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);

  // the pictures (painted in spare moments, the roughness last of all once both are done)
  const rough = laterTexture(1024, 512, false, [140, 200, 0, 255], function* () { /* filled by the two below */ });
  const rd = (rough.image as { data: Uint8Array }).data;
  const cap = capProfile();
  const hullMap = laterTexture(1024, 512, true, [60, 110, 120, 150], function* (d) { yield* paintHull(d, rd); });
  const woodMap = laterTexture(1024, 512, true, [150, 130, 105, 120], function* (d) {
    yield* paintCap(d, rd, cap.p, cap.round);
    yield* paintWoodBand(d, rd, OLD0, OLD_ROWS, OLD_U, OLD_V, 71, false);
    yield* paintWoodBand(d, rd, OAR0, OAR_ROWS, OAR_U, OAR_V, 73, true);
    rough.needsUpdate = true;
  });
  const paintMat = skinMaterial(hullMap, rough, 'r', 1.6);
  const woodMat = skinMaterial(woodMap, rough, 'g', 1.8);
  // (galvanised: dull and pale, more grey paint than mirror)
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.45, roughness: 0.55, vertexColors: true, envMapIntensity: 0.7 });
  const ropeMat = ropeMaterial();
  const bucketMat = new THREE.MeshStandardMaterial({ color: 0xc8322c, roughness: 0.5, metalness: 0, vertexColors: true });
  // (dark: it lies in the shadow of the boat, and only its shine shows)
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x0c1310, roughness: 0.14, metalness: 0, envMapIntensity: 0.45, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  shine([metalMat, waterMat]);

  const paint: THREE.BufferGeometry[] = [], wood: THREE.BufferGeometry[] = [], metal: THREE.BufferGeometry[] = [], rope: THREE.BufferGeometry[] = [], plastic: THREE.BufferGeometry[] = [], water: THREE.BufferGeometry[] = [];
  const vOut = (k: number, f: number): number => (k * OUT_ROWS + 1.5 + clamp(f) * (OUT_ROWS - 3)) / 512;
  const vIn = (k: number, f: number): number => (IN0 + k * IN_ROWS + 1.5 + clamp(f) * (IN_ROWS - 3)) / 512;
  const uOf = (x: number): number => (x - U0) / ULEN;
  /** Weathered wood laid on a piece: a random place in the picture, `span` metres round its section at most. */
  const oldUV = (span: number): ((along: number, round: number) => [number, number]) => {
    const u0 = rnd(), v0 = rnd() * Math.max(0, OLD_V - span - 0.01);
    return (along, round) => [u0 + along / OLD_U, (OLD0 + 1 + ((v0 + round) / OLD_V) * (OLD_ROWS - 2)) / 512];
  };
  /** A point on the hull's skin (side -1 near, +1 far), raked at the stern. */
  const P = (side: number, x: number, d: number, y: number): THREE.Vector3 => V(x + rake(x, y), y, C + side * d);

  // ---- planking: each plank's lower edge stands out over the next, outside; inside, their upper edges make ledges ----
  const ST = 46, stations: number[] = [], secs: Sec[] = [];
  for (let i = 0; i < ST; i++) { const x = BOW_X + (PLAN.stern - BOW_X) * Math.pow(i / (ST - 1), 1.3); stations.push(x); secs.push(section(x)); }
  const OUTER: [number, number][] = [[-0.12, 0], [0, 0], [0.93, 0.0108], [0.975, 0.0119], [1, 0.0088], [1, 0.0006]];
  const INNER: [number, number][] = [[0, -0.0004], [0.012, -0.0105], [0.05, -0.0117], [1, -0.0004]];
  // (each station's points worked out once for both sides: the near side is the far side mirrored)
  const pts = new Map<number, Float32Array>();
  const ptsAt = (g: number, o: number): Float32Array => {
    const key = Math.round(g * 1e5) * 100 + Math.round(o * 1e4);
    let a = pts.get(key);
    if (!a) {
      a = new Float32Array(ST * 3);
      for (let i = 0; i < ST; i++) {
        const q = at(secs[i], g), d = q.d + o * q.nd, y = q.y + o * q.ny;
        a[i * 3] = stations[i] + rake(stations[i], y); a[i * 3 + 1] = y; a[i * 3 + 2] = d;
      }
      pts.set(key, a);
    }
    return a;
  };
  for (const side of [-1, 1]) for (let k = 0; k < STRAKES; k++) {
    const outer = k === 0 ? OUTER.slice(1) : OUTER, inner = k === 0 ? [[0, -0.012], [0.05, -0.0117], [1, -0.0004]] as [number, number][] : INNER;
    // (each plank its own shade: some have been repainted since)
    const tone = 0.93 + rnd() * 0.11;
    for (const [rows, sign] of [[outer, 1], [inner, -1]] as const) {
      const lines = rows.map(([f, o]) => ptsAt((k + f) / STRAKES, o));
      paint.push(grid(ST, rows.length, (i, j) => {
        const a = lines[j];
        return [a[i * 3], a[i * 3 + 1], C + side * a[i * 3 + 2]];
      }, (i, j) => [uOf(stations[i]), sign > 0 ? vOut(k, rows[j][0]) : vIn(k, rows[j][0])], (i, j) => {
        if (sign > 0) return tone;
        // inside: darker low down and up under the gunwale
        const y = lines[j][i * 3 + 1];
        return tone * (0.72 + 0.28 * smooth(-0.75, -0.3, y)) * (1 - 0.25 * smooth(-0.06, -0.01, y));
      }, () => {
        const q = at(secs[ST >> 1], (k + 0.5) / STRAKES);
        return V(0, q.ny * sign, side * q.nd * sign);
      }));
    }
  }

  // ---- the transom: a few boards' worth of paint, its top a little crowned and proud ----
  {
    const sx = PLAN.stern, s = section(sx), top = sheer(sx) + 0.012, wHalf = breadthAt(s, sheer(sx) - 0.02) + 0.012;
    const pts: THREE.Vector2[] = [];
    const side: [number, number][] = [];
    for (let i = 0; i <= 24; i++) { const q = at(s, i / 24); side.push([q.d + 0.012 * q.nd, q.y + 0.012 * q.ny]); }
    for (let i = side.length - 1; i >= 0; i--) pts.push(new THREE.Vector2(-side[i][0], side[i][1]));
    for (let i = 0; i <= 10; i++) { const z = -wHalf + (2 * wHalf * i) / 10; pts.push(new THREE.Vector2(z, top + 0.025 * (1 - (z / wHalf) ** 2))); }
    for (let i = 0; i < side.length - 1; i++) pts.push(new THREE.Vector2(side[i][0], side[i][1]));
    const shape = new THREE.Shape(pts);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.024, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, curveSegments: 1 });
    paint.push(solid(geo, (v) => v.set(sx + rake(sx, v.y) - v.z, v.y, C + v.x), (v) => {
      const b = clamp((top + 0.03 - v.y) / 0.24, 0, 3.99), k = Math.floor(b);
      return [uOf(-1.9 + (v.z - C + 0.6)), v.x > sx + rake(sx, v.y) - 0.012 ? vOut(k, b - k) : vIn(k, b - k)];
    }, 0.97));
  }

  // ---- stem and keel: one piece of wood down the stem and along the bottom, painted with the hull ----
  {
    const frames: Frame[] = [];
    const path: THREE.Vector3[] = [];
    const head = sheer(PLAN.bow) + 0.035;
    for (let i = 0; i < 6; i++) { const t = i / 6; path.push(V(-2.335 + 0.005 * t, head + (WL - head) * t, C)); }
    for (let i = 0; i <= 40; i++) {
      const t = Math.pow(i / 40, 1.7), x = BOW_X + 0.006 + (PLAN.stern - 0.01 - BOW_X) * t, y = keel(x);
      path.push(V(x + rake(x, y), y, C));
    }
    for (let i = 0; i < path.length; i++) {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], t = b.clone().sub(a).normalize();
      frames.push({ p: path[i], a: V(t.y, -t.x, 0), c: V(0, 0, 1) });
    }
    paint.push(sweep(frames, (i) => {
      const w = i < 7 ? 0.0225 : mix(0.0225, 0.017, smooth(7, 20, i));
      const top = i === 0 ? 0.5 : 1;
      return roundRect(-0.022 * top, -w * top, 0.03 * top, w * top, 0.009 * top, 2);
    }, (along, round) => [uOf(-1.7) + along / ULEN, vOut(4, 0.15 + round * 4)], () => 0.95, true));
  }

  // ---- the gunwale: capping and outwale in one, along the plan's edge, rising with the sheer ----
  const railFrames = (side: number, x0: number, x1: number, n: number, cluster = 1.5): Frame[] => {
    const out: Frame[] = [];
    for (let i = 0; i < n; i++) {
      const x = x0 + (x1 - x0) * Math.pow(i / (n - 1), cluster);
      const e = (q: number): THREE.Vector3 => V(q, sheer(q), C + side * half(q));
      const p = e(x), t = e(Math.min(x1, x + 0.004)).sub(e(Math.max(PLAN.bow + 1e-4, x - 0.004))).normalize();
      const n0 = V(side * t.z, 0, -side * t.x).normalize();
      const up = new THREE.Vector3().crossVectors(t, n0).normalize();
      if (up.y < 0) up.negate();
      out.push({ p, a: n0, c: up });
    }
    return out;
  };
  const capPer = cap.p.reduce((s, q, i) => s + Math.hypot(q[0] - cap.p[(i + 1) % cap.p.length][0], q[1] - cap.p[(i + 1) % cap.p.length][1]), 0);
  for (const side of [-1, 1]) {
    wood.push(sweep(railFrames(side, PLAN.bow + 0.004, PLAN.stern + 0.003, 56), cap.p, (_, round) => {
      return [0, (CAP0 + 1 + clamp(round / capPer) * (CAP_ROWS - 2)) / 512];
    }, () => 1, true));
    // the strip's u is its x along the boat (set after: the sweep counts length along the curve)
    const g = wood[wood.length - 1], p = g.getAttribute('position'), uv = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) uv.setX(i, capU(p.getX(i)) + (side > 0 ? 0.43 : 0));
    // inwale: inside the ribs' heads, under the capping
    const inw = sweep(railFrames(side, -2.18, PLAN.stern - 0.06, 40, 1), roundRect(0.054, -0.076, 0.079, -0.024, 0.006, 2), oldUV(0.16), () => 0.98, true);
    wood.push(tinted(inw, 1.25, 1.12, 0.92));
  }
  // the bow's breasthook, over where the two gunwales meet
  {
    const xs = -2.02, pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 10; i++) { const x = xs + ((PLAN.bow - xs) * i) / 10; pts.push(new THREE.Vector2(x, -half(x) - 0.003)); }
    for (let i = 10; i >= 0; i--) { const x = xs + ((PLAN.bow - xs) * i) / 10; pts.push(new THREE.Vector2(x, half(x) + 0.003)); }
    for (let i = 1; i < 8; i++) { const z = half(xs) * (1 - (2 * i) / 8); pts.push(new THREE.Vector2(xs - 0.07 * (1 - (z / half(xs)) ** 2), z)); }
    const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.014, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.008, bevelSegments: 2, curveSegments: 1 });
    wood.push(solid(geo, (v) => v.set(v.x, sheer(v.x) + 0.006 - v.z, C + v.y), (v) => [0.37 + v.x / OLD_U, (OLD0 + 1 + ((0.1 + (v.z - C) * 0.25) / OLD_V) * (OLD_ROWS - 2)) / 512], 1));
    tinted(wood[wood.length - 1], 1.3, 1.16, 0.95);
  }

  // ---- ribs, bent in one length from gunwale to gunwale, with copper roves at every land ----
  const rv: number[] = [], rn: number[] = [], rc: number[] = [], ri: number[] = [];
  for (const x of RIBS) {
    const s = section(x), path: THREE.Vector3[] = [], ins: THREE.Vector3[] = [];
    const g0 = 0.014 / s.len, N = 12;
    // down the near side to the keel, then up the far side
    for (const side of [-1, 1]) for (let i = side < 0 ? 0 : 1; i <= N; i++) {
      const g = side < 0 ? g0 + ((1 - g0) * i) / N : 1 - ((1 - g0) * i) / N;
      const q = at(s, g);
      path.push(P(side, x, q.d - 0.022 * q.nd, q.y - 0.022 * q.ny));
      ins.push(V(0, -q.ny, -side * q.nd).normalize());
    }
    // painted with the inside, as they are in a painted boat
    const frames = path.map((p, i) => ({ p, a: V(1, 0, 0), c: ins[i] })), t0 = 0.86 + rnd() * 0.08;
    paint.push(sweep(frames, roundRect(-0.016, -0.0095, 0.016, 0.0095, 0.005, 1), (along, round) => [uOf(x) + (along + round) / ULEN, vIn(1, 0.6)], () => t0));
    // roves: a small copper dome where each land crosses the rib
    for (const side of [-1, 1]) for (let k = 1; k < STRAKES; k++) {
      const q = at(s, k / STRAKES);
      const p = P(side, x, q.d - 0.0325 * q.nd, q.y - 0.0325 * q.ny);
      if (p.y < FLOOR - 0.01 && x > -1.8 && x < 1.6) continue;
      // (a low six-sided dome, its point toward the middle of the boat)
      const ny = -q.ny, nz = -side * q.nd, o = rv.length / 3, green = rnd() < 0.25;
      const cr = green ? 0.17 : 0.36, cg = green ? 0.27 : 0.2, cb = green ? 0.22 : 0.12;
      rv.push(p.x, p.y + ny * 0.003, p.z + nz * 0.003); rn.push(0, ny, nz); rc.push(cr, cg, cb);
      for (let e = 0; e < 6; e++) {
        const a = (e / 6) * Math.PI * 2, ca = Math.cos(a) * 0.0048, sa = Math.sin(a) * 0.0048;
        // round the dome: along the boat (x) and across the rib (the axis turned a quarter round x)
        rv.push(p.x + ca, p.y + nz * sa, p.z - ny * sa);
        rn.push(Math.cos(a) * 0.6, ny * 0.8 + nz * Math.sin(a) * 0.6, nz * 0.8 - ny * Math.sin(a) * 0.6);
        rc.push(cr, cg, cb);
        ri.push(o, o + 1 + e, o + 1 + ((e + 1) % 6));
      }
    }
  }

  // ---- stringers, the thwarts on them, and their knees ----
  for (const side of [-1, 1]) {
    const yR = SEAT - 0.028 - 0.025, frames: Frame[] = [];
    for (let i = 0; i <= 30; i++) {
      const x = -1.86 + (3.62 * i) / 30, d = breadthAt(section(x), yR) - 0.0315;
      const d2 = breadthAt(section(x + 0.01), yR) - 0.0315, t = V(0.01, 0, side * (d2 - d)).normalize();
      // (in toward the middle, square to the stringer's run)
      frames.push({ p: P(side, x, d, yR), a: V(side * t.z, 0, -side * t.x), c: V(0, 1, 0) });
    }
    wood.push(tinted(sweep(frames, roundRect(0, -0.025, 0.018, 0.025, 0.005, 2), oldUV(0.15), () => 0.95, true), 0.95, 0.9, 0.85));
  }
  for (const tx of THWARTS) {
    const s = section(tx), yT = SEAT, halfLen = breadthAt(s, yT - 0.014) - 0.033, w = tx === 1.13 ? 0.22 : 0.2;
    const frames: Frame[] = [];
    for (let i = 0; i <= 1; i++) frames.push({ p: V(tx + rake(tx, yT), yT - 0.014, C - halfLen + 2 * halfLen * i), a: V(1, 0, 0), c: V(0, 1, 0) });
    wood.push(tinted(sweep(frames, roundRect(-w / 2, -0.014, w / 2, 0.014, 0.009, 3), oldUV(0.5), () => 1, true), 1.08, 1.0, 0.9));
    // hanging knees from the thwart up to the gunwale
    for (const side of [-1, 1]) {
      const ks = new THREE.Shape();
      ks.moveTo(0, 0); ks.lineTo(0.15, 0); ks.lineTo(0.15, 0.02);
      ks.quadraticCurveTo(0.045, 0.035, 0.026, 0.175);
      ks.lineTo(0, 0.175); ks.lineTo(0, 0);
      const kg = new THREE.ExtrudeGeometry(ks, { depth: 0.026, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 6 });
      const zIn = C + side * (breadthAt(s, yT + 0.08) - 0.034);
      const kx = tx + (side < 0 ? 0.07 : -0.07);
      const u0 = rnd(), v0 = rnd() * 0.3;
      wood.push(tinted(solid(kg, (v) => v.set(kx + v.z - 0.013, yT + v.y, zIn - side * v.x), (v) => [u0 + (v.y - yT + (v.z - C) * side) / OLD_U, (OLD0 + 1 + ((v0 + (v.x - kx) + 0.02) / OLD_V) * (OLD_ROWS - 2)) / 512], 1, side < 0), 0.98, 0.9, 0.82));
    }
  }

  // ---- floor boards, with gaps, short of the hull's curve at their ends ----
  const fb = 11, pitch = 0.118, room: number[] = [];
  for (let i = 0; i <= 44; i++) room.push(breadthAt(section(-1.88 + i * 0.08), FLOOR - 0.02) - 0.032);
  for (let j = 0; j < fb; j++) {
    const zc = (j - (fb - 1) / 2) * pitch, need = Math.abs(zc) + 0.05 + 0.012;
    let i0 = 23, i1 = 23;
    while (i0 > 0 && room[i0 - 1] > need) i0--;
    while (i1 < 44 && room[i1 + 1] > need) i1++;
    const x0 = -1.88 + i0 * 0.08 + 0.02, x1 = Math.min(1.6, -1.88 + i1 * 0.08 - 0.02);
    const frames: Frame[] = [V(x0, 0, 0), V(x1, 0, 0)].map((p) => ({ p, a: V(0, 0, 1), c: V(0, 1, 0) }));
    const t0 = 0.82 + rnd() * 0.14;
    const b = sweep(frames, roundRect(C + zc - 0.05, FLOOR - 0.019, C + zc + 0.05, FLOOR, 0.004, 2), oldUV(0.15), () => t0, true);
    wood.push(tinted(b, 0.82, 0.8, 0.78));
  }
  // bearers under them at each end, so they rest on something
  for (const bx of [-1.62, -0.3, 1.0]) {
    const half2 = breadthAt(section(bx), FLOOR - 0.03) - 0.04;
    const frames: Frame[] = [0, 1].map((i) => ({ p: V(bx, FLOOR - 0.019, C - half2 + 2 * half2 * i), a: V(1, 0, 0), c: V(0, 1, 0) }));
    wood.push(tinted(sweep(frames, roundRect(-0.022, -0.05, 0.022, 0, 0.004, 1), oldUV(0.2), () => 0.6, true), 0.7, 0.66, 0.6));
  }

  // ---- oarlocks: a block on each gunwale, a galvanised plate and the horned lock in it ----
  for (const side of [-1, 1]) {
    const frames = railFrames(side, OARLOCK - 0.12, OARLOCK + 0.12, 9, 1);
    wood.push(sweep(frames, (i) => {
      const t = i / 8, hgt = 0.006 + 0.026 * Math.pow(Math.sin(Math.PI * t), 0.45);
      return roundRect(0.006, -0.004, 0.084, hgt, Math.min(0.008, hgt * 0.45), 2);
    }, (_, r) => [0, (CAP0 + 40 + r * 300) / 512], () => 1, true));
    const g = wood[wood.length - 1], p = g.getAttribute('position'), uv = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) uv.setX(i, capU(p.getX(i)) + 0.3);
    const f = railFrames(side, OARLOCK - 0.001, OARLOCK + 0.001, 2, 1)[0];
    const top = f.p.clone().addScaledVector(f.a, 0.045).addScaledVector(f.c, 0.032);
    const plate = new THREE.CylinderGeometry(0.03, 0.031, 0.004, 14);
    plate.translate(top.x, top.y + 0.002, top.z);
    const shank = new THREE.CylinderGeometry(0.0075, 0.0075, 0.075, 8);
    shank.translate(top.x, top.y - 0.02, top.z);
    const horn = new THREE.TorusGeometry(0.03, 0.0065, 6, 14, Math.PI);
    horn.rotateZ(Math.PI);
    horn.translate(top.x, top.y + 0.044, top.z);
    const tips = [-1, 1].map((sx) => { const t = new THREE.SphereGeometry(0.0085, 8, 6); t.translate(top.x + sx * 0.03, top.y + 0.044, top.z); return t; });
    for (const m of [plate, shank, horn, ...tips]) { m.deleteAttribute('uv'); metal.push(tinted(m, 0.62, 0.63, 0.62)); }
  }

  // ---- the oars, lying along the far side, looms on the rowing thwart and blades on the floor boards ----
  for (const [zo, lift] of [[1.15, 0], [1.28, 0.012]] as const) {
    const L = 2.42;
    const prof: [number, number, number][] = [
      [0.0005, 0, 0.7], [0.012, 0.002, 0.7], [0.016, 0.012, 0.72], [0.0168, 0.1, 0.75], [0.013, 0.125, 0.85], [0.018, 0.15, 1], [0.025, 0.3, 1],
      [0.025, 0.58, 1], [0.0275, 0.585, 0.22], [0.0275, 0.84, 0.22], [0.034, 0.845, 0.2], [0.034, 0.865, 0.2], [0.026, 0.87, 1], [0.021, 1.45, 1], [0.017, 1.62, 1], [0.012, 1.72, 1],
    ];
    const loom = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 10);
    const pc = loom.getAttribute('position').count, cc = new Float32Array(pc * 3), uv = loom.getAttribute('uv');
    const u0 = rnd(), v0 = rnd() * 0.06;
    for (let j = 0; j <= 10; j++) for (let i = 0; i < prof.length; i++) {
      const k = j * prof.length + i, t = prof[i][2];
      cc[k * 3] = t * (t < 0.5 ? 0.9 : 1); cc[k * 3 + 1] = t * (t < 0.5 ? 0.62 : 1); cc[k * 3 + 2] = t * (t < 0.5 ? 0.5 : 1);
      uv.setXY(k, u0 + prof[i][1] / OAR_U, (OAR0 + 1 + ((v0 + (j / 10) * 0.16) / OAR_V) * (OAR_ROWS - 2)) / 512);
    }
    loom.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3));
    const bs = new THREE.Shape();
    bs.moveTo(-0.012, 1.6);
    bs.bezierCurveTo(-0.03, 1.72, -0.062, 1.82, -0.064, 1.95);
    bs.lineTo(-0.064, 2.33);
    bs.quadraticCurveTo(-0.063, L, 0, L);
    bs.quadraticCurveTo(0.063, L, 0.064, 2.33);
    bs.lineTo(0.064, 1.95);
    bs.bezierCurveTo(0.062, 1.82, 0.03, 1.72, 0.012, 1.6);
    bs.lineTo(-0.012, 1.6);
    const blade = solid(new THREE.ExtrudeGeometry(bs, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.005, bevelSegments: 2, curveSegments: 6 }), (v) => v.set(v.x, v.y, v.z - 0.004), (v) => [u0 + v.y / OAR_U, (OAR0 + 1 + ((v0 + 0.02 + (v.x + 0.07) * 0.9) / OAR_V) * (OAR_ROWS - 2)) / 512], 1);
    tinted(blade, 0.55, 0.42, 0.33);
    // lay it: the loom resting on the rowing thwart, the handle out aft of it, the blade's tip on the boards toward the bow
    const rest = V(1.13, SEAT + 0.026 + lift, zo), over = 0.3;
    const dir = V(-1, (FLOOR + 0.012 - rest.y) / (L - over), 0.004).normalize();
    const handle = rest.clone().addScaledVector(dir, -over);
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir);
    const roll = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI / 2);
    for (const part of [loom, blade]) {
      part.applyQuaternion(roll);
      part.applyQuaternion(q);
      part.translate(handle.x, handle.y, handle.z);
      wood.push(part);
    }
  }

  // ---- the bow ring, a coil of rope and the painter from it over the stem head to the ring ----
  const ringAt = V(-2.375, -0.005, C);
  {
    const eye = new THREE.TorusGeometry(0.011, 0.0038, 6, 12);
    eye.translate(ringAt.x + 0.004, ringAt.y + 0.002, C);
    const ring = new THREE.TorusGeometry(0.034, 0.0048, 6, 18);
    ring.rotateY(Math.PI / 2);
    ring.rotateZ(0.25);
    ring.translate(ringAt.x - 0.012, ringAt.y - 0.035, C);
    for (const m of [eye, ring]) { m.deleteAttribute('uv'); metal.push(tinted(m, 0.56, 0.55, 0.52)); }
  }
  const tube = (pts: THREE.Vector3[], r: number, segs: number, tone: (t: number) => number): THREE.BufferGeometry => {
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const g = new THREE.TubeGeometry(curve, segs, r, 6, false);
    const len = curve.getLength(), uv = g.getAttribute('uv'), n = uv.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const t = uv.getX(i);
      uv.setX(i, (t * len) / 0.055);
      const k = tone(t);
      c[i * 3] = k; c[i * 3 + 1] = k; c[i * 3 + 2] = k * 0.97;
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    return g;
  };
  {
    const cx = -1.2, cz = 0.62, coil: THREE.Vector3[] = [];
    const turns = 5.2, n = Math.round(turns * 14);
    for (let i = 0; i <= n; i++) {
      const th = (i / n) * turns * Math.PI * 2, r = 0.13 + 0.016 * Math.sin(th * 0.37 + 1) + 0.008 * Math.sin(th * 1.7);
      coil.push(V(cx + Math.cos(th) * r + 0.015 * Math.sin(th * 0.23), FLOOR + 0.009 + 0.0055 * (th / (Math.PI * 2)) + 0.003 * Math.sin(th * 2.3), cz + Math.sin(th) * r * 0.92));
    }
    rope.push(tube(coil, 0.0085, n * 2, (t) => 0.82 + 0.1 * Math.sin(t * 40)));
    const last = coil[coil.length - 1], head = sheer(PLAN.bow);
    // (along the boards, down into the bow, up the inside of the stem and over the breasthook)
    const painter = [last, V(last.x - 0.12, FLOOR + 0.025, last.z + 0.05), V(-1.6, FLOOR + 0.011, 0.72), V(-1.84, FLOOR + 0.002, C - 0.01), V(-1.98, -0.62, C), V(-2.2, -0.6, C + 0.004), V(-2.285, -0.42, C + 0.006), V(-2.296, -0.1, C + 0.008), V(-2.3, 0.08, C + 0.014), V(-2.31, head + 0.016, C + 0.03), V(-2.356, head + 0.012, C + 0.034), V(-2.386, 0.08, C + 0.02), V(ringAt.x - 0.016, ringAt.y - 0.06, C + 0.004), V(ringAt.x - 0.006, ringAt.y - 0.072, C + 0.012), V(ringAt.x - 0.02, ringAt.y - 0.09, C + 0.02), V(ringAt.x - 0.03, ringAt.y - 0.16, C + 0.03)];
    rope.push(tube(painter, 0.0085, 90, (t) => (t > 0.85 ? 0.62 : 0.85)));
  }

  // ---- the red bait bucket, a wire handle laid over, a little water in it ----
  {
    const bx = 1.43, bz = 0.92;
    const prof = [[0.001, 0], [0.108, 0], [0.114, 0.005], [0.141, 0.226], [0.15, 0.232], [0.151, 0.245], [0.145, 0.251], [0.137, 0.247], [0.133, 0.236], [0.109, 0.02], [0.102, 0.013], [0.001, 0.013]];
    const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 22);
    const n = g.getAttribute('position').count, c = new Float32Array(n * 3);
    for (let j = 0; j <= 22; j++) for (let i = 0; i < prof.length; i++) {
      const k = j * prof.length + i, inner = i >= 8, scuff = 0.9 + 0.1 * Math.sin(j * 2.1 + i);
      const t = (inner ? 0.55 : 1) * scuff;
      c[k * 3] = t; c[k * 3 + 1] = t; c[k * 3 + 2] = t;
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    g.deleteAttribute('uv');
    g.translate(bx, FLOOR, bz);
    plastic.push(g);
    const arcPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * Math.PI;
      arcPts.push(V(bx + Math.cos(a) * 0.143, FLOOR + 0.215 + Math.sin(a) * 0.04, bz - Math.sin(a) * 0.14));
    }
    const h = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arcPts), 24, 0.0028, 5, false);
    h.deleteAttribute('uv');
    metal.push(tinted(h, 0.58, 0.58, 0.57));
    const w = new THREE.CircleGeometry(0.118, 20);
    w.rotateX(-Math.PI / 2);
    w.translate(bx, FLOOR + 0.12, bz);
    water.push(w);
  }

  // ---- the rod holder: a galvanised tube clamped inside the far gunwale ----
  const rodDir = V(0.12, 1, 0.2).normalize();
  const hx = 1.25, hs = section(hx), capIn = C + half(hx) - 0.088;
  const atRail = V(hx, 0, capIn - 0.032), holder = atRail.clone().addScaledVector(rodDir, -0.22 / rodDir.y);
  {
    const t = new THREE.LatheGeometry([[0.0001, -0.004], [0.026, -0.004], [0.026, 0.235], [0.031, 0.24], [0.031, 0.252], [0.024, 0.252], [0.022, 0.24], [0.022, 0.004]].map(([r, y]) => new THREE.Vector2(r, y)), 16);
    t.deleteAttribute('uv');
    t.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), rodDir));
    t.translate(holder.x, holder.y, holder.z);
    metal.push(tinted(t, 0.6, 0.61, 0.6));
    // its bracket to the inwale
    const inw = C + breadthAt(hs, -0.05) - 0.079;
    const mid = holder.clone().addScaledVector(rodDir, 0.17);
    const br = new THREE.BoxGeometry(0.05, 0.035, Math.max(0.01, inw - mid.z));
    br.deleteAttribute('uv');
    br.translate(mid.x, mid.y, (mid.z + inw) / 2);
    metal.push(tinted(br, 0.5, 0.5, 0.49));
  }

  // ---- bilge water down along the keel, under the boards ----
  {
    const yw = -0.705, pts: THREE.Vector2[] = [], back: THREE.Vector2[] = [];
    for (let x = -1.95; x <= 1.62; x += 0.08) {
      const b = breadthAt(section(x), yw) - 0.028;
      if (b <= 0.01) continue;
      pts.push(new THREE.Vector2(x, b));
      back.unshift(new THREE.Vector2(x, -b));
    }
    const sg = new THREE.ShapeGeometry(new THREE.Shape([...pts, ...back]));
    sg.rotateX(-Math.PI / 2);
    sg.translate(0, yw, C);
    sg.deleteAttribute('uv');
    water.push(sg);
  }

  // ---- one mesh for each material ----
  const add = (parts: THREE.BufferGeometry[], mat: THREE.Material, names: string[], shadow = true): THREE.Mesh => {
    const g = mergeGeometries(parts.map((p) => keep(p, names)));
    for (const p of parts) p.dispose();
    const m = new THREE.Mesh(g, mat);
    m.castShadow = shadow;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  paintedFirst(add(paint, paintMat, ['position', 'normal', 'uv', 'color']));
  paintedFirst(add(wood, woodMat, ['position', 'normal', 'uv', 'color']));
  const roves = new THREE.BufferGeometry();
  roves.setAttribute('position', new THREE.Float32BufferAttribute(rv, 3));
  roves.setAttribute('normal', new THREE.Float32BufferAttribute(rn, 3));
  roves.setAttribute('color', new THREE.Float32BufferAttribute(rc, 3));
  roves.setIndex(ri);
  add([...metal, orient(roves, [[0, ri.length / 3]])], metalMat, ['position', 'normal', 'color']);
  add(rope, ropeMat, ['position', 'normal', 'uv', 'color']);
  add(plastic, bucketMat, ['position', 'normal', 'color']);
  add(water, waterMat, ['position', 'normal'], false);
  return { group, plan: PLAN, holder };
}
