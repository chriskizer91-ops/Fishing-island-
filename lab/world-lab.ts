/**
 * The world lab: a page that shows one place of the world (water, sky, land)
 * from a few fixed viewpoints, so its look can be judged. Not part of the
 * game. `tools/world-look.mjs` builds this page, opens it in a headless
 * browser and saves a picture of each view to `lab/output/`.
 *
 * A few fish hang in the water in front of the angler, at known depths, to
 * judge how well they show through the surface:
 *   left to right, nearest row first (medium arapaima, about 1.9 m long)
 *     6 m out:  0.4 m deep   1 m deep   2 m deep
 *    12 m out:  0.4 m deep   1 m deep   2 m deep
 *    25 m out:  0.4 m deep   1 m deep   2 m deep
 *   and two babies close in (8 m out, 0.4 m and 1 m deep).
 * A grey post stands where the angler will (1.7 m tall), on a plain raft in
 * the boat places. Both are stand-ins for this page only.
 *
 * Views:
 *   game   the game camera: behind and above the angler
 *   wide   higher and further back
 *   low    near the water, looking out
 *   back   from out on the water, looking back at the angler (to check the land)
 *   down   straight down on the nearest fish
 *   above  from high overhead (to check the whole island and the sea floor)
 */
import * as THREE from 'three';
import { fishModel, wiggle } from '../src/fish/kit';
import '../src/fish/species/index';
import { PLACES, type PlaceId } from '../src/game/places';
import { createWorld } from '../src/world/world';

declare global {
  interface Window {
    __worldLab: {
      ready: boolean;
      places: string[];
      views: string[];
      /** Show `place` from `view` at `hours` o'clock (default: the world's own late morning). */
      view: (place: string, view: string, hours?: number) => string;
      /** Draw some frames and report the average time each took, in milliseconds. */
      timing: (frames?: number) => { frameMs: number; triangles: number; calls: number };
      /** Checks on the numbers the game will ask for. */
      probe: () => Record<string, unknown>;
      /** For experiments from the browser console. */
      parts: { world: unknown; renderer: unknown; camera: unknown };
    };
  }
}

const canvas = document.createElement('canvas');
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
const world = createWorld(renderer);
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 2000);

// --- stand-ins ---------------------------------------------------------------
const fish: THREE.Object3D[] = [];
function addFish(cls: string, out: number, x: number, depth: number, yaw: number): void {
  const f = fishModel('arapaima', cls, 'swim');
  f.position.set(x, -depth, -out);
  f.rotation.y = yaw;
  world.scene.add(f);
  fish.push(f);
}
const DEPTHS = [0.4, 1, 2];
[6, 12, 25].forEach((out, row) => {
  DEPTHS.forEach((depth, i) => addFish('medium', out, (i - 1) * (2.6 + row * 1.4), depth, 0.3 * (i - 1) + row * 0.4));
});
addFish('baby', 8, -1.4, 0.4, 0.5);
addFish('baby', 8, 1.4, 1, -0.4);

const post = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 1.26, 4, 10), new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.8 }));
post.castShadow = true;
world.scene.add(post);
const raft = new THREE.Mesh(new THREE.BoxGeometry(3, 0.3, 4), new THREE.MeshStandardMaterial({ color: 0x9a7a52, roughness: 0.9 }));
raft.castShadow = true;
raft.receiveShadow = true;
world.scene.add(raft);

const VIEWS: Record<string, { from: [number, number, number]; at: [number, number, number]; fov?: number }> = {
  game: { from: [0, 6, 7], at: [0, 0, -14] },
  wide: { from: [0, 17, 33], at: [0, 0, -14] },
  low: { from: [0.9, 1.5, 1.6], at: [0, 0.6, -40] },
  back: { from: [14, 7, -46], at: [0, 1.5, 6] },
  down: { from: [0, 9, -4.5], at: [0, 0, -7], fov: 40 },
  above: { from: [0, 150, 11], at: [0, 0, 10], fov: 60 },
};

let W = 0;
let H = 0;
function fit(): void {
  if (W === window.innerWidth && H === window.innerHeight) return;
  W = window.innerWidth;
  H = window.innerHeight;
  renderer.setSize(W, H, false);
  world.resize(W, H, 1);
  camera.aspect = W / H;
}

let clock = 0;
function step(dt: number): void {
  clock += dt;
  world.update(dt);
  const ground = world.groundHeight(0, 0);
  // The stand-in angler: on the sand at home, on a raft riding the water elsewhere.
  raft.visible = ground === null;
  const deck = ground ?? world.waterHeight(0, 0) + 0.2;
  raft.position.set(0, deck - 0.15, 0);
  post.position.set(0, deck + 0.85, 0);
  for (const f of fish) wiggle(f, clock, 0.6);
}

window.__worldLab = {
  ready: false,
  places: PLACES.map((p) => p.id),
  views: Object.keys(VIEWS),
  view(place, view, hours) {
    const v = VIEWS[view];
    if (!v) return `no view called "${view}"`;
    if (!PLACES.some((p) => p.id === place)) return `no place called "${place}"`;
    fit();
    world.setPlace(place as PlaceId);
    world.setTimeOfDay(hours ?? 10.5);
    camera.fov = v.fov ?? 50;
    camera.position.set(...v.from);
    camera.lookAt(...v.at);
    camera.updateProjectionMatrix();
    // Let the waves run for a moment so every picture is of moving water.
    for (let i = 0; i < 12; i++) step(0.25);
    world.render(camera);
    world.render(camera);
    return 'ok';
  },
  timing(frames = 20) {
    const gl = renderer.getContext();
    const px = new Uint8Array(4);
    // Reading a pixel back makes the browser finish drawing before the clock is read.
    const draw = () => {
      step(1 / 60);
      world.render(camera);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    };
    draw();
    const t0 = performance.now();
    for (let i = 0; i < frames; i++) draw();
    renderer.info.autoReset = false;
    renderer.info.reset();
    world.render(camera);
    const info = { triangles: renderer.info.render.triangles, calls: renderer.info.render.calls };
    renderer.info.autoReset = true;
    return { frameMs: Math.round(((performance.now() - t0) / frames) * 10) / 10, ...info };
  },
  parts: { world: null, renderer: null, camera: null },
  probe() {
    return {
      waterAtAngler: world.waterHeight(0, 0),
      waterOut20: world.waterHeight(0, -20),
      groundAtAngler: world.groundHeight(0, 0),
      groundOut5: world.groundHeight(0, -5),
      groundBehind10: world.groundHeight(0, 10),
    };
  },
};
window.__worldLab.parts = { world, renderer, camera };
window.__worldLab.ready = true;
