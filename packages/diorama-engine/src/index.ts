import type { DioramaEngineAPI } from '@archipelago/schema';
import { DioramaEngine } from './DioramaEngine.ts';

export function createDioramaEngine(): DioramaEngineAPI {
  return new DioramaEngine();
}

export { DioramaEngine } from './DioramaEngine.ts';
export {
  BiomeParticlesLayer,
  MAX_BIOME_PARTICLES,
  type BiomeParticleCounts,
} from './atmosphere/BiomeParticlesLayer.ts';
export {
  BATHYMETRY_HALF_EXTENT,
  BATHYMETRY_RESOLUTION,
  buildWorldBathymetryField,
  computeBathymetryField,
  getBathymetrySignature,
  type BathymetryField,
  type BathymetryIslandInput,
} from './terrain/bathymetryField.ts';
export {
  buildMergedIslandTerrainGeometries,
  getBiomeTerrainPalette,
  pointyHexSignedDistance2D,
} from './terrain/chamferedVoxel.ts';
export {
  mapPropKindToToyboxCue,
  stepUnderdampedSpring,
  type SpringState,
} from './props/PropsLayer.ts';
export {
  computeCatenaryBridgeCurve,
  resolvePierEndpointWorld,
  type CatenaryBridgeCurve,
  type Vec3Point,
} from './archipelago/BridgesLayer.ts';
