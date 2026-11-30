import {
  ensurePierAtSlot,
  findFacingPierSlotIndex,
  generateIslandBlueprint,
  getNeighborDockAngleRad,
  type BoatTransit,
  type BridgeLink,
  type IslandBlueprint,
  type IslandSeed,
  type IslandState,
  type NeighborDockIndex,
  type NeighborIslandPresence,
} from '@archipelago/schema';
import type { UndockedNeighborPresence } from './simulatedNeighbors.ts';

const ALL_DOCK_INDICES: readonly NeighborDockIndex[] = [0, 1, 2, 3, 4, 5];
const MAX_DOCKED_NEIGHBORS = 6;
const MAX_ACTIVE_BOATS = 12;

export const AMBIENT_BOAT_DURATION_MS = 16_000;
export const CELEBRATION_BOAT_DURATION_MS = 14_000;

const blueprintCache = new Map<string, IslandBlueprint>();

function getCachedBlueprint(seed: IslandSeed): IslandBlueprint {
  const key = `${seed.seed}:${seed.biome}`;
  let bp = blueprintCache.get(key);
  if (!bp) {
    bp = generateIslandBlueprint(seed);
    if (blueprintCache.size > 64) {
      const oldest = blueprintCache.keys().next().value;
      if (oldest !== undefined) {
        blueprintCache.delete(oldest);
      }
    }
    blueprintCache.set(key, bp);
  }
  return bp;
}

export function makeBridgeKey(peerId: string, dockIndex: NeighborDockIndex): string {
  return `${peerId}@${dockIndex}`;
}

export interface BridgedNeighborhoodResult {
  homeIsland: IslandState;
  neighbors: NeighborIslandPresence[];
  bridges: BridgeLink[];
  hasIncompleteBridges: boolean;
}

/**
 * Merges live WebSocket room peers (taking priority on dockIndex 0..5) with simulated
 * co-focus neighbors in remaining docks (up to 6 total), ensuring facing shoreline piers
 * on both homeIsland and each neighbor island and building deterministic BridgeLinks.
 */
export function assembleNeighborsAndBridges(params: {
  homeIsland: IslandState;
  livePeers: readonly UndockedNeighborPresence[];
  simulatedPeers: readonly UndockedNeighborPresence[];
  bridgeProgressMap: Map<string, number>;
}): BridgedNeighborhoodResult {
  let homeIsland = params.homeIsland;
  const homeBlueprint = getCachedBlueprint(homeIsland.seed);

  // Live peers take priority on dockIndex 0..5; simulated peers fill remaining open docks
  const combined: UndockedNeighborPresence[] = [];
  const seenPeerIds = new Set<string>();

  for (const live of params.livePeers) {
    if (combined.length >= MAX_DOCKED_NEIGHBORS) break;
    if (seenPeerIds.has(live.peerId)) continue;
    seenPeerIds.add(live.peerId);
    combined.push({ ...live, isSimulated: false });
  }

  for (const sim of params.simulatedPeers) {
    if (combined.length >= MAX_DOCKED_NEIGHBORS) break;
    if (seenPeerIds.has(sim.peerId)) continue;
    seenPeerIds.add(sim.peerId);
    combined.push({ ...sim, isSimulated: true });
  }

  const activeBridgeKeys = new Set<string>();
  const neighbors: NeighborIslandPresence[] = [];
  const bridges: BridgeLink[] = [];
  let hasIncompleteBridges = false;

  for (let i = 0; i < combined.length; i++) {
    const entry = combined[i]!;
    const dockIndex = ALL_DOCK_INDICES[i]!;
    const outwardRad = getNeighborDockAngleRad(dockIndex);
    const inwardRad = outwardRad + Math.PI;

    const neighborBlueprint = getCachedBlueprint(entry.island.seed);
    const fromPierSlotIndex = findFacingPierSlotIndex(homeBlueprint, outwardRad);
    const toPierSlotIndex = findFacingPierSlotIndex(neighborBlueprint, inwardRad);

    homeIsland = ensurePierAtSlot(homeIsland, fromPierSlotIndex);
    const neighborIsland = ensurePierAtSlot(entry.island, toPierSlotIndex);

    const bridgeKey = makeBridgeKey(entry.peerId, dockIndex);
    activeBridgeKeys.add(bridgeKey);

    let progress = params.bridgeProgressMap.get(bridgeKey);
    if (progress === undefined) {
      progress = 0;
      params.bridgeProgressMap.set(bridgeKey, 0);
    }
    const clampedProgress = Math.max(0, Math.min(1, Number(progress.toFixed(3))));
    if (clampedProgress < 1) {
      hasIncompleteBridges = true;
    }

    neighbors.push({
      peerId: entry.peerId,
      displayName: entry.displayName,
      isSimulated: entry.isSimulated,
      dockIndex,
      phase: entry.phase,
      statusLabel: entry.statusLabel,
      island: neighborIsland,
    });

    bridges.push({
      id: `bridge-home-${entry.peerId}-${dockIndex}`,
      toPeerId: entry.peerId,
      dockIndex,
      fromPierSlotIndex,
      toPierSlotIndex,
      buildProgress: clampedProgress,
    });
  }

  // Clean up progress tracking for peers that undocked
  for (const existingKey of Array.from(params.bridgeProgressMap.keys())) {
    if (!activeBridgeKeys.has(existingKey)) {
      params.bridgeProgressMap.delete(existingKey);
    }
  }

  return {
    homeIsland,
    neighbors,
    bridges,
    hasIncompleteBridges,
  };
}

