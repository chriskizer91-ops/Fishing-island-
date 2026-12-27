/**
 * The yacht of the landing close-up: a 13 m big-game sport-fishing boat, he in the open cockpit near the stern. The
 * same boat as the one seen from above (createYacht in ../tripBoats.ts): white hull with a navy band under the rail,
 * teak, the cabin forward with dark windows and the flying bridge on top, a fighting chair, rods at the stern and a red
 * ensign. Made to look real close up, after photographs of sport-fishers: glossy white gelcoat that is not quite flat,
 * a varnished teak covering board with chrome-rimmed rod holders let into it, padded and pleated white vinyl bolsters
 * under it, a toe kick, a planked teak cockpit sole with black seams, chrome that shines.
 *
 * Everything is merged by material (eight drawing calls). Three pictures are painted in code in spare moments: the
 * teak, the pleated vinyl, and the light round the boat that its chrome, glass and gloss reflect (see boatLightSkin).
 */
import * as THREE from 'three';
import { extrude, lathe, laterTexture, noise3, paintedFirst, roundRect, seeded, srgbByte, wrapNoise } from '../closeup';
import { clamp, grid, lin, mix, smooth, steps, type C3, type V3 } from '../build';
import { shine } from './light';
import { FLOOR, hullShare, type CatchBoat, type HullPlan } from './hull';

const PLAN: HullPlan = { beam: 4.1, bow: -9.5, bowFrom: -2.6, sternFrom: 1.0, stern: 2.6, transom: 0.88 };

/** Where the cabin's after bulkhead stands: the cockpit is aft of it. */
const BULK = -2.8;
/** The covering board's width: as wide as the limits allow on the near side where he stands, wider elsewhere. */
const W_NEAR = 0.155, W_FAR = 0.22;
/** The roof of the cabin (the flying bridge's floor) and the bridge deck's top. */
const ROOF = 1.34, BRIDGE = 1.48;

// (the same sums as hullEdges, without making an object each time: they are asked for thousands of times)
const half = (x: number): number => (PLAN.beam / 2) * hullShare(PLAN, x);
const near = (x: number): number => PLAN.beam / 2 - half(x);
const far = (x: number): number => PLAN.beam / 2 + half(x);
/** The sheer: level along the cockpit, stepping up in a sweep to the cabin's deck, then rising gently toward the bow. */
const sheer = (x: number): number => (x >= BULK ? 0 : 0.3 * smooth(BULK, BULK - 0.7, x) + 0.012 * Math.pow(BULK - x, 1.5));
/** The near covering board's width at x: narrow by him, widening round the stern quarter. */
const wNear = (x: number): number => mix(W_NEAR, W_FAR, smooth(1.0, 2.0, x));

/** Varnished teak: the painted teak taken a shade deeper and redder. */
const VARNISH: C3 = [0.74, 0.5, 0.32];
const WHITE = lin(0xf4f3ef), NAVY = lin(0x1d3b5c), BOTTOM = lin(0x1f2731), BLACK: C3 = [0.012, 0.012, 0.014];
const grey = (k: number): C3 => [WHITE[0] * k, WHITE[1] * k, WHITE[2] * k];

// ---- outlines in plan, and things swept along them ----

type P2 = [number, number];
/** A point of an outline in plan, the way into the boat at it, and how far along the outline it is. */
interface PP { x: number; z: number; nx: number; nz: number; s: number }

/** Round the corners of a polyline: each corner is cut back `r` along both sides and joined by a smooth curve. */
function roundCorners(src: P2[], corners: number[], r: number, n = 8): { pts: P2[]; mids: P2[] } {
  const out: P2[] = [], mids: P2[] = [];
  const cut = (c: number, dir: number): { p: P2; i: number } => {
    let d = 0, i = c;
    for (;;) {
      const j = i + dir;
      if (j < 0 || j >= src.length) return { p: src[i], i };
      const l = Math.hypot(src[j][0] - src[i][0], src[j][1] - src[i][1]);
      if (d + l >= r) {
        const k = (r - d) / l;
        return { p: [src[i][0] + (src[j][0] - src[i][0]) * k, src[i][1] + (src[j][1] - src[i][1]) * k], i: j };
      }
      d += l;
      i = j;
    }
  };
  let i = 0;
  for (const c of corners.slice().sort((a, b) => a - b)) {
    const A = cut(c, -1), B = cut(c, 1), C = src[c];
    while (i <= A.i) out.push(src[i++]);
    for (let k = 0; k <= n; k++) {
      const t = k / n, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), e = t * t;
      out.push([A.p[0] * a + C[0] * b + B.p[0] * e, A.p[1] * a + C[1] * b + B.p[1] * e]);
      if (k === n / 2) mids.push(out[out.length - 1]);
    }
    i = B.i;
  }
  while (i < src.length) out.push(src[i++]);
  // (drop points that fell on top of each other)
  return { pts: out.filter((p, k) => k === 0 || Math.hypot(p[0] - out[k - 1][0], p[1] - out[k - 1][1]) > 1e-4), mids };
}
/** Arc length and the inward direction (to the left going along) at each point. */
function pathOf(pts: P2[]): PP[] {
  let s = 0;
  return pts.map((p, i) => {
    if (i > 0) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1;
    return { x: p[0], z: p[1], nx: -tz / l, nz: tx / l, s };
  });
}
/** The part of a path with x >= x0 (the cockpit), cut exactly at x0 at both ends. */
function aftOf(pts: P2[], x0: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[i - 1];
    if (q && (q[0] < x0) !== (p[0] < x0)) {
      const k = (x0 - q[0]) / (p[0] - q[0]);
      out.push([x0, q[1] + (p[1] - q[1]) * k]);
    }
    if (p[0] >= x0) out.push(p);
  }
  return out;
}
const nearestIndex = (pts: P2[], p: P2): number => {
  let best = 0;
  pts.forEach((q, i) => { if (Math.hypot(q[0] - p[0], q[1] - p[1]) < Math.hypot(pts[best][0] - p[0], pts[best][1] - p[1])) best = i; });
  return best;
};

/** One row of a cross-section swept along a path: `d` in from the path (negative is out), at height `y`, its colour. */
interface Row { d: number | ((p: PP) => number); y: (p: PP) => number; c: C3 | ((p: PP) => C3) }
/**
 * A cross-section swept along a path in plan, as a smooth sheet. `inward` turns it to face into the boat. `su` and
 * `sv` are the metres one picture covers along and round; `wave` lets the surface wander a millimetre or two, as a
 * real moulding does, so its reflections are never ruler straight.
 */
