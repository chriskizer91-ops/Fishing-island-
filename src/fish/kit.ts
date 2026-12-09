/**
 * The fish kit: builds a fish from a description of its species.
 *
 * A species is one file in `species/` (see `form.ts` for the format and
 * `species/arapaima.ts` for the pattern): its size classes, and one
 * description of the fish written as a function of the class. The kit turns
 * that into a single mesh (body, fins and eyes together) with two code-painted
 * textures (colour, and surface detail: scale relief, roughness, metal), and
 * a swimming flex done in the vertex shader (no bones).
 *
 * Every fish can be built at two levels of detail from the same description:
 *   'hero'  for the catch card and close views (about 17,000 triangles, 2048 x 1024 textures);
 *   'swim'  for fish in the water, where several are on screen (about 2,000 triangles, 512 x 256).
 *
 * `fishModel(kind, cls, detail)` gives a new Object3D at real size in metres:
 * length along +x with the head at +x, back up (+y), centred on its bounding
 * box. `wiggle(obj, time, amount)` flexes it: call every frame with the clock
 * in seconds; amount 0 is still, 0.3 a gentle swim, 1 a fish thrashing on the
 * line.
 *
 * Painting a hero texture takes about a second, so do not let `fishModel`
 * paint it in the middle of play: call `prepareFish(kind, cls, 'hero')` while
 * the fish is still being fought. It paints a little each frame and resolves
 * when the fish is ready. `releaseFish` frees a hero's textures afterwards.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TAU, clamp } from './paintkit';
import { growthOf, type Form, type SizeClass, type SpeciesDef } from './form';
import { Body, DETAILS, bodyGeo, eyeGeo, finGeo, finSurfs, layoutSheet, type Detail, type FinSurf, type Rect, type Sheet } from './shape';
import { paintSheet, type Painted } from './skin';

export type { Detail } from './shape';
export type { SizeClass, SpeciesDef } from './form';

/** A species' name in the code, e.g. 'arapaima'. */
export type FishKind = string;
/** A size class's name in the code, e.g. 'baby', 'massive'. */
export type FishClass = string;

// ---------------------------------------------------------------------------
// The species list
// ---------------------------------------------------------------------------

const SPECIES = new Map<FishKind, SpeciesDef>();

/** Adds a species to the kit (each file under `species/` is added in `species/index.ts`). */
export function registerSpecies(kind: FishKind, def: SpeciesDef): void {
  SPECIES.set(kind, def);
  for (const k of [...shapes.keys()]) if (k.startsWith(kind + '/')) shapes.delete(k);
  for (const k of [...parts.keys()]) if (k.startsWith(kind + '/')) dropParts(k);
}

/** Every registered species, in the order they were added. */
export function fishKinds(): FishKind[] {
  return [...SPECIES.keys()];
}

function speciesOf(kind: FishKind): SpeciesDef {
  const def = SPECIES.get(kind);
  if (!def) throw new Error(`fish: unknown kind "${kind}"`);
  return def;
}

/** The species' name as the player sees it. */
export function fishName(kind: FishKind): string {
  return speciesOf(kind).name;
}

/** A species' size classes, smallest first. */
export function fishClasses(kind: FishKind): SizeClass[] {
  return speciesOf(kind).classes;
}

/** The class used when none is asked for: the species' typical one (the middle class unless it says otherwise). */
export function typicalClass(kind: FishKind): FishClass {
  const def = speciesOf(kind);
  return def.typical ?? def.classes[Math.floor(def.classes.length / 2)].id;
}

function classIndex(kind: FishKind, cls?: FishClass): number {
  const def = speciesOf(kind);
  const id = cls ?? typicalClass(kind);
  const i = def.classes.findIndex((c) => c.id === id);
  if (i < 0) throw new Error(`fish: "${kind}" has no class "${id}" (it has ${def.classes.map((c) => c.id).join(', ')})`);
  return i;
}

