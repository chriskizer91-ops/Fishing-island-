/**
 * The laptop edition's row boat: the same old 4.3 m clinker dinghy as src/props/catchBoats/rowboat.ts (same lines, same
 * size, same chipped teal outside), its wood made after the owner's video of a catch. The rail is a broad double plank
 * of old hardwood, varnish flaked away in ragged tongues to bare silver-tan wood, split along the grain, wet in patches;
 * steel sockets for oars let into it, a little deck and a black clamp aft of him; inside, warm brown ribs and planks in
 * deep shade over pale slatted floor boards.
 *
 * Three sets of pictures, painted in code after the game starts, each of them colour, relief and surface (red: how much
 * varnish or water lies on it; green: how rough): the rail (one thousand texels to the metre), the hull's planks outside
 * and in, and loose wood (pale deck boards, dark frames, oars). How much sky each corner of the inside can see is worked
 * out from the boat's own shape (`skyAt`) and dims the light that does not come straight from the sun.
 */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { arc, dataTexture, fbm3, laterTexture, noise3, paintedFirst, roundRect, seeded, srgbByte, type Profile } from '../../../props/closeup';
import { shine } from '../../../props/catchBoats/light';
import { FLOOR, WATERLINE, hullShare, type CatchBoat, type HullPlan } from '../../../props/catchBoats/hull';

const PLAN: HullPlan = { beam: 1.55, bow: -2.35, bowFrom: -0.5, sternFrom: 0.9, stern: 1.95, transom: 0.72 };
const C = PLAN.beam / 2;
const WL = WATERLINE;
const STRAKES = 9;
/** The paint picture is laid along the boat from U0, ULEN metres long. */
const U0 = -2.45, ULEN = 4.5;
/** The paint picture's size, and its rows: 64 for each plank outside, the rest shared by the planks inside. */
const HW = 2048, HH = 1024, OUT_ROWS = 64, IN0 = 576, IN_ROWS = (HH - IN0) / STRAKES;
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
/** Only the height of that point (asked for every texel, so it makes nothing new). */
function heightAt(s: Sec, g: number): number {
  let lo = 0, hi = s.g.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s.g[m] > g) hi = m; else lo = m; }
  const w = s.g[hi] - s.g[lo];
  return w > 0 ? s.y[lo] + ((s.y[hi] - s.y[lo]) * (g - s.g[lo])) / w : s.y[lo];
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
function sweep(frames: Frame[], prof: Profile | ((i: number) => Profile), uv: (along: number, round: number, i: number, j: number) => [number, number], tint: (i: number, j: number) => number = () => 1, caps = false): THREE.BufferGeometry {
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
      const w = uv(along, s, i, j);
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
      const w = uv(along * (end ? 1 : 0), Math.abs(a + c), end, 0);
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

// ---- the pictures: how they are laid out ----

/**
 * The rail's picture covers RAIL_L metres along the boat from RAIL_X0 and then repeats without a seam; round the
 * section it is laid by the rows given to each point of the two profiles below (what nobody sees gets few).
 */
const RAIL_X0 = -0.78, RAIL_L = 2.1;
const RW = 2048, RH = 512;
const railU = (x: number): number => (x - RAIL_X0) / RAIL_L;
/** The wood picture: pale deck wood (floor, thwarts, shelf), dark varnished wood (ribs, knees, stringers), oar wood. Rows, and the metres they cover. */
const WW = 2048, WH = 1024;
interface Band { row: number; rows: number; u: number; v: number }
const DECK: Band = { row: 0, rows: 448, u: 2.0, v: 0.5 }, DARK: Band = { row: 448, rows: 416, u: 2.0, v: 0.5 }, OAR: Band = { row: 864, rows: 160, u: 2.4, v: 0.25 };
const bandV = (b: Band, m: number): number => (b.row + 1.5 + (m / b.v) * (b.rows - 3)) / WH;

/** The rail's two planks: a square outer beam (the hull's edge), and lower down inside it a broad flat one, with a dark open seam between. */
const BEAM = 0.058, SEAM = 0.012, PLANK0 = BEAM + SEAM, PLANK1 = 0.152, PLANK_TOP = -0.024, PLANK_LOW = -0.062;
/** Empty sockets for a second pair of oars, let into the inner plank. */
const SOCKET = 0.62;
/** The little deck at the rail's height just aft of where he stands. */
const DECK0 = 1.06, DECK1 = 1.355;

interface RailPart { p: Profile; round: number[]; row: number[]; row0: number; rows: number }
/** A part's profile (out from the rail's outer edge, up from the sheer), anticlockwise from a hidden point underneath; `see` is how much of the picture a stretch gets. */
function railPart(row0: number, rows: number, build: (go: (a: number, c: number, round: number, see: number) => void, bend: (a: number, c: number, r: number, from: number, to: number, n: number, round: number) => void) => void): RailPart {
  const p: Profile = [], round: number[] = [], see: number[] = [];
  build((a, c, rd, s) => { p.push([a, c]); round.push(rd); see.push(s); }, (a, c, r, from, to, n, rd) => {
    const q: Profile = [];
    arc(q, a, c, r, from, to, n);
    for (const k of q) { p.push(k); round.push(rd); see.push(1); }
  });
  const cum = [0], n = p.length;
  for (let i = 1; i <= n; i++) cum.push(cum[i - 1] + Math.hypot(p[i % n][0] - p[i - 1][0], p[i % n][1] - p[i - 1][1]) * see[i % n]);
  return { p, round, row: cum.map((s) => row0 + 1 + (s / cum[n]) * (rows - 2)), row0, rows };
}
const H = Math.PI / 2;
const outerBeam = (): RailPart => railPart(0, 266, (go, bend) => {
  go(0.034, -0.066, 0, 0.1);
  go(BEAM, -0.066, 0.2, 0.1);
  for (const c of [-0.05, -0.034, -0.02]) go(BEAM + 0.0005, c, 0, c < -0.04 ? 0.1 : 1);
  bend(BEAM - 0.0045, -0.0045, 0.0045, 0, H, 3, 1);
  for (let k = 1; k < 6; k++) go(mix(BEAM - 0.0045, 0.0075, k / 6), 0.0004 * Math.sin((k / 6) * Math.PI) - 0.0004, 0, 1);
  bend(0.0075, -0.0075, 0.0075, H, 2 * H, 4, 1);
  go(0, -0.018, 0, 1);
  bend(0.004, -0.028, 0.004, 2 * H, 2.6 * H, 1, 0.7);
  go(0.004, -0.034, 0, 1);
  go(0.004, -0.048, 0, 1);
  bend(0.009, -0.06, 0.005, 2 * H, 3 * H, 2, 0.8);
  go(0.022, -0.066, 0, 0.6);
});
const innerPlank = (): RailPart => railPart(266, 246, (go, bend) => {
  go(0.11, PLANK_LOW, 0, 0.1);
  bend(PLANK1 - 0.004, PLANK_LOW + 0.004, 0.004, -H, 0, 2, 0.8);
  go(PLANK1 + 0.0004, -0.048, 0, 1);
  go(PLANK1, -0.038, 0, 1);
  bend(PLANK1 - 0.0055, PLANK_TOP - 0.0055, 0.0055, 0, H, 3, 1);
  for (let k = 1; k < 7; k++) go(mix(PLANK1 - 0.0055, PLANK0 + 0.003, k / 7), PLANK_TOP - 0.0005 * Math.sin((k / 7) * Math.PI), 0, 1);
  bend(PLANK0 + 0.003, PLANK_TOP - 0.003, 0.003, H, 2 * H, 2, 0.8);
  go(PLANK0, -0.034, 0, 1);
  go(PLANK0, -0.046, 0, 0.6);
  // (the seam's floor)
  go(BEAM - 0.004, -0.046, 0, 0.6);
  go(BEAM - 0.004, PLANK_LOW, 0, 0.1);
});

// ---- the pictures: how they are painted ----

/** A quick noise from a table: `pu` cells along before it repeats, any number across. */
const TN = 512, TABLE = ((): Float32Array => {
  const r = seeded(5501), t = new Float32Array(TN * TN);
  for (let i = 0; i < t.length; i++) t[i] = r();
  return t;
})();
function nz(x: number, y: number, pu: number, s: number): number {
  let xi = Math.floor(x);
  const yi = Math.floor(y), fx = x - xi, fy = y - yi;
  xi %= pu; if (xi < 0) xi += pu;
  const x1 = xi + 1 === pu ? 0 : xi + 1;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const ox = s * 73, r0 = ((yi + s * 191) & 511) * TN, r1 = ((yi + 1 + s * 191) & 511) * TN, a = (xi + ox) & 511, b = (x1 + ox) & 511;
  const t = TABLE[r0 + a] * (1 - u) + TABLE[r0 + b] * u, w = TABLE[r1 + a] * (1 - u) + TABLE[r1 + b] * u;
  return t + (w - t) * v;
}

/** A split or scratch in the wood, drawn into a field that wraps along: `x` and `len` in metres, `row` where it starts, `wide` in rows, `drift` rows per metre. */
function split(f: Float32Array, W: number, lenU: number, r0: number, r1: number, x: number, len: number, row: number, wide: number, drift: number, deep: number, seed: number): void {
  const px = lenU / W, n = Math.max(2, Math.round(len / px));
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), X = x + i * px, taper = Math.min(1, Math.min(t, 1 - t) * 6);
    const c = row + drift * i * px + (nz(X * 9, seed * 3.1, 4096, 61) - 0.5) * 7 + (nz(X * 45, seed * 5.7, 4096, 62) - 0.5) * 2;
    const w = Math.max(0.35, wide * taper * (0.55 + 0.9 * nz(X * 22, seed * 1.3, 4096, 63)));
    const col = ((Math.round(X / px) % W) + W) % W;
    for (let r = Math.floor(c - w - 1); r <= c + w + 1; r++) {
      if (r < r0 || r >= r1) continue;
      const k = clamp(w + 0.5 - Math.abs(r - c)) * deep * Math.min(1, taper + 0.25), o = r * W + col;
      if (k > f[o]) f[o] = k;
    }
  }
}

