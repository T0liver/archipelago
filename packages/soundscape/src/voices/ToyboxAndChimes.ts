import type {
  BiomeId,
  MilestoneCueKind,
  ToyboxCueKind,
} from '@archipelago/schema';
import {
  getBiomeHarmonyProfile,
  getBiomeScaleMidiNotes,
  midiToFreq,
} from '../dsp/harmony.ts';
import type { NoiseBufferBank } from '../dsp/noiseBuffers.ts';
import type { EffectsSendBus } from '../dsp/reverbAndDelay.ts';
import { attachAutoCleanup, createOptionalPanner } from './BiomeInstruments.ts';

/**
 * Rate-limits rapid interactive toybox cues (`>= 75ms` inter-onset default = `80ms`,
 * ~12.5 cues/sec max) so enthusiastic clicking stays playful and never clips.
 */
export class CueRateLimiter {
  private readonly minIntervalMs: number;
  private lastAcceptedAtMs: number | null = null;

  constructor(minIntervalMs = 80) {
    this.minIntervalMs = Math.max(75, minIntervalMs);
  }

  getMinIntervalMs(): number {
    return this.minIntervalMs;
  }

  tryAcquire(nowMs = performance.now()): boolean {
    if (this.lastAcceptedAtMs !== null && nowMs - this.lastAcceptedAtMs < this.minIntervalMs) {
      return false;
    }
    this.lastAcceptedAtMs = nowMs;
    return true;
  }

  reset(): void {
    this.lastAcceptedAtMs = null;
  }
}

export interface CueSynthTargets {
  dryOutput: AudioNode;
  effects: EffectsSendBus;
  noiseBank: NoiseBufferBank;
}

function sendCueBus(
  ctx: AudioContext,
  sourceNode: AudioNode,
  targets: CueSynthTargets,
  pan: number,
  reverbLevel: number,
  delayLevel: number,
  nodes: AudioNode[]
): void {
  const panner = createOptionalPanner(ctx, pan, nodes);
  const post = panner ?? sourceNode;
  if (panner) {
    sourceNode.connect(panner);
  }

  post.connect(targets.dryOutput);

  if (reverbLevel > 0.001) {
    const rev = ctx.createGain();
    rev.gain.value = reverbLevel;
    post.connect(rev);
    rev.connect(targets.effects.reverbSend);
    nodes.push(rev);
  }

  if (delayLevel > 0.001) {
    const del = ctx.createGain();
    del.gain.value = delayLevel;
    post.connect(del);
    del.connect(targets.effects.delaySend);
    nodes.push(del);
  }
}

/**
 * Synthesizes all 8 tactile 3D `ToyboxCueKind` foley reactions with zero external samples.
 */
