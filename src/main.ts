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
import { CAST, judgeCast } from './game/cast';
import { disposeFish, fishLength, fishModel, prepareFish, wiggle } from './view/models';
import { place } from './game/places';
import type { Fight } from './game/fight';
import { CHUM, NO_INPUT, atEdge, buyRod, castSpot, flyTime, goTrip, newSave, newSession, stepSession, travel, type Input, type Landed, type Save, type Session } from './game/session';
import { trip, type TripId } from './game/trips';
import { createAngler, createFloat, createLine, createRowBoat, createSailboat, createYacht, type Boat } from './props';
import { createCatchRail, createHand, createShoal } from './props/closeup';
import { createRod, type RodModel } from './props/rod';
import { Hud, type Tone } from './ui/hud';
import { CardView } from './view/card';
import { SwimmerViews, classId, hasModel, realLength, topLength } from './view/swimmers';
import { buildStructure, type StructureView } from './view/structure';
import { homeShoreZ } from './world/land';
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

/**
 * The line of the water's edge for a trip on foot, in the rules' metres: how far out the angler stands at each place
 * along the beach (0 where the trip starts). Null for a trip in a boat.
 */
function shoreFor(id: TripId): ((x: number) => number) | null {
  if (trip(id).kind !== 'shore') return null;
  const view = 0.25 * HEIGHT[id];
  // (worked out once, a metre apart, and read off between)
  const x0 = -200, n = 401, table = new Float32Array(n);
  let last = 0;
  for (let i = 0; i < n; i++) {
    const z = homeShoreZ(Math.max(-33, Math.min(33, (x0 + i) * view)));
    if (z !== null) last = -(z + 1.3) / view;
    table[i] = last;
  }
  return (x) => {
    const f = Math.max(0, Math.min(n - 1.001, x - x0)), i = Math.floor(f);
    return table[i] + (table[i + 1] - table[i]) * (f - i);
  };
}

