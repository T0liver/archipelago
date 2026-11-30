import { createPrng, type SoundMixerState, type SoundscapeContextState } from '@archipelago/schema';
import {
  computeMusicalContext,
  getBiomeChordMidiVoicing,
  getBiomeHarmonyProfile,
  getBiomeScaleMidiNotes,
} from '../dsp/harmony.ts';
import {
  scheduleBiomeNote,
  scheduleBiomePadChord,
  type BiomeVoiceTargets,
} from '../voices/BiomeInstruments.ts';
import type { NatureStemsEngine } from '../voices/NatureStems.ts';

export interface SequencerDependencies {
  ctx: AudioContext;
  melodyTargets: BiomeVoiceTargets;
  natureEngine: NatureStemsEngine;
  getContextState: () => SoundscapeContextState;
  getMixerState: () => SoundMixerState;
}

export interface LookaheadSequencer {
  start(): void;
  stop(): void;
  isRunning(): boolean;
  dispose(): void;
}

const LOOKAHEAD_INTERVAL_MS = 25;
const SCHEDULE_AHEAD_SEC = 0.1;

/**
 * Drift-free WebAudio lookahead phrase engine (`audioCtx.currentTime` + `100ms` window).
 * Schedules unhurried pentatonic melodies, warm sustained chord pads, stochastic raindrops,
 * and cozy vinyl dust / campfire micro-crackles with zero main-thread timing jitter.
 */
