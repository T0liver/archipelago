import { createPrng } from './prng.ts';
import {
  HEX_CELL_RADIUS,
  ISLAND_GRID_RADIUS,
  NEIGHBOR_ORBIT_RADIUS,
  type AnchorSlotZone,
  type IslandBlueprint,
  type IslandSeed,
  type IslandState,
  type NeighborDockIndex,
  type PropAnchorSlot,
  type PropKind,
  type PropProvenance,
  type SproutedProp,
  type TerrainCell,
} from './types.ts';

const DOCK_ANGLES_DEG: readonly number[] = [30, 90, 150, 210, 270, 330];

const MICRO_PROP_POOL: readonly PropKind[] = [
  'tree',
  'tree',
  'shrub_flower',
  'tree',
  'lantern',
  'shrub_flower',
  'campfire',
  'pier',
];

const LANDMARK_PROP_POOL: readonly PropKind[] = [
  'cottage',
  'windmill',
  'shrine',
  'cottage',
  'lighthouse',
];

const PROP_ZONE_PREFERENCES: Record<PropKind, readonly AnchorSlotZone[]> = {
  pier: ['shore_pier'],
  lighthouse: ['highland_landmark', 'terrace_clearing'],
  windmill: ['highland_landmark', 'terrace_clearing'],
  shrine: ['highland_landmark', 'terrace_clearing', 'terrace_flora'],
  cottage: ['terrace_clearing', 'terrace_flora'],
  campfire: ['terrace_clearing', 'terrace_flora'],
  lantern: ['terrace_flora', 'terrace_clearing'],
  tree: ['terrace_flora', 'terrace_clearing', 'highland_landmark'],
  shrub_flower: ['terrace_flora', 'terrace_clearing'],
};

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function hash2D(ix: number, iz: number, seed: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2D(ix, iz, seed);
  const b = hash2D(ix + 1, iz, seed);
  const c = hash2D(ix, iz + 1, seed);
  const d = hash2D(ix + 1, iz + 1, seed);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm2D(x: number, z: number, seed: number): number {
  let value = 0;
  let amp = 0.55;
  let freq = 1;
  for (let i = 0; i < 3; i++) {
    value += amp * valueNoise2D(x * freq, z * freq, (seed + i * 7919) >>> 0);
    freq *= 2.03;
    amp *= 0.5;
  }
  return value;
}

function normalizeAngleDelta(a: number, b: number): number {
  let diff = a - b;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff);
}

export function getNeighborDockAngleRad(dockIndex: NeighborDockIndex): number {
  return (DOCK_ANGLES_DEG[dockIndex] * Math.PI) / 180;
}

export function getNeighborWorldCenter(dockIndex: NeighborDockIndex): { x: number; z: number } {
  const rad = getNeighborDockAngleRad(dockIndex);
  return {
    x: Math.cos(rad) * NEIGHBOR_ORBIT_RADIUS,
    z: Math.sin(rad) * NEIGHBOR_ORBIT_RADIUS,
  };
}

const BLUEPRINT_CACHE_MAX = 256;
const blueprintMemoCache = new Map<string, IslandBlueprint>();

/**
 * Deterministically builds chamfered hex-terraced terrain cells and non-overlapping prop anchor slots.
 */
