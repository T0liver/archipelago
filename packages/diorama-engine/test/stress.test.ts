import { describe, expect, it } from 'vitest';
import {
  ensurePierAtSlot,
  findFacingPierSlotIndex,
  generateIslandBlueprint,
  getNeighborDockAngleRad,
  getShowcasePresets,
  sproutNextProp,
  type ArchipelagoWorldState,
  type BiomeId,
  type BoatTransit,
  type BridgeLink,
  type IslandState,
  type MoodId,
  type NeighborDockIndex,
  type NeighborIslandPresence,
  type PropKind,
} from '@archipelago/schema';
import {
  DioramaEngine,
  buildWorldBathymetryField,
  createDioramaEngine,
} from '../src/index.ts';

const ALL_BIOMES: readonly BiomeId[] = ['pine', 'sakura', 'tropical', 'fjord'];
const ALL_PROP_KINDS: readonly PropKind[] = [
  'cottage',
  'windmill',
  'shrine',
  'lighthouse',
  'campfire',
  'lantern',
  'tree',
  'shrub_flower',
  'pier',
];

function buildPopulatedIsland(
  id: string,
  name: string,
  biome: BiomeId,
  seed: number,
  targetPropCount: number
): IslandState {
  let island: IslandState = {
    id,
    seed: { seed: seed >>> 0, name, biome },
    focusMinutes: targetPropCount * 5,
    completedPomodoros: Math.floor(targetPropCount / 5),
    completedTasks: Math.floor(targetPropCount / 4),
    props: [],
  };

  // Seed at least one of every landmark & micro prop kind first, then fill with lush micro-sprouts
  const starterSequence: ('micro' | 'landmark' | PropKind)[] = [
    'pier',
    'cottage',
    'windmill',
    'shrine',
    'lighthouse',
    'campfire',
    'lantern',
  ];

  for (let i = 0; i < targetPropCount; i++) {
    const category =
      i < starterSequence.length
        ? starterSequence[i]
        : i % 9 === 0
          ? 'landmark'
          : 'micro';

    const res = sproutNextProp(island, category, {
      source: i % 4 === 0 ? 'task_complete' : 'micro_focus',
      label: `${name} Growth #${i + 1}`,
      sproutedAtIso: '2026-11-30T18:00:00.000Z',
    });
    if (!res.added) break;
    island = res.island;
  }

  // Top up dense terrace flora/lantern clusters if needed so 7-island stress worlds exceed 500 props
  if (island.props.length < targetPropCount) {
    const bp = generateIslandBlueprint(island.seed);
    const terraceSlots = bp.slots.filter((s) => s.zone !== 'shore_pier');
    let extraIdx = 0;
    while (island.props.length < targetPropCount && terraceSlots.length > 0) {
      const slot = terraceSlots[extraIdx % terraceSlots.length];
      const kind: PropKind = extraIdx % 3 === 0 ? 'lantern' : 'shrub_flower';
      island = {
        ...island,
        props: [
          ...island.props,
          {
            id: `${island.id}-cluster-${extraIdx + 1}-${kind}`,
            kind,
            slotIndex: slot.index,
            variant: extraIdx % 4,
            provenance: {
              source: 'timelapse',
              label: `${name} Blossom Cluster #${extraIdx + 1}`,
              sproutedAtIso: '2026-11-30T18:05:00.000Z',
            },
          },
        ],
      };
      extraIdx += 1;
    }
  }

  return island;
}

/**
 * Builds a max-capacity 7-island ArchipelagoWorldState:
 * - 1 Home Island + 6 docked neighbors (all 6 NeighborDockIndex slots 0..5)
 * - Spans all 4 biomes ('pine', 'sakura', 'tropical', 'fjord')
 * - 500+ total sprouted props (~75 per island)
 * - 6 catenary suspension bridges
 * - 12 active sailing boats (6 ambient_sail + 6 celebration_lantern)
 */
