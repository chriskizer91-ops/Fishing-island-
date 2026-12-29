/**
 * The solid fish: turns a `Form` into the body surface, the fins and the eyes,
 * at either level of detail. Species files do not use this directly; the kit
 * does.
 *
 * The body is a skin stretched over cross-sections. Each section is a rounded
 * box (a "superellipse") between the back and belly outlines, as wide as the
 * width outline says. A point on the skin is (s, q): s along the fish, q the
 * share of the way round one side from the belly's midline (0) to the back's
 * midline (1), measured along the skin, so texture and scales never stretch.
 * Everything here is in body lengths (snout tip to tail tip = 1), with the
 * head toward +x; the kit scales it to metres at the end.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TAU, add, clamp, cross, dot, fract, grid, lut, mix, norm, outline, scl, smooth, spline, steps, sub, type V3 } from '../../fish/paintkit';
import type { FinPainter, Form, MedianFin, PairedFin, TailFin } from './form';

export type Detail = 'hero' | 'swim';

export interface DetailSpec {
  name: Detail;
  /** Texture size. */
  tex: [number, number];
  /** Body segments round, and the spacing of its rings along the trunk and along the head (body lengths). */
  around: number;
  step: number;
  headStep: number;
  /** Fin columns per body length of fin, with a least and a most; and the rows from base (0) to edge (1) on each face. */
  finCols: [number, number, number];
  finRows: number[];
  /** Eye: segments round, rings. */
  eye: [number, number];
  /** Cut the mouth line into the mesh (close views only). */
  carve: boolean;
  /** Width of the gill cover's raised rim: the step is as sharp as the mesh can show. */
  rim: number;
  /** Whiskers: rings along, segments round. */
  whisker: [number, number];
}

/** The level of detail for one fish: its own `hero` numbers over the usual ones. */
export function detailFor(f: Form, detail: Detail): DetailSpec {
  return detail === 'hero' && f.hero ? { ...DETAILS.hero, ...f.hero } : DETAILS[detail];
}

export const DETAILS: Record<Detail, DetailSpec> = {
  hero: {
    name: 'hero',
    tex: [2048, 1024],
    around: 56,
    step: 0.0125,
    headStep: 0.0055,
    finCols: [150, 10, 48],
    finRows: [-0.12, 0.1, 0.3, 0.55, 0.8, 0.94, 1],
    eye: [20, 5],
    carve: true,
    rim: 0.004,
    whisker: [14, 7],
  },
  swim: {
    name: 'swim',
    tex: [512, 256],
    around: 16,
    step: 0.038,
    headStep: 0.022,
    finCols: [70, 5, 22],
    finRows: [-0.1, 0.45, 1],
    eye: [8, 2],
    carve: false,
    rim: 0.012,
    whisker: [4, 3],
  },
};

/** Length of the body's taper past `tailBase`, inside the root of the tail fin. */
export const CAP = 0.03;

const NS = 384;
const NQ = 128;

export class Body {
  readonly f: Form;
  readonly tailBase: number;
  readonly sEnd: number;
  /** Middle height, half height and half width of the section at s. */
  readonly cen: (s: number) => number;
  readonly hh: (s: number) => number;
  readonly ww: (s: number) => number;
  /** Section lookups filled by `sec`. */
  yn = 0;
  zn = 0;
  private readonly YN = new Float32Array((NS + 1) * (NQ + 1));
  private readonly ZN = new Float32Array((NS + 1) * (NQ + 1));
  private readonly PER = new Float32Array(NS + 1);
  /** Furthest-back s of the head's rear edge. */
  readonly sRef: number;
  private readonly edgeUp: (up: number) => number;
  readonly edgeQ: (q: number) => number;
  private readonly edgeBend: (q: number) => number;
  readonly flapQ: (q: number) => number;
  private readonly bendFront: number;
  private readonly bendBack: number;
  /** The mouth line in the side view, as points (s, y). */
  private readonly mouthS: number[] = [];
  private readonly mouthY: number[] = [];
  readonly mouthEnd: number;
  /** Texture position along the body: s in [0, sEnd] to [0, 1] (the head gets more texture per length), and back. */
  readonly U: (s: number) => number;
  readonly Uinv: (u: number) => number;
  readonly dU: (s: number) => number;