export function generateIslandBlueprint(seed: IslandSeed): IslandBlueprint {
  const cacheKey = `${seed.seed >>> 0}:${seed.biome}:${seed.name}`;
  const cached = blueprintMemoCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const rng = createPrng(seed.seed);
  const coveAngle = rng() * Math.PI * 2;
  const peakAngle = coveAngle + Math.PI * (0.75 + rng() * 0.5);
  const peakDist = 2.6 + rng() * 2.1;
  const peakX = Math.cos(peakAngle) * peakDist;
  const peakZ = Math.sin(peakAngle) * peakDist;

  const colStepX = HEX_CELL_RADIUS * Math.sqrt(3);
  const rowStepZ = HEX_CELL_RADIUS * 1.5;
  const maxWorldRadius = ISLAND_GRID_RADIUS * 0.96;

  const rawMap = new Map<string, Omit<TerrainCell, 'isCoastline'>>();

  for (let gz = -ISLAND_GRID_RADIUS; gz <= ISLAND_GRID_RADIUS; gz++) {
    for (let gx = -ISLAND_GRID_RADIUS; gx <= ISLAND_GRID_RADIUS; gx++) {
      const stagger = (gz & 1) !== 0 ? 0.5 : 0;
      const localX = (gx + stagger) * colStepX;
      const localZ = gz * rowStepZ;
      const dist = Math.hypot(localX, localZ);
      if (dist > maxWorldRadius + 1.2) continue;

      const angle = Math.atan2(localZ, localX);
      const coveAlign = Math.max(0, Math.cos(angle - coveAngle));
      const coveIndent = Math.pow(coveAlign, 2.8) * 0.24 * smoothstep(2.2, 7.5, dist);

      const n = fbm2D(localX * 0.19 + 11.3, localZ * 0.19 - 7.1, seed.seed);
      const radialFalloff = 1 - Math.pow(dist / maxWorldRadius, 1.85);
      const coreGuarantee = dist < 3.4 ? 0.42 : 0;

      const landMask = radialFalloff + (n - 0.45) * 0.62 - coveIndent + coreGuarantee;
      if (landMask <= 0.12) continue;

      const distToPeak = Math.hypot(localX - peakX, localZ - peakZ);
      const peakBoost = Math.max(0, 1 - distToPeak / 5.4) * 0.55;
      const elevationScore = landMask + peakBoost + (n - 0.5) * 0.22;

      let tier: 0 | 1 | 2 | 3 | 4 = 0;
      if (elevationScore > 0.98) tier = 4;
      else if (elevationScore > 0.76) tier = 3;
      else if (elevationScore > 0.52) tier = 2;
      else if (elevationScore > 0.28) tier = 1;
      else tier = 0;

      const microStep = (hash2D(gx, gz, seed.seed ^ 0x55aa) - 0.5) * 0.08;
      const baseHeights = [0.34, 1.05, 1.9, 2.8, 3.75] as const;
      const surfaceY = Number((baseHeights[tier] + microStep).toFixed(3));

      rawMap.set(`${gx},${gz}`, {
        gx,
        gz,
        localX: Number(localX.toFixed(3)),
        localZ: Number(localZ.toFixed(3)),
        tier,
        surfaceY,
      });
    }
  }

  // Keep only the main connected component anchored at (0, 0) so no stray single-cell islets float detached
  const visited = new Set<string>();
  const queue: string[] = [];
  let startKey = '0,0';
  if (!rawMap.has(startKey)) {
    const first = rawMap.keys().next();
    if (!first.done) startKey = first.value;
  }
  if (rawMap.has(startKey)) {
    visited.add(startKey);
    queue.push(startKey);
  }

  const getHexNeighbors = (gx: number, gz: number): [number, number][] => {
    const odd = (gz & 1) !== 0;
    return odd
      ? [
          [gx - 1, gz],
          [gx + 1, gz],
          [gx, gz - 1],
          [gx + 1, gz - 1],
          [gx, gz + 1],
          [gx + 1, gz + 1],
        ]
      : [
          [gx - 1, gz],
          [gx + 1, gz],
          [gx - 1, gz - 1],
          [gx, gz - 1],
          [gx - 1, gz + 1],
          [gx, gz + 1],
        ];
  };

  while (queue.length > 0) {
    const key = queue.shift()!;
    const cell = rawMap.get(key)!;
    for (const [nx, nz] of getHexNeighbors(cell.gx, cell.gz)) {
      const nKey = `${nx},${nz}`;
      if (rawMap.has(nKey) && !visited.has(nKey)) {
        visited.add(nKey);
        queue.push(nKey);
      }
    }
  }

  const cells: TerrainCell[] = [];
  for (const key of visited) {
    const c = rawMap.get(key)!;
    const neighbors = getHexNeighbors(c.gx, c.gz);
    const isCoastline = neighbors.some(([nx, nz]) => !visited.has(`${nx},${nz}`));
    // Coastline cells step down gently so piers meet the water cleanly
    const adjustedTier = isCoastline && c.tier > 2 ? 2 : c.tier;
    const adjustedSurfaceY =
      adjustedTier !== c.tier ? Number((1.9 + (c.surfaceY % 0.07)).toFixed(3)) : c.surfaceY;
    cells.push({
      ...c,
      tier: adjustedTier,
      surfaceY: adjustedSurfaceY,
      isCoastline,
    });
  }

  cells.sort((a, b) => (a.gz !== b.gz ? a.gz - b.gz : a.gx - b.gx));

  // Build deterministic non-overlapping PropAnchorSlots
  const slots: PropAnchorSlot[] = [];
  const usedCellSet = new Set<string>();
  const minSlotSpacing = 1.24;

  const canPlaceAt = (x: number, z: number, spacing = minSlotSpacing): boolean => {
    for (const s of slots) {
      if (Math.hypot(s.localX - x, s.localZ - z) < spacing) {
        return false;
      }
    }
    return true;
  };

  const coastlineCells = cells.filter((c) => c.isCoastline);

  // 1. Place 6 directional 'shore_pier' slots aligned with NeighborDockIndex 0..5 (30..330 deg)
  for (let d = 0; d < 6; d++) {
    const targetRad = getNeighborDockAngleRad(d as NeighborDockIndex);
    let bestCell: TerrainCell | null = null;
    let bestScore = Infinity;

    for (const c of coastlineCells) {
      const key = `${c.gx},${c.gz}`;
      if (usedCellSet.has(key)) continue;
      if (!canPlaceAt(c.localX, c.localZ, 1.5)) continue;
      const cellRad = Math.atan2(c.localZ, c.localX);
      const angleDiff = normalizeAngleDelta(cellRad, targetRad);
      const tierPenalty = c.tier * 0.18;
      const score = angleDiff + tierPenalty;
      if (score < bestScore) {
        bestScore = score;
        bestCell = c;
      }
    }

    if (bestCell) {
      usedCellSet.add(`${bestCell.gx},${bestCell.gz}`);
      const outwardAngleRad = Number(Math.atan2(bestCell.localZ, bestCell.localX).toFixed(4));
      slots.push({
        index: slots.length,
        zone: 'shore_pier',
        localX: bestCell.localX,
        localY: Number(Math.min(bestCell.surfaceY, 0.65).toFixed(3)),
        localZ: bestCell.localZ,
        rotationY: Number((-outwardAngleRad + Math.PI / 2).toFixed(4)),
        outwardAngleRad,
      });
    }
  }

  // Deterministic shuffle of remaining cells using seed PRNG
  const shuffledCells = [...cells];
  for (let i = shuffledCells.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = shuffledCells[i];
    shuffledCells[i] = shuffledCells[j];
    shuffledCells[j] = tmp;
  }

  // 2. Highland landmarks (tier >= 3, or highest available cells)
  const highlandCandidates = [...shuffledCells]
    .filter((c) => !c.isCoastline && c.tier >= 3)
    .sort((a, b) => b.surfaceY - a.surfaceY);

  for (const c of highlandCandidates) {
    if (slots.filter((s) => s.zone === 'highland_landmark').length >= 8) break;
    const key = `${c.gx},${c.gz}`;
    if (usedCellSet.has(key) || !canPlaceAt(c.localX, c.localZ, 1.65)) continue;
    usedCellSet.add(key);
    const outwardAngleRad = Number(Math.atan2(c.localZ, c.localX).toFixed(4));
    slots.push({
      index: slots.length,
      zone: 'highland_landmark',
      localX: c.localX,
      localY: c.surfaceY,
      localZ: c.localZ,
      rotationY: Number((rng() * Math.PI * 2).toFixed(4)),
      outwardAngleRad,
    });
  }

  // 3. Terrace clearings for cottages, campfires, shrines (interior tier 1..3)
  const clearingCandidates = shuffledCells.filter((c) => !c.isCoastline && c.tier >= 1 && c.tier <= 3);
  for (const c of clearingCandidates) {
    if (slots.filter((s) => s.zone === 'terrace_clearing').length >= 20) break;
    const key = `${c.gx},${c.gz}`;
    if (usedCellSet.has(key) || !canPlaceAt(c.localX, c.localZ, 1.45)) continue;
    usedCellSet.add(key);
    const outwardAngleRad = Number(Math.atan2(c.localZ, c.localX).toFixed(4));
    slots.push({
      index: slots.length,
      zone: 'terrace_clearing',
      localX: c.localX,
      localY: c.surfaceY,
      localZ: c.localZ,
      rotationY: Number((rng() * Math.PI * 2).toFixed(4)),
      outwardAngleRad,
    });
  }

  // 4. Terrace flora & lanterns across remaining island surface
  for (const c of shuffledCells) {
    if (slots.length >= 90) break;
    const key = `${c.gx},${c.gz}`;
    if (usedCellSet.has(key) || !canPlaceAt(c.localX, c.localZ, minSlotSpacing)) continue;
    usedCellSet.add(key);
    const outwardAngleRad = Number(Math.atan2(c.localZ, c.localX).toFixed(4));
    slots.push({
      index: slots.length,
      zone: 'terrace_flora',
      localX: c.localX,
      localY: c.surfaceY,
      localZ: c.localZ,
      rotationY: Number((rng() * Math.PI * 2).toFixed(4)),
      outwardAngleRad,
    });
  }

  const built: IslandBlueprint = {
    seed,
    cells,
    slots,
  };
  if (blueprintMemoCache.size >= BLUEPRINT_CACHE_MAX) {
    const oldestKey = blueprintMemoCache.keys().next().value;
    if (oldestKey !== undefined) {
      blueprintMemoCache.delete(oldestKey);
    }
  }
  blueprintMemoCache.set(cacheKey, built);
  return built;
}

