/** The boats of the landing close-up, one for each trip, made when first needed. */
import type { BoatKind, CatchBoat } from './hull';
import { createCatchRowboat } from './rowboat';
import { createCatchSailboat } from './sailboat';
import { createCatchYacht } from './yacht';

export type { BoatKind, CatchBoat, HullPlan } from './hull';
const made = new Map<BoatKind, CatchBoat>();
export function catchBoat(kind: BoatKind): CatchBoat {
  let b = made.get(kind);
  if (!b) {
    b = kind === 'rowboat' ? createCatchRowboat() : kind === 'yacht' ? createCatchYacht() : createCatchSailboat();
    b.group.name = `catch:${kind}`;
    b.group.visible = false;
    made.set(kind, b);
  }
  return b;
}
