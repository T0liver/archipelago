import type {
  BiomeId,
  FocusPhase,
  MoodId,
  SoundscapeContextState,
} from '@archipelago/schema';

export interface BiomeHarmonyProfile {
  biome: BiomeId;
  label: string;
  scaleName: string;
  /** Root MIDI note in warm middle-low register (e.g. F3=53, D3=50, C3=48, G3=55) */
  rootMidi: number;
  /** Semitone offsets within one octave for focus/idle pentatonic phrasing */
  focusIntervals: readonly number[];
  /** Airier semitone offsets used when phase === 'break' */
  breakIntervals: readonly number[];
  /** Four lush 5-note chord voicings (MIDI notes) cycled across bars */
  chordProgressionMidi: readonly (readonly number[])[];
  /** Base eighth-note step duration in seconds (~62–72 BPM unhurried pulse) */
  baseStepSec: number;
  /** Subtle micro-swing ratio on odd eighth steps [0..0.12] */
  swingAmount: number;
}

export const BIOME_HARMONY_PROFILES: Record<BiomeId, BiomeHarmonyProfile> = {
  pine: {
    biome: 'pine',
    label: 'Temperate Pine · FM Rhodes & Acoustic Pluck',
    scaleName: 'F Major Pentatonic / Maj9',
    rootMidi: 53, // F3
    focusIntervals: [0, 2, 4, 7, 9], // F, G, A, C, D
    breakIntervals: [0, 2, 4, 7, 11], // F, G, A, C, E (open Maj7/9 sunlight)
    chordProgressionMidi: [
      [53, 57, 60, 64, 67], // Fmaj9 (F3, A3, C4, E4, G4)
      [50, 57, 60, 65, 67], // Dm11  (D3, A3, C4, F4, G4)
      [46, 53, 57, 60, 62], // Bbmaj9 (Bb2, F3, A3, C4, D4)
      [48, 55, 57, 60, 62], // C6/9sus (C3, G3, A3, C4, D4)
    ],
    baseStepSec: 0.44, // ~68 BPM
    swingAmount: 0.06,
  },

  sakura: {
    biome: 'sakura',
    label: 'Sakura Shrine · Koto & Wooden Kalimba',
    scaleName: 'D Hirajoshi / Yo Pentatonic',
    rootMidi: 50, // D3
    focusIntervals: [0, 2, 3, 7, 8], // D, E, F, A, Bb (classic D Hirajoshi)
    breakIntervals: [0, 2, 5, 7, 10], // D, E, G, A, C  (open D Yo Pentatonic)
    chordProgressionMidi: [
      [50, 57, 60, 64, 65], // Dm9     (D3, A3, C4, E4, F4)
      [46, 53, 57, 62, 64], // Bbmaj7#11 (Bb2, F3, A3, D4, E4)
      [43, 50, 55, 57, 62], // Gm(add9) (G2, D3, G3, A3, D4)
      [45, 52, 55, 60, 62], // A7sus4  (A2, E3, G3, C4, D4)
    ],
    baseStepSec: 0.47, // ~64 BPM contemplative
    swingAmount: 0.04,
  },

  tropical: {
    biome: 'tropical',
    label: 'Tropical Lagoon · Woody Marimba & Steel Pan',
    scaleName: 'C Lydian Pentatonic',
    rootMidi: 48, // C3
    focusIntervals: [0, 2, 4, 6, 9], // C, D, E, F#, A (sunlit C Lydian Pentatonic)
    breakIntervals: [0, 2, 4, 7, 11], // C, D, E, G, B  (breezy open Maj9)
    chordProgressionMidi: [
      [48, 55, 59, 62, 66], // Cmaj9(#11) (C3, G3, B3, D4, F#4)
      [50, 57, 62, 66, 69], // D6/9       (D3, A3, D4, F#4, A4)
      [52, 59, 62, 66, 67], // Em9        (E3, B3, D4, F#4, G4)
      [45, 52, 55, 59, 62], // Am9        (A2, E3, G3, B3, D4)
    ],
    baseStepSec: 0.41, // ~73 BPM gentle island sway
    swingAmount: 0.07,
  },

  fjord: {
    biome: 'fjord',
    label: 'Nordic Fjord · Felt Piano & Shimmer Celesta',
    scaleName: 'G Dorian / Sus4',
    rootMidi: 55, // G3
    focusIntervals: [0, 2, 3, 7, 9], // G, A, Bb, D, E (Nordic G Dorian Pentatonic)
    breakIntervals: [0, 2, 5, 7, 10], // G, A, C, D, F  (spacious G9sus4)
    chordProgressionMidi: [
      [43, 50, 55, 58, 64], // Gm6/9   (G2, D3, G3, Bb3, E4)
      [48, 55, 58, 62, 64], // C9      (C3, G3, Bb3, D4, E4)
      [41, 48, 53, 55, 60], // Fsus2/4 (F2, C3, F3, G3, C4)
      [46, 53, 57, 58, 62], // Bbmaj9  (Bb2, F3, A3, Bb3, D4)
    ],
    baseStepSec: 0.5, // ~60 BPM intimate Nordic calm
    swingAmount: 0.03,
  },
};