/**
 * Finds the 'shore_pier' slot index whose outward angle best faces targetAngleRad.
 */
export function findFacingPierSlotIndex(blueprint: IslandBlueprint, targetAngleRad: number): number {
  const pierSlots = blueprint.slots.filter((s) => s.zone === 'shore_pier');
  const candidates = pierSlots.length > 0 ? pierSlots : blueprint.slots;
  let bestIndex = candidates[0]?.index ?? 0;
  let bestDelta = Infinity;
  for (const s of candidates) {
    const delta = normalizeAngleDelta(s.outwardAngleRad, targetAngleRad);
    if (delta < bestDelta) {
      bestDelta = delta;
      bestIndex = s.index;
    }
  }
  return bestIndex;
}

/**
 * Picks the next unoccupied slot matching PropKind's preferred AnchorSlotZone.
 */
export function allocateNextPropSlot(
  blueprint: IslandBlueprint,
  existingProps: SproutedProp[],
  kind: PropKind
): number | null {
  const occupied = new Set(existingProps.map((p) => p.slotIndex));
  const preferredZones = PROP_ZONE_PREFERENCES[kind];

  for (const zone of preferredZones) {
    const match = blueprint.slots.find((s) => s.zone === zone && !occupied.has(s.index));
    if (match) return match.index;
  }

  if (kind !== 'pier') {
    const fallback = blueprint.slots.find(
      (s) => s.zone !== 'shore_pier' && !occupied.has(s.index)
    );
    if (fallback) return fallback.index;
  }

  return null;
}

