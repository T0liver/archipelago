# Wave 1 · Agent 2 Spec — Generative WebAudio Soundscape & 4-Stem Mixer (`@archipelago/soundscape`)

## Worktree & Ownership
- **Worktree Path:** `C:\Users\taschner\Codebases\archipelago-worktrees\wt-audio`
- **Branch:** `feat/soundscape`
- **Owned Directory:** `packages/soundscape/`
- **Strict Isolation Rule:** Create and modify files **only** inside `packages/soundscape/`. Do **not** touch root files, `packages/schema/`, or any other package.
- **Windows Shell Rule:** PowerShell 5.1 rejects `&&`. Always chain commands with `$ErrorActionPreference = "Stop"; cmd1; cmd2`.

Read first:
- `docs/ARCHITECTURE.md`
- `docs/CONTRACTS.md`

---

## Mission
Build `@archipelago/soundscape`: a **100% procedural, zero-external-asset WebAudio lo-fi & nature synthesizer** implementing `SoundscapeAPI` (`docs/CONTRACTS.md §4`) with a drift-free lookahead musical scheduler, **4 biome-matched pentatonic instrument voices**, **4 independent cozy mixer stems** (`melody`, `ocean`, `rainWind`, `warmth`), **tactile 3D toybox foley cues**, **Pomodoro & lantern-boat milestone chimes**, and a clean `MediaStreamAudioDestinationNode` capture tap for video recording.

Include a standalone `dev.html` audition studio (`npm --workspace @archipelago/soundscape run dev`) with live stem sliders, biome/mood buttons, toybox soundboard, and a `<canvas>` waveform/spectrum visualizer.

---

## Package Structure (`packages/soundscape/`)
```text
packages/soundscape/
├── package.json              # deps: @archipelago/schema; devDeps: vite, typescript, vitest
├── tsconfig.json
├── dev.html                  # Standalone synth mixer & spectrum visualizer testbed
├── vite.config.ts
├── src/
│   ├── index.ts              # Exports createSoundscape(): SoundscapeAPI
│   ├── Soundscape.ts         # Main controller, master limiter bus, 4 stem GainNodes, MediaStream tap
│   ├── dsp/
│   │   ├── noiseBuffers.ts   # Deterministic pink & brown noise AudioBuffer generators
│   │   ├── reverbAndDelay.ts # Lush stereo algorithmic impulse ConvolverNode + warm tape delay
│   │   └── harmony.ts        # Pentatonic/add9 chord tables & density curves per BiomeId & MoodId
│   ├── scheduler/
│   │   └── LookaheadSequencer.ts # Drift-free WebAudio currentTime + 100ms lookahead phrase engine
│   ├── voices/
│   │   ├── BiomeInstruments.ts   # Pine (FM Rhodes), Sakura (Koto/Kalimba), Tropical (Marimba), Fjord (Felt Piano/Celesta)
│   │   ├── NatureStems.ts        # Stereo tidal ocean surf, breeze/rain curtain + droplets, vinyl/campfire crackle
│   │   └── ToyboxAndChimes.ts    # All 8 ToyboxCueKind sounds + 5 Pomodoro/Boat milestone chimes
│   └── devHarness.ts         # Audition console + AnalyserNode visualizer for dev.html
└── test/
    └── soundscape.test.ts    # Tests harmonic scales, mixer clamping, rate-limiting & headless safety
```

---

## Core Musical & DSP Requirements

### 1. Master Signal Chain & Headless Safety (`Soundscape.ts`)
- Never instantiate `AudioContext` at module import time; construct lazily inside `unlock()` so Node/Vitest environments without WebAudio never crash, while keeping `getMixer()`, `setMixer()`, `setPlaying()`, and `updateWorldContext()` 100% stateful before unlock.
- Signal routing:
  - 4 dedicated stem `GainNode`s (`melodyGain`, `oceanGain`, `rainWindGain`, `warmthGain`) smoothed via `setTargetAtTime(..., ctx.currentTime, 0.08)` so slider drags never zipper-click!
  - `Melody & Chimes -> Warm Tape Delay / Lush Shimmer Convolver -> Master GainNode -> DynamicsCompressorNode (threshold -3 dB, ratio 12:1 brickwall safety)`
  - Split compressor output to both `audioCtx.destination` (gated by `muted`) and `MediaStreamAudioDestinationNode` (`getAudioCaptureStream()`).

