/**
 * The fish lab: a page that shows one fish at a time, the same way every
 * time, so a model can be checked against its reference picture. Not part of
 * the game. `tools/fish-look.mjs` builds this page, opens it in a headless
 * browser and saves a picture of each view to `lab/output/`.
 *
 * Views (all with the head to the LEFT, like the reference plates):
 *   plate        flat side view on white, no perspective: compare this one with the picture
 *   plate-far    the other side, same framing
 *   top          from straight above, no perspective
 *   belly        from straight below
 *   front        head-on
 *   threeq       a three-quarter view from the front, with perspective
 *   threeq-back  a three-quarter view from behind
 *   head, mid, tail   close-ups of the plate
 *   swim-0..3    from above while swimming, four moments of the tail beat
 *   water        under water, lit from above, as it will be seen in the game
 * and `lineup` shows every registered fish side by side at true scale.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { fishKinds, fishLength, fishModel, fishTriangles, wiggle, type FishKind } from '../src/fish/kit';
import '../src/fish/species/index';

declare global {
  interface Window {
    __lab: {
      ready: boolean;
      kinds: string[];
      views: string[];
      view: (kind: string, name: string) => string;
      info: (kind: string) => Record<string, unknown>;
    };
  }
}

const W = window.innerWidth;
const H = window.innerHeight;
const canvas = document.createElement('canvas');
document.body.appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene();
const WHITE = new THREE.Color(0xffffff);
const DEEP = new THREE.Color(0x0b3a44);
scene.background = WHITE;

// Soft studio light: a room to reflect (so shiny scales have something to
// show), a key light from above and in front, and a gentle fill from below.
const pmrem = new THREE.PMREMGenerator(renderer);
const studioEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = studioEnv;
scene.environmentIntensity = 0.55;
const key = new THREE.DirectionalLight(0xffffff, 2.2);
const fill = new THREE.DirectionalLight(0xffffff, 0.5);
const hemi = new THREE.HemisphereLight(0xffffff, 0xd8d2c8, 0.9);
scene.add(key, fill, hemi, key.target, fill.target);

const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
const persp = new THREE.PerspectiveCamera(32, W / H, 0.01, 200);

const made = new Map<FishKind, THREE.Group>();
const lineup = new THREE.Group();
lineup.visible = false;
scene.add(lineup);

function fishFor(kind: FishKind): THREE.Group {
  let f = made.get(kind);
  if (!f) {
    f = fishModel(kind);
    f.visible = false;
    scene.add(f);
    made.set(kind, f);
  }
  return f;
}

const box = new THREE.Box3();
const size = new THREE.Vector3();
const centre = new THREE.Vector3();

/** Sets the flat camera so a box of w x h (metres) fills the frame with a margin. */
function frameOrtho(w: number, h: number, margin = 1.08): void {
  const aspect = W / H;
  let halfW = (w / 2) * margin;
  let halfH = (h / 2) * margin;
  if (halfW / halfH > aspect) halfH = halfW / aspect;
  else halfW = halfH * aspect;
  ortho.left = -halfW;
  ortho.right = halfW;
  ortho.top = halfH;
  ortho.bottom = -halfH;
  ortho.updateProjectionMatrix();
}

interface Shot {
  cam: THREE.Camera;
  water?: boolean;
}

/**
 * Places the camera for a view. The fish sits at the origin, head at +x.
 * Seen from -z, +x is on the left of the picture, which is how the reference
 * plates are drawn.
 */
function aim(name: string, L: number): Shot | null {
  const flat = (dir: [number, number, number], up: [number, number, number], w: number, h: number, at: [number, number, number] = [0, 0, 0]): Shot => {
    frameOrtho(w, h);
    ortho.position.set(at[0] + dir[0] * 10, at[1] + dir[1] * 10, at[2] + dir[2] * 10);
    ortho.up.set(...up);
    ortho.lookAt(centre.set(...at));
    return { cam: ortho };
  };
  const view3 = (pos: [number, number, number], fov = 32): Shot => {
    persp.fov = fov;
    persp.updateProjectionMatrix();
    persp.position.set(pos[0] * L, pos[1] * L, pos[2] * L);
    persp.up.set(0, 1, 0);
    persp.lookAt(0, 0, 0);
    return { cam: persp };
  };
  const [sx, sy, sz] = [size.x, size.y, size.z];
  switch (name) {
    case 'plate':
      return flat([0, 0, -1], [0, 1, 0], sx, sy);
    case 'plate-far':
      return flat([0, 0, 1], [0, 1, 0], sx, sy);
    case 'top':
      return flat([0, 1, 0], [0, 0, 1], sx, Math.max(sz, sx * 0.3));
    case 'belly':
      return flat([0, -1, 0], [0, 0, -1], sx, Math.max(sz, sx * 0.3));
    case 'front':
      return flat([1, 0, 0], [0, 1, 0], Math.max(sz, sy) * 1.2, sy * 1.2);
    case 'head':
      return flat([0, 0, -1], [0, 1, 0], sx * 0.36, sy * 1.05, [sx * 0.33, 0, 0]);
    case 'mid':
      return flat([0, 0, -1], [0, 1, 0], sx * 0.36, sy * 1.05, [0, 0, 0]);
    case 'tail':
      return flat([0, 0, -1], [0, 1, 0], sx * 0.36, sy * 1.05, [-sx * 0.33, 0, 0]);
    case 'threeq':
      return view3([0.85, 0.3, -1.0]);
    case 'threeq-back':
      return view3([-0.9, 0.32, -0.95]);
    case 'swim-0':
    case 'swim-1':
    case 'swim-2':
    case 'swim-3':
      return flat([0, 1, 0], [0, 0, 1], sx, Math.max(sz, sx * 0.45));
    case 'water':
      return { ...view3([0.5, -0.12, -1.15], 40), water: true };
    default:
      return null;
  }
}