function sweep(path: PP[], rows: Row[], o: { inward?: boolean; su?: number; sv?: number; wave?: number; cap?: boolean } = {}): THREE.BufferGeometry {
  const nu = path.length, nv = rows.length, pos = new Float32Array(nu * nv * 3), col = new Float32Array(nu * nv * 3), uv = new Float32Array(nu * nv * 2);
  for (let i = 0; i < nu; i++) {
    const p = path[i], cap = o.cap ? Math.max(0, half(p.x) * 0.9) : Infinity;
    let along = 0, px = 0, py = 0, pz = 0;
    for (let j = 0; j < nv; j++) {
      const r = rows[j];
      let d = typeof r.d === 'number' ? r.d : r.d(p);
      const y = r.y(p);
      d = Math.min(d, cap);
      if (o.wave) d += o.wave * (noise3(p.x * 1.6 + 7, y * 3.1, p.z * 1.6, 5) - 0.5) * 2;
      const x = p.x + p.nx * d, z = p.z + p.nz * d, k = i * nv + j;
      if (j > 0) along += Math.sqrt((x - px) * (x - px) + (y - py) * (y - py) + (z - pz) * (z - pz));
      px = x; py = y; pz = z;
      pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
      const c = typeof r.c === 'function' ? r.c(p) : r.c;
      col[k * 3] = c[0]; col[k * 3 + 1] = c[1]; col[k * 3 + 2] = c[2];
      uv[k * 2] = p.s / (o.su ?? 1); uv[k * 2 + 1] = along / (o.sv ?? 1);
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) {
    const a = i * nv + j, b = a + nv, c = a + 1, d = b + 1;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // which way it faces: looked at in the middle
  const m = Math.floor(nu / 2), P = path[m], n = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  for (let j = 0; j < nv - 1; j++) {
    A.fromArray(pos, (m * nv + j) * 3);
    B.fromArray(pos, ((m + 1) * nv + j) * 3).sub(A);
    C.fromArray(pos, (m * nv + j + 1) * 3).sub(A);
    n.add(B.cross(C));
  }
  if ((n.x * P.nx + n.z * P.nz > 0) !== !!o.inward) flip(g);
  return g;
}
/** A smooth sheet through rows of points: `at(v, u)` for each v (along) and u (across); turned so the normal at the middle points along `face`. */
function sheet(vs: number[], us: number[], at: (v: number, u: number) => V3, col: (v: number, u: number) => C3, face: V3): THREE.BufferGeometry {
  const pos: number[] = [], c: number[] = [], idx: number[] = [], nu = us.length;
  for (const v of vs) for (const u of us) { pos.push(...at(v, u)); c.push(...col(v, u)); }
  for (let j = 0; j < vs.length - 1; j++) for (let i = 0; i < nu - 1; i++) {
    const a = j * nu + i;
    idx.push(a, a + 1, a + nu, a + 1, a + nu + 1, a + nu);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const n = g.getAttribute('normal') as THREE.BufferAttribute, m = Math.floor(vs.length / 2) * nu + Math.floor(nu / 2);
  if (n.getX(m) * face[0] + n.getY(m) * face[1] + n.getZ(m) * face[2] < 0) flip(g);
  return g;
}
/** Turn a sheet inside out. */
function flip(g: THREE.BufferGeometry): void {
  const idx = g.getIndex();
  if (idx) for (let k = 0; k < idx.count; k += 3) { const t = idx.getX(k + 1); idx.setX(k + 1, idx.getX(k + 2)); idx.setX(k + 2, t); }
  const nr = g.getAttribute('normal');
  for (let k = 0; k < nr.count; k++) nr.setXYZ(k, -nr.getX(k), -nr.getY(k), -nr.getZ(k));
}

/** A round tube along a line of points (open ends), its radius at each point; for rails, rods and poles. */
function pipe(pts: V3[], r: number | number[], sides = 8, col: C3 = [1, 1, 1]): THREE.BufferGeometry {
  const P = pts.map((p) => new THREE.Vector3(...p)), n = P.length;
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  const T = new THREE.Vector3(), S = new THREE.Vector3(), U = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let prevU: THREE.Vector3 | null = null;
  for (let i = 0; i < n; i++) {
    T.copy(P[Math.min(n - 1, i + 1)]).sub(P[Math.max(0, i - 1)]).normalize();
    // carry the frame along the tube so it does not twist
    if (!prevU) U.copy(Math.abs(T.dot(up)) > 0.95 ? new THREE.Vector3(1, 0, 0) : up);
    else U.copy(prevU);
    S.crossVectors(T, U).normalize();
    U.crossVectors(S, T).normalize();
    prevU = U.clone();
    const rad = typeof r === 'number' ? r : r[i];
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const nx = S.x * c + U.x * s, ny = S.y * c + U.y * s, nz = S.z * c + U.z * s;
      pos.push(P[i].x + nx * rad, P[i].y + ny * rad, P[i].z + nz * rad);
      nor.push(nx, ny, nz);
    }
    if (i < n - 1) for (let k = 0; k < sides; k++) {
      const a = i * (sides + 1) + k, b = a + sides + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return paint(g, col);
}
/** Points along a polyline with its corners rounded, in 3D (y kept from the corners). */
function railLine(corners: V3[], r: number): V3[] {
  const flat = roundCorners(corners.map((c) => [c[0], c[2]] as P2), corners.slice(1, -1).map((_, i) => i + 1), r, 6).pts;
  const y = corners[0][1];
  const out: V3[] = [];
  // (straight stretches cut into lengths, so the tube bends smoothly where it should)
  flat.forEach((p, i) => {
    if (i > 0) {
      const q = flat[i - 1], l = Math.hypot(p[0] - q[0], p[1] - q[1]), m = Math.ceil(l / 0.6);
      for (let k = 1; k < m; k++) out.push([q[0] + ((p[0] - q[0]) * k) / m, y, q[1] + ((p[1] - q[1]) * k) / m]);
    }
    out.push([p[0], y, p[1]]);
  });
  return out;
}
/** Every vertex the same colour (multiplied by what the material is). */
function paint(g: THREE.BufferGeometry, c: C3): THREE.BufferGeometry {
  const n = g.getAttribute('position').count, a = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i += 3) { a[i] = c[0]; a[i + 1] = c[1]; a[i + 2] = c[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
/** A plain shape in plan (x, z) extruded downward from `top` with rounded edges all round. */
function slabFrom(shape: THREE.Shape, top: number, thick: number, round: number, segs = 2): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.001, thick - 2 * round), bevelEnabled: true, bevelThickness: round, bevelSize: round, bevelOffset: -round, bevelSegments: segs, curveSegments: 6 });
  g.rotateX(Math.PI / 2);
  g.translate(0, top - round, 0);
  return g;
}
/** A shape from a closed outline, leaving out points that lie on a straight run (extruding them would cost for nothing). */
const shapeOf = (pts: P2[]): THREE.Shape => {
  const keep = pts.filter((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length];
    const cr = (p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0]), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return Math.abs(cr) / l > 0.0004;
  });
  return new THREE.Shape(keep.map(([a, b]) => new THREE.Vector2(a, b)));
};
/** A box `w` by `h` by `d` with edges rounded to `r`, centred on (x, y, z): cushions, cabinets, treads. */
function rbox(w: number, h: number, d: number, r: number, x: number, y: number, z: number, m = 3): THREE.BufferGeometry {
  // a ball cut into eight corners and pulled apart to the box's size: the faces between are flat, the edges round
  r = Math.min(r, w / 2.01, h / 2.01, d / 2.01);
  const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r, cols = 4 * (m + 1), rows = 2 * (m + 1);
  const pos = new Float32Array(cols * rows * 3), nor = new Float32Array(cols * rows * 3), uv = new Float32Array(cols * rows * 2), idx: number[] = [];
  for (let j = 0; j < rows; j++) {
    const up = j < m + 1 ? -1 : 1, lat = (up * Math.PI / 2) * (j < m + 1 ? 1 - j / m : (j - m - 1) / m);
    for (let i = 0; i < cols; i++) {
      const q = Math.floor(i / (m + 1)), lon = (q + (i % (m + 1)) / m) * (Math.PI / 2);
      const dx = Math.cos(lat) * Math.cos(lon), dy = Math.sin(lat), dz = Math.cos(lat) * Math.sin(lon);
      const sx = q === 0 || q === 3 ? 1 : -1, sz = q < 2 ? 1 : -1, k = j * cols + i;
      const px = sx * hx + dx * r, py = up * hy + dy * r, pz = sz * hz + dz * r;
      pos[k * 3] = px + x; pos[k * 3 + 1] = py + y; pos[k * 3 + 2] = pz + z;
      nor[k * 3] = dx; nor[k * 3 + 1] = dy; nor[k * 3 + 2] = dz;
      uv[k * 2] = (px + pz) / 0.4 + 0.5; uv[k * 2 + 1] = py / h + 0.5;
      if (j < rows - 1) {
        const i2 = (i + 1) % cols, a = k, b = j * cols + i2, c = a + cols, e = b + cols;
        idx.push(a, c, b, b, c, e);
      }
    }
  }
  // the middles of the top and the bottom
  const pole = (j: number, flipIt: boolean): void => {
    const c = [0, m + 1, 2 * (m + 1), 3 * (m + 1)].map((i) => j * cols + i);
    if (flipIt) idx.push(c[0], c[1], c[2], c[0], c[2], c[3]);
    else idx.push(c[0], c[2], c[1], c[0], c[3], c[2]);
  };
  pole(0, true);
  pole(rows - 1, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
/** A plain box, for bits too small to show their edges. */
function box(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}
/** Place a piece made about the origin: turn it so its y points along `dir`, then move it to `at`. */
function placeAlong(g: THREE.BufferGeometry, at: THREE.Vector3, dir: THREE.Vector3, spin = 0): THREE.BufferGeometry {
  if (spin) g.rotateY(spin);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()));
  g.translate(at.x, at.y, at.z);
  return g;
}

// ---- pictures painted in code ----

/**
 * Teak, 2 m by 0.5 m in one picture, the grain along u: straight close growth lines that wander a little, fibres,
 * boards of a shade lighter or darker, now and then a dark mineral streak. It is its own bump map too: the darker late
 * wood lies a touch lower.
 */
function teakSkin(): THREE.DataTexture {
  const W = 1024, H = 512;
  return laterTexture(W, H, true, [150, 98, 52, 255], function* (data) {
    const cw = W / 8, ch = H / 8;
    const warp = new Float32Array(cw * ch), tone = new Float32Array(cw * ch), streak = new Float32Array(cw * ch);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const u = x / cw, v = y / ch, i = y * cw + x;
      warp[i] = wrapNoise(u * 3, v * 5, 3, 5, 11) * 2.2 + wrapNoise(u * 9, v * 14, 9, 14, 12) * 0.7;
      tone[i] = wrapNoise(u * 2, v * 7, 2, 7, 13) * 0.6 + wrapNoise(u * 7, v * 22, 7, 22, 14) * 0.4;
      streak[i] = wrapNoise(u * 5, v * 40, 5, 40, 15);
    }
    const at = (a: Float32Array, x: number, y: number): number => {
      const fx = x / 8, fy = y / 8, x0 = Math.floor(fx) % cw, y0 = Math.floor(fy) % ch, x1 = (x0 + 1) % cw, y1 = (y0 + 1) % ch, u = fx - Math.floor(fx), v = fy - Math.floor(fy);
      return (a[y0 * cw + x0] * (1 - u) + a[y0 * cw + x1] * u) * (1 - v) + (a[y1 * cw + x0] * (1 - u) + a[y1 * cw + x1] * u) * v;
    };
    const RINGS = 120; // growth lines across the picture: about 4 mm apart
    for (let y = 0; y < H; y++) {
      if ((y & 7) === 7) yield;
      for (let x = 0; x < W; x++) {
        const v = y / H, g = v * RINGS + at(warp, x, y), ring = g - Math.floor(g);
        const late = Math.pow(ring, 5) + Math.max(0, 1 - ring * 12) * 0.5;
        const fibre = wrapNoise((x / W) * 160, y * 0.5, 160, H / 2, 16);
        const t = 0.84 + at(tone, x, y) * 0.32;
        const st = smooth(0.78, 0.9, at(streak, x, y)) * 0.45;
        const k = t * (0.9 + fibre * 0.2) * (1 - 0.42 * late) * (1 - st);
        const o = (y * W + x) * 4;
        data[o] = srgbByte(0.5 * k);
        data[o + 1] = srgbByte(0.27 * k * (1 - 0.05 * late));
        data[o + 2] = srgbByte(0.105 * k * (1 - 0.15 * late));
        data[o + 3] = 255;
      }
    }
  });
}

