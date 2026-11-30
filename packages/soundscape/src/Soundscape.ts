import type {
  MilestoneCueKind,
  SoundMixerState,
  SoundscapeAPI,
  SoundscapeContextState,
  ToyboxCueKind,
} from '@archipelago/schema';
import { computeMusicalContext } from './dsp/harmony.ts';
import { createNoiseBufferBank, type NoiseBufferBank } from './dsp/noiseBuffers.ts';
import { createEffectsSendBus, type EffectsSendBus } from './dsp/reverbAndDelay.ts';
import {
  createLookaheadSequencer,
  type LookaheadSequencer,
} from './scheduler/LookaheadSequencer.ts';
import {
  createNatureStemsEngine,
  type NatureStemsEngine,
} from './voices/NatureStems.ts';
import {
  CueRateLimiter,
  synthesizeMilestoneCue,
  synthesizeToyboxCue,
} from './voices/ToyboxAndChimes.ts';

export const DEFAULT_MIXER_STATE: SoundMixerState = {
  master: 0.75,
  melody: 0.65,
  ocean: 0.55,
  rainWind: 0.35,
  warmth: 0.4,
  muted: false,
};

export const DEFAULT_CONTEXT_STATE: SoundscapeContextState = {
  biome: 'pine',
  mood: 'golden_hour',
  phase: 'idle',
  floraCount: 6,
  landmarkCount: 1,
  connectedBridges: 0,
};

export interface SoundscapeOptions {
  /** Minimum inter-onset interval (ms) for rapid toybox cues; clamped to >= 75ms */
  cueMinIntervalMs?: number;
  /** Optional clock override for deterministic rate-limiter testing */
  nowMs?: () => number;
}

export interface SoundscapeInstance extends SoundscapeAPI {
  /** Returns master bus AnalyserNode (null before unlock or in headless environments) */
  getAnalyserNode(): AnalyserNode | null;
  /** Snapshot of the current world context driving harmony & weather DSP */
  getContextState(): SoundscapeContextState;
}

function clampUnit(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return fallback;
  }
  return Math.max(0, Math.min(1, value));
}

export function clampMixerState(
  current: SoundMixerState,
  partial: Partial<SoundMixerState>
): SoundMixerState {
  return {
    master: clampUnit(partial.master, current.master),
    melody: clampUnit(partial.melody, current.melody),
    ocean: clampUnit(partial.ocean, current.ocean),
    rainWind: clampUnit(partial.rainWind, current.rainWind),
    warmth: clampUnit(partial.warmth, current.warmth),
    muted: typeof partial.muted === 'boolean' ? partial.muted : current.muted,
  };
}

interface AudioGraphRuntime {
  ctx: AudioContext;
  noiseBank: NoiseBufferBank;
  effectsBus: EffectsSendBus;
  melodyMoodFilter: BiquadFilterNode;
  melodyGain: GainNode;
  melodyRevGate: GainNode;
  melodyDelGate: GainNode;
  oceanGain: GainNode;
  rainWindGain: GainNode;
  rainRevGate: GainNode;
  warmthGain: GainNode;
  cuesGain: GainNode;
  masterGain: GainNode;
  limiter: DynamicsCompressorNode;
  analyser: AnalyserNode | null;
  speakerMuteGate: GainNode;
  streamDest: MediaStreamAudioDestinationNode | null;
  natureEngine: NatureStemsEngine;
  sequencer: LookaheadSequencer;
}

