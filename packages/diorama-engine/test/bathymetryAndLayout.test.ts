import { describe, expect, it } from 'vitest';
import {
  HEX_CELL_RADIUS,
  createInitialHomeIsland,
  generateIslandBlueprint,
  getNeighborWorldCenter,
  getShowcasePresets,
  sproutNextProp,
  type ArchipelagoWorldState,
  type MoodId,
  type PropKind,
} from '@archipelago/schema';
import {
  BATHYMETRY_HALF_EXTENT,
  BATHYMETRY_RESOLUTION,
  DioramaEngine,
  buildMergedIslandTerrainGeometries,
  buildWorldBathymetryField,
  computeCatenaryBridgeCurve,
  createDioramaEngine,
  mapPropKindToToyboxCue,
  pointyHexSignedDistance2D,
  stepUnderdampedSpring,
} from '../src/index.ts';

describe('@archipelago/diorama-engine — Bathymetry, Springs, Bridges & Headless Lifecycle', () => {
  it('computes exact 2D pointy-Z hexagon signed distances (negative inside, zero on shore, positive outside)', () => {
    const R = HEX_CELL_RADIUS;
    const inradius = (R * Math.sqrt(3)) / 2;

    // Center is inside (-inradius)
    expect(pointyHexSignedDistance2D(0, 0, R)).toBeCloseTo(-inradius, 5);

    // Right vertical edge midpoint (+inradius, 0) and top vertex (0, +R) lie right on the boundary (sd = 0)
    expect(pointyHexSignedDistance2D(inradius, 0, R)).toBeCloseTo(0, 5);
    expect(pointyHexSignedDistance2D(0, R, R)).toBeCloseTo(0, 5);

    // 2.5 world units straight east of vertical edge -> exact Euclidean distance 2.5
    expect(pointyHexSignedDistance2D(inradius + 2.5, 0, R)).toBeCloseTo(2.5, 5);

    // 3.0 world units straight north of top vertex -> exact Euclidean distance 3.0
    expect(pointyHexSignedDistance2D(0, R + 3.0, R)).toBeCloseTo(3.0, 5);
  });

  it('rasters a 256x256 world-space bathymetry field with negative land interior, ~0 shoreline, and monotonic open ocean', () => {
    const preset = getShowcasePresets()[0]; // grand_harbor (home + 2 docked neighbors at dock 0 & 2)
    const field = buildWorldBathymetryField(preset.world);

    expect(field.resolution).toBe(BATHYMETRY_RESOLUTION);
    expect(field.halfExtent).toBe(BATHYMETRY_HALF_EXTENT);
    expect(field.signedDistances.length).toBe(256 * 256);
    expect(field.texture.image.width).toBe(256);
    expect(field.texture.image.height).toBe(256);

    // Home island center at (0, 0) is dry land (negative signed distance)
    expect(field.sampleSignedDistance(0, 0)).toBeLessThan(-0.2);

    // Docked neighbor island centers are also negative (dry land)
    for (const neighbor of preset.world.neighbors) {
      const center = getNeighborWorldCenter(neighbor.dockIndex);
      expect(field.sampleSignedDistance(center.x, center.z)).toBeLessThan(-0.2);
    }

    // Ray marching south from the southernmost coastline cell (dock 4 = 270 deg is unoccupied in grand_harbor):
    // Verify ~0 shoreline crossing and monotonic positive growth out into open ocean
    const blueprint = generateIslandBlueprint(preset.world.homeIsland.seed);
    const southCell = blueprint.cells.reduce((best, c) => (c.localZ < best.localZ ? c : best));
    const shoreZ = southCell.localZ - HEX_CELL_RADIUS;

    const atShoreVertex = field.sampleSignedDistance(southCell.localX, shoreZ);
    const nearShoreWater = field.sampleSignedDistance(southCell.localX, shoreZ - 0.45);
    const midLagoonWater = field.sampleSignedDistance(southCell.localX, shoreZ - 3.5);
    const deepOceanWater = field.sampleSignedDistance(southCell.localX, shoreZ - 14.0);

    expect(Math.abs(atShoreVertex)).toBeLessThan(0.35);
    expect(nearShoreWater).toBeGreaterThan(0.15);
    expect(nearShoreWater).toBeLessThan(0.85);
    expect(midLagoonWater).toBeGreaterThan(nearShoreWater + 2.0);
    expect(deepOceanWater).toBeGreaterThan(midLagoonWater + 8.0);
  });

  it('animates underdamped bouncy spring emergence with cozy overshoot and exact convergence to 1.0', () => {
    let state = { value: 0.01, velocity: 0 };
    let peak = 0;

    for (let step = 0; step < 150; step++) {
      state = stepUnderdampedSpring(state, 1.0, 1 / 60, 14.5, 0.56);
      if (state.value > peak) peak = state.value;
    }

    // Should overshoot 1.0 (~1.12) before settling cleanly at 1.0
    expect(peak).toBeGreaterThan(1.05);
    expect(peak).toBeLessThan(1.3);
    expect(state.value).toBeCloseTo(1.0, 4);
    expect(state.velocity).toBeCloseTo(0, 3);
  });

  it('generates sagging catenary bridge curves pinned at pier anchors with normalized tangents', () => {
    const start = { x: 8.5, y: 1.85, z: 4.9 };
    const end = { x: 24.2, y: 1.95, z: 14.0 };

    const curve = computeCatenaryBridgeCurve(start, end, 32, 0.85, 2.4, 0.2);
    expect(curve.points).toHaveLength(33);
    expect(curve.tangents).toHaveLength(33);
    expect(curve.spanLength).toBeGreaterThan(15);

    // Endpoints remain strictly pinned even when cross-wind sway > 0
    expect(curve.points[0].x).toBeCloseTo(start.x, 5);
    expect(curve.points[0].y).toBeCloseTo(start.y, 5);
    expect(curve.points[0].z).toBeCloseTo(start.z, 5);

    const last = curve.points[curve.points.length - 1];
    expect(last.x).toBeCloseTo(end.x, 5);
    expect(last.y).toBeCloseTo(end.y, 5);
    expect(last.z).toBeCloseTo(end.z, 5);

    // Midspan sags below chord midpoint by `sag` while staying safely above y = 0 ocean surface
    const mid = curve.points[16];
    const chordMidY = (start.y + end.y) * 0.5;
    expect(mid.y).toBeCloseTo(chordMidY - 0.85, 4);
    expect(mid.y).toBeGreaterThan(0.8);

    // All tangents are unit length
    for (const t of curve.tangents) {
      expect(Math.hypot(t.x, t.y, t.z)).toBeCloseTo(1.0, 4);
    }
  });

  it('builds merged chamfered terrain geometries for all 4 biomes and maps all 9 PropKinds to ToyboxCues', () => {
    const biomes = ['pine', 'sakura', 'tropical', 'fjord'] as const;
    for (const biome of biomes) {
      const bp = generateIslandBlueprint({ seed: 12345, name: `${biome} test`, biome });
      const { cliffGeometry, capGeometry } = buildMergedIslandTerrainGeometries(bp);
      expect(cliffGeometry.getAttribute('position').count).toBeGreaterThan(300);
      expect(capGeometry.getAttribute('position').count).toBeGreaterThan(300);
      expect(capGeometry.getAttribute('color').count).toBe(
        capGeometry.getAttribute('position').count
      );
      cliffGeometry.dispose();
      capGeometry.dispose();
    }

    const allPropKinds: PropKind[] = [
      'tree',
      'shrub_flower',
      'lantern',
      'campfire',
      'pier',
      'cottage',
      'windmill',
      'shrine',
      'lighthouse',
    ];
    for (const kind of allPropKinds) {
      expect(mapPropKindToToyboxCue(kind)).toBeTruthy();
    }
  });

  it('supports full headless DioramaEngine lifecycle across presets, moods, spring sprouting, camera modes, and dispose()', () => {
    const engine = createDioramaEngine() as DioramaEngine;
    expect(engine.getWorldState()).toBeNull();
    expect(engine.getCanvas()).toBeNull();

    const presets = getShowcasePresets();
    for (const preset of presets) {
      engine.setWorldState(preset.world);
      const expectedProps =
        preset.world.homeIsland.props.length +
        preset.world.neighbors.reduce((sum, n) => sum + n.island.props.length, 0);
      expect(engine.getStats().propCount).toBe(expectedProps);
      expect(engine.getMood()).toBe(preset.world.mood);
      engine.stepSimulation(1 / 30);
    }

    // Switch to a fresh home island and verify newly sprouted prop animates from 0.01 -> 1.0
    const home = createInitialHomeIsland('pine', 777888);
    const baseWorld: ArchipelagoWorldState = {
      schemaVersion: '1.0',
      mood: 'golden_hour',
      homeIsland: home,
      neighbors: [],
      bridges: [],
      boats: [],
    };
    engine.setWorldState(baseWorld);

    // Existing initial props start settled at scale 1.0
    const initialPropId = home.props[0].id;
    expect(engine.getPropSpringScale(home.id, initialPropId)).toBeCloseTo(1.0, 4);

    // Sprout a brand-new landmark prop on the same island
    const sprouted = sproutNextProp(home, 'lighthouse', {
      source: 'task_complete',
      label: 'Task: Test Lighthouse Emergence',
      sproutedAtIso: '2026-11-30T12:00:00.000Z',
    });
    expect(sprouted.added).not.toBeNull();

    engine.setWorldState({
      ...baseWorld,
      homeIsland: sprouted.island,
    });

    const addedId = sprouted.added!.id;
    expect(engine.getPropSpringScale(home.id, addedId)).toBeCloseTo(0.01, 4);

    // Step simulation for 2 seconds -> spring settles at 1.0
    for (let i = 0; i < 120; i++) {
      engine.stepSimulation(1 / 60);
    }
    expect(engine.getPropSpringScale(home.id, addedId)).toBeCloseTo(1.0, 3);

    // Trigger toybox interaction -> imparts bounce velocity
    engine.triggerPropInteraction(home.id, addedId);
    engine.stepSimulation(1 / 60);
    expect(engine.getPropSpringScale(home.id, addedId)).toBeGreaterThan(1.02);

    // Cycle all 4 moods & camera modes cleanly
    const moods: MoodId[] = ['golden_hour', 'starry_night', 'cozy_rain', 'aurora'];
    for (const m of moods) {
      engine.setMood(m);
      expect(engine.getMood()).toBe(m);
      engine.stepSimulation(0.05);
    }

    engine.setCameraPreset('cozy_orbit');
    expect(engine.getCameraPreset()).toBe('cozy_orbit');
    engine.setCompactMode(true);
    expect(engine.getCameraPreset()).toBe('compact_corner');
    engine.setCompactMode(false);
    expect(engine.getCameraPreset()).toBe('cozy_orbit');
    engine.focusIsland('home');

    engine.dispose();
    expect(engine.getWorldState()).toBeNull();
  });
});