/**
 * Pleated white vinyl, one grey picture that is both the shading and the height: four puffed pleats across, a deep
 * seam between each with a row of stitches either side, flattening out to the piped edges at the top and bottom.
 */
function vinylSkin(): THREE.DataTexture {
  const N = 256;
  return laterTexture(N, N, false, [235, 235, 235, 255], function* (data) {
    const rnd = seeded(31);
    for (let y = 0; y < N; y++) {
      if ((y & 15) === 15) yield;
      const v = y / N, edge = smooth(0, 0.13, v) * smooth(1, 0.87, v);
      for (let x = 0; x < N; x++) {
        const f = (x / N) * 4 - Math.floor((x / N) * 4), seam = Math.min(f, 1 - f) * 64; // pixels from the nearest seam
        const puff = Math.pow(Math.sin(Math.PI * f), 0.55);
        let k = mix(0.9, 0.7 + 0.3 * puff, edge);
        if (seam < 1.6) k = mix(k, 0.38, edge);
        else if (seam > 3.2 && seam < 4.6 && y % 7 < 4) k *= 1 - 0.18 * edge;
        // piping along the top and bottom edges
        const pv = Math.min(v, 1 - v) * N;
        if (pv < 6) k = 0.78 + 0.2 * Math.sin((pv / 6) * Math.PI);
        k *= 0.97 + rnd() * 0.05;
        const b = clamp(Math.round(k * 255), 0, 255), o = (y * N + x) * 4;
        data[o] = data[o + 1] = data[o + 2] = b;
        data[o + 3] = 255;
      }
    }
  });
}

// ---- the boat ----

