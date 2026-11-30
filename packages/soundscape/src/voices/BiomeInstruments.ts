import type { BiomeId, MoodId } from '@archipelago/schema';
import { midiToFreq } from '../dsp/harmony.ts';
import type { NoiseBufferBank } from '../dsp/noiseBuffers.ts';
import type { EffectsSendBus } from '../dsp/reverbAndDelay.ts';

export interface BiomeVoiceTargets {
  dryInput: AudioNode;
  effects: EffectsSendBus;
  noiseBank: NoiseBufferBank;
}

export interface NoteTriggerParams {
  biome: BiomeId;
  mood: MoodId;
  midi: number;
  startTime: number;
  durationSec: number;
  velocity: number; // [0..1]
  pan: number; // [-1..1]
  accentGrace?: boolean;
}

export interface PadChordTriggerParams {
  biome: BiomeId;
  mood: MoodId;
  midiNotes: readonly number[];
  startTime: number;
  durationSec: number;
  gainLevel: number; // [0..1]
}

/**
 * Attaches an `onended` listener to the longest-running source node so every oscillator,
 * buffer source, filter, gain, and panner allocated for a voice disconnects cleanly
 * with zero AudioNode leaks over multi-hour focus sessions.
 */
export function attachAutoCleanup(
  anchorSource: AudioScheduledSourceNode,
  nodes: readonly AudioNode[]
): void {
  anchorSource.onended = () => {
    anchorSource.onended = null;
    for (const node of nodes) {
      try {
        node.disconnect();
      } catch {
        // Ignore already-disconnected nodes
      }
    }
  };
}

export function createOptionalPanner(
  ctx: AudioContext,
  pan: number,
  trackedNodes: AudioNode[]
): AudioNode | null {
  if (typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    trackedNodes.push(panner);
    return panner;
  }
  return null;
}

function routeVoiceOutput(
  ctx: AudioContext,
  voiceOut: AudioNode,
  targets: BiomeVoiceTargets,
  pan: number,
  reverbSendLevel: number,
  delaySendLevel: number,
  trackedNodes: AudioNode[]
): void {
  const pannedSource = createOptionalPanner(ctx, pan, trackedNodes);
  const postPan = pannedSource ?? voiceOut;
  if (pannedSource) {
    voiceOut.connect(pannedSource);
  }

  postPan.connect(targets.dryInput);

  if (reverbSendLevel > 0.001) {
    const revGain = ctx.createGain();
    revGain.gain.value = reverbSendLevel;
    postPan.connect(revGain);
    revGain.connect(targets.effects.reverbSend);
    trackedNodes.push(revGain);
  }

  if (delaySendLevel > 0.001) {
    const delGain = ctx.createGain();
    delGain.gain.value = delaySendLevel;
    postPan.connect(delGain);
    delGain.connect(targets.effects.delaySend);
    trackedNodes.push(delGain);
  }
}

/**
 * Schedules a single biome-matched pentatonic melody note using pure procedural synthesis:
 * - `pine`: Warm 2-op FM Rhodes electric piano + gentle acoustic nylon pluck
 * - `sakura`: Plucked Koto (plectrum transient + grace inflection) & wooden Kalimba tine
 * - `tropical`: Woody Marimba (1x + 4x harmonic mallet strike) + airy Steel Pan shimmer
 * - `fjord`: Intimate low-passed Felt Piano + shimmering Celesta upper harmonics
 */
