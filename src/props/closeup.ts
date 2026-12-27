/**
 * What is seen through the angler's own eyes when a fish is landed (the owner's second video, 2026-12-09): the worn
 * wooden side of the boat across the bottom of the view, and a pale shoal with dark rocks under clear water. Made to
 * look real, unlike the plain flat-faced style of the rest of the game: grain, wear and wet are painted in code into
 * small textures when the game starts. The fish, the hands and the water do the rest.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---- noise and textures made in code ----

/** Smooth lattice noise in three dimensions (0..1), and a few layers of it. */
function hash3(x: number, y: number, z: number, s: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise3(x: number, y: number, z: number, s = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = x - xi, fy = y - yi, fz = z - zi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const a0 = hash3(xi, yi, zi, s), a1 = hash3(xi + 1, yi, zi, s), a2 = hash3(xi, yi + 1, zi, s), a3 = hash3(xi + 1, yi + 1, zi, s);
  const b0 = hash3(xi, yi, zi + 1, s), b1 = hash3(xi + 1, yi, zi + 1, s), b2 = hash3(xi, yi + 1, zi + 1, s), b3 = hash3(xi + 1, yi + 1, zi + 1, s);
  const a = (a0 + (a1 - a0) * u) * (1 - v) + (a2 + (a3 - a2) * u) * v;
  const b = (b0 + (b1 - b0) * u) * (1 - v) + (b2 + (b3 - b2) * u) * v;
  return a + (b - a) * w;
}
export function fbm3(x: number, y: number, z: number, s: number, oct: number): number {
  let sum = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += amp * noise3(x * f, y * f, z * f, s + i * 17);
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return sum / norm;
}
export function seeded(seed: number): () => number {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Value noise that repeats every `P` cells across a square of side 1: for textures that tile. */
function tileNoise(x: number, y: number, P: number, s: number): number {
  return wrapNoise(x * P, y * P, P, P, s);
}
/** Value noise on a lattice that wraps every `pu` cells in u and `pv` in v. */
export function wrapNoise(x: number, y: number, pu: number, pv: number, s: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi;
  const h = (a: number, b: number): number => hash3(((a % pu) + pu) % pu, ((b % pv) + pv) % pv, 0, s);
  const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  return (h(xi, yi) * (1 - su) + h(xi + 1, yi) * su) * (1 - sv) + (h(xi, yi + 1) * (1 - su) + h(xi + 1, yi + 1) * su) * sv;
}

/** A normal map (tangent space) from a height field that wraps round, into `out`. */
export function normalsInto(h: Float32Array, W: number, H: number, strength: number, out: Uint8Array): void {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (h[y * W + ((x + 1) % W)] - h[y * W + ((x + W - 1) % W)]) * strength;
    const dy = (h[((y + 1) % H) * W + x] - h[((y + H - 1) % H) * W + x]) * strength;
    const l = Math.sqrt(dx * dx + dy * dy + 1), i = (y * W + x) * 4;
    out[i] = Math.round((-dx / l * 0.5 + 0.5) * 255);
    out[i + 1] = Math.round((-dy / l * 0.5 + 0.5) * 255);
    out[i + 2] = Math.round((1 / l * 0.5 + 0.5) * 255);
    out[i + 3] = 255;
  }
}
export function dataTexture(data: Uint8Array, W: number, H: number, srgb: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
// ---- painting in spare moments ----
// The textures take a few hundred milliseconds to paint, so they are painted a few milliseconds at a time after the
// game has started, long before the first fish is landed. If one is drawn before then, the rest is painted at once.
const jobs: Iterator<unknown>[] = [];
let ticking = false;
export function later(job: Iterator<unknown>): void {
  jobs.push(job);
  if (!ticking) {
    ticking = true;
    setTimeout(tick, 200);
  }
}
function tick(): void {
  const t0 = performance.now();
  while (jobs.length && performance.now() - t0 < 6) if (jobs[0].next().done) jobs.shift();
  if (jobs.length) setTimeout(tick, 20);
  else ticking = false;
}
function finishPainting(): void {
  while (jobs.length) if (jobs[0].next().done) jobs.shift();
}
/** Make sure a mesh's textures are painted before it is first drawn. */
export function paintedFirst(m: THREE.Mesh): void {
  m.onBeforeRender = () => {
    if (jobs.length) finishPainting();
  };
}
/** `n` texels all of one colour. */
function filled(n: number, [r, g, b, a]: [number, number, number, number]): Uint8Array {
  const data = new Uint8Array(n * 4);
  new Uint32Array(data.buffer).fill((r | (g << 8) | (b << 16) | (a << 24)) >>> 0);
  return data;
}
/** An empty texture of the right size now, painted later by `paint`, which fills `data` and may yield as it goes. */
export function laterTexture(W: number, H: number, srgb: boolean, fill: [number, number, number, number], paint: (data: Uint8Array) => Generator): THREE.DataTexture {
  const data = filled(W * H, fill);
  const t = dataTexture(data, W, H, srgb);
  later((function* () {
    yield* paint(data);
    t.needsUpdate = true;
  })());
  return t;
}

/** Linear 0..1 colour to an sRGB byte (from a table: it is called for every texel). */
const SRGB = new Uint8Array(4096).map((_, i) => Math.round(255 * Math.pow(i / 4095, 1 / 2.2)));
export const srgbByte = (c: number): number => SRGB[c <= 0 ? 0 : c >= 1 ? 4095 : (c * 4095) | 0];

// ---- the side of the boat ----

/** A cross-section: (z, y) points going anticlockwise seen from +x. */
export type Profile = [number, number][];

/** Points round a corner of radius r about (cz, cy), from angle a0 to a1. */
export function arc(out: Profile, cz: number, cy: number, r: number, a0: number, a1: number, n: number): void {
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([cz + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
}
/** A rectangle with rounded corners, in (z, y). */
export function roundRect(z0: number, y0: number, z1: number, y1: number, r: number, n = 2): Profile {
  const p: Profile = [];
  arc(p, z0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, n);
  arc(p, z1 - r, y0 + r, r, -Math.PI / 2, 0, n);
  arc(p, z1 - r, y1 - r, r, 0, Math.PI / 2, n);
  arc(p, z0 + r, y1 - r, r, Math.PI / 2, Math.PI, n);
  return p;
}
/**
 * A closed cross-section drawn along x from x0 to x1, smooth all round. `uv` gets x and the distance round the
 * section (metres). `tint` is a vertex colour for the whole piece.
 */
export function extrude(p: Profile, x0: number, x1: number, uv: (x: number, s: number) => [number, number], tint = 1): THREE.BufferGeometry {
  const n = p.length, pos: number[] = [], nor: number[] = [], uvs: number[] = [], col: number[] = [], idx: number[] = [];
  let s = 0;
  for (let i = 0; i <= n; i++) {
    const q = p[i % n];
    if (i > 0) s += Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]);
    const a = p[(i - 1 + n) % n], b = p[(i + 1) % n];
    const tz = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tz, ty) || 1;
    for (const x of [x0, x1]) {
      pos.push(x, q[1], q[0]);
      nor.push(0, -tz / l, ty / l);
      uvs.push(...uv(x, s));
      col.push(tint, tint, tint);
    }
  }
  for (let i = 0; i < n; i++) {
    const A = 2 * i, C = A + 1, B = A + 2, D = A + 3;
    idx.push(A, C, B, B, C, D);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}
export const perimeter = (p: Profile): number => p.reduce((s, q, i) => s + Math.hypot(q[0] - p[(i + 1) % p.length][0], q[1] - p[(i + 1) % p.length][1]), 0);

/** What each row of the cap rail's texture is: how far from the outer edge (m, + down the outside), which way it faces, how rounded. */
export interface CapRow { edge: number; ny: number; nz: number; round: number }

/**
 * Teak, painted into two textures `W` by `H` that cover `lenU` by `lenV` metres, grain running along u: growth
 * rings that wander, fibres and pores, varnish worn through to grey wood in patches, scratches. With `rows` it is the
 * cap rail's skin, row by row round its section: scuffed at the rounded edges, wet and dripping down the outside,
 * with screw plugs along the top and a scarf joint.
 */
export function paintWood(W: number, H: number, lenU: number, lenV: number, seed: number, rows?: CapRow[]): { map: THREE.DataTexture; surface: THREE.DataTexture } {
  const data = filled(W * H, [150, 96, 56, 255]), surf = filled(W * H, [128, 110, 0, 255]);
  const map = dataTexture(data, W, H, true), surface = dataTexture(surf, W, H, false);
  later(paint());
  return { map, surface };
  function* paint(): Generator {
  const rnd = seeded(seed);
  const R = Math.max(1, Math.round(170 * lenV)); // growth rings across the tile
  const cw = W / 4, ch = H / 4;
  const coarse = (cu: number, cv: number, s: number): Float32Array => {
    const a = new Float32Array(cw * ch), pu = Math.max(1, Math.round(cu * lenU)), pv = Math.max(1, Math.round(cv * lenV));
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) a[y * cw + x] = wrapNoise((x / cw) * pu, (y / ch) * pv, pu, pv, seed * 31 + s);
    return a;
  };
  const warp = coarse(0.8, 7, 1), warp2 = coarse(4, 40, 2), tone = coarse(1.5, 6, 3), wear = coarse(1.6, 18, 4), wearB = coarse(9, 70, 5), wetA = coarse(5, 30, 6);
  for (let i = 0; i < warp.length; i++) {
    warp[i] = warp[i] * 3 + warp2[i] * 0.8;
    wear[i] = wear[i] * 0.65 + wearB[i] * 0.35;
  }
  // each texture row reads the coarse fields from a row of them blended between the two nearest
  const rWarp = new Float32Array(cw + 1), rTone = new Float32Array(cw + 1), rWear = new Float32Array(cw + 1), rWet = new Float32Array(cw + 1);
  const blendRow = (y: number): void => {
    const fy = y / 4, y0 = Math.floor(fy) % ch, y1 = (y0 + 1) % ch, v = fy - Math.floor(fy);
    for (let x = 0; x <= cw; x++) {
      const a = y0 * cw + (x % cw), b = y1 * cw + (x % cw);
      rWarp[x] = warp[a] + (warp[b] - warp[a]) * v;
      rTone[x] = tone[a] + (tone[b] - tone[a]) * v;
      rWear[x] = wear[a] + (wear[b] - wear[a]) * v;
      rWet[x] = wetA[a] + (wetA[b] - wetA[a]) * v;
    }
  };
  // scratches and scuffs: short strokes, mostly along the wood, most of them on the rounded edges
  const scr = new Float32Array(W * H);
  const pxU = W / lenU, pxV = H / lenV;
  const strokes = rows ? 260 : 40;
  for (let k = 0; k < strokes; k++) {
    let y = rnd() * H;
    if (rows) for (let t = 0; t < 6 && rows[Math.floor(y)].round < 0.5 && Math.abs(rows[Math.floor(y)].edge) > 0.04; t++) y = rnd() * H;
    const x = rnd() * W, len = (0.01 + rnd() * rnd() * 0.12) * pxU, ang = (rnd() - 0.5) * 0.5, deep = 0.4 + rnd() * 0.6;
    for (let i = 0; i < len; i++) {
      const px = Math.floor(x + Math.cos(ang) * i), py = Math.floor(y + Math.sin(ang) * i * (pxV / pxU));
      if (py < 0 || py >= H) break;
      scr[py * W + (((px % W) + W) % W)] = Math.max(scr[py * W + (((px % W) + W) % W)], deep * (1 - Math.abs(i / len - 0.5)));
    }
  }
  // dings on the outer edge: little crushed dents
  if (rows) for (let k = 0; k < 70; k++) {
    let y = Math.floor(rnd() * H);
    for (let t = 0; t < 12 && rows[y].round < 0.5; t++) y = Math.floor(rnd() * H);
    const x = Math.floor(rnd() * W), r = 1.5 + rnd() * 2.5;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.hypot(dx, dy) / r;
      if (d < 1 && y + dy >= 0 && y + dy < H) { const i = (y + dy) * W + (((x + dx) % W) + W) % W; scr[i] = Math.max(scr[i], 0.7 * (1 - d)); }
    }
  }
  // screw plugs down the middle of the top, and where one length of rail is scarfed to the next
  const plugs: [number, number][] = [];
  let topRow = -1;
  if (rows) {
    let best = -1;
    rows.forEach((r, i) => { if (r.ny > 0.99 && r.edge < -0.045 && r.edge > -0.12 && Math.abs(r.edge + 0.07) < Math.abs(best + 0.07)) { best = r.edge; topRow = i; } });
    for (let u = 0.15; u < lenU; u += 0.3) plugs.push([u * pxU, topRow]);
  }
  const plugR = 0.0062 * pxU, plugStep = 0.3 * pxU, plugAspect = (pxU / pxV) * (pxU / pxV), plugRows = (plugR * 1.2 * pxV) / pxU + 1;
  yield;
  const fibreN = Math.round(lenU * 260), fibreRow = new Float32Array(fibreN + 1);
  for (let y = 0; y < H; y++) {
    if ((y & 7) === 7) yield;
    const row = rows?.[y];
    for (let k = 0; k <= fibreN; k++) fibreRow[k] = hash3(k % fibreN, y, 0, seed);
    blendRow(y);
    for (let x = 0; x < W; x++) {
      const i = y * W + x, v = y / H, cx = x >> 2, cu = (x & 3) * 0.25;
      const g = v * R + rWarp[cx] + (rWarp[cx + 1] - rWarp[cx]) * cu;
      const ring = g - Math.floor(g), late = ring * ring * ring;
      const fu = (x / W) * fibreN, fi = Math.floor(fu), ft = fu - fi;
      const fibre = fibreRow[fi] * (1 - ft) + fibreRow[fi + 1] * ft;
      const pore = late > 0.3 && hash3(x, y, 1, seed) > 0.97 ? 1 : 0;
      const t = 0.86 + (rTone[cx] + (rTone[cx + 1] - rTone[cx]) * cu) * 0.28, f = 0.92 + fibre * 0.16;
      // varnished teak, amber with darker late wood, and teak the sun and salt have bleached to a pale grey-gold
      let r = (0.34 - 0.16 * late) * t * f, gg = (0.15 - 0.075 * late) * t * f, b = (0.05 - 0.03 * late) * t * f;
      const gr = (0.34 - 0.11 * late) * t * f;
      let bias = rows ? 0 : 0.12, wet = 0, drip = 0;
      if (row) {
        bias = row.round * 0.22 + (row.ny > 0.9 ? 0.06 : 0) - (row.ny < -0.5 ? 0.3 : 0);
        // wet down the outside and in patches along the top near the outer edge, drips running down from it
        const patch = rWet[cx] + (rWet[cx + 1] - rWet[cx]) * cu;
        if (row.nz < -0.5) wet = 0.75 + patch * 0.25;
        else if (row.ny > 0.3) wet = Math.max(0, Math.min(1, (0.035 + (patch - 0.5) * 0.08 + row.edge) / 0.02)) * (0.5 + patch * 0.5);
        if (row.edge > 0.002) {
          // runs of water down the outside, each its own width and length, a bead at the foot
          const col = Math.floor(x / 8), hc = hash3(col, 7, 3, seed);
          if (hc < 0.12) {
            const len = 0.01 + hash3(col, 8, 3, seed) * hash3(col, 9, 3, seed) * 0.06, w = 1 + hash3(col, 10, 3, seed) * 1.6;
            const mid = col * 8 + 2 + hash3(col, 11, 3, seed) * 4, t = (row.edge - 0.002) / len;
            const dx = (x - mid) / (w * (t > 0.85 ? 1.4 : 1));
            const across = Math.max(0, 1 - dx * dx);
            if (t < 1) drip = across * (0.6 + 0.4 * t);
            else if (t < 1.15) drip = across * (1 - (t - 1) / 0.15);
          }
        }
        wet = Math.max(wet, drip);
      }
      const wv = Math.max(0, Math.min(1, (rWear[cx] + (rWear[cx + 1] - rWear[cx]) * cu + bias - 0.56) / 0.26)), worn = wv * wv * (3 - 2 * wv);
      r += (gr - r) * worn;
      gg += (gr * 0.86 - gg) * worn;
      b += (gr * 0.66 - b) * worn;
      // scratches show the paler wood under the surface
      const sc = scr[i];
      r += (0.5 - r) * sc * 0.75;
      gg += (0.34 - gg) * sc * 0.75;
      b += (0.18 - b) * sc * 0.75;
      let h = late * 0.25 * (0.2 + worn) + fibre * 0.08 * (0.3 + worn) - pore * 0.1 - sc * 0.5;
      let ro = 0.22 + worn * 0.5 + fibre * 0.06 + sc * 0.25;
      if (row) {
        if (Math.abs(y - topRow) < plugRows) {
          // a teak plug, its grain across the rail, a little proud and with a fine dark ring round it
          const pk = Math.round((x - plugs[0][0]) / plugStep), px = plugs[((pk % plugs.length) + plugs.length) % plugs.length][0] + (pk < 0 ? -W : pk >= plugs.length ? W : 0);
          const d = Math.sqrt((x - px) * (x - px) + (y - topRow) * (y - topRow) * plugAspect) / plugR;
          if (d < 1.15) {
            const pg = Math.sin(((x - px) * 0.9 + (y - topRow) * 0.25) * 1.4) * 0.5 + 0.5;
            if (d < 1) { r = (0.36 - pg * 0.06) * t; gg = (0.18 - pg * 0.03) * t; b = (0.07 - pg * 0.015) * t; h += 0.1; }
            const ringD = Math.max(0, 1 - Math.abs(d - 1) / 0.12);
            r *= 1 - 0.55 * ringD; gg *= 1 - 0.55 * ringD; b *= 1 - 0.55 * ringD; h -= ringD * 0.3;
          }
        }
        if (row.ny > 0.5) {
          const sx = 0.62 * W + (y - topRow) * (pxU / pxV) * 2.5, d = Math.abs(x - sx);
          if (d < 1.4) { const k = 1 - d / 1.4; r *= 1 - 0.6 * k; gg *= 1 - 0.6 * k; b *= 1 - 0.6 * k; h -= 0.4 * k; }
        }
        // water darkens wood and makes it shine; a drip stands a little proud
        const dk = 1 - 0.45 * wet;
        r *= dk; gg *= dk * (1 - 0.06 * wet); b *= dk * (1 - 0.15 * wet);
        ro += (0.16 - ro) * wet;
        h += drip * 0.08;
      }
      const o = i * 4;
      data[o] = srgbByte(r);
      data[o + 1] = srgbByte(gg);
      data[o + 2] = srgbByte(b);
      data[o + 3] = 255;
      surf[o] = Math.max(0, Math.min(255, (h + 0.6) * 212));
      surf[o + 1] = Math.max(10, Math.min(255, ro * 255));
      surf[o + 3] = 255;
    }
  }
  map.needsUpdate = surface.needsUpdate = true;
  }
}

