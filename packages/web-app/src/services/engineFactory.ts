import {
  createMockDioramaEngine,
  createMockSoundscape,
  createMockFocusRelay,
  type DioramaEngineAPI,
  type SoundscapeAPI,
  type FocusRelayAPI,
} from '@archipelago/schema';

/**
 * Single subsystem seam for Wave 1 -> Wave 2 integration.
 * Wave 2 replaces these three mock factories with the real package constructors.
 */
export function instantiateDioramaEngine(): DioramaEngineAPI {
  return createMockDioramaEngine();
}

export function instantiateSoundscape(): SoundscapeAPI {
  return createMockSoundscape();
}

export function instantiateFocusRelay(): FocusRelayAPI {
  return createMockFocusRelay();
}
