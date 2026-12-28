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
import { CAST, castLanding } from './game/cast';
import { disposeFish, fishLength, fishModel, isPicture, prepareFish, releaseFish, wiggle } from './view/models';
import { paintStep } from './fish/kit';
import { PLACES, place } from './game/places';
import { CHUM, NET, NO_INPUT, OPEN_BAIT, boatHere, buyBait, buyRod, canKeep, coverNear, flyTime, goFree, goTrip, judgeBait, keepForBait, newSave, newSession, canGo, baitLeft, bringInNet, setBait, stepSession, structureOf, travel, tripOf, type Input, type Landed, type Save, type Session, type Swimmer } from './game/session';
import type { Fish } from './game/catch';
import { bestReel, newFight, type Fight } from './game/fight';
import { temperOf, type Move } from './game/temper';
import { painted, paintingMustBeDone } from './props/closeup';
import { canLand, rod as rodOf, type BoatId } from './game/tackle';
import { HOURS, SEAS, trip, type Free, type TripId } from './game/trips';
import { BAITS, bait, haulText, taste, type BaitId, type Taste } from './game/bait';
import { createCastNet } from './props/castNet';
import { OnHook } from './view/onHook';
import { PICTURES } from './view/pictures';
import { createFloat, createLine } from './props';
import { catchBoat, type CatchBoat } from './props/catchBoats';
import { FLOOR, WATERLINE } from './props/catchBoats/hull';
import { createLiveAngler } from './props/liveAngler';
import { createRod, type RodModel } from './props/rod';
import { Hud, short, type Tone } from './ui/hud';
import { CardView } from './view/card';
import { ChaseCam } from './view/chase';
import { LandingScene } from './view/landing';
import { loadFisherman } from './props/fisherman';
import { SwimmerViews, classId, hasModel, realLength, topLength } from './view/swimmers';
import { buildStructure, type StructureView } from './view/structure';
import { createWorld } from './world/world';
import { Sounds } from './audio/sounds';

// Two games are kept side by side: the open spots, where nothing is earned, and the story from the beach up.
const OPEN_KEY = 'fishing-island-save-v2', STORY_KEY = 'fishing-island-story-v1', LAST_KEY = 'fishing-island-last';
/** The saves as they were last stored, for when the browser keeps nothing. */
const kept = new Map<string, string>();
function loadSave(key: string): Save | null {
  try {
    const raw = kept.get(key) ?? localStorage.getItem(key);
    if (raw) {
      const was = JSON.parse(raw) as Save;
      // (a game kept from before there was bait gets the spot's own)
      return { ...newSave(), ...(was.trip && was.trip !== 'own' ? { hook: OPEN_BAIT[was.trip] } : {}), ...was };
    }
  } catch {
    /* no saved game, or storage is off: start fresh */
  }
  return null;
}
function storeSave(save: Save): void {
  if (!hud.chosen) return; // (only the picture behind the opening choice)
  const key = save.trip ? OPEN_KEY : STORY_KEY, text = JSON.stringify(save);
  kept.set(key, text);
  try {
    localStorage.setItem(key, text);
    localStorage.setItem(LAST_KEY, key);
  } catch {
    /* storage is off: the game still plays, it just will not remember */
  }
}

const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const world = createWorld(renderer);

// ---------------------------------------------------------------------------
// The view: from behind him, looking out over the water
// ---------------------------------------------------------------------------
/** One metre of the rules is drawn this long, so the whole cast (out to 58 m) is near enough to see the fish in it. */
let VIEW = 0.25;
/** The further out you fish, the higher the view stands and the wider the water (the owner, 2026-12-09). */
const HEIGHT: Record<BoatId, number> = { shore: 0.8, rowboat: 1, sailboat: 1.3, yacht: 1.6 };
let high = 1;
/** He, his rod and the boat are drawn this much bigger than life here (the fish have their own rule: `topLength`). */
const ANGLER_SIZE = 1.5;
/** How far in from the boat's side he stands (life size, m). */
const STAND = 0.6;
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 4000);
const chase = new ChaseCam(camera);
/** The landing's camera: the angler's own eyes. */
const closeCam = new THREE.PerspectiveCamera(60, 1, 0.05, 4000);
/** A place of the rules (x right, y out) on the water (x, z). */
const sx = (x: number): number => x * VIEW;
const sz = (y: number): number => -y * VIEW;

// (where he left off: his story, or one of the open spots; until something is chosen, the beach is behind the choice)
let lastKey: string | null = null;
try { lastKey = localStorage.getItem(LAST_KEY); } catch { /* storage is off */ }
const story = lastKey === STORY_KEY ? loadSave(STORY_KEY) : null;
const save = story ?? loadSave(OPEN_KEY) ?? newSave();
const chosen = !!story || (!!save.trip && lastKey === OPEN_KEY); // (one kept from before the story was there is asked again)
const kept0 = tripOf(save);
if (kept0) { save.place = kept0.place; save.rod = kept0.rod; }
else if (!story) { save.trip = 'beach'; save.hook = OPEN_BAIT.beach; save.place = trip('beach').place; save.rod = trip('beach').rod; }
const session: Session = newSession(save, Math.random, hasModel);

const angler = createLiveAngler(world.scene);
angler.group.scale.setScalar(ANGLER_SIZE);
const line = createLine();
const float = createFloat();
const swimmers = new SwimmerViews();
world.scene.add(angler.group, line.object, float.group, swimmers.group);
/** The boat under his feet (null = on foot). The landing shows the same one. */
let boat: CatchBoat | null = null;

