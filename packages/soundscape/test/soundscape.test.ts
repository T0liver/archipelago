import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  BiomeId,
  MilestoneCueKind,
  SoundscapeAPI,
  SoundscapeContextState,
  ToyboxCueKind,
} from '@archipelago/schema';
import {
  BIOME_HARMONY_PROFILES,
  CueRateLimiter,
  DEFAULT_MIXER_STATE,
  computeMusicalContext,
  createSoundscape,
  getBiomeChordMidiVoicing,
  getBiomeScaleMidiNotes,
  midiToFreq,
} from '../src/index.ts';

const ALL_BIOMES: BiomeId[] = ['pine', 'sakura', 'tropical', 'fjord'];

const ALL_TOYBOX_CUES: ToyboxCueKind[] = [
  'water_plop',
  'cottage_hearth',
  'shrine_bell',
  'lighthouse_flare',
  'windmill_gust',
  'campfire_spark',
  'foliage_rustle',
  'prop_sprout',
];

const ALL_MILESTONE_CUES: MilestoneCueKind[] = [
  'focus_start',
  'focus_complete',
  'break_complete',
  'task_complete',
  'boat_arrival',
];

// ---------------------------------------------------------------------------
// Minimal deterministic WebAudio mock to verify full DSP graph & zero leaks
// ---------------------------------------------------------------------------
class FakeAudioParam {
  value = 0;
  readonly targetCalls: { target: number; startTime: number; timeConstant: number }[] = [];

  setValueAtTime(v: number, _time: number): void {
    this.value = v;
  }
  linearRampToValueAtTime(v: number, _time: number): void {
    this.value = v;
  }
  exponentialRampToValueAtTime(v: number, _time: number): void {
    if (v <= 0) {
      throw new RangeError('exponentialRampToValueAtTime target must be strictly positive');
    }
    this.value = v;
  }
  setTargetAtTime(target: number, startTime: number, timeConstant: number): void {
    this.value = target;
    this.targetCalls.push({ target, startTime, timeConstant });
  }
}

class FakeAudioNode {
  connectedCount = 0;
  disconnectCalls = 0;

  connect(_dest: unknown): unknown {
    this.connectedCount++;
    return _dest;
  }
  disconnect(): void {
    this.disconnectCalls++;
    this.connectedCount = 0;
  }
}

class FakeScheduledSource extends FakeAudioNode {
  onended: (() => void) | null = null;
  started = false;
  stoppedAt: number | null = null;

  start(_when = 0, _offset?: number, _duration?: number): void {
    this.started = true;
  }
  stop(when = 0): void {
    this.stoppedAt = when;
  }
}

class FakeOscillatorNode extends FakeScheduledSource {
  type: OscillatorType = 'sine';
  readonly frequency = new FakeAudioParam();
  readonly detune = new FakeAudioParam();
}

class FakeBufferSourceNode extends FakeScheduledSource {
  buffer: unknown = null;
  loop = false;
}

class FakeGainNode extends FakeAudioNode {
  readonly gain = new FakeAudioParam();
}

class FakeBiquadFilterNode extends FakeAudioNode {
  type: BiquadFilterType = 'lowpass';
  readonly frequency = new FakeAudioParam();
  readonly Q = new FakeAudioParam();
}

class FakeStereoPannerNode extends FakeAudioNode {
  readonly pan = new FakeAudioParam();
}

class FakeDelayNode extends FakeAudioNode {
  readonly delayTime = new FakeAudioParam();
}

class FakeConvolverNode extends FakeAudioNode {
  buffer: unknown = null;
}

class FakeDynamicsCompressorNode extends FakeAudioNode {
  readonly threshold = new FakeAudioParam();
  readonly knee = new FakeAudioParam();
  readonly ratio = new FakeAudioParam();
  readonly attack = new FakeAudioParam();
  readonly release = new FakeAudioParam();
}

class FakeAnalyserNode extends FakeAudioNode {
  fftSize = 2048;
  smoothingTimeConstant = 0.8;
  get frequencyBinCount(): number {
    return this.fftSize >> 1;
  }
  getByteFrequencyData(arr: Uint8Array): void {
    arr.fill(64);
  }
  getByteTimeDomainData(arr: Uint8Array): void {
    arr.fill(128);
  }
}

class FakeAudioContext {
  static instances: FakeAudioContext[] = [];

  sampleRate = 24000;
  currentTime = 0;
  state: AudioContextState = 'suspended';
  readonly destination = new FakeAudioNode();

