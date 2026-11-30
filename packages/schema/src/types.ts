export type SchemaVersion = '1.0';

export type BiomeId = 'pine' | 'sakura' | 'tropical' | 'fjord';

export type MoodId = 'golden_hour' | 'starry_night' | 'cozy_rain' | 'aurora';

export type PropKind =
  | 'tree'
  | 'shrub_flower'
  | 'lantern'
  | 'campfire'
  | 'pier'
  | 'cottage'
  | 'windmill'
  | 'shrine'
  | 'lighthouse';

export type AnchorSlotZone =
  | 'shore_pier'
  | 'terrace_flora'
  | 'terrace_clearing'
  | 'highland_landmark';

export type ProvenanceSource =
  | 'initial'
  | 'micro_focus'
  | 'task_complete'
  | 'pomodoro_complete'
  | 'activity_pulse'
  | 'timelapse'
  | 'preset';

export interface PropProvenance {
  source: ProvenanceSource;
  /** Human-readable origin, e.g. "Task: Ship GLSL ocean foam" or "Focus Session #3" */
  label: string;
  sproutedAtIso: string;
}

export interface SproutedProp {
  id: string;
  kind: PropKind;
  /** Deterministic index into IslandBlueprint.slots — guarantees zero prop teleportation */
  slotIndex: number;
  /** Deterministic visual sub-variant [0..3] */
  variant: number;
  provenance: PropProvenance;
}

export interface IslandSeed {
  /** Unsigned 32-bit integer seed */
  seed: number;
  name: string;
  biome: BiomeId;
}

export interface IslandState {
  id: string;
  seed: IslandSeed;
  /** Total focus minutes accumulated on this island */
  focusMinutes: number;
  /** Completed Pomodoro sessions on this island */
  completedPomodoros: number;
  /** Completed tasks on this island */
  completedTasks: number;
  /** Append-only list of sprouted flora & structures */
  props: SproutedProp[];
}

/** Radial orbit slot around homeIsland (0..5 = 30deg, 90deg, 150deg, 210deg, 270deg, 330deg) */
export type NeighborDockIndex = 0 | 1 | 2 | 3 | 4 | 5;

export type FocusPhase = 'idle' | 'focus' | 'break';

export interface NeighborIslandPresence {
  peerId: string;
  displayName: string;
  isSimulated: boolean;
  dockIndex: NeighborDockIndex;
  phase: FocusPhase;
  /** Current focus task or status banner */
  statusLabel: string;
  island: IslandState;
}

export interface BridgeLink {
  id: string;
  toPeerId: string;
  dockIndex: NeighborDockIndex;
  /** Home island shoreline pier slot index */
  fromPierSlotIndex: number;
  /** Neighbor island facing shoreline pier slot index */
  toPierSlotIndex: number;
  /** Normalized construction progress [0..1] for smooth bridge stringing */
  buildProgress: number;
}

export interface BoatTransit {
  id: string;
  fromPeerId: string; // 'home' or neighbor peerId
  toPeerId: string;   // 'home' or neighbor peerId
  dockIndex: NeighborDockIndex;
  departedAtMs: number;
  durationMs: number;
  kind: 'ambient_sail' | 'celebration_lantern';
  caption?: string;
}

export interface ArchipelagoWorldState {
  schemaVersion: SchemaVersion;
  mood: MoodId;
  homeIsland: IslandState;
  neighbors: NeighborIslandPresence[];
  bridges: BridgeLink[];
  boats: BoatTransit[];
}

export const ISLAND_GRID_RADIUS = 11;
export const NEIGHBOR_ORBIT_RADIUS = 34;
export const HEX_CELL_RADIUS = 0.68;

export interface TerrainCell {
  gx: number;
  gz: number;
  /** World-space center relative to island origin */
  localX: number;
  localZ: number;
  /** Discrete chamfered terrace tier: 0 = beach/shoal, 1..3 = terraces, 4 = highland peak */
  tier: 0 | 1 | 2 | 3 | 4;
  /** Continuous sculpted surface height in world units */
  surfaceY: number;
  isCoastline: boolean;
}

export interface PropAnchorSlot {
  index: number;
  zone: AnchorSlotZone;
  localX: number;
  localY: number;
  localZ: number;
  rotationY: number;
  /** Outward radial angle (radians) — used on 'shore_pier' slots to face neighbor islands */
  outwardAngleRad: number;
}