/**
 * Appends one deterministic SproutedProp (micro, landmark, or explicit PropKind) without moving existing props.
 */
export function sproutNextProp(
  island: IslandState,
  category: 'micro' | 'landmark' | PropKind,
  provenance: PropProvenance
): { island: IslandState; added: SproutedProp | null } {
  const blueprint = generateIslandBlueprint(island.seed);
  const stepSeed = (island.seed.seed + island.props.length * 2654435761) >>> 0;
  const rng = createPrng(stepSeed);

  let chosenKind: PropKind;
  if (category === 'micro') {
    chosenKind = MICRO_PROP_POOL[(island.props.length + Math.floor(rng() * 3)) % MICRO_PROP_POOL.length];
  } else if (category === 'landmark') {
    const landmarkCount = island.props.filter(
      (p) => p.kind === 'cottage' || p.kind === 'windmill' || p.kind === 'shrine' || p.kind === 'lighthouse'
    ).length;
    chosenKind = LANDMARK_PROP_POOL[landmarkCount % LANDMARK_PROP_POOL.length];
  } else {
    chosenKind = category;
  }

  let slotIndex = allocateNextPropSlot(blueprint, island.props, chosenKind);
  // If 'pier' was chosen from micro pool after all 6 pier slots filled, gracefully fall back to 'tree'
  if (slotIndex === null && category === 'micro') {
    chosenKind = 'tree';
    slotIndex = allocateNextPropSlot(blueprint, island.props, chosenKind);
  }
  if (slotIndex === null) {
    return { island, added: null };
  }

  const added: SproutedProp = {
    id: `${island.id}-prop-${island.props.length + 1}-${chosenKind}`,
    kind: chosenKind,
    slotIndex,
    variant: Math.floor(rng() * 4),
    provenance,
  };

  return {
    island: {
      ...island,
      props: [...island.props, added],
    },
    added,
  };
}

/**
 * Ensures an island has a 'pier' prop on a specific shore_pier slotIndex (used when building bridges).
 */
export function ensurePierAtSlot(island: IslandState, slotIndex: number): IslandState {
  if (island.props.some((p) => p.slotIndex === slotIndex)) {
    return island;
  }
  const pierProp: SproutedProp = {
    id: `${island.id}-pier-slot-${slotIndex}`,
    kind: 'pier',
    slotIndex,
    variant: slotIndex % 4,
    provenance: {
      source: 'initial',
      label: 'Archipelago Harbor Pier',
      sproutedAtIso: '2026-11-30T08:00:00.000Z',
    },
  };
  return {
    ...island,
    props: [...island.props, pierProp],
  };
}
