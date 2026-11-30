# Archipelago — Frozen Contracts (`@archipelago/schema` & Service Bridges)

> **Rule for all Wave 1 & Wave 3 Agents:** Treat every type, constant, method signature, WebSocket message, HTTP route, and Tauri IPC command in this document as **100% frozen**. Do **not** rename fields or alter signatures in `@archipelago/schema` inside a feature worktree. Compute any package-private derived data inside your own package.

---

## 1. Core Domain Types (`@archipelago/schema`)

```ts
export type SchemaVersion = '1.0';

export type BiomeId = 'pine' | 'sakura' | 'tropical' | 'fjord';

export type MoodId = 'golden_hour' | 'starry_night' | 'cozy_rain' | 'aurora';

export type PropKind =
  // Micro-sprouts (unlocked every ~3 focus mins, activity pulse threshold, or timelapse)
  | 'tree'
  | 'shrub_flower'
  | 'lantern'
  | 'campfire'
  | 'pier'
  // Milestone landmarks (unlocked on Task completion or Pomodoro completion)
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
  /** Current focus task or status banner, e.g. "Designing shader uniforms" */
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
```

---

## 2. Deterministic Terrain, Slot & Growth Helpers (`@archipelago/schema`)

`@archipelago/schema` implements and exports deterministic island geometry & growth math so `diorama-engine`, `focus-relay`, and `web-app` share 100% identical coordinates:

```ts
export const ISLAND_GRID_RADIUS = 11; // 23x23 logical cell grid [-11..11]
export const NEIGHBOR_ORBIT_RADIUS = 34; // World-space distance from (0,0) to neighbor centers

export interface TerrainCell {
  gx: number;
  gz: number;
  /** World-space center relative to island origin */
  localX: number;
  localZ: number;
  /** Discrete chamfered terrace tier: 0 = beach/shoal, 1..3 = terraces, 4 = highland peak */
  tier: 0 | 1 | 2 | 3 | 4;
  /** Continuous sculpted surface height in world units (e.g. 0.25 .. 4.6) */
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

/** Deterministic Mulberry32 PRNG returning [0, 1) */
export function createPrng(seed: number): () => number;

/** Hashes any string seed phrase into an unsigned 32-bit integer */
export function hashSeedPhrase(phrase: string): number;

/** Deterministically builds terrain cells and non-overlapping prop anchor slots */
export function generateIslandBlueprint(seed: IslandSeed): IslandBlueprint;

/** Computes world-space (x, z) center of a neighbor island from its dockIndex (0..5) */
export function getNeighborWorldCenter(dockIndex: NeighborDockIndex): { x: number; z: number };

/** Picks the next unoccupied slot matching PropKind's preferred AnchorSlotZone */
export function allocateNextPropSlot(
  blueprint: IslandBlueprint,
  existingProps: SproutedProp[],
  kind: PropKind
): number | null;

/** Appends one deterministic SproutedProp (micro or milestone) and returns updated IslandState */
export function sproutNextProp(
  island: IslandState,
  category: 'micro' | 'landmark' | PropKind,
  provenance: PropProvenance
): { island: IslandState; added: SproutedProp | null };

/** Pre-built showcase worlds: 'grand_harbor' | 'sakura_sanctuary' | 'northern_keep' */
export type ShowcasePresetId = 'grand_harbor' | 'sakura_sanctuary' | 'northern_keep';

export interface ShowcasePreset {
  id: ShowcasePresetId;
  title: string;
  subtitle: string;
  world: ArchipelagoWorldState;
}

export function getShowcasePresets(): ShowcasePreset[];
export function createInitialHomeIsland(biome?: BiomeId, seedNumber?: number): IslandState;
```

---

## 3. 3D Diorama Engine Contract (`@archipelago/diorama-engine` implements `DioramaEngineAPI`)

