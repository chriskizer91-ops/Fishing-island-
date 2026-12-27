/**
 * The landing of a beaten fish, in two shots (docs/DECISIONS.md 34):
 *
 *  1. Through his own eyes: it thrashes in the clear water while he winds it in, then he bends down and reaches for it.
 *  2. From just off the boat, looking back at him: he hauls it over the side and holds it up in his arms. A giant is
 *     a struggle: two heaves slip back before the third.
 *
 * He is a whole man (`props/fisherman.ts`) whose arms never stretch, so everything here is placed in HIS space (feet
 * at 0, facing +z, his left at +x) within his reach, and only then turned to the world: he looks out to sea (-z).
 */
import * as THREE from 'three';
import type { Fisherman } from '../props/fisherman';
import { GRIPS, type Side } from '../props/fisherman';
import type { RodModel } from '../props/rod';
import { createCatchRail, createCatchRock, createShoal } from '../props/closeup';
import { CatchWater } from './catchWater';
import { wiggle } from './models';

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

/** Pounds from which a fish is a giant. */
const GIANT = 110;
/** Seconds of the first shot, and of the reach at the end of it. */
const SHOT1 = 3.1;
const REACH = 0.75;
/** A giant's lift: [how far through it, how far up]. Two heaves that slip back, then the big one. */
const HEAVES: [number, number][] = [[0, 0], [0.16, 0.36], [0.28, 0.12], [0.46, 0.66], [0.6, 0.38], [0.85, 1.05], [0.93, 0.98], [1, 1]];
const LIFTS: [number, number][] = [[0, 0], [0.75, 1.05], [0.88, 0.98], [1, 1]];
/** How far in from the rail's outer edge he stands (his feet), and how high the rail is above the deck. */
const STAND = 0.44;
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
interface Girth { half: number; belly(s: number): number; /** The top of its back there, and at its deepest, fins left out. */ top(s: number): number; back: number; /** Half its width there. */ wide(s: number): number }
function girthOf(fish: THREE.Group): Girth | null {
  const len = fish.userData.length as number;
  const mesh = fish.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh | undefined;
  const p = mesh?.geometry.getAttribute('position');
  if (!mesh || !p) return null; // (a picture fish whose picture is still being unpacked)
  mesh.updateMatrix();
  const BINS = 40;
  const list = (): number[] => new Array<number>(BINS).fill(0);
  const low = list(), wide = list(), high = list(), low2 = list(), high2 = list();
  const v = V();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrix);
    const s = 0.5 - v.x / len, z = Math.abs(v.z), y = v.y;
    const b = Math.floor(s * BINS);
    // (thin fins hanging below are no wider than a hand's edge; fins sticking out sideways are low down)
    if (b < 0 || b >= BINS || z < 0.014 * len) continue;
    if (z < 0.05 * len) { low[b] = Math.min(low[b], y); high[b] = Math.max(high[b], y); }
    else if (z < 0.085 * len) { low2[b] = Math.min(low2[b], y); high2[b] = Math.max(high2[b], y); }
    if (Math.abs(y) < 0.03 * len) wide[b] = Math.max(wide[b], z);
  }
  // (a coarse mesh may have no point in the narrow band under a round belly: then the next one out is used)
  for (let b = 0; b < BINS; b++) {
    if (low[b] > 0.6 * low2[b]) low[b] = low2[b];
    if (high[b] < 0.6 * high2[b]) high[b] = high2[b];
  }
  const half = Math.min((fish.userData.flat ? 0.5 : 0.16) * len, Math.max(...wide.slice(fish.userData.flat ? 0 : 8, 24)));
  const at = (list: number[], s: number): number => {
    const b = Math.max(1, Math.min(BINS - 2, Math.floor(s * BINS)));
    return [list[b - 1], list[b], list[b + 1]].sort((x, y) => x - y)[1];
  };
  return {
    half,
    wide: (s) => Math.max(0.012 * len, Math.min(half, at(wide, s))),
    top: (s) => Math.max(0.02 * len, Math.min(0.24 * len, at(high, s))),
    back: Math.min(0.24 * len, [...high].sort((x, y) => y - x)[4]),
    belly: (s) => Math.max(-0.24 * len, Math.min(-0.02 * len, at(low, s))),
  };
}

