/**
 * The opt-in parts of a fish: an open mouth (the body cut along the mouth
 * line with the lower jaw swung down, a mouth cavity, teeth and fangs) and
 * whiskers (barbels). Species files ask for them in `head.mouth.open` and
 * `head.barbels` (see `form.ts`); a fish that asks for neither is built by
 * `shape.ts` alone, exactly as before. Like `shape.ts`, everything here is in
 * body lengths with the head toward +x; the kit scales it to metres.
 *
 * The swim flex in the vertex shader moves every point sideways by an amount
 * that depends only on where it is along the fish, so pieces that meet at the
 * same point (a lip and the mouth lining, a tooth and its gum) stay together.
 */
import * as THREE from 'three';
import { TAU, add, clamp, cross, dot, grid, len, lut, mix, norm, scl, smooth, spline, steps, sub, tube, type V3 } from '../../fish/paintkit';
import type { Barbel, Fang, OpenMouth, ToothRow, ToothShape } from './form';
import { sheetUv, type Body, type DetailSpec, type Rect, type Sheet } from './shape';

// ---------------------------------------------------------------------------
// The open mouth: where the cut runs and how the lower jaw turns
// ---------------------------------------------------------------------------

/** One tooth, worked out in the shut pose and then turned with its jaw. */
export interface ToothPlace {
  root: V3;
  dir: V3;
  hook: V3;
  len: number;
  /** Radius at the root. */
  r: number;
  curve: number;
  /** Which picture on the sheet paints it (one per tooth colour). */
  paint: number;
  big: boolean;
}

export class MouthRig {
  readonly open: OpenMouth;
  /** Front and corner of the cut, in s. */
  readonly s0: number;
  readonly sh: number;
  /** The corner of the mouth, where the jaw hinges (side view x, y). */
  readonly hx: number;
  readonly hy: number;
  /** How far the lower jaw turns (radians). */
  readonly theta: number;
  /** How far behind the corner the throat still follows the jaw a little (also the length the chin's bend is spread over). */
  readonly fade: number;
  /** How far below the hinge a point is fully "chin" rather than "lip". */
  private readonly deep: number;
  /** How far behind the corner the mesh's columns go back to even spacing. */
  readonly relax: number;
  /** q of the mouth line at s (held at the ends). */
  readonly qm: (s: number) => number;
  /** Segments round the body: on the lower jaw (each side), and over the upper jaw. */
  readonly nl: number;
  readonly nu: number;
  readonly n: number;
  /** Tooth colours, one picture each. */
  readonly toothColours: number[] = [];

  constructor(
    readonly b: Body,
    readonly det: DetailSpec,
  ) {
    const m = b.f.head.mouth;
    this.open = m.open!;
    const line = m.line;
    this.s0 = Math.max(b.f.wet ? 0.0002 : 0.002, line[0][0]); // (a blunt wide snout is already broad 0.002 back)
    this.sh = line[line.length - 1][0];
    const mUp = spline(line);
    const s0 = this.s0;
    const span = Math.max(1e-4, this.sh - s0);
    const qmL = lut((t) => b.qAt(s0 + span * t, mUp(s0 + span * t)), 128);
    this.qm = (s: number): number => qmL((s - s0) / span);
    this.theta = (clamp(this.open.gape, -10, 80) * Math.PI) / 180;
    this.relax = Math.max(0.04, 0.6 * span);
    const n = det.around;
    const qMid = this.qm(mix(s0, this.sh, 0.5));
    this.nl = clamp(Math.round((n * qMid) / 2), 2, Math.floor(n / 2) - 2);
    this.nu = n - 2 * this.nl;
    this.n = n;
    const c = this.P(this.qm(this.sh) / 2, this.sh, 0);
    this.hx = c[0];
    this.hy = c[1];
    this.fade = Math.max(0.02, 0.5 * span);
    this.deep = Math.max(0.004, 0.6 * (this.hy - (b.cen(this.sh) - b.hh(this.sh))));
    for (const t of [...(this.open.teeth ?? []), ...(this.open.fangs ?? [])]) {
      const col = t.colour ?? TOOTH;
      if (!this.toothColours.includes(col)) this.toothColours.push(col);
    }
  }

