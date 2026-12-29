/**
 * The landing of a beaten fish, in two shots (docs/DECISIONS.md 34):
 *
 *  1. Through his own eyes: it thrashes in the clear water while he winds it in, then he bends down and reaches for it.
 *  2. From just off the boat, looking back at him: he hauls it over the side and holds it up in his arms (a heavy one
 *     is a struggle: two heaves slip back before the third). A fish bigger than he is stays in the water: he leans over
 *     the side, gets its head up by the bill or the jaw, and hangs on.
 *
 * He is a whole man (`props/fisherman.ts`) whose arms never stretch, so everything here is placed in HIS space (feet
 * at 0, facing +z, his left at +x) within his reach, and only then turned to the world: he looks out to sea (-z).
 */
import * as THREE from 'three';
import type { Fisherman } from '../props/fisherman';
import { GRIPS, around, cradle, type Grip, type Side } from '../props/fisherman';
import type { RodModel } from '../props/rod';
import { catchBoat, type BoatKind, type CatchBoat } from '../../props/catchBoats';
import { createCatchRock, createShoal } from '../../props/closeup';
import { CatchWater } from './catchWater';
import { wiggle } from '../../view/models';

/** What the landing needs from the game around it. */
export interface Stage {
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  waterHeight(x: number, z: number): number;
  /** Land under the angler (null = water), and the bottom beside it; only asked on the beach. */
  ground(x: number, z: number): number | null;
  bottom(x: number, z: number): number | null;
  splash(size: number): void;
  line: { setVisible(on: boolean): void; set(from: THREE.Vector3, to: THREE.Vector3, tension: number): void };
}
export interface Catch {
  fish: THREE.Group;
  /** Metres, as shown. */
  length: number;
  /** The model's own length. */
  model: number;
  pounds: number;
  rod: RodModel;
  /** From a boat, or from the beach. */
  afloat: boolean;
}

/** A fish about as long as he is tall, or heavier than he is, is not lifted: it stays in the water (metres, pounds). */
const HIS_HEIGHT = 1.6;
const HIS_WEIGHT = 200;
/** Fish with a bill to hold on to. */
const BILLED = new Set<string>(['marlin', 'sailfish']);
/** Getting a big one's head up: [how far through it, how far up]. */
const HEAD_UP: [number, number][] = [[0, 0], [0.22, 0.55], [0.36, 0.15], [0.62, 0.85], [0.74, 0.5], [1, 1]];
/** Pounds from which a fish is a struggle to lift. */
const GIANT = 60;
/** Seconds of the first shot, and of the reach at the end of it. */
const SHOT1 = 5.0;
/** When the fish leaves the water in the first shot, and when it crashes back. */
const LEAP: [number, number] = [1.15, 1.72];
const REACH = 0.85;
/** A giant's lift: [how far through it, how far up]. Two heaves that slip back, then the big one. */
const HEAVES: [number, number][] = [[0, 0], [0.16, 0.36], [0.28, 0.12], [0.46, 0.66], [0.6, 0.38], [0.85, 1.05], [0.93, 0.98], [1, 1]];
const LIFTS: [number, number][] = [[0, 0], [0.75, 1.05], [0.88, 0.98], [1, 1]];
/** How far in from the rail's outer edge he stands (his feet), and how high the rail is above the deck. */
const STAND = 0.51;
const RAIL = 0.54;

const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const ease = (a: number, b: number, x: number): number => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
function along(keys: [number, number][], k: number): number {
  if (k <= 0) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (k < keys[i][0]) return mix(keys[i - 1][1], keys[i][1], ease(keys[i - 1][0], keys[i][0], k));
  return keys[keys.length - 1][1];
}

/** The shape of a fish's middle, measured once from its mesh (its own units): half its width, and its belly line. */
interface Girth { half: number; belly(s: number): number; /** The top of its back there, and at its deepest, fins left out. */ top(s: number): number; back: number; /** Half its width there. */ wide(s: number): number; /** The middle of it there, top to bottom, thin parts and all. */ mid(s: number): number; /** Its very top there, fins and all. */ peak(s: number): number; /** Where it is narrowest, just before its tail. */ tail: number; /** Its lips, for a fish made from a picture (whose whiskers or bill may reach far past them). */ lips: THREE.Vector3 | null }
function girthOf(fish: THREE.Group): Girth | null {
  const len = fish.userData.length as number;
  const mesh = fish.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh | undefined;
  const p = mesh?.geometry.getAttribute('position');
  if (!mesh || !p) return null; // (a picture fish whose picture is still being unpacked)
  mesh.updateMatrix();
  const BINS = 40;
  const list = (): number[] => new Array<number>(BINS).fill(0);
  const low = list(), wide = list(), high = list(), low2 = list(), high2 = list();
  const FINE = 100;
  const lo = new Array<number>(FINE).fill(Infinity), hi = new Array<number>(FINE).fill(-Infinity);
  // (a picture fish's mesh also keeps the points of its picture's empty corners: only what is drawn counts)
  const drawn = new Uint8Array(p.count), index = mesh.geometry.index;
  if (index) for (let i = 0; i < index.count; i++) drawn[index.getX(i)] = 1;
  else drawn.fill(1);
  const v = V();
  for (let i = 0; i < p.count; i++) {
    if (!drawn[i]) continue;
    v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrix);
    const s = 0.5 - v.x / len, z = Math.abs(v.z), y = v.y;
    const b = Math.floor(s * BINS);
    const fine = Math.floor(s * FINE);
    if (fine >= 0 && fine < FINE) { lo[fine] = Math.min(lo[fine], y); hi[fine] = Math.max(hi[fine], y); }
    // (thin fins hanging below are no wider than a hand's edge; fins sticking out sideways are low down)
    if (b < 0 || b >= BINS || z < 0.014 * len) continue;
    if (z < 0.05 * len) { low[b] = Math.min(low[b], y); high[b] = Math.max(high[b], y); }
    else if (z < 0.085 * len) { low2[b] = Math.min(low2[b], y); high2[b] = Math.max(high2[b], y); }
    if (Math.abs(y) < 0.03 * len) wide[b] = Math.max(wide[b], z);
  }
  // (the outline is followed along every edge of the mesh: a coarse one has whole slices with hardly a point in them)
  if (index) {
    const S = new Float32Array(p.count), Y = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrix);
      S[i] = (0.5 - v.x / len) * FINE - 0.5;
      Y[i] = v.y;
    }
    for (let i = 0; i < index.count; i++) {
      let a = index.getX(i), b = index.getX(i % 3 === 2 ? i - 2 : i + 1);
      if (S[a] > S[b]) [a, b] = [b, a];
      for (let q = Math.max(0, Math.ceil(S[a])); q <= Math.min(FINE - 1, S[b]); q++) {
        const y = Y[a] + ((Y[b] - Y[a]) * (q - S[a])) / Math.max(1e-9, S[b] - S[a]);
        lo[q] = Math.min(lo[q], y);
        hi[q] = Math.max(hi[q], y);
      }
    }
  }
  // (a coarse mesh may have no point in the narrow band under a round belly: then the next one out is used)
  for (let b = 0; b < BINS; b++) {
    if (low[b] > 0.6 * low2[b]) low[b] = low2[b];
    if (high[b] < 0.6 * high2[b]) high[b] = high2[b];
  }
  const half = Math.min((fish.userData.flat ? 0.5 : 0.16) * len, Math.max(...wide.slice(fish.userData.flat ? 0 : 8, 24)));
  let lips: THREE.Vector3 | null = null;
  if (fish.userData.picture && !fish.userData.flat) {
    // (back from the body to where the head begins: whiskers held out in front are not lips)
    let b = 25;
    while (b > 0 && hi[b - 1] - lo[b - 1] > 0.045 * len) b--;
    const b1 = Math.min(b + 1, FINE - 1);
    lips = V((0.5 - (b + 0.6) / FINE) * len, lo[b1] + 0.35 * (hi[b1] - lo[b1]), 0);
  }
  // (its narrowest place before the tail spreads, averaged over a hand's width)
  const tallAt = (b: number): number => [b - 1, b, b + 1].reduce((sum, q) => sum + Math.max(0, hi[q] - lo[q]), 0);
  let tail = 83;
  for (let b = 76; b <= 90; b++) if (tallAt(b) > 0 && tallAt(b) < tallAt(tail) * 0.98) tail = b;
  const at = (list: number[], s: number): number => {
    const b = Math.max(1, Math.min(BINS - 2, Math.floor(s * BINS)));
    return [list[b - 1], list[b], list[b + 1]].sort((x, y) => x - y)[1];
  };
  return {
    half,
    mid: (s) => {
      const b = Math.max(0, Math.min(FINE - 1, Math.floor(s * FINE)));
      return hi[b] >= lo[b] ? (hi[b] + lo[b]) / 2 : 0;
    },
    peak: (s) => {
      const b = Math.max(0, Math.min(FINE - 1, Math.floor(s * FINE)));
      return hi[b] >= lo[b] ? hi[b] : 0;
    },
    tail: (tail + 0.5) / FINE,
    lips,
    wide: (s) => Math.max(0.012 * len, Math.min(half, at(wide, s))),
    top: (s) => Math.max(0.02 * len, Math.min(0.24 * len, at(high, s))),
    back: Math.min(0.24 * len, [...high].sort((x, y) => y - x)[4]),
    belly: (s) => Math.max(-0.24 * len, Math.min(-0.02 * len, at(low, s))),
  };
}