export class LandingScene {
  readonly water: CatchWater;
  private readonly rail = createCatchRail();
  private readonly far = this.rail.clone();
  private readonly shoal = createShoal();
  private readonly rocks = [31, 47, 59, 83, 97, 113].map((seed, i) => createCatchRock(seed, 0.75 + (i % 3) * 0.25));
  private readonly dressing: THREE.Object3D[];
  private readonly sun: THREE.DirectionalLight;
  private readonly sunWas = { x: V(), t: V(), span: 0 };
  private man: Fisherman | null = null;
  private c: Catch | null = null;
  private girth: Girth = { half: 0, belly: () => 0, top: () => 0, back: 0, wide: () => 0 };
  /** Seconds since it began. */
  t = 0;
  private clock = 0;
  private lift = 1;
  private hold = 1;
  private giant = false;
  /** Too big for any arms: it is dragged out and across the side of the boat, and he hangs on to it. */
  private monster = false;
  private base = 0;
  private manZ = 0;
  private edgeZ = 0;
  private nextRing = 0;
  private nextSplash = 0;
  private burst = 0;
  private cut = false;
  private kicks: number[] = [];
  private readonly look = V();
  private measured = false;
  /** How he has hold of a monster: how much further he bends, and how far round its back each hand is. It changes smoothly. */
  private hold1: { bend: number; R: number; L: number } | null = null;
  private dt = 0;
  private shoreY = 0;
  private shoreZ = 0;
  private fov = 60;

