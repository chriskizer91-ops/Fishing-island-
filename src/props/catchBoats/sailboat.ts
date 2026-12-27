/**
 * The 8.4 m sailing boat of the landing close-up, the same boat as the plain one seen from above (createSailboat in
 * ../tripBoats.ts): a glossy white fibreglass hull with a blue stripe under the rail, teak toe rails and side decks,
 * lifelines with an open gate where he stands, a moulded white cockpit with a blue cushion on the far seat, a low
 * cabin forward with dark windows, and the mast and boom with the sail stowed under a blue cover.
 *
 * Built in the space of ./hull.ts: bow toward -x, the near side's outer edge at z = 0, its top at y = 0 where he
 * stands. Every surface is a loft of cross-sections (rings of points, one ring per station along x), so the hull, the
 * cockpit and the cabin are smooth mouldings with rounded edges rather than boxes. Colours that must stay sharp (the
 * stripes) are vertex colours on rings a millimetre apart; everything else wears through three pictures painted in
 * code after the game starts: the teak (two) and the hull's grime.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { extrude, lathe, laterTexture, paintWood, paintedFirst, roundRect, seeded, srgbByte, wrapNoise, type Profile } from '../closeup';
import { shine } from './light';
import { FLOOR, SIDE_THICK, WATERLINE as WL, hullShare, type CatchBoat, type HullPlan } from './hull';

const PLAN: HullPlan = { beam: 2.8, bow: -6.2, bowFrom: -1.4, sternFrom: 0.8, stern: 2.2, transom: 0.68 };
const ZC = PLAN.beam / 2;

type V3 = [number, number, number];
type RGB = [number, number, number];
/** One cross-section: its points and their colours. */
interface Ring { p: V3[]; c: RGB[] }

const lin = (hex: number): RGB => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

// the colours of the boat seen from above, as they are in the light
const GEL = lin(0xf3f1ea), BLUE = lin(0x2c6f9c), BOOT = lin(0x24618c), ANTI = lin(0x1d2a3a), SPAR = lin(0xd8d2c2), RED = lin(0xc8322c);
const ROPE = lin(0xe9e4d6), ROPE_B = lin(0x3b6e98), ROPE_R = lin(0xb8463a);

// ---- the shape ----
const half = (x: number): number => ZC * hullShare(PLAN, x);
const zN = (x: number): number => ZC - half(x);
const zF = (x: number): number => ZC + half(x);
const edgeZ = (x: number, s: number): number => (s > 0 ? zN(x) : zF(x));
/** How much wider a band is along z than square to the edge (the edge slants in toward the ends). */
const slant = (x: number): number => {
  const e = 0.004, a = clamp(x - e, PLAN.bow, PLAN.stern), b = clamp(x + e, PLAN.bow, PLAN.stern);
  return Math.hypot(1, (half(b) - half(a)) / (b - a || 1));
};
/** The top of the rail: level where he stands, rising toward the bow as a real sheer does, a little at the stern. */
const sheer = (x: number): number => (x < -1 ? 0.3 * ((-1 - x) / (-1 - PLAN.bow)) ** 2 : x > 1 ? 0.05 * ((x - 1) / (PLAN.stern - 1)) ** 2 : 0);
/** The bottom of the hull on the centre line: a forefoot that rises to the stem, a run that rises to the transom. */
const keelY = (x: number): number => {
  const f = clamp((x - PLAN.bow) / 2.8, 0, 1), a = clamp((x - 0.2) / (PLAN.stern - 0.2), 0, 1);
  return WL - 0.56 * (1 - (1 - f) ** 2.4) + 0.48 * a ** 1.7;
};
/** The raked stem and transom: points above the water lean forward at the bow and aft at the stern, the forefoot curves back. */
const warp = (x: number, y: number): number => {
  const b = clamp(1 - (x - PLAN.bow) / 1.3, 0, 1) ** 2, t = clamp(1 - (PLAN.stern - x) / 0.8, 0, 1) ** 2;
  return x - b * (y > WL ? (y - WL) * 0.36 : (y - WL) * 0.5) + t * (y - WL) * 0.12;
};
/** The top of the teak deck `d` in from the edge (a little camber). */
const deckY = (x: number, d: number): number => sheer(x) - 0.022 + 0.02 * Math.min(1, d / 0.9);

// the cockpit well, its corners rounded in plan; the cabin forward of it
const XA = -2.15, XB = 1.85, RC = 0.12;
const XC0 = -2.25, XC1 = -4.95;
const MAST = -3.3, BOOM_END = -0.85;
const SOLE = FLOOR - 0.045;
const corner = (x: number): number => {
  const d = Math.max(0, Math.min(x - XA, XB - x));
  return d >= RC ? 0 : RC - Math.sqrt(Math.max(0, RC * RC - (RC - d) ** 2));
};
const wallN = (x: number): number => zN(x) + SIDE_THICK + corner(x);
const seatF = (x: number): number => zF(x) - 0.86 - corner(x);
const coamIn = (x: number): number => zF(x) - 0.42 - corner(x);
const hc = (x: number): number => Math.min(0.84, half(x) - 0.42);
const cabTop = (x: number): number => 0.43 + (0.025 * (XC0 - x)) / (XC0 - XC1);
/** Where the teak of side `s` stops on the inside: the cockpit's top edge, the cabin's foot, or the centre line. */
const innerZ = (x: number, s: number): number => {
  if (x >= XA && x <= XB) return s > 0 ? wallN(x) - 0.03 : coamIn(x) + 0.072;
  if (x <= XC0 && x >= XC1) return ZC - s * (hc(x) - 0.03);
  return ZC;
};
/** A point `d` in from side `s`'s edge (square to it), `y` high. */
const onSide = (x: number, s: number, d: number, y: number): V3 => [warp(x, y), y, edgeZ(x, s) + s * d * slant(x)];

// ---- making surfaces ----

/** A surface through rings, one per station, all with the same number of points; `flip` turns it inside out. */
function loft(rs: Ring[], flip: boolean, uv: (x: number, s: number, j: number) => [number, number], seam = false): THREE.BufferGeometry {
  const n = rs[0].p.length, m = rs.length;
  const pos = new Float32Array(n * m * 3), col = new Float32Array(n * m * 3), uvs = new Float32Array(n * m * 2), idx: number[] = [];
  for (let j = 0; j < m; j++) {
    let s = 0;
    for (let i = 0; i < n; i++) {
      const p = rs[j].p[i], k = j * n + i;
      if (i > 0) { const q = rs[j].p[i - 1]; s += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); }
      pos.set(p, k * 3);
      col.set(rs[j].c[i], k * 3);
      uvs.set(uv(p[0], s, j), k * 2);
    }
  }
  for (let j = 0; j < m - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    if (flip) idx.push(a, b, c, b, d, c);
    else idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (seam) {
    // (a ring that closes on itself: the first and last points are one, so they share a normal)
    const nr = g.getAttribute('normal') as THREE.BufferAttribute;
    for (let j = 0; j < m; j++) {
      const a = j * n, b = a + n - 1, v = new THREE.Vector3(nr.getX(a) + nr.getX(b), nr.getY(a) + nr.getY(b), nr.getZ(a) + nr.getZ(b)).normalize();
      nr.setXYZ(a, v.x, v.y, v.z);
      nr.setXYZ(b, v.x, v.y, v.z);
    }
  }
  return g;
}

