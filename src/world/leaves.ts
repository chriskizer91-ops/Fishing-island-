/**
 * The one picture every plant on the land is drawn from, painted in code when the game starts: clumps of leaves of
 * four kinds, a coconut palm frond, hanging creepers, dune grass, palm bark, tree bark and a plain patch for mud and
 * stones. Leaves are pictures with holes in them (alpha test, not blending, so they sort themselves and cost little),
 * laid on curved cards round each crown (see `plants.ts`).
 *
 * Also the material they share: it sways in the wind, lights every leaf by where it sits on its crown rather than by
 * which way its card faces (so a crown shades softly from its lit top to its dark underside instead of flickering
 * card by card), and, for far shores, fades into a blue-grey haze.
 */
import * as THREE from 'three';
import { later, seeded, srgbByte, wrapNoise } from '../props/closeup';

/** Size of the picture (texels). */
export const AW = 1024;
export const AH = 512;

/** A part of the picture, in texels from its bottom left corner. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** Palm bark, along u the length of the trunk (64 rings), v round it. */
export const PALM_BARK: Rect = { x: 0, y: 0, w: AW, h: 48 };
/** Smooth pale tree bark with lichen, the same way round. */
export const BARK: Rect = { x: 0, y: 48, w: AW, h: 48 };
/** Plain off-white, for things coloured only by their vertex colours (mud, stones, coconuts). */
export const PLAIN: Rect = { x: 0, y: 96, w: AW, h: 32 };
/** Leaf clumps: big leaves, middling leaves, fine feathery leaves (a legume tree), round leaves (sea grape). */
export const CLUMP = { big: 0, mid: 1, fine: 2, round: 3 } as const;
export const CLUMPS: Rect[] = [0, 1, 2, 3].map((k) => ({ x: k * 256, y: 128, w: 256, h: 256 }));
/** A coconut frond lying along u (its foot at u = 0), its leaflets spread across v (the midrib at v = 0.5). */
export const FROND: Rect = { x: 0, y: 384, w: 512, h: 128 };
/** Creepers hanging from u = 0 (the top) toward u = 1. */
export const VINE: Rect = { x: 512, y: 384, w: 256, h: 128 };
/** A tuft of dune grass standing on v = 0. */
export const GRASS: Rect = { x: 768, y: 384, w: 256, h: 128 };

/** Texture coordinates of the point (fu, fv) of a part of the picture (each 0..1), kept a texel in from its edge. */
export function uvIn(r: Rect, fu: number, fv: number): [number, number] {
  return [(r.x + 1 + fu * (r.w - 2)) / AW, (r.y + 1 + fv * (r.h - 2)) / AH];
}

// ---- painting ----

type C3 = [number, number, number];
const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const mixC = (a: C3, b: C3, t: number): C3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** A leaf's half-width along its length (65 steps): pointed at both ends, widest a little before the middle; and a disc. */
const POINTED = new Float32Array(65).map((_, i) => Math.pow(Math.sin((Math.PI * i) / 64), 0.75) * (1.15 - (0.4 * i) / 64));
const ROUND = new Float32Array(65).map((_, i) => Math.sqrt(Math.max(0, 1 - ((2 * i) / 64 - 1) ** 2)));