function light(shot: Shot): void {
  if (shot.water) {
    // Under water: light falls from straight above and everything fades to the water's colour.
    scene.background = DEEP;
    scene.fog = new THREE.FogExp2(DEEP.getHex(), 0.06);
    scene.environmentIntensity = 0.18;
    key.color.set(0xbfe8e0);
    key.intensity = 2.4;
    key.position.set(0.2, 10, -1);
    fill.color.set(0x2f8f98);
    fill.intensity = 0.35;
    fill.position.set(0, -10, -2);
    hemi.color.set(0x7fd0d0);
    hemi.groundColor.set(0x062a30);
    hemi.intensity = 0.8;
    return;
  }
  scene.background = WHITE;
  scene.fog = null;
  scene.environmentIntensity = 0.55;
  key.color.set(0xffffff);
  fill.color.set(0xffffff);
  hemi.color.set(0xffffff);
  hemi.groundColor.set(0xd8d2c8);
  hemi.intensity = 0.9;
  key.intensity = 2.2;
  fill.intensity = 0.5;
  // The key comes from above and a little toward the camera, wherever the camera is.
  const c = shot.cam.position.clone().normalize();
  key.position.copy(c).multiplyScalar(4).add(new THREE.Vector3(0, 7, 0));
  fill.position.copy(c).multiplyScalar(6).add(new THREE.Vector3(0, -3, 0));
}

function showLineup(): string {
  lineup.clear();
  const kinds = fishKinds();
  const gap = 0.06;
  let x = 0;
  let tall = 0;
  for (const k of kinds) {
    const f = fishModel(k);
    const L = fishLength(k);
    // heads to the left: the longest first would hide the small ones, so go small to large, left to right
    f.position.set(-(x + L / 2), 0, 0);
    x += L + gap;
    box.setFromObject(f).getSize(size);
    tall = Math.max(tall, size.y);
    lineup.add(f);
  }
  const total = x - gap;
  lineup.position.x = total / 2;
  lineup.visible = true;
  frameOrtho(total, tall);
  ortho.position.set(0, 0, -10);
  ortho.up.set(0, 1, 0);
  ortho.lookAt(0, 0, 0);
  light({ cam: ortho });
  renderer.render(scene, ortho);
  return 'ok';
}

function view(kind: string, name: string): string {
  for (const f of made.values()) f.visible = false;
  lineup.visible = false;
  if (name === 'lineup') return showLineup();
  if (!fishKinds().includes(kind)) return `no such fish: ${kind}`;
  const f = fishFor(kind);
  f.visible = true;
  f.position.set(0, 0, 0);
  f.rotation.set(0, 0, 0);
  wiggle(f, 0, 0);
  box.setFromObject(f).getSize(size);
  const L = fishLength(kind);
  const shot = aim(name, L);
  if (!shot) return `no such view: ${name}`;
  const swim = /^swim-(\d)$/.exec(name);
  if (swim) {
    // Run the swim for a moment, then stop at one of four points of the tail beat.
    const steps = 20 + Number(swim[1]) * 3;
    for (let i = 0; i <= steps; i++) wiggle(f, i / 60, 0.6);
  } else if (name === 'water') {
    for (let i = 0; i <= 24; i++) wiggle(f, i / 60, 0.3);
  }
  light(shot);
  renderer.render(scene, shot.cam);
  return 'ok';
}

function info(kind: string): Record<string, unknown> {
  const f = fishFor(kind);
  box.setFromObject(f).getSize(size);
  return { kind, lengthM: fishLength(kind), box: size.toArray().map((v) => +v.toFixed(4)), triangles: fishTriangles(kind) };
}

window.__lab = {
  ready: true,
  kinds: fishKinds(),
  views: ['plate', 'plate-far', 'top', 'belly', 'front', 'threeq', 'threeq-back', 'head', 'mid', 'tail', 'swim-0', 'swim-1', 'swim-2', 'swim-3', 'water'],
  view,
  info,
};
