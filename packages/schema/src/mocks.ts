import { sproutNextProp } from './blueprint.ts';
import { hashSeedPhrase } from './prng.ts';
import { createInitialHomeIsland, getShowcasePresets } from './presets.ts';
import type {
  ActiveIslandMode,
  ArchipelagoWorldState,
  BiomeId,
  CameraPreset,
  DioramaEngineAPI,
  DioramaEngineCallbacks,
  FocusRelayAPI,
  FocusRelayCallbacks,
  FocusRelaySnapshot,
  FocusTask,
  MilestoneCueKind,
  MoodId,
  ShowcasePresetId,
  SoundMixerState,
  SoundscapeAPI,
  SoundscapeContextState,
  ToyboxCueKind,
} from './types.ts';

/**
 * Diagnostic 2D canvas mock of DioramaEngineAPI so web-app can run, click, and export in Wave 1 isolation.
 */
export function createMockDioramaEngine(): DioramaEngineAPI {
  let canvas: HTMLCanvasElement | null = null;
  let callbacks: DioramaEngineCallbacks | undefined;
  let world: ArchipelagoWorldState | null = getShowcasePresets()[0].world;
  let mood: MoodId = world.mood;
  let cameraPreset: CameraPreset = 'isometric_home';
  let compact = false;
  let rafId = 0;

  const moodBg: Record<MoodId, string> = {
    golden_hour: '#18384a',
    starry_night: '#081226',
    cozy_rain: '#162836',
    aurora: '#091f2c',
  };

  const renderFrame = () => {
    if (canvas && typeof canvas.getContext === 'function') {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const w = canvas.width || 800;
        const h = canvas.height || 600;
        ctx.fillStyle = moodBg[mood];
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = 'rgba(125, 211, 252, 0.25)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, compact ? 95 : 130, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#34d399';
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, compact ? 70 : 92, 0, Math.PI * 2);
        ctx.fill();

        if (world) {
          ctx.fillStyle = '#f8fafc';
          ctx.font = '600 16px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(
            `${world.homeIsland.seed.name} (${world.homeIsland.props.length} props)`,
            w / 2,
            h / 2
          );
        }
      }
    }
    if (typeof globalThis.requestAnimationFrame === 'function') {
      rafId = globalThis.requestAnimationFrame(renderFrame);
    }
  };

  const handleClick = (ev: MouseEvent) => {
    if (!world || !canvas) return;
    const firstProp = world.homeIsland.props[world.homeIsland.props.length - 1];
    if (firstProp) {
      callbacks?.onPropClick?.(world.homeIsland.id, firstProp, 'cottage_hearth');
    } else {
      callbacks?.onWaterClick?.(ev.offsetX, ev.offsetY);
    }
  };

  return {
    mount(targetCanvas, cb) {
      canvas = targetCanvas;
      callbacks = cb;
      canvas.addEventListener('click', handleClick);
      renderFrame();
    },
    resize(width, height, dpr = 1) {
      if (!canvas) return;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
    },
    setWorldState(nextWorld) {
      world = nextWorld;
      mood = nextWorld.mood;
    },
    getWorldState() {
      return world;
    },
    setMood(nextMood) {
      mood = nextMood;
    },
    getMood() {
      return mood;
    },
    setCameraPreset(preset) {
      cameraPreset = preset;
    },
    getCameraPreset() {
      return cameraPreset;
    },
    setCompactMode(isCompact) {
      compact = isCompact;
    },
    focusIsland() {
      // no-op in mock
    },
    triggerPropInteraction(islandId, propId) {
      const prop = world?.homeIsland.props.find((p) => p.id === propId);
      if (prop) {
        callbacks?.onPropClick?.(islandId, prop, 'shrine_bell');
      }
    },
    getCanvas() {
      return canvas;
    },
    getStats() {
      const propCount =
        (world?.homeIsland.props.length ?? 0) +
        (world?.neighbors.reduce((acc, n) => acc + n.island.props.length, 0) ?? 0);
      return { fps: 60, drawCalls: 12, geometries: 9, textures: 2, propCount };
    },
    dispose() {
      if (rafId && typeof globalThis.cancelAnimationFrame === 'function') {
        globalThis.cancelAnimationFrame(rafId);
      }
      if (canvas) {
        canvas.removeEventListener('click', handleClick);
      }
      canvas = null;
    },
  };
}

