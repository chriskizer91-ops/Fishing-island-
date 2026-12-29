/**
 * THE LAPTOP EDITION'S COPY of `src/fish/kit.ts`. What it adds, for species that ask (see the top of form.ts): a finer
 * close-up build, a wet scaleless skin (a clear film with sun glints, fins the sun shines through), and whiskers drawn
 * as a mesh of their own, so the fish is measured, centred and scaled by its body and not by how far its whiskers
 * reach. Every fish's shadow now bends with it.
 *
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
 *
 * Opt-in extras a species can ask for (documented at the top of `form.ts`, built
 * in `extras.ts`, painted in `skin.ts`): an open mouth with teeth and fangs,
 * whiskers that sway, see-through fins, thin separate spines, and the ray's
 * rippling swim. A species that asks for none of them is built exactly as
 * before, with the same material.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TAU, clamp } from '../../fish/paintkit';
import { growthOf, type Form, type SizeClass, type SpeciesDef } from './form';
import { Body, bodyGeo, detailFor, eyeGeo, finGeo, finSurfs, layoutSheet, type Detail, type FinSurf, type Rect, type Sheet } from './shape';
import { paintSheet, type ExtraRects, type Painted } from './skin';
import { MouthRig, barbelGeo, barbelPaths, barbelSizes, cavityGeo, cavitySize, openBodyGeo, swayAttr, teethGeo, type BarbelPath } from './extras';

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
  /** The whiskers, if it has any. */
  whiskers: THREE.BufferGeometry | null;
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
  /** Being painted by the background thread. */
  away: boolean;
  /** Opt-in looks the material must know about: see-through fins, swaying whiskers. */
  clear: boolean;
  sway: boolean;
  /** Swims like a ray (see `Form.swim`). */
  ripple: boolean;
  wet: Form['wet'];
}

const parts = new Map<string, FishParts>();
const keyOf = (kind: FishKind, index: number, detail: Detail): string => `${kind}/${index}/${detail}`;