/** Total length, snout to tail tip, in metres. */
export function fishLength(kind: FishKind, cls?: FishClass): number {
  return speciesOf(kind).classes[classIndex(kind, cls)].length;
}

// ---------------------------------------------------------------------------
// Building
// ---------------------------------------------------------------------------

/** What both levels of detail share for one class: the description, the body surface and the fins. */
interface Shaped {
  form: Form;
  body: Body;
  surfs: FinSurf[];
  twin: number[];
  length: number;
}
const shapes = new Map<string, Shaped>();

function shapeFor(kind: FishKind, index: number): Shaped {
  const key = `${kind}/${index}`;
  let s = shapes.get(key);
  if (!s) {
    const def = speciesOf(kind);
    const form = def.form(growthOf(def, index));
    const body = new Body(form);
    s = { form, body, ...finSurfs(body), length: def.classes[index].length };
    shapes.set(key, s);
  }
  return s;
}

export interface FishStats {
  triangles: number;
  texture: [number, number];
  /** Milliseconds spent building the mesh and painting the textures (0 until built). */
  meshMs: number;
  paintMs: number;
}

interface FishParts {
  geo: THREE.BufferGeometry;
  sheet: Sheet;
  /** The painting, until it is finished. */
  job: Generator<void, Painted> | null;
  map: THREE.DataTexture | null;
  detail: THREE.DataTexture | null;
  length: number;
  /** x of the snout tip (the head end), after centring. */
  headX: number;
  mouth: THREE.Vector3;
  stats: FishStats;
  waiting: Promise<void> | null;
}

const parts = new Map<string, FishParts>();
const keyOf = (kind: FishKind, index: number, detail: Detail): string => `${kind}/${index}/${detail}`;

function dropParts(key: string): void {
  const p = parts.get(key);
  if (!p) return;
  p.geo.dispose();
  p.map?.dispose();
  p.detail?.dispose();
  parts.delete(key);
}

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Builds the mesh and gets the painting ready to start (cheap: a few tens of milliseconds). */
function meshFor(kind: FishKind, index: number, detail: Detail): FishParts {
  const key = keyOf(kind, index, detail);
  const hit = parts.get(key);
  if (hit) return hit;
  const t0 = now();
  const sp = shapeFor(kind, index);
  const det = DETAILS[detail];
  const { body, surfs, twin } = sp;
  const eye = sp.form.head.eye;

  // The texture sheet: the body, then one picture per fin (a pair shares one), then the eye (given extra room).
  const own = surfs.map((_, i) => twin[i] === i);
  const items = surfs.filter((_, i) => own[i]).map((f) => ({ w: f.span, h: f.len }));
  items.push({ w: eye.r * 5, h: eye.r * 5 });
  const sheet = layoutSheet(det.tex[0], det.tex[1], items, body.sEnd);
  const finRects: (Rect | null)[] = [];
  const rectOf: Rect[] = [];
  let n = 0;
  for (let i = 0; i < surfs.length; i++) {
    if (own[i]) {
      rectOf[i] = sheet.rects[n++];
      finRects.push(rectOf[i]);
    } else {
      rectOf[i] = rectOf[twin[i]];
      finRects.push(null);
    }
  }
  const eyeRect = sheet.rects[n];

  const pieces = [bodyGeo(body, det, sheet), eyeGeo(body, 1, det, sheet, eyeRect), eyeGeo(body, -1, det, sheet, eyeRect), ...surfs.map((f, i) => finGeo(f, det, sheet, rectOf[i]))];
  for (const g of pieces) g.deleteAttribute('color');
  const geo = mergeGeometries(pieces);
  if (!geo) throw new Error('fish: could not merge geometries');
  for (const g of pieces) g.dispose();

  // Scale to real length, then centre on the bounding box.
  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  const k = sp.length / (box.max.x - box.min.x);
  const cx = ((box.min.x + box.max.x) / 2) * k;
  const cy = ((box.min.y + box.max.y) / 2) * k;
  const snout = body.pos(0, 0.5, 1);
  geo.scale(k, k, k);
  geo.translate(-cx, -cy, 0);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const p: FishParts = {
    geo,
    sheet,
    job: paintSheet(body, sheet, surfs, finRects, eyeRect),
    map: null,
    detail: null,
    length: sp.length,
    headX: snout[0] * k - cx,
    mouth: new THREE.Vector3(snout[0] * k - cx, snout[1] * k - cy, 0),
    stats: { triangles: geo.index!.count / 3, texture: [det.tex[0], det.tex[1]], meshMs: now() - t0, paintMs: 0 },
    waiting: null,
  };
  parts.set(key, p);
  return p;
}