export interface IslandBlueprint {
  seed: IslandSeed;
  cells: TerrainCell[];
  slots: PropAnchorSlot[];
}

export type ShowcasePresetId = 'grand_harbor' | 'sakura_sanctuary' | 'northern_keep';

export interface ShowcasePreset {
  id: ShowcasePresetId;
  title: string;
  subtitle: string;
  world: ArchipelagoWorldState;
}

// ---------------------------------------------------------------------------
// 3D Diorama Engine Contract (@archipelago/diorama-engine)
// ---------------------------------------------------------------------------

export type CameraPreset =
  | 'isometric_home'
  | 'archipelago_overview'
  | 'cozy_orbit'
  | 'compact_corner';

export type ToyboxCueKind =
  | 'water_plop'
  | 'cottage_hearth'
  | 'shrine_bell'
  | 'lighthouse_flare'
  | 'windmill_gust'
  | 'campfire_spark'
  | 'foliage_rustle'
  | 'prop_sprout';

export interface PropHoverSummary {
  islandId: string;
  islandName: string;
  prop: SproutedProp;
  screenX: number;
  screenY: number;
}

export interface DioramaEngineCallbacks {
  onPropHover?: (hover: PropHoverSummary | null) => void;
  onPropClick?: (islandId: string, prop: SproutedProp, cue: ToyboxCueKind) => void;
  onWaterClick?: (worldX: number, worldZ: number) => void;
}

export interface DioramaEngineAPI {
  mount(canvas: HTMLCanvasElement, callbacks?: DioramaEngineCallbacks): void;
  resize(width: number, height: number, dpr?: number): void;

  setWorldState(world: ArchipelagoWorldState): void;
  getWorldState(): ArchipelagoWorldState | null;

  setMood(mood: MoodId): void;
  getMood(): MoodId;

  setCameraPreset(preset: CameraPreset): void;
  getCameraPreset(): CameraPreset;

  setCompactMode(compact: boolean): void;

  focusIsland(peerIdOrHome: 'home' | string): void;

  triggerPropInteraction(islandId: string, propId: string): void;

  getCanvas(): HTMLCanvasElement | null;

  getStats(): {
    fps: number;
    drawCalls: number;
    geometries: number;
    textures: number;
    propCount: number;
  };

  dispose(): void;
}

// ---------------------------------------------------------------------------
// Generative Soundscape Contract (@archipelago/soundscape)
// ---------------------------------------------------------------------------

export interface SoundMixerState {
  master: number;
  melody: number;
  ocean: number;
  rainWind: number;
  warmth: number;
  muted: boolean;
}

export interface SoundscapeContextState {
  biome: BiomeId;
  mood: MoodId;
  phase: FocusPhase;
  floraCount: number;
  landmarkCount: number;
  connectedBridges: number;
}

export type MilestoneCueKind =
  | 'focus_start'
  | 'focus_complete'
  | 'break_complete'
  | 'task_complete'
  | 'boat_arrival';

export interface SoundscapeAPI {
  unlock(): Promise<void>;
  isUnlocked(): boolean;

  setPlaying(playing: boolean): void;
  isPlaying(): boolean;

  setMixer(partial: Partial<SoundMixerState>): void;
  getMixer(): SoundMixerState;

  updateWorldContext(ctx: SoundscapeContextState): void;

  triggerToyboxCue(cue: ToyboxCueKind): void;

  triggerMilestoneCue(kind: MilestoneCueKind): void;

  getAudioCaptureStream(): MediaStream | null;

  dispose(): void;
}

// ---------------------------------------------------------------------------
// Focus, Persistence & Multiplayer Relay Contract (@archipelago/focus-relay)
// ---------------------------------------------------------------------------

export interface FocusTask {
  id: string;
  title: string;
  completed: boolean;
  createdAtIso: string;
  completedAtIso?: string;
  sproutedPropId?: string;
}

export type ActiveIslandMode = 'home' | 'showcase' | 'sandbox';

export interface FocusTimerSnapshot {
  phase: FocusPhase;
  isRunning: boolean;
  remainingSeconds: number;
  totalPhaseSeconds: number;
  focusDurationMinutes: number;
  breakDurationMinutes: number;
  streakCount: number;
  activeTaskId: string | null;
  desktopPulseEnabled: boolean;
}

