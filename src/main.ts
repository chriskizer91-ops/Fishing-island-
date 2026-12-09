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
import { disposeFish, fishLength, fishModel, prepareFish, wiggle } from './view/models';
import { place } from './game/places';
import { CHUM, NO_INPUT, buyRod, flyTime, goTrip, newSave, newSession, stepSession, travel, type Input, type Landed, type Save, type Session } from './game/session';
import { trip, type TripId } from './game/trips';
import { createAngler, createBoat, createFloat, createLine, createRowBoat, createYacht, type Boat } from './props';
import { createRod, type RodModel } from './props/rod';
import { Hud, type Tone } from './ui/hud';
import { CardView } from './view/card';
import { SwimmerViews, classId, hasModel, realLength, topLength } from './view/swimmers';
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
// splashes: rings that spread and fade
const splashes: { mesh: THREE.Mesh; age: number }[] = [];
const splashGeo = new THREE.RingGeometry(0.82, 1, 32);
world.scene.add(ring, aimLine);
function splash(x: number, z: number, size = 1): void {
  const mesh = new THREE.Mesh(splashGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, world.waterHeight(x, z) + 0.03, z);
  mesh.scale.setScalar(0.3 * size);
  mesh.userData.size = size;
  world.scene.add(mesh);
  splashes.push({ mesh, age: 0 });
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
    boat = from === 'rowboat' ? createRowBoat() : from === 'yacht' ? createYacht() : createBoat('sloop');
    boat.group.scale.setScalar(ANGLER_SIZE);
    world.scene.add(boat.group);
  }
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
  /** Where on the water it thrashes, and how far out that is. */
  at: THREE.Vector3;
  spin: number;
  nextSplash: number;
}
let landing: Landing | null = null;
let eyeZ = 0.5;
/** Seconds of thrashing, then seconds of lifting it out. */
const THRASH = 2.4;
const LIFT = 1.0;
const HOLD = 1.1;
const handRods = new Map<string, RodModel>();
let handRod: RodModel | null = null;
// spray: white drops thrown up by the tail
const DROPS = 140;
const dropPos = new Float32Array(DROPS * 3).fill(-999);
const dropVel = new Float32Array(DROPS * 3);
const dropGeo = new THREE.BufferGeometry();
dropGeo.setAttribute('position', new THREE.BufferAttribute(dropPos, 3));
const drops = new THREE.Points(dropGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.03, transparent: true, opacity: 0.9, depthWrite: false }));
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
  // his eyes: on a boat he leans out over the side
  eyeZ = boat ? -0.4 : 0.5;
  closeCam.position.set(0, feet + 1.62, eyeZ);
  // out over the first water he can see in front of him (past the sand, or past the side of the boat), far enough to see the whole fish
  let out = 1.2;
  while (out < 9 && world.groundHeight(0.2, -out) !== null) out += 0.25;
  if (boat) {
    boat.group.updateWorldMatrix(true, true);
    for (; out < 9; out += 0.25) {
      // (clear to either side as well, so the fish is not behind a rail)
      let clear = true;
      for (const side of [-0.45, 0.2, 0.85]) {
        tmp.set(side, world.waterHeight(side, -out), -out).sub(closeCam.position);
        const far = tmp.length();
        ray.set(closeCam.position, tmp.normalize());
        ray.far = far;
        if (ray.intersectObject(boat.group, true).length) clear = false;
      }
      if (clear) break;
    }
    ray.far = Infinity;
  }
  out += 0.35 + Math.min(1.6, length * 0.55);
  landing = { t: 0, landed, obj, length, model: fishLength(fish.species, cls), at: new THREE.Vector3(0.2, 0, -out), spin: Math.random() * 6, nextSplash: 0 };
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
  drops.visible = true;
}
function endLanding(): void {
  if (!landing) return;
  const done = landing;
  landing = null;
  world.scene.remove(done.obj);
  disposeFish(done.obj);
  if (handRod) world.scene.remove(handRod.group);
  drops.visible = false;
  dropPos.fill(-999);
  sounds.chime(done.landed.card.newSpecies || done.landed.card.newClass);
  hud.card(done.landed);
  void card.show(done.landed.fish);
}
const fishTurn = new THREE.Euler(), fishHeld = new THREE.Quaternion();
const lookAt = new THREE.Vector3(), rodX = new THREE.Vector3(), rodY = new THREE.Vector3(), rodZ = new THREE.Vector3(), rodBasis = new THREE.Matrix4();
function landingFrame(l: Landing, dt: number, feet: number): void {
  l.t += dt;
  const L = l.length;
  const lift = Math.max(0, Math.min(1, (l.t - THRASH) / LIFT));
  const up = lift * lift * (3 - 2 * lift);
  const calm = 1 - up;
  // thrashing: round and round on the spot, rolling onto its side and back
  l.spin += dt * (2.6 + 1.4 * Math.sin(l.t * 3.1)) * calm;
  const r = (0.12 + 0.22 * L) * calm;
  const wx = l.at.x + Math.cos(l.spin) * r, wz = l.at.z + Math.sin(l.spin) * r * 0.7;
  const wy = world.waterHeight(wx, wz);
  const eye = closeCam.position;
  eye.set(Math.sin(l.t * 9) * 0.012 * calm, feet + 1.62 + Math.sin(l.t * 7.3) * 0.008 * calm, eyeZ);
  // lifted out: held up in front of his eyes, side on, head to the left, back uppermost
  const reach = Math.max(0.85, L * 1.15);
  const hx = 0, hy = eye.y - 0.3 - reach * 0.62, hz = eye.z - reach * 0.78;
  l.obj.position.set(wx + (hx - wx) * up, wy - (0.03 + 0.07 * L) * calm + (hy - wy) * up, wz + (hz - wz) * up);
  const heading = -(l.spin + Math.PI / 2);
  l.obj.quaternion.setFromEuler(fishTurn.set(Math.sin(l.t * 2.3 + 1) * 1.1 * calm, heading, 0, 'YXZ'));
  if (up > 0) {
    rodZ.set(0, eye.y - hy, eye.z - hz).normalize().negate(); // the flank away from him is the one that faces away
    rodX.set(-1, 0, 0);
    rodY.crossVectors(rodZ, rodX).normalize();
    rodBasis.makeBasis(rodX, rodY, rodZ);
    l.obj.quaternion.slerp(fishHeld.setFromRotationMatrix(rodBasis), up);
  }
  l.obj.scale.setScalar(L / l.model);
  wiggle(l.obj, time, 1 - 0.55 * up);
  // water thrown about
  if (l.t > l.nextSplash && lift <= 0) {
    l.nextSplash = l.t + 0.16 + Math.random() * 0.28;
    const size = 0.5 + Math.min(2.2, L * 0.9);
    splash(wx, wz, size * (0.5 + Math.random() * 0.5));
    spray(wx, wy, wz, 10 + Math.floor(Math.min(26, L * 14)), 0.55 + Math.min(1.1, L * 0.45));
    if (Math.random() < 0.6) sounds.splash(0.5 + Math.random() * 0.5);
  }
  if (lift > 0 && l.nextSplash < 1e8) {
    l.nextSplash = 1e9;
    splash(wx, wz, 1.4 + L * 0.5);
    spray(wx, wy, wz, 50, 1 + Math.min(0.8, L * 0.3));
    sounds.splash(1.2);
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
  lookAt.lerp(l.obj.position, l.t < 0.1 ? 1 : Math.min(1, 6 * dt));
  closeCam.lookAt(lookAt);
  // the rod in his hands, bent toward the fish, and the line to its mouth
  if (handRod) {
    const strain = (0.75 + 0.2 * Math.sin(l.t * 11)) * calm + 0.35 * up;
    rodX.set(-0.1, 0.42, -1).normalize();
    rodY.copy(l.obj.position).sub(eye).normalize().negate();
    rodY.addScaledVector(rodX, -rodY.dot(rodX)).normalize();
    rodZ.crossVectors(rodX, rodY).normalize();
    rodBasis.makeBasis(rodX, rodY, rodZ);
    handRod.group.quaternion.setFromRotationMatrix(rodBasis);
    handRod.group.position.set(eye.x + 0.3, eye.y - 0.42, eye.z - 0.3).addScaledVector(rodX, -handRod.gripX);
    handRod.setBend(strain);
    handRod.group.updateWorldMatrix(true, false);
    handRod.tipLocal(tip).applyMatrix4(handRod.group.matrixWorld);
    const m = l.obj.userData.mouth as THREE.Vector3 | undefined;
    end.copy(m ?? end.set(0, 0, 0));
    l.obj.updateWorldMatrix(true, false);
    l.obj.localToWorld(end);
    line.setVisible(true);
    line.set(tip, end, strain);
  }
  if (l.t >= THRASH + LIFT + HOLD) endLanding();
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
let camHalf = 0, camX = 0;
// the float's shadow on the water while it flies: how high it is shows in how far the shadow stands off
const shade = new THREE.Mesh(new THREE.CircleGeometry(0.22, 20), new THREE.MeshBasicMaterial({ color: 0x06202a, transparent: true, opacity: 0.4, depthWrite: false }));
shade.rotation.x = -Math.PI / 2;
shade.renderOrder = 7;
shade.visible = false;
world.scene.add(shade);
float.group.scale.setScalar(1.3);

function words(): [string, Tone] {
  const s = session, f = s.fight;
  if (landing) return ['Got it!', 'safe'];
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
  time += dt;
  nudge = Math.max(0, nudge - dt);
  const s = session;
  const before = s.phase;
  // the landing plays out on its own; a press skips it
  // (not in its first moment: a hand still working the reel when the fish comes in must not skip it)
  if (landing && pressed && landing.t > 0.9) endLanding();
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
    else if (e === 'hooked') sounds.strike();
    else if (e === 'run' && s.target) {
      // a strong fish comes clear of the water when it runs; a weak one only boils at the surface
      if (s.fight && s.fight.strength > 0.45 && Math.random() < 0.75) swimmers.leap(s.target.fish.id);
      else splash(sx(s.target.x), sz(s.target.y), 1.2);
      sounds.run();
      sounds.splash(1);
    } else if (e === 'chum' && s.chum) {
      chumAt.set(sx(s.chum.x), 0, sz(s.chum.y));
      for (let i = 0; i < 4; i++) splash(chumAt.x + (Math.random() - 0.5) * 1.4, chumAt.z + (Math.random() - 0.5) * 1.4, 0.25 + Math.random() * 0.2);
      sounds.splash(0.5);
    }
    else if (e === 'snapped' || e === 'spooled') sounds.snap();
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
  swimmers.sync(s.swimmers, time, (x, z) => world.waterHeight(x, z), null, { spread: VIEW, dt, floor: (x, z) => world.groundHeight(x, z) });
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
    const k = sp.age / 1.1;
    sp.mesh.scale.setScalar((0.3 + 2.2 * k) * (sp.mesh.userData.size as number));
    (sp.mesh.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - k);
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
  chumFrame(s.chum ? s.chum.t : 0);
  if (landing) landingFrame(landing, dt, feet);

  // the words and the dials
  const [msg, tone] = words();
  hud.message(hud.busy ? '' : msg, tone);
  hud.strain(fighting, s.fight?.tension ?? 0, s.fight?.dist ?? 0);
  hud.reel(s.reel, s.phase === 'fight');
  hud.actionLabel(landing ? 'Skip' : ACTION[s.phase]);
  hud.chum(!landing && (s.phase === 'aim' || s.phase === 'charge'), s.chumWait);
  card.update(dt);
  sounds.update(dt, fighting ? s.reel : 0, fighting ? s.fight?.tension ?? 0 : 0);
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
  /** Where a place of the rules is on the screen, in CSS pixels (for a scripted pointer). */
  screen: (x: number, y: number) => {
    const v = new THREE.Vector3(sx(x), 0, sz(y)).project(camera);
    const r = canvas.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  },
  pullFull,
  reset: () => { try { localStorage.removeItem(SAVE_KEY); } catch { /* nothing to clear */ } },
};
