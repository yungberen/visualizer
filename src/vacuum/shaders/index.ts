import { ACES, HASH, NOISE } from '../../render/glsl';
import { HEADER, SDF_LIB } from './common';
import { ROOM_SDF } from './room';
import { CAT_SDF } from './cat';
import { MOUSE_SDF } from './mouse';
import { VAC_SDF } from './stickvac';
import { FX } from './fx';
import { MARCH } from './march';

/** the SUCTION raymarch; each model lives in its own part with a fixed signature */
export const VACUUM_FRAG = [HEADER, HASH, NOISE, ACES, SDF_LIB, ROOM_SDF, CAT_SDF, MOUSE_SDF, VAC_SDF, FX, MARCH].join('\n');