/** Part of a height picture (millimetres) as a normal picture; `mx` and `my` are the millimetres to a texel along and across. */
function* reliefInto(h: Float32Array, W: number, r0: number, r1: number, mx: number, my: number, out: Uint8Array): Generator {
  const kx = 0.5 / mx, ky = 0.5 / my;
  for (let r = r0; r < r1; r++) {
    if ((r & 7) === 7) yield;
    const up = Math.min(r1 - 1, r + 1) * W, dn = Math.max(r0, r - 1) * W, m = r * W;
    for (let x = 0; x < W; x++) {
      const dx = (h[m + (x + 1 === W ? 0 : x + 1)] - h[m + (x === 0 ? W - 1 : x - 1)]) * kx, dy = (h[up + x] - h[dn + x]) * ky;
      const l = 1 / Math.sqrt(dx * dx + dy * dy + 1), o = (m + x) * 4;
      out[o] = (0.5 - dx * l * 0.5) * 255 + 0.5; out[o + 1] = (0.5 - dy * l * 0.5) * 255 + 0.5; out[o + 2] = (0.5 + l * 0.5) * 255 + 0.5; out[o + 3] = 255;
    }
  }
}

/** The three pictures of a painted surface. `s` holds how much varnish or water lies on it (red) and how rough it is (green). */
interface Skin { c: Uint8Array; s: Uint8Array; n: Uint8Array }

/** Where the varnish holds best and where it has gone (x along the boat, how far, how much): the big patches by him, on the outer beam and the inner plank. */
const HOLDS: [number, number, number][][] = [
  [[-0.52, 0.1, 0.12], [-0.3, 0.12, -0.12], [0.02, 0.13, 0.17], [0.27, 0.13, -0.2], [0.55, 0.05, 0.14], [0.72, 0.09, -0.12], [0.93, 0.08, 0.16]],
  [[-0.6, 0.1, -0.12], [-0.2, 0.16, 0.17], [0.1, 0.07, 0.14], [0.35, 0.13, -0.2], [SOCKET, 0.1, 0.22], [0.81, 0.05, -0.1], [0.97, 0.06, 0.12]],
];
/** The rail: old hardwood, its varnish flaked away in ragged tongues, bare silver-tan wood between, split along the grain, wet where he hauls fish in. */
function* paintRail(k: Skin, parts: RailPart[]): Generator {
  const W = RW, h = new Float32Array(W * RH), cracks = new Float32Array(W * RH), rnd = seeded(77);
  for (const [b, part] of parts.entries()) {
    const n = part.p.length;
    // the rows of the flat top
    let t0 = 1e9, t1 = 0;
    for (let i = 0; i < n; i++) if (part.p[i][1] > (b ? PLANK_TOP - 0.002 : -0.002)) { t0 = Math.min(t0, part.row[i]); t1 = Math.max(t1, part.row[i]); }
    const lo = part.row0, hi = part.row0 + part.rows;
    // one long split wanders the length of the inner plank; shorter ones here and there
    if (b) {
      split(cracks, W, RAIL_L, lo, hi, 0.1, 1.02, mix(t0, t1, 0.6), 1.5, 9, 1, 1);
      split(cracks, W, RAIL_L, lo, hi, 1.05, 0.62, mix(t0, t1, 0.66), 1.9, -12, 1, 2);
      split(cracks, W, RAIL_L, lo, hi, 1.62, 0.5, mix(t0, t1, 0.4), 1.1, 6, 0.9, 3);
    } else {
      split(cracks, W, RAIL_L, lo, hi, 0.22, 0.44, mix(t0, t1, 0.45), 1.2, 8, 0.95, 4);
      split(cracks, W, RAIL_L, lo, hi, 1.18, 0.33, mix(t0, t1, 0.62), 1.1, -6, 0.9, 5);
      split(cracks, W, RAIL_L, lo, hi, 1.7, 0.3, mix(t0, t1, 0.3), 1.0, 5, 0.9, 6);
    }
    for (let i = 0; i < 95; i++) split(cracks, W, RAIL_L, lo, hi, rnd() * RAIL_L, 0.015 + rnd() * rnd() * 0.16, lo + rnd() * part.rows, 0.35 + rnd() * 0.5, (rnd() - 0.5) * 16, 0.35 + rnd() * 0.5, 10 + i);
    yield;
    const P = (perM: number): number => Math.round(perM * RAIL_L);
    const p1_4 = P(1.4), p6 = P(6), p3 = P(3), p3_3 = P(3.3), p4_5 = P(4.5), p5 = P(5), p8 = P(8), p11 = P(11), p24 = P(24), p26 = P(26), p38 = P(38), p42 = P(42), p52 = P(52), p60 = P(60), p120 = P(120);
    const k1_4 = p1_4 / W, k6 = p6 / W, k3 = p3 / W, k3_3 = p3_3 / W, k4_5 = p4_5 / W, k5 = p5 / W, k8 = p8 / W, k11 = p11 / W, k24 = p24 / W, k26 = p26 / W, k38 = p38 / W, k42 = p42 / W, k52 = p52 / W, k60 = p60 / W, k120 = p120 / W;
    const holds = new Float32Array(W);
    for (let x = 0; x < W; x++) for (const [hx, wide, much] of HOLDS[b]) holds[x] += much * Math.exp(-((((((x + 0.5) / W) * RAIL_L + RAIL_X0 - hx) / wide) ** 2)));
    for (let r = lo; r < hi; r++) {
      if ((r & 1) === 1) yield;
      // where this row is round the section, and which way it faces
      let i = 0;
      while (i < n - 1 && part.row[i + 1] < r) i++;
      const A = part.p[i], B = part.p[(i + 1) % n], l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, q = clamp((r - part.row[i]) / (part.row[i + 1] - part.row[i] || 1));
      const na = (B[1] - A[1]) / l, nc = -(B[0] - A[0]) / l, a = mix(A[0], B[0], q), c = mix(A[1], B[1], q);
      const arris = mix(part.round[i], part.round[(i + 1) % n], q), top = smooth(0.6, 0.95, nc), inner = smooth(0.5, 0.9, na), outer = smooth(0.5, 0.9, -na);
      // how far round it this is, in metres: the grain and the flaking go over the edges without a break
      const s = (r - lo) * (b ? 0.00056 : 0.00058) + b * 1.7;
      // dirt that gathers in the seam and up under things
      const seam = b ? Math.max(smooth(PLANK0 + 0.007, PLANK0, a) * 0.75, smooth(PLANK0 + 0.0005, PLANK0 - 0.001, a)) : inner * smooth(-0.013, -0.036, c);
      for (let x = 0; x < W; x++) {
        const at = ((x + 0.5) / W) * RAIL_L + RAIL_X0, o = r * W + x;
        const warp = nz(x * k1_4, s * 22, p1_4, 1) * 4.5 + nz(x * k5, s * 60, p5, 2) * 0.9;
        const ringG = s * 105 + warp, rf = ringG - Math.floor(ringG), late = rf * rf * rf;
        const ring2 = s * 330 + warp * 3.1, rg = ring2 - Math.floor(ring2);
        const fibre = nz(x * k60, s * 1700, p60, 3), pore = smooth(0.66, 0.9, nz(x * k42, s * 1250, p42, 4));
        const dash = smooth(0.62, 0.9, nz(x * k24, s * 560, p24, 5)), tone = nz(x * k3, s * 30, p3, 6), tone2 = nz(x * k11, s * 75, p11, 7);
        // where the varnish still holds: big patches, their ends torn into tongues along the grain
        const big = nz(x * k3_3, s * 13, p3_3, 8) * 0.62 + nz(x * k8, s * 30, p8, 9) * 0.38;
        const tongue = nz(x * k24, s * 150, p24, 10) - 0.5, tooth = nz(x * k52, s * 480, p52, 11) - 0.5, nick = nz(x * k120, s * 1100, p120, 15) - 0.5;
        // long streaks: some of the grain runs dark, some gold, for a hand's length at a time
        const streak = nz(x * k6, s * 260, p6, 16), hair = smooth(0.62, 0.78, nz(x * k11, s * 1700, p11, 17));
        const vf = big + tongue * 0.13 + tooth * 0.19 + nick * 0.06 + (1 - top) * (0.15 - 0.08 * arris) - smooth(0.75, 1, arris) * 0.3 * smooth(0.5, 0.75, tone2) + holds[x] - 0.015;
        const varn = smooth(0.497, 0.512, vf), stain = smooth(0.42, 0.5, vf) * (1 - varn), lip = varn * smooth(0.54, 0.512, vf);
        // wet where the fish come over, and in runs
        const wetF = nz(x * k4_5, s * 24, p4_5, 12) * 0.6 + nz(x * k24, s * 130, p24, 13) * 0.25 + 0.3 * smooth(0.42, 0.12, Math.abs(at + 0.28)) + 0.24 * smooth(0.2, 0.06, Math.abs(at - 0.42)) - 0.04;
        const wet = Math.max(smooth(0.53, 0.62, wetF) * (0.35 + 0.65 * top), outer * smooth(0.36, 0.55, wetF) * 0.8);
        const ck = cracks[o];
        // bare wood: silver tan, faint brown pores, browner where the varnish has only just gone
        let t = (0.9 + 0.16 * tone + 0.1 * fibre) * (1 - 0.1 * late) * (1 - 0.05 * rg);
        const grey = smooth(0.3, 0.75, tone2 * 0.5 + tone * 0.5);
        let cr = mix(0.69, 0.61, grey) * t, cg = mix(0.55, 0.52, grey) * t, cb = mix(0.455, 0.47, grey) * t;
        const po = pore * 0.36 + dash * 0.3 * smooth(0.4, 0.75, tone2) + hair * 0.3 + (streak - 0.5) * 0.12;
        cr *= 1 - po * 0.8; cg *= 1 - po * 0.95; cb *= 1 - po * 1.05;
        cr = mix(cr, cr * 0.93, stain); cg = mix(cg, cg * 0.72, stain); cb = mix(cb, cb * 0.45, stain * 0.9);
        // under varnish: rich orange brown, streaked darker along the grain, paler where it is worn thin
        t = (0.82 + 0.3 * tone + 0.12 * fibre) * (1 - 0.24 * late) * (1 - 0.1 * rg);
        const thin = smooth(0.58, 0.5, vf) * 0.35 + smooth(0.6, 0.85, tone2) * 0.3 + smooth(0.45, 0.15, streak) * 0.45;
        let vr = mix(0.65, 0.74, thin) * t, vg = mix(0.24, 0.36, thin) * t, vb = mix(0.06, 0.155, thin) * t;
        const vd = dash * 0.42 + pore * 0.28 + hair * 0.26 + smooth(0.5, 0.85, streak) * 0.4;
        vr *= 1 - vd * 0.62; vg *= 1 - vd * 0.78; vb *= 1 - vd * 0.85;
        vr *= 1 - lip * 0.16; vg *= 1 - lip * 0.24; vb *= 1 - lip * 0.24;
        cr = mix(cr, vr, varn); cg = mix(cg, vg, varn); cb = mix(cb, vb, varn);
        // the sides are browner and dirtier than the top; water darkens bare wood most
        const side = (1 - top) * (1 - arris * 0.55) * 0.42 + seam * 0.5;
        cr *= 1 - side; cg *= 1 - side * 1.12; cb *= 1 - side * 1.22;
        const dk = wet * mix(0.5, 0.2, varn);
        cr *= 1 - dk; cg *= 1 - dk * 1.08; cb *= 1 - dk * 1.18;
        // black in the splits, and dirt trodden into the grain beside them
        const dirt = clamp(ck * 1.15) , grime = (b ? smooth(0.055, 0.035, Math.abs(at - SOCKET)) * smooth(0.13, 0.085, Math.abs(a - 0.113) + 0.06) * 0.35 : 0) + seam * 0.72;
        cr = mix(mix(cr, 0.05, grime), 0.018, dirt); cg = mix(mix(cg, 0.03, grime), 0.01, dirt); cb = mix(mix(cb, 0.018, grime), 0.006, dirt);
        const j = o * 4;
        k.c[j] = srgbByte(cr); k.c[j + 1] = srgbByte(cg); k.c[j + 2] = srgbByte(cb); k.c[j + 3] = 255;
        // the coat over it (varnish or water), and how rough: old varnish is satin, water sharp, bare wood dull
        const worn = clamp(varn * (0.62 + 0.5 * tone2) - dash * 0.12);
        k.s[j] = clamp(Math.max(worn, wet) * (1 - dirt)) * 255;
        k.s[j + 1] = clamp(mix(mix(0.86 - 0.08 * fibre, 0.5 + 0.2 * (1 - tone2), varn), 0.16, wet) + dirt * 0.5) * 255;
        h[o] = -pore * 0.075 * (1 - 0.6 * varn) - dash * 0.05 - late * 0.04 + fibre * 0.05 * (1 - 0.7 * varn) + varn * 0.11 + lip * 0.05 - ck * 1.1 + tone2 * 0.35 + nz(x * k26, s * 60, p26, 14) * 0.12;
      }
    }
    yield* reliefInto(h, W, lo, hi, (RAIL_L / W) * 1000, b ? 0.56 : 0.58, k.n);
  }
}