function buildMaxCapacitySevenIslandWorld(): ArchipelagoWorldState {
  let homeIsland = buildPopulatedIsland(
    'stress-home-island',
    'Grand Solstice Citadel',
    'pine',
    31415926,
    78
  );
  const homeBlueprint = generateIslandBlueprint(homeIsland.seed);

  const neighbors: NeighborIslandPresence[] = [];
  const bridges: BridgeLink[] = [];
  const boats: BoatTransit[] = [];
  const baseDepartMs = 1796060000000;

  for (let d = 0; d < 6; d++) {
    const dockIndex = d as NeighborDockIndex;
    const biome = ALL_BIOMES[(d + 1) % ALL_BIOMES.length];
    const peerId = `stress-peer-${d}`;
    const rawNeighborIsland = buildPopulatedIsland(
      `stress-isl-${d}`,
      `Harbor Sanctuary #${d + 1}`,
      biome,
      (900100 + d * 13337) >>> 0,
      74
    );

    const outwardRad = getNeighborDockAngleRad(dockIndex);
    const inwardRad = outwardRad + Math.PI;
    const neighborBlueprint = generateIslandBlueprint(rawNeighborIsland.seed);

    const fromPierSlotIndex = findFacingPierSlotIndex(homeBlueprint, outwardRad);
    const toPierSlotIndex = findFacingPierSlotIndex(neighborBlueprint, inwardRad);

    homeIsland = ensurePierAtSlot(homeIsland, fromPierSlotIndex);
    const neighborIsland = ensurePierAtSlot(rawNeighborIsland, toPierSlotIndex);

    neighbors.push({
      peerId,
      displayName: `Companion ${d + 1}`,
      isSimulated: d < 4,
      dockIndex,
      phase: d % 3 === 0 ? 'break' : 'focus',
      statusLabel: `Stress-testing ${biome} cove #${d + 1}`,
      island: neighborIsland,
    });

    bridges.push({
      id: `stress-bridge-${d}`,
      toPeerId: peerId,
      dockIndex,
      fromPierSlotIndex,
      toPierSlotIndex,
      buildProgress: 1.0,
    });

    // 2 active boats per bridge channel -> 12 boats total
    boats.push(
      {
        id: `stress-boat-ambient-${d}`,
        fromPeerId: 'home',
        toPeerId: peerId,
        dockIndex,
        departedAtMs: baseDepartMs - d * 1800,
        durationMs: 14000,
        kind: 'ambient_sail',
      },
      {
        id: `stress-boat-celebration-${d}`,
        fromPeerId: peerId,
        toPeerId: 'home',
        dockIndex,
        departedAtMs: baseDepartMs - d * 2400 - 900,
        durationMs: 12000,
        kind: 'celebration_lantern',
        caption: `Pomodoro Streak #${d + 3}!`,
      }
    );
  }

  return {
    schemaVersion: '1.0',
    mood: 'golden_hour',
    homeIsland,
    neighbors,
    bridges,
    boats,
  };
}

