/**
 * The painted fish: lays the scales out, calls the species' skin painters for
 * every dot of the texture sheet, adds what every fish has (the mouth line and
 * lips, nostrils, the eye, the shadow under the gill cover, trophy marks), and
 * works out from the painted relief how each dot should catch the light.
 *
 * Two pictures come out, both made here in code:
 *   colour   what colour the skin is;
 *   detail   which way each dot faces (from the relief), how rough it is and
 *            how metallic.
 *
 * Also here, for species files: `finPaint`, the ready-made fin painter.
 */
import { clamp, fract, hash, mix, mixC, mulC, noise, smooth, srgb, type C3 } from '../../fish/paintkit';
import type { BodyPoint, FinPainter, FinPoint, Form, Mark, ScaleSample, ScaleSpec, Skin } from './form';
import { Body, type FinSurf, type Rect, type Sheet } from './shape';
import type { BarbelPath, MouthRig } from './extras';

// ---------------------------------------------------------------------------
// Scales
// ---------------------------------------------------------------------------

const MAXC = 16;

/** Lays overlapping scales over the body in rows that follow it, and tells any point which scale it is on. */
export class ScaleField {
  private readonly n: number;
  private readonly rows: number;
  private readonly from: number;
  private readonly span: number;
  private readonly k: number;
  private readonly pinch: number;
  private readonly ea: number;
  private readonly er: number;
  private readonly relief: number;
  private readonly jitter: number;
  private readonly seed: number;
  private readonly rowQ: number[] = [];
  private readonly ca = new Float64Array(MAXC);
  private readonly cn = new Float64Array(MAXC);
  private readonly cx = new Float64Array(MAXC);
  private readonly cy = new Float64Array(MAXC);
  private readonly ci = new Int32Array(MAXC);
  private readonly cj = new Int32Array(MAXC);

  constructor(
    sp: ScaleSpec,
    private readonly body: Body,
  ) {
    this.n = sp.along;
    this.rows = Math.max(1, Math.round(sp.rows));
    this.from = sp.from;
    this.span = sp.to - sp.from;
    const sh = clamp(sp.shrink ?? 0.2, 0, 0.8);
    this.k = sh / (2 * (1 - sh));
    this.pinch = sp.pinch ?? 0.15;
    this.ea = sp.lap?.[0] ?? 1.0;
    this.er = Math.min(1, sp.lap?.[1] ?? 0.85);
    this.relief = sp.relief ?? 0.03;
    this.jitter = sp.jitter ?? 0.05;
    this.seed = sp.seed ?? 7;
    for (let j = 0; j <= this.rows; j++) {
      let lo = 0;
      let hi = 1;
      for (let it = 0; it < 30; it++) {
        const mid = (lo + hi) / 2;
        if (this.R(mid) * this.rows < j) lo = mid;
        else hi = mid;
      }
      this.rowQ.push((lo + hi) / 2);
    }
  }

  private R(q: number): number {
    return q + (this.pinch * Math.sin(2 * Math.PI * q)) / (2 * Math.PI);
  }