/** A flat face from points and triangles, turned to face `want`. */
function face(pts: V3[], cols: RGB[], tris: number[], want: V3, uv?: (p: V3) => [number, number]): THREE.BufferGeometry {
  const P = (i: number): THREE.Vector3 => new THREE.Vector3(...pts[i]);
  let flip = false;
  for (let t = 0; t < tris.length; t += 3) {
    const nrm = P(tris[t + 1]).sub(P(tris[t])).cross(P(tris[t + 2]).sub(P(tris[t])));
    if (nrm.lengthSq() > 1e-12) { flip = nrm.dot(new THREE.Vector3(...want)) < 0; break; }
  }
  if (flip) for (let t = 0; t < tris.length; t += 3) [tris[t + 1], tris[t + 2]] = [tris[t + 2], tris[t + 1]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols.flat(), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(pts.flatMap((p) => (uv ? uv(p) : [0, 0])), 2));
  g.setIndex(tris);
  g.computeVertexNormals();
  return g;
}
/** Turn a surface inside out if its first face does not look toward `want`. */
function orient(g: THREE.BufferGeometry, want: V3): THREE.BufferGeometry {
  const idx = g.index!.array as Uint32Array | Uint16Array, p = g.getAttribute('position');
  const v = (i: number): THREE.Vector3 => new THREE.Vector3(p.getX(idx[i]), p.getY(idx[i]), p.getZ(idx[i]));
  for (let t = 0; t < idx.length; t += 3) {
    const n = v(t + 1).sub(v(t)).cross(v(t + 2).sub(v(t)));
    if (n.lengthSq() < 1e-12) continue;
    if (n.dot(new THREE.Vector3(...want)) < 0) {
      const a = Array.from(idx);
      for (let k = 0; k < a.length; k += 3) [a[k + 1], a[k + 2]] = [a[k + 2], a[k + 1]];
      g.setIndex(a);
      g.computeVertexNormals();
    }
    break;
  }
  return g;
}
/** Closing a convex section with a fan from its middle. */
function fanCap(r: Ring, want: V3, uv?: (p: V3) => [number, number]): THREE.BufferGeometry {
  const n = r.p.length, m: V3 = [0, 0, 0];
  for (const p of r.p) for (let k = 0; k < 3; k++) m[k] += p[k] / n;
  const tris: number[] = [];
  for (let i = 0; i < n; i++) tris.push(n, i, (i + 1) % n);
  return face([...r.p, m], [...r.c, r.c[0]], tris, want, uv);
}
/** Closing the end of a section that is the same on both sides (near half `a`, far half `b`, row by row), strip by strip so its colours stay sharp. */
function pairCap(a: Ring, b: Ring, want: V3, uv?: (p: V3) => [number, number]): THREE.BufferGeometry {
  const n = a.p.length, tris: number[] = [];
  for (let k = 0; k < n - 1; k++) tris.push(k, n + k, k + 1, n + k, n + k + 1, k + 1);
  return face([...a.p, ...b.p], [...a.c, ...b.c], tris, want, uv);
}
/** Closing any simple section lying across x. */
function earCap(r: Ring, want: V3): THREE.BufferGeometry {
  const tri = THREE.ShapeUtils.triangulateShape(r.p.map((p) => new THREE.Vector2(p[2], p[1])), []);
  return face(r.p, r.c, tri.flat(), want);
}
/** Give a geometry the attributes all of a material's pieces share (colour, uv), coloured `c` if it has none. */
function fit(g: THREE.BufferGeometry, c?: RGB): THREE.BufferGeometry {
  const n = g.getAttribute('position').count;
  if (c || !g.getAttribute('color')) {
    const a = new Float32Array(n * 3), k = c ?? [1, 1, 1];
    for (let i = 0; i < n; i++) a.set(k, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  }
  if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (!g.index) g.setIndex([...Array(n).keys()]);
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  return g;
}
/** A straight piece along x with the section `p` (z, y), closed at both ends. */
function bar(p: Profile, x0: number, x1: number, c: RGB, uv?: (x: number, s: number) => [number, number]): THREE.BufferGeometry {
  const ends = (x: number): Ring => ({ p: p.map(([z, y]) => [x, y, z] as V3), c: p.map(() => c) });
  const side = fit(extrude(p, x0, x1, uv ?? (() => [0, 0])), c);
  const g = mergeGeometries([side, fanCap(ends(x0), [-1, 0, 0]), fanCap(ends(x1), [1, 0, 0])]);
  return g;
}
/** A round rod from a to b (r0 at a, r1 at b). */
function rod(a: V3, b: V3, r0: number, r1: number, seg: number, c: RGB, open = true): THREE.BufferGeometry {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
  const g = new THREE.CylinderGeometry(r1, r0, d.length(), seg, 1, open);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return fit(g, c);
}
/** A tube along a path with rounded bends (radius `bend`), like a bent stainless rail. */
function tube(pts: V3[], r: number, bend: number, c: RGB, seg = 8): THREE.BufferGeometry {
  const path = new THREE.CurvePath<THREE.Vector3>(), P = pts.map((p) => new THREE.Vector3(...p));
  let from = P[0];
  for (let i = 1; i < P.length - 1; i++) {
    const a = P[i].clone().sub(P[i - 1]), b = P[i + 1].clone().sub(P[i]);
    const k = Math.min(bend, a.length() / 2, b.length() / 2);
    const p0 = P[i].clone().sub(a.normalize().multiplyScalar(k)), p1 = P[i].clone().add(b.normalize().multiplyScalar(k));
    path.add(new THREE.LineCurve3(from, p0));
    path.add(new THREE.QuadraticBezierCurve3(p0, P[i], p1));
    from = p1;
  }
  path.add(new THREE.LineCurve3(from, P[P.length - 1]));
  return fit(new THREE.TubeGeometry(path, Math.max(8, Math.round(path.getLength() * 18)), r, seg, false), c);
}
const place = (g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0): THREE.BufferGeometry => {
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
};

// ---- the hull's grime, painted in code ----
// One picture over the whole length of the hull (8 mm a texel), so nothing in it repeats: rust-brown runs below the
// fittings, grey scuffs where fenders have rubbed, a faint unevenness in the white. The cockpit and cabin read only its
// clean band at the top (v > 0.88).
const HULL_U = (x: number): number => (x - PLAN.bow) / 8.6;
const STREAKS: [number, number][] = [[MAST, 1], [MAST, -1], [-2.95, 1], [-4.65, 1], [-1.3, 1], [1.3, 1], [-4.65, -1], [-2.95, -1], [-1.25, -1], [0.55, -1], [1.95, 1], [1.95, -1]];
function paintGrime(): THREE.DataTexture {
  const W = 1024, H = 512;
  return laterTexture(W, H, true, [255, 255, 255, 255], function* (data: Uint8Array) {
    const rnd = seeded(41);
    const f = new Float32Array(W * H * 3).fill(1);
    const darken = (i: number, k: number, r: number, g: number, b: number): void => { f[i * 3] *= 1 - k * r; f[i * 3 + 1] *= 1 - k * g; f[i * 3 + 2] *= 1 - k * b; };
    // runs of rust and dirt down from the fittings, each its own length and wander
    for (const [x, s] of STREAKS) for (let n = 0; n < 2; n++) {
      const u0 = HULL_U(x + (rnd() - 0.5) * 0.06) * W, v0 = (s > 0 ? 0.008 : 0.458) * H, len = (0.03 + rnd() * 0.06) * H, w = 1 + rnd() * 2, k = 0.08 + rnd() * 0.14;
      for (let y = 0; y < len; y++) {
        const uc = u0 + Math.sin(y * 0.13 + n * 3) * 0.8 + (wrapNoise(y * 0.05, n, 64, 4, 7) - 0.5) * 3, fade = (1 - y / len) ** 1.3;
        for (let x2 = Math.floor(uc - w - 1); x2 <= uc + w + 1; x2++) {
          const a = Math.max(0, 1 - Math.abs(x2 - uc) / (w + 0.5));
          if (a > 0) darken(((Math.floor(v0 + y) % H) * W + ((x2 + W) % W)), k * a * fade, 0.12, 0.3, 0.55);
        }
      }
    }
    yield;
    // fender scuffs: grey smudges a hand's width high, rubbed along the hull
    for (let n = 0; n < 9; n++) {
      const s = n % 2 ? 1 : -1, uc = (0.12 + rnd() * 0.8) * W, vc = ((s > 0 ? 0 : 0.45) + 0.06 + rnd() * 0.05) * H;
      const rw = ((0.15 + rnd() * 0.25) / 8.6) * W, rh = ((0.025 + rnd() * 0.035) / 4) * H, k = 0.04 + rnd() * 0.07;
      for (let y = Math.floor(vc - rh); y <= vc + rh; y++) for (let x = Math.floor(uc - rw); x <= uc + rw; x++) {
        const d = ((x - uc) / rw) ** 2 + ((y - vc) / rh) ** 2;
        if (d >= 1) continue;
        const scratch = 0.5 + 0.5 * wrapNoise(x * 0.02, y * 0.9, 32, 256, 3);
        darken(((y + H) % H) * W + ((x + W) % W), k * (1 - d) * scratch, 0.9, 0.9, 0.85);
      }
    }
    yield;
    // where the water is on each side, down each column (the sheer rises toward the bow)
    const wlRow = new Float32Array(W);
    for (let x = 0; x < W; x++) wlRow[x] = ((sheer(PLAN.bow + (x / W) * 8.6) + 0.49) / 4) * H;
    for (let y = 0; y < H; y++) {
      if ((y & 15) === 15) yield;
      const clean = y / H > 0.88;
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        let tone = 1 - 0.035 * wrapNoise((x / W) * 12, (y / H) * 6, 12, 6, 11) - 0.012 * wrapNoise((x / W) * 90, (y / H) * 40, 90, 40, 12);
        // the light the water throws up on the gloss just above it: a faint net of brighter lines
        const above = (wlRow[x] + (y > 0.45 * H ? 0.45 * H : 0) - y) / (0.35 * H / 4);
        if (!clean && above > 0 && above < 1) {
          const r1 = 1 - Math.abs(2 * wrapNoise(x / 16 + wrapNoise(x / 40, y / 20, 26, 26, 15) * 2.5, y / 9, 64, 57, 14) - 1);
          const r2 = 1 - Math.abs(2 * wrapNoise(x / 23, y / 7 + wrapNoise(x / 30, y / 30, 34, 17, 17) * 2, 45, 73, 16) - 1);
          tone *= 1 - 0.1 * (1 - above) ** 1.4 * (1 - Math.max(r1 ** 10, r2 ** 10));
        }
        const speck = !clean && wrapNoise(x * 0.5, y * 0.5, 512, 256, 13) > 0.93 ? 0.06 : 0;
        const o = i * 4;
        data[o] = srgbByte(f[i * 3] * tone * (1 - speck));
        data[o + 1] = srgbByte(f[i * 3 + 1] * tone * (1 - speck));
        data[o + 2] = srgbByte(f[i * 3 + 2] * tone * (1 - speck * 1.1));
      }
    }
  });
}