export function createLookaheadSequencer(deps: SequencerDependencies): LookaheadSequencer {
  const prng = createPrng(0x20261130);
  let timerId: ReturnType<typeof setInterval> | null = null;
  let running = false;
  let disposed = false;

  let nextStepTime = 0;
  let stepIndex = 0;
  let barCount = 0;
  let lastScaleIdx = 4;

  let nextMicroSliceTime = 0;

  const scheduleMelodyStep = (stepTime: number, stepInBar: number) => {
    const worldCtx = deps.getContextState();
    const mixer = deps.getMixerState();
    const profile = getBiomeHarmonyProfile(worldCtx.biome);
    const musical = computeMusicalContext(worldCtx);

    // 1. Warm sustained chord pads on bar downbeats (every 16 eighth-steps, or 8 during break)
    const padPeriodSteps = worldCtx.phase === 'break' ? 8 : 16;
    if (stepInBar % padPeriodSteps === 0 && mixer.melody > 0.01) {
      const chordIndex = Math.floor(barCount / (padPeriodSteps === 8 ? 1 : 1));
      const chordMidi = getBiomeChordMidiVoicing(worldCtx.biome, chordIndex, worldCtx);
      const padDuration = profile.baseStepSec * padPeriodSteps * 1.08;

      scheduleBiomePadChord(deps.ctx, deps.melodyTargets, {
        biome: worldCtx.biome,
        mood: worldCtx.mood,
        midiNotes: chordMidi,
        startTime: stepTime,
        durationSec: padDuration,
        gainLevel: musical.padGainMultiplier,
      });
    }

    // 2. Unhurried pentatonic melody phrasing (stepwise contour walk + natural breathing rests)
    if (mixer.melody <= 0.01) return;

    const scale = getBiomeScaleMidiNotes(worldCtx.biome, worldCtx.phase);
    if (scale.length === 0) return;

    // Gentle metric contour: slightly higher affinity on strong beats, relaxed off-beats
    const isStrongStep = stepInBar % 4 === 0;
    const isPhraseBreathRest = stepInBar === 14 || stepInBar === 15;
    const effectiveProb = isPhraseBreathRest
      ? musical.noteProbability * 0.28
      : isStrongStep
        ? Math.min(0.82, musical.noteProbability * 1.18)
        : musical.noteProbability * 0.85;

    if (prng() > effectiveProb) return;

    // Smooth stepwise pentatonic random walk (-2..+2 scale degrees) so melodies sing organically
    const deltaChoices = [-2, -1, -1, 0, 1, 1, 2];
    const delta = deltaChoices[Math.floor(prng() * deltaChoices.length)];
    lastScaleIdx = Math.max(0, Math.min(scale.length - 1, lastScaleIdx + delta));

    // Gently gravitate back toward comfortable middle register on bar beginnings
    if (stepInBar === 0 && (lastScaleIdx < 2 || lastScaleIdx > scale.length - 3)) {
      lastScaleIdx = Math.floor(scale.length * 0.45);
    }

    const midi = scale[lastScaleIdx];
    const swingOffset = stepInBar % 2 === 1 ? profile.baseStepSec * profile.swingAmount : 0;
    const humanizeSec = (prng() - 0.5) * 0.014;
    const noteStart = Math.max(deps.ctx.currentTime, stepTime + swingOffset + humanizeSec);

    const noteDuration = profile.baseStepSec * (1.2 + prng() * 1.6);
    const velocity = (isStrongStep ? 0.62 : 0.46) + prng() * 0.24;
    const pan = (prng() * 2 - 1) * 0.34;
    const accentGrace = prng() < 0.22;

    scheduleBiomeNote(deps.ctx, deps.melodyTargets, {
      biome: worldCtx.biome,
      mood: worldCtx.mood,
      midi,
      startTime: noteStart,
      durationSec: noteDuration,
      velocity,
      pan,
      accentGrace,
    });
  };

  /**
   * Schedules fine-grained (`50ms` slices) stochastic rain droplets & cozy vinyl/campfire micro-crackles
   * inside the same 100ms lookahead window.
   */
  const scheduleMicroTexturesSlice = (sliceStart: number, sliceDur: number) => {
    const worldCtx = deps.getContextState();
    const mixer = deps.getMixerState();

    // Stochastic soft raindrop resonances when cozy_rain is active or rainWind > 0.45
    const wantsDroplets =
      mixer.rainWind > 0.05 && (worldCtx.mood === 'cozy_rain' || mixer.rainWind > 0.45);
    if (wantsDroplets) {
      const dropletRatePerSec =
        worldCtx.mood === 'cozy_rain'
          ? 3.2 + mixer.rainWind * 5.5
          : (mixer.rainWind - 0.4) * 5.0;
      const pDrop = Math.min(0.65, dropletRatePerSec * sliceDur);
      if (prng() < pDrop) {
        const dropTime = sliceStart + prng() * sliceDur;
        const freq = 920 + prng() * 1280;
        const pan = (prng() * 2 - 1) * 0.68;
        deps.natureEngine.scheduleRainDroplet(dropTime, freq, pan, 0.65 + prng() * 0.55);
      }
    }

    // Cozy vinyl dust & gentle hearth campfire micro-crackles (~6–14 impulses/sec)
    if (mixer.warmth > 0.02) {
      const crackleRatePerSec = 6.5 + mixer.warmth * 7.5; // ~6.5..14 impulses/sec
      const expected = crackleRatePerSec * sliceDur;
      const count = Math.floor(expected) + (prng() < expected % 1 ? 1 : 0);

      for (let i = 0; i < count; i++) {
        const impulseTime = sliceStart + prng() * sliceDur;
        const isHearthPop = prng() < 0.16;
        const centerFreq = isHearthPop ? 340 + prng() * 340 : 920 + prng() * 980;
        const pan = isHearthPop ? (prng() * 2 - 1) * 0.25 : (prng() * 2 - 1) * 0.55;
        const scale = 0.45 + prng() * 0.7;

        deps.natureEngine.scheduleWarmthImpulse(
          impulseTime,
          isHearthPop ? 'campfire_pop' : 'vinyl_dust',
          centerFreq,
          pan,
          scale
        );
      }
    }
  };

  const tick = () => {
    if (!running || disposed) return;
    if (deps.ctx.state !== 'running') return;

    const now = deps.ctx.currentTime;
    const horizon = now + SCHEDULE_AHEAD_SEC;

    // Guard against background-tab timer suspension bursts: never schedule stale backlog
    if (nextStepTime < now - 0.15) {
      nextStepTime = now + 0.03;
    }
    if (nextMicroSliceTime < now - 0.15) {
      nextMicroSliceTime = now + 0.01;
    }

    const worldCtx = deps.getContextState();
    const stepDur = getBiomeHarmonyProfile(worldCtx.biome).baseStepSec;

    while (nextStepTime < horizon) {
      const stepInBar = stepIndex % 16;
      scheduleMelodyStep(nextStepTime, stepInBar);
      stepIndex++;
      if (stepIndex % 16 === 0) {
        barCount++;
      }
      nextStepTime += stepDur;
    }

    const sliceDur = 0.05;
    while (nextMicroSliceTime < horizon) {
      scheduleMicroTexturesSlice(nextMicroSliceTime, sliceDur);
      nextMicroSliceTime += sliceDur;
    }
  };

  return {
    start() {
      if (disposed || running) return;
      running = true;
      const now = deps.ctx.currentTime;
      nextStepTime = now + 0.04;
      nextMicroSliceTime = now + 0.02;
      timerId = setInterval(tick, LOOKAHEAD_INTERVAL_MS);
      tick();
    },

    stop() {
      running = false;
      if (timerId !== null) {
        clearInterval(timerId);
        timerId = null;
      }
    },

    isRunning() {
      return running;
    },

    dispose() {
      disposed = true;
      this.stop();
    },
  };
}
