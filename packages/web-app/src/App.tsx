import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Flame,
  Ship,
  Sparkles,
} from 'lucide-react';
import {
  getShowcasePresets,
  type ArchipelagoWorldState,
  type BiomeId,
  type CameraPreset,
  type FocusPhase,
  type FocusRelaySnapshot,
  type MilestoneCueKind,
  type MoodId,
  type PropHoverSummary,
  type ShowcasePresetId,
  type SoundMixerState,
} from '@archipelago/schema';
import {
  instantiateDioramaEngine,
  instantiateFocusRelay,
  instantiateSoundscape,
} from './services/engineFactory';
import {
  isDesktopApp,
  pollDesktopActivityPulse,
  setDesktopCompactCornerMode,
  type CornerSnapPosition,
} from './services/desktopBridge';
import {
  computeSoundscapeContext,
  MOOD_ORDER,
} from './services/exporter';
import { StageCanvas } from './components/StageCanvas';
import { TopStudioBar } from './components/TopStudioBar';
import { FocusDock } from './components/FocusDock';
import { TaskDrawer } from './components/TaskDrawer';
import { SoundMixerPopover } from './components/SoundMixerPopover';
import { ArchipelagoDrawer } from './components/ArchipelagoDrawer';
import { CompactCornerHud } from './components/CompactCornerHud';
import { ProvenanceTooltip } from './components/ProvenanceTooltip';
import { ExportModal } from './components/ExportModal';

interface CozyToast {
  id: number;
  kind: MilestoneCueKind | 'info';
  message: string;
}

const COMPACT_WIDTH_BREAKPOINT = 440;

