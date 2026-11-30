import { createDioramaEngine } from '@archipelago/diorama-engine';
import { createFocusRelay, DEFAULT_RELAY_URL } from '@archipelago/focus-relay';
import { createSoundscape } from '@archipelago/soundscape';
import type {
  DioramaEngineAPI,
  FocusRelayAPI,
  SoundscapeAPI,
} from '@archipelago/schema';

function resolveBrowserRelayUrl(): string {
  if (typeof window !== 'undefined' && window.location?.host) {
    if (window.location.port === '4318') {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${proto}//${window.location.host}/ws`;
    }
  }
  return DEFAULT_RELAY_URL;
}

/**
 * Integrated Wave 2 subsystem constructors wiring real 3D Diorama, WebAudio Soundscape, and Focus Relay.
 */
export function instantiateDioramaEngine(): DioramaEngineAPI {
  return createDioramaEngine();
}

export function instantiateSoundscape(): SoundscapeAPI {
  return createSoundscape();
}

export function instantiateFocusRelay(): FocusRelayAPI {
  return createFocusRelay({
    defaultRelayUrl: resolveBrowserRelayUrl(),
  });
}