function dataTexture(name: string, data: Uint8Array, w: number, h: number, colour: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.name = name;
  t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 4;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Paints for up to `budgetMs`; true when the textures are finished. */
function paintSome(key: string, p: FishParts, budgetMs: number): boolean {
  if (!p.job) return true;
  const t0 = now();
  for (;;) {
    const r = p.job.next();
    if (r.done) {
      const { W, H, colour, detail } = r.value;
      p.map = dataTexture(`fish:${key}:colour`, colour, W, H, true);
      p.detail = dataTexture(`fish:${key}:detail`, detail, W, H, false);
      p.job = null;
      p.stats.paintMs += now() - t0;
      return true;
    }
    if (now() - t0 >= budgetMs) break;
  }
  p.stats.paintMs += now() - t0;
  return false;
}

function partsFor(kind: FishKind, index: number, detail: Detail): FishParts {
  const p = meshFor(kind, index, detail);
  if (p.job) paintSome(keyOf(kind, index, detail), p, Infinity);
  return p;
}

// ---------------------------------------------------------------------------
// The material: one for the whole fish, with the side-to-side flex in the vertex shader
// ---------------------------------------------------------------------------

const WIGGLE_VERT = /* glsl */ `
float fishXn = clamp((uWiggle.z - position.x) / uWiggle.w, 0.0, 1.0);
float fishPh = uWiggle.x - 5.2 * fishXn;
float fishA = uWiggle.y * uWiggle.w * (0.02 - 0.06 * fishXn + 0.2 * fishXn * fishXn);
float fishDA = uWiggle.y * uWiggle.w * (-0.06 + 0.4 * fishXn);
float fishSlope = -(fishDA * sin(fishPh) - 5.2 * fishA * cos(fishPh)) / uWiggle.w;
`;

function fishMaterial(p: FishParts, uniforms: { uWiggle: { value: THREE.Vector4 } }): THREE.MeshStandardMaterial {
  // The detail texture holds the skin's facing in red and green, its roughness in blue and its metal in alpha.
  const m = new THREE.MeshStandardMaterial({ map: p.map, normalMap: p.detail, roughness: 1, metalness: 1 });
  m.name = 'fish:skin';
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uWiggle = uniforms.uWiggle;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uWiggle;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${WIGGLE_VERT}\nobjectNormal.x -= fishSlope * objectNormal.z;\nobjectNormal = normalize(objectNormal);`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z += fishA * sin(fishPh);');
    shader.fragmentShader = shader.fragmentShader
      // (roughness comes before metalness, and both before the normal, in the standard material's fragment shader)
      .replace('#include <roughnessmap_fragment>', 'vec4 fishD = texture2D( normalMap, vNormalMapUv );\nfloat roughnessFactor = roughness * fishD.b;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * fishD.a;')
      .replace(
        '#include <normal_fragment_maps>',
        'vec3 mapN = vec3( ( fishD.xy * 2.0 - 1.0 ) * normalScale, 0.0 );\nmapN.z = sqrt( max( 0.0, 1.0 - dot( mapN.xy, mapN.xy ) ) );\nnormal = normalize( tbn * mapN );',
      );
  };
  m.customProgramCacheKey = () => 'fish-skin-2';
  return m;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * A new fish at real size in metres: length along +x, head at +x, back up,
 * centred on its bounding box. `cls` is one of the species' size classes
 * (default: its typical one); `detail` is 'swim' (default) or 'hero'.
 * `userData` holds `kind`, `cls`, `detail`, `length` (m) and `mouth` (the
 * snout tip, where a hook would be, in the fish's own space).
 *
 * Geometry and textures are shared between fish of the same kind, class and
 * detail; call `disposeFish` when you drop one to free its material. If the
 * textures are not painted yet this paints them on the spot (a stutter for a
 * hero): call `prepareFish` beforehand.
 */
export function fishModel(kind: FishKind, cls?: FishClass, detail: Detail = 'swim'): THREE.Group {
  const index = classIndex(kind, cls);
  const p = partsFor(kind, index, detail);
  const id = speciesOf(kind).classes[index].id;
  const uniforms = { uWiggle: { value: new THREE.Vector4(0, 0, p.headX, p.length) } };
  const g = new THREE.Group();
  g.name = `fish:${kind}:${id}`;
  const mesh = new THREE.Mesh(p.geo, fishMaterial(p, uniforms));
  mesh.name = 'fish:skin';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);
  g.userData = { kind, cls: id, detail, length: p.length, mouth: p.mouth.clone(), wiggle: uniforms.uWiggle.value, phase: 0, lastTime: NaN };
  return g;
}

/**
 * Flexes a fish's body, fins and tail from side to side. Call it every frame
 * with the clock in seconds; amount 0 = still, 0.3 = a gentle swim, 1 =
 * thrashing on the line. It speeds up with the amount.
 */
export function wiggle(obj: THREE.Object3D, time: number, amount: number): void {
  const u = obj.userData as { wiggle?: THREE.Vector4; phase: number; lastTime: number };
  if (!u.wiggle) return;
  const a = clamp(amount, 0, 1.5);
  const dt = Number.isFinite(u.lastTime) ? clamp(time - u.lastTime, 0, 0.1) : 0;
  u.lastTime = time;
  u.phase = (u.phase + dt * (5 + 11 * Math.min(1, a))) % (TAU * 1000);
  u.wiggle.x = u.phase;
  u.wiggle.y = a;
}

/** Frees the material of a fish made by `fishModel` (the shared geometry and textures stay). */
export function disposeFish(obj: THREE.Object3D): void {
  obj.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (m) for (const mat of Array.isArray(m) ? m : [m]) mat.dispose();
  });
}

/**
 * Gets a fish ready without a stutter: builds its mesh, then paints its
 * textures a few milliseconds at a time (`budgetMs` per step, one step per
 * timer tick) and resolves when `fishModel` will return at once. Safe to call
 * again for the same fish while it is still painting.
 */
export function prepareFish(kind: FishKind, cls?: FishClass, detail: Detail = 'swim', budgetMs = 6): Promise<void> {
  const index = classIndex(kind, cls);
  const key = keyOf(kind, index, detail);
  const p = meshFor(kind, index, detail);
  if (!p.job) return Promise.resolve();
  p.waiting ??= new Promise<void>((resolve) => {
    const step = (): void => {
      // (the fish may have been finished by a direct fishModel call, or released, in the meantime)
      if (parts.get(key) !== p || paintSome(key, p, budgetMs)) {
        p.waiting = null;
        resolve();
      } else setTimeout(step, 0);
    };
    setTimeout(step, 0);
  });
  return p.waiting;
}

/** Frees the shared mesh and textures of one build (e.g. a hero once its catch card closes). Fish still using it must be dropped first. */
export function releaseFish(kind: FishKind, cls?: FishClass, detail: Detail = 'hero'): void {
  dropParts(keyOf(kind, classIndex(kind, cls), detail));
}

/** Triangle count, texture size and build times of one build (builds it if needed). */
export function fishStats(kind: FishKind, cls?: FishClass, detail: Detail = 'swim'): FishStats {
  return { ...partsFor(kind, classIndex(kind, cls), detail).stats };
}