// where the float will land: a ring on the water, and a dotted line showing the aim
const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.46, 40), new THREE.MeshBasicMaterial({ color: 0xff8a3c, transparent: true, opacity: 0.95, depthTest: false, side: THREE.DoubleSide }));
ring.rotation.x = -Math.PI / 2;
ring.renderOrder = 10;
const AIM_STEPS = 28;
const aimGeo = new THREE.BufferGeometry().setFromPoints(Array.from({ length: AIM_STEPS + 1 }, () => new THREE.Vector3()));
const aimLine = new THREE.Line(aimGeo, new THREE.LineDashedMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, dashSize: 0.35, gapSize: 0.5, depthWrite: false }));
aimLine.frustumCulled = false;
aimLine.renderOrder = 9;
world.scene.add(ring, aimLine);
// a green ring on the water over the fish a cast would bring (from above the fish themselves are plain to see)
const markGeo = new THREE.RingGeometry(0.9, 1, 36);
const markPool: THREE.Mesh[] = [];
/** What the player has seen this kind of fish make of the bait on the hook, or undefined if he has not tried it. */
const tasteKnown = (w: Swimmer): Taste | undefined => save.tastes[w.fish.species]?.[save.hook];
function marks(s: Session): void {
  let chosen: unknown = null;
  const p = castPreview();
  if (p) {
    const l = castLanding(p.power, p.aim);
    const j = judgeBait(s, l.x, l.y);
    // (only what he has found out: a bait this kind is known to leave gets no ring)
    if (j.fish && j.what !== 'spooked' && tasteKnown(j.fish) !== 'no') chosen = j.fish;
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
    mat.color.setHex(!canLand(save.rod, w.fish.oz) ? 0xff5a4a : tasteKnown(w) && taste(w.fish, save.hook) !== 'no' ? 0x7dff9a : 0xffc94a);
  }
}

const sounds = new Sounds();
const card = new CardView(document.getElementById('cardFish') as HTMLCanvasElement);
const hud: Hud = new Hud(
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
    // (coins may have been spent in the shop: the fish on the card can then no longer be kept)
    close: () => { if (session.landed && !landing) hud.card(session.landed, save, canKeep(session)); },
    trip: (id) => { if (toFree() && goTrip(session, id as TripId, Math.random)) { hud.chosen = true; arrive(); } },
    free: (f) => { if (toFree() && goFree(session, f, Math.random)) { hud.chosen = true; arrive(); } },
    startOver: () => {
      const now = save.trip, free = save.free;
      if (!becomes(newSave())) return;
      if (now === 'own') goFree(session, free!, Math.random);
      else if (now) goTrip(session, now, Math.random);
      else travel(session, 'home', Math.random);
      arrive();
    },
    career: () => {
      if (!becomes(loadSave(STORY_KEY) ?? newSave())) return;
      hud.chosen = true;
      travel(session, save.place, Math.random);
      arrive();
    },
    careerSoFar: (): Save | null => (save.trip || !hud.chosen ? loadSave(STORY_KEY) : save),
    setBait: (id) => {
      if (session.phase !== 'aim' && session.phase !== 'card' && session.phase !== 'lost') return;
      if (setBait(save, id as BaitId)) { sounds.click(); storeSave(save); hud.facts(save); }
    },
    buyBait: (id) => { if (buyBait(save, id as BaitId)) { sounds.click(); storeSave(save); hud.facts(save); } },
    keep: () => keepIt(),
    picture: (key) => PICTURES[key],
    idle: () => ['aim', 'card', 'lost'].includes(session.phase) && !session.net,
  },
  (species) => hasModel(species as Parameters<typeof hasModel>[0]),
);
hud.chosen = chosen;