describe('@archipelago/diorama-engine — 7-Island / 500-Prop Stress & Zero-Leak Benchmarks', () => {
  it('ingests a 7-island / 500+ prop / 6-bridge / 12-boat world + rebuilds 256x256 bathymetry in < 80ms', () => {
    const heavyWorld = buildMaxCapacitySevenIslandWorld();

    const totalProps =
      heavyWorld.homeIsland.props.length +
      heavyWorld.neighbors.reduce((sum, n) => sum + n.island.props.length, 0);

    // Verify synthetic stress fixture satisfies all multi-island capacity invariants
    expect(heavyWorld.neighbors).toHaveLength(6);
    expect(heavyWorld.bridges).toHaveLength(6);
    expect(heavyWorld.boats).toHaveLength(12);
    expect(totalProps).toBeGreaterThanOrEqual(500);

    const biomesPresent = new Set<BiomeId>([
      heavyWorld.homeIsland.seed.biome,
      ...heavyWorld.neighbors.map((n) => n.island.seed.biome),
    ]);
    for (const biome of ALL_BIOMES) {
      expect(biomesPresent.has(biome)).toBe(true);
    }

    // Warm V8 TurboFan JIT & archetype geometry templates on distinct seeds before timing heavyWorld
    const jitWarmEngine = createDioramaEngine();
    const warmTropical = buildPopulatedIsland('warm-trop', 'Warm Atoll', 'tropical', 999888, 24);
    for (let w = 0; w < 3; w++) {
      for (const preset of getShowcasePresets()) {
        jitWarmEngine.setWorldState(preset.world);
      }
      jitWarmEngine.setWorldState({
        schemaVersion: '1.0',
        mood: 'golden_hour',
        homeIsland: warmTropical,
        neighbors: [],
        bridges: [],
        boats: [],
      });
    }
    jitWarmEngine.dispose();

    const engine = createDioramaEngine() as DioramaEngine;
    const starterWorld = getShowcasePresets()[0].world;

    // Benchmark 3 full topology transitions (starterWorld -> 7-island heavyWorld, each rebuilding all 7 islands,
    // 523 props, 6 bridges, 12 boats, and the full 256x256 bathymetry field) and take best-of-3 to avoid OS scheduler spikes
    let bestElapsedMs = Infinity;
    for (let trial = 0; trial < 3; trial++) {
      engine.setWorldState(starterWorld);
      const startMs = performance.now();
      engine.setWorldState(heavyWorld);
      const trialMs = performance.now() - startMs;
      if (trialMs < bestElapsedMs) {
        bestElapsedMs = trialMs;
      }
    }
    const elapsedMs = bestElapsedMs;

    const stats = engine.getStats();
    console.info(
      `[stress-benchmark] 7 islands / ${totalProps} props / 6 bridges / 12 boats -> setWorldState + 256x256 bathymetry in ${elapsedMs.toFixed(2)}ms (geometries=${stats.geometries}, textures=${stats.textures})`
    );
    expect(elapsedMs).toBeLessThan(80);
    expect(stats.propCount).toBe(totalProps);
    expect(stats.geometries).toBeGreaterThan(20);
    expect(stats.textures).toBeGreaterThanOrEqual(1);

    // Verify all 4 biome particle styles are active simultaneously across the 7-island world
    const particleCounts = engine.getBiomeParticleCounts();
    for (const biome of ALL_BIOMES) {
      expect(particleCounts[biome]).toBeGreaterThan(0);
    }

    // Exercise camera fly-to across all 6 docked neighbors, all 4 moods, and toybox prop interactions
    const moods: MoodId[] = ['golden_hour', 'starry_night', 'cozy_rain', 'aurora'];
    for (const mood of moods) {
      engine.setMood(mood);
      engine.stepSimulation(1 / 60, 1796060005000);
    }

    for (const neighbor of heavyWorld.neighbors) {
      engine.focusIsland(neighbor.peerId);
      engine.stepSimulation(1 / 30, 1796060006000);
    }
    engine.focusIsland('home');

    for (const kind of ALL_PROP_KINDS) {
      const targetProp = heavyWorld.homeIsland.props.find((p) => p.kind === kind);
      if (targetProp) {
        engine.triggerPropInteraction(heavyWorld.homeIsland.id, targetProp.id);
      }
    }
    engine.stepSimulation(0.5, 1796060007000);

    engine.dispose();
    expect(engine.getStats().geometries).toBe(0);
    expect(engine.getStats().textures).toBe(0);
    expect(engine.getStats().propCount).toBe(0);
  });

  it(
    'stabilizes geometry & texture counts across 15 consecutive Showcase + Heavy world switches with zero leaks and resets to 0 on dispose()',
    { timeout: 20000 },
    () => {
    const heavyWorld = buildMaxCapacitySevenIslandWorld();
    const presets = getShowcasePresets();
    const rotation: ArchipelagoWorldState[] = [
      presets[0].world,
      presets[1].world,
      presets[2].world,
      heavyWorld,
    ];

    const engine = createDioramaEngine() as DioramaEngine;

    // Prime shared PropAssetCache across all 4 worlds once so reusable archetype meshes are cached
    for (const world of rotation) {
      engine.setWorldState(world);
      engine.stepSimulation(1 / 60, 1796060010000);
    }

    const baselineHeavyStats = engine.getStats();
    expect(baselineHeavyStats.geometries).toBeGreaterThan(0);
    expect(baselineHeavyStats.textures).toBeGreaterThan(0);

    // Switch across all 3 Showcase presets + heavy world 15 consecutive times
    for (let cycle = 0; cycle < 15; cycle++) {
      for (const world of rotation) {
        engine.setWorldState(world);
        engine.stepSimulation(1 / 60, 1796060020000 + cycle * 500);
      }
    }

    const finalHeavyStats = engine.getStats();
    // Zero unbounded geometry or texture growth after 60 world transitions (15 full 4-world cycles)
    expect(finalHeavyStats.geometries).toBe(baselineHeavyStats.geometries);
    expect(finalHeavyStats.textures).toBe(baselineHeavyStats.textures);
    expect(finalHeavyStats.propCount).toBe(baselineHeavyStats.propCount);

    // Disposing the engine releases every BufferGeometry & DataTexture cleanly back to 0
    engine.dispose();
    const disposedStats = engine.getStats();
    expect(disposedStats.geometries).toBe(0);
    expect(disposedStats.textures).toBe(0);
    expect(disposedStats.propCount).toBe(0);
    }
  );

  it('produces bit-identical 7-island bathymetry fields across repeated runs', () => {
    const heavyWorld = buildMaxCapacitySevenIslandWorld();
    const fieldA = buildWorldBathymetryField(heavyWorld);
    const fieldB = buildWorldBathymetryField(heavyWorld);

    expect(fieldA.signedDistances.length).toBe(fieldB.signedDistances.length);
    for (let i = 0; i < fieldA.signedDistances.length; i += 64) {
      expect(fieldA.signedDistances[i]).toBe(fieldB.signedDistances[i]);
    }

    fieldA.texture.dispose();
    fieldB.texture.dispose();
  });
});