/** Linear colour planes and coverage, turned into sRGB bytes at the end. */
class Canvas {
  readonly rgb = new Float32Array(AW * AH * 3);
  readonly a = new Uint8Array(AW * AH);
  /** Only texels inside this part are written (so nothing spills into the next part). */
  clip: Rect = { x: 0, y: 0, w: AW, h: AH };
  set(x: number, y: number, c: C3, k = 1): void {
    const cl = this.clip;
    if (x < cl.x || y < cl.y || x >= cl.x + cl.w || y >= cl.y + cl.h) return;
    const i = y * AW + x;
    this.rgb[i * 3] = c[0] * k;
    this.rgb[i * 3 + 1] = c[1] * k;
    this.rgb[i * 3 + 2] = c[2] * k;
    this.a[i] = 255;
  }
  /**
   * One leaf from its stalk at (x, y), `len` long toward `ang`, `wid` across at its widest; round ones are discs.
   * Shaded across (one half a little lighter, the edges darker, a pale midrib) so it reads as a leaf when near.
   */
  leaf(x: number, y: number, ang: number, len: number, wid: number, c: C3, round = false): void {
    const ca = Math.cos(ang), sa = Math.sin(ang), shape = round ? ROUND : POINTED;
    const tx = x + ca * len, ty = y + sa * len, pad = wid * 0.6 + 1;
    const x0 = Math.floor(Math.min(x, tx) - pad), x1 = Math.ceil(Math.max(x, tx) + pad);
    const y0 = Math.floor(Math.min(y, ty) - pad), y1 = Math.ceil(Math.max(y, ty) + pad);
    const il = 1 / len, hw = wid * 0.5;
    for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
      const dx = px + 0.5 - x, dy = py + 0.5 - y;
      const t = (dx * ca + dy * sa) * il;
      if (t < 0 || t > 1) continue;
      const b = -dx * sa + dy * ca;
      const half = hw * shape[(t * 64) | 0];
      if (b > half || b < -half) continue;
      const q = b / (half + 1e-3);
      let k = 1 - 0.3 * q * q + (b > 0 ? 0.07 : -0.07);
      if (!round && b < 0.6 && b > -0.6) k *= 1.12;
      this.set(px, py, c, k);
    }
  }
  /** A thick line of round dabs from (x0, y0) to (x1, y1), `r0` to `r1` wide. */
  stroke(x0: number, y0: number, x1: number, y1: number, r0: number, r1: number, c: C3): void {
    const n = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    for (let s = 0; s <= n; s++) {
      const t = s / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, r = r0 + (r1 - r0) * t;
      const R = Math.ceil(r);
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        if (dx * dx + dy * dy > r * r + 0.3) continue;
        this.set(Math.floor(x + dx), Math.floor(y + dy), c, 0.9 + 0.1 * (dy / (R + 1)));
      }
    }
  }
}

/**
 * A clump of foliage in a square cell: a few rounded masses of leaves, each lit on its upper side and in shade below,
 * dark gaps deep inside, and loose leaves standing out round the edge with daylight between them.
 */