export function synthesizeToyboxCue(
  ctx: AudioContext,
  targets: CueSynthTargets,
  cue: ToyboxCueKind,
  biome: BiomeId,
  variationStep = 0
): void {
  const t0 = ctx.currentTime + 0.004;
  const profile = getBiomeHarmonyProfile(biome);
  const scale = getBiomeScaleMidiNotes(biome, 'focus');

  switch (cue) {
    case 'water_plop': {
      // Upward pitch-swept sine droplet (280 Hz -> 680 Hz over 65ms) + soft secondary ripple
      const nodes: AudioNode[] = [];
      const stopTime = t0 + 0.14;
      const pitchJitter = 1 + ((variationStep % 5) - 2) * 0.025;

      const dropOsc = ctx.createOscillator();
      dropOsc.type = 'sine';
      dropOsc.frequency.setValueAtTime(280 * pitchJitter, t0);
      dropOsc.frequency.exponentialRampToValueAtTime(680 * pitchJitter, t0 + 0.065);
      nodes.push(dropOsc);

      const rippleOsc = ctx.createOscillator();
      rippleOsc.type = 'sine';
      rippleOsc.frequency.setValueAtTime(560 * pitchJitter, t0 + 0.015);
      rippleOsc.frequency.exponentialRampToValueAtTime(940 * pitchJitter, t0 + 0.085);
      const rippleGain = ctx.createGain();
      rippleGain.gain.value = 0.22;
      rippleOsc.connect(rippleGain);
      nodes.push(rippleOsc, rippleGain);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(0.24, t0 + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.115);
      env.gain.linearRampToValueAtTime(0, stopTime);
      nodes.push(env);

      dropOsc.connect(env);
      rippleGain.connect(env);
      sendCueBus(ctx, env, targets, 0, 0.45, 0.18, nodes);

      rippleOsc.start(t0 + 0.015);
      rippleOsc.stop(stopTime);
      dropOsc.start(t0);
      dropOsc.stop(stopTime);
      attachAutoCleanup(dropOsc, nodes);
      break;
    }

    case 'cottage_hearth': {
      // Warm major-add9 triad puff + cozy chimney breath
      const nodes: AudioNode[] = [];
      const root = profile.rootMidi + 12;
      const chord = [root, root + 4, root + 7, root + 14];
      const stopTime = t0 + 0.95;

      const mix = ctx.createGain();
      mix.gain.value = 0.85;
      nodes.push(mix);

      // Gentle warm chimney puff
      const puff = ctx.createBufferSource();
      puff.buffer = targets.noiseBank.transientMono;
      const puffLp = ctx.createBiquadFilter();
      puffLp.type = 'lowpass';
      puffLp.frequency.setValueAtTime(520, t0);
      puffLp.frequency.exponentialRampToValueAtTime(210, t0 + 0.16);
      const puffGain = ctx.createGain();
      puffGain.gain.setValueAtTime(0.0001, t0);
      puffGain.gain.linearRampToValueAtTime(0.09, t0 + 0.025);
      puffGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
      puff.connect(puffLp);
      puffLp.connect(puffGain);
      puffGain.connect(mix);
      nodes.push(puff, puffLp, puffGain);
      puff.start(t0, 0, 0.2);

      let anchor: OscillatorNode | null = null;
      chord.forEach((midi, i) => {
        const noteStart = t0 + i * 0.028;
        const osc = ctx.createOscillator();
        osc.type = i % 2 === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(midiToFreq(midi), noteStart);

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, noteStart);
        g.gain.linearRampToValueAtTime(0.095, noteStart + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.88);
        g.gain.linearRampToValueAtTime(0, stopTime);

        osc.connect(g);
        g.connect(mix);
        nodes.push(osc, g);

        osc.start(noteStart);
        osc.stop(stopTime);
        anchor = osc;
      });

      sendCueBus(ctx, mix, targets, 0, 0.52, 0.22, nodes);
      if (anchor) attachAutoCleanup(anchor, nodes);
      break;
    }

    case 'shrine_bell': {
      // Long shimmering inharmonic bronze bell (1.0, 2.76, 5.4 partials + beating twin)
      const nodes: AudioNode[] = [];
      const baseFreq = midiToFreq(profile.rootMidi + 19); // 5th above middle root
      const partials = [
        { ratio: 1.0, amp: 0.16, decay: 2.2 },
        { ratio: 1.003, amp: 0.09, decay: 2.0 }, // Bronze shimmer beat
        { ratio: 2.76, amp: 0.085, decay: 1.15 },
        { ratio: 5.4, amp: 0.045, decay: 0.55 },
      ];
      const stopTime = t0 + 2.3;

      const mix = ctx.createGain();
      mix.gain.value = 1.0;
      nodes.push(mix);

      let anchor: OscillatorNode | null = null;
      for (const p of partials) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(Math.min(9500, baseFreq * p.ratio), t0);

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(p.amp, t0 + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + p.decay);

        osc.connect(g);
        g.connect(mix);
        nodes.push(osc, g);

        osc.start(t0);
        osc.stop(t0 + p.decay + 0.04);
        if (p.ratio === 1.0) anchor = osc;
      }

      sendCueBus(ctx, mix, targets, 0, 0.68, 0.3, nodes);
      if (anchor) attachAutoCleanup(anchor, nodes);
      void stopTime;
      break;
    }

    case 'lighthouse_flare': {
      // Airy celesta fifth + octave luminous swell
      const nodes: AudioNode[] = [];
      const root = profile.rootMidi + 24;
      const notes = [root, root + 7, root + 12];
      const stopTime = t0 + 1.45;

      const mix = ctx.createGain();
      mix.gain.value = 1.0;
      nodes.push(mix);

      let anchor: OscillatorNode | null = null;
      notes.forEach((midi, idx) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(midiToFreq(midi), t0);
        osc.detune.setValueAtTime(idx * 2.5, t0);

        const g = ctx.createGain();
        const peak = idx === 2 ? 0.065 : 0.095;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(peak, t0 + 0.14 + idx * 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.38);
        g.gain.linearRampToValueAtTime(0, stopTime);

        osc.connect(g);
        g.connect(mix);
        nodes.push(osc, g);

        osc.start(t0);
        osc.stop(stopTime);
        anchor = osc;
      });

      sendCueBus(ctx, mix, targets, 0.12, 0.72, 0.36, nodes);
      if (anchor) attachAutoCleanup(anchor, nodes);
      break;
    }

    case 'windmill_gust': {
      // Soft filtered noise sail whoosh + wooden marimba latch tap
      const nodes: AudioNode[] = [];
      const stopTime = t0 + 0.42;

      const mix = ctx.createGain();
      mix.gain.value = 1.0;
      nodes.push(mix);

      const whoosh = ctx.createBufferSource();
      whoosh.buffer = targets.noiseBank.breezeStereo;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.5;
      bp.frequency.setValueAtTime(240, t0);
      bp.frequency.exponentialRampToValueAtTime(780, t0 + 0.14);
      bp.frequency.exponentialRampToValueAtTime(280, t0 + 0.36);

      const whooshGain = ctx.createGain();
      whooshGain.gain.setValueAtTime(0.0001, t0);
      whooshGain.gain.linearRampToValueAtTime(0.22, t0 + 0.11);
      whooshGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.36);

      whoosh.connect(bp);
      bp.connect(whooshGain);
      whooshGain.connect(mix);
      nodes.push(whoosh, bp, whooshGain);

      // Wooden marimba tap
      const tapFreq = midiToFreq(profile.rootMidi + 12);
      const woodOsc = ctx.createOscillator();
      woodOsc.type = 'sine';
      woodOsc.frequency.setValueAtTime(tapFreq, t0 + 0.02);
      const woodHarm = ctx.createOscillator();
      woodHarm.type = 'sine';
      woodHarm.frequency.setValueAtTime(tapFreq * 4.0, t0 + 0.02);

      const woodGain = ctx.createGain();
      woodGain.gain.setValueAtTime(0.0001, t0 + 0.02);
      woodGain.gain.linearRampToValueAtTime(0.14, t0 + 0.026);
      woodGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);

      const woodHarmGain = ctx.createGain();
      woodHarmGain.gain.setValueAtTime(0.04, t0 + 0.02);
      woodHarmGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.07);

      woodOsc.connect(woodGain);
      woodGain.connect(mix);
      woodHarm.connect(woodHarmGain);
      woodHarmGain.connect(mix);
      nodes.push(woodOsc, woodHarm, woodGain, woodHarmGain);

      sendCueBus(ctx, mix, targets, -0.1, 0.38, 0.2, nodes);

      woodHarm.start(t0 + 0.02);
      woodHarm.stop(t0 + 0.08);
      woodOsc.start(t0 + 0.02);
      woodOsc.stop(t0 + 0.25);
      whoosh.start(t0, 0.3, 0.39);
      attachAutoCleanup(whoosh, nodes);
      void stopTime;
      break;
    }

    case 'campfire_spark': {
      // Cluster of 4 warm crackle pops + fifth harmonic ember sparkle
      const nodes: AudioNode[] = [];
      const mix = ctx.createGain();
      mix.gain.value = 1.0;
      nodes.push(mix);

      const popOffsets = [0, 0.026, 0.054, 0.086];
      const popFreqs = [480, 720, 560, 890];

      popOffsets.forEach((off, idx) => {
        const pt = t0 + off;
        const popSrc = ctx.createBufferSource();
        popSrc.buffer = targets.noiseBank.transientMono;

        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = popFreqs[idx];
        bp.Q.value = 2.8;

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, pt);
        g.gain.linearRampToValueAtTime(0.16, pt + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, pt + 0.018);

        popSrc.connect(bp);
        bp.connect(g);
        g.connect(mix);
        nodes.push(popSrc, bp, g);

        popSrc.start(pt, idx * 0.06, 0.024);
      });

      // Rising fifth harmonic sparkle
      const sparkBase = midiToFreq(profile.rootMidi + 24);
      const sparkA = ctx.createOscillator();
      sparkA.type = 'sine';
      sparkA.frequency.setValueAtTime(sparkBase, t0 + 0.015);
      const sparkB = ctx.createOscillator();
      sparkB.type = 'sine';
      sparkB.frequency.setValueAtTime(sparkBase * 1.5, t0 + 0.045);

      const sparkGain = ctx.createGain();
      sparkGain.gain.setValueAtTime(0.0001, t0 + 0.015);
      sparkGain.gain.linearRampToValueAtTime(0.075, t0 + 0.055);
      sparkGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.52);

      sparkA.connect(sparkGain);
      sparkB.connect(sparkGain);
      sparkGain.connect(mix);
      nodes.push(sparkA, sparkB, sparkGain);

      sendCueBus(ctx, mix, targets, 0, 0.5, 0.28, nodes);

      sparkA.start(t0 + 0.015);
      sparkA.stop(t0 + 0.55);
      sparkB.start(t0 + 0.045);
      sparkB.stop(t0 + 0.56);
      attachAutoCleanup(sparkB, nodes);
      break;
    }

    case 'foliage_rustle': {
      // Gentle leaf-brush band-pass sweep + wooden kalimba pluck
      const nodes: AudioNode[] = [];
      const mix = ctx.createGain();
      mix.gain.value = 1.0;
      nodes.push(mix);

      const brush = ctx.createBufferSource();
      brush.buffer = targets.noiseBank.breezeStereo;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.8;
      bp.frequency.setValueAtTime(880, t0);
      bp.frequency.exponentialRampToValueAtTime(2150, t0 + 0.075);
      bp.frequency.exponentialRampToValueAtTime(1050, t0 + 0.19);

      const brushGain = ctx.createGain();
      brushGain.gain.setValueAtTime(0.0001, t0);
      brushGain.gain.linearRampToValueAtTime(0.18, t0 + 0.04);
      brushGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);

      brush.connect(bp);
      bp.connect(brushGain);
      brushGain.connect(mix);
      nodes.push(brush, bp, brushGain);

      const pluckMidi = scale[(variationStep + 2) % scale.length];
      const pluckFreq = midiToFreq(pluckMidi);
      const kalimba = ctx.createOscillator();
      kalimba.type = 'sine';
      kalimba.frequency.setValueAtTime(pluckFreq, t0 + 0.018);

      const tine = ctx.createOscillator();
      tine.type = 'sine';
      tine.frequency.setValueAtTime(Math.min(8200, pluckFreq * 2.92), t0 + 0.018);

      const kGain = ctx.createGain();
      kGain.gain.setValueAtTime(0.0001, t0 + 0.018);
      kGain.gain.linearRampToValueAtTime(0.13, t0 + 0.024);
      kGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.34);

      const tGain = ctx.createGain();
      tGain.gain.setValueAtTime(0.035, t0 + 0.018);
      tGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.065);

      kalimba.connect(kGain);
      kGain.connect(mix);
      tine.connect(tGain);
      tGain.connect(mix);
      nodes.push(kalimba, tine, kGain, tGain);

      sendCueBus(ctx, mix, targets, 0.08, 0.42, 0.22, nodes);

      brush.start(t0, 0.6, 0.22);
      tine.start(t0 + 0.018);
      tine.stop(t0 + 0.075);
      kalimba.start(t0 + 0.018);
      kalimba.stop(t0 + 0.37);
      attachAutoCleanup(kalimba, nodes);
      break;
    }

    case 'prop_sprout': {
      // Bouncy ascending 2-note pentatonic pop
      const nodes: AudioNode[] = [];
      const idxA = variationStep % Math.max(1, scale.length - 3);
      const freqA = midiToFreq(scale[idxA]);
      const freqB = midiToFreq(scale[idxA + 2]);

      const mix = ctx.createGain();
      mix.gain.value = 1.0;
      nodes.push(mix);

      const pop1 = ctx.createOscillator();
      pop1.type = 'sine';
      pop1.frequency.setValueAtTime(freqA * 0.86, t0);
      pop1.frequency.exponentialRampToValueAtTime(freqA, t0 + 0.028);

      const g1 = ctx.createGain();
      g1.gain.setValueAtTime(0.0001, t0);
      g1.gain.linearRampToValueAtTime(0.15, t0 + 0.008);
      g1.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
      pop1.connect(g1);
      g1.connect(mix);
      nodes.push(pop1, g1);

      const tSecond = t0 + 0.068;
      const pop2 = ctx.createOscillator();
      pop2.type = 'sine';
      pop2.frequency.setValueAtTime(freqB * 0.9, tSecond);
      pop2.frequency.exponentialRampToValueAtTime(freqB, tSecond + 0.026);

      const sparkle = ctx.createOscillator();
      sparkle.type = 'triangle';
      sparkle.frequency.setValueAtTime(freqB * 2.0, tSecond);
      const spGain = ctx.createGain();
      spGain.gain.value = 0.22;
      sparkle.connect(spGain);

      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.0001, tSecond);
      g2.gain.linearRampToValueAtTime(0.17, tSecond + 0.008);
      g2.gain.exponentialRampToValueAtTime(0.0001, tSecond + 0.36);
      pop2.connect(g2);
      spGain.connect(g2);
      g2.connect(mix);
      nodes.push(pop2, sparkle, spGain, g2);

      sendCueBus(ctx, mix, targets, 0, 0.48, 0.28, nodes);

      pop1.start(t0);
      pop1.stop(t0 + 0.25);
      sparkle.start(tSecond);
      sparkle.stop(tSecond + 0.39);
      pop2.start(tSecond);
      pop2.stop(tSecond + 0.39);
      attachAutoCleanup(pop2, nodes);
      break;
    }
  }
}