export function scheduleBiomeNote(
  ctx: AudioContext,
  targets: BiomeVoiceTargets,
  params: NoteTriggerParams
): void {
  const t0 = Math.max(ctx.currentTime, params.startTime);
  const freq = midiToFreq(params.midi);
  const vel = Math.max(0.05, Math.min(1.0, params.velocity));

  switch (params.biome) {
    case 'pine':
      schedulePineRhodesAndPluck(ctx, targets, t0, freq, params.durationSec, vel, params.pan);
      break;
    case 'sakura':
      scheduleSakuraKotoKalimba(
        ctx,
        targets,
        t0,
        freq,
        params.durationSec,
        vel,
        params.pan,
        Boolean(params.accentGrace)
      );
      break;
    case 'tropical':
      scheduleTropicalMarimbaPan(ctx, targets, t0, freq, params.durationSec, vel, params.pan);
      break;
    case 'fjord':
      scheduleFjordFeltPianoCelesta(
        ctx,
        targets,
        t0,
        freq,
        params.durationSec,
        vel,
        params.pan,
        params.mood
      );
      break;
  }
}

/**
 * PINE: Warm 2-op FM Rhodes electric piano + gentle acoustic pluck layer.
 */
function schedulePineRhodesAndPluck(
  ctx: AudioContext,
  targets: BiomeVoiceTargets,
  t0: number,
  freq: number,
  durSec: number,
  vel: number,
  pan: number
): void {
  const nodes: AudioNode[] = [];
  const releaseEnd = t0 + Math.max(0.45, durSec * 1.45);
  const stopTime = releaseEnd + 0.03;

  const voiceGain = ctx.createGain();
  const peak = 0.21 * vel;
  voiceGain.gain.setValueAtTime(0.0001, t0);
  voiceGain.gain.linearRampToValueAtTime(peak, t0 + 0.012);
  voiceGain.gain.exponentialRampToValueAtTime(peak * 0.42, t0 + 0.28);
  voiceGain.gain.exponentialRampToValueAtTime(0.0001, releaseEnd);
  voiceGain.gain.linearRampToValueAtTime(0, stopTime);
  nodes.push(voiceGain);

  // Carrier 1: pure warm Rhodes sine
  const carrier = ctx.createOscillator();
  carrier.type = 'sine';
  carrier.frequency.setValueAtTime(freq, t0);
  nodes.push(carrier);

  // Carrier 2: subtle detuned chorus triangle (+3.5 cents) for electric piano warmth
  const chorusOsc = ctx.createOscillator();
  chorusOsc.type = 'triangle';
  chorusOsc.frequency.setValueAtTime(freq, t0);
  chorusOsc.detune.setValueAtTime(3.5, t0);
  const chorusGain = ctx.createGain();
  chorusGain.gain.value = 0.22;
  chorusOsc.connect(chorusGain);
  chorusGain.connect(voiceGain);
  nodes.push(chorusOsc, chorusGain);

  // Operator 2: 2:1 harmonic FM modulator for woody Rhodes bark/warmth
  const modOsc = ctx.createOscillator();
  modOsc.type = 'sine';
  modOsc.frequency.setValueAtTime(freq * 2.0, t0);
  const modGain = ctx.createGain();
  modGain.gain.setValueAtTime(freq * 0.95 * vel, t0);
  modGain.gain.exponentialRampToValueAtTime(Math.max(1, freq * 0.07), t0 + 0.32);
  modOsc.connect(modGain);
  modGain.connect(carrier.frequency);
  nodes.push(modOsc, modGain);

  // Delicate Rhodes tine kiss (7x harmonic, ultra-soft & fast 45ms decay)
  const tineOsc = ctx.createOscillator();
  tineOsc.type = 'sine';
  tineOsc.frequency.setValueAtTime(Math.min(9000, freq * 7.0), t0);
  const tineGain = ctx.createGain();
  tineGain.gain.setValueAtTime(0.018 * vel, t0);
  tineGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.055);
  tineOsc.connect(tineGain);
  tineGain.connect(voiceGain);
  nodes.push(tineOsc, tineGain);

  // Gentle acoustic gut/nylon pluck body
  const pluckOsc = ctx.createOscillator();
  pluckOsc.type = 'triangle';
  pluckOsc.frequency.setValueAtTime(freq, t0);
  const pluckFilter = ctx.createBiquadFilter();
  pluckFilter.type = 'lowpass';
  pluckFilter.frequency.setValueAtTime(Math.min(5500, freq * 4.5), t0);
  pluckFilter.frequency.exponentialRampToValueAtTime(Math.max(180, freq * 1.35), t0 + 0.16);
  const pluckGain = ctx.createGain();
  pluckGain.gain.setValueAtTime(0.14 * vel, t0);
  pluckGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
  pluckOsc.connect(pluckFilter);
  pluckFilter.connect(pluckGain);
  pluckGain.connect(voiceGain);
  nodes.push(pluckOsc, pluckFilter, pluckGain);

  carrier.connect(voiceGain);
  routeVoiceOutput(ctx, voiceGain, targets, pan, 0.38, 0.26, nodes);

  tineOsc.start(t0);
  tineOsc.stop(t0 + 0.065);
  pluckOsc.start(t0);
  pluckOsc.stop(t0 + 0.3);
  modOsc.start(t0);
  modOsc.stop(stopTime);
  chorusOsc.start(t0);
  chorusOsc.stop(stopTime);
  carrier.start(t0);
  carrier.stop(stopTime);

  attachAutoCleanup(carrier, nodes);
}

