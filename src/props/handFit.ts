/**
 * Fitting the modelled hand to the fish it holds, so the hand rests on the
 * fish's skin instead of sinking into it.
 *
 * `measureHead` reads the surface of a fish's head straight off its model:
 * for each slice across the head, how far the skin is from the fish's middle
 * line, all the way round. Fins are thin, so they are left out by keeping only
 * what is wider than a fin. It works on any fish model, built in code or from
 * a picture.
 *
 * `fitGrip` then moves the palm out until it just rests on the throat and
 * closes each finger until it touches the skin. The thumb is meant to be in
 * the mouth, so it is left where the grip put it.
 */
import * as THREE from 'three';
import type { HandPose, ModelHand } from './hand';

const SLICES = 56, ROUND = 64;

export interface HeadSurface {
  /** How far a point (in world space) is inside the skin, in metres; below 0 it is outside. */
  depth(world: THREE.Vector3): number;
  /** The way out of the skin at that point (world space, unit length). */
  outward(world: THREE.Vector3, into: THREE.Vector3): THREE.Vector3;
  /** The mouth, and the way the head points, in world space. */
  mouth: THREE.Vector3;
  ahead: THREE.Vector3;
}

/**
 * Measures the head of `fish` (its group, placed in the world) from just in
 * front of the mouth back `back` body lengths.
 */