/** Loose wood (a band of the wood picture, repeating along): `kind` 0 pale deck boards, 1 dark varnished frames, 2 oiled ash. */
function* paintBand(k: Skin, h: Float32Array, b: Band, kind: 0 | 1 | 2, seed: number): Generator {
  const W = WW, r0 = b.row, r1 = b.row + b.rows, cracks = new Float32Array(W * b.rows), rnd = seeded(seed);
  const n = kind === 0 ? 70 : kind === 1 ? 40 : 8;
  for (let i = 0; i < n; i++) split(cracks, W, b.u, 0, b.rows, rnd() * b.u, 0.02 + rnd() * rnd() * 0.3, rnd() * b.rows, 0.3 + rnd() * rnd() * 1.1, (rnd() - 0.5) * 14, 0.4 + rnd() * 0.6, 200 + i);
  const knots: [number, number, number][] = [];
  if (kind < 2) for (let i = 0; i < 9; i++) knots.push([rnd() * b.u, rnd() * b.v, 0.004 + rnd() * 0.006]);
  const P = (perM: number): number => Math.round(perM * b.u);
  const p1 = P(1), p2_2 = P(2.2), p3 = P(3), p4 = P(4), p9 = P(9), p22 = P(22), p38 = P(38), p40 = P(40), p60 = P(60);
  const k1 = p1 / W, k2_2 = p2_2 / W, k3 = p3 / W, k4 = p4 / W, k9 = p9 / W, k22 = p22 / W, k38 = p38 / W, k40 = p40 / W, k60 = p60 / W;
  yield;
  for (let r = r0; r < r1; r++) {
    if ((r & 1) === 1) yield;
    const s = ((r - r0) / b.rows) * b.v, sd = s + kind * 2.3, here = knots.filter((q) => Math.abs(s - q[1]) < 3 * q[2]);
    for (let x = 0; x < W; x++) {
      const X = ((x + 0.5) / W) * b.u, o = r * W + x, j = o * 4;
      let kn = 0;
      for (let q = 0; q < here.length; q++) {
        const kr = here[q][2], dy = (s - here[q][1]) / kr;
        let dx = X - here[q][0]; if (dx > b.u / 2) dx -= b.u; else if (dx < -b.u / 2) dx += b.u;
        const d = (dx * dx) / (kr * kr * 6) + dy * dy; if (d < 9) kn = Math.max(kn, Math.exp(-d));
      }
      const warp = nz(x * k1, sd * 14, p1, 21) * 5 + nz(x * k4, sd * 50, p4, 22) * 0.9 + kn * 3;
      const g = sd * (kind === 2 ? 210 : 95) + warp, rf = g - Math.floor(g), late = rf * rf * rf;
      const fibre = nz(x * k60, sd * 1500, p60, 23), pore = smooth(0.66, 0.9, nz(x * k40, sd * 1000, p40, 24)), dash = smooth(0.62, 0.9, nz(x * k22, sd * 520, p22, 25));
      const tone = nz(x * k2_2, sd * 22, p2_2, 26), tone2 = nz(x * k9, sd * 60, p9, 27);
      const wearF = nz(x * k3, sd * 16, p3, 28) * 0.6 + nz(x * k9, sd * 40, p9, 29) * 0.4 + (nz(x * k38, sd * 260, p38, 30) - 0.5) * 0.16;
      const ck = cracks[(r - r0) * W + x];
      let cr: number, cg: number, cb: number, coat: number, ro: number, hh: number;
      const t = (0.8 + 0.3 * tone + 0.14 * fibre) * (1 - 0.2 * late) * (1 - 0.4 * kn);
      if (kind === 0) {
        // honey wood, most of its finish walked off: greyer where it is bare, still golden where not
        const gold = smooth(0.42, 0.56, wearF), worn = smooth(0.36, 0.24, wearF);
        cr = mix(mix(0.56, 0.58, gold), 0.53, worn) * t; cg = mix(mix(0.395, 0.345, gold), 0.43, worn) * t; cb = mix(mix(0.27, 0.19, gold), 0.35, worn) * t;
        const p = pore * 0.4 + dash * 0.34 * smooth(0.35, 0.7, tone2) + smooth(0.55, 0.85, nz(x * k4, sd * 420, p4, 31)) * 0.25;
        cr *= 1 - p * 0.62; cg *= 1 - p * 0.8; cb *= 1 - p * 0.9;
        const dirt = smooth(0.62, 0.8, tone2) * 0.22;
        cr *= 1 - dirt; cg *= 1 - dirt; cb *= 1 - dirt;
        coat = gold * 0.45 * (0.5 + 0.5 * tone2);
        ro = mix(0.78, 0.52, gold);
        hh = gold * 0.05;
      } else if (kind === 1) {
        // old dark varnish, rubbed through to paler wood in places
        const rub = smooth(0.6, 0.72, wearF), deep = smooth(0.5, 0.3, wearF);
        cr = mix(mix(0.4, 0.25, deep), 0.48, rub) * t; cg = mix(mix(0.165, 0.09, deep), 0.27, rub) * t; cb = mix(mix(0.04, 0.022, deep), 0.12, rub) * t;
        const p = pore * 0.3 + dash * 0.5;
        cr *= 1 - p * 0.6; cg *= 1 - p * 0.72; cb *= 1 - p * 0.8;
        coat = (1 - rub) * (0.35 + 0.5 * tone2);
        ro = mix(0.52, 0.8, rub);
        hh = (1 - rub) * 0.06;
      } else {
        // ash, oiled long ago: pale, straight grained, amber where the oil has held
        const amber = smooth(0.35, 0.75, tone);
        cr = mix(0.6, 0.5, amber) * t; cg = mix(0.48, 0.31, amber) * t; cb = mix(0.32, 0.14, amber) * t;
        const p = pore * 0.3 + dash * 0.2;
        cr *= 1 - p * 0.6; cg *= 1 - p * 0.7; cb *= 1 - p * 0.8;
        coat = amber * 0.35; ro = 0.7 - amber * 0.2; hh = 0;
      }
      cr = mix(cr, 0.03, ck); cg = mix(cg, 0.018, ck); cb = mix(cb, 0.01, ck);
      k.c[j] = srgbByte(cr); k.c[j + 1] = srgbByte(cg); k.c[j + 2] = srgbByte(cb); k.c[j + 3] = 255;
      k.s[j] = clamp(coat * (1 - ck)) * 255; k.s[j + 1] = clamp(ro + ck * 0.4 - 0.05 * fibre) * 255;
      h[o] = hh - pore * 0.08 - dash * 0.06 + late * 0.05 + fibre * 0.04 - ck * 0.8 + tone2 * 0.3 - kn * 0.1;
    }
  }
  yield* reliefInto(h, W, r0, r1, (b.u / W) * 1000, (b.v / b.rows) * 1000, k.n);
}