/**
 * SAKURA: Plucked Koto string + resonant wooden Kalimba tine.
 */
function scheduleSakuraKotoKalimba(
  ctx: AudioContext,
  targets: BiomeVoiceTargets,
  t0: number,
  freq: number,
  durSec: number,
  vel: number,
  pan: number,
  accentGrace: boolean
): void {
  const nodes: AudioNode[] = [];
  const releaseEnd = t0 + Math.max(0.42, durSec * 1.3);
  const stopTime = releaseEnd + 0.03;

  const bodyFilter = ctx.createBiquadFilter();
  bodyFilter.type = 'lowpass';
  bodyFilter.frequency.setValueAtTime(Math.min(6800, freq * 6.2), t0);
  bodyFilter.frequency.exponentialRampToValueAtTime(Math.max(240, freq * 1.75), t0 + 0.22);
  bodyFilter.Q.value = 1.3;
  nodes.push(bodyFilter);

  const voiceGain = ctx.createGain();
  const peak = 0.22 * vel;
  voiceGain.gain.setValueAtTime(0.0001, t0);
  voiceGain.gain.linearRampToValueAtTime(peak, t0 + 0.006);
  voiceGain.gain.exponentialRampToValueAtTime(peak * 0.35, t0 + 0.22);
  voiceGain.gain.exponentialRampToValueAtTime(0.0001, releaseEnd);
  voiceGain.gain.linearRampToValueAtTime(0, stopTime);
  nodes.push(voiceGain);

  // Koto string oscillator with optional subtle oshide grace bend
  const kotoOsc = ctx.createOscillator();
  kotoOsc.type = 'triangle';
  if (accentGrace) {
    kotoOsc.frequency.setValueAtTime(freq * 0.944, t0);
    kotoOsc.frequency.exponentialRampToValueAtTime(freq, t0 + 0.032);
  } else {
    kotoOsc.frequency.setValueAtTime(freq, t0);
  }
  kotoOsc.connect(bodyFilter);
  nodes.push(kotoOsc);

  // Koto upper octave silk harmonic
  const harmOsc = ctx.createOscillator();
  harmOsc.type = 'sine';
  harmOsc.frequency.setValueAtTime(freq * 2.0, t0);
  const harmGain = ctx.createGain();
  harmGain.gain.setValueAtTime(0.28, t0);
  harmGain.gain.exponentialRampToValueAtTime(0.02, t0 + 0.28);
  harmOsc.connect(harmGain);
  harmGain.connect(bodyFilter);
  nodes.push(harmOsc, harmGain);

  // Kalimba wooden body fundamental + short 2.92x tine ping
  const kalimbaBody = ctx.createOscillator();
  kalimbaBody.type = 'sine';
  kalimbaBody.frequency.setValueAtTime(freq, t0);
  const kalimbaBodyGain = ctx.createGain();
  kalimbaBodyGain.gain.value = 0.45;
  kalimbaBody.connect(kalimbaBodyGain);
  kalimbaBodyGain.connect(voiceGain);
  nodes.push(kalimbaBody, kalimbaBodyGain);

  const tineOsc = ctx.createOscillator();
  tineOsc.type = 'sine';
  tineOsc.frequency.setValueAtTime(Math.min(8500, freq * 2.92), t0);
  const tineGain = ctx.createGain();
  tineGain.gain.setValueAtTime(0.055 * vel, t0);
  tineGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.055);
  tineOsc.connect(tineGain);
  tineGain.connect(voiceGain);
  nodes.push(tineOsc, tineGain);

  // Plectrum ("tsume") soft silk noise brush (16ms)
  const pluckNoise = ctx.createBufferSource();
  pluckNoise.buffer = targets.noiseBank.transientMono;
  const pluckBp = ctx.createBiquadFilter();
  pluckBp.type = 'bandpass';
  pluckBp.frequency.value = Math.min(4800, freq * 3.4);
  pluckBp.Q.value = 2.0;
  const pluckNoiseGain = ctx.createGain();
  pluckNoiseGain.gain.setValueAtTime(0.08 * vel, t0);
  pluckNoiseGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.018);
  pluckNoise.connect(pluckBp);
  pluckBp.connect(pluckNoiseGain);
  pluckNoiseGain.connect(voiceGain);
  nodes.push(pluckNoise, pluckBp, pluckNoiseGain);

  bodyFilter.connect(voiceGain);
  routeVoiceOutput(ctx, voiceGain, targets, pan, 0.46, 0.32, nodes);

  pluckNoise.start(t0, 0, 0.025);
  tineOsc.start(t0);
  tineOsc.stop(t0 + 0.065);
  harmOsc.start(t0);
  harmOsc.stop(stopTime);
  kalimbaBody.start(t0);
  kalimbaBody.stop(stopTime);
  kotoOsc.start(t0);
  kotoOsc.stop(stopTime);

  attachAutoCleanup(kotoOsc, nodes);
}