/**
 * Headless-safe mock of SoundscapeAPI with optional MediaStream destination tap when WebAudio exists.
 */
export function createMockSoundscape(): SoundscapeAPI {
  let unlocked = false;
  let playing = false;
  let mixer: SoundMixerState = {
    master: 0.75,
    melody: 0.65,
    ocean: 0.55,
    rainWind: 0.35,
    warmth: 0.4,
    muted: false,
  };
  let audioCtx: AudioContext | null = null;
  let streamDest: MediaStreamAudioDestinationNode | null = null;

  return {
    async unlock() {
      unlocked = true;
      const Ctor = (globalThis as unknown as { AudioContext?: typeof AudioContext }).AudioContext;
      if (Ctor && !audioCtx) {
        audioCtx = new Ctor();
        streamDest = audioCtx.createMediaStreamDestination();
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume();
        }
      }
    },
    isUnlocked() {
      return unlocked;
    },
    setPlaying(nextPlaying) {
      playing = nextPlaying;
    },
    isPlaying() {
      return playing;
    },
    setMixer(partial) {
      const clamp = (v: number) => Math.max(0, Math.min(1, v));
      mixer = {
        master: partial.master !== undefined ? clamp(partial.master) : mixer.master,
        melody: partial.melody !== undefined ? clamp(partial.melody) : mixer.melody,
        ocean: partial.ocean !== undefined ? clamp(partial.ocean) : mixer.ocean,
        rainWind: partial.rainWind !== undefined ? clamp(partial.rainWind) : mixer.rainWind,
        warmth: partial.warmth !== undefined ? clamp(partial.warmth) : mixer.warmth,
        muted: partial.muted !== undefined ? partial.muted : mixer.muted,
      };
    },
    getMixer() {
      return { ...mixer };
    },
    updateWorldContext(_ctx: SoundscapeContextState) {
      // stateful no-op in mock
    },
    triggerToyboxCue(_cue: ToyboxCueKind) {
      // stateful no-op in mock
    },
    triggerMilestoneCue(_kind: MilestoneCueKind) {
      // stateful no-op in mock
    },
    getAudioCaptureStream() {
      return streamDest?.stream ?? null;
    },
    dispose() {
      playing = false;
      if (audioCtx) {
        void audioCtx.close();
        audioCtx = null;
        streamDest = null;
      }
    },
  };
}

/**
 * Functional in-memory mock of FocusRelayAPI so web-app can exercise timers, tasks, presets & timelapse in Wave 1.
 */