  /** The share of the way round (a) of column j at s. */
  colA(j: number, s: number): number {
    const lay = (ss: number): number => {
      const A1 = this.qm(ss) / 2;
      const A2 = 1 - A1;
      const { nl, nu } = this;
      if (j <= nl) return (A1 * j) / nl;
      if (j <= nl + nu) return A1 + ((A2 - A1) * (j - nl)) / nu;
      return A2 + ((1 - A2) * (j - nl - nu)) / nl;
    };
    if (s <= this.sh) return lay(clamp(s, this.s0, this.sh));
    return mix(lay(this.sh), j / this.n, smooth(this.sh, this.sh + this.relax, s));
  }

  /** Column position for any (fractional) j, for the slopes the normals are measured on. */
  colAf(jf: number, s: number): number {
    const j0 = Math.floor(jf);
    const t = jf - j0;
    if (t === 0) return this.colA(j0, s);
    return mix(this.colA(j0, s), this.colA(j0 + 1, s), t);
  }

  /**
   * Moves a point with the lower jaw. In front of the corner the jaw turns about the corner, except
   * that points deep below the hinge are not pushed back toward the tail (a rigid turn would fold
   * the throat over itself): each point moves as if it were at the hinge's height, plus the small
   * lift a turn gives a point below it. Behind the corner that lift fades out along the throat.
   */
  drop(p: V3, s: number): V3 {
    const a = -this.theta;
    const c = Math.cos(a) - 1;
    const sn = Math.sin(a);
    const dx = p[0] - this.hx;
    const dy = p[1] - this.hy;
    // the lip turns exactly; the chin below it bends the same way, but the bend is spread over
    // `fade` either side of the corner so the chin's outline has no kink under the corner
    const g = smooth(0, -this.deep, dy);
    const w = this.fade;
    const t = (this.sh - s) / w;
    const h = t >= 1 ? t : t <= -1 ? 0 : ((t + 1) * (t + 1)) / 4;
    const lip = s < this.sh ? dx * sn : 0;
    const chin = sn * w * h;
    const below = dy * c * g * (s < this.sh ? 1 : smooth(this.sh + w, this.sh, s));
    return [p[0] + (s < this.sh ? dx * c : 0), p[1] + mix(lip, chin, g) + below, p[2]];
  }

  /** How far the lower jaw's lip line is turned at s (radians), for what stands on it. */
  slope(s: number): number {
    const e = 0.002;
    const a = this.P(this.qm(s - e) / 2, s - e, 0);
    const b = this.P(this.qm(s + e) / 2, s + e, 0);
    const a1 = this.drop(a, s - e);
    const b1 = this.drop(b, s + e);
    return Math.atan2(a1[1] - b1[1], a1[0] - b1[0]) - Math.atan2(a[1] - b[1], a[0] - b[0]);
  }

  /** Turns a point about the hinge by w x the jaw's turn (the lower jaw's front goes down). */
  turn(p: V3, w: number): V3 {
    if (w === 0) return p;
    const a = -this.theta * w;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const dx = p[0] - this.hx;
    const dy = p[1] - this.hy;
    return [this.hx + dx * c - dy * sn, this.hy + dx * sn + dy * c, p[2]];
  }
  /** Turns a direction by an angle in the side view (default: the jaw's full turn, front down). */
  turnDir(d: V3, ang = -this.theta): V3 {
    const a = ang;
    return [d[0] * Math.cos(a) - d[1] * Math.sin(a), d[0] * Math.sin(a) + d[1] * Math.cos(a), d[2]];
  }