  /** Finds the scale at (s, q). ds and dq are the size of one texture dot. `regrown` > 0.5 swaps in small uneven scales. */
  sample(s: number, q: number, ds: number, dq: number, regrown: number, out: ScaleSample): void {
    const t = (s - this.from) / this.span;
    const k = this.k;
    let a = (this.n * (t + k * t * t)) / (1 + k);
    let da = (this.n * (1 + 2 * k * Math.max(0, t))) / ((1 + k) * this.span);
    let r = this.R(q) * this.rows;
    let dr = this.rows * (1 + this.pinch * Math.cos(2 * Math.PI * q));
    let jit = this.jitter;
    let seed = this.seed;
    const small = regrown > 0.5;
    if (small) {
      a = a * 1.9 + 13.37;
      r = r * 1.9 + 5.21;
      da *= 1.9;
      dr *= 1.9;
      jit = 0.3;
      seed += 101;
    }
    const ea = this.ea;
    const er = this.er;
    const j0 = Math.floor(r);
    let nc = 0;
    for (let jj = j0; jj <= j0 + 1; jj++) {
      const off = (jj & 1) * 0.5;
      const reach = ea * (1 + jit * 0.5);
      const i0 = Math.ceil(a - off - reach - jit * 0.5);
      const i1 = Math.floor(a - off + reach + jit * 0.5);
      const mid = !small && (jj === 0 || jj === this.rows);
      for (let i = i0; i <= i1 && nc < MAXC; i++) {
        const cA = i + off + jit * (hash(i, jj, seed) - 0.5);
        const cR = jj + (mid ? 0 : jit * 0.5 * (hash(i, jj, seed + 1) - 0.5));
        const size = 1 + jit * (hash(i, jj, seed + 2) - 0.5);
        const lx = (a - cA) / (ea * size);
        const ly = (r - cR) / (er * size);
        this.ca[nc] = cA;
        this.cn[nc] = lx * lx + ly * ly;
        this.cx[nc] = lx;
        this.cy[nc] = ly;
        this.ci[nc] = i;
        this.cj[nc] = jj;
        nc++;
      }
    }
    // the scale furthest forward that covers the point lies on top
    let own = -1;
    for (let c = 0; c < nc; c++) if (this.cn[c] < 1 && (own < 0 || this.ca[c] < this.ca[own])) own = c;
    if (own < 0) {
      // (a gap can only open with heavy jitter: take the nearest scale)
      own = 0;
      for (let c = 1; c < nc; c++) if (this.cn[c] < this.cn[own]) own = c;
    }
    // how close the point is to the rim of a scale lying over this one
    let gap = 9;
    for (let c = 0; c < nc; c++) if (c !== own && this.ca[c] < this.ca[own]) gap = Math.min(gap, Math.sqrt(this.cn[c]) - 1);
    const lx = this.cx[own];
    const ly = this.cy[own];
    const d = Math.min(1, Math.sqrt(this.cn[own]));
    const aa = Math.max((ds * da) / ea, (dq * dr) / er);
    const i = this.ci[own];
    const j = this.cj[own];
    out.lx = lx;
    out.ly = ly;
    out.d = d;
    out.aa = aa;
    // (drawn fainter where the texture is too coarse to draw a thin shadow)
    out.under = smooth(0.2, 0, Math.max(0, gap)) * (1 - 0.45 * smooth(0.05, 0.14, aa));
    out.id = hash(i, j, seed + 5);
    out.regrown = regrown;
    out.row = j;
    out.col = i;
    if (small) {
      out.cs = s;
      out.cup = this.body.upAt(Math.min(s, this.body.tailBase), q);
    } else {
      const v = (this.ca[own] * (1 + k)) / this.n;
      const tc = k > 1e-6 ? (-1 + Math.sqrt(Math.max(0, 1 + 4 * k * v))) / (2 * k) : v;
      out.cs = this.from + tc * this.span;
      out.cup = this.body.upAt(clamp(out.cs, 0, this.body.tailBase), this.rowQ[clamp(j, 0, this.rows)]);
    }
    // relief: a plate that rises from where it comes out under its neighbours to a rounded rear rim
    const pitch = 1 / da;
    let h = 0.7 * lx + 0.3 * d * d - 0.2 * smooth(0.8, 1, d) + 0.1 * (out.id - 0.5);
    // fine growth rings, where the texture is fine enough to draw them
    h += 0.012 * Math.sin(d * 46 + out.id * 9) * smooth(0.07, 0.025, aa) * smooth(0.25, 0.5, d);
    out.h = this.relief * pitch * h;
  }
}

// ---------------------------------------------------------------------------
// Fins
// ---------------------------------------------------------------------------

export interface FinLook {
  /** The skin between the rays. */
  web: number;
  /** The rays. */
  ray: number;
  /** The fleshy base. */
  base: number;
  /** The thin outer edge. */
  edge: number;
  /** Share of the fin's height taken by the fleshy base (default 0.24). */
  flesh?: number;
  /** How strongly the rays stand out, 0..1 (default 0.8). */
  rayShow?: number;
  /** How streaky the fin is along its rays, 0..1 (default 0.2): each ray lighter in some stretches and darker in others. */
  streak?: number;
  /** How wide the rays are (default 1 = fine rays with clear web between; 2.2 = thick rays packed side by side). */
  rayWide?: number;
  /** How far the rays stand out of the web (default 1). */
  relief?: number;
  rough?: number;
  /**
   * See-through (optional): how solid the web between the rays is (0 clear .. 1 solid), and
   * the rays (default 1), the free edge (default 0.6 x web) and the fleshy base (default 1).
   * E.g. `see: { web: 0.35 }` for a clear amber paddle with solid rays.
   */
  see?: { web: number; ray?: number; edge?: number; base?: number };
  /** Hard spines over the front share `until` of the fin, drawn as stout pale rays where the kit puts the spine tips (use with `MedianFin.spines`, same `until` and `n`). */
  spines?: { until: number; n: number; col?: number };
}

/**
 * The ready-made fin painter: rays that stand up from the web and split in two
 * toward the edge, a fleshy base the rays sink into, and a thinner, lighter,
 * slightly ragged outer edge. Give it four colours.
 */