function* paintClump(cv: Canvas, r: Rect, kind: number, seed: number): Generator {
  cv.clip = r;
  const rnd = seeded(seed);
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  const blobs: [number, number, number][] = [];
  // (many small masses rather than a few big ones: a crown is made of several of these cards, and big masses would
  // make it look like a cauliflower)
  const nb = 26 + Math.floor(rnd() * 6);
  for (let b = 0; b < nb; b++) {
    const a = rnd() * Math.PI * 2, d = b === 0 ? 0 : Math.sqrt(rnd()) * r.w * 0.32;
    blobs.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.9, r.w * (0.08 + rnd() * 0.05)]);
  }
  /** How far inside the clump (x, y) is (0 at its edge, about 1 at a mass's middle), and which mass it is in. */
  const inside = (x: number, y: number): [number, number] => {
    let best = -9, which = 0;
    for (let b = 0; b < blobs.length; b++) {
      const dx = x - blobs[b][0], dy = y - blobs[b][1], r = blobs[b][2];
      // (cheap rejection before the square root)
      if (dx * dx + dy * dy > r * r * (1 - best) * (1 - best) && best > -1) continue;
      const v = 1 - Math.sqrt(dx * dx + dy * dy) / r;
      if (v > best) { best = v; which = b; }
    }
    // (kept a leaf's length in from the cell's edge, so no leaf is cut straight)
    const edge = Math.hypot(x - cx, y - cy) / (r.w * [0.36, 0.42, 0.37, 0.4][kind]);
    return [Math.min(best + 0.45 * (wrapNoise(x * 0.07, y * 0.07, 999, 999, seed) - 0.5) + 0.15 * (wrapNoise(x * 0.25, y * 0.25, 999, 999, seed + 9) - 0.5), 1 - edge), which];
  };
  // greens in linear light: deep shade, shaded leaf, lit leaf, sunlit and yellowish
  const pal: Record<number, C3[]> = {
    0: [[0.006, 0.014, 0.004], [0.035, 0.08, 0.018], [0.11, 0.2, 0.04], [0.24, 0.34, 0.07]],
    1: [[0.006, 0.013, 0.004], [0.04, 0.085, 0.02], [0.12, 0.21, 0.045], [0.25, 0.35, 0.08]],
    2: [[0.008, 0.016, 0.004], [0.06, 0.11, 0.025], [0.17, 0.27, 0.06], [0.33, 0.42, 0.1]],
    3: [[0.006, 0.014, 0.004], [0.05, 0.1, 0.022], [0.15, 0.25, 0.05], [0.3, 0.38, 0.09]],
  };
  const [deep, shade, lit, sun] = pal[kind];
  const lx = -0.42, ly = 0.9;
  // the dark heart of each mass, with a few twigs across it
  for (let y = r.y; y < r.y + r.h; y++) {
    for (let x = r.x; x < r.x + r.w; x++) {
      const [v] = inside(x, y);
      if (v < 0.3) continue;
      const n = wrapNoise(x * 0.25, y * 0.25, 999, 999, seed + 1);
      cv.set(x, y, mixC(deep, shade, 0.25 + 0.5 * n * clamp01(1.4 - v)));
    }
    if ((y & 31) === 0) yield;
  }
  for (let t = 0; t < 14; t++) {
    const b = blobs[Math.floor(rnd() * blobs.length)], a = rnd() * Math.PI * 2, l = b[2] * (0.5 + rnd() * 0.5);
    cv.stroke(b[0], b[1], b[0] + Math.cos(a) * l, b[1] + Math.sin(a) * l, 1.3, 0.5, [0.03, 0.025, 0.018]);
  }
  // the leaves, from the back of the clump to the front: later ones are nearer the light
  const count = kind === 0 ? 4000 : kind === 1 ? 16000 : kind === 2 ? 2600 : 2200;
  for (let i = 0; i < count; i++) {
    let x = 0, y = 0, v = -1, which = 0;
    for (let tries = 0; tries < 30 && v < -0.02; tries++) {
      x = r.x + 6 + rnd() * (r.w - 12);
      y = r.y + 6 + rnd() * (r.h - 12);
      [v, which] = inside(x, y);
    }
    if (v < -0.02) continue;
    const b = blobs[which];
    const ox = (x - b[0]) / b[2], oy = (y - b[1]) / b[2], ol = Math.hypot(ox, oy) + 1e-3;
    // (lit toward the top of the clump and of each small mass in it, softly: strong light and shade on every mass
    // makes each one look like a single big folded leaf from a distance)
    const gx = (x - cx) / (r.w * 0.45), gy = (y - cy) / (r.w * 0.45);
    const facing = clamp01(0.5 + 0.35 * ((ox * lx + oy * ly) / ol) * Math.min(1, ol * 1.3) + 0.4 * (gx * lx + gy * ly));
    const order = i / count;
    const k = clamp01(0.1 + 0.3 * order + 0.55 * facing - 0.12 * clamp01(v) + (rnd() - 0.5) * 0.35);
    let c = k < 0.5 ? mixC(shade, lit, k * 2) : mixC(lit, sun, (k - 0.5) * 2);
    const hue = rnd();
    c = [c[0] * (0.85 + 0.35 * hue), c[1] * (0.95 + 0.1 * rnd()), c[2] * (0.8 + 0.4 * rnd())];
    const ang = Math.atan2(oy, ox) + (rnd() - 0.5) * 1.8 - 0.25;
    if (kind === 2) {
      // a feathery compound leaf: a fine stalk with small leaflets in pairs
      const L = 8 + rnd() * 6, ca = Math.cos(ang), sa = Math.sin(ang);
      cv.stroke(x, y, x + ca * L, y + sa * L, 0.5, 0.4, mixC(c, [0.05, 0.05, 0.02], 0.4));
      for (let s = 1.5; s < L; s += 1.6) {
        const px = x + ca * s, py = y + sa * s, ll = 2.2 + 1 * Math.sin((s / L) * Math.PI);
        cv.leaf(px, py, ang + 1.1, ll, 1.5, c);
        cv.leaf(px, py, ang - 1.1, ll, 1.5, c);
      }
    } else if (kind === 3) {
      const d = 8 + rnd() * 7;
      cv.leaf(x - Math.cos(ang) * d * 0.3, y - Math.sin(ang) * d * 0.3, ang, d, d * 0.95, rnd() < 0.015 ? mixC(c, [0.2, 0.08, 0.03], 0.35) : c, true);
    } else {
      const L = kind === 0 ? 7 + rnd() * 6 : 3 + rnd() * 2.5;
      // now and then a glossy leaf catches the sun
      cv.leaf(x - Math.cos(ang) * L * 0.3, y - Math.sin(ang) * L * 0.3, ang, L, L * (kind === 0 ? 0.44 : 0.46), rnd() < (kind === 0 ? 0.05 : 0.02) ? mixC(c, [0.4, 0.45, 0.25], 0.3) : c);
    }
    if ((i & 255) === 0) yield;
  }
}

