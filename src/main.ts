/**
 * The game screen: puts the world, the angler, the fish and the on-screen
 * panels together and runs them every frame. The rules live in `game/`
 * (`session.ts` is the whole of a fishing session with no drawing in it);
 * this file only reads the player's hands and draws what the rules say.
 */
import * as THREE from 'three';
import { CAST, castLanding, judgeCast } from './game/cast';
import { place } from './game/places';
import { RODS } from './game/tackle';
import { NO_INPUT, boatNow, buyRod, newSave, newSession, stepSession, travel, type Input, type Save, type Session } from './game/session';
import { createAngler, createBoat, createFloat, createLine, type Boat } from './props';
import { Hud, type Tone } from './ui/hud';
import { CardView } from './view/card';
import { SwimmerViews, hasModel } from './view/swimmers';
import { createWorld } from './world/world';
import { Sounds } from './audio/sounds';

const SAVE_KEY = 'fishing-island-save-v1';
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
const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 4000);

const save = loadSave();
// start where the boat can actually be, with fish that exist
if (!place(save.place).fish.some(hasModel)) save.place = 'home';
const session: Session = newSession(save, Math.random, hasModel);

const angler = createAngler();
const line = createLine();
const float = createFloat();
const swimmers = new SwimmerViews();
world.scene.add(angler.group, line.object, float.group, swimmers.group);
let boat: Boat | null = null;

// where the float will land: a ring on the water, and a dotted line showing the aim
const ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 1.0, 40), new THREE.MeshBasicMaterial({ color: 0xff8a3c, transparent: true, opacity: 0.95, depthTest: false, side: THREE.DoubleSide }));
ring.rotation.x = -Math.PI / 2;
ring.renderOrder = 10;
const aimGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]);
const aimLine = new THREE.Line(aimGeo, new THREE.LineDashedMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, dashSize: 0.7, gapSize: 1.1, depthTest: false }));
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

