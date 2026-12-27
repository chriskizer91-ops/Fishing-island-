/**
 * The angler's own hands, seen when a fish is landed: two hands in fingerless fishing gloves, the last two joints of
 * each finger bare, a glove cuff with a strap round the wrist, a little bare forearm (a watch on the left) and a
 * rolled-up shirt sleeve running back to the elbow.
 *
 * All made in code. Each hand is a small skeleton (fingers and thumb bend at their joints) with a skin swept round it:
 * a finger is a tube that bends smoothly round each knuckle and ends in a fingertip, the palm is a loft of rounded
 * sections, the forearm a loft that bends at the wrist and runs back to the elbow. The glove is a second, slightly
 * larger skin over the palm and the first bone of each finger. Skin, nails, creases and cloth are painted in code.
 *
 * Hand space (a right hand; the left is its mirror): the wrist joint at the origin, +y toward the fingers, +z out of
 * the back of the hand, +x toward the little finger. Metres, life size.
 *
 * Three grips, each round a cylinder in hand space: 'rod' (the right hand round the rod handle, thumb along the top),
 * 'reel' (the left hand pinching the reel knob) and 'jaw' (the left hand lifting a fish by the lower jaw: thumb in
 * the mouth on top of the jaw, fingers hooked under the chin). The fingers are closed round the cylinder by a small
 * search when a hand is made.
 */
import * as THREE from 'three';

export type Grip = 'rod' | 'reel' | 'jaw';

export interface Hand {
  group: THREE.Group;
  /**
   * Hold something at `at` that runs along `axis`, with the arm reaching back to `elbow`.
   * `open` (0..1) spreads the fingers, for a hand reaching. `big` draws the hand larger than life: a hand far from
   * the eye is drawn as large as one at arm's length would look. `grip` says what is held; if it is not given, the
   * right hand holds the rod, and the left winds the reel until it has reached out (opened and closed again), then
   * holds the jaw. `up` is which way is up for what is held (for a fish, its back); straight up if not given.
   */
  hold(at: THREE.Vector3, axis: THREE.Vector3, elbow: THREE.Vector3, open?: number, big?: number, grip?: Grip, up?: THREE.Vector3): void;
}

// ---------------------------------------------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------------------------------------------
const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const spow = (x: number, p: number): number => (x < 0 ? -Math.pow(-x, p) : Math.pow(x, p));
const gauss = (x: number, w: number): number => Math.exp(-(x * x) / (w * w));
const Y = new THREE.Vector3(0, 1, 0);
const UP = new THREE.Vector3(0, 1, 0);
const qx = (a: number): THREE.Quaternion => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), a);
const qy = (a: number): THREE.Quaternion => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a);
const qz = (a: number): THREE.Quaternion => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), a);