/**
 * Advances any under-construction bridges smoothly toward 1.0.
 * Returns true if at least one bridge's buildProgress changed.
 */
export function stepBridgeProgress(
  bridgeProgressMap: Map<string, number>,
  delta = 0.25
): boolean {
  let changed = false;
  for (const [key, current] of bridgeProgressMap.entries()) {
    if (current < 1) {
      const next = Math.min(1, Number((current + delta).toFixed(3)));
      if (next !== current) {
        bridgeProgressMap.set(key, next);
        changed = true;
      }
    }
  }
  return changed;
}

/**
 * Prunes boats whose voyage has finished or whose neighbor dock is no longer occupied.
 */
export function pruneExpiredBoats(
  boats: readonly BoatTransit[],
  neighbors: readonly NeighborIslandPresence[],
  nowMs: number,
  graceMs = 500
): { boats: BoatTransit[]; changed: boolean } {
  const occupiedDocks = new Map<NeighborDockIndex, string>();
  for (const n of neighbors) {
    occupiedDocks.set(n.dockIndex, n.peerId);
  }

  const kept: BoatTransit[] = [];
  let changed = false;

  for (const boat of boats) {
    const dockedPeerId = occupiedDocks.get(boat.dockIndex);
    const isExpired = nowMs - boat.departedAtMs >= boat.durationMs + graceMs;
    const peerStillMatches =
      dockedPeerId !== undefined &&
      (boat.fromPeerId === dockedPeerId || boat.toPeerId === dockedPeerId);

    if (isExpired || !peerStillMatches) {
      changed = true;
      continue;
    }
    kept.push(boat);
  }

  if (kept.length > MAX_ACTIVE_BOATS) {
    return {
      boats: kept.slice(kept.length - MAX_ACTIVE_BOATS),
      changed: true,
    };
  }

  return { boats: kept, changed };
}

export function createBoatTransit(params: {
  id: string;
  fromPeerId: string;
  toPeerId: string;
  dockIndex: NeighborDockIndex;
  nowMs: number;
  kind: 'ambient_sail' | 'celebration_lantern';
  caption?: string;
}): BoatTransit {
  return {
    id: params.id,
    fromPeerId: params.fromPeerId,
    toPeerId: params.toPeerId,
    dockIndex: params.dockIndex,
    departedAtMs: params.nowMs,
    durationMs:
      params.kind === 'celebration_lantern'
        ? CELEBRATION_BOAT_DURATION_MS
        : AMBIENT_BOAT_DURATION_MS,
    kind: params.kind,
    ...(params.caption !== undefined ? { caption: params.caption } : {}),
  };
}