export function createCatchYacht(): CatchBoat {
  const rnd = seeded(1313);
  const parts = { gel: [] as THREE.BufferGeometry[], teakV: [] as THREE.BufferGeometry[], teakD: [] as THREE.BufferGeometry[], vinyl: [] as THREE.BufferGeometry[], chrome: [] as THREE.BufferGeometry[], glass: [] as THREE.BufferGeometry[], plastic: [] as THREE.BufferGeometry[], gold: [] as THREE.BufferGeometry[] };
  type Part = keyof typeof parts;
  const add = (k: Part, g: THREE.BufferGeometry, c?: C3): void => {
    if (c) paint(g, c);
    parts[k].push(g);
  };

  // the outline of the hull at the rail, all the way round: bow, near side, transom, far side, bow
  const xs: number[] = [];
  for (let x = PLAN.bow; x < -3.4; x += 0.3) xs.push(x);
  for (let x = -3.4; x < PLAN.stern - 0.05; x += 0.19) xs.push(x);
  xs.push(BULK, PLAN.stern);
  xs.sort((a, b) => a - b);
  const sideX = xs.filter((x, i) => i === 0 || x - xs[i - 1] > 0.02);
  const outline: P2[] = sideX.map((x) => [x, near(x)]);
  const cA = outline.length - 1;
  const zA = near(PLAN.stern), zB = far(PLAN.stern);
  for (let k = 1; k < 12; k++) outline.push([PLAN.stern, zA + ((zB - zA) * k) / 12]);
  const cB = outline.length;
  for (let i = sideX.length - 1; i >= 0; i--) outline.push([sideX[i], far(sideX[i])]);
  const O = roundCorners(outline, [cA, cB], 0.1);
  const hullPath = pathOf(O.pts);

  // the inner edge of the covering board round the cockpit
  const inner: P2[] = [];
  const xi = PLAN.stern - W_FAR, cockX = sideX.filter((x) => x >= BULK && x < xi);
  for (const x of cockX) inner.push([x, near(x) + wNear(x)]);
  inner.push([xi, near(xi) + wNear(xi)]);
  const iA = inner.length - 1, zi0 = near(xi) + wNear(xi), zi1 = far(xi) - W_FAR;
  for (let k = 1; k < 10; k++) inner.push([xi, zi0 + ((zi1 - zi0) * k) / 10]);
  inner.push([xi, zi1]);
  const iB = inner.length - 1;
  for (let i = cockX.length - 1; i >= 0; i--) inner.push([cockX[i], far(cockX[i]) - W_FAR]);
  const I = roundCorners(inner, [iA, iB], 0.3, 10);
  const innerPath = pathOf(I.pts);

  // ---- the hull ----
  // From the rail down: a hull-deck flange under the covering board, the chrome strake, the navy band, glossy white
  // topsides, a navy boot stripe at the waterline, dark antifouling below, rounding under to the chine.
  const cockpit = (p: PP): number => smooth(BULK - 0.06, BULK, p.x);
  const sh = (p: PP): number => sheer(p.x);
  const band: Row[] = [
    { d: 0.03, y: (p) => sh(p) - 0.033 * cockpit(p), c: WHITE },
    { d: 0.017, y: (p) => sh(p) - 0.006 - 0.035 * cockpit(p), c: WHITE },
    { d: 0.012, y: (p) => sh(p) - 0.02 - 0.025 * cockpit(p), c: WHITE },
    { d: 0.012, y: (p) => sh(p) - 0.058, c: WHITE },
    { d: 0.012, y: (p) => sh(p) - 0.092, c: grey(0.96) },
    { d: 0.0122, y: (p) => sh(p) - 0.0955, c: NAVY },
    { d: 0.0135, y: (p) => sh(p) - 0.16, c: NAVY },
    { d: 0.0148, y: (p) => sh(p) - 0.2255, c: NAVY },
    { d: 0.015, y: (p) => sh(p) - 0.229, c: WHITE },
    // (the lower topsides a touch cooler: the water's light on them)
    { d: 0.019, y: (p) => Math.min(sh(p) - 0.3, -0.3), c: [WHITE[0] * 0.95, WHITE[1] * 0.97, WHITE[2]] },
    { d: 0.024, y: () => -0.428, c: [WHITE[0] * 0.86, WHITE[1] * 0.9, WHITE[2] * 0.95] },
    { d: 0.0245, y: () => -0.4315, c: NAVY },
    { d: 0.027, y: () => -0.48, c: NAVY },
    { d: 0.0275, y: () => -0.4835, c: BOTTOM },
    { d: 0.032, y: () => -0.56, c: BOTTOM },
    { d: 0.045, y: () => -0.62, c: BOTTOM },
    { d: 0.07, y: () => -0.66, c: BOTTOM },
    { d: 0.11, y: () => -0.68, c: BOTTOM },
  ];
  add('gel', sweep(hullPath, band, { wave: 0.0018, cap: true }));
  // the slim chrome rubbing strake
  const strake: Row[] = [[0.012, -0.06], [0.006, -0.0605], [0.0015, -0.0655], [-0.001, -0.074], [0.0015, -0.0825], [0.006, -0.0875], [0.012, -0.088]].map(([d, y]) => ({ d, y: (p: PP) => sh(p) + y, c: [1, 1, 1] as C3 }));
  add('chrome', sweep(hullPath, strake, { cap: true }));
  // fittings on the near topsides: the cockpit's scupper outlets aft, each with a chrome rim and a rubber flap, and a
  // small through-hull forward
  const onHull = (g: THREE.BufferGeometry, x: number, y: number): void => {
    g.rotateX(-Math.PI / 2);
    g.translate(x, y, near(x) + 0.012 + ((y + 0.229) / (-0.428 + 0.229)) * 0.009 - 0.0005);
  };
  for (const x of [1.45, 2.1]) {
    const rim = lathe([[0.028, 0, 0.6], [0.032, 0.004, 1], [0.04, 0.006, 1], [0.047, 0.004, 1], [0.05, 0, 0.7]], 20);
    rim.scale(1.5, 1, 1);
    onHull(rim, x, -0.37);
    add('chrome', rim);
    const flap = rbox(0.08, 0.05, 0.006, 0.004, 0, 0, 0, 1);
    flap.rotateX(-0.12);
    flap.translate(x, -0.372, near(x) + 0.0145);
    add('plastic', flap, [0.03, 0.03, 0.035]);
  }
  {
    const th = lathe([[0.0001, 0.006, 0.15], [0.012, 0.006, 0.2], [0.014, 0.004, 1], [0.022, 0.003, 1], [0.026, 0, 0.7]], 16);
    onHull(th, -1.85, -0.4);
    add('chrome', th);
  }
  // the bottom: a deep vee from chine to keel, the keel rising to the stem
  const chineIn = (x: number): number => Math.min(0.11, half(x) * 0.9);
  const keelY = (x: number): number => -1.1 + 0.42 * (1 - smooth(PLAN.bow, -4.5, x));
  const bottomAt = (x: number, u: number): V3 => {
    const zn = near(x) + chineIn(x), zf = far(x) - chineIn(x), t = Math.abs(u - 0.5) * 2;
    return [x, keelY(x) + (-0.68 - keelY(x)) * Math.pow(t, 1.25), mix(zn, zf, u)];
  };
  const xEnd = PLAN.stern - 0.11, bx = [...sideX.filter((x, i) => x < xEnd - 0.05 && (x < -3.4 || i % 2 === 0)), xEnd];
  add('gel', sheet(bx, steps(16), bottomAt, () => BOTTOM, [0, -1, 0]));
  // the transom below the topsides, down to the vee
  {
    const pts: P2[] = steps(16).map((u) => { const p = bottomAt(xEnd, u); return [-p[2], p[1]]; });
    const g = new THREE.ShapeGeometry(shapeOf(pts));
    g.rotateY(Math.PI / 2);
    g.translate(xEnd, 0, 0);
    add('gel', g, BOTTOM);
  }

  // ---- the covering board: three lengths of varnished teak, mitred at the stern corners ----
  const Oc = aftOf(O.pts, BULK);
  const oM = O.mids.map((m) => nearestIndex(Oc, m)), iM = I.mids.map((m) => nearestIndex(I.pts, m));
  const boards: [P2[], P2[], boolean][] = [
    [Oc.slice(0, oM[0] + 1), I.pts.slice(0, iM[0] + 1), false],
    [Oc.slice(oM[0], oM[1] + 1), I.pts.slice(iM[0], iM[1] + 1), true],
    [Oc.slice(oM[1]), I.pts.slice(iM[1]), false],
  ];
  for (const [out, inn, across] of boards) {
    const g = slabFrom(shapeOf([...out, ...inn.slice().reverse()]), 0, 0.036, 0.011, 2);
    const p = g.getAttribute('position') as THREE.BufferAttribute, uv = g.getAttribute('uv') as THREE.BufferAttribute;
    const ou = rnd() * 3, ov = rnd();
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
      uv.setXY(k, ((across ? z : x) + ou) / 2, ((across ? x : z) - y * 0.6 + ov) / 0.5);
    }
    add('teakV', g, VARNISH);
  }

  // ---- inside the cockpit: the moulded inner side with its toe kick, and the padded bolster under the board ----
  // (the toe kick stays more than 6 cm in from the rail's outer edge: the sea is drawn up to there, and the sole is
  // a little below the waterline)
  const liner: Row[] = [
    [0.06, -0.034, 1], [0.08, -0.05, 0.85], [0.08, -0.3, 0.8], [0.079, -0.4, 0.95], [0.074, -0.418, 1], [0.077, -0.431, 0.8],
    [0.083, -0.439, 0.45], [0.088, -0.446, 0.35], [0.09, -0.46, 0.42], [0.09, -0.528, 0.5], [0.086, -0.54, 0.4], [0.078, -0.546, 0.3],
  ].map(([e, y, k]) => ({ d: -e, y: () => y, c: grey(k) }));
  add('gel', sweep(innerPath, liner, { inward: true, wave: 0.001 }));
  const bolster: Row[] = [
    [0.075, -0.037, 0.55], [0.045, -0.043, 0.7], [0.02, -0.056, 0.88], [0.008, -0.08, 0.97], [0.003, -0.115, 1], [0.002, -0.155, 1],
    [0.004, -0.2, 0.98], [0.01, -0.24, 0.92], [0.024, -0.272, 0.82], [0.048, -0.293, 0.68], [0.078, -0.304, 0.5],
  ].map(([e, y, k]) => ({ d: -e, y: () => y, c: [k, k, k * 0.98] as C3 }));
  const pad = sweep(innerPath, bolster, { inward: true, su: 0.32 });
  // (round the bolster the picture runs top to bottom exactly once)
  const pv = pad.getAttribute('uv') as THREE.BufferAttribute;
  for (let k = 0; k < pv.count; k++) pv.setY(k, (k % bolster.length) / (bolster.length - 1));
  add('vinyl', pad);

  // scuppers in the toe kick aft, where the cockpit drains: a dark mouth behind a chrome grille
  for (const [x, side] of [[1.45, -1], [2.05, -1], [1.6, 1], [2.1, 1]]) {
    const z = side < 0 ? near(x) + wNear(x) - 0.089 : far(x) - W_FAR + 0.089, y = FLOOR + 0.045;
    add('plastic', box(0.15, 0.055, 0.004, x, y, z), [0.02, 0.02, 0.025]);
    add('chrome', box(0.16, 0.007, 0.008, x, y + 0.031, z));
    add('chrome', box(0.16, 0.007, 0.008, x, y - 0.031, z));
    for (let k = -3; k <= 3; k++) add('chrome', box(0.006, 0.055, 0.006, x + k * 0.022, y, z - side * 0.002));
  }

  // ---- the cockpit sole: teak planks fore and aft with black seams, a fish hatch in it ----
  const zLo = 0.067, zHi = far(0) - W_FAR + 0.09, PW = 0.09, GAP = 0.009;
  const xMax = (z: number): number => {
    let x = PLAN.stern - W_FAR + 0.09;
    while (x > 0.8 && (z < near(x) + wNear(x) - 0.09 || z > far(x) - W_FAR + 0.09)) x -= 0.02;
    return x;
  };
  const HATCH = { x0: 0.6, x1: 1.65, z0: 0, z1: 0 };
  {
    const n = Math.floor((zHi - zLo) / (PW + GAP));
    HATCH.z0 = zLo + 13 * (PW + GAP) - GAP / 2;
    HATCH.z1 = zLo + 29 * (PW + GAP) - GAP / 2;
    for (let k = 0; k < n; k++) {
      const z = zLo + k * (PW + GAP), x1 = Math.min(xMax(z), xMax(z + PW));
      // long lengths of teak, only now and then a butt joint
      const cuts = [BULK];
      const inHatch = k >= 13 && k < 29, x = BULK + 1.2 + rnd() * 3;
      if (rnd() < 0.3 && x < x1 - 0.6 && !(inHatch && x > HATCH.x0 - 0.3 && x < HATCH.x1 + 0.3)) cuts.push(x);
      if (inHatch) cuts.push(HATCH.x0, HATCH.x1);
      cuts.push(x1);
      cuts.sort((a, b) => a - b);
      for (let c = 0; c < cuts.length - 1; c++) {
        const a = cuts[c] + (c ? 0.0025 : 0), b = cuts[c + 1] - 0.0025;
        if (b - a < 0.05) continue;
        const ou = rnd() * 4, ov = rnd() * 0.5, tint = 0.68 + rnd() * 0.22, edge = 1 - 0.35 * smooth(0.25, 0, Math.min(z - zLo, zHi - z - PW));
        const g = extrude(roundRect(z, FLOOR - 0.022, z + PW, FLOOR, 0.004, 2), a, b, (xx, s) => [(xx + ou) / 2, (s + ov) / 0.5], 1);
        add('teakD', g, [tint * edge, tint * 0.86 * edge, tint * 0.72 * edge]);
      }
    }
    // the margin plank: a strip of teak following the cockpit's curve along the toe kick, the planks' ends let into it
    const margin: Row[] = [[0.096, -0.006], [0.094, 0.0012], [0.0, 0.0012], [-0.004, -0.001], [-0.005, -0.02]].map(([e, y]) => ({ d: -e, y: () => FLOOR + y, c: [0.78, 0.66, 0.52] as C3 }));
    add('teakD', sweep(innerPath, margin, { inward: true, su: 2, sv: 0.5 }));
    // the black seams: what shows between the planks
    const under = new THREE.PlaneGeometry(PLAN.stern - BULK, zHi - zLo + 0.1);
    under.rotateX(-Math.PI / 2);
    under.translate((PLAN.stern + BULK) / 2, FLOOR - 0.016, (zLo + zHi) / 2);
    add('plastic', under, BLACK);
    // a flush chrome lifting ring at the hatch's after edge
    const ring = lathe([[0.0001, 0, 0.3], [0.022, 0, 0.4], [0.024, 0.002, 1], [0.03, 0.003, 1], [0.034, 0.001, 1], [0.034, -0.001, 0.6]], 18);
    ring.scale(1, 1, 1.6);
    ring.translate(HATCH.x1 - 0.07, FLOOR, (HATCH.z0 + HATCH.z1) / 2);
    add('chrome', ring);
  }

  // ---- the cabin forward: its after bulkhead with a sliding door and a window, the house, the bridge above ----
  // (a sport-fisher's house: straight sides close to the hull's, a raked windscreen, dark glass wrapping round it)
  const HOUSE_IN = 0.12, FRONT_TOP = -6.2, FRONT_FOOT = -7.0, FOOT_H = 0.4;
  const roofY = (x: number): number => {
    if (x >= FRONT_TOP) return ROOF;
    const s = sheer(x);
    if (x >= FRONT_FOOT) return mix(ROOF, s + FOOT_H, (FRONT_TOP - x) / (FRONT_TOP - FRONT_FOOT));
    return mix(s + FOOT_H, s, clamp((FRONT_FOOT - x) / 0.06, 0, 1));
  };
  const wall = (x: number): { s: number; h: number; tum: number; rr: number } => {
    const s = sheer(x), h = Math.max(1e-4, roofY(x) - s);
    return { s, h, tum: 0.07 * Math.min(1, h / 1.3), rr: Math.min(0.07, h * 0.4) };
  };
  /** A point round the house's cross-section at x: u from 0 (the near foot) over the roof to 1 (the far foot). */
  const houseAt = (x: number, u: number): V3 => {
    const { s, h, tum, rr } = wall(x), top = s + h, zN = near(x) + HOUSE_IN, zF = far(x) - HOUSE_IN;
    const side = (t: number, zf: number, dir: number): V3 => [x, s + t * (h - rr), zf + dir * tum * t];
    const corner = (t: number, zf: number, dir: number): V3 => {
      const a = Math.PI / 2 + (Math.PI / 2) * (1 - t), cz = zf + dir * (tum + rr);
      return [x, top - rr + rr * Math.sin(a), cz + dir * rr * Math.cos(a)];
    };
    if (u < 0.25) return side(u / 0.25, zN, 1);
    if (u < 0.32) return corner((u - 0.25) / 0.07, zN, 1);
    if (u > 0.75) return side((1 - u) / 0.25, zF, -1);
    if (u > 0.68) return corner((0.75 - u) / 0.07, zF, -1);
    const za = zN + tum + rr, zb = zF - tum - rr, t = (u - 0.32) / 0.36, z = mix(za, zb, t);
    return [x, top + 0.025 * Math.min(1, h / 0.6) * (1 - (2 * t - 1) * (2 * t - 1)), z];
  };
  /** Where the near wall is at height y (a little out from it, for what is laid on it). */
  const onWall = (x: number, y: number, out: number): V3 => {
    const { s, h, tum, rr } = wall(x);
    return [x, y, near(x) + HOUSE_IN + tum * clamp((y - s) / (h - rr), 0, 1) - out];
  };
  const hx = [BULK, -3.0, -3.6, -4.4, -5.2, -5.9, -6.2, -6.4, -6.6, -6.8, -7.0, -7.03, -7.06];
  const hu = [0, 0.08, 0.16, 0.25, 0.27, 0.29, 0.31, 0.32, 0.4, 0.5, 0.6, 0.68, 0.69, 0.71, 0.73, 0.75, 0.84, 0.92, 1];
  add('gel', sheet(hx, hu, houseAt, (_, u) => grey(u < 0.04 || u > 0.96 ? 0.8 : 1), [0, 1, 0]));
  // the deck forward of the cockpit, between the hull sides, a little cambered
  {
    const fx = sideX.filter((x) => x <= BULK);
    const at = (x: number, u: number): V3 => [x, sheer(x) + 0.05 * (1 - (2 * u - 1) * (2 * u - 1)) * Math.min(1, half(x) / 1.5), mix(near(x) + Math.min(0.016, half(x) * 0.5), far(x) - Math.min(0.016, half(x) * 0.5), u)];
    add('gel', sheet(fx, steps(8), at, () => grey(0.97), [0, 1, 0]));
  }
  // the dark glass: a long band down the side, its forward end where the wall meets the windscreen, and the windscreen
  {
    const y1 = 1.14, R = 0.08;
    const foreAt = new Map<number, number>();
    const fore = (y: number): number => {
      let x = foreAt.get(y);
      if (x !== undefined) return x;
      let lo = -7.0, hi = -3.5;
      for (let k = 0; k < 20; k++) { const m = (lo + hi) / 2, w = wall(m); if (w.s + w.h - w.rr - 0.05 > y) hi = m; else lo = m; }
      foreAt.set(y, (x = hi));
      return x;
    };
    // rows from the foot of the glass (just above the side deck, rising with it) to its top; its after end leans forward
    const fs = [0, 0.01, 0.035, 0.12, 0.5, 0.88, 0.965, 0.99, 1];
    const rowAt = (f: number, t: number): V3 => {
      const yb = sheer(-4.6) + 0.15, y = mix(yb, y1, f), d = Math.min(f, 1 - f) * (y1 - yb), c = R - Math.sqrt(Math.max(0, R * R - (R - Math.min(d, R)) ** 2));
      const xa = -3.15 - 0.3 * f - c, xb = fore(y) + c * 0.6, x = mix(xa, xb, t);
      return onWall(x, Math.max(y, sheer(x) + 0.12), 0.004);
    };
    add('glass', sheet(fs, steps(16), rowAt, () => [1, 1, 1], [0, 0, -1]));
    add('glass', sheet(steps(5).map((v) => mix(FRONT_TOP - 0.05, FRONT_FOOT + 0.07, v)), steps(8).map((u) => 0.335 + u * 0.33), (x, u) => { const q = houseAt(x, u); return [q[0] - 0.003, q[1] + 0.004, q[2]]; }, () => [1, 1, 1], [-0.7, 1, 0]));
  }
  // the after bulkhead: across the cockpit from the sole to the bridge, an opening for the door and one for the window
  {
    const zs = (u: number): P2 => { const q = houseAt(BULK, u); return [-q[2], q[1]]; };
    const pts: P2[] = [[-0.06, FLOOR - 0.005], [-0.06, 0.0], zs(0), ...hu.slice(1, -1).map(zs), zs(1), [-(PLAN.beam - 0.06), 0.0], [-(PLAN.beam - 0.06), FLOOR - 0.005]];
    const shape = shapeOf(pts);
    const hole = (z0: number, z1: number, y0: number, y1: number, r: number): THREE.Path => {
      const h = new THREE.Path();
      h.moveTo(-z0, y0 + r);
      h.lineTo(-z0, y1 - r);
      h.quadraticCurveTo(-z0, y1, -z0 - r, y1);
      h.lineTo(-z1 + r, y1);
      h.quadraticCurveTo(-z1, y1, -z1, y1 - r);
      h.lineTo(-z1, y0 + r);
      h.quadraticCurveTo(-z1, y0, -z1 + r, y0);
      h.lineTo(-z0 - r, y0);
      h.quadraticCurveTo(-z0, y0, -z0, y0 + r);
      return h;
    };
    const door = { z0: 2.5, z1: 3.42, y0: FLOOR + 0.06, y1: 1.12 }, win = { z0: 0.62, z1: 2.3, y0: 0.14, y1: 1.08 };
    shape.holes.push(hole(door.z0, door.z1, door.y0, door.y1, 0.05), hole(win.z0, win.z1, win.y0, win.y1, 0.08));
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelOffset: -0.015, bevelSegments: 2, curveSegments: 4 });
    g.rotateY(Math.PI / 2);
    g.translate(BULK - 0.045, 0, 0);
    add('gel', g, WHITE);
    // tinted glass set back in the openings, the door's frame and its handle
    const pane = (z0: number, z1: number, y0: number, y1: number, x: number): THREE.BufferGeometry => {
      const q = new THREE.PlaneGeometry(z1 - z0 + 0.04, y1 - y0 + 0.04);
      q.rotateY(Math.PI / 2);
      q.translate(x, (y0 + y1) / 2, (z0 + z1) / 2);
      return q;
    };
    add('glass', pane(win.z0, win.z1, win.y0, win.y1, BULK - 0.05));
    // the window in two panes, in a slim dark frame
    for (const [z0, z1, y0, y1] of [[win.z0, win.z1, win.y0 - 0.002, win.y0 + 0.03], [win.z0, win.z1, win.y1 - 0.03, win.y1 + 0.002], [win.z0 - 0.002, win.z0 + 0.03, win.y0, win.y1], [win.z1 - 0.03, win.z1 + 0.002, win.y0, win.y1], [(win.z0 + win.z1) / 2 - 0.02, (win.z0 + win.z1) / 2 + 0.02, win.y0, win.y1]]) {
      add('plastic', box(0.03, y1 - y0, z1 - z0, BULK - 0.045, (y0 + y1) / 2, (z0 + z1) / 2), [0.04, 0.045, 0.05]);
    }
    add('glass', pane(door.z0 + 0.05, door.z1 - 0.05, door.y0 + 0.05, door.y1 - 0.05, BULK - 0.035));
    for (const [z0, z1, y0, y1] of [[door.z0, door.z0 + 0.05, door.y0, door.y1], [door.z1 - 0.05, door.z1, door.y0, door.y1], [door.z0, door.z1, door.y0, door.y0 + 0.05], [door.z0, door.z1, door.y1 - 0.05, door.y1]]) {
      add('chrome', box(0.03, y1 - y0, z1 - z0, BULK - 0.032, (y0 + y1) / 2, (z0 + z1) / 2), [0.75, 0.75, 0.75]);
    }
    add('chrome', pipe([[BULK - 0.005, 0.28, door.z0 + 0.1], [BULK + 0.02, 0.3, door.z0 + 0.1], [BULK + 0.025, 0.36, door.z0 + 0.1], [BULK + 0.025, 0.62, door.z0 + 0.1], [BULK + 0.02, 0.68, door.z0 + 0.1], [BULK - 0.005, 0.7, door.z0 + 0.1]], 0.011, 8));
    // a sill across the door
    add('chrome', box(0.08, 0.02, door.z1 - door.z0, BULK - 0.01, FLOOR + 0.01, (door.z0 + door.z1) / 2));
  }
  // the flying bridge's deck, overhanging the cockpit, its rail, the helm and its chairs
  const BRIDGE_AFT = -2.0;
  {
    const pts: P2[] = [];
    const bxs = [-6.9, -6.4, -5.8, -5.2, -4.6, -4.0, -3.4, -2.8, -2.4, BRIDGE_AFT];
    for (const x of bxs) pts.push([x, near(x) + 0.04]);
    const a = pts.length - 1;
    for (let k = 1; k < 8; k++) pts.push([BRIDGE_AFT, mix(near(BRIDGE_AFT) + 0.04, far(BRIDGE_AFT) - 0.04, k / 8)]);
    const b = pts.length;
    for (let i = bxs.length - 1; i >= 0; i--) pts.push([bxs[i], far(bxs[i]) - 0.04]);
    const c = pts.length - 1;
    for (let k = 1; k < 8; k++) { const t = k / 8; pts.push([-6.9 - 0.45 * Math.sin(Math.PI * t), mix(far(-6.9) - 0.04, near(-6.9) + 0.04, t)]); }
    const r = roundCorners(pts, [a, b, c], 0.45);
    add('gel', slabFrom(shapeOf(r.pts), BRIDGE, 0.14, 0.035, 2), WHITE);
    // little lights let into the overhang
    for (const z of [0.9, 2.05, 3.2]) {
      const l = lathe([[0.0001, -0.004, 1.6], [0.025, -0.004, 1.4], [0.03, -0.001, 1], [0.032, 0.001, 1]], 14);
      l.translate(-2.4, BRIDGE - 0.14, z);
      add('chrome', l);
    }
    // the rail round its after end
    const ry = BRIDGE + 0.74, zN = near(-2.3) + 0.14, zF = far(-2.3) - 0.14;
    add('chrome', pipe(railLine([[-4.8, ry, zN], [BRIDGE_AFT - 0.12, ry, zN], [BRIDGE_AFT - 0.12, ry, zF], [-4.8, ry, zF]], 0.35), 0.017, 8));
    add('chrome', pipe(railLine([[-4.8, BRIDGE + 0.36, zN], [BRIDGE_AFT - 0.12, BRIDGE + 0.36, zN], [BRIDGE_AFT - 0.12, BRIDGE + 0.36, 2.9]], 0.25), 0.012, 6));
    for (const [x, z] of [[-4.6, zN], [-3.6, zN], [-2.7, zN], [-2.12, 0.6], [-2.12, 1.4], [-2.12, 2.2], [-2.12, 2.9], [-2.7, zF], [-3.6, zF], [-4.6, zF]] as P2[]) {
      add('chrome', pipe([[x, BRIDGE, z], [x, ry, z]], 0.014, 6));
      const foot = lathe([[0.0001, 0, 1], [0.03, 0, 0.8], [0.028, 0.008, 1], [0.017, 0.03, 1], [0.0001, 0.032, 1]], 10);
      foot.translate(x, BRIDGE, z);
      add('chrome', foot);
    }
    // the helm: a console with its windscreen, and two helm chairs facing it
    add('gel', rbox(0.6, 0.78, 1.7, 0.08, -6.15, BRIDGE + 0.39, PLAN.beam / 2, 3), WHITE);
    const screen = box(0.03, 0.36, 1.8, 0, 0, 0);
    screen.rotateZ(-0.45);
    screen.translate(-6.32, BRIDGE + 0.94, PLAN.beam / 2);
    add('glass', screen);
    for (const z of [1.55, 2.55]) {
      add('chrome', pipe([[-5.3, BRIDGE, z], [-5.3, BRIDGE + 0.45, z]], 0.04, 10));
      add('vinyl', rbox(0.5, 0.12, 0.52, 0.05, -5.3, BRIDGE + 0.52, z, 2), [0.97, 0.97, 0.95]);
      const back = rbox(0.12, 0.55, 0.52, 0.05, 0, 0, 0, 2);
      back.rotateZ(0.12);
      back.translate(-5.05, BRIDGE + 0.84, z);
      add('vinyl', back, [0.97, 0.97, 0.95]);
    }
  }
  // the ladder up to the bridge, against the far side of the cockpit
  {
    const foot = -1.45, top = BRIDGE_AFT - 0.08, yTop = BRIDGE + 0.8;
    const at = (t: number, z: number): V3 => [mix(foot, top, t), mix(FLOOR, yTop, t), z];
    for (const z of [3.02, 3.46]) {
      add('chrome', pipe([at(0, z), at(0.5, z), at(0.92, z), [top - 0.05, yTop + 0.02, z], [top - 0.25, yTop - 0.02, z], [top - 0.32, BRIDGE + 0.02, z]], 0.017, 8));
      const f = lathe([[0.0001, 0, 1], [0.034, 0, 0.8], [0.032, 0.01, 1], [0.02, 0.035, 1], [0.0001, 0.037, 1]], 10);
      f.translate(foot, FLOOR, z);
      add('chrome', f);
    }
    for (let k = 1; k <= 6; k++) {
      const t = k / 7.2, q = at(t, 3.24), g = rbox(0.11, 0.028, 0.46, 0.01, 0, 0, 0, 2);
      g.translate(q[0] - 0.02, q[1], q[2]);
      const uv = g.getAttribute('uv') as THREE.BufferAttribute, p = g.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getZ(i) + k) / 2, (p.getX(i) + p.getY(i) + k * 0.13) / 0.5);
      add('teakV', g, VARNISH);
    }
  }

  // ---- fittings let into the covering board: rod holders and hawse cleats ----
  const holderAt = (x: number, z: number, lean: THREE.Vector3): THREE.Vector3 => {
    const g = lathe([
      [0.0215, -0.12, 0.03], [0.0215, -0.03, 0.2], [0.0235, 0.0022, 1],
      [0.028, 0.0045, 1], [0.035, 0.0049, 1], [0.041, 0.0041, 1], [0.0455, 0.0012, 0.9], [0.0448, -0.0015, 0.3],
    ], 20);
    placeAlong(g, new THREE.Vector3(x, 0, z), lean);
    add('chrome', g);
    const hole = new THREE.CircleGeometry(0.0225, 16);
    hole.rotateX(-Math.PI / 2);
    placeAlong(hole, new THREE.Vector3(x, 0.0016, z), lean);
    add('plastic', hole, BLACK);
    // where the butt of a rod in it stands
    return new THREE.Vector3(x, 0, z).addScaledVector(lean, -0.2 / lean.y);
  };
  const lean = (ax: number, az: number): THREE.Vector3 => new THREE.Vector3(ax, 1, az).normalize();
  const outFar = new THREE.Vector3(0.12, 1, 0.2).normalize(), outNear = new THREE.Vector3(0.1, 1, -0.2).normalize(), outAft = new THREE.Vector3(0.3, 1, 0).normalize();
  const farZ = (x: number): number => far(x) - 0.11;
  // his own rod's holder, its foot where the rod will stand
  // (toward the bow from him: seen from off the boat, one further aft stands right behind his hat)
  const HOLD = new THREE.Vector3(-0.2, -0.09, farZ(-0.2) - 0.024);
  holderAt(HOLD.x + 0.011, HOLD.z + 0.018, outFar);
  const racks: [THREE.Vector3, THREE.Vector3][] = [];
  for (const [x, l] of [[-2.15, lean(0.14, 0.24)], [-1.6, lean(0.1, 0.27)], [2.0, lean(0.1, 0.25)]] as [number, THREE.Vector3][]) racks.push([holderAt(x, farZ(x), l), l]);
  for (const x of [-1.7, 1.55]) holderAt(x, near(x) + 0.078, outNear);
  holderAt(PLAN.stern - 0.11, 1.15, outAft);
  racks.push([holderAt(PLAN.stern - 0.11, 2.95, lean(0.3, 0.06)), lean(0.3, 0.06)]);
  const cleat = (x: number, z: number, turn: number): void => {
    const g = lathe([[0.0001, 0.0005, 1], [0.03, 0.0005, 1], [0.034, 0.003, 1], [0.04, 0.0055, 1], [0.047, 0.004, 1], [0.05, 0.0012, 1], [0.05, -0.001, 0.5]], 22);
    g.scale(1.9, 1, 0.85);
    g.rotateY(turn);
    g.translate(x, 0, z);
    add('chrome', g);
    const slot = box(0.12, 0.004, 0.022, 0, 0, 0);
    slot.rotateY(turn);
    slot.translate(x, 0.004, z);
    add('plastic', slot, BLACK);
  };
  cleat(-2.45, near(-2.45) + 0.078, 0);
  cleat(2.15, near(2.15) + 0.1, -0.12);
  cleat(-2.45, farZ(-2.45), 0);
  cleat(2.25, farZ(2.25) - 0.01, 0.15);

  // ---- the fighting chair, facing aft, on its chrome pedestal ----
  {
    const cx = -1.3, cz = 2.0, spin = 0.12;
    const chair: { k: Part; g: THREE.BufferGeometry; c?: C3 }[] = [];
    const base = lathe([
      [0.0001, 0, 1], [0.21, 0, 0.6], [0.215, 0.008, 1], [0.2, 0.02, 1], [0.12, 0.034, 1], [0.085, 0.05, 1], [0.072, 0.09, 1], [0.068, 0.3, 1],
      [0.07, 0.36, 1], [0.09, 0.39, 1], [0.13, 0.405, 1], [0.13, 0.42, 1], [0.0001, 0.425, 1],
    ], 20);
    base.translate(0, FLOOR, 0);
    chair.push({ k: 'chrome', g: base });
    // the seat: a white moulded pan, the cushion in it, the tall back behind
    chair.push({ k: 'gel', g: rbox(0.6, 0.09, 0.64, 0.035, 0, FLOOR + 0.47, 0, 3), c: WHITE });
    chair.push({ k: 'vinyl', g: rbox(0.54, 0.11, 0.58, 0.045, 0.01, FLOOR + 0.56, 0, 3), c: [0.97, 0.97, 0.95] });
    const shell = rbox(0.1, 0.78, 0.64, 0.04, 0, 0, 0, 3);
    shell.rotateZ(0.16);
    shell.translate(-0.36, FLOOR + 0.92, 0);
    chair.push({ k: 'gel', g: shell, c: WHITE });
    const back = rbox(0.09, 0.66, 0.54, 0.04, 0, 0, 0, 3);
    back.rotateZ(0.16);
    back.translate(-0.28, FLOOR + 0.93, 0);
    chair.push({ k: 'vinyl', g: back, c: [0.97, 0.97, 0.95] });
    // teak armrests on chrome stems, the gimbal for the rod's butt at the front of the seat
    for (const s of [-1, 1]) {
      const arm = rbox(0.56, 0.05, 0.1, 0.022, -0.04, FLOOR + 0.79, s * 0.36, 3);
      const uv = arm.getAttribute('uv') as THREE.BufferAttribute, p = arm.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + s) / 2, (p.getZ(i) + p.getY(i) + 0.2 + s * 0.1) / 0.5);
      chair.push({ k: 'teakV', g: arm, c: VARNISH });
      chair.push({ k: 'chrome', g: pipe([[0.1, FLOOR + 0.5, s * 0.33], [0.13, FLOOR + 0.62, s * 0.36], [0.13, FLOOR + 0.77, s * 0.36]], 0.014, 8) });
      chair.push({ k: 'chrome', g: pipe([[-0.25, FLOOR + 0.5, s * 0.33], [-0.24, FLOOR + 0.77, s * 0.36]], 0.014, 8) });
      // a rod holder cup at the end of each arm
      const cup = lathe([[0.0001, -0.1, 0.1], [0.022, -0.1, 0.4], [0.024, 0, 1], [0.03, 0.006, 1], [0.03, 0.012, 0.7], [0.025, 0.012, 0.15]], 16);
      cup.rotateZ(-0.3);
      cup.translate(0.25, FLOOR + 0.82, s * 0.36);
      chair.push({ k: 'chrome', g: cup });
    }
    const gimbal = lathe([[0.0001, -0.07, 0.3], [0.03, -0.07, 0.6], [0.034, -0.05, 1], [0.034, 0.02, 1], [0.04, 0.03, 1], [0.04, 0.04, 0.8], [0.03, 0.04, 0.1]], 18);
    gimbal.rotateZ(-0.5);
    gimbal.translate(0.33, FLOOR + 0.5, 0);
    chair.push({ k: 'chrome', g: gimbal });
    chair.push({ k: 'chrome', g: pipe([[0.24, FLOOR + 0.47, 0], [0.3, FLOOR + 0.48, 0]], 0.012, 8) });
    // the footrest: a chrome arm out from the pedestal, a teak bar across its end
    chair.push({ k: 'chrome', g: pipe([[0.05, FLOOR + 0.2, 0], [0.4, FLOOR + 0.25, 0], [0.62, FLOOR + 0.3, 0]], 0.022, 10) });
    chair.push({ k: 'chrome', g: pipe([[0.64, FLOOR + 0.3, -0.27], [0.64, FLOOR + 0.3, 0.27]], 0.018, 8) });
    const step = rbox(0.13, 0.035, 0.62, 0.012, 0.69, FLOOR + 0.33, 0, 2);
    const uv = step.getAttribute('uv') as THREE.BufferAttribute, sp = step.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (sp.getZ(i) + 3) / 2, (sp.getX(i) + sp.getY(i)) / 0.5);
    chair.push({ k: 'teakV', g: step, c: VARNISH });
    for (const { k, g, c } of chair) {
      g.rotateY(spin);
      g.translate(cx, 0, cz);
      add(k, g, c);
    }
  }

  // ---- big-game rods standing in the far side's holders, gold two-speed reels ----
  const rod = (foot: THREE.Vector3, dir: THREE.Vector3, droop: THREE.Vector3, seed: number): void => {
    const L = 2.05, d = dir.clone().normalize(), R = seeded(seed);
    // the reel faces into the cockpit, on the rod's upper side
    const side = new THREE.Vector3().crossVectors(d, new THREE.Vector3(1, 0, 0)).normalize();
    if (side.z > 0) side.negate();
    const at = (t: number): THREE.Vector3 => foot.clone().addScaledVector(d, t).addScaledVector(droop, 0.11 * Math.pow(Math.max(0, (t - 0.95) / (L - 0.95)), 2.2));
    const line = (t0: number, t1: number, n: number): V3[] => steps(n).map((k) => at(mix(t0, t1, k)).toArray() as V3);
    add('chrome', pipe(line(0, 0.42, 3), [0.019, 0.017, 0.017, 0.018], 10));
    add('gold', pipe(line(0.42, 0.6, 3), [0.021, 0.02, 0.02, 0.021], 10));
    add('plastic', pipe(line(0.6, 0.97, 4), [0.019, 0.022, 0.022, 0.021, 0.017], 10), [0.025, 0.025, 0.028]);
    add('gold', pipe(line(0.965, 0.985, 1), 0.015, 10));
    const nb = 14;
    add('plastic', pipe(line(0.97, L, nb), steps(nb).map((k) => mix(0.012, 0.0045, k)), 8), [0.02, 0.022, 0.03]);
    for (const t of [1.12, 1.33, 1.52, 1.69, 1.84, 1.96, L - 0.01]) {
      const c = at(t), r = mix(0.012, 0.0045, (t - 0.97) / (L - 0.97));
      add('gold', pipe([c.clone().addScaledVector(d, -0.018).toArray() as V3, c.clone().addScaledVector(d, 0.018).toArray() as V3], r + 0.0018, 8));
      const g = box(0.016, 0.026, 0.028, 0, 0, 0);
      placeAlong(g, c.clone().addScaledVector(side, r + 0.014), d);
      add('chrome', g);
    }
    // the reel: a gold drum across the rod, side plates, the crank and its black knob, the drag lever
    const rc = at(0.5).addScaledVector(side, 0.068), axis = new THREE.Vector3().crossVectors(d, side).normalize();
    const drum = lathe([[0.0001, -0.062, 1], [0.05, -0.062, 1], [0.057, -0.058, 1], [0.058, -0.05, 1], [0.054, -0.046, 0.8], [0.05, -0.04, 0.45], [0.05, 0.04, 0.45], [0.054, 0.046, 0.8], [0.058, 0.05, 1], [0.057, 0.058, 1], [0.05, 0.062, 1], [0.0001, 0.062, 1]], 22);
    placeAlong(drum, rc, axis, R() * 6);
    add('gold', drum);
    add('gold', pipe([rc.toArray() as V3, rc.clone().addScaledVector(side, -0.05).toArray() as V3], 0.01, 6));
    const hand = rc.clone().addScaledVector(axis, 0.07);
    const crankEnd = hand.clone().addScaledVector(d, 0.065).addScaledVector(side, 0.02);
    add('gold', pipe([hand.toArray() as V3, crankEnd.toArray() as V3], 0.008, 6));
    const knob = lathe([[0.0001, 0, 1], [0.016, 0.002, 1], [0.017, 0.02, 1], [0.014, 0.035, 1], [0.0001, 0.037, 1]], 10);
    placeAlong(knob, crankEnd, axis);
    add('plastic', knob, [0.03, 0.03, 0.03]);
    const lever = rc.clone().addScaledVector(axis, -0.068);
    add('gold', pipe([lever.toArray() as V3, lever.clone().addScaledVector(d, 0.05).addScaledVector(side, 0.03).toArray() as V3], 0.007, 6));
  };
  const droops = [[0.3, -0.5, 1], [0.1, -0.5, 1], [0.2, -0.5, 1], [1, -0.6, 0.2]];
  racks.forEach(([foot, l], i) => rod(foot, l, new THREE.Vector3(...droops[i]).normalize(), 3 + i));

  // ---- at the stern: the live-bait tank and bait table, the transom door, the ensign ----
  {
    // a rigging station against the transom: a white cabinet with drawers, a cutting board on top, a small sink
    const tx = PLAN.stern - W_FAR - 0.235, tz = 2.25, front = tx - 0.23;
    add('gel', rbox(0.46, 0.44, 1.0, 0.03, tx, FLOOR + 0.28, tz, 3), WHITE);
    add('gel', rbox(0.38, 0.07, 0.94, 0.01, tx + 0.04, FLOOR + 0.035, tz, 1), grey(0.4));
    add('plastic', rbox(0.5, 0.03, 1.04, 0.01, tx - 0.02, FLOOR + 0.515, tz, 2), [0.8, 0.8, 0.77]);
    add('chrome', rbox(0.28, 0.012, 0.34, 0.006, tx + 0.02, FLOOR + 0.531, tz + 0.27, 2));
    add('plastic', rbox(0.24, 0.006, 0.3, 0.004, tx + 0.02, FLOOR + 0.535, tz + 0.27, 1), [0.18, 0.19, 0.2]);
    add('chrome', pipe([[tx + 0.18, FLOOR + 0.53, tz + 0.27], [tx + 0.18, FLOOR + 0.7, tz + 0.27], [tx + 0.15, FLOOR + 0.74, tz + 0.27], [tx + 0.09, FLOOR + 0.72, tz + 0.27]], 0.009, 8));
    // drawers in its front, each with a chrome pull
    for (const [y0, y1, z0, z1] of [[-0.2, -0.06, tz - 0.48, tz - 0.01], [-0.2, -0.06, tz + 0.01, tz + 0.48], [FLOOR + 0.1, -0.22, tz - 0.48, tz + 0.48]]) {
      const zc = (z0 + z1) / 2, yc = (y0 + y1) / 2;
      for (const [w, h, y, z] of [[z1 - z0, 0.004, y0, zc], [z1 - z0, 0.004, y1, zc], [0.004, y1 - y0, yc, z0], [0.004, y1 - y0, yc, z1]]) add('plastic', box(0.004, h, w, front, y, z), [0.15, 0.15, 0.16]);
      add('chrome', pipe([[front, y1 - 0.035, zc - 0.07], [front - 0.025, y1 - 0.035, zc - 0.06], [front - 0.025, y1 - 0.035, zc + 0.06], [front, y1 - 0.035, zc + 0.07]], 0.006, 6));
    }
    // the door in the transom, near the near side: its gaps, two hinges and a latch, inside and out
    const z0 = 0.82, z1 = 1.44, xin = PLAN.stern - W_FAR, xout = PLAN.stern;
    const gap = (zz: number): void => {
      const tp = pathOf([[xin, zz - 0.0025], [xin, zz + 0.0025]]);
      add('plastic', sweep(tp, [...bolster, ...liner.slice(2, 7)].map((r) => ({ ...r, d: (p: PP) => (typeof r.d === 'number' ? r.d : r.d(p)) + 0.0015 })).filter((r) => r.y(tp[0]) > FLOOR + 0.07), { inward: true }), BLACK);
      add('plastic', box(0.006, 0.43, 0.005, xout - 0.0125, -0.27, zz), BLACK);
    };
    gap(z0);
    gap(z1);
    add('plastic', box(0.006, 0.005, z1 - z0, xout - 0.0125, -0.485, (z0 + z1) / 2), BLACK);
    add('plastic', box(0.02, 0.006, z1 - z0, xin + 0.07, FLOOR + 0.07, (z0 + z1) / 2), BLACK);
    for (const y of [-0.38, -0.12]) add('chrome', box(0.02, 0.07, 0.03, xin + 0.004, y, z0 + 0.012));
    add('chrome', box(0.03, 0.05, 0.06, xin - 0.005, -0.35, z1 - 0.06));
    // the ensign on a varnished staff in a socket on the far quarter
    const sx = PLAN.stern - 0.1, sz = far(PLAN.stern) - 0.32, sd = new THREE.Vector3(0.16, 1, 0.03).normalize();
    const sock = lathe([[0.0001, 0.0005, 1], [0.04, 0.0005, 1], [0.042, 0.004, 1], [0.022, 0.012, 1], [0.02, 0.07, 1], [0.0001, 0.071, 1]], 16);
    placeAlong(sock, new THREE.Vector3(sx, 0, sz), sd);
    add('chrome', sock);
    const sp = (t: number): V3 => [sx + sd.x * t, sd.y * t, sz + sd.z * t];
    const staff = pipe([sp(0.02), sp(0.5), sp(1.05)], [0.016, 0.014, 0.011], 8);
    const suv = new Float32Array(staff.getAttribute('position').count * 2);
    for (let k = 0; k < suv.length / 2; k++) suv.set([0.3 + (staff.getAttribute('position') as THREE.BufferAttribute).getY(k) / 2, 0.2 + (k % 9) * 0.004], k * 2);
    staff.setAttribute('uv', new THREE.BufferAttribute(suv, 2));
    add('teakV', staff, VARNISH);
    const ball = lathe([[0.0001, 0, 1], [0.016, 0.004, 1], [0.022, 0.02, 1], [0.016, 0.036, 1], [0.0001, 0.04, 1]], 12);
    placeAlong(ball, new THREE.Vector3(...sp(1.05)), sd);
    add('chrome', ball);
    // the flag, red with a white bar by the staff as from above, hanging out aft in a light breeze
    const RED = lin(0xc8322c), FW = lin(0xf4f1e8), fl = 0.52, fh = 0.32, hoist = sp(0.99);
    const flag = grid({
      us: steps(14), vs: steps(6),
      pos: (u, v) => {
        const sag = u * u * 0.1, wave = Math.sin(u * 9 + v * 1.8) * 0.03 * (0.3 + u) + Math.sin(u * 17 - v * 3) * 0.008;
        return [hoist[0] + 0.02 + u * fl * 0.96 + sd.x * -v * fh, hoist[1] - v * fh * sd.y - sag, hoist[2] + wave + 0.01 + u * 0.06];
      },
      col: (u, v) => (u < 0.3 && v > 0.32 && v < 0.68 ? FW : RED),
    });
    add('plastic', flag);
    // a coil of wash-down hose hanging on the bulkhead's far corner
    for (let k = 0; k < 4; k++) {
      const t = new THREE.TorusGeometry(0.115 + k * 0.004, 0.0105, 6, 30);
      t.rotateY(Math.PI / 2);
      t.translate(BULK + 0.02 + k * 0.021, -0.2 - k * 0.006, far(BULK) - W_FAR - 0.32);
      add('plastic', t, [0.025, 0.06, 0.035]);
    }
    add('chrome', box(0.06, 0.03, 0.05, BULK + 0.03, -0.09, far(BULK) - W_FAR - 0.32));
    // a gaff clipped under the far side
    const gz = far(-1) - W_FAR + 0.08 - 0.035, gy = -0.37;
    add('chrome', pipe([[-2.05, gy, gz], [-0.35, gy, gz]], 0.017, 10), [0.8, 0.8, 0.82]);
    add('plastic', pipe([[-2.06, gy, gz], [-1.75, gy, gz]], 0.021, 10), [0.03, 0.03, 0.03]);
    const hook: V3[] = steps(10).map((k) => { const a = k * Math.PI * 1.15; return [-0.35 + Math.sin(a) * 0.065, gy - 0.065 + Math.cos(a) * 0.065, gz]; });
    add('chrome', pipe([[-0.36, gy, gz], ...hook], steps(11).map((k) => mix(0.008, 0.002, k)), 8));
    for (const x of [-1.6, -0.75]) add('chrome', box(0.03, 0.05, 0.04, x, gy + 0.01, gz + 0.025));
  }

  // ---- the bow: everything forward of the cabin's front bent so the stem rakes forward and the topsides flare out ----
  // (nothing moves at the waterline, where the sea is cut to the plan; below it the forefoot falls back)
  for (const list of Object.values(parts)) for (const g of list) {
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k);
      if (x > -6.8) continue;
      const y = p.getY(k), z = p.getZ(k), b = smooth(-6.8, PLAN.bow, x), up = y + 0.52;
      p.setX(k, x - up * 0.42 * b * b);
      p.setZ(k, z + Math.sign(z - PLAN.beam / 2) * Math.max(0, up) * 0.1 * b);
    }
  }

  // ---- materials, one drawing call each ----
  const teak = teakSkin(), vinyl = vinylSkin();
  const mats: Record<Part, THREE.MeshStandardMaterial> = {
    gel: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.17, metalness: 0, vertexColors: true, envMapIntensity: 0.45 }),
    teakV: new THREE.MeshStandardMaterial({ map: teak, bumpMap: teak, bumpScale: 0.6, roughness: 0.22, vertexColors: true, envMapIntensity: 0.5 }),
    teakD: new THREE.MeshStandardMaterial({ map: teak, bumpMap: teak, bumpScale: 1.4, roughness: 0.62, vertexColors: true, envMapIntensity: 0.35 }),
    vinyl: new THREE.MeshStandardMaterial({ color: 0xf6f4ee, map: vinyl, bumpMap: vinyl, bumpScale: 2.5, roughness: 0.42, vertexColors: true, envMapIntensity: 0.35 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xeef0f2, metalness: 1, roughness: 0.12, vertexColors: true, side: THREE.DoubleSide, envMapIntensity: 1.3 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x0b1216, metalness: 0.6, roughness: 0.04, envMapIntensity: 1 }),
    plastic: new THREE.MeshStandardMaterial({ roughness: 0.45, vertexColors: true, side: THREE.DoubleSide, envMapIntensity: 0.4 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xd9a743, metalness: 1, roughness: 0.27, vertexColors: true, envMapIntensity: 1.2 }),
  };
  shine(Object.values(mats));
  const group = new THREE.Group();
  for (const k of Object.keys(parts) as Part[]) {
    const geo = join(parts[k]);
    for (const g of parts[k]) g.dispose();
    const mesh = new THREE.Mesh(geo, mats[k]);
    mesh.name = `yacht:${k}`;
    mesh.castShadow = k !== 'glass';
    mesh.receiveShadow = true;
    paintedFirst(mesh);
    group.add(mesh);
  }
  return { group, plan: PLAN, holder: HOLD };
}