export function createMockFocusRelay(): FocusRelayAPI {
  const presets = getShowcasePresets();
  const subscribers = new Set<FocusRelayCallbacks>();

  let homeIsland = createInitialHomeIsland('pine', 20261130);
  let mode: ActiveIslandMode = 'home';
  let activePresetId: ShowcasePresetId | null = null;
  let world: ArchipelagoWorldState = {
    ...presets[0].world,
    homeIsland,
  };

  let focusDurationMinutes = 25;
  let breakDurationMinutes = 5;
  let timerRunning = false;
  let phase: 'idle' | 'focus' | 'break' = 'idle';
  let remainingSeconds = focusDurationMinutes * 60;
  let streakCount = 1;
  let desktopPulseEnabled = false;
  let activeTaskId: string | null = 'task-1';
  let simulatedNeighborCount = 2;
  let roomCode: string | null = null;
  let sharedTimerEnabled = false;

  let tasks: FocusTask[] = [
    {
      id: 'task-1',
      title: 'Start a cozy focus block on Whispering Cove',
      completed: false,
      createdAtIso: '2026-11-30T09:00:00.000Z',
    },
    {
      id: 'task-2',
      title: 'Send a celebratory lantern boat across the bridge',
      completed: false,
      createdAtIso: '2026-11-30T09:05:00.000Z',
    },
  ];

  const buildSnapshot = (): FocusRelaySnapshot => ({
    mode,
    activePresetId,
    timer: {
      phase,
      isRunning: timerRunning,
      remainingSeconds,
      totalPhaseSeconds: (phase === 'break' ? breakDurationMinutes : focusDurationMinutes) * 60,
      focusDurationMinutes,
      breakDurationMinutes,
      streakCount,
      activeTaskId,
      desktopPulseEnabled,
    },
    tasks: [...tasks],
    room: {
      connectionState: roomCode ? 'connected' : 'offline',
      roomCode,
      relayUrl: 'ws://127.0.0.1:4318/ws',
      peerCount: roomCode ? 1 : 0,
      sharedTimerEnabled,
      simulatedNeighborCount,
      lastError: null,
    },
    world,
  });

  const emitSnapshot = () => {
    const snap = buildSnapshot();
    for (const sub of subscribers) {
      sub.onSnapshot?.(snap);
    }
  };

  return {
    subscribe(cb) {
      subscribers.add(cb);
      cb.onSnapshot?.(buildSnapshot());
      return () => {
        subscribers.delete(cb);
      };
    },
    getSnapshot() {
      return buildSnapshot();
    },
    startTimer() {
      if (phase === 'idle') phase = 'focus';
      timerRunning = true;
      for (const sub of subscribers) sub.onMilestone?.('focus_start', 'Focus session started');
      emitSnapshot();
    },
    pauseTimer() {
      timerRunning = false;
      emitSnapshot();
    },
    toggleTimer() {
      if (timerRunning) this.pauseTimer();
      else this.startTimer();
      return timerRunning;
    },
    resetTimer() {
      timerRunning = false;
      phase = 'idle';
      remainingSeconds = focusDurationMinutes * 60;
      emitSnapshot();
    },
    skipPhase() {
      phase = phase === 'focus' ? 'break' : 'focus';
      remainingSeconds = (phase === 'break' ? breakDurationMinutes : focusDurationMinutes) * 60;
      emitSnapshot();
    },
    setDurations(focusMins, breakMins) {
      focusDurationMinutes = Math.max(1, focusMins);
      breakDurationMinutes = Math.max(1, breakMins);
      if (!timerRunning) {
        remainingSeconds = focusDurationMinutes * 60;
      }
      emitSnapshot();
    },
    addTask(title) {
      const task: FocusTask = {
        id: `task-${Date.now()}-${tasks.length}`,
        title: title.trim(),
        completed: false,
        createdAtIso: new Date().toISOString(),
      };
      tasks = [task, ...tasks];
      emitSnapshot();
      return task;
    },
    toggleTaskComplete(taskId) {
      tasks = tasks.map((t) => {
        if (t.id !== taskId) return t;
        const nextCompleted = !t.completed;
        if (nextCompleted) {
          const res = sproutNextProp(world.homeIsland, 'landmark', {
            source: 'task_complete',
            label: `Task: ${t.title}`,
            sproutedAtIso: new Date().toISOString(),
          });
          world = { ...world, homeIsland: res.island };
          if (mode === 'home') homeIsland = res.island;
          if (res.added) {
            for (const sub of subscribers) sub.onPropSprouted?.(world.homeIsland.id, res.added);
          }
          for (const sub of subscribers) {
            sub.onMilestone?.('task_complete', `Completed "${t.title}"`);
          }
          return {
            ...t,
            completed: true,
            completedAtIso: new Date().toISOString(),
            sproutedPropId: res.added?.id,
          };
        }
        return { ...t, completed: false, completedAtIso: undefined };
      });
      emitSnapshot();
    },
    deleteTask(taskId) {
      tasks = tasks.filter((t) => t.id !== taskId);
      if (activeTaskId === taskId) activeTaskId = tasks[0]?.id ?? null;
      emitSnapshot();
    },
    setActiveTask(taskId) {
      activeTaskId = taskId;
      emitSnapshot();
    },
    recordDesktopActivityPulse(_isActive) {
      // mock no-op
    },
    setDesktopPulseEnabled(enabled) {
      desktopPulseEnabled = enabled;
      emitSnapshot();
    },
    triggerTimelapseBloom(count = 8) {
      let current = world.homeIsland;
      for (let i = 0; i < count; i++) {
        const res = sproutNextProp(current, i % 3 === 0 ? 'landmark' : 'micro', {
          source: 'timelapse',
          label: `Time-Lapse Bloom #${i + 1}`,
          sproutedAtIso: new Date().toISOString(),
        });
        current = res.island;
        if (res.added) {
          for (const sub of subscribers) sub.onPropSprouted?.(current.id, res.added);
        }
      }
      world = { ...world, homeIsland: current };
      if (mode === 'home') homeIsland = current;
      emitSnapshot();
    },
    setMood(nextMood) {
      world = { ...world, mood: nextMood };
      emitSnapshot();
    },
    setHomeBiome(biome) {
      homeIsland = {
        ...homeIsland,
        seed: { ...homeIsland.seed, biome },
      };
      if (mode === 'home') {
        world = { ...world, homeIsland };
      }
      emitSnapshot();
    },
    switchToHomeIsland() {
      mode = 'home';
      activePresetId = null;
      world = { ...world, homeIsland };
      emitSnapshot();
    },
    loadShowcasePreset(presetId) {
      const found = presets.find((p) => p.id === presetId) ?? presets[0];
      mode = 'showcase';
      activePresetId = found.id;
      world = found.world;
      emitSnapshot();
    },
    rollSandboxIsland(seedPhraseOrNumber = 'Cozy Horizon', biome: BiomeId = 'sakura') {
      const seedNum =
        typeof seedPhraseOrNumber === 'number'
          ? seedPhraseOrNumber >>> 0
          : hashSeedPhrase(seedPhraseOrNumber);
      mode = 'sandbox';
      activePresetId = null;
      world = {
        ...world,
        homeIsland: createInitialHomeIsland(biome, seedNum),
      };
      emitSnapshot();
    },
    setSimulatedNeighborCount(count) {
      simulatedNeighborCount = Math.max(0, Math.min(4, Math.round(count)));
      emitSnapshot();
    },
    async joinRoom(code) {
      roomCode = code.trim().toUpperCase();
      emitSnapshot();
    },
    async createRoom() {
      roomCode = 'COVE-2026';
      emitSnapshot();
      return roomCode;
    },
    leaveRoom() {
      roomCode = null;
      emitSnapshot();
    },
    setSharedTimerEnabled(enabled) {
      sharedTimerEnabled = enabled;
      emitSnapshot();
    },
    sendCelebrationBoat(caption = 'Cheers across the water!') {
      const firstNeighbor = world.neighbors[0];
      if (!firstNeighbor) return;
      world = {
        ...world,
        boats: [
          ...world.boats,
          {
            id: `boat-${Date.now()}`,
            fromPeerId: 'home',
            toPeerId: firstNeighbor.peerId,
            dockIndex: firstNeighbor.dockIndex,
            departedAtMs: Date.now(),
            durationMs: 14000,
            kind: 'celebration_lantern',
            caption,
          },
        ],
      };
      for (const sub of subscribers) sub.onMilestone?.('boat_arrival', caption);
      emitSnapshot();
    },
    dispose() {
      subscribers.clear();
    },
  };
}