  constructor(f: Form) {
    this.f = f;
    this.tailBase = f.tailBase;
    this.sEnd = f.tailBase + CAP;
    const tip = (s: number): number => {
      const t = Math.min(1, s / f.snout.len);
      return Math.pow(Math.max(0, 1 - (1 - t) * (1 - t)), f.snout.round);
    };
    const T = spline(f.back);
    const B = spline(f.belly);
    const Wd = spline(f.width);
    this.cen = lut((s) => (T(s) + B(s)) / 2, 2048);
    this.hh = lut((s) => Math.max(1e-7, ((T(s) - B(s)) / 2) * tip(s)), 2048);
    this.ww = lut((s) => Math.max(1e-7, Wd(s) * tip(s)), 2048);
    const nUp = f.boxTop ? spline(f.boxTop) : () => 2;
    const nLo = f.boxBelly ? spline(f.boxBelly) : () => 2;

    // Sections: walk each half outline, measure it, and store points at even shares of its length.
    const M = 768;
    const py = new Float64Array(M + 1);
    const pz = new Float64Array(M + 1);
    const acc = new Float64Array(M + 1);
    for (let i = 0; i <= NS; i++) {
      const s = Math.max(1e-4, (i / NS) * this.tailBase);
      const h = this.hh(s);
      const w = this.ww(s);
      const eU = 2 / clamp(nUp(s), 1.2, 5);
      const eL = 2 / clamp(nLo(s), 1.2, 5);
      for (let k = 0; k <= M; k++) {
        const th = -Math.PI / 2 + (Math.PI * k) / M;
        const sn = Math.sin(th);
        const e = sn >= 0 ? eU : eL;
        py[k] = Math.sign(sn) * Math.pow(Math.abs(sn), e);
        pz[k] = k === 0 || k === M ? 0 : Math.pow(Math.cos(th), e);
        acc[k] = k === 0 ? 0 : acc[k - 1] + Math.hypot((py[k] - py[k - 1]) * h, (pz[k] - pz[k - 1]) * w);
      }
      const total = acc[M];
      this.PER[i] = 2 * total;
      let k = 0;
      for (let j = 0; j <= NQ; j++) {
        const d = (j / NQ) * total;
        while (k < M - 1 && acc[k + 1] < d) k++;
        const t = acc[k + 1] > acc[k] ? clamp((d - acc[k]) / (acc[k + 1] - acc[k]), 0, 1) : 0;
        this.YN[i * (NQ + 1) + j] = py[k] + (py[k + 1] - py[k]) * t;
        this.ZN[i * (NQ + 1) + j] = pz[k] + (pz[k + 1] - pz[k]) * t;
      }
    }

    // The head's rear edge.
    const E = spline(f.head.edge);
    this.edgeUp = E;
    let sRef = 0;
    for (let i = 0; i <= 64; i++) sRef = Math.max(sRef, E(-1 + i / 32));
    this.sRef = sRef;
    const g = f.head.gill;
    this.edgeQ = lut((q) => E(this.upAt(sRef, q)), 512);
    this.edgeBend = lut((q) => E(clamp(this.upAt(sRef, q), g.from, g.to)), 512);
    this.flapQ = lut((q) => {
      const up = this.upAt(sRef, q);
      const soft = 0.22;
      return smooth(g.from, g.from + soft, up) * smooth(g.to, g.to - soft, up);
    }, 512);
    let dev = 0;
    for (let i = 0; i <= 64; i++) dev = Math.max(dev, sRef - this.edgeBend(i / 64));
    this.bendBack = Math.max(0.06, 2 * dev);
    this.bendFront = Math.min(this.bendBack, sRef - 0.03);

    // The mouth line.
    const ml = f.head.mouth.line;
    const mUp = spline(ml);
    const m0 = ml[0][0];
    const m1 = ml[ml.length - 1][0];
    for (let i = 0; i <= 28; i++) {
      const s = mix(m0, m1, i / 28);
      this.mouthS.push(s);
      this.mouthY.push(this.cen(s) + this.hh(s) * mUp(s));
    }
    this.mouthEnd = m1;

    // Texture spacing along the body: the head (eye, mouth, bone) gets 40% more texture per length.
    const dens = (s: number): number => 1 + 0.4 * smooth(sRef + 0.07, sRef - 0.01, s) + (f.wet ? 16 * Math.exp(-s / 0.0028) : 0); // (a blunt snout faces forward: far more texture there)
    const K = 512;
    const cum = new Float64Array(K + 1);
    for (let i = 1; i <= K; i++) cum[i] = cum[i - 1] + dens(((i - 0.5) / K) * this.sEnd);
    const tot = cum[K];
    this.U = (s: number): number => {
      const x = clamp(s / this.sEnd, 0, 1) * K;
      const i = Math.min(K - 1, Math.floor(x));
      return (cum[i] + (cum[i + 1] - cum[i]) * (x - i)) / tot;
    };
    this.dU = (s: number): number => (dens(s) * K) / (tot * this.sEnd);
    this.Uinv = lut((u) => {
      let lo = 0;
      let hi = this.sEnd;
      for (let it = 0; it < 30; it++) {
        const mid = (lo + hi) / 2;
        if (this.U(mid) < u) lo = mid;
        else hi = mid;
      }
      return (lo + hi) / 2;
    }, 2048);
  }