/** A turned stainless fitting: `pts` are (radius, height) from the bottom up; `dark` is how dark each ring is. */
export function lathe(pts: [number, number, number][], seg: number): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  g.deleteAttribute('uv');
  // (LatheGeometry goes up each line of the profile, one line after the next round the turn)
  const c2 = new Float32Array(g.getAttribute('position').count * 3);
  for (let j = 0; j <= seg; j++) for (let i = 0; i < pts.length; i++) {
    const k = j * pts.length + i;
    c2[k * 3] = c2[k * 3 + 1] = c2[k * 3 + 2] = pts[i][2];
  }
  g.setAttribute('color', new THREE.BufferAttribute(c2, 3));
  return g;
}

/**
 * The side of the boat as he sees it looking down past his hands: a sea-worn teak cap rail with rounded edges, a
 * rubbing strake with a stainless strip below it outside, clinker planking, and inside the ribs, the inwale and the
 * deck boards. A stainless rod holder is let into the rail, with a cleat further along. The top of the rail's outer
 * edge is at the origin; the rail runs along x and the deck is toward +z. (It stands in for whichever boat he is on,
 * so the catch looks the same from all of them.)
 */
export function createCatchRail(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'catch:rail';
  const L = 9, X0 = -L / 2, X1 = L / 2;
  const rnd = seeded(77);
  // the cap rail's section: 16 cm wide, its outer edge worn round, its top a little crowned
  const W = 0.16, Z0 = -0.015, Z1 = Z0 + W, T = 0.046;
  const cap: Profile = [];
  const round: number[] = [];
  const mark = (k: number): void => { while (round.length < cap.length) round.push(k); };
  arc(cap, Z0 + 0.004, -T + 0.004, 0.004, Math.PI, Math.PI * 1.5, 2);
  arc(cap, Z1 - 0.004, -T + 0.004, 0.004, -Math.PI / 2, 0, 2);
  mark(0);
  arc(cap, Z1 - 0.013, -0.013, 0.013, 0, Math.PI / 2, 5);
  mark(1);
  for (let k = 1; k < 10; k++) {
    const z = Z1 - 0.013 - ((W - 0.033) * k) / 10;
    cap.push([z, 0.003 * Math.sin((Math.PI * k) / 10)]);
  }
  mark(0);
  arc(cap, Z0 + 0.02, -0.02, 0.02, Math.PI / 2, Math.PI, 7);
  mark(1);
  const per = perimeter(cap), apex = cap.findIndex((q, i) => i > 0 && round[i] === 1 && q[0] < Z0 + 0.021 && q[1] > -0.0001);
  let sApex = 0;
  for (let i = 1; i <= apex; i++) sApex += Math.hypot(cap[i][0] - cap[i - 1][0], cap[i][1] - cap[i - 1][1]);
  // what each texture row is, round the section
  const CH = 256, rows: CapRow[] = [];
  {
    const cum = [0];
    for (let i = 1; i <= cap.length; i++) cum.push(cum[i - 1] + Math.hypot(cap[i % cap.length][0] - cap[i - 1][0], cap[i % cap.length][1] - cap[i - 1][1]));
    for (let r = 0; r < CH; r++) {
      const s = ((r + 0.5) / CH) * per;
      let i = 0;
      while (i < cap.length - 1 && cum[i + 1] < s) i++;
      const a = cap[i], b = cap[(i + 1) % cap.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const k = (s - cum[i]) / l;
      rows.push({ edge: s - sApex, ny: -(b[0] - a[0]) / l, nz: (b[1] - a[1]) / l, round: round[i] * (1 - k) + round[(i + 1) % cap.length] * k });
    }
  }
  const capSkin = paintWood(1024, CH, 3, per, 5, rows);
  const capMat = new THREE.MeshStandardMaterial({ map: capSkin.map, bumpMap: capSkin.surface, bumpScale: 1.5, roughnessMap: capSkin.surface, roughness: 1, metalness: 0 });
  const capMesh = new THREE.Mesh(extrude(cap, X0, X1, (x, s) => [(x - X0) / 3, s / per]), capMat);
  capMesh.geometry.deleteAttribute('color');

  // everything else in wood, one mesh, each piece its own shade with the grain along it
  const woodSkin = paintWood(256, 256, 1.2, 0.6, 9);
  const woodMat = new THREE.MeshStandardMaterial({ map: woodSkin.map, bumpMap: woodSkin.surface, bumpScale: 1, roughnessMap: woodSkin.surface, roughness: 1, metalness: 0, vertexColors: true });
  const wood: THREE.BufferGeometry[] = [];
  const piece = (p: Profile, x0: number, x1: number, tint: number): THREE.BufferGeometry => {
    const ou = rnd() * 10, ov = rnd() * 10;
    const g = extrude(p, x0, x1, (x, s) => [x / 1.2 + ou, s / 0.6 + ov], tint);
    wood.push(g);
    return g;
  };
  // the hull goes in a little below the rail; the outside of its planking at height y
  const tuck = 0.14, outside = (y: number): number => -y * tuck;
  // rubbing strake outside under the cap, with a half-oval stainless strip along it
  piece(roundRect(-0.03, -0.125, 0.004, -0.06, 0.012, 3), X0, X1, 0.8);
  const strip = extrude(roundRect(-0.036, -0.104, -0.026, -0.084, 0.005, 3), X0, X1, () => [0, 0]);
  // clinker planking down into the water, each plank's lower edge standing out over the next
  for (let k = 0; k < 7; k++) {
    const yTop = -0.05 - k * 0.15, h = 0.19;
    const g = piece(roundRect(-0.009, -h / 2, 0.009, h / 2, 0.004), X0, X1, 0.55 + rnd() * 0.1);
    g.rotateX(-Math.atan(tuck) + 0.07);
    g.translate(0, yTop - h / 2, outside(yTop - h / 2) + 0.012);
  }
  // inside: the ribs, the planking showing between them, the inwale under the cap, and the deck boards
  const inner = (y: number): number => outside(y) + 0.024;
  for (let x = -3.9; x <= 3.9; x += 0.3) {
    const len = 0.52;
    const g = piece(roundRect(0, -0.017, 0.042, 0.017, 0.007), -len / 2, len / 2, 0.75 + rnd() * 0.15);
    g.rotateZ(Math.PI / 2);
    g.rotateX(-Math.atan(tuck));
    g.translate(x, -0.05 - len / 2, inner(-0.05 - len / 2));
  }
  piece(roundRect(inner(-0.09) + 0.04, -0.13, inner(-0.09) + 0.08, -0.046, 0.008), X0, X1, 0.85);
  for (let k = 0; k < 3; k++) {
    const yc = -0.12 - k * 0.15;
    const g = piece(roundRect(-0.008, -0.075, 0.008, 0.075, 0.003), X0, X1, 0.6 + rnd() * 0.12);
    g.rotateX(-Math.atan(tuck));
    g.translate(0, yc, inner(yc) - 0.008);
  }
  const deckY = -0.54, deckZ = inner(deckY) + 0.045;
  for (let k = 0; k < 13; k++) {
    const z = deckZ + k * 0.096;
    piece(roundRect(z, deckY - 0.022, z + 0.09, deckY, 0.004), X0, X1, 0.7 + rnd() * 0.25);
  }
  // the black caulking between the deck boards
  const under = new THREE.PlaneGeometry(L, 1.3);
  under.rotateX(-Math.PI / 2);
  under.translate(0, deckY - 0.02, deckZ + 0.62);
  under.deleteAttribute('uv');
  under.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(8), 2));
  under.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(12).fill(0.03), 3));
  wood.push(under);
  const woodMesh = new THREE.Mesh(mergeGeometries(wood), woodMat);
  for (const g of wood) g.dispose();

  // stainless: the rod holder let into the rail (a flange, the tube going down into the dark, the pin across it), a cleat
  const steel: THREE.BufferGeometry[] = [];
  strip.deleteAttribute('uv');
  steel.push(strip);
  const holder = lathe([
    [0.0001, -0.21, 0.02], [0.0225, -0.21, 0.02], [0.0225, -0.09, 0.08], [0.0225, -0.03, 0.35], [0.023, -0.008, 0.8], [0.0245, 0.0025, 1],
    [0.028, 0.0048, 1], [0.036, 0.0052, 1], [0.043, 0.0044, 1], [0.0465, 0.0026, 1], [0.0478, 0.0004, 0.9], [0.047, -0.0015, 0.25], [0.044, -0.003, 0.05],
  ], 40);
  holder.rotateX(-0.05);
  holder.translate(-0.12, 0.003, 0.068);
  steel.push(holder);
  const pin = new THREE.CylinderGeometry(0.0032, 0.0032, 0.046, 10, 1);
  pin.rotateX(Math.PI / 2);
  pin.translate(-0.12, -0.055, 0.068);
  pin.deleteAttribute('uv');
  pin.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pin.getAttribute('position').count * 3).fill(0.12), 3));
  steel.push(pin);
  // the cleat: a base, two legs and a horn, turned and polished
  const cx = -0.95, cz = 0.065;
  const horn = lathe([[0.0001, -0.085, 1], [0.0045, -0.083, 1], [0.0065, -0.075, 1], [0.0075, -0.055, 1], [0.0085, -0.03, 1], [0.0092, 0, 1], [0.0085, 0.03, 1], [0.0075, 0.055, 1], [0.0065, 0.075, 1], [0.0045, 0.083, 1], [0.0001, 0.085, 1]], 18);
  horn.rotateZ(Math.PI / 2);
  horn.translate(cx, 0.034, cz);
  steel.push(horn);
  for (const s of [-1, 1]) {
    const leg = lathe([[0.012, 0.002, 0.6], [0.0105, 0.005, 1], [0.0075, 0.012, 1], [0.0065, 0.022, 1], [0.0068, 0.03, 1], [0.0001, 0.032, 1]], 16);
    leg.scale(1.3, 1, 1);
    leg.translate(cx + s * 0.035, 0, cz);
    steel.push(leg);
  }
  const foot = lathe([[0.0001, -0.002, 1], [0.03, -0.002, 0.5], [0.031, 0.0015, 1], [0.028, 0.004, 1], [0.0001, 0.0045, 1]], 24);
  foot.scale(2.0, 1, 0.55);
  foot.translate(cx, 0.001, cz);
  steel.push(foot);
  const steelMesh = new THREE.Mesh(mergeGeometries(steel), new THREE.MeshStandardMaterial({ color: 0xe6e9ec, metalness: 1, roughness: 0.22, vertexColors: true, side: THREE.DoubleSide }));
  for (const g of steel) g.dispose();

  group.add(capMesh, woodMesh, steelMesh);
  paintedFirst(capMesh);
  paintedFirst(woodMesh);
  group.traverse((o) => { if ((o as THREE.Mesh).isMesh) { (o as THREE.Mesh).castShadow = true; (o as THREE.Mesh).receiveShadow = true; } });
  return group;
}

