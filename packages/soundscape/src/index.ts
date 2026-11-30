export {
  createSoundscape,
  clampMixerState,
  DEFAULT_MIXER_STATE,
  DEFAULT_CONTEXT_STATE,
  type SoundscapeInstance,
  type SoundscapeOptions,
} from './Soundscape.ts';

export {
  BIOME_HARMONY_PROFILES,
  computeMusicalContext,
  getBiomeChordMidiVoicing,
  getBiomeHarmonyProfile,
  getBiomeScaleMidiNotes,
  midiToFreq,
  type BiomeHarmonyProfile,
  type ComputedMusicalContext,
} from './dsp/harmony.ts';

export { CueRateLimiter } from './voices/ToyboxAndChimes.ts';
