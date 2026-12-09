/**
 * The fish gallery: every fish model there is, on one page. For each of the
 * twenty fish and each size it shows the owner's picture beside a model you can
 * turn: the quick picture model (tools/fish_bake/quick.py, all 74 pictures), the
 * careful picture model (tools/fish_bake/dorado.py, the dorado only) and the
 * model built in code (src/fish/, six fish so far). Not part of the game.
 * `node tools/build-gallery.mjs` builds it into one file, dist/fish-gallery.html.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { disposeFish, fishClasses, fishKinds, fishLength, fishModel, fishStats, prepareFish, wiggle } from '../src/fish/kit';
import '../src/fish/species/index';
import { CLASS_LABEL, ROSTER, classBand, formatWeight, type SizeClass, type SpeciesId } from '../src/game/catch';
import doradoBaby from '../models/dorado/baby.glb';
import doradoAdult from '../models/dorado/adult.glb';
import doradoMassive from '../models/dorado/massive.glb';

/** One quick picture model, as tools/fish_bake/quick.py describes it, with its two pictures packed in by the build. */
interface Quick { id: string; w: number; h: number; grid: [number, number]; thick: number; fills: number; flat: boolean; kb: number; tex: string; shape: string }
/** Filled in by the build. */
declare const __DORADO__: { id: string; length_m: number; triangles: number; kb: number }[];
const QUICK = JSON.parse(document.getElementById('data')!.textContent || '{}') as Record<string, Quick[]>;
const GLB: Record<string, Uint8Array> = { baby: doradoBaby, adult: doradoAdult, massive: doradoMassive };

type MethodId = 'quick' | 'careful' | 'code';
const METHOD_LABEL: Record<MethodId, string> = {
  quick: 'From your picture',
  careful: 'From your picture, careful version',
  code: 'Built in code',
};
const coded = new Set(fishKinds());
function methodsFor(fish: string): MethodId[] {
  const m: MethodId[] = ['quick'];
  if (fish === 'dorado') m.push('careful');
  if (coded.has(fish)) m.push('code');
  return m;
}
function sizesFor(fish: string, method: MethodId): string[] {
  if (method === 'code') return fishClasses(fish).map((c) => c.id);
  if (method === 'careful') return __DORADO__.map((s) => s.id);
  return QUICK[fish].map((s) => s.id);
}
/** How long to draw a fish, in metres. Only the six coded fish have agreed lengths; the rest are drawn one metre long. */
function lengthOf(fish: string, size: string, method: MethodId): number {
  if (method === 'careful') return __DORADO__.find((s) => s.id === size)?.length_m ?? 1;
  if (coded.has(fish) && fishClasses(fish).some((c) => c.id === size)) return fishLength(fish, size);
  return 1;
}

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const stage = $('stage');
const canvas = $<HTMLCanvasElement>('view');
const picture = $<HTMLImageElement>('picture');
const status = $('status');
const facts = $('facts');
const picker = $<HTMLSelectElement>('fish');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const key = new THREE.DirectionalLight(0xffffff, 2.2);
const fill = new THREE.DirectionalLight(0xffffff, 0.45);
const hemi = new THREE.HemisphereLight(0xffffff, 0xc8c2b6, 0.9);
fill.position.set(1, -2, -2);
scene.add(key, fill, hemi);
const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 200);
const controls = new OrbitControls(camera, canvas);
controls.enablePan = false;
controls.enableDamping = true;

const LIGHTS = {
  studio: { bg: 0xeef2f3, env: 0.55, key: 2.2, keyColor: 0xffffff, hemi: 0.9, sky: 0xffffff, ground: 0xc8c2b6 },
  water: { bg: 0x0b3a44, env: 0.18, key: 2.4, keyColor: 0xcfeff2, hemi: 0.55, sky: 0x9fd8e0, ground: 0x0a2c38 },
};
function setLight(name: keyof typeof LIGHTS): void {
  const l = LIGHTS[name];
  scene.background = new THREE.Color(l.bg);
  scene.environmentIntensity = l.env;
  key.intensity = l.key;
  key.color.set(l.keyColor);
  key.position.set(name === 'water' ? 0 : -1.5, 4, name === 'water' ? -0.6 : -3);
  hemi.intensity = l.hemi;
  hemi.color.set(l.sky);
  hemi.groundColor.set(l.ground);
  stage.dataset.light = name;
}