// ---- the sandy bottom ----

/** A square of sea-floor sand about two and a half metres across: soft ripples, shell grit and small pebbles. */
function sandSkin(): { map: THREE.DataTexture; normal: THREE.DataTexture } {
  const N = 512;
  const map = laterTexture(N, N, true, [226, 216, 190, 255], function* (data) {
    const h = yield* paintSand(N, data);
    normalsInto(h, N, N, 4.5, normalData);
  });
  const normalData = filled(N * N, [128, 128, 255, 255]);
  const normal = dataTexture(normalData, N, N, false);
  // (jobs run in turn, so this is after the painting above)
  later((function* () {
    normal.needsUpdate = true;
  })());
  return { map, normal };
}
function* paintSand(N: number, data: Uint8Array): Generator<undefined, Float32Array> {
  const h = new Float32Array(N * N), rgb = new Float32Array(N * N * 3);
  const rnd = seeded(4242);
  // the slow changes worked out on a grid four times coarser, then blended
  const C = N / 4, warp = new Float32Array(C * C), strong = new Float32Array(C * C), tone = new Float32Array(C * C), lumps = new Float32Array(C * C);
  for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
    const u = x / C, v = y / C, i = y * C + x;
    warp[i] = tileNoise(u, v, 3, 11) * 1.6 + tileNoise(u, v, 7, 12) * 0.5;
    strong[i] = Math.min(1, Math.max(0, tileNoise(u, v, 4, 13) * 1.8 - 0.3));
    tone[i] = tileNoise(u, v, 6, 15) * 0.6 + tileNoise(u, v, 16, 16) * 0.4;
    lumps[i] = tileNoise(u, v, 32, 14);
  }
  const at = (a: Float32Array, x: number, y: number): number => {
    const x0 = x >> 2, y0 = y >> 2, u = (x & 3) * 0.25, v = (y & 3) * 0.25, x1 = (x0 + 1) % C, y1 = (y0 + 1) % C;
    return (a[y0 * C + x0] * (1 - u) + a[y0 * C + x1] * u) * (1 - v) + (a[y1 * C + x0] * (1 - u) + a[y1 * C + x1] * u) * v;
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (x === 0 && (y & 7) === 7) yield;
    const u = x / N, v = y / N, i = y * N + x;
    // ripples: crests across the tile, bent about, sharper on one side, fading out in places
    const ph = (v * 22 + u * 3 + at(warp, x, y)) % 1;
    const crest = ph < 0.7 ? Math.sin((ph / 0.7) * Math.PI * 0.5) : Math.cos(((ph - 0.7) / 0.3) * Math.PI * 0.5);
    const st = at(strong, x, y);
    const grain = hash3(x, y, 0, 77);
    h[i] = crest * st * 0.9 + at(lumps, x, y) * 0.25 + grain * 0.05;
    // colour: pale coral sand, a shade darker in the troughs and in drifts
    const t = 0.9 + (at(tone, x, y) - 0.5) * 0.16 + (grain - 0.5) * 0.08 - (1 - crest) * st * 0.07;
    rgb[i * 3] = 0.93 * t;
    rgb[i * 3 + 1] = 0.88 * t;
    rgb[i * 3 + 2] = 0.76 * t;
  }
  // shell grit and small pebbles, gathered in the troughs
  yield;
  for (let k = 0; k < 1800; k++) {
    const cx = rnd() * N, cy = rnd() * N, kind = rnd();
    const r = kind < 0.93 ? 0.6 + rnd() * 1.1 : 1.4 + rnd() * 2;
    const shell = kind < 0.8;
    const c = shell ? [0.98, 0.95, 0.88] : rnd() < 0.3 ? [0.5, 0.47, 0.42] : rnd() < 0.5 ? [0.72, 0.62, 0.5] : [0.8, 0.74, 0.66];
    // each a flake or a stone of its own shape: stretched, turned, its edge irregular
    const turn = rnd() * Math.PI, ca = Math.cos(turn), sa = Math.sin(turn), stretch = shell ? 1.3 + rnd() * 1.2 : 1 + rnd() * 0.5, ph = rnd() * 6.28;
    const R = Math.ceil(r * stretch);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const a = (dx * ca + dy * sa) / stretch, b = -dx * sa + dy * ca;
      const d = (Math.sqrt(a * a + b * b) / r) * (1 + 0.22 * Math.sin(Math.atan2(b, a) * 3 + ph));
      if (d > 1) continue;
      const i = (((Math.floor(cy) + dy) % N + N) % N) * N + (((Math.floor(cx) + dx) % N + N) % N);
      const k2 = d < 0.7 ? 1 : (1 - d) / 0.3;
      for (let j = 0; j < 3; j++) rgb[i * 3 + j] += (c[j] * (0.85 + 0.3 * (1 - d)) - rgb[i * 3 + j]) * k2;
      h[i] += shell ? 0.07 * k2 : 0.3 * Math.min(1, (1 - d) * 3) * (r / 3);
    }
  }
  yield;
  for (let i = 0; i < N * N; i++) {
    for (let j = 0; j < 3; j++) data[i * 4 + j] = srgbByte(rgb[i * 3 + j]);
    data[i * 4 + 3] = 255;
  }
  yield;
  return h;
}