  /** Looks up the section at (s, q): sets `yn` (-1 belly line .. 1 back line) and `zn` (0 on the midline .. 1 at the widest). */
  sec(s: number, q: number): void {
    const fs = clamp(s / this.tailBase, 0, 1) * NS;
    const i = Math.min(NS - 1, Math.floor(fs));
    const ts = fs - i;
    const fq = clamp(q, 0, 1) * NQ;
    const j = Math.min(NQ - 1, Math.floor(fq));
    const tq = fq - j;
    const a = i * (NQ + 1) + j;
    const b = a + NQ + 1;
    const Y = this.YN;
    const Z = this.ZN;
    this.yn = (Y[a] + (Y[a + 1] - Y[a]) * tq) * (1 - ts) + (Y[b] + (Y[b + 1] - Y[b]) * tq) * ts;
    this.zn = (Z[a] + (Z[a + 1] - Z[a]) * tq) * (1 - ts) + (Z[b] + (Z[b + 1] - Z[b]) * tq) * ts;
  }

  /** Copies the section at s into arrays of NQ + 1 values (for painting a whole column fast). */
  column(s: number, yn: Float32Array, zn: Float32Array): void {
    const fs = clamp(s / this.tailBase, 0, 1) * NS;
    const i = Math.min(NS - 1, Math.floor(fs));
    const ts = fs - i;
    const a = i * (NQ + 1);
    const b = a + NQ + 1;
    for (let j = 0; j <= NQ; j++) {
      yn[j] = this.YN[a + j] * (1 - ts) + this.YN[b + j] * ts;
      zn[j] = this.ZN[a + j] * (1 - ts) + this.ZN[b + j] * ts;
    }
  }
  static readonly NQ = NQ;

  /** Distance right round the body at s. */
  perim(s: number): number {
    const fs = clamp(s / this.tailBase, 0, 1) * NS;
    const i = Math.min(NS - 1, Math.floor(fs));
    return this.PER[i] + (this.PER[i + 1] - this.PER[i]) * (fs - i);
  }

  upAt(s: number, q: number): number {
    this.sec(s, q);
    return this.yn;
  }

