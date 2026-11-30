import {
  createInitialHomeIsland,
  getShowcasePresets,
  hashSeedPhrase,
  sproutNextProp,
  type ActiveIslandMode,
  type ArchipelagoWorldState,
  type BiomeId,
  type BoatTransit,
  type FocusPhase,
  type FocusRelayAPI,
  type FocusRelayCallbacks,
  type FocusRelaySnapshot,
  type FocusTask,
  type IslandState,
  type MilestoneCueKind,
  type MoodId,
  type RelayClientMessage,
  type RelayServerMessage,
  type SharedRoomTimerState,
  type ShowcasePresetId,
  type SproutedProp,
} from '@archipelago/schema';
import {
  assembleNeighborsAndBridges,
  createBoatTransit,
  pruneExpiredBoats,
  stepBridgeProgress,
} from './bridgeBuilder.ts';
import {
  loadPersistedState,
  resolveSafeStorage,
  savePersistedState,
  type PersistedFocusStateV1,
} from './persistence.ts';
import {
  buildSimulatedNeighbors,
  type UndockedNeighborPresence,
} from './simulatedNeighbors.ts';

export const DEFAULT_RELAY_URL = 'ws://127.0.0.1:4318/ws';
const MICRO_FOCUS_SPROUT_SECONDS = 180;
const DESKTOP_PULSE_SPROUT_COUNT = 60;
const AMBIENT_BOAT_TICK_INTERVAL = 18;
const WS_OPEN_READY_STATE = 1;

export interface RelayWebSocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export interface FocusRelayOptions {
  storage?: Storage;
  tickIntervalMs?: number;
  bridgeStepIntervalMs?: number;
  timelapseIntervalMs?: number;
  connectTimeoutMs?: number;
  defaultRelayUrl?: string;
  defaultDisplayName?: string;
  peerId?: string;
  now?: () => number;
  webSocketFactory?: (url: string) => WebSocket | RelayWebSocketLike;
}

type SocketWithEvents = (WebSocket | RelayWebSocketLike) & {
  addEventListener?: (type: string, listener: (event: unknown) => void) => void;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  onopen?: ((event: unknown) => void) | null;
  onmessage?: ((event: unknown) => void) | null;
  onerror?: ((event: unknown) => void) | null;
  onclose?: ((event: unknown) => void) | null;
};

function cloneWorldState(world: ArchipelagoWorldState): ArchipelagoWorldState {
  return {
    schemaVersion: world.schemaVersion,
    mood: world.mood,
    homeIsland: {
      ...world.homeIsland,
      seed: { ...world.homeIsland.seed },
      props: world.homeIsland.props.map((p) => ({
        ...p,
        provenance: { ...p.provenance },
      })),
    },
    neighbors: world.neighbors.map((n) => ({
      ...n,
      island: {
        ...n.island,
        seed: { ...n.island.seed },
        props: n.island.props.map((p) => ({
          ...p,
          provenance: { ...p.provenance },
        })),
      },
    })),
    bridges: world.bridges.map((b) => ({ ...b })),
    boats: world.boats.map((b) => ({ ...b })),
  };
}

function extractMessageText(eventOrData: unknown): string {
  if (typeof eventOrData === 'string') return eventOrData;
  if (eventOrData && typeof eventOrData === 'object') {
    const maybeEvent = eventOrData as { data?: unknown };
    if ('data' in maybeEvent) {
      const data = maybeEvent.data;
      if (typeof data === 'string') return data;
      if (data != null && typeof (data as { toString?: () => string }).toString === 'function') {
        return (data as { toString: () => string }).toString();
      }
    }
    if (typeof (eventOrData as { toString?: () => string }).toString === 'function') {
      return (eventOrData as { toString: () => string }).toString();
    }
  }
  return '';
}

function attachSocketHandlers(
  rawSocket: WebSocket | RelayWebSocketLike,
  handlers: {
    onOpen: () => void;
    onMessage: (rawText: string) => void;
    onError: () => void;
    onClose: () => void;
  }
): void {
  const socket = rawSocket as SocketWithEvents;
  if (typeof socket.addEventListener === 'function') {
    socket.addEventListener('open', () => handlers.onOpen());
    socket.addEventListener('message', (ev) => handlers.onMessage(extractMessageText(ev)));
    socket.addEventListener('error', () => handlers.onError());
    socket.addEventListener('close', () => handlers.onClose());
    return;
  }
  if (typeof socket.on === 'function') {
    socket.on('open', () => handlers.onOpen());
    socket.on('message', (data) => handlers.onMessage(extractMessageText(data)));
    socket.on('error', () => handlers.onError());
    socket.on('close', () => handlers.onClose());
    return;
  }
  socket.onopen = () => handlers.onOpen();
  socket.onmessage = (ev) => handlers.onMessage(extractMessageText(ev));
  socket.onerror = () => handlers.onError();
  socket.onclose = () => handlers.onClose();
}

function generateClientId(nowMs: number): string {
  const rand = Math.floor(Math.random() * 0xffffff)
    .toString(16)
    .padStart(6, '0');
  return `peer-${(nowMs >>> 0).toString(36)}-${rand}`;
}