// ---- small fittings ----
/** A stainless stanchion standing `h` from the deck, with its base plate. */
const stanchion = (h: number): THREE.BufferGeometry => fit(lathe([
  [0.0001, 0, 0.5], [0.042, 0, 0.5], [0.043, 0.004, 1], [0.03, 0.009, 1], [0.019, 0.014, 1], [0.019, 0.1, 0.9], [0.014, 0.106, 1],
  [0.0125, 0.11, 1], [0.0125, 0.29, 1], [0.015, 0.3, 1], [0.0125, 0.31, 1], [0.0125, h - 0.02, 1], [0.015, h - 0.01, 1], [0.012, h, 1], [0.0001, h + 0.004, 1],
], 10));
/** A polished winch: base, drum with its grip ribs, the top. */
const winch = (): THREE.BufferGeometry => fit(lathe([
  [0.0001, 0, 0.5], [0.068, 0, 0.4], [0.068, 0.012, 1], [0.06, 0.02, 1], [0.052, 0.026, 0.8], [0.047, 0.035, 1], [0.044, 0.05, 0.75], [0.046, 0.065, 1],
  [0.044, 0.08, 0.75], [0.047, 0.092, 1], [0.054, 0.1, 1], [0.052, 0.11, 0.9], [0.036, 0.116, 1], [0.03, 0.126, 0.6], [0.0001, 0.13, 0.5],
], 18));
/** A deck cleat lying along x, its horn `len` long. */
function cleat(len: number): THREE.BufferGeometry[] {
  const k = len / 0.17, out: THREE.BufferGeometry[] = [];
  const horn = lathe([[0.0001, -0.085, 1], [0.0045, -0.083, 1], [0.0065, -0.075, 1], [0.0075, -0.055, 1], [0.0085, -0.03, 1], [0.0092, 0, 1], [0.0085, 0.03, 1], [0.0075, 0.055, 1], [0.0065, 0.075, 1], [0.0045, 0.083, 1], [0.0001, 0.085, 1]], 12);
  horn.rotateZ(Math.PI / 2);
  horn.scale(k, 1, 1);
  horn.translate(0, 0.034, 0);
  out.push(fit(horn));
  for (const s of [-1, 1]) {
    const leg = lathe([[0.012, 0.002, 0.6], [0.0105, 0.005, 1], [0.0075, 0.012, 1], [0.0065, 0.022, 1], [0.0068, 0.03, 1], [0.0001, 0.032, 1]], 10);
    leg.scale(1.3, 1, 1);
    leg.translate(s * 0.035 * k, 0, 0);
    out.push(fit(leg));
  }
  return out;
}
/** A coil of rope lying flat: `turns` loops, each a little out of line with the last. */
function coil(x: number, y: number, z: number, r: number, turns: number, c: RGB, seed: number, tilt = 0): THREE.BufferGeometry[] {
  const rnd = seeded(seed), out: THREE.BufferGeometry[] = [];
  for (let i = 0; i < turns; i++) {
    const t = new THREE.TorusGeometry(r * (0.92 + rnd() * 0.16), 0.0065, 4, 22);
    t.rotateX(Math.PI / 2 + (rnd() - 0.5) * 0.12);
    t.rotateZ((rnd() - 0.5) * 0.12 + tilt);
    t.translate(x + (rnd() - 0.5) * 0.02, y + 0.007 + i * 0.006, z + (rnd() - 0.5) * 0.02);
    out.push(fit(t, mul(c, 0.9 + rnd() * 0.15)));
  }
  return out;
}