const save = loadSave();
// the demo is its four trips: until one is chosen, the beach is behind the choice
const chosen = !!save.trip;
if (save.trip) { save.place = trip(save.trip).place; save.rod = trip(save.trip).rod; }
else { save.trip = 'beach'; save.place = trip('beach').place; save.rod = trip('beach').rod; }
const session: Session = newSession(save, Math.random, hasModel, shoreFor(save.trip));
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
const rippleGeo = new THREE.RingGeometry(0.955, 1, 48);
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
/** A thin ring that spreads wide and slowly: the rings round a fish thrashing at the surface. */
function ripple(x: number, z: number, size: number): void {
  splashes.push({ mesh: onSurface(rippleGeo, x, z, 0.34, 0.25 * size), age: 0, life: 2.6, from: 0.25 * size, to: 3.4 * size, alpha: 0.34 });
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
    const l = castSpot(s, p.power, p.aim);
    const j = judgeCast(l.x, l.y, s.swimmers.filter((w) => w.mode === 'wander' && w.wary <= 0));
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
      if (goTrip(session, id as TripId, Math.random, shoreFor(id as TripId))) arrive();
    },
    skipAhead: () => undefined,
    startOver: () => {
      const now = save.trip ?? 'beach';
      Object.assign(save, newSave());
      goTrip(session, now, Math.random, shoreFor(now));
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
  camAt.set(sx(session.at.x), 0, sz(session.at.y));
  yaw = 0;
  moved = 0;
  inSight.clear();
  drawMap();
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
const keys = { left: false, right: false, up: false, down: false, aimLeft: false, aimRight: false };
let held = false, pressed = false, released = false;
let aimTo: number | null = null, reelTo: number | null = null;
let goTo: { x: number; y: number } | null = null;
const ray = new THREE.Raycaster();
const water = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hit = new THREE.Vector3();
function down(): void { if (!held) pressed = true; held = true; hud.action.classList.add('down'); }
function up(): void { if (held) released = true; held = false; hud.action.classList.remove('down'); }
/** Whether this trip is fished on foot (he walks the water's edge and casts out from it) or from a boat (he goes where he likes and casts all round). */
const onFoot = (): boolean => trip(save.trip ?? 'beach').kind === 'shore';
/** An aim he can cast along: on foot, within the cast's arc out from the beach. */
const fixAim = (a: number): number => (onFoot() ? Math.max(-CAST.maxAim, Math.min(CAST.maxAim, a)) : a);
/** Where on the water a pointer is, or null if it is not over the water. */
function onWater(e: PointerEvent): THREE.Vector3 | null {
  const r = canvas.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  return ray.ray.intersectPlane(water, hit);
}
/** Whether a place on the water is too near the angler (or, on foot, behind him) to aim at: a press there is on the hat. */
function onHat(at: THREE.Vector3): boolean {
  const dx = at.x - sx(session.at.x), dz = at.z - sz(session.at.y);
  return Math.hypot(dx, dz) < 1.3 * ANGLER_SIZE || (onFoot() && dz > -1);
}
function aimAt(e: PointerEvent): void {
  const at = onWater(e);
  if (!at || onHat(at)) return;
  aimTo = fixAim(Math.atan2(at.x - sx(session.at.x), -(at.z - sz(session.at.y))));
}

/**
 * The cast with a pointer: press, pull back, let go (or flick forward). How far you pull is how far the rod is
 * drawn back and how far the cast will go; a ring on the water shows where it will land. Press out on the water
 * to cast along that line, or press on the hat and pull like a catapult: the cast goes the opposite way.
 * A press let go without pulling is not a cast: it is "go there", and he walks or steers to that place.
 */
interface Pull { x0: number; y0: number; aim: number; power: number; sling: boolean; to: { x: number; y: number } | null }
let pull: Pull | null = null;
let castNow: { power: number; aim: number } | null = null;
let nudge = 0; // seconds left to show "pull back, then let go"
/** Pixels of pull for a full-power cast. */
const pullFull = (): number => Math.max(110, Math.min(230, canvas.clientHeight * 0.24));
function pullStart(e: PointerEvent): void {
  const at = onWater(e);
  const sling = !at || onHat(at);
  if (!sling) aimAt(e);
  pull = { x0: e.clientX, y0: e.clientY, aim: sling ? session.aim : aimTo ?? session.aim, power: 0, sling, to: at && !sling ? { x: at.x / VIEW, y: -at.z / VIEW } : null };
}
function pullMove(e: PointerEvent): void {
  if (!pull) return;
  const dx = e.clientX - pull.x0, dy = e.clientY - pull.y0;
  const far = Math.hypot(dx, dy);
  // the first few dots of movement are a tap, not a pull
  pull.power = Math.max(0, Math.min(1, (far - 10) / (pullFull() - 10)));
  // the catapult: the cast goes the opposite way to the pull (pulling down the screen sends it straight out)
  if (pull.sling && far > 12) pull.aim = fixAim(Math.atan2(-dx, onFoot() ? Math.max(1, dy) : dy));
}
function pullEnd(): void {
  if (!pull) return;
  if (pull.power > 0) castNow = { power: pull.power, aim: pull.aim };
  else if (pull.to) goTo = pull.to;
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
  // the arrows (or WASD) walk him along the beach or steer the boat; while a fish is on they work the reel
  else if (e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); keys.left = true; }
  else if (e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); keys.right = true; }
  else if (e.code === 'ArrowUp' || e.code === 'KeyW') { e.preventDefault(); keys.up = true; if (session.phase === 'fight') reelTo = 1; }
  else if (e.code === 'ArrowDown' || e.code === 'KeyS') { e.preventDefault(); keys.down = true; if (session.phase === 'fight') reelTo = 0; }
  // Q and E swing the aim, for casting with the keys alone
  else if (e.code === 'KeyQ') { keys.aimLeft = true; aimTo = null; }
  else if (e.code === 'KeyE') { keys.aimRight = true; aimTo = null; }
});
addEventListener('keyup', (e) => {
  if (e.code === 'Space' || e.code === 'Enter') up();
  else if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = false;
  else if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = false;
  else if (e.code === 'ArrowUp' || e.code === 'KeyW') keys.up = false;
  else if (e.code === 'ArrowDown' || e.code === 'KeyS') keys.down = false;
  else if (e.code === 'KeyQ') keys.aimLeft = false;
  else if (e.code === 'KeyE') keys.aimRight = false;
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
addEventListener('blur', () => { up(); released = false; pull = null; keys.left = keys.right = keys.up = keys.down = keys.aimLeft = keys.aimRight = false; });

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
  out: boolean;
  /** How far round the reel handle has been wound. */
  wind: number;
}
let landing: Landing | null = null;
let eyeZ = 0.5;
/** Seconds of thrashing as it is drawn in (a hand reaches down for it over the last of them), of lifting it out, and of holding it up. */
const THRASH = 3.4;
const REACH = 0.7;
const LIFT = 1.0;
const HOLD = 1.3;
const handRods = new Map<string, RodModel>();
let handRod: RodModel | null = null;
// his hands, the side of the boat, and what lies under the clear water
const HAND_SIZE = 1.2;
const rightHand = createHand(1, 0.028, HAND_SIZE), leftHand = createHand(-1, 0.022, HAND_SIZE);
const catchRail = createCatchRail();
catchRail.rotation.y = 0.22;
const shoal = createShoal();
const DARK_ROCK = [0x3a4442, 0x4a524c, 0x2f3a3a, 0x55594e];
const catchRocks = [31, 47, 59, 83, 97, 113].map((seed, i) => buildStructure('rocks', 1.1 + (i % 3) * 0.35, seed, DARK_ROCK));
const ROCKS_AT = [[-2.1, -0.5], [2.4, -1.9], [-0.4, -3.6], [-4.4, -3.0], [4.6, -5.4], [-2.6, -7.2]];
const dressing = [rightHand.group, leftHand.group, catchRail, shoal, ...catchRocks.map((r) => r.group)];
for (const o of dressing) {
  o.visible = false;
  world.scene.add(o);
}
/** On a boat the catch is seen from just above its side, whichever boat it is: where his feet would be for that. */
const catchFeet = (feet: number): number => (boat ? world.waterHeight(landX0, landZ0) + 0.08 : feet);
/** Where on the water he is standing for this catch (he may be anywhere on the map). */
let landX0 = 0, landZ0 = 0;
// spray: white drops thrown up by the tail
const DROPS = 280;
const dropPos = new Float32Array(DROPS * 3).fill(-999);
const dropVel = new Float32Array(DROPS * 3);
const dropGeo = new THREE.BufferGeometry();
dropGeo.setAttribute('position', new THREE.BufferAttribute(dropPos, 3));
const dropDot = document.createElement('canvas');
dropDot.width = dropDot.height = 32;
{
  const g = dropDot.getContext('2d') as CanvasRenderingContext2D;
  const fade = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  fade.addColorStop(0, 'rgba(255,255,255,1)');
  fade.addColorStop(0.55, 'rgba(255,255,255,0.9)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, 32, 32);
}
const drops = new THREE.Points(dropGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.05, map: new THREE.CanvasTexture(dropDot), transparent: true, opacity: 0.95, depthWrite: false }));
drops.frustumCulled = false;
drops.visible = false;
world.scene.add(drops);
let dropNext = 0;
function spray(x: number, y: number, z: number, n: number, power: number): void {
  for (let i = 0; i < n; i++) {
    const k = dropNext++ % DROPS;
    const a = Math.random() * Math.PI * 2, r = Math.random();
    dropPos[k * 3] = x + Math.cos(a) * r * 0.15;
    dropPos[k * 3 + 1] = y + 0.02;
    dropPos[k * 3 + 2] = z + Math.sin(a) * r * 0.15;
    dropVel[k * 3] = Math.cos(a) * (0.4 + r) * power;
    dropVel[k * 3 + 1] = (1.6 + Math.random() * 2.2) * power;
    dropVel[k * 3 + 2] = Math.sin(a) * (0.4 + r) * power;
  }
}
function startLanding(landed: Landed, feet: number): void {
  const fish = landed.fish;
  const cls = classId(fish);
  const obj = fishModel(fish.species, cls, 'swim');
  obj.rotation.order = 'YXZ';
  // (a fish of a few ounces is drawn at least half a metre long here, or it would be a speck in the water)
  const length = Math.max(0.5, realLength(fish));
  landX0 = sx(session.at.x);
  landZ0 = sz(session.at.y);
  const ox = landX0, oz = landZ0;
  const base = catchFeet(feet);
  eyeZ = boat ? -0.1 : 0.5;
  closeCam.position.set(ox, base + 1.62, oz + eyeZ);
  // where it is brought to: the first water he can see past the side of the boat, or past the sand
  let out: number;
  if (boat) out = -eyeZ + 1.09 + Math.min(0.55, length * 0.22);
  else {
    out = 1.2;
    while (out < 9 && world.groundHeight(ox + 0.2, oz - out) !== null) out += 0.25;
    out += 0.35 + Math.min(1.6, length * 0.55);
  }
  landing = {
    t: 0, landed, obj, length, model: fishLength(fish.species, cls),
    at: new THREE.Vector3(ox + 0.15, 0, oz - out), far: new THREE.Vector3(ox + 1.0, 0, oz - (out + 2.1 + length * 0.7)),
    nextSplash: 0, nextRipple: 0, out: false, wind: 0,
  };
  world.scene.add(obj);
  // the close-up model, as soon as its skin is painted
  const mine = landing;
  void prepareFish(fish.species, cls, 'hero', 6).then(() => {
    if (landing !== mine) return;
    const hero = fishModel(fish.species, cls, 'hero');
    hero.rotation.order = 'YXZ';
    world.scene.remove(mine.obj);
    disposeFish(mine.obj);
    mine.obj = hero;
    world.scene.add(hero);
  });
  handRod = handRods.get(save.rod) ?? createRod(save.rod);
  handRods.set(save.rod, handRod);
  world.scene.add(handRod.group);
  // the scene for it: his hands; on a boat its wooden side and a pale shoal under the water; dark rocks on the bottom
  for (const o of dressing) o.visible = true;
  catchRail.visible = shoal.visible = !!boat;
  if (boat) {
    boat.group.visible = false;
    shoal.position.set(ox, 0, oz - out - 1.5);
  }
  catchRocks.forEach((r, i) => {
    const x = ox + ROCKS_AT[i][0], z = oz - out + ROCKS_AT[i][1];
    r.group.scale.setScalar(boat ? 1 : 0.5);
    r.group.position.set(x, boat ? -1.78 : (world.bottomHeight(x, z) ?? -1.5) - 0.05, z);
  });
  drops.visible = true;
}
function endLanding(): void {
  if (!landing) return;
  const done = landing;
  landing = null;
  world.scene.remove(done.obj);
  disposeFish(done.obj);
  if (handRod) world.scene.remove(handRod.group);
  for (const o of dressing) o.visible = false;
  if (boat) boat.group.visible = true;
  drops.visible = false;
  dropPos.fill(-999);
  sounds.chime(done.landed.card.newSpecies || done.landed.card.newClass);
  hud.card(done.landed);
  void card.show(done.landed.fish);
}
const smooth = (a: number, b: number, x: number): number => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const fishTurn = new THREE.Euler(), fishHeld = new THREE.Quaternion();
const lookAt = new THREE.Vector3(), rodX = new THREE.Vector3(), rodY = new THREE.Vector3(), rodZ = new THREE.Vector3(), rodBasis = new THREE.Matrix4();
const handAt = new THREE.Vector3(), handAxis = new THREE.Vector3(), elbow = new THREE.Vector3(), mouthAt = new THREE.Vector3(), fishSide = new THREE.Vector3();
function landingFrame(l: Landing, dt: number, feet: number): void {
  l.t += dt;
  const t = l.t, L = l.length;
  const base = catchFeet(feet);
  const up = smooth(THRASH, THRASH + LIFT, t);
  const calm = 1 - up;
  const come = smooth(0.8, 2.7, t); // drawn in to the side
  const turn = smooth(2.4, 3.3, t); // swung round to lie along it, head to the left
  const reach = smooth(THRASH - REACH, THRASH, t); // his left hand leaves the reel and goes down for it
  const wild = (1 - 0.75 * turn) * calm; // how hard it thrashes
  const isFlat = !!l.obj.userData.flat;
  // he pumps and winds: the rod is lifted against the fish with the reel still, then dropped as he winds in what it gained
  const cyc = (t * 0.85) % 1;
  const lifted = cyc < 0.45 ? smooth(0, 0.45, cyc) : 1 - smooth(0.45, 1, cyc);
  const pump = lifted * calm * (1 - reach) * (1 - 0.5 * turn);
  l.wind += dt * 14 * (cyc < 0.45 ? 0.12 : 1) * (1 - reach);
  // (the fish comes a little nearer with each lift)
  const drawn = Math.min(1, come + 0.07 * pump * (1 - come));
  // in the water: thrashing far out, then swimming in against the line with its head swinging, then turned alongside
  const weave = (Math.sin(t * 3.3) * 0.5 * (1 - come) + Math.sin(t * 5.1 + 1) * 0.1 * (1 - turn)) * (0.5 + 0.3 * L);
  const wx = l.far.x + (l.at.x - l.far.x) * drawn + weave;
  const wz = l.far.z + (l.at.z - l.far.z) * drawn + Math.cos(t * 2.7) * 0.25 * (1 - come);
  const wy = world.waterHeight(wx, wz);
  const heading = 0.5 - (Math.PI / 2 + 0.5) * smooth(0.4, 1.3, t) - (Math.PI / 2) * turn + Math.sin(t * 6.2) * 0.55 * wild;
  const roll = (Math.sin(t * 2.6 + 1) * 1.0 * wild + 0.5 * turn * calm) * (isFlat ? 0.15 : 1);
  const eye = closeCam.position;
  eye.set(landX0 + Math.sin(t * 9) * 0.012 * calm, base + 1.62 + Math.sin(t * 7.3) * 0.008 * calm, landZ0 + eyeZ);
  // lifted out: held up over the water in front of him, side on, head to the left, back uppermost
  const span = Math.max(0.85, L * 1.15);
  const hy = Math.max(eye.y - 0.3 - span * 0.62, wy + 0.3 + 0.14 * L);
  const hz = eye.z - Math.max(span * 0.78, Math.sqrt(Math.max(0, span * span - (eye.y - hy) * (eye.y - hy))));
  const hx = landX0 + 0.08 * span;
  l.obj.position.set(wx + (hx - wx) * up, wy - (0.03 + 0.07 * L) * calm + Math.sin(t * 7) * 0.03 * wild + (hy - wy) * up, wz + (hz - wz) * up);
  l.obj.quaternion.setFromEuler(fishTurn.set(roll, heading, 0, 'YXZ'));
  if (up > 0) {
    rodZ.set(0, eye.y - hy, eye.z - hz).normalize().negate(); // the flank away from him is the one that faces away
    rodX.set(-1, 0.1, 0).normalize(); // (hanging a little by the jaw: the tail lower than the head)
    rodY.crossVectors(rodZ, rodX).normalize();
    rodZ.crossVectors(rodX, rodY).normalize();
    rodBasis.makeBasis(rodX, rodY, rodZ);
    l.obj.quaternion.slerp(fishHeld.setFromRotationMatrix(rodBasis), up);
  }
  l.obj.scale.setScalar(L / l.model);
  wiggle(l.obj, time, (0.5 + 0.7 * wild) * (1 - 0.5 * up));
  // water thrown about: rings spreading from it all the while, white water and spray off the tail
  const size = 0.5 + Math.min(2.2, L * 0.9);
  if (up <= 0 && t > l.nextRipple) {
    l.nextRipple = t + 0.24;
    ripple(wx, wz, size * (0.8 + 0.3 * Math.random()));
  }
  if (up <= 0 && t > l.nextSplash) {
    l.nextSplash = t + (0.14 + Math.random() * 0.22) / Math.max(0.25, wild);
    const tx = wx - Math.cos(heading) * L * 0.42, tz = wz + Math.sin(heading) * L * 0.42;
    foam(tx + (Math.random() - 0.5) * 0.2 * L, tz + (Math.random() - 0.5) * 0.2 * L, (0.1 + Math.min(0.4, L * 0.16)) * (0.6 + 0.8 * Math.random()) * (0.4 + wild));
    spray(tx, wy, tz, Math.floor((8 + Math.min(26, L * 14)) * (0.3 + wild)), (0.55 + Math.min(1.1, L * 0.45)) * (0.5 + 0.6 * wild));
    if (Math.random() < 0.3 + 0.4 * wild) sounds.splash((0.3 + Math.random() * 0.5) * (0.4 + wild));
  }
  if (up > 0 && !l.out) {
    l.out = true;
    splash(wx, wz, Math.min(1.7, 1 + L * 0.4));
    ripple(wx, wz, 1.2 + L * 0.5);
    foam(wx, wz, 0.25 + 0.18 * L);
    spray(wx, wy, wz, 60, 1 + Math.min(0.8, L * 0.3));
    sounds.splash(1.2);
  }
  if (up > 0.3 && t > l.nextSplash) {
    // water running off it
    l.nextSplash = t + 0.07;
    const p = l.obj.position;
    spray(p.x + (Math.random() - 0.5) * L * 0.7, p.y - 0.1 * L, p.z, 2, 0.04);
    if (Math.random() < 0.3) ripple(p.x + (Math.random() - 0.5) * L * 0.6, p.z, 0.12 + Math.random() * 0.12);
  }
  for (let i = 0; i < DROPS; i++) {
    if (dropPos[i * 3 + 1] < -900) continue;
    dropVel[i * 3 + 1] -= 9.8 * dt;
    dropPos[i * 3] += dropVel[i * 3] * dt;
    dropPos[i * 3 + 1] += dropVel[i * 3 + 1] * dt;
    dropPos[i * 3 + 2] += dropVel[i * 3 + 2] * dt;
    if (dropPos[i * 3 + 1] < wy - 0.02) dropPos[i * 3 + 1] = -999;
  }
  (dropGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  // his eyes follow the fish
  lookAt.lerp(l.obj.position, t < 0.1 ? 1 : Math.min(1, 6 * dt));
  closeCam.lookAt(lookAt);
  if (boat) catchRail.position.set(landX0 + 0.4, base + 0.54, landZ0 + eyeZ - 0.5);
  // where its mouth is, and which way is across it
  l.obj.updateWorldMatrix(true, false);
  const m = l.obj.userData.mouth as THREE.Vector3 | undefined;
  mouthAt.copy(m ?? mouthAt.set(0, 0, 0));
  l.obj.localToWorld(mouthAt);
  fishSide.set(0, 0, 1).applyQuaternion(l.obj.quaternion);
  // the rod in his right hand, bent toward the fish (swung off to the right as the other hand goes down), and the line to its mouth
  if (handRod) {
    const strain = (0.62 + 0.1 * Math.sin(t * 11) + 0.25 * pump) * calm * (1 - 0.4 * reach) + 0.3 * up;
    // (a narrow screen sees less to either side: his hands come in toward the middle of it)
    const nar = Math.max(0.45, Math.min(1, closeCam.aspect / 1.25));
    // (and the rod swings further aside as the fish comes up, or on a phone it would stand in front of it)
    rodX.set(-0.1 + (0.5 + 0.7 * (1 - nar)) * reach, 0.36 + 0.3 * reach + 0.26 * pump, -1 + 0.25 * reach).normalize();
    rodY.copy(l.obj.position).sub(eye).normalize().negate();
    rodY.addScaledVector(rodX, -rodY.dot(rodX)).normalize();
    rodZ.crossVectors(rodX, rodY).normalize();
    // (rolled a little, so the reel under it hangs to the left where he can see it)
    const rollRod = 0.6 * (rodZ.x < 0 ? -1 : 1);
    rodY.multiplyScalar(Math.cos(rollRod)).addScaledVector(rodZ, Math.sin(rollRod)).normalize();
    rodZ.crossVectors(rodX, rodY).normalize();
    rodBasis.makeBasis(rodX, rodY, rodZ);
    handRod.group.quaternion.setFromRotationMatrix(rodBasis);
    handAt.set(eye.x + (0.3 + 0.08 * reach) * nar, eye.y - 0.44 + 0.04 * pump, eye.z - 0.34 + 0.05 * pump);
    handRod.group.position.copy(handAt).addScaledVector(rodX, -handRod.gripX);
    handRod.setBend(strain);
    handRod.group.updateWorldMatrix(true, false);
    handRod.tipLocal(tip).applyMatrix4(handRod.group.matrixWorld);
    line.setVisible(true);
    line.set(tip, mouthAt, strain);
    // (his thumb toward the tip: the hand comes up under the rod and the fingers close over the top of it)
    rightHand.hold(handAt, handAxis.copy(rodX).negate(), elbow.set(eye.x + 0.58 * nar, eye.y - 0.78, eye.z + 0.25));
    // the left hand: winding the reel, then down to the fish, then holding it up by the lower jaw
    if (handRod.reelHandle) {
      handAt.copy(handRod.reelHandle).applyMatrix4(handRod.group.matrixWorld);
      handAt.addScaledVector(rodX, Math.cos(l.wind) * 0.03).addScaledVector(rodY, Math.sin(l.wind) * 0.03);
    } else handAt.copy(handRod.group.position).addScaledVector(rodX, handRod.buttX);
    handAxis.copy(rodZ);
    if (reach > 0) {
      // (under its chin: the fingers close round the lower jaw)
      tmp.set(0, -1, 0).applyQuaternion(l.obj.quaternion);
      handAt.lerp(tmp.multiplyScalar(0.02 + 0.012 * L).add(mouthAt), reach);
      // (the hand comes up in front of its snout: the fingers hook over the lower jaw into the mouth, the thumb clamps under the chin)
      handAxis.lerp(fishSide.negate(), reach).normalize();
    }
    // a hand reaching far out for a big fish is drawn as large as one at arm's length would look
    const big = 1 + (Math.max(1, Math.min(2.6, handAt.distanceTo(eye) / 0.7)) - 1) * reach;
    // (as it goes down for the fish the elbow drops and swings out, so the arm comes in from the corner of his eye and not across it)
    const dip = Math.sin(Math.PI * reach);
    leftHand.hold(handAt, handAxis, elbow.set(eye.x - (0.5 + 0.3 * dip) * nar, eye.y - 0.7 - 0.3 * dip, eye.z + 0.25), dip * 0.9, big);
  }
  if (t >= THRASH + LIFT + HOLD) endLanding();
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
  closeCam.fov = w / h < 0.8 ? 74 : 60;
  camera.updateProjectionMatrix();
  closeCam.updateProjectionMatrix();
}
new ResizeObserver(fit).observe(canvas);

const tip = new THREE.Vector3(), end = new THREE.Vector3(), tmp = new THREE.Vector3(), castFrom = new THREE.Vector3();
let time = 0;
// The view: how much water it shows (half its height), which way is up (it turns to look along the line when a fish
// is on, from a boat), and where its middle lies from the angler: to one side, and ahead.
let camHalf = 0, camSide = 0, camAhead = 0, camLow = 1, yaw = 0;
/** The middle of the view on the water. */
const camAt = new THREE.Vector3();
/** Fish near enough the view to be drawn (the rest of the map's fish are only numbers until he goes to them). */
const inSight = new Set<string>();
let wash = 0, edgeNote = 0, castNote: '' | 'nothing' | 'spooked' | 'ranOver' = '', castNoteT = 0;
// the float's shadow on the water while it flies: how high it is shows in how far the shadow stands off
const shade = new THREE.Mesh(new THREE.CircleGeometry(0.22, 20), new THREE.MeshBasicMaterial({ color: 0x06202a, transparent: true, opacity: 0.4, depthWrite: false }));
shade.rotation.x = -Math.PI / 2;
shade.renderOrder = 7;
shade.visible = false;
world.scene.add(shade);
float.group.scale.setScalar(1.3);

// The fight, felt: a leap is watched in slow motion, a run jolts the view, and the line cuts a V in the water.
let slow = 1, shake = 0, lastKick = 0;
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

// ---------------------------------------------------------------------------
// The chart: a small map of this trip's water in the corner, with the rocks, weed and reefs marked and a dot for
// where he is. The fish are not on it: they have to be found.
// ---------------------------------------------------------------------------
const chart = document.getElementById('map') as HTMLCanvasElement;
const chartBase = document.createElement('canvas');
const MARK: Record<string, string> = { rocks: '#8a8f8c', weed: '#4fae62', reef: '#e08a6a', logs: '#8a5a34', weedline: '#d2b24a' };
/** The chart's scale and where the map's corner lies on it. */
let chartK = 1, chartX = 0, chartY = 0;
function drawMap(): void {
  const t = trip(save.trip ?? 'beach');
  const px = Math.round(chart.clientWidth * Math.min(2, window.devicePixelRatio || 1)) || 240;
  chart.width = chart.height = chartBase.width = chartBase.height = px;
  const g = chartBase.getContext('2d') as CanvasRenderingContext2D;
  const w = t.water, pad = px * 0.06;
  // (a trip on foot shows the strip of beach behind the water)
  const y0 = t.kind === 'shore' ? w.y0 - 42 : w.y0;
  chartK = (px - 2 * pad) / Math.max(w.x1 - w.x0, w.y1 - y0);
  chartX = px / 2 - ((w.x0 + w.x1) / 2) * chartK;
  chartY = px / 2 + ((y0 + w.y1) / 2) * chartK;
  const X = (x: number): number => chartX + x * chartK, Y = (y: number): number => chartY - y * chartK;
  g.clearRect(0, 0, px, px);
  g.fillStyle = 'rgba(7, 42, 64, 0.82)';
  g.beginPath();
  g.roundRect(0, 0, px, px, px * 0.08);
  g.fill();
  g.fillStyle = t.place === 'bluewater' ? '#0f5f9c' : t.place === 'channel' ? '#1f7f6c' : '#1f8fa6';
  g.fillRect(X(w.x0), Y(w.y1), (w.x1 - w.x0) * chartK, (w.y1 - y0) * chartK);
  if (t.kind === 'shore' && session.shore) {
    // the beach: sand from the water's edge back
    g.fillStyle = '#ecdcae';
    g.beginPath();
    g.moveTo(X(w.x0), Y(y0));
    for (let x = w.x0; x <= w.x1; x += 5) g.lineTo(X(x), Y(session.shore(x) + 3));
    g.lineTo(X(w.x1), Y(y0));
    g.closePath();
    g.fill();
  }
  for (const st of t.structure) {
    g.fillStyle = MARK[st.kind] ?? '#fff';
    g.beginPath();
    g.arc(X(st.x), Y(st.y), Math.max(px * 0.017, st.r * chartK * 0.9), 0, Math.PI * 2);
    g.fill();
  }
}
function mapFrame(): void {
  chart.classList.toggle('off', !!landing || hud.busy);
  if (landing || !chartBase.width) return;
  const g = chart.getContext('2d') as CanvasRenderingContext2D, px = chart.width, s = session;
  g.clearRect(0, 0, px, px);
  g.drawImage(chartBase, 0, 0);
  const x = chartX + s.at.x * chartK, y = chartY - s.at.y * chartK;
  // how much of the water the screen shows, and him in it
  g.strokeStyle = 'rgba(255,255,255,0.5)';
  g.lineWidth = Math.max(1, px / 160);
  const hw = ((camHalf * camera.aspect) / VIEW) * chartK, hh = (camHalf / VIEW) * chartK;
  g.strokeRect(chartX + (camAt.x / VIEW) * chartK - hw, chartY + (camAt.z / VIEW) * chartK - hh, hw * 2, hh * 2);
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(x, y, px * 0.028, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ff8a3c';
  g.beginPath();
  g.arc(x, y, px * 0.016, 0, Math.PI * 2);
  g.fill();
}

function words(): [string, Tone] {
  const s = session, f = s.fight;
  if (landing) return ['Got it!', 'safe'];
  switch (s.phase) {
    case 'aim':
      if (pull) return pull.power > 0 ? ['Let go to cast', 'warn'] : ['Pull back to cast, or let go to move here', ''];
      if (nudge > 0) return ['Press, pull back, then let go', 'warn'];
      if (castNoteT > 0 && castNote === 'ranOver') return ['The boat scared the fish. Come up on them slowly', 'warn'];
      if (castNoteT > 0) return castNote === 'spooked' ? ['You scared it off. Land the float to one side', 'warn'] : ['Nothing took it. Cast nearer a fish, or ahead of one', ''];
      if (edgeNote > 0) return [onFoot() ? 'The end of the beach' : 'Nothing but open water beyond here', ''];
      if (moved < 2) return [onFoot() ? 'Tap along the beach to walk. Pull back and let go to cast' : 'Tap the water to go there. Pull back and let go to cast', ''];
      return ['Press near a fish, pull back and let go', ''];
    case 'charge': return ['Let go to cast', 'warn'];
    case 'fly': return ['', ''];
    case 'wait': return [s.target ? 'It has seen the bait' : s.t > 2.5 ? 'Waiting for a fish to come by. Tap to wind in' : '', ''];
    case 'bite': return ['Bite! Strike now', 'warn'];
    case 'fight':
      if (!f) return ['', ''];
      // (what is about to lose the fish comes first: the line parting, then the reel running empty)
      if (f.over > 0 || f.tension > 0.93) return ['The line is about to break. Ease off!', 'danger'];
      if (f.landable && lineLeft(f) < 0.25) return ['Nearly out of line. Lean on it!', 'danger'];
      if (f.mood === 'run') {
        const bolt = f.bolted > 0 && f.bolted < 2.2 ? 'It saw you and bolted. ' : 'It is running. ';
        if (f.tension > 0.8) return [bolt + 'Ease off', 'danger'];
        if (f.tension < 0.4) return [bolt + 'It is taking line: lean on it', 'warn'];
        return [bolt + 'Hold it there', 'warn'];
      }
      if (f.mood === 'warn') return ['It is about to run. Be ready to ease off', 'warn'];
      if (f.stamina <= 0.05) return ['It is beaten. Bring it in', 'safe'];
      if (s.reel < 0.05) return ['Slide right to reel', ''];
      if (f.tension > 0.8) return ['Heavy strain. Ease off a little', 'warn'];
      return ['Reel', ''];
    default: return ['', ''];
  }
}
/** How much of the line the fish can still take, from all of it (1) to none (0). */
function lineLeft(f: Fight): number {
  return Math.max(0, Math.min(1, (f.maxDist - f.dist) / Math.max(1, f.maxDist - f.dist0)));
}
const ACTION: Record<Session['phase'], string> = { aim: 'Hold to cast', charge: 'Let go', fly: 'Wait', wait: 'Wind in', bite: 'Strike', fight: 'Let go', card: 'Keep fishing', lost: 'Cast again' };
/** Seconds he has spent on the move this trip (the hint about moving goes once he has). */
let moved = 0;

function frame(dt: number): void {
  slow += ((session.phase === 'fight' && swimmers.leaping() ? 0.3 : 1) - slow) * Math.min(1, 10 * dt);
  dt *= slow;
  time += dt;
  nudge = Math.max(0, nudge - dt);
  const s = session;
  const before = s.phase;
  // the landing plays out on its own; a press skips it
  // (not in its first moment: a hand still working the reel when the fish comes in must not skip it)
  if (landing && pressed && landing.t > 0.9) endLanding();
  const quiet = hud.busy || !!landing;
  if (pull && s.phase === 'aim') aimTo = pull.aim;
  const steer = { x: (keys.right ? 1 : 0) - (keys.left ? 1 : 0), y: (keys.up ? 1 : 0) - (keys.down ? 1 : 0) };
  const input: Input = quiet
    ? NO_INPUT
    : {
      press: pressed, release: released, aimTo, aimTurn: (keys.aimRight ? 1 : 0) - (keys.aimLeft ? 1 : 0), reelTo, reelTurn: steer.x, cast: castNow,
      chum: chumNow && s.phase === 'aim' && s.chumWait <= 0 ? castSpot(s, 0.38, s.aim) : null,
      move: steer.x || steer.y ? steer : null, goTo,
    };
  const events = stepSession(s, dt, input, Math.random);
  pressed = released = false;
  reelTo = null;
  castNow = null;
  chumNow = false;
  goTo = null;
  const going = Math.hypot(s.vel.x, s.vel.y);
  if (going > 1) moved += dt;
  edgeNote = atEdge(s) && (going > 0.5 || steer.x || steer.y || s.dest) ? 1.6 : Math.max(0, edgeNote - dt);
  castNoteT = Math.max(0, castNoteT - dt);
  if (s.phase !== 'aim') castNoteT = 0;
  if (s.phase !== 'aim' && s.phase !== 'charge') { aimTo = null; pull = null; }

  // the world, and the boat riding it
  world.update(dt);
  const ax = sx(s.at.x), az = sz(s.at.y);
  world.setFocus(ax, az);
  let feet = world.groundHeight(ax, az) ?? 0;
  if (boat) {
    // the boat turns its bow the way it is going, about where he stands in it
    const bob = world.waterHeight(ax, az);
    const turn = -(s.heading + Math.PI / 2), c = Math.cos(turn), sn = Math.sin(turn);
    const stx = boat.stand.x * ANGLER_SIZE, stz = boat.stand.z * ANGLER_SIZE;
    boat.group.position.set(ax - (stx * c + stz * sn), bob, az - (-stx * sn + stz * c));
    boat.group.rotation.set(Math.sin(time * 0.7) * 0.018, turn, Math.sin(time * 0.9 + 1) * 0.022);
    boat.update(dt);
    feet = bob + boat.stand.y * ANGLER_SIZE;
    // under way it leaves white water astern
    wash -= dt;
    if (going > 1.5 && wash <= 0 && !landing) {
      const k = going / trip(save.trip ?? 'rowboat').speed, back = (1.2 + 1.6 * Math.random()) * high;
      foam(ax - (s.vel.x / going) * back + (Math.random() - 0.5) * 0.5, az + (s.vel.y / going) * back + (Math.random() - 0.5) * 0.5, (0.35 + 0.5 * k) * high);
      wash = 0.09;
    }
  }
  angler.group.position.set(ax, feet, az);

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
    else if (e === 'nothing' || e === 'spooked') { castNote = e; castNoteT = 3.2; if (e === 'spooked') sounds.splash(0.8); }
    else if (e === 'ranOver') { castNote = e; castNoteT = 3.2; }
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
  // (only the fish near the view are drawn: the map holds more than the screen ever shows)
  const sight = Math.hypot(camHalf, camHalf * camera.aspect) * 1.35 + 5 * high;
  for (const w of s.swimmers) {
    const far = Math.hypot(sx(w.x) - camAt.x, sz(w.y) - camAt.z);
    if (far < sight || w === s.target) inSight.add(w.fish.id);
    else if (far > sight * 1.25) inSight.delete(w.fish.id);
  }
  swimmers.sync(s.swimmers.filter((w) => inSight.has(w.fish.id)), time, (x, z) => world.waterHeight(x, z), null, { spread: VIEW, dt, floor: (x, z) => world.bottomHeight(x, z) });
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
    st.view.group.visible = Math.hypot(st.x - camAt.x, st.z - camAt.z) < sight * 1.3 + 4;
    if (!st.view.group.visible) continue;
    st.view.update(time);
    if (st.view.floats) st.view.group.position.y = world.waterHeight(st.x, st.z) + 0.02;
  }

  // the aim line, and the ring where the cast will land
  const aiming = (s.phase === 'aim' || s.phase === 'charge') && !landing;
  aimLine.visible = aiming && !hud.busy;
  ring.visible = aiming && !!preview;
  if (aiming) {
    const aim = preview ? preview.aim : s.aim;
    const far = castSpot(s, 1, aim), near = castSpot(s, 0, aim);
    const pos = aimGeo.getAttribute('position') as THREE.BufferAttribute;
    pos.setXYZ(0, ax + (sx(near.x) - ax) * 0.6, 0.12, az + (sz(near.y) - az) * 0.6);
    pos.setXYZ(1, sx(far.x), 0.12, sz(far.y));
    pos.needsUpdate = true;
    aimLine.computeLineDistances();
    if (preview) {
      const l = castSpot(s, preview.power, preview.aim);
      ring.position.set(sx(l.x), world.waterHeight(sx(l.x), sz(l.y)) + 0.08, sz(l.y));
      const free = s.swimmers.filter((w) => w.mode === 'wander');
      const would = judgeCast(l.x, l.y, free).what === 'spooked' ? 'spooked' : judgeCast(l.x, l.y, free.filter((w) => w.wary <= 0)).what;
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

  // The camera: straight above. On foot the angler is near the bottom of the screen with the whole cast in view
  // ahead of him; in a boat he is in the middle, with water all round. With a cast lined up or the float out the
  // view takes in both him and where it lands. While a fish is on, it comes in close on the angler and the fish,
  // with the fish above him: from a boat the view turns to look along the line.
  const foot = onFoot();
  // (on a tall phone screen the view is far wider than the cast is long, and he would stand under the buttons along
  // the bottom: there he is kept a sixth of the way up the screen)
  const wide = (SIDE * high) / camera.aspect;
  const behind = Math.max(BEHIND * high, 0.34 * wide);
  const whole = Math.max((CAST.far * VIEW + 0.8 + behind) / 2, wide);
  let wantHalf = whole, wantSide = 0, wantAhead = 0, wantLow = foot ? 1 : 0, wantYaw = 0;
  if (fighting && s.target) {
    wantYaw = foot ? 0 : s.aim;
    wantLow = 1;
    // the fish in the turned view: how far up it and how far across
    const rx = sx(s.target.x) - ax, rz = sz(s.target.y) - az;
    const along = rx * Math.sin(wantYaw) - rz * Math.cos(wantYaw), across = rx * Math.cos(wantYaw) + rz * Math.sin(wantYaw);
    wantSide = across * 0.5;
    wantHalf = Math.max((along + 3.4 + behind) / 2, whole * 0.42, (Math.abs(across - wantSide) + 2.2) / camera.aspect);
  } else if (showFloat || (preview && !foot)) {
    const at = preview ? castSpot(s, preview.power, preview.aim) : s.land;
    const dx = sx(at.x) - ax, dz = sz(at.y) - az;
    if (foot) {
      wantSide = dx * 0.35;
      wantHalf = Math.max((-dz + 5 + behind) / 2, whole * 0.62, (Math.abs(dx - wantSide) + 3) / camera.aspect);
    } else {
      wantSide = dx / 2;
      wantAhead = -dz / 2;
      wantHalf = Math.max(Math.abs(dz) / 2 + 3 * high, whole * (preview ? 1 : 0.62), (Math.abs(dx) / 2 + 3 * high) / camera.aspect);
    }
  }
  // under way the view stands higher, to see where he is going; stopped, it comes back in to fish
  const way = Math.min(1, going / trip(save.trip ?? 'beach').speed);
  if (!fighting && !showFloat) wantHalf *= 1 + (foot ? 0.18 : 0.42) * way;
  // (a big fish can run three casts out: the view goes up with it, so it is never off the screen)
  wantHalf = Math.min(whole * (fighting ? 2.7 : foot ? 1.18 : 1.42), wantHalf);
  if (!camHalf) { camHalf = whole; camLow = wantLow; camSide = camAhead = 0; }
  const ease = Math.min(1, 1.8 * dt);
  camHalf += (wantHalf - camHalf) * ease;
  camSide += (wantSide - camSide) * ease;
  camAhead += (wantAhead - camAhead) * ease;
  camLow += (wantLow - camLow) * ease;
  yaw += Math.atan2(Math.sin(wantYaw - yaw), Math.cos(wantYaw - yaw)) * Math.min(1, 1.6 * dt);
  // which way is up the screen, and which is across it
  const ux = Math.sin(yaw), uz = -Math.cos(yaw), rx = Math.cos(yaw), rz = Math.sin(yaw);
  const fwd = camLow * (camHalf - behind) + camAhead;
  camAt.set(ax + rx * camSide + ux * fwd, feet, az + rz * camSide + uz * fwd);
  // the swing down for a fight: the eye goes back and down round the middle of the view, which stays where it was
  tilt += ((fighting ? 1 : 0) - tilt) * Math.min(1, 1.6 * dt);
  const lean = (tilt * tilt * (3 - 2 * tilt) * FIGHT_TILT * Math.PI) / 180;
  const far = camHalf / Math.tan((TOP_FOV * Math.PI) / 360);
  camera.up.set(ux, 0, uz);
  camera.position.set(camAt.x - ux * far * Math.sin(lean), feet + far * Math.cos(lean), camAt.z - uz * far * Math.sin(lean));
  camera.lookAt(camAt);
  if (shake > 0.01) {
    const k = shake * shake * 0.2 * high;
    camera.position.x += Math.sin(time * 61) * k;
    camera.position.z += Math.cos(time * 53) * k;
  }
  shake *= Math.exp(-4.2 * dt);
  mapFrame();
  chumFrame(s.chum ? s.chum.t : 0);
  if (landing) landingFrame(landing, dt, feet);

  // the words and the dials
  const [msg, tone] = words();
  hud.message(hud.busy ? '' : msg, tone);
  hud.strain(fighting, s.fight?.tension ?? 0, s.fight?.dist ?? 0, s.fight?.landable ? s.fight.maxDist : 0, (s.fight?.over ?? 0) > 0);
  // a fish that lunges again in the middle of a run is felt, the same as the start of one (only smaller)
  if (s.fight) {
    if (s.fight.mood === 'run' && s.fight.kick < lastKick && s.fight.kick < 0.2 && !events.includes('run')) {
      shake = Math.max(shake, 0.25 + 0.35 * s.fight.strength * s.fight.kickSize);
      if (s.target) splash(sx(s.target.x), sz(s.target.y), 0.7);
    }
    lastKick = s.fight.kick;
  }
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

// for the checks: lets a script read the game and drive it
(window as unknown as { __game: unknown }).__game = {
  session, save, world, camera, card, frame,
  landing: () => !!landing,
  landingTime: () => landing?.t ?? 0,
  view: () => ({ half: camHalf, yaw, at: { x: camAt.x / VIEW, y: -camAt.z / VIEW }, scale: VIEW, drawn: inSight.size }),
  /** Where a place of the rules is on the screen, in CSS pixels (for a scripted pointer). */
  screen: (x: number, y: number) => {
    const v = new THREE.Vector3(sx(x), 0, sz(y)).project(camera);
    const r = canvas.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  },
  pullFull,
  reset: () => { try { localStorage.removeItem(SAVE_KEY); } catch { /* nothing to clear */ } },
};