export class LandingScene {
  readonly water: CatchWater;
  /** The boat he is on (null = on foot), as it is seen close up. */
  private boat: CatchBoat | null = null;
  private readonly shoal = createShoal(DEEP, 60, 0x0a3a40);
  private readonly rocks = ROCKS_AT.map((r, i) => createCatchRock(31 + i * 16, r[2]));
  private readonly dressing: THREE.Object3D[];
  private readonly sun: THREE.DirectionalLight;
  private readonly sunWas = { x: V(), t: V(), span: 0 };
  private man: Fisherman | null = null;
  private c: Catch | null = null;
  private girth: Girth = { half: 0, belly: () => 0, top: () => 0, back: 0, wide: () => 0, mid: () => 0, peak: () => 0, tail: 0.83, lips: null };
  /** Seconds since it began. */
  t = 0;
  private clock = 0;
  private lift = 1;
  private hold = 1;
  private giant = false;
  /** Bigger than he is: it stays in the water alongside. */
  private stays = false;
  private base = 0;
  /** How far his arms are out over the side (1: hanging outside the boat). */
  private over = 0;
  private manZ = 0;
  private edgeZ = 0;
  private nextRing = 0;
  private nextSplash = 0;
  private burst = 0;
  /** How far the reel's handle has been turned (radians). */
  private wound = 0;
  /** Which way the fish lies in the first shot. */
  private readonly facing = new THREE.Quaternion();
  private cut = false;
  private kicks: number[] = [];
  private readonly look = V();
  private measured = false;
  /** How much further than usual he is bending to reach a fish in the water. It changes smoothly. */
  private bend = 0.3;
  /** How much further he has got its head up, to where his hand can hold it (metres). */
  private raise = 0;
  /** How far short his right hand is of its hold (metres; for the checks). */
  short = 0;
  private dt = 0;
  private shoreY = 0;
  private shoreZ = 0;
  private fov = 60;

