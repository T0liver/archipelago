import type { MoodId, SoundscapeContextState } from '@archipelago/schema';
import { computeMusicalContext } from '../dsp/harmony.ts';
import type { NoiseBufferBank } from '../dsp/noiseBuffers.ts';
import type { EffectsSendBus } from '../dsp/reverbAndDelay.ts';
import { attachAutoCleanup, createOptionalPanner } from './BiomeInstruments.ts';

export interface NatureStemsEngine {
  /** Updates breeze richness & cozy_rain curtain emphasis smoothly */
  updateContext(ctxState: SoundscapeContextState): void;
  /** Schedules a single soft stochastic raindrop resonance into `rainWind` + reverb */
  scheduleRainDroplet(startTime: number, freqHz: number, pan: number, gainScale: number): void;
  /** Schedules a single warm vinyl dust tick or hearth campfire micro-crackle into `warmth` */
  scheduleWarmthImpulse(
    startTime: number,
    kind: 'vinyl_dust' | 'campfire_pop',
    centerFreqHz: number,
    pan: number,
    gainScale: number
  ): void;
  dispose(): void;
}

export interface NatureStemTargets {
  oceanInput: AudioNode;
  rainWindInput: AudioNode;
  warmthInput: AudioNode;
  effects: EffectsSendBus;
  noiseBank: NoiseBufferBank;
}

/**
 * Builds the 3 continuous procedural nature & warmth stems:
 * 1. `ocean`: Stereo phase-offset brown/pink noise surf modulated by ~0.11 Hz & ~0.15 Hz tidal LFOs.
 * 2. `rainWind`: Velvety canopy breeze + filtered pink-noise rain curtain + stochastic soft droplets.
 * 3. `warmth`: Cozy analog hearth floor + band-passed vinyl dust & campfire micro-crackles.
 */