  readonly oscillators: FakeOscillatorNode[] = [];
  readonly bufferSources: FakeBufferSourceNode[] = [];
  readonly gains: FakeGainNode[] = [];
  readonly compressors: FakeDynamicsCompressorNode[] = [];

  constructor() {
    FakeAudioContext.instances.push(this);
  }

  async resume(): Promise<void> {
    this.state = 'running';
  }

  async close(): Promise<void> {
    this.state = 'closed';
  }

  createBuffer(channels: number, length: number, sampleRate: number): AudioBuffer {
    const chanArrays = Array.from({ length: channels }, () => new Float32Array(length));
    return {
      numberOfChannels: channels,
      length,
      sampleRate,
      duration: length / sampleRate,
      getChannelData: (ch: number) => chanArrays[ch],
      copyFromChannel: () => {},
      copyToChannel: () => {},
    } as unknown as AudioBuffer;
  }

  createGain(): GainNode {
    const g = new FakeGainNode();
    this.gains.push(g);
    return g as unknown as GainNode;
  }

  createOscillator(): OscillatorNode {
    const o = new FakeOscillatorNode();
    this.oscillators.push(o);
    return o as unknown as OscillatorNode;
  }

  createBufferSource(): AudioBufferSourceNode {
    const s = new FakeBufferSourceNode();
    this.bufferSources.push(s);
    return s as unknown as AudioBufferSourceNode;
  }

  createBiquadFilter(): BiquadFilterNode {
    return new FakeBiquadFilterNode() as unknown as BiquadFilterNode;
  }

  createStereoPanner(): StereoPannerNode {
    return new FakeStereoPannerNode() as unknown as StereoPannerNode;
  }

  createDelay(): DelayNode {
    return new FakeDelayNode() as unknown as DelayNode;
  }

  createConvolver(): ConvolverNode {
    return new FakeConvolverNode() as unknown as ConvolverNode;
  }

  createDynamicsCompressor(): DynamicsCompressorNode {
    const c = new FakeDynamicsCompressorNode();
    this.compressors.push(c);
    return c as unknown as DynamicsCompressorNode;
  }

  createAnalyser(): AnalyserNode {
    return new FakeAnalyserNode() as unknown as AnalyserNode;
  }

  createMediaStreamDestination(): MediaStreamAudioDestinationNode {
    const node = new FakeAudioNode() as FakeAudioNode & { stream: MediaStream };
    node.stream = { id: 'mock-capture-stream', getAudioTracks: () => [{}] } as unknown as MediaStream;
    return node as unknown as MediaStreamAudioDestinationNode;
  }
}

