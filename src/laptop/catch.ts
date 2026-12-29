/**
 * The laptop edition's catch test (the owner, 2026-12-28: a completely different visual version for his laptop, and
 * "we test landing the catch first before changing the current game"). It does nothing but land a fish, over and over.
 */
import * as THREE from 'three';
import { ROSTER, formatWeight, type SpeciesId } from '../game/catch';
import { createLine } from '../props/line';
import { createRod } from './props/rod';
import { loadFisherman } from './props/fisherman';
import { catchBoat, type BoatKind } from '../props/catchBoats';
import { painted, paintingMustBeDone } from '../props/closeup';
import { LandingScene } from './view/landing';
import { disposeFish, fishLength, fishModel, prepareFish, releaseFish } from '../view/models';
import { createWorld } from '../world/world';
import { Sounds } from '../audio/sounds';
import { Picture, type Quality } from './picture';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const world = createWorld(renderer, { underwaterScale: 1, shadowSize: 4096 });
const camera = new THREE.PerspectiveCamera(60, 1, 0.04, 4000);
const picture = new Picture(renderer, world, camera);
const line = createLine();
line.waterAt = () => -50; // (it runs straight to the fish's mouth, in the water or out of it)
world.scene.add(line.object);
const sounds = new Sounds();
const stage = new LandingScene({
  scene: world.scene, renderer, camera, line,
  waterHeight: (x, z) => world.waterHeight(x, z), ground: () => null, bottom: () => null,
  splash: (size) => sounds.splash(size),
});

picture.before = () => stage.water.paint();
picture.glass = stage.water.thrown;

const pick = { fish: 'catfish' as SpeciesId, size: 1, boat: 'rowboat' as BoatKind, speed: 1 };
const fishList = $<HTMLSelectElement>('fish'), sizeList = $<HTMLSelectElement>('size');
fishList.innerHTML = ROSTER.map((f) => `<option value="${f.id}">${f.name}</option>`).join('');
const rules = (): (typeof ROSTER)[number] => ROSTER.find((f) => f.id === pick.fish)!;
/** The weight of a middling fish of a size (oz). */
const weightOf = (i: number): number => { const r = rules(); return Math.round(Math.sqrt(r.minOz[i] * ((r.minOz[i + 1] ?? r.capOz) || 1))); };
function sizes(): void {
  pick.size = Math.min(pick.size, rules().classes.length - 1);
  sizeList.innerHTML = rules().classes.map((_, i) => `<option value="${i}">${formatWeight(weightOf(i))}</option>`).join('');
  sizeList.value = String(pick.size);
}
fishList.value = pick.fish;
sizes();