/** The game becomes another of the kept saves (only between casts). Returns whether it did. */
function becomes(other: Save): boolean {
  if (!['aim', 'card', 'lost'].includes(session.phase)) return false;
  bringInNet(session);
  if (hud.chosen) storeSave(save);
  for (const k of Object.keys(save)) delete (save as unknown as Record<string, unknown>)[k];
  Object.assign(save, other);
  return true;
}
/** From the career to free play's own save, if he is not in it already (or has chosen nothing yet). Returns whether it can be done now. */
function toFree(): boolean {
  return !!save.trip || !hud.chosen || becomes(loadSave(OPEN_KEY) ?? newSave());
}
/** Keep the fish on the card for bait instead of selling it. */
function keepIt(): void {
  if (!keepForBait(session)) return;
  sounds.splash(0.5);
  storeSave(save);
  hud.card(session.landed, save, false);
  hud.facts(save);
}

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
  // the conditions, and (off the home island in a boat) the same water without the beach
  const own = save.trip === 'own' ? save.free ?? null : null;
  world.setTimeOfDay(HOURS.find((h) => h.id === own?.hour)?.at ?? 10.5);
  world.setSea(SEAS.find((h) => h.id === own?.sea)?.waves ?? 1);
  world.setPlace(save.place === 'home' && boatHere(save) !== 'shore' ? 'mangroves' : save.place);
  sounds.setPlace(save.place === 'lake' ? 0.25 : place(save.place).water === 'river' ? 0.5 : 1);
  boat = null;
  const from = boatHere(save);
  high = HEIGHT[from];
  VIEW = 0.25 * high;
  chase.cut();
  if (from !== 'shore') boat = catchBoat(from);
  setCloseBoat(from);
  for (const st of structures) {
    world.scene.remove(st.view.group);
    st.view.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); // (each is made for its place; their materials are shared)
  }
  structures.length = 0;
  structureOf(save).forEach((st, i) => {
    const view = buildStructure(st.kind, st.r * VIEW * STRUCTURE_SIZE, i + (save.trip && save.trip !== 'own' ? save.trip : save.place === 'home' ? 'beach' : save.place).length * 10);
    const x = sx(st.x), z = sz(st.y);
// (on the real bottom where there is one; out of its depth, on a patch of sand of its own)
    const floor = world.bottomHeight(x, z), real = floor !== null && floor > -5.2;
    view.group.position.set(x, view.floats ? 0 : real ? floor : STRUCTURE_DEEP, z);
    const bed = view.group.getObjectByName('structure:bed');
    if (bed) bed.visible = !real;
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
/** Leaning back in the harness, for as long as its button (or Shift) is held. */
let leaning = false;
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
/** Whether a pointer is on him (or on the deck round him), not on the water. */
function onHim(e: PointerEvent): boolean {
  const r = canvas.getBoundingClientRect(), at = angler.group.position;
  const p = tmp.copy(at).project(camera), px = r.left + ((p.x + 1) / 2) * r.width, foot = r.top + ((1 - p.y) / 2) * r.height;
  const q = tmp.copy(at).setY(at.y + 1.85 * ANGLER_SIZE).project(camera), head = r.top + ((1 - q.y) / 2) * r.height;
  const tall = Math.max(40, foot - head);
  return Math.abs(e.clientX - px) < tall * 0.24 && e.clientY > head - 8 && e.clientY < foot + tall * 0.2;
}
function aimAt(e: PointerEvent): void {
  const at = onWater(e) ?? tmp.copy(ray.ray.direction).multiplyScalar(200).add(ray.ray.origin); // (above the horizon: as far out as can be)
  if (at.z > -1.6 * ANGLER_SIZE) return;
  aimTo = Math.max(-CAST.maxAim, Math.min(CAST.maxAim, Math.atan2(at.x, -at.z)));
}

/**
 * The cast with a pointer: press, pull back, let go (or flick forward). How far you pull is how far the rod is
 * drawn back and how far the cast will go; a ring on the water shows where it will land. Press out on the water
 * to cast along that line, or press on him and pull like a catapult: the cast goes the opposite way.
 */
interface Pull { x0: number; y0: number; aim: number; power: number; sling: boolean }
let pull: Pull | null = null;
let castNow: { power: number; aim: number } | null = null;
let nudge = 0; // seconds left to show "pull back, then let go"
/** Pixels of pull for a full-power cast. */
const pullFull = (): number => Math.max(110, Math.min(230, canvas.clientHeight * 0.24));
function pullStart(e: PointerEvent): void {
  const at = onWater(e);
  const sling = onHim(e) || (!!at && at.z > -1.6 * ANGLER_SIZE);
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
hud.leanButton.addEventListener('pointerdown', (e) => { capture(hud.leanButton, e); leaning = true; });
for (const t of ENDS) hud.leanButton.addEventListener(t, () => { leaning = false; });
hud.leanButton.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('keydown', (e) => {
  if (e.key === 'Shift' || e.code === 'KeyF') leaning = true;
  if (hud.busy) { if (e.code === 'Escape') hud.closePanel(); return; }
  if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (!e.repeat) { if (session.phase === 'fight' && !landing) reelTo = 0; else down(); } }
  else if (e.code === 'KeyC') chumNow = true;
  else if (e.code === 'KeyN') netNow = true;
  else if (e.code === 'KeyB') { if (session.phase === 'card' && !landing) keepIt(); else if (session.phase === 'aim' && !session.net) hud.baits(); }
  else if (e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); keys.left = true; aimTo = null; }
  else if (e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); keys.right = true; aimTo = null; }
  else if (e.code === 'ArrowUp' || e.code === 'KeyW') { e.preventDefault(); if (session.phase === 'fight') reelTo = 1; }
  else if (e.code === 'ArrowDown' || e.code === 'KeyS') { e.preventDefault(); if (session.phase === 'fight') reelTo = 0; }
});
addEventListener('keyup', (e) => {
  if (e.key === 'Shift' || e.code === 'KeyF') leaning = false;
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
addEventListener('blur', () => { up(); released = false; pull = null; keys.left = keys.right = leaning = false; });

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
// Bait: what is on the hook under the float, and the net that brings more
// ---------------------------------------------------------------------------
const onHook = new OnHook();
world.scene.add(onHook.group);
let netNow = false;
/** What the last throw of the net brought up, and how long to go on saying so (s). */
let netSays = '', netSaysFor = 0;
const net = createCastNet();
net.group.visible = false;
world.scene.add(net.group);
hud.netButton.addEventListener('click', () => { netNow = true; });
/** The net: spun out from his hands, opening as it flies, flat on the water, then down and drawn back in. */
function netFrame(): void {
  const n = session.net;
  net.group.visible = !!n && !landing;
  if (!n || landing) return;
  const x = sx(n.x), z = sz(n.y), out = Math.min(1, n.t / NET.lands), back = Math.max(0, (n.t - NET.lands - 0.9) / (NET.back - NET.lands - 0.9));
  const wy = world.waterHeight(x, z), from = tmp.copy(angler.group.position).setY(angler.group.position.y + 1.5 * ANGLER_SIZE);
  net.group.position.set(from.x + (x - from.x) * out, from.y + (wy - from.y) * out * out + Math.sin(Math.PI * out) * 1.1, from.z + (z - from.z) * out);
  // (drawn up out of the water as it comes back, and gone before it is over the boat or the sand)
  if (back > 0) net.group.position.lerp(from.setY(wy + 3.2 * ANGLER_SIZE), back * back * 0.55);
  net.group.scale.setScalar(ANGLER_SIZE);
  // (the leads fly ahead and the middle trails behind, until it lies flat on the water)
  net.group.rotation.set(out < 1 ? 0.9 - 0.55 * out : 0.35 * Math.max(0, 1 - (n.t - NET.lands) / 0.15), out * 0.9, 0);
  // its line runs back to his hand
  net.group.updateMatrixWorld(true);
  const h = angler.group.position;
  net.hand.copy(net.group.worldToLocal(tmp.set(h.x + 0.25 * ANGLER_SIZE, h.y + 1.15 * ANGLER_SIZE, h.z - 0.42 * ANGLER_SIZE)));
  net.set(back > 0 ? 1 - 0.85 * back : Math.min(1, 0.12 + 1.05 * Math.pow(out, 0.7)), n.t < NET.lands ? 0 : Math.min(1, (n.t - NET.lands) / 0.9), time);
}

// ---------------------------------------------------------------------------
// The landing: the one time the view comes down from above. The beaten fish
// thrashes at the angler's feet, seen through his own eyes, and is lifted out.
// ---------------------------------------------------------------------------
const waterMat = (world.scene.getObjectByName('water') as THREE.Mesh).material as THREE.ShaderMaterial;
const stage = new LandingScene({
  scene: world.scene, renderer, camera: closeCam, line,
  waterHeight: (x, z) => world.waterHeight(x, z), ground: (x, z) => world.groundHeight(x, z), bottom: (x, z) => world.bottomHeight(x, z),
  splash: (size) => sounds.splash(size),
});
// the fisherman unpacks soon after the game has opened (if he cannot, a catch goes straight to its card)
setTimeout(() => {
  const text = atob((window as unknown as { __ANGLER: string }).__ANGLER), bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  loadFisherman(bytes.buffer).then((m) => {
    stage.setMan(m);
    angler.setMan(m);
    setTimeout(() => { unpacked = true; warmLanding(); void makeReady(); }, 600);
  }).catch((e) => console.error('the fisherman did not load', e));
}, 250);
interface Landing { landed: Landed; obj: THREE.Group }
let landing: Landing | null = null;
const handRods = new Map<string, RodModel>();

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

function startLanding(landed: Landed): void {
  const fish = landed.fish;
  const cls = classId(fish);
  // (the close-up skin is the landing's now, and then the card's)
  const ready = heroFor?.species === fish.species && heroFor.cls === cls && paintStep(fish.species, cls, 'hero', 0);
  heroFor = null;
  if (!stage.ready) { // (he has not unpacked yet: straight to the card)
    sounds.chime(landed.card.newSpecies || landed.card.newClass);
    hud.card(landed, save, canKeep(session));
    void card.show(fish);
    return;
  }
  const obj = fishModel(fish.species, cls, ready || isPicture(fish.species) ? 'hero' : 'swim');
  dressFish(obj);
  world.scene.add(obj);
  const mine: Landing = { landed, obj };
  landing = mine;
  let rod = handRods.get(save.rod);
  if (!rod) handRods.set(save.rod, (rod = createRod(save.rod)));
  const begin = {
    // (a fish of a few ounces is drawn a little larger, or it would be a speck in his hands)
    fish: obj, length: Math.max(0.36, realLength(fish)), model: fishLength(fish.species, cls), pounds: fish.oz / 16, rod, afloat: !!boat,
  };
  for (const st of structures) st.view.group.visible = false; // (they are drawn for the longer view)
  angler.lend(true);
  paintingMustBeDone(true);
  if (boat) { boat.group.scale.setScalar(1); boat.group.rotation.set(0, 0, 0); }
  stage.start(begin);
  if (!ready && !isPicture(fish.species)) {
    // not painted in time (a very short fight): the close-up model as soon as its skin is
    void prepareFish(fish.species, cls, 'hero', 6).then(() => {
      if (landing !== mine) return;
      const hero = fishModel(fish.species, cls, 'hero');
      world.scene.remove(mine.obj);
      disposeFish(mine.obj);
      mine.obj = hero;
      dressFish(hero);
      world.scene.add(hero);
      stage.setFish(hero);
    });
  }
}
/** The landing's fish: marked for the water, and with the sky to shine in it. */
function dressFish(obj: THREE.Group): void {
  obj.rotation.order = 'YXZ';
  (obj.userData.fx as THREE.Vector4 | undefined)?.set(0, 0, 1, 0);
  const sky = obj.userData.sky as THREE.IUniform | undefined;
  if (sky) sky.value = waterMat.uniforms.tSky.value;
}
/**
 * Build the drawing programs of the close-up soon after the game opens, in the background, so the first landing does
 * not stop to do it. Everything is drawn in two ways: on the screen, and in the hidden picture of what is under water.
 */
function warmLanding(): void {
  // his pictures go to the graphics chip one at a time
  const maps = stage.pictures();
  const next = (): void => {
    const t = maps.pop();
    if (t) {
      renderer.initTexture(t);
      setTimeout(next, 40);
    } else void build();
  };
  const hidden = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType });
  const inTurn = (act: () => void): void => {
    stage.showAll(true);
    act();
    renderer.setRenderTarget(null);
    stage.showAll(false);
  };
  const build = async (): Promise<void> => {
    if (landing) return;
    const jobs: Promise<unknown>[] = [];
    inTurn(() => {
      jobs.push(renderer.compileAsync(world.scene, closeCam));
      renderer.setRenderTarget(hidden);
      jobs.push(renderer.compileAsync(world.scene, closeCam));
    });
    await Promise.all(jobs);
    await painted(); // (drawing it sooner would paint all the rest of the boat in one go, and freeze the game)
    // one small real picture of it, so the shadows are ready too
    if (!landing) inTurn(() => { renderer.setRenderTarget(hidden); renderer.render(world.scene, closeCam); });
    hidden.dispose();
  };
  next();
}
/**
 * The boats and what the fish hold near are made ready one after another in the background, most often while the player
 * is still choosing where to fish: made when he steps aboard, the game would stop for it.
 */
