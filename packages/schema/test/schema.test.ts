import { describe, expect, it } from 'vitest';
import {
  NEIGHBOR_ORBIT_RADIUS,
  createInitialHomeIsland,
  createMockDioramaEngine,
  createMockFocusRelay,
  createMockSoundscape,
  createPrng,
  findFacingPierSlotIndex,
  generateIslandBlueprint,
  getNeighborDockAngleRad,
  getNeighborWorldCenter,
  getShowcasePresets,
  hashSeedPhrase,
  sproutNextProp,
  type NeighborDockIndex,
} from '../src/index.ts';

describe('@archipelago/schema', () => {
  it('produces bit-identical PRNG sequences and seed phrase hashes', () => {
    const a = createPrng(123456);
    const b = createPrng(123456);
    for (let i = 0; i < 50; i++) {
      expect(a()).toBe(b());
    }
    expect(hashSeedPhrase('Sakura Cove')).toBe(hashSeedPhrase('  sakura cove  '));
    expect(hashSeedPhrase('Sakura Cove')).not.toBe(hashSeedPhrase('Nordic Fjord'));
  });

  it('generates deterministic, connected islands with 6 directional shore piers and non-overlapping slots', () => {
    const seed = { seed: 20261130, name: 'Test Cove', biome: 'pine' as const };
    const bp1 = generateIslandBlueprint(seed);
    const bp2 = generateIslandBlueprint(seed);

    expect(bp1).toEqual(bp2);
    expect(bp1.cells.length).toBeGreaterThan(80);
    expect(bp1.slots.length).toBeGreaterThan(35);

    const pierSlots = bp1.slots.filter((s) => s.zone === 'shore_pier');
    expect(pierSlots.length).toBe(6);

    // Every slot pair must maintain clean non-overlapping Euclidean spacing
    for (let i = 0; i < bp1.slots.length; i++) {
      for (let j = i + 1; j < bp1.slots.length; j++) {
        const dist = Math.hypot(
          bp1.slots[i].localX - bp1.slots[j].localX,
          bp1.slots[i].localZ - bp1.slots[j].localZ
        );
        expect(dist).toBeGreaterThanOrEqual(1.2);
      }
    }

    // Verify all 6 dock directions resolve valid shore pier indices
    const resolvedPiers = new Set<number>();
    for (let d = 0; d < 6; d++) {
      const angle = getNeighborDockAngleRad(d as NeighborDockIndex);
      const idx = findFacingPierSlotIndex(bp1, angle);
      expect(bp1.slots[idx].zone).toBe('shore_pier');
      resolvedPiers.add(idx);

      const center = getNeighborWorldCenter(d as NeighborDockIndex);
      expect(Math.hypot(center.x, center.z)).toBeCloseTo(NEIGHBOR_ORBIT_RADIUS, 4);
    }
    expect(resolvedPiers.size).toBeGreaterThanOrEqual(4);
  });

  it('preserves existing prop coordinates permanently during append-only growth', () => {
    let island = createInitialHomeIsland('sakura', 424242);
    const initialSnapshot = island.props.map((p) => ({ id: p.id, slotIndex: p.slotIndex }));

    for (let i = 0; i < 20; i++) {
      const res = sproutNextProp(island, i % 4 === 0 ? 'landmark' : 'micro', {
        source: 'micro_focus',
        label: `Step ${i}`,
        sproutedAtIso: '2026-11-30T10:00:00.000Z',
      });
      expect(res.added).not.toBeNull();
      island = res.island;
    }

    expect(island.props.slice(0, initialSnapshot.length).map((p) => ({ id: p.id, slotIndex: p.slotIndex }))).toEqual(
      initialSnapshot
    );
  });

  it('builds 3 complete showcase presets with valid piers on both ends of every bridge', () => {
    const presets = getShowcasePresets();
    expect(presets.map((p) => p.id)).toEqual([
      'grand_harbor',
      'sakura_sanctuary',
      'northern_keep',
    ]);

    for (const preset of presets) {
      expect(preset.world.homeIsland.props.length).toBeGreaterThan(20);
      expect(preset.world.neighbors.length).toBeGreaterThanOrEqual(2);
      expect(preset.world.bridges.length).toBe(preset.world.neighbors.length);

      for (const bridge of preset.world.bridges) {
        const homeHasPier = preset.world.homeIsland.props.some(
          (p) => p.slotIndex === bridge.fromPierSlotIndex && p.kind === 'pier'
        );
        const neighbor = preset.world.neighbors.find((n) => n.peerId === bridge.toPeerId)!;
        const neighborHasPier = neighbor.island.props.some(
          (p) => p.slotIndex === bridge.toPierSlotIndex && p.kind === 'pier'
        );
        expect(homeHasPier).toBe(true);
        expect(neighborHasPier).toBe(true);
      }
    }
  });

  it('runs mock DioramaEngine, Soundscape, and FocusRelay safely in headless Node', () => {
    const diorama = createMockDioramaEngine();
    const soundscape = createMockSoundscape();
    const relay = createMockFocusRelay();

    soundscape.setMixer({ ocean: 0.9, melody: 0.4 });
    expect(soundscape.getMixer().ocean).toBe(0.9);

    const beforeCount = relay.getSnapshot().world.homeIsland.props.length;
    const task = relay.addTask('Verify Wave 0 contracts');
    relay.toggleTaskComplete(task.id);
    const afterCount = relay.getSnapshot().world.homeIsland.props.length;
    expect(afterCount).toBe(beforeCount + 1);

    diorama.setWorldState(relay.getSnapshot().world);
    expect(diorama.getStats().propCount).toBeGreaterThan(afterCount);

    diorama.dispose();
    soundscape.dispose();
    relay.dispose();
  });
});