/**
 * The planks' paint, outside and in, laid along the whole boat. Each texel knows where on the hull it is, so the
 * waterline, the wet, the chalking where the sun falls and the rubbing at the oarlocks land where they would.
 */
function* paintHull(skin: Skin): Generator {
  const W = HW, H = HH, rnd = seeded(902), data = skin.c, high = new Float32Array(W * H);
  // scrapes: thin strokes along the outside planks, a few long, most short, more toward the ends where boats bump
  const scr = new Float32Array(W * H);
  for (let n = 0; n < 80; n++) {
    let x = rnd() * W;
    if (rnd() < 0.5) x = rnd() < 0.5 ? rnd() * W * 0.22 : W * (0.8 + rnd() * 0.15);
    const k = Math.floor(rnd() * rnd() * 5), y = k * OUT_ROWS + 3 + rnd() * (OUT_ROWS - 6), len = 8 + rnd() * rnd() * 180, ang = (rnd() - 0.5) * 0.12, deep = 0.35 + rnd() * 0.65;
    for (let i = 0; i < len; i++) {
      const px = Math.floor(x + i) % W, py = Math.floor(y + i * ang);
      if (py < k * OUT_ROWS + 1 || py >= (k + 1) * OUT_ROWS - 1) break;
      const v = deep * Math.min(1, Math.min(i, len - i) / 6);
      scr[py * W + px] = Math.max(scr[py * W + px], v);
    }
  }
  yield;
  // (what changes slowly along the boat is worked out for every third column)
  const shade = Array.from({ length: STRAKES }, (_, k) => noise3(k * 5.1, 0.5, 0.5, 44)), bigs = new Float32Array(H), patches = new Float32Array(H);
  for (let cx = 0; cx < W; cx++) {
    if ((cx & 3) === 3) yield;
    const x = U0 + ((cx + 0.5) / W) * ULEN;
    const sec = section(clamp(x, BOW_X, PLAN.stern)), plankW = sec.len / STRAKES;
    let rib = 1e9;
    for (const r of RIBS) rib = Math.min(rib, Math.abs(x - r));
    // runs of water down the outside from the gunwale, each its own length
    const run = noise3(cx * 0.185, 0.5, 2.5, 31) < 0.22 ? 0.06 + noise3(cx * 0.105, 4.5, 1.5, 32) * 0.3 : 0;
    for (let r = 0; r < H; r++) {
      const inside = r >= IN0;
      let k: number, f: number;
      if (!inside) { k = Math.floor(r / OUT_ROWS); f = (r - k * OUT_ROWS - 1) / (OUT_ROWS - 3); }
      else { const q = r - IN0; k = Math.min(STRAKES - 1, Math.floor(q / IN_ROWS)); f = (q - k * IN_ROWS - 1) / (IN_ROWS - 3); }
      const fc = clamp(f), y = heightAt(sec, (k + fc) / STRAKES), across = (k + fc) * plankW;
      if (cx % 3 === 0) {
        bigs[r] = fbm3(x * 1.3, across * 2.2, k * 0.37 + (inside ? 9 : 0), 11, 3);
        patches[r] = fbm3(x * 2.6, across * 7, k * 1.7 + (inside ? 20 : 0), 18, 2);
      }
      const big = bigs[r];
      const flake = fbm3(x * 7, across * 30, k * 3.1 + (inside ? 50 : 0), 12, 3);
      const patch = patches[r];
      const fine = noise3(x * 70, across * 150, k + 0.5, 13);
      const sc = scr[r * W + cx];
      let cr: number, cg: number, cb: number, h: number, ro: number;
      if (!inside) {
        const grain = noise3(x * 2.2, across * 240 + noise3(x * 0.7, across * 25, k, 9) * 6, k * 5.3, 14);
        const late = Math.pow(grain, 2.5);
        const woodR = (0.15 - 0.05 * late) * (0.82 + fine * 0.3), woodG = (0.13 - 0.045 * late) * (0.82 + fine * 0.3), woodB = (0.105 - 0.04 * late) * (0.82 + fine * 0.3);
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
        // inside: planks of the same hardwood, their varnish gone dark, rubbed pale here and there, dirt on every ledge
        const ringG = across * 95 + k * 7.3 + nz(x * 1.4 + 9, across * 18 + k * 31, 4096, 41) * 5, rf = ringG - Math.floor(ringG), lateIn = rf * rf * rf;
        const wear = nz(x * 3 + 9, across * 16 + k * 37, 4096, 42) * 0.62 + flake * 0.38, dash = smooth(0.6, 0.85, nz(x * 22 + 99, across * 420, 4096, 43));
        const rub = smooth(0.62, 0.7, wear), t = (0.72 + 0.4 * big + 0.12 * fine) * (1 - 0.22 * lateIn) * (0.88 + 0.24 * shade[k]);
        cr = mix(mix(0.3, 0.21, patch), 0.45, rub) * t; cg = mix(mix(0.125, 0.082, patch), 0.3, rub) * t; cb = mix(mix(0.038, 0.026, patch), 0.17, rub) * t;
        cr *= 1 - dash * 0.4; cg *= 1 - dash * 0.48; cb *= 1 - dash * 0.55;
        // dark runs where rain and spray have dripped down from the rail, and dirt where the ribs cross
        const run2 = run > 0 ? 0.3 * smooth(sheer(x) - 0.03 - run * 1.6, sheer(x) - 0.03, y) : 0;
        const dirt = Math.max(smooth(0.5, 0.75, patch) * 0.2 + run2, 0.62 * smooth(0.034, 0.019, rib));
        cr *= 1 - dirt; cg *= 1 - dirt * 1.05; cb *= 1 - dirt * 1.1;
        // (the land above throws each plank's top edge into the dark; the ledge below it holds grit)
        const ledge = smooth(0.16, 0, f) * (0.5 + 0.5 * big);
        cr = mix(cr, 0.03, ledge * 0.7); cg = mix(cg, 0.02, ledge * 0.7); cb = mix(cb, 0.012, ledge * 0.7);
        const stain = smooth(-0.44, -0.62, y + (big - 0.5) * 0.06);
        cr = mix(cr, 0.035, stain * 0.8); cg = mix(cg, 0.026, stain * 0.8); cb = mix(cb, 0.014, stain * 0.8);
        h = 0.6 - lateIn * 0.06 - dash * 0.08 + rub * -0.05 + ledge * 0.05;
        ro = mix(mix(0.46 + 0.25 * big, 0.8, rub), 0.3, stain);
      }
      const o = (r * W + cx) * 4;
      data[o] = srgbByte(cr); data[o + 1] = srgbByte(cg); data[o + 2] = srgbByte(cb); data[o + 3] = 255;
      skin.s[o + 1] = clamp(ro) * 255;
      high[r * W + cx] = h * (inside ? 1.5 : 0.9);
    }
  }
  yield* reliefInto(high, W, 0, IN0, (ULEN / W) * 1000, 110 / OUT_ROWS, skin.n);
  yield* reliefInto(high, W, IN0, H, (ULEN / W) * 1000, 110 / IN_ROWS, skin.n);
}