/**
 * TROPICAL: Woody rosewood Marimba (1x + 4x harmonic mallet strike) + airy Steel Pan harmonics.
 */
function scheduleTropicalMarimbaPan(
  ctx: AudioContext,
  targets: BiomeVoiceTargets,
  t0: number,
  freq: number,
  durSec: number,
  vel: number,
  pan: number
): void {
  const nodes: AudioNode[] = [];
  const releaseEnd = t0 + Math.max(0.38, durSec * 1.15);
  const stopTime = releaseEnd + 0.03;

  const voiceGain = ctx.createGain();
  const peak = 0.24 * vel;
  voiceGain.gain.setValueAtTime(0.0001, t0);
  voiceGain.gain.linearRampToValueAtTime(peak, t0 + 0.005);
  voiceGain.gain.exponentialRampToValueAtTime(peak * 0.32, t0 + 0.16);
  voiceGain.gain.exponentialRampToValueAtTime(0.0001, releaseEnd);
  voiceGain.gain.linearRampToValueAtTime(0, stopTime);
  nodes.push(voiceGain);

  // Rosewood marimba fundamental
  const fundOsc = ctx.createOscillator();
  fundOsc.type = 'sine';
  fundOsc.frequency.setValueAtTime(freq * 1.006, t0);
  fundOsc.frequency.exponentialRampToValueAtTime(freq, t0 + 0.014);
  fundOsc.connect(voiceGain);
  nodes.push(fundOsc);

  // Characteristic marimba 4th harmonic bar overtone
  const fourthOsc = ctx.createOscillator();
  fourthOsc.type = 'sine';
  fourthOsc.frequency.setValueAtTime(Math.min(9000, freq * 4.0), t0);
  const fourthGain = ctx.createGain();
  fourthGain.gain.setValueAtTime(0.18, t0);
  fourthGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.065);
  fourthOsc.connect(fourthGain);
  fourthGain.connect(voiceGain);
  nodes.push(fourthOsc, fourthGain);

  // Airy steel pan 2nd & 3rd harmonic shimmer with gentle island vibrato
  const panSecond = ctx.createOscillator();
  panSecond.type = 'sine';
  panSecond.frequency.setValueAtTime(freq * 2.0, t0);
  panSecond.detune.setValueAtTime(4.5, t0);
  const panSecondGain = ctx.createGain();
  panSecondGain.gain.setValueAtTime(0.14, t0);
  panSecondGain.gain.exponentialRampToValueAtTime(0.015, releaseEnd);
  panSecond.connect(panSecondGain);
  panSecondGain.connect(voiceGain);
  nodes.push(panSecond, panSecondGain);

  const panThird = ctx.createOscillator();
  panThird.type = 'sine';
  panThird.frequency.setValueAtTime(Math.min(8500, freq * 3.0), t0);
  const panThirdGain = ctx.createGain();
  panThirdGain.gain.setValueAtTime(0.055, t0);
  panThirdGain.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.24);
  panThird.connect(panThirdGain);
  panThirdGain.connect(voiceGain);
  nodes.push(panThird, panThirdGain);

  // Yarn mallet tap transient (12ms bandpass noise)
  const malletSrc = ctx.createBufferSource();
  malletSrc.buffer = targets.noiseBank.transientMono;
  const malletBp = ctx.createBiquadFilter();
  malletBp.type = 'bandpass';
  malletBp.frequency.value = Math.min(3600, freq * 2.6);
  malletBp.Q.value = 2.4;
  const malletGain = ctx.createGain();
  malletGain.gain.setValueAtTime(0.09 * vel, t0);
  malletGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.013);
  malletSrc.connect(malletBp);
  malletBp.connect(malletGain);
  malletGain.connect(voiceGain);
  nodes.push(malletSrc, malletBp, malletGain);

  routeVoiceOutput(ctx, voiceGain, targets, pan, 0.42, 0.34, nodes);

  malletSrc.start(t0, 0.05, 0.02);
  fourthOsc.start(t0);
  fourthOsc.stop(t0 + 0.075);
  panThird.start(t0);
  panThird.stop(t0 + 0.26);
  panSecond.start(t0);
  panSecond.stop(stopTime);
  fundOsc.start(t0);
  fundOsc.stop(stopTime);

  attachAutoCleanup(fundOsc, nodes);
}