export function measureHead(fish: THREE.Object3D, back = 0.4): HeadSurface {
  fish.updateMatrixWorld(true);
  const L = (fish.userData.length as number) ?? 1;
  const mouth = (fish.userData.mouth as THREE.Vector3 | undefined)?.clone() ?? new THREE.Vector3();
  const inv = new THREE.Matrix4().copy(fish.matrixWorld).invert();
  const toFish = new THREE.Matrix4();
  const pts: number[] = [];
  const v = new THREE.Vector3();
  fish.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    toFish.multiplyMatrices(inv, m.matrixWorld);
    const pos = m.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(toFish);
      pts.push(v.x, v.y, v.z);
    }
  });
  let minX = Infinity, maxX = -Infinity;
  for (let i = 0; i < pts.length; i += 3) { minX = Math.min(minX, pts[i]); maxX = Math.max(maxX, pts[i]); }
  const headPlus = Math.abs(maxX - mouth.x) < Math.abs(mouth.x - minX);
  const dir = headPlus ? 1 : -1;                       // along +x or -x toward the snout
  const x0 = headPlus ? maxX : minX;                   // the snout tip
  const span = back * L;
  // the slices: s = 0 at the snout tip, 1 at `back` lengths behind it
  const lowY = new Float32Array(SLICES).fill(Infinity), highY = new Float32Array(SLICES).fill(-Infinity);
  const sliceOf = (x: number): number => ((x0 - x) * dir) / span * (SLICES - 1);
  for (let i = 0; i < pts.length; i += 3) {
    const k = Math.round(sliceOf(pts[i]));
    if (k < 0 || k >= SLICES) continue;
    lowY[k] = Math.min(lowY[k], pts[i + 1]);
    highY[k] = Math.max(highY[k], pts[i + 1]);
  }
  // the middle line of each slice: halfway between the lowest and highest skin, found from the body without the
  // fins by first taking the middle of everything, then again from the points near the middle in depth
  const midY = new Float32Array(SLICES);
  for (let k = 0; k < SLICES; k++) midY[k] = Number.isFinite(lowY[k]) ? (lowY[k] + highY[k]) / 2 : 0;
  const r = new Float32Array(SLICES * ROUND);
  for (let i = 0; i < pts.length; i += 3) {
    const k = Math.round(sliceOf(pts[i]));
    if (k < 0 || k >= SLICES) continue;
    const dy = pts[i + 1] - midY[k], dz = pts[i + 2];
    const a = Math.round(((Math.atan2(dy, dz) / (2 * Math.PI)) + 1) * ROUND) % ROUND;
    const d = Math.hypot(dy, dz);
    if (d > r[k * ROUND + a]) r[k * ROUND + a] = d;
  }
  // fill any empty spots from their neighbours round the slice
  for (let k = 0; k < SLICES; k++) {
    for (let pass = 0; pass < ROUND; pass++) {
      let empty = false;
      for (let a = 0; a < ROUND; a++) {
        if (r[k * ROUND + a] > 0) continue;
        const l = r[k * ROUND + ((a + ROUND - 1) % ROUND)], n = r[k * ROUND + ((a + 1) % ROUND)];
        const f = Math.max(l, n);
        if (f > 0) r[k * ROUND + a] = f; else empty = true;
      }
      if (!empty) break;
    }
  }
  // leave out the fins: a fin is a narrow spike in a slice, so take the smallest over a window round the slice and
  // then the largest over the same window (what is narrower than the window goes, the body stays as it was)
  const W = 4;
  const tmp = new Float32Array(ROUND);
  for (let k = 0; k < SLICES; k++) {
    const row = r.subarray(k * ROUND, (k + 1) * ROUND);
    for (let a = 0; a < ROUND; a++) {
      let m = Infinity;
      for (let d = -W; d <= W; d++) m = Math.min(m, row[(a + d + ROUND) % ROUND]);
      tmp[a] = m;
    }
    for (let a = 0; a < ROUND; a++) {
      let m = 0;
      for (let d = -W; d <= W; d++) m = Math.max(m, tmp[(a + d + ROUND) % ROUND]);
      row[a] = m;
    }
  }
  // (depths are measured in the fish's own units; a fish drawn larger or smaller than its model is scaled back to metres)
  const scale = new THREE.Vector3().setFromMatrixScale(fish.matrixWorld).x;
  const local = new THREE.Vector3();
  const sample = (p: THREE.Vector3): { depth: number; k: number; dy: number; dz: number; d: number } => {
    local.copy(p).applyMatrix4(inv);
    const s = sliceOf(local.x);
    if (s < 0 || s > SLICES - 1) return { depth: -1, k: 0, dy: 0, dz: 0, d: 0 };
    const k0 = Math.floor(s), k1 = Math.min(SLICES - 1, k0 + 1), fk = s - k0;
    const my = midY[k0] * (1 - fk) + midY[k1] * fk;
    const dy = local.y - my, dz = local.z;
    const ang = ((Math.atan2(dy, dz) / (2 * Math.PI)) + 1) * ROUND;
    const a0 = Math.floor(ang) % ROUND, a1 = (a0 + 1) % ROUND, fa = ang - Math.floor(ang);
    const at = (k: number): number => r[k * ROUND + a0] * (1 - fa) + r[k * ROUND + a1] * fa;
    const rad = at(k0) * (1 - fk) + at(k1) * fk;
    const d = Math.hypot(dy, dz);
    return { depth: rad - d, k: k0, dy, dz, d };
  };
  const axisX = new THREE.Vector3(), axisY = new THREE.Vector3(), axisZ = new THREE.Vector3();
  fish.matrixWorld.extractBasis(axisX, axisY, axisZ);
  axisY.normalize(); axisZ.normalize();
  return {
    mouth: mouth.clone().applyMatrix4(fish.matrixWorld),
    ahead: axisX.normalize().multiplyScalar(dir),
    depth: (p) => sample(p).depth * scale,
    outward: (p, into) => {
      const s = sample(p);
      if (s.d < 1e-6) return into.copy(axisY).negate();
      return into.copy(axisY).multiplyScalar(s.dy / s.d).addScaledVector(axisZ, s.dz / s.d).normalize();
    },
  };
}

/** How far each part of the hand sinks into the fish, in mm (the deepest point of each), for the labs. */
export function handDepths(hand: ModelHand, head: HeadSurface): Record<string, number> {
  const groups = groupsOf(hand);
  const out: Record<string, number> = {};
  for (const [name, list] of Object.entries(groups)) out[name] = Math.round(deepest(hand, head, list) * 10000) / 10;
  return out;
}

/**
 * Settles the hand on the fish: moves the palm out until it rests on the
 * skin, then closes each finger, from straight, until it touches. `pose` is
 * the grip to start from; its finger curls set how each finger closes. The
 * thumb is turned to reach `inMouth` into the mouth. Returns the pose it ended on.
 */
