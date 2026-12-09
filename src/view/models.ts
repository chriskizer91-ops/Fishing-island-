/**
 * Every fish the game can show, whichever way its model was made: built in
 * code (`fish/kit.ts`, six species so far) or made from the owner's picture
 * (`fish/picture.ts`, the rest). The game asks here and does not need to know
 * which it gets.
 */
import type * as THREE from 'three';
import * as kit from '../fish/kit';
import '../fish/species/index';
import { pictureKinds, pictureModel, preparePicture } from '../fish/picture';
import { rulesFor, type SpeciesId } from '../game/catch';

const coded = new Set(kit.fishKinds());
const pictured = new Set(pictureKinds());

/** Whether a species has a model of either kind. */
export function hasFish(kind: string): boolean {
  return coded.has(kind) || pictured.has(kind);
}
/** Whether a species' model is made from its picture (flat on, it looks like the painting; from above it is plainer). */
export function isPicture(kind: string): boolean {
  return !coded.has(kind) && pictured.has(kind);
}

/**
 * Picture fish have no agreed lengths yet, so theirs are worked out from the weight: metres for each cube root of a
 * kilogram, more for long thin fish and less for deep-bodied ones. My estimates, to be replaced as each fish is built.
 */
const SHAPE: Record<string, number> = {
  arowana: 0.5, payara: 0.47, ray: 0.42, wolffish: 0.45, tambaqui: 0.37, shovelnose: 0.52, catfish: 0.44,
  jack: 0.38, mahi: 0.47, barracuda: 0.54, sailfish: 0.56, grouper: 0.37, marlin: 0.55, shark: 0.45,
};
function pictureLength(kind: string, cls?: string): number {
  const rules = rulesFor(kind as SpeciesId);
  const i = Math.max(0, rules.classes.indexOf(cls as never));
  return (SHAPE[kind] ?? 0.44) * Math.cbrt(rules.minOz[i] / 35.274);
}

/** The length of a species at a size class (m). */
export function fishLength(kind: string, cls?: string): number {
  return coded.has(kind) ? kit.fishLength(kind, cls) : pictureLength(kind, cls);
}
export function fishModel(kind: string, cls?: string, detail: kit.Detail = 'swim'): THREE.Group {
  return coded.has(kind) ? kit.fishModel(kind, cls, detail) : pictureModel(kind, cls, pictureLength(kind, cls));
}
export function prepareFish(kind: string, cls?: string, detail: kit.Detail = 'swim', budgetMs = 6): Promise<void> {
  return coded.has(kind) ? kit.prepareFish(kind, cls, detail, budgetMs) : preparePicture(kind, cls, pictureLength(kind, cls));
}
export function releaseFish(kind: string, cls?: string, detail: kit.Detail = 'hero'): void {
  if (coded.has(kind)) kit.releaseFish(kind, cls, detail);
}
export function disposeFish(obj: THREE.Object3D): void {
  obj.userData.dead = true; // a picture fish whose skin has not arrived yet must not get one now
  kit.disposeFish(obj);
}
export const wiggle = kit.wiggle;