### 2. Four Biome-Matched Pentatonic Instruments (`BiomeInstruments.ts` + `harmony.ts`)
- **`pine` (Warm FM Rhodes + Acoustic Pluck — F Major Pentatonic / Maj9):** Warm 2-operator sine/triangle electric piano with gentle bell tine transient and subtle chorus detune.
- **`sakura` (Koto / Kalimba — D Hirajoshi / Yo Pentatonic):** Plucked string harmonic burst + resonant woody body sine envelope with delicate octave grace notes.
- **`tropical` (Woody Marimba / Steel Pan — C Lydian Pentatonic):** Warm fundamental + 4th-harmonic mallet strike with airy tropical island chord voicings.
- **`fjord` (Intimate Felt Piano / Celesta — G Dorian / Sus4 Ambient):** Soft low-passed hammer transient + shimmering crystalline celesta upper-octave overtones.
- **Organic World Reactivity:**
  - More `floraCount` gently increases melodic phrase probability and breeze shimmer.
  - More `landmarkCount` unlocks warm 7th/9th root chord pads underneath single-note plucks.
  - `mood === 'cozy_rain'` subtly warms the melody low-pass filter (lo-fi study aesthetic) and adds soft raindrop resonances even at moderate `rainWind` settings.

### 3. Realistic Procedural Nature & Warmth Stems (`NatureStems.ts`)
- **`ocean` stem:** Dual L/R phase-offset brown/pink noise streams swept through band-pass/low-pass filters by slow tidal LFOs (`~0.11 Hz` and `~0.15 Hz`) so waves roll gently onto shore and recede in wide stereo.
- **`rainWind` stem:** Soft rustling canopy breeze + velvety pink-noise rain wash + stochastic high-Q water droplet pings when `mood === 'cozy_rain'` or slider `> 0.5`.
- **`warmth` stem:** Cozy micro-impulse vinyl dust / hearth campfire crackle (`~6–14` tiny filtered impulses/sec, warm mid-low body—never harsh white-noise static!).

### 4. Tactile Toybox & Milestone Foley (`ToyboxAndChimes.ts`)
Implement distinct, delightful zero-sample synthesis for every `ToyboxCueKind` (rate-limited to max ~12 cues/sec so rapid clicking stays musical):
- `water_plop`: upward pitch-swept sine droplet (`280 Hz -> 680 Hz` over `65ms`)
- `cottage_hearth`: warm major-add9 triad puff
- `shrine_bell`: long shimmering inharmonic bronze bell (`1.0, 2.76, 5.4` partials)
- `lighthouse_flare`: airy celesta fifth swell
- `windmill_gust`: soft filtered noise whoosh + wooden marimba tap
- `campfire_spark`: cluster of 4 warm crackle pops + fifth harmonic sparkle
- `foliage_rustle`: gentle leaf-brush band-pass sweep + kalimba pluck
- `prop_sprout`: bouncy ascending 2-note pentatonic pop
- Milestones (`focus_start`, `focus_complete`, `break_complete`, `task_complete`, `boat_arrival`): uplifting, non-startling harmonic bell cadences.

---

## Verification Gate
1. `npm --workspace @archipelago/soundscape run typecheck` passes with 0 errors.
2. `npm --workspace @archipelago/soundscape test` passes unit tests (scales, mixer state clamping, headless pre-unlock calls, cue rate limiter).
3. `npm --workspace @archipelago/soundscape run build` builds cleanly.
4. Commit all work cleanly on `feat/soundscape`.