export function fitGrip(hand: ModelHand, head: HeadSurface, pose: HandPose, inMouth = 0.016, press = 0.0012): HandPose {
  const groups = groupsOf(hand);
  const fitted: HandPose = { fingers: pose.fingers.map((f) => [...f] as [number, number, number, number]), thumb: [...pose.thumb] as HandPose['thumb'] };
  // 1. straighten the fingers and push the palm (with the bases of the fingers) out of the fish, a few times over
  //    as moving it changes the depths
  hand.pose({ fingers: fitted.fingers.map((f) => [f[0] * 0.15, 0, 0, f[3]] as [number, number, number, number]), thumb: fitted.thumb });
  const out = new THREE.Vector3(), push = new THREE.Vector3(), p = new THREE.Vector3();
  const palm = groups.palm.concat(groups.base);
  for (let pass = 0; pass < 8; pass++) {
    hand.group.updateMatrixWorld(true);
    let worst = 0;
    for (const i of palm) {
      vertexAt(hand, i, p);
      const d = head.depth(p);
      if (d > worst) { worst = d; head.outward(p, out); push.copy(out); }
    }
    if (worst <= press * 0.5) break;
    hand.group.position.addScaledVector(push, worst - press * 0.5);
  }
  // 2. aim the thumb into the mouth again: `inMouth` behind the lips
  aimThumb(hand, fitted, head.mouth.clone().addScaledVector(head.ahead, -inMouth));
  // 3. close each finger from nearly straight until it presses `press` into the skin
  for (let f = 0; f < 4; f++) {
    const [mcp, pip, dip, spread] = fitted.fingers[f];
    let best = 0.15;
    for (let c = 0.2; c <= 1.8; c += 0.05) {
      fitted.fingers[f] = [mcp * c, pip * c, dip * c, spread];
      hand.pose(fitted);
      hand.group.updateMatrixWorld(true);
      if (deepest(hand, head, groups[FINGER_NAMES[f]]) > press) break;
      best = c;
    }
    fitted.fingers[f] = [mcp * best, pip * best, dip * best, spread];
  }
  hand.pose(fitted);
  hand.group.updateMatrixWorld(true);
  return fitted;
}

/** Turns the thumb's joints, a little at a time, until its tip is as near `target` as it will go. */
export function aimThumb(hand: ModelHand, pose: HandPose, target: THREE.Vector3): void {
  const tip = new THREE.Vector3();
  const start = [...pose.thumb];
  const cost = (): number => {
    hand.pose(pose);
    hand.group.updateMatrixWorld(true);
    hand.mesh.skeleton.bones[15].localToWorld(tip.set(0, 0, -0.024));
    let c = tip.distanceToSquared(target);
    for (let j = 0; j < 4; j++) c += 1e-5 * (pose.thumb[j] - start[j]) ** 2;
    return c;
  };
  let step = 0.08, now = cost();
  for (let round = 0; round < 60 && step > 0.004; round++) {
    let better = false;
    for (let j = 0; j < 4; j++) {
      for (const sgn of [1, -1]) {
        pose.thumb[j] += sgn * step;
        const c = cost();
        if (c < now) { now = c; better = true; break; }
        pose.thumb[j] -= sgn * step;
      }
    }
    if (!better) step *= 0.5;
  }
  hand.pose(pose);
}

const FINGER_NAMES = ['index', 'middle', 'ring', 'little'];

/** The hand's vertices sorted by the bone that moves them most: palm, each finger, thumb (every 2nd vertex, which is plenty). */
function groupsOf(hand: ModelHand): Record<string, number[]> {
  const cached = hand.mesh.userData.fitGroups as Record<string, number[]> | undefined;
  if (cached) return cached;
  const geo = hand.mesh.geometry;
  const si = geo.getAttribute('skinIndex'), sw = geo.getAttribute('skinWeight');
  const groups: Record<string, number[]> = { palm: [], index: [], middle: [], ring: [], little: [], thumb: [], base: [] };
  for (let i = 0; i < si.count; i += 2) {
    let b = 0, w = -1;
    for (let j = 0; j < 4; j++) {
      const wj = sw.getComponent(i, j);
      if (wj > w) { w = wj; b = si.getComponent(i, j); }
    }
    const name = b === 0 ? 'palm' : b >= 13 ? 'thumb' : FINGER_NAMES[Math.floor((b - 1) / 3)];
    groups[name].push(i);
    if (b >= 1 && b <= 12 && (b - 1) % 3 === 0) groups.base.push(i);
  }
  hand.mesh.userData.fitGroups = groups;
  return groups;
}