/**
 * A pale sandy shoal under the water where the fish is brought in: `depth` down, level for a good way out and then
 * sloping gently away, its colour sinking into `deep` (the colour of the deep bottom) so it melts into deep water
 * with no edge. Rippled sand with shell grit and pebbles near to, and darker patches of weed.
 */
export function createShoal(depth = 1.7, reach = 60, deep = 0x0d3442): THREE.Mesh {
  const rings = 64, seg = 94;
  const sand = new THREE.Color(0xffffff), weed = new THREE.Color(0x5a5c3a), drift = new THREE.Color(0xd8d2bc), far = new THREE.Color(deep), c = new THREE.Color();
  const pos: number[] = [], col: number[] = [], uv: number[] = [], weeds: number[] = [], idx: number[] = [];
  const put = (x: number, z: number, rad: number): void => {
    const n = fbm3(x * 0.35 + 9, 0, z * 0.35 + 4, 5, 3), w = fbm3(x * 0.45, 1, z * 0.45, 8, 3);
    const fall = Math.pow(Math.max(0, Math.min(1, (rad - 7) / (reach * 0.85))), 1.3);
    pos.push(x, -depth - fall * 7 + (n - 0.5) * 0.16, z);
    uv.push(x / 2.5, z / 2.5);
    // weed in patches, drifts of a duller sand, then deeper and darker away out
    c.copy(sand).lerp(drift, Math.max(0, Math.min(1, (n - 0.45) * 3)));
    const fade = Math.max(0, Math.min(1, (rad - 6) / 24));
    // where weed grows, drawn by the shader in tufts; far off only as a darker shade
    const wd = Math.max(0, Math.min(1, (w - 0.57) / 0.07));
    weeds.push(wd * (1 - fade));
    c.lerp(weed, wd * fade * 0.6);
    c.lerp(far, fade * fade * (3 - 2 * fade));
    col.push(c.r, c.g, c.b);
  };
  put(0, 0, 0);
  for (let r = 1; r <= rings; r++) {
    const k = r / rings, rad = reach * Math.pow(k, 1.9);
    for (let s = 0; s < seg; s++) {
      const a = ((s + (r % 2) * 0.5) / seg) * Math.PI * 2;
      put(Math.cos(a) * rad, Math.sin(a) * rad, rad);
    }
  }
  for (let s = 0; s < seg; s++) idx.push(0, 1 + ((s + 1) % seg), 1 + s);
  for (let r = 1; r < rings; r++) {
    const a = 1 + (r - 1) * seg, b = 1 + r * seg;
    for (let s = 0; s < seg; s++) {
      const n = (s + 1) % seg;
      idx.push(a + s, a + n, b + s, a + n, b + n, b + s);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('weed', new THREE.Float32BufferAttribute(weeds, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  const skin = sandSkin();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: skin.map, normalMap: skin.normal, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 1, metalness: 0 });
  // the sand laid twice, the second turned and larger, so its repeats do not show
  // and weed in tufts where the `weed` attribute says, the ripples smoothed out under it
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float weed;\nvarying float vWeed;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWeed = weed;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying float vWeed;
float sHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float sNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(sHash(i), sHash(i + vec2(1.0, 0.0)), f.x), mix(sHash(i + vec2(0.0, 1.0)), sHash(i + 1.0), f.x), f.y);
}`)
      .replace('#include <map_fragment>', `
mat2 sTurn = mat2(0.809, 0.588, -0.588, 0.809);
vec2 sUv2 = sTurn * vMapUv * 0.63 + vec2(0.31, 0.17);
float sMix = smoothstep(0.3, 0.7, 0.5 + 0.5 * sin(vMapUv.x * 0.9 + 1.7 * sin(vMapUv.y * 0.55)) * sin(vMapUv.y * 0.7 + 1.3 * sin(vMapUv.x * 0.4)));
diffuseColor *= mix(texture2D(map, vMapUv), texture2D(map, sUv2), sMix);
float sTuft = 0.0;
if (vWeed > 0.01) {
  vec2 sM = vMapUv * 2.5;
  float sN = sNoise(sM * 5.0) * 0.55 + sNoise(sM * 14.0) * 0.3 + sNoise(sM * 41.0) * 0.15;
  sTuft = smoothstep(0.4, 0.75, sN + (vWeed - 0.8) * 0.6) * min(1.0, vWeed * 1.5);
  vec3 sWeed = vec3(0.1, 0.085, 0.04) * (0.55 + 0.9 * sNoise(sM * 90.0)) + vec3(0.05, 0.035, 0.0) * sNoise(sM * 3.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, sWeed, sTuft * 0.75);
}`)
      .replace('#include <normal_fragment_maps>', `
vec3 sN1 = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0, sN2 = texture2D(normalMap, sUv2).xyz * 2.0 - 1.0;
sN2.xy = sN2.xy * sTurn;
vec3 mapN = mix(sN1, sN2, sMix);
mapN.xy *= normalScale * (1.0 - sTuft * 0.8);
normal = normalize(tbn * mapN);`);
  };
  const mesh = new THREE.Mesh(g, mat);
  paintedFirst(mesh);
  mesh.name = 'catch:shoal';
  mesh.receiveShadow = true;
  return mesh;
}

// ---- dark rocks on the bottom ----

/** Join the corners a ball's triangles share, so it can be bent smoothly. */
function weld(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = src.getAttribute('position') as THREE.BufferAttribute;
  const seen = new Map<number, number>(), pos: number[] = [], idx: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const key = ((Math.round(p.getX(i) * 1e4) + 1e4) * 20001 + Math.round(p.getY(i) * 1e4) + 1e4) * 20001 + Math.round(p.getZ(i) * 1e4) + 1e4;
    let k = seen.get(key);
    if (k === undefined) {
      seen.set(key, (k = pos.length / 3));
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
    }
    idx.push(k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

const balls = new Map<number, THREE.BufferGeometry>();

/** How a stone is shaped: its half-sizes, how far it is sunk (0 sits on the sand, 0.5 half buried), how lumpy, how many flat faces. */
interface Shape { sx: number; sy: number; sz: number; bury: number; rough: number; cuts: number; edge: number; lean: number }
interface Palette { top: THREE.Color; side: THREE.Color; crust: THREE.Color; foot: THREE.Color }

/**
 * One weathered stone as a smooth lump: a squashed ball pushed about by noise and cut back by a few worn fracture
 * faces, its top leaning a little one way. Its vertex colours: dark algae turf on what faces up, bare paler stone on
 * the sides, patches of pale crust, and sand-dusted where it goes into the sand.
 */
function stone(rnd: () => number, detail: number, f: Shape, palette: Palette): THREE.BufferGeometry {
  let ball = balls.get(detail);
  if (!ball) {
    const src = new THREE.IcosahedronGeometry(1, detail);
    balls.set(detail, (ball = weld(src)));
    src.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', (ball.getAttribute('position') as THREE.BufferAttribute).clone());
  g.setIndex(ball.getIndex());
  const s = Math.floor(rnd() * 100000);
  const planes: [THREE.Vector3, number][] = [];
  for (let i = 0; i < f.cuts; i++) {
    const a = rnd() * Math.PI * 2, up = (rnd() - 0.15) * 1.3;
    planes.push([new THREE.Vector3(Math.cos(a), up, Math.sin(a)).normalize(), 0.5 + rnd() * 0.3]);
  }
  const la = rnd() * Math.PI * 2, lx = Math.cos(la) * f.lean, lz = Math.sin(la) * f.lean;
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(p.count * 3);
  const v = new THREE.Vector3(), c = new THREE.Color();
  const shade = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const big = fbm3(v.x * 1.1 + 3, v.y * 1.1, v.z * 1.1, s, 2);
    const mid = fbm3(v.x * 2.9, v.y * 2.9 + 5, v.z * 2.9, s + 5, 3);
    const fine = noise3(v.x * 11, v.y * 11, v.z * 11 + 7, s + 9);
    const rad = 1 + (big - 0.5) * 1.1 + (mid - 0.5) * 0.45 * f.rough + (fine - 0.5) * 0.05 * f.rough;
    v.multiplyScalar(rad);
    // worn fracture faces: pressed back to a plane, with a rounded edge
    for (const [n, d] of planes) {
      const over = v.dot(n) - d;
      const soft = over > -f.edge * 4 ? -f.edge * Math.log(1 + Math.exp(-over / f.edge)) : over; // smooth min(over, 0)
      v.addScaledVector(n, soft - over);
    }
    // the top leans; what is under the sand flares and flattens
    const up = Math.max(0, v.y);
    v.set(v.x * f.sx, v.y * f.sy, v.z * f.sz);
    v.y += (v.x * lx + v.z * lz) * up;
    if (v.y < 0) {
      v.y *= 0.6;
      v.x *= 1.08;
      v.z *= 1.08;
    }
    v.y -= f.sy * (f.bury * 2 - 1) * 0.6;
    p.setXYZ(i, v.x, v.y, v.z);
    shade[i] = rad;
  }
  g.computeVertexNormals();
  const nrm = g.getAttribute('normal') as THREE.BufferAttribute;
  const top = Math.max(1e-3, ...Array.from({ length: p.count }, (_, i) => p.getY(i)));
  for (let i = 0; i < p.count; i++) {
    const ny = nrm.getY(i), x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const blot = fbm3(x * 2.4, y * 2.4, z * 2.4, s + 33, 3), crust = noise3(x * 3.3 + 1, y * 3.3, z * 3.3, s + 41);
    // algae on what faces up, bare stone on the sides
    c.copy(palette.side).lerp(palette.top, Math.min(1, Math.max(0, (ny - 0.1) * 1.2 + (blot - 0.5) * 2.6)) * 0.92);
    // pale crust in patches, mostly on the sides
    c.lerp(palette.crust, Math.max(0, Math.min(1, (crust - 0.62) * 5)) * (0.75 - Math.max(0, ny) * 0.4));
    // the knuckles a shade paler, the hollows darker
    const k = Math.min(1.12, Math.max(0.55, 0.82 + (shade[i] - 1) * 1.3));
    const mottle = 0.78 + blot * 0.44;
    c.multiplyScalar(k * mottle);
    // dusted with sand toward the foot
    c.lerp(palette.foot, Math.max(0, Math.min(1, 1 - y / (top * 0.2))) * 0.4);
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Barnacles, pale flecks and pits, on a square that repeats: red darkens, green paints pale, alpha is height. */
function rockSkin(): THREE.DataTexture {
  return laterTexture(256, 256, false, [110, 40, 0, 120], paintRock);
}
function* paintRock(data: Uint8Array): Generator {
  const N = 256;
  const per = (x: number, y: number, f: number, s: number): number => {
    // noise that repeats every N pixels
    const P = f, fx = (x / N) * P, fy = (y / N) * P;
    const xi = Math.floor(fx), yi = Math.floor(fy), u = fx - xi, v = fy - yi;
    const h = (a: number, b: number): number => hash3(((a % P) + P) % P, ((b % P) + P) % P, 0, s);
    const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    return (h(xi, yi) * (1 - su) + h(xi + 1, yi) * su) * (1 - sv) + (h(xi, yi + 1) * (1 - su) + h(xi + 1, yi + 1) * su) * sv;
  };
  const height = new Float32Array(N * N), pale = new Float32Array(N * N), dark = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (x === 0 && (y & 15) === 15) yield;
    const i = y * N + x;
    const n = per(x, y, 8, 1) * 0.5 + per(x, y, 16, 2) * 0.3 + per(x, y, 64, 3) * 0.2;
    height[i] = n;
    dark[i] = per(x, y, 32, 4);
  }
  // barnacles: little pale cones with a dark mouth, in clusters
  const rnd = seeded(907);
  for (let k = 0; k < 1400; k++) {
    const cx = rnd() * N, cy = rnd() * N;
    if (per(Math.floor(cx), Math.floor(cy), 6, 9) < 0.58) continue;
    const r = 0.9 + rnd() * rnd() * 2.6;
    for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
      const d = Math.hypot(dx, dy) / r;
      if (d > 1) continue;
      const i = (((Math.floor(cy) + dy) % N + N) % N) * N + (((Math.floor(cx) + dx) % N + N) % N);
      pale[i] = Math.max(pale[i], d < 0.35 ? 0.15 : 0.85 * (1 - d * d * 0.6));
      height[i] += d < 0.35 ? 0.05 : 0.35 * (1 - d);
    }
  }
  // fine pale flecks
  for (let k = 0; k < 3200; k++) {
    const i = Math.floor(rnd() * N) * N + Math.floor(rnd() * N);
    pale[i] = Math.max(pale[i], 0.25 + rnd() * 0.35);
  }
  for (let i = 0; i < N * N; i++) {
    data[i * 4] = Math.round(255 * Math.min(1, 0.36 + height[i] * 0.22 + dark[i] * 0.12));
    data[i * 4 + 1] = Math.round(255 * Math.min(1, pale[i]));
    data[i * 4 + 2] = 0;
    data[i * 4 + 3] = Math.round(255 * Math.min(1, height[i] * 0.8));
  }
}

let rockMat: THREE.MeshStandardMaterial | null = null;
/** The stone's material: its vertex colours, with barnacles and flecks laid on from three sides, and their bumps. */
function rockMaterial(): THREE.MeshStandardMaterial {
  if (rockMat) return rockMat;
  const skin = rockSkin();
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.tRock = { value: skin };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRockP;\nvarying vec3 vRockN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRockP = position;\nvRockN = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D tRock;
varying vec3 vRockP;
varying vec3 vRockN;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec3 rw = pow(abs(normalize(vRockN)), vec3(4.0));
rw /= rw.x + rw.y + rw.z;
vec2 ra = vRockP.yz * 1.1, rb = vRockP.xz * 1.1 + 0.37, rc = vRockP.xy * 1.1 + 0.71;
vec4 rt = texture2D(tRock, ra) * rw.x + texture2D(tRock, rb) * rw.y + texture2D(tRock, rc) * rw.z;
vec4 rt2 = texture2D(tRock, ra * 3.1) * rw.x + texture2D(tRock, rb * 3.1) * rw.y + texture2D(tRock, rc * 3.1) * rw.z;
diffuseColor.rgb *= rt.r * 1.5 + rt2.r * 0.6;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.53, 0.47), max(rt.g, rt2.g * 0.5) * 0.6);
float rockH = rt.a + rt2.a * 0.4;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
  float dhx = dFdx(rockH), dhy = dFdy(rockH);
  vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
  float det = dot(dpx, r1);
  vec3 grad = sign(det) * (dhx * r1 + dhy * r2) * 0.05;
  normal = normalize(abs(det) * normal - grad);
}`);
  };
  rockMat = m;
  return m;
}

