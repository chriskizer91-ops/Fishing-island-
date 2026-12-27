/**
 * The game screen: puts the world, the angler, the fish and the on-screen
 * panels together and runs them every frame. The rules live in `game/`
 * (`session.ts` is the whole of a fishing session with no drawing in it);
 * this file only reads the player's hands and draws what the rules say.
 *
 * The view is from straight above (the owner's choice, 2026-12-09): the angler
 * is a sun hat with the rod reaching out from under it, and the fish are seen
 * from above through the water. The one time the view comes down is the
 * landing: when a fish is beaten, the camera drops to the angler's own eyes
 * and looks down at it thrashing at his feet, until it is lifted out.
 */
import * as THREE from 'three';
import { CAST, castLanding, judgeCast } from './game/cast';
import { disposeFish, fishLength, fishModel, isPicture, prepareFish, releaseFish, wiggle } from './view/models';
import { paintStep } from './fish/kit';
import { place } from './game/places';
import { CHUM, NO_INPUT, buyRod, flyTime, goTrip, newSave, newSession, stepSession, travel, type Input, type Landed, type Save, type Session } from './game/session';
import { trip, type TripId } from './game/trips';
import { createAngler, createFloat, createLine, createRowBoat, createSailboat, createYacht, type Boat } from './props';
import { createCatchRail, createCatchRock, createShoal } from './props/closeup';
import { createHand } from './props/hands';
import { createRod, type RodModel } from './props/rod';
import { Hud, type Tone } from './ui/hud';
import { CardView } from './view/card';
import { CatchWater } from './view/catchWater';
import { SwimmerViews, classId, hasModel, realLength, topLength } from './view/swimmers';
import { buildStructure, type StructureView } from './view/structure';
import { createWorld } from './world/world';
import { Sounds } from './audio/sounds';

const SAVE_KEY = 'fishing-island-save-v2';
function loadSave(): Save {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) return { ...newSave(), ...(JSON.parse(raw) as Save) };
  } catch {
    /* no saved game, or storage is off: start fresh */
  }
  return newSave();
}
function storeSave(save: Save): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    /* storage is off: the game still plays, it just will not remember */
  }
}

const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const world = createWorld(renderer);

// ---------------------------------------------------------------------------
// The top-down view
// ---------------------------------------------------------------------------
/** One metre of the rules is drawn this long: the whole cast (out to 58 m) fits the screen and the fish are big on it. */
let VIEW = 0.25;
/**
 * The further out you fish, the higher the view stands (the owner, 2026-12-09): close over the beach, high over the
 * yacht, so the boat is small on a wide sea and the bigger fish have room. The whole cast still fills the screen.
 */
const HEIGHT: Record<TripId, number> = { beach: 0.8, rowboat: 1, sailboat: 1.3, yacht: 1.6 };
let high = 1;
/** When a fish is hooked the view swings down from straight above to look out over the angler's shoulder at it (degrees). */
const FIGHT_TILT = 34;
let tilt = 0;
/** The hat and rod are drawn this much bigger than life from above (the fish have their own rule: `topLength`). */
const ANGLER_SIZE = 1.5;
/** Ground shown behind the angler, and the least water shown to each side of him (metres on screen). */
const BEHIND = 2.6;
const SIDE = 5.6;
const TOP_FOV = 30;
const camera = new THREE.PerspectiveCamera(TOP_FOV, 1, 1, 4000);
camera.up.set(0, 0, -1);
/** The landing's camera: the angler's own eyes. */
const closeCam = new THREE.PerspectiveCamera(60, 1, 0.05, 4000);
/** A place of the rules (x right, y out) on the water (x, z). */
const sx = (x: number): number => x * VIEW;
const sz = (y: number): number => -y * VIEW;

const save = loadSave();
// the demo is its four trips: until one is chosen, the beach is behind the choice
const chosen = !!save.trip;
if (save.trip) { save.place = trip(save.trip).place; save.rod = trip(save.trip).rod; }
else { save.trip = 'beach'; save.place = trip('beach').place; save.rod = trip('beach').rod; }
const session: Session = newSession(save, Math.random, hasModel);
if (!chosen) delete save.trip;

const angler = createAngler('hat');
angler.group.scale.setScalar(ANGLER_SIZE);
const line = createLine();
const float = createFloat();
const swimmers = new SwimmerViews();
world.scene.add(angler.group, line.object, float.group, swimmers.group);
let boat: Boat | null = null;

// where the float will land: a ring on the water, and a dotted line showing the aim
const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.46, 40), new THREE.MeshBasicMaterial({ color: 0xff8a3c, transparent: true, opacity: 0.95, depthTest: false, side: THREE.DoubleSide }));
ring.rotation.x = -Math.PI / 2;
ring.renderOrder = 10;
const aimGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]);
const aimLine = new THREE.Line(aimGeo, new THREE.LineDashedMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, dashSize: 0.35, gapSize: 0.5, depthTest: false }));
aimLine.renderOrder = 9;
// splashes: rings that spread and fade, and patches of white foam
interface Splash { mesh: THREE.Mesh; age: number; life: number; from: number; to: number; alpha: number }
const splashes: Splash[] = [];
const splashGeo = new THREE.RingGeometry(0.82, 1, 32);
const foamGeo = new THREE.CircleGeometry(1, 9);
world.scene.add(ring, aimLine);
function onSurface(geo: THREE.BufferGeometry, x: number, z: number, alpha: number, size: number): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: alpha, depthWrite: false, side: THREE.DoubleSide }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, world.waterHeight(x, z) + 0.03, z);
  mesh.scale.setScalar(size); // (its size from the first frame it is drawn)
  world.scene.add(mesh);
  return mesh;
}
function splash(x: number, z: number, size = 1): void {
  splashes.push({ mesh: onSurface(splashGeo, x, z, 0.8, 0.3 * size), age: 0, life: 1.1, from: 0.3 * size, to: 2.5 * size, alpha: 0.8 });
}
/** A patch of white water that melts away. */
function foam(x: number, z: number, size: number): void {
  // (a few small blobs, not one disc)
  for (let i = 0; i < 2; i++) {
    const a = Math.random() * 6.28, d = Math.random() * size * 0.7, r = size * (0.14 + Math.random() * 0.2);
    const mesh = onSurface(foamGeo, x + Math.cos(a) * d, z + Math.sin(a) * d, 0.5, 0.5 * r);
    mesh.rotation.z = Math.random() * 6.28;
    splashes.push({ mesh, age: 0, life: 0.4 + Math.random() * 0.35, from: 0.5 * r, to: 1.4 * r, alpha: 0.5 });
  }
}

// a green ring on the water over the fish a cast would bring (from above the fish themselves are plain to see)
const markGeo = new THREE.RingGeometry(0.9, 1, 36);
const markPool: THREE.Mesh[] = [];
function marks(s: Session): void {
  let chosen: unknown = null;
  const p = castPreview();
  if (p) {
    const l = castLanding(p.power, p.aim);
    const j = judgeCast(l.x, l.y, s.swimmers);
    if (j.what === 'interested') chosen = j.fish;
  }
  for (let i = 0; i < Math.max(markPool.length, s.swimmers.length); i++) {
    let m = markPool[i];
    if (!m) {
      m = new THREE.Mesh(markGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }));
      m.rotation.x = -Math.PI / 2;
      m.renderOrder = 8;
      world.scene.add(m);
      markPool.push(m);
    }
    const w = s.swimmers[i];
    m.visible = !!w && w === chosen && !landing;
    if (!m.visible || !w) continue;
    m.position.set(sx(w.x), world.waterHeight(sx(w.x), sz(w.y)) + 0.05, sz(w.y));
    m.scale.setScalar((0.75 + 0.5 * topLength(w.fish)) * (1 + 0.06 * Math.sin(time * 5)));
    const mat = m.material as THREE.MeshBasicMaterial;
    mat.opacity = 0.9;
    mat.color.setHex(0x7dff9a);
  }
}

const sounds = new Sounds();
const card = new CardView(document.getElementById('cardFish') as HTMLCanvasElement);
const hud = new Hud(
  {
    travel: (id) => {
      if (travel(session, id as Save['place'], Math.random)) arrive();
    },
    buyRod: () => {
      if (buyRod(save)) {
        angler.setRod(save.rod);
        storeSave(save);
        hud.facts(save);
      }
    },
    close: () => undefined,
    trip: (id) => {
      if (goTrip(session, id as TripId, Math.random)) arrive();
    },
    skipAhead: () => undefined,
    startOver: () => {
      const now = save.trip ?? 'beach';
      Object.assign(save, newSave());
      goTrip(session, now, Math.random);
      arrive();
    },
  },
  (species) => hasModel(species as Parameters<typeof hasModel>[0]),
);