  /** The q of a spot given as (s, up). */
  qAt(s: number, up: number): number {
    let lo = 0;
    let hi = 1;
    for (let it = 0; it < 22; it++) {
      const mid = (lo + hi) / 2;
      if (this.upAt(s, mid) < up) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  }

  /** How much the taper past the tail base has closed the section at s (1 = not at all). */
  private close(s: number): number {
    return s > this.tailBase ? Math.cos((Math.PI / 2) * Math.min(1, (s - this.tailBase) / CAP)) ** 0.7 : 1;
  }

  /** A point on the smooth body. side = +1 the fish's right (+z), -1 its left. */
  pos(s: number, q: number, side: number): V3 {
    const sb = Math.min(s, this.tailBase);
    const k = this.close(s);
    this.sec(sb, q);
    const out: V3 = [0.5 - s, this.cen(sb) + this.hh(sb) * this.yn * k, side * this.ww(sb) * this.zn * k];
    if (this.f.sculpt && s < this.tailBase) {
      const d = this.f.sculpt(s, this.yn);
      if (d !== 0) {
        const ny = this.yn * this.ww(sb);
        const nz = this.zn * this.hh(sb);
        const l = Math.hypot(ny, nz) || 1;
        // (on the rounded front of the snout the skin faces forward: push that way, or the lips would pinch to a beak)
        const t = Math.max(0, 1 - s / this.f.snout.len);
        const nx = t * t;
        const lat = Math.sqrt(1 - nx * nx);
        out[0] += d * nx;
        out[1] += (d * ny * lat) / l;
        out[2] += (side * d * nz * lat) / l;
      }
    }
    return out;
  }

  /** Outward normal of the smooth body. */
  normal(s: number, q: number, side: number): V3 {
    const e = 2e-3;
    const s0 = clamp(s, e, this.sEnd - e);
    const q0 = clamp(q, 0.01, 0.99);
    const dq = sub(this.pos(s0, q0 + 0.01, side), this.pos(s0, q0 - 0.01, side));
    const ds = sub(this.pos(s0 + e, q0, side), this.pos(s0 - e, q0, side));
    const n = norm(cross(dq, ds));
    this.sec(Math.min(s0, this.tailBase), q0);
    const out: V3 = [0, this.yn, side * this.zn];
    return dot(n, out) < 0 ? scl(n, -1) : n;
  }

  /** Signed distance from (s, y) in the side view to the mouth line: positive above it (the upper jaw). */
  mouthDist(s: number, y: number): number {
    const S = this.mouthS;
    const Y = this.mouthY;
    let best = 1e9;
    let sign = 1;
    for (let i = 0; i < S.length - 1; i++) {
      const ax = S[i];
      const ay = Y[i];
      const bx = S[i + 1] - ax;
      const by = Y[i + 1] - ay;
      const px = s - ax;
      const py = y - ay;
      const t = clamp((px * bx + py * by) / (bx * bx + by * by), 0, 1);
      const d = Math.hypot(px - bx * t, py - by * t);
      if (d < best) {
        best = d;
        sign = bx * py - by * px >= 0 ? 1 : -1;
      }
    }
    return best * sign;
  }

  /** How far the skin stands out from the smooth body at (s, q): the gill cover's raised rim, the cut of the mouth. */
  private relief(s: number, q: number, y: number, det: DetailSpec): number {
    let d = 0;
    const fl = this.flapQ(q);
    if (fl > 0) {
      const ds = s - this.edgeQ(q);
      const L = this.f.head.gill.lift * fl;
      const rim = det.rim;
      if (ds < -rim) d += L * smooth(-0.085, -rim, ds);
      else if (ds < 0) d += L * mix(1, -0.18, (ds + rim) / rim);
      else if (ds < 0.016) d -= 0.18 * L * smooth(0.016, 0, ds);
    }
    const m = this.f.head.mouth;
    if (det.carve && s < this.mouthEnd + 0.03) {
      const md = this.mouthDist(s, y);
      const ad = Math.abs(md);
      const w = m.lip * 1.1;
      d -= m.cut * Math.exp(-((ad / w) ** 2));
      d += m.cut * 0.3 * Math.exp(-(((ad - m.lip * 2.2) / (m.lip * 1.2)) ** 2));
    }
    return d;
  }

  /** Where ring `v` of the mesh sits at q: the rings near the gill cover bend to follow its rear edge, so the rim is a clean line. */
  ring(v: number, q: number): number {
    const r = this.sRef;
    if (v <= r - 0.02 - this.bendFront || v >= r + 0.02 + this.bendBack) return v;
    const bump = v < r ? smooth(r - 0.02 - this.bendFront, r - 0.02, v) : smooth(r + 0.02 + this.bendBack, r + 0.02, v);
    return v + (this.edgeBend(q) - r) * bump;
  }

  /** A point on the finished skin. `a` runs right round the body: 0 = belly midline, 0.25 = right side, 0.5 = back, 0.75 = left side. */
  skin(s: number, a: number, det: DetailSpec): V3 {
    const aa = fract(a);
    const side = aa <= 0.5 ? 1 : -1;
    const q = aa <= 0.5 ? aa * 2 : 2 - aa * 2;
    const p = this.pos(s, q, side);
    if (s >= this.tailBase) return p;
    const d = this.relief(s, q, p[1], det);
    if (d === 0) return p;
    // push out along the section's own outward direction
    const ny = this.yn * this.ww(s);
    const nz = this.zn * this.hh(s);
    const l = Math.hypot(ny, nz) || 1;
    p[1] += (d * ny) / l;
    p[2] += (side * d * nz) / l;
    return p;
  }

  /** The mesh's rings: close together on the snout and head, and placed exactly on the gill cover's rim. */
  rings(det: DetailSpec): number[] {
    const out: number[] = [0];
    let s = 0;
    let st = Math.min(this.f.wet && det.carve ? 0.00022 : 0.0012, det.headStep * 0.25);
    const want = (x: number): number => (x < this.mouthEnd + 0.02 ? det.headStep * (det.carve ? 0.6 : 1) : x < this.sRef + 0.02 ? det.headStep : det.step);
    while (s + st < this.tailBase - 0.25 * det.step) {
      s += st;
      out.push(s);
      st = Math.min(st * 1.6, want(s));
    }
    out.push(this.tailBase);
    // the gill cover's rim
    const r = this.sRef;
    const rimRows = det.carve ? [r - det.rim * 3.5, r - det.rim, r, r + det.rim * 1.5, r + det.rim * 4] : [r - det.rim, r];
    const keep = out.filter((x) => x < rimRows[0] - det.rim * 0.8 || x > rimRows[rimRows.length - 1] + det.rim * 0.8);
    const all = [...keep, ...rimRows].sort((x, y) => x - y);
    // the taper inside the tail fin's root
    const capN = det.carve ? 4 : 2;
    for (let i = 1; i <= capN; i++) all.push(this.tailBase + (CAP * i) / capN);
    return all;
  }
}

// ---------------------------------------------------------------------------
// The texture sheet: the body on the left, the fins and the eye down the right
// ---------------------------------------------------------------------------

export interface Rect {
  /** The part of the sheet (in dots) this piece is painted on; `rot` = its first direction runs up the sheet instead of across. */
  x: number;
  y: number;
  w: number;
  h: number;
  rot: boolean;
}

export interface Sheet {
  W: number;
  H: number;
  /** The body is painted on columns 0 .. bodyW - 1 (every row). */
  bodyW: number;
  rects: Rect[];
  /** Spare dots round each piece, painted with the piece's edge colour. */
  pad: number;
}

/** Share of the sheet's width the body gets. */
const BODY_SHARE = 0.8;

/** Lays the pieces (given by their real size, body lengths) out on the strip beside the body, as large as they fit. */
export function layoutSheet(W: number, H: number, items: { w: number; h: number }[], bodyLen: number): Sheet {
  const bodyW = Math.round(W * BODY_SHARE);
  const pad = W >= 1024 ? 3 : 1;
  const stripW = W - bodyW;
  const place = (dens: number): Rect[] | null => {
    const rs = items.map((it, i) => {
      let w = Math.max(4, Math.round(it.w * dens));
      let h = Math.max(4, Math.round(it.h * dens));
      let rot = false;
      if (w + 2 * pad > stripW || (h > w && h + 2 * pad <= stripW && it.w < it.h)) {
        [w, h] = [h, w];
        rot = true;
      }
      return { i, w, h, rot };
    });
    if (rs.some((r) => r.w + 2 * pad > stripW)) return null;
    const order = [...rs].sort((a, b) => b.h - a.h);
    const out: Rect[] = new Array(items.length);
    let x = 0;
    let y = 0;
    let shelf = 0;
    for (const r of order) {
      const fw = r.w + 2 * pad;
      const fh = r.h + 2 * pad;
      if (x + fw > stripW) {
        x = 0;
        y += shelf;
        shelf = 0;
      }
      if (y + fh > H) return null;
      out[r.i] = { x: bodyW + x + pad, y: y + pad, w: r.w, h: r.h, rot: r.rot };
      x += fw;
      shelf = Math.max(shelf, fh);
    }
    return out;
  };
  // never more than twice as fine as the body's own texture
  let hi = (2 * bodyW) / bodyLen;
  let lo = hi / 64;
  let best = place(lo);
  if (!best) throw new Error('fish: the fins do not fit on the texture sheet');
  const top = place(hi);
  if (top) best = top;
  else {
    for (let it = 0; it < 18; it++) {
      const mid = (lo + hi) / 2;
      const r = place(mid);
      if (r) {
        best = r;
        lo = mid;
      } else hi = mid;
    }
  }
  return { W, H, bodyW, rects: best, pad };
}

/** Sheet position (0..1) of a piece's own (a, b) in [0, 1]. */
export function sheetUv(sh: Sheet, r: Rect, a: number, b: number): [number, number] {
  return r.rot ? [(r.x + b * r.w) / sh.W, (r.y + a * r.h) / sh.H] : [(r.x + a * r.w) / sh.W, (r.y + b * r.h) / sh.H];
}

// ---------------------------------------------------------------------------
// Meshes
// ---------------------------------------------------------------------------

export function bodyGeo(b: Body, det: DetailSpec, sh: Sheet): THREE.BufferGeometry {
  const rows = b.rings(det);
  const ub = sh.bodyW / sh.W;
  const at = (u: number, v: number): number => {
    const aa = fract(u);
    const q = aa <= 0.5 ? aa * 2 : 2 - aa * 2;
    return b.ring(v * b.sEnd, q);
  };
  return grid({
    us: steps(det.around),
    vs: rows.map((v) => v / b.sEnd),
    wrapU: true,
    pos: (u, v) => b.skin(at(u, v), u, det),
    uv: (u, v) => [b.U(at(u, v)) * ub, u],
  });
}

/** An eye: a small glossy cap set into the side of the head. */
export function eyeGeo(b: Body, side: 1 | -1, det: DetailSpec, sh: Sheet, rect: Rect): THREE.BufferGeometry {
  const e = b.f.head.eye;
  const q = b.qAt(e.at[0], e.at[1]);
  const C = b.pos(e.at[0], q, side);
  const N = b.normal(e.at[0], q, side);
  const fwd = norm(sub([1, 0, 0], scl(N, N[0])));
  const up = scl(norm(cross(N, fwd)), side);
  const R = e.r;
  const pos = (u: number, v: number): V3 => {
    const a = TAU * u;
    const off = add(scl(fwd, Math.cos(a) * R * v), scl(up, Math.sin(a) * R * v));
    return add(add(C, off), scl(N, R * (0.3 * (1 - v * v) - 0.22 * v * v)));
  };
  const test = cross(sub(pos(0.26, 0.5), pos(0.24, 0.5)), sub(pos(0.25, 0.52), pos(0.25, 0.48)));
  const vs = det.eye[1] <= 2 ? [0, 0.6, 1] : [0, 0.3, 0.55, 0.78, 0.92, 1];
  return grid({
    us: steps(det.eye[0]),
    vs,
    wrapU: true,
    flip: dot(test, N) < 0,
    pos,
    // the eye's picture: forward is to the right of its square, up is up
    uv: (u, v) => sheetUv(sh, rect, 0.5 + 0.5 * v * Math.cos(TAU * u), 0.5 + 0.5 * v * Math.sin(TAU * u)),
  });
}

/** A fin as a surface: rays run from `base(u)` to `tip(u)`; it is a wedge, `thick(u)` at the base and thin at the edge. */
export interface FinSurf {
  name: string;
  rays: number;
  paint: FinPainter;
  base: (u: number) => V3;
  tip: (u: number) => V3;
  /** The direction of its thickness. */
  nrm: V3;
  thick: (u: number) => number;
  /** Real length of its base line and of its longest ray (body lengths). */
  span: number;
  len: number;
  /** Sharp spines (opt-in): the height factor of the edge at u (the spikes and the dips between), applied on the close-up build only. */
  notch?: (u: number) => number;
  /** The average of `notch`, applied instead on the light build (too coarse to show the spines). */
  notchMean?: number;
  /** The fin's own column positions on the close-up build (a column on every spine tip). */
  heroCols?: number[];
  /** See-through: [opacity at the base, at the edge], when the fin asks for it. */
  opacity?: [number, number];
  /** The whole surface at (u, v), when the fin writes itself out. */
  at?: (u: number, v: number) => V3;
}

/** A fin that writes itself out: `at` gives any point of it. */
function drawn(name: string, f: { rays: number; paint: FinPainter; thick: number; opacity?: number | [number, number] }, at: (u: number, v: number) => V3, nrm: V3): FinSurf {
  const fs = measure(name, f.rays, f.paint, (u) => at(u, 0), (u) => at(u, 1), nrm, (u) => f.thick * Math.pow(Math.max(0, Math.sin(Math.PI * clamp(0.03 + 0.94 * u, 0, 1))), 0.4));
  fs.at = at;
  return withOpacity(fs, f.opacity);
}

function measure(name: string, rays: number, paint: FinPainter, base: (u: number) => V3, tip: (u: number) => V3, nrm: V3, thick: (u: number) => number): FinSurf {
  let span = 0;
  let len = 0;
  const N = 48;
  let prev = mix3(base(0), tip(0), 0.6);
  for (let i = 1; i <= N; i++) {
    const u = i / N;
    const p = mix3(base(u), tip(u), 0.6);
    span += Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]);
    prev = p;
    const r = sub(tip(u), base(u));
    len = Math.max(len, Math.hypot(r[0], r[1], r[2]));
  }
  return { name, rays, paint, base, tip, nrm, thick, span, len };
}
const mix3 = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** Tapers a thickness to nothing at both ends of a fin's base. */
const ends = (u: number): number => Math.pow(Math.max(0, Math.sin(Math.PI * clamp(u, 0, 1))), 0.45);

