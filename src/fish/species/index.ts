/**
 * The species list. Add a fish here once its file exists.
 */
import { registerSpecies } from '../kit';
import { GRUNT } from './grunt';
import { SNAPPER } from './snapper';
import { JACK } from './jack';
import { BONEFISH } from './bonefish';
import { MAHI } from './mahi';

registerSpecies('grunt', GRUNT);
registerSpecies('snapper', SNAPPER);
registerSpecies('jack', JACK);
registerSpecies('bonefish', BONEFISH);
registerSpecies('mahi', MAHI);
