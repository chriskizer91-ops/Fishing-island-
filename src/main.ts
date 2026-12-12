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
import { createAngler, createFloat, createLine, createRowBoat, createSailboat, createYacht, type Boat } from './props';
import { createCatchRail, createHand, createRockField, createShoal } from './props/closeup';
import { ARM_LENGTH, createCatchHand, createRodHand } from './props/catchHand';
import { createRod, type RodModel } from './props/rod';
import { Hud, type Tone } from './ui/hud';
import { CardView } from './view/card';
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
const rippleGeo = new THREE.RingGeometry(0.955, 1, 48);
const foamGeo = new THREE.CircleGeometry(1, 24);
/**
 * White water as it really is: not a white disc but a lace of bubbles, thick in the middle and breaking up into
 * scattered bubbles and holes toward its edge.
 */
const foamMap = ((): THREE.Texture | null => {
  if (typeof document === 'undefined') return null;
  const n = 256, c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d');
  if (!g) return null;
  let seed = 4242;
  const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.clearRect(0, 0, n, n);
  for (let i = 0; i < 900; i++) {
    // (more and bigger bubbles toward the middle)
    const a = rnd() * Math.PI * 2, d = Math.pow(rnd(), 0.7) * 0.48;
    const x = n / 2 + Math.cos(a) * d * n, y = n / 2 + Math.sin(a) * d * n;
    const r = (1.5 + rnd() * 7) * (1.1 - d * 1.4);
    if (r <= 0.4) continue;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = `rgba(255,255,255,${(0.25 + rnd() * 0.5) * (1 - d * 1.5)})`;
    g.fill();
    // (a bubble is a ring: brighter at its rim)
    g.lineWidth = 0.8;
    g.strokeStyle = `rgba(255,255,255,${0.6 * (1 - d * 1.6)})`;
    g.stroke();
  }
  // holes punched through it, so it is a lace and not a patch
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 140; i++) {
    g.beginPath();
    g.arc(rnd() * n, rnd() * n, 2 + rnd() * 9, 0, Math.PI * 2);
    g.fillStyle = `rgba(0,0,0,${0.4 + rnd() * 0.5})`;
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
/**
 * Close up a ring of water is not a drawn white line: it is a soft swell, lit along its crest and fading out to
 * either side. `inner` is where the band starts, as a share of its radius.
 */
function softRing(inner: number): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const n = 256, c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d');
  if (!g) return null;
  const grad = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  const mid = (inner + 1) / 2;
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(Math.max(0, inner - 0.04), 'rgba(255,255,255,0)');
  grad.addColorStop(mid, 'rgba(255,255,255,1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, n, n);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const discGeo = new THREE.CircleGeometry(1, 64);
const splashSoft = softRing(0.72), rippleSoft = softRing(0.9);
world.scene.add(ring, aimLine);
function onSurface(geo: THREE.BufferGeometry, x: number, z: number, alpha: number, size: number): THREE.Mesh {
  // (in the close view the rings are soft swells on a disc rather than hard-edged bands)
  let map: THREE.Texture | null = geo === foamGeo ? foamMap : null;
  if (landing && geo === splashGeo && splashSoft) { geo = discGeo; map = splashSoft; }
  if (landing && geo === rippleGeo && rippleSoft) { geo = discGeo; map = rippleSoft; }
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: alpha, depthWrite: false, side: THREE.DoubleSide, map }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, world.waterHeight(x, z) + 0.03, z);
  mesh.scale.setScalar(size); // (its size from the first frame it is drawn)
  world.scene.add(mesh);
  return mesh;
}
function splash(x: number, z: number, size = 1): void {
  // (fainter in the close view, where a hard white ring looks drawn on)
  const a = landing ? 0.2 : 0.8;
  splashes.push({ mesh: onSurface(splashGeo, x, z, a, 0.3 * size), age: 0, life: 1.1, from: 0.3 * size, to: 2.5 * size, alpha: a });
}
/** A thin ring that spreads wide and slowly: the rings round a fish thrashing at the surface. */
function ripple(x: number, z: number, size: number): void {
  // (fainter in the close view, where a hard white ring looks drawn on)
  const a = landing ? 0.09 : 0.34;
  splashes.push({ mesh: onSurface(rippleGeo, x, z, a, 0.25 * size), age: 0, life: 2.6, from: 0.25 * size, to: 3.4 * size, alpha: a });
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
  out: boolean;
  /** Whether the hand's grip on this fish has been worked out. */
  gripped: boolean;
  /**
   * Held up, it hangs from his hand by the jaw and swings: tail up and down (pitch), out and back (yaw) and
   * rolled about its length (roll), each a stiff, damped spring, in radians and radians a second.
   */
  swing: { p: number; pv: number; y: number; yv: number; r: number; rv: number };
  /** Where his hand is (the mouth), last frame and how fast it moved: its pull is what sets the fish swinging. */
  pivotWas: THREE.Vector3;
  pivotVel: THREE.Vector3;
  /** When it next kicks in his hand, and how much of the kick is left (1 at its start). */
  nextKick: number;
  kick: number;
  nextDrip: number;
  /**
   * His body: how far he leans forward from the hips (radians) and about which level axis, so his arm reaches the
   * fish without stretching. The camera rides on his body (decision 37).
   */
  lean: number;
  leanAxis: THREE.Vector3;
  /** How the fish is brought to his hand, if it lies beyond his reach even leaning: drawn in, and its head lifted by the line. */
  bring: THREE.Vector3;
  headUp: number;
}
let landing: Landing | null = null;
let eyeZ = 0.5;
/**
 * The catch, in seconds, as in his video: thrashing as it is drawn in; his left hand reaching out to it from
 * REACH_AT; the thumb into its mouth and the fingers closing from GRAB_AT; lifted out from THRASH, over LIFT
 * seconds; then held up for HOLD seconds.
 */
const REACH_AT = 2.4;
const GRAB_AT = 3.4;
const THRASH = 4.0;
const LIFT = 1.0;
const HOLD = 1.6;
const handRods = new Map<string, RodModel>();
let handRod: RodModel | null = null;
// his hands, the side of the boat, and what lies under the clear water
const HAND_SIZE = 1.2;
const rightHand = createHand(1, 0.028, HAND_SIZE);
// the left hand, the one that lifts the fish: the modelled hand (decision 33), shaped a little at a time from the start
const catchHand = createCatchHand();
// the right hand on the rod: the same hand, mirrored and bare, as in his video
const rodHand = createRodHand();
const catchRail = createCatchRail();
catchRail.rotation.y = 0.22;
const shoal = createShoal();
// (rounded boulders on the floor, a few big and more small, as under the clear water in his video)
const catchRocks = createRockField();
const dressing = [rightHand.group, catchHand.group, rodHand.group, catchRail, shoal, catchRocks.group];
for (const o of dressing) {
  o.visible = false;
  world.scene.add(o);
}
/** On a boat the catch is seen from just above its side, whichever boat it is: where his feet would be for that. */
const catchFeet = (feet: number): number => (boat ? world.waterHeight(0, 0) + 0.08 : feet);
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
const drops = new THREE.Points(dropGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.028, map: new THREE.CanvasTexture(dropDot), transparent: true, opacity: 0.95, depthWrite: false }));
drops.frustumCulled = false;
drops.visible = false;
world.scene.add(drops);
let dropNext = 0;
function spray(x: number, y: number, z: number, n: number, power: number, spread = 0.15): void {
  for (let i = 0; i < n; i++) {
    const k = dropNext++ % DROPS;
    const a = Math.random() * Math.PI * 2, r = Math.random();
    dropPos[k * 3] = x + Math.cos(a) * r * spread;
    dropPos[k * 3 + 1] = y + 0.02;
    dropPos[k * 3 + 2] = z + Math.sin(a) * r * spread;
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
  landing = {
    t: 0, landed, obj, length, model: fishLength(fish.species, cls),
    at: new THREE.Vector3(0.15, 0, -out), far: new THREE.Vector3(1.0, 0, -(out + 2.1 + length * 0.7)),
    nextSplash: 0, nextRipple: 0, out: false, gripped: false,
    swing: { p: 0, pv: 0, y: 0, yv: 0, r: 0, rv: 0 }, pivotWas: new THREE.Vector3(), pivotVel: new THREE.Vector3(),
    nextKick: THRASH + LIFT + 0.2, kick: 0, nextDrip: 0,
    lean: 0, leanAxis: new THREE.Vector3(-1, 0, 0), bring: new THREE.Vector3(), headUp: 0,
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
  handRod = handRods.get(save.rod) ?? createRod(save.rod, true);
  handRods.set(save.rod, handRod);
  world.scene.add(handRod.group);
  // the scene for it: his hands; on a boat its wooden side and a pale shoal under the water; dark rocks on the bottom
  for (const o of dressing) o.visible = true;
  catchRail.visible = shoal.visible = !!boat;
  if (boat) {
    boat.group.visible = false;
    shoal.position.set(0, 0, -out - 1.5);
  }
  // (on a boat on the shoal's sand; off the beach, smaller, on the real bottom)
  catchRocks.place(0, -out - 1.5, boat ? 1 : 0.5, (x, z) => (boat ? -3.6 : (world.bottomHeight(x, z) ?? -1.5)));
  drops.visible = true;
  world.setEdgeFoam(0.2);
  world.setCloseWater(1);
  leanLimit = boat ? 0.7 : MAX_LEAN;
  // (his arms' sleeves are drawn for the first time later in the catch: their shading is made ready now, while
  // the fish is still far out, so there is no stall when his hand reaches out)
  if (catchHand.ready()) {
    catchHand.group.visible = rodHand.group.visible = true;
    void renderer.compileAsync(world.scene, closeCam).catch(() => undefined);
    catchHand.group.visible = rodHand.group.visible = false;
  }
}
function endLanding(): void {
  if (!landing) return;
  const done = landing;
  landing = null;
  world.scene.remove(done.obj);
  disposeFish(done.obj);
  if (handRod) world.scene.remove(handRod.group);
  rodHand.release();
  for (const o of dressing) o.visible = false;
  if (boat) boat.group.visible = true;
  drops.visible = false;
  world.setEdgeFoam(1);
  world.setCloseWater(0);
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
const lookAt = new THREE.Vector3(), headward = new THREE.Vector3(), rodX = new THREE.Vector3(), rodY = new THREE.Vector3(), rodZ = new THREE.Vector3(), rodBasis = new THREE.Matrix4();
const pivot = new THREE.Vector3(), pivotVel = new THREE.Vector3(), swung = new THREE.Quaternion(), swingQ = new THREE.Quaternion(), dripAt = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
/**
 * His body in the catch, from his eyes standing up straight (x to his right, y up, z back): the camera is fixed to
 * him, so when he leans over the side his view goes with him, as a camera strapped to his chest would.
 */
const HIP = new THREE.Vector3(0, -0.72, 0.1);
const LEFT_SHOULDER = new THREE.Vector3(-0.19, -0.21, 0.06), RIGHT_SHOULDER = new THREE.Vector3(0.19, -0.21, 0.06);
/** Where his elbows point: down and out to the side. */
const LEFT_ELBOW = new THREE.Vector3(-0.4, -0.95, 0.05), RIGHT_ELBOW = new THREE.Vector3(0.6, -0.75, 0.2);
/** His neck, which his head turns about; the camera is on his forehead (decision 38). */
const NECK = new THREE.Vector3(0, -0.12, 0.06);
/** Where he holds the fish's mouth up, from his eyes: close in front, to the left and below, his elbow bent (so the fish lies across in front of him). */
const HOLD_AT = new THREE.Vector3(-0.28, -0.3, -0.38);
const holdAt = new THREE.Vector3(), heldMouth = new THREE.Vector3(), neckAt = new THREE.Vector3(), lookDir = new THREE.Vector3(), headUp = new THREE.Vector3();
/**
 * The camera on his forehead: his head turns about his neck to look at `at`, so as he looks down his forehead (and
 * the camera) comes forward and down with it.
 */
function placeHead(l: Landing, at: THREE.Vector3): void {
  bodyAt(NECK, l.lean, l.leanAxis, neckAt);
  lookDir.copy(at).sub(neckAt).normalize();
  headUp.copy(UP).addScaledVector(lookDir, -lookDir.dot(UP));
  if (headUp.lengthSq() < 1e-6) headUp.set(0, 0, -1);
  headUp.normalize();
  closeCam.position.copy(neckAt).addScaledVector(headUp, 0.17).addScaledVector(lookDir, 0.1);
  // (on a boat, never down through its side)
  if (boat) closeCam.position.y = Math.max(closeCam.position.y, catchRail.position.y + 0.2);
  closeCam.lookAt(at);
}
/** His left hand at rest, down by his side, where it sets off from. */
const HAND_DOWN = new THREE.Vector3(-0.3, -0.62, -0.12), handFrom = new THREE.Vector3();
const MAX_LEAN = 1.3;
/**
 * On a boat he leans no further than his head stays behind its side, as in the video, where the rail is always
 * in the bottom of the view; he kneels instead, and the fish is brought up to the rail to meet his hand.
 */
let leanLimit = MAX_LEAN;
/** How far he sinks as he bends to reach (down on his knees at the side), in metres. */
const CROUCH = 0.5;
const upright = new THREE.Vector3(), bodyQ = new THREE.Quaternion(), leanTo = new THREE.Vector3(), wristAt = new THREE.Vector3();
const shoulderAt = new THREE.Vector3(), poleAt = new THREE.Vector3();
/** A point on his body (`offset` from his upright eyes), leaned `lean` about `axis` at the hips. */
function bodyAt(offset: THREE.Vector3, lean: number, axis: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  bodyQ.setFromAxisAngle(axis, lean);
  out.copy(offset).sub(HIP).applyQuaternion(bodyQ).add(HIP).add(upright);
  // (and the further he leans, the more he crouches, to get down to the water)
  out.y -= CROUCH * smooth(0.04, 0.6, lean);
  return out;
}
/** The level axis he leans about to bend toward `p`. */
function leanAxisTo(p: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  leanTo.copy(p).sub(upright).sub(HIP);
  leanTo.y = 0;
  if (leanTo.lengthSq() < 1e-6) leanTo.set(0, 0, -1);
  return out.crossVectors(UP, leanTo.normalize()).normalize();
}
/**
 * His left arm drawn larger than life for a fish held further out than an arm reaches (decision 34): the whole arm,
 * shoulder too, is made larger outward from his eyes, so from where he looks it is still an arm of the right size.
 */
const leftArm = (offset: THREE.Vector3, size: number): THREE.Vector3 => {
  armOffset.copy(offset).multiplyScalar(size);
  // (and for a big fish held well out, his shoulder drawn a little lower, so the arm still comes up to it from below)
  armOffset.y *= 1 + 0.35 * Math.max(0, size - 1.3);
  return armOffset;
};
const armOffset = new THREE.Vector3();
/** How far he must lean (about `axis`) for his left shoulder to be within `reach` of `p`. */
function leanFor(p: THREE.Vector3, reach: number, axis: THREE.Vector3, size: number): number {
  const most = mostLean(size);
  let was = bodyAt(leftArm(LEFT_SHOULDER, size), 0, axis, shoulderAt).distanceTo(p) - reach;
  if (was <= 0) return 0;
  for (let k = 1; k <= 30; k++) {
    const a = (most * k) / 30;
    const now = bodyAt(leftArm(LEFT_SHOULDER, size), a, axis, shoulderAt).distanceTo(p) - reach;
    if (now <= 0) return a - (most / 30) * (now / (now - was));
    was = now;
  }
  return most;
}
/**
 * How far over he may lean for a fish whose arm is drawn `size` times life: less for a giant, or his view would
 * be pressed up against its head; that fish is brought further in to him instead.
 */
const mostLean = (size: number): number => leanLimit * Math.min(1, 1.4 / size);
/** The underside of a fish in its own frame, measured once per model: where water runs off it. */
function bellyOf(obj: THREE.Object3D): THREE.Box3 {
  let b = obj.userData.belly as THREE.Box3 | undefined;
  if (!b) {
    b = new THREE.Box3();
    obj.traverse((o) => {
      const g = (o as THREE.Mesh).geometry;
      if (!g) return;
      if (!g.boundingBox) g.computeBoundingBox();
      b!.union(g.boundingBox!);
    });
    obj.userData.belly = b;
  }
  return b;
}
/** A fish out of the water looks wet: glossier skin, more so just after it comes out. */
function wetSkin(obj: THREE.Object3D, wet: number): void {
  obj.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!m || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
    const dry = (m.userData.dry ??= m.roughness) as number;
    m.roughness = dry * (1 - 0.45 * wet);
  });
}
const handAt = new THREE.Vector3(), handAxis = new THREE.Vector3(), elbow = new THREE.Vector3(), mouthAt = new THREE.Vector3(), fishUp = new THREE.Vector3();
function landingFrame(l: Landing, dt: number, feet: number): void {
  l.t += dt;
  const t = l.t, L = l.length;
  const base = catchFeet(feet);
  const up = smooth(THRASH, THRASH + LIFT, t);
  const calm = 1 - up;
  const come = smooth(0.8, 2.7, t); // drawn in to the side
  const turn = smooth(2.4, 3.3, t); // swung round to lie along it, head to the left
  const reach = smooth(REACH_AT, GRAB_AT, t); // his left hand goes out to it
  const grab = smooth(GRAB_AT, THRASH, t); // his thumb into its mouth, his fingers round under its head
  const wild = (1 - 0.75 * turn) * calm * (1 - 0.6 * grab); // how hard it thrashes
  const isFlat = !!l.obj.userData.flat;
  // in the water: thrashing far out, then swimming in against the line with its head swinging, then turned alongside
  const weave = (Math.sin(t * 3.3) * 0.5 * (1 - come) + Math.sin(t * 5.1 + 1) * 0.1 * (1 - turn)) * (0.5 + 0.3 * L);
  const wx = l.far.x + (l.at.x - l.far.x) * come + weave;
  const wz = l.far.z + (l.at.z - l.far.z) * come + Math.cos(t * 2.7) * 0.25 * (1 - come);
  const wy = world.waterHeight(wx, wz);
  const heading = 0.5 - (Math.PI / 2 + 0.5) * smooth(0.4, 1.3, t) - (Math.PI / 2) * turn + Math.sin(t * 6.2) * 0.55 * wild;
  const roll = (Math.sin(t * 2.6 + 1) * 1.0 * wild + 0.5 * turn * calm) * (isFlat ? 0.15 : 1);
  const eye = upright;
  eye.set(Math.sin(t * 9) * 0.012 * calm, base + 1.62 + Math.sin(t * 7.3) * 0.008 * calm, eyeZ);
  // lifted out: held up in front of him, side on, head to the left, back uppermost. His hand (its mouth) is close in
  // front of him, a little left and below his eyes, where an arm bent at the elbow holds it, as in the video
  // (decision 38). A fish too big to see whole that close is held further out, and his arm drawn larger to reach it.
  // (on a narrow phone screen further out still, so his hand and its head both show)
  const holdSize = Math.min(3.2, Math.max(1, 0.85 * L) * (closeCam.aspect < 0.8 ? 1.5 : 1));
  rodZ.copy(HOLD_AT).setX(0).normalize(); // (the way from him to it, side on to him)
  rodX.set(-1, 0.1, 0).normalize(); // (hanging a little by the jaw: the tail lower than the head)
  rodY.crossVectors(rodZ, rodX).normalize();
  rodZ.crossVectors(rodX, rodY).normalize();
  rodBasis.makeBasis(rodX, rodY, rodZ);
  fishHeld.setFromRotationMatrix(rodBasis);
  // (held from his body, so as he straightens up after the lift it comes up with him)
  bodyAt(holdAt.copy(HOLD_AT).multiplyScalar(holdSize), l.lean, l.leanAxis, holdAt);
  holdAt.y = Math.max(holdAt.y, wy + 0.3 + 0.12 * L);
  // (the fish's middle, from where its mouth is held)
  heldMouth.copy((l.obj.userData.mouth as THREE.Vector3 | undefined) ?? heldMouth.set(0, 0, 0)).multiplyScalar(L / l.model).applyQuaternion(fishHeld);
  const hx = holdAt.x - heldMouth.x, hy = holdAt.y - heldMouth.y, hz = holdAt.z - heldMouth.z;
  // (held still, his head still drifts a little, as a hand-held camera does: breathing, and the boat under him)
  eye.x += (Math.sin(t * 0.83) * 0.006 + Math.sin(t * 1.9 + 2) * 0.0025) * up;
  eye.y += (Math.sin(t * 1.17 + 0.5) * 0.005 + Math.sin(t * 2.6) * 0.002) * up;
  // (brought in to his hand if it is beyond his reach: drawn to the side, its head lifted on the line)
  const brought = smooth(REACH_AT, GRAB_AT + 0.1, t);
  const bx = wx + l.bring.x * brought, by = wy + l.bring.y * brought, bz = wz + l.bring.z * brought;
  l.obj.position.set(bx + (hx - bx) * up, by - (0.03 + 0.07 * L) * calm * (1 - 0.45 * grab) * (1 - brought * Math.min(1, l.headUp * 3)) + Math.sin(t * 7) * 0.03 * wild + (hy - by) * up, bz + (hz - bz) * up);
  l.obj.quaternion.setFromEuler(fishTurn.set(roll, heading, l.headUp * brought, 'YXZ'));
  if (up > 0) l.obj.quaternion.slerp(fishHeld, up);
  l.obj.scale.setScalar(L / l.model);
  // Held, it hangs from his hand by the jaw: the hand's pull as it lifts makes the tail drag behind and swing, and
  // now and then it kicks. The swing turns it about his hand (the mouth), so the grip stays where it is.
  let kick = 0;
  if (up > 0) {
    l.obj.updateWorldMatrix(false, false);
    pivot.copy((l.obj.userData.mouth as THREE.Vector3 | undefined) ?? pivot.set(0, 0, 0));
    l.obj.localToWorld(pivot);
    const sw = l.swing;
    const step = Math.max(1e-4, dt);
    pivotVel.copy(pivot).sub(l.pivotWas).divideScalar(step);
    if (!l.out) pivotVel.set(0, 0, 0);
    // (its acceleration, which the body lags behind: up pulls the tail down, toward him swings it back)
    const ay = (pivotVel.y - l.pivotVel.y) / step, az = (pivotVel.z - l.pivotVel.z) / step;
    l.pivotWas.copy(pivot);
    l.pivotVel.copy(pivotVel);
    // (a longer fish swings slower: like a pendulum of half its length, stiffened by the hand under its chin)
    const w = 1.6 * Math.sqrt(9.8 / Math.max(0.15, 0.5 * L)), damp = 2 * 0.22 * w;
    const lag = Math.min(1, dt * 60) * 1.5 / Math.max(0.3, L);
    if (t > l.nextKick && up > 0.85) {
      // a kick: the body bends hard, the tail slaps out and round, and it rolls in his hand
      l.nextKick = t + 0.55 + Math.random() * 0.8;
      l.kick = 1;
      // (a big, heavy fish can barely swing itself about in his hand: it shudders more than it swings)
      const side = Math.random() < 0.5 ? -1 : 1, heavy = Math.min(1.2, 0.9 / Math.max(0.4, L));
      sw.yv += side * (2.2 + Math.random() * 1.4) * heavy;
      sw.pv -= (1.2 + Math.random()) * heavy;
      sw.rv += -side * (1.5 + Math.random()) * heavy;
      if (Math.random() < 0.6) sounds.splash(0.15 + 0.15 * Math.random());
    }
    const most = Math.min(1, 1.1 / Math.max(0.4, L));
    for (let left = dt; left > 1e-6; ) {
      const h = Math.min(left, 1 / 120);
      left -= h;
      sw.pv += (-w * w * sw.p - damp * sw.pv + Math.max(-40, Math.min(40, ay)) * lag * (h / Math.max(1e-4, dt))) * h;
      sw.yv += (-w * w * sw.y - damp * sw.yv + Math.max(-40, Math.min(40, az)) * lag * (h / Math.max(1e-4, dt))) * h;
      sw.rv += (-w * w * 0.8 * sw.r - damp * 1.4 * sw.rv) * h;
      sw.p = Math.max(-0.5 * most, Math.min(0.55 * most, sw.p + sw.pv * h));
      sw.y = Math.max(-0.6 * most, Math.min(0.6 * most, sw.y + sw.yv * h));
      sw.r = Math.max(-0.5 * most, Math.min(0.5 * most, sw.r + sw.rv * h));
    }
    l.kick = Math.max(0, l.kick - dt / 0.45);
    kick = l.kick * l.kick;
    // (turned about his hand: pitch about the line from him through it, yaw about straight up, roll about its length)
    tmp.set(1, 0, 0).applyQuaternion(l.obj.quaternion); // its length, head to tail is -x
    swung.setFromAxisAngle(UP, sw.y * up);
    swingQ.setFromAxisAngle(rodZ, sw.p * up);
    swung.multiply(swingQ);
    swingQ.setFromAxisAngle(tmp, sw.r * up);
    swung.multiply(swingQ);
    // (and his hand gives a little as it kicks)
    pivotVel.set(Math.sin(t * 19) * 0.012, Math.sin(t * 23 + 1) * 0.01, 0).multiplyScalar(kick);
    l.obj.position.sub(pivot).applyQuaternion(swung).add(pivot).add(pivotVel);
    l.obj.quaternion.premultiply(swung);
    l.obj.updateWorldMatrix(false, false);
  }
  wetSkin(l.obj, up * (1 - 0.4 * smooth(THRASH + LIFT, THRASH + LIFT + HOLD, t)));
  // the hand's grip on it, worked out once, as the hand sets off (in the fish's own frame, so it goes where the fish goes)
  if (!l.gripped && t >= REACH_AT && catchHand.ready()) {
    // (drawn as large as a hand at arm's length would look where the fish is held up)
    // (and long enough that his elbow is bent, dropped below, and his forearm comes up under the fish, as in the video)
    catchHand.gripOn(l.obj, holdSize);
    l.gripped = true;
    // can he reach its mouth, leaning right over? If not, it is drawn in to the side, and its head lifted on the line
    // (where its mouth will be once it lies alongside, head to the left: it is still turning now)
    const mouthAhead = ((l.obj.userData.mouth as THREE.Vector3 | undefined)?.x ?? 0.5 * l.model) * (L / l.model);
    mouthAt.set(l.at.x - mouthAhead, world.waterHeight(l.at.x - mouthAhead, l.at.z) - 0.04, l.at.z);
    const reachIt = 0.95 * catchHand.reach();
    const size = catchHand.reach() / ARM_LENGTH;
    bodyAt(leftArm(LEFT_SHOULDER, size), Math.min(1.1, mostLean(size)), leanAxisTo(mouthAt, tmp), shoulderAt);
    const excess = shoulderAt.distanceTo(mouthAt) - reachIt;
    if (excess > 0) {
      // (on a boat up to its side; off the beach only a little, or it would be on the sand)
      const room = Math.max(0, boat ? eyeZ - 0.75 - mouthAt.z : Math.min(0.3, eyeZ - 0.9 - mouthAt.z));
      const dz = Math.min(room, excess * 1.2);
      const across = Math.hypot(shoulderAt.x - mouthAt.x, shoulderAt.z - mouthAt.z - dz);
      const dy = Math.max(0, shoulderAt.y - mouthAt.y - Math.sqrt(Math.max(0, reachIt * reachIt - across * across)));
      // (its head comes up first, tail still in the water; what that cannot do, the line lifts it all)
      l.headUp = Math.asin(Math.min(0.6, dy / Math.max(0.1, 0.5 * L)));
      l.bring.set(0, Math.max(0, dy - 0.5 * L * Math.sin(l.headUp)), dz);
    }
  }
  wiggle(l.obj, time, (0.5 + 0.7 * wild) * (1 - 0.5 * up) + 0.95 * kick);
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
  if (up > 0.3 && t > l.nextDrip) {
    // water running off it: off its belly, fins and tail, streaming at first and slowing to drips
    const dry = smooth(THRASH + LIFT, THRASH + LIFT + HOLD, t);
    l.nextDrip = t + 0.025 + 0.11 * dry;
    const b = bellyOf(l.obj);
    const u = Math.random();
    // (more of it off the tail end, which hangs lowest)
    dripAt.set(b.max.x - (b.max.x - b.min.x) * (0.2 + 0.8 * Math.sqrt(u)), b.min.y * (0.55 + 0.4 * Math.random()), (Math.random() - 0.5) * 0.3 * (b.max.z - b.min.z));
    l.obj.localToWorld(dripAt);
    spray(dripAt.x, dripAt.y - 0.02, dripAt.z, 1 + (dry < 0.3 ? 1 : 0), 0.025, 0.015);
    if (Math.random() < 0.12) ripple(dripAt.x, dripAt.z, 0.06 + Math.random() * 0.08);
  }
  if (kick > 0.6 && t > l.nextSplash) {
    // a kick throws water off its tail
    l.nextSplash = t + 0.05;
    dripAt.set(bellyOf(l.obj).min.x * 0.9, 0, 0);
    l.obj.localToWorld(dripAt);
    spray(dripAt.x, dripAt.y - 0.02, dripAt.z, 4, 0.35 + 0.2 * L, 0.05);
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
  if (boat) catchRail.position.set(0.4, base + 0.54, eyeZ - 0.5);
  // where its mouth is, and which way is across it
  l.obj.updateWorldMatrix(true, false);
  const m = l.obj.userData.mouth as THREE.Vector3 | undefined;
  mouthAt.copy(m ?? mouthAt.set(0, 0, 0));
  l.obj.localToWorld(mouthAt);
  // his eyes follow the fish, toward its head, where his hand goes (more so on a narrow phone screen, which cannot
  // show the whole of a big fish)
  headward.copy(l.obj.position).lerp(mouthAt, closeCam.aspect < 0.8 ? 0.6 : 0.3);
  lookAt.lerp(headward, t < 0.1 ? 1 : Math.min(1, 6 * dt));
  // his view rides on his body: leaned as far as last frame, until his hand says how far now
  placeHead(l, lookAt);
  // the left hand: out to the fish, the thumb into its mouth, and on it as it is lifted (src/props/catchHand.ts)
  l.obj.updateMatrixWorld(true);
  catchHand.update({ fish: l.obj, reach: l.gripped ? Math.min(1, Math.max(0, (t - REACH_AT) / (GRAB_AT - REACH_AT))) : 0, grab: Math.min(1, Math.max(0, (t - GRAB_AT) / (THRASH - GRAB_AT))), eye: closeCam, from: bodyAt(leftArm(HAND_DOWN, catchHand.reach() / ARM_LENGTH), l.lean, l.leanAxis, handFrom) });
  // he leans over as far as his arm needs to reach his hand, so it never stretches, and a little more as he reaches
  // out; then straightens slowly once the fish is up
  let needs = 0.18 * reach * calm;
  const armSize = catchHand.reach() / ARM_LENGTH;
  if (catchHand.wrist(wristAt)) {
    leanAxisTo(wristAt, tmp);
    l.leanAxis.lerp(tmp, Math.min(1, 6 * dt)).normalize();
    // (he starts to bend as his hand sets off, toward how far he will need to be over to take its jaw: his body
    // leads, as it does, and his view eases down rather than jumping)
    const ahead = leanFor(mouthAt, catchHand.reach() * 0.97, l.leanAxis, armSize) * smooth(0, 0.6, reach) * calm;
    needs = Math.max(needs, ahead, leanFor(wristAt, catchHand.reach() * 0.97, l.leanAxis, armSize));
  }
  l.lean = Math.max(needs, l.lean - dt * (0.5 + 0.6 * l.lean));
  placeHead(l, lookAt);
  catchHand.arm(bodyAt(leftArm(LEFT_SHOULDER, armSize), l.lean, l.leanAxis, shoulderAt), bodyAt(leftArm(LEFT_ELBOW, armSize), l.lean, l.leanAxis, poleAt));
  const cam = closeCam.position;
  // the rod in his right hand, bent toward the fish (swung off to the right as the other hand goes down), and the line to its mouth
  if (handRod) {
    const strain = (0.75 + 0.2 * Math.sin(t * 11)) * calm * (1 - 0.4 * reach) + 0.3 * up;
    // (held up: out to his right, clear of the fish in front of him)
    rodX.set(-0.1 + 0.5 * reach + 0.5 * up, 0.42 + 0.3 * reach, -1 + 0.25 * reach + 0.2 * up).normalize();
    rodY.copy(l.obj.position).sub(cam).normalize().negate();
    rodY.addScaledVector(rodX, -rodY.dot(rodX)).normalize();
    rodZ.crossVectors(rodX, rodY).normalize();
    // (rolled a little, so the reel under it hangs to the left where he can see it)
    const rollRod = 0.6 * (rodZ.x < 0 ? -1 : 1);
    rodY.multiplyScalar(Math.cos(rollRod)).addScaledVector(rodZ, Math.sin(rollRod)).normalize();
    rodZ.crossVectors(rodX, rodY).normalize();
    rodBasis.makeBasis(rodX, rodY, rodZ);
    handRod.group.quaternion.setFromRotationMatrix(rodBasis);
    // (brought up and forward as the fish is lifted, so it stays in sight at the lower right, as in the video)
    bodyAt(tmp.set(0.3 + 0.08 * reach + 0.1 * up, -0.44 + 0.08 * up, -0.34 - 0.02 * up), l.lean, l.leanAxis, handAt);
    handRod.group.position.copy(handAt).addScaledVector(rodX, -handRod.gripX);
    handRod.setBend(strain);
    handRod.group.updateWorldMatrix(true, false);
    handRod.tipLocal(tip).applyMatrix4(handRod.group.matrixWorld);
    line.setVisible(true);
    line.set(tip, mouthAt, strain);
    // (the thumb up the rod and the fingers round its near side, as in the video: tmp is the way down the rod)
    // (the modelled hand once it is made; until then the simpler one)
    if (rodHand.ready()) {
      // (the foregrip just in front of the reel: about 13 mm round on the life-size rod)
      rodHand.holdRod(handRod.group, handRod.gripX, 0.0129);
      rodHand.update(bodyAt(RIGHT_SHOULDER, l.lean, l.leanAxis, shoulderAt), bodyAt(RIGHT_ELBOW, l.lean, l.leanAxis, poleAt));
      rightHand.group.visible = false;
    } else rightHand.hold(handAt, handAxis.copy(rodX).negate(), bodyAt(tmp.set(0.58, -0.78, 0.25), l.lean, l.leanAxis, elbow));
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
  // (wide, as a camera worn on the head is: the fish held close in front still fits)
  closeCam.fov = w / h < 0.8 ? 84 : 70;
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
  // (the hideouts drawn for the view from above are left out of the close view, which has its own sea floor)
  for (const st of structures) st.view.group.visible = !landing;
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
  if (landing) landingFrame(landing, dt, feet);

  // the words and the dials
  const [msg, tone] = words();
  hud.message(hud.busy ? '' : msg, tone);
  hud.strain(fighting, s.fight?.tension ?? 0, s.fight?.dist ?? 0);
  hud.reel(s.reel, s.phase === 'fight');
  hud.actionLabel(landing ? 'Skip' : ACTION[s.phase]);
  hud.chum(!landing && (s.phase === 'aim' || s.phase === 'charge'), s.chumWait);
  card.update(dt);
  sounds.update(dt, fighting ? s.reel : landing && landing.t < REACH_AT ? 0.55 : 0, fighting ? s.fight?.tension ?? 0 : 0);
  world.render(landing ? closeCam : camera);
}

arrive();
if (!chosen) hud.choose();
fit();
hud.loaded();
let last = performance.now();
/** True while a test script steps the frames itself (to film the catch at an even pace). */
let driven = false;
function loop(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!driven) frame(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// for the checks: lets a script read the game and drive it
(window as unknown as { __game: unknown }).__game = {
  session, save, world, camera, card, frame,
  landing: () => !!landing,
  landingTime: () => landing?.t ?? 0,
  /** How his body and the fish stand in the catch (for checking): lean, the fish brought in, its head lifted. */
  landingBody: () => landing && { lean: landing.lean, bring: landing.bring.toArray(), headUp: landing.headUp, fish: landing.obj.position.toArray(), eye: closeCam.position.toArray() },
  handReady: () => catchHand.ready() && rodHand.ready(),
  /** Stop (true) or restart (false) the game's own clock, so a script can step it with `frame`. */
  drive: (on: boolean) => { driven = on; },
  /** Where a place of the rules is on the screen, in CSS pixels (for a scripted pointer). */
  screen: (x: number, y: number) => {
    const v = new THREE.Vector3(sx(x), 0, sz(y)).project(camera);
    const r = canvas.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  },
  pullFull,
  reset: () => { try { localStorage.removeItem(SAVE_KEY); } catch { /* nothing to clear */ } },
};