export function finPaint(o: FinLook): FinPainter {
  const web = srgb(o.web);
  const ray = srgb(o.ray);
  const base = srgb(o.base);
  const edge = srgb(o.edge);
  const F = o.flesh ?? 0.24;
  const show = o.rayShow ?? 0.8;
  const streak = o.streak ?? 0.2;
  const wide = o.rayWide ?? 1;
  const relief = o.relief ?? 1;
  const rough = o.rough ?? 0.5;
  const see = o.see;
  const sp = o.spines;
  const spineCol = sp ? srgb(sp.col ?? o.edge) : edge;
  return (p: FinPoint): Skin => {
    const { u, v } = p;
    // (with spines, the soft rays fill the rest of the fin)
    const inSp = !!sp && u < sp.until;
    const cell = sp && inSp ? (u / sp.until) * sp.n + 0.5 : sp ? ((u - sp.until) / Math.max(1e-6, 1 - sp.until)) * p.rays : u * p.rays;
    const id = Math.floor(cell);
    const t = fract(cell) - 0.5;
    const aa = Math.max(p.du * (sp && inSp ? sp.n / sp.until : p.rays), 0.015);
    // each ray splits in two over the outer half
    const split = smooth(0.4, 0.95, v + 0.1 * (hash(id, 3, 11) - 0.5));
    const dr = Math.abs(Math.abs(t) - 0.16 * split);
    const wRay = Math.min(0.4, mix(0.13, 0.06, v) * wide) * (1 - 0.25 * split);
    const rayM = inSp ? 0 : smooth(wRay + aa, wRay * 0.3, dr) * Math.min(1, (2.5 * wRay) / (wRay + aa));
    // a soft trough of web between the rays
    const web01 = smooth(0.0, 0.5, Math.abs(t) + 0.5 * split * (0.16 - Math.abs(Math.abs(t) - 0.16)));
    const flesh = smooth(F * (1.1 + 0.25 * Math.sin(cell * 0.9)), F * 0.3, v);
    // rays are jointed: fine breaks across them
    const joint = smooth(0.2, 0.0, Math.abs(fract((v * p.len) / 0.0042 + 0.37 * id) - 0.5)) * smooth(0.25, 0.5, v) * smooth(0.012, 0.004, p.dv * p.len * 240);
    let col = mixC(web, edge, smooth(0.45, 1, v) * 0.5);
    col = mulC(col, (0.94 + 0.12 * noise(cell * 0.7, v * 9, 6)) * (1.04 - 0.1 * web01));
    // streaks: long light and dark stretches along each ray, broken by finer ones
    const run = smooth(0.32, 0.72, 0.5 * noise(id * 3.7 + 1.3, v * 6 + id * 0.61, 5) + 0.3 * noise(cell * 4.3, v * 34, 7) + 0.2 * noise(cell * 11, v * 9, 8));
    col = mixC(col, mulC(ray, 1 - 0.75 * streak + 2 * streak * run), rayM * show * (1 - flesh) * (1 - 0.35 * joint));
    // the fleshy base: thick skin, faintly mottled like small scales
    const mott = noise((u * p.span) / 0.006, (v * p.len) / 0.005, 23);
    col = mixC(col, mulC(base, 0.86 + 0.28 * mott), flesh);
    // the edge: thin skin, lighter, a little ragged
    const rag = 0.985 - 0.035 * noise(cell * 1.7, 0.5, 9);
    col = mixC(col, mulC(edge, 1.12), smooth(rag - 0.07, rag, v) * 0.55);
    let h = relief * (0.00055 * rayM - 0.00022 * web01) * (1 - flesh) * (1 - 0.45 * v) + 0.0005 * mott * flesh;
    let spineM = 0;
    if (sp && inSp) {
      // a stout spine: unsplit, tapering to its tip, pale with a darker rear side
      const w = mix(0.16, 0.05, v);
      spineM = smooth(w + aa, w * 0.4, Math.abs(t)) * (id > 0 && id <= sp.n ? 1 : 0) * (1 - flesh);
      col = mixC(col, mulC(spineCol, t > 0 ? 0.82 : 1.05), spineM * 0.92);
      h += 0.0011 * spineM * (1 - 0.5 * v);
    }
    const out: Skin = { col, h, rough: Math.min(1, mix(rough, rough + 0.12, flesh)), metal: 0.02 };
    if (see) {
      let a = mix(see.web, see.ray ?? 1, Math.max(rayM * show, spineM) * (1 - 0.35 * joint));
      a = mix(a, see.edge ?? see.web * 0.6, smooth(0.55, 1, v) * (1 - spineM));
      out.alpha = mix(a, see.base ?? 1, flesh);
    }
    return out;
  };
}

// ---------------------------------------------------------------------------
// Painting the sheet
// ---------------------------------------------------------------------------

export interface Painted {
  W: number;
  H: number;
  colour: Uint8Array;
  detail: Uint8Array;
  /** Some fin is partly see-through (its texture has alpha below 1). */
  clear: boolean;
}

/** The opt-in parts that have pictures on the sheet (see `extras.ts`). */
export interface ExtraRects {
  rig: MouthRig | null;
  cavity: Rect | null;
  /** One per tooth colour (`rig.toothColours`). */
  teeth: Rect[];
  /** One per whisker definition (`form.head.barbels`). */
  barbels: Rect[];
  /** Real size of the mouth lining's picture (body lengths). */
  cavitySize: { w: number; h: number } | null;
  barbelPaths: BarbelPath[];
}

const MOUTH_DARK = srgb(0x231815);
const NOSTRIL = srgb(0x1d1613);
const SCAR = 0xc9a390;
const REGROWN = 0xb89c80;
const EYE_RIM = srgb(0x15120f);

interface ScarP {
  s0: number;
  y0: number;
  s1: number;
  y1: number;
  w: number;
  col: C3;
  side: number;
  lo: number;
  hi: number;
}
interface PatchP {
  s: number;
  up: number;
  rs: number;
  ru: number;
  col: C3;
  side: number;
}
const sideOf = (m: Mark): number => (m.side === 'right' ? 1 : m.side === 'both' ? 0 : -1);

/**
 * Paints the whole sheet. A generator, so the kit can spread the work over
 * several frames: it yields every few columns.
 *
 * The body is painted once for one side and mirrored (so species skin must
 * not depend on the side); trophy marks are then painted on their own side.
 */