/**
 * FJORD: Intimate low-passed Felt Piano + shimmering Celesta upper overtones.
 */
function scheduleFjordFeltPianoCelesta(
  ctx: AudioContext,
  targets: BiomeVoiceTargets,
  t0: number,
  freq: number,
  durSec: number,
  vel: number,
  pan: number,
  mood: MoodId
): void {
  const nodes: AudioNode[] = [];
  const releaseEnd = t0 + Math.max(0.65, durSec * 1.85);
  const stopTime = releaseEnd + 0.03;

  // Velvet felt low-pass filter
  const feltFilter = ctx.createBiquadFilter();
  feltFilter.type = 'lowpass';
  const baseCutoff = mood === 'cozy_rain' ? 980 : 1380;
  feltFilter.frequency.setValueAtTime(Math.min(2400, baseCutoff + freq * 0.8), t0);
  feltFilter.frequency.exponentialRampToValueAtTime(Math.max(260, baseCutoff * 0.65), releaseEnd);
  feltFilter.Q.value = 0.65;
  nodes.push(feltFilter);

  const pianoGain = ctx.createGain();
  const peak = 0.22 * vel;
  pianoGain.gain.setValueAtTime(0.0001, t0);
  pianoGain.gain.linearRampToValueAtTime(peak, t0 + 0.022);
  pianoGain.gain.exponentialRampToValueAtTime(peak * 0.46, t0 + 0.42);
  pianoGain.gain.exponentialRampToValueAtTime(0.0001, releaseEnd);
  pianoGain.gain.linearRampToValueAtTime(0, stopTime);
  nodes.push(pianoGain);

  // Unison piano string pair (sine + gently detuned triangle)
  const stringA = ctx.createOscillator();
  stringA.type = 'sine';
  stringA.frequency.setValueAtTime(freq, t0);
  stringA.connect(feltFilter);
  nodes.push(stringA);

  const stringB = ctx.createOscillator();
  stringB.type = 'triangle';
  stringB.frequency.setValueAtTime(freq, t0);
  stringB.detune.setValueAtTime(-2.6, t0);
  const stringBGain = ctx.createGain();
  stringBGain.gain.value = 0.36;
  stringB.connect(stringBGain);
  stringBGain.connect(feltFilter);
  nodes.push(stringB, stringBGain);

  // Soft wooden felt hammer thud (210 Hz lowpass burst, 18ms)
  const hammerSrc = ctx.createBufferSource();
  hammerSrc.buffer = targets.noiseBank.transientMono;
  const hammerLp = ctx.createBiquadFilter();
  hammerLp.type = 'lowpass';
  hammerLp.frequency.value = 240;
  const hammerGain = ctx.createGain();
  hammerGain.gain.setValueAtTime(0.07 * vel, t0);
  hammerGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.022);
  hammerSrc.connect(hammerLp);
  hammerLp.connect(hammerGain);
  hammerGain.connect(pianoGain);
  nodes.push(hammerSrc, hammerLp, hammerGain);

  feltFilter.connect(pianoGain);

  // Shimmering Celesta overtone layer (extra luminous in aurora & starry_night)
  const celestaBoost = mood === 'aurora' || mood === 'starry_night' ? 1.3 : 0.95;
  const celestaOsc = ctx.createOscillator();
  celestaOsc.type = 'sine';
  celestaOsc.frequency.setValueAtTime(Math.min(8800, freq * 2.0), t0);
  const celestaFifth = ctx.createOscillator();
  celestaFifth.type = 'sine';
  celestaFifth.frequency.setValueAtTime(Math.min(9200, freq * 4.0), t0);

  const celestaGain = ctx.createGain();
  celestaGain.gain.setValueAtTime(0.0001, t0);
  celestaGain.gain.linearRampToValueAtTime(0.048 * vel * celestaBoost, t0 + 0.015);
  celestaGain.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.min(1.1, durSec * 1.2));

  const celestaFifthGain = ctx.createGain();
  celestaFifthGain.gain.value = 0.28;
  celestaFifth.connect(celestaFifthGain);
  celestaFifthGain.connect(celestaGain);
  celestaOsc.connect(celestaGain);
  nodes.push(celestaOsc, celestaFifth, celestaGain, celestaFifthGain);

  const mixOut = ctx.createGain();
  mixOut.gain.value = 1.0;
  pianoGain.connect(mixOut);
  celestaGain.connect(mixOut);
  nodes.push(mixOut);

  routeVoiceOutput(ctx, mixOut, targets, pan, 0.56, 0.28, nodes);

  hammerSrc.start(t0, 0.12, 0.03);
  celestaFifth.start(t0);
  celestaFifth.stop(t0 + 1.15);
  celestaOsc.start(t0);
  celestaOsc.stop(t0 + 1.15);
  stringB.start(t0);
  stringB.stop(stopTime);
  stringA.start(t0);
  stringA.stop(stopTime);

  attachAutoCleanup(stringA, nodes);
}

