import * as THREE from 'three';
import {
  HEX_CELL_RADIUS,
  generateIslandBlueprint,
  getNeighborWorldCenter,
  type ArchipelagoWorldState,
  type IslandBlueprint,
  type TerrainCell,
} from '@archipelago/schema';
import { pointyHexSignedDistance2D } from './chamferedVoxel.ts';

export const BATHYMETRY_RESOLUTION = 256;
export const BATHYMETRY_HALF_EXTENT = 75;

const COL_STEP_X = HEX_CELL_RADIUS * Math.sqrt(3);
const ROW_STEP_Z = HEX_CELL_RADIUS * 1.5;

export interface BathymetryIslandInput {
  originX: number;
  originZ: number;
  blueprint: IslandBlueprint;
  pierWorldPositions?: { x: number; z: number }[];
}

export interface BathymetryField {
  resolution: number;
  halfExtent: number;
  /** Exact world-space signed Euclidean distance to the nearest island coastline (`< 0` on land, `0` on shore, `> 0` in ocean) */
  signedDistances: Float32Array;
  /** GPU RGBA8 DataTexture: R = fine nearshore SDF [-2..+4], G = broad lagoon SDF [-4..+24], B = pier calm [0..1] */
  texture: THREE.DataTexture;
  /** Bilinearly samples the exact signed distance at any `(worldX, worldZ)` */
  sampleSignedDistance(worldX: number, worldZ: number): number;
}

interface PreparedIsland {
  originX: number;
  originZ: number;
  maxCellRadius: number;
  coastlineCells: TerrainCell[];
  cellMap: Map<string, TerrainCell>;
  piers: { x: number; z: number }[];
}