```ts
export type CameraPreset = 'isometric_home' | 'archipelago_overview' | 'cozy_orbit' | 'compact_corner';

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

  /** Applies full or incremental world updates; newly seen prop IDs spring-animate in! */
  setWorldState(world: ArchipelagoWorldState): void;
  getWorldState(): ArchipelagoWorldState | null;

  setMood(mood: MoodId): void;
  getMood(): MoodId;

  setCameraPreset(preset: CameraPreset): void;
  getCameraPreset(): CameraPreset;

  /** Tightens framing & disables wide pan for 360x360 Always-on-Top Corner Mode */
  setCompactMode(compact: boolean): void;

  /** Smoothly focuses camera onto 'home' or a docked neighbor peerId */
  focusIsland(peerIdOrHome: 'home' | string): void;

  /** Programmatically triggers a toybox bounce/smoke/flare reaction on a prop */
  triggerPropInteraction(islandId: string, propId: string): void;

  /** Returns mounted WebGL HTMLCanvasElement (preserveDrawingBuffer: true) for PNG/video capture */
  getCanvas(): HTMLCanvasElement | null;

  /** Diagnostic telemetry for stress & leak benchmarks */
  getStats(): { fps: number; drawCalls: number; geometries: number; textures: number; propCount: number };

  dispose(): void;
}
```

---

## 4. Generative Soundscape Contract (`@archipelago/soundscape` implements `SoundscapeAPI`)

```ts
export interface SoundMixerState {
  master: number;   // [0..1] default 0.75
  melody: number;   // [0..1] default 0.65
  ocean: number;    // [0..1] default 0.55
  rainWind: number; // [0..1] default 0.35 (auto-boosted when mood === 'cozy_rain')
  warmth: number;   // [0..1] default 0.40 (vinyl dust & campfire warmth)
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

export interface SoundscapeAPI {
  /** Resumes/initializes WebAudio context on first user gesture */
  unlock(): Promise<void>;
  isUnlocked(): boolean;

  /** Enables or pauses the continuous ambient & melodic soundbed */
  setPlaying(playing: boolean): void;
  isPlaying(): boolean;

  setMixer(partial: Partial<SoundMixerState>): void;
  getMixer(): SoundMixerState;

  /** Updates musical scale/instrument, rain filter, and chord richness smoothly */
  updateWorldContext(ctx: SoundscapeContextState): void;

  /** Tactile 3D toybox & sprout foley cues */
  triggerToyboxCue(cue: ToyboxCueKind): void;

  /** Musical Pomodoro & multiplayer milestone cues */
  triggerMilestoneCue(
    kind: 'focus_start' | 'focus_complete' | 'break_complete' | 'task_complete' | 'boat_arrival'
  ): void;

  /** Live MediaStream from MediaStreamAudioDestinationNode for MP4/WebM recording */
  getAudioCaptureStream(): MediaStream | null;

  dispose(): void;
}
```

---

## 5. Focus, Persistence & Multiplayer Relay Contract (`@archipelago/focus-relay`)

### 5.1 Client Controller (`FocusRelayAPI`)

```ts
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
  simulatedNeighborCount: number; // 0..4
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
  onMilestone?: (
    kind: 'focus_start' | 'focus_complete' | 'break_complete' | 'task_complete' | 'boat_arrival',
    message: string
  ) => void;
}

export interface FocusRelayAPI {
  subscribe(callbacks: FocusRelayCallbacks): () => void;
  getSnapshot(): FocusRelaySnapshot;

  // Timer controls
  startTimer(): void;
  pauseTimer(): void;
  toggleTimer(): boolean;
  resetTimer(): void;
  skipPhase(): void;
  setDurations(focusMinutes: number, breakMinutes: number): void;

  // Task & growth controls
  addTask(title: string): FocusTask;
  toggleTaskComplete(taskId: string): void;
  deleteTask(taskId: string): void;
  setActiveTask(taskId: string | null): void;

  /** Feeds a 5-second privacy-safe desktop active heartbeat (60 pulses = 1 micro-sprout) */
  recordDesktopActivityPulse(isActive: boolean): void;
  setDesktopPulseEnabled(enabled: boolean): void;

  /** Instant staggered joy/demo button: sprouts N props over ~3.5s + launches a lantern boat */
  triggerTimelapseBloom(count?: number): void;

  // World, Biome, Mood & Mode switching (Home Island always remains safely persisted!)
  setMood(mood: MoodId): void;
  setHomeBiome(biome: BiomeId): void;
  switchToHomeIsland(): void;
  loadShowcasePreset(presetId: ShowcasePresetId): void;
  rollSandboxIsland(seedPhraseOrNumber?: string | number, biome?: BiomeId): void;

  // Co-Focus Neighbors & Live WebSocket Rooms
  setSimulatedNeighborCount(count: number): void;
  joinRoom(roomCode: string, displayName?: string, relayUrl?: string): Promise<void>;
  createRoom(displayName?: string, relayUrl?: string): Promise<string>;
  leaveRoom(): void;
  setSharedTimerEnabled(enabled: boolean): void;
  sendCelebrationBoat(caption?: string): void;

  dispose(): void;
}
```