function vertexAt(hand: ModelHand, i: number, into: THREE.Vector3): THREE.Vector3 {
  hand.mesh.getVertexPosition(i, into);
  return into.applyMatrix4(hand.mesh.matrixWorld);
}

const q = new THREE.Vector3();
function deepest(hand: ModelHand, head: Pick<HeadSurface, 'depth'>, list: number[]): number {
  let worst = -Infinity;
  for (const i of list) worst = Math.max(worst, head.depth(vertexAt(hand, i, q)));
  return worst;
}

/** Any solid the hand can close on: how deep a point is inside it, and the way out. */
export interface Solid {
  depth(world: THREE.Vector3): number;
  outward(world: THREE.Vector3, into: THREE.Vector3): THREE.Vector3;
}

/** A round bar (a rod's grip): its axis through `at` along `along` (world space), `radius` in metres. */
export function bar(at: THREE.Vector3, along: THREE.Vector3, radius: number): Solid {
  const a = along.clone().normalize(), o = at.clone(), d = new THREE.Vector3();
  const off = (p: THREE.Vector3): THREE.Vector3 => d.copy(p).sub(o).addScaledVector(a, -d.copy(p).sub(o).dot(a));
  return {
    depth: (p) => radius - off(p).length(),
    outward: (p, into) => into.copy(off(p)).normalize(),
  };
}

/**
 * Closes the hand round a solid (a rod's grip): pushes the palm out until it rests on it, then closes each finger,
 * and then the thumb, from straight until it touches. `pose` gives how each joint closes. Returns the pose it ended on.
 */
export function wrapOn(hand: ModelHand, solid: Solid, pose: HandPose, press = 0.001, thumbTo?: THREE.Vector3): HandPose {
  const groups = groupsOf(hand);
  const fitted: HandPose = { fingers: pose.fingers.map((f) => [...f] as [number, number, number, number]), thumb: [...pose.thumb] as HandPose['thumb'] };
  hand.pose({ fingers: fitted.fingers.map((f) => [f[0] * 0.15, 0, 0, f[3]] as [number, number, number, number]), thumb: [fitted.thumb[0], fitted.thumb[1], 0, 0, fitted.thumb[4]] });
  const out = new THREE.Vector3(), push = new THREE.Vector3(), p = new THREE.Vector3();
  const palm = groups.palm.concat(groups.base);
  for (let pass = 0; pass < 8; pass++) {
    hand.group.updateMatrixWorld(true);
    let worst = 0;
    for (const i of palm) {
      const d = solid.depth(vertexAt(hand, i, p));
      if (d > worst) { worst = d; solid.outward(p, out); push.copy(out); }
    }
    if (worst <= press * 0.5) break;
    hand.group.position.addScaledVector(push, worst - press * 0.5);
  }
  const close = (set: (c: number) => void, list: number[]): void => {
    let best = 0.15;
    for (let c = 0.2; c <= 1.8; c += 0.05) {
      set(c);
      hand.pose(fitted);
      hand.group.updateMatrixWorld(true);
      if (deepest(hand, solid, list) > press) break;
      best = c;
    }
    set(best);
  };
  for (let f = 0; f < 4; f++) {
    const [mcp, pip, dip, spread] = pose.fingers[f];
    close((c) => { fitted.fingers[f] = [mcp * c, pip * c, dip * c, spread]; }, groups[FINGER_NAMES[f]]);
  }
  // the thumb: laid toward a point (along the top of a rod), or closed like the fingers
  if (thumbTo) aimThumb(hand, fitted, thumbTo);
  else {
    const [across, outT, mcpT, ipT, turn] = pose.thumb;
    close((c) => { fitted.thumb = [across, outT, mcpT * c, ipT * c, turn]; }, groups.thumb);
  }
  hand.pose(fitted);
  hand.group.updateMatrixWorld(true);
  return fitted;
}