export function medianFinSurf(b: Body, f: MedianFin): FinSurf {
  const sgn = f.on === 'back' ? 1 : -1;
  const E = outline(f.edge);
  const ridge = (s: number): number => {
    const sc = Math.min(s, b.tailBase);
    return b.cen(sc) + sgn * b.hh(sc);
  };
  const sink = (s: number): number => Math.min(f.thick * 0.3, b.hh(Math.min(s, b.tailBase)) * 0.3);
  if (f.shape) {
    const shape = f.shape;
    return drawn(f.name, f, (u, v) => {
      const [s, h, side] = shape(u, v);
      return [0.5 - s, ridge(s) + sgn * (h - sink(s) * (1 - v)), side];
    }, [0, 0, 1]);
  }
  // Rays lean back side by side: each starts `rake` of its height in front of its tip. Past either end of the base they fan out from the end.
  const lean = 2 * f.rake;
  const rootS = lut((u) => {
    const [s, h] = E.at(u);
    return clamp(s - lean * h, f.from, f.to);
  }, 256);
  const base = (u: number): V3 => {
    const s = rootS(u);
    return [0.5 - s, ridge(s) - sgn * sink(s), 0];
  };
  const sharp = f.spines?.sharp !== undefined ? f.spines : null;
  const tip = (u: number): V3 => {
    const [s, h0] = E.at(u);
    let h = h0;
    if (f.spines && !sharp && u < f.spines.until) {
      const ph = (u / f.spines.until) * f.spines.n;
      h *= 1 - f.spines.depth * (0.5 - 0.5 * Math.cos(TAU * ph)) * smooth(0, 0.08, u);
    }
    return [0.5 - s, ridge(s) + sgn * h, 0];
  };
  const thick0 = (u: number): number => Math.min(f.thick, b.ww(Math.min(rootS(u), b.tailBase)) * 0.8) * ends(u);
  if (!sharp) return withOpacity(measure(f.name, f.rays, f.paint, base, tip, [0, 0, 1], thick0), f.opacity);
  return withOpacity(sharpSpines(measure(f.name, f.rays, f.paint, base, tip, [0, 0, 1], thick0), sharp as Required<NonNullable<MedianFin['spines']>>), f.opacity);
}