### 5.2 WebSocket & HTTP Relay Protocol (`packages/focus-relay` on `http://127.0.0.1:4318`)

- **`GET /api/health`** → `200 { "ok": true, "version": "0.1.0", "activeRooms": number, "connectedPeers": number }`
- **WebSocket Endpoint:** `ws://127.0.0.1:4318/ws`
- **Client → Server JSON Messages (`RelayClientMessage`):**
  - `{ type: 'join_room'; roomCode?: string; peerId: string; displayName: string; phase: FocusPhase; statusLabel: string; island: IslandState }` (if `roomCode` omitted, server generates `COVE-XXXX` and joins)
  - `{ type: 'update_presence'; phase: FocusPhase; statusLabel: string; island: IslandState }`
  - `{ type: 'send_boat'; kind: 'ambient_sail' | 'celebration_lantern'; caption?: string }`
  - `{ type: 'sync_timer'; sharedTimerEnabled: boolean; phase: FocusPhase; isRunning: boolean; remainingSeconds: number; totalPhaseSeconds: number }`
  - `{ type: 'leave_room' }`
- **Server → Client JSON Messages (`RelayServerMessage`):**
  - `{ type: 'room_joined'; roomCode: string; selfPeerId: string; peers: Omit<NeighborIslandPresence, 'dockIndex'>[]; sharedTimer?: { enabled: boolean; phase: FocusPhase; isRunning: boolean; remainingSeconds: number; totalPhaseSeconds: number } }`
  - `{ type: 'room_peers_updated'; roomCode: string; peers: Omit<NeighborIslandPresence, 'dockIndex'>[] }`
  - `{ type: 'boat_dispatched'; fromPeerId: string; kind: 'ambient_sail' | 'celebration_lantern'; caption?: string; timestampMs: number }`
  - `{ type: 'timer_synced'; enabled: boolean; phase: FocusPhase; isRunning: boolean; remainingSeconds: number; totalPhaseSeconds: number }`
  - `{ type: 'error'; message: string }`

---

## 6. Tauri v2 Native Desktop IPC Seam (`window.__TAURI_INTERNALS__`)

Wired in Wave 2 inside `packages/web-app/src/services/desktopBridge.ts` and implemented in Wave 3 inside `apps/desktop/src-tauri/src/commands.rs`:

1. **`set_compact_corner_mode`**
   - Args: `{ compact: boolean, corner?: 'bottom_right' | 'bottom_left' | 'top_right' | 'top_left' }`
   - Behavior: When `compact === true`, saves current Studio window size/position, removes native OS titlebar decorations (`set_decorations(false)`), enables `set_always_on_top(true)`, resizes to `360 × 360` logical px, and snaps cleanly inside the primary monitor work-area margin (`16px` inset). When `compact === false`, restores decorations, clears `always_on_top`, and restores the saved Studio bounds (`1400 × 880` default).
2. **`get_system_activity_pulse`**
   - Args: `{}`
   - Response: `{ idleSeconds: number, isActive: boolean }` (`isActive === (idleSeconds < 15)` via Win32 `GetLastInputInfo`—100% privacy-safe, zero key/window capture).