/** Linear interpolation in a table of rows [key, ...values]. */
function table(rows: number[][], k: number, out: number[]): number[] {
  let i = 0;
  while (i < rows.length - 2 && k > rows[i + 1][0]) i++;
  const a = rows[i], b = rows[i + 1];
  const t = clamp((k - a[0]) / (b[0] - a[0]), 0, 1);
  for (let j = 1; j < a.length; j++) out[j - 1] = mix(a[j], b[j], t);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// The skeleton
// ---------------------------------------------------------------------------------------------------------------
interface Digit {
  /** The knuckle the finger turns on (for the thumb: its root in the wrist). */
  at: [number, number, number];
  /** Bone lengths, root first (for a finger the first is a stub inside the palm, ending at the knuckle). */
  len: number[];
  /** Half widths at each joint and at the end. */
  r: number[];
  /** Fanned out at rest (radians toward the thumb). */
  spread: number;
}
const FINGERS: Digit[] = [
  { at: [-0.027, 0.091, 0.001], len: [0.026, 0.043, 0.025, 0.021], r: [0.0108, 0.0102, 0.0092, 0.0082, 0.0077], spread: 0.08 },
  { at: [-0.0085, 0.095, 0.002], len: [0.026, 0.048, 0.029, 0.022], r: [0.0108, 0.0104, 0.0095, 0.0085, 0.0079], spread: 0.0 },
  { at: [0.0105, 0.0905, 0.001], len: [0.025, 0.045, 0.028, 0.021], r: [0.0102, 0.0098, 0.009, 0.0081, 0.0075], spread: -0.08 },
  { at: [0.0275, 0.0795, -0.001], len: [0.022, 0.036, 0.021, 0.019], r: [0.0092, 0.0087, 0.0078, 0.007, 0.0065], spread: -0.18 },
];
const THUMB: Digit = { at: [-0.023, 0.02, -0.006], len: [0.046, 0.034, 0.03], r: [0.0138, 0.0115, 0.0107, 0.0093], spread: 0 };
/** How the thumb's nail faces at rest (turned toward the thumb side). */
const THUMB_TURN = -1.15;

/**
 * A chain of bones. `J` are the joints (J[0] the root, J[n] the end), `Q` the turn of each bone (its +y along the
 * bone, +z to the back). Each joint is rounded off over a short length, so the skin bends smoothly round it.
 */
class Chain {
  readonly n: number;
  readonly J: THREE.Vector3[];
  readonly Q: THREE.Quaternion[];
  readonly D: THREE.Vector3[];
  readonly t: number[];
  readonly ang: number[];
  readonly at: number[];
  constructor(readonly len: number[], readonly r: number[]) {
    const n = (this.n = len.length);
    this.J = Array.from({ length: n + 1 }, () => new THREE.Vector3());
    this.Q = Array.from({ length: n }, () => new THREE.Quaternion());
    this.D = Array.from({ length: n }, () => new THREE.Vector3());
    this.t = new Array(n + 1).fill(0);
    this.ang = new Array(n + 1).fill(0);
    this.at = [0];
    for (let k = 0; k < n; k++) this.at.push(this.at[k] + len[k]);
  }
  /** After J[0] and Q are set: place the joints and work out the rounding of each. */
  update(): void {
    const n = this.n;
    for (let k = 0; k < n; k++) {
      this.D[k].copy(Y).applyQuaternion(this.Q[k]);
      this.J[k + 1].copy(this.J[k]).addScaledVector(this.D[k], this.len[k]);
    }
    for (let k = 1; k < n; k++) {
      const th = Math.acos(clamp(this.D[k - 1].dot(this.D[k]), -1, 1));
      this.ang[k] = th;
      this.t[k] = Math.min(0.6 * this.r[k] * Math.tan(th / 2), 0.42 * this.len[k - 1], 0.42 * this.len[k]);
    }
  }
  /** The point and turn of the bone at `u` (whole numbers are the joints). */
  sample(u: number, pos: THREE.Vector3, quat: THREE.Quaternion): void {
    const n = this.n;
    const k = Math.max(0, Math.min(n - 1, Math.floor(u)));
    const s = (u - k) * this.len[k];
    if (k >= 1 && s < this.t[k]) return this.round(k, 0.5 + (0.5 * s) / this.t[k], pos, quat);
    if (k + 1 <= n - 1 && this.len[k] - s < this.t[k + 1]) return this.round(k + 1, 0.5 - (0.5 * (this.len[k] - s)) / this.t[k + 1], pos, quat);
    pos.copy(this.J[k]).addScaledVector(this.D[k], s);
    quat.copy(this.Q[k]);
  }
  private round(j: number, f: number, pos: THREE.Vector3, quat: THREE.Quaternion): void {
    const t = this.t[j], th = this.ang[j];
    quat.slerpQuaternions(this.Q[j - 1], this.Q[j], f);
    const d0 = this.D[j - 1];
    if (th < 1e-3 || t < 1e-7) {
      pos.copy(this.J[j]).addScaledVector(d0, (f - 0.5) * 2 * t);
      return;
    }
    const rho = t / Math.tan(th / 2);
    _w.crossVectors(d0, this.D[j]).normalize();
    _b.crossVectors(_w, d0).normalize();
    _a.copy(this.J[j]).addScaledVector(d0, -t);
    _c.copy(_a).addScaledVector(_b, rho);
    _a.sub(_c).applyAxisAngle(_w, f * th);
    pos.copy(_c).add(_a);
  }
  /** Distance along the chain from its root to `u`. */
  dist(u: number): number {
    const k = Math.max(0, Math.min(this.n - 1, Math.floor(u)));
    return this.at[k] + (u - k) * this.len[k];
  }
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _w = new THREE.Vector3();
const ca = new THREE.Vector3(), cb = new THREE.Vector3(), cc = new THREE.Vector3(), fdir = new THREE.Vector3();

/** A hand's pose: per finger [spread, knuckle, middle joint, end joint]; thumb [out to the side, down from the palm, turn, knuckle, end joint]; how much the palm cups. */
interface Pose {
  f: number[][];
  t: number[];
  cup: number;
}
/** What a grip holds: a cylinder through P along D (hand space), radius r; U = where the thumb is from it; F = the forearm's comfortable way. */
interface Line {
  P: THREE.Vector3;
  D: THREE.Vector3;
  U: THREE.Vector3;
  F: THREE.Vector3;
  r: number;
  /** How much it matters that the thumb is uppermost. */
  up: number;
  /** The point of the hand put where it is told to hold (P unless the grip says otherwise). */
  H: THREE.Vector3;
}
const copyPose = (p: Pose): Pose => ({ f: p.f.map((a) => a.slice()), t: p.t.slice(), cup: p.cup });
function mixPose(a: Pose, b: Pose, k: number, out: Pose): Pose {
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) out.f[i][j] = mix(a.f[i][j], b.f[i][j], k);
  for (let j = 0; j < 5; j++) out.t[j] = mix(a.t[j], b.t[j], k);
  out.cup = mix(a.cup, b.cup, k);
  return out;
}
function mixLine(a: Line, b: Line, k: number, out: Line): Line {
  out.P.lerpVectors(a.P, b.P, k);
  out.D.lerpVectors(a.D, b.D, k).normalize();
  out.U.lerpVectors(a.U, b.U, k).normalize();
  out.F.lerpVectors(a.F, b.F, k).normalize();
  out.r = mix(a.r, b.r, k);
  out.up = mix(a.up, b.up, k);
  out.H.lerpVectors(a.H, b.H, k);
  return out;
}

/** The skeleton of one hand in a pose (right-hand space). */
class Rig {
  readonly fingers = FINGERS.map((d) => new Chain(d.len, d.r));
  readonly thumb = new Chain(THUMB.len, THUMB.r);
  cup = 0;
  set(p: Pose): void {
    this.cup = p.cup;
    FINGERS.forEach((d, i) => this.setFinger(i, p.f[i], p.cup));
    this.setThumb(p.t);
  }
  setFinger(i: number, a: number[], cup: number): void {
    const d = FINGERS[i], ch = this.fingers[i];
    const knuckle = ch.J[1];
    knuckle.set(d.at[0], d.at[1], d.at[2] - cup * [0, 0.0012, 0.0045, 0.0085][i]);
    // the bone in the palm runs out from the wrist to the knuckle
    fdir.set(knuckle.x * 0.6, 0.012, knuckle.z).subVectors(knuckle, fdir).normalize();
    ch.Q[0].setFromUnitVectors(Y, fdir);
    ch.Q[1].copy(qz(d.spread + a[0])).multiply(qx(-a[1]));
    ch.Q[2].copy(ch.Q[1]).multiply(qx(-a[2]));
    ch.Q[3].copy(ch.Q[2]).multiply(qx(-a[3]));
    ch.J[0].copy(knuckle).addScaledVector(fdir, -d.len[0]);
    ch.update();
  }
  setThumb(a: number[]): void {
    const ch = this.thumb;
    ch.J[0].set(THUMB.at[0], THUMB.at[1], THUMB.at[2]);
    ch.Q[0].copy(qz(a[0])).multiply(qx(-a[1])).multiply(qy(THUMB_TURN + a[2]));
    ch.Q[1].copy(ch.Q[0]).multiply(qx(-a[3]));
    ch.Q[2].copy(ch.Q[1]).multiply(qx(-a[4]));
    ch.update();
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The shape of a finger or thumb round its bones
// ---------------------------------------------------------------------------------------------------------------
interface Section {
  w: number;
  hd: number;
  hp: number;
  dz: number;
}
/** The section of a digit at `u`: half width, height above and below the bone, and how far the middle is moved down. */
function digitSection(ch: Chain, u: number, thumb: boolean, o: Section): Section {
  const n = ch.n;
  const k = Math.max(0, Math.min(n - 1, Math.floor(u)));
  const f = u - k;
  let w = mix(ch.r[k], ch.r[k + 1], f);
  let bump = 0, bend = 0;
  for (let j = 1; j < n; j++) {
    const d = u < j ? (j - u) * ch.len[j - 1] : (u - j) * ch.len[j];
    const g = gauss(d, 0.8 * ch.r[j]);
    bump += 0.06 * g;
    bend = Math.max(bend, g * Math.min(1, ch.ang[j] / (Math.PI / 2)));
  }
  w *= 1 + bump;
  let hd = w * (0.78 + 0.16 * bend);
  let hp = w * (0.9 - 0.2 * bend + (k >= 1 ? 0.07 * Math.sin(Math.PI * f) ** 2 : 0));
  // the ball of the thumb: its first bone is thick on the palm side
  if (thumb && u < 1.1) hp *= 1 + 0.35 * smooth(1.1, 0.4, u);
  let dz = 0;
  const sEnd = (n - u) * ch.len[n - 1];
  const cap = 1.25 * ch.r[n];
  if (k === n - 1 && sEnd < cap) {
    const q = 1 - sEnd / cap;
    const e = Math.sqrt(Math.max(0, 1 - q * q));
    w *= Math.pow(e, 0.55);
    hd *= Math.pow(e, 1.25);
    hp *= Math.pow(e, 0.5);
    dz = -0.32 * ch.r[n] * q * q;
  }
  o.w = w;
  o.hd = hd;
  o.hp = hp;
  o.dz = dz;
  return o;
}

// ---------------------------------------------------------------------------------------------------------------
// Lofts: grids of rings in a shared geometry
// ---------------------------------------------------------------------------------------------------------------
class Loft {
  constructor(readonly sheet: Sheet, readonly base: number, readonly rings: number, readonly n: number) {}
  idx(i: number, j: number): number {
    return this.base + i * (this.n + 1) + j;
  }
  /** Copy the first column to the last (the seam), keeping the last column's own texture place. */
  seam(): void {
    const p = this.sheet.pos, c = this.sheet.col;
    for (let i = 0; i < this.rings; i++) {
      const a = this.idx(i, 0) * 3, b = this.idx(i, this.n) * 3;
      p[b] = p[a];
      p[b + 1] = p[a + 1];
      p[b + 2] = p[a + 2];
      c[b] = c[a];
      c[b + 1] = c[a + 1];
      c[b + 2] = c[a + 2];
    }
  }
  /** Smooth normals across the grid (round the ring, along the tube); `flip` for a mirrored hand. */
  normals(flip: boolean): void {
    const p = this.sheet.pos, nr = this.sheet.nor, n = this.n, R = this.rings;
    for (let i = 0; i < R; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(R - 1, i + 1);
      for (let j = 0; j < n; j++) {
        const jm = this.idx(i, (j + n - 1) % n) * 3, jp = this.idx(i, (j + 1) % n) * 3;
        const am = this.idx(i0, j) * 3, ap = this.idx(i1, j) * 3;
        const tx = p[jp] - p[jm], ty = p[jp + 1] - p[jm + 1], tz = p[jp + 2] - p[jm + 2];
        let sx = p[ap] - p[am], sy = p[ap + 1] - p[am + 1], sz = p[ap + 2] - p[am + 2];
        let nx = ty * sz - tz * sy, ny = tz * sx - tx * sz, nz = tx * sy - ty * sx;
        let l = Math.hypot(nx, ny, nz);
        const o = this.idx(i, j) * 3;
        if (l < 1e-12 || Math.hypot(tx, ty, tz) < 1e-7) {
          // a closed end: face along the tube
          const e = this.idx(i === 0 ? 1 : i - 1, j) * 3;
          nx = p[o] - p[e];
          ny = p[o + 1] - p[e + 1];
          nz = p[o + 2] - p[e + 2];
          l = Math.hypot(nx, ny, nz) || 1;
          sx = nx / l;
          sy = ny / l;
          sz = nz / l;
          nr[o] = sx;
          nr[o + 1] = sy;
          nr[o + 2] = sz;
          continue;
        }
        const k = (flip ? -1 : 1) / l;
        nr[o] = nx * k;
        nr[o + 1] = ny * k;
        nr[o + 2] = nz * k;
      }
      const a = this.idx(i, 0) * 3, b = this.idx(i, n) * 3;
      nr[b] = nr[a];
      nr[b + 1] = nr[a + 1];
      nr[b + 2] = nr[a + 2];
    }
  }
}

/** One geometry made of lofts, its triangles sorted into material groups. */
class Sheet {
  readonly lofts: Loft[] = [];
  private count = 0;
  private quads: { loft: Loft; group: (i: number, j: number) => number }[] = [];
  pos = new Float32Array(0);
  nor = new Float32Array(0);
  uv = new Float32Array(0);
  /** A second texture place, for pictures painted to fit a part rather than repeat over it. */
  uv1 = new Float32Array(0);
  col = new Float32Array(0);
  /** Which part of the hand each vertex is (for the shading where parts touch). */
  part = new Uint8Array(0);
  readonly geo = new THREE.BufferGeometry();
  add(rings: number, n: number, group: (i: number, j: number) => number = () => 0): Loft {
    const l = new Loft(this, this.count, rings, n);
    this.count += rings * (n + 1);
    this.lofts.push(l);
    this.quads.push({ loft: l, group });
    return l;
  }
  finish(groups: number, flip: boolean): void {
    const c = this.count;
    this.pos = new Float32Array(c * 3);
    this.nor = new Float32Array(c * 3);
    this.uv = new Float32Array(c * 2);
    this.uv1 = new Float32Array(c * 2);
    this.col = new Float32Array(c * 3).fill(1);
    this.part = new Uint8Array(c);
    const lists: number[][] = Array.from({ length: groups }, () => []);
    for (const { loft, group } of this.quads) {
      for (let i = 0; i < loft.rings - 1; i++)
        for (let j = 0; j < loft.n; j++) {
          const a = loft.idx(i, j), b = loft.idx(i, j + 1), cc2 = loft.idx(i + 1, j + 1), d = loft.idx(i + 1, j);
          const L = lists[Math.min(groups - 1, group(i, j))];
          if (flip) L.push(a, cc2, b, a, d, cc2);
          else L.push(a, b, cc2, a, cc2, d);
        }
    }
    const index: number[] = [];
    for (let g = 0; g < groups; g++) {
      this.geo.addGroup(index.length, lists[g].length, g);
      for (const v of lists[g]) index.push(v);
    }
    this.geo.setIndex(index);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2));
    this.geo.setAttribute('uv1', new THREE.BufferAttribute(this.uv1, 2));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
  }
  changed(): void {
    for (const k of ['position', 'normal', 'color', 'uv', 'uv1']) (this.geo.getAttribute(k) as THREE.BufferAttribute).needsUpdate = true;
  }
  get triangles(): number {
    return (this.geo.index?.count ?? 0) / 3;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Pictures, painted in code (made once, shared by both hands)
// ---------------------------------------------------------------------------------------------------------------
function hash(x: number, y: number, s: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Value noise that repeats every px by py cells. */
function vnoise(x: number, y: number, px: number, py: number, s: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % px) + px) % px, y0 = ((yi % py) + py) % py, x1 = (x0 + 1) % px, y1 = (y0 + 1) % py;
  return mix(mix(hash(x0, y0, s), hash(x1, y0, s), fx), mix(hash(x0, y1, s), hash(x1, y1, s), fx), fy);
}
function fbm(x: number, y: number, px: number, py: number, s: number, oct = 4): number {
  let v = 0, a = 0.5, t = 0;
  for (let o = 0; o < oct; o++) {
    v += a * vnoise(x, y, px, py, s + o * 17);
    t += a;
    a *= 0.5;
    x *= 2;
    y *= 2;
    px *= 2;
    py *= 2;
  }
  return v / t;
}
function dataTex(w: number, h: number, data: Uint8Array, color: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
/** A normal map from a height field (wraps at the edges). */
function normalTex(w: number, h: number, height: Float32Array, strength: number, wrapX = true): THREE.DataTexture {
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const xl = wrapX ? (x + w - 1) % w : Math.max(0, x - 1), xr = wrapX ? (x + 1) % w : Math.min(w - 1, x + 1);
      const yd = (y + h - 1) % h, yu = (y + 1) % h;
      const nx = -(height[y * w + xr] - height[y * w + xl]) * strength;
      const ny = -(height[yu * w + x] - height[yd * w + x]) * strength;
      const l = Math.hypot(nx, ny, 1);
      const o = (y * w + x) * 4;
      d[o] = Math.round(((nx / l) * 0.5 + 0.5) * 255);
      d[o + 1] = Math.round(((ny / l) * 0.5 + 0.5) * 255);
      d[o + 2] = Math.round(((1 / l) * 0.5 + 0.5) * 255);
      d[o + 3] = 255;
    }
  return dataTex(w, h, d, false);
}

interface Pictures {
  skin: THREE.DataTexture;
  skinN: THREE.DataTexture;
  arm: THREE.DataTexture;
  armN: THREE.DataTexture;
  knitN: THREE.DataTexture;
  knit: THREE.DataTexture;
  suedeN: THREE.DataTexture;
  padN: THREE.DataTexture;
  strapN: THREE.DataTexture;
  cloth: THREE.DataTexture;
  clothN: THREE.DataTexture;
  dial: THREE.Texture;
  back: THREE.Texture;
}
let pictures: Pictures | null = null;

/**
 * The bare finger: u along it (0 = the knuckle at the hand, 1/3 the middle joint, 2/3 the end joint, 1 the tip),
 * v round it (0 = the back, 0.5 = the palm side). Nail, cuticle, wrinkles over the joints, creases under them.
 */
function paintFinger(): [THREE.DataTexture, THREE.DataTexture] {
  const W = 256, H = 128;
  const col = new Uint8Array(W * H * 4), ht = new Float32Array(W * H);
  const back = [196, 140, 110], palm = [221, 168, 142], red = [196, 112, 96];
  const JOINTS = [
    [1 / 3, 0.05, 1],
    [2 / 3, 0.032, 0.75],
  ];
  const half = 0.6;
  for (let y = 0; y < H; y++) {
    let a = (2 * Math.PI * (y + 0.5)) / H;
    if (a > Math.PI) a -= 2 * Math.PI;
    const d = Math.cos(a);
    const dorsal = smooth(-0.35, 0.35, d);
    const r0 = mix(palm[0], back[0], dorsal), g0 = mix(palm[1], back[1], dorsal), b0 = mix(palm[2], back[2], dorsal);
    const onBack = smooth(-0.1, 0.6, d), under = smooth(-0.2, -0.55, d);
    const root = 0.79 + 0.04 * (a / half) ** 2;
    const side = smooth(half, half - 0.06, Math.abs(a));
    const foldSide = smooth(half + 0.08, half - 0.1, Math.abs(a)), foldEdge = gauss(Math.abs(a) - half - 0.02, 0.05);
    const moonSide = smooth(0.42, 0.25, Math.abs(a));
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const o = y * W + x;
      // fine pores and a mottle
      const pore = hash(x, y, 3);
      const mott = vnoise(x / 16, y / 16, W / 16, H / 16, 7);
      let h = (pore - 0.5) * 0.25;
      let r = r0, g = g0, b = b0;
      let redK = 0.18 * smooth(0.82, 1, u) * (1 - 0.4 * dorsal); // pink fingertips
      // over the joints: a patch of wrinkles, a little redder
      for (let J = 0; J < 2; J++) {
        const u0 = JOINTS[J][0], zw = JOINTS[J][1], amp = JOINTS[J][2];
        const zr = (u - u0 - 0.006) / zw;
        if (Math.abs(zr) < 1.2 && d > -0.1) {
          const env = Math.max(0, 1 - zr * zr) * onBack * amp;
          const lines = Math.pow(0.5 + 0.5 * Math.cos(2 * Math.PI * (zr * 3.2 + 0.55 * a * a + 0.15 * vnoise(x / 3, y / 4.5, W, H, 11))), 3);
          h -= 0.9 * env * lines;
          redK += 0.4 * env;
          r -= 10 * env * lines;
          g -= 12 * env * lines;
          b -= 10 * env * lines;
        }
        // the crease under the joint
        if (under > 0) {
          const cu = u0 - 0.014;
          const crease = (gauss(u - cu, 0.0035) + (u0 < 0.5 ? 0.8 * gauss(u - cu - 0.012, 0.003) : 0)) * under;
          h -= 1.4 * crease;
          r -= 34 * crease;
          g -= 40 * crease;
          b -= 34 * crease;
        }
      }
      // the nail: a rounded plate with a pale half-moon at its root and a white free edge, sunk in a fold of skin
      if (u > 0.74) {
        const nail = smooth(root, root + 0.01, u) * side * smooth(0.995, 0.985, u);
        const fold = gauss(u - root + 0.003, 0.005) * foldSide + foldEdge * smooth(root - 0.01, root + 0.02, u) * smooth(1, 0.97, u);
        h += 0.9 * nail - 0.7 * fold;
        redK += 0.25 * fold;
        if (nail > 0) {
          const moon = smooth(root + 0.03, root + 0.012, u) * moonSide;
          const edge = smooth(0.962, 0.975, u);
          const nr = mix(mix(226, 238, moon), 240, edge), ng = mix(mix(170, 212, moon), 230, edge), nb = mix(mix(160, 200, moon), 212, edge);
          r = mix(r, nr, nail);
          g = mix(g, ng, nail);
          b = mix(b, nb, nail);
          h += 0.08 * Math.sin(a * 60) * nail * (1 - edge); // faint ridges along the nail
        }
      }
      const k = clamp(redK, 0, 1);
      r = mix(r, red[0], k);
      g = mix(g, red[1], k);
      b = mix(b, red[2], k);
      const m = 0.94 + 0.12 * mott;
      col[o * 4] = clamp(r * m, 0, 255);
      col[o * 4 + 1] = clamp(g * m, 0, 255);
      col[o * 4 + 2] = clamp(b * m, 0, 255);
      col[o * 4 + 3] = 255;
      ht[o] = h;
    }
  }
  return [dataTex(W, H, col, true), normalTex(W, H, ht, 0.8, false)];
}

/** The bare forearm, a repeating patch about 5 cm square: freckles, pores and a few fine hairs lying along the arm. */
function paintArm(): [THREE.DataTexture, THREE.DataTexture] {
  const S = 128;
  const col = new Uint8Array(S * S * 4), ht = new Float32Array(S * S);
  const base = [192, 136, 104];
  const tone = new Float32Array(S * S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const o = y * S + x;
      tone[o] = 0.93 + 0.1 * fbm(x / 16, y / 16, S / 16, S / 16, 21, 3) - 0.08 * Math.max(0, vnoise(x / 1.5, y / 1.5, S / 1.5, S / 1.5, 5) - 0.82) * 5;
      ht[o] = (hash(x, y, 9) - 0.5) * 0.3;
    }
  // fine hairs, lying along the arm (u)
  for (let k = 0; k < 220; k++) {
    const x0 = hash(k, 1, 77) * S, y0 = hash(k, 2, 77) * S, len = 4 + hash(k, 3, 77) * 5, ang = (hash(k, 4, 77) - 0.5) * 0.7;
    for (let s = 0; s < len; s += 0.5) {
      const px = Math.floor(x0 + Math.cos(ang) * s + S) % S, py = Math.floor(y0 + Math.sin(ang) * s + S) % S;
      const o = py * S + px;
      tone[o] *= 0.95;
      ht[o] += 0.08;
    }
  }
  for (let o = 0; o < S * S; o++) {
    col[o * 4] = clamp(base[0] * tone[o], 0, 255);
    col[o * 4 + 1] = clamp(base[1] * tone[o], 0, 255);
    col[o * 4 + 2] = clamp(base[2] * tone[o], 0, 255);
    col[o * 4 + 3] = 255;
  }
  return [dataTex(S, S, col, true), normalTex(S, S, ht, 0.8)];
}

/** A small repeating patch of cloth: height `fn`, grey tone for the colour map. */
function patch(S: number, fn: (x: number, y: number) => number, strength: number): [THREE.DataTexture, Float32Array] {
  const ht = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) ht[y * S + x] = fn(x, y);
  return [normalTex(S, S, ht, strength), ht];
}
function greyTex(S: number, ht: Float32Array, lo: number, hi: number): THREE.DataTexture {
  let a = Infinity, b = -Infinity;
  for (const v of ht) {
    a = Math.min(a, v);
    b = Math.max(b, v);
  }
  const d = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) {
    const g = mix(lo, hi, (ht[i] - a) / (b - a || 1));
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = g;
    d[i * 4 + 3] = 255;
  }
  return dataTex(S, S, d, true);
}