let fish: { obj: THREE.Group; kind: SpeciesId; cls: string } | null = null;
let ticket = 0, time = 0, ready = false;
/** Everything made and painted, then the landing from its beginning. */
async function land(): Promise<void> {
  if (!ready) return;
  const mine = ++ticket;
  const oz = weightOf(pick.size), cls = rules().classes[pick.size];
  await prepareFish(pick.fish, cls, 'hero', 12);
  await painted();
  if (mine !== ticket) return;
  stage.end();
  if (fish) {
    world.scene.remove(fish.obj);
    disposeFish(fish.obj);
    if (fish.kind !== pick.fish || fish.cls !== cls) releaseFish(fish.kind, fish.cls, 'hero');
  }
  const obj = fishModel(pick.fish, cls, 'hero');
  obj.rotation.order = 'YXZ';
  (obj.userData.fx as THREE.Vector4 | undefined)?.set(0, 0, 1, 0);
  const sky = obj.userData.sky as THREE.IUniform | undefined;
  if (sky) sky.value = ((world.scene.getObjectByName('water') as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.tSky.value;
  world.scene.add(obj);
  fish = { obj, kind: pick.fish, cls };
  const model = fishLength(pick.fish, cls), real = model * Math.min(1.45, Math.cbrt(Math.max(1, oz / rules().minOz[pick.size])));
  world.setPlace(rules().water === 'river' ? 'channel' : pick.boat === 'yacht' ? 'bluewater' : 'reef');
  stage.setBoat(pick.boat);
  const rod = createRod(oz < 160 * 1 ? 'light' : oz < 1600 ? 'boat' : pick.boat === 'yacht' ? 'chair' : 'biggame');
  stage.start({ fish: obj, length: Math.max(0.36, real), model, pounds: oz / 16, rod, afloat: true });
}

const changed = (): void => { sizes(); void land(); };
fishList.addEventListener('change', () => { pick.fish = fishList.value as SpeciesId; pick.size = Math.min(1, rules().classes.length - 1); changed(); });
sizeList.addEventListener('change', () => { pick.size = Number(sizeList.value); changed(); });
$<HTMLSelectElement>('boat').addEventListener('change', (e) => { pick.boat = (e.target as HTMLSelectElement).value as BoatKind; void land(); });
$<HTMLSelectElement>('speed').addEventListener('change', (e) => { pick.speed = Number((e.target as HTMLSelectElement).value); document.body.classList.toggle('still', !pick.speed); });
$<HTMLSelectElement>('quality').addEventListener('change', (e) => { chosen = true; picture.setQuality((e.target as HTMLSelectElement).value as Quality); fit(); });
$('again').addEventListener('click', () => void land());
addEventListener('keydown', (e) => { if (e.code === 'Space' && (e.target as HTMLElement).tagName !== 'SELECT') { e.preventDefault(); void land(); } });
for (const t of ['pointerdown', 'keydown'] as const) addEventListener(t, () => sounds.start(), { capture: true });
// the bar fades away when the mouse is still, to leave the picture clear
let still = 0;
const wake = (): void => { $('bar').classList.add('awake'); still = performance.now(); };
addEventListener('pointermove', wake);
addEventListener('keydown', wake);

function fit(): void {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  picture.resize(w, h, window.devicePixelRatio || 1);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(fit).observe(canvas);

function frame(dt: number): void {
  time += dt;
  world.update(dt);
  if (stage.on) stage.frame(dt, time, camera.aspect);
  if (stage.on && stage.done) void land();
  sounds.update(dt, stage.on && stage.winding ? 0.55 : 0, stage.on && stage.winding ? 0.4 : 0);
}
let last = performance.now(), frames = 0, since = last, slow = 0, chosen = false;
function loop(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  frame(dt * pick.speed);
  picture.render(dt * pick.speed);
  frames++;
  if (now - since > 1000) {
    const rate = Math.round((frames * 1000) / (now - since));
    // (a machine that cannot keep up gets a lighter picture by itself, a step at a time; what he picks himself stays)
    slow = document.hidden || rate >= 40 ? 0 : slow + 1;
    const now2 = $<HTMLSelectElement>('quality');
    if (slow >= 4 && !chosen && now2.value !== 'fast') {
      now2.value = now2.value === 'best' ? 'good' : 'fast';
      picture.setQuality(now2.value as Quality);
      fit();
      slow = 0;
    }
    $('info').innerHTML = `<b>${rate}</b> pictures a second · ${picture.chip}`;
    frames = 0;
    since = now;
  }
  if (now - still > 3500 && pick.speed) $('bar').classList.remove('awake');
  requestAnimationFrame(loop);
}

void (async () => {
  fit();
  world.setPlace('channel');
  const text = atob((window as unknown as { __ANGLER: string }).__ANGLER), bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  stage.setMan(await loadFisherman(bytes.buffer));
  catchBoat(pick.boat);
  await painted();
  paintingMustBeDone(true);
  ready = true;
  await land();
  $('wait').classList.add('off');
  still = last = performance.now();
  requestAnimationFrame(loop);
})();

// for the checks: lets a script choose a moment and take its picture
(window as unknown as { __catch: unknown }).__catch = {
  stage, world, camera, renderer, picture, pick,
  ready: () => ready && stage.on,
  land: async (o: Partial<typeof pick>) => { Object.assign(pick, o); sizes(); await land(); },
  frame, render: (dt = 0) => picture.render(dt),
};