  /** A point on the skin at (a, s): mode 0 = as it is (snout, upper jaw), 1 = moved with the lower jaw, 2 = the rest of the body (its throat follows a little). */
  P(a: number, s: number, mode: 0 | 1 | 2): V3 {
    const aa = a - Math.floor(a);
    const q = aa <= 0.5 ? aa * 2 : 2 - aa * 2;
    const sa = this.b.ring(s, q);
    const p = this.b.skin(sa, a, this.det);
    if (mode === 0 || (mode === 2 && s > this.sh + this.fade)) return p;
    return this.drop(p, mode === 2 ? Math.max(s, this.sh) : s);
  }

  /** Where tooth row `r` (or fang `f`) stands, for the side `side`. */
  teeth(side: 1 | -1, withRows: boolean): ToothPlace[] {
    const out: ToothPlace[] = [];
    const place = (t: ToothShape, s: number, L: number, big: boolean): void => {
      s = clamp(s, this.s0 + 0.002, this.sh - 0.002);
      const upper = t.jaw === 'upper';
      const a = (q: number): number => (side > 0 ? q / 2 : 1 - q / 2);
      const e = 0.002;
      const E = this.P(a(this.qm(s)), s, 0);
      const Ef = this.P(a(this.qm(s - e)), s - e, 0);
      const Eb = this.P(a(this.qm(s + e)), s + e, 0);
      // across the gap in the side view: square to the mouth line, toward the other jaw
      const tx = Ef[0] - Eb[0];
      const ty = Ef[1] - Eb[1];
      const tl = Math.hypot(tx, ty) || 1;
      let gap: V3 = [ty / tl, -tx / tl, 0];
      if ((gap[1] < 0) !== upper) gap = scl(gap, -1);
      const lean = ((t.lean ?? 0) * Math.PI) / 180;
      // + lean moves the tip toward the snout (+x)
      const fwd: V3 = [tx / tl, ty / tl, 0];
      let d = norm(add(scl(gap, Math.cos(lean)), scl(fwd, Math.sin(lean))));
      const splay = ((t.splay ?? 8) * Math.PI) / 180;
      const inward: V3 = [0, 0, -side];
      d = norm(add(scl(d, Math.cos(splay)), scl(inward, Math.sin(splay))));
      const r = 0.5 * (t.width ?? 0.4) * L;
      const inset = t.inset ?? 0.8 * r;
      // the root stands a little inside the lip and sunk into the gum
      let root = add(add(E, scl(inward, inset + 0.4 * r)), scl(d, -0.22 * L));
      // the hook bends the tip back toward the throat
      let hook = sub([-1, 0, 0], scl(d, -d[0]));
      hook = len(hook) > 1e-6 ? norm(hook) : [0, 0, -side];
      let dir = d;
      if (!upper) {
        const ang = this.slope(s);
        root = this.drop(root, s);
        dir = this.turnDir(dir, ang);
        hook = this.turnDir(hook, ang);
      }
      out.push({ root, dir, hook, len: L * 1.22, r, curve: t.curve ?? 0.3, paint: this.toothColours.indexOf(t.colour ?? TOOTH), big });
    };
    if (withRows) {
      for (const row of this.open.teeth ?? []) {
        const n = Math.max(1, Math.round(row.n));
        const jit = row.jitter ?? 0.25;
        const [l0, l1] = typeof row.len === 'number' ? [row.len, row.len] : row.len;
        for (let i = 0; i < n; i++) {
          const k = n === 1 ? 0.5 : i / (n - 1);
          const h = hash1(i, row.from * 1000 + (row.jaw === 'upper' ? 1 : 7));
          const kk = clamp(k + (jit * 0.4 * (h - 0.5)) / n, 0, 1);
          const L = mix(l0, l1, kk) * (1 - jit * 0.5 + jit * hash1(i + 50, row.to * 1000));
          place(row, mix(row.from, row.to, kk), L, false);
        }
      }
    }
    for (const f of this.open.fangs ?? []) place(f, f.at, f.len, true);
    return out;
  }
}