async function makeReady(): Promise<void> {
  const hidden = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType });
  const warm = async (o: THREE.Object3D): Promise<void> => {
    await painted();
    while (landing) await new Promise((go) => setTimeout(go, 1000));
    // (drawn in two ways: on the screen, and in the hidden picture of what is under water)
    const jobs = [renderer.compileAsync(o, closeCam, world.scene)];
    renderer.setRenderTarget(hidden);
    jobs.push(renderer.compileAsync(o, closeCam, world.scene));
    renderer.setRenderTarget(null);
    await Promise.all(jobs);
    await new Promise((go) => setTimeout(go, 60));
  };
  for (const kind of ['rowboat', 'sailboat', 'yacht'] as const) await warm(catchBoat(kind).group);
  for (const kind of ['rocks', 'weed', 'logs', 'reef', 'weedline'] as const) {
    const o = buildStructure(kind, 1.5, 1).group;
    await warm(o);
    o.traverse((m) => (m as THREE.Mesh).geometry?.dispose());
  }
  hidden.dispose();
}
/** The boat of the close-up is the one under his feet; it is made ready as soon as he steps aboard. */
let unpacked = false;
function setCloseBoat(from: BoatId): void {
  stage.setBoat(from === 'shore' ? null : from);
  if (unpacked) warmLanding();
}
/** Clear the close-up away and put the view from above back as it was. */
function clearLanding(): Landing | null {
  if (!landing) return null;
  const done = landing;
  landing = null;
  stage.end();
  world.scene.remove(done.obj);
  disposeFish(done.obj);
  for (const st of structures) st.view.group.visible = true;
  angler.lend(false);
  paintingMustBeDone(false);
  chase.cut();
  return done;
}
function endLanding(): void {
  const done = clearLanding();
  if (!done) return;
  sounds.chime(done.landed.card.newSpecies || done.landed.card.newClass);
  hud.card(done.landed, save, canKeep(session));
  void card.show(done.landed.fish);
}