/** The opacity a fin asks for, as [base, edge]. */
function withOpacity(fs: FinSurf, o: number | [number, number] | undefined): FinSurf {
  if (o !== undefined) fs.opacity = typeof o === 'number' ? [o, o] : [o[0], o[1]];
  return fs;
}

/**
 * Spines as thin spikes: the edge rises to a point at each spine and dips in a curve between
 * them, and the membrane is thinner than the spines. The close-up build gets a column on every
 * spine tip and several on the curve between.
 */
function sharpSpines(fs: FinSurf, sp: { until: number; n: number; depth: number; sharp: number }): FinSurf {
  const until = clamp(sp.until, 0.01, 1);
  const n = Math.max(1, Math.round(sp.n));
  const p = 1.5 + 9 * clamp(sp.sharp, 0, 1);
  /** 0 on a spine tip .. 1 halfway between two spines. */
  const gapAt = (u: number): number => {
    const ph = (u / until) * n;
    return 2 * Math.abs(ph - Math.round(ph));
  };
  // (the first spine stands at the front of the base, where the edge is still low; the dips fade out over the last half spine)
  const fade = (u: number): number => smooth(until + (0.5 * until) / n, until - (0.5 * until) / n, u) * smooth(0, (0.6 * until) / n, u);
  const dip = (u: number): number => 1 - Math.pow(1 - gapAt(u), p);
  fs.notch = (u: number): number => 1 - sp.depth * dip(u) * fade(u);
  let mean = 0;
  for (let i = 0; i < 400; i++) mean += 1 - sp.depth * dip((i + 0.5) / 400);
  fs.notchMean = mix(1, mean / 400, until);
  const thick = fs.thick;
  fs.thick = (u: number): number => thick(u) * (u < until ? mix(1, mix(0.4, 1, Math.exp(-((gapAt(u) / 0.12) ** 2))), fade(u)) : 1);
  // columns: on each tip, and closer together near it
  // (a fin with many spines, like a sail, gets fewer columns per spine)
  const offs = n <= 20 ? [0, 0.05, 0.13, 0.26, 0.42, 0.58, 0.74, 0.87, 0.95] : n <= 40 ? [0, 0.08, 0.25, 0.5, 0.75, 0.92] : [0, 0.12, 0.5, 0.88];
  const cols: number[] = [];
  for (let k = 0; k < n; k++) for (const o of offs) cols.push(((k + o) / n) * until);
  const rest = Math.max(2, Math.round((1 - until) * fs.span * 150));
  for (let i = 0; i <= rest; i++) cols.push(until + ((1 - until) * i) / rest);
  fs.heroCols = cols.filter((u, i) => i === 0 || u > cols[i - 1] + 1e-6);
  return fs;
}