export function createFocusRelay(options: FocusRelayOptions = {}): FocusRelayAPI {
  const now = options.now ?? (() => Date.now());
  const nowIso = () => new Date(now()).toISOString();
  const storage = resolveSafeStorage(options.storage);
  const tickIntervalMs = Math.max(5, options.tickIntervalMs ?? 1000);
  const bridgeStepIntervalMs = Math.max(10, options.bridgeStepIntervalMs ?? 250);
  const timelapseIntervalMs = Math.max(10, options.timelapseIntervalMs ?? 250);
  const connectTimeoutMs = Math.max(50, options.connectTimeoutMs ?? 4000);
  const defaultRelayUrl = options.defaultRelayUrl ?? DEFAULT_RELAY_URL;

  const persisted = loadPersistedState(storage, nowIso());
  const presets = getShowcasePresets();
  const subscribers = new Set<FocusRelayCallbacks>();
  const pendingTimeouts = new Set<ReturnType<typeof globalThis.setTimeout>>();

  const selfPeerId = options.peerId ?? generateClientId(now());
  let displayName = options.defaultDisplayName?.trim() || 'Wanderer';

  // Core persisted state
  let persistedHomeIsland: IslandState = persisted.homeIsland;
  let homeMood: MoodId = persisted.mood;
  let tasks: FocusTask[] = [...persisted.tasks];
  let streakCount = persisted.streakCount;
  let focusDurationMinutes = persisted.focusDurationMinutes;
  let breakDurationMinutes = persisted.breakDurationMinutes;
  let simulatedNeighborCount = persisted.simulatedNeighborCount;
  let desktopPulseEnabled = persisted.desktopPulseEnabled;
  let activeTaskId: string | null = persisted.activeTaskId;

  // Mode & transient worlds (never overwrite persistedHomeIsland!)
  let mode: ActiveIslandMode = 'home';
  let activePresetId: ShowcasePresetId | null = null;
  let showcaseWorld: ArchipelagoWorldState | null = null;
  let sandboxIsland: IslandState | null = null;
  let sandboxMood: MoodId = homeMood;

  // Timer & growth counters
  let phase: FocusPhase = 'idle';
  let isRunning = false;
  let remainingSeconds = focusDurationMinutes * 60;
  let syncedTotalPhaseSeconds: number | null = null;
  let elapsedFocusSeconds = 0;
  let activePulseCounter = 0;
  let totalTickCount = 0;
  let idCounter = 0;

  // Co-focus neighbors, bridges & boats
  let livePeers: UndockedNeighborPresence[] = [];
  const bridgeProgressMap = new Map<string, number>();
  let activeBoats: BoatTransit[] = [];
  let boatCursor = 0;

  // WebSocket room state
  let connectionState: 'offline' | 'connecting' | 'connected' = 'offline';
  let roomCode: string | null = null;
  let relayUrl = defaultRelayUrl;
  let sharedTimerEnabled = false;
  let lastError: string | null = null;
  let activeSocket: (WebSocket | RelayWebSocketLike) | null = null;
  let socketGeneration = 0;
  let disposed = false;

  let mainTickTimer: ReturnType<typeof globalThis.setInterval> | null = null;
  let bridgeRampTimer: ReturnType<typeof globalThis.setInterval> | null = null;

  let currentWorld: ArchipelagoWorldState = {
    schemaVersion: '1.0',
    mood: homeMood,
    homeIsland: persistedHomeIsland,
    neighbors: [],
    bridges: [],
    boats: [],
  };

  const scheduleTimeout = (fn: () => void, delayMs: number) => {
    const handle = globalThis.setTimeout(() => {
      pendingTimeouts.delete(handle);
      if (!disposed) {
        fn();
      }
    }, delayMs);
    pendingTimeouts.add(handle);
    return handle;
  };

  const cancelTimeout = (handle: ReturnType<typeof globalThis.setTimeout> | null) => {
    if (handle !== null) {
      globalThis.clearTimeout(handle);
      pendingTimeouts.delete(handle);
    }
  };

  const persistHomeState = () => {
    const payload: PersistedFocusStateV1 = {
      schemaVersion: '1.0',
      homeIsland: persistedHomeIsland,
      tasks,
      mood: homeMood,
      streakCount,
      focusDurationMinutes,
      breakDurationMinutes,
      simulatedNeighborCount,
      desktopPulseEnabled,
      activeTaskId,
    };
    savePersistedState(storage, payload);
  };

  const getActiveTask = (): FocusTask | undefined =>
    activeTaskId ? tasks.find((t) => t.id === activeTaskId) : undefined;

  const getCurrentStatusLabel = (): string => {
    const activeTask = getActiveTask();
    if (phase === 'break') {
      return 'Catching a sea breeze on break';
    }
    if (phase === 'focus') {
      return activeTask ? `Focusing: ${activeTask.title}` : 'Deep Focus Flow';
    }
    return activeTask ? `Up next: ${activeTask.title}` : 'Resting at Whispering Cove';
  };

  const getTotalPhaseSeconds = (): number => {
    if (syncedTotalPhaseSeconds !== null) {
      return syncedTotalPhaseSeconds;
    }
    return (phase === 'break' ? breakDurationMinutes : focusDurationMinutes) * 60;
  };

  const ensureBridgeRampTimer = (hasIncompleteBridges: boolean) => {
    if (disposed) return;
    if (hasIncompleteBridges && bridgeRampTimer === null) {
      bridgeRampTimer = globalThis.setInterval(() => {
        if (disposed) return;
        const advanced = stepBridgeProgress(bridgeProgressMap, 0.25);
        if (advanced) {
          rebuildWorld();
          emitSnapshot();
        } else if (bridgeRampTimer !== null) {
          globalThis.clearInterval(bridgeRampTimer);
          bridgeRampTimer = null;
        }
      }, bridgeStepIntervalMs);
    } else if (!hasIncompleteBridges && bridgeRampTimer !== null) {
      globalThis.clearInterval(bridgeRampTimer);
      bridgeRampTimer = null;
    }
  };

  const rebuildWorld = () => {
    if (mode === 'showcase' && showcaseWorld) {
      currentWorld = showcaseWorld;
      return;
    }

    const cycleStep = Math.floor(totalTickCount / 90);
    const simulatedPeers = buildSimulatedNeighbors(simulatedNeighborCount, cycleStep);
    const baseIsland =
      mode === 'sandbox' && sandboxIsland ? sandboxIsland : persistedHomeIsland;
    const activeMood = mode === 'sandbox' ? sandboxMood : homeMood;

    const bridged = assembleNeighborsAndBridges({
      homeIsland: baseIsland,
      livePeers,
      simulatedPeers,
      bridgeProgressMap,
    });

    if (mode === 'home' && bridged.homeIsland !== persistedHomeIsland) {
      persistedHomeIsland = bridged.homeIsland;
      persistHomeState();
    } else if (mode === 'sandbox' && sandboxIsland && bridged.homeIsland !== sandboxIsland) {
      sandboxIsland = bridged.homeIsland;
    }

    const pruned = pruneExpiredBoats(activeBoats, bridged.neighbors, now());
    activeBoats = pruned.boats;

    currentWorld = {
      schemaVersion: '1.0',
      mood: activeMood,
      homeIsland: bridged.homeIsland,
      neighbors: bridged.neighbors,
      bridges: bridged.bridges,
      boats: [...activeBoats],
    };

    ensureBridgeRampTimer(bridged.hasIncompleteBridges);
  };

  const getBroadcastIsland = (): IslandState => {
    if (mode === 'sandbox' && sandboxIsland) {
      return sandboxIsland;
    }
    return persistedHomeIsland;
  };

  const sendSocketMessage = (msg: RelayClientMessage) => {
    if (activeSocket && activeSocket.readyState === WS_OPEN_READY_STATE) {
      try {
        activeSocket.send(JSON.stringify(msg));
      } catch {
        // Socket error handler will reconcile connection state
      }
    }
  };

  const broadcastPresenceIfConnected = () => {
    if (connectionState === 'connected') {
      sendSocketMessage({
        type: 'update_presence',
        phase,
        statusLabel: getCurrentStatusLabel(),
        island: getBroadcastIsland(),
      });
    }
  };

  const broadcastTimerIfShared = () => {
    if (connectionState === 'connected' && sharedTimerEnabled) {
      sendSocketMessage({
        type: 'sync_timer',
        sharedTimerEnabled: true,
        phase,
        isRunning,
        remainingSeconds,
        totalPhaseSeconds: getTotalPhaseSeconds(),
      });
    }
  };

  const buildSnapshot = (): FocusRelaySnapshot => ({
    mode,
    activePresetId,
    timer: {
      phase,
      isRunning,
      remainingSeconds,
      totalPhaseSeconds: getTotalPhaseSeconds(),
      focusDurationMinutes,
      breakDurationMinutes,
      streakCount,
      activeTaskId,
      desktopPulseEnabled,
    },
    tasks: tasks.map((t) => ({ ...t })),
    room: {
      connectionState,
      roomCode,
      relayUrl,
      peerCount: connectionState === 'connected' ? 1 + livePeers.length : 0,
      sharedTimerEnabled,
      simulatedNeighborCount,
      lastError,
    },
    world: currentWorld,
  });

  const emitSnapshot = () => {
    if (disposed) return;
    const snap = buildSnapshot();
    for (const sub of subscribers) {
      sub.onSnapshot?.(snap);
    }
  };

  const emitPropSprouted = (islandId: string, prop: SproutedProp) => {
    if (disposed) return;
    for (const sub of subscribers) {
      sub.onPropSprouted?.(islandId, prop);
    }
  };

  const emitMilestone = (kind: MilestoneCueKind, message: string) => {
    if (disposed) return;
    for (const sub of subscribers) {
      sub.onMilestone?.(kind, message);
    }
  };

  const updateEditableIsland = (
    updater: (island: IslandState) => { island: IslandState; added: SproutedProp | null }
  ): { islandId: string; added: SproutedProp | null } | null => {
    if (mode === 'showcase' && showcaseWorld) {
      const res = updater(showcaseWorld.homeIsland);
      showcaseWorld = {
        ...showcaseWorld,
        homeIsland: res.island,
      };
      currentWorld = showcaseWorld;
      return { islandId: res.island.id, added: res.added };
    }

    if (mode === 'sandbox' && sandboxIsland) {
      const res = updater(sandboxIsland);
      sandboxIsland = res.island;
      rebuildWorld();
      return { islandId: res.island.id, added: res.added };
    }

    const res = updater(persistedHomeIsland);
    persistedHomeIsland = res.island;
    persistHomeState();
    rebuildWorld();
    return { islandId: res.island.id, added: res.added };
  };

  const spawnLocalBoat = (
    kind: 'ambient_sail' | 'celebration_lantern',
    caption?: string,
    notifyRelay = false
  ): boolean => {
    const targetPool =
      mode === 'showcase' && showcaseWorld ? showcaseWorld.neighbors : currentWorld.neighbors;
    if (targetPool.length === 0) {
      if (notifyRelay && connectionState === 'connected') {
        sendSocketMessage({ type: 'send_boat', kind, ...(caption ? { caption } : {}) });
      }
      return false;
    }

    const target = targetPool[boatCursor % targetPool.length]!;
    boatCursor += 1;
    const outbound = kind === 'celebration_lantern' || boatCursor % 2 === 1;

    idCounter += 1;
    const boat = createBoatTransit({
      id: `boat-${now()}-${idCounter}`,
      fromPeerId: outbound ? 'home' : target.peerId,
      toPeerId: outbound ? target.peerId : 'home',
      dockIndex: target.dockIndex,
      nowMs: now(),
      kind,
      caption,
    });

    if (mode === 'showcase' && showcaseWorld) {
      showcaseWorld = {
        ...showcaseWorld,
        boats: [...showcaseWorld.boats.slice(-11), boat],
      };
      currentWorld = showcaseWorld;
    } else {
      activeBoats = [...activeBoats, boat];
      rebuildWorld();
    }

    if (notifyRelay && connectionState === 'connected') {
      sendSocketMessage({ type: 'send_boat', kind, ...(caption ? { caption } : {}) });
    }
    return true;
  };

  const applySharedTimerState = (shared: SharedRoomTimerState) => {
    const prevPhase = phase;
    sharedTimerEnabled = shared.enabled;
    if (shared.enabled) {
      phase = shared.phase;
      isRunning = shared.isRunning;
      remainingSeconds = Math.max(0, Math.round(shared.remainingSeconds));
      syncedTotalPhaseSeconds = Math.max(1, Math.round(shared.totalPhaseSeconds));
      if (prevPhase !== phase) {
        broadcastPresenceIfConnected();
      }
    }
  };

  const closeActiveSocketSilently = () => {
    socketGeneration += 1;
    if (activeSocket) {
      try {
        activeSocket.close();
      } catch {
        // Ignore close errors
      }
      activeSocket = null;
    }
  };

  const connectToRoomInternal = (
    requestedRoomCode: string | undefined,
    nextDisplayName?: string,
    nextRelayUrl?: string
  ): Promise<string> => {
    if (disposed) return Promise.resolve('');

    closeActiveSocketSilently();

    if (nextDisplayName && nextDisplayName.trim().length > 0) {
      displayName = nextDisplayName.trim();
    }
    relayUrl = nextRelayUrl?.trim() || relayUrl || defaultRelayUrl;

    const normalizedCode = requestedRoomCode?.trim()
      ? requestedRoomCode.trim().toUpperCase()
      : undefined;

    connectionState = 'connecting';
    roomCode = normalizedCode ?? null;
    livePeers = [];
    lastError = null;
    rebuildWorld();
    emitSnapshot();

    const myGeneration = socketGeneration;

    return new Promise<string>((resolve) => {
      let settled = false;
      let timeoutHandle: ReturnType<typeof globalThis.setTimeout> | null = null;

      const failGracefully = (reason: string) => {
        if (settled || myGeneration !== socketGeneration) return;
        settled = true;
        cancelTimeout(timeoutHandle);
        closeActiveSocketSilently();
        connectionState = 'offline';
        roomCode = null;
        livePeers = [];
        lastError = reason;
        rebuildWorld();
        emitSnapshot();
        resolve('');
      };

      let socket: WebSocket | RelayWebSocketLike;
      try {
        if (options.webSocketFactory) {
          socket = options.webSocketFactory(relayUrl);
        } else if (typeof globalThis.WebSocket === 'function') {
          socket = new globalThis.WebSocket(relayUrl);
        } else {
          failGracefully(
            'WebSocket is unavailable in this environment — continuing with simulated neighbors.'
          );
          return;
        }
      } catch (err) {
        const detail = err instanceof Error ? err.message : 'connection refused';
        failGracefully(
          `Could not connect to relay at ${relayUrl} (${detail}) — continuing offline.`
        );
        return;
      }

      activeSocket = socket;

      timeoutHandle = scheduleTimeout(() => {
        failGracefully(
          `Timed out connecting to relay at ${relayUrl} — continuing offline with co-focus bots.`
        );
      }, connectTimeoutMs);

      attachSocketHandlers(socket, {
        onOpen: () => {
          if (myGeneration !== socketGeneration || disposed) return;
          const joinPayload: RelayClientMessage = {
            type: 'join_room',
            ...(normalizedCode ? { roomCode: normalizedCode } : {}),
            peerId: selfPeerId,
            displayName,
            phase,
            statusLabel: getCurrentStatusLabel(),
            island: getBroadcastIsland(),
          };
          sendSocketMessage(joinPayload);
        },
        onMessage: (rawText) => {
          if (myGeneration !== socketGeneration || disposed || !rawText) return;
          let msg: RelayServerMessage;
          try {
            msg = JSON.parse(rawText) as RelayServerMessage;
          } catch {
            return;
          }

          switch (msg.type) {
            case 'room_joined': {
              cancelTimeout(timeoutHandle);
              timeoutHandle = null;
              connectionState = 'connected';
              roomCode = msg.roomCode;
              lastError = null;
              livePeers = msg.peers.filter((p) => p.peerId !== selfPeerId);
              if (msg.sharedTimer) {
                applySharedTimerState(msg.sharedTimer);
              }
              rebuildWorld();
              emitSnapshot();
              if (!settled) {
                settled = true;
                resolve(msg.roomCode);
              }
              break;
            }
            case 'room_peers_updated': {
              if (roomCode && msg.roomCode !== roomCode) break;
              livePeers = msg.peers.filter((p) => p.peerId !== selfPeerId);
              rebuildWorld();
              emitSnapshot();
              break;
            }
            case 'boat_dispatched': {
              if (msg.fromPeerId === selfPeerId) break;
              const senderNeighbor =
                currentWorld.neighbors.find((n) => n.peerId === msg.fromPeerId) ??
                currentWorld.neighbors[0];
              if (senderNeighbor) {
                idCounter += 1;
                const incomingBoat = createBoatTransit({
                  id: `boat-rx-${now()}-${idCounter}`,
                  fromPeerId: senderNeighbor.peerId,
                  toPeerId: 'home',
                  dockIndex: senderNeighbor.dockIndex,
                  nowMs: now(),
                  kind: msg.kind,
                  caption: msg.caption,
                });
                activeBoats = [...activeBoats, incomingBoat];
                rebuildWorld();
                if (msg.kind === 'celebration_lantern') {
                  emitMilestone(
                    'boat_arrival',
                    msg.caption ?? `${senderNeighbor.displayName} sent a lantern boat!`
                  );
                }
                emitSnapshot();
              }
              break;
            }
            case 'timer_synced': {
              applySharedTimerState({
                enabled: msg.enabled,
                phase: msg.phase,
                isRunning: msg.isRunning,
                remainingSeconds: msg.remainingSeconds,
                totalPhaseSeconds: msg.totalPhaseSeconds,
              });
              emitSnapshot();
              break;
            }
            case 'error': {
              if (!settled) {
                failGracefully(msg.message);
              } else {
                lastError = msg.message;
                emitSnapshot();
              }
              break;
            }
          }
        },
        onError: () => {
          if (!settled) {
            failGracefully(
              `Relay server unreachable at ${relayUrl} — staying playable with co-focus companions.`
            );
          } else if (myGeneration === socketGeneration && !disposed) {
            lastError = `Lost connection to relay at ${relayUrl}.`;
            emitSnapshot();
          }
        },
        onClose: () => {
          if (myGeneration !== socketGeneration || disposed) return;
          if (!settled) {
            failGracefully(
              `Relay connection closed (${relayUrl}) — staying playable with co-focus companions.`
            );
            return;
          }
          cancelTimeout(timeoutHandle);
          activeSocket = null;
          connectionState = 'offline';
          roomCode = null;
          livePeers = [];
          lastError = lastError ?? `Disconnected from relay (${relayUrl}).`;
          rebuildWorld();
          emitSnapshot();
        },
      });
    });
  };

  const handlePeriodicTick = () => {
    if (disposed) return;
    totalTickCount += 1;
    let worldDirty = false;
    let presenceDirty = false;

    // 1. Prune expired boats cleanly
    if (mode !== 'showcase') {
      const pruned = pruneExpiredBoats(activeBoats, currentWorld.neighbors, now());
      if (pruned.changed) {
        activeBoats = pruned.boats;
        worldDirty = true;
      }

      // 2. Spawn periodic ambient sailboat every ~18 ticks when neighbors are docked
      if (
        totalTickCount % AMBIENT_BOAT_TICK_INTERVAL === 0 &&
        currentWorld.neighbors.length > 0
      ) {
        spawnLocalBoat('ambient_sail');
        worldDirty = true;
      }
    }

    // 3. Advance Pomodoro / Deep-Work timer when running
    if (isRunning) {
      remainingSeconds = Math.max(0, remainingSeconds - 1);

      if (phase === 'focus') {
        elapsedFocusSeconds += 1;

        // Accumulate focusMinutes every 60s on home or sandbox island (never overwrite home from showcase/sandbox)
        if (elapsedFocusSeconds % 60 === 0 && (mode === 'home' || mode === 'sandbox')) {
          updateEditableIsland((island) => ({
            island: { ...island, focusMinutes: island.focusMinutes + 1 },
            added: null,
          }));
          presenceDirty = true;
        }

        // Every 180 elapsed focus seconds (3 mins), auto-sprout a 'micro' prop
        if (
          elapsedFocusSeconds % MICRO_FOCUS_SPROUT_SECONDS === 0 &&
          (mode === 'home' || mode === 'sandbox')
        ) {
          const activeTask = getActiveTask();
          const label = activeTask ? `Focusing: ${activeTask.title}` : 'Deep Focus Flow';
          const outcome = updateEditableIsland((island) =>
            sproutNextProp(island, 'micro', {
              source: 'micro_focus',
              label,
              sproutedAtIso: nowIso(),
            })
          );
          if (outcome?.added) {
            emitPropSprouted(outcome.islandId, outcome.added);
            presenceDirty = true;
          }
        }

        // Focus Pomodoro completed!
        if (remainingSeconds === 0) {
          streakCount += 1;

          if (mode === 'home' || mode === 'sandbox') {
            const activeTask = getActiveTask();
            const outcome = updateEditableIsland((island) => {
              const nextPomodoros = island.completedPomodoros + 1;
              const withCount: IslandState = {
                ...island,
                completedPomodoros: nextPomodoros,
              };
              return sproutNextProp(withCount, 'landmark', {
                source: 'pomodoro_complete',
                label: activeTask
                  ? `Focus Session #${nextPomodoros} · ${activeTask.title}`
                  : `Focus Session #${nextPomodoros}`,
                sproutedAtIso: nowIso(),
              });
            });
            if (outcome?.added) {
              emitPropSprouted(outcome.islandId, outcome.added);
            }
          } else {
            persistHomeState();
          }

          spawnLocalBoat('celebration_lantern', 'Completed Focus Pomodoro!', true);

          phase = 'break';
          syncedTotalPhaseSeconds = null;
          remainingSeconds = breakDurationMinutes * 60;
          isRunning = true;

          persistHomeState();
          broadcastPresenceIfConnected();
          broadcastTimerIfShared();
          emitMilestone('focus_complete', `Focus session complete! Streak: ${streakCount}`);
          emitSnapshot();
          return;
        }
      } else if (phase === 'break' && remainingSeconds === 0) {
        phase = 'idle';
        isRunning = false;
        syncedTotalPhaseSeconds = null;
        remainingSeconds = focusDurationMinutes * 60;
        broadcastPresenceIfConnected();
        broadcastTimerIfShared();
        emitMilestone('break_complete', 'Break complete — ready for another cozy focus block!');
        emitSnapshot();
        return;
      }

      if (presenceDirty) {
        broadcastPresenceIfConnected();
      }
      if (worldDirty) {
        rebuildWorld();
      }
      emitSnapshot();
      return;
    }

    if (worldDirty) {
      rebuildWorld();
      emitSnapshot();
    }
  };

  // Initial world assembly + initial ambient sailboat so cove is immediately alive on boot
  rebuildWorld();
  if (currentWorld.neighbors.length > 0) {
    spawnLocalBoat('ambient_sail');
  }
  mainTickTimer = globalThis.setInterval(handlePeriodicTick, tickIntervalMs);

  const api: FocusRelayAPI = {
    subscribe(callbacks: FocusRelayCallbacks): () => void {
      if (disposed) return () => {};
      subscribers.add(callbacks);
      callbacks.onSnapshot?.(buildSnapshot());
      return () => {
        subscribers.delete(callbacks);
      };
    },

    getSnapshot(): FocusRelaySnapshot {
      return buildSnapshot();
    },

    startTimer(): void {
      if (disposed) return;
      const wasRunning = isRunning;
      const prevPhase = phase;
      if (phase === 'idle') {
        phase = 'focus';
        syncedTotalPhaseSeconds = null;
        remainingSeconds = focusDurationMinutes * 60;
      }
      isRunning = true;
      if (!wasRunning && phase === 'focus') {
        emitMilestone('focus_start', 'Focus session started');
      }
      if (prevPhase !== phase) {
        broadcastPresenceIfConnected();
      }
      broadcastTimerIfShared();
      emitSnapshot();
    },

    pauseTimer(): void {
      if (disposed || !isRunning) return;
      isRunning = false;
      broadcastTimerIfShared();
      emitSnapshot();
    },

    toggleTimer(): boolean {
      if (isRunning) {
        api.pauseTimer();
      } else {
        api.startTimer();
      }
      return isRunning;
    },

    resetTimer(): void {
      if (disposed) return;
      const prevPhase = phase;
      isRunning = false;
      phase = 'idle';
      syncedTotalPhaseSeconds = null;
      remainingSeconds = focusDurationMinutes * 60;
      elapsedFocusSeconds = 0;
      if (prevPhase !== phase) {
        broadcastPresenceIfConnected();
      }
      broadcastTimerIfShared();
      emitSnapshot();
    },

    skipPhase(): void {
      if (disposed) return;
      phase = phase === 'focus' ? 'break' : 'focus';
      syncedTotalPhaseSeconds = null;
      remainingSeconds = (phase === 'break' ? breakDurationMinutes : focusDurationMinutes) * 60;
      broadcastPresenceIfConnected();
      broadcastTimerIfShared();
      emitSnapshot();
    },

    setDurations(focusMinutes: number, breakMinutes: number): void {
      if (disposed) return;
      focusDurationMinutes = Math.max(1, Math.min(180, Math.round(focusMinutes)));
      breakDurationMinutes = Math.max(1, Math.min(60, Math.round(breakMinutes)));
      syncedTotalPhaseSeconds = null;
      if (!isRunning) {
        remainingSeconds = (phase === 'break' ? breakDurationMinutes : focusDurationMinutes) * 60;
      }
      persistHomeState();
      broadcastTimerIfShared();
      emitSnapshot();
    },

    addTask(title: string): FocusTask {
      const cleanTitle = title.trim() || 'Focus Milestone';
      idCounter += 1;
      const created: FocusTask = {
        id: `task-${now()}-${idCounter}`,
        title: cleanTitle,
        completed: false,
        createdAtIso: nowIso(),
      };
      tasks = [created, ...tasks];
      if (!activeTaskId) {
        activeTaskId = created.id;
      }
      persistHomeState();
      broadcastPresenceIfConnected();
      emitSnapshot();
      return { ...created };
    },

    toggleTaskComplete(taskId: string): void {
      if (disposed) return;
      const target = tasks.find((t) => t.id === taskId);
      if (!target) return;

      const completing = !target.completed;
      let newlySprouted: { islandId: string; prop: SproutedProp } | null = null;
      let nextSproutedPropId = target.sproutedPropId;

      if (completing && !target.sproutedPropId) {
        const outcome = updateEditableIsland((island) => {
          const updatedCounts: IslandState = {
            ...island,
            completedTasks: island.completedTasks + 1,
          };
          return sproutNextProp(updatedCounts, 'landmark', {
            source: 'task_complete',
            label: `Task: ${target.title}`,
            sproutedAtIso: nowIso(),
          });
        });
        if (outcome?.added) {
          nextSproutedPropId = outcome.added.id;
          newlySprouted = { islandId: outcome.islandId, prop: outcome.added };
        }
      }

      const timestamp = nowIso();
      tasks = tasks.map((t) => {
        if (t.id !== taskId) return t;
        if (completing) {
          return {
            ...t,
            completed: true,
            completedAtIso: timestamp,
            ...(nextSproutedPropId ? { sproutedPropId: nextSproutedPropId } : {}),
          };
        }
        const { completedAtIso: _omitted, ...rest } = t;
        return {
          ...rest,
          completed: false,
        };
      });

      if (completing && activeTaskId === taskId) {
        activeTaskId = tasks.find((t) => !t.completed)?.id ?? null;
      } else if (!completing && activeTaskId === null) {
        activeTaskId = taskId;
      }

      persistHomeState();

      if (completing) {
        spawnLocalBoat('celebration_lantern', `Task: ${target.title}`, true);
        if (newlySprouted) {
          emitPropSprouted(newlySprouted.islandId, newlySprouted.prop);
        }
        emitMilestone('task_complete', `Completed "${target.title}"`);
      }

      broadcastPresenceIfConnected();
      emitSnapshot();
    },

    deleteTask(taskId: string): void {
      if (disposed) return;
      const beforeLen = tasks.length;
      tasks = tasks.filter((t) => t.id !== taskId);
      if (tasks.length === beforeLen) return;
      if (activeTaskId === taskId) {
        activeTaskId = tasks.find((t) => !t.completed)?.id ?? tasks[0]?.id ?? null;
      }
      persistHomeState();
      broadcastPresenceIfConnected();
      emitSnapshot();
    },

    setActiveTask(taskId: string | null): void {
      if (disposed) return;
      if (taskId !== null && !tasks.some((t) => t.id === taskId)) return;
      activeTaskId = taskId;
      persistHomeState();
      broadcastPresenceIfConnected();
      emitSnapshot();
    },

    recordDesktopActivityPulse(isActive: boolean): void {
      if (disposed || !desktopPulseEnabled || !isActive) return;
      activePulseCounter += 1;
      if (activePulseCounter >= DESKTOP_PULSE_SPROUT_COUNT) {
        activePulseCounter -= DESKTOP_PULSE_SPROUT_COUNT;
        if (mode === 'home' || mode === 'sandbox') {
          const activeTask = getActiveTask();
          const label = activeTask
            ? `Active Flow: ${activeTask.title}`
            : 'Desktop Activity Pulse';
          const addMinutes = !isRunning || phase !== 'focus' ? 5 : 0;
          const outcome = updateEditableIsland((island) =>
            sproutNextProp(
              { ...island, focusMinutes: island.focusMinutes + addMinutes },
              'micro',
              {
                source: 'activity_pulse',
                label,
                sproutedAtIso: nowIso(),
              }
            )
          );
          if (outcome?.added) {
            emitPropSprouted(outcome.islandId, outcome.added);
          }
          broadcastPresenceIfConnected();
          emitSnapshot();
        }
      }
    },

    setDesktopPulseEnabled(enabled: boolean): void {
      if (disposed) return;
      desktopPulseEnabled = enabled;
      if (!enabled) {
        activePulseCounter = 0;
      }
      persistHomeState();
      emitSnapshot();
    },

    triggerTimelapseBloom(count = 10): void {
      if (disposed) return;
      const total = Math.max(1, Math.min(60, Math.round(count)));

      spawnLocalBoat('celebration_lantern', 'Time-Lapse Archipelago Bloom!', true);
      emitSnapshot();

      for (let i = 0; i < total; i++) {
        const slotMod = i % 10;
        // ~70% 'micro' and ~30% 'landmark' (exact 7/3 split for default count = 10)
        const isLandmark = slotMod === 2 || slotMod === 5 || slotMod === 8;
        const category: 'micro' | 'landmark' = isLandmark ? 'landmark' : 'micro';
        const stepNumber = i + 1;

        scheduleTimeout(() => {
          const outcome = updateEditableIsland((island) =>
            sproutNextProp(island, category, {
              source: 'timelapse',
              label: `Time-Lapse Bloom #${stepNumber}`,
              sproutedAtIso: nowIso(),
            })
          );
          if (outcome?.added) {
            emitPropSprouted(outcome.islandId, outcome.added);
          }
          broadcastPresenceIfConnected();
          emitSnapshot();
        }, i * timelapseIntervalMs);
      }
    },

    setMood(nextMood: MoodId): void {
      if (disposed) return;
      if (mode === 'showcase' && showcaseWorld) {
        showcaseWorld = {
          ...showcaseWorld,
          mood: nextMood,
        };
        currentWorld = showcaseWorld;
      } else if (mode === 'sandbox') {
        sandboxMood = nextMood;
        rebuildWorld();
      } else {
        homeMood = nextMood;
        persistHomeState();
        rebuildWorld();
      }
      emitSnapshot();
    },

    setHomeBiome(biome: BiomeId): void {
      if (disposed) return;
      persistedHomeIsland = {
        ...persistedHomeIsland,
        seed: {
          ...persistedHomeIsland.seed,
          biome,
        },
      };
      persistHomeState();

      if (mode === 'sandbox' && sandboxIsland) {
        sandboxIsland = {
          ...sandboxIsland,
          seed: {
            ...sandboxIsland.seed,
            biome,
          },
        };
      }

      if (mode !== 'showcase') {
        rebuildWorld();
        broadcastPresenceIfConnected();
      }
      emitSnapshot();
    },

    switchToHomeIsland(): void {
      if (disposed) return;
      mode = 'home';
      activePresetId = null;
      showcaseWorld = null;
      rebuildWorld();
      broadcastPresenceIfConnected();
      emitSnapshot();
    },

    loadShowcasePreset(presetId: ShowcasePresetId): void {
      if (disposed) return;
      const preset = presets.find((p) => p.id === presetId) ?? presets[0]!;
      mode = 'showcase';
      activePresetId = preset.id;
      showcaseWorld = cloneWorldState(preset.world);
      currentWorld = showcaseWorld;
      emitSnapshot();
    },

    rollSandboxIsland(seedPhraseOrNumber?: string | number, biome?: BiomeId): void {
      if (disposed) return;
      let seedNumber: number;
      let customName = 'Sandbox Cove';

      if (typeof seedPhraseOrNumber === 'number' && Number.isFinite(seedPhraseOrNumber)) {
        seedNumber = seedPhraseOrNumber >>> 0;
        customName = `Sandbox Isle #${seedNumber % 10000}`;
      } else if (typeof seedPhraseOrNumber === 'string' && seedPhraseOrNumber.trim().length > 0) {
        const trimmed = seedPhraseOrNumber.trim();
        seedNumber = hashSeedPhrase(trimmed);
        customName = trimmed.slice(0, 36);
      } else {
        idCounter += 1;
        seedNumber = hashSeedPhrase(`sandbox-${now()}-${idCounter}`);
        customName = `Horizon Isle #${seedNumber % 10000}`;
      }

      const targetBiome: BiomeId =
        biome ?? sandboxIsland?.seed.biome ?? persistedHomeIsland.seed.biome;
      const generated = createInitialHomeIsland(targetBiome, seedNumber);
      sandboxIsland = {
        ...generated,
        id: `sandbox-island-${seedNumber}`,
        seed: {
          ...generated.seed,
          name: customName,
        },
      };
      sandboxMood = mode === 'sandbox' ? sandboxMood : homeMood;
      mode = 'sandbox';
      activePresetId = null;
      showcaseWorld = null;

      rebuildWorld();
      broadcastPresenceIfConnected();
      emitSnapshot();
    },

    setSimulatedNeighborCount(count: number): void {
      if (disposed) return;
      simulatedNeighborCount = Math.max(0, Math.min(4, Math.round(count)));
      persistHomeState();
      if (mode !== 'showcase') {
        rebuildWorld();
      }
      emitSnapshot();
    },

    async joinRoom(
      targetRoomCode: string,
      nextDisplayName?: string,
      nextRelayUrl?: string
    ): Promise<void> {
      const cleaned = targetRoomCode.trim();
      if (!cleaned) {
        lastError = 'Room code is required to join a room.';
        emitSnapshot();
        return;
      }
      await connectToRoomInternal(cleaned, nextDisplayName, nextRelayUrl);
    },

    async createRoom(nextDisplayName?: string, nextRelayUrl?: string): Promise<string> {
      return connectToRoomInternal(undefined, nextDisplayName, nextRelayUrl);
    },

    leaveRoom(): void {
      if (disposed) return;
      sendSocketMessage({ type: 'leave_room' });
      closeActiveSocketSilently();
      connectionState = 'offline';
      roomCode = null;
      livePeers = [];
      lastError = null;
      rebuildWorld();
      emitSnapshot();
    },

    setSharedTimerEnabled(enabled: boolean): void {
      if (disposed) return;
      sharedTimerEnabled = enabled;
      if (connectionState === 'connected') {
        sendSocketMessage({
          type: 'sync_timer',
          sharedTimerEnabled: enabled,
          phase,
          isRunning,
          remainingSeconds,
          totalPhaseSeconds: getTotalPhaseSeconds(),
        });
      }
      emitSnapshot();
    },

    sendCelebrationBoat(caption = 'Cheers across the cove!'): void {
      if (disposed) return;
      const launched = spawnLocalBoat('celebration_lantern', caption, true);
      if (launched) {
        emitMilestone('boat_arrival', caption);
      }
      emitSnapshot();
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      if (mainTickTimer !== null) {
        globalThis.clearInterval(mainTickTimer);
        mainTickTimer = null;
      }
      if (bridgeRampTimer !== null) {
        globalThis.clearInterval(bridgeRampTimer);
        bridgeRampTimer = null;
      }
      for (const handle of pendingTimeouts) {
        globalThis.clearTimeout(handle);
      }
      pendingTimeouts.clear();
      sendSocketMessage({ type: 'leave_room' });
      closeActiveSocketSilently();
      subscribers.clear();
    },
  };

  return api;
}