// ---------------------------------------------------------------------------
// Every frame
// ---------------------------------------------------------------------------
/** The sharpest the picture is drawn: lowered a step at a time on a machine that cannot keep up. */
let sharpest = 2;
const STEPS = [2, 1.5, 1.25, 1];
const lately: number[] = [];
/** Told how long each frame took (s): when half of the last sixty took clearly longer than a thirtieth of a second (what a phone saving its battery allows), the picture is drawn less sharp. */
function keepUp(took: number): void {
  if (took > 0.4) return; // (away, or something was being made ready)
  lately.push(took);
  if (lately.length < 60) return;
  const slowHalf = lately.sort((a, b) => a - b)[30];
  lately.length = 0;
  const have = Math.min(sharpest, window.devicePixelRatio || 1), next = STEPS.find((v) => v < have - 0.05);
  if (slowHalf > 0.037 && next) { sharpest = next; fit(); }
}
function fit(): void {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  const pr = Math.min(sharpest, window.devicePixelRatio || 1);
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

const tip = new THREE.Vector3(), end = new THREE.Vector3(), tmp = new THREE.Vector3(), castFrom = new THREE.Vector3(), hang = new THREE.Vector3();
let time = 0;
// the float's shadow on the water while it flies: how high it is shows in how far the shadow stands off
const shade = new THREE.Mesh(new THREE.CircleGeometry(0.22, 20), new THREE.MeshBasicMaterial({ color: 0x06202a, transparent: true, opacity: 0.4, depthWrite: false }));
shade.rotation.x = -Math.PI / 2;
shade.renderOrder = 7;
shade.visible = false;
world.scene.add(shade);
float.group.scale.setScalar(1.3);

// The fight, felt: a leap is watched in slow motion, a run jolts the view, and a fish at the surface throws up white water.
let slow = 1, shake = 0;
const wakeAt = new THREE.Vector3(), wakeVel = new THREE.Vector3();
let wakeLive = false, wakeNext = 0;
/** White water and spray where a hooked fish tears along at the surface (`at` is its mouth, `deep` how far down it is). */
function wakeFrame(on: boolean, at: THREE.Vector3, deep: number, dt: number): void {
  if (!on || dt <= 0) { wakeLive = false; return; }
  if (!wakeLive) { wakeAt.copy(at); wakeVel.set(0, 0, 0); wakeLive = true; }
  tmp.set((at.x - wakeAt.x) / dt, 0, (at.z - wakeAt.z) / dt);
  wakeVel.lerp(tmp, Math.min(1, 5 * dt));
  wakeAt.copy(at);
  const k = Math.min(1, wakeVel.length() / (1.6 * high)) * THREE.MathUtils.clamp(1.6 - deep, 0, 1);
  wakeNext -= dt;
  if (k < 0.25 || wakeNext > 0) return;
  const w = stage.water, y = world.waterHeight(at.x, at.z);
  w.addRing(at.x, at.z, 0.3 + 0.8 * k);
  if (k > 0.5) {
    w.addFoam(at.x, at.z, 0.12 + 0.2 * k);
    // (thrown the way it is going)
    for (let i = 0; i < 14; i++) w.drop(at.x, y, at.z, wakeVel.x * 0.5 + (Math.random() - 0.5) * 1.6, 0.8 + Math.random() * 2.2 * k, wakeVel.z * 0.5 + (Math.random() - 0.5) * 1.6, 0.002 + Math.random() * 0.004, 0.8);
  }
  wakeNext = 0.42 - 0.24 * k;
}

/** What a fish is about to do, and while it does it, the right answer: green while he gives it, or what to do instead. */
const COMING: Partial<Record<Move, string>> = {
  jump: 'It is coming up', shake: 'It has stopped. Get ready', charge: 'It is turning round', dive: 'It is turning for cover',
  sound: 'It is going down', hug: 'It is settling on the bottom', circle: 'It is turning side on', gulp: 'It is coming up for air', roll: 'It is turning over',
};
const COVER: Record<string, string> = { rocks: 'the rocks', weed: 'the weed', logs: 'the sunken tree', reef: 'the reef', weedline: 'the weed' };
function moveWords(f: Fight): [string, Tone] {
  const yes = f.right, harness = rodOf(f.rod).feel.harness && f.breath > 0.3;
  switch (f.move) {
    case 'jump': return yes ? ['Good. Slack line while it jumps', 'safe'] : f.braced ? ['It is jumping. Stop leaning back', 'danger'] : ['It is jumping. Give it slack', 'danger'];
    case 'shake': return yes ? ['Shaking its head. Steady', 'safe'] : session.reel < 0.1 ? ['Shaking its head. Keep the line tight', 'danger'] : ['Shaking its head. Reel gently', 'danger'];
    case 'charge': return yes ? ['Keep reeling', 'safe'] : ['It is coming at you. Reel fast', 'danger'];
    case 'dive': return yes ? ['Hold it. Keep it out', 'safe'] : [`It wants ${COVER[(session.target && coverNear(session, session.target)?.kind) ?? ''] ?? 'the bottom'}. Reel hard`, 'danger'];
    case 'snag': return yes ? ['Wait. Let it swim out', 'safe'] : ['It is snagged. Stop reeling', 'danger'];
    case 'hug': return yes ? ['It is lifting. Keep pulling', 'safe'] : f.tension > 0.6 ? ['Stuck to the bottom. Ease off a little', 'danger'] : ['Stuck to the bottom. Pull steadily', 'warn'];
    case 'circle': return yes ? ['It is swinging to you. Reel', 'safe'] : ['It is circling. Take line when it swings to you', 'warn'];
    case 'roll': return yes ? ['Rolling in the line. Gently', 'safe'] : session.reel < 0.08 ? ['Rolling in the line. Keep it tight', 'danger'] : ['Rolling in the line. Ease off', 'danger'];
    case 'gulp': return yes ? ['Now. Bring it in', 'safe'] : ['It came up for air. Reel now', 'warn'];
    default: {
      const what = f.move === 'sound' ? 'It is going deep' : 'It is running';
      if (f.braced) return ['Holding it', 'safe'];
      if (session.reel > 0.45) return [`${what}. Ease off`, 'danger'];
      return [`${what}. ${harness ? 'Lean back' : 'Hold it there'}`, 'warn'];
    }
  }
}

/** While a cast is lined up: which fish it would reach, and what he knows of its taste for this bait. */
function castWords(): [string, Tone] {
  const p = castPreview();
  if (!p) return ['Let go to cast', 'warn'];
  const l = castLanding(p.power, p.aim), j = judgeBait(session, l.x, l.y);
  if (j.what === 'spooked') return ['Too close. It would scare the fish', 'danger'];
  if (!j.fish) return ['Let go to cast', 'warn'];
  const sp = j.fish.fish.species, name = save.trip || save.journal.species[sp] ? short(sp) : 'A new kind of fish', known = tasteKnown(j.fish);
  if (!canLand(save.rod, j.fish.fish.oz)) return [`${name}. Too heavy for your ${rodOf(save.rod).name.toLowerCase()}`, 'danger'];
  const on = bait(save.hook).many;
  // (its kind has taken this bait, but this one is too big for it, or too small)
  if (known && known !== 'no' && j.taste === 'no') return [`${name}. This one looks too ${bait(save.hook).kind === 'live' && j.fish.fish.oz < 60 * 16 ? 'small' : 'big'} for ${on}`, 'warn'];
  if (known === 'no' && j.taste === 'no') return [`${name}. It leaves ${on}`, 'danger'];
  return known && known !== 'no' ? [`${name}. It ${known === 'loves' ? 'loves' : 'takes'} ${on}`, 'safe'] : [`${name}. Try it and see`, 'warn'];
}
function words(): [string, Tone] {
  const s = session, f = s.fight;
  if (landing) return stage.heaving ? ['Heave!', 'warn'] : stage.hanging ? ['Hang on!', 'warn'] : stage.t < 3 ? ['Got it!', 'safe'] : ['', ''];
  switch (s.phase) {
    case 'aim':
      if (s.net) return ['Throwing the net', ''];
      if (netSaysFor > 0 && !pull) return [netSays, 'safe'];
      if (pull) return pull.power > 0 ? castWords() : ['Pull back', ''];
      return nudge > 0 ? ['Press, pull back, then let go', 'warn'] : ['Press near a fish, pull back and let go', ''];
    case 'charge': return castWords();
    case 'fly': return ['', ''];
    case 'wait': return [!s.target ? 'Nothing near the bait' : s.eager === 'loves' ? 'It wants that badly' : s.eager === 'no' ? 'It is coming for a look' : s.t > 1.5 && Math.hypot(s.target.x - s.land.x, s.target.y - s.land.y) < 1.3 ? 'It is nosing the bait. Wait' : 'It has seen the bait', ''];
    case 'bite': return ['Bite! Strike now', 'warn'];
    case 'fight':
      if (!f) return ['', ''];
      if (f.mood === 'run' && f.bolted > 0 && f.bolted < 2.2 && (f.move === 'run' || f.move === 'sound')) return s.reel > 0.45 ? ['It saw you and bolted. Ease off', 'danger'] : ['It saw you and bolted. Tire it out', 'warn'];
      if (f.mood === 'run') return moveWords(f);
      if (f.mood === 'warn') return [f.shy ? 'It has seen you' : COMING[f.next] ?? 'It is about to run', 'warn'];
      if (f.braced) return ['Holding it', 'safe'];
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
  if (landing && (stage.done || (pressed && stage.t > 0.9))) { endLanding(); pressed = false; session.t = 0; }
  const quiet = hud.busy || !!landing;
  if (pull && s.phase === 'aim') aimTo = pull.aim;
  const input: Input = quiet
    ? NO_INPUT
    : { press: pressed, release: released, aimTo, aimTurn: (keys.right ? 1 : 0) - (keys.left ? 1 : 0), reelTo, reelTurn: (keys.right ? 1 : 0) - (keys.left ? 1 : 0), cast: castNow, lean: leaning, net: netNow, chum: chumNow && s.phase === 'aim' && s.chumWait <= 0 ? castLanding(0.38, s.aim) : null };
  const hauling = s.net;
  const events = stepSession(s, dt, input, Math.random);
  if (hauling && !s.net) { netSays = haulText(hauling.haul) + ' in the net'; netSaysFor = 3.5; }
  pressed = released = false;
  reelTo = null;
  castNow = null;
  chumNow = netNow = false;
  if (s.phase !== 'aim' && s.phase !== 'charge') { aimTo = null; pull = null; }

  // the world, and the boat riding it
  world.update(dt);
  let feet = world.groundHeight(0, 0) ?? 0;
  if (boat && !landing) {
    // it rides the swell, and the sea is kept out of it
    const K = ANGLER_SIZE, rail = world.waterHeight(0, 0) - WATERLINE * K, edge = -STAND * K;
    boat.group.visible = true;
    boat.group.scale.setScalar(K);
    boat.group.position.set(0, rail, edge);
    boat.group.rotation.set(Math.sin(time * 0.7) * 0.01, 0, Math.sin(time * 0.9 + 1) * 0.012);
    const p = boat.plan;
    stage.water.hull({ beam: p.beam * K, bow: p.bow * K, bowFrom: p.bowFrom * K, sternFrom: p.sternFrom * K, stern: p.stern * K, transom: p.transom }, edge);
    stage.water.hullFoot(rail - 0.64 * K);
    feet = rail + FLOOR * K;
  } else if (!landing) stage.water.hull(null);
  angler.group.position.set(0, feet, 0);

  for (const e of events) {
    if (e === 'cast') { sounds.cast(s.power); angler.tip(castFrom); }
    else if (e === 'splash') { stage.water.splash(sx(s.land.x), sz(s.land.y), 0.7); sounds.splash(0.5); }
    else if (e === 'bite') { stage.water.splash(sx(s.land.x), sz(s.land.y), 0.5); sounds.bite(); }
    else if (e === 'hooked') { sounds.strike(); shake = Math.max(shake, 0.45); }
    else if (e === 'run' && s.target) {
      const move = s.fight?.move ?? 'run';
      if (move !== 'jump') {
        // the pull of it: a boil at the surface if it is near the top, only a lurch if it is down deep
        const deep = move === 'dive' || move === 'sound' || move === 'hug';
        if (!deep && swimmers.mouth(s.target.fish.id, end)) { stage.water.splash(end.x, end.z, move === 'gulp' ? 0.7 : move === 'circle' ? 0.6 : 1.2); sounds.splash(move === 'run' ? 1 : 0.6); }
        shake = Math.max(shake, move === 'gulp' || move === 'circle' ? 0.15 : 0.4 + 0.6 * (s.fight?.strength ?? 0));
        if (move === 'run' || move === 'sound' || move === 'dive') sounds.run();
      }
    } else if (e === 'leap' && s.target && s.fight) {
      // (the first jump of a string is watched in slow motion, the rest as fast as they come)
      swimmers.leap(s.target.fish.id, s.fight.leap, s.fight.moveAge < 0.3);
      shake = Math.max(shake, 0.3 + 0.4 * s.fight.strength);
      sounds.splash(1.2);
      sounds.run();
    } else if (e === 'snag') { sounds.strike(); shake = Math.max(shake, 0.7); }
    else if (e === 'net') { sounds.cast(0.5); }
    else if (e === 'netLands' && s.net) {
      for (let i = 0; i < 7; i++) stage.water.splash(sx(s.net.x) + Math.cos(i * 0.9) * 2.3, sz(s.net.y) + Math.sin(i * 0.9) * 2.3, 0.3);
      sounds.splash(1);
    }
    else if (e === 'netUp') { storeSave(save); hud.facts(save); sounds.splash(0.6); }
    else if (e === 'chum' && s.chum) {
      chumAt.set(sx(s.chum.x), 0, sz(s.chum.y));
      for (let i = 0; i < 4; i++) stage.water.splash(chumAt.x + (Math.random() - 0.5) * 1.4, chumAt.z + (Math.random() - 0.5) * 1.4, 0.25 + Math.random() * 0.2);
      sounds.splash(0.5);
    }
    else if (e === 'snapped' || e === 'spooled' || e === 'cut' || e === 'threw') { sounds.snap(); shake = Math.max(shake, 0.8); }
    else if (e === 'landed' && s.landed) {
      sounds.splash(1.2);
      startLanding(s.landed);
      storeSave(save);
      hud.facts(save);
    }
  }
  if (s.phase !== before) {
    if (s.phase === 'lost') { hud.lost(s.lost); storeSave(save); hud.facts(save); }
    if (s.phase === 'fight') hud.facts(save); // (one bait fewer)
    if (before === 'card' || before === 'lost') {
      hud.card(null);
      hud.lost(null);
      card.clear();
    }
  }

  // the fish
  swimmers.sync(s.swimmers, time, (x, z) => world.waterHeight(x, z), null, { spread: VIEW, dt, eye: camera.position, edge: boat ? STAND * ANGLER_SIZE : 1.6, floor: (x, z) => world.bottomHeight(x, z) });
  for (const sp of swimmers.splashes) {
    if (landing) break;
    stage.water.splash(sp.x, sp.z, sp.size);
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
  angler.setReel(s.reel);
  angler.setBrace(fighting && !!s.fight?.braced);
  // he watches the fish he has on, or the float, or the water where he means to cast
  const seen = castLanding(preview ? preview.power : 0.45, preview ? preview.aim : s.aim);
  angler.setLook(fighting ? end : s.phase === 'fly' || s.phase === 'wait' || s.phase === 'bite' ? tmp.set(landX, 0, landZ) : tmp.set(sx(seen.x), 0, sz(seen.y)));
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
  // the bait: under the float in the air and in the water, until a fish has it
  if (showFloat) (s.phase === 'fly' ? float.lineEnd(hang) : hang.copy(end)).y -= s.phase === 'fly' ? 0.25 : 0.55;
  onHook.show(showFloat ? s.sent : null, showFloat ? hang : null, time, s.phase === 'bite' ? 1 : s.phase === 'fly' ? 0.6 : 0.15);
  netFrame();
  angler.holdRod(!s.net);
  if (s.net) angler.setPose(s.net.t < 0.35 ? 'charge' : 'cast', s.net.t < 0.35 ? s.net.t / 0.35 : Math.min(1, (s.net.t - 0.35) / 0.4));
  netSaysFor = Math.max(0, netSaysFor - dt);
  wakeFrame(fighting && !landing && !swimmers.leaping(), end, s.target?.depth ?? 9, dt);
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
    for (let i = 0; i <= AIM_STEPS; i++) {
      const k = i / AIM_STEPS, x = sx(near.x + (far.x - near.x) * k), z = sz(near.y + (far.y - near.y) * k);
      pos.setXYZ(i, x, world.waterHeight(x, z) + 0.12, z);
    }
    pos.needsUpdate = true;
    aimLine.computeLineDistances();
    if (preview) {
      const l = castLanding(preview.power, preview.aim);
      ring.position.set(sx(l.x), world.waterHeight(sx(l.x), sz(l.y)) + 0.08, sz(l.y));
      const j = judgeBait(s, l.x, l.y), known = j.fish && tasteKnown(j.fish);
      const would = j.what === 'spooked' || (j.fish && !canLand(save.rod, j.fish.fish.oz)) ? 'spooked' : !j.fish || known === 'no' ? 'nothing' : known && j.taste !== 'no' ? 'interested' : 'perhaps';
      (ring.material as THREE.MeshBasicMaterial).color.setHex(would === 'interested' ? 0x7dff9a : would === 'perhaps' ? 0xffc94a : would === 'spooked' ? 0xff5a4a : 0xffffff);
      ring.scale.setScalar(1 + 0.08 * Math.sin(time * 14));
    }
  }
  if (!landing) stage.water.update(dt); // (the landing moves its own)

  // the camera, behind him
  if (!landing) {
    chase.frame(dt, { mode: fighting ? 'fight' : showFloat ? 'float' : 'aim', at: fighting ? end : tmp.set(landX, 0, landZ), feet, high, aim: preview ? preview.aim : s.aim, aspect: camera.aspect });
    // (the sun is ahead of him: a soft light from behind the camera, or his back and the boat's near side would be black)
    stage.water.light(tmp.copy(camera.position).setY(camera.position.y + 2), angler.group.position, 1.25);
    if (shake > 0.01) {
      const k = shake * shake * 0.09;
      camera.position.x += Math.sin(time * 61) * k;
      camera.position.y += Math.cos(time * 53) * k;
    }
  }
  shake *= Math.exp(-4.2 * dt);
  chumFrame(s.chum ? s.chum.t : 0);
  heroFrame(s);
  if (landing) stage.frame(dt, time, closeCam.aspect); // (cleared away at the top of the next frame, or this one would be drawn with no boat)

  // the words and the dials
  const [msg, tone] = words();
  hud.message(hud.busy ? '' : msg, tone);
  hud.strain(fighting, s.fight?.tension ?? 0, s.fight?.dist ?? 0, !s.fight ? '' : s.fight.line < 0.75 ? 'The line is wearing through' : s.fight.hook < 0.7 ? 'The hook is working loose' : '');
  hud.reel(s.reel, s.phase === 'fight');
  hud.tackle(fighting ? s.fight : null, s.reel);
  hud.actionLabel(landing ? 'Skip' : ACTION[s.phase]);
  hud.bait(!landing && (s.phase === 'aim' || s.phase === 'charge'), !save.trip, s.netWait, !!s.net);
  hud.chum(!landing && (s.phase === 'aim' || s.phase === 'charge'), s.chumWait);
  card.update(dt);
  sounds.update(dt, fighting ? s.reel : landing && stage.winding ? 0.55 : 0, fighting ? s.fight?.tension ?? 0 : 0);
  world.render(landing ? closeCam : camera);
}

arrive();
if (!chosen) hud.choose();
fit();
hud.loaded();
let last = performance.now();
function loop(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  keepUp((now - last) / 1000);
  last = now;
  frame(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// for the checks: lets a script read the game and drive it
(window as unknown as { __game: unknown }).__game = {
  session, save, world, camera, card, frame, stage, swimmers,
  /** The fisherman of the landing has unpacked. */
  ready: () => stage.ready,
  landing: () => !!landing,
  landingTime: () => landing ? stage.t : 0,
  /** Finish painting the close-up skin of the fish on the line (a real fight gives it the time). */
  paintNow: () => { if (heroFor) paintStep(heroFor.species, heroFor.cls, 'hero', Infinity); },
  /** Where a place of the rules is on the screen, in CSS pixels (for a scripted pointer). */
  screen: (x: number, y: number) => {
    const v = new THREE.Vector3(sx(x), 0, sz(y)).project(camera);
    const r = canvas.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  },
  pullFull,
  /** Where a good angler would have the reel just now. */
  /** A fight with this fish just begun, for a script to set as it likes. */
  fightWith: (fish: Fish) => newFight(fish.oz, save.rod, 30, Math.random, 0.6, temperOf(fish.species, fish.classIndex)),
  /** The bait he has that this fish wants most, put on the hook (or null if it wants none of them). */
  /** Straight to one of the ready spots, or to a free play of these choices, or into the career. */
  go: (id: TripId | 'career' | Free) => { if (id === 'career') hud.actions.career(); else if (typeof id === 'string') hud.actions.trip(id); else hud.actions.free(id); hud.closePanel(); },
  press: (what: 'net' | 'chum') => { if (what === 'net') netNow = true; else chumNow = true; },
  tempt: (fish: Fish): BaitId | null => {
    const id = (['loves', 'takes'] as const).map((t) => BAITS.find((b) => baitLeft(save, b.id) > 0 && taste(fish, b.id) === t)).find(Boolean)?.id ?? null;
    if (id && session.phase === 'aim') { setBait(save, id); hud.facts(save); }
    return id;
  },
  /** The fish a cast to this place (of the rules) would bring, or null. */
  brings: (x: number, y: number) => { const j = judgeBait(session, x, y); return j.what === 'interested' ? j.fish!.fish : null; },
  canLand: (oz: number) => canLand(save.rod, oz),
  places: () => PLACES.filter((p) => canGo(save, p.id)).map((p) => p.id),
  best: () => (session.fight ? bestReel(session.fight) : 0),
  reset: () => { try { for (const k of [OPEN_KEY, STORY_KEY, LAST_KEY]) localStorage.removeItem(k); } catch { /* nothing to clear */ } },
};