function getHexNeighbors(gx: number, gz: number): [number, number][] {
  const odd = (gz & 1) !== 0;
  return odd
    ? [
        [gx, gz],
        [gx - 1, gz],
        [gx + 1, gz],
        [gx, gz - 1],
        [gx + 1, gz - 1],
        [gx, gz + 1],
        [gx + 1, gz + 1],
      ]
    : [
        [gx, gz],
        [gx - 1, gz],
        [gx + 1, gz],
        [gx - 1, gz - 1],
        [gx, gz - 1],
        [gx - 1, gz + 1],
        [gx, gz + 1],
      ];
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Computes a deterministic cache key for world island topology & pier locations so
 * bathymetry is only re-rastered when islands or piers change.
 */
export function getBathymetrySignature(world: ArchipelagoWorldState): string {
  const homePiers = world.homeIsland.props
    .filter((p) => p.kind === 'pier')
    .map((p) => p.slotIndex)
    .join(',');
  const neighborParts = world.neighbors
    .map((n) => {
      const nPiers = n.island.props
        .filter((p) => p.kind === 'pier')
        .map((p) => p.slotIndex)
        .join(',');
      return `${n.dockIndex}:${n.island.seed.seed}:${nPiers}`;
    })
    .sort()
    .join('|');
  return `${world.homeIsland.seed.seed}[${homePiers}]::${neighborParts}`;
}

/**
 * Rasters a `256 x 256` world-space Signed Coastline Bathymetry field covering `[-75..75]` on X and Z.
 */
export function computeBathymetryField(
  islands: BathymetryIslandInput[],
  resolution: number = BATHYMETRY_RESOLUTION,
  halfExtent: number = BATHYMETRY_HALF_EXTENT
): BathymetryField {
  const prepared: PreparedIsland[] = islands.map((isl) => {
    let maxR = 0;
    const cellMap = new Map<string, TerrainCell>();
    for (const c of isl.blueprint.cells) {
      cellMap.set(`${c.gx},${c.gz}`, c);
      const r = Math.hypot(c.localX, c.localZ) + HEX_CELL_RADIUS;
      if (r > maxR) maxR = r;
    }
    return {
      originX: isl.originX,
      originZ: isl.originZ,
      maxCellRadius: maxR,
      coastlineCells: isl.blueprint.cells.filter((c) => c.isCoastline),
      cellMap,
      piers: isl.pierWorldPositions ?? [],
    };
  });

  const totalTexels = resolution * resolution;
  const signedDistances = new Float32Array(totalTexels);
  const rgba = new Uint8Array(totalTexels * 4);
  const span = halfExtent * 2;

  for (let row = 0; row < resolution; row++) {
    // Map texel center [0..resolution-1] to [-halfExtent..+halfExtent]
    const v = (row + 0.5) / resolution;
    const wz = -halfExtent + v * span;

    for (let col = 0; col < resolution; col++) {
      const u = (col + 0.5) / resolution;
      const wx = -halfExtent + u * span;

      let bestSignedDist = 60.0;
      let pierCalm = 0.0;

      for (let i = 0; i < prepared.length; i++) {
        const isl = prepared[i];
        const lx = wx - isl.originX;
        const lz = wz - isl.originZ;
        const centerDist = Math.hypot(lx, lz);

        // Quick lower-bound prune when far away from this island
        if (centerDist - isl.maxCellRadius >= bestSignedDist) {
          continue;
        }

        // 1. Check local hex neighborhood in O(1) to detect if (lx, lz) lies inside ANY island cell
        let insideAnyCell = false;
        if (centerDist <= isl.maxCellRadius + HEX_CELL_RADIUS) {
          const approxGz = Math.round(lz / ROW_STEP_Z);
          const stagger = (approxGz & 1) !== 0 ? 0.5 : 0;
          const approxGx = Math.round(lx / COL_STEP_X - stagger);
          const candidates = getHexNeighbors(approxGx, approxGz);
          for (let k = 0; k < candidates.length; k++) {
            const [gx, gz] = candidates[k];
            const cell = isl.cellMap.get(`${gx},${gz}`);
            if (!cell) continue;
            const sd = pointyHexSignedDistance2D(lx - cell.localX, lz - cell.localZ, HEX_CELL_RADIUS);
            if (sd < 0) {
              insideAnyCell = true;
              break;
            }
          }
        }

        // 2. Compute exact distance to coastline hex cells
        let minCoastSd = Infinity;
        const coast = isl.coastlineCells;
        for (let cIdx = 0; cIdx < coast.length; cIdx++) {
          const c = coast[cIdx];
          const sd = pointyHexSignedDistance2D(lx - c.localX, lz - c.localZ, HEX_CELL_RADIUS);
          if (sd < minCoastSd) {
            minCoastSd = sd;
          }
        }

        let islandSignedDist: number;
        if (insideAnyCell) {
          // Point is on dry land: signed distance is negative; deeper interior is further below 0
          islandSignedDist = minCoastSd <= 0 ? minCoastSd : -Math.max(0.35, minCoastSd + HEX_CELL_RADIUS * 0.65);
        } else {
          islandSignedDist = Math.max(0, minCoastSd);
        }

        if (islandSignedDist < bestSignedDist) {
          bestSignedDist = islandSignedDist;
        }

        // 3. Pier wave-calming radius around active harbor piers
        for (let pIdx = 0; pIdx < isl.piers.length; pIdx++) {
          const pier = isl.piers[pIdx];
          const dPier = Math.hypot(wx - pier.x, wz - pier.z);
          if (dPier < 4.5) {
            const calm = 1 - dPier / 4.5;
            if (calm > pierCalm) pierCalm = calm;
          }
        }
      }

      const idx = row * resolution + col;
      signedDistances[idx] = bestSignedDist;

      const idx4 = idx * 4;
      // Channel R: fine nearshore SDF [-2.0 .. +4.0] -> 0.0235 world-unit precision
      rgba[idx4] = Math.round(clamp01((bestSignedDist + 2.0) / 6.0) * 255);
      // Channel G: broad lagoon SDF [-4.0 .. +24.0]
      rgba[idx4 + 1] = Math.round(clamp01((bestSignedDist + 4.0) / 28.0) * 255);
      // Channel B: smooth pier wave-damping mask [0..1]
      rgba[idx4 + 2] = Math.round(clamp01(pierCalm * pierCalm * (3 - 2 * pierCalm)) * 255);
      rgba[idx4 + 3] = 255;
    }
  }

  const texture = new THREE.DataTexture(rgba, resolution, resolution, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.flipY = false;
  texture.needsUpdate = true;

  const sampleSignedDistance = (worldX: number, worldZ: number): number => {
    const u = Math.max(
      0,
      Math.min(resolution - 1, ((worldX + halfExtent) / span) * resolution - 0.5)
    );
    const v = Math.max(
      0,
      Math.min(resolution - 1, ((worldZ + halfExtent) / span) * resolution - 0.5)
    );

    const x0 = Math.floor(u);
    const z0 = Math.floor(v);
    const x1 = Math.min(resolution - 1, x0 + 1);
    const z1 = Math.min(resolution - 1, z0 + 1);

    const tx = u - x0;
    const tz = v - z0;

    const d00 = signedDistances[z0 * resolution + x0];
    const d10 = signedDistances[z0 * resolution + x1];
    const d01 = signedDistances[z1 * resolution + x0];
    const d11 = signedDistances[z1 * resolution + x1];

    const d0 = d00 + (d10 - d00) * tx;
    const d1 = d01 + (d11 - d01) * tx;
    return d0 + (d1 - d0) * tz;
  };

  return {
    resolution,
    halfExtent,
    signedDistances,
    texture,
    sampleSignedDistance,
  };
}

function collectPierWorldPositions(
  originX: number,
  originZ: number,
  blueprint: IslandBlueprint,
  pierSlotIndices: number[]
): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  for (const slotIndex of pierSlotIndices) {
    const slot = blueprint.slots[slotIndex];
    if (!slot) continue;
    out.push({
      x: originX + slot.localX + Math.cos(slot.outwardAngleRad) * 1.9,
      z: originZ + slot.localZ + Math.sin(slot.outwardAngleRad) * 1.9,
    });
  }
  return out;
}

/**
 * Convenience helper building a `BathymetryField` directly from an `ArchipelagoWorldState`.
 */
export function buildWorldBathymetryField(
  world: ArchipelagoWorldState,
  blueprintCache?: Map<string, IslandBlueprint>
): BathymetryField {
  const getBp = (seed: IslandBlueprint['seed']): IslandBlueprint => {
    const key = `${seed.seed}:${seed.biome}`;
    const cached = blueprintCache?.get(key);
    if (cached) return cached;
    const generated = generateIslandBlueprint(seed);
    blueprintCache?.set(key, generated);
    return generated;
  };

  const homeBp = getBp(world.homeIsland.seed);
  const homePierSlots = world.homeIsland.props
    .filter((p) => p.kind === 'pier')
    .map((p) => p.slotIndex);

  const inputs: BathymetryIslandInput[] = [
    {
      originX: 0,
      originZ: 0,
      blueprint: homeBp,
      pierWorldPositions: collectPierWorldPositions(0, 0, homeBp, homePierSlots),
    },
  ];

  for (const neighbor of world.neighbors) {
    const center = getNeighborWorldCenter(neighbor.dockIndex);
    const nBp = getBp(neighbor.island.seed);
    const nPierSlots = neighbor.island.props
      .filter((p) => p.kind === 'pier')
      .map((p) => p.slotIndex);

    inputs.push({
      originX: center.x,
      originZ: center.z,
      blueprint: nBp,
      pierWorldPositions: collectPierWorldPositions(center.x, center.z, nBp, nPierSlots),
    });
  }

  return computeBathymetryField(inputs);
}