/**
 * Schedules a warm, slow-breathing sustained chord pad underneath melodic phrases.
 * Unlocked and enriched organically as `landmarkCount` and `connectedBridges` grow.
 */
export function scheduleBiomePadChord(
  ctx: AudioContext,
  targets: BiomeVoiceTargets,
  params: PadChordTriggerParams
): void {
  if (params.midiNotes.length === 0 || params.gainLevel <= 0.01) return;

  const t0 = Math.max(ctx.currentTime, params.startTime);
  const totalDur = Math.max(2.2, params.durationSec);
  const attackEnd = t0 + Math.min(1.35, totalDur * 0.32);
  const sustainEnd = t0 + totalDur * 0.68;
  const releaseEnd = t0 + totalDur;
  const stopTime = releaseEnd + 0.04;

  const nodes: AudioNode[] = [];

  const padFilter = ctx.createBiquadFilter();
  padFilter.type = 'lowpass';
  const moodWarmth =
    params.mood === 'cozy_rain'
      ? 720
      : params.mood === 'starry_night'
        ? 960
        : params.mood === 'aurora'
          ? 1350
          : 1120;
  padFilter.frequency.setValueAtTime(moodWarmth * 0.75, t0);
  padFilter.frequency.linearRampToValueAtTime(moodWarmth, attackEnd);
  padFilter.frequency.linearRampToValueAtTime(moodWarmth * 0.65, releaseEnd);
  padFilter.Q.value = 0.5;
  nodes.push(padFilter);

  const padEnvelope = ctx.createGain();
  const perNoteScale = 1 / Math.sqrt(params.midiNotes.length);
  const peakGain = 0.12 * params.gainLevel * perNoteScale;

  padEnvelope.gain.setValueAtTime(0.0001, t0);
  padEnvelope.gain.linearRampToValueAtTime(peakGain, attackEnd);
  padEnvelope.gain.linearRampToValueAtTime(peakGain * 0.85, sustainEnd);
  padEnvelope.gain.exponentialRampToValueAtTime(0.0001, releaseEnd);
  padEnvelope.gain.linearRampToValueAtTime(0, stopTime);
  nodes.push(padEnvelope);

  padFilter.connect(padEnvelope);
  routeVoiceOutput(ctx, padEnvelope, targets, 0, 0.65, 0.16, nodes);

  let anchorOsc: OscillatorNode | null = null;
  const oscWave: OscillatorType = params.biome === 'tropical' ? 'sine' : 'triangle';

  params.midiNotes.forEach((midi, idx) => {
    const freq = midiToFreq(midi);
    const spreadPan =
      params.midiNotes.length > 1
        ? ((idx / (params.midiNotes.length - 1)) * 2 - 1) * 0.42
        : 0;

    const oscA = ctx.createOscillator();
    oscA.type = 'sine';
    oscA.frequency.setValueAtTime(freq, t0);
    oscA.detune.setValueAtTime(-3.2, t0);

    const oscB = ctx.createOscillator();
    oscB.type = oscWave;
    oscB.frequency.setValueAtTime(freq, t0);
    oscB.detune.setValueAtTime(3.4, t0);

    const voiceMix = ctx.createGain();
    voiceMix.gain.value = idx === 0 ? 0.75 : 0.55;

    const oscBGain = ctx.createGain();
    oscBGain.gain.value = 0.42;

    oscA.connect(voiceMix);
    oscB.connect(oscBGain);
    oscBGain.connect(voiceMix);

    const panner = createOptionalPanner(ctx, spreadPan, nodes);
    if (panner) {
      voiceMix.connect(panner);
      panner.connect(padFilter);
    } else {
      voiceMix.connect(padFilter);
    }

    nodes.push(oscA, oscB, oscBGain, voiceMix);

    oscA.start(t0);
    oscA.stop(stopTime);
    oscB.start(t0);
    oscB.stop(stopTime);

    anchorOsc = oscA;
  });

  if (anchorOsc) {
    attachAutoCleanup(anchorOsc, nodes);
  }
}