export function tailFinSurf(b: Body, f: TailFin): FinSurf {
  const yc = b.cen(b.tailBase);
  if (f.shape) {
    const shape = f.shape;
    return drawn('tail', f, (u, v) => {
      const [s, y, side] = shape(u, v);
      return [0.5 - s, yc + y, side];
    }, [0, 0, 1]);
  }
  const E = outline(f.edge);
  const y0 = f.edge[0][1];
  const y1 = f.edge[f.edge.length - 1][1];
  const bulge = (b.tailBase - f.root) * 0.9;
  const base = (u: number): V3 => {
    const t = 2 * clamp(u, 0, 1) - 1;
    return [0.5 - (f.root + bulge * (1 - t * t)), yc + mix(y0, y1, u), 0];
  };
  const tip = (u: number): V3 => {
    const [s, y] = E.at(u);
    return [0.5 - s, yc + y, 0];
  };
  const thick = (u: number): number => {
    const t = 2 * clamp(u, 0, 1) - 1;
    return f.thick * Math.sqrt(Math.max(0, 1 - 0.85 * t * t));
  };
  return withOpacity(measure('tail', f.rays, f.paint, base, tip, [0, 0, 1], thick), f.opacity);
}

export function pairedFinSurf(b: Body, f: PairedFin, side: 1 | -1): FinSurf {
  const [[s0, up0], [s1, up1]] = f.base;
  const q0 = b.qAt(s0, up0);
  const q1 = b.qAt(s1, up1);
  const onBody = (u: number): V3 => b.pos(mix(s0, s1, u), mix(q0, q1, u), side);
  const dir = norm([-f.dir[0], f.dir[1], f.dir[2] * side]);
  const B0 = onBody(0);
  const B1 = onBody(1);
  const span = sub(B1, B0);
  const across = norm(sub(span, scl(dir, dot(span, dir))));
  const C = onBody(0.5);
  const N = b.normal(mix(s0, s1, 0.5), mix(q0, q1, 0.5), side);
  if (f.shape) {
    // (its base stays on the body's skin; what grows from it lies in the fin's own flat, or lifts off it)
    const shape = f.shape;
    const nrm0 = norm(cross(dir, across));
    const nrm: V3 = dot(nrm0, [0, 1, 0]) < 0 ? scl(nrm0, -1) : nrm0;
    return drawn(f.name, f, (u, v) => {
      const [al, ac, li] = shape(u, v);
      const free = add(add(add(C, scl(dir, al)), scl(across, ac)), scl(nrm, li));
      const root = add(onBody(clamp(u, 0, 1)), scl(N, -0.002));
      return mix3(root, free, smooth(0, 0.3, v));
    }, nrm0);
  }
  const E = outline(f.edge);
  // the base sits a little inside the skin so no gap shows
  const base = (u: number): V3 => add(onBody(clamp(u, 0, 1)), scl(N, -0.0015));
  const tip = (u: number): V3 => {
    const [al, ac] = E.at(u);
    return add(add(C, scl(dir, al)), scl(across, ac));
  };
  const thick = (u: number): number => f.thick * ends(u);
  return withOpacity(measure(f.name, f.rays, f.paint, base, tip, norm(cross(dir, across)), thick), f.opacity);
}