describe('@archipelago/soundscape', () => {
  const originalAudioContext = (globalThis as { AudioContext?: unknown }).AudioContext;

  afterEach(() => {
    vi.useRealTimers();
    FakeAudioContext.instances = [];
    if (originalAudioContext === undefined) {
      delete (globalThis as { AudioContext?: unknown }).AudioContext;
    } else {
      (globalThis as { AudioContext?: unknown }).AudioContext = originalAudioContext;
    }
  });

  it('defines distinct, ascending pentatonic/modal scales and chord voicings per biome', () => {
    expect(midiToFreq(69)).toBeCloseTo(440, 5);
    expect(midiToFreq(57)).toBeCloseTo(220, 5);

    // Distinct roots across all 4 biomes: Pine (F3=53), Sakura (D3=50), Tropical (C3=48), Fjord (G3=55)
    expect(BIOME_HARMONY_PROFILES.pine.rootMidi).toBe(53);
    expect(BIOME_HARMONY_PROFILES.sakura.rootMidi).toBe(50);
    expect(BIOME_HARMONY_PROFILES.tropical.rootMidi).toBe(48);
    expect(BIOME_HARMONY_PROFILES.fjord.rootMidi).toBe(55);

    for (const biome of ALL_BIOMES) {
      const focusScale = getBiomeScaleMidiNotes(biome, 'focus');
      const breakScale = getBiomeScaleMidiNotes(biome, 'break');

      expect(focusScale.length).toBeGreaterThanOrEqual(12);
      expect(breakScale.length).toBeGreaterThan(focusScale.length);

      // Scales must be strictly non-decreasing valid MIDI pitches
      for (let i = 1; i < focusScale.length; i++) {
        expect(focusScale[i]).toBeGreaterThanOrEqual(focusScale[i - 1]);
        expect(midiToFreq(focusScale[i])).toBeGreaterThan(40);
      }

      // Landmarks and bridges enrich chord voicings; break phase opens voicing spread
      const sparseChord = getBiomeChordMidiVoicing(biome, 0, {
        biome,
        mood: 'golden_hour',
        phase: 'focus',
        floraCount: 2,
        landmarkCount: 0,
        connectedBridges: 0,
      });
      const lushBridgedChord = getBiomeChordMidiVoicing(biome, 0, {
        biome,
        mood: 'golden_hour',
        phase: 'focus',
        floraCount: 20,
        landmarkCount: 5,
        connectedBridges: 2,
      });
      const breakOpenChord = getBiomeChordMidiVoicing(biome, 0, {
        biome,
        mood: 'golden_hour',
        phase: 'break',
        floraCount: 20,
        landmarkCount: 5,
        connectedBridges: 2,
      });

      expect(sparseChord.length).toBe(2);
      expect(lushBridgedChord.length).toBeGreaterThan(sparseChord.length);
      expect(breakOpenChord).not.toEqual(lushBridgedChord);
    }
  });

  it('scales phrase density, pad warmth, and lo-fi rain filter from SoundscapeContextState', () => {
    const sparse = computeMusicalContext({
      biome: 'pine',
      mood: 'golden_hour',
      phase: 'focus',
      floraCount: 0,
      landmarkCount: 0,
      connectedBridges: 0,
    });

    const lushRain = computeMusicalContext({
      biome: 'pine',
      mood: 'cozy_rain',
      phase: 'focus',
      floraCount: 32,
      landmarkCount: 4,
      connectedBridges: 3,
    });

    expect(lushRain.noteProbability).toBeGreaterThan(sparse.noteProbability);
    expect(lushRain.padGainMultiplier).toBeGreaterThan(sparse.padGainMultiplier);
    expect(lushRain.breezeRichness).toBeGreaterThan(sparse.breezeRichness);
    expect(lushRain.melodyCutoffHz).toBeLessThan(sparse.melodyCutoffHz);
    expect(lushRain.rainMoodMultiplier).toBeGreaterThan(1.0);
  });

  it('clamps mixer values to [0, 1], applies partial updates cleanly, and returns defensive copies', () => {
    const soundscape: SoundscapeAPI = createSoundscape();
    expect(soundscape.getMixer()).toEqual(DEFAULT_MIXER_STATE);

    // Partial update preserves untouched stems
    soundscape.setMixer({ melody: 0.82, muted: true });
    expect(soundscape.getMixer()).toEqual({
      ...DEFAULT_MIXER_STATE,
      melody: 0.82,
      muted: true,
    });

    // Out-of-bounds & NaN clamping
    soundscape.setMixer({
      master: 1.8,
      ocean: -0.45,
      rainWind: Number.NaN,
      warmth: 0,
    });
    const clamped = soundscape.getMixer();
    expect(clamped.master).toBe(1);
    expect(clamped.ocean).toBe(0);
    expect(clamped.rainWind).toBe(DEFAULT_MIXER_STATE.rainWind);
    expect(clamped.warmth).toBe(0);
    expect(clamped.melody).toBe(0.82);

    // Mutating returned object does not mutate internal mixer state
    clamped.master = 0.12;
    expect(soundscape.getMixer().master).toBe(1);

    soundscape.dispose();
  });

  it('enforces >= 75ms inter-onset rate limiting on rapid toybox cues', () => {
    const limiter = new CueRateLimiter(50); // Clamped internally to >= 75ms
    expect(limiter.getMinIntervalMs()).toBe(75);

    expect(limiter.tryAcquire(1000)).toBe(true);
    expect(limiter.tryAcquire(1015)).toBe(false);
    expect(limiter.tryAcquire(1074)).toBe(false);
    expect(limiter.tryAcquire(1075)).toBe(true);
    expect(limiter.tryAcquire(1100)).toBe(false);
    expect(limiter.tryAcquire(1160)).toBe(true);
  });

  it('supports full stateful pre-unlock headless lifecycle without AudioContext', async () => {
    delete (globalThis as { AudioContext?: unknown }).AudioContext;

    const soundscape = createSoundscape();
    expect(soundscape.isUnlocked()).toBe(false);
    expect(soundscape.isPlaying()).toBe(false);
    expect(soundscape.getAudioCaptureStream()).toBeNull();

    // Stateful operations before unlock
    soundscape.setPlaying(true);
    expect(soundscape.isPlaying()).toBe(true);

    const ctxUpdate: SoundscapeContextState = {
      biome: 'sakura',
      mood: 'cozy_rain',
      phase: 'focus',
      floraCount: 18,
      landmarkCount: 3,
      connectedBridges: 2,
    };
    soundscape.updateWorldContext(ctxUpdate);
    expect(soundscape.getContextState()).toEqual(ctxUpdate);

    for (const cue of ALL_TOYBOX_CUES) {
      soundscape.triggerToyboxCue(cue);
    }
    for (const milestone of ALL_MILESTONE_CUES) {
      soundscape.triggerMilestoneCue(milestone);
    }

    // Unlock in headless Node succeeds gracefully without throwing
    await soundscape.unlock();
    expect(soundscape.isUnlocked()).toBe(true);
    expect(soundscape.getAudioCaptureStream()).toBeNull();

    soundscape.dispose();
    expect(soundscape.isPlaying()).toBe(false);
    expect(soundscape.isUnlocked()).toBe(false);
  });

  it('routes 4 smoothed stems, -3 dB safety limiter, MediaStream tap, all voices, and frees ended nodes', async () => {
    vi.useFakeTimers();
    let fakeClockMs = 10_000;
    (globalThis as { AudioContext?: unknown }).AudioContext = FakeAudioContext;

    const soundscape = createSoundscape({
      cueMinIntervalMs: 80,
      nowMs: () => fakeClockMs,
    });

    soundscape.setPlaying(true);
    await soundscape.unlock();

    expect(soundscape.isUnlocked()).toBe(true);
    expect(soundscape.getAudioCaptureStream()).not.toBeNull();
    expect(soundscape.getAnalyserNode()).not.toBeNull();

    const ctx = FakeAudioContext.instances[0];
    expect(ctx).toBeDefined();
    expect(ctx.compressors.length).toBe(1);
    expect(ctx.compressors[0].threshold.value).toBe(-3);
    expect(ctx.compressors[0].ratio.value).toBe(12);

    // Verify smooth setTargetAtTime updates on mixer changes
    soundscape.setMixer({ melody: 0.9, ocean: 0.4, muted: true });
    const smoothedGains = ctx.gains.filter((g) => g.gain.targetCalls.length > 0);
    expect(smoothedGains.length).toBeGreaterThanOrEqual(6);

    // Advance lookahead sequencer across all 4 biomes & cozy_rain mood to exercise every synth voice
    for (const biome of ALL_BIOMES) {
      soundscape.updateWorldContext({
        biome,
        mood: biome === 'sakura' ? 'cozy_rain' : 'aurora',
        phase: biome === 'tropical' ? 'break' : 'focus',
        floraCount: 35,
        landmarkCount: 5,
        connectedBridges: 2,
      });
      ctx.currentTime += 1.2;
      vi.advanceTimersByTime(100);
    }

    // Exercise all 8 toybox cues (advancing clock >= 80ms each) + rate-limit rejection check
    const oscCountBeforeBurst = ctx.oscillators.length;
    soundscape.triggerToyboxCue('water_plop');
    const oscCountAfterFirstCue = ctx.oscillators.length;
    expect(oscCountAfterFirstCue).toBeGreaterThan(oscCountBeforeBurst);

    // Immediate cue within 20ms is rate-limited (zero extra oscillators spawned)
    fakeClockMs += 20;
    soundscape.triggerToyboxCue('water_plop');
    expect(ctx.oscillators.length).toBe(oscCountAfterFirstCue);

    // Remaining toybox cues spaced 100ms apart all synthesize cleanly
    for (const cue of ALL_TOYBOX_CUES) {
      fakeClockMs += 100;
      soundscape.triggerToyboxCue(cue);
    }

    // All 5 milestone chimes synthesize cleanly
    for (const kind of ALL_MILESTONE_CUES) {
      soundscape.triggerMilestoneCue(kind);
    }

    // Simulate WebAudio firing `onended` on all finite scheduled sources -> verify clean disconnection
    const transientSources = [
      ...ctx.oscillators.filter((o) => typeof o.onended === 'function'),
      ...ctx.bufferSources.filter((s) => typeof s.onended === 'function'),
    ];
    expect(transientSources.length).toBeGreaterThan(15);

    for (const src of transientSources) {
      src.onended?.();
      expect(src.disconnectCalls).toBeGreaterThanOrEqual(1);
    }

    soundscape.dispose();
    expect(ctx.state).toBe('closed');
  });
});