// what the fish hold near at this spot: rocks, weed beds, reef, sunken wood, floating weed
const structures: { view: StructureView; x: number; z: number }[] = [];
/** How much bigger than the rules' reach a piece of structure is drawn (the fish over it are drawn large too). */
const STRUCTURE_SIZE = 1.7;
/** The deepest a piece of structure is set, where the real bottom is out of sight: it must still show from above. */
const STRUCTURE_DEEP = -3;

/** Set the scene for the place the player is in: the look of the water, and the boat under their feet. */
function arrive(): void {
  const cut = clearLanding(); // (moved on in the middle of a landing)
  if (cut && !isPicture(cut.landed.fish.species)) releaseFish(cut.landed.fish.species, classId(cut.landed.fish), 'hero');
  world.setPlace(save.place);
  sounds.setPlace(save.place === 'lake' ? 0.25 : place(save.place).water === 'river' ? 0.5 : 1);
  if (boat) world.scene.remove(boat.group);
  boat = null;
  const from = save.trip ?? 'beach';
  high = HEIGHT[from];
  VIEW = 0.25 * high;
  camHalf = 0;
  if (from !== 'beach') {
    boat = from === 'rowboat' ? createRowBoat() : from === 'yacht' ? createYacht() : createSailboat();
    boat.group.scale.setScalar(ANGLER_SIZE);
    world.scene.add(boat.group);
  }
  for (const st of structures) world.scene.remove(st.view.group);
  structures.length = 0;
  trip(from).structure.forEach((st, i) => {
    const view = buildStructure(st.kind, st.r * VIEW * STRUCTURE_SIZE, i + from.length * 10);
    const x = sx(st.x), z = sz(st.y);
    view.group.position.set(x, view.floats ? 0 : Math.max(world.bottomHeight(x, z) ?? STRUCTURE_DEEP, STRUCTURE_DEEP), z);
    world.scene.add(view.group);
    structures.push({ view, x, z });
  });
  angler.setRod(save.rod);
  swimmers.clear();
  hud.card(null);
  hud.lost(null);
  card.clear();
  hud.facts(save);
  storeSave(save);
}

// ---------------------------------------------------------------------------
// The player's hands: mouse or touch on the water, the slider, one button, the keyboard
// ---------------------------------------------------------------------------
const keys = { left: false, right: false };
let held = false, pressed = false, released = false;
let aimTo: number | null = null, reelTo: number | null = null;
const ray = new THREE.Raycaster();
const water = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hit = new THREE.Vector3();
function down(): void { if (!held) pressed = true; held = true; hud.action.classList.add('down'); }
function up(): void { if (held) released = true; held = false; hud.action.classList.remove('down'); }
/** Where on the water a pointer is, or null if it is not over the water in front of the angler. */
function onWater(e: PointerEvent): THREE.Vector3 | null {
  const r = canvas.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  return ray.ray.intersectPlane(water, hit);
}
function aimAt(e: PointerEvent): void {
  const at = onWater(e);
  if (!at || at.z > -1) return;
  aimTo = Math.max(-CAST.maxAim, Math.min(CAST.maxAim, Math.atan2(at.x, -at.z)));
}

/**
 * The cast with a pointer: press, pull back, let go (or flick forward). How far you pull is how far the rod is
 * drawn back and how far the cast will go; a ring on the water shows where it will land. Press out on the water
 * to cast along that line, or press on the hat and pull like a catapult: the cast goes the opposite way.
 */
interface Pull { x0: number; y0: number; aim: number; power: number; sling: boolean }
let pull: Pull | null = null;
let castNow: { power: number; aim: number } | null = null;
let nudge = 0; // seconds left to show "pull back, then let go"
/** Pixels of pull for a full-power cast. */
const pullFull = (): number => Math.max(110, Math.min(230, canvas.clientHeight * 0.24));
function pullStart(e: PointerEvent): void {
  const at = onWater(e);
  const sling = !at || Math.hypot(at.x, at.z) < 1.3 * ANGLER_SIZE || at.z > -1;
  if (!sling) aimAt(e);
  pull = { x0: e.clientX, y0: e.clientY, aim: sling ? session.aim : aimTo ?? session.aim, power: 0, sling };
}
function pullMove(e: PointerEvent): void {
  if (!pull) return;
  const dx = e.clientX - pull.x0, dy = e.clientY - pull.y0;
  const far = Math.hypot(dx, dy);
  // the first few dots of movement are a tap, not a pull
  pull.power = Math.max(0, Math.min(1, (far - 10) / (pullFull() - 10)));
  // the catapult: the cast goes the opposite way to the pull (pulling down the screen sends it straight out)
  if (pull.sling && far > 12) pull.aim = Math.max(-CAST.maxAim, Math.min(CAST.maxAim, Math.atan2(-dx, Math.max(1, dy))));
}
function pullEnd(): void {
  if (!pull) return;
  if (pull.power > 0) castNow = { power: pull.power, aim: pull.aim };
  else nudge = 2.5;
  pull = null;
}
/** The cast being lined up, by pull or by the hold-and-let-go button, or null. */
function castPreview(): { power: number; aim: number } | null {
  if (pull && session.phase === 'aim') return pull.power > 0 ? pull : null;
  if (session.phase === 'charge') return { power: session.power, aim: session.aim };
  return null;
}

function slideTo(e: PointerEvent, el: HTMLElement, pad: number): void {
  const r = el.getBoundingClientRect();
  reelTo = Math.max(0, Math.min(1, (e.clientX - r.left - pad) / (r.width - pad * 2)));
}
function capture(el: HTMLElement, e: PointerEvent): void {
  e.preventDefault();
  try { el.setPointerCapture(e.pointerId); } catch { /* fine without it */ }
}
const ENDS = ['pointerup', 'pointercancel', 'lostpointercapture'] as const;
let canvasDrag = false, sliderDrag = false;
canvas.addEventListener('pointerdown', (e) => {
  capture(canvas, e);
  if (landing) down();
  else if (session.phase === 'fight') { canvasDrag = true; slideTo(e, canvas, 40); }
  else if (session.phase === 'aim') pullStart(e);
  else down();
});
canvas.addEventListener('pointermove', (e) => {
  if (session.phase === 'fight') { if (canvasDrag) slideTo(e, canvas, 40); }
  else if (pull) pullMove(e);
  else if (e.pointerType === 'mouse' && session.phase === 'aim') aimAt(e);
});
for (const t of ENDS) canvas.addEventListener(t, () => { canvasDrag = false; pullEnd(); up(); });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
hud.slider.addEventListener('pointerdown', (e) => { capture(hud.slider, e); if (session.phase === 'fight') { sliderDrag = true; slideTo(e, hud.slider, 22); } });
hud.slider.addEventListener('pointermove', (e) => { if (sliderDrag) slideTo(e, hud.slider, 22); });
for (const t of ENDS) hud.slider.addEventListener(t, () => { sliderDrag = false; });
hud.action.addEventListener('pointerdown', (e) => { capture(hud.action, e); if (session.phase === 'fight' && !landing) reelTo = 0; else down(); });
for (const t of ENDS) hud.action.addEventListener(t, up);
hud.action.addEventListener('contextmenu', (e) => e.preventDefault());
for (const id of ['cardSheet', 'lostSheet']) {
  const el = document.getElementById(id) as HTMLElement;
  el.addEventListener('pointerdown', () => down());
  for (const t of ENDS) el.addEventListener(t, up);
}
addEventListener('keydown', (e) => {
  if (hud.busy) { if (e.code === 'Escape') hud.closePanel(); return; }
  if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (!e.repeat) { if (session.phase === 'fight' && !landing) reelTo = 0; else down(); } }
  else if (e.code === 'KeyC') chumNow = true;
  else if (e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); keys.left = true; aimTo = null; }
  else if (e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); keys.right = true; aimTo = null; }
  else if (e.code === 'ArrowUp' || e.code === 'KeyW') { e.preventDefault(); if (session.phase === 'fight') reelTo = 1; }
  else if (e.code === 'ArrowDown' || e.code === 'KeyS') { e.preventDefault(); if (session.phase === 'fight') reelTo = 0; }
});
addEventListener('keyup', (e) => {
  if (e.code === 'Space' || e.code === 'Enter') up();
  else if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = false;
  else if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = false;
});
// sound may only start from a tap, click or key press
for (const t of ['pointerdown', 'keydown'] as const) addEventListener(t, () => sounds.start(), { capture: true });
const soundBtn = document.getElementById('sound') as HTMLButtonElement;
soundBtn.addEventListener('click', () => {
  sounds.setEnabled(!sounds.enabled);
  soundBtn.textContent = sounds.enabled ? 'Sound on' : 'Sound off';
  soundBtn.setAttribute('aria-pressed', String(sounds.enabled));
  sounds.click();
});
addEventListener('blur', () => { up(); released = false; pull = null; keys.left = keys.right = false; });