/**
 * Synthesizes all 5 harmonic `MilestoneCueKind` chimes (Pomodoro & Lantern Boat events)
 * tuned organically to the active biome's tonic.
 */
export function synthesizeMilestoneCue(
  ctx: AudioContext,
  targets: CueSynthTargets,
  kind: MilestoneCueKind,
  biome: BiomeId
): void {
  const t0 = ctx.currentTime + 0.005;
  const root = getBiomeHarmonyProfile(biome).rootMidi + 12;

  const cadences: Record<
    MilestoneCueKind,
    { intervals: number[]; stepSec: number; decaySec: number; wave: OscillatorType }
  > = {
    focus_start: {
      // Grounding root -> 5th -> 9th gentle bell breath
      intervals: [0, 7, 14],
      stepSec: 0.115,
      decaySec: 1.15,
      wave: 'sine',
    },
    focus_complete: {
      // Celebratory ascending Maj9 bloom (root -> maj3 -> 5th -> maj7 -> 9th)
      intervals: [0, 4, 7, 11, 14],
      stepSec: 0.095,
      decaySec: 1.65,
      wave: 'triangle',
    },
    break_complete: {
      // Refreshing open 4th -> 5th -> octave return chime
      intervals: [5, 7, 12],
      stepSec: 0.12,
      decaySec: 1.1,
      wave: 'sine',
    },
    task_complete: {
      // Rewarding 3-note sunlit cadence (5th -> 9th -> octave+3rd)
      intervals: [7, 12, 16],
      stepSec: 0.085,
      decaySec: 1.25,
      wave: 'sine',
    },
    boat_arrival: {
      // Cozy harbor lantern chime + warm wooden fifth
      intervals: [-5, 0, 7, 12],
      stepSec: 0.13,
      decaySec: 1.5,
      wave: 'triangle',
    },
  };

  const spec = cadences[kind];
  const nodes: AudioNode[] = [];

  const toneLp = ctx.createBiquadFilter();
  toneLp.type = 'lowpass';
  toneLp.frequency.value = kind === 'boat_arrival' ? 2100 : 3400;
  nodes.push(toneLp);

  sendCueBus(ctx, toneLp, targets, 0, 0.62, 0.34, nodes);

  let anchor: OscillatorNode | null = null;
  spec.intervals.forEach((semi, idx) => {
    const nt = t0 + idx * spec.stepSec;
    const freq = midiToFreq(root + semi);
    const noteEnd = nt + spec.decaySec;

    const mainOsc = ctx.createOscillator();
    mainOsc.type = spec.wave;
    mainOsc.frequency.setValueAtTime(freq, nt);

    // Subtle bell shimmer octave overtone
    const shimmerOsc = ctx.createOscillator();
    shimmerOsc.type = 'sine';
    shimmerOsc.frequency.setValueAtTime(Math.min(8800, freq * 2.0), nt);

    const shimmerGain = ctx.createGain();
    shimmerGain.gain.value = 0.25;
    shimmerOsc.connect(shimmerGain);

    const g = ctx.createGain();
    const peak = 0.13 * (idx === spec.intervals.length - 1 ? 1.15 : 0.92);
    g.gain.setValueAtTime(0.0001, nt);
    g.gain.linearRampToValueAtTime(peak, nt + 0.016);
    g.gain.exponentialRampToValueAtTime(0.0001, noteEnd);
    g.gain.linearRampToValueAtTime(0, noteEnd + 0.02);

    mainOsc.connect(g);
    shimmerGain.connect(g);
    g.connect(toneLp);
    nodes.push(mainOsc, shimmerOsc, shimmerGain, g);

    shimmerOsc.start(nt);
    shimmerOsc.stop(noteEnd + 0.03);
    mainOsc.start(nt);
    mainOsc.stop(noteEnd + 0.03);
    anchor = mainOsc;
  });

  if (anchor) {
    attachAutoCleanup(anchor, nodes);
  }
}
