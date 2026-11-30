import {
  createInitialHomeIsland,
  type BiomeId,
  type FocusTask,
  type IslandState,
  type MoodId,
  type SchemaVersion,
} from '@archipelago/schema';

export const PERSISTENCE_STORAGE_KEY = 'archipelago.state.v1';

const VALID_BIOMES: ReadonlySet<BiomeId> = new Set(['pine', 'sakura', 'tropical', 'fjord']);
const VALID_MOODS: ReadonlySet<MoodId> = new Set([
  'golden_hour',
  'starry_night',
  'cozy_rain',
  'aurora',
]);

export interface PersistedFocusStateV1 {
  schemaVersion: SchemaVersion;
  homeIsland: IslandState;
  tasks: FocusTask[];
  mood: MoodId;
  streakCount: number;
  focusDurationMinutes: number;
  breakDurationMinutes: number;
  simulatedNeighborCount: number;
  desktopPulseEnabled: boolean;
  activeTaskId: string | null;
}

/**
 * Creates a standard browser-compatible in-memory Storage implementation.
 * Used automatically when globalThis.localStorage is unavailable (SSR, Node, Vitest)
 * and exposed for deterministic unit testing.
 */
export function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length(): number {
      return store.size;
    },
    clear(): void {
      store.clear();
    },
    getItem(key: string): string | null {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number): string | null {
      if (index < 0 || index >= store.size) return null;
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string): void {
      store.delete(key);
    },
    setItem(key: string, value: string): void {
      store.set(key, String(value));
    },
  };
}

let sharedFallbackMemoryStorage: Storage | null = null;

function getFallbackMemoryStorage(): Storage {
  if (!sharedFallbackMemoryStorage) {
    sharedFallbackMemoryStorage = createMemoryStorage();
  }
  return sharedFallbackMemoryStorage;
}

/**
 * Safely resolves browser localStorage or falls back to in-memory Storage.
 * Guards against Node 22+'s uninitialized localStorage getter throwing SecurityError.
 */
export function resolveSafeStorage(explicitStorage?: Storage): Storage {
  if (explicitStorage) {
    return explicitStorage;
  }
  try {
    const candidate = globalThis.localStorage;
    if (
      candidate &&
      typeof candidate.getItem === 'function' &&
      typeof candidate.setItem === 'function'
    ) {
      // Probe read access in case browser privacy settings or Node flags throw on access
      candidate.getItem('__archipelago_storage_probe__');
      return candidate;
    }
  } catch {
    // Fall through to in-memory storage
  }
  return getFallbackMemoryStorage();
}

export function createStarterTasks(nowIso = '2026-11-30T09:00:00.000Z'): FocusTask[] {
  return [
    {
      id: 'starter-task-1',
      title: 'Take a deep breath & start a focus block',
      completed: false,
      createdAtIso: nowIso,
    },
    {
      id: 'starter-task-2',
      title: "Ship today's main milestone",
      completed: false,
      createdAtIso: nowIso,
    },
    {
      id: 'starter-task-3',
      title: 'Send a lantern boat across the cove',
      completed: false,
      createdAtIso: nowIso,
    },
  ];
}

