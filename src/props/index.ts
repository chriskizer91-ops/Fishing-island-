/**
 * The things the player sees and uses: the angler, the rod, the line, the
 * float and the boats. See each file for where its code came from.
 */
export { createAngler, type Angler, type Pose } from './angler';
export { createLine, type Line } from './line';
export { createFloat, FLOAT_AIR_HEIGHT, FLOAT_GROW_FROM, FLOAT_RADIUS, type Float } from './float';
export { createBoat, type Boat } from './boat';
export { createRod, RODS, type RodModel, type RodSpec } from './rod';
export { createRowBoat, createSailboat, createYacht } from './tripBoats';
