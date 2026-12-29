/**
 * The species list. Add a fish here once its file exists.
 */
import { registerSpecies } from '../kit';
import { ARAPAIMA } from '../../../fish/species/arapaima';
import { BASS } from '../../../fish/species/bass';
import { BONEFISH } from '../../../fish/species/bonefish';
import { CATFISH } from './catfish';
import { DORADO } from '../../../fish/species/dorado';
import { GROUPER } from '../../../fish/species/grouper';
import { MAHI } from '../../../fish/species/mahi';
import { MARLIN } from '../../../fish/species/marlin';
import { SHARK } from '../../../fish/species/shark';
import { SNOOK } from '../../../fish/species/snook';
import { TARPON } from '../../../fish/species/tarpon';

registerSpecies('arapaima', ARAPAIMA);
registerSpecies('bass', BASS);
registerSpecies('dorado', DORADO);
registerSpecies('bonefish', BONEFISH);
registerSpecies('snook', SNOOK);
registerSpecies('tarpon', TARPON);
registerSpecies('grouper', GROUPER);
registerSpecies('catfish', CATFISH);
registerSpecies('mahi', MAHI);
registerSpecies('marlin', MARLIN);
registerSpecies('shark', SHARK);