function paintDial(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  if (!g) return new THREE.Texture();
  g.fillStyle = '#9aa0a6';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#16191c';
  g.beginPath();
  g.arc(64, 64, 60, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#e8e4d8';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.lineWidth = i % 3 ? 3 : 6;
    g.beginPath();
    g.moveTo(64 + Math.sin(a) * 44, 64 - Math.cos(a) * 44);
    g.lineTo(64 + Math.sin(a) * 55, 64 - Math.cos(a) * 55);
    g.stroke();
  }
  g.lineCap = 'round';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(64, 64);
  g.lineTo(64 + Math.sin(2.1) * 30, 64 - Math.cos(2.1) * 30);
  g.stroke();
  g.lineWidth = 3.5;
  g.beginPath();
  g.moveTo(64, 64);
  g.lineTo(64 + Math.sin(5.3) * 46, 64 - Math.cos(5.3) * 46);
  g.stroke();
  g.fillStyle = '#d0482c';
  g.fillRect(62, 14, 4, 10);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * The back of the glove, fitted to the palm's skin (u round the hand from the middle of the back toward the little
 * finger, v from the wrist to the knuckles): heathered knit, stitched seams down both sides and across the knuckles,
 * a darker wrist panel and a small rubber badge.
 */
function paintBack(): THREE.Texture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  if (!g) return new THREE.Texture();
  g.fillStyle = '#e4e4e4';
  g.fillRect(0, 0, S, S);
  // heather: short flecks along the knit
  for (let k = 0; k < 2600; k++) {
    const v = hash(k, 5, 41);
    g.fillStyle = v < 0.5 ? `rgba(255,255,255,${0.15 + 0.2 * v})` : `rgba(60,60,60,${0.1 + 0.15 * (v - 0.5)})`;
    g.fillRect(hash(k, 1, 41) * S, hash(k, 2, 41) * S, 1, 2 + 2 * hash(k, 3, 41));
  }
  // y down the picture is v; flip so the wrist is at the bottom of the canvas (v = 0)
  const Y = (v: number): number => S * (1 - v);
  // the wrist panel and the knuckle band, a shade darker
  g.fillStyle = 'rgba(0,0,0,0.28)';
  g.fillRect(0, Y(0.13), S, S);
  g.fillRect(0, 0, S, Y(0.86));
  const stitches = (pts: [number, number][], col: string): void => {
    g.strokeStyle = col;
    g.lineWidth = 1.7;
    g.setLineDash([4, 3]);
    g.beginPath();
    pts.forEach(([u, v], i) => (i ? g.lineTo(u * S, Y(v)) : g.moveTo(u * S, Y(v))));
    g.stroke();
  };
  const thread = 'rgba(196,202,208,1)';
  for (const v of [0.13, 0.86]) {
    // a seam across, double stitched, bowed a little toward the fingers in the middle of the back
    const pts: [number, number][] = [];
    for (let i = 0; i <= 32; i++) {
      const u = i / 32;
      pts.push([u, v + 0.03 * Math.cos(2 * Math.PI * u) * (v > 0.5 ? 1 : -1)]);
    }
    stitches(pts, thread);
    stitches(pts.map(([u, w]) => [u, w + (v > 0.5 ? -0.025 : 0.025)]), thread);
  }
  // the side seams, where the back meets the palm
  for (const u of [0.25, 0.75]) {
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.fillRect(u * S - 2, 0, 4, S);
    stitches([[u - 0.012, 0], [u - 0.012, 1]], thread);
    stitches([[u + 0.012, 0], [u + 0.012, 1]], thread);
  }
  // a small rubber badge near the wrist, on the thumb side of the back
  g.setLineDash([]);
  g.save();
  g.translate(0.9 * S, Y(0.3));
  g.fillStyle = '#5c6670';
  g.beginPath();
  g.ellipse(0, 0, 14, 8, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#c9d0d6';
  g.beginPath();
  g.ellipse(-2, 0, 7, 3.2, 0, 0, Math.PI * 2);
  g.moveTo(4, 0);
  g.lineTo(10, -4);
  g.lineTo(10, 4);
  g.closePath();
  g.fill();
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.channel = 1;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function paint(): Pictures {
  if (pictures) return pictures;
  const [skin, skinN] = paintFinger();
  const [arm, armN] = paintArm();
  // knitted stretch cloth on the back of the glove: columns of little V-shaped loops
  const [knitN, knitH] = patch(
    128,
    (x, y) => {
      const cx = x / 8, fx = cx - Math.floor(cx);
      const v = y / 8 + Math.abs(fx - 0.5) * 1.2;
      return Math.sin(Math.PI * fx) * (0.55 + 0.45 * Math.sin(2 * Math.PI * v)) + 0.25 * vnoise(x / 2, y / 2, 64, 64, 4);
    },
    1.4,
  );
  const knit = greyTex(128, knitH, 170, 255);
  // the palm: soft synthetic suede with rows of small breathing holes
  const [suedeN] = patch(
    128,
    (x, y) => {
      const hx = ((x % 16) - 8) / 2.1, hy = ((y % 16) - 8) / 2.1;
      const hole = (y >> 4) % 2 ? 0 : Math.exp(-(hx * hx + hy * hy));
      return 0.7 * fbm(x / 3, y / 3, 128 / 3, 128 / 3, 12, 3) - 1.2 * hole;
    },
    1.2,
  );
  // the rubber knuckle pads: a fine diamond grip pattern
  const [padN] = patch(
    128,
    (x, y) => {
      const a = (x + y) / 8, b = (x - y + 128) / 8;
      return Math.min(Math.abs(a - Math.round(a)), Math.abs(b - Math.round(b)));
    },
    2.2,
  );
  // the strap: ribbed webbing along its length
  const [strapN] = patch(128, (x, y) => Math.sin((2 * Math.PI * y) / 6) * 0.5 + 0.4 * vnoise(x / 2, y / 2, 64, 64, 8), 1.0);
  // the shirt: a cotton twill
  const [clothN, clothH] = patch(
    128,
    (x, y) => {
      const d = (x + y * 2) / 6;
      return 0.6 * Math.sin(2 * Math.PI * d) + 0.35 * fbm(x / 4, y / 4, 32, 32, 31, 3) + 0.2 * Math.sin((2 * Math.PI * x) / 3);
    },
    0.9,
  );
  const cloth = greyTex(128, clothH, 205, 255);
  pictures = { skin, skinN, arm, armN, knitN, knit, suedeN, padN, strapN, cloth, clothN, dial: paintDial(), back: paintBack() };
  return pictures;
}

interface Materials {
  skin: THREE.MeshPhysicalMaterial;
  armSkin: THREE.MeshPhysicalMaterial;
  knit: THREE.MeshPhysicalMaterial;
  suede: THREE.MeshStandardMaterial;
  pad: THREE.MeshStandardMaterial;
  strap: THREE.MeshStandardMaterial;
  sleeve: THREE.MeshPhysicalMaterial;
  band: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  dial: THREE.MeshStandardMaterial;
  back: THREE.MeshPhysicalMaterial;
}
let materials: Materials | null = null;
function makeMaterials(): Materials {
  if (materials) return materials;
  const p = paint();
  const n = (s: number): THREE.Vector2 => new THREE.Vector2(s, s);
  materials = {
    // (a red sheen at the edges stands in for light passing through skin)
    skin: new THREE.MeshPhysicalMaterial({ map: p.skin, normalMap: p.skinN, normalScale: n(0.9), roughness: 0.55, sheen: 0.7, sheenColor: new THREE.Color(0xc4503a), sheenRoughness: 0.5, vertexColors: true }),
    armSkin: new THREE.MeshPhysicalMaterial({ map: p.arm, normalMap: p.armN, normalScale: n(0.6), roughness: 0.6, sheen: 0.6, sheenColor: new THREE.Color(0xb8583e), sheenRoughness: 0.55, vertexColors: true }),
    knit: new THREE.MeshPhysicalMaterial({ color: 0x33383e, map: p.knit, normalMap: p.knitN, normalScale: n(0.7), roughness: 0.84, sheen: 0.5, sheenColor: new THREE.Color(0x5d646c), sheenRoughness: 0.5, vertexColors: true }),
    suede: new THREE.MeshStandardMaterial({ color: 0x3a3531, normalMap: p.suedeN, normalScale: n(0.8), roughness: 0.92, vertexColors: true }),
    pad: new THREE.MeshStandardMaterial({ color: 0x18191b, normalMap: p.padN, normalScale: n(0.45), roughness: 0.5, vertexColors: true }),
    strap: new THREE.MeshStandardMaterial({ color: 0x1b1d20, normalMap: p.strapN, normalScale: n(0.7), roughness: 0.7, vertexColors: true }),
    sleeve: new THREE.MeshPhysicalMaterial({ color: 0x5f6647, map: p.cloth, normalMap: p.clothN, normalScale: n(0.55), roughness: 0.9, sheen: 0.45, sheenColor: new THREE.Color(0xa4aa88), sheenRoughness: 0.7, vertexColors: true }),
    band: new THREE.MeshStandardMaterial({ color: 0x1a1b1d, normalMap: p.strapN, normalScale: n(0.4), roughness: 0.6, vertexColors: true }),
    steel: new THREE.MeshStandardMaterial({ color: 0xb4b8bc, metalness: 0.9, roughness: 0.32 }),
    dial: new THREE.MeshStandardMaterial({ map: p.dial, roughness: 0.25, metalness: 0.1 }),
    back: new THREE.MeshPhysicalMaterial({ color: 0x3a4047, map: p.back, normalMap: p.knitN, normalScale: n(0.7), roughness: 0.84, sheen: 0.5, sheenColor: new THREE.Color(0x5d646c), sheenRoughness: 0.5, vertexColors: true }),
  };
  return materials;
}

// ---------------------------------------------------------------------------------------------------------------
// The palm and the forearm, section by section
// ---------------------------------------------------------------------------------------------------------------
/** The palm (inside the glove): y, half width, height above, depth below, x of its middle. */
const PALM = [
  [-0.006, 0.0305, 0.015, 0.0168, -0.001],
  [0.008, 0.0318, 0.0148, 0.0172, -0.002],
  [0.02, 0.0362, 0.0142, 0.0172, -0.002],
  [0.034, 0.0402, 0.0136, 0.0168, -0.001],
  [0.048, 0.042, 0.0131, 0.016, 0],
  [0.062, 0.0428, 0.0128, 0.0148, 0],
  [0.074, 0.0425, 0.0126, 0.0138, 0],
  [0.083, 0.0412, 0.0122, 0.0128, 0],
  [0.09, 0.0395, 0.0114, 0.0116, 0],
  [0.095, 0.036, 0.0098, 0.0098, 0],
  [0.099, 0.029, 0.0072, 0.0072, 0],
  [0.1015, 0.017, 0.004, 0.004, 0],
  [0.1025, 0.004, 0.001, 0.001, 0],
];
const PALM_Y = PALM.map((r) => r[0]);
/** The forearm (bare): distance back from the wrist joint, half width, height above, depth below. */
const FOREARM = [
  [-0.02, 0.0315, 0.0148, 0.0172],
  [0.0, 0.0302, 0.0158, 0.017],
  [0.022, 0.0284, 0.0168, 0.0168],
  [0.05, 0.0288, 0.0178, 0.0176],
  [0.09, 0.0308, 0.0198, 0.0192],
  [0.14, 0.0342, 0.0236, 0.0222],
  [0.2, 0.0376, 0.028, 0.026],
  [0.27, 0.0388, 0.0296, 0.0276],
];
const row = [0, 0, 0, 0];

/** The glove's palm and back at a point round a section of the palm (angle a from the back, toward the little finger). */
function palmPoint(y: number, a: number, cup: number, out: THREE.Vector3): THREE.Vector3 {
  table(PALM, y, row);
  const [w, hd, hp, cx] = row;
  const sa = Math.sin(a), c = Math.cos(a);
  let x = cx + w * spow(sa, 0.78);
  let z = (c >= 0 ? hd : hp) * spow(c, c >= 0 ? 0.82 : 0.72);
  if (c < 0) {
    // the ball of the thumb and the heel of the hand, a hollow between
    const lift = -c;
    z -= lift * (0.0062 * gauss(x + 0.021, 0.012) * gauss(y - 0.032, 0.024) + 0.0036 * gauss(x - 0.026, 0.011) * gauss(y - 0.038, 0.026));
    z += lift * 0.0025 * gauss(x - 0.002, 0.014) * gauss(y - 0.06, 0.016);
  }
  // the knuckle row slopes back toward the little finger
  const yy = y - 0.18 * x * smooth(0.055, 0.09, y);
  z -= cup * 0.0075 * clamp(x / 0.036, 0, 1) ** 2 * smooth(0.02, 0.09, y);
  x *= 1 - 0.06 * cup * smooth(0.04, 0.09, y);
  return out.set(x, yy, z);
}

// ---------------------------------------------------------------------------------------------------------------
// Grips: closing the fingers and thumb round the thing held
// ---------------------------------------------------------------------------------------------------------------
const OPEN: Pose = {
  f: [
    [0.1, -0.08, 0.14, 0.08],
    [0.03, -0.06, 0.12, 0.07],
    [-0.08, -0.05, 0.14, 0.08],
    [-0.2, -0.02, 0.18, 0.1],
  ],
  t: [0.8, 0.22, 0.1, 0.08, 0.06],
  cup: 0,
};
const RELAXED: Pose = {
  f: [
    [0.02, 0.25, 0.45, 0.22],
    [0.0, 0.3, 0.55, 0.25],
    [-0.02, 0.35, 0.62, 0.3],
    [-0.05, 0.4, 0.7, 0.35],
  ],
  t: [0.5, 0.45, 0.2, 0.2, 0.15],
  cup: 0.2,
};

const sp = new THREE.Vector3(), sq = new THREE.Quaternion(), sd = new THREE.Vector3(), sec: Section = { w: 0, hd: 0, hp: 0, dz: 0 };
/** Distance from a point to the line through P along D. */
function lineDist(p: THREE.Vector3, line: Line): number {
  sd.subVectors(p, line.P);
  const along = sd.dot(line.D);
  return Math.sqrt(Math.max(0, sd.lengthSq() - along * along));
}
/** How badly a digit sits round the cylinder: touching at `touch`, never through it anywhere. */
function fit(ch: Chain, line: Line, touch: number[], thumb: boolean, avoid: Chain | null): number {
  let cost = 0;
  for (let u = 1.2; u <= ch.n - 0.05; u += 0.2) {
    ch.sample(u, sp, sq);
    digitSection(ch, u, thumb, sec);
    const d = lineDist(sp, line) - line.r - Math.min(sec.w, sec.hp) * 0.95;
    if (d < 0) cost += 60 * d * d;
    if (avoid) {
      // keep the thumb out of the side of the first finger
      for (let v = 2.2; v <= 3.8; v += 0.4) {
        avoid.sample(v, cb, sq);
        const e = sp.distanceTo(cb) - sec.w - 0.008;
        if (e < 0) cost += 30 * e * e;
      }
    }
  }
  for (const u of touch) {
    ch.sample(u, sp, sq);
    digitSection(ch, u, thumb, sec);
    // the pad: the palm side of the section
    sd.set(0, 0, -sec.hp + sec.dz).applyQuaternion(sq);
    sp.add(sd);
    const d = lineDist(sp, line) - line.r;
    cost += d > 0 ? d * d : 40 * d * d;
  }
  return cost;
}
/** Settle a few angles by trying small steps each way (after a coarse look round), keeping what fits best. */
function settle(vals: number[], lo: number[], hi: number[], cost: (v: number[]) => number): void {
  const n = vals.length;
  // a coarse look first, over the first two angles
  let best = cost(vals), keep = vals.slice();
  for (let a = 0; a <= 6; a++)
    for (let b = 0; b <= 6; b++) {
      const v = vals.slice();
      v[0] = mix(lo[0], hi[0], a / 6);
      v[1] = mix(lo[1], hi[1], b / 6);
      const c = cost(v);
      if (c < best) {
        best = c;
        keep = v;
      }
    }
  for (let i = 0; i < n; i++) vals[i] = keep[i];
  let step = 0.25;
  while (step > 0.004) {
    let moved = false;
    for (let i = 0; i < n; i++)
      for (const s of [-1, 1]) {
        const old = vals[i];
        vals[i] = clamp(old + s * step, lo[i], hi[i]);
        const c = cost(vals);
        if (c < best - 1e-12) {
          best = c;
          moved = true;
        } else vals[i] = old;
      }
    if (!moved) step *= 0.5;
  }
}

/** For the jaw: how far above the chin the jaw is, and how far the thumb goes in past its front (hand units). */
const JAW_BELOW = -0.002, JAW_IN = 0.022, JAW_SLANT = 0.35;
interface GripDef {
  line: Line;
  pose: Pose;
}
const solved = new Map<string, GripDef>();
/** Close a hand round what a grip holds (worked out once for each grip and size). */
function solveGrip(kind: Grip, r: number): GripDef {
  const key = `${kind}/${r.toFixed(4)}`;
  const had = solved.get(key);
  if (had) return had;
  const rig = new Rig();
  const pose = copyPose(RELAXED);
  let line: Line;
  // which fingers touch, and where (u: 2 = middle joint, 3 = end joint, 4 = tip)
  let touch: number[][] = [];
  let thumbTouch: number[] = [];
  if (kind === 'rod') {
    // across the palm on the slant, from the heel of the hand toward the first finger's knuckle; the rod's butt
    // runs back under the wrist, so the forearm lies along it
    line = { P: new THREE.Vector3(0.002, 0.058, -0.0175 - r), D: new THREE.Vector3(-0.77, 0.64, 0).normalize(), U: new THREE.Vector3(), F: new THREE.Vector3(0.62, -0.72, 0.3).normalize(), r, up: 0.35, H: new THREE.Vector3() };
    touch = [[2.0, 2.5, 3.0, 3.6], [2.0, 2.5, 3.0, 3.6], [2.0, 2.5, 3.0, 3.6], [2.0, 2.5, 3.0, 3.6]];
    thumbTouch = [1.6, 2.1, 2.6];
    pose.t = [0.35, 0.75, 0.35, 0.3, 0.2];
    pose.cup = 0.6;
    pose.f = [[0.04, 0.9, 1.3, 0.7], [0.0, 0.9, 1.3, 0.7], [-0.05, 0.9, 1.3, 0.7], [-0.1, 0.9, 1.3, 0.7]];
  } else if (kind === 'jaw') {
    // lipping a fish: the front of its lower jaw pinched between the pad of the first finger, curled under the chin,
    // and the thumb, pressed down on the jaw inside the mouth; the other fingers tucked under its throat
    pose.f = [[0.02, 0.55, 0.95, 0.35], [-0.02, 1.0, 1.35, 0.7], [-0.06, 1.15, 1.45, 0.75], [-0.12, 1.25, 1.5, 0.8]];
    pose.cup = 0.45;
    pose.t = [0.85, 0.75, 0.55, 0.15, 0.1];
    rig.set(pose);
    const ch = rig.fingers[0];
    ch.sample(3.45, sp, sq);
    digitSection(ch, 3.45, false, sec);
    // the pad's way out, and the jaw lying on it, square to the finger
    const n = new THREE.Vector3(0, 0, -1).applyQuaternion(sq);
    const P = sp.clone().addScaledVector(n, sec.hp - sec.dz + r);
    const D = new THREE.Vector3(0, 1, 0).applyQuaternion(sq).cross(n).normalize();
    line = { P, D, U: new THREE.Vector3(), F: new THREE.Vector3(0.12, -0.95, 0.28).normalize(), r, up: 2.5, H: new THREE.Vector3() };
    touch = [[], [], [], []];
    thumbTouch = [2.6, 2.8];
  } else {
    // a pinch, as a key is held: the reel's knob between the thumb's pad and the side of the curled first finger,
    // the other fingers closed below
    pose.f = [[0.06, 0.55, 1.2, 0.5], [0.0, 0.85, 1.35, 0.65], [-0.04, 1.05, 1.45, 0.7], [-0.08, 1.15, 1.5, 0.75]];
    pose.cup = 0.4;
    pose.t = [0.3, 0.4, 0.5, 0.2, 0.25];
    rig.set(pose);
    const ch = rig.fingers[0];
    ch.sample(2.5, sp, sq);
    digitSection(ch, 2.5, false, sec);
    sd.set(-1, 0, -0.25).normalize().applyQuaternion(sq);
    const P = sp.clone().addScaledVector(sd, sec.w + r * 0.9);
    line = { P, D: new THREE.Vector3(0, 0, 1), U: new THREE.Vector3(), F: new THREE.Vector3(0.12, -0.95, 0.28).normalize(), r, up: 0.4, H: new THREE.Vector3() };
    touch = [[], [], [], []];
    thumbTouch = [2.55, 2.75];
  }
  rig.set(pose);
  for (let i = 0; i < 4; i++) {
    if (!touch[i].length) continue;
    const v = [pose.f[i][1], pose.f[i][2]];
    settle(v, [-0.1, 0], [1.7, 1.9], (x) => {
      rig.setFinger(i, [pose.f[i][0], x[0], x[1], x[1] * 0.62], pose.cup);
      return fit(rig.fingers[i], line, touch[i], false, null) + 0.00002 * (x[1] - x[0]) ** 2;
    });
    pose.f[i][1] = v[0];
    pose.f[i][2] = v[1];
    pose.f[i][3] = v[1] * 0.62;
    rig.setFinger(i, pose.f[i], pose.cup);
  }
  {
    const t = pose.t;
    const v = [t[1], t[3], t[4], t[2], t[0]];
    settle(v, [-0.2, -0.3, -0.2, -0.6, 0], [1.6, 1.2, 1.3, 1.4, 1.2], (x) => {
      rig.setThumb([x[4], x[0], x[3], x[1], x[2]]);
      return fit(rig.thumb, line, thumbTouch, true, rig.fingers[0]) + 0.00001 * (x[1] - x[2]) ** 2 + 0.00002 * (x[3] - t[2]) ** 2 + 0.00002 * (x[4] - t[0]) ** 2;
    });
    t[1] = v[0];
    t[3] = v[1];
    t[4] = v[2];
    t[2] = v[3];
    t[0] = v[4];
    rig.setThumb(t);
  }
  // where the thumb is from the thing held, square to it
  rig.thumb.sample(2.6, sp, sq);
  line.U.subVectors(sp, line.P);
  line.U.addScaledVector(line.D, -line.U.dot(line.D)).normalize();
  line.H.copy(line.P);
  if (kind === 'jaw') {
    // the fish lies the way the thumb's end points (the thumb goes straight into its mouth), its back on the thumb's
    // side. The hand is told where the fish's chin is: the jaw it pinches is above that, and the thumb and finger
    // reach on past the front of the jaw, into the mouth and under the chin.
    sd.copy(rig.thumb.D[2]).addScaledVector(line.D, -rig.thumb.D[2].dot(line.D)).normalize();
    hv.crossVectors(line.D, sd);
    if (hv.dot(line.U) < 0) hv.negate();
    line.U.copy(hv);
    // the jaw is taken on the slant, the knuckles turned a little toward the fish's near side, so the back of the
    // hand shows when the fish is held side on to him (rather than its edge)
    line.D.applyAxisAngle(line.U, JAW_SLANT);
    sd.applyAxisAngle(line.U, JAW_SLANT);
    line.H.addScaledVector(line.U, -JAW_BELOW).addScaledVector(sd, -JAW_IN);
  }
  const def = { line, pose };
  solved.set(key, def);
  return def;
}

// ---------------------------------------------------------------------------------------------------------------
// One hand
// ---------------------------------------------------------------------------------------------------------------
/** Where the rings go along a finger (u), along the thumb, and along the glove over them. */
const FINGER_SKIN = [1.3, 1.55, 1.75, 1.88, 1.97, 2.05, 2.15, 2.35, 2.58, 2.78, 2.9, 2.98, 3.06, 3.2, 3.42, 3.62, 3.78, 3.9, 3.97, 4.0];
const FINGER_GLOVE = [0.0, 0.45, 0.75, 0.88, 0.96, 1.04, 1.13, 1.25, 1.38, 1.48, 1.535, 1.56];
const THUMB_SKIN = [1.3, 1.52, 1.72, 1.86, 1.96, 2.05, 2.2, 2.38, 2.56, 2.72, 2.85, 2.94, 2.985, 3.0];
const THUMB_GLOVE = [0.0, 0.3, 0.6, 0.82, 0.95, 1.05, 1.16, 1.27, 1.34, 1.36, 1.375];
/** Rings of the palm loft. */
const PALM_RINGS = PALM_Y;
const NF = 10, NFG = 12, NT = 10, NTG = 12, NP = 20, NA = 18, NS = 26, NW = 10;
/** Cloth thickness of the glove over the skin, and the rolled hem at the end of each glove finger. */
const GLOVE = 0.0013;

/** Rings along the forearm: s = metres back from the wrist joint (scaled with the hand), and which layer. */
const CUFF = [-0.02, -0.012, 0.0, 0.014, 0.03, 0.042, 0.048, 0.0505, 0.0525];
const STRAP = [0.012, 0.0126, 0.016, 0.022, 0.028, 0.034, 0.0374, 0.038];
const ARM = [0.044, 0.052, 0.064, 0.076, 0.088, 0.1, 0.115, 0.13];
const BAND = [0.062, 0.0626, 0.068, 0.074, 0.0794, 0.08];
const ROLL = [0.112, 0.1135, 0.117, 0.122, 0.1265, 0.1295, 0.1325, 0.138, 0.144, 0.15, 0.1545, 0.158, 0.163, 0.167];
const SLEEVE_FAR = [0.025, 0.055, 0.09, 0.13, 0.18, 0.24, 0.31, 0.39, 0.5, 0.63, 0.8, 1];
const ROLL_SHAPE = [
  [0.112, 0.0004],
  [0.1135, 0.0058],
  [0.117, 0.0112],
  [0.122, 0.0132],
  [0.127, 0.0118],
  [0.1295, 0.0104],
  [0.132, 0.0112],
  [0.137, 0.0128],
  [0.142, 0.0132],
  [0.147, 0.0122],
  [0.152, 0.0106],
  [0.1545, 0.0098],
  [0.157, 0.0104],
  [0.162, 0.0094],
  [0.167, 0.0066],
]

/** The parts of a hand, for shading where they touch: 0..3 fingers, 4 thumb, 5 palm, 6 the web of the thumb. */
const PALM_PART = 5, THUMB_PART = 4, WEB_PART = 6;

const hq = new THREE.Quaternion(), hp = new THREE.Vector3(), hv = new THREE.Vector3(), hw = new THREE.Vector3();

export function createHand(side: 1 | -1, grip = 0.026, size = 1): Hand {
  const mats = makeMaterials();
  const flip = side < 0;
  const group = new THREE.Group();
  group.name = side > 0 ? 'hand:right' : 'hand:left';
  const pivot = new THREE.Group();
  group.add(pivot);

  // --- the hand itself (in hand space, rebuilt when the pose changes): bare finger ends, and the glove
  const skin = new Sheet();
  const fingerSkin = FINGERS.map(() => skin.add(FINGER_SKIN.length, NF));
  const thumbSkin = skin.add(THUMB_SKIN.length, NT);
  skin.finish(1, flip);
  const glove = new Sheet();
  // groups: 0 knit (back), 1 suede (palm side), 2 rubber pads (over the knuckles)
  const palmSide = (n: number) => (_i: number, j: number) => (Math.cos((2 * Math.PI * (j + 0.5)) / n) < 0 ? 1 : 0);
  // (group 3: the back of the hand, its seams and badge painted to fit it)
  const palmLoft = glove.add(PALM_RINGS.length, NP, (_i, j) => (Math.cos((2 * Math.PI * (j + 0.5)) / NP) < 0 ? 1 : 3));
  const fingerGlove = FINGERS.map(() =>
    glove.add(FINGER_GLOVE.length, NFG, (i, j) => {
      const a = (2 * Math.PI * (j + 0.5)) / NFG;
      const u = FINGER_GLOVE[i];
      if (u >= 0.82 && u < 1.2 && Math.cos(a) > 0.45) return 2;
      return Math.cos(a) < 0 ? 1 : 0;
    }),
  );
  const thumbGlove = glove.add(THUMB_GLOVE.length, NTG, palmSide(NTG));
  const web = glove.add(7, NW, palmSide(NW));
  glove.finish(4, flip);
  const skinMesh = new THREE.Mesh(skin.geo, mats.skin);
  const gloveMesh = new THREE.Mesh(glove.geo, [mats.knit, mats.suede, mats.pad, mats.back]);
  pivot.add(skinMesh, gloveMesh);

  // --- the forearm (in world space, rebuilt every time): glove cuff, strap, bare skin, (watch band), rolled sleeve
  const arm = new Sheet();
  const cuff = arm.add(CUFF.length, NA, () => 0);
  const strap = arm.add(STRAP.length, NA, () => 1);
  const bare = arm.add(ARM.length, NA, () => 2);
  const sleeve = arm.add(ROLL.length + SLEEVE_FAR.length, NS, () => 3);
  const band = flip ? arm.add(BAND.length, NA, () => 4) : null;
  // the arm's rings run back from the wrist, the other way from the fingers', so its faces turn the other way
  arm.finish(5, !flip);
  const armMesh = new THREE.Mesh(arm.geo, [mats.knit, mats.strap, mats.armSkin, mats.sleeve, mats.band]);
  group.add(armMesh);
  // the watch, on the left wrist
  let watch: THREE.Group | null = null;
  if (flip) {
    watch = new THREE.Group();
    const caseGeo = new THREE.LatheGeometry(
      [
        [0, -0.002],
        [0.0172, -0.002],
        [0.0186, 0.0005],
        [0.0188, 0.0045],
        [0.0176, 0.0068],
        [0.0158, 0.0072],
        [0.0154, 0.0066],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
      20,
    ).rotateX(Math.PI / 2);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.0155, 20).translate(0, 0, 0.0064), mats.dial);
    watch.add(new THREE.Mesh(caseGeo, mats.steel), face);
    group.add(watch);
  }
  for (const m of [skinMesh, gloveMesh, armMesh]) {
    m.frustumCulled = false;
    m.castShadow = true;
  }
  watch?.traverse((o) => ((o as THREE.Mesh).castShadow = true));

  // --- the grips, worked out once
  const grips: Record<Grip, GripDef> = { rod: solveGrip('rod', grip), reel: solveGrip('reel', Math.min(grip, 0.009)), jaw: solveGrip('jaw', Math.min(grip, 0.0055)) };
  const rig = new Rig();
  const pose = copyPose(RELAXED);
  const line: Line = { P: new THREE.Vector3(), D: new THREE.Vector3(), U: new THREE.Vector3(), F: new THREE.Vector3(), r: 0, up: 0, H: new THREE.Vector3() };
  let lastKey = '';

  // --- reading what the left hand is doing, when it is not told
  let mode: 'reel' | 'jaw' = 'reel';
  let peak = 0;
  let prevQ: THREE.Quaternion | null = null;
  let shown = group.visible;
  Object.defineProperty(group, 'visible', {
    get: () => shown,
    set: (v: boolean) => {
      if (v && !shown) {
        mode = 'reel';
        peak = 0;
        prevQ = null;
      }
      shown = v;
    },
  });

  /** Lay the hand's skin and glove round the skeleton. */
  const shape = (): void => {
    rig.set(pose);
    const sP = skin.pos, sU = skin.uv, gP = glove.pos, gU = glove.uv;
    // fingers and thumb: bare skin from partway along the first bone to the tip, the glove over the rest
    const digits: [Chain, Loft, Loft, number[], number[], boolean, number][] = [
      ...FINGERS.map((_, i) => [rig.fingers[i], fingerSkin[i], fingerGlove[i], FINGER_SKIN, FINGER_GLOVE, false, i] as [Chain, Loft, Loft, number[], number[], boolean, number]),
      [rig.thumb, thumbSkin, thumbGlove, THUMB_SKIN, THUMB_GLOVE, true, THUMB_PART],
    ];
    for (const [ch, sk, gl, us, ug, thumb, part] of digits) {
      for (let i = 0; i < us.length; i++) {
        const u = us[i];
        ch.sample(u, hp, hq);
        digitSection(ch, u, thumb, sec);
        const tu = thumb ? 1 / 3 + (u - 1) / 3 : (u - 1) / 3;
        const nailK = smooth(0.74, 0.8, tu);
        for (let j = 0; j <= sk.n; j++) {
          const a = (2 * Math.PI * j) / sk.n, s = Math.sin(a), c = Math.cos(a);
          const x = sec.w * spow(s, 0.8);
          const z = (c >= 0 ? sec.hd * spow(c, mix(0.8, 0.45, nailK)) : sec.hp * spow(c, 0.8)) + sec.dz;
          hv.set(x, 0, z).applyQuaternion(hq).add(hp);
          const o = sk.idx(i, j);
          sP[o * 3] = hv.x * side;
          sP[o * 3 + 1] = hv.y;
          sP[o * 3 + 2] = hv.z;
          sU[o * 2] = tu;
          sU[o * 2 + 1] = j / sk.n;
          skin.part[o] = part;
        }
      }
      const reps = 3;
      for (let i = 0; i < ug.length; i++) {
        const u = ug[i];
        ch.sample(u, hp, hq);
        digitSection(ch, u, thumb, sec);
        const end = ug[ug.length - 1];
        // the rolled hem, then turned in to meet the skin
        const hem = gauss(u - (end - 0.035), 0.022) * 0.0011;
        const g = i === ug.length - 1 ? 0.0002 : GLOVE + hem;
        const pad = !thumb ? smooth(0.8, 0.9, u) * smooth(1.22, 1.1, u) * 0.0022 : 0;
        for (let j = 0; j <= gl.n; j++) {
          const a = (2 * Math.PI * j) / gl.n, s = Math.sin(a), c = Math.cos(a);
          // a seam down each side
          const seam = 0.00045 * gauss(Math.abs(c), 0.18);
          const x = (sec.w + g + seam) * spow(s, 0.8);
          const z = c >= 0 ? (sec.hd + g + seam + pad * Math.max(0, c - 0.3) / 0.7) * spow(c, 0.8) : (sec.hp + g + seam) * spow(c, 0.8);
          hv.set(x, 0, z + sec.dz).applyQuaternion(hq).add(hp);
          const o = gl.idx(i, j);
          gP[o * 3] = hv.x * side;
          gP[o * 3 + 1] = hv.y;
          gP[o * 3 + 2] = hv.z;
          gU[o * 2] = ch.dist(u) / 0.02;
          gU[o * 2 + 1] = (j / gl.n) * reps;
          glove.part[o] = part;
        }
      }
    }
    // the palm
    for (let i = 0; i < PALM_RINGS.length; i++) {
      const y = PALM_RINGS[i];
      for (let j = 0; j <= NP; j++) {
        const a = (2 * Math.PI * j) / NP;
        palmPoint(y, a, rig.cup, hv);
        const o = palmLoft.idx(i, j);
        gP[o * 3] = hv.x * side;
        gP[o * 3 + 1] = hv.y;
        gP[o * 3 + 2] = hv.z;
        gU[o * 2] = y / 0.02;
        gU[o * 2 + 1] = (j / NP) * 12;
        glove.uv1[o * 2] = j / NP;
        glove.uv1[o * 2 + 1] = (y - PALM_Y[0]) / (PALM_Y[PALM_Y.length - 1] - PALM_Y[0]);
        glove.part[o] = PALM_PART;
      }
    }
    // the web between thumb and first finger: from beside the first knuckle, sagging toward the wrist, to the thumb
    {
      const f0 = rig.fingers[0], th = rig.thumb;
      f0.sample(1.05, ca, sq);
      ca.add(sd.set(-0.006, 0, -0.004).applyQuaternion(sq));
      th.sample(1.15, cc, hq);
      cc.add(sd.set(0.0035, 0, -0.002).applyQuaternion(hq));
      cb.addVectors(ca, cc).multiplyScalar(0.5).add(sd.set(0.004, -0.012, 0.001));
      for (let i = 0; i < web.rings; i++) {
        const t = i / (web.rings - 1);
        // a curve from the finger to the thumb
        hp.set(0, 0, 0).addScaledVector(ca, (1 - t) * (1 - t)).addScaledVector(cb, 2 * t * (1 - t)).addScaledVector(cc, t * t);
        hw.subVectors(cb, ca).multiplyScalar(2 * (1 - t)).addScaledVector(sd.subVectors(cc, cb), 2 * t).normalize();
        hq.setFromUnitVectors(Y, hw);
        const r = 0.0062 + 0.0018 * Math.sin(Math.PI * t);
        for (let j = 0; j <= NW; j++) {
          const a = (2 * Math.PI * j) / NW;
          hv.set(r * Math.sin(a), 0, r * 1.15 * Math.cos(a)).applyQuaternion(hq).add(hp);
          const o = web.idx(i, j);
          gP[o * 3] = hv.x * side;
          gP[o * 3 + 1] = hv.y;
          gP[o * 3 + 2] = hv.z;
          gU[o * 2] = t * 2;
          gU[o * 2 + 1] = (j / NW) * 2;
          glove.part[o] = WEB_PART;
        }
      }
    }
    for (const l of skin.lofts) l.normals(flip);
    for (const l of glove.lofts) l.normals(flip);
    shade(skin);
    shade(glove);
    skin.changed();
    glove.changed();
  };

  // --- shading where parts touch or close over each other (a cheap ambient occlusion, in hand space)
  type Cap = { a: THREE.Vector3; b: THREE.Vector3; r: number; part: number };
  const caps: Cap[] = [];
  for (let i = 0; i < 22; i++) caps.push({ a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0, part: 0 });
  const setCaps = (): number => {
    let n = 0;
    const put = (a: THREE.Vector3, b: THREE.Vector3, r: number, part: number): void => {
      const c = caps[n++];
      c.a.set(a.x * side, a.y, a.z);
      c.b.set(b.x * side, b.y, b.z);
      c.r = r;
      c.part = part;
    };
    rig.fingers.forEach((ch, i) => {
      for (let k = 1; k < 4; k++) put(ch.J[k], ch.J[k + 1], ch.r[k] * 0.95, i);
    });
    for (let k = 0; k < 3; k++) put(rig.thumb.J[k], rig.thumb.J[k + 1], rig.thumb.r[k] * 0.95, THUMB_PART);
    put(cb.set(-0.02, 0.012, 0), cc.set(-0.024, 0.08, 0), 0.014, PALM_PART);
    put(cb.set(0.0, 0.012, 0), cc.set(-0.003, 0.088, 0), 0.0145, PALM_PART);
    put(cb.set(0.02, 0.012, 0), cc.set(0.024, 0.074, 0), 0.0135, PALM_PART);
    // the thing held
    put(cb.copy(line.P).addScaledVector(line.D, -0.12), cc.copy(line.P).addScaledVector(line.D, 0.12), line.r, 9);
    return n;
  };
  const shade = (sh: Sheet): void => {
    const n = setCaps();
    const p = sh.pos, nr = sh.nor, col = sh.col;
    for (let v = 0; v < sh.part.length; v++) {
      const part = sh.part[v];
      const px = p[v * 3], py = p[v * 3 + 1], pz = p[v * 3 + 2];
      const nx = nr[v * 3], ny = nr[v * 3 + 1], nz = nr[v * 3 + 2];
      let occ = 0;
      for (let k = 0; k < n; k++) {
        const c = caps[k];
        if (c.part === part || (part === WEB_PART && (c.part === THUMB_PART || c.part === PALM_PART))) continue;
        // nearest point on the capsule's axis
        const ex = c.b.x - c.a.x, ey = c.b.y - c.a.y, ez = c.b.z - c.a.z;
        const t = clamp(((px - c.a.x) * ex + (py - c.a.y) * ey + (pz - c.a.z) * ez) / (ex * ex + ey * ey + ez * ez || 1), 0, 1);
        const dx = c.a.x + ex * t - px, dy = c.a.y + ey * t - py, dz = c.a.z + ez * t - pz;
        const d = Math.max(c.r, Math.hypot(dx, dy, dz));
        const facing = (dx * nx + dy * ny + dz * nz) / d;
        if (facing <= 0) continue;
        occ += facing * (c.r * c.r) / (d * d) * (c.part === 9 ? 0.9 : 0.7);
      }
      const ao = 1 - Math.min(0.72, occ);
      col[v * 3] = ao;
      col[v * 3 + 1] = ao * (0.97 + 0.03 * ao);
      col[v * 3 + 2] = ao * (0.95 + 0.05 * ao);
    }
    for (const l of sh.lofts) l.seam();
  };

  // --- the forearm, from the wrist back to the elbow
  const spineN = 24;
  const spineP = Array.from({ length: spineN + 1 }, () => new THREE.Vector3());
  const spineQ = Array.from({ length: spineN + 1 }, () => new THREE.Quaternion());
  const bendQ = new THREE.Quaternion(), endQ = new THREE.Quaternion(), dir = new THREE.Vector3(), lastP = new THREE.Vector3();
  let bendLen = 0.05, armLen = 0.6, wristScale = 1;
  /** Point and turn of the forearm at s metres from the wrist joint (negative: into the hand). */
  const armAt = (s: number, pos: THREE.Vector3, quat: THREE.Quaternion): void => {
    if (s <= 0) {
      quat.copy(spineQ[0]);
      pos.copy(Y).applyQuaternion(quat).multiplyScalar(-s).add(spineP[0]);
      return;
    }
    if (s >= bendLen) {
      quat.copy(endQ);
      pos.copy(lastP).addScaledVector(dir, s - bendLen);
      return;
    }
    const f = (s / bendLen) * spineN, k = Math.min(spineN - 1, Math.floor(f));
    pos.lerpVectors(spineP[k], spineP[k + 1], f - k);
    quat.slerpQuaternions(spineQ[k], spineQ[k + 1], f - k);
  };
  /** The forearm's own size (hand units) at s (world metres): life size by the elbow, however big the hand. */
  const armScale = (s: number): number => mix(wristScale, size, smooth(0.08 * wristScale, Math.max(0.1, armLen * 0.8), s));
  const ringPos = new THREE.Vector3(), ringQ = new THREE.Quaternion();
  const writeRing = (l: Loft, i: number, s: number, sHand: number, off: (a: number) => number, uScale: number, reps: number, tone: (a: number) => number): void => {
    armAt(s, ringPos, ringQ);
    const k = armScale(s);
    table(FOREARM, Math.min(0.27, sHand), row);
    const [w, hd, hp2] = row;
    const P = arm.pos, U = arm.uv, C = arm.col;
    for (let j = 0; j <= l.n; j++) {
      const a = (2 * Math.PI * j) / l.n, sa = Math.sin(a), c = Math.cos(a);
      const g = off(a);
      // the forearm's section: rounder on top, flatter underneath, a bump of bone on the little-finger side by the wrist
      let x = (w + g) * spow(sa, 0.85);
      let z = (c >= 0 ? hd + g : hp2 + g) * spow(c, c >= 0 ? 0.85 : 0.75);
      const ulna = 0.0028 * gauss(a - 1.1, 0.35) * gauss(sHand - 0.022, 0.012);
      x += ulna * sa;
      z += ulna * c;
      hv.set(x * k * side, 0, z * k).applyQuaternion(ringQ).add(ringPos);
      const o = l.idx(i, j);
      P[o * 3] = hv.x;
      P[o * 3 + 1] = hv.y;
      P[o * 3 + 2] = hv.z;
      U[o * 2] = s / uScale;
      U[o * 2 + 1] = (j / l.n) * reps;
      const t = tone(a);
      C[o * 3] = t;
      C[o * 3 + 1] = t;
      C[o * 3 + 2] = t;
    }
  };
  /**
   * How far the sleeve stands off the arm at w (hand units back from the wrist) and angle a: pushed up above the roll
   * it bunches into rings of folds, which give way toward the elbow to long folds twisting round the arm.
   */
  const sleeveFold = (w: number, a: number): number => {
    const near = 1 - smooth(0.17, 0.34, w);
    const wave = Math.sin((2 * Math.PI * (w - 0.167)) / 0.026 + 1.1 * Math.sin(2 * a + 1) + 0.6 * Math.sin(3 * a + 0.4));
    const ridge = near * 0.0085 * Math.max(0, wave) ** 2 - near * 0.002;
    const twist = (0.45 + 0.55 * (1 - near)) * (0.0052 * Math.sin(2 * a + 17 * w + 0.7) + 0.0036 * Math.sin(3 * a - 26 * w + 2) + 0.002 * Math.sin(5 * a + 41 * w + 4.2));
    return ridge + twist;
  };
  const shapeArm = (q: THREE.Quaternion, wrist: THREE.Vector3, elbow: THREE.Vector3, scale: number): void => {
    wristScale = scale;
    bendLen = 0.055 * scale;
    // the bend at the wrist: from the hand's own way to straight for the elbow
    dir.subVectors(elbow, wrist).normalize();
    for (let pass = 0; pass < 2; pass++) {
      hw.set(0, -1, 0).applyQuaternion(q);
      bendQ.setFromUnitVectors(hw, dir);
      endQ.copy(bendQ).multiply(q);
      spineP[0].copy(wrist);
      spineQ[0].copy(q);
      for (let k = 1; k <= spineN; k++) {
        spineQ[k].slerpQuaternions(q, endQ, smooth(0, 1, k / spineN));
        hw.set(0, -1, 0).applyQuaternion(spineQ[k - 1]).add(hv.set(0, -1, 0).applyQuaternion(spineQ[k]));
        spineP[k].copy(spineP[k - 1]).addScaledVector(hw, (0.5 * bendLen) / spineN);
      }
      lastP.copy(spineP[spineN]);
      dir.subVectors(elbow, lastP).normalize();
    }
    armLen = bendLen + Math.max(0.05, elbow.distanceTo(lastP));
    const one = (): number => 1;
    // the glove's cuff, with its hem
    CUFF.forEach((sh, i) => {
      const last = i === CUFF.length - 1;
      const hem = gauss(sh - 0.049, 0.0022) * 0.0012;
      writeRing(cuff, i, sh * scale, sh, () => (i === 0 ? -0.004 : last ? 0.0002 : 0.0012 + hem), 0.02 * scale, 6, (a) => 1 - 0.12 * gauss(Math.abs(Math.cos(a)), 0.2));
    });
    // the strap: a band round the wrist, its end lapped over on the little-finger side
    STRAP.forEach((sh, i) => {
      const edge = i === 0 || i === STRAP.length - 1;
      writeRing(strap, i, sh * scale, sh, (a) => (edge ? 0.0013 : 0.0026 + 0.0008 * smooth(0.6, 0.9, a) * smooth(2.1, 1.8, a)), 0.012 * scale, 8, (a) => (edge ? 0.8 : 1) + 0.08 * smooth(0.6, 0.9, a) * smooth(2.1, 1.8, a));
    });
    // bare skin from inside the cuff to inside the sleeve; darker where the cuff and the roll shade it
    ARM.forEach((sh, i) =>
      writeRing(bare, i, sh * scale, sh, () => 0, 0.05 * scale, 4, () => 1 - 0.32 * gauss(sh - 0.052, 0.008) - 0.36 * gauss(sh - 0.113, 0.009) - (band ? 0.25 * gauss(sh - 0.071, 0.012) : 0)),
    );
    // the watch strap
    if (band) BAND.forEach((sh, i) => writeRing(band, i, sh * scale, sh, () => (i === 0 || i === BAND.length - 1 ? 0.0006 : 0.0026), 0.01 * scale, 6, () => 1));
    // the rolled sleeve, then the sleeve itself in folds to the elbow, shaded where it folds in
    const rolls = ROLL.length;
    for (let i = 0; i < sleeve.rings; i++) {
      const roll = i < rolls;
      const sh = roll ? ROLL[i] : 0.167;
      const s = roll ? sh * scale : 0.167 * scale + (armLen + 0.08 - 0.167 * scale) * SLEEVE_FAR[i - rolls];
      const w = roll ? sh : 0.167 + (s - 0.167 * scale) / size;
      const thick = roll ? table(ROLL_SHAPE, sh, row)[0] : 0.0066 + 0.004 * smooth(0.2, 0.45, w);
      // the roll is lumpy round the arm, and the turned-over cloth shows a crease between its turns
      const lump = (a: number): number => (roll && i > 1 ? 0.0016 * Math.sin(3 * a + 1.3) + 0.001 * Math.sin(5 * a + 0.4) + 0.0007 * Math.sin(8 * a + 2) : 0);
      writeRing(
        sleeve,
        i,
        s,
        roll ? sh : w,
        (a) => thick + lump(a) + (roll ? 0 : sleeveFold(w, a)),
        0.03,
        5,
        (a) =>
          roll
            ? 0.9 + 60 * lump(a) - (i === 0 ? 0.35 : 0) - 0.18 * gauss(sh - 0.1295, 0.002) - 0.12 * gauss(sh - 0.1545, 0.002)
            : clamp(0.88 + 55 * sleeveFold(w, a) - 0.3 * gauss(w - 0.169, 0.006), 0.5, 1.1),
      );
    }
    for (const l of arm.lofts) {
      l.normals(!flip);
      l.seam();
    }
    arm.changed();
    if (watch) {
      armAt(0.071 * scale, ringPos, ringQ);
      table(FOREARM, 0.071, row);
      const k = armScale(0.071 * scale);
      watch.position.copy(hv.set(0, 0, (row[1] + 0.0028) * k).applyQuaternion(ringQ)).add(ringPos);
      watch.quaternion.copy(ringQ);
      watch.scale.setScalar(k);
    }
  };

  // --- placing the hand on what it holds
  const tryQ = new THREE.Quaternion(), q0 = new THREE.Quaternion(), qr = new THREE.Quaternion(), bestQ = new THREE.Quaternion();
  const upWant = new THREE.Vector3(0, 1, 0);
  const Pm = new THREE.Vector3(), Dm = new THREE.Vector3(), Um = new THREE.Vector3(), Fm = new THREE.Vector3(), target = new THREE.Vector3();
  const cost = (q: THREE.Quaternion, at: THREE.Vector3, elbow: THREE.Vector3, scale: number): number => {
    // where the elbow would be, from the thing held, with the wrist at ease
    hv.subVectors(elbow, at);
    const lf = hv.length() / scale;
    hv.normalize();
    hw.copy(Fm).multiplyScalar(lf).sub(Pm).applyQuaternion(q).normalize();
    // (squared, so the wrist and the thumb each give a little)
    let c = Math.acos(clamp(hw.dot(hv), -1, 1)) ** 2;
    hw.copy(Um).applyQuaternion(q);
    c += line.up * Math.acos(clamp(hw.dot(upWant), -1, 1)) ** 2;
    if (prevQ) c += 0.3 * (2 * Math.acos(clamp(Math.abs(q.dot(prevQ)), 0, 1))) ** 2;
    return c;
  };
  const place = (at: THREE.Vector3, axis: THREE.Vector3, elbow: THREE.Vector3, scale: number, bothWays: boolean): void => {
    Pm.copy(line.H).setX(line.H.x * side);
    Dm.copy(line.D).setX(line.D.x * side);
    Um.copy(line.U).setX(line.U.x * side);
    Fm.copy(line.F).setX(line.F.x * side);
    let best = Infinity, bestA = 0, bestS = 1;
    for (const s of bothWays ? [1, -1] : [1]) {
      target.copy(axis).normalize().multiplyScalar(s);
      q0.setFromUnitVectors(Dm, target);
      for (let k = 0; k < 48; k++) {
        const a = (k / 48) * Math.PI * 2;
        tryQ.multiplyQuaternions(qr.setFromAxisAngle(target, a), q0);
        const c = cost(tryQ, at, elbow, scale);
        if (c < best) {
          best = c;
          bestA = a;
          bestS = s;
        }
      }
    }
    target.copy(axis).normalize().multiplyScalar(bestS);
    q0.setFromUnitVectors(Dm, target);
    let step = Math.PI / 48;
    while (step > 0.002) {
      for (const d of [-step, step]) {
        tryQ.multiplyQuaternions(qr.setFromAxisAngle(target, bestA + d), q0);
        const c = cost(tryQ, at, elbow, scale);
        if (c < best) {
          best = c;
          bestA += d;
        }
      }
      step *= 0.5;
    }
    bestQ.multiplyQuaternions(qr.setFromAxisAngle(target, bestA), q0);
    prevQ = (prevQ ?? new THREE.Quaternion()).copy(bestQ);
  };

  const blendLine = (a: Line, b: Line, k: number): void => void mixLine(a, b, k, line);
  return {
    group,
    hold(at, axis, elbow, open = 0, big = 1, want?: Grip, up?: THREE.Vector3) {
      upWant.copy(up ?? UP).normalize();
      const scale = size * big;
      // what is held
      let kind: Grip;
      if (want) kind = want;
      else if (side > 0) kind = 'rod';
      else {
        if (big > 1.001) mode = 'jaw';
        if (open > peak) peak = open;
        else if (peak > 0.3 && open < peak - 0.02) mode = 'jaw';
        kind = mode;
      }
      // how far through a reach it is (the fingers spread at the middle of it)
      const spread = clamp(open / 0.9, 0, 1);
      if (kind === 'rod') {
        mixPose(grips.rod.pose, OPEN, spread, pose);
        blendLine(grips.rod.line, grips.rod.line, 0);
      } else {
        const toJaw = kind === 'jaw' ? 1 - 0.5 * (Math.asin(spread) / (Math.PI / 2)) : 0.5 * (Math.asin(spread) / (Math.PI / 2));
        mixPose(kind === 'jaw' ? grips.jaw.pose : grips.reel.pose, OPEN, spread, pose);
        blendLine(grips.reel.line, grips.jaw.line, toJaw);
      }
      const key = pose.f.flat().concat(pose.t, [pose.cup]).map((v) => v.toFixed(3)).join(',');
      if (key !== lastKey) {
        lastKey = key;
        shape();
      }
      place(at, axis, elbow, scale, kind !== 'rod');
      pivot.quaternion.copy(bestQ);
      pivot.scale.setScalar(scale);
      pivot.position.copy(Pm).applyQuaternion(bestQ).multiplyScalar(-scale).add(at);
      shapeArm(bestQ, pivot.position, elbow, scale);
    },
  };
}

/** Triangles in one hand and arm (for checking the budget). */
export function handTriangles(h: Hand): number {
  let n = 0;
  h.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) n += (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3;
  });
  return n;
}