/** A coconut frond: a stiff pale midrib and long narrow leaflets angled toward the tip, a few torn or missing. */
function* paintFrond(cv: Canvas, r: Rect): Generator {
  cv.clip = r;
  const rnd = seeded(777);
  const y0 = r.y + r.h / 2, x0 = r.x + 4, L = r.w - 8;
  for (const side of [-1, 1]) {
    for (let t = 0.07; t < 0.995; t += 0.0105 + rnd() * 0.004) {
      if (rnd() < 0.06) continue;
      const x = x0 + t * L;
      const env = Math.pow(Math.sin(Math.PI * Math.min(1, (t - 0.04) / 0.98)), 0.55) * (1 - 0.3 * t);
      const len = (r.h / 2 - 5) * env * (0.88 + rnd() * 0.12) * (rnd() < 0.05 ? 0.55 : 1);
      if (len < 3) continue;
      const th = 0.78 + 0.25 * (1 - t) + (rnd() - 0.5) * 0.12;
      const c: C3 = mixC([0.09, 0.17, 0.025], [0.3, 0.36, 0.07], rnd() * 0.6 + 0.3 * t);
      const tipBrown = rnd() < 0.18;
      cv.leaf(x, y0, side * th, len, 4 + rnd() * 1.2, tipBrown ? mixC(c, [0.25, 0.2, 0.07], 0.35) : c);
    }
    yield;
  }
  cv.stroke(x0, y0, x0 + L, y0, 3.2, 1, [0.26, 0.25, 0.08]);
}

/** Strands of a creeper hanging from u = 0, heart-shaped leaves along them, and a couple of bare lianas. */
function* paintVine(cv: Canvas, r: Rect): Generator {
  cv.clip = r;
  const rnd = seeded(91);
  for (let s = 0; s < 34; s++) {
    const y0 = r.y + 4 + rnd() * (r.h - 8), len = r.w * (0.3 + rnd() * 0.7), ph = rnd() * 6, liana = s < 3;
    let px = r.x, py = y0;
    for (let x = 0; x < len; x += 1) {
      const nx = r.x + x, ny = y0 + 4 * Math.sin(x * 0.03 + ph) + 2 * Math.sin(x * 0.11 + ph * 2);
      if (liana) cv.stroke(px, py, nx, ny, 1.4, 1.4, [0.09, 0.07, 0.04]);
      else cv.set(Math.floor(nx), Math.floor(ny), [0.04, 0.06, 0.02]);
      px = nx;
      py = ny;
      // leaves all along the strand, thinning out toward its end
      if (!liana && rnd() < 0.42 * (1 - (x / len) * 0.5)) {
        const side = rnd() < 0.5 ? 1 : -1, L = 5 + rnd() * 6;
        const c: C3 = mixC([0.05, 0.1, 0.02], [0.2, 0.3, 0.06], rnd() * (1 - 0.4 * (x / len)));
        cv.leaf(nx, ny, side * (0.6 + rnd() * 1.2) + 0.2, L, L * 0.75, c);
      }
    }
    yield;
  }
}