/**
 * Converts a MIDI note number to frequency in Hz (A4 = 69 = 440 Hz).
 */
export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function getBiomeHarmonyProfile(biome: BiomeId): BiomeHarmonyProfile {
  return BIOME_HARMONY_PROFILES[biome];
}

/**
 * Builds a 2.5-octave ascending pentatonic MIDI scale pool for melodic phrasing.
 * During `break`, shifts into airier upper-register intervals.
 */
export function getBiomeScaleMidiNotes(biome: BiomeId, phase: FocusPhase): number[] {
  const profile = BIOME_HARMONY_PROFILES[biome];
  const intervals = phase === 'break' ? profile.breakIntervals : profile.focusIntervals;
  const baseMidi = profile.rootMidi + 12 + (phase === 'break' ? 0 : 0);
  const notes: number[] = [];

  for (let octave = 0; octave < 2; octave++) {
    for (const semi of intervals) {
      notes.push(baseMidi + octave * 12 + semi);
    }
  }
  // Crown with the 2-octave tonic & 9th for gentle high bell/celesta resolutions
  notes.push(baseMidi + 24);
  notes.push(baseMidi + 24 + intervals[1]);

  if (phase === 'break') {
    // Shift top notes slightly more open/luminous during rest breaks
    notes.push(baseMidi + 24 + intervals[3]);
  }

  return notes;
}

/**
 * Computes a warm chord pad MIDI voicing adapted to `landmarkCount`, `connectedBridges`, and `phase`.
 */
export function getBiomeChordMidiVoicing(
  biome: BiomeId,
  chordIndex: number,
  ctx: SoundscapeContextState
): number[] {
  const profile = BIOME_HARMONY_PROFILES[biome];
  const rawChord =
    profile.chordProgressionMidi[
      ((chordIndex % profile.chordProgressionMidi.length) + profile.chordProgressionMidi.length) %
        profile.chordProgressionMidi.length
    ];

  // Fewer landmarks -> simpler root + fifth foundation; more landmarks -> full lush 9th/11th pads
  const voiceCount =
    ctx.landmarkCount <= 0
      ? 2
      : ctx.landmarkCount === 1
        ? 3
        : ctx.landmarkCount <= 3
          ? 4
          : rawChord.length;

  const selected = rawChord.slice(0, voiceCount).map((m, idx) => {
    // Open airy drop-2 style spread during 'break' phase
    if (ctx.phase === 'break' && idx === 1) {
      return m + 12;
    }
    return m;
  });

  // Connected neighbor bridges add a shimmering upper fifth harmonic bridge resonance
  if (ctx.connectedBridges > 0) {
    const root = rawChord[0];
    const bridgeHarmonic = root + 19; // Octave + fifth
    if (!selected.includes(bridgeHarmonic)) {
      selected.push(bridgeHarmonic);
    }
  }

  return selected.sort((a, b) => a - b);
}

export interface ComputedMusicalContext {
  /** Per-step probability of triggering a melodic pentatonic note [0.18..0.72] */
  noteProbability: number;
  /** Sustained chord pad level multiplier [0.12..1.0] driven by landmarkCount */
  padGainMultiplier: number;
  /** Mood-reactive low-pass filter cutoff (Hz) on the melody stem */
  melodyCutoffHz: number;
  /** Additional gentle rain wash boost when mood === 'cozy_rain' */
  rainMoodMultiplier: number;
  /** Canopy breeze fullness [0.35..1.0] scaling with floraCount */
  breezeRichness: number;
}

export function computeMusicalContext(ctx: SoundscapeContextState): ComputedMusicalContext {
  const clampedFlora = Math.max(0, Math.min(40, ctx.floraCount));
  const clampedLandmarks = Math.max(0, Math.min(10, ctx.landmarkCount));
  const clampedBridges = Math.max(0, Math.min(6, ctx.connectedBridges));

  const floraFactor = clampedFlora / 40; // 0..1
  const phaseDensityScale =
    ctx.phase === 'focus' ? 1.0 : ctx.phase === 'break' ? 0.85 : 0.75;

  const baseProb = 0.24 + floraFactor * 0.42 + clampedBridges * 0.015;
  const noteProbability = Math.max(0.18, Math.min(0.72, baseProb * phaseDensityScale));

  const padGainMultiplier =
    clampedLandmarks === 0
      ? 0.14
      : Math.min(1.0, 0.34 + clampedLandmarks * 0.14 + clampedBridges * 0.04);

  const moodCutoffs: Record<MoodId, number> = {
    cozy_rain: 1450, // Warm lo-fi study low-pass aesthetic
    starry_night: 2250, // Intimate nocturnal warmth
    golden_hour: 3450, // Sunlit coastal clarity
    aurora: 4300, // Crystalline polar shimmer
  };

  const melodyCutoffHz = moodCutoffs[ctx.mood];
  const rainMoodMultiplier = ctx.mood === 'cozy_rain' ? 1.45 : 1.0;
  const breezeRichness = 0.38 + floraFactor * 0.62;

  return {
    noteProbability,
    padGainMultiplier,
    melodyCutoffHz,
    rainMoodMultiplier,
    breezeRichness,
  };
}