export function* paintSheet(body: Body, sh: Sheet, surfs: FinSurf[], finRects: (Rect | null)[], eyeRect: Rect, extra: ExtraRects | null = null): Generator<void, Painted> {
  const f: Form = body.f;
  const { W, H, bodyW } = sh;
  const colour = new Uint8Array(W * H * 4);
  const detail = new Uint8Array(W * H * 4);
  const HB = new Float32Array(W * H);
  /** For each dot: how much a height step per dot tilts the skin (the texture is finer where the body is thin). */
  const MB = new Float32Array(W * H);
  const half = H >> 1;
  const NQ = Body.NQ;
  const colY = new Float32Array(NQ + 1);
  const colZ = new Float32Array(NQ + 1);
  const scales = new ScaleField(f.scales, body);
  const SC: ScaleSample = { lx: 0, ly: 0, d: 0, under: 0, id: 0, cs: 0, cup: 0, h: 0, aa: 0, regrown: 0, row: 0, col: 0 };
  const P: BodyPoint = { s: 0, up: 0, q: 0, x: 0, y: 0, z: 0, px: 0, scale: null };

  // (a wet scaleless skin: the drawn lines round lips, nostrils and eyes are softer, and no scales are looked up)
  const wet = !!f.wet;
  const ink = wet ? 0.35 : 1;
  let clear = false;
  const put = (x: number, y: number, sk: Skin, m: number, alpha = 1): void => {
    const o = (y * W + x) * 4;
    colour[o] = clamp(Math.round(sk.col[0] * 255), 0, 255);
    colour[o + 1] = clamp(Math.round(sk.col[1] * 255), 0, 255);
    colour[o + 2] = clamp(Math.round(sk.col[2] * 255), 0, 255);
    colour[o + 3] = alpha >= 1 ? 255 : clamp(Math.round(alpha * 255), 0, 255);
    detail[o + 2] = clamp(Math.round(sk.rough * 255), 0, 255);
    detail[o + 3] = clamp(Math.round(sk.metal * 255), 0, 255);
    HB[y * W + x] = sk.h;
    MB[y * W + x] = m;
  };

  // ---- head features, placed once ----
  const head = f.head;
  const eyeS = head.eye.at[0];
  const eyeQ = body.qAt(eyeS, head.eye.at[1]);
  const eyeR = head.eye.r;
  const nost = head.nostrils.map((n) => ({ s: n.at[0], q: body.qAt(n.at[0], n.at[1]), r: n.r }));
  const lipCol = srgb(head.mouth.lipColour);
  const lipW = head.mouth.lip;
  const headMax = body.sRef + 0.03;
  const mouthMax = body.mouthEnd + lipW * 2.5;

  // ---- marks ----
  const scars: ScarP[] = [];
  const patches: PatchP[] = [];
  for (const m of f.marks ?? []) {
    if (m.kind === 'scar') {
      const y = (sp: [number, number]): number => body.cen(sp[0]) + body.hh(sp[0]) * sp[1];
      scars.push({
        s0: m.from[0],
        y0: y(m.from),
        s1: m.to[0],
        y1: y(m.to),
        w: m.width,
        col: srgb(m.colour ?? SCAR),
        side: sideOf(m),
        lo: Math.min(m.from[1], m.to[1]),
        hi: Math.max(m.from[1], m.to[1]),
      });
    } else {
      patches.push({ s: m.at[0], up: m.at[1], rs: m.size[0], ru: m.size[1], col: srgb(m.colour ?? REGROWN), side: sideOf(m) });
    }
  }

  // ---- one column of the body ----
  let cs = 0;
  let cCen = 0;
  let cHh = 0;
  let cWw = 0;
  let cHalf = 0;
  let cDs = 0;
  let cM = 0;
  let colX = -1;
  const ub = bodyW / W;
  const setColumn = (x: number): void => {
    colX = x;
    cs = body.Uinv((x + 0.5) / bodyW);
    const sb = Math.min(cs, body.tailBase);
    body.column(sb, colY, colZ);
    cCen = body.cen(sb);
    cHh = body.hh(sb);
    cWw = body.ww(sb);
    const per = body.perim(sb);
    cHalf = per / 2;
    const du = body.dU(cs);
    cDs = 1 / (du * bodyW);
    // slope per unit of height difference between neighbouring dots (see `normals`)
    cM = Math.max(du * ub, 1 / Math.max(per, 0.02));
  };

  /** Paints the body dot at column x, row y (0 .. half-1 counted from the belly on one side). markSide 0 = no marks. */
  const bodyDot = (x: number, y: number, markSide: number): Skin => {
    if (x !== colX) setColumn(x);
    const s = cs;
    const q = (y + 0.5) / half;
    const fq = q * NQ;
    const j = Math.min(NQ - 1, Math.floor(fq));
    const tq = fq - j;
    const up = colY[j] + (colY[j + 1] - colY[j]) * tq;
    const zn = colZ[j] + (colZ[j + 1] - colZ[j]) * tq;
    const dq = 1 / half;
    P.s = s;
    P.q = q;
    P.up = up;
    P.x = 0.5 - s;
    P.y = cCen + cHh * up;
    P.z = cWw * zn;
    P.px = Math.max(cDs, dq * cHalf);

    // regrown patches change the scales themselves
    let reg = 0;
    let regCol: C3 | null = null;
    if (markSide !== 0) {
      for (const pt of patches) {
        if (pt.side !== 0 && pt.side !== markSide) continue;
        const e = 1 - ((s - pt.s) / pt.rs) ** 2 - ((up - pt.up) / pt.ru) ** 2 + 0.7 * (noise(s * 45, up * 6, 77) - 0.5);
        const c = smooth(0, 0.3, e);
        if (c > reg) {
          reg = c;
          regCol = pt.col;
        }
      }
    }

    const dEdge = s - body.edgeQ(q);
    const aaS = cDs * 0.9;
    const headMix = smooth(aaS, -aaS, dEdge);
    let sk: Skin;
    if (headMix >= 1) {
      P.scale = null;
      sk = f.skin.head(P);
    } else {
      if (!wet) scales.sample(s, q, cDs, dq, reg, SC);
      P.scale = SC;
      sk = f.skin.body(P);
      if (reg > 0 && regCol) {
        // new scales: paler, duller, a little sunken
        const k = reg * 0.8;
        sk.col = mixC(sk.col, mulC(regCol, (0.72 + 0.4 * SC.id) * (1 - 0.3 * smooth(0.75, 1, SC.d)) * (1 - 0.35 * SC.under)), k);
        sk.rough = mix(sk.rough, 0.62, reg);
        sk.metal *= 1 - 0.7 * reg;
        sk.h -= 0.00015 * reg;
      }
      if (headMix > 0) {
        P.scale = null;
        const hs = f.skin.head(P);
        sk = { col: mixC(sk.col, hs.col, headMix), h: mix(sk.h, hs.h, headMix), rough: mix(sk.rough, hs.rough, headMix), metal: mix(sk.metal, hs.metal, headMix) };
      }
    }

    if (s < headMax) {
      // the gill cover: a lit rim, a dark line, and its shadow on the body behind
      const fl = body.flapQ(q);
      if (fl > 0 && dEdge > -0.03 && dEdge < 0.02) {
        if (dEdge < 0) {
          sk.col = mulC(sk.col, 1 + 0.16 * ink * fl * smooth(-0.014, -0.004, dEdge) * smooth(0, -0.003, dEdge));
          sk.h += 0.0012 * fl * smooth(-0.03, -0.002, dEdge);
        } else {
          sk.col = mulC(sk.col, 1 - 0.5 * fl * smooth(0.014, 0, dEdge));
          sk.h -= 0.0006 * fl * smooth(0.012, 0, dEdge);
        }
        sk.col = mixC(sk.col, MOUTH_DARK, 0.75 * (wet ? 0.8 : 1) * fl * smooth(Math.max(0.0016, aaS * 1.3), 0, Math.abs(dEdge - 0.0008)));
      }
      // the mouth: pale lips either side of a dark line
      if (s < mouthMax) {
        const md = body.mouthDist(s, P.y);
        const ad = Math.abs(md);
        if (ad < lipW * 1.6) {
          const lip = smooth(lipW * (wet ? 1.5 : 1.15), lipW * (wet ? 0.2 : 0.55), ad);
          sk.col = mixC(sk.col, mulC(lipCol, 0.92 + 0.16 * noise(P.x * 300, P.y * 300, 4)), lip * 0.9);
          sk.h = wet ? sk.h : mix(sk.h, 0.0016 * (1 - (ad / (lipW * 1.15)) ** 2), lip);
          sk.col = mulC(sk.col, 1 - 0.3 * ink * smooth(lipW * 0.75, lipW * 1.2, ad) * smooth(lipW * 1.6, lipW * 1.25, ad));
          sk.rough = mix(sk.rough, 0.5, lip);
          sk.metal *= 1 - 0.8 * lip;
          const lw = Math.max(0.0012, P.px * 1.1);
          const line = smooth(lw, lw * 0.35, ad);
          sk.col = mixC(sk.col, wet && head.mouth.open ? mulC(lipCol, 0.62) : MOUTH_DARK, line * (wet ? 0.6 : 0.95));
          sk.h -= head.mouth.cut * 0.6 * smooth(lw * 1.8, 0, ad);
        }
      }
      // nostrils: small dark pits
      for (const n of nost) {
        const dn = Math.hypot(s - n.s, (q - n.q) * cHalf) / n.r;
        if (dn < 1.8) {
          sk.col = mixC(sk.col, NOSTRIL, smooth(1.05, 0.6, dn) * 0.92);
          sk.col = mulC(sk.col, 1 + 0.14 * ink * smooth(1.7, 1.2, dn) * smooth(0.95, 1.2, dn));
          sk.h += n.r * (wet ? 0.5 : 1) * (0.25 * smooth(1.8, 1.15, dn) - 0.9 * smooth(1.1, 0.3, dn));
        }
      }
      // the eye socket: a low rim round the eyeball, dark underneath it
      const de = Math.hypot(s - eyeS, (q - eyeQ) * cHalf) / eyeR;
      if (de < 2) {
        sk.col = mulC(sk.col, 1 + 0.22 * (wet ? 0 : 1) * smooth(1.9, 1.5, de) * smooth(1.08, 1.3, de));
        sk.col = mixC(sk.col, EYE_RIM, smooth(wet ? 1.4 : 1.14, 0.98, de) * 0.9);
        sk.h += eyeR * ((wet ? 0.05 : 0.2) * smooth(2, 1.4, de) * smooth(0.95, 1.3, de));
      }
    }

    // scars cut across everything
    if (markSide !== 0) {
      for (const sc of scars) {
        if (sc.side !== 0 && sc.side !== markSide) continue;
        const bx = sc.s1 - sc.s0;
        const by = sc.y1 - sc.y0;
        const px = s - sc.s0;
        const py = P.y - sc.y0 + sc.w * 0.5 * (noise(s * 55, 3, 61) - 0.5);
        const t = clamp((px * bx + py * by) / (bx * bx + by * by), 0, 1);
        const dd = Math.hypot(px - bx * t, py - by * t);
        // the slash tapers to a point at each end and wavers a little
        const wHere = sc.w * 0.5 * (0.25 + 0.75 * Math.sin(Math.PI * clamp(t * 0.94 + 0.03, 0, 1)) ** 0.6) * (0.8 + 0.4 * noise(t * 14, 1, 63));
        if (dd < wHere * 2.2) {
          const soft = Math.max(wHere * 0.25, P.px);
          const core = smooth(wHere + soft, wHere - soft, dd);
          const rim = smooth(wHere * 2.1, wHere * 1.2, dd) * (1 - core);
          sk.col = mulC(sk.col, 1 - 0.5 * rim);
          sk.col = mixC(sk.col, mulC(sc.col, 0.9 + 0.2 * noise(s * 220, P.y * 220, 65)), core * 0.93);
          sk.h = mix(sk.h, -0.0005, core) + 0.0003 * rim;
          sk.rough = mix(sk.rough, 0.6, core);
          sk.metal *= 1 - 0.9 * core;
        }
      }
    }
    return sk;
  };

  // ---- the body: one side, mirrored ----
  for (let x = 0; x < bodyW; x++) {
    for (let y = 0; y < half; y++) {
      const sk = bodyDot(x, y, 0);
      put(x, y, sk, cM);
      put(x, H - 1 - y, sk, cM);
      if ((y & 31) === 31) yield; // (often, so whoever is painting can stop within a millisecond or so)
    }
    yield;
  }
  // ---- marks, each on its own side ----
  const markCols = (lo: number, hi: number): [number, number] => [clamp(Math.floor(body.U(lo) * bodyW) - 2, 0, bodyW - 1), clamp(Math.ceil(body.U(hi) * bodyW) + 2, 0, bodyW - 1)];
  const repaint = function* (x0: number, x1: number, upLo: number, upHi: number, side: number): Generator<void, void> {
    for (const sd of side === 0 ? [1, -1] : [side]) {
      for (let x = x0; x <= x1; x++) {
        setColumn(x);
        for (let y = 0; y < half; y++) {
          const fq = ((y + 0.5) / half) * NQ;
          const j = Math.min(NQ - 1, Math.floor(fq));
          const up = colY[j] + (colY[j + 1] - colY[j]) * (fq - j);
          if (up < upLo || up > upHi) continue;
          put(x, sd > 0 ? y : H - 1 - y, bodyDot(x, y, sd), cM);
        }
        yield;
      }
    }
  };
  for (const pt of patches) {
    const [x0, x1] = markCols(pt.s - pt.rs * 1.4, pt.s + pt.rs * 1.4);
    yield* repaint(x0, x1, pt.up - pt.ru * 1.4, pt.up + pt.ru * 1.4, pt.side);
    yield;
  }
  for (const sc of scars) {
    const [x0, x1] = markCols(Math.min(sc.s0, sc.s1) - sc.w * 2, Math.max(sc.s0, sc.s1) + sc.w * 2);
    const padUp = (sc.w * 3) / Math.max(1e-4, body.hh((sc.s0 + sc.s1) / 2));
    yield* repaint(x0, x1, sc.lo - padUp, sc.hi + padUp, sc.side);
    yield;
  }

  // ---- the fins ----
  const FP: FinPoint = { u: 0, v: 0, rays: 0, du: 0, dv: 0, span: 0, len: 0 };
  const pad = sh.pad;
  const regions: { x0: number; y0: number; x1: number; y1: number; wrap: boolean }[] = [{ x0: 0, y0: 0, x1: bodyW - 1, y1: H - 1, wrap: true }];
  for (let i = 0; i < surfs.length; i++) {
    const r = finRects[i];
    if (!r) continue;
    const fin = surfs[i];
    FP.rays = fin.rays;
    FP.span = fin.span;
    const nu = r.rot ? r.h : r.w;
    const nv = r.rot ? r.w : r.h;
    FP.du = 1 / nu;
    FP.dv = 1 / nv;
    // real length of the ray through each column of the fin's picture
    const rayLen = new Float32Array(nu);
    for (let k = 0; k < nu; k++) {
      const u = (k + 0.5) / nu;
      const b = fin.base(u);
      const t = fin.tip(u);
      rayLen[k] = Math.max(fin.len * 0.12, Math.hypot(t[0] - b[0], t[1] - b[1], t[2] - b[2]));
    }
    for (let y = r.y - pad; y < r.y + r.h + pad; y++) {
      for (let x = r.x - pad; x < r.x + r.w + pad; x++) {
        const a = clamp((x - r.x + 0.5) / r.w, 0, 1);
        const b = clamp((y - r.y + 0.5) / r.h, 0, 1);
        const u = r.rot ? b : a;
        const v = r.rot ? a : b;
        const len = rayLen[Math.min(nu - 1, Math.floor(u * nu))];
        FP.u = u;
        FP.v = v;
        FP.len = len;
        // real size of a sheet unit across the fin and along its rays
        const pu = (fin.span * (r.rot ? H : W)) / nu;
        const pv = (len * (r.rot ? W : H)) / nv;
        const sk = fin.paint(FP);
        let alpha = sk.alpha ?? 1;
        if (fin.opacity) alpha *= mix(fin.opacity[0], fin.opacity[1], v);
        if (alpha < 0.995) clear = true;
        put(x, y, sk, Math.max(1 / pu, 1 / pv), alpha);
        if ((x & 31) === 31) yield;
      }
      yield;
    }
    regions.push({ x0: r.x - pad, y0: r.y - pad, x1: r.x + r.w + pad - 1, y1: r.y + r.h + pad - 1, wrap: false });
    yield;
  }

  // ---- the eye ----
  {
    const r = eyeRect;
    const e = head.eye;
    const iris = srgb(e.iris);
    const ring = srgb(e.ring);
    const m = (W / r.w) / (2 * e.r);
    for (let y = r.y - pad; y < r.y + r.h + pad; y++) {
      for (let x = r.x - pad; x < r.x + r.w + pad; x++) {
        const ex = ((x - r.x + 0.5) / r.w) * 2 - 1;
        const ey = ((y - r.y + 0.5) / r.h) * 2 - 1;
        const rr = Math.hypot(ex, ey);
        const ang = Math.atan2(ey, ex);
        const aa = 2.5 / r.w;
        // a dark iris, faintly streaked, with a thin bright ring round the pupil
        let c: C3 = mulC(iris, 0.8 + 0.5 * noise(ang * 5 + 20, rr * 5, 31) * smooth(e.pupil, 0.9, rr));
        const rw = 0.075;
        c = mixC(c, mulC(ring, 0.85 + 0.3 * noise(ang * 9 + 40, 1, 33)), smooth(e.pupil + rw + aa, e.pupil + rw * 0.5, rr) * 0.95);
        c = mixC(c, [0.02, 0.02, 0.025], smooth(e.pupil + aa, e.pupil - aa, rr));
        if (wet) {
          // (an uneven gold ring, darker toward its outside and under the brow, clouded here and there)
          const patch = noise(ang * 2.2 + 9, rr * 3, 35);
          c = mulC(c, mix(1.05, 0.42, smooth(e.pupil + 0.1, 0.92, rr)) * (0.7 + 0.6 * patch) * (1 - 0.45 * smooth(0.2, 0.75, ey)));
        }
        c = mixC(c, EYE_RIM, smooth(wet ? 0.7 : 0.8, wet ? 0.9 : 0.97, rr));
        put(x, y, { col: c, h: 0, rough: mix(0.07, 0.3, smooth(0.85, 1, rr)), metal: 0 }, m);
      }
      yield;
    }
    regions.push({ x0: r.x - pad, y0: r.y - pad, x1: r.x + r.w + pad - 1, y1: r.y + r.h + pad - 1, wrap: false });
  }
  yield;

  // ---- the opt-in parts: the mouth's lining, the teeth, the whiskers ----
  if (extra) {
    /** Paints one picture: fn gets (u, v) in [0, 1] across its own width and height. */
    const paintRect = function* (r: Rect, realW: number, realH: number, fn: (u: number, v: number) => Skin): Generator<void, void> {
      const nu = r.rot ? r.h : r.w;
      const nv = r.rot ? r.w : r.h;
      const pu = (realW * (r.rot ? H : W)) / nu;
      const pv = (realH * (r.rot ? W : H)) / nv;
      const m = Math.max(1 / pu, 1 / pv);
      for (let y = r.y - pad; y < r.y + r.h + pad; y++) {
        for (let x = r.x - pad; x < r.x + r.w + pad; x++) {
          const a = clamp((x - r.x + 0.5) / r.w, 0, 1);
          const b = clamp((y - r.y + 0.5) / r.h, 0, 1);
          put(x, y, fn(r.rot ? b : a, r.rot ? a : b), m);
        }
        yield;
      }
      regions.push({ x0: r.x - pad, y0: r.y - pad, x1: r.x + r.w + pad - 1, y1: r.y + r.h + pad - 1, wrap: false });
    };
    const open = extra.rig?.open;
    const INSIDE: C3 = open ? srgb(open.inside) : [0.5, 0.2, 0.2];
    const THROAT: C3 = open && open.throat !== undefined ? srgb(open.throat) : mulC(INSIDE, 0.18);
    if (open && extra.cavity && extra.cavitySize) {
      const { w: cw, h: chh } = extra.cavitySize;
      yield* paintRect(extra.cavity, cw, chh, (u, v) => {
        // u round the rim (corner, front, corner), v from the upper lip (0) to the lower lip (1)
        const deep = Math.sin(Math.PI * v);
        const front = 1 - Math.abs(2 * u - 1);
        const mott = noise(u * cw * 260, v * chh * 260, 41);
        let col = mixC(INSIDE, THROAT, wet ? smooth(0.04, 0.2, deep) : smooth(0.25, 0.95, deep) * (0.55 + 0.45 * (1 - front)));
        // gums along both lips: fleshier and lighter
        const gum = smooth(wet ? 0.03 : 0.16, wet ? 0 : 0.03, Math.min(v, 1 - v));
        col = mixC(col, mulC(INSIDE, 1.12), gum * 0.7);
        // ridges across the roof of the mouth, and the tongue on its floor
        const ridge = smooth(0.42, 0.12, v) * smooth(0.04, 0.12, v) * (0.5 + 0.5 * Math.sin(u * cw * 900));
        const tongue = smooth(0.95, 0.7, v) * smooth(0.5, 0.65, v) * smooth(0.25, 0.45, front);
        col = mulC(col, (0.88 + 0.24 * mott) * (1 - 0.12 * ridge) * (1 + 0.18 * tongue));
        // it is dark in there: the deep middle gets little light
        col = mulC(col, mix(1, 0.4, smooth(0.15, 0.9, deep)));
        return { col, h: 0.0003 * ridge + 0.0002 * mott + 0.0006 * tongue, rough: wet ? mix(0.35, 1, smooth(0.04, 0.14, deep)) : 0.3 + 0.1 * mott, metal: 0 };
      });
      yield;
    }
    if (extra.rig) {
      for (const [i, c] of extra.rig.toothColours.entries()) {
        const T = srgb(c);
        yield* paintRect(extra.teeth[i], 0.01, 0.02, (u, v) => {
          // ivory, faintly streaked along the tooth; the root in the gum, the tip paler
          let col = mulC(T, 0.92 + 0.12 * noise(u * 12, v * 3, 51));
          col = mixC(col, mulC(INSIDE, 1.1), smooth(0.2, 0.05, v));
          col = mixC(col, mixC(T, [1, 1, 1], 0.4), smooth(0.7, 1, v) * 0.6);
          return { col, h: 0, rough: mix(0.35, 0.22, v), metal: 0 };
        });
      }
      yield;
    }
    for (const [i, d] of (body.f.head.barbels ?? []).entries()) {
      const r = extra.barbels[i];
      if (!r) continue;
      const root = srgb(d.colour);
      const tip: C3 = d.tip !== undefined ? srgb(d.tip) : mixC(root, [1, 1, 1], 0.3);
      yield* paintRect(r, Math.max(d.r * 6.283, d.len * 0.08), d.len, (u, v) => {
        // root to tip, with faint rings of tiny taste buds, a little darker on its upper side
        const ring = (0.5 + 0.5 * Math.sin(v * d.len * 2400 + 3 * noise(u * 8, v * 20, 57))) * (wet ? 0.25 * noise(v * 40, u * 3, 58) : 1);
        let col = mixC(root, tip, smooth(0.05, 0.95, v));
        col = mulC(col, (0.93 + 0.07 * ring) * (0.9 + 0.2 * noise(u * 6, v * d.len * 400, 59)) * (1 - 0.12 * smooth(0.5, 0, Math.abs(u - 0.75))));
        return { col, h: 0.00008 * ring, rough: 0.45, metal: 0 };
      });
    }
    yield;
  }

  // ---- which way each dot faces, from the relief ----
  // The renderer rebuilds the surface directions from the mesh and scales
  // both by the finer of the two texture spacings, so a height step of dh
  // between neighbouring dots tilts the skin by dh * (dots per sheet) * m,
  // with m = 1 / (the smaller real size of a whole sheet unit there).
  for (const g of regions) {
    for (let y = g.y0; y <= g.y1; y++) {
      const ya = g.wrap ? (y + H - 1) % H : Math.max(g.y0, y - 1);
      const yb = g.wrap ? (y + 1) % H : Math.min(g.y1, y + 1);
      for (let x = g.x0; x <= g.x1; x++) {
        const xa = Math.max(g.x0, x - 1);
        const xb = Math.min(g.x1, x + 1);
        const m = MB[y * W + x];
        let sx = ((HB[y * W + xb] - HB[y * W + xa]) / (xb - xa || 1)) * W * m;
        let sy = ((HB[yb * W + x] - HB[ya * W + x]) / (g.wrap ? 2 : yb - ya || 1)) * H * m;
        const mag = Math.hypot(sx, sy);
        if (mag > 2.5) {
          sx *= 2.5 / mag;
          sy *= 2.5 / mag;
        }
        const inv = 1 / Math.sqrt(sx * sx + sy * sy + 1);
        const o = (y * W + x) * 4;
        detail[o] = clamp(Math.round((-sx * inv * 0.5 + 0.5) * 255), 0, 255);
        detail[o + 1] = clamp(Math.round((-sy * inv * 0.5 + 0.5) * 255), 0, 255);
      }
      if ((y & 3) === 3) yield;
    }
    yield;
  }
  // The spare corners of the sheet: flat, mid-rough, and the tail stalk's colour so far-off (blurred) views stay clean.
  const o0 = ((half >> 1) * W + bodyW - 1) * 4;
  for (let y = 0; y < H; y++) {
    for (let x = bodyW; x < W; x++) {
      const o = (y * W + x) * 4;
      if (colour[o + 3] !== 0) continue;
      colour[o] = colour[o0];
      colour[o + 1] = colour[o0 + 1];
      colour[o + 2] = colour[o0 + 2];
      colour[o + 3] = 255;
      detail[o] = 128;
      detail[o + 1] = 128;
      detail[o + 2] = 128;
      detail[o + 3] = 0;
    }
    if ((y & 31) === 31) yield;
  }
  return { W, H, colour, detail, clear };
}