// The swimming bend for a model that did not come from the fish kit: the same formula as src/fish/kit.ts.
const WIGGLE_VERT = `
float fishXn = clamp((uWiggle.z - position.x) / uWiggle.w, 0.0, 1.0);
float fishPh = uWiggle.x - 5.2 * fishXn;
float fishA = uWiggle.y * uWiggle.w * (0.02 - 0.06 * fishXn + 0.2 * fishXn * fishXn);
float fishDA = uWiggle.y * uWiggle.w * (-0.06 + 0.4 * fishXn);
float fishSlope = -(fishDA * sin(fishPh) - 5.2 * fishA * cos(fishPh)) / uWiggle.w;
`;
function bendable(root: THREE.Object3D): THREE.Vector4 {
  const box = new THREE.Box3().setFromObject(root);
  const u = { value: new THREE.Vector4(0, 0, box.max.x, box.max.x - box.min.x) };
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const m = mesh.material as THREE.MeshStandardMaterial;
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uWiggle = u;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform vec4 uWiggle;')
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${WIGGLE_VERT}\nobjectNormal.x -= fishSlope * objectNormal.z;\nobjectNormal = normalize(objectNormal);`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z += fishA * sin(fishPh);');
    };
    m.customProgramCacheKey = () => 'picture-fish-bend';
    m.needsUpdate = true;
  });
  return u.value;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('picture did not load'));
    im.src = src;
  });
}

/**
 * A quick picture model: the picture on both sides of a grid that is puffed out by the shape picture.
 * Head toward +X, back up +Y, the painted side toward -Z, like the careful models. A flat fish (the ray, painted
 * from above) is laid down with its painted side up.
 */
async function quickModel(q: Quick, length: number): Promise<{ root: THREE.Group; triangles: number }> {
  const [tex, shape] = await Promise.all([loadImage(q.tex), loadImage(q.shape)]);
  const [gw, gh] = q.grid;
  const c = document.createElement('canvas');
  c.width = gw;
  c.height = gh;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(shape, 0, 0);
  const px = ctx.getImageData(0, 0, gw, gh).data;
  const wide = length / q.fills;
  const high = (wide * q.h) / q.w;
  const raw = new Float32Array(gw * gh);
  const near = new Uint8Array(gw * gh);
  for (let i = 0; i < gw * gh; i++) {
    raw[i] = (px[i * 4] / 255) * q.thick * wide;
    near[i] = px[i * 4 + 1] > 127 ? 1 : 0;
  }
  // the shape picture has only 256 steps of thickness: one soft pass takes the steps out
  const z = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j++) {
    for (let i = 0; i < gw; i++) {
      let sum = 0, n = 0;
      for (let b = -1; b <= 1; b++) {
        for (let a = -1; a <= 1; a++) {
          const x = i + a, y = j + b;
          if (x < 0 || y < 0 || x >= gw || y >= gh) continue;
          const wgt = a === 0 && b === 0 ? 4 : a === 0 || b === 0 ? 2 : 1;
          sum += raw[y * gw + x] * wgt;
          n += wgt;
        }
      }
      z[j * gw + i] = raw[j * gw + i] > 0 ? sum / n : 0;
    }
  }
  const count = gw * gh;
  const pos = new Float32Array(count * 6);
  const uv = new Float32Array(count * 4);
  for (let j = 0; j < gh; j++) {
    for (let i = 0; i < gw; i++) {
      const k = j * gw + i;
      const u = (i + 0.5) / gw, v = (j + 0.5) / gh;
      for (const side of [0, 1]) {
        const o = (k + side * count) * 3;
        pos[o] = (0.5 - u) * wide;
        pos[o + 1] = (0.5 - v) * high;
        pos[o + 2] = side === 0 ? -z[k] : z[k];
        uv[(k + side * count) * 2] = u;
        uv[(k + side * count) * 2 + 1] = 1 - v;
      }
    }
  }
  const index: number[] = [];
  for (let j = 0; j < gh - 1; j++) {
    for (let i = 0; i < gw - 1; i++) {
      const a = j * gw + i, b = a + 1, d = a + gw, e = d + 1;
      if (!(near[a] && near[b] && near[d] && near[e])) continue;
      index.push(a, d, e, a, e, b);
      index.push(a + count, e + count, d + count, a + count, b + count, e + count);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const map = new THREE.Texture(tex);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = renderer.capabilities.getMaxAnisotropy();
  map.needsUpdate = true;
  // the painting's own darks and lights, used as fine relief (scales, fin rays)
  const rc = document.createElement('canvas');
  rc.width = tex.naturalWidth;
  rc.height = tex.naturalHeight;
  const rctx = rc.getContext('2d')!;
  rctx.filter = 'grayscale(1)';
  rctx.drawImage(tex, 0, 0);
  const relief = new THREE.CanvasTexture(rc);
  const mat = new THREE.MeshStandardMaterial({ map, bumpMap: relief, bumpScale: 1.2, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.62, metalness: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  const root = new THREE.Group();
  root.add(mesh);
  if (q.flat) mesh.rotation.x = Math.PI / 2;
  return { root, triangles: index.length / 3 };
}
function disposeQuick(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    const m = mesh.material as THREE.MeshStandardMaterial;
    m.map?.dispose();
    m.bumpMap?.dispose();
    m.dispose();
  });
}

let fish = 'arapaima';
let method: MethodId = 'quick';
let size = 'supermassive';
let length = 1;
let model: THREE.Object3D | null = null;
let modelMethod: MethodId = 'quick';
let bend: THREE.Vector4 | null = null;
let phase = 0;
let swim = 0;
let view = 'quarter';
let ticket = 0;
let busy = true;
const glbCache = new Map<string, THREE.Object3D>();

function frameFish(): void {
  const L = length;
  const aspect = Math.max(0.4, canvas.clientWidth / Math.max(1, canvas.clientHeight));
  const d = Math.max((L * 1.16) / (0.536 * aspect), (L * 0.52) / 0.536);
  const at: Record<string, [number, number, number]> = {
    side: [0, 0, -d], far: [0, 0, d], above: [0, d, -d * 0.001], below: [0, -d, -d * 0.001], front: [d * 0.62, 0, -d * 0.001], quarter: [d * 0.5, d * 0.34, -d * 0.74],
  };
  camera.position.set(...(at[view] ?? at.side));
  camera.near = L * 0.02;
  camera.far = L * 30;
  camera.updateProjectionMatrix();
  controls.target.set(0, 0, 0);
  controls.minDistance = L * 0.35;
  controls.maxDistance = d * 3;
  controls.update();
}

function weightLine(): string {
  const rules = ROSTER.find((r) => r.id === fish);
  const at = rules ? rules.classes.indexOf(size as SizeClass) : -1;
  if (!rules || at < 0) return '';
  const [lo, hi] = classBand(fish as SpeciesId, at);
  return `${CLASS_LABEL[size as SizeClass]}: ${formatWeight(lo)} to ${formatWeight(hi)}. `;
}

async function show(): Promise<void> {
  const mine = ++ticket;
  busy = true;
  const q = QUICK[fish].find((s) => s.id === size) ?? QUICK[fish][QUICK[fish].length - 1];
  picture.src = q.tex;
  picture.alt = `Your picture of the ${size} ${fish}`;
  status.textContent = method === 'code' ? 'Painting the skin…' : 'Loading…';
  status.hidden = false;
  length = lengthOf(fish, size, method);
  let next: THREE.Object3D;
  let nextBend: THREE.Vector4 | null = null;
  let text = '';
  if (method === 'code') {
    await prepareFish(fish, size, 'hero', 10);
    if (mine !== ticket) return;
    next = fishModel(fish, size, 'hero');
    const st = fishStats(fish, size, 'hero');
    const light = fishStats(fish, size, 'swim');
    text = `Built in code: ${st.triangles.toLocaleString('en-US')} triangles, with a ${light.triangles.toLocaleString('en-US')}-triangle version for fish in the water. No picture file: the skin is painted by the code.`;
  } else if (method === 'careful') {
    let root = glbCache.get(size);
    if (!root) {
      const bytes = GLB[size];
      const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, '');
      root = gltf.scene;
      glbCache.set(size, root);
    }
    if (mine !== ticket) return;
    next = root;
    nextBend = (root.userData.bend as THREE.Vector4 | undefined) ?? bendable(root);
    root.userData.bend = nextBend;
    const d = __DORADO__.find((s) => s.id === size);
    text = `Your sword method, each picture read by hand: ${d?.triangles.toLocaleString('en-US')} triangles, a ${d?.kb} KB file. The back, belly and face are painted in.`;
  } else {
    const made = await quickModel(q, length);
    if (mine !== ticket) { disposeQuick(made.root); return; }
    next = made.root;
    nextBend = bendable(next);
    text = `Your picture with thickness, made automatically: ${made.triangles.toLocaleString('en-US')} triangles, a ${q.kb} KB file. The roundness is worked out from the outline.`;
  }
  if (model) {
    scene.remove(model);
    if (modelMethod === 'code') disposeFish(model);
    else if (modelMethod === 'quick') disposeQuick(model);
  }
  model = next;
  modelMethod = method;
  bend = nextBend;
  scene.add(model);
  facts.textContent = weightLine() + text;
  status.hidden = true;
  busy = false;
  frameFish();
}

function fitCanvas(): void {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(() => { fitCanvas(); }).observe(canvas);

/** A row of buttons where exactly one is pressed. */
function choices(holder: HTMLElement, items: { id: string; label: string }[], current: string, pick: (id: string) => void): void {
  holder.querySelectorAll('button').forEach((b) => b.remove());
  for (const item of items) {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = `${holder.id}-${item.id}`;
    b.textContent = item.label;
    b.setAttribute('aria-pressed', String(item.id === current));
    b.addEventListener('click', () => {
      holder.querySelectorAll('button').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
      pick(item.id);
    });
    holder.appendChild(b);
  }
}
const label = (id: string): string => CLASS_LABEL[id as SizeClass] ?? id.charAt(0).toUpperCase() + id.slice(1);
function viewButtons(): void {
  choices($('views'), [{ id: 'quarter', label: 'Three-quarter' }, { id: 'side', label: 'Side' }, { id: 'far', label: 'Other side' }, { id: 'above', label: 'Above' }, { id: 'below', label: 'Below' }, { id: 'front', label: 'Head-on' }], view, (id) => {
    view = id;
    frameFish();
  });
}
function sizeButtons(): void {
  const sizes = sizesFor(fish, method);
  if (!sizes.includes(size)) size = sizes[sizes.length - 1];
  choices($('sizes'), sizes.map((id) => ({ id, label: label(id) })), size, (id) => {
    size = id;
    void show();
  });
}
function methodButtons(): void {
  const methods = methodsFor(fish);
  if (!methods.includes(method)) method = 'quick';
  choices($('methods'), methods.map((id) => ({ id, label: METHOD_LABEL[id] })), method, (id) => {
    method = id as MethodId;
    sizeButtons();
    void show();
  });
}
function pickFish(id: string): void {
  fish = id;
  picker.value = id;
  // the ray is painted from above, so that is where to look at it from
  view = QUICK[fish][0].flat ? 'above' : view === 'above' && !QUICK[fish][0].flat ? 'quarter' : view;
  viewButtons();
  methodButtons();
  sizeButtons();
  void show();
}
for (const [water, title] of [['river', 'River fish'], ['sea', 'Sea fish']] as const) {
  const group = document.createElement('optgroup');
  group.label = title;
  for (const r of ROSTER.filter((x) => x.water === water && QUICK[x.id])) {
    const o = document.createElement('option');
    o.value = r.id;
    o.textContent = coded.has(r.id) ? `${r.name} (also built in code)` : r.name;
    group.appendChild(o);
  }
  picker.appendChild(group);
}
picker.addEventListener('change', () => pickFish(picker.value));
choices($('moves'), [{ id: '0', label: 'Still' }, { id: '0.3', label: 'Swimming' }, { id: '1', label: 'Fighting' }], '0', (id) => { swim = Number(id); });
choices($('lights'), [{ id: 'studio', label: 'Plain light' }, { id: 'water', label: 'Under water' }], 'studio', (id) => setLight(id as keyof typeof LIGHTS));

setLight('studio');
fitCanvas();
pickFish(fish);
let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (model) {
    if (modelMethod === 'code') wiggle(model, now / 1000, swim);
    else if (bend) {
      phase = (phase + dt * (5 + 11 * Math.min(1, swim))) % (Math.PI * 2000);
      bend.x = phase;
      bend.y = swim;
    }
  }
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
(window as unknown as { __gallery: unknown }).__gallery = {
  ready: () => !busy,
  fish: () => ROSTER.filter((r) => QUICK[r.id]).map((r) => r.id),
  methods: methodsFor,
  sizes: sizesFor,
  pick: (f: string, m: MethodId, s: string, v: string) => {
    fish = f;
    picker.value = f;
    method = m;
    size = s;
    view = v;
    viewButtons();
    methodButtons();
    sizeButtons();
    return show();
  },
};