  constructor(private readonly s: Stage) {
    this.water = new CatchWater(s.scene, s.renderer, (x, z) => s.waterHeight(x, z));
    this.sun = s.scene.getObjectByName('sun') as THREE.DirectionalLight;
    this.dressing = [this.shoal, ...this.rocks];
    for (const o of this.dressing) { o.visible = false; s.scene.add(o); }
    (this.shoal.material as THREE.MeshStandardMaterial).color.set(0x4b5a50);
    for (const r of this.rocks) r.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m) m.color.set(0x4d5743); });
  }

  /** He takes a moment to unpack; until then a landing cannot be shown. */
  setMan(m: Fisherman): void {
    this.man = m;
    m.group.rotation.y = Math.PI;
    m.group.visible = false;
    this.s.scene.add(m.group);
  }
  get ready(): boolean { return !!this.man; }
  get on(): boolean { return !!this.c; }
  /** Heaving a giant (for the words on the screen). */
  get heaving(): boolean { return this.giant && !this.stays && this.t > SHOT1 && this.t < SHOT1 + this.lift * 0.85; }
  /** Hanging on to one that stays in the water. */
  get hanging(): boolean { return this.stays && this.t > SHOT1 && this.t < SHOT1 + this.lift; }
  /** Winding the reel (for its sound). */
  get winding(): boolean { return this.on && this.t < SHOT1 - REACH; }
  get done(): boolean { return this.t >= SHOT1 + this.lift + this.hold; }

  /** Which boat he fishes from now (null = the beach). */
  setBoat(kind: BoatKind | null): void {
    if (this.boat) this.s.scene.remove(this.boat.group);
    this.boat = kind ? catchBoat(kind) : null;
    if (this.boat) this.s.scene.add(this.boat.group);
  }

  /** The man's pictures, for sending to the graphics chip ahead of time. */
  pictures(): THREE.Texture[] {
    const all = new Set<THREE.Texture>();
    for (const s of this.man?.skins ?? []) {
      const m = s.material as THREE.MeshStandardMaterial;
      for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) all.add(t);
    }
    return [...all];
  }
  /** Everything of the close-up in view at once, for building its drawing programs ahead of time. */
  showAll(on: boolean): void {
    for (const o of this.dressing) o.visible = on;
    if (this.boat) this.boat.group.visible = on;
    if (this.man) this.man.group.visible = on;
    if (on) this.water.begin(this.s.camera.position);
    else this.water.end();
  }

  start(c: Catch): void {
    if (!this.man) return;
    this.c = c;
    this.t = 0;
    this.cut = false;
    this.nextRing = this.nextSplash = 0;
    this.burst = 0;
    this.wound = 0;
    this.giant = c.pounds >= GIANT;
    this.stays = c.afloat && !c.fish.userData.flat && (c.length > HIS_HEIGHT || c.pounds > HIS_WEIGHT);
    this.lift = this.stays ? 3.0 : this.giant ? 3.4 : 1.25;
    this.hold = this.stays ? 3.2 : this.giant ? 2.6 : 2.2;
    this.measured = false;
    const len = c.fish.userData.length as number;
    this.girth = { half: 0.05 * len, belly: () => -0.09 * len, top: () => 0.09 * len, back: 0.09 * len, wide: () => 0.05 * len, mid: () => 0, peak: () => 0, tail: 0.83, lips: null };
    this.bend = 0.3;
    this.raise = 0;
    this.measure();
    const up = SHOT1 + this.lift;
    this.kicks = this.stays ? [SHOT1 + 0.35, SHOT1 + 0.95, SHOT1 + 1.45, SHOT1 + 2.1, up + 0.9, up + 2.1] : this.giant ? [SHOT1 + this.lift * 0.22, SHOT1 + this.lift * 0.53, up + 0.3, up + 1.0, up + 1.7] : [up + 0.15, up + 0.95];
    // where he stands: on the deck by the rail, or at the water's edge on the sand
    const s = this.s;
    if (c.afloat) {
      this.edgeZ = -0.6;
      this.manZ = this.edgeZ + (this.stays ? STAND : STAND + 0.06); // (his feet well back, to lean over the side)
      this.base = s.waterHeight(0, 0) - 0.02;
    } else {
      // he has waded in, shin deep, so the fish has water to swim in; the rod waits on the dry sand behind him
      let z = 0;
      while (z > -9 && (s.ground(RODX, z) ?? -1) > 0.12) z -= 0.1;
      this.shoreZ = z + 0.3;
      this.shoreY = s.ground(RODX, this.shoreZ) ?? 0.1;
      while (z > -14 && (s.bottom(0, z) ?? 0) > -0.24) z -= 0.05;
      this.manZ = z;
      this.edgeZ = z - 0.32;
      this.base = s.bottom(0, z) ?? -0.24;
    }
    const m = this.man.group;
    m.position.set(0, this.base, this.manZ);
    m.visible = true;
    this.man.gloves = this.stays || this.giant;
    for (const o of this.dressing) o.visible = true;
    this.shoal.visible = c.afloat;
    if (this.boat) {
      this.boat.group.visible = c.afloat;
      this.boat.group.position.set(0, this.base + RAIL, this.edgeZ);
    }
    this.shoal.position.set(0, 0, this.edgeZ - 1.5);
    ROCKS_AT.forEach(([x, dz], i) => {
      const z = this.edgeZ - 0.6 + dz;
      this.rocks[i].scale.setScalar(c.afloat ? 1 : 0.5);
      this.rocks[i].position.set(x, c.afloat ? -DEEP - 0.05 : (s.bottom(x, z) ?? -1.5), z);
    });
    s.scene.add(c.rod.group);
    // sharper shadows close up
    const sun = this.sun, cam = sun.shadow.camera;
    this.sunWas.x.copy(sun.position);
    this.sunWas.t.copy(sun.target.position);
    this.sunWas.span = cam.right;
    const from = sun.position.clone().sub(sun.target.position);
    sun.target.position.set(0, 0.6, this.edgeZ);
    sun.position.copy(sun.target.position).add(from);
    this.span(3.6);
    this.water.begin(s.camera.position);
    this.water.hull(c.afloat && this.boat ? this.boat.plan : null, this.edgeZ);
    this.ride(1);
  }
  /** The boat rides the swell, and he and all in it with it. */
  private ride(k: number): void {
    if (!this.c?.afloat || !this.man) return;
    this.base += (this.s.waterHeight(0, this.edgeZ) - 0.02 - this.base) * k;
    this.man.group.position.y = this.base;
    if (this.boat) this.boat.group.position.y = this.base + RAIL;
    this.water.hullFoot(this.base + RAIL - 0.64);
  }
  /** The close-up model of the fish has been painted: carry on with it. */
  setFish(fish: THREE.Group): void {
    if (!this.c) return;
    this.c.fish = fish;
    this.measured = false;
    this.measure();
  }
  /** Read the fish's shape, as soon as it has one. */
  private measure(): void {
    const c = this.c;
    if (!c || this.measured) return;
    const g = girthOf(c.fish);
    if (!g) return;
    this.measured = true;
    this.girth = g;
  }
  private span(k: number): void {
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -k;
    cam.right = cam.top = k;
    cam.updateProjectionMatrix();
  }

  /** Clear it away and put the view from above back as it was. */
  end(): void {
    if (!this.c) return;
    this.s.scene.remove(this.c.rod.group);
    this.c = null;
    for (const o of this.dressing) o.visible = false;
    if (this.boat) this.boat.group.visible = false;
    if (this.man) this.man.group.visible = false;
    this.sun.position.copy(this.sunWas.x);
    this.sun.target.position.copy(this.sunWas.t);
    this.span(this.sunWas.span);
    this.water.end();
    this.s.line.setVisible(false);
  }

  frame(dt: number, time: number, aspect: number): void {
    const c = this.c, man = this.man;
    if (!c || !man) return;
    this.t += dt;
    this.clock = time;
    this.dt = dt;
    this.measure();
    this.ride(1 - Math.exp(-6 * dt));
    c.fish.rotation.order = 'YXZ';
    c.fish.scale.setScalar(c.length / c.model);
    man.bones['head'].scale.setScalar(this.t < SHOT1 ? 0.001 : 1); // (his own head is not in his way)
    if (this.t < SHOT1) this.eyes(c, man, aspect);
    else if (this.stays) this.beside(c, man, aspect);
    else this.outside(c, man, aspect);
    this.water.update(dt);
    const cam = this.s.camera;
    if (cam.fov !== this.fov || cam.aspect !== aspect) {
      cam.fov = this.fov;
      cam.aspect = aspect;
      cam.updateProjectionMatrix();
    }
  }

  // ---- the first shot: through his eyes --------------------------------------------------------------------------
  /** Where the fish is on its way in: [when, metres to his right, metres out from the rail (to its near side)]. */
  private track(t: number, L: number): THREE.Vector3 {
    const near = 0.3 + 0.36 * L;
    const p: [number, number, number][] = [[-0.6, -1.5, 1.1], [0, -0.9, 1.15], [0.7, -0.05, 0.95], [1.2, 0.42, 0.72], [1.7, 0.22, 0.6], [2.15, 0.1, 0.56], [2.7, -0.3, 0.42], [3.1, -0.3, 0.2], [3.7, 0.3, 0.18], [4.3, 0.32, 0.12], [5, 0.12, 0.02], [5.6, 0.1, 0]];
    let i = 1;
    while (i < p.length - 3 && t > p[i + 1][0]) i++;
    const k = Math.max(0, Math.min(1, (t - p[i][0]) / (p[i + 1][0] - p[i][0]))), at = (j: 1 | 2): number => {
      const [a, b, c, d] = [p[i - 1][j], p[i][j], p[i + 1][j], p[i + 2][j]];
      return 0.5 * (2 * b + (c - a) * k + (2 * a - 5 * b + 4 * c - d) * k * k + (3 * b - a - 3 * c + d) * k * k * k);
    };
    return V(at(1) * (0.8 + 0.25 * L), 0, this.edgeZ - near - at(2) * (0.75 + 0.3 * L));
  }
  private eyes(c: Catch, man: Fisherman, aspect: number): void {
    const t = this.t, L = c.length, s = this.s, cam = s.camera, w = this.water;
    const reach = ease(SHOT1 - REACH, SHOT1 - 0.1, t), tired = ease(2.6, 4.2, t), wild = 1 - 0.75 * tired;
    // the fish: across in front of him, a leap and a crash, round, and in to his hand
    const at = this.track(t, L), on = this.track(t + 0.06, L);
    const x = at.x, z = at.z, y = s.waterHeight(x, z), half = this.halfHeight(c), flat = !!c.fish.userData.flat;
    const speed = Math.hypot(on.x - x, on.z - z) / 0.06;
    let heading = Math.atan2(-(on.z - z), on.x - x);
    // (at the last it comes in head first, looking up at him)
    const home = -Math.PI / 2 + 0.3;
    const turnTo = Math.atan2(Math.sin(home - heading), Math.cos(home - heading));
    heading += turnTo * ease(3.9, 4.6, t) + Math.sin(t * 8.5) * 0.2 * wild;
    // a heavy one cannot clear the water: it only rolls and beats it
    const leap = flat || this.stays ? 0 : Math.max(0, Math.sin(Math.PI * Math.max(0, Math.min(1, (t - LEAP[0]) / (LEAP[1] - LEAP[0])))));
    const up = leap * (0.3 + 0.28 * L);
    const lie = (this.stays ? 0.75 : 0.42) - 0.1 * tired + 0.12 * Math.sin(t * 5.3) * wild;
    c.fish.position.set(x, y - half * lie + up, z);
    const roll = (0.5 * Math.sin(t * 3.7 + 0.6) * wild + 0.35 * tired * (1 - reach)) * (flat ? 0.2 : 1);
    const nose = leap ? Math.cos(Math.PI * (t - LEAP[0]) / (LEAP[1] - LEAP[0])) * 0.75 : 0.12 * tired + 0.05 * Math.sin(t * 4.4) * wild;
    // (a body has weight: it turns toward where it means to go, and never snaps round)
    const want = new THREE.Quaternion().setFromEuler(new THREE.Euler(roll + leap * 1.1, heading, nose, 'YXZ'));
    if (t <= this.dt * 1.5) this.facing.copy(want);
    else this.facing.slerp(want, 1 - Math.exp(-11 * this.dt));
    c.fish.quaternion.copy(this.facing);
    this.fx(c, 0, 1);
    wiggle(c.fish, this.clock, 0.75 + 0.95 * wild);
    this.stir(c, x, y, z, heading, speed, wild, up > 0.05);
    // him: playing it, then bending down over the side to it
    const fishAt = man.group.worldToLocal(c.fish.position.clone());
    man.stand({ bow: 0.3 + 0.03 * Math.sin(t * 5) * wild + 0.62 * reach, sink: 0.05 + 0.22 * reach, twist: -0.3 + 0.35 * reach, look: fishAt });
    // the rod, bent toward the fish, in his right hand; the left winds the reel, then goes down for the fish
    const eyeAt = man.at('head').add(V(0, 0.085, 0.1));
    const pull = 0.02 * Math.sin(t * 9) * wild + 0.05 * leap;
    const grip = eyeAt.clone().add(V(-0.21 - 0.08 * reach, (c.rod.reelOnTop ? -0.36 : -0.47) + pull, (c.rod.reelOnTop ? 0.27 : 0.17) + 0.02 * reach));
    const dir = V(0.1 - 0.28 * reach, 0.62 + 0.3 * reach + 0.12 * leap, 0.75 - 0.2 * reach).normalize();
    this.holdRod(c.rod, man, grip, dir, c.fish.position, 0.72 + 0.2 * Math.sin(t * 11) * wild + 0.1 * leap);
    const winding = 1 - ease(SHOT1 - REACH - 0.25, SHOT1 - REACH, t);
    this.wound += this.dt * 6.5 * winding * (0.75 + 0.25 * Math.sin(t * 2.1));
    c.rod.wind(this.wound);
    // (his palm square against this rod's own thickness, the fingers round it)
    const thick = 0.0122 * c.rod.spec.thick, pr = eyeAt.clone().sub(grip);
    pr.addScaledVector(dir, -pr.dot(dir)).normalize().applyAxisAngle(dir, 0.14);
    man.grasp('R', grip, dir, pr, V(-0.75, -0.65, -0.15), thick);
    const mouth = this.mouth(c, V());
    const knob = c.rod.reelHandle ? c.rod.reelHandle.clone() : V(c.rod.buttX, 0, 0);
    man.group.worldToLocal(knob.applyMatrix4(c.rod.group.matrixWorld));
    const down = man.group.worldToLocal(mouth.clone()).add(V(0.03, 0.05, -0.02));
    if (c.rod.reelOnTop) {
      const rot = man.group.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(c.rod.group.getWorldQuaternion(new THREE.Quaternion()));
      const f = V(1, 0, 0).applyQuaternion(rot).lerp(V(-0.35, -0.55, 0.75), reach).normalize(), palm = V(0, -1, 0).applyQuaternion(rot);
      knob.addScaledVector(palm, -0.016);
      man.hand('L', knob.lerp(down, reach), f, palm, V(0.8, -0.5, -0.2), blend(around(0.0118), GRIPS.open, ease(0.05, 0.6, reach)));
    } else {
      // (a spinning reel's knob is held in the fingertips, which are out in front of the palm)
      const f = V(-1, -0.05, 0.25).lerp(V(-0.35, -0.55, 0.75), reach).normalize(), palm = V(-0.05, -0.9, -0.4).lerp(V(-0.3, -1, -0.05), reach).normalize();
      man.pinch('L', knob.lerp(down, reach), f, palm, V(0.8, -0.6, -0.2), blend(GRIPS.pinch, GRIPS.open, ease(0.05, 0.6, reach)));
    }
    s.line.setVisible(true);
    s.line.set(c.rod.tipLocal(V()).applyMatrix4(c.rod.group.matrixWorld), mouth, 0.3);
    // his eyes: down over the side, on the fish, but never so far round that his hands leave the picture
    // (a little nearer his hands than his eyes really are, as the video's camera is)
    man.group.localToWorld(eyeAt.add(V(-0.03, -0.06, 0.04)));
    cam.position.copy(eyeAt);
    const see = V(mix(0.38, c.fish.position.x, 0.3), y, mix(this.edgeZ - 0.62, c.fish.position.z, 0.3));
    this.look.lerp(see, t < 0.1 ? 1 : 1 - Math.exp(-5 * this.dt));
    cam.up.set(0, 1, 0);
    cam.lookAt(this.look);
    // (a head is never quite still)
    cam.rotateZ(-0.05 + 0.012 * Math.sin(t * 2.3) + 0.01 * Math.sin(t * 9) * wild);
    cam.rotateX(0.006 * Math.sin(t * 3.1) + 0.012 * Math.exp(-(((t - LEAP[1] - 0.08) / 0.1) ** 2)));
    this.fov = aspect < 0.8 ? 80 : 68;
    w.light(cam.position, c.fish.position, 0.35);
  }
  /** What the fish does to the water as it goes: its body's wave, its tail's beat, and the crash when it falls back. */
  private stir(c: Catch, x: number, y: number, z: number, heading: number, speed: number, wild: number, out: boolean): void {
    const t = this.t, L = c.length, w = this.water, big = Math.min(1.6, L), fx = Math.cos(heading), fz = -Math.sin(heading);
    w.dome(0, 0, 1, 0);
    w.shade(x, z, L * 0.45, out ? 0.35 : 0, fx, fz);
    if (!out) {
      // it pushes water up ahead of it and leaves a hollow behind
      for (const [k, p] of [[0.42, 1], [0.1, 0.35], [-0.2, -0.5], [-0.45, -0.7]]) w.pool.touch(x + fx * L * k, z + fz * L * k, 0.05 + 0.07 * big, p * Math.min(2.5, speed) * 0.014 * big);
    }
    const tx = x - fx * L * 0.42, tz = z - fz * L * 0.42;
    if (!out && t > this.nextSplash) {
      this.nextSplash = t + (0.17 + Math.random() * 0.16) / Math.max(0.35, wild);
      const side = Math.random() < 0.5 ? -1 : 1, k = (0.35 + 0.65 * wild) * (0.6 + 0.6 * Math.random());
      w.pool.splash(tx - fz * side * 0.06 * L, tz + fx * side * 0.06 * L, 0.05 + 0.07 * big, -0.5 * k * big, 3.2, 0.28, 0.35 * k * big);
      w.spray(tx, y, tz, Math.floor((26 + 40 * big) * k), (0.5 + 0.5 * big) * k, 0.07 * L);
      if (Math.random() < 0.6) this.s.splash((0.3 + Math.random() * 0.4) * (0.4 + wild));
    }
    if (this.burst === 0 && t > LEAP[0]) {
      this.burst = 1;
      w.crash(x, y, z, 0.55 * big, fx, fz, 0.6);
      this.s.splash(0.8);
    } else if (this.burst === 1 && t > LEAP[1] - 0.05) {
      this.burst = 2;
      w.crash(x, y, z, big, fx, fz, 1);
      this.s.splash(1.3);
    }
  }

  // ---- the second shot: from just off the boat -------------------------------------------------------------------
  private outside(c: Catch, man: Fisherman, aspect: number): void {
    const s = this.s, cam = s.camera, L = c.length, k = L / c.model;
    const t = this.t - SHOT1, u = t / this.lift;
    const rise = along(this.giant ? HEAVES : LIFTS, u);
    const r = Math.min(1, rise);
    const weight = Math.min(1, c.pounds / 160);
    let kick = 0;
    for (const at of this.kicks) kick += Math.exp(-((this.t - at) ** 2) / 0.016);
    kick = Math.min(1, kick);
    const strain = this.giant ? ease(0, 0.08, u) : 0;
    const tremble = V(Math.sin(this.t * 37) + 0.6 * Math.sin(this.t * 53), Math.sin(this.t * 43) + 0.6 * Math.sin(this.t * 61), 0).multiplyScalar(0.0045 * strain * (1 - 0.4 * ease(1, 1.2, u)) + 0.006 * kick);
    // him: bent double over the side, then straightening; under a giant he leans back, knees bent, and staggers
    const sway = strain * 0.05 * Math.sin(this.t * 1.9) + 0.03 * kick * Math.sin(this.t * 21);
    const upright = this.giant ? -0.17 : -0.04;
    const breath = 0.012 * Math.sin(this.t * 2.1);
    // the fish: from the water in front of the rail, up over it, and in against his chest
    const half = this.girth.half * k, under = -this.girth.belly(0.42) * k;
    const railOut = this.manZ - this.edgeZ;
    // (a deep fish is held lower, so his face shows over its back; never lower than just clear of the rail)
    const deep = under + this.girth.back * k;
    const holdAt = Math.max(0.58, Math.min(this.giant ? 0.9 : mix(1.08, 1.0, weight), 1.36 - deep));
    const squat = this.giant ? ease(0.9, 0.56, holdAt) : 0;
    // (until the fish is over the side he leans right out, hips against the rail, his arms hanging outside it)
    const over = c.afloat ? 1 - ease(0.45, 0.95, r) : 0;
    this.over = over;
    man.stand({ bow: mix(c.afloat ? 1.72 : 1.15, upright + 0.3 * squat, r) + breath, side: sway, twist: 0.05 * Math.sin(this.t * 1.3) * strain, forward: 0.48 * over, sink: mix(c.afloat ? 0.22 : 0.5, this.giant ? 0.1 + 0.1 * squat : 0.02, r), look: V(0.15, 1.5, 3).lerp(V(0, mix(0.9, 0.35, over), mix(0.9, 1.9, over)), this.giant ? 1 - 0.7 * ease(0.95, 1.25, u) : 1 - ease(0.8, 1.15, u)) });
    const chest = man.at('spine02');
    const inZ = Math.max(chest.z, 0) + 0.17 + half * 0.92;
    const outZ = railOut + half + (c.afloat ? 0.19 : 0.1);
    const water = s.waterHeight(0, this.edgeZ - 0.4) - this.base;
    const belly = mix(water - 0.35 * under, holdAt, rise) + tremble.y + 0.008 * Math.sin(this.t * 2.1 - 0.6);
    // (balanced on its heavier front half)
    const shift = ((this.giant || L > 0.8 ? 0.55 : 0.47) - 0.5) * L; // (its place in front of him: between his hands)
    // (once it is up he holds it out a little, to show it)
    const show = this.giant ? 0 : 0.07 * ease(1.15, 1.7, u);
    const pos = V(-shift + tremble.x + sway * 0.6, belly + under + show * 0.5, mix(outZ, inZ, ease(0.45, 0.95, r)) + show);
    const nose = V(-1, 0.09 + (this.giant ? 0.24 : 0.5) * (1 - ease(0, 0.9, r)) + 0.04 * Math.sin(this.t * 2.7) * strain, 0.05 * Math.sin(this.t * 3.1) * strain).normalize();
    const back = V(0, 1, 0).addScaledVector(nose, -nose.y).normalize();
    const basis = new THREE.Matrix4().makeBasis(nose, back, V().crossVectors(nose, back));
    const sag = (0.05 + 0.05 * Math.min(1, L / 2) - 0.08 * kick) * ease(0.1, 0.6, r) * (c.fish.userData.flat ? 0.3 : 1);
    this.fx(c, sag, 1);
    const fight = this.giant ? 1 - 0.7 * ease(0.85, 1.1, u) : 0.5 * (1 - ease(0.5, 1, u));
    wiggle(c.fish, this.clock, 0.12 + 0.55 * fight + 0.9 * kick);
    // his hands: one under its throat, one under its belly, palms up, the fingers coming up the near side to us.
    // Where an arm cannot reach, the fish comes to the hand, never the hand to the fish
    // (as people do: one hand behind the gills; the other near the tail, or on a heavy fish gripping it just before the tail)
    // (a tail too thick to close a hand round is not gripped: both hands go under the fish)
    const root = this.girth.tail - 0.012, thick = Math.hypot((this.girth.peak(root) - this.girth.mid(root)) * 0.55, this.girth.wide(root) * 0.85) * k;
    const byTail = !c.fish.userData.flat && L > 0.8 && L < 1.5 && thick < 0.037;
    const sR = 0.27, sL = byTail ? root : Math.min(0.68, sR + 0.62 / L);
    man.group.updateWorldMatrix(true, false);
    c.fish.quaternion.setFromRotationMatrix(basis).premultiply(man.group.quaternion);
    if (c.fish.userData.flat) this.wings(c, man, pos, r);
    else for (let i = 0; i < 5; i++) {
      c.fish.position.copy(man.group.localToWorld(pos.clone()));
      c.fish.updateWorldMatrix(true, false);
      const short = Math.max(this.cradle(c, man, 'R', sR, sag), byTail ? this.tailGrip(c, man, sL, sag) : this.cradle(c, man, 'L', sL, sag));
      if (short < 0.012) break;
      pos.y += short * 0.9;
      pos.z -= Math.min(short * 0.5, Math.max(0, pos.z - (r < 0.5 ? railOut + half * 0.6 : inZ)));
    }
    this.restRod(c);
    s.line.setVisible(false);
    this.spill(c, u, r, kick);
    // the view: from the water, the whole man and the whole fish in it, drifting in a little
    const vf = aspect < 0.8 ? 46 : 36;
    const tan = Math.tan((vf * Math.PI) / 360);
    const wide = Math.max(1.15, L * 1.16), tall = mix(1.5, 2.2, ease(0.9, 2.4, L));
    const D = Math.max(wide / (2 * tan * aspect), tall / (2 * tan)) + 0.35;
    const pushed = 1 - 0.05 * ease(0.6, 1.8, u);
    const eye = V(mix(0.5, 0.22, ease(0, 1.5, u)) * D * 0.35, mix(0.85, this.giant ? 1.5 : 1.25, r), railOut + D * pushed);
    const mid = V(-shift * 0.3, mix(0.7, mix(1.3, 1.18, ease(0.9, 2.4, L)), ease(0, 1, r)), 0.3);
    man.group.localToWorld(eye);
    man.group.localToWorld(mid);
    eye.y = Math.max(eye.y, s.waterHeight(eye.x, eye.z) + 0.4);
    if (!this.cut) { this.cut = true; this.look.copy(mid); }
    this.look.lerp(mid, 0.2);
    cam.position.copy(eye).add(V(0.004 * Math.sin(this.t * 1.7) + tremble.x * 0.7, 0.012 * Math.sin(this.t * 1.1) + tremble.y * 0.7, 0));
    cam.up.set(0, 1, 0);
    cam.lookAt(this.look);
    cam.rotateZ(0.01 * Math.sin(this.t * 0.9));
    this.water.light(cam.position, mid, 1.5);
    this.fov = vf;
  }

  // ---- the second shot for a fish bigger than he is: it stays in the water ----------------------------------------
  private beside(c: Catch, man: Fisherman, aspect: number): void {
    const s = this.s, cam = s.camera, L = c.length, k = L / c.model, len = c.fish.userData.length as number;
    const t = this.t - SHOT1, u = t / this.lift;
    const up = along(HEAD_UP, u), calm = ease(0.8, 1.15, u);
    let kick = 0;
    for (const at of this.kicks) kick += Math.exp(-((this.t - at) ** 2) / 0.022) * (at > SHOT1 + this.lift ? 0.55 : 1);
    kick = Math.min(1, kick);
    const pull = 1 - 0.7 * calm; // (how hard it is pulling him about)
    const shakeX = (Math.sin(this.t * 37) + 0.6 * Math.sin(this.t * 53)) * 0.004 * pull, shakeY = (Math.sin(this.t * 43) + 0.6 * Math.sin(this.t * 61)) * 0.005 * pull;
    // the fish: along the side of the boat, its back out of the water, its head held up beside him, its tail working
    const half = this.girth.half * k, under = -this.girth.belly(0.42) * k, back = this.girth.back * k;
    const railOut = this.manZ - this.edgeZ;
    const roll = 0.1 * Math.sin(this.t * 2.3) * pull + 0.16 * kick * Math.sin(this.t * 17);
    const tilt = mix(0.02, 0.05 + 0.32 / L, up) + this.raise / (0.47 * L) + 0.02 * Math.sin(this.t * 1.7) - 0.03 * kick;
    const kind = (c.fish.userData.kind as string) ?? '';
    const bill = BILLED.has(kind), shark = kind === 'shark';
    const place = bill ? 0.09 : shark ? 0.27 : 0.15; // (what he is level with: the bill, the fin, or the back of its head)
    const x = (0.5 - place) * L;
    // (a broad fish is turned a little, nose to the boat, so its jaw is by the side where he can reach it)
    const turnIn = shark ? 0.05 : Math.max(0.03, Math.min(0.36, (half + 0.06 - 0.17) / (0.36 * L)));
    const pos = V(x + 0.05 * Math.sin(this.t * 1.3) * pull + shakeX, 0, railOut + Math.max(half, 0.12) + 0.06 + 0.1 * L * turnIn + 0.05 * kick);
    const seaAt = man.group.localToWorld(pos.clone());
    const sea = s.waterHeight(seaAt.x, seaAt.z) - this.base;
    pos.y = sea + 0.36 * (under + back) - back + 0.03 * Math.sin(this.t * 1.9) + shakeY;
    const nose = V(-1, tilt, -turnIn - 0.05 * kick * Math.sin(this.t * 13)).normalize();
    const ridge = V(0, 1, roll).addScaledVector(nose, -(nose.y + nose.z * roll)).normalize();
    c.fish.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(nose, ridge, V().crossVectors(nose, ridge))).premultiply(man.group.quaternion);
    c.fish.position.copy(man.group.localToWorld(pos));
    this.fx(c, 0.02, 1);
    // (its tail has the boat's side right behind it)
    wiggle(c.fish, this.clock, mix(0.5, 0.16, calm) + 0.4 * kick);
    c.fish.updateWorldMatrix(true, false);
    // his hands: the right has it by the bill or the lower jaw, the left is spread on its back behind the head
    const mouth = this.lips(c);
    const his = (q: THREE.Vector3): THREE.Vector3 => man.group.worldToLocal(c.fish.localToWorld(q));
    const crest = kind === 'mahi'; // (its tall thin crest is what there is to hold on its head)
    // a bill is held in both fists near its root, the thumbs toward each other; other jaws in the right hand, the left
    // on the nape; a shark never near its mouth: a hand flat behind its head, the other on the front of its fin
    const onBack = (s: number, a: number): THREE.Vector3 => his(V((0.5 - s) * len, 0, 0)).add(V(0, this.girth.top(s) * k * Math.cos(a) + 0.004, this.girth.wide(s) * k * Math.sin(a)));
    const a = -0.35, flatF = V(0, -Math.sin(a) - 0.25, Math.cos(a)), flatP = V(0, -Math.cos(a), -Math.sin(a));
    const sL = Math.min(0.3, place + 0.34 / L);
    // (the front edge of a shark's fin, a hand's breadth above its back)
    let fin = 0.3;
    if (shark) while (fin < 0.5 && (this.girth.peak(fin) - this.girth.top(0.3)) * k < 0.085) fin += 0.005;
    const root = Math.min(0.1, 0.05 + 0.12 / L);
    // (its half thickness where there is no lower jaw under it yet; the fists close over the top of it)
    const billR = Math.max(0.006, (this.girth.peak(0.02) - this.girth.mid(0.02)) * k);
    const billAt = (s: number): THREE.Vector3 => his(V((0.5 - s) * len, this.girth.peak(s), 0)).add(V(0, -Math.min(billR, 0.024), 0));
    const down = V(0, -0.8, 0.6).normalize();
    const gripR = bill ? billAt(Math.max(0.03, root - 0.11 / L)).addScaledVector(down, -0.008) : shark ? onBack(0.16, a).add(V(0, -0.02, 0)) : his(mouth.clone().add(V(-0.02 * len, -0.012 * len, 0)));
    const gripL = bill ? billAt(root).addScaledVector(down, -0.012) : shark ? his(V((0.5 - fin) * len, this.girth.top(0.3) + 0.085 / k, 0)).add(V(-0.012, 0.012, -0.01)) : crest ? his(V((0.5 - sL) * len, this.girth.peak(sL), 0)).add(V(0, 0.004, 0)) : onBack(sL, a);
    const pR = bill ? down : shark ? flatP : V(0.5, 0.75, 0.1), fR = bill ? wrap('R', down, V(1, 0, 0)) : shark ? flatF : V(0.75, -0.3, 0.6);
    const pL = bill ? down : shark ? V(0.7, -0.7, 0.05).normalize() : crest ? V(0, -1, 0.1) : flatP, fL = bill ? wrap('L', down, V(-1, 0, 0)) : shark ? V(0.05, 0.05, 1).normalize() : crest ? V(0, 0.1, 1) : flatF;
    // him: bent over the side as far as it takes to keep hold, and never faster than a man moves
    const stand = (): void => man.stand({
      // (his hips against the rail, his legs straight behind the side of the boat, his chest out beyond it so his arms hang down outside)
      bow: 1.12 + this.bend + 0.03 * Math.sin(this.t * 2.6) * pull + 0.04 * kick, sink: 0.1, forward: 0.42,
      side: -0.1 + 0.05 * Math.sin(this.t * 1.9) * pull, twist: -0.12, look: V(-0.3, 0.3, 1.1).lerp(V(0.7, 1.35, 4), ease(1.02, 1.4, u)),
    });
    const first = t <= this.dt * 1.5;
    for (let i = first ? 24 : 1; i > 0; i--) {
      stand();
      const worst = Math.max(man.beyond('R', gripR, fR, pR), man.beyond('L', gripL, fL, pL));
      const to = worst > 0 ? Math.min(0.75, this.bend + worst * 2.5) : worst < -0.05 ? Math.max(0, this.bend + (worst + 0.05) * 2.5) : this.bend;
      this.bend += (to - this.bend) * (1 - Math.exp(-(worst > 0 ? 9 : 4) * (first ? 0.05 : this.dt)));
    }
    this.short = man.hand('R', gripR, fR, pR, V(-0.8, 0.1, 0.55), bill ? GRIPS.rod : shark ? GRIPS.over : GRIPS.lip);
    man.hand('L', gripL, fL, pL, V(0.8, 0.1, 0.55), bill ? GRIPS.rod : shark || crest ? GRIPS.wrist : GRIPS.over);
    // (still short: he gets its head up higher)
    this.raise += (Math.min(0.8, this.raise + this.short * 1.5) - this.raise) * (1 - Math.exp(-8 * (first ? 0.4 : this.dt)));
    this.restRod(c);
    s.line.setVisible(false);
    // the water: white where it beats its tail, rings from its head, and washing along its side
    const w = this.water;
    w.dome(0, 0, 1, 0);
    w.shade(0, 0, 0, 0, 1, 0);
    if (this.t > this.nextRing) {
      this.nextRing = this.t + 0.2 + 0.22 * calm;
      const end = Math.random() < 0.6 ? -0.4 : 0.32;
      const q = c.fish.localToWorld(V(end * len, 0, 0));
      w.addRing(q.x, q.z, 0.6 + 0.6 * pull * Math.random() + 0.5 * kick);
      if (kick > 0.25 || Math.random() < 0.55 * pull) w.addFoam(q.x + (Math.random() - 0.5) * 0.4, q.z - Math.random() * 0.3, 0.25 + 0.3 * kick + 0.15 * Math.random());
    }
    if (this.t > this.nextSplash) {
      this.nextSplash = this.t + 0.06;
      const q = c.fish.localToWorld(V(-0.43 * len, 0, 0)), y = s.waterHeight(q.x, q.z);
      if (kick > 0.3) {
        w.spray(q.x, y, q.z, Math.round(26 + 50 * kick), 0.8 + 0.9 * kick, 0.3);
        if (Math.random() < 0.35) s.splash(0.7 + 0.6 * kick);
      }
      const h = c.fish.localToWorld(V((0.5 - 0.2 * Math.random()) * len, this.girth.belly(0.15) * 0.8, 0));
      if (h.y > s.waterHeight(h.x, h.z)) w.drop(h.x, h.y, h.z, 0, -0.1 - Math.random() * 0.3, 0, 0.0015 + Math.random() * 0.003, 0.7, Math.random() < 0.3);
    }
    // the view: low over the water, the man at the fish's head and all of the fish stretching away from him. A tall
    // screen cannot hold that: there we are with him while he hangs on, then the view travels down the whole of it and back
    const tall = aspect < 0.8, vf = tall ? 46 : 36, tan = Math.tan((vf * Math.PI) / 360);
    const wide = tall ? 2.1 : Math.max(2.6, L * 1.2);
    const D = Math.max(wide / (2 * tan * aspect), 2.1 / (2 * tan)) + half;
    const near = Math.min(0.12 * L, wide / 2 - 0.15 * L - 0.15);
    const middle = tall ? mix(near, 0.66 * L, ease(1.02, 1.45, u) - ease(1.55, 1.95, u)) : (shark ? 0.23 : 0.33) * L; // (a shark lies further back beside him)
    const eye = V(middle + mix(0.35, 0.1, ease(0, 1.6, u)) * D * 0.3, sea + mix(1.0, 1.35, ease(0, 1.4, u)), railOut + D * (1 - 0.06 * ease(0.5, 2, u)));
    const mid = V(middle, sea + (tall ? 0.55 : 0.5), railOut);
    man.group.localToWorld(eye);
    man.group.localToWorld(mid);
    eye.y = Math.max(eye.y, s.waterHeight(eye.x, eye.z) + 0.45);
    if (!this.cut) { this.cut = true; this.look.copy(mid); }
    this.look.lerp(mid, 1 - Math.exp(-12 * this.dt));
    cam.position.copy(eye).add(V(0.004 * Math.sin(this.t * 1.7) + shakeX, 0.012 * Math.sin(this.t * 1.1) + 0.01 * kick * Math.sin(this.t * 31), 0));
    cam.up.set(0, 1, 0);
    cam.lookAt(this.look);
    cam.rotateZ(0.012 * Math.sin(this.t * 0.9) + 0.006 * kick * Math.sin(this.t * 23));
    w.light(cam.position, mid, 1.5);
    this.fov = vf;
  }

  /** A hand under the fish at `s` (share of its length from the nose), as far under as his arm can go. */
  private cradle(c: Catch, man: Fisherman, side: Side, s: number, sag: number): number {
    const len = c.fish.userData.length as number, k = c.length / c.model, half = this.girth.wide(s) * k;
    // (a fin hanging there is not its belly: the hand goes up past it)
    const near = Math.max(this.girth.belly(s - 0.045), this.girth.belly(s + 0.045)), low = this.girth.belly(s);
    const belly = near - low > 0.012 * len ? near : low;
    const p = V((0.5 - s) * len, belly - sag * len * s * s, 0);
    const at = man.group.worldToLocal(c.fish.localToWorld(p));
    const out = side === 'L' ? 1 : -1;
    // (the fingers point forward and a little in toward each other; only their ends show up the near side)
    const f = V(-0.28 * out, 0.1, 1), palm = V(0.08 * out, 1, 0.02), grip = cradle(half);
    // (under a broad fish the hands come forward, so the fingertips still show round its near side; back in small steps to
    // where he can reach, so a hand slides rather than jumps)
    const place = (inward: number): THREE.Vector3 => {
      const q = at.clone();
      q.z -= half * inward;
      q.y += half * 0.4 * Math.max(0, Math.abs(inward) - 0.2) ** 2 + 0.012; // (following the curve of its side up)
      return q;
    };
    let inward = Math.max(-0.35, 0.45 - Math.max(0, half - 0.05) * 10);
    while (inward < 1.2 && man.beyond(side, place(inward), f, palm) > 0) inward += 0.05;
    const short = man.hand(side, place(inward), f, palm, V(0.55 * out, -0.9, -0.3).lerp(V(0.85 * out, 0.1, 0.55), this.over), grip);
    return short;
  }
  /** His left hand round the narrow part just before its tail: over the top, the fingers down the near side. */
  private tailGrip(c: Catch, man: Fisherman, s: number, sag: number): number {
    const len = c.fish.userData.length as number, k = c.length / c.model;
    const at = man.group.worldToLocal(c.fish.localToWorld(V((0.5 - s) * len, this.girth.mid(s) - sag * len * s * s, 0)));
    const palm = V(0.05, -0.9, 0.43).normalize(); // (from above, as far as a wrist will bend)
    // (how far the skin is from the middle there, on the side the palm comes from)
    const tall = Math.max(this.girth.peak(s) - this.girth.mid(s), 0.008) * k;
    const r = Math.hypot(tall * palm.y, this.girth.wide(s) * k * palm.z);
    return man.hand('L', at.addScaledVector(palm, -r - 0.004), wrap('L', palm, V(-1, 0.1, 0)), palm, V(0.85, -0.5, -0.3).lerp(V(0.85, 0.1, 0.55), this.over), around(r));
  }


  /** A ray: held up by its wings, its back turned to us and its tail hanging. */
  private wings(c: Catch, man: Fisherman, pos: THREE.Vector3, r: number): void {
    const len = c.fish.userData.length as number, L = c.length;
    const w = this.girth.wide(0.32) * (L / len) * 0.95 + 0.01;
    const nose = V(0, 1, 0.25 * (1 - r)).normalize(), back = V(0, -0.12 - 0.25 * (1 - r), 1).normalize();
    c.fish.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(nose, back, V().crossVectors(nose, back))).premultiply(man.group.quaternion);
    // (the middle of its disc, not of its whole length: the tail is half of it)
    const disc = V(0, mix(0.3, 1.16, r), Math.max(man.at('spine02').z + 0.27, mix(pos.z, 0, r)));
    c.fish.position.copy(man.group.localToWorld(disc.clone().add(V(0, -0.2 * L, 0))));
    c.fish.updateWorldMatrix(true, false);
    for (const side of ['L', 'R'] as const) {
      const out = side === 'L' ? 1 : -1;
      const at = man.group.worldToLocal(c.fish.localToWorld(V(0.18 * len, -0.012, (out * w * len) / L)));
      man.hand(side, at.add(V(0.02 * out, 0, -0.03)), V(-0.1 * out, 0.35, 1), V(-1, 0, 0.1).multiplyScalar(out), V(0.8 * out, -0.7, -0.2), GRIPS.cradle);
    }
  }

  /** Out of his hands: the rod stood in its holder, or in the sand. */
  private restRod(c: Catch): void {
    c.rod.setBend(0.02);
    if (c.afloat) {
      const at = this.boat?.holder ?? V(RODX, -0.2, 2.62);
      c.rod.group.position.set(at.x, this.base + RAIL + at.y, this.edgeZ + at.z);
      c.rod.group.quaternion.setFromUnitVectors(V(1, 0, 0), V(0.12, 1, 0.2).normalize());
    } else {
      c.rod.group.position.set(RODX, this.shoreY - 0.06, this.shoreZ);
      c.rod.group.quaternion.setFromUnitVectors(V(1, 0, 0), V(0.12, 1, 0.1).normalize());
    }
  }

  /**
   * Stand the rod in his grip, bent toward the fish: its underside faces the fish, so a spinning reel hangs toward it
   * and a big-game reel sits on top, away from it. Rolled a little so the reel's handle comes toward his left hand.
   */
  private holdRod(rod: RodModel, man: Fisherman, grip: THREE.Vector3, dir: THREE.Vector3, fish: THREE.Vector3, strain: number): void {
    man.group.updateWorldMatrix(true, false);
    const X = dir.clone().applyQuaternion(man.group.quaternion), at = man.group.localToWorld(grip.clone());
    const Y = fish.clone().sub(at).normalize().negate();
    Y.addScaledVector(X, -Y.dot(X)).normalize();
    const Z = V().crossVectors(X, Y);
    Y.multiplyScalar(Math.cos(0.5)).addScaledVector(Z, Math.sin(0.5) * (Z.x < 0 ? -1 : 1)).normalize();
    Z.crossVectors(X, Y);
    rod.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
    rod.group.position.copy(at).addScaledVector(X, -rod.gripX);
    rod.setBend(strain);
    rod.group.updateWorldMatrix(true, false);
  }

  /** Its lips, in its own space. */
  private lips(c: Catch): THREE.Vector3 {
    const len = c.fish.userData.length as number;
    return (this.girth.lips ?? (c.fish.userData.mouth as THREE.Vector3 | undefined) ?? V(len / 2, 0, 0)).clone();
  }
  private mouth(c: Catch, out: THREE.Vector3): THREE.Vector3 {
    c.fish.updateWorldMatrix(true, false);
    return c.fish.localToWorld(out.copy(this.lips(c)));
  }
  private halfHeight(c: Catch): number {
    return -this.girth.belly(0.4) * (c.length / c.model);
  }
  /** The fish's own drawing: how its tail sags, how wet it shines, and the mark the water knows it by. */
  private fx(c: Catch, sag: number, wet: number): void {
    (c.fish.userData.fx as THREE.Vector4 | undefined)?.set(sag, wet, 1, 0);
  }

  // ---- water thrown about ----------------------------------------------------------------------------------------
  private spill(c: Catch, u: number, r: number, kick: number): void {
    const w = this.water, L = c.length, t = this.t, len = c.fish.userData.length as number, s = this.s;
    w.dome(0, 0, 1, 0);
    const p = c.fish.position;
    // (only where the fish is really in the water: its tail end, or its belly)
    const tail = c.fish.localToWorld(V(-0.42 * len, this.girth.belly(0.85) - 0.03 * len, 0)), under = c.fish.localToWorld(V(0, this.girth.belly(0.5), 0));
    const wet = Math.min(tail.y, under.y) < s.waterHeight(p.x, p.z) + 0.05;
    // each heave tears more of it out of the water
    const heaves = this.giant ? [0.03, 0.36, 0.66] : [0.05];
    if (this.burst - 2 < heaves.length && u > heaves[Math.max(0, this.burst - 2)]) {
      this.burst++;
      const y = s.waterHeight(p.x, p.z);
      w.crown(p.x, y, p.z, Math.min(2.4, L * 0.8), 1, 0, 1 + 0.3 * Math.min(2, L));
      w.addFoam(p.x, p.z, 0.3 + 0.2 * Math.min(2, L));
      w.addRing(p.x, p.z, 1.2);
      s.splash(0.9 + 0.2 * this.burst);
    }
    // its tail beats the water while it hangs in it
    if (wet && t > this.nextRing) {
      this.nextRing = t + 0.17;
      const q = c.fish.localToWorld(V(-0.42 * len, 0, 0)), y = s.waterHeight(q.x, q.z);
      w.addRing(q.x, q.z, 0.7 + 0.4 * kick);
      w.addFoam(q.x + (Math.random() - 0.5) * 0.4, q.z + (Math.random() - 0.5) * 0.3, 0.18 + 0.2 * Math.random() * Math.min(1.5, L));
      w.spray(q.x, y, q.z, this.giant ? 34 : 14, 0.6 + 0.4 * Math.min(1.5, L * 0.5), 0.2);
      if (Math.random() < 0.4) s.splash(0.4 + 0.4 * Math.random());
    }
    // water running off it: a sheet at first, then drips
    if (t > this.nextSplash) {
      this.nextSplash = t + 0.03;
      const n = 1 + Math.round(6 * Math.exp(-Math.max(0, u - 0.7) * 3) * Math.min(1, r * 3) + Math.random());
      for (let i = 0; i < n; i++) {
        const a = Math.random();
        const q = c.fish.localToWorld(V((0.5 - a) * len, this.girth.belly(a) * 0.95, (Math.random() - 0.5) * 0.02 * len));
        w.drop(q.x, q.y, q.z, (Math.random() - 0.5) * 0.15, -0.1 - Math.random() * 0.3, (Math.random() - 0.5) * 0.15, 0.0015 + Math.random() * 0.003, 0.6 + Math.random() * 0.4, Math.random() < 0.3);
      }
    }
    w.shade(p.x, p.z, L * 0.45, 0.3 * r * (this.edgeZ - p.z > 0 ? 1 : 0.4), 1, 0);
  }
}
/** Where the rod stands during the second shot (metres to the side), and the dark rocks on the bottom. */
const RODX = 1.25;
/** How deep it is there (m). */
const DEEP = 2.15;
const ROCKS_AT = [[-1.6, 0.3, 1.0], [-2.9, -0.6, 1.3], [-0.5, -1.5, 0.8], [-1.9, -2.5, 1.1], [0.9, -0.4, 0.9], [-4.4, -2.2, 1.6], [-0.7, -4.2, 1.5], [-3.6, -4.9, 1.3], [2.2, -3.0, 1.4], [-6.4, -4.4, 1.8], [-2.0, -7.6, 1.9], [3.9, -6.2, 1.7]];

/** One grip on its way to another. */
const blend = (a: Grip, b: Grip, k: number): Grip => ({
  f: a.f.map((x, i) => x.map((v, j) => mix(v, b.f[i][j], k)) as [number, number, number]),
  spread: mix(a.spread, b.spread, k), t: a.t.map((v, j) => mix(v, b.t[j], k)) as Grip['t'],
});

/** Which way a hand must point to lie across something its thumb runs along, with its palm facing `palm`. */
function wrap(side: Side, palm: THREE.Vector3, thumb: THREE.Vector3): THREE.Vector3 {
  return side === 'R' ? V().crossVectors(palm, thumb).normalize() : V().crossVectors(thumb, palm).normalize();
}