export function createNatureStemsEngine(
  ctx: AudioContext,
  targets: NatureStemTargets,
  initialContext: SoundscapeContextState
): NatureStemsEngine {
  const permanentNodes: AudioNode[] = [];
  const permanentSources: AudioScheduledSourceNode[] = [];
  const trackNode = <T extends AudioNode>(n: T): T => {
    permanentNodes.push(n);
    return n;
  };
  const trackSource = <T extends AudioScheduledSourceNode>(s: T): T => {
    permanentSources.push(s);
    permanentNodes.push(s);
    return s;
  };

  // =========================================================================
  // 1. OCEAN STEM: Stereo Phase-Offset Surf + ~0.11 Hz & ~0.15 Hz Tidal LFOs
  // =========================================================================
  const oceanDeepSrcL = trackSource(ctx.createBufferSource());
  oceanDeepSrcL.buffer = targets.noiseBank.brownStereo;
  oceanDeepSrcL.loop = true;

  const oceanDeepSrcR = trackSource(ctx.createBufferSource());
  oceanDeepSrcR.buffer = targets.noiseBank.brownStereo;
  oceanDeepSrcR.loop = true;

  const oceanWashSrcL = trackSource(ctx.createBufferSource());
  oceanWashSrcL.buffer = targets.noiseBank.pinkStereo;
  oceanWashSrcL.loop = true;

  const oceanWashSrcR = trackSource(ctx.createBufferSource());
  oceanWashSrcR.buffer = targets.noiseBank.pinkStereo;
  oceanWashSrcR.loop = true;

  // Deep swell lowpass filters (L & R)
  const swellFilterL = trackNode(ctx.createBiquadFilter());
  swellFilterL.type = 'lowpass';
  swellFilterL.frequency.value = 195;
  swellFilterL.Q.value = 0.7;

  const swellFilterR = trackNode(ctx.createBiquadFilter());
  swellFilterR.type = 'lowpass';
  swellFilterR.frequency.value = 205;
  swellFilterR.Q.value = 0.7;

  // Shoreline wash bandpass filters (L & R)
  const washFilterL = trackNode(ctx.createBiquadFilter());
  washFilterL.type = 'bandpass';
  washFilterL.frequency.value = 620;
  washFilterL.Q.value = 0.75;

  const washFilterR = trackNode(ctx.createBiquadFilter());
  washFilterR.type = 'bandpass';
  washFilterR.frequency.value = 660;
  washFilterR.Q.value = 0.75;

  const swellGainL = trackNode(ctx.createGain());
  swellGainL.gain.value = 0.34;
  const swellGainR = trackNode(ctx.createGain());
  swellGainR.gain.value = 0.34;

  const washGainL = trackNode(ctx.createGain());
  washGainL.gain.value = 0.16;
  const washGainR = trackNode(ctx.createGain());
  washGainR.gain.value = 0.16;

  // Tidal LFO 1 (~0.11 Hz ~ 9.1s wave period)
  const tideLfoA = trackSource(ctx.createOscillator());
  tideLfoA.type = 'sine';
  tideLfoA.frequency.value = 0.11;

  const tideFilterModA = trackNode(ctx.createGain());
  tideFilterModA.gain.value = 85;
  const tideWashFreqModA = trackNode(ctx.createGain());
  tideWashFreqModA.gain.value = 290;
  const tideWashAmpModA = trackNode(ctx.createGain());
  tideWashAmpModA.gain.value = 0.11;

  tideLfoA.connect(tideFilterModA);
  tideFilterModA.connect(swellFilterL.frequency);
  tideLfoA.connect(tideWashFreqModA);
  tideWashFreqModA.connect(washFilterL.frequency);
  tideLfoA.connect(tideWashAmpModA);
  tideWashAmpModA.connect(washGainL.gain);

  // Tidal LFO 2 (~0.15 Hz ~ 6.7s cross-shore wave period)
  const tideLfoB = trackSource(ctx.createOscillator());
  tideLfoB.type = 'sine';
  tideLfoB.frequency.value = 0.15;

  const tideFilterModB = trackNode(ctx.createGain());
  tideFilterModB.gain.value = 90;
  const tideWashFreqModB = trackNode(ctx.createGain());
  tideWashFreqModB.gain.value = 310;
  const tideWashAmpModB = trackNode(ctx.createGain());
  tideWashAmpModB.gain.value = 0.11;

  tideLfoB.connect(tideFilterModB);
  tideFilterModB.connect(swellFilterR.frequency);
  tideLfoB.connect(tideWashFreqModB);
  tideWashFreqModB.connect(washFilterR.frequency);
  tideLfoB.connect(tideWashAmpModB);
  tideWashAmpModB.connect(washGainR.gain);

  const oceanPanL = createOptionalPanner(ctx, -0.58, permanentNodes);
  const oceanPanR = createOptionalPanner(ctx, 0.58, permanentNodes);

  oceanDeepSrcL.connect(swellFilterL);
  swellFilterL.connect(swellGainL);
  oceanWashSrcL.connect(washFilterL);
  washFilterL.connect(washGainL);

  oceanDeepSrcR.connect(swellFilterR);
  swellFilterR.connect(swellGainR);
  oceanWashSrcR.connect(washFilterR);
  washFilterR.connect(washGainR);

  if (oceanPanL && oceanPanR) {
    swellGainL.connect(oceanPanL);
    washGainL.connect(oceanPanL);
    oceanPanL.connect(targets.oceanInput);

    swellGainR.connect(oceanPanR);
    washGainR.connect(oceanPanR);
    oceanPanR.connect(targets.oceanInput);
  } else {
    swellGainL.connect(targets.oceanInput);
    washGainL.connect(targets.oceanInput);
    swellGainR.connect(targets.oceanInput);
    washGainR.connect(targets.oceanInput);
  }

  // Start ocean loops at stereo phase-offset positions so L & R surf roll naturally
  const tStart = ctx.currentTime;
  tideLfoA.start(tStart);
  tideLfoB.start(tStart);
  oceanDeepSrcL.start(tStart, 0);
  oceanDeepSrcR.start(tStart, 4.7);
  oceanWashSrcL.start(tStart, 1.2);
  oceanWashSrcR.start(tStart, 5.1);

  // =========================================================================
  // 2. RAIN & WIND STEM: Canopy Breeze + Velvety Rain Curtain
  // =========================================================================
  const breezeSrc = trackSource(ctx.createBufferSource());
  breezeSrc.buffer = targets.noiseBank.breezeStereo;
  breezeSrc.loop = true;

  const breezeFilter = trackNode(ctx.createBiquadFilter());
  breezeFilter.type = 'bandpass';
  breezeFilter.frequency.value = 430;
  breezeFilter.Q.value = 0.95;

  const breezeLfo = trackSource(ctx.createOscillator());
  breezeLfo.type = 'sine';
  breezeLfo.frequency.value = 0.075;
  const breezeLfoDepth = trackNode(ctx.createGain());
  breezeLfoDepth.gain.value = 175;
  breezeLfo.connect(breezeLfoDepth);
  breezeLfoDepth.connect(breezeFilter.frequency);

  const breezeGain = trackNode(ctx.createGain());
  breezeGain.gain.value = 0.24;

  breezeSrc.connect(breezeFilter);
  breezeFilter.connect(breezeGain);
  breezeGain.connect(targets.rainWindInput);

  // Velvety pink-noise rain curtain (warm high-cut + gentle rumble cut)
  const rainSrc = trackSource(ctx.createBufferSource());
  rainSrc.buffer = targets.noiseBank.pinkStereo;
  rainSrc.loop = true;

  const rainHighpass = trackNode(ctx.createBiquadFilter());
  rainHighpass.type = 'highpass';
  rainHighpass.frequency.value = 240;

  const rainLowpass = trackNode(ctx.createBiquadFilter());
  rainLowpass.type = 'lowpass';
  rainLowpass.frequency.value = 2150;
  rainLowpass.Q.value = 0.5;

  const rainCurtainGain = trackNode(ctx.createGain());
  rainCurtainGain.gain.value = 0.22;

  rainSrc.connect(rainHighpass);
  rainHighpass.connect(rainLowpass);
  rainLowpass.connect(rainCurtainGain);
  rainCurtainGain.connect(targets.rainWindInput);

  breezeLfo.start(tStart);
  breezeSrc.start(tStart, 0.8);
  rainSrc.start(tStart, 2.9);

  // =========================================================================
  // 3. WARMTH STEM FLOOR: Subtle Analog Room / Hearth Bed
  // =========================================================================
  const hearthFloorSrc = trackSource(ctx.createBufferSource());
  hearthFloorSrc.buffer = targets.noiseBank.brownStereo;
  hearthFloorSrc.loop = true;

  const hearthLowpass = trackNode(ctx.createBiquadFilter());
  hearthLowpass.type = 'lowpass';
  hearthLowpass.frequency.value = 135;

  const hearthFloorGain = trackNode(ctx.createGain());
  hearthFloorGain.gain.value = 0.09;

  hearthFloorSrc.connect(hearthLowpass);
  hearthLowpass.connect(hearthFloorGain);
  hearthFloorGain.connect(targets.warmthInput);
  hearthFloorSrc.start(tStart, 6.2);

  // Apply initial world context
  const applyContext = (state: SoundscapeContextState) => {
    const now = ctx.currentTime;
    const musical = computeMusicalContext(state);
    const targetBreeze = 0.16 + musical.breezeRichness * 0.18;

    const moodRainGain: Record<MoodId, number> = {
      cozy_rain: 0.42,
      starry_night: 0.18,
      golden_hour: 0.14,
      aurora: 0.16,
    };
    const moodRainCutoff: Record<MoodId, number> = {
      cozy_rain: 2450,
      starry_night: 1750,
      golden_hour: 1850,
      aurora: 1950,
    };

    breezeGain.gain.setTargetAtTime(targetBreeze, now, 0.25);
    rainCurtainGain.gain.setTargetAtTime(moodRainGain[state.mood], now, 0.3);
    rainLowpass.frequency.setTargetAtTime(moodRainCutoff[state.mood], now, 0.3);
  };

  applyContext(initialContext);

  let disposed = false;

  return {
    updateContext(ctxState) {
      if (disposed) return;
      applyContext(ctxState);
    },

    scheduleRainDroplet(startTime, freqHz, pan, gainScale) {
      if (disposed) return;
      const t0 = Math.max(ctx.currentTime, startTime);
      const stopTime = t0 + 0.065;
      const nodes: AudioNode[] = [];

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqHz * 0.82, t0);
      osc.frequency.exponentialRampToValueAtTime(freqHz * 1.24, t0 + 0.028);
      nodes.push(osc);

      const env = ctx.createGain();
      const peak = 0.032 * Math.max(0.1, Math.min(1.5, gainScale));
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(peak, t0 + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.048);
      env.gain.linearRampToValueAtTime(0, stopTime);
      nodes.push(env);

      osc.connect(env);

      const panner = createOptionalPanner(ctx, pan, nodes);
      const post = panner ?? env;
      if (panner) {
        env.connect(panner);
      }

      post.connect(targets.rainWindInput);

      const revSend = ctx.createGain();
      revSend.gain.value = 0.35;
      post.connect(revSend);
      revSend.connect(targets.effects.reverbSend);
      nodes.push(revSend);

      osc.start(t0);
      osc.stop(stopTime);
      attachAutoCleanup(osc, nodes);
    },

    scheduleWarmthImpulse(startTime, kind, centerFreqHz, pan, gainScale) {
      if (disposed) return;
      const t0 = Math.max(ctx.currentTime, startTime);
      const isPop = kind === 'campfire_pop';
      const dur = isPop ? 0.018 : 0.006;
      const stopTime = t0 + dur + 0.015;
      const nodes: AudioNode[] = [];

      const src = ctx.createBufferSource();
      src.buffer = targets.noiseBank.transientMono;
      nodes.push(src);

      // Warm bandpass filter guarantees zero harsh white-noise static
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(centerFreqHz, t0);
      bp.Q.value = isPop ? 2.6 : 1.85;
      nodes.push(bp);

      const lpWarmth = ctx.createBiquadFilter();
      lpWarmth.type = 'lowpass';
      lpWarmth.frequency.value = isPop ? 1400 : 2300;
      nodes.push(lpWarmth);

      const env = ctx.createGain();
      const peak = (isPop ? 0.14 : 0.065) * Math.max(0.05, Math.min(1.5, gainScale));
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(peak, t0 + 0.0012);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      env.gain.linearRampToValueAtTime(0, stopTime);
      nodes.push(env);

      src.connect(bp);
      bp.connect(lpWarmth);
      lpWarmth.connect(env);

      const panner = createOptionalPanner(ctx, pan, nodes);
      if (panner) {
        env.connect(panner);
        panner.connect(targets.warmthInput);
      } else {
        env.connect(targets.warmthInput);
      }

      const offset = ((centerFreqHz * 0.00037) % 0.35) + 0.02;
      src.start(t0, offset, dur + 0.012);
      attachAutoCleanup(src, nodes);
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      for (const src of permanentSources) {
        try {
          src.stop();
        } catch {
          // Ignore already-stopped source
        }
      }
      for (const node of permanentNodes) {
        try {
          node.disconnect();
        } catch {
          // Ignore already-disconnected node
        }
      }
    },
  };
}
