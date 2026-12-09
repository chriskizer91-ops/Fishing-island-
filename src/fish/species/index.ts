/**
 * The species list. Add a fish here once its file exists.
 */
import { registerSpecies } from '../kit';
import { ARAPAIMA } from './arapaima';
import { BASS } from './bass';
import { BONEFISH } from './bonefish';
import { DORADO } from './dorado';
import { SNOOK } from './snook';
import { TARPON } from './tarpon';

registerSpecies('arapaima', ARAPAIMA);
registerSpecies('bass', BASS);
registerSpecies('dorado', DORADO);
registerSpecies('bonefish', BONEFISH);
registerSpecies('snook', SNOOK);
registerSpecies('tarpon', TARPON);