/** A point on a fin's face: v = 0 at the base .. 1 at the edge (below 0 is the root, inside the body); face = +1 or -1. */
function finPos(f: FinSurf, u: number, v: number, face: number, k = 1): V3 {
  if (f.at) {
    // (the root, below v = 0, carries straight on into the body)
    let p = f.at(u, Math.max(0, v));
    if (v < 0) {
      const p1 = f.at(u, 0.06);
      p = add(p, scl(sub(p1, p), v / 0.06));
    }
    const th = f.thick(u) * (0.035 + 0.965 * Math.pow(1 - clamp(v, 0, 1), 1.5));
    return add(p, scl(f.nrm, face * th));
  }
  const B = f.base(u);
  const T0 = f.tip(u);
  const T: V3 = k === 1 ? T0 : [B[0] + (T0[0] - B[0]) * k, B[1] + (T0[1] - B[1]) * k, B[2] + (T0[2] - B[2]) * k];
  const th = f.thick(u) * (0.03 + 0.97 * Math.pow(1 - clamp(v, 0, 1), 1.6));
  return [B[0] + (T[0] - B[0]) * v + f.nrm[0] * face * th, B[1] + (T[1] - B[1]) * v + f.nrm[1] * face * th, B[2] + (T[2] - B[2]) * v + f.nrm[2] * face * th];
}

export function finGeo(f: FinSurf, det: DetailSpec, sh: Sheet, rect: Rect): THREE.BufferGeometry {
  const vl = det.finRows;
  if (f.at) {
    // (written-out fins: each face on its own, so the thin free edge keeps the light of the face and has no dark rim)
    const nc = clamp(Math.round(f.span * det.finCols[0]), det.finCols[1], det.finCols[2]);
    const v0 = vl[0];
    const faces = ([1, -1] as const).map((face) => {
      const at = (u: number, w: number): V3 => finPos(f, u, mix(v0, 1, clamp(w, 0, 1)), face);
      const t = cross(sub(at(0.52, 0.5), at(0.48, 0.5)), sub(at(0.5, 0.52), at(0.5, 0.48)));
      return grid({ us: steps(nc), vs: vl.map((v) => (v - v0) / (1 - v0)), flip: dot(t, f.nrm) * face < 0, pos: at, uv: (u, w) => sheetUv(sh, rect, u, clamp(mix(v0, 1, w), 0, 1)) });
    });
    const both = mergeGeometries(faces);
    if (!both) throw new Error('fish: could not merge a fin');
    for (const g of faces) g.dispose();
    return both;
  }
  const n = vl.length;
  const rows = 2 * n - 1;
  // up one face from the root to the edge, then down the other
  const seq: number[] = [];
  for (let k = 0; k < rows; k++) seq.push(k < n ? vl[k] : vl[2 * n - 2 - k]);
  const at = (w: number): [number, number] => {
    const x = clamp(w, 0, 1) * (rows - 1);
    const i = Math.min(rows - 2, Math.floor(x));
    return [seq[i] + (seq[i + 1] - seq[i]) * (x - i), x <= n - 1 ? 1 : -1];
  };
  const cols = clamp(Math.round(f.span * det.finCols[0]), det.finCols[1], det.finCols[2]);
  // sharp spines: the spikes on the close-up build, the average height on the light one
  const fine = f.notch && det.carve;
  const notch = f.notch ? (fine ? f.notch : () => f.notchMean ?? 1) : null;
  const pos = (u: number, w: number): V3 => {
    const [v, face] = at(w);
    return notch ? finPos(f, u, v, face, notch(u)) : finPos(f, u, v, face);
  };
  const wq = (0.5 * (n - 1)) / (rows - 1);
  const test = cross(sub(pos(0.52, wq), pos(0.48, wq)), sub(pos(0.5, wq + 0.02), pos(0.5, wq - 0.02)));
  return grid({
    us: fine && f.heroCols ? f.heroCols : steps(cols),
    vs: steps(rows - 1),
    flip: dot(test, f.nrm) < 0,
    pos,
    uv: (u, w) => sheetUv(sh, rect, u, clamp(at(w)[0], 0, 1)),
  });
}

/** Builds every fin surface of a form: the median fins, the tail, then each paired fin on the right and on the left. */
export function finSurfs(b: Body): { surfs: FinSurf[]; twin: number[] } {
  const f = b.f.fins;
  const surfs: FinSurf[] = [...f.median.map((m) => medianFinSurf(b, m)), tailFinSurf(b, f.tail)];
  // paired fins: the left one is painted from the same picture as the right one
  const twin: number[] = surfs.map((_, i) => i);
  for (const p of f.paired) {
    const i = surfs.length;
    surfs.push(pairedFinSurf(b, p, 1), pairedFinSurf(b, p, -1));
    twin.push(i, i);
  }
  return { surfs, twin };
}