/** Dune grass: stiff blades fanning out of one root, green going to straw at the tips. */
function* paintGrass(cv: Canvas, r: Rect): Generator {
  cv.clip = r;
  const rnd = seeded(55);
  const mid = r.x + r.w / 2;
  for (let b = 0; b < 85; b++) {
    const bx = mid + (rnd() - 0.5) * r.w * 0.45, h = r.h * (0.4 + rnd() * 0.57);
    const lean = (bx - mid) * 0.9 + (rnd() - 0.5) * 50, bend = (rnd() - 0.5) * 30;
    const dry = rnd();
    const c0: C3 = mixC([0.05, 0.08, 0.02], [0.09, 0.12, 0.04], rnd());
    const c1: C3 = dry < 0.35 ? [0.42, 0.34, 0.16] : mixC([0.14, 0.2, 0.06], [0.26, 0.3, 0.1], rnd());
    let px = bx, py = r.y;
    for (let s = 1; s <= 24; s++) {
      const t = s / 24, x = bx + lean * t + bend * t * t, y = r.y + h * (1 - (1 - t) * (1 - t) * 0.15) * t;
      cv.stroke(px, py, x, y, 1.6 * (1 - t) + 0.4, 1.6 * (1 - t) + 0.35, mixC(c0, c1, t));
      px = x;
      py = y;
    }
    if ((b & 7) === 0) yield;
  }
}

/** Palm bark: grey-brown, a ring scar every 16 texels along the trunk, fine cracks, paler weathered patches. */
function* paintBark(cv: Canvas): Generator {
  for (let y = 0; y < PALM_BARK.h; y++) {
    for (let x = 0; x < AW; x++) {
      const v = y / PALM_BARK.h;
      const wob = (wrapNoise(x / 40, v * 3, 999, 3, 5) - 0.5) * 3;
      const ph = ((x + wob) % 16 + 16) % 16;
      const ring = ph < 1.6 ? 0.68 : ph < 3.2 ? 1.1 : 1 - 0.05 * Math.sin((ph / 16) * Math.PI);
      const crack = wrapNoise(x / 6, v * 20, 9999, 20, 6) > 0.78 ? 0.8 : 1;
      const tone = 0.8 + 0.4 * wrapNoise(x / 90, v * 2, 999, 2, 7) + 0.12 * (wrapNoise(x / 2, v * 48, 9999, 48, 8) - 0.5);
      const pale = wrapNoise(x / 60, v * 4, 999, 4, 9);
      const c = mixC([0.22, 0.19, 0.15], [0.36, 0.34, 0.3], clamp01((pale - 0.5) * 2.5));
      cv.set(x, PALM_BARK.y + y, c, ring * crack * tone);
    }
    if ((y & 7) === 0) yield;
  }
  for (let y = 0; y < BARK.h; y++) {
    for (let x = 0; x < AW; x++) {
      const v = y / BARK.h;
      const fibre = 0.9 + 0.2 * wrapNoise(x / 25, v * 24, 999, 24, 10);
      const lichen = wrapNoise(x / 18, v * 6, 999, 6, 11) * 0.7 + wrapNoise(x / 5, v * 16, 9999, 16, 12) * 0.3;
      const moss = wrapNoise(x / 40, v * 3, 999, 3, 13);
      let c: C3 = [0.2, 0.19, 0.16];
      if (lichen > 0.6) c = mixC(c, [0.4, 0.4, 0.36], clamp01((lichen - 0.6) * 3));
      if (moss > 0.66) c = mixC(c, [0.1, 0.12, 0.05], clamp01((moss - 0.66) * 3));
      cv.set(x, BARK.y + y, c, fibre);
    }
    if ((y & 7) === 0) yield;
  }
  for (let y = 0; y < PLAIN.h; y++) for (let x = 0; x < AW; x++) cv.set(x, PLAIN.y + y, [1, 1, 1], 0.88 + 0.12 * wrapNoise(x / 3, y / 3, 9999, 9999, 14));
}

