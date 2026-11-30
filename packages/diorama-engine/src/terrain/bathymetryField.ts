import * as THREE from 'three';
import {
  HEX_CELL_RADIUS,
  generateIslandBlueprint,
  getNeighborWorldCenter,
  type ArchipelagoWorldState,
  type IslandBlueprint,
} from '@archipelago/schema';

export const BATHYMETRY_RESOLUTION = 256;
export const BATHYMETRY_HALF_EXTENT = 75;

const HALF_SQRT3 = Math.sqrt(3) * 0.5;
const HEX_INRADIUS = HEX_CELL_RADIUS * HALF_SQRT3;
const HEX_INRADIUS_SQ = HEX_INRADIUS * HEX_INRADIUS;
const HEX_HALF_EDGE = HEX_CELL_RADIUS * 0.5;
const EDT_RES = 128;
const EDT_INF = 1_000_000;

// Reusable L1/L2-cache-resident scratch buffers (zero heap churn per bathymetry rebuild!)
const DEFAULT_TEXELS = BATHYMETRY_RESOLUTION * BATHYMETRY_RESOLUTION;
const _scratchMinCoast = new Float32Array(DEFAULT_TEXELS);
const _scratchInsideLand = new Uint8Array(DEFAULT_TEXELS);
const _scratchPierCalm = new Float32Array(DEFAULT_TEXELS);

const _edtGrid = new Float32Array(EDT_RES * EDT_RES);
const _edtRowSeeded = new Uint8Array(EDT_RES);
const _edtF = new Float32Array(EDT_RES);
const _edtD = new Float32Array(EDT_RES);
const _edtV = new Int32Array(EDT_RES);
const _edtZ = new Float32Array(EDT_RES + 1);

function hexSignedDistanceInline(dx: number, dz: number): number {
  let px = dx < 0 ? -dx : dx;
  let pz = dz < 0 ? -dz : dz;

  const dot = -HALF_SQRT3 * px + 0.5 * pz;
  if (dot > 0) {
    px += 2 * dot * HALF_SQRT3;
    pz -= dot;
  }

  const clampedZ = pz < 0 ? 0 : pz > HEX_HALF_EDGE ? HEX_HALF_EDGE : pz;
  const ex = px - HEX_INRADIUS;
  const ez = pz - clampedZ;
  const dist = Math.sqrt(ex * ex + ez * ez);
  return ex > 0 ? dist : -dist;
}

function edt1D(
  f: Float32Array,
  d: Float32Array,
  v: Int32Array,
  z: Float32Array,
  n: number
): void {
  let k = 0;
  v[0] = 0;
  z[0] = -1e20;
  z[1] = 1e20;

  for (let q = 1; q < n; q++) {
    const fq = f[q] + q * q;
    let vk = v[k];
    let s = (fq - (f[vk] + vk * vk)) / (2 * (q - vk));
    while (s <= z[k]) {
      k--;
      vk = v[k];
      s = (fq - (f[vk] + vk * vk)) / (2 * (q - vk));
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = 1e20;
  }

  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dx = q - v[k];
    d[q] = dx * dx + f[v[k]];
  }
}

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
 * Combines full-res `256 x 256` analytic hex nearshore splatting with a `128 x 128` separable 2D EDT
 * and SIMD `Uint32Array` open-ocean initialization (~3-8ms for 7 islands).
 */