// ---------------------------------------------------------------------------
// Chum: a handful thrown on the water along the aim line. It draws the fish near it in and up to the surface.
// ---------------------------------------------------------------------------
let chumNow = false;
const chumAt = new THREE.Vector3();
const CHUM_BITS = 46;
const chumPos = new Float32Array(CHUM_BITS * 3);
const chumOff = Array.from({ length: CHUM_BITS }, () => {
  const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 1.1;
  return { x: Math.cos(a) * r, z: Math.sin(a) * r, p: Math.random() * 6.28 };
});
const chumGeo = new THREE.BufferGeometry();
chumGeo.setAttribute('position', new THREE.BufferAttribute(chumPos, 3));
const chumBits = new THREE.Points(chumGeo, new THREE.PointsMaterial({ color: 0xffc9a0, size: 0.13, transparent: true, opacity: 0.95, depthWrite: false, depthTest: false }));
chumBits.frustumCulled = false;
chumBits.visible = false;
chumBits.renderOrder = 6;
world.scene.add(chumBits);
function chumFrame(left: number): void {
  chumBits.visible = left > 0 && !landing;
  if (!chumBits.visible) return;
  // the bits spread and drift, and thin out as the fish eat them
  const age = CHUM.lasts - left, spread = 0.35 + 0.65 * Math.min(1, age / 2.5);
  for (let i = 0; i < CHUM_BITS; i++) {
    const o = chumOff[i];
    const x = chumAt.x + o.x * spread + Math.sin(time * 0.6 + o.p) * 0.08, z = chumAt.z + o.z * spread + Math.cos(time * 0.5 + o.p) * 0.08;
    const gone = i / CHUM_BITS > left / CHUM.lasts + 0.1;
    chumPos[i * 3] = x;
    chumPos[i * 3 + 1] = gone ? -999 : world.waterHeight(x, z) + 0.05;
    chumPos[i * 3 + 2] = z;
  }
  (chumGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  (chumBits.material as THREE.PointsMaterial).opacity = 0.9 * Math.min(1, left / 4);
}
hud.chumButton.addEventListener('click', () => { chumNow = true; });

// ---------------------------------------------------------------------------
// The landing: the one time the view comes down from above. The beaten fish
// thrashes at the angler's feet, seen through his own eyes, and is lifted out.
// ---------------------------------------------------------------------------
interface Landing {
  t: number;
  landed: Landed;
  obj: THREE.Group;
  length: number;
  model: number;
  /** Where it is brought alongside, and where it is first seen thrashing. */
  at: THREE.Vector3;
  far: THREE.Vector3;
  nextSplash: number;
  nextRipple: number;
  /** Where it broke the surface as it was lifted (null until then). */
  out: THREE.Vector3 | null;
  /** 1 = a giant: he drops the rod and heaves it out with both hands, in stages. 0 = any other fish. */
  heavy: number;
  /** Seconds of lifting it out, and of holding it up. */
  lift: number;
  hold: number;
  /** When it first broke the surface, and how many heaves have thrown water. */
  outT: number;
  heaves: number;
  /** Its tail kicks while it is held (landing times). */
  kicks: number[];
}
let landing: Landing | null = null;
/** How wide the angler's eyes see (degrees), before a giant widens it. */
let closeFov = 60;
let eyeZ = 0.5;
/** Seconds of thrashing as it is drawn in (a hand reaches down for it over the last of them), of lifting it out, and of holding it up. */
const THRASH = 3.4;
const REACH = 0.7;
const LIFT = 1.0;
const HOLD = 1.3;
/** A fish of this many pounds is a giant: a struggle to get out of the water. Its lift and hold take longer. */
const GIANT = 110;
const GIANT_LIFT = 3.2;
const GIANT_HOLD = 2.1;
/** A giant's lift: [how far through it, how far out the fish is]. Two heaves that slip back, then the big one. */
const HEAVES = [[0, 0], [0.17, 0.34], [0.29, 0.13], [0.47, 0.62], [0.6, 0.36], [0.84, 1.07], [0.92, 0.97], [1, 1]];
/** When in the lift each heave throws water. */
const HEAVE_AT = [0.08, 0.38, 0.68];
const handRods = new Map<string, RodModel>();
let handRod: RodModel | null = null;
// his hands, the side of the boat, and what lies under the clear water
const HAND_SIZE = 1.2;
const rightHand = createHand(1, 0.028, HAND_SIZE), leftHand = createHand(-1, 0.022, HAND_SIZE);
const catchRail = createCatchRail();
catchRail.rotation.y = 0.22;
const shoal = createShoal();
const catchRocks = [31, 47, 59, 83, 97, 113].map((seed, i) => createCatchRock(seed, 0.75 + (i % 3) * 0.25));
const ROCKS_AT = [[-2.1, -0.5], [2.4, -1.9], [-0.4, -3.6], [-4.4, -3.0], [4.6, -5.4], [-2.6, -7.2]];
const dressing = [rightHand.group, leftHand.group, catchRail, shoal, ...catchRocks];
for (const o of dressing) {
  o.visible = false;
  world.scene.add(o);
}
/** On a boat the catch is seen from just above its side, whichever boat it is: where his feet would be for that. */
const catchFeet = (feet: number): number => (boat ? world.waterHeight(0, 0) + 0.08 : feet);
// the water close up: rings, foam, spray, the shade of the fish
const catchWater = new CatchWater(world.scene, renderer, (x, z) => world.waterHeight(x, z));
const waterMat = (world.scene.getObjectByName('water') as THREE.Mesh).material as THREE.ShaderMaterial;
const sunLight = world.scene.getObjectByName('sun') as THREE.DirectionalLight;

// The close-up skin of the fish on the line is painted a few milliseconds each frame of the fight, so the landing
// shows it from the start. It is let go when another kind is hooked (once landed, the catch card lets it go).
let heroFor: { species: string; cls: string } | null = null;
function heroFrame(s: Session): void {
  // (from the moment it takes an interest; kept if it gets away, in case the next is the same kind)
  const f = (s.phase === 'wait' || s.phase === 'bite' || s.phase === 'fight') && s.target ? s.target.fish : null;
  const want = f && !isPicture(f.species) ? { species: f.species, cls: classId(f) } : null;
  if (heroFor && want && (want.species !== heroFor.species || want.cls !== heroFor.cls)) {
    releaseFish(heroFor.species, heroFor.cls, 'hero');
    heroFor = null;
  }
  if (want) {
    heroFor = want;
    paintStep(want.species, want.cls, 'hero', 3);
  }
}

function startLanding(landed: Landed, feet: number): void {
  const fish = landed.fish;
  const cls = classId(fish);
  // (the close-up skin is the landing's now, and then the card's)
  const ready = heroFor?.species === fish.species && heroFor.cls === cls && paintStep(fish.species, cls, 'hero', 0);
  heroFor = null;
  const obj = fishModel(fish.species, cls, ready || isPicture(fish.species) ? 'hero' : 'swim');
  // (a fish of a few ounces is drawn at least half a metre long here, or it would be a speck in the water)
  const length = Math.max(0.5, realLength(fish));
  const base = catchFeet(feet);
  eyeZ = boat ? -0.1 : 0.5;
  closeCam.position.set(0, base + 1.62, eyeZ);
  // where it is brought to: the first water he can see past the side of the boat, or past the sand
  let out: number;
  if (boat) out = -eyeZ + 1.09 + Math.min(0.55, length * 0.22);
  else {
    out = 1.2;
    while (out < 9 && world.groundHeight(0.2, -out) !== null) out += 0.25;
    out += 0.35 + Math.min(1.6, length * 0.55);
  }
  const heavy = fish.oz >= GIANT * 16 ? 1 : 0;
  const lift = heavy ? GIANT_LIFT : LIFT;
  const held = THRASH + lift;
  landing = {
    t: 0, landed, obj, length, model: fishLength(fish.species, cls),
    at: new THREE.Vector3(0.15, 0, -out), far: new THREE.Vector3(1.0, 0, -(out + 2.1 + length * 0.7)),
    nextSplash: 0, nextRipple: 0, out: null, heavy, lift, hold: heavy ? GIANT_HOLD : HOLD, outT: 0, heaves: 0,
    // (a giant kicks its way back down out of the first two heaves, and goes on fighting while it is held)
    kicks: heavy ? [THRASH + lift * 0.23, THRASH + lift * 0.54, held + 0.2, held + 0.85, held + 1.4] : [held + 0.12 + Math.random() * 0.1, held + 0.7 + Math.random() * 0.2],
  };
  dressFish(obj);
  world.scene.add(obj);
  if (!ready && !isPicture(fish.species)) {
    // not painted in time (a very short fight): the close-up model as soon as its skin is
    const mine = landing;
    void prepareFish(fish.species, cls, 'hero', 6).then(() => {
      if (landing !== mine) return;
      const hero = fishModel(fish.species, cls, 'hero');
      world.scene.remove(mine.obj);
      disposeFish(mine.obj);
      mine.obj = hero;
      dressFish(hero);
      world.scene.add(hero);
    });
  }
  handRod = handRods.get(save.rod) ?? createRod(save.rod);
  handRods.set(save.rod, handRod);
  world.scene.add(handRod.group);
  // the scene for it: his hands; on a boat its wooden side and a pale shoal under the water; dark rocks on the bottom
  for (const o of dressing) o.visible = true;
  for (const st of structures) st.view.group.visible = false; // (the plain shapes of the view from above)
  catchRail.visible = shoal.visible = !!boat;
  if (boat) {
    boat.group.visible = false;
    shoal.position.set(0, 0, -out - 1.5);
  }
  catchRocks.forEach((r, i) => {
    const x = ROCKS_AT[i][0], z = -out + ROCKS_AT[i][1];
    r.scale.setScalar(boat ? 1 : 0.5);
    r.position.set(x, boat ? -1.72 : (world.bottomHeight(x, z) ?? -1.5), z);
  });
  catchWater.begin(closeCam.position);
}
/** The landing's fish: wet, marked for the water, and with the sky to shine in it. */
function dressFish(obj: THREE.Group): void {
  obj.rotation.order = 'YXZ';
  (obj.userData.fx as THREE.Vector4 | undefined)?.set(0, 0, 1, 0);
  const sky = obj.userData.sky as THREE.IUniform | undefined;
  if (sky) sky.value = waterMat.uniforms.tSky.value;
}
/**
 * Build the drawing programs of the close-up (his hands, the boat side, the bottom, the spray) soon after the game
 * opens, in the background, so the first landing does not stop to do it. Everything is drawn in two ways: on the
 * screen, and in the hidden picture of what is under the water.
 */
function warmLanding(): void {
  if (landing) return;
  const was = dressing.map((o) => o.visible);
  for (const o of dressing) o.visible = true;
  catchWater.begin(closeCam.position);
  const hidden = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  void renderer.compileAsync(world.scene, closeCam);
  renderer.setRenderTarget(hidden);
  void renderer.compileAsync(world.scene, closeCam);
  renderer.setRenderTarget(null);
  hidden.dispose();
  catchWater.end();
  dressing.forEach((o, i) => { o.visible = was[i]; });
}

/** Clear the close-up away and put the view from above back as it was. */
function clearLanding(): Landing | null {
  if (!landing) return null;
  const done = landing;
  landing = null;
  closeCam.fov = closeFov;
  closeCam.updateProjectionMatrix();
  world.scene.remove(done.obj);
  disposeFish(done.obj);
  if (handRod) world.scene.remove(handRod.group);
  for (const o of dressing) o.visible = false;
  for (const st of structures) st.view.group.visible = true;
  if (boat) boat.group.visible = true;
  catchWater.end();
  return done;
}
function endLanding(): void {
  const done = clearLanding();
  if (!done) return;
  sounds.chime(done.landed.card.newSpecies || done.landed.card.newClass);
  hud.card(done.landed);
  void card.show(done.landed.fish);
}
const smooth = (a: number, b: number, x: number): number => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
/** Half the height of a fish's body in its own units (once its shape is there; a guess till then). */
function bodyHalf(obj: THREE.Group): number {
  const d = obj.userData;
  if (d.half) return d.half as number;
  const mesh = obj.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh | undefined;
  const geo = mesh?.geometry;
  if (geo && geo.getAttribute('position')) {
    if (!geo.boundingBox) geo.computeBoundingBox();
    const b = geo.boundingBox!;
    if (b.max.y > b.min.y) return (d.half = Math.min((b.max.y - b.min.y) * 0.5, (d.length as number) * 0.2));
  }
  return (d.length as number) * 0.1;
}
/** How far a fish's lowest fin reaches below its middle, in its own units. */
function lowest(obj: THREE.Group): number {
  const geo = (obj.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh | undefined)?.geometry;
  if (!geo?.getAttribute('position')) return (obj.userData.length as number) * 0.18;
  if (!geo.boundingBox) geo.computeBoundingBox();
  return -geo.boundingBox!.min.y;
}
/** How far up it has come, 0 to 1, as it is lifted: slow while the hand takes its weight, then out, a little too far, and settling. */
function liftCurve(k: number): number {
  if (k <= 0) return 0;
  const a = Math.min(1, k / 0.8);
  const base = a * a * a * (a * (a * 6 - 15) + 10);
  const over = k > 0.55 ? 0.07 * Math.exp(-3.2 * (k - 0.55)) * Math.sin((k - 0.55) * 7) : 0;
  return base + over;
}
/** How far out a giant is, `k` of the way through its lift. */
function heaveCurve(k: number): number {
  if (k <= 0) return 0;
  for (let i = 1; i < HEAVES.length; i++) {
    const [k0, h0] = HEAVES[i - 1], [k1, h1] = HEAVES[i];
    if (k < k1) return h0 + (h1 - h0) * smooth(k0, k1, k);
  }
  return 1;
}
const fishTurn = new THREE.Euler(), fishHeld = new THREE.Quaternion();
const lookAt = new THREE.Vector3(), rodX = new THREE.Vector3(), rodY = new THREE.Vector3(), rodZ = new THREE.Vector3(), rodBasis = new THREE.Matrix4();
const handAt = new THREE.Vector3(), handAxis = new THREE.Vector3(), elbow = new THREE.Vector3(), mouthAt = new THREE.Vector3(), fishSide = new THREE.Vector3();
const heldAt = new THREE.Vector3(), heldNose = new THREE.Vector3(), OUTWARD = new THREE.Vector3(0, 0, -1);
const rightAt = new THREE.Vector3(), rightAxis = new THREE.Vector3(), elbow2 = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
/** Where a hand goes under a fish, `along` of the way from its nose to its tail: the near side of its belly there. */
function underAt(l: Landing, along: number, out: THREE.Vector3): THREE.Vector3 {
  const len = l.obj.userData.length as number;
  const x = (0.5 - along) * len;
  const geo = (l.obj.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh | undefined)?.geometry;
  const seen = (l.obj.userData.under ??= {}) as Record<string, number>;
  if (seen[along] === undefined && geo?.getAttribute('position')) {
    // (the lowest skin near there, leaving out thin fins that hang below: those are no wider than a hand's edge)
    const p = geo.getAttribute('position');
    let low = 0;
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i) - x) < 0.025 * len && Math.abs(p.getZ(i)) > 0.018 * len && Math.abs(p.getZ(i)) < 0.05 * len) low = Math.min(low, p.getY(i));
    seen[along] = Math.max(low, -0.2 * len);
  }
  const fx = l.obj.userData.fx as THREE.Vector4 | undefined;
  out.set(x, (seen[along] ?? -0.08 * len) - (fx ? fx.x * len * along * along : 0) - 0.004 * len, -0.035 * len);
  return l.obj.localToWorld(out);
}
const sunDir = new THREE.Vector3(), drip = new THREE.Vector3(), jolt = new THREE.Vector3();
function landingFrame(l: Landing, dt: number, feet: number): void {
  l.t += dt;
  const t = l.t, L = l.length;
  const base = catchFeet(feet);
  const k = (t - THRASH) / l.lift;
  const giant = l.heavy;
  const up = giant ? smooth(0, 0.45, k) : smooth(0, 1, k);
  const rise = giant ? heaveCurve(k) : liftCurve(k);
  // his arms shaking under a giant's weight, worst as he heaves and slowly giving as he holds it
  const strainT = giant * smooth(0, 0.1, k);
  const shakeX = strainT * (Math.sin(t * 37) + 0.6 * Math.sin(t * 53 + 2)) * 0.007, shakeY = strainT * (Math.sin(t * 43 + 1) + 0.6 * Math.sin(t * 61)) * 0.008;
  const calm = 1 - up;
  const come = smooth(0.8, 2.7, t); // drawn in to the side
  const turn = smooth(2.4, 3.3, t); // swung round to lie along it, head to the left
  const reach = smooth(THRASH - REACH, THRASH, t); // his left hand leaves the reel and goes down for it
  const wild = (1 - 0.75 * turn) * calm; // how hard it thrashes
  const isFlat = !!l.obj.userData.flat;
  // its tail kicks while held: a jolt through the hand, the rod and his eyes
  let kick = 0;
  for (const at of l.kicks) kick += Math.exp(-((t - at) * (t - at)) / 0.018);
  kick = Math.min(1, kick) * up;
  jolt.set(Math.sin(t * 47), Math.sin(t * 39 + 1), 0).multiplyScalar(kick * 0.006 * (0.6 + 0.4 * Math.min(2, L)) * (1 + 1.6 * giant));
  jolt.x += shakeX;
  jolt.y += shakeY;
  // in the water: thrashing far out, then swimming in against the line with its head swinging, then turned alongside
  const weave = (Math.sin(t * 3.3) * 0.5 * (1 - come) + Math.sin(t * 5.1 + 1) * 0.1 * (1 - turn)) * (0.5 + 0.3 * L);
  const wx = l.far.x + (l.at.x - l.far.x) * come + weave;
  // (a long fish pointing at the boat is kept off its side until it has turned)
  const wz = l.far.z + (l.at.z - l.far.z) * come + Math.cos(t * 2.7) * 0.25 * (1 - come) - Math.max(0, L * 0.5 - 0.35) * come * (1 - turn);
  const wy = world.waterHeight(wx, wz);
  const heading = 0.5 - (Math.PI / 2 + 0.5) * smooth(0.4, 1.3, t) - (Math.PI / 2) * turn + Math.sin(t * 6.2) * 0.55 * wild;
  const roll = (Math.sin(t * 2.6 + 1) * 1.0 * wild + 0.5 * turn * calm) * (isFlat ? 0.15 : 1);
  const eye = closeCam.position;
  if (giant) {
    // (the view widens to take in the whole of a giant)
    closeCam.fov = closeFov + 18 * up;
    closeCam.updateProjectionMatrix();
  }
  // his eyes: jolted while it thrashes, breathing while he holds it
  // he leans out over the side to take it by the jaw (so his arm can reach it), and half straightens as he lifts it
  const lean = smooth(THRASH - REACH - 0.4, THRASH - 0.05, t) * (giant ? 1 - 0.95 * Math.min(1, rise) : 1 - 0.6 * smooth(0.1, 0.9, k));
  eye.set(
    Math.sin(t * 9) * 0.012 * calm + Math.sin(t * 0.9) * 0.004 + jolt.x * 0.5 - 0.05 * lean,
    base + 1.62 - 0.5 * lean + Math.sin(t * 7.3) * 0.008 * calm + Math.sin(t * 1.7) * 0.006 * up + jolt.y * 0.4,
    eyeZ - 0.3 * lean,
  );
  // lifted out: held up over the water in front of him, side on, head to the left, back uppermost
  // (further off on a tall phone screen, so the hand and the whole fish are in view)
  const wide = Math.tan((closeCam.fov * Math.PI) / 360) * closeCam.aspect;
  const span = Math.max(0.85, L * Math.max(1.15, 0.64 / wide));
  const hy = Math.max(eye.y - 0.3 - span * 0.62, wy + 0.3 + 0.14 * L);
  const hz = eye.z - Math.max(span * 0.78, Math.sqrt(Math.max(0, span * span - (eye.y - hy) * (eye.y - hy))));
  const hx = (wide < 0.6 ? 0.03 : -0.04) * span;
  // a giant is held across him, one arm under its throat and one under its belly, all of it clear of the water;
  // while he is still heaving, its head comes first and its tail hangs in the water
  heldAt.set(hx, hy, hz);
  heldNose.set(-1, 0.12, 0);
  if (giant) {
    const tall = wide < 0.6;
    heldNose.set(tall ? -0.66 : -0.985, 0.05 + 0.4 * (1 - Math.min(1, rise)), tall ? 0.72 : 0.08).normalize();
    // (how far its lowest fin reaches below its middle, and how far the tail sags and tilts below that)
    const under = lowest(l.obj) * (L / l.model) + 0.07 * L;
    const give = 0.07 * smooth(1, 1 + l.hold / l.lift, k);
    // side on and just far enough off to see all of it; on a tall screen it points toward him, its head at his hands
    const off = tall ? 0.95 + 0.42 * L : Math.max(1.25, (L * 1.24) / (2 * wide) + 0.06 * L);
    heldAt.set(tall ? 0.2 * L : 0.05 * L, wy + under + 0.12 - give, eye.z - off);
  }
  // under the surface, the back just breaking it now and then as it rolls and thrashes (deeper while it is far out)
  const h = bodyHalf(l.obj) * (L / l.model);
  const sink = h * (0.95 + 0.45 * (1 - come)) * calm;
  l.obj.position.set(wx + (heldAt.x - wx) * up, wy - sink + Math.sin(t * 7) * 0.45 * h * wild + (heldAt.y - wy + sink) * rise, wz + (heldAt.z - wz) * up);
  l.obj.position.add(jolt);
  l.obj.quaternion.setFromEuler(fishTurn.set(roll, heading, 0, 'YXZ'));
  sunDir.copy(sunLight.position).sub(sunLight.target.position).normalize();
  if (up > 0) {
    // its flank turned to him, and a little up toward the sun so it is lit; hanging a little by the jaw
    // (its +z side is the one turned away, or it would hang belly up)
    rodZ.set(0, eye.y - heldAt.y, eye.z - heldAt.z).normalize().multiplyScalar(1 - 0.55 * giant).addScaledVector(sunDir, 0.25 * (1 - giant)).addScaledVector(OUTWARD, -giant).normalize().negate();
    rodX.copy(heldNose).normalize();
    rodY.crossVectors(rodZ, rodX).normalize();
    rodZ.crossVectors(rodX, rodY).normalize();
    rodBasis.makeBasis(rodX, rodY, rodZ);
    l.obj.quaternion.slerp(fishHeld.setFromRotationMatrix(rodBasis), up);
  }
  l.obj.scale.setScalar(L / l.model);
  // held by the jaw its tail sags under its own weight, and flips up as it kicks
  const fx = l.obj.userData.fx as THREE.Vector4 | undefined;
  if (fx) {
    fx.x = (0.13 + 0.05 * Math.min(1, L / 2) - 0.17 * kick) * up * (1 - 0.6 * giant) * (isFlat ? 0.3 : 1);
    // (wet once it is out: under the water the surface does the shining)
    fx.y = smooth(0.15, 0.45, k);
  }
  // (a giant goes on fighting all the way up)
  const fightOn = giant * smooth(0, 0.08, k) * (1 - 0.75 * smooth(0.8, 1.1, k));
  wiggle(l.obj, time, (0.5 + 0.7 * wild) * (1 - 0.75 * up) + kick * 1.1 + 0.55 * fightOn);
  // water thrown about: rings spreading from it all the while, white water and spray off the tail
  if (up <= 0 && t > l.nextRipple) {
    l.nextRipple = t + 0.3;
    catchWater.addRing(wx, wz, 0.6 + 0.6 * wild + Math.min(0.6, L * 0.25));
  }
  if (up <= 0 && t > l.nextSplash) {
    l.nextSplash = t + (0.16 + Math.random() * 0.22) / Math.max(0.25, wild);
    const tx = wx - Math.cos(heading) * L * 0.42, tz = wz + Math.sin(heading) * L * 0.42;
    catchWater.addFoam(tx + (Math.random() - 0.5) * 0.2 * L, tz + (Math.random() - 0.5) * 0.2 * L, (0.12 + Math.min(0.4, L * 0.18)) * (0.6 + 0.8 * Math.random()) * (0.4 + wild));
    if (wild > 0.3) catchWater.addRing(tx, tz, 0.5 + wild * 0.5);
    catchWater.spray(tx, wy, tz, Math.floor((24 + Math.min(60, L * 30)) * (0.3 + wild)), (0.5 + Math.min(1.0, L * 0.4)) * (0.45 + 0.6 * wild), 0.06 + 0.06 * L);
    if (Math.random() < 0.3 + 0.4 * wild) sounds.splash((0.3 + Math.random() * 0.5) * (0.4 + wild));
  }
  // a giant's tail is still in the water while he heaves: it beats it white
  if (giant && k > 0 && rise < 0.85 && t > l.nextRipple) {
    l.nextRipple = t + 0.16;
    drip.set(-0.42 * (l.obj.userData.length as number), 0, 0);
    l.obj.localToWorld(drip);
    catchWater.addRing(drip.x, drip.z, 0.8 + 0.5 * kick);
    catchWater.addFoam(drip.x + (Math.random() - 0.5) * 0.5, drip.z + (Math.random() - 0.5) * 0.4, 0.3 + 0.3 * Math.random());
    catchWater.spray(drip.x, wy, drip.z, 34, 0.9 + 0.5 * kick, 0.3);
    if (Math.random() < 0.5) sounds.splash(0.5 + 0.5 * Math.random());
  }
  // each heave tears more of it out
  if (giant && l.heaves < HEAVE_AT.length && k > HEAVE_AT[l.heaves]) {
    l.heaves++;
    const p = l.obj.position;
    if (l.heaves > 1) catchWater.crown(p.x, wy, p.z, L * 0.7, heldNose.x, heldNose.z, 1.1 + 0.3 * l.heaves);
    sounds.splash(0.8 + 0.2 * l.heaves);
  }
  // coming out: the surface swells round it as the hand takes the weight, then it tears out with a crown of water
  if (k > 0 && k < 0.6) {
    const swell = Math.sin(Math.min(1, k / 0.3) * Math.PI * 0.5) * (1 - smooth(0.25, 0.45, k)) - 0.6 * Math.sin(Math.PI * Math.max(0, Math.min(1, (k - 0.25) / 0.35)));
    catchWater.dome(wx, wz, 0.18 + 0.32 * L, (0.02 + 0.015 * L) * swell);
  } else catchWater.dome(0, 0, 1, 0);
  if (k > (giant ? HEAVE_AT[0] : 0.22) && !l.out) {
    l.out = new THREE.Vector3(wx, wy, wz);
    l.outT = t;
    l.nextSplash = t; // (the water starts pouring off it at once)
    catchWater.crown(wx, wy, wz, L, Math.cos(heading), -Math.sin(heading), 1.2 + 0.4 * Math.min(2, L));
    sounds.splash(1.2);
  }
  if (l.out && t > l.nextSplash) {
    // water running off it: a sheet pouring off the belly and tail at first, then streams and drips from the tail
    l.nextSplash = t + 0.025;
    const drain = Math.exp(-(t - (giant ? Math.max(l.outT, THRASH + l.lift * 0.75) : l.outT)) * 1.6);
    const lv = l.obj.userData.length as number;
    const n = 1 + Math.round(7 * drain + Math.random());
    for (let i = 0; i < n; i++) {
      const tail = i === 0 || Math.random() < 0.3;
      const along = tail ? -0.46 - Math.random() * 0.05 : (Math.random() - 0.55) * 0.85;
      drip.set(along * lv, tail ? (Math.random() - 0.5) * 0.08 * lv : -0.1 * lv, (Math.random() - 0.5) * 0.03 * lv);
      l.obj.localToWorld(drip);
      catchWater.drop(drip.x, drip.y, drip.z, (Math.random() - 0.5) * 0.12, -0.05 - Math.random() * 0.3, (Math.random() - 0.5) * 0.12, 0.0012 + Math.random() * 0.0035 * (0.3 + drain), 0.55 + Math.random() * 0.45, Math.random() < 0.4);
    }
  }
  // its shade on the water under it
  if (up > 0) {
    const p = l.obj.position;
    const w0 = world.waterHeight(p.x, p.z);
    const back = (p.y - w0) / Math.max(0.2, sunDir.y);
    catchWater.shade(p.x - sunDir.x * back, p.z - sunDir.z * back, L * 0.5, 0.4 * up, 1, 0);
  } else catchWater.shade(0, 0, 0, 0, 1, 0);
  catchWater.setExposure(1 + 0.06 * up);
  catchWater.update(dt);
  // his eyes follow the fish
  lookAt.lerp(l.obj.position, t < 0.1 ? 1 : Math.min(1, 6 * dt));
  closeCam.lookAt(lookAt);
  // hauling on a giant he is pulled about: his head rocks with each heave and kick
  if (giant) closeCam.rotateZ(strainT * (0.035 * Math.sin(t * 2.3) + 0.03 * kick * Math.sin(t * 19)));
  if (boat) catchRail.position.set(0.4, base + 0.54, eyeZ - 0.5);
  // where its mouth is, and which way is across it
  l.obj.updateWorldMatrix(true, false);
  const m = l.obj.userData.mouth as THREE.Vector3 | undefined;
  mouthAt.copy(m ?? mouthAt.set(0, 0, 0));
  l.obj.localToWorld(mouthAt);
  fishSide.set(0, 0, 1).applyQuaternion(l.obj.quaternion);
  // the rod in his right hand, bent toward the fish (swung off to the right as the other hand goes down), and the line to its mouth
  if (handRod) {
    const strain = (0.75 + 0.2 * Math.sin(t * 11)) * calm * (1 - 0.4 * reach) + 0.3 * up + 0.25 * kick;
    rodX.set(-0.1 + 0.7 * reach, 0.42 + 0.35 * reach, -1 + 0.35 * reach).normalize();
    rodY.copy(l.obj.position).sub(eye).normalize().negate();
    rodY.addScaledVector(rodX, -rodY.dot(rodX)).normalize();
    rodZ.crossVectors(rodX, rodY).normalize();
    // (rolled a little, so the reel under it hangs to the left where he can see it)
    const rollRod = 0.6 * (rodZ.x < 0 ? -1 : 1);
    rodY.multiplyScalar(Math.cos(rollRod)).addScaledVector(rodZ, Math.sin(rollRod)).normalize();
    rodZ.crossVectors(rodX, rodY).normalize();
    rodBasis.makeBasis(rodX, rodY, rodZ);
    handRod.group.quaternion.setFromRotationMatrix(rodBasis);
    handAt.set(eye.x + 0.3 + 0.12 * reach, eye.y - 0.44 + 0.04 * reach, eye.z - 0.34 + 0.08 * reach).addScaledVector(jolt, 0.5);
    // (a giant needs both hands: the rod is let down out of the way against the side of the boat)
    const both = giant * smooth(THRASH - 0.15, THRASH + 0.3, t);
    handRod.group.position.copy(handAt).addScaledVector(rodX, -handRod.gripX);
    if (both > 0) handRod.group.position.add(tmp.set(0.9, -1.1, 0.5).multiplyScalar(both));
    handRod.setBend(strain);
    handRod.group.updateWorldMatrix(true, false);
    handRod.tipLocal(tip).applyMatrix4(handRod.group.matrixWorld);
    line.setVisible(both < 0.6); // (with the rod down the line falls slack)
    line.set(tip, mouthAt, strain);
    rightAt.copy(handAt);
    rightAxis.copy(rodX);
    // the left hand: winding the reel, then down to the fish, then holding it up by the lower jaw
    if (handRod.reelHandle) {
      handAt.copy(handRod.reelHandle).applyMatrix4(handRod.group.matrixWorld);
      handAt.addScaledVector(rodX, Math.cos(t * 9) * 0.03).addScaledVector(rodY, Math.sin(t * 9) * 0.03);
    } else handAt.copy(handRod.group.position).addScaledVector(rodX, handRod.buttX);
    handAxis.copy(rodZ);
    if (reach > 0) {
      // (under its chin: the fingers close round the lower jaw)
      tmp.set(0, -1, 0).applyQuaternion(l.obj.quaternion);
      handAt.lerp(tmp.multiplyScalar(0.02 + 0.012 * L).add(mouthAt), reach);
      handAxis.lerp(fishSide, reach).normalize();
    }
    // a hand reaching far out for a big fish is drawn as large as one at arm's length would look
    const big = 1 + (Math.max(1, Math.min(2.6 - 1.1 * giant, handAt.distanceTo(eye) / 0.7)) - 1) * reach;
    // (reaching out, the arm comes in from the bottom left corner of his view, not across the fish)
    elbow.set(eye.x - 0.5, eye.y - 0.7, eye.z + 0.25);
    if (reach > 0) {
      tmp.set(giant ? -0.62 : -0.5, giant ? -0.46 : -0.3, giant ? -0.3 : -0.42).applyQuaternion(closeCam.quaternion).add(eye);
      elbow.lerp(tmp, reach);
    }
    // the right hand: on the rod; for a giant it goes under the belly, and the left slides from the jaw to under the throat
    elbow2.set(eye.x + 0.58, eye.y - 0.78, eye.z + 0.25);
    if (both > 0) {
      const across = tmp2.set(1, 0, 0).applyQuaternion(l.obj.quaternion);
      underAt(l, 0.44, tmp);
      rightAt.lerp(tmp, both);
      rightAxis.lerp(across, both).normalize();
      elbow2.lerp(tmp.set(0.5, -0.5, -0.35).applyQuaternion(closeCam.quaternion).add(eye), both);
      const grown = 1 + (Math.max(1, Math.min(1.5, rightAt.distanceTo(eye) / 0.7)) - 1) * both;
      rightHand.hold(rightAt, rightAxis, elbow2, 0.9 * Math.max(0.6 * both, Math.sin(Math.PI * both)), grown, 'rod');
      const slide = smooth(0, 0.12, k);
      underAt(l, 0.2, tmp);
      handAt.lerp(tmp, slide);
      handAxis.lerp(across, slide).normalize();
      leftHand.hold(handAt, handAxis, elbow, slide > 0.5 ? 0.54 : Math.sin(Math.PI * reach) * 0.9, Math.min(big, 1.5), slide > 0.5 ? 'rod' : reach < 0.5 ? 'reel' : 'jaw');
    } else {
      rightHand.hold(rightAt, rightAxis, elbow2);
      leftHand.hold(handAt, handAxis, elbow, Math.sin(Math.PI * reach) * 0.9, big, reach < 0.5 ? 'reel' : 'jaw', up > 0 ? drip.set(0, 1, 0).applyQuaternion(l.obj.quaternion) : undefined);
    }
  }
  if (t >= THRASH + l.lift + l.hold) endLanding();
}