/** sRGB byte to linear, for averaging the smaller copies. */
const LIN = new Float32Array(256).map((_, i) => Math.pow(i / 255, 2.2));

/**
 * The smaller copies the GPU uses further away. Colour is averaged over the texels that are leaf only, so edges do
 * not go dark, and the coverage is pushed up level by level so a far crown keeps as much leaf as a near one instead of
 * thinning to nothing (what happens to see-through leaves with ordinary averaging).
 */
function* makeMips(levels: { data: Uint8Array; width: number; height: number }[], coverage: number): Generator {
  for (let l = 1; l < levels.length; l++) {
    const src = levels[l - 1], dst = levels[l], W = dst.width, H = dst.height, sw = src.width;
    const alpha = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let r = 0, g = 0, b = 0, a = 0, wsum = 0;
        for (let k = 0; k < 4; k++) {
          const sx = Math.min(src.width - 1, x * 2 + (k & 1)), sy = Math.min(src.height - 1, y * 2 + (k >> 1)), i = (sy * sw + sx) * 4;
          const w = src.data[i + 3] / 255 + 0.004;
          r += LIN[src.data[i]] * w;
          g += LIN[src.data[i + 1]] * w;
          b += LIN[src.data[i + 2]] * w;
          wsum += w;
          a += src.data[i + 3] / 255;
        }
        const o = (y * W + x) * 4;
        dst.data[o] = srgbByte(r / wsum);
        dst.data[o + 1] = srgbByte(g / wsum);
        dst.data[o + 2] = srgbByte(b / wsum);
        alpha[y * W + x] = a / 4;
      }
      if ((y & 15) === 0) yield;
    }
    // how much to scale this level's alpha so as many foliage texels pass the test as in the full-size picture
    const from = Math.floor((CLUMPS[0].y / AH) * H), n = (H - from) * W, hist = new Uint32Array(256);
    for (let i = from * W; i < W * H; i++) hist[Math.min(255, Math.floor(alpha[i] * 256))]++;
    let t = 0.5;
    for (let b = 255, seen = 0; b >= 0; b--) {
      seen += hist[b];
      if (seen >= coverage * n) {
        t = (b + 0.5) / 256;
        break;
      }
    }
    const s = Math.min(3, Math.max(1, 0.5 / Math.max(0.05, t)));
    for (let i = 0; i < W * H; i++) dst.data[i * 4 + 3] = Math.round(255 * Math.min(1, alpha[i] * s));
    yield;
  }
}