function resolveAudioContextConstructor(): (new () => AudioContext) | null {
  const g = globalThis as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

/**
 * Creates a zero-asset generative WebAudio soundscape implementing `SoundscapeAPI`.
 * Completely headless-safe prior to `unlock()`: never touches `AudioContext` at import or creation time.
 */
export function createSoundscape(options: SoundscapeOptions = {}): SoundscapeInstance {
  let unlocked = false;
  let playing = false;
  let disposed = false;

  let mixer: SoundMixerState = { ...DEFAULT_MIXER_STATE };
  let contextState: SoundscapeContextState = { ...DEFAULT_CONTEXT_STATE };

  const rateLimiter = new CueRateLimiter(options.cueMinIntervalMs ?? 80);
  const getNowMs =
    options.nowMs ??
    (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  let cueVariationCounter = 0;

  let graph: AudioGraphRuntime | null = null;

  const computeEffectiveStemGains = () => {
    if (!playing) {
      return {
        melody: 0,
        ocean: 0,
        rainWind: 0,
        warmth: 0,
      };
    }

    const effectiveRain =
      mixer.rainWind <= 0.001
        ? 0
        : contextState.mood === 'cozy_rain'
          ? Math.min(1.0, mixer.rainWind * 1.35 + 0.14)
          : mixer.rainWind;

    return {
      melody: mixer.melody,
      ocean: mixer.ocean,
      rainWind: effectiveRain,
      warmth: mixer.warmth,
    };
  };

  const syncGraphParameters = (immediate = false) => {
    if (!graph) return;
    const now = graph.ctx.currentTime;
    const tau = immediate ? 0.015 : 0.08;
    const stems = computeEffectiveStemGains();
    const musical = computeMusicalContext(contextState);

    graph.melodyMoodFilter.frequency.setTargetAtTime(musical.melodyCutoffHz, now, 0.22);

    graph.melodyGain.gain.setTargetAtTime(stems.melody, now, tau);
    graph.melodyRevGate.gain.setTargetAtTime(stems.melody, now, tau);
    graph.melodyDelGate.gain.setTargetAtTime(stems.melody, now, tau);

    graph.oceanGain.gain.setTargetAtTime(stems.ocean, now, tau);
    graph.rainWindGain.gain.setTargetAtTime(stems.rainWind, now, tau);
    graph.rainRevGate.gain.setTargetAtTime(stems.rainWind, now, tau);
    graph.warmthGain.gain.setTargetAtTime(stems.warmth, now, tau);

    graph.masterGain.gain.setTargetAtTime(mixer.master, now, 0.06);
    graph.speakerMuteGate.gain.setTargetAtTime(mixer.muted ? 0 : 1, now, 0.04);
  };

  const syncPlaybackLifecycle = () => {
    if (!graph) return;
    syncGraphParameters(false);
    if (playing) {
      graph.sequencer.start();
    } else {
      graph.sequencer.stop();
    }
  };

  const buildAudioGraph = (ctx: AudioContext): AudioGraphRuntime => {
    const noiseBank = createNoiseBufferBank(ctx);
    const effectsBus = createEffectsSendBus(ctx);

    // Master Safety Limiter (-3 dB brickwall threshold, 12:1 ratio)
    const masterGain = ctx.createGain();
    masterGain.gain.value = mixer.master;

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3.0;
    limiter.knee.value = 6.0;
    limiter.ratio.value = 12.0;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.15;

    const analyser = typeof ctx.createAnalyser === 'function' ? ctx.createAnalyser() : null;
    if (analyser) {
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.82;
    }

    const speakerMuteGate = ctx.createGain();
    speakerMuteGate.gain.value = mixer.muted ? 0 : 1;

    const streamDest =
      typeof ctx.createMediaStreamDestination === 'function'
        ? ctx.createMediaStreamDestination()
        : null;

    // Master chain -> Compressor -> BOTH speakerMuteGate (destination) AND MediaStream capture tap
    masterGain.connect(limiter);
    if (analyser) {
      limiter.connect(analyser);
      analyser.connect(speakerMuteGate);
    } else {
      limiter.connect(speakerMuteGate);
    }
    speakerMuteGate.connect(ctx.destination);

    if (streamDest) {
      limiter.connect(streamDest);
    }

    effectsBus.wetOutput.connect(masterGain);

    // 4 Smooth Stem Buses + Discrete Cue Bus
    const melodyMoodFilter = ctx.createBiquadFilter();
    melodyMoodFilter.type = 'lowpass';
    melodyMoodFilter.frequency.value = computeMusicalContext(contextState).melodyCutoffHz;
    melodyMoodFilter.Q.value = 0.55;

    const melodyGain = ctx.createGain();
    melodyGain.gain.value = 0;

    const melodyRevGate = ctx.createGain();
    melodyRevGate.gain.value = 0;
    const melodyDelGate = ctx.createGain();
    melodyDelGate.gain.value = 0;

    melodyMoodFilter.connect(melodyGain);
    melodyGain.connect(masterGain);
    melodyRevGate.connect(effectsBus.reverbSend);
    melodyDelGate.connect(effectsBus.delaySend);

    const melodyEffectsProxy: EffectsSendBus = {
      reverbSend: melodyRevGate,
      delaySend: melodyDelGate,
      wetOutput: effectsBus.wetOutput,
      dispose: () => {},
    };

    const oceanGain = ctx.createGain();
    oceanGain.gain.value = 0;
    oceanGain.connect(masterGain);

    const rainWindGain = ctx.createGain();
    rainWindGain.gain.value = 0;
    rainWindGain.connect(masterGain);

    const rainRevGate = ctx.createGain();
    rainRevGate.gain.value = 0;
    rainRevGate.connect(effectsBus.reverbSend);

    const rainEffectsProxy: EffectsSendBus = {
      reverbSend: rainRevGate,
      delaySend: effectsBus.delaySend,
      wetOutput: effectsBus.wetOutput,
      dispose: () => {},
    };

    const warmthGain = ctx.createGain();
    warmthGain.gain.value = 0;
    warmthGain.connect(masterGain);

    const cuesGain = ctx.createGain();
    cuesGain.gain.value = 0.9;
    cuesGain.connect(masterGain);

    const natureEngine = createNatureStemsEngine(
      ctx,
      {
        oceanInput: oceanGain,
        rainWindInput: rainWindGain,
        warmthInput: warmthGain,
        effects: rainEffectsProxy,
        noiseBank,
      },
      contextState
    );

    const sequencer = createLookaheadSequencer({
      ctx,
      melodyTargets: {
        dryInput: melodyMoodFilter,
        effects: melodyEffectsProxy,
        noiseBank,
      },
      natureEngine,
      getContextState: () => contextState,
      getMixerState: () => mixer,
    });

    return {
      ctx,
      noiseBank,
      effectsBus,
      melodyMoodFilter,
      melodyGain,
      melodyRevGate,
      melodyDelGate,
      oceanGain,
      rainWindGain,
      rainRevGate,
      warmthGain,
      cuesGain,
      masterGain,
      limiter,
      analyser,
      speakerMuteGate,
      streamDest,
      natureEngine,
      sequencer,
    };
  };

  return {
    async unlock(): Promise<void> {
      if (disposed) return;
      unlocked = true;

      const Ctor = resolveAudioContextConstructor();
      if (!Ctor) {
        // Headless environment (e.g. Vitest in Node without WebAudio): remain cleanly stateful
        return;
      }

      if (!graph) {
        const ctx = new Ctor();
        graph = buildAudioGraph(ctx);
      }

      if (graph.ctx.state === 'suspended') {
        await graph.ctx.resume();
      }

      syncGraphParameters(true);
      if (playing) {
        graph.sequencer.start();
      }
    },

    isUnlocked(): boolean {
      return unlocked;
    },

    setPlaying(nextPlaying: boolean): void {
      if (disposed) return;
      playing = Boolean(nextPlaying);
      if (graph && playing && graph.ctx.state === 'suspended') {
        void graph.ctx.resume().then(() => {
          syncPlaybackLifecycle();
        });
        return;
      }
      syncPlaybackLifecycle();
    },

    isPlaying(): boolean {
      return playing;
    },

    setMixer(partial: Partial<SoundMixerState>): void {
      if (disposed) return;
      mixer = clampMixerState(mixer, partial);
      syncGraphParameters(false);
    },

    getMixer(): SoundMixerState {
      return { ...mixer };
    },

    updateWorldContext(nextCtx: SoundscapeContextState): void {
      if (disposed) return;
      contextState = { ...nextCtx };
      if (graph) {
        graph.natureEngine.updateContext(contextState);
        syncGraphParameters(false);
      }
    },

    triggerToyboxCue(cue: ToyboxCueKind): void {
      if (disposed) return;
      if (!rateLimiter.tryAcquire(getNowMs())) {
        return;
      }
      const step = cueVariationCounter++;
      if (!graph) return;

      synthesizeToyboxCue(
        graph.ctx,
        {
          dryOutput: graph.cuesGain,
          effects: graph.effectsBus,
          noiseBank: graph.noiseBank,
        },
        cue,
        contextState.biome,
        step
      );
    },

    triggerMilestoneCue(kind: MilestoneCueKind): void {
      if (disposed || !graph) return;
      synthesizeMilestoneCue(
        graph.ctx,
        {
          dryOutput: graph.cuesGain,
          effects: graph.effectsBus,
          noiseBank: graph.noiseBank,
        },
        kind,
        contextState.biome
      );
    },

    getAudioCaptureStream(): MediaStream | null {
      return graph?.streamDest?.stream ?? null;
    },

    getAnalyserNode(): AnalyserNode | null {
      return graph?.analyser ?? null;
    },

    getContextState(): SoundscapeContextState {
      return { ...contextState };
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      playing = false;
      unlocked = false;

      if (graph) {
        const g = graph;
        graph = null;

        g.sequencer.dispose();
        g.natureEngine.dispose();
        g.effectsBus.dispose();

        const masterNodes: (AudioNode | null)[] = [
          g.melodyMoodFilter,
          g.melodyGain,
          g.melodyRevGate,
          g.melodyDelGate,
          g.oceanGain,
          g.rainWindGain,
          g.rainRevGate,
          g.warmthGain,
          g.cuesGain,
          g.masterGain,
          g.limiter,
          g.analyser,
          g.speakerMuteGate,
          g.streamDest,
        ];
        for (const node of masterNodes) {
          if (!node) continue;
          try {
            node.disconnect();
          } catch {
            // Ignore already-disconnected node
          }
        }

        if (typeof g.ctx.close === 'function' && g.ctx.state !== 'closed') {
          void g.ctx.close().catch(() => {});
        }
      }
    },
  };
}