const TOOTH = 0xece4cc;
const hash1 = (i: number, j: number): number => {
  let h = Math.imul(i | 0, 374761393) ^ Math.imul(Math.round(j) | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

// ---------------------------------------------------------------------------
// Meshes
// ---------------------------------------------------------------------------

/** A patch of the body skin: columns j0..j1 (fractional allowed) by the rings `ss`, with its own turn. */
function skinPatch(rig: MouthRig, sh: Sheet, j0: number, j1: number, ss: number[], mode: 0 | 1 | 2): THREE.BufferGeometry {
  const b = rig.b;
  const ub = sh.bodyW / sh.W;
  const nj = Math.round(j1 - j0);
  const nr = ss.length;
  const P = new Float32Array((nj + 1) * nr * 3);
  const N = new Float32Array((nj + 1) * nr * 3);
  const UV = new Float32Array((nj + 1) * nr * 2);
  const at = (jf: number, s: number): V3 => rig.P(rig.colAf(jf, s), s, mode);
  for (let r = 0; r < nr; r++) {
    for (let i = 0; i <= nj; i++) {
      const j = j0 + i;
      const s = ss[r];
      const a = rig.colA(j, s);
      const p = at(j, s);
      // slopes across and along (central differences, also across the cut: each patch carries on smoothly)
      const e = 0.02;
      let sn = Math.max(s, 0.0006);
      let n: V3 = [0, 0, 0];
      for (let tries = 0; tries < 4; tries++) {
        const da = sub(at(j + e, sn), at(j - e, sn));
        const ds = sub(at(j, sn + 2e-4), at(j, Math.max(0, sn - 2e-4)));
        n = cross(da, ds);
        if (len(n) > 1e-12) break;
        sn += 0.0015;
      }
      n = len(n) > 0 ? norm(n) : [1, 0, 0];
      const k = r * (nj + 1) + i;
      P.set(p, k * 3);
      N.set(n, k * 3);
      const aa = a - Math.floor(a);
      // (a column at the very end of the round is the seam: texture 1, not 0)
      const v = j >= rig.n - 1e-9 ? 1 : aa;
      const q = aa <= 0.5 ? aa * 2 : 2 - aa * 2;
      UV.set([b.U(b.ring(s, q)) * ub, v], k * 2);
    }
  }
  const idx: number[] = [];
  for (let r = 0; r < nr - 1; r++) {
    for (let i = 0; i < nj; i++) {
      const a = r * (nj + 1) + i;
      const bq = a + 1;
      const c = a + nj + 1;
      const d = c + 1;
      idx.push(a, bq, c, bq, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array((nj + 1) * nr * 3), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
  g.setIndex(idx);
  return g;
}

/** The rings of the body with the front and the corner of the mouth added exactly. */
function mouthRings(rig: MouthRig): number[] {
  const all = rig.b.rings(rig.det);
  const gap = rig.det.headStep * 0.35;
  const keep = all.filter((s) => s === 0 || (Math.abs(s - rig.s0) > gap && Math.abs(s - rig.sh) > gap));
  return [...keep, rig.s0, rig.sh].sort((x, y) => x - y);
}

/**
 * The body with the mouth open: the snout tip, the upper jaw, the two halves of the lower jaw
 * (dropped), and the rest of the body, all sharing the same points where they meet. Used instead of `bodyGeo` when the species has an open mouth.
 */
export function openBodyGeo(rig: MouthRig, sh: Sheet): THREE.BufferGeometry[] {
  const rings = mouthRings(rig);
  const tip = rings.filter((s) => s <= rig.s0);
  const jaw = rings.filter((s) => s >= rig.s0 && s <= rig.sh);
  const rest = rings.filter((s) => s >= rig.sh);
  const { n, nl, nu } = rig;
  return [
    skinPatch(rig, sh, 0, n, tip, 0),
    skinPatch(rig, sh, nl, nl + nu, jaw, 0),
    skinPatch(rig, sh, 0, nl, jaw, 1),
    skinPatch(rig, sh, nl + nu, n, jaw, 1),
    skinPatch(rig, sh, 0, n, rest, 2),
  ];
}

/** The rim of the opening, from the right corner round the front to the left corner: (column, s) of each point. */
function rimPoints(rig: MouthRig): [number, number][] {
  const jaw = mouthRings(rig).filter((s) => s >= rig.s0 && s <= rig.sh);
  const { n, nl, nu } = rig;
  const out: [number, number][] = [];
  for (let i = jaw.length - 1; i > 0; i--) out.push([nl, jaw[i]]);
  for (let j = nl; j >= 0; j--) out.push([j, rig.s0]);
  for (let j = n - 1; j >= nl + nu; j--) out.push([j, rig.s0]);
  for (let i = 1; i < jaw.length; i++) out.push([nl + nu, jaw[i]]);
  return out;
}

/** Size of the mouth lining's picture on the sheet: [round the rim, across from lip to lip]. */
export function cavitySize(rig: MouthRig): { w: number; h: number } {
  const rim = rimPoints(rig);
  let w = 0;
  for (let i = 1; i < rim.length; i++) w += len(sub(rig.P(rig.colA(rim[i][0], rim[i][1]), rim[i][1], 0), rig.P(rig.colA(rim[i - 1][0], rim[i - 1][1]), rim[i - 1][1], 0)));
  const span = rig.sh - rig.s0;
  return { w, h: span * (0.8 + 2 * Math.sin(Math.abs(rig.theta))) * (rig.open.depth ?? 0.8) + span * 0.3 };
}

/**
 * The lining of the mouth: from the upper lip's edge in and back toward the throat and out to
 * the lower lip's edge, all round the opening, so nothing behind it shows through the gap.
 * Its picture runs round the rim (u) and from the upper lip (v = 0) to the lower lip (v = 1).
 */
export function cavityGeo(rig: MouthRig, sh: Sheet, rect: Rect): THREE.BufferGeometry {
  const rim = rimPoints(rig);
  const K = rim.length;
  const U = rim.map(([j, s]) => rig.P(rig.colA(j, s), s, 0));
  const L = rim.map(([j, s]) => rig.P(rig.colA(j, s), s, 1));
  const span = rig.sh - rig.s0;
  const depth = (rig.open.depth ?? 0.8) * span;
  // the throat: behind the corner on the middle line, halfway down the opening
  const lowC = rig.turn([rig.hx + 0.25 * span, rig.hy, 0], 0.5);
  const T: V3 = [rig.hx - 0.25 * depth, mix(rig.hy, lowC[1], 0.5), 0];
  const deep = rim.map((_, i) => {
    const M = scl(add(U[i], L[i]), 0.5);
    const D: V3 = [mix(M[0], T[0], 0.55) - 0.35 * depth * (1 - Math.abs(M[2]) / Math.max(1e-6, rig.b.ww(rig.sh))), mix(M[1], T[1], 0.4), M[2] * 0.35];
    return D;
  });
  const lerp = (arr: V3[], u: number): V3 => {
    const x = clamp(u, 0, 1) * (K - 1);
    const i = Math.min(K - 2, Math.floor(x));
    const t = x - i;
    return [mix(arr[i][0], arr[i + 1][0], t), mix(arr[i][1], arr[i + 1][1], t), mix(arr[i][2], arr[i + 1][2], t)];
  };
  const pos = (u: number, v: number): V3 => {
    const a = lerp(U, u);
    const c0 = lerp(deep, u);
    const l = lerp(L, u);
    // a curve through the deep point (a quadratic through U, D, L)
    const C = sub(scl(c0, 2), scl(add(a, l), 0.5));
    const w = clamp(v, 0, 1);
    return add(add(scl(a, (1 - w) * (1 - w)), scl(C, 2 * w * (1 - w))), scl(l, w * w));
  };
  const rows = rig.det.carve ? 10 : 4;
  // the lining faces out through the gap: on the right side (+z) its front faces +z
  const iR = Math.max(1, Math.floor(K * 0.15));
  const uR = iR / (K - 1);
  const test = cross(sub(pos(uR + 0.01, 0.5), pos(uR - 0.01, 0.5)), sub(pos(uR, 0.52), pos(uR, 0.48)));
  const g = grid({
    us: steps(K - 1),
    vs: steps(rows),
    flip: test[2] < 0,
    pos,
    uv: (u, v) => sheetUv(sh, rect, u, v),
  });
  return g;
}

/** One tooth: a pointed, slightly flattened cone that hooks back toward the throat. */
function toothGeo(t: ToothPlace, det: DetailSpec, sh: Sheet, rect: Rect): THREE.BufferGeometry {
  const hero = det.carve;
  const nu = hero ? (t.big ? 8 : 5) : 3;
  const ts = hero ? (t.big ? [0, 0.15, 0.32, 0.5, 0.66, 0.8, 0.91, 1] : [0, 0.25, 0.55, 0.8, 1]) : [0, 0.5, 1];
  const path = (s: number): V3 => add(add(t.root, scl(t.dir, t.len * s)), scl(t.hook, t.len * t.curve * 0.45 * s * s));
  // (the cone's cross-section is a little wider along the jaw than across it)
  const ref: V3 = norm(cross(t.dir, t.hook));
  return tube({
    path,
    radius: (s, a) => {
      // (a hair short of a true point: a point would make the normals slow to work out, and nobody can see the difference)
      const r = t.r * Math.max(0.035, Math.pow(Math.max(0, 1 - s), 0.85)) * (1 + 0.15 * Math.sin(Math.PI * Math.min(1, s * 1.6)));
      return r / Math.sqrt(Math.cos(a) ** 2 + (Math.sin(a) / 0.72) ** 2);
    },
    nu,
    ts,
    ref: len(ref) > 0.5 ? ref : [0, 0, 1],
    uv: (s, a) => sheetUv(sh, rect, a / TAU, s),
  });
}

/** Every tooth and fang, both sides (the light build: fangs only). */
export function teethGeo(rig: MouthRig, det: DetailSpec, sh: Sheet, rects: Rect[]): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (const side of [1, -1] as const) for (const t of rig.teeth(side, det.carve)) out.push(toothGeo(t, det, sh, rects[t.paint]));
  return out;
}

// ---------------------------------------------------------------------------
// Whiskers
// ---------------------------------------------------------------------------

export interface BarbelPath {
  def: Barbel;
  side: 1 | -1 | 0;
  /** Points along it, root first, and the length walked to each. */
  pts: V3[];
  walked: number[];
}

/** Lays a whisker out from its root: it leaves the head along `dir`, then droops and trails. */
export function barbelPath(b: Body, def: Barbel, side: 1 | -1 | 0, rig: MouthRig | null): BarbelPath {
  const [s, up] = def.at;
  const centre = side === 0;
  const q = centre ? (up >= 0 ? 1 : 0) : b.qAt(s, up);
  const sd = centre ? 1 : side;
  let root = b.pos(s, q, sd);
  let N = b.normal(s, q, sd);
  if (centre) {
    root = [root[0], root[1], 0];
    N = norm([N[0], N[1], 0]);
  }
  // a whisker on the lower jaw goes down with it
  if (rig && s < rig.sh) {
    const yLine = rig.P(sd > 0 ? rig.qm(s) / 2 : 1 - rig.qm(s) / 2, s, 0)[1];
    if (root[1] < yLine) root = rig.drop(root, s);
  }
  let d = norm([-def.dir[0], def.dir[1], def.dir[2] * (centre ? 0 : sd)]);
  const droop = def.droop ?? 0.3;
  const trail = def.trail ?? 0.2;
  const steps = 32;
  const ds = def.len / steps;
  // start just inside the skin so no gap shows at the root
  let p = add(root, scl(N, -def.r * 0.6));
  const pts: V3[] = [p];
  const walked = [0];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    // bend toward down and back, more toward the tip
    const pull = add(scl([0, -1, 0], droop * 2.4 * ds / def.len), scl([-1, 0, 0], trail * 1.6 * ds / def.len));
    d = norm(add(d, scl(pull, 0.5 + 1.5 * t)));
    if (def.wave) {
      // (it wanders: slow uneven bends, never the same on the two sides)
      const w = def.wave * 1.1 * t;
      const k = s * 90 + (sd > 0 ? 0 : 2.1);
      d = norm(add(d, [w * 0.1 * Math.sin(9 * t + k), w * 0.12 * Math.sin(7.3 * t + 1.7 * k + 1), w * 0.12 * Math.sin(8.1 * t + 2.3 * k + 2)]));
    }
    p = add(p, scl(d, ds));
    pts.push(p);
    walked.push(walked[i - 1] + ds);
  }
  return { def, side, pts, walked };
}

/** A whisker as a tapering tube with a rounded tip. Its picture runs round it (u) and from root to tip (v). */
export function barbelGeo(bp: BarbelPath, det: DetailSpec, sh: Sheet, rect: Rect): THREE.BufferGeometry {
  const { pts, def } = bp;
  const K = pts.length - 1;
  const path = (t: number): V3 => {
    const x = clamp(t, 0, 1) * K;
    const i = Math.min(K - 1, Math.floor(x));
    const f = x - i;
    return [mix(pts[i][0], pts[i + 1][0], f), mix(pts[i][1], pts[i + 1][1], f), mix(pts[i][2], pts[i + 1][2], f)];
  };
  const hero = det.carve;
  const ts = steps(det.whisker[0]);
  const [tipR, thin] = def.taper ?? [0.18, 0.8];
  // a reference never parallel to the strand
  const d0 = norm(sub(pts[K], pts[0]));
  const ref: V3 = Math.abs(d0[2]) < 0.8 ? [0, 0, 1] : [0, 1, 0];
  return tube({
    path,
    radius: (t) => def.r * mix(1, tipR, Math.pow(t, thin)),
    nu: det.whisker[1],
    ts,
    caps: [0, hero ? 3 : 1],
    capLen: 1,
    ref,
    uv: (t, a) => sheetUv(sh, rect, a / TAU, t),
  });
}

/** Every whisker of the head: the paths (pairs give two), in order. */
export function barbelPaths(b: Body, rig: MouthRig | null): BarbelPath[] {
  const out: BarbelPath[] = [];
  for (const def of b.f.head.barbels ?? []) {
    if (def.centre) out.push(barbelPath(b, def, 0, rig));
    else out.push(barbelPath(b, def, 1, rig), barbelPath(b, def, -1, rig));
  }
  return out;
}

/** Sets the `fishSway` attribute of a whisker: how far along it each point is (body lengths) times its sway. */
export function swayAttr(g: THREE.BufferGeometry, bp: BarbelPath | null): void {
  const pos = g.getAttribute('position');
  const a = new Float32Array(pos.count);
  if (bp) {
    const root = bp.pts[0];
    const k = bp.def.sway ?? 1;
    const d0 = norm(sub(bp.pts[bp.pts.length - 1], root));
    for (let i = 0; i < pos.count; i++) {
      // distance from the root, measured roughly along the strand
      const p: V3 = [pos.getX(i), pos.getY(i), pos.getZ(i)];
      const along = Math.max(0, dot(sub(p, root), d0));
      const straight = len(sub(p, root));
      a[i] = k * Math.max(along, 0.6 * straight);
    }
  }
  g.setAttribute('fishSway', new THREE.BufferAttribute(a, 1));
}

/** The whisker shapes painted on the sheet (one picture per whisker definition). */
export function barbelSizes(b: Body): { w: number; h: number }[] {
  return (b.f.head.barbels ?? []).map((d) => ({ w: Math.max(d.r * TAU, d.len * 0.08), h: d.len }));
}

export type { Fang, ToothRow };