let placeholder: THREE.BufferGeometry | null = null;

/**
 * A weathered boulder on the bottom, with a smaller one or two against it and a few stones by its foot, all one
 * mesh. Centred on the bottom where the group stands; `radius` is about how far it reaches. Its foot is sunk into
 * the sand. (Its shape is worked out in spare moments, like the textures.)
 */
export function createCatchRock(seed: number, radius: number): THREE.Group {
  const rnd = seeded(seed * 7919 + 13);
  const group = new THREE.Group();
  group.name = 'catch:rock';
  if (!placeholder) {
    placeholder = new THREE.IcosahedronGeometry(0.001, 0);
    placeholder.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(placeholder.getAttribute('position').count * 3), 3));
  }
  const mesh = new THREE.Mesh(placeholder, rockMaterial());
  paintedFirst(mesh);
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  const tops = [0x232a22, 0x2b3024, 0x1f2624, 0x312f24];
  const sides = [0x5a5850, 0x4c504e, 0x615b4e, 0x4a4a44];
  const crusts = [0x8d7f69, 0x86766f, 0x7f806c];
  const pal = (): Palette => ({
    top: new THREE.Color(tops[Math.floor(rnd() * tops.length)]),
    side: new THREE.Color(sides[Math.floor(rnd() * sides.length)]),
    crust: new THREE.Color(crusts[Math.floor(rnd() * crusts.length)]),
    foot: new THREE.Color(0x9c9680),
  });
  later((function* () {
    const parts: THREE.BufferGeometry[] = [];
    const r = radius, kind = rnd();
    // the big one: a rounded boulder, a blocky one with broken faces, or a low slab
    const f: Shape = kind < 0.4
      ? { sx: r * (0.55 + rnd() * 0.12), sy: r * (0.42 + rnd() * 0.16), sz: r * (0.45 + rnd() * 0.12), bury: 0.35, rough: 1, cuts: 3, edge: 0.12, lean: 0.25 }
      : kind < 0.75
        ? { sx: r * (0.52 + rnd() * 0.12), sy: r * (0.48 + rnd() * 0.2), sz: r * (0.42 + rnd() * 0.12), bury: 0.3, rough: 0.8, cuts: 4 + Math.floor(rnd() * 2), edge: 0.05, lean: 0.35 }
        : { sx: r * (0.62 + rnd() * 0.1), sy: r * (0.32 + rnd() * 0.08), sz: r * (0.5 + rnd() * 0.1), bury: 0.35, rough: 0.9, cuts: 3, edge: 0.07, lean: 0.3 };
    const big = stone(rnd, 6, f, pal());
    big.rotateY(rnd() * Math.PI * 2);
    parts.push(big);
    yield;
    // how far the big one reaches each way, to set the others against it
    const bp = big.getAttribute('position') as THREE.BufferAttribute;
    const reach = (a: number): number => {
      let m = 0;
      for (let i = 0; i < bp.count; i++) if (bp.getY(i) > -0.02) m = Math.max(m, bp.getX(i) * Math.cos(a) + bp.getZ(i) * Math.sin(a));
      return m;
    };
    // a smaller one lying apart from it, and sometimes a second
    const side = rnd() * Math.PI * 2, n = rnd() < 0.6 ? 1 : 2;
    for (let i = 0; i < n; i++) {
      const a = side + i * (2.2 + rnd() * 1.6), k = r * (i ? 0.14 : 0.22), d = reach(a) + k * (1.4 + rnd() * 1.5);
      const small = stone(rnd, i ? 3 : 4, { sx: k * (1 + rnd() * 0.3), sy: k * (0.65 + rnd() * 0.35), sz: k, bury: 0.4, rough: 1, cuts: 2 + Math.floor(rnd() * 2), edge: 0.06, lean: 0.2 }, pal());
      small.rotateY(rnd() * 6.28);
      small.translate(Math.cos(a) * d, 0, Math.sin(a) * d);
      parts.push(small);
      yield;
    }
    // loose stones scattered round its foot
    for (let i = 0, m = 2 + Math.floor(rnd() * 4); i < m; i++) {
      const b = rnd() * Math.PI * 2, e = reach(b) * (1.2 + rnd() * 1.1), z = r * (0.02 + rnd() * rnd() * 0.06);
      const pebble = stone(rnd, 1, { sx: z * (1 + rnd() * 0.6), sy: z * (0.45 + rnd() * 0.3), sz: z, bury: 0.3, rough: 0.6, cuts: 1, edge: 0.1, lean: 0 }, pal());
      pebble.rotateY(rnd() * 6.28);
      pebble.translate(Math.cos(b) * e, 0, Math.sin(b) * e);
      parts.push(pebble);
    }
    mesh.geometry = mergeGeometries(parts);
    for (const p of parts) p.dispose();
  })());
  return group;
}