  constructor(private readonly s: Stage) {
    this.water = new CatchWater(s.scene, s.renderer, (x, z) => s.waterHeight(x, z));
    this.sun = s.scene.getObjectByName('sun') as THREE.DirectionalLight;
    this.dressing = [this.rail, this.far, this.shoal, ...this.rocks];
    for (const o of this.dressing) { o.visible = false; s.scene.add(o); }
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
  get heaving(): boolean { return this.giant && this.t > SHOT1 && this.t < SHOT1 + this.lift * 0.85; }
  /** Winding the reel (for its sound). */
  get winding(): boolean { return this.on && this.t < SHOT1 - REACH; }
  get done(): boolean { return this.t >= SHOT1 + this.lift + this.hold; }

  /** The man's pictures, for sending to the graphics chip ahead of time. */
  pictures(): THREE.Texture[] {
    const all = new Set<THREE.Texture>();
    for (const s of this.man?.skins ?? []) {
      const m = s.material as THREE.MeshStandardMaterial;
      for (const t of [m.map, m.normalMap]) if (t) all.add(t);
    }
    return [...all];
  }
  /** Everything of the close-up in view at once, for building its drawing programs ahead of time. */
  showAll(on: boolean): void {
    for (const o of this.dressing) o.visible = on;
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
    this.giant = c.pounds >= GIANT;
    this.lift = this.giant ? 3.4 : 1.25;
    this.hold = this.giant ? 2.6 : 2.2;
    this.measured = false;
    const len = c.fish.userData.length as number;
    this.girth = { half: 0.05 * len, belly: () => -0.09 * len, top: () => 0.09 * len, back: 0.09 * len, wide: () => 0.05 * len };
    this.monster = false;
    this.hold1 = null;
    this.measure();
    const up = SHOT1 + this.lift;
    this.kicks = this.giant ? [SHOT1 + this.lift * 0.22, SHOT1 + this.lift * 0.53, up + 0.3, up + 1.0, up + 1.7] : [up + 0.15, up + 0.95];
    // where he stands: on the deck by the rail, or at the water's edge on the sand
    const s = this.s;
    if (c.afloat) {
      this.edgeZ = -0.6;
      this.manZ = this.edgeZ + STAND;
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
    for (const o of this.dressing) o.visible = true;
    this.rail.visible = this.far.visible = this.shoal.visible = c.afloat;
    // (the rail's rod holder is where the rod stands once it is out of his hands, off to one side)
    this.rail.position.set(RODX + 0.12, this.base + RAIL, this.edgeZ);
    this.far.position.set(0, this.base + RAIL, this.edgeZ + 2.75);
    this.far.rotation.y = Math.PI;
    this.shoal.position.set(0, 0, this.edgeZ - 1.5);
    ROCKS_AT.forEach(([x, dz], i) => {
      const z = this.edgeZ - 0.6 + dz;
      this.rocks[i].scale.setScalar(c.afloat ? 1 : 0.5);
      this.rocks[i].position.set(x, c.afloat ? -1.72 : (s.bottom(x, z) ?? -1.5), z);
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
    if (c.afloat) this.water.hull(this.edgeZ + 0.06, this.edgeZ + 2.69);
    else this.water.hull(0, 0);
    this.ride(1);
  }
  /** The boat rides the swell, and he and all in it with it. */
  private ride(k: number): void {
    if (!this.c?.afloat || !this.man) return;
    this.base += (this.s.waterHeight(0, this.edgeZ) - 0.02 - this.base) * k;
    this.man.group.position.y = this.base;
    this.rail.position.y = this.far.position.y = this.base + RAIL;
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
    const k = c.length / c.model;
    this.monster = this.giant && c.afloat && !c.fish.userData.flat && (g.half * k > 0.17 || (g.back - g.belly(0.42)) * k > 0.52);
    // (long enough for the widest picture)
    this.rail.scale.x = this.far.scale.x = this.monster ? 1.6 : 1;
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
  private eyes(c: Catch, man: Fisherman, aspect: number): void {
    const t = this.t, L = c.length, s = this.s, cam = s.camera;
    const come = ease(0.6, 2.3, t), turn = ease(2.0, 2.8, t), reach = ease(SHOT1 - REACH, SHOT1, t);
    const wild = 1 - 0.6 * turn;
    // the fish: thrashing far out, then drawn in against the line with its head swinging, then turned alongside
    const at = V(0.05, 0, this.edgeZ - 0.38 - Math.min(0.3, L * 0.1)), far = V(0.7, 0, at.z - 2.2 - L * 0.6);
    const weave = (Math.sin(t * 3.3) * 0.5 * (1 - come) + Math.sin(t * 5.1 + 1) * 0.1 * (1 - turn)) * (0.5 + 0.3 * L);
    const x = mix(far.x, at.x, come) + weave;
    const z = mix(far.z, at.z, come) + Math.cos(t * 2.7) * 0.25 * (1 - come) - Math.max(0, L * 0.5 - 0.3) * come * (1 - turn);
    const y = s.waterHeight(x, z);
    const heading = 0.5 - (Math.PI / 2 + 0.5) * ease(0.3, 1.1, t) - (Math.PI / 2) * turn + Math.sin(t * 6.2) * 0.55 * wild;
    const flat = !!c.fish.userData.flat;
    const half = this.halfHeight(c);
    // (never into the bottom, where it is shallow)
    const floor = c.afloat ? -9 : (s.bottom(x, z) ?? -9) + half * 1.05;
    c.fish.position.set(x, Math.max(floor, y - half * ((this.monster ? 1.2 : 0.95) + 0.45 * (1 - come)) + Math.sin(t * 7) * 0.45 * half * wild), z);
    c.fish.rotation.set((Math.sin(t * 2.6 + 1) * wild + 0.4 * turn) * (flat ? 0.15 : 0.9), heading, 0);
    this.fx(c, 0, 0);
    wiggle(c.fish, this.clock, 0.5 + 0.7 * wild);
    this.thrash(c, x, y, z, heading, wild);
    // him: playing it, then bending down over the side to it
    const fishAt = man.group.worldToLocal(c.fish.position.clone());
    man.stand({ bow: 0.16 + 0.04 * Math.sin(t * 5) * wild + 0.72 * reach, sink: 0.03 + 0.2 * reach, twist: -0.12 - 0.12 * reach, look: fishAt });
    // the rod, bent toward the fish, in his right hand; the left winds the reel, then goes down for the fish
    const chest = man.at('spine01');
    const grip = V(-0.2 - 0.05 * reach, chest.y - 0.2 + 0.02 * Math.sin(t * 9) * wild, chest.z + 0.4 - 0.08 * reach);
    const dir = V(-0.05 - 0.35 * reach, 0.5 + 0.25 * reach, 1 - 0.3 * reach).normalize();
    this.holdRod(c.rod, man, grip, dir, c.fish.position, 0.72 + 0.2 * Math.sin(t * 11) * wild);
    man.hand('R', grip.clone().add(V(-0.012, -0.004, -0.012)), wrap('R', V(0.75, 0.1, 0.55), dir), V(0.75, 0.1, 0.55), V(-0.75, -0.65, -0.15), GRIPS.rod);
    const mouth = this.mouth(c, V());
    const knob = c.rod.reelHandle ? c.rod.reelHandle.clone() : V(c.rod.buttX, 0, 0);
    knob.add(V(Math.cos(t * 9) * 0.03, Math.sin(t * 9) * 0.03, 0));
    man.group.worldToLocal(knob.applyMatrix4(c.rod.group.matrixWorld));
    const down = man.group.worldToLocal(mouth.clone()).add(V(0.02, 0.04, -0.03));
    // (the knob is held in the fingertips, which are out in front of the palm)
    const f = V(-0.5, -0.12, 0.85).lerp(V(-0.35, -0.55, 0.75), reach).normalize(), palm = V(-0.3, -1, -0.05).normalize();
    knob.addScaledVector(f, -0.062).addScaledVector(palm, -0.034);
    man.hand('L', knob.lerp(down, reach), f, palm, V(0.8, -0.6, -0.2), reach > 0.35 ? GRIPS.open : GRIPS.knob);
    s.line.setVisible(true);
    s.line.set(c.rod.tipLocal(V()).applyMatrix4(c.rod.group.matrixWorld), mouth, 0.75);
    // his eyes
    const eye = man.at('head').add(V(0, 0.085, 0.1).multiplyScalar(1));
    man.group.localToWorld(eye);
    cam.position.copy(eye);
    // (his hands and the reel stay in the bottom of his view while the fish is still far out)
    const see = c.fish.position.clone().lerp(man.group.localToWorld(grip.clone()), 0.3 * (1 - come));
    this.look.lerp(see, t < 0.1 ? 1 : 0.12);
    cam.up.set(0, 1, 0);
    cam.lookAt(this.look);
    cam.rotateZ(0.012 * Math.sin(t * 9) * wild);
    this.fov = aspect < 0.8 ? 74 : 60;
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
    const big = this.monster;
    // (he steps back to make room for a monster as it comes over the side)
    const back0 = big ? (half + 0.02) * ease(0.4, 0.95, r) : 0;
    man.group.position.z = this.manZ + back0;
    const railOut = this.manZ - this.edgeZ + back0;
    // (a deep fish is held lower, so his face shows over its back; never lower than just clear of the rail)
    const deep = under + this.girth.back * k;
    const holdAt = big ? RAIL + 0.015 : Math.max(0.58, Math.min(this.giant ? 0.86 : mix(1.02, 0.95, weight), 1.3 - deep));
    const squat = this.giant && !big ? ease(0.9, 0.56, holdAt) : 0;
    const stand = (more: number): void => man.stand({ bow: more + (big ? mix(0.95, 0.42, r) : mix(c.afloat ? 1.3 : 1.15, upright + 0.3 * squat, r)) + breath, side: sway, twist: 0.05 * Math.sin(this.t * 1.3) * strain, sink: more * 0.3 + (big ? mix(0.36, 0.06, r) + 0.05 * strain * Math.max(0, Math.sin(this.t * 2.6)) : mix(c.afloat ? 0.6 : 0.5, this.giant ? 0.1 + 0.1 * squat : 0.02, r)), look: V(0.15, 1.5, 3).lerp(V(0, 0.9, 0.9), this.giant ? 1 - 0.7 * ease(0.95, 1.25, u) : 1 - ease(0.8, 1.15, u)) });
    if (big && !this.hold1) this.hold1 = { bend: 0.4, R: -0.4, L: -0.4 };
    stand(big ? this.hold1!.bend : 0);
    const chest = man.at('spine02');
    const inZ = big ? railOut - 0.08 : Math.max(chest.z, 0) + 0.17 + half * 0.92;
    const outZ = railOut + half + (big ? 0.03 : 0.1);
    const water = s.waterHeight(0, this.edgeZ - 0.4) - this.base;
    const belly = mix(water - (big ? 0.75 : 0.35) * under, holdAt, rise) + tremble.y + 0.008 * Math.sin(this.t * 2.1 - 0.6);
    // (balanced on its heavier front half)
    // (a monster is held where its back is low enough for him to be seen over it: the bulkier it is, the nearer its tail)
    let place = 0.52;
    if (big) while (place < 0.8 && under + this.girth.top(place) * k > 0.74) place += 0.02;
    // (and the deepest hang tail down over the side, or that end would still be at the height of his face)
    const tip = big && place > 0.54 ? Math.max(0, Math.min(0.36, (RAIL + under + this.girth.top(place) * k - 1.08) / ((place - 0.5) * L))) * ease(0.4, 0.95, r) : 0;
    const shift = big ? (place - 0.5) * L : this.giant ? 0.02 * L : -0.07 * L;
    // (once it is up he holds it out a little, to show it)
    const show = big || this.giant ? 0 : 0.07 * ease(1.15, 1.7, u);
    const pos = V(-shift + tremble.x + sway * 0.6, belly + under + show * 0.5, mix(outZ, inZ, ease(0.45, 0.95, r)) + show);
    const nose = V(-1, 0.09 + tip + (big ? 0.05 : this.giant ? 0.24 : 0.5) * (1 - ease(0, 0.9, r)) + 0.04 * Math.sin(this.t * 2.7) * strain, (big ? Math.min(-0.2 * (1 - ease(0.5, 0.95, r)), -0.75 * tip) : 0) + 0.05 * Math.sin(this.t * 3.1) * strain).normalize();
    const back = V(0, 1, 0).addScaledVector(nose, -nose.y).normalize();
    const basis = new THREE.Matrix4().makeBasis(nose, back, V().crossVectors(nose, back));
    const sag = (0.05 + 0.05 * Math.min(1, L / 2) - 0.08 * kick) * ease(0.1, 0.6, r) * (c.fish.userData.flat ? 0.3 : 1);
    this.fx(c, sag, 1);
    const fight = this.giant ? 1 - 0.7 * ease(0.85, 1.1, u) : 0.5 * (1 - ease(0.5, 1, u));
    // (a monster's tail has the boat's side right behind it)
    wiggle(c.fish, this.clock, (0.12 + 0.55 * fight + 0.9 * kick) * (big ? 0.45 : 1));
    // his hands: one under its throat, one under its belly, palms up, the fingers coming up the near side to us.
    // Where an arm cannot reach, the fish comes to the hand, never the hand to the fish
    const gap = Math.min(0.4, L * 0.27), cm = 0.5 + shift / L;
    man.group.updateWorldMatrix(true, false);
    c.fish.quaternion.setFromRotationMatrix(basis).premultiply(man.group.quaternion);
    if (c.fish.userData.flat) this.wings(c, man, pos, r);
    else if (big) {
      // his arms thrown over its back, hanging on
      c.fish.position.copy(man.group.localToWorld(pos.clone()));
      c.fish.updateWorldMatrix(true, false);
      // (bending as far down as it takes while the fish is still low. He moves toward the hold he wants at a man's
      // speed; only at the cut to this shot does he start in it)
      const first = u * this.lift <= this.dt * 1.5;
      for (let i = first ? 24 : 1; i > 0; i--) {
        if (first) stand(this.hold1!.bend);
        this.grab(c, man, cm, sag, first ? 0.05 : this.dt);
      }
      for (const side of ['R', 'L'] as const) this.hug(c, man, side, cm, sag, this.hold1![side], true);
    } else for (let i = 0; i < 5; i++) {
      c.fish.position.copy(man.group.localToWorld(pos.clone()));
      c.fish.updateWorldMatrix(true, false);
      const short = Math.max(this.cradle(c, man, 'R', cm - gap / L, half, sag), this.cradle(c, man, 'L', cm + gap / L, half, sag));
      if (short < 0.012) break;
      pos.y += short * 0.9;
      pos.z -= Math.min(short * 0.5, Math.max(0, pos.z - (r < 0.5 ? railOut + half * 0.6 : inZ)));
    }
    // the rod, stood in its holder
    c.rod.setBend(0.02);
    if (c.afloat) {
      c.rod.group.position.set(RODX, this.base + RAIL - 0.2, this.edgeZ + 2.62);
      c.rod.group.quaternion.setFromUnitVectors(V(1, 0, 0), V(0.12, 1, 0.2).normalize());
    } else {
      c.rod.group.position.set(RODX, this.shoreY - 0.06, this.shoreZ);
      c.rod.group.quaternion.setFromUnitVectors(V(1, 0, 0), V(0.12, 1, 0.1).normalize());
    }
    s.line.setVisible(false);
    this.spill(c, u, r, kick);
    // the view: from the water, the whole man and the whole fish in it, drifting in a little
    const vf = aspect < 0.8 ? 46 : 36;
    const tan = Math.tan((vf * Math.PI) / 360);
    const wide = Math.max(1.15, L * 1.16), tall = mix(1.5, 2.2, ease(0.9, 2.4, L));
    const D = Math.max(wide / (2 * tan * aspect), tall / (2 * tan)) + 0.35;
    const pushed = 1 - 0.05 * ease(0.6, 1.8, u);
    const eye = V((big ? -shift * 0.8 : 0) + mix(0.5, 0.22, ease(0, 1.5, u)) * D * 0.35, mix(0.85, big ? 2.05 : this.giant ? 1.5 : 1.25, r), railOut + D * pushed);
    // (a fish held off to one side is still kept in the middle of the picture)
    const over = -shift * (big ? 0.8 : 0.3);
    const mid = V(over, mix(0.7, mix(1.3, big ? 1.32 : 1.18, ease(0.9, 2.4, L)), ease(0, 1, r)), 0.3);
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

  /** A hand under the fish at `s` (share of its length from the nose), as far under as his arm can go. */
  private cradle(c: Catch, man: Fisherman, side: Side, s: number, half: number, sag: number): number {
    const len = c.fish.userData.length as number;
    const p = V((0.5 - s) * len, this.girth.belly(s) - sag * len * s * s, 0);
    const at = man.group.worldToLocal(c.fish.localToWorld(p));
    const out = side === 'L' ? 1 : -1;
    const f = V(-0.12 * out, 0.12, 1), palm = V(0.1 * out, 1, -0.1);
    let short = 1;
    for (const inward of [0, 0.35, 0.7, 1.0]) {
      const q = at.clone();
      q.z -= half * inward;
      q.y += half * 0.45 * inward * inward; // (following the curve of its side up)
      q.y -= 0.004;
      short = man.hand(side, q, f, palm, V(0.75 * out, -0.75, -0.35), GRIPS.cradle);
      if (short < 0.012) break;
    }
    return short;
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

  /** Work his hold on a monster toward the best he can reach: arms as far round its back as they go, bending no more than he must. */
  private grab(c: Catch, man: Fisherman, middle: number, sag: number, dt: number): void {
    const h = this.hold1!;
    let worst = -1;
    for (const side of ['R', 'L'] as const) {
      let want = -1.2;
      for (let a = 1; a >= -1.2; a -= 0.05) if (this.hug(c, man, side, middle, sag, a, false) <= 0) { want = a; break; }
      h[side] += (want - h[side]) * (1 - Math.exp(-7 * dt));
      worst = Math.max(worst, this.hug(c, man, side, middle, sag, -0.75, false));
    }
    // (too far to get a proper hold: down he goes; reach to spare: up he comes, slower)
    const to = worst > 0 ? Math.min(0.8, h.bend + worst * 2.5) : worst < -0.05 ? Math.max(0, h.bend + (worst + 0.05) * 2.5) : h.bend;
    h.bend += (to - h.bend) * (1 - Math.exp(-(worst > 0 ? 9 : 4) * dt));
  }
  /** A hand over a monster's back, `a` round it (0 = the ridge, more = down the far side). Puts it there, or only says how far out of reach it is. */
  private hug(c: Catch, man: Fisherman, side: Side, middle: number, sag: number, a: number, go: boolean): number {
    const len = c.fish.userData.length as number, L = c.length, k = L / c.model;
    const out = side === 'L' ? 1 : -1;
    const s = middle + (out * 0.3) / L, top = this.girth.top(s) * k, half = this.girth.wide(s) * k;
    const at = man.group.worldToLocal(c.fish.localToWorld(V((0.5 - s) * len, -sag * len * s * s, 0)));
    at.y += top * Math.cos(a) + 0.004;
    at.z += half * Math.sin(a);
    const palm = V(0, -Math.cos(a), -Math.sin(a)), f = V(0.12 * out, -Math.sin(a) - 0.1, Math.cos(a));
    return go ? man.hand(side, at, f, palm, V(0.9 * out, 0.1, -0.3), GRIPS.over) : man.beyond(side, at, f, palm);
  }

  /** Stand the rod in his grip, its reel hanging where he can wind it, bent toward the fish. */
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

  private mouth(c: Catch, out: THREE.Vector3): THREE.Vector3 {
    c.fish.updateWorldMatrix(true, false);
    return c.fish.localToWorld(out.copy((c.fish.userData.mouth as THREE.Vector3 | undefined) ?? V((c.fish.userData.length as number) / 2, 0, 0)));
  }
  private halfHeight(c: Catch): number {
    return -this.girth.belly(0.4) * (c.length / c.model);
  }
  /** The fish's own drawing: how its tail sags, how wet it shines, and the mark the water knows it by. */
  private fx(c: Catch, sag: number, wet: number): void {
    (c.fish.userData.fx as THREE.Vector4 | undefined)?.set(sag, wet, 1, 0);
  }

  // ---- water thrown about ----------------------------------------------------------------------------------------
  private thrash(c: Catch, x: number, y: number, z: number, heading: number, wild: number): void {
    const t = this.t, L = c.length, w = this.water;
    w.dome(0, 0, 1, 0);
    w.shade(0, 0, 0, 0, 1, 0);
    if (t > this.nextRing) {
      this.nextRing = t + 0.3;
      w.addRing(x, z, 0.6 + 0.6 * wild + Math.min(0.6, L * 0.25));
    }
    if (t > this.nextSplash) {
      this.nextSplash = t + (0.16 + Math.random() * 0.22) / Math.max(0.3, wild);
      const tx = x - Math.cos(heading) * L * 0.42, tz = z + Math.sin(heading) * L * 0.42;
      w.addFoam(tx + (Math.random() - 0.5) * 0.2 * L, tz + (Math.random() - 0.5) * 0.2 * L, (0.12 + Math.min(0.4, L * 0.18)) * (0.6 + 0.8 * Math.random()) * (0.4 + wild));
      w.addRing(tx, tz, 0.5 + wild * 0.5);
      w.spray(tx, y, tz, Math.floor((24 + Math.min(60, L * 30)) * (0.3 + wild)), (0.5 + Math.min(1, L * 0.4)) * (0.45 + 0.6 * wild), 0.06 + 0.06 * L);
      if (Math.random() < 0.6) this.s.splash((0.3 + Math.random() * 0.5) * (0.4 + wild));
    }
  }
  private spill(c: Catch, u: number, r: number, kick: number): void {
    const w = this.water, L = c.length, t = this.t, len = c.fish.userData.length as number, s = this.s;
    w.dome(0, 0, 1, 0);
    const p = c.fish.position;
    // (only where the fish is really in the water: its tail end, or its belly)
    const tail = c.fish.localToWorld(V(-0.42 * len, this.girth.belly(0.85) - 0.03 * len, 0)), under = c.fish.localToWorld(V(0, this.girth.belly(0.5), 0));
    const wet = Math.min(tail.y, under.y) < s.waterHeight(p.x, p.z) + 0.05;
    // each heave tears more of it out of the water
    const heaves = this.giant ? [0.03, 0.36, 0.66] : [0.05];
    if (this.burst < heaves.length && u > heaves[this.burst]) {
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
const ROCKS_AT = [[-2.1, -0.5], [2.4, -1.9], [-0.4, -3.6], [-4.4, -3.0], [4.6, -5.4], [-2.6, -7.2]];

/** Which way a hand must point to lie across something its thumb runs along, with its palm facing `palm`. */
function wrap(side: Side, palm: THREE.Vector3, thumb: THREE.Vector3): THREE.Vector3 {
  return side === 'R' ? V().crossVectors(palm, thumb).normalize() : V().crossVectors(thumb, palm).normalize();
}