// ---------------------------------------------------------------------------
// Every frame
// ---------------------------------------------------------------------------
function fit(): void {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  const pr = Math.min(2, window.devicePixelRatio || 1);
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  world.resize(w, h, pr);
  camera.aspect = closeCam.aspect = w / h;
  // a tall phone screen looks down wider, so the fish to either side still fit
  closeCam.fov = closeFov = w / h < 0.8 ? 74 : 60;
  camera.updateProjectionMatrix();
  closeCam.updateProjectionMatrix();
}
new ResizeObserver(fit).observe(canvas);

const tip = new THREE.Vector3(), end = new THREE.Vector3(), tmp = new THREE.Vector3(), castFrom = new THREE.Vector3();
let time = 0;
let camHalf = 0, camX = 0;
// the float's shadow on the water while it flies: how high it is shows in how far the shadow stands off
const shade = new THREE.Mesh(new THREE.CircleGeometry(0.22, 20), new THREE.MeshBasicMaterial({ color: 0x06202a, transparent: true, opacity: 0.4, depthWrite: false }));
shade.rotation.x = -Math.PI / 2;
shade.renderOrder = 7;
shade.visible = false;
world.scene.add(shade);
float.group.scale.setScalar(1.3);

// The fight, felt: a leap is watched in slow motion, a run jolts the view, and the line cuts a V in the water.
let slow = 1, shake = 0;
const wakeGeo = new THREE.BufferGeometry();
{
  const arm = 0.36, thin = 0.27;
  wakeGeo.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0, Math.cos(arm), 0, Math.sin(arm), Math.cos(thin), 0, Math.sin(thin),
    0, 0, 0, Math.cos(thin), 0, -Math.sin(thin), Math.cos(arm), 0, -Math.sin(arm),
  ], 3));
}
const wake = new THREE.Mesh(wakeGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
wake.renderOrder = 6;
wake.visible = false;
world.scene.add(wake);
const wakeAt = new THREE.Vector3(), wakeVel = new THREE.Vector3();
let wakeLive = false, wakeNext = 0;
function wakeFrame(on: boolean, at: THREE.Vector3, dt: number): void {
  if (!on || dt <= 0) { wakeLive = false; wake.visible = false; return; }
  if (!wakeLive) { wakeAt.copy(at); wakeVel.set(0, 0, 0); wakeLive = true; }
  tmp.set((at.x - wakeAt.x) / dt, 0, (at.z - wakeAt.z) / dt);
  wakeVel.lerp(tmp, Math.min(1, 5 * dt));
  wakeAt.copy(at);
  const speed = wakeVel.length();
  const k = Math.min(1, speed / (1.6 * high));
  wake.visible = k > 0.08;
  if (!wake.visible) return;
  wake.position.set(at.x, world.waterHeight(at.x, at.z) + 0.05, at.z);
  // the arms trail behind the way it is going
  wake.rotation.y = Math.atan2(wakeVel.z, -wakeVel.x);
  wake.scale.setScalar((0.8 + 1.8 * k) * high);
  (wake.material as THREE.MeshBasicMaterial).opacity = 0.6 * k;
  wakeNext -= dt;
  if (k > 0.45 && wakeNext <= 0) {
    foam(at.x, at.z, 0.22 * high);
    wakeNext = 0.14;
  }
}

function words(): [string, Tone] {
  const s = session, f = s.fight;
  if (landing) return landing.heavy && landing.t > THRASH && landing.t < THRASH + landing.lift * 0.84 ? ['Heave!', 'warn'] : ['Got it!', 'safe'];
  switch (s.phase) {
    case 'aim':
      if (pull) return pull.power > 0 ? ['Let go to cast', 'warn'] : ['Pull back', ''];
      return nudge > 0 ? ['Press, pull back, then let go', 'warn'] : ['Press near a fish, pull back and let go', ''];
    case 'charge': return ['Let go to cast', 'warn'];
    case 'fly': return ['', ''];
    case 'wait': return [s.target ? 'It has seen the bait' : 'Nothing near the bait', ''];
    case 'bite': return ['Bite! Strike now', 'warn'];
    case 'fight':
      if (!f) return ['', ''];
      if (f.mood === 'run' && f.bolted > 0 && f.bolted < 2.2) return s.reel > 0.45 ? ['It saw you and bolted. Ease off', 'danger'] : ['It saw you and bolted. Tire it out', 'warn'];
      if (f.mood === 'run') return s.reel > 0.45 ? ['It is running. Ease off', 'danger'] : ['It is running. Hold it there', 'warn'];
      if (f.mood === 'warn') return ['It is about to run', 'warn'];
      if (f.stamina <= 0.05) return ['It is beaten. Bring it in', 'safe'];
      if (s.reel < 0.05) return ['Slide right to reel', ''];
      if (f.tension > 0.6) return ['Heavy strain. Ease off a little', 'warn'];
      return ['Reel', ''];
    default: return ['', ''];
  }
}
const ACTION: Record<Session['phase'], string> = { aim: 'Hold to cast', charge: 'Let go', fly: 'Wait', wait: 'Wait', bite: 'Strike', fight: 'Let go', card: 'Keep fishing', lost: 'Cast again' };

function frame(dt: number): void {
  slow += ((session.phase === 'fight' && swimmers.leaping() ? 0.3 : 1) - slow) * Math.min(1, 10 * dt);
  dt *= slow;
  time += dt;
  nudge = Math.max(0, nudge - dt);
  const s = session;
  const before = s.phase;
  // the landing plays out on its own; a press skips it
  // (not in its first moment: a hand still working the reel when the fish comes in must not skip it)
  // (and is used up by it, or it would close the catch card in the same moment)
  if (landing && pressed && landing.t > 0.9) { endLanding(); pressed = false; session.t = 0; }
  const quiet = hud.busy || !!landing;
  if (pull && s.phase === 'aim') aimTo = pull.aim;
  const input: Input = quiet
    ? NO_INPUT
    : { press: pressed, release: released, aimTo, aimTurn: (keys.right ? 1 : 0) - (keys.left ? 1 : 0), reelTo, reelTurn: (keys.right ? 1 : 0) - (keys.left ? 1 : 0), cast: castNow, chum: chumNow && s.phase === 'aim' && s.chumWait <= 0 ? castLanding(0.38, s.aim) : null };
  const events = stepSession(s, dt, input, Math.random);
  pressed = released = false;
  reelTo = null;
  castNow = null;
  chumNow = false;
  if (s.phase !== 'aim' && s.phase !== 'charge') { aimTo = null; pull = null; }

  // the world, and the boat riding it
  world.update(dt);
  let feet = world.groundHeight(0, 0) ?? 0;
  if (boat) {
    const bob = world.waterHeight(0, 0);
    boat.group.position.set(-boat.stand.x * ANGLER_SIZE, bob, -boat.stand.z * ANGLER_SIZE);
    boat.group.rotation.set(Math.sin(time * 0.7) * 0.018, 0, Math.sin(time * 0.9 + 1) * 0.022);
    boat.update(dt);
    feet = bob + boat.stand.y * ANGLER_SIZE;
  }
  angler.group.position.set(0, feet, 0);

  for (const e of events) {
    if (e === 'cast') { sounds.cast(s.power); angler.tip(castFrom); }
    else if (e === 'splash') { splash(sx(s.land.x), sz(s.land.y), 0.7); sounds.splash(0.5); }
    else if (e === 'bite') { splash(sx(s.land.x), sz(s.land.y), 0.5); sounds.bite(); }
    else if (e === 'hooked') { sounds.strike(); shake = Math.max(shake, 0.45); }
    else if (e === 'run' && s.target) {
      // a strong fish comes clear of the water when it runs; a weak one only boils at the surface
      if (s.fight && s.fight.strength > 0.45 && Math.random() < 0.75) swimmers.leap(s.target.fish.id);
      else splash(sx(s.target.x), sz(s.target.y), 1.2);
      shake = Math.max(shake, 0.4 + 0.6 * (s.fight?.strength ?? 0));
      sounds.run();
      sounds.splash(1);
    } else if (e === 'chum' && s.chum) {
      chumAt.set(sx(s.chum.x), 0, sz(s.chum.y));
      for (let i = 0; i < 4; i++) splash(chumAt.x + (Math.random() - 0.5) * 1.4, chumAt.z + (Math.random() - 0.5) * 1.4, 0.25 + Math.random() * 0.2);
      sounds.splash(0.5);
    }
    else if (e === 'snapped' || e === 'spooled') { sounds.snap(); shake = Math.max(shake, 0.8); }
    else if (e === 'landed' && s.landed) {
      sounds.splash(1.2);
      startLanding(s.landed, feet);
      storeSave(save);
      hud.facts(save);
    }
  }
  if (s.phase !== before) {
    if (s.phase === 'lost') hud.lost(s.lost);
    if (before === 'card' || before === 'lost') {
      hud.card(null);
      hud.lost(null);
      card.clear();
    }
  }

  // the fish
  swimmers.sync(s.swimmers, time, (x, z) => world.waterHeight(x, z), null, { spread: VIEW, dt, floor: (x, z) => world.bottomHeight(x, z) });
  for (const sp of swimmers.splashes) {
    if (landing) break;
    splash(sp.x, sp.z, sp.size);
    if (sp.size > 0.5) sounds.splash(Math.min(1.2, sp.size * 0.6));
  }
  swimmers.splashes.length = 0;
  swimmers.group.visible = !landing;
  marks(s);

  // the angler, the float and the line
  const preview = castPreview();
  const fighting = s.phase === 'fight' && !!s.fight && !!s.target;
  angler.group.visible = !landing;
  angler.setAim(preview ? preview.aim : s.aim);
  const landX = sx(s.land.x), landZ = sz(s.land.y);
  const fly = flyTime(s.power);
  if (preview || pull) angler.setPose('charge', preview ? preview.power : 0);
  else if (s.phase === 'fly') angler.setPose('cast', Math.min(1, s.t / 0.32));
  else if (s.phase === 'wait' || s.phase === 'bite') angler.setPose('wait');
  else if (fighting) angler.setPose('fight');
  else angler.setPose('idle');
  if (fighting && s.fight && s.target) {
    if (!swimmers.mouth(s.target.fish.id, end)) end.set(sx(s.target.x), -s.target.depth, sz(s.target.y));
    angler.setStrain(s.fight.tension, end);
  } else angler.setStrain(0, tmp.set(landX, 0, landZ));
  angler.update(dt);
  angler.tip(tip);
  const showFloat = !landing && (s.phase === 'fly' || s.phase === 'wait' || s.phase === 'bite');
  float.setVisible(showFloat);
  line.setVisible(showFloat || fighting);
  shade.visible = false;
  if (showFloat) {
    if (s.phase === 'fly') {
      // thrown: out along a high arc from where the rod tip let it go, the line paying out behind it
      const k = Math.min(1, s.t / fly);
      const arc = Math.sin(Math.PI * k);
      const wy = world.waterHeight(landX, landZ);
      end.set(castFrom.x + (landX - castFrom.x) * k, wy + (castFrom.y - wy) * (1 - k) * (1 - k), castFrom.z + (landZ - castFrom.z) * k);
      float.set(end, 0, arc * (0.35 + 0.65 * s.power));
      shade.visible = true;
      shade.position.set(end.x + arc * 0.5 * (1 + s.power), wy + 0.04, end.z + arc * 0.25 * (1 + s.power));
      shade.scale.setScalar(1 + arc * 0.8);
      (shade.material as THREE.MeshBasicMaterial).opacity = 0.42 - 0.2 * arc;
      float.update(dt);
      line.set(tip, float.lineEnd(tmp), 0.3 + 0.3 * arc);
    } else {
      end.set(landX, world.waterHeight(landX, landZ), landZ);
      float.set(end, s.phase === 'bite' ? 0.6 + 0.4 * Math.sin(time * 22) : 0, 0);
      float.update(dt);
      line.set(tip, end, s.phase === 'bite' ? 0.35 : 0.05);
    }
  } else if (fighting && s.fight) line.set(tip, end, s.fight.tension);
  wakeFrame(fighting && !landing, end, dt);
  for (const st of structures) {
    st.view.update(time);
    if (st.view.floats) st.view.group.position.y = world.waterHeight(st.x, st.z) + 0.02;
  }

  // the aim line, and the ring where the cast will land
  const aiming = (s.phase === 'aim' || s.phase === 'charge') && !landing;
  aimLine.visible = aiming && !hud.busy;
  ring.visible = aiming && !!preview;
  if (aiming) {
    const aim = preview ? preview.aim : s.aim;
    const far = castLanding(1, aim), near = castLanding(0, aim);
    const pos = aimGeo.getAttribute('position') as THREE.BufferAttribute;
    pos.setXYZ(0, sx(near.x) * 0.6, 0.12, sz(near.y) * 0.6);
    pos.setXYZ(1, sx(far.x), 0.12, sz(far.y));
    pos.needsUpdate = true;
    aimLine.computeLineDistances();
    if (preview) {
      const l = castLanding(preview.power, preview.aim);
      ring.position.set(sx(l.x), world.waterHeight(sx(l.x), sz(l.y)) + 0.08, sz(l.y));
      const would = judgeCast(l.x, l.y, s.swimmers).what;
      (ring.material as THREE.MeshBasicMaterial).color.setHex(would === 'interested' ? 0x7dff9a : would === 'spooked' ? 0xff5a4a : 0xffffff);
      ring.scale.setScalar(1 + 0.08 * Math.sin(time * 14));
    }
  }
  for (let i = splashes.length - 1; i >= 0; i--) {
    const sp = splashes[i];
    sp.age += dt;
    const k = sp.age / sp.life;
    sp.mesh.scale.setScalar(sp.from + (sp.to - sp.from) * k);
    (sp.mesh.material as THREE.MeshBasicMaterial).opacity = sp.alpha * (1 - k);
    if (k >= 1) {
      world.scene.remove(sp.mesh);
      (sp.mesh.material as THREE.Material).dispose();
      splashes.splice(i, 1);
    }
  }

  // the camera: straight above, the angler near the bottom of the screen and the whole cast in view
  // While a fish is on, it comes in close on the angler and the fish and follows them; with the float out it leans that way.
  const behind = BEHIND * high;
  const whole = Math.max((CAST.far * VIEW + 0.8 + behind) / 2, (SIDE * high) / camera.aspect);
  let wantHalf = whole, wantX = 0;
  if (fighting && s.target) {
    const fx = sx(s.target.x), fz = -sz(s.target.y);
    wantX = fx * 0.5;
    wantHalf = Math.max((fz + 3.4 + behind) / 2, whole * 0.42, (Math.abs(fx - wantX) + 2.2) / camera.aspect);
  } else if (showFloat) {
    wantX = landX * 0.35;
    wantHalf = Math.max((-landZ + 5 + behind) / 2, whole * 0.62, (Math.abs(landX - wantX) + 3) / camera.aspect);
  }
  wantHalf = Math.min(whole, wantHalf);
  if (!camHalf) camHalf = whole;
  camHalf += (wantHalf - camHalf) * Math.min(1, 1.8 * dt);
  camX += (wantX - camX) * Math.min(1, 1.8 * dt);
  const mid = behind - camHalf;
  // the swing down for a fight: the eye goes back and down round the middle of the view, which stays where it was
  tilt += ((fighting ? 1 : 0) - tilt) * Math.min(1, 1.6 * dt);
  const lean = (tilt * tilt * (3 - 2 * tilt) * FIGHT_TILT * Math.PI) / 180;
  const far = camHalf / Math.tan((TOP_FOV * Math.PI) / 360);
  camera.position.set(camX, feet + far * Math.cos(lean), mid + far * Math.sin(lean));
  camera.lookAt(tmp.set(camX, feet, mid));
  if (shake > 0.01) {
    const k = shake * shake * 0.2 * high;
    camera.position.x += Math.sin(time * 61) * k;
    camera.position.z += Math.cos(time * 53) * k;
  }
  shake *= Math.exp(-4.2 * dt);
  chumFrame(s.chum ? s.chum.t : 0);
  heroFrame(s);
  if (landing) landingFrame(landing, dt, feet);

  // the words and the dials
  const [msg, tone] = words();
  hud.message(hud.busy ? '' : msg, tone);
  hud.strain(fighting, s.fight?.tension ?? 0, s.fight?.dist ?? 0);
  hud.reel(s.reel, s.phase === 'fight');
  hud.actionLabel(landing ? 'Skip' : ACTION[s.phase]);
  hud.chum(!landing && (s.phase === 'aim' || s.phase === 'charge'), s.chumWait);
  card.update(dt);
  sounds.update(dt, fighting ? s.reel : landing && landing.t < THRASH - REACH ? 0.55 : 0, fighting ? s.fight?.tension ?? 0 : 0);
  world.render(landing ? closeCam : camera);
}

arrive();
if (!chosen) hud.choose();
fit();
hud.loaded();
let last = performance.now();
function loop(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  frame(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
setTimeout(warmLanding, 1500);

// for the checks: lets a script read the game and drive it
(window as unknown as { __game: unknown }).__game = {
  session, save, world, camera, card, frame,
  landing: () => !!landing,
  landingTime: () => landing?.t ?? 0,
  /** Finish painting the close-up skin of the fish on the line (a real fight gives it the time). */
  paintNow: () => { if (heroFor) paintStep(heroFor.species, heroFor.cls, 'hero', Infinity); },
  /** Where a place of the rules is on the screen, in CSS pixels (for a scripted pointer). */
  screen: (x: number, y: number) => {
    const v = new THREE.Vector3(sx(x), 0, sz(y)).project(camera);
    const r = canvas.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  },
  pullFull,
  reset: () => { try { localStorage.removeItem(SAVE_KEY); } catch { /* nothing to clear */ } },
};