/** Join a material's pieces into one indexed mesh: position, normal, uv and colour, whatever each piece had. */
function join(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let nv = 0, ni = 0;
  for (const g of list) {
    const n = g.getAttribute('position').count;
    nv += n;
    ni += g.index ? g.index.count : n;
  }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), C = new Float32Array(nv * 3).fill(1), I = new Uint32Array(ni);
  let v = 0, i = 0;
  for (const g of list) {
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const n = g.getAttribute('position').count, uv = g.getAttribute('uv'), col = g.getAttribute('color'), idx = g.index;
    P.set(g.getAttribute('position').array as Float32Array, v * 3);
    N.set(g.getAttribute('normal').array as Float32Array, v * 3);
    if (uv) U.set(uv.array as Float32Array, v * 2);
    if (col) C.set(col.array as Float32Array, v * 3);
    if (idx) { const a = idx.array; for (let k = 0; k < a.length; k++) I[i++] = a[k] + v; }
    else for (let k = 0; k < n; k++) I[i++] = v + k;
    v += n;
  }
  // (its bounds, worked out here more cheaply than three.js would)
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < P.length; k += 3) for (let a = 0; a < 3; a++) { const q = P[k + a]; if (q < lo[a]) lo[a] = q; if (q > hi[a]) hi[a] = q; }
  const cx = (lo[0] + hi[0]) / 2, cy = (lo[1] + hi[1]) / 2, cz = (lo[2] + hi[2]) / 2;
  let r2 = 0;
  for (let k = 0; k < P.length; k += 3) r2 = Math.max(r2, (P[k] - cx) ** 2 + (P[k + 1] - cy) ** 2 + (P[k + 2] - cz) ** 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setIndex(new THREE.BufferAttribute(I, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), Math.sqrt(r2));
  g.boundingBox = new THREE.Box3(new THREE.Vector3(...lo), new THREE.Vector3(...hi));
  return g;
}