function dropParts(key: string): void {
  const p = parts.get(key);
  if (!p) return;
  p.geo.dispose();
  p.whiskers?.dispose();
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
  const det = detailFor(sp.form, detail);
  const { body, surfs, twin } = sp;
  const eye = sp.form.head.eye;

  // The texture sheet: the body, then one picture per fin (a pair shares one), then the eye (given extra room).
  const own = surfs.map((_, i) => twin[i] === i);
  const items = surfs.filter((_, i) => own[i]).map((f) => ({ w: f.span, h: f.len }));
  items.push({ w: eye.r * 5, h: eye.r * 5 });
  // the opt-in parts (an open mouth, teeth, whiskers) get their pictures after the eye
  const rig = sp.form.head.mouth.open ? new MouthRig(body, det) : null;
  const bps: BarbelPath[] = sp.form.head.barbels?.length ? barbelPaths(body, rig) : [];
  const cav = rig ? cavitySize(rig) : null;
  const firstExtra = items.length;
  if (cav) items.push(cav);
  if (rig) for (let i = 0; i < rig.toothColours.length; i++) items.push({ w: 0.012, h: 0.02 });
  const bSizes = bps.length ? barbelSizes(body) : [];
  items.push(...bSizes);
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

  let extra: ExtraRects | null = null;
  let k0 = firstExtra;
  let strands: THREE.BufferGeometry[] = [];
  const pieces = [bodyGeo(body, det, sheet), eyeGeo(body, 1, det, sheet, eyeRect), eyeGeo(body, -1, det, sheet, eyeRect), ...surfs.map((f, i) => finGeo(f, det, sheet, rectOf[i]))];
  if (rig || bps.length) {
    const cavRect = cav ? sheet.rects[k0++] : null;
    const toothRects = rig ? rig.toothColours.map(() => sheet.rects[k0++]) : [];
    const barbelRects = bSizes.map(() => sheet.rects[k0++]);
    extra = { rig, cavity: cavRect, teeth: toothRects, barbels: barbelRects, cavitySize: cav, barbelPaths: bps };
    if (rig) {
      // the open mouth replaces the plain body
      pieces[0].dispose();
      pieces.splice(0, 1, ...openBodyGeo(rig, sheet));
      pieces.push(cavityGeo(rig, sheet, cavRect!), ...teethGeo(rig, det, sheet, toothRects));
    }
    const defs = sp.form.head.barbels ?? [];
    const whiskers = bps.map((bp) => barbelGeo(bp, det, sheet, barbelRects[defs.indexOf(bp.def)]));
    whiskers.forEach((g, i) => swayAttr(g, bps[i]));
    strands = whiskers;
  }
  const join = (list: THREE.BufferGeometry[]): THREE.BufferGeometry => {
    for (const g of list) g.deleteAttribute('color');
    const all = mergeGeometries(list);
    if (!all) throw new Error('fish: could not merge geometries');
    for (const g of list) g.dispose();
    return all;
  };
  const geo = join(pieces);
  const whiskers = strands.length ? join(strands) : null;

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
  if (whiskers) {
    whiskers.scale(k, k, k);
    whiskers.translate(-cx, -cy, 0);
    whiskers.computeBoundingSphere();
    // (they swing about: never leave them out because the still ones would be off the screen)
    whiskers.boundingSphere!.radius *= 1.6;
  }

  const p: FishParts = {
    geo,
    whiskers,
    sheet,
    job: paintSheet(body, sheet, surfs, finRects, eyeRect, extra),
    map: null,
    detail: null,
    length: sp.length,
    headX: snout[0] * k - cx,
    mouth: new THREE.Vector3(snout[0] * k - cx, snout[1] * k - cy, 0),
    stats: { triangles: (geo.index!.count + (whiskers?.index?.count ?? 0)) / 3, texture: [det.tex[0], det.tex[1]], meshMs: now() - t0, paintMs: 0 },
    waiting: null,
    away: false,
    clear: false,
    sway: bps.length > 0 && bps.some((b) => (b.def.sway ?? 1) > 0),
    ripple: sp.form.swim === 'ripple',
    wet: sp.form.wet,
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
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

function finish(key: string, p: FishParts, { W, H, colour, detail, clear }: Painted): void {
  p.clear = clear;
  p.map = dataTexture(`fish:${key}:colour`, colour, W, H, true);
  p.detail = dataTexture(`fish:${key}:detail`, detail, W, H, false);
  p.job = null;
}

/** Paints a skin somewhere else (the background thread of `painter.ts`), or null to paint here. */
type Painter = (kind: FishKind, cls: FishClass, detail: Detail) => Promise<Painted>;
let painter: Painter | null = null;
export function setPainter(p: Painter | null): void {
  painter = p;
}
/** Sends a fish off to be painted, once; true while it is away. */
function sendAway(kind: FishKind, index: number, detail: Detail, p: FishParts): boolean {
  if (!painter || !p.job || p.away) return p.away;
  const key = keyOf(kind, index, detail);
  p.away = true;
  painter(kind, speciesOf(kind).classes[index].id, detail).then(
    (r) => {
      p.away = false;
      // (it may have been released, or painted here in a hurry, in the meantime)
      if (parts.get(key) === p && p.job) finish(key, p, r);
    },
    () => { p.away = false; painter = null; },
  );
  return true;
}
/** Paints a fish from start to end and hands over the pictures, keeping nothing (what the background thread does). */
export function paintAway(kind: FishKind, cls: FishClass, detail: Detail): Painted {
  const index = classIndex(kind, cls);
  const job = meshFor(kind, index, detail).job!;
  dropParts(keyOf(kind, index, detail));
  for (;;) {
    const r = job.next();
    if (r.done) return r.value;
  }
}

/** Paints for up to `budgetMs`; true when the textures are finished. */
function paintSome(key: string, p: FishParts, budgetMs: number): boolean {
  if (!p.job) return true;
  const t0 = now();
  for (;;) {
    const r = p.job.next();
    if (r.done) {
      finish(key, p, r.value);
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

/** Whiskers: points further along a whisker swing further and a little later than the head (fishSway = body lengths along it). */
const SWAY_VERT = /* glsl */ `
float fishSw = fishSway;
float fishSwA = uWiggle.y * uWiggle.w * fishSw * (0.35 + 2.2 * fishSw);
transformed.z += fishSwA * sin(uWiggle.x - 1.4 - 28.0 * fishSw);
transformed.y += 0.35 * fishSwA * cos(uWiggle.x * 0.5 - 18.0 * fishSw);
`;

/** A ray: waves run back along the edges of the disc (up and down, more the further out); only the tail sways. */
const RIPPLE_VERT = /* glsl */ `
float fishRk = abs(position.z) / uWiggle.w;
float fishRw = uWiggle.y * uWiggle.w * 1.6 * pow(fishRk, 1.5);
transformed.y += fishRw * sin(uWiggle.x * 0.8 - 9.0 * fishXn);
transformed.z += fishA * sin(fishPh) * smoothstep(0.4, 0.6, fishXn);
`;

/** See-through fins: the texture's alpha against a 4 x 4 ordered dither. */
const CLEAR_FRAG = /* glsl */ `
{
  ivec2 fishP = ivec2(mod(gl_FragCoord.xy, 4.0));
  int fishI = fishP.x + fishP.y * 4;
  float fishB = 0.0;
  if (fishI == 0) fishB = 0.0; else if (fishI == 1) fishB = 8.0; else if (fishI == 2) fishB = 2.0; else if (fishI == 3) fishB = 10.0;
  else if (fishI == 4) fishB = 12.0; else if (fishI == 5) fishB = 4.0; else if (fishI == 6) fishB = 14.0; else if (fishI == 7) fishB = 6.0;
  else if (fishI == 8) fishB = 3.0; else if (fishI == 9) fishB = 11.0; else if (fishI == 10) fishB = 1.0; else if (fishI == 11) fishB = 9.0;
  else if (fishI == 12) fishB = 15.0; else if (fishI == 13) fishB = 7.0; else if (fishI == 14) fishB = 13.0; else fishB = 5.0;
  if (diffuseColor.a < (fishB + 0.5) / 16.0) discard;
}
`;

/**
 * The landing's extras, every one off (0) unless asked for (`userData.fx`): x the tail sagging under its own weight
 * when it is held up by the jaw, y wet (a film of water: glossier, a sharp sun highlight, a little sky in it; the sky
 * picture is `userData.sky`), z marks the fish in the water's under-the-surface picture so the water over its back is
 * drawn clear rather than as foam. Used by the picture fish too.
 */
export interface FishFx {
  uFishFx: { value: THREE.Vector4 };
  uFishSky: { value: THREE.Texture | null };
}
export function fishFx(): FishFx {
  return { uFishFx: { value: new THREE.Vector4() }, uFishSky: { value: null } };
}
const FX_SAG_VERT = /* glsl */ `
transformed.y -= uFishFx.x * uWiggle.w * fishXn * fishXn;
`;
const FX_WET_FRAG = /* glsl */ `
if (uFishFx.z > 0.5) {
  // (close up, the blue of the sky is balanced out, as a camera would: silver reads as silver, gold as gold)
  vec3 skyS = reflectedLight.indirectSpecular;
  outgoingLight += 0.8 * (vec3(dot(skyS, vec3(0.3, 0.5, 0.2))) - skyS);
  outgoingLight *= vec3(1.02, 1.0, 0.96);
}
if (uFishFx.y > 0.0) {
  vec3 wetV = normalize(vViewPosition);
  vec3 wetN = normalize(mix(normal, nonPerturbedNormal, 0.3));
  // (a film of water: a weak mirror, strongest where it turns away from the eye, but never a white edge)
  float wetF = 0.02 + 0.22 * pow(1.0 - abs(dot(wetN, wetV)), 4.0);
  vec3 wetR = inverseTransformDirection(reflect(-wetV, wetN), viewMatrix);
  vec3 wetSky = textureCube(uFishSky, vec3(wetR.x, abs(wetR.y), wetR.z)).rgb;
  // (below the horizon it sees the sea: much darker)
  wetSky *= mix(0.25, 1.0, smoothstep(-0.15, 0.1, wetR.y));
  vec3 wetSun = vec3(0.0);
  #if NUM_DIR_LIGHTS > 0
  {
    vec3 wetL = directionalLights[0].direction;
    float nh = max(dot(wetN, normalize(wetL + wetV)), 0.0);
    wetSun = directionalLights[0].color * (pow(nh, 1200.0) * 9.0 + pow(nh, 160.0) * 0.12) * smoothstep(0.0, 0.2, dot(wetN, wetL));
  }
  #endif
  // the film darkens and deepens the colours under it a little
  float wetG = dot(outgoingLight, vec3(0.333));
  outgoingLight = mix(outgoingLight, max(vec3(0.0), mix(vec3(wetG), outgoingLight, 1.12)) * 1.12, uFishFx.y);
  outgoingLight += uFishFx.y * (mix(vec3(dot(wetSky, vec3(0.333))), wetSky, 0.12) * wetF * 0.75 + wetSun);
}
`;
/** The mark goes only into the hidden picture (drawn without tone mapping): on the screen it would let the page behind show through. */
const FX_MARK_FRAG = /* glsl */ `
#ifndef TONE_MAPPING
if (uFishFx.z > 0.5) gl_FragColor.a = 0.25;
#endif
`;
/** Adds the extras to a fish material's shader (after its own changes). */
export function addFishFx(shader: THREE.WebGLProgramParametersWithUniforms, fx: FishFx): void {
  shader.uniforms.uFishFx = fx.uFishFx;
  shader.uniforms.uFishSky = fx.uFishSky;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nuniform vec4 uFishFx;')
    .replace('transformed.z += fishA * sin(fishPh);', `transformed.z += fishA * sin(fishPh);\n${FX_SAG_VERT}`)
    .replace('objectNormal = normalize(objectNormal);', 'objectNormal.x -= 2.0 * uFishFx.x * fishXn * objectNormal.y;\nobjectNormal = normalize(objectNormal);');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform vec4 uFishFx;\nuniform samplerCube uFishSky;')
    .replace('#include <opaque_fragment>', `${FX_WET_FRAG}\n#include <opaque_fragment>\n${FX_MARK_FRAG}`);
}

/** A wet skin (see `Form.wet`): the film follows the skin's bumps only in part, so glints break up; thin fins let the sun through. */
const WET_FILM_FRAG = /* glsl */ `
#include <clearcoat_normal_fragment_begin>
clearcoatNormal = normalize(mix(nonPerturbedNormal, normal, 0.45));
`;
/** The rougher the paint the thinner the film: half on the fins, none where it is 1 (inside the mouth, where no light reaches). */
const WET_DULL_FRAG = /* glsl */ `
#include <lights_physical_fragment>
{
  float lit = 1.0 - smoothstep(0.55, 0.95, fishD.b);
  material.clearcoat *= lit;
  material.specularColorBlended *= lit;
  material.specularF90 *= lit;
}
`;
const WET_GLOW_FRAG = /* glsl */ `
#include <lights_fragment_end>
// (light wanders about inside soft wet skin: its shaded side is never as dark as a hard thing's)
reflectedLight.indirectDiffuse *= 1.35;
#if NUM_DIR_LIGHTS > 0
{
  // the sun behind a thin fin: its own colour, deepened, on the side in the shade
  float thin = fishD.a;
  if (thin > 0.02) {
    float back = saturate(dot(-normal, directionalLights[0].direction));
    vec3 hue = diffuseColor.rgb * (0.7 + 0.4 * diffuseColor.rgb);
    reflectedLight.directDiffuse += WET_GLOW * thin * back * hue * directionalLights[0].color * RECIPROCAL_PI;
  }
}
#endif
`;

/** The shadow bends with the fish. */
function shadowMaterial(uniforms: { uWiggle: { value: THREE.Vector4 } }, ripple: boolean): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial();
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uWiggle = uniforms.uWiggle;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uWiggle;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${WIGGLE_VERT}\n${ripple ? RIPPLE_VERT : 'transformed.z += fishA * sin(fishPh);'}`);
  };
  m.customProgramCacheKey = () => `fish-shadow${ripple ? '-ripple' : ''}`;
  return m;
}

function fishMaterial(p: FishParts, uniforms: { uWiggle: { value: THREE.Vector4 } } & FishFx, whisker = false): THREE.MeshStandardMaterial {
  // The detail texture holds the skin's facing in red and green, its roughness in blue and its metal in alpha.
  const wet = p.wet;
  const look = { map: p.map, normalMap: p.detail, roughness: 1, metalness: 1 };
  const m = wet
    ? new THREE.MeshPhysicalMaterial({ ...look, clearcoat: wet.coat, clearcoatRoughness: wet.gloss, specularIntensity: 0.9 })
    : new THREE.MeshStandardMaterial(look);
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
      )
      // wet: a glossier skin
      .replace('float roughnessFactor = roughness * fishD.b;', 'float roughnessFactor = roughness * fishD.b * (1.0 - 0.2 * uFishFx.y);');
    if (wet) {
      shader.fragmentShader = shader.fragmentShader
        .replace('float metalnessFactor = metalness * fishD.a;', 'float metalnessFactor = 0.0;')
        .replace('#include <clearcoat_normal_fragment_begin>', WET_FILM_FRAG)
        .replace('#include <lights_physical_fragment>', WET_DULL_FRAG)
        .replace('#include <lights_fragment_end>', WET_GLOW_FRAG.replace('WET_GLOW', wet.glow.toFixed(3)));
    }
    addFishFx(shader, uniforms);
    // (a wet skin has its own film already: the landing's extra one is laid on thinly, or thin fins turn white)
    if (wet) shader.fragmentShader = shader.fragmentShader.replace('outgoingLight += uFishFx.y * (', 'outgoingLight += 0.3 * uFishFx.y * (');
  };
  // Opt-in: see-through fins are drawn by dithering (each pixel either drawn or skipped against a
  // fixed 4 x 4 pattern), so the fish still writes depth and needs no sorting; whiskers sway.
  const clear = p.clear;
  const sway = p.sway && whisker;
  const ripple = p.ripple;
  if (clear || sway || ripple) {
    const plain = m.onBeforeCompile;
    m.onBeforeCompile = (shader, r) => {
      plain(shader, r);
      if (ripple) shader.vertexShader = shader.vertexShader.replace('transformed.z += fishA * sin(fishPh);', RIPPLE_VERT);
      if (sway) {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nattribute float fishSway;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>\n${SWAY_VERT}`);
      }
      if (clear) {
        shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', `#include <alphatest_fragment>\n${CLEAR_FRAG}`);
      }
    };
  }
  m.customProgramCacheKey = () => (clear || sway || ripple || wet ? `fish-skin-3${wet ? `-wet${wet.glow}` : ''}${clear ? '-clear' : ''}${sway ? '-sway' : ''}${ripple ? '-ripple' : ''}` : 'fish-skin-3');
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
  const uniforms = { uWiggle: { value: new THREE.Vector4(0, 0, p.headX, p.length) }, ...fishFx() };
  const g = new THREE.Group();
  g.name = `fish:${kind}:${id}`;
  const mesh = new THREE.Mesh(p.geo, fishMaterial(p, uniforms));
  mesh.name = 'fish:skin';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.customDepthMaterial = shadowMaterial(uniforms, p.ripple);
  g.add(mesh);
  if (p.whiskers) {
    const w = new THREE.Mesh(p.whiskers, fishMaterial(p, uniforms, true));
    w.name = 'fish:whiskers';
    w.receiveShadow = true;
    g.add(w);
  }
  g.userData = { kind, cls: id, detail, length: p.length, mouth: p.mouth.clone(), wiggle: uniforms.uWiggle.value, fx: uniforms.uFishFx.value, sky: uniforms.uFishSky, phase: 0, lastTime: NaN };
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
      if (parts.get(key) === p && sendAway(kind, index, detail, p)) setTimeout(step, 30);
      else if (parts.get(key) !== p || paintSome(key, p, budgetMs)) {
        p.waiting = null;
        resolve();
      } else setTimeout(step, 0);
    };
    setTimeout(step, 0);
  });
  return p.waiting;
}

/**
 * Gets a fish ready a little at a time from the game's own frame loop: the first call builds its mesh, later calls
 * paint for up to `budgetMs` each. True once `fishModel` will return at once.
 */
export function paintStep(kind: FishKind, cls: FishClass | undefined, detail: Detail, budgetMs: number): boolean {
  const index = classIndex(kind, cls);
  const key = keyOf(kind, index, detail);
  if (!parts.has(key)) {
    meshFor(kind, index, detail);
    return false;
  }
  const p = parts.get(key)!;
  if (!p.job) return true;
  if (budgetMs !== Infinity && sendAway(kind, index, detail, p)) return false;
  return paintSome(key, p, budgetMs);
}

/** Frees the shared mesh and textures of one build (e.g. a hero once its catch card closes). Fish still using it must be dropped first. */
export function releaseFish(kind: FishKind, cls?: FishClass, detail: Detail = 'hero'): void {
  dropParts(keyOf(kind, classIndex(kind, cls), detail));
}

/** Triangle count, texture size and build times of one build (builds it if needed). */
export function fishStats(kind: FishKind, cls?: FishClass, detail: Detail = 'swim'): FishStats {
  return { ...partsFor(kind, classIndex(kind, cls), detail).stats };
}