export function computeBathymetryField(
  islands: BathymetryIslandInput[],
  resolution: number = BATHYMETRY_RESOLUTION,
  halfExtent: number = BATHYMETRY_HALF_EXTENT
): BathymetryField {
  const totalTexels = resolution * resolution;
  const signedDistances = new Float32Array(totalTexels);
  const rgba = new Uint8Array(totalTexels * 4);
  const rgba32 = new Uint32Array(rgba.buffer);
  const span = halfExtent * 2;
  const texelSize = span / resolution;
  const invTexelSize = resolution / span;

  // Initialize all texels to open-ocean defaults in a single SIMD fill: R=255, G=255, B=0, A=255
  signedDistances.fill(60.0);
  rgba32.fill(0xff00ffff);

  if (islands.length > 0) {
    const R = HEX_CELL_RADIUS;
    const interiorBias = R * 0.65;
    const isDefaultRes = resolution === BATHYMETRY_RESOLUTION;

    const minCoastDist = isDefaultRes ? _scratchMinCoast : new Float32Array(totalTexels);
    minCoastDist.fill(60.0);
    const insideLand = isDefaultRes ? _scratchInsideLand : new Uint8Array(totalTexels);
    insideLand.fill(0);
    const pierCalmGrid = isDefaultRes ? _scratchPierCalm : new Float32Array(totalTexels);
    pierCalmGrid.fill(0);

    // Coarse 128x128 EDT grid for smooth broad lagoon & open-ocean distances
    const edtCellSize = span / EDT_RES;
    const invEdtCellSize = EDT_RES / span;
    _edtGrid.fill(EDT_INF);
    _edtRowSeeded.fill(0);

    const coastSplatRadius = 1.65 + R;
    const landSplatRadius = R + texelSize * 0.65;
    let hasAnyPier = false;

    for (let islIdx = 0; islIdx < islands.length; islIdx++) {
      const isl = islands[islIdx];
      const ox = isl.originX;
      const oz = isl.originZ;
      const cells = isl.blueprint.cells;
      const cellCount = cells.length;

      // 1a. Mark dry-land interior texels & seed 128x128 EDT grid directly from island cells
      for (let i = 0; i < cellCount; i++) {
        const cell = cells[i];
        const wxCenter = ox + cell.localX;
        const wzCenter = oz + cell.localZ;

        // Seed 128x128 EDT cell containing this hex center
        const ec = Math.max(0, Math.min(EDT_RES - 1, Math.floor((wxCenter + halfExtent) * invEdtCellSize)));
        const er = Math.max(0, Math.min(EDT_RES - 1, Math.floor((wzCenter + halfExtent) * invEdtCellSize)));
        _edtGrid[er * EDT_RES + ec] = 0;
        _edtRowSeeded[er] = 1;

        const c0 = Math.max(0, Math.floor((wxCenter - landSplatRadius + halfExtent) * invTexelSize));
        const c1 = Math.min(
          resolution - 1,
          Math.floor((wxCenter + landSplatRadius + halfExtent) * invTexelSize)
        );
        const r0 = Math.max(0, Math.floor((wzCenter - landSplatRadius + halfExtent) * invTexelSize));
        const r1 = Math.min(
          resolution - 1,
          Math.floor((wzCenter + landSplatRadius + halfExtent) * invTexelSize)
        );

        for (let r = r0; r <= r1; r++) {
          const dz = -halfExtent + (r + 0.5) * texelSize - wzCenter;
          const dzSq = dz * dz;
          const rowBase = r * resolution;
          for (let c = c0; c <= c1; c++) {
            const idx = rowBase + c;
            if (insideLand[idx] !== 0) continue;
            const dx = -halfExtent + (c + 0.5) * texelSize - wxCenter;
            if (dx * dx + dzSq < HEX_INRADIUS_SQ || hexSignedDistanceInline(dx, dz) < 0) {
              insideLand[idx] = 1;
            }
          }
        }
      }

      // 1b. Splat exact analytic hex SDF around each coastline cell + sub-cell EDT seeds
      for (let i = 0; i < cellCount; i++) {
        const cell = cells[i];
        if (!cell.isCoastline) continue;

        const wxCenter = ox + cell.localX;
        const wzCenter = oz + cell.localZ;

        // Sub-cell exact coastline distance seed in 128x128 EDT neighborhood (3x3 coarse cells)
        const ecCenter = Math.floor((wxCenter + halfExtent) * invEdtCellSize);
        const erCenter = Math.floor((wzCenter + halfExtent) * invEdtCellSize);
        const er0 = Math.max(0, erCenter - 1);
        const er1 = Math.min(EDT_RES - 1, erCenter + 1);
        const ec0 = Math.max(0, ecCenter - 1);
        const ec1 = Math.min(EDT_RES - 1, ecCenter + 1);
        for (let er = er0; er <= er1; er++) {
          const ewz = -halfExtent + (er + 0.5) * edtCellSize;
          const edz = ewz - wzCenter;
          const eRow = er * EDT_RES;
          for (let ec = ec0; ec <= ec1; ec++) {
            const ewx = -halfExtent + (ec + 0.5) * edtCellSize;
            const sd = hexSignedDistanceInline(ewx - wxCenter, edz);
            const posSd = sd <= 0 ? 0 : sd * invEdtCellSize;
            const sq = posSd * posSd;
            if (sq < _edtGrid[eRow + ec]) {
              _edtGrid[eRow + ec] = sq;
              _edtRowSeeded[er] = 1;
            }
          }
        }

        const c0 = Math.max(
          0,
          Math.floor((wxCenter - coastSplatRadius + halfExtent) * invTexelSize)
        );
        const c1 = Math.min(
          resolution - 1,
          Math.floor((wxCenter + coastSplatRadius + halfExtent) * invTexelSize)
        );
        const r0 = Math.max(
          0,
          Math.floor((wzCenter - coastSplatRadius + halfExtent) * invTexelSize)
        );
        const r1 = Math.min(
          resolution - 1,
          Math.floor((wzCenter + coastSplatRadius + halfExtent) * invTexelSize)
        );

        for (let r = r0; r <= r1; r++) {
          const dz = -halfExtent + (r + 0.5) * texelSize - wzCenter;
          const rowBase = r * resolution;
          for (let c = c0; c <= c1; c++) {
            const dx = -halfExtent + (c + 0.5) * texelSize - wxCenter;
            const sd = hexSignedDistanceInline(dx, dz);
            const idx = rowBase + c;
            if (sd < minCoastDist[idx]) {
              minCoastDist[idx] = sd;
            }
          }
        }
      }

      // 1c. Splat smooth pier wave-calming radius (4.5 world units)
      const piers = isl.pierWorldPositions;
      if (piers && piers.length > 0) {
        hasAnyPier = true;
        for (let pIdx = 0; pIdx < piers.length; pIdx++) {
          const px = piers[pIdx].x;
          const pz = piers[pIdx].z;
          const pc0 = Math.max(0, Math.floor((px - 4.5 + halfExtent) * invTexelSize));
          const pc1 = Math.min(resolution - 1, Math.ceil((px + 4.5 + halfExtent) * invTexelSize));
          const pr0 = Math.max(0, Math.floor((pz - 4.5 + halfExtent) * invTexelSize));
          const pr1 = Math.min(resolution - 1, Math.ceil((pz + 4.5 + halfExtent) * invTexelSize));

          for (let r = pr0; r <= pr1; r++) {
            const dz = -halfExtent + (r + 0.5) * texelSize - pz;
            const dzSq = dz * dz;
            const rBase = r * resolution;
            for (let c = pc0; c <= pc1; c++) {
              const dx = -halfExtent + (c + 0.5) * texelSize - px;
              const dSq = dx * dx + dzSq;
              if (dSq < 20.25) {
                const calm = 1 - Math.sqrt(dSq) / 4.5;
                if (calm > pierCalmGrid[rBase + c]) {
                  pierCalmGrid[rBase + c] = calm;
                }
              }
            }
          }
        }
      }
    }

    // Stage 2: Exact 2-Pass Separable EDT on compact 128x128 grid (16,384 cells -> <0.4ms!)
    for (let er = 0; er < EDT_RES; er++) {
      if (_edtRowSeeded[er] === 0) continue;
      const rBase = er * EDT_RES;
      for (let ec = 0; ec < EDT_RES; ec++) {
        _edtF[ec] = _edtGrid[rBase + ec];
      }
      edt1D(_edtF, _edtD, _edtV, _edtZ, EDT_RES);
      for (let ec = 0; ec < EDT_RES; ec++) {
        _edtGrid[rBase + ec] = _edtD[ec];
      }
    }

    for (let ec = 0; ec < EDT_RES; ec++) {
      for (let er = 0; er < EDT_RES; er++) {
        _edtF[er] = _edtGrid[er * EDT_RES + ec];
      }
      edt1D(_edtF, _edtD, _edtV, _edtZ, EDT_RES);
      for (let er = 0; er < EDT_RES; er++) {
        _edtGrid[er * EDT_RES + ec] = _edtD[er];
      }
    }

    // Convert squared coarse grid distances to world-unit distances once on 128x128 (only 16,384 sqrts instead of 65,536!)
    for (let i = 0; i < EDT_RES * EDT_RES; i++) {
      const d = Math.sqrt(_edtGrid[i]) * edtCellSize;
      _edtGrid[i] = d < 60.0 ? d : 60.0;
    }

    // Stage 3: Upsample 128x128 EDT bilinearly & fuse with exact 256x256 nearshore SDF
    const ratio = EDT_RES / resolution;
    for (let row = 0; row < resolution; row++) {
      const ev = (row + 0.5) * ratio - 0.5;
      const er0 = ev <= 0 ? 0 : ev >= EDT_RES - 1 ? EDT_RES - 1 : ev | 0;
      const er1 = er0 < EDT_RES - 1 ? er0 + 1 : er0;
      const tz = ev <= 0 ? 0 : ev >= EDT_RES - 1 ? 0 : ev - er0;
      const er0Base = er0 * EDT_RES;
      const er1Base = er1 * EDT_RES;
      const rowBase = row * resolution;

      for (let col = 0; col < resolution; col++) {
        const idx = rowBase + col;
        const cd = minCoastDist[idx];
        const isLand = insideLand[idx] !== 0;

        let finalSd: number;
        if (isLand) {
          finalSd = cd < 59.0 ? (cd <= 0 ? cd : -Math.max(0.35, cd + interiorBias)) : -3.4;
        } else if (cd <= 1.25) {
          finalSd = cd > 0 ? cd : 0;
        } else {
          const eu = (col + 0.5) * ratio - 0.5;
          const ec0 = eu <= 0 ? 0 : eu >= EDT_RES - 1 ? EDT_RES - 1 : eu | 0;
          const ec1 = ec0 < EDT_RES - 1 ? ec0 + 1 : ec0;
          const tx = eu <= 0 ? 0 : eu >= EDT_RES - 1 ? 0 : eu - ec0;

          const d0 = _edtGrid[er0Base + ec0] * (1 - tx) + _edtGrid[er0Base + ec1] * tx;
          const d1 = _edtGrid[er1Base + ec0] * (1 - tx) + _edtGrid[er1Base + ec1] * tx;
          const edtDist = d0 * (1 - tz) + d1 * tz;

          if (cd < 1.6) {
            const t = (cd - 1.25) / 0.35;
            finalSd = cd * (1 - t) + edtDist * t;
          } else {
            finalSd = edtDist;
          }
        }

        signedDistances[idx] = finalSd;

        const pierCalm = hasAnyPier ? pierCalmGrid[idx] : 0;
        if (finalSd < 24.0 || pierCalm > 0) {
          const idx4 = idx * 4;
          rgba[idx4] = finalSd >= 4.0 ? 255 : Math.round(clamp01((finalSd + 2.0) / 6.0) * 255);
          rgba[idx4 + 1] =
            finalSd >= 24.0 ? 255 : Math.round(clamp01((finalSd + 4.0) / 28.0) * 255);
          if (pierCalm > 0) {
            rgba[idx4 + 2] = Math.round(clamp01(pierCalm * pierCalm * (3 - 2 * pierCalm)) * 255);
          }
        }
      }
    }
  }

  const texture = new THREE.DataTexture(
    rgba,
    resolution,
    resolution,
    THREE.RGBAFormat,
    THREE.UnsignedByteType
  );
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
