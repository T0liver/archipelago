import { createPrng } from '@archipelago/schema';

export interface NoiseBufferBank {
  pinkStereo: AudioBuffer;
  brownStereo: AudioBuffer;
  breezeStereo: AudioBuffer;
  transientMono: AudioBuffer;
}

/**
 * Splices a generated sample stream of length (length + crossfade) into a seamless
 * equal-power loop of length `length` so sample[length - 1] -> sample[0] is C0 continuous
 * with constant RMS energy.
 */
function spliceSeamlessLoop(raw: Float32Array, length: number, crossfade: number): Float32Array {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    if (i < crossfade) {
      const theta = (i / crossfade) * (Math.PI * 0.5);
      const fadeIn = Math.sin(theta);
      const fadeOut = Math.cos(theta);
      out[i] = raw[i] * fadeIn + raw[length + i] * fadeOut;
    } else {
      out[i] = raw[i];
    }
  }
  return out;
}

function removeDcAndNormalize(samples: Float32Array, targetPeak: number): void {
  const len = samples.length;
  if (len === 0) return;

  let sum = 0;
  for (let i = 0; i < len; i++) {
    sum += samples[i];
  }
  const mean = sum / len;

  let peak = 1e-6;
  for (let i = 0; i < len; i++) {
    const centered = samples[i] - mean;
    samples[i] = centered;
    const abs = Math.abs(centered);
    if (abs > peak) peak = abs;
  }

  const gain = targetPeak / peak;
  for (let i = 0; i < len; i++) {
    samples[i] *= gain;
  }
}

/**
 * Paul Kellet 7-pole pink noise (-3 dB/octave) stereo loop buffer.
 */
export function createPinkNoiseBuffer(
  ctx: BaseAudioContext,
  durationSec = 8,
  seed = 0x51a7c0de
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(256, Math.floor(sampleRate * durationSec));
  const crossfade = Math.min(Math.floor(length * 0.15), Math.floor(sampleRate * 0.25));
  const total = length + crossfade;
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const prng = createPrng((seed + ch * 0x9e3779b9) >>> 0);
    const raw = new Float32Array(total);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;

    // Warm up filter state so initial samples already sit on the pink attractor
    for (let w = 0; w < 512; w++) {
      const white = prng() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      b6 = white * 0.115926;
    }

    for (let i = 0; i < total; i++) {
      const white = prng() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      raw[i] = pink * 0.11;
    }

    const looped = spliceSeamlessLoop(raw, length, crossfade);
    removeDcAndNormalize(looped, 0.68);
    buffer.getChannelData(ch).set(looped);
  }

  return buffer;
}

/**
 * Leaky-integrator brown noise (-6 dB/octave) stereo loop buffer for deep ocean swells & hearth air.
 */
export function createBrownNoiseBuffer(
  ctx: BaseAudioContext,
  durationSec = 10,
  seed = 0x8b2f9913
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(256, Math.floor(sampleRate * durationSec));
  const crossfade = Math.min(Math.floor(length * 0.15), Math.floor(sampleRate * 0.3));
  const total = length + crossfade;
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const prng = createPrng((seed + ch * 0x7f4a7c15) >>> 0);
    const raw = new Float32Array(total);
    let last = 0;

    for (let w = 0; w < 512; w++) {
      const white = prng() * 2 - 1;
      last = (last + 0.024 * white) / 1.024;
    }

    for (let i = 0; i < total; i++) {
      const white = prng() * 2 - 1;
      last = (last + 0.024 * white) / 1.024;
      raw[i] = Math.tanh(last * 2.8);
    }

    const looped = spliceSeamlessLoop(raw, length, crossfade);
    removeDcAndNormalize(looped, 0.72);
    buffer.getChannelData(ch).set(looped);
  }

  return buffer;
}

/**
 * Soft airy pink-silk noise stereo loop buffer tailored for canopy breeze & leaf rustle.
 */
export function createVelvetBreezeBuffer(
  ctx: BaseAudioContext,
  durationSec = 7,
  seed = 0x3f91a204
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(256, Math.floor(sampleRate * durationSec));
  const crossfade = Math.min(Math.floor(length * 0.15), Math.floor(sampleRate * 0.25));
  const total = length + crossfade;
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const prng = createPrng((seed + ch * 0x517cc1b7) >>> 0);
    const raw = new Float32Array(total);
    let lp1 = 0;
    let lp2 = 0;

    for (let i = 0; i < total; i++) {
      const white = prng() * 2 - 1;
      lp1 = lp1 + 0.16 * (white - lp1);
      lp2 = lp2 + 0.16 * (lp1 - lp2);
      raw[i] = lp2;
    }

    const looped = spliceSeamlessLoop(raw, length, crossfade);
    removeDcAndNormalize(looped, 0.62);
    buffer.getChannelData(ch).set(looped);
  }

  return buffer;
}

/**
 * Reusable 0.5s mono filtered noise buffer for zero-allocation pluck, mallet, breath, and vinyl transients.
 */
export function createTransientNoiseBuffer(
  ctx: BaseAudioContext,
  durationSec = 0.5,
  seed = 0x7711e2a9
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(128, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const prng = createPrng(seed);
  const data = buffer.getChannelData(0);

  let prev = 0;
  for (let i = 0; i < length; i++) {
    const white = prng() * 2 - 1;
    // Soften ultra-high Nyquist harshness while keeping crisp pluck definition
    prev = 0.45 * prev + 0.55 * white;
    data[i] = prev;
  }
  removeDcAndNormalize(data, 0.8);
  return buffer;
}

export function createNoiseBufferBank(ctx: BaseAudioContext): NoiseBufferBank {
  return {
    pinkStereo: createPinkNoiseBuffer(ctx, 8, 0x51a7c0de),
    brownStereo: createBrownNoiseBuffer(ctx, 10, 0x8b2f9913),
    breezeStereo: createVelvetBreezeBuffer(ctx, 7, 0x3f91a204),
    transientMono: createTransientNoiseBuffer(ctx, 0.5, 0x7711e2a9),
  };
}