export function App() {
  const enginesRef = useRef<{
    diorama: ReturnType<typeof instantiateDioramaEngine>;
    soundscape: ReturnType<typeof instantiateSoundscape>;
    relay: ReturnType<typeof instantiateFocusRelay>;
  } | null>(null);

  if (!enginesRef.current) {
    enginesRef.current = {
      diorama: instantiateDioramaEngine(),
      soundscape: instantiateSoundscape(),
      relay: instantiateFocusRelay(),
    };
  }

  const { diorama: dioramaEngine, soundscape, relay: focusRelay } =
    enginesRef.current;

  const presets = useMemo(() => getShowcasePresets(), []);
  const desktopDetected = useMemo(() => isDesktopApp(), []);

  const [snapshot, setSnapshot] = useState<FocusRelaySnapshot>(() =>
    focusRelay.getSnapshot()
  );
  const [mixer, setMixer] = useState<SoundMixerState>(() =>
    soundscape.getMixer()
  );
  const [soundPlaying, setSoundPlaying] = useState<boolean>(() =>
    soundscape.isPlaying()
  );
  const [cameraPreset, setCameraPreset] =
    useState<CameraPreset>('isometric_home');
  const [focusedTarget, setFocusedTarget] = useState<'home' | string>('home');
  const [hoverSummary, setHoverSummary] = useState<PropHoverSummary | null>(
    null
  );

  // Studio Drawers & Modals
  const [tasksOpen, setTasksOpen] = useState(false);
  const [mixerOpen, setMixerOpen] = useState(false);
  const [archipelagoOpen, setArchipelagoOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  // Sandbox Seed Input
  const [sandboxSeedPhrase, setSandboxSeedPhrase] = useState('Cozy Horizon');

  // Compact Corner Companion State
  const initialNarrow =
    typeof window !== 'undefined' &&
    window.innerWidth <= COMPACT_WIDTH_BREAKPOINT;
  const [isCompact, setIsCompact] = useState<boolean>(initialNarrow);
  const [cornerSnap, setCornerSnap] =
    useState<CornerSnapPosition>('bottom_right');
  const manualCompactRef = useRef<boolean>(false);
  const wasNarrowRef = useRef<boolean>(initialNarrow);

  // Cozy Toast Celebrations
  const [toasts, setToasts] = useState<CozyToast[]>([]);
  const toastSeqRef = useRef(1);

  // Refs to avoid redundant 60Hz/1Hz engine pushes
  const lastWorldRef = useRef<ArchipelagoWorldState | null>(null);
  const lastPhaseRef = useRef<FocusPhase | null>(null);
  const mountedRef = useRef(true);
  const lastUserInputMsRef = useRef<number>(Date.now());

  const pushToast = useCallback(
    (kind: MilestoneCueKind | 'info', message: string) => {
      const id = toastSeqRef.current++;
      setToasts((prev) => [...prev.slice(-2), { id, kind, message }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3800);
    },
    []
  );

  const ensureAudioReady = useCallback(() => {
    if (!soundscape.isUnlocked()) {
      void soundscape.unlock().then(() => {
        soundscape.setPlaying(true);
        setSoundPlaying(true);
      });
    }
  }, [soundscape]);

  // Subscribe FocusRelay -> DioramaEngine + Soundscape + React Snapshot
  useEffect(() => {
    mountedRef.current = true;

    const initial = focusRelay.getSnapshot();
    dioramaEngine.setWorldState(initial.world);
    dioramaEngine.setMood(initial.world.mood);
    soundscape.updateWorldContext(
      computeSoundscapeContext(initial.world, initial.timer.phase)
    );
    lastWorldRef.current = initial.world;
    lastPhaseRef.current = initial.timer.phase;

    if (initialNarrow) {
      dioramaEngine.setCompactMode(true);
      dioramaEngine.setCameraPreset('compact_corner');
    }

    const unsubscribe = focusRelay.subscribe({
      onSnapshot: (nextSnap) => {
        setSnapshot(nextSnap);

        const worldChanged = lastWorldRef.current !== nextSnap.world;
        const phaseChanged = lastPhaseRef.current !== nextSnap.timer.phase;

        if (worldChanged) {
          dioramaEngine.setWorldState(nextSnap.world);
          dioramaEngine.setMood(nextSnap.world.mood);
          lastWorldRef.current = nextSnap.world;
        }

        if (worldChanged || phaseChanged) {
          soundscape.updateWorldContext(
            computeSoundscapeContext(nextSnap.world, nextSnap.timer.phase)
          );
          lastPhaseRef.current = nextSnap.timer.phase;
        }
      },
      onPropSprouted: () => {
        soundscape.triggerToyboxCue('prop_sprout');
      },
      onMilestone: (kind, message) => {
        soundscape.triggerMilestoneCue(kind);
        pushToast(kind, message);
      },
    });

    return () => {
      mountedRef.current = false;
      unsubscribe();
      // Deferred teardown keeps React 19 StrictMode double-effects safe while disposing on genuine unmount
      window.setTimeout(() => {
        if (!mountedRef.current) {
          dioramaEngine.dispose();
          soundscape.dispose();
          focusRelay.dispose();
        }
      }, 0);
    };
  }, [dioramaEngine, focusRelay, initialNarrow, pushToast, soundscape]);

  // Responsive <= 440px Auto-Compact Watcher
  useEffect(() => {
    const handleResize = () => {
      const nowNarrow = window.innerWidth <= COMPACT_WIDTH_BREAKPOINT;
      if (nowNarrow && !wasNarrowRef.current) {
        wasNarrowRef.current = true;
        setIsCompact(true);
        dioramaEngine.setCompactMode(true);
        dioramaEngine.setCameraPreset('compact_corner');
      } else if (!nowNarrow && wasNarrowRef.current) {
        wasNarrowRef.current = false;
        if (!manualCompactRef.current) {
          setIsCompact(false);
          dioramaEngine.setCompactMode(false);
          dioramaEngine.setCameraPreset('isometric_home');
          setCameraPreset('isometric_home');
        }
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [dioramaEngine]);

  // Enter / Exit Corner Companion Mode
  const enterCornerMode = useCallback(() => {
    manualCompactRef.current = true;
    setIsCompact(true);
    setTasksOpen(false);
    setMixerOpen(false);
    setArchipelagoOpen(false);
    setExportOpen(false);
    setHoverSummary(null);
    dioramaEngine.setCompactMode(true);
    dioramaEngine.setCameraPreset('compact_corner');
    void setDesktopCompactCornerMode(true, cornerSnap);
  }, [cornerSnap, dioramaEngine]);

  const exitCornerMode = useCallback(() => {
    manualCompactRef.current = false;
    setIsCompact(false);
    dioramaEngine.setCompactMode(false);
    dioramaEngine.setCameraPreset('isometric_home');
    setCameraPreset('isometric_home');
    void setDesktopCompactCornerMode(false, cornerSnap);
  }, [cornerSnap, dioramaEngine]);

  // Keyboard Shortcuts (`C` for Corner Mode, `Escape` to close popovers/modals)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      lastUserInputMsRef.current = Date.now();
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        setExportOpen(false);
        setTasksOpen(false);
        setMixerOpen(false);
        setArchipelagoOpen(false);
        return;
      }

      if (isEditable || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        if (isCompact) exitCornerMode();
        else enterCornerMode();
      }
    };

    const onPointerActivity = () => {
      lastUserInputMsRef.current = Date.now();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerActivity, { passive: true });
    window.addEventListener('pointermove', onPointerActivity, { passive: true });

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerActivity);
      window.removeEventListener('pointermove', onPointerActivity);
    };
  }, [enterCornerMode, exitCornerMode, isCompact]);

  // 5-Second Privacy-Safe Activity Pulse Loop (Tauri Win32 or Browser Fallback)
  useEffect(() => {
    if (!snapshot.timer.desktopPulseEnabled) return;

    const interval = window.setInterval(() => {
      void (async () => {
        const desktopPulse = await pollDesktopActivityPulse();
        if (desktopPulse) {
          focusRelay.recordDesktopActivityPulse(desktopPulse.isActive);
        } else {
          const recentlyActive =
            Date.now() - lastUserInputMsRef.current < 15_000;
          focusRelay.recordDesktopActivityPulse(recentlyActive);
        }
      })();
    }, 5000);

    return () => window.clearInterval(interval);
  }, [focusRelay, snapshot.timer.desktopPulseEnabled]);

  // Action Handlers
  const handleSelectBiome = useCallback(
    (biome: BiomeId) => {
      ensureAudioReady();
      if (snapshot.mode === 'home') {
        focusRelay.setHomeBiome(biome);
      } else if (snapshot.mode === 'sandbox') {
        focusRelay.rollSandboxIsland(sandboxSeedPhrase || 'Cozy Horizon', biome);
      } else {
        // Preview biome immediately while preserving persisted Home Island
        focusRelay.rollSandboxIsland(snapshot.world.homeIsland.seed.seed, biome);
      }
    },
    [
      ensureAudioReady,
      focusRelay,
      sandboxSeedPhrase,
      snapshot.mode,
      snapshot.world.homeIsland.seed.seed,
    ]
  );

  const handleSelectMood = useCallback(
    (mood: MoodId) => {
      ensureAudioReady();
      focusRelay.setMood(mood);
    },
    [ensureAudioReady, focusRelay]
  );

  const handleCycleMood = useCallback(() => {
    ensureAudioReady();
    const idx = MOOD_ORDER.indexOf(snapshot.world.mood);
    const nextMood = MOOD_ORDER[(idx + 1) % MOOD_ORDER.length];
    focusRelay.setMood(nextMood);
  }, [ensureAudioReady, focusRelay, snapshot.world.mood]);

  const handleSelectCameraPreset = useCallback(
    (preset: CameraPreset) => {
      dioramaEngine.setCameraPreset(preset);
      setCameraPreset(preset);
      if (preset === 'isometric_home') {
        dioramaEngine.focusIsland('home');
        setFocusedTarget('home');
      }
    },
    [dioramaEngine]
  );

  const handleFocusIsland = useCallback(
    (peerIdOrHome: 'home' | string) => {
      dioramaEngine.focusIsland(peerIdOrHome);
      setFocusedTarget(peerIdOrHome);
    },
    [dioramaEngine]
  );

  const handleUpdateMixer = useCallback(
    (partial: Partial<SoundMixerState>) => {
      ensureAudioReady();
      soundscape.setMixer(partial);
      setMixer(soundscape.getMixer());
    },
    [ensureAudioReady, soundscape]
  );

  const handleToggleSoundPlaying = useCallback(() => {
    ensureAudioReady();
    const next = !soundscape.isPlaying();
    soundscape.setPlaying(next);
    setSoundPlaying(next);
  }, [ensureAudioReady, soundscape]);

  const handleHighlightLandmark = useCallback(
    (propId: string) => {
      ensureAudioReady();
      if (snapshot.mode !== 'home') {
        focusRelay.switchToHomeIsland();
      }
      dioramaEngine.focusIsland('home');
      setFocusedTarget('home');
      const latestHome = focusRelay.getSnapshot().world.homeIsland;
      dioramaEngine.triggerPropInteraction(latestHome.id, propId);
    },
    [dioramaEngine, ensureAudioReady, focusRelay, snapshot.mode]
  );

  const handleSelectCornerSnap = useCallback(
    (nextCorner: CornerSnapPosition) => {
      setCornerSnap(nextCorner);
      void setDesktopCompactCornerMode(true, nextCorner);
    },
    []
  );

  const openTaskCount = useMemo(
    () => snapshot.tasks.filter((t) => !t.completed).length,
    [snapshot.tasks]
  );

  const activeTask = useMemo(
    () =>
      snapshot.tasks.find((t) => t.id === snapshot.timer.activeTaskId) ?? null,
    [snapshot.tasks, snapshot.timer.activeTaskId]
  );

  return (
    <main
      onPointerDownCapture={ensureAudioReady}
      className="relative h-screen w-screen overflow-hidden bg-[#07131c] text-stone-100"
    >
      {/* Full-Bleed Imperative 3D Diorama Stage */}
      <StageCanvas
        dioramaEngine={dioramaEngine}
        soundscape={soundscape}
        onPropHover={setHoverSummary}
        onAudioUnlocked={() => setSoundPlaying(soundscape.isPlaying())}
      />

      {/* Floating 3D Prop Provenance Pill */}
      {!exportOpen && <ProvenanceTooltip hover={hoverSummary} />}

      {/* Cozy Non-Blocking Toast Celebrations */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed bottom-28 right-4 z-40 flex flex-col items-end gap-2 sm:right-6"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className="cozy-glass flex items-center gap-2 rounded-2xl px-3.5 py-2 text-xs font-medium text-amber-100 border border-amber-300/35 shadow-xl animate-cozy-pop"
            >
              {toast.kind === 'boat_arrival' ? (
                <Ship className="h-3.5 w-3.5 text-emerald-300" />
              ) : toast.kind === 'focus_start' ? (
                <Flame className="h-3.5 w-3.5 text-amber-300" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              )}
              <span>{toast.message}</span>
            </div>
          ))}
        </div>
      )}

      {/* Adaptive Layout: Compact Corner Companion vs Full Studio HUD */}
      {isCompact ? (
        <CompactCornerHud
          world={snapshot.world}
          timer={snapshot.timer}
          isMuted={mixer.muted}
          cornerSnap={cornerSnap}
          onToggleTimer={() => {
            ensureAudioReady();
            focusRelay.toggleTimer();
          }}
          onTimelapseBloom={() => {
            ensureAudioReady();
            focusRelay.triggerTimelapseBloom(10);
            pushToast('info', 'Time-lapse bloom sprouted 10 island treasures!');
          }}
          onCycleMood={handleCycleMood}
          onToggleMute={() => handleUpdateMixer({ muted: !mixer.muted })}
          onSelectCornerSnap={handleSelectCornerSnap}
          onExpandStudio={exitCornerMode}
        />
      ) : (
        <>
          <TopStudioBar
            mode={snapshot.mode}
            activePresetId={snapshot.activePresetId}
            presets={presets}
            world={snapshot.world}
            room={snapshot.room}
            cameraPreset={cameraPreset}
            archipelagoOpen={archipelagoOpen}
            sandboxSeedPhrase={sandboxSeedPhrase}
            onSandboxSeedPhraseChange={setSandboxSeedPhrase}
            onSwitchHome={() => {
              focusRelay.switchToHomeIsland();
              handleFocusIsland('home');
            }}
            onSelectShowcase={(presetId: ShowcasePresetId) => {
              focusRelay.loadShowcasePreset(presetId);
              handleFocusIsland('home');
            }}
            onRollSandbox={(phrase, biome) => {
              focusRelay.rollSandboxIsland(
                phrase ?? sandboxSeedPhrase,
                biome ?? snapshot.world.homeIsland.seed.biome
              );
              handleFocusIsland('home');
            }}
            onSelectBiome={handleSelectBiome}
            onSelectMood={handleSelectMood}
            onSelectCameraPreset={handleSelectCameraPreset}
            onToggleArchipelago={() => {
              setArchipelagoOpen((open) => !open);
            }}
            onOpenExport={() => {
              setTasksOpen(false);
              setMixerOpen(false);
              setExportOpen(true);
            }}
            onEnterCornerMode={enterCornerMode}
          />

          {/* Subtle Bottom-Left Island Identity & Return-Home Pill */}
          <div className="pointer-events-none fixed bottom-4 left-4 z-20 hidden items-center gap-2 xl:flex">
            <div className="cozy-glass-subtle flex items-center gap-2 rounded-2xl px-3 py-1.5 text-xs text-stone-300">
              <span className="font-semibold text-stone-100">
                {snapshot.world.homeIsland.seed.name}
              </span>
              <span className="text-stone-500">·</span>
              <span className="tabular-nums">
                {snapshot.world.homeIsland.focusMinutes}m focused
              </span>
              <span className="text-stone-500">·</span>
              <span className="tabular-nums">
                {snapshot.world.homeIsland.props.length} sprouts
              </span>
            </div>

            {focusedTarget !== 'home' && (
              <button
                type="button"
                onClick={() => handleFocusIsland('home')}
                className="pointer-events-auto cozy-glass flex items-center gap-1.5 rounded-2xl px-3 py-1.5 text-xs font-semibold text-amber-100 border border-amber-400/40 hover:bg-amber-500/25 transition"
              >
                <Compass className="h-3.5 w-3.5 text-amber-300" />
                <span>Return to Home Island</span>
              </button>
            )}
          </div>

          {/* Tasks Drawer */}
          {tasksOpen && (
            <TaskDrawer
              tasks={snapshot.tasks}
              activeTaskId={snapshot.timer.activeTaskId}
              homeIsland={snapshot.world.homeIsland}
              onAddTask={(title) => focusRelay.addTask(title)}
              onToggleTaskComplete={(taskId) => {
                ensureAudioReady();
                focusRelay.toggleTaskComplete(taskId);
              }}
              onDeleteTask={(taskId) => focusRelay.deleteTask(taskId)}
              onSetActiveTask={(taskId) => focusRelay.setActiveTask(taskId)}
              onHighlightLandmark={handleHighlightLandmark}
              onClose={() => setTasksOpen(false)}
            />
          )}

          {/* 4-Stem Soundscape Mixer Popover */}
          {mixerOpen && (
            <SoundMixerPopover
              mixer={mixer}
              biome={snapshot.world.homeIsland.seed.biome}
              mood={snapshot.world.mood}
              isPlaying={soundPlaying}
              onUpdateMixer={handleUpdateMixer}
              onTogglePlaying={handleToggleSoundPlaying}
              onClose={() => setMixerOpen(false)}
            />
          )}

          {/* Archipelago Bridges & Multiplayer Room Drawer */}
          {archipelagoOpen && (
            <ArchipelagoDrawer
              world={snapshot.world}
              room={snapshot.room}
              focusedTarget={focusedTarget}
              onSetSimulatedNeighborCount={(count) =>
                focusRelay.setSimulatedNeighborCount(count)
              }
              onCreateRoom={async (displayName) => {
                const code = await focusRelay.createRoom(displayName);
                if (code) {
                  pushToast('info', `Room ${code} opened — share code with friends!`);
                }
              }}
              onJoinRoom={async (code, displayName) => {
                await focusRelay.joinRoom(code, displayName);
                if (focusRelay.getSnapshot().room.connectionState === 'connected') {
                  pushToast('info', `Docked into Archipelago room ${code}`);
                }
              }}
              onLeaveRoom={() => {
                focusRelay.leaveRoom();
                handleFocusIsland('home');
              }}
              onSetSharedTimerEnabled={(enabled) =>
                focusRelay.setSharedTimerEnabled(enabled)
              }
              onSendCelebrationBoat={(caption) => {
                ensureAudioReady();
                focusRelay.sendCelebrationBoat(caption);
              }}
              onFocusIsland={handleFocusIsland}
              onClose={() => setArchipelagoOpen(false)}
            />
          )}

          {/* Bottom Pomodoro & Time-Lapse Focus Dock */}
          <FocusDock
            timer={snapshot.timer}
            openTaskCount={openTaskCount}
            activeTask={activeTask}
            tasksOpen={tasksOpen}
            mixerOpen={mixerOpen}
            isMuted={mixer.muted}
            isDesktop={desktopDetected}
            onToggleTimer={() => {
              ensureAudioReady();
              focusRelay.toggleTimer();
            }}
            onResetTimer={() => focusRelay.resetTimer()}
            onSkipPhase={() => focusRelay.skipPhase()}
            onSelectDuration={(f, b) => focusRelay.setDurations(f, b)}
            onTimelapseBloom={() => {
              ensureAudioReady();
              focusRelay.triggerTimelapseBloom(10);
              pushToast('info', 'Time-lapse bloom sprouted 10 island treasures!');
            }}
            onToggleTasks={() => {
              setMixerOpen(false);
              setTasksOpen((open) => !open);
            }}
            onToggleMixer={() => {
              setTasksOpen(false);
              setMixerOpen((open) => !open);
            }}
            onToggleDesktopPulse={() =>
              focusRelay.setDesktopPulseEnabled(
                !snapshot.timer.desktopPulseEnabled
              )
            }
          />
        </>
      )}

      {/* Polaroid Postcard PNG & 10s Cozy Loop Export Modal */}
      {exportOpen && (
        <ExportModal
          world={snapshot.world}
          dioramaEngine={dioramaEngine}
          soundscape={soundscape}
          onClose={() => setExportOpen(false)}
        />
      )}
    </main>
  );
}