let atlas: THREE.DataTexture | null = null;
/** The picture, painted in spare moments (until then it is clear, so the plants simply are not there yet). */
export function leafAtlas(): THREE.DataTexture {
  if (atlas) return atlas;
  const levels: { data: Uint8Array; width: number; height: number }[] = [];
  for (let w = AW, h = AH; ; w = Math.max(1, w >> 1), h = Math.max(1, h >> 1)) {
    levels.push({ data: new Uint8Array(w * h * 4), width: w, height: h });
    if (w === 1 && h === 1) break;
  }
  const t = new THREE.DataTexture(levels[0].data, AW, AH, THREE.RGBAFormat);
  t.mipmaps = levels;
  t.generateMipmaps = false;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 4;
  t.colorSpace = THREE.SRGBColorSpace;
  later((function* () {
    const cv = new Canvas();
    // (texels no leaf covers take the colour of deep shade, so a leaf's edge never fades toward black or white)
    for (let i = 0; i < AW * AH; i++) {
      cv.rgb[i * 3] = 0.012;
      cv.rgb[i * 3 + 1] = 0.025;
      cv.rgb[i * 3 + 2] = 0.008;
    }
    yield* paintBark(cv);
    for (let k = 0; k < 4; k++) yield* paintClump(cv, CLUMPS[k], k, 300 + k * 17);
    yield* paintFrond(cv, FROND);
    yield* paintVine(cv, VINE);
    yield* paintGrass(cv, GRASS);
    const d = levels[0].data;
    let covered = 0, foliage = 0;
    for (let i = 0; i < AW * AH; i++) {
      d[i * 4] = srgbByte(cv.rgb[i * 3]);
      d[i * 4 + 1] = srgbByte(cv.rgb[i * 3 + 1]);
      d[i * 4 + 2] = srgbByte(cv.rgb[i * 3 + 2]);
      d[i * 4 + 3] = cv.a[i];
      if (i >= CLUMPS[0].y * AW) {
        foliage++;
        if (cv.a[i] > 127) covered++;
      }
      if ((i & 0xffff) === 0) yield;
    }
    yield* makeMips(levels, covered / foliage);
    t.needsUpdate = true;
  })());
  atlas = t;
  return t;
}

// ---- the material ----

/**
 * The material all plants share. `time` drives the sway (each vertex's `sway` attribute says how much it moves);
 * `farHaze` fades far shores into a blue-grey a little darker than the sky, so they stay a shape on the horizon
 * instead of dissolving.
 */
export function foliageMaterial(time: { value: number }, farHaze: boolean): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ map: leafAtlas(), vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.5 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute float sway;\nattribute vec4 lobe;\nvarying vec4 vLobe;\nvarying float vLobeUp;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vec3 rel = (position - lobe.xyz) / max(lobe.w, 0.001);
vLobe = vec4(normalMatrix * rel, lobe.w);
vLobeUp = rel.y;
float ph = position.x * 0.35 + position.z * 0.27;
transformed.x += sway * (sin(uTime * 1.3 + ph) * 0.06 + sin(uTime * 2.9 + ph * 2.0) * 0.025);
transformed.z += sway * cos(uTime * 1.1 + ph) * 0.05;
transformed.y += sway * sin(uTime * 2.1 + ph) * 0.02;`,
      );
    // Leaves are lit as part of their lobe: the normal of each pixel points out from the lobe's middle (a little
    // upward), and it is darker toward the underside and the middle, as a crown shades itself. So the cards a lobe is
    // made of shade as one round mass, and a card seen from behind is lit the same as from in front.
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vLobe;\nvarying float vLobeUp;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
if (vLobe.w > 0.0) {
  float l = length(vLobe.xyz);
  diffuseColor.rgb *= (0.5 + 0.5 * smoothstep(-0.95, 0.75, vLobeUp / max(l, 0.001))) * (0.75 + 0.25 * min(1.0, l));
}`,
      )
      .replace(
        '#include <normal_fragment_begin>',
        `float faceDirection = 1.0;
vec3 normal = normalize(vNormal);
if (vLobe.w > 0.0) normal = normalize(vLobe.xyz + 0.35 * length(vLobe.xyz) * (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
vec3 nonPerturbedNormal = normal;`,
      );
    if (farHaze) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <fog_fragment>',
        `float jungleFog = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * vec3(0.74, 0.84, 0.92), jungleFog * 0.94);`,
      );
    }
  };
  mat.customProgramCacheKey = () => (farHaze ? 'foliage-far' : 'foliage');
  return mat;
}