// a faint ring on the water over each fish, so they can be found at a glance; brighter over the one a cast would bring
const markGeo = new THREE.RingGeometry(0.88, 1, 36);
const markPool: THREE.Mesh[] = [];
function marks(s: Session): void {
  const show = s.phase === 'aim' || s.phase === 'charge';
  // while a fish is on, it alone keeps its ring, so it can be followed
  const hooked = s.phase === 'fight' ? s.target : null;
  let chosen: unknown = hooked;
  if (s.phase === 'charge') {
    const l = castLanding(s.power, s.aim);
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
    m.visible = !!w && (show ? w.alpha > 0.5 : w === hooked);
    if (!m.visible || !w) continue;
    const far = Math.hypot(w.x, w.y);
    const on = w === chosen;
    m.position.set(w.x, world.waterHeight(w.x, -w.y) + 0.05, -w.y);
    m.scale.setScalar((0.9 + far * 0.035) * (1 + 0.1 * Math.sin(time * 2.2 + i * 1.7)) * (on ? 1.25 : 1));
    const mat = m.material as THREE.MeshBasicMaterial;
    mat.opacity = on ? 0.95 : 0.3 + 0.12 * Math.sin(time * 2.2 + i * 1.7);
    mat.color.setHex(on ? 0x7dff9a : 0xffffff);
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
    // demo shortcuts: look ahead without earning it, or begin again
    skipAhead: () => {
      save.lent = 'sloop';
      if (RODS.findIndex((r) => r.id === save.rod) < RODS.findIndex((r) => r.id === 'boat')) save.rod = 'boat';
      angler.setRod(save.rod);
      storeSave(save);
      hud.facts(save);
    },
    startOver: () => {
      const fresh = newSave();
      delete save.lent;
      Object.assign(save, fresh);
      angler.setRod(save.rod);
      travel(session, 'home', Math.random);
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
  if (place(save.place).boat !== 'shore') {
    const have = boatNow(save);
    boat = createBoat(have === 'shore' ? 'raft' : have);
    world.scene.add(boat.group);
  }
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
function aimAt(e: PointerEvent): void {
  const r = canvas.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  if (!ray.ray.intersectPlane(water, hit) || hit.z > -1) return;
  aimTo = Math.max(-CAST.maxAim, Math.min(CAST.maxAim, Math.atan2(hit.x, -hit.z)));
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
  if (session.phase === 'fight') { canvasDrag = true; slideTo(e, canvas, 40); } else { aimAt(e); down(); }
});
canvas.addEventListener('pointermove', (e) => {
  if (session.phase === 'fight') { if (canvasDrag) slideTo(e, canvas, 40); } else if (e.pointerType === 'mouse' || held) aimAt(e);
});
for (const t of ENDS) canvas.addEventListener(t, () => { canvasDrag = false; up(); });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
hud.slider.addEventListener('pointerdown', (e) => { capture(hud.slider, e); if (session.phase === 'fight') { sliderDrag = true; slideTo(e, hud.slider, 22); } });
hud.slider.addEventListener('pointermove', (e) => { if (sliderDrag) slideTo(e, hud.slider, 22); });
for (const t of ENDS) hud.slider.addEventListener(t, () => { sliderDrag = false; });
hud.action.addEventListener('pointerdown', (e) => { capture(hud.action, e); if (session.phase === 'fight') reelTo = 0; else down(); });
for (const t of ENDS) hud.action.addEventListener(t, up);
hud.action.addEventListener('contextmenu', (e) => e.preventDefault());
for (const id of ['cardSheet', 'lostSheet']) {
  const el = document.getElementById(id) as HTMLElement;
  el.addEventListener('pointerdown', () => down());
  for (const t of ENDS) el.addEventListener(t, up);
}
addEventListener('keydown', (e) => {
  if (hud.busy) { if (e.code === 'Escape') hud.closePanel(); return; }
  if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (!e.repeat) { if (session.phase === 'fight') reelTo = 0; else down(); } }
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
addEventListener('blur', () => { up(); released = false; keys.left = keys.right = false; });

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
  camera.aspect = w / h;
  // a tall phone screen sees less to the sides, so it looks a little wider
  camera.fov = w / h < 0.8 ? 62 : 46;
  camera.updateProjectionMatrix();
}
new ResizeObserver(fit).observe(canvas);

const tip = new THREE.Vector3(), end = new THREE.Vector3(), tmp = new THREE.Vector3();
const camAt = new THREE.Vector3(0, 0, -14);
let time = 0, camYaw = 0;

function words(): [string, Tone] {
  const s = session, f = s.fight;
  switch (s.phase) {
    case 'aim': return ['Aim at a fish and hold to cast', ''];
    case 'charge': return ['Let go to cast', 'warn'];
    case 'fly': return ['', ''];
    case 'wait': return [s.target ? 'It has seen the bait' : 'Nothing near the bait', ''];
    case 'bite': return ['Bite! Strike now', 'warn'];
    case 'fight':
      if (!f) return ['', ''];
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
  const s = session;
  const before = s.phase;
  const input: Input = hud.busy ? NO_INPUT : { press: pressed, release: released, aimTo, aimTurn: (keys.right ? 1 : 0) - (keys.left ? 1 : 0), reelTo, reelTurn: (keys.right ? 1 : 0) - (keys.left ? 1 : 0) };
  const events = stepSession(s, dt, input, Math.random);
  pressed = released = false;
  reelTo = null;
  if (s.phase !== 'aim' && s.phase !== 'charge') aimTo = null;

  for (const e of events) {
    if (e === 'cast') sounds.cast(s.power);
    else if (e === 'splash') { splash(s.land.x, -s.land.y, 1); sounds.splash(0.5); }
    else if (e === 'bite') { splash(s.land.x, -s.land.y, 0.7); sounds.bite(); }
    else if (e === 'hooked') sounds.strike();
    else if (e === 'run' && s.target) { splash(s.target.x, -s.target.y, 1.6); sounds.run(); sounds.splash(1); }
    else if (e === 'snapped' || e === 'spooled') sounds.snap();
    else if (e === 'landed' && s.landed) {
      sounds.splash(1.2);
      sounds.chime(s.landed.card.newSpecies || s.landed.card.newClass);
      hud.card(s.landed);
      void card.show(s.landed.fish);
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

  // the world, and the boat riding it
  world.update(dt);
  let feet = world.groundHeight(0, 0) ?? 0;
  if (boat) {
    const bob = world.waterHeight(0, 0);
    boat.group.position.set(-boat.stand.x, bob, -boat.stand.z);
    boat.group.rotation.set(Math.sin(time * 0.7) * 0.018, 0, Math.sin(time * 0.9 + 1) * 0.022);
    boat.update(dt);
    feet = bob + boat.stand.y;
  }
  angler.group.position.set(0, feet, 0);

  // the fish
  swimmers.sync(s.swimmers, time, (x, z) => world.waterHeight(x, z), camera.position);
  marks(s);

  // the angler, the float and the line
  angler.setAim(s.aim);
  const landX = s.land.x, landZ = -s.land.y;
  const fighting = s.phase === 'fight' && !!s.fight && !!s.target;
  if (s.phase === 'charge') angler.setPose('charge', s.power);
  else if (s.phase === 'fly') angler.setPose('cast', Math.min(1, s.t / 0.6));
  else if (s.phase === 'wait' || s.phase === 'bite') angler.setPose('wait');
  else if (fighting) angler.setPose('fight');
  else angler.setPose('idle');
  if (fighting && s.fight && s.target) {
    if (!swimmers.mouth(s.target.fish.id, end)) end.set(s.target.x, -s.target.depth, -s.target.y);
    angler.setStrain(s.fight.tension, end);
  } else angler.setStrain(0, tmp.set(landX, 0, landZ));
  angler.update(dt);
  angler.tip(tip);
  const showFloat = s.phase === 'fly' || s.phase === 'wait' || s.phase === 'bite';
  float.setVisible(showFloat);
  line.setVisible(showFloat || fighting);
  if (showFloat) {
    const k = s.phase === 'fly' ? Math.min(1, s.t / 0.6) : 1;
    end.set(tip.x + (landX - tip.x) * k, 0, tip.z + (landZ - tip.z) * k);
    end.y = world.waterHeight(end.x, end.z) + (1 - k) * (tip.y - world.waterHeight(end.x, end.z));
    float.set(end, s.phase === 'bite' ? 0.6 + 0.4 * Math.sin(time * 22) : 0, s.phase === 'fly' ? Math.sin(k * Math.PI) : 0);
    float.update(dt);
    line.set(tip, end, s.phase === 'bite' ? 0.35 : 0.05);
  } else if (fighting && s.fight) line.set(tip, end, s.fight.tension);

  // the aim line and the landing ring
  const aiming = s.phase === 'aim' || s.phase === 'charge';
  aimLine.visible = aiming && !hud.busy;
  ring.visible = s.phase === 'charge';
  if (aiming) {
    const far = castLanding(1, s.aim), near = castLanding(0, s.aim);
    const pos = aimGeo.getAttribute('position') as THREE.BufferAttribute;
    pos.setXYZ(0, near.x * 0.4, 0.12, -near.y * 0.4);
    pos.setXYZ(1, far.x, 0.12, -far.y);
    pos.needsUpdate = true;
    aimLine.computeLineDistances();
    if (s.phase === 'charge') {
      const l = castLanding(s.power, s.aim);
      ring.position.set(l.x, world.waterHeight(l.x, -l.y) + 0.08, -l.y);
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

  // the camera: behind and above the angler, leaning a little the way you aim or the fish pulls
  const lean = fighting && s.target ? Math.atan2(s.target.x, s.target.y) : s.aim;
  camYaw += (lean * 0.35 - camYaw) * Math.min(1, 2 * dt);
  camera.position.set(-Math.sin(camYaw) * 8, feet + 5.4, Math.cos(camYaw) * 8);
  camera.lookAt(camAt.set(Math.sin(camYaw) * 12, feet - 0.5, -Math.cos(camYaw) * 12));

  // the words and the dials
  const [msg, tone] = words();
  hud.message(hud.busy ? '' : msg, tone);
  hud.strain(fighting, s.fight?.tension ?? 0, s.fight?.dist ?? 0);
  hud.reel(s.reel, s.phase === 'fight');
  hud.actionLabel(ACTION[s.phase]);
  card.update(dt);
  sounds.update(dt, fighting ? s.reel : 0, fighting ? s.fight?.tension ?? 0 : 0);
  world.render(camera);
}

angler.setRod(save.rod);
arrive();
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
(window as unknown as { __game: unknown }).__game = { session, save, world, camera, card, frame, reset: () => { try { localStorage.removeItem(SAVE_KEY); } catch { /* nothing to clear */ } } };