/** The sailing boat of the close-up. */
export function createCatchSailboat(): CatchBoat {
  const group = new THREE.Group();
  const rnd = seeded(19);
  const gloss: THREE.BufferGeometry[] = [], skid: THREE.BufferGeometry[] = [], teak: THREE.BufferGeometry[] = [], steel: THREE.BufferGeometry[] = [];
  const spar: THREE.BufferGeometry[] = [], cloth: THREE.BufferGeometry[] = [], dark: THREE.BufferGeometry[] = [];

  // stations along the hull: close together toward the bow, where its shape changes fastest, and round the stern
  const xs: number[] = [];
  for (let i = 0; i <= 28; i++) xs.push(PLAN.bow + (PLAN.bowFrom - PLAN.bow) * (i / 28) ** 1.45);
  xs.push(-1.0, -0.5, 0, 0.4, 0.8);
  for (let i = 1; i <= 10; i++) xs.push(0.8 + (PLAN.stern - 0.8) * (i / 10));

  // ---- the hull: glossy white, the blue stripe under the rail, a thin blue boot stripe, antifouling below ----
  const hullRing = (x: number, s: number): Ring => {
    const h = half(x), sh = sheer(x), top = sh - 0.03, yb = keelY(x), dw = Math.min(0.035, h * 0.5);
    // (the topsides flare: in at the water by dw, at most 5 cm, so the water meets them where it expects)
    const inAt = (y: number): number => dw * Math.max(0, (top - y) / (top - WL)) ** 1.6;
    const grime = 0.5 + 0.5 * Math.sin(x * 2.1 + s) * Math.sin(x * 0.7 + 1.3);
    const dirty = (k: number): RGB => [GEL[0] * (1 - 0.04 * k), GEL[1] * (1 - 0.06 * k), GEL[2] * (1 - 0.11 * k)];
    const r: Ring = { p: [], c: [] };
    const at = (d: number, y: number, c: RGB): void => {
      r.p.push([warp(x, y), y, edgeZ(x, s) + s * d]);
      r.c.push(c);
    };
    const side = (y: number, c: RGB): void => at(inAt(y), y, c);
    side(top, GEL);
    side(sh - 0.064, GEL);
    side(sh - 0.066, BLUE);
    side(sh - 0.115, BLUE);
    side(sh - 0.164, BLUE);
    side(sh - 0.166, GEL);
    for (let k = 1; k <= 3; k++) side(mix(sh - 0.166, WL + 0.106, k / 4), k === 3 ? dirty(0.3 * grime) : GEL);
    side(WL + 0.106, dirty(0.5 * grime));
    side(WL + 0.104, BOOT);
    side(WL + 0.076, BOOT);
    side(WL + 0.074, dirty(0.8 * grime + 0.2));
    side(WL + 0.036, dirty(grime + 0.4));
    side(WL + 0.034, mul(ANTI, 1.25));
    side(WL, ANTI);
    for (let k = 1; k <= 9; k++) {
      const a = (k / 9) * (Math.PI / 2);
      at(h - (h - dw) * Math.cos(a) ** 0.72, WL - (WL - yb) * Math.sin(a) ** 0.72, ANTI);
    }
    return r;
  };
  for (const s of [1, -1]) {
    const rs = xs.map((x) => hullRing(x, s));
    gloss.push(loft(rs, s < 0, (x, d) => [HULL_U(x), (s > 0 ? 0 : 0.45) + d / 4]));
  }
  {
    // the transom, and the stripes carried round it
    const x = PLAN.stern;
    gloss.push(pairCap(hullRing(x, 1), hullRing(x, -1), [1, 0, -0.1], (p) => [HULL_U(p[0]), 0.4 + (sheer(x) - p[1]) / 4]));
  }
  // the keel and the rudder, under the water
  {
    const foil = (y: number, x0: number, chord: number, thick: number): Ring => {
      const r: Ring = { p: [], c: [] };
      for (let i = 0; i <= 16; i++) {
        const a = (i / 16) * Math.PI * 2, t = (1 - Math.cos(a)) / 2; // 0 at the leading edge, 1 at the trailing
        const w = thick * chord * 2.6 * Math.sqrt(t) * (1 - t) * (1 + 0.3 * (1 - t)) * (a < Math.PI ? 1 : -1);
        r.p.push([x0 + t * chord, y, ZC + w]);
        r.c.push(ANTI);
      }
      return r;
    };
    const keel = [foil(-0.95, -2.95, 1.05, 0.11), foil(-1.25, -2.8, 0.92, 0.12), foil(-1.6, -2.62, 0.75, 0.13)];
    gloss.push(loft(keel, true, () => [0.5, 0.93], true), fanCap(keel[2], [0, -1, 0]));
    const rud = [foil(-0.62, 1.6, 0.34, 0.1), foil(-1.0, 1.63, 0.3, 0.1), foil(-1.32, 1.68, 0.22, 0.1)];
    gloss.push(loft(rud, true, () => [0.5, 0.93], true), fanCap(rud[2], [0, -1, 0]));
  }
  // a half-round stainless rubbing strip where the deck meets the hull, the hull's widest point
  for (const s of [1, -1]) {
    const rs = xs.map((x): Ring => {
      const prof: [number, number][] = [[0, -0.036], [-0.006, -0.038], [-0.01, -0.043], [-0.01, -0.048], [-0.006, -0.053], [0, -0.055]];
      return { p: prof.map(([d, h]) => [warp(x, sheer(x) + h), sheer(x) + h, edgeZ(x, s) + s * d] as V3), c: prof.map(() => [1, 1, 1] as RGB) };
    });
    steel.push(loft(rs, s < 0, () => [0, 0]));
  }

  // ---- the deck: teak toe rails, and teak planks with black seams running along the sides ----
  const deckXs = [...new Set([...xs, XC1 - 0.001, XC1, XC0, XC0 + 0.001, XA - 0.001, XA, XB, XB + 0.001,
    ...[0, 0.15, 0.35, 0.6, 0.85, 1].flatMap((t) => [XA + RC * t * t, XB - RC * t * t])])].sort((a, b) => a - b);
  for (const s of [1, -1]) {
    // (what every station needs, worked out once)
    const E = deckXs.map((x) => edgeZ(x, s)), SL = deckXs.map(slant), SH = deckXs.map(sheer);
    const DI = deckXs.map((x, j) => (s * (innerZ(x, s) - E[j])) / SL[j]);
    const pt = (j: number, d: number, y: number): V3 => [warp(deckXs[j], y), y, E[j] + s * d * SL[j]];
    const dy = (j: number, d: number): number => SH[j] - 0.022 + 0.02 * Math.min(1, d / 0.9);
    // the toe rail: 4 cm of teak, its top the top of the side, rounded over on both edges
    const prof: [number, number][] = [[0.04, -0.03], [0.04, -0.012], [0.037, -0.004], [0.03, 0], [0.01, 0], [0.003, -0.004], [0, -0.012], [0, -0.034]];
    const rs = deckXs.map((_, j): Ring => ({ p: prof.map(([d, h]) => pt(j, d, SH[j] + h)), c: prof.map(() => mul([1, 1, 1], 0.92)) }));
    teak.push(loft(rs, s < 0, (x, d) => [x / 3 + (s > 0 ? 0.13 : 0.61), d / 1.5 + 0.2]));
    // planks parallel to the edge, each its own colour and grain, cut off where the cockpit, the cabin or the middle stops them,
    // on a black layer that shows in the seams (it reaches in under the cabin's foot, but stops short of the cockpit's edge)
    const P = 0.052, G = 0.006, D0 = 0.04;
    const black: RGB = [0.03, 0.03, 0.03];
    teak.push(loft(deckXs.map((x, j): Ring => {
      const d = DI[j] + (x >= XA && x <= XB ? -0.002 : 0.03);
      return { p: [pt(j, d, dy(j, d) - 0.005), pt(j, D0, dy(j, D0) - 0.005)], c: [black, black] };
    }), s < 0, () => [0, 0]));
    const widest = Math.max(...DI);
    for (let k = 0; D0 + k * P < widest; k++) {
      const a = D0 + k * P + G / 2, b = D0 + (k + 1) * P - G / 2;
      const first = DI.findIndex((d) => d > a + 0.002);
      if (first < 0) continue;
      let last = first;
      for (let j = first; j < DI.length; j++) if (DI[j] > a + 0.002) last = j;
      const tint = 0.72 + rnd() * 0.3, ou = rnd() * 10, ov = rnd() * 10, c: RGB = [tint * 0.86, tint * 0.9, tint * 0.98]; // (bare teak, going silver)
      const rs: Ring[] = [];
      for (let j = Math.max(0, first - 1); j <= Math.min(deckXs.length - 1, last + 1); j++) {
        const lim = DI[j] + (b > DI[j] - 0.003 ? 0.025 : 0);
        const bb = Math.min(b, lim), aa = Math.min(a, bb);
        // (where the plank has run out it shrinks to nothing, edges and all)
        const e = Math.min(0.002, (bb - aa) / 3), sink = Math.min(0.004, (bb - aa) * 2);
        rs.push({ p: [pt(j, bb, dy(j, bb) - sink), pt(j, bb - e, dy(j, bb)), pt(j, aa + e, dy(j, aa)), pt(j, aa, dy(j, aa) - sink)], c: [c, c, c, c] });
      }
      teak.push(loft(rs, s < 0, (x, d) => [x / 3 + ou, d / 1.5 + ov]));
    }
  }
  // a teak cap across the top of the transom
  {
    const x = PLAN.stern, y = sheer(x);
    const g = bar(roundRect(-0.045, y - 0.034, 0, y, 0.008, 2), zN(x) + 0.02, zF(x) - 0.02, [0.85, 0.85, 0.85], (u, v) => [u / 3 + 0.4, v / 1.5]);
    g.rotateY(-Math.PI / 2);
    // (built along x, then turned to run across: its section's z became x)
    teak.push(place(g, warp(x, y), 0, 0));
  }

  // ---- the cockpit: one white moulding, the near side straight down to the floor, a seat and its backrest on the far side ----
  const cockRing = (x: number): Ring => {
    const sh = sheer(x), top = sh - 0.02, w = wallN(x), sf = seatF(x), ci = coamIn(x), co = ci + 0.06, seat = sh - 0.15, ct = sh + 0.2;
    const r: Ring = { p: [], c: [] };
    const at = (z: number, y: number, c: RGB = GEL): void => { r.p.push([x, y, z]); r.c.push(c); };
    const arcAt = (cz: number, cy: number, rad: number, a0: number, a1: number, n: number, c: RGB = GEL): void => {
      for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; at(cz + rad * Math.cos(a), cy + rad * Math.sin(a), c); }
    };
    arcAt(w - 0.03, top - 0.03, 0.03, Math.PI / 2, 0, 4);
    arcAt(w + 0.05, SOLE + 0.05, 0.05, Math.PI, Math.PI * 1.5, 4);
    const sole = mul(GEL, 0.42);
    for (let k = 1; k <= 3; k++) at(mix(w + 0.05, sf - 0.05, k / 4), SOLE, sole);
    arcAt(sf - 0.05, SOLE + 0.05, 0.05, Math.PI * 1.5, Math.PI * 2, 4);
    arcAt(sf + 0.03, seat - 0.03, 0.03, Math.PI, Math.PI / 2, 3);
    arcAt(ci - 0.03, seat + 0.03, 0.03, Math.PI * 1.5, Math.PI * 2, 3);
    arcAt(ci + 0.03, ct - 0.03, 0.03, Math.PI, 0, 6);
    arcAt(co + 0.012, top + 0.012, 0.012, Math.PI, Math.PI * 1.5, 2);
    return r;
  };
  const cockXs = deckXs.filter((x) => x >= XA && x <= XB);
  const cock = cockXs.map(cockRing);
  gloss.push(loft(cock, true, (x, d) => [x / 8.6, 0.9 + d / 60]), earCap(cock[0], [1, 0, 0]), earCap(cock[cock.length - 1], [-1, 0, 0]));
  // a teak cap along the top of the far coaming, as on most boats of her age
  {
    const capAt = (x: number): Ring => {
      const ci = coamIn(x), ct = sheer(x) + 0.2, p = roundRect(ci - 0.008, ct - 0.014, ci + 0.068, ct + 0.012, 0.01, 2);
      return { p: p.map(([z, y]) => [x, y, z] as V3), c: p.map(() => [0.95, 0.92, 0.9] as RGB) };
    };
    const rs = cockXs.map(capAt);
    rs.forEach((r) => { r.p.push(r.p[0]); r.c.push(r.c[0]); });
    teak.push(loft(rs, false, (x, d) => [x / 3 + 0.37, d / 1.5 + 0.71], true), fanCap(capAt(XA), [-1, 0, 0]), fanCap(capAt(XB), [1, 0, 0]));
  }
  // the floor: teak planks with dark gaps between them (the sole under them is in shadow)
  {
    // (laid like the deck: narrow black seams, a dark brown layer under them all that shows round the edge)
    const z0 = 0.2, n = 19, w = 0.085, gap = 0.007;
    teak.push(loft(cockXs.map((x): Ring => ({ p: [[x, FLOOR - 0.006, seatF(x) - 0.035], [x, FLOOR - 0.006, wallN(x) + 0.035]], c: [[0.17, 0.095, 0.05], [0.17, 0.095, 0.05]] })), false, () => [0, 0]));
    // (a board all round the edge, following the walls, that the planks stop against)
    const edge: RGB = [0.72, 0.74, 0.77], y = FLOOR - 0.0025;
    const board = (from: (x: number) => number, to: (x: number) => number): void => {
      teak.push(loft(cockXs.map((x): Ring => ({ p: [[x, y, Math.max(from(x), to(x))], [x, y, Math.min(from(x), to(x))]], c: [edge, edge] })), false, (x, d) => [x / 3 + 0.21, d / 1.5 + 0.33]));
    };
    board((x) => wallN(x) - 0.005, (x) => wallN(x) + 0.128);
    board((x) => seatF(x) + 0.005, (x) => seatF(x) - 0.1);
    for (const [x0, x1] of [[XA, XA + 0.13], [XB - 0.13, XB]]) {
      const end = (x: number): Ring => ({ p: [[x, y - 0.001, seatF(x)], [x, y - 0.001, wallN(x)]], c: [edge, edge] });
      teak.push(loft([end(x0), end((x0 + x1) / 2), end(x1)], false, (x, d) => [d / 3 + 0.4, x / 1.5]));
    }
    const gx: number[] = [];
    for (let x = XA + 0.1; x <= XB - 0.1; x += 0.02) gx.push(x);
    const gw = gx.map(wallN), gs = gx.map(seatF);
    for (let k = 0; k < n; k++) {
      const a = z0 + k * (w + gap), b = a + w;
      let x0 = XB, x1 = XA;
      gx.forEach((x, i) => { if (a > gw[i] + 0.055 && b < gs[i] - 0.055) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); } });
      if (x1 - x0 < 0.3) continue;
      const t = 0.75 + rnd() * 0.25, ou = rnd() * 10, ov = rnd() * 10;
      teak.push(bar(roundRect(a, FLOOR - 0.03, b, FLOOR, 0.004, 2), x0, x1, [t * 0.86, t * 0.88, t * 0.92], (x, d) => [x / 3 + ou, d / 1.5 + ov]));
    }
  }
  // the blue cushions on the far seat, piped, a little gap between the two
  for (const [x0, x1] of [[XA + 0.16, -0.18], [-0.16, XB - 0.22]]) {
    const xs2: number[] = [];
    for (let i = 0; i <= 8; i++) xs2.push(mix(x0, x1, i / 8));
    const ring = (x: number): Ring => {
      const p = roundRect(seatF(x) + 0.012, sheer(x) - 0.15, coamIn(x) - 0.008, sheer(x) - 0.08, 0.028, 3);
      return { p: p.map(([z, y]) => [x, y, z] as V3), c: p.map(() => BLUE) };
    };
    const rs = xs2.map(ring);
    rs.forEach((r) => r.p.push(r.p[0]) && r.c.push(r.c[0]));
    cloth.push(loft(rs, false, () => [0, 0], true), fanCap(ring(x0), [-1, 0, 0]), fanCap(ring(x1), [1, 0, 0]));
  }

  // ---- the cabin: a low white trunk, its sides leaning in, gloss round a non-skid top, dark windows ----
  // (its ends are rounded over like its edges: near each end the whole section draws in, by the most at the end itself)
  const RF = 0.09, RA = 0.035;
  const drawIn = (d: number, r: number): number => (d >= r ? 0 : r - Math.sqrt(Math.max(0, r * r - (r - Math.max(0, d)) ** 2)));
  const cabXs: number[] = [];
  for (let k = 0; k <= 4; k++) cabXs.push(XC0 - RA * (1 - Math.sin((k / 4) * (Math.PI / 2))));
  for (let i = 1; i <= 13; i++) cabXs.push(mix(XC0 - RA, XC1 + RF, i / 13));
  for (let k = 3; k >= 0; k--) cabXs.push(XC1 + RF * (1 - Math.sin((k / 4) * (Math.PI / 2))));
  const cabRing = (x: number, s: number): Ring => {
    // half the section, from the foot on side s up over the edge to the middle of the top
    const c = drawIn(x - XC1, RF) + drawIn(XC0 - x, RA);
    const hw = hc(x) - c, base = sheer(x) - 0.03, top0 = cabTop(x), top = top0 - c, lean = 0.06, z = (d: number): number => ZC - s * d;
    // (the front leans back: the top drawn aft over the last stretch, never so fast that the top folds under itself)
    const rake = 0.16 * clamp((XC1 + 0.6 - x) / 0.35, 0, 1);
    const r: Ring = { p: [], c: [] };
    const at = (d: number, y: number): void => { r.p.push([x + rake * clamp((y - base) / (top0 - base), 0, 1.1), y, z(d)]); r.c.push(GEL); };
    for (let k = 0; k <= 3; k++) at(hw - (lean * k) / 4, mix(base, top - 0.05, k / 4));
    for (let k = 0; k <= 4; k++) { const a = (k / 4) * (Math.PI / 2); at(hw - lean - 0.05 + 0.05 * Math.cos(a), top - 0.05 + 0.05 * Math.sin(a)); }
    at(hw - lean - 0.12, top + 0.004);
    for (let k = 1; k <= 3; k++) { const d = mix(hw - lean - 0.12, 0, k / 3); at(d, top + 0.04 * (1 - (d / hw) ** 2)); }
    return r;
  };
  {
    const near = cabXs.map((x) => cabRing(x, 1)), far = cabXs.map((x) => cabRing(x, -1));
    const part = (rs: Ring[], i0: number, i1: number): Ring[] => rs.map((r) => ({ p: r.p.slice(i0, i1 + 1), c: r.c.slice(i0, i1 + 1) }));
    const n = near[0].p.length, B = 9; // (points 0..B are the gloss sides and their border, the rest the non-skid top)
    for (const [rs, s] of [[near, 1], [far, -1]] as [Ring[], number][]) {
      gloss.push(loft(part(rs, 0, B), s < 0, (x, d) => [x / 8.6, 0.92 + d / 60]));
      skid.push(loft(part(rs, B, n - 1), s < 0, (x, d) => [x / 0.37, d / 0.29]));
    }
    // the faces at both ends: aft, where the companionway is, and the front
    for (const [j, want] of [[0, [1, 0, 0]], [cabXs.length - 1, [-1, 0, 0.0]]] as [number, V3][]) gloss.push(pairCap(near[j], far[j], want, () => [0.5, 0.93]));
    // the windows: long, dark, their front ends swept back like the cabin's front; made row by row on the curve of the side
    for (const s of [1, -1]) {
      const xa = -2.62, xb = -4.05, t0 = 0.36, t1 = 0.74, rr = 0.05, rt = 0.14;
      const rows: Ring[] = [];
      for (let i = 0; i <= 8; i++) {
        const t = mix(t0, t1, i / 8), k = (t - t0) / (t1 - t0), e = Math.min(t - t0, t1 - t) / rt;
        const pull = e < 1 ? rr * (1 - Math.sqrt(Math.max(0, 1 - (1 - e) ** 2))) : 0;
        const x0 = mix(xb, xb + 0.2, k) + pull, x1 = mix(xa, xa - 0.06, k) - pull, r: Ring = { p: [], c: [] };
        for (let j = 0; j <= 14; j++) {
          const x = mix(x0, x1, j / 14), y = mix(sheer(x) - 0.03, cabTop(x) - 0.05, t);
          r.p.push([x, y, ZC - s * (hc(x) - 0.06 * t + 0.004)]);
          r.c.push([1, 1, 1]);
        }
        rows.push(r);
      }
      dark.push(orient(loft(rows, false, () => [0, 0]), [0, 0.1, -s]));
    }
  }
  // the companionway: teak washboards in a white frame, the sliding hatch over it, its garage, and the hatch's smoked top
  {
    const top = cabTop(XC0), base = sheer(XC0) - 0.02;
    for (let k = 0; k < 3; k++) {
      const y0 = base + 0.03 + k * ((top - base - 0.05) / 3), y1 = y0 + (top - base - 0.05) / 3 - 0.006;
      const wd = 0.25 - 0.012 * k;
      const g = bar(roundRect(ZC - wd, y0, ZC + wd, y1, 0.006, 2), XC0 - 0.005, XC0 + 0.016, [0.9, 0.9, 0.9], (x, d) => [d / 1.5 + k * 0.3, x / 3 + 0.2]);
      teak.push(g);
    }
    gloss.push(bar(roundRect(ZC - 0.31, base, ZC - 0.26, top - 0.03, 0.012, 2), XC0 - 0.005, XC0 + 0.03, GEL), bar(roundRect(ZC + 0.26, base, ZC + 0.31, top - 0.03, 0.012, 2), XC0 - 0.005, XC0 + 0.03, GEL));
    // two instruments on the bulkhead, where he can see them from the tiller
    for (const z of [ZC - 0.47, ZC + 0.47]) {
      gloss.push(bar(roundRect(z - 0.065, 0.19, z + 0.065, 0.33, 0.018, 2), XC0 - 0.005, XC0 + 0.012, mul(GEL, 0.35)));
      dark.push(bar(roundRect(z - 0.05, 0.205, z + 0.05, 0.315, 0.008, 2), XC0, XC0 + 0.016, [1, 1, 1]));
    }
    const hy = top + 0.04;
    gloss.push(bar(roundRect(ZC - 0.34, hy - 0.03, ZC + 0.34, hy + 0.045, 0.022, 3), -2.98, XC0 + 0.04, GEL));
    dark.push(bar(roundRect(ZC - 0.28, hy + 0.04, ZC + 0.28, hy + 0.049, 0.004, 2), -2.92, XC0 - 0.01, [1, 1, 1]));
    gloss.push(bar(roundRect(ZC - 0.4, hy - 0.04, ZC + 0.4, hy + 0.075, 0.04, 3), -3.16, -2.96, GEL));
    // teak handrails along the top, on their feet
    for (const s of [1, -1]) {
      const z = ZC - s * 0.58;
      teak.push(bar(roundRect(z - 0.016, cabTop(-3.4) + 0.075, z + 0.016, cabTop(-3.4) + 0.105, 0.012, 2), -4.05, -2.55, [0.9, 0.9, 0.9], (x, d) => [x / 3 + s, d / 1.5]));
      for (let x = -2.6; x >= -4.0; x -= 0.35) teak.push(bar(roundRect(z - 0.014, cabTop(x) + 0.02, z + 0.014, cabTop(-3.4) + 0.08, 0.005, 1), x - 0.03, x + 0.03, [0.85, 0.85, 0.85]));
    }
    // rope clutches and a winch each side of the hatch, the halyards led aft to them from the foot of the mast
    for (const s of [1, -1]) {
      for (let k = 0; k < 3; k++) {
        const z = ZC - s * (0.4 + k * 0.05), y = cabTop(-2.45) + 0.03;
        dark.push(bar(roundRect(z - 0.02, y - 0.02, z + 0.02, y + 0.035, 0.01, 2), -2.56, -2.42, [1, 1, 1]));
        dark.push(bar(roundRect(z - 0.012, y + 0.035, z + 0.012, y + 0.05, 0.005, 1), -2.55, -2.47, [1, 1, 1]));
        const c = [ROPE, ROPE_B, ROPE_R][(k + (s > 0 ? 0 : 1)) % 3];
        cloth.push(rod([MAST + 0.1, cabTop(MAST) + 0.06, ZC - s * (0.06 + k * 0.03)], [-2.57, y + 0.01, z], 0.0055, 0.0055, 5, c));
        cloth.push(rod([-2.41, y + 0.01, z], [-2.3, cabTop(-2.3) + 0.01, z - s * 0.02], 0.0055, 0.0055, 5, c));
      }
      steel.push(place(winch(), -2.55, cabTop(-2.55) + 0.02, ZC - s * 0.66));
      cloth.push(...coil(-2.75, cabTop(-2.75) + 0.035, ZC - s * 0.4, 0.11, 5, s > 0 ? ROPE_B : ROPE, 60 + s));
    }
  }

  // ---- the far side of the cockpit: a winch on a pad on the coaming, its sheet led forward and the tail hung on it; the rod holder ----
  {
    const x = -1.15, z = coamIn(x) + 0.03, y = sheer(x) + 0.2;
    gloss.push(bar(roundRect(z - 0.08, y - 0.06, z + 0.08, y + 0.016, 0.025, 3), x - 0.11, x + 0.11, GEL));
    steel.push(place(winch(), x, y + 0.015, z));
    cloth.push(rod([x - 0.05, y + 0.06, z + 0.03], [-2.2, deckY(-2.2, 0.2) + 0.008, zF(-2.2) - 0.2], 0.006, 0.006, 5, ROPE_B));
    cloth.push(rod([-2.2, deckY(-2.2, 0.2) + 0.008, zF(-2.2) - 0.2], [-3.6, deckY(-3.6, 0.15) + 0.008, zF(-3.6) - 0.15], 0.006, 0.006, 5, ROPE_B));
    // the tail, coiled and hung on the winch: loops of a hand's span hanging down the inside of the coaming
    const r2 = seeded(5);
    for (let i = 0; i < 8; i++) {
      const R = 0.085 + r2() * 0.025, t = new THREE.TorusGeometry(R, 0.0065, 4, 26);
      t.scale(1, 1.55, 1);
      t.rotateZ((r2() - 0.5) * 0.3);
      t.rotateY((r2() - 0.5) * 0.25);
      t.translate(x + (r2() - 0.5) * 0.04, y + 0.12 - R * 1.55, z - 0.07 - i * 0.007);
      cloth.push(fit(t, mul(ROPE_B, 0.85 + r2() * 0.25)));
    }
  }
  // (toward the bow from him: seen from off the boat, one further aft stands right behind his hat)
  const holder = new THREE.Vector3(-0.65, deckY(-0.65, 0.2) - 0.2, zF(-0.65) - 0.2 * slant(-0.65));
  {
    const g = lathe([
      [0.0001, -0.21, 0.02], [0.0225, -0.21, 0.02], [0.0225, -0.09, 0.08], [0.0225, -0.03, 0.35], [0.023, -0.008, 0.8], [0.0245, 0.0025, 1],
      [0.028, 0.0048, 1], [0.036, 0.0052, 1], [0.043, 0.0044, 1], [0.0465, 0.0026, 1], [0.0478, 0.0004, 0.9], [0.047, -0.0015, 0.25], [0.044, -0.003, 0.05],
    ], 24);
    steel.push(place(fit(g), holder.x, holder.y + 0.2, holder.z));
  }

  // ---- the stern: the tiller over the aft deck, cleats with their lines made up, the pushpit ----
  {
    const hx = 2.0, hy = deckY(hx, 1) + 0.005;
    steel.push(place(fit(lathe([[0.0001, 0, 1], [0.06, 0, 0.6], [0.06, 0.012, 1], [0.04, 0.02, 1], [0.04, 0.1, 1], [0.03, 0.11, 1], [0.0001, 0.115, 1]], 14)), hx, hy, ZC));
    // a laminated tiller, deeper at the rudder head, rising a little to its grip
    const tx: number[] = [];
    for (let i = 0; i <= 10; i++) tx.push(mix(0.78, hx + 0.05, i / 10));
    const ring = (x: number): Ring => {
      const t = (x - 0.78) / (hx + 0.05 - 0.78), yc = hy + 0.1 + 0.17 * (1 - t) ** 1.3, hh = mix(0.016, 0.03, t), ww = mix(0.013, 0.017, t);
      const p = roundRect(ZC - ww, yc - hh, ZC + ww, yc + hh, Math.min(ww, hh) * 0.8, 2);
      return { p: [...p, p[0]].map(([z, y]) => [x, y, z] as V3), c: [...p, p[0]].map(() => [0.85, 0.82, 0.8] as RGB) };
    };
    const rs = tx.map(ring);
    teak.push(loft(rs, false, (x, d) => [x / 3 + 0.7, d / 1.5 + 0.3], true), fanCap({ p: rs[0].p.slice(0, -1), c: rs[0].c.slice(0, -1) }, [-1, 0.3, 0]), fanCap({ p: rs[10].p.slice(0, -1), c: rs[10].c.slice(0, -1) }, [1, 0, 0]));
    // a black extension folded along it
    dark.push(rod([0.86, hy + 0.1 + 0.17 * 0.93 ** 1.3 + 0.03, ZC + 0.03], [1.7, hy + 0.13, ZC + 0.03], 0.008, 0.008, 6, [1, 1, 1], false));
    // cleats on the quarters, mooring lines made up on them, the ends coiled beside
    for (const s of [1, -1]) {
      const x = 1.95, z = edgeZ(x, s) + s * 0.13, y = deckY(x, 0.13);
      for (const g of cleat(0.17)) steel.push(place(g, x, y, z));
      for (const k of [-1, 1]) {
        const t = new THREE.TorusGeometry(0.06, 0.007, 4, 16, Math.PI);
        t.scale(1, 0.32, 1);
        t.rotateX(-Math.PI / 2);
        t.rotateY(k * 0.5);
        t.translate(x, y + 0.04, z);
        cloth.push(fit(t, mul(ROPE, 0.9)));
      }
      cloth.push(...coil(2.07, deckY(2.07, 0.36), edgeZ(2.07, s) + s * 0.36, 0.085, 4, ROPE, 80 + s, 0.05));
    }
  }

  // a swimming ladder folded up against the transom
  {
    const zl = ZC + 0.32, x = (y: number): number => warp(PLAN.stern, y) + 0.025;
    for (const dz of [-0.14, 0.14]) steel.push(tube([[x(sheer(PLAN.stern)) - 0.08, sheer(PLAN.stern) + 0.012, zl + dz], [x(sheer(PLAN.stern)), sheer(PLAN.stern) + 0.012, zl + dz], [x(-0.36), -0.36, zl + dz]], 0.01, 0.04, [1, 1, 1], 6));
    for (const y of [-0.1, -0.22, -0.34]) steel.push(rod([x(y), y, zl - 0.14], [x(y), y, zl + 0.14], 0.012, 0.012, 6, [1, 1, 1], false));
  }
  // ---- stainless: the pushpit, the pulpit, stanchions and lifelines, with an open gate where he stands ----
  const rail = 0.6;
  const deckAt = (x: number, s: number, d: number): V3 => onSide(x, s, d, deckY(x, d));
  const topOf = (x: number, s: number, d: number): V3 => { const p = deckAt(x, s, d); return [p[0], p[1] + rail, p[2]]; };
  {
    const L = (x: number, s: number, y: number): V3 => { const p = deckAt(x, s, 0.075); return [p[0], p[1] + y, p[2]]; };
    const st = PLAN.stern - 0.09;
    steel.push(tube([L(1.72, 1, 0), L(1.72, 1, rail), L(st, 1, rail), L(st, -1, rail), L(1.55, -1, rail), L(1.55, -1, 0)], 0.0125, 0.14, [1, 1, 1]));
    steel.push(tube([L(1.72, 1, 0.32), L(st, 1, 0.32), L(st, -1, 0.32), L(1.55, -1, 0.32)], 0.01, 0.14, [1, 1, 1]));
    for (const z of [ZC - 0.35, ZC + 0.35]) steel.push(rod([st + 0.005, deckY(st, 0.5), z], [st, deckY(st, 0.5) + rail, z], 0.0125, 0.0125, 8, [1, 1, 1]));
    const bx = -5.2, tip: V3 = [warp(PLAN.bow + 0.05, rail + sheer(PLAN.bow)), rail + sheer(PLAN.bow) - 0.02, ZC];
    steel.push(tube([L(bx, 1, 0), L(bx, 1, rail), L(-5.75, 1, rail), tip, L(-5.75, -1, rail), L(bx, -1, rail), L(bx, -1, 0)], 0.0125, 0.18, [1, 1, 1]));
    steel.push(rod([warp(PLAN.bow + 0.12, sheer(PLAN.bow)), sheer(PLAN.bow) - 0.02, ZC], tip, 0.0125, 0.0125, 8, [1, 1, 1]));
  }
  const posts: [number, number][] = [[-4.65, 1], [-2.95, 1], [-1.3, 1], [1.3, 1], [-4.65, -1], [-2.95, -1], [-1.25, -1], [0.55, -1]];
  for (const [x, s] of posts) {
    const p = deckAt(x, s, 0.075);
    steel.push(place(stanchion(rail), p[0], p[1], p[2]));
  }
  // the gate stanchions are braced, the wires ending at them
  for (const x of [-1.3, 1.3]) {
    const p = deckAt(x, 1, 0.075), f = deckAt(x - Math.sign(x) * 0.32, 1, 0.08);
    steel.push(rod([p[0], p[1] + 0.38, p[2]], f, 0.009, 0.009, 6, [1, 1, 1]));
  }
  const wire = (xa: number, xb: number, s: number, ya: number, yb: number): void => {
    const a = deckAt(xa, s, 0.075), b = deckAt(xb, s, 0.075);
    steel.push(rod([a[0], a[1] + ya, a[2]], [b[0], b[1] + yb, b[2]], 0.0035, 0.0035, 4, [0.85, 0.85, 0.85]));
  };
  for (const y of [0.3, rail - 0.01]) {
    for (const [a, b] of [[-5.2, -4.65], [-4.65, -2.95], [-2.95, -1.3], [1.3, 1.72]]) wire(a, b, 1, y, y);
    for (const [a, b] of [[-5.2, -4.65], [-4.65, -2.95], [-2.95, -1.25], [-1.25, 0.55], [0.55, 1.55]]) wire(a, b, -1, y, y);
  }

  // ---- the rig: mast, spreaders, boom, the sail under its cover, the furled headsail, the wires ----
  const foot = cabTop(MAST) + 0.035, head = 9.1;
  {
    const m = lathe([[0.0001, 0, 1], [0.085, 0, 0.6], [0.085, 0.05, 1], [0.068, 0.07, 1], [0.065, 0.1, 1], [0.065, head - foot - 0.5, 1], [0.05, head - foot - 0.05, 1], [0.03, head - foot, 1], [0.0001, head - foot + 0.01, 1]], 14);
    m.scale(1.3, 1, 1);
    spar.push(place(fit(m, SPAR), MAST, foot, ZC));
    steel.push(place(fit(lathe([[0.0001, -0.01, 1], [0.12, -0.01, 0.5], [0.12, 0.012, 1], [0.0001, 0.015, 1]], 16)), MAST, foot - 0.005, ZC));
  }
  const sy = 4.9, spread = 0.8;
  for (const s of [1, -1]) spar.push(rod([MAST + 0.02, sy, ZC], [MAST + 0.1, sy + 0.05, ZC - s * spread], 0.022, 0.012, 6, SPAR, false));
  const bY = (x: number): number => mix(foot + 0.82, foot + 0.9, (x - MAST) / (BOOM_END - MAST));
  {
    const bxs = [MAST + 0.09, BOOM_END];
    const rs = bxs.map((x): Ring => { const p = roundRect(ZC - 0.035, bY(x) - 0.065, ZC + 0.035, bY(x) + 0.055, 0.03, 3); return { p: [...p, p[0]].map(([z, y]) => [x, y, z] as V3), c: [...p, p[0]].map(() => SPAR) }; });
    spar.push(loft(rs, false, () => [0, 0], true));
    spar.push(bar(roundRect(ZC - 0.04, bY(BOOM_END) - 0.07, ZC + 0.04, bY(BOOM_END) + 0.06, 0.03, 2), BOOM_END - 0.07, BOOM_END + 0.02, mul(SPAR, 0.45)));
    // the stowed sail's cover: fuller at the mast, sagging between its ties, its end rounded over the boom
    const cx: number[] = [];
    for (let i = 0; i <= 40; i++) cx.push(mix(MAST + 0.13, BOOM_END - 0.16, i / 40));
    const cover = cx.map((x): Ring => {
      const t = (x - cx[0]) / (cx[40] - cx[0]), end = Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.93) / 0.07) ** 2)) * 0.85 + 0.15 * (t < 0.999 ? 1 : 0);
      const tied = Math.sin(((x - MAST) / 0.42) * Math.PI) ** 2, tie = 0.93 + 0.1 * tied;
      const w = mix(0.17, 0.095, t) * tie * end, hh = mix(0.34, 0.18, t) * end, y0 = bY(x) - 0.08, yc = y0 + hh * 0.5 + 0.02;
      const p: V3[] = [], c: RGB[] = [];
      for (let i = 0; i <= 18; i++) {
        const a = (i / 18) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const k = sa > 0 ? 1 - 0.25 * sa : 1; // (narrower toward the top, where the folds of sail stop)
        // (soft folds where the sail inside bunches up)
        const fold = 1 + 0.045 * (wrapNoise(x * 9, i * 0.5, 64, 9, 21) - 0.5) * (sa < -0.3 ? 0.2 : 1);
        p.push([x, yc + (hh / 2 + 0.03) * Math.sign(sa) * Math.abs(sa) ** 0.8 * (sa > 0 ? fold : 1), ZC + w * k * fold * Math.sign(ca) * Math.abs(ca) ** 0.75]);
        c.push(mul(BLUE, (0.8 + 0.2 * tied) * (0.95 + 0.05 * Math.sin(x * 23 + i)) * (sa < -0.3 ? 0.85 : 1)));
      }
      return { p, c };
    });
    cloth.push(loft(cover, false, () => [0, 0], true), fanCap({ p: cover[0].p.slice(0, -1), c: cover[0].c.slice(0, -1) }, [-1, 0, 0]));
    // the mainsheet: a tackle from the middle of the boom down to the cabin top just forward of the hatch
    const mx = -2.5, top = bY(mx) - 0.07, bot = cabTop(mx) + 0.08;
    for (const dz of [-0.018, -0.006, 0.006, 0.018]) cloth.push(rod([mx, top - 0.04, ZC + dz], [mx, bot + 0.04, ZC + dz * 0.8], 0.0045, 0.0045, 4, ROPE));
    for (const y of [top - 0.03, bot + 0.03]) dark.push(place(fit(lathe([[0.0001, -0.035, 1], [0.03, -0.03, 1], [0.035, 0, 1], [0.03, 0.03, 1], [0.0001, 0.035, 1]], 10)), mx, y, ZC));
    // the vang, from under the boom to the foot of the mast
    steel.push(rod([MAST + 0.08, foot + 0.12, ZC], [MAST + 0.8, bY(MAST + 0.8) - 0.07, ZC], 0.012, 0.012, 6, [0.8, 0.8, 0.8]));
  }
  {
    const wireTo = (a: V3, b: V3, r = 0.0042): void => void steel.push(rod(a, b, r, r, 4, [0.72, 0.72, 0.72]));
    const masthead: V3 = [MAST, head - 0.08, ZC];
    for (const s of [1, -1]) {
      const plate = deckAt(MAST, s, 0.1), tip: V3 = [MAST + 0.1, sy + 0.05, ZC - s * spread];
      wireTo(masthead, tip);
      wireTo(tip, plate);
      wireTo([MAST, sy - 0.05, ZC - s * 0.06], deckAt(MAST - 0.32, s, 0.1));
      wireTo([MAST, sy - 0.05, ZC - s * 0.06], deckAt(MAST + 0.32, s, 0.1));
      for (const dx of [-0.32, 0, 0.32]) { const p = deckAt(MAST + dx, s, 0.1); steel.push(bar(roundRect(p[2] - 0.006, p[1] - 0.01, p[2] + 0.006, p[1] + 0.035, 0.005, 2), p[0] - 0.02, p[0] + 0.02, [1, 1, 1])); }
    }
    // the forestay with the headsail rolled round it (its blue sun strip outermost), the backstay, the topping lift
    const stem: V3 = [warp(PLAN.bow + 0.04, sheer(PLAN.bow) + 0.06), sheer(PLAN.bow) + 0.06, ZC];
    wireTo(stem, [MAST - 0.06, head - 0.35, ZC], 0.005);
    const along = (t: number): V3 => [mix(stem[0], MAST - 0.06, t), mix(stem[1], head - 0.35, t), ZC];
    {
      // (rolled tight: the blue strip along the sail's edge winds round it, the white cloth showing between the turns)
      const A = new THREE.Vector3(...along(0)), dir = new THREE.Vector3(...along(1)).sub(A).normalize();
      const side = new THREE.Vector3(0, 0, 1), up = new THREE.Vector3().crossVectors(dir, side).normalize();
      const rs: Ring[] = [];
      for (let j = 0; j <= 40; j++) {
        const t = mix(0.035, 0.9, j / 40), c = new THREE.Vector3(...along(t)), r = mix(0.05, 0.016, ((t - 0.035) / 0.865) ** 0.8) * (j === 0 || j === 40 ? 0.3 : 1);
        const ring: Ring = { p: [], c: [] };
        for (let i = 0; i <= 10; i++) {
          const a = (i / 10) * Math.PI * 2, q = c.clone().addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r);
          ring.p.push([q.x, q.y, q.z]);
          ring.c.push(Math.sin(a + t * 70) > -0.55 ? mul(BLUE, 0.95) : [0.8, 0.79, 0.75]);
        }
        rs.push(ring);
      }
      cloth.push(loft(rs, false, () => [0, 0], true));
    }
    steel.push(place(fit(lathe([[0.0001, -0.05, 1], [0.07, -0.05, 0.7], [0.075, 0, 1], [0.07, 0.04, 0.7], [0.0001, 0.045, 1]], 12)), ...along(0.025)));
    wireTo(masthead, [warp(PLAN.stern - 0.03, sheer(PLAN.stern)), sheer(PLAN.stern) + 0.02, ZC]);
    wireTo([BOOM_END + 0.01, bY(BOOM_END) + 0.04, ZC], masthead, 0.003);
    // a small red pennant on the backstay, streaming aft
    const bs = (y: number): V3 => { const t = (y - sheer(PLAN.stern)) / (head - 0.08 - sheer(PLAN.stern)); return [mix(warp(PLAN.stern - 0.03, 0), MAST, t), y, ZC]; };
    const a = bs(1.86), b = bs(1.74), pts: V3[] = [], cols: RGB[] = [], tris: number[] = [];
    for (let i = 0; i <= 6; i++) for (const e of [0, 1]) {
      const u = i / 6, len = 0.32;
      const ya = mix(a[1], b[1], e), yy = mix(ya, (a[1] + b[1]) / 2 - 0.04 * u, u);
      pts.push([mix(a[0], b[0], e) + len * u, yy, ZC + 0.025 * Math.sin(u * 5) * u]);
      cols.push(RED);
    }
    for (let i = 0; i < 6; i++) tris.push(2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3);
    cloth.push(face(pts, cols, tris, [0, 0, -1]));
  }

  // ---- materials, one drawing call each ----
  const wood = paintWood(1024, 512, 3, 1.5, 23);
  const mats = {
    gloss: new THREE.MeshStandardMaterial({ map: paintGrime(), vertexColors: true, roughness: 0.09, metalness: 0, envMapIntensity: 0.3 }),
    skid: new THREE.MeshStandardMaterial({ color: 0xf0ede4, vertexColors: true, roughness: 0.78, metalness: 0, bumpMap: wood.surface, bumpScale: 0.7 }),
    teak: new THREE.MeshStandardMaterial({ map: wood.map, bumpMap: wood.surface, bumpScale: 1, roughnessMap: wood.surface, roughness: 1, metalness: 0, vertexColors: true }),
    steel: new THREE.MeshStandardMaterial({ color: 0xe6e9ec, metalness: 1, roughness: 0.26, vertexColors: true, envMapIntensity: 1.2 }),
    spar: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.38, envMapIntensity: 0.4 }),
    cloth: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, side: THREE.DoubleSide }),
    dark: new THREE.MeshStandardMaterial({ color: 0x10171c, vertexColors: true, roughness: 0.06, metalness: 0 }),
  };
  shine([mats.gloss, mats.steel, mats.spar, mats.dark]);
  const parts: [THREE.BufferGeometry[], THREE.MeshStandardMaterial, boolean][] = [
    [gloss, mats.gloss, true], [skid, mats.skid, true], [teak, mats.teak, true], [steel, mats.steel, true],
    [spar, mats.spar, true], [cloth, mats.cloth, true], [dark, mats.dark, false],
  ];
  for (const [geos, mat, shadow] of parts) {
    const g = mergeGeometries(geos.map((q) => fit(q)));
    for (const q of geos) q.dispose();
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    if (mat.map || mat.bumpMap) paintedFirst(mesh);
    group.add(mesh);
  }
  return { group, plan: PLAN, holder };
}
