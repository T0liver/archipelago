import {
  sproutNextProp,
  type BiomeId,
  type FocusPhase,
  type IslandState,
  type NeighborIslandPresence,
  type PropKind,
} from '@archipelago/schema';

export type UndockedNeighborPresence = Omit<NeighborIslandPresence, 'dockIndex'>;

interface CompanionPersonaSpec {
  peerId: string;
  displayName: string;
  islandId: string;
  islandName: string;
  biome: BiomeId;
  seedNumber: number;
  focusMinutes: number;
  completedPomodoros: number;
  completedTasks: number;
  defaultPhase: FocusPhase;
  focusStatuses: readonly string[];
  breakStatus: string;
  recipe: readonly { category: 'micro' | 'landmark' | PropKind; label: string }[];
}

const COMPANION_SPECS: readonly CompanionPersonaSpec[] = [
  {
    peerId: 'sim-mika',
    displayName: 'Mika',
    islandId: 'sim-island-mika',
    islandName: "Mika's Sakura Cove",
    biome: 'sakura',
    seedNumber: 229401,
    focusMinutes: 175,
    completedPomodoros: 7,
    completedTasks: 4,
    defaultPhase: 'focus',
    focusStatuses: [
      'Sketching cozy cottage silhouettes',
      'Voicing koto & kalimba rain chords',
      'Planting hilltop blossom lanterns',
    ],
    breakStatus: 'Sipping matcha under the blossom eaves',
    recipe: [
      { category: 'pier', label: 'Sakura Harbor Pier' },
      { category: 'shrine', label: 'Task: Plant hilltop torii shrine' },
      { category: 'cottage', label: 'Task: Illustrate tea cottage roof tiles' },
      { category: 'tree', label: 'Morning Blossom Block' },
      { category: 'shrub_flower', label: 'Petal Terrace Walk' },
      { category: 'lantern', label: 'Twilight Shrine Lantern' },
      { category: 'tree', label: 'Deep Sketching Session' },
      { category: 'campfire', label: 'Evening Study Hearth' },
    ],
  },
  {
    peerId: 'sim-soren',
    displayName: 'Soren',
    islandId: 'sim-island-soren',
    islandName: "Soren's Fjord Keep",
    biome: 'fjord',
    seedNumber: 883109,
    focusMinutes: 210,
    completedPomodoros: 8,
    completedTasks: 5,
    defaultPhase: 'focus',
    focusStatuses: [
      'Optimizing Rust window bounds',
      'Tuning northern aurora reflections',
      'Testing multi-island frame pacing',
    ],
    breakStatus: 'Warming coffee beside the fjord beacon',
    recipe: [
      { category: 'pier', label: 'Fjord Timber Pier' },
      { category: 'lighthouse', label: 'Task: Light coastal beacon tower' },
      { category: 'cottage', label: 'Task: Build A-frame hearth cabin' },
      { category: 'tree', label: 'Frost Spruce Grove' },
      { category: 'lantern', label: 'Harbor Watch Lantern' },
      { category: 'campfire', label: 'Fjord Lookout Fire' },
      { category: 'tree', label: 'Systems Focus Session' },
      { category: 'windmill', label: 'Task: Raise cliffside wind mill' },
    ],
  },
  {
    peerId: 'sim-koa',
    displayName: 'Koa',
    islandId: 'sim-island-koa',
    islandName: "Koa's Coral Atoll",
    biome: 'tropical',
    seedNumber: 551903,
    focusMinutes: 150,
    completedPomodoros: 6,
    completedTasks: 4,
    defaultPhase: 'focus',
    focusStatuses: [
      'Mixing marimba & ocean surf stems',
      'Sculpting turquoise lagoon caustics',
      'Rigging lantern sailboat swells',
    ],
    breakStatus: 'Watching reef ripples from the pier',
    recipe: [
      { category: 'pier', label: 'Bamboo Lagoon Pier' },
      { category: 'cottage', label: 'Task: Thatch coastal studio cabana' },
      { category: 'windmill', label: 'Task: Tune trade-wind sail wheel' },
      { category: 'tree', label: 'Coconut Palm Terrace' },
      { category: 'shrub_flower', label: 'Hibiscus Shore Bloom' },
      { category: 'lantern', label: 'Lagoon Cove Lantern' },
      { category: 'tree', label: 'Afternoon Audio Flow' },
    ],
  },
  {
    peerId: 'sim-linnea',
    displayName: 'Linnea',
    islandId: 'sim-island-linnea',
    islandName: "Linnea's Pine Point",
    biome: 'pine',
    seedNumber: 412877,
    focusMinutes: 130,
    completedPomodoros: 5,
    completedTasks: 3,
    defaultPhase: 'break',
    focusStatuses: [
      'Writing architecture field notes',
      'Polishing Polaroid postcard typography',
      'Stringing harbor bridge lanterns',
    ],
    breakStatus: 'Tea break by the pine harbor pier',
    recipe: [
      { category: 'pier', label: 'Pine Point Pier' },
      { category: 'cottage', label: 'Task: Draft cozy cove study' },
      { category: 'windmill', label: 'Task: Assemble timber ridge mill' },
      { category: 'tree', label: 'Old-Growth Pine Stand' },
      { category: 'campfire', label: 'Cove Clearing Campfire' },
      { category: 'shrub_flower', label: 'Meadow Fern Patch' },
      { category: 'lantern', label: 'Pierhead Lantern' },
    ],
  },
];

const cachedCompanionIslands = new Map<string, IslandState>();

function getCompanionBaseIsland(spec: CompanionPersonaSpec): IslandState {
  const cached = cachedCompanionIslands.get(spec.peerId);
  if (cached) return cached;

  let island: IslandState = {
    id: spec.islandId,
    seed: {
      seed: spec.seedNumber >>> 0,
      name: spec.islandName,
      biome: spec.biome,
    },
    focusMinutes: spec.focusMinutes,
    completedPomodoros: spec.completedPomodoros,
    completedTasks: spec.completedTasks,
    props: [],
  };

  for (const item of spec.recipe) {
    const res = sproutNextProp(island, item.category, {
      source: item.label.startsWith('Task:') ? 'task_complete' : 'preset',
      label: item.label,
      sproutedAtIso: '2026-11-30T08:30:00.000Z',
    });
    island = res.island;
  }

  cachedCompanionIslands.set(spec.peerId, island);
  return island;
}

/**
 * Returns up to `count` (clamped 0..4) deterministic simulated co-focus companions
 * across sakura, fjord, tropical, and pine biomes.
 */
export function buildSimulatedNeighbors(
  count: number,
  cycleStep = 0
): UndockedNeighborPresence[] {
  const clamped = Math.max(0, Math.min(4, Math.round(count)));
  const result: UndockedNeighborPresence[] = [];

  for (let i = 0; i < clamped; i++) {
    const spec = COMPANION_SPECS[i]!;
    const island = getCompanionBaseIsland(spec);
    // Gentle deterministic rotation of focus/break status every several minutes
    const slotWindow = (cycleStep + i * 2) % 7;
    const isBreakWindow = spec.defaultPhase === 'break' ? slotWindow % 3 === 0 : slotWindow === 6;
    const phase: FocusPhase = isBreakWindow ? 'break' : 'focus';
    const statusLabel =
      phase === 'break'
        ? spec.breakStatus
        : spec.focusStatuses[(cycleStep + i) % spec.focusStatuses.length]!;

    result.push({
      peerId: spec.peerId,
      displayName: spec.displayName,
      isSimulated: true,
      phase,
      statusLabel,
      island,
    });
  }

  return result;
}