/** The three pictures of a skin as textures, blank now and painted later (in the order asked for). */
function skinOf(W: number, H: number, colour: [number, number, number, number], surface: [number, number, number, number], paint: (k: Skin) => Generator): { map: THREE.DataTexture; surface: THREE.DataTexture; normal: THREE.DataTexture } {
  const surfaceMap = laterTexture(W, H, false, surface, function* () { /* filled with the colours below */ });
  const normal = laterTexture(W, H, false, [128, 128, 255, 255], function* () { /* the same */ });
  const bytes = (t: THREE.DataTexture): Uint8Array => (t.image as { data: Uint8Array }).data;
  const map = laterTexture(W, H, true, colour, function* (c) {
    yield* paint({ c, s: bytes(surfaceMap), n: bytes(normal) });
    surfaceMap.needsUpdate = true;
    normal.needsUpdate = true;
  });
  for (const t of [map, surfaceMap, normal]) t.anisotropy = 8;
  return { map, surface: surfaceMap, normal };
}
/** A ramp from black to white: with a second set of texture places it lets each corner of a mesh say how much sky it sees. */
function skyRamp(): THREE.DataTexture {
  const d = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = i; d[i * 4 + 3] = 255; }
  const t = dataTexture(d, 256, 1, false);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  t.channel = 1;
  return t;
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

  // the pictures (painted in spare moments)
  const beam = outerBeam(), plank = innerPlank();
  const hullSkin = skinOf(HW, HH, [70, 70, 62, 255], [0, 150, 0, 255], paintHull);
  const railSkin = skinOf(RW, RH, [190, 150, 110, 255], [60, 170, 0, 255], (k) => paintRail(k, [beam, plank]));
  const woodSkin = skinOf(WW, WH, [160, 120, 80, 255], [60, 170, 0, 255], function* (k) {
    const h = new Float32Array(WW * WH);
    yield* paintBand(k, h, DECK, 0, 71);
    yield* paintBand(k, h, DARK, 1, 72);
    yield* paintBand(k, h, OAR, 2, 73);
  });
  const ramp = skyRamp();
  // (varnish and water are a clear coat over the wood: its own sharp shine, following the wood's relief only a little)
  const varnished = (k: ReturnType<typeof skinOf>, relief: number): THREE.MeshPhysicalMaterial => new THREE.MeshPhysicalMaterial({
    map: k.map, normalMap: k.normal, normalScale: new THREE.Vector2(relief, relief), roughnessMap: k.surface, roughness: 1, metalness: 0, vertexColors: true, aoMap: ramp,
    specularIntensity: 0.45, clearcoat: 1, clearcoatMap: k.surface, clearcoatRoughness: 0.34, clearcoatRoughnessMap: k.surface, clearcoatNormalMap: k.normal, clearcoatNormalScale: new THREE.Vector2(relief * 0.8, relief * 0.8),
  });
  const railMat = varnished(railSkin, 1.1), woodMat = varnished(woodSkin, 1);
  const paintMat = new THREE.MeshStandardMaterial({ map: hullSkin.map, normalMap: hullSkin.normal, roughnessMap: hullSkin.surface, roughness: 1, metalness: 0, vertexColors: true, aoMap: ramp, shadowSide: THREE.DoubleSide });
  // (steel, dulled by salt)
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.85, roughness: 0.36, vertexColors: true, envMapIntensity: 0.6 });
  const ropeMat = ropeMaterial();
  const plasticMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0, vertexColors: true });
  // (dark: it lies in the shadow of the boat, and only its shine shows)
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x0c1310, roughness: 0.14, metalness: 0, envMapIntensity: 0.12, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  // drops standing on the rail: only what they shine back is drawn, added to the wood under them
  const dropMat = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.09, metalness: 0, envMapIntensity: 0.3, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  shine([metalMat, waterMat, plasticMat, dropMat]);

  const paint: THREE.BufferGeometry[] = [], wood: THREE.BufferGeometry[] = [], metal: THREE.BufferGeometry[] = [], rail: THREE.BufferGeometry[] = [], rope: THREE.BufferGeometry[] = [], plastic: THREE.BufferGeometry[] = [], drops: THREE.BufferGeometry[] = [], holes: THREE.BufferGeometry[] = [], water: THREE.BufferGeometry[] = [];
  const vOut = (k: number, f: number): number => (k * OUT_ROWS + 1.5 + clamp(f) * (OUT_ROWS - 3)) / HH;
  const vIn = (k: number, f: number): number => (IN0 + k * IN_ROWS + 1.5 + clamp(f) * (IN_ROWS - 3)) / HH;
  const uOf = (x: number): number => (x - U0) / ULEN;
  /** Wood laid on a piece: a random place in a band of the wood picture, `span` metres round its section at most. */
  const woodUV = (b: Band, span: number): ((along: number, round: number) => [number, number]) => {
    const u0 = rnd(), v0 = rnd() * Math.max(0, b.v - span - 0.01);
    return (along, round) => [u0 + along / b.u, bandV(b, Math.min(b.v, v0 + round))];
  };
  /** A point on the hull's skin (side -1 near, +1 far), raked at the stern. */
  const P = (side: number, x: number, d: number, y: number): THREE.Vector3 => V(x + rake(x, y), y, C + side * d);

  /** A screw's head, standing a hair proud at `p`, with its slot. */
  const screw = (p: THREE.Vector3, r: number, tone: number): void => {
    const n = 9, g = new THREE.LatheGeometry([[r * 1.05, -0.0008], [r * 0.8, 0.0009], [0.0001, 0.0014]].map(([q, y]) => new THREE.Vector2(q, y)), n);
    g.deleteAttribute('uv');
    const slot = new THREE.BoxGeometry(r * 1.7, 0.0004, r * 0.34);
    slot.deleteAttribute('uv');
    slot.translate(0, 0.0013, 0);
    for (const m of [tinted(g, tone, tone * 0.99, tone * 0.97), tinted(slot, 0.03, 0.025, 0.02)]) { m.rotateY(rnd() * 3); m.translate(p.x, p.y, p.z); metal.push(m); }
  };

  // ---- planking: each plank's lower edge stands out over the next, outside; inside, their upper edges make ledges ----
  const ST = 40, stations: number[] = [], secs: Sec[] = [];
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
        return tone * (0.72 + 0.28 * smooth(-0.75, -0.3, y)) * (j < 2 ? 0.16 : 1);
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
      return [uOf(-1.9 + (v.z - C + 0.6)), v.x > sx + rake(sx, v.y) - 0.026 ? vOut(k, b - k) : vIn(k, b - k)];
    }, 0.97));
  }

  // ---- inside the transom: four broad boards of the same wood as the frames, cut to the hull's curve ----
  {
    const sx = PLAN.stern - 0.012, s = section(sx), y0 = keel(sx) + 0.03, y1 = sheer(sx) - 0.004, n = 4;
    for (let k = 0; k < n; k++) {
      const hi = y1 - ((y1 - y0) * k) / n, lo = y1 - ((y1 - y0) * (k + 1)) / n + 0.003, u0 = rnd(), v0 = rnd() * (DARK.v - (hi - lo) - 0.03), tone = 1 + rnd() * 0.25;
      const rows: [number, number][] = [[hi, 0.003], [hi - 0.004, 0], ...[0.3, 0.5, 0.7].map((t): [number, number] => [mix(hi, lo, t), 0]), [lo + 0.004, 0], [lo, 0.003]];
      wood.push(grid(15, rows.length, (i, j) => {
        const t = (i / 14) * 2 - 1, back = rows[j][1];
        // (the top board follows the transom's crown)
        const y = k === 0 && j < 2 ? rows[j][0] + 0.013 + 0.025 * (1 - t * t) : rows[j][0], w = Math.max(0.01, breadthAt(s, Math.min(y, sheer(sx) - 0.02)) - 0.006);
        return [PLAN.stern + rake(PLAN.stern, y) - 0.0325 + back, y, C + w * t];
      }, (i, j) => [u0 + ((i / 14) * 2 - 1) * 0.28, bandV(DARK, v0 + hi - rows[j][0])], (_, j) => tone * (rows[j][1] > 0 ? 0.4 : 1), () => V(-1, 0, 0)));
    }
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
    // (its inner edge, inside the boat, is capped with bare wood)
    wood.push(sweep(frames.slice(3), roundRect(-0.03, -0.026, -0.006, 0.026, 0.004, 1), woodUV(DARK, 0.16), () => 0.8, true));
  }

  // ---- the gunwale: capping and outwale in one, along the plan's edge, rising with the sheer ----
  const railFrames = (side: number, x0: number, x1: number, n: number, cluster = 1.5): Frame[] => {
    const out: Frame[] = [];
    for (let i = 0; i < n; i++) {
      const x = x0 + (x1 - x0) * Math.pow(i / (n - 1), cluster);
      // (past the stern the hull has no width: the rail's end keeps the last it had)
      const e = (q: number): THREE.Vector3 => V(q, sheer(q), C + side * half(Math.min(q, PLAN.stern - 1e-4)));
      const p = e(x), t = e(Math.min(x1, x + 0.004)).sub(e(Math.max(PLAN.bow + 1e-4, x - 0.004))).normalize();
      const n0 = V(side * t.z, 0, -side * t.x).normalize();
      const up = new THREE.Vector3().crossVectors(t, n0).normalize();
      if (up.y < 0) up.negate();
      out.push({ p, a: n0, c: up });
    }
    return out;
  };
  // where the rail's frames stand: close together by him, where its dents and worn edges are seen
  const railXs = (side: number, x0: number, x1: number): number[] => {
    const out: number[] = [];
    for (let x = x0; x < x1 - 0.004;) { out.push(x); x += side < 0 && x > -0.95 && x < 1.6 ? 0.025 : x > -0.95 && x < 1.6 ? 0.085 : 0.06; }
    out.push(x1);
    return out;
  };
  const railAt = (side: number, xs: number[]): Frame[] => xs.map((x) => railFrames(side, x, x + 1e-4, 2, 1)[0]);
  for (const side of [-1, 1]) for (const [b, part, x0, x1] of [[0, beam, PLAN.bow + 0.004, PLAN.stern + 0.003], [1, plank, -2.07, PLAN.stern - 0.03]] as [number, RailPart, number, number][]) {
    const xs = railXs(side, x0, x1), m = part.p.length;
    // knocked about: gently uneven all over, its edges rubbed and chipped, the end grain rounded
    const profs = xs.map((x) => part.p.map(([pa, pc], j): [number, number] => {
      const q = part.p[(j + 1) % m], o = part.p[(j - 1 + m) % m], l = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1, na = (q[1] - o[1]) / l, nc = -(q[0] - o[0]) / l;
      const sx = x + side * 9 + b * 3.7, rd = part.round[j];
      let d = (noise3(sx * 5, pa * 30, pc * 30, 51) - 0.6) * 0.0009 + (noise3(sx * 34, pa * 60, pc * 60, 52) - 0.6) * 0.0004;
      d -= rd * 0.0024 * smooth(0.72, 0.95, noise3(sx * 26, pa * 14, 3.3, 53)) + rd * 0.0007 * noise3(sx * 60, pa * 40, 1.7, 54);
      return pa < PLANK0 - 0.001 && b ? [pa, pc] : [pa + na * d, Math.min(-0.0002, pc + nc * d)];
    }));
    const g = sweep(railAt(side, xs), (i) => profs[i], (_, __, i, j) => [railU(xs[i]) + (side > 0 ? 0.43 : 0), part.row[j] / RH], (i) => 0.94 + 0.1 * noise3(xs[i] * 1.3, side, b, 55), true);
    g.computeVertexNormals();
    rail.push(g);
  }
  // the bow's breasthook, over where the two gunwales meet
  {
    const xs = -2.02, pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 10; i++) { const x = xs + ((PLAN.bow - xs) * i) / 10; pts.push(new THREE.Vector2(x, -half(x) - 0.003)); }
    for (let i = 10; i >= 0; i--) { const x = xs + ((PLAN.bow - xs) * i) / 10; pts.push(new THREE.Vector2(x, half(x) + 0.003)); }
    for (let i = 1; i < 8; i++) { const z = half(xs) * (1 - (2 * i) / 8); pts.push(new THREE.Vector2(xs - 0.07 * (1 - (z / half(xs)) ** 2), z)); }
    const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.014, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.008, bevelSegments: 2, curveSegments: 1 });
    wood.push(solid(geo, (v) => v.set(v.x, sheer(v.x) + 0.006 - v.z, C + v.y), (v) => [0.37 + v.x / DECK.u, bandV(DECK, 0.12 + v.z - C)], 1));
  }

  // ---- ribs, bent in one length from gunwale to gunwale, with copper roves at every land ----
  const rv: number[] = [], rn: number[] = [], rc: number[] = [], ri: number[] = [];
  for (const x of RIBS) {
    const s = section(x), path: THREE.Vector3[] = [], ins: THREE.Vector3[] = [];
    const g0 = 0.045 / s.len, N = 9;
    // (where the hull narrows quickly a rib stands off a little, so its edge does not come through the planks)
    const tuck = Math.max(0, ...[-0.0185, 0.0185].map((q) => Math.max(half(x) - half(x + q), keel(x + q) - keel(x)))) * 0.9;
    // down the near side to the keel, then up the far side
    for (const side of [-1, 1]) for (let i = side < 0 ? 0 : 1; i <= N; i++) {
      const g = side < 0 ? g0 + ((1 - g0) * i) / N : 1 - ((1 - g0) * i) / N;
      const q = at(s, g);
      path.push(P(side, x, q.d - (0.0245 + tuck) * q.nd, q.y - (0.0245 + tuck) * q.ny));
      ins.push(V(0, -q.ny, -side * q.nd).normalize());
    }
    // varnished like the planks, a shade warmer
    const frames = path.map((p, i) => ({ p, a: V(1, 0, 0), c: ins[i] })), t0 = 1.12 + rnd() * 0.3, lay = woodUV(DARK, 0.12);
    wood.push(sweep(frames, roundRect(-0.0185, -0.013, 0.0185, 0.013, 0.004, 1), lay, () => t0));
    // roves: a small copper dome where each land crosses the rib
    for (const side of [-1, 1]) for (let k = 1; k < STRAKES; k++) {
      const q = at(s, k / STRAKES);
      const p = P(side, x, q.d - (0.0372 + tuck) * q.nd, q.y - (0.0372 + tuck) * q.ny);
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
    for (let i = 0; i <= 24; i++) {
      const x = -1.86 + (3.62 * i) / 24, d = breadthAt(section(x), yR) - 0.037;
      const d2 = breadthAt(section(x + 0.01), yR) - 0.037, t = V(0.01, 0, side * (d2 - d)).normalize();
      // (in toward the middle, square to the stringer's run)
      frames.push({ p: P(side, x, d, yR), a: V(side * t.z, 0, -side * t.x), c: V(0, 1, 0) });
    }
    wood.push(tinted(sweep(frames, roundRect(0, -0.025, 0.018, 0.025, 0.004, 1), woodUV(DARK, 0.15), () => 1, true), 1.05, 1.05, 1.05));
  }
  // filling pieces between the ribs at the height of the water outside (the sea is cut away from inside the boat a
  // finger's width further in than the planks: these cover the sliver of it that would show along their foot)
  for (const side of [-1, 1]) {
    const frames: Frame[] = [];
    for (let i = 0; i <= 26; i++) {
      const x = -1.75 + (3.3 * i) / 26, d = breadthAt(section(x), WL), t = V(0.01, 0, side * (breadthAt(section(x + 0.01), WL) - d)).normalize();
      frames.push({ p: P(side, x, d, WL), a: V(side * t.z, 0, -side * t.x), c: V(0, 1, 0) });
    }
    wood.push(sweep(frames, roundRect(0.006, -0.035, 0.028, 0.03, 0.004, 1), woodUV(DARK, 0.18), () => 0.8, true));
  }
  for (const tx of THWARTS) {
    const s = section(tx), yT = SEAT, halfLen = breadthAt(tx > 1.5 ? section(tx + 0.1) : s, yT - 0.014) - 0.036, w = tx === 1.13 ? 0.22 : 0.2;
    const frames: Frame[] = [];
    for (let i = 0; i <= 16; i++) frames.push({ p: V(tx + rake(tx, yT), yT - 0.014, C - halfLen + (2 * halfLen * i) / 16), a: V(1, 0, 0), c: V(0, 1, 0) });
    wood.push(tinted(sweep(frames, roundRect(-w / 2, -0.014, w / 2, 0.014, 0.007, 3), woodUV(DECK, 0.49), () => 1, true), 0.95, 0.9, 0.84));
    // hanging knees from the thwart up to the gunwale
    for (const side of [-1, 1]) {
      const ks = new THREE.Shape();
      ks.moveTo(0, 0); ks.lineTo(0.15, 0); ks.lineTo(0.15, 0.02);
      ks.quadraticCurveTo(0.045, 0.035, 0.026, 0.175);
      ks.lineTo(0, 0.175); ks.lineTo(0, 0);
      const kg = new THREE.ExtrudeGeometry(ks, { depth: 0.026, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 6 });
      const zIn = C + side * (breadthAt(s, yT + 0.08) - 0.034);
      const kx = tx + (side < 0 && tx < 1.5 ? 0.07 : -0.07);
      const u0 = rnd(), v0 = rnd() * 0.3;
      wood.push(tinted(solid(kg, (v) => v.set(kx + v.z - 0.013, yT + v.y, zIn - side * v.x), (v) => [u0 + (v.y - yT + (v.z - C) * side) / DARK.u, bandV(DARK, v0 + (v.x - kx) + 0.02)], 1, side < 0), 1.2, 1.2, 1.2));
    }
  }

  // ---- floor boards, with gaps, short of the hull's curve at their ends ----
  const fb = 15, pitch = 0.0865, room: number[] = [];
  for (let i = 0; i <= 44; i++) room.push(breadthAt(section(-1.88 + i * 0.08), FLOOR - 0.02) - 0.032);
  for (let j = 0; j < fb; j++) {
    const zc = (j - (fb - 1) / 2) * pitch, need = Math.abs(zc) + 0.039 + 0.012;
    let i0 = 23, i1 = 23;
    while (i0 > 0 && room[i0 - 1] > need) i0--;
    while (i1 < 44 && room[i1 + 1] > need) i1++;
    const x0 = -1.88 + i0 * 0.08 + 0.02, x1 = Math.min(1.6, -1.88 + i1 * 0.08 - 0.02);
    const n = Math.max(2, Math.ceil((x1 - x0) / 0.16)), dy = (rnd() - 0.5) * 0.003, tilt = (rnd() - 0.5) * 0.02;
    const frames: Frame[] = [];
    for (let i = 0; i <= n; i++) frames.push({ p: V(x0 + ((x1 - x0) * i) / n, dy, 0), a: V(0, tilt, 1).normalize(), c: V(0, 1, 0) });
    // (each board its own shade, its edges and undersides darker with dirt)
    const t0 = 0.8 + rnd() * 0.26, prof = roundRect(-0.0385, -0.019, 0.0385, 0, 0.0035, 1);
    const b = sweep(frames.map((f) => ({ ...f, p: f.p.clone().add(V(0, FLOOR, C + zc)) })), prof, woodUV(DECK, 0.2), (_, k) => t0 * (prof[k][1] > -0.0005 ? 1 : prof[k][1] > -0.003 ? 0.72 : 0.42), true);
    wood.push(tinted(b, 1, 0.96 + rnd() * 0.05, 0.9 + rnd() * 0.12));
    // screws down into the bearers, sunk in and rusty round the edge
    for (const bx of [-1.62, -0.3, 1.0]) if (bx > x0 + 0.04 && bx < x1 - 0.04) screw(V(bx + (rnd() - 0.5) * 0.01, FLOOR + dy + 0.0004, C + zc + (rnd() - 0.5) * 0.014), 0.0042, 0.3);
  }
  // bearers under them at each end, so they rest on something
  for (const bx of [-1.62, -0.3, 1.0]) {
    const half2 = breadthAt(section(bx), FLOOR - 0.03) - 0.04;
    const frames: Frame[] = [0, 1].map((i) => ({ p: V(bx, FLOOR - 0.019, C - half2 + 2 * half2 * i), a: V(1, 0, 0), c: V(0, 1, 0) }));
    wood.push(tinted(sweep(frames, roundRect(-0.022, -0.05, 0.022, 0, 0.004, 1), woodUV(DARK, 0.2), () => 0.6, true), 0.9, 0.9, 0.9));
  }

  // ---- steel let into the rail and screwed down, the oars' sockets, the little deck and its clamp ----
  const plateOf = (shape: THREE.Shape, thick: number, at: THREE.Vector3, turn: number, tone: number, hole = 8): void => {
    const g = new THREE.ExtrudeGeometry(shape, { depth: thick - 0.0011, bevelEnabled: true, bevelThickness: 0.0011, bevelSize: 0.0013, bevelSegments: 1, curveSegments: hole });
    const m = solid(g, (v) => { const x = v.x, z = v.y; v.set(at.x + x * Math.cos(turn) - z * Math.sin(turn), at.y + v.z, at.z + x * Math.sin(turn) + z * Math.cos(turn)); }, () => [0, 0], 1, true);
    // (salt bloom and rub marks: the steel is never one even grey)
    const p = m.getAttribute('position'), c = m.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const t = tone * (0.45 + 0.9 * noise3(p.getX(i) * 90, p.getY(i) * 200, p.getZ(i) * 90, 57)) * (p.getY(i) < at.y + 0.001 ? 0.6 : 1); c.setXYZ(i, t, t * 1.005, t * 1.01); }
    metal.push(keep(m, ['position', 'normal', 'color']));
  };
  /** An oval plate, broad about its hole, with an ear at each end for a screw (and a third ear, inboard). */
  const socketShape = (r: number, hole: number): THREE.Shape => {
    const ears = [[-0.0345, 0.005, 0.0118], [0.031, -0.0145, 0.0112], [0.0265, 0.0205, 0.0108]], pts: THREE.Vector2[] = [];
    // (the outline of discs run together, found by looking outward in every direction)
    for (let i = 0; i < 48; i++) {
      const th = (i / 48) * Math.PI * 2, dx = Math.cos(th), dz = Math.sin(th);
      let far = r;
      for (const [ex, ez, er] of ears) {
        const along = ex * dx + ez * dz, off2 = ex * ex + ez * ez - along * along;
        if (along > 0 && off2 < er * er) far = Math.max(far, along + Math.sqrt(er * er - off2));
        // (a fillet where each ear leaves the middle)
        if (along > 0) far = Math.max(far, r + 0.0085 * Math.exp(-off2 / 0.0003));
      }
      pts.push(new THREE.Vector2(dx * far, dz * far));
    }
    const s = new THREE.Shape(pts), h = new THREE.Path();
    h.absarc(0, 0, hole, 0, Math.PI * 2, true);
    s.holes.push(h);
    return s;
  };
  const onRail = (side: number, x: number, a: number, c: number): THREE.Vector3 => {
    const f = railFrames(side, x, x + 1e-4, 2, 1)[0];
    return f.p.clone().addScaledVector(f.a, a).addScaledVector(f.c, c);
  };
  const metalOf = (m: THREE.BufferGeometry, at: THREE.Vector3, r: number, g = r, b = r): void => { m.deleteAttribute('uv'); m.translate(at.x, at.y, at.z); metal.push(tinted(m, r, g, b)); };
  for (const side of [-1, 1]) for (const x of [SOCKET, OARLOCK]) {
    const top = onRail(side, x, 0.113, PLANK_TOP - 0.0012), hole = x === SOCKET ? 0.0188 : 0.0085;
    plateOf(socketShape(0.0278, hole), 0.0042, top, side < 0 ? 0 : Math.PI, 0.3, 8);
    for (const [ex, ez] of [[-0.036, 0.0052], [0.0322, -0.015], [0.0275, 0.0212]]) screw(top.clone().add(V(ex * -side, 0.0042, ez * -side)), 0.0046, 0.44);
    if (x === SOCKET) {
      // down the hole: black, with a crescent of its far wall in the light
      const n = 20, pos: number[] = [], nor: number[] = [], col: number[] = [], ix: number[] = [];
      for (let ring = 0; ring < 4; ring++) for (let i = 0; i <= n; i++) {
        const th = (i / n) * Math.PI * 2, r = (hole + 0.0008) * [1, 0.9, 0.72, 0][ring], lit = Math.max(0, Math.sin(th) * -side) * [1, 0.8, 0.1, 0][ring];
        pos.push(top.x + Math.cos(th) * r, top.y + 0.0016, top.z + Math.sin(th) * r); nor.push(0, 1, 0);
        col.push(0.004 + 0.05 * lit, 0.0035 + 0.043 * lit, 0.003 + 0.036 * lit);
        if (ring < 3 && i < n) { const o = ring * (n + 1) + i; ix.push(o, o + n + 1, o + 1, o + 1, o + n + 1, o + n + 2); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(ix);
      holes.push(orient(g, [[0, ix.length / 3]]));
      continue;
    }
    metalOf(new THREE.CylinderGeometry(0.0075, 0.0085, 0.06, 12), top.clone().add(V(0, 0.006, 0)), 0.5);
    metalOf(new THREE.CylinderGeometry(0.0125, 0.0135, 0.007, 14), top.clone().add(V(0, 0.0075, 0)), 0.5);
    const horn = new THREE.TorusGeometry(0.03, 0.0062, 8, 20, Math.PI);
    horn.rotateZ(Math.PI);
    metalOf(horn, top.clone().add(V(0, 0.066, 0)), 0.52);
    for (const sx of [-1, 1]) metalOf(new THREE.SphereGeometry(0.0082, 10, 8), top.clone().add(V(sx * 0.03, 0.066, 0)), 0.52);
  }

  // the little deck: three short boards across, from the seam inboard, a fascia under their edges and a brace back to the ribs
  {
    const f = railFrames(-1, (DECK0 + DECK1) / 2, (DECK0 + DECK1) / 2 + 1e-4, 2, 1)[0], z0 = f.p.z + BEAM + 0.005, z1 = z0 + 0.32, yT = -0.0165, w = (DECK1 - DECK0 - 0.008) / 3;
    for (let k = 0; k < 3; k++) {
      const xc = DECK0 + w / 2 + k * (w + 0.004), n = 9, frames: Frame[] = [], dy = (rnd() - 0.5) * 0.0016, out = rnd() * 0.004;
      for (let i = -1; i <= n + 1; i++) {
        // (the ends eased over)
        const t = clamp(i / n), end = i < 0 || i > n;
        frames.push({ p: V(xc, yT + dy, z0 + (z1 + out - z0) * t + (i < 0 ? -0.003 : i > n ? 0.003 : 0)), a: V(1, 0, 0).multiplyScalar(end ? 0.96 : 1), c: V(0, 1, 0) });
      }
      const prof = roundRect(-w / 2, -0.022, w / 2, 0, 0.005, 3), tone = [1.06, 0.98, 1.12][k];
      const b = sweep(frames, (i) => (i === 0 || i === frames.length - 1 ? roundRect(-w / 2, -0.019, w / 2, -0.003, 0.003, 3) : prof), woodUV(DECK, 0.26), (i, j) => tone * (prof[j][1] > -0.0005 ? 1 : prof[j][1] > -0.006 ? 0.86 : 0.45), true);
      wood.push(tinted(b, 1.04, 1, 0.86));
      for (const sx of [-0.27, 0.27]) for (const z of [z0 + 0.05, z1 - 0.028]) screw(V(xc + sx * w + (rnd() - 0.5) * 0.004, yT + dy + 0.0004, z + (rnd() - 0.5) * 0.006), 0.0044, 0.4);
    }
    const bar = (p: THREE.Vector3, q: THREE.Vector3, a: THREE.Vector3, c: THREE.Vector3, prof: Profile, tone: number): void => {
      const frames: Frame[] = [];
      for (let i = 0; i <= 8; i++) frames.push({ p: p.clone().lerp(q, i / 8), a, c });
      wood.push(sweep(frames, prof, woodUV(DARK, 0.2), () => tone, true));
    };
    const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
    bar(V(DECK0 + 0.013, yT - 0.022, z0 + 0.09), V(DECK0 + 0.013, yT - 0.022, z1 - 0.004), X, Y, roundRect(-0.011, -0.036, 0.011, 0, 0.003, 2), 1.25);
    bar(V(DECK1 - 0.013, yT - 0.022, z0 + 0.09), V(DECK1 - 0.013, yT - 0.022, z1 - 0.004), X, Y, roundRect(-0.011, -0.036, 0.011, 0, 0.003, 2), 1.15);
    bar(V(DECK0 + 0.004, yT - 0.022, z1 - 0.014), V(DECK1 - 0.004, yT - 0.022, z1 - 0.014), Z, Y, roundRect(-0.011, -0.036, 0.011, 0, 0.003, 2), 1.2);
    for (const x of [DECK0 + 0.035, DECK1 - 0.035]) {
      const s = section(x), foot = V(x, -0.4, C - breadthAt(s, -0.4) + 0.04), head = V(x, yT - 0.045, z1 - 0.045), d = head.clone().sub(foot).normalize();
      bar(foot, head, X, new THREE.Vector3().crossVectors(X, d).normalize(), roundRect(-0.016, -0.013, 0.016, 0.013, 0.004, 2), 1.45);
    }
    // the clamp: a black swivelling jaw on a steel plate, for a rod
    const at = V(DECK0 + 0.185, yT + 0.0004, z0 + 0.075), r = 0.012, hw = 0.041, hh = 0.027, ps = new THREE.Shape();
    ps.moveTo(-hw + r, -hh); ps.lineTo(hw - r, -hh); ps.absarc(hw - r, -hh + r, r, -H, 0, false); ps.lineTo(hw, hh - r); ps.absarc(hw - r, hh - r, r, 0, H, false);
    ps.lineTo(-hw + r, hh); ps.absarc(-hw + r, hh - r, r, H, Math.PI, false); ps.lineTo(-hw, -hh + r); ps.absarc(-hw + r, -hh + r, r, Math.PI, Math.PI * 1.5, false);
    plateOf(ps, 0.0036, at, 0.35, 0.3, 4);
    const put = (g: THREE.BufferGeometry, p: THREE.Vector3, tone: number): void => { g.deleteAttribute('uv'); g.rotateY(-0.35); p.applyAxisAngle(Y, -0.35); g.translate(at.x + p.x, at.y + p.y, at.z + p.z); plastic.push(tinted(keep(g, ['position', 'normal', 'color']), tone, tone, tone * 1.05)); };
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) screw(at.clone().add(V(sx * 0.031, 0.0037, sz * 0.017).applyAxisAngle(Y, -0.35)), 0.0042, 0.44);
    put(new THREE.LatheGeometry([[0.0001, 0.032], [0.013, 0.032], [0.0145, 0.03], [0.0145, 0.02], [0.018, 0.017], [0.0195, 0.006], [0.0215, 0.0036]].reverse().map(([q, y]) => new THREE.Vector2(q, y)), 22), V(), 0.022);
    for (const sz of [-1, 1]) {
      // the cheeks: round plates with the pin through them
      const cheek = new THREE.CylinderGeometry(0.0215, 0.0215, 0.006, 26); cheek.rotateX(H);
      put(cheek, V(0, 0.047, sz * 0.012), 0.02);
      const rim = new THREE.TorusGeometry(0.0205, 0.0022, 6, 26); put(rim, V(0, 0.047, sz * 0.0146), 0.028);
      const pin = new THREE.CylinderGeometry(0.0058, 0.0058, 0.034, 10); pin.rotateX(H); if (sz > 0) { pin.rotateY(-0.35); metalOf(pin, at.clone().add(V(0, 0.047, 0)), 0.6); }
    }
    // its handle, a flat loop laid back over the rail
    const loop: THREE.Vector3[] = [];
    for (const [lx, lz] of [[0.004, 0.011], [0.05, 0.013], [0.078, 0.013], [0.0865, 0.006], [0.0865, -0.006], [0.078, -0.013], [0.05, -0.013], [0.004, -0.011]]) loop.push(V(-lx * 0.86, 0.05 + lx * 0.5, lz));
    put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(loop, false, 'centripetal'), 44, 0.0048, 8, false), V(), 0.02);
  }

  // ---- drops of water standing on the rail by him, thickest where it is wet ----
  {
    const pos: number[] = [], nor: number[] = [], ix: number[] = [];
    for (let k = 0; k < 230; k++) {
      const inner = rnd() < 0.55, x = (rnd() < 0.6 ? -0.28 : 0.42) + (rnd() + rnd() + rnd() - 1.5) * 0.6, a = inner ? 0.075 + rnd() * 0.072 : 0.008 + rnd() * 0.045, r = 0.0007 + 0.0032 * rnd() ** 3.2, h = r * (0.42 + rnd() * 0.2);
      const at = onRail(-1, x, a, (inner ? PLANK_TOP : 0) - 0.0009), st = 1 + rnd() * 0.7, turn = rnd() * 0.5, w1 = rnd() * 6, big = r > 0.0016, n = big ? 8 : 5, o = pos.length / 3;
      pos.push(at.x, at.y + h, at.z); nor.push(0, 1, 0);
      const rings: [number, number, number][] = big ? [[0.62, 0.78, 0.5], [1, 0, 1.05]] : [[1, 0, 1]];
      for (const [rr, hh, tilt] of rings) for (let i = 0; i < n; i++) {
        const th = (i / n) * Math.PI * 2, wob = 1 + 0.16 * Math.sin(th * 2 + w1) + 0.1 * Math.sin(th * 3 + w1 * 2), dx = Math.cos(th) * st, dz = Math.sin(th);
        pos.push(at.x + (dx * Math.cos(turn) - dz * Math.sin(turn)) * r * rr * wob, at.y + h * hh, at.z + (dx * Math.sin(turn) + dz * Math.cos(turn)) * r * rr * wob);
        nor.push(Math.cos(th + turn) * Math.sin(tilt), Math.cos(tilt), Math.sin(th + turn) * Math.sin(tilt));
      }
      for (let i = 0; i < n; i++) ix.push(o, o + 1 + i, o + 1 + ((i + 1) % n));
      for (let q = 0; q < rings.length - 1; q++) for (let i = 0; i < n; i++) { const A = o + 1 + q * n + i, B = o + 1 + q * n + ((i + 1) % n); ix.push(A, A + n, B, B, A + n, B + n); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(ix);
    drops.push(orient(g, [[0, ix.length / 3]]));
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
      uv.setXY(k, u0 + prof[i][1] / OAR.u, bandV(OAR, v0 + (j / 10) * 0.16));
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
    const blade = solid(new THREE.ExtrudeGeometry(bs, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.005, bevelSegments: 2, curveSegments: 6 }), (v) => v.set(v.x, v.y, v.z - 0.004), (v) => [u0 + v.y / OAR.u, bandV(OAR, v0 + 0.02 + (v.x + 0.07) * 0.9)], 1);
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
    rope.push(tube(coil, 0.0085, Math.round(n * 1.4), (t) => 0.82 + 0.1 * Math.sin(t * 40)));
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
      c[k * 3] = t * 0.47; c[k * 3 + 1] = t * 0.032; c[k * 3 + 2] = t * 0.025;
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
  const hx = 1.25, hs = section(hx), capIn = C + half(hx) - PLANK1;
  const atRail = V(hx, 0, capIn - 0.032), holder = atRail.clone().addScaledVector(rodDir, -0.22 / rodDir.y);
  {
    const t = new THREE.LatheGeometry([[0.0001, -0.004], [0.026, -0.004], [0.026, 0.235], [0.031, 0.24], [0.031, 0.252], [0.024, 0.252], [0.022, 0.24], [0.022, 0.004]].map(([r, y]) => new THREE.Vector2(r, y)), 16);
    t.deleteAttribute('uv');
    t.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), rodDir));
    t.translate(holder.x, holder.y, holder.z);
    metal.push(tinted(t, 0.6, 0.61, 0.6));
    // its bracket to the inwale
    const inw = C + breadthAt(hs, -0.05) - 0.037;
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

  // ---- how much of the sky each corner sees: rays sent up from it, stopped by the rail, the thwarts and the little deck ----
  const near = (x: number): number => C - half(x);
  const RAYS: [number, number, number][] = [];
  for (let i = 0; i < 30; i++) { const r = Math.sqrt((i + 0.5) / 30), th = i * 2.399963; RAYS.push([r * Math.cos(th), Math.sqrt(1 - r * r), r * Math.sin(th)]); }
  const skyAt = (p: THREE.Vector3, n: THREE.Vector3): number => {
    const lid = PLANK_LOW - 0.002;
    if (p.y > lid + 0.004 || Math.abs(p.z - C) > half(p.x) + 0.004) return p.y > lid ? 1 : 0.9;
    const t = Math.abs(n.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0), b = new THREE.Vector3().crossVectors(n, t).normalize(), e = new THREE.Vector3().crossVectors(b, n);
    let open = 0;
    for (const [rx, ry, rz] of RAYS) {
      const dx = b.x * rx + n.x * ry + e.x * rz, dy = b.y * rx + n.y * ry + e.y * rz, dz = b.z * rx + n.z * ry + e.z * rz;
      if (dy < 0.03) continue;
      let k = (lid - p.y) / dy;
      const x = p.x + dx * k, z = p.z + dz * k, w = half(x) - PLANK1;
      if (w <= 0 || Math.abs(z - C) > w || (x < -2 && dx < 0)) continue;
      if (x > DECK0 && x < DECK1 && z < near(x) + 0.38) continue;
      if (p.y < SEAT - 0.03) {
        k = (SEAT - p.y) / dy;
        const xs = p.x + dx * k;
        if (THWARTS.some((q) => Math.abs(xs - q) < 0.105)) continue;
      }
      open++;
    }
    // (what does not see the sky sees the other side of the boat, which is brown and dim)
    return 0.1 + 0.9 * (open / RAYS.length);
  };
  /** The hull's own outside, which stands in the open. */
  const outside = (p: THREE.Vector3, n: THREE.Vector3): boolean => (p.z - C) * n.z > 0.02 * Math.abs(p.z - C) || n.y < -0.3 || (p.x < -2.2 && n.x < -0.3) || (p.x > 1.8 && n.x > 0.3);
  const withSky = (m: THREE.Mesh, hull = false): THREE.Mesh => {
    const g = m.geometry, p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = new Float32Array(p.count * 2), a = V(), b = V();
    const c = g.getAttribute('color');
    for (let i = 0; i < p.count; i++) {
      a.fromBufferAttribute(p, i);
      b.fromBufferAttribute(n, i);
      const k = hull && outside(a, b) ? 1 : skyAt(a, b), warm = 1 - k;
      uv[i * 2] = k; uv[i * 2 + 1] = 0.5;
      // (what little light there is has come off brown wood)
      c.setXYZ(i, c.getX(i) * (1 + 0.3 * warm), c.getY(i) * (1 - 0.08 * warm), c.getZ(i) * (1 - 0.38 * warm));
    }
    g.setAttribute('uv1', new THREE.BufferAttribute(uv, 2));
    return m;
  };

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
  for (const [parts, mat] of [[paint, paintMat], [rail, railMat], [wood, woodMat]] as const) paintedFirst(withSky(add(parts, mat, ['position', 'normal', 'uv', 'color']), mat === paintMat));
  const roves = new THREE.BufferGeometry();
  roves.setAttribute('position', new THREE.Float32BufferAttribute(rv, 3));
  roves.setAttribute('normal', new THREE.Float32BufferAttribute(rn, 3));
  roves.setAttribute('color', new THREE.Float32BufferAttribute(rc, 3));
  roves.setIndex(ri);
  add([...metal, orient(roves, [[0, ri.length / 3]])], metalMat, ['position', 'normal', 'color']);
  add(rope, ropeMat, ['position', 'normal', 'uv', 'color']);
  add(plastic, plasticMat, ['position', 'normal', 'color']);
  add(water, waterMat, ['position', 'normal'], false);
  // (down a hole nothing shines)
  add(holes, new THREE.MeshBasicMaterial({ vertexColors: true }), ['position', 'color'], false);
  const beads = add(drops, dropMat, ['position', 'normal'], false);
  beads.receiveShadow = true;
  beads.renderOrder = 1;
  return { group, plan: PLAN, holder };
}