export interface MultiplayerRoomSnapshot {
  connectionState: 'offline' | 'connecting' | 'connected';
  roomCode: string | null;
  relayUrl: string;
  peerCount: number;
  sharedTimerEnabled: boolean;
  simulatedNeighborCount: number;
  lastError: string | null;
}

export interface FocusRelaySnapshot {
  mode: ActiveIslandMode;
  activePresetId: ShowcasePresetId | null;
  timer: FocusTimerSnapshot;
  tasks: FocusTask[];
  room: MultiplayerRoomSnapshot;
  world: ArchipelagoWorldState;
}

export interface FocusRelayCallbacks {
  onSnapshot?: (snapshot: FocusRelaySnapshot) => void;
  onPropSprouted?: (islandId: string, prop: SproutedProp) => void;
  onMilestone?: (kind: MilestoneCueKind, message: string) => void;
}

export interface FocusRelayAPI {
  subscribe(callbacks: FocusRelayCallbacks): () => void;
  getSnapshot(): FocusRelaySnapshot;

  startTimer(): void;
  pauseTimer(): void;
  toggleTimer(): boolean;
  resetTimer(): void;
  skipPhase(): void;
  setDurations(focusMinutes: number, breakMinutes: number): void;

  addTask(title: string): FocusTask;
  toggleTaskComplete(taskId: string): void;
  deleteTask(taskId: string): void;
  setActiveTask(taskId: string | null): void;

  recordDesktopActivityPulse(isActive: boolean): void;
  setDesktopPulseEnabled(enabled: boolean): void;

  triggerTimelapseBloom(count?: number): void;

  setMood(mood: MoodId): void;
  setHomeBiome(biome: BiomeId): void;
  switchToHomeIsland(): void;
  loadShowcasePreset(presetId: ShowcasePresetId): void;
  rollSandboxIsland(seedPhraseOrNumber?: string | number, biome?: BiomeId): void;

  setSimulatedNeighborCount(count: number): void;
  joinRoom(roomCode: string, displayName?: string, relayUrl?: string): Promise<void>;
  createRoom(displayName?: string, relayUrl?: string): Promise<string>;
  leaveRoom(): void;
  setSharedTimerEnabled(enabled: boolean): void;
  sendCelebrationBoat(caption?: string): void;

  dispose(): void;
}

// ---------------------------------------------------------------------------
// WebSocket Relay Wire Protocol
// ---------------------------------------------------------------------------

export interface SharedRoomTimerState {
  enabled: boolean;
  phase: FocusPhase;
  isRunning: boolean;
  remainingSeconds: number;
  totalPhaseSeconds: number;
}

export type RelayClientMessage =
  | {
      type: 'join_room';
      roomCode?: string;
      peerId: string;
      displayName: string;
      phase: FocusPhase;
      statusLabel: string;
      island: IslandState;
    }
  | {
      type: 'update_presence';
      phase: FocusPhase;
      statusLabel: string;
      island: IslandState;
    }
  | {
      type: 'send_boat';
      kind: 'ambient_sail' | 'celebration_lantern';
      caption?: string;
    }
  | {
      type: 'sync_timer';
      sharedTimerEnabled: boolean;
      phase: FocusPhase;
      isRunning: boolean;
      remainingSeconds: number;
      totalPhaseSeconds: number;
    }
  | {
      type: 'leave_room';
    };

export type RelayServerMessage =
  | {
      type: 'room_joined';
      roomCode: string;
      selfPeerId: string;
      peers: Omit<NeighborIslandPresence, 'dockIndex'>[];
      sharedTimer?: SharedRoomTimerState;
    }
  | {
      type: 'room_peers_updated';
      roomCode: string;
      peers: Omit<NeighborIslandPresence, 'dockIndex'>[];
    }
  | {
      type: 'boat_dispatched';
      fromPeerId: string;
      kind: 'ambient_sail' | 'celebration_lantern';
      caption?: string;
      timestampMs: number;
    }
  | {
      type: 'timer_synced';
      enabled: boolean;
      phase: FocusPhase;
      isRunning: boolean;
      remainingSeconds: number;
      totalPhaseSeconds: number;
    }
  | {
      type: 'error';
      message: string;
    };