export function createDefaultPersistedState(nowIso?: string): PersistedFocusStateV1 {
  const tasks = createStarterTasks(nowIso);
  return {
    schemaVersion: '1.0',
    homeIsland: createInitialHomeIsland('pine', 20261130),
    tasks,
    mood: 'golden_hour',
    streakCount: 1,
    focusDurationMinutes: 25,
    breakDurationMinutes: 5,
    simulatedNeighborCount: 2,
    desktopPulseEnabled: false,
    activeTaskId: tasks[0]?.id ?? null,
  };
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function isValidIslandState(raw: unknown): raw is IslandState {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Partial<IslandState>;
  if (typeof candidate.id !== 'string' || !candidate.seed || typeof candidate.seed !== 'object') {
    return false;
  }
  const seed = candidate.seed as Partial<IslandState['seed']>;
  return (
    typeof seed.seed === 'number' &&
    Number.isFinite(seed.seed) &&
    typeof seed.name === 'string' &&
    typeof seed.biome === 'string' &&
    VALID_BIOMES.has(seed.biome as BiomeId) &&
    Array.isArray(candidate.props)
  );
}

function sanitizeTasks(raw: unknown, fallback: FocusTask[]): FocusTask[] {
  if (!Array.isArray(raw)) return fallback;
  const valid: FocusTask[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const t = item as Partial<FocusTask>;
    if (typeof t.id !== 'string' || typeof t.title !== 'string') continue;
    valid.push({
      id: t.id,
      title: t.title,
      completed: Boolean(t.completed),
      createdAtIso: typeof t.createdAtIso === 'string' ? t.createdAtIso : '2026-11-30T09:00:00.000Z',
      ...(typeof t.completedAtIso === 'string' ? { completedAtIso: t.completedAtIso } : {}),
      ...(typeof t.sproutedPropId === 'string' ? { sproutedPropId: t.sproutedPropId } : {}),
    });
  }
  return valid;
}

export function loadPersistedState(storage: Storage, nowIso?: string): PersistedFocusStateV1 {
  const defaults = createDefaultPersistedState(nowIso);
  try {
    const rawJson = storage.getItem(PERSISTENCE_STORAGE_KEY);
    if (!rawJson) {
      savePersistedState(storage, defaults);
      return defaults;
    }

    const parsed = JSON.parse(rawJson) as Partial<PersistedFocusStateV1>;
    if (!parsed || typeof parsed !== 'object') {
      return defaults;
    }

    const homeIsland = isValidIslandState(parsed.homeIsland)
      ? {
          ...parsed.homeIsland,
          focusMinutes: clampInt(parsed.homeIsland.focusMinutes, 0, 1_000_000, 0),
          completedPomodoros: clampInt(parsed.homeIsland.completedPomodoros, 0, 1_000_000, 0),
          completedTasks: clampInt(parsed.homeIsland.completedTasks, 0, 1_000_000, 0),
          props: [...parsed.homeIsland.props],
        }
      : defaults.homeIsland;

    const tasks = sanitizeTasks(parsed.tasks, defaults.tasks);
    const mood: MoodId =
      typeof parsed.mood === 'string' && VALID_MOODS.has(parsed.mood as MoodId)
        ? (parsed.mood as MoodId)
        : defaults.mood;

    const activeTaskId =
      parsed.activeTaskId === null
        ? null
        : typeof parsed.activeTaskId === 'string' && tasks.some((t) => t.id === parsed.activeTaskId)
          ? parsed.activeTaskId
          : (tasks.find((t) => !t.completed)?.id ?? tasks[0]?.id ?? null);

    return {
      schemaVersion: '1.0',
      homeIsland,
      tasks,
      mood,
      streakCount: clampInt(parsed.streakCount, 0, 1_000_000, defaults.streakCount),
      focusDurationMinutes: clampInt(
        parsed.focusDurationMinutes,
        1,
        180,
        defaults.focusDurationMinutes
      ),
      breakDurationMinutes: clampInt(
        parsed.breakDurationMinutes,
        1,
        60,
        defaults.breakDurationMinutes
      ),
      simulatedNeighborCount: clampInt(
        parsed.simulatedNeighborCount,
        0,
        4,
        defaults.simulatedNeighborCount
      ),
      desktopPulseEnabled:
        typeof parsed.desktopPulseEnabled === 'boolean'
          ? parsed.desktopPulseEnabled
          : defaults.desktopPulseEnabled,
      activeTaskId,
    };
  } catch {
    return defaults;
  }
}

export function savePersistedState(storage: Storage, state: PersistedFocusStateV1): void {
  try {
    storage.setItem(PERSISTENCE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-mode write errors safely
  }
}
