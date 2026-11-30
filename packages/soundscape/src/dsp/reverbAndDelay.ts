import { createPrng } from '@archipelago/schema';

export interface EffectsSendBus {
  /** Connect melodic & chime voices here for lush hall/cove reverberation */
  reverbSend: GainNode;
  /** Connect melodic & chime voices here for warm analog tape echo */
  delaySend: GainNode;
  /** Combined stereo wet return routed into the master bus */
  wetOutput: GainNode;
  dispose(): void;
}

/**
 * Generates a lush, warm stereo algorithmic impulse response with discrete wooden-cove
 * early reflections and high-frequency-damped diffuse decay so chords bloom without harshness.
 */
export function createLushReverbImpulse(
  ctx: BaseAudioContext,
  durationSec = 2.6,
  decayRate = 2.9,
  seed = 0xa94c2026
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(512, Math.floor(sampleRate * durationSec));
  const impulse = ctx.createBuffer(2, length, sampleRate);

  const earlyTapTimesSec = [
    0.011, 0.017, 0.023, 0.031, 0.041, 0.053, 0.067, 0.079,
  ];
  const earlyTapPans = [-0.65, 0.58, -0.35, 0.42, -0.78, 0.71, -0.22, 0.31];

  for (let ch = 0; ch < 2; ch++) {
    const prng = createPrng((seed + ch * 0x6d2b79f5) >>> 0);
    const out = impulse.getChannelData(ch);
    let lpState = 0;
    let dcPrevX = 0;
    let dcPrevY = 0;

    // Diffuse late reverberation with progressive high-frequency air absorption
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const progress = i / length;

      // Short pre-delay fade-in (12ms) keeps dry transients crisp and clear
      const preDelayEnv = Math.min(1, t / 0.012);
      const decayEnv = Math.exp(-t * decayRate) * (1 - progress * 0.15);

      const white = prng() * 2 - 1;
      // Progressive one-pole damping sweeps cutoff from ~4.5 kHz down to ~1.1 kHz
      const cutoffHz = 4500 * Math.pow(0.24, progress);
      const alpha = Math.min(0.85, (2 * Math.PI * cutoffHz) / sampleRate);
      lpState += alpha * (white - lpState);

      // Gentle slow stereo chorus modulation inside the tail
      const shimmerMod = 1 + 0.08 * Math.sin(2 * Math.PI * (0.7 + ch * 0.23) * t);
      const sample = lpState * preDelayEnv * decayEnv * shimmerMod * 0.42;

      // Subtle high-pass DC/rumble blocker (~45 Hz) so reverb never muddies low bass
      const hpY = sample - dcPrevX + 0.993 * dcPrevY;
      dcPrevX = sample;
      dcPrevY = hpY;

      out[i] = hpY;
    }

    // Add warm discrete cove early reflections
    for (let r = 0; r < earlyTapTimesSec.length; r++) {
      const idx = Math.floor(earlyTapTimesSec[r] * sampleRate);
      if (idx < length) {
        const pan = earlyTapPans[r];
        const chanWeight = ch === 0 ? Math.sqrt(0.5 * (1 - pan)) : Math.sqrt(0.5 * (1 + pan));
        const amp = 0.22 * Math.pow(0.84, r) * chanWeight;
        out[idx] += amp;
        if (idx + 1 < length) out[idx + 1] += amp * 0.6;
        if (idx + 2 < length) out[idx + 2] += amp * 0.25;
      }
    }
  }

  return impulse;
}

/**
 * Constructs a stereo ConvolverNode reverb + warm feedback tape delay with subtle wow/flutter.
 */
export function createEffectsSendBus(ctx: AudioContext): EffectsSendBus {
  const reverbSend = ctx.createGain();
  reverbSend.gain.value = 1.0;

  const delaySend = ctx.createGain();
  delaySend.gain.value = 1.0;

  const wetOutput = ctx.createGain();
  wetOutput.gain.value = 1.0;

  // --- Lush Algorithmic Convolver Reverb ---
  const convolver = ctx.createConvolver();
  convolver.buffer = createLushReverbImpulse(ctx, 2.6, 2.9);

  const reverbToneFilter = ctx.createBiquadFilter();
  reverbToneFilter.type = 'lowpass';
  reverbToneFilter.frequency.value = 3600;
  reverbToneFilter.Q.value = 0.5;

  const reverbWetGain = ctx.createGain();
  reverbWetGain.gain.value = 0.52;

  reverbSend.connect(convolver);
  convolver.connect(reverbToneFilter);
  reverbToneFilter.connect(reverbWetGain);
  reverbWetGain.connect(wetOutput);

  // --- Warm Analog Tape Echo (dotted-eighth ~375ms + gentle tape wow LFO) ---
  const delayHighpass = ctx.createBiquadFilter();
  delayHighpass.type = 'highpass';
  delayHighpass.frequency.value = 190;

  const delayNode = ctx.createDelay(1.0);
  delayNode.delayTime.value = 0.375;

  const tapeWarmthFilter = ctx.createBiquadFilter();
  tapeWarmthFilter.type = 'lowpass';
  tapeWarmthFilter.frequency.value = 1850;
  tapeWarmthFilter.Q.value = 0.6;

  const feedbackGain = ctx.createGain();
  feedbackGain.gain.value = 0.34;

  const delayWetGain = ctx.createGain();
  delayWetGain.gain.value = 0.32;

  const delayToReverbBleed = ctx.createGain();
  delayToReverbBleed.gain.value = 0.24;

  // Subtle 0.42 Hz tape wow modulation (±0.9ms) for organic lo-fi warmth
  const wowLfo = ctx.createOscillator();
  wowLfo.type = 'sine';
  wowLfo.frequency.value = 0.42;

  const wowDepth = ctx.createGain();
  wowDepth.gain.value = 0.0009;

  wowLfo.connect(wowDepth);
  wowDepth.connect(delayNode.delayTime);
  wowLfo.start();

  delaySend.connect(delayHighpass);
  delayHighpass.connect(delayNode);
  delayNode.connect(tapeWarmthFilter);
  tapeWarmthFilter.connect(feedbackGain);
  feedbackGain.connect(delayNode);

  tapeWarmthFilter.connect(delayWetGain);
  delayWetGain.connect(wetOutput);
  tapeWarmthFilter.connect(delayToReverbBleed);
  delayToReverbBleed.connect(convolver);

  let disposed = false;

  return {
    reverbSend,
    delaySend,
    wetOutput,
    dispose() {
      if (disposed) return;
      disposed = true;
      try {
        wowLfo.stop();
      } catch {
        // Ignore if already stopped
      }
      wowLfo.disconnect();
      wowDepth.disconnect();
      reverbSend.disconnect();
      convolver.disconnect();
      reverbToneFilter.disconnect();
      reverbWetGain.disconnect();
      delaySend.disconnect();
      delayHighpass.disconnect();
      delayNode.disconnect();
      tapeWarmthFilter.disconnect();
      feedbackGain.disconnect();
      delayWetGain.disconnect();
      delayToReverbBleed.disconnect();
      wetOutput.disconnect();
    },
  };
}
