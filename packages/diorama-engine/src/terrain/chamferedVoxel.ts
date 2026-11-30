import * as THREE from 'three';
import {
  HEX_CELL_RADIUS,
  createPrng,
  type BiomeId,
  type IslandBlueprint,
  type TerrainCell,
} from '@archipelago/schema';

export interface BiomeTerrainPalette {
  cliffDeep: THREE.Color;
  cliffMid: THREE.Color;
  cliffHigh: THREE.Color;
  wetShoreRock: THREE.Color;
  beachSand: THREE.Color;
  beachAccent: THREE.Color;
  turfLow: THREE.Color;
  turfMid: THREE.Color;
  turfHigh: THREE.Color;
  peakCap: THREE.Color;
  blossomOrSnowAccent: THREE.Color;
}

const SQRT3 = Math.sqrt(3);
const HALF_SQRT3 = SQRT3 * 0.5;

// Precompute pointy-Z unit hexagon vertices (angles: 30°, 90°, 150°, 210°, 270°, 330°)
const HEX_UNIT_X = new Float64Array(6);
const HEX_UNIT_Z = new Float64Array(6);
for (let i = 0; i < 6; i++) {
  const rad = ((i * 60 + 30) * Math.PI) / 180;
  HEX_UNIT_X[i] = Math.cos(rad);
  HEX_UNIT_Z[i] = Math.sin(rad);
}

/**
 * Exact 2D Euclidean signed distance to a pointy-Z regular hexagon centered at (0, 0)
 * with circumradius R (`HEX_CELL_RADIUS = 0.68`).
 * Negative inside the hexagon, 0 on the boundary, positive outside.
 */
export function pointyHexSignedDistance2D(
  dx: number,
  dz: number,
  circumradius: number = HEX_CELL_RADIUS
): number {
  const inradius = circumradius * HALF_SQRT3;
  const halfEdge = circumradius * 0.5;

  let px = Math.abs(dx);
  let pz = Math.abs(dz);

  // Reflect across the 60-degree symmetry line (-sqrt(3)/2, 0.5) so top slanted edge maps onto vertical right edge
  const dot = -HALF_SQRT3 * px + 0.5 * pz;
  if (dot > 0) {
    px -= 2 * dot * -HALF_SQRT3;
    pz -= 2 * dot * 0.5;
  }

  const clampedZ = Math.max(0, Math.min(halfEdge, pz));
  const ex = px - inradius;
  const ez = pz - clampedZ;
  const dist = Math.sqrt(ex * ex + ez * ez);
  return ex > 0 ? dist : -dist;
}

export function getBiomeTerrainPalette(biome: BiomeId): BiomeTerrainPalette {
  switch (biome) {
    case 'pine':
      return {
        cliffDeep: new THREE.Color('#4b4843'),
        cliffMid: new THREE.Color('#777066'),
        cliffHigh: new THREE.Color('#978f82'),
        wetShoreRock: new THREE.Color('#3f423e'),
        beachSand: new THREE.Color('#e6cf9c'),
        beachAccent: new THREE.Color('#d3b882'),
        turfLow: new THREE.Color('#63af56'),
        turfMid: new THREE.Color('#4e9949'),
        turfHigh: new THREE.Color('#3f8442'),
        peakCap: new THREE.Color('#76b85c'),
        blossomOrSnowAccent: new THREE.Color('#88c966'),
      };
    case 'sakura':
      return {
        cliffDeep: new THREE.Color('#635b58'),
        cliffMid: new THREE.Color('#8e837e'),
        cliffHigh: new THREE.Color('#afa39d'),
        wetShoreRock: new THREE.Color('#514a49'),
        beachSand: new THREE.Color('#f1e2ce'),
        beachAccent: new THREE.Color('#e2ccb5'),
        turfLow: new THREE.Color('#74b670'),
        turfMid: new THREE.Color('#60a365'),
        turfHigh: new THREE.Color('#52915c'),
        peakCap: new THREE.Color('#7ebd78'),
        blossomOrSnowAccent: new THREE.Color('#f4b6c8'),
      };
    case 'tropical':
      return {
        cliffDeep: new THREE.Color('#6f5e4c'),
        cliffMid: new THREE.Color('#9e886d'),
        cliffHigh: new THREE.Color('#c3ae8e'),
        wetShoreRock: new THREE.Color('#5a5346'),
        beachSand: new THREE.Color('#f8e8c0'),
        beachAccent: new THREE.Color('#ecd39c'),
        turfLow: new THREE.Color('#5ac45c'),
        turfMid: new THREE.Color('#3da852'),
        turfHigh: new THREE.Color('#2b8d48'),
        peakCap: new THREE.Color('#6fd165'),
        blossomOrSnowAccent: new THREE.Color('#82db69'),
      };
    case 'fjord':
      return {
        cliffDeep: new THREE.Color('#272e38'),
        cliffMid: new THREE.Color('#424c5a'),
        cliffHigh: new THREE.Color('#5b6778'),
        wetShoreRock: new THREE.Color('#1f2630'),
        beachSand: new THREE.Color('#838b94'),
        beachAccent: new THREE.Color('#6c747e'),
        turfLow: new THREE.Color('#5c8e74'),
        turfMid: new THREE.Color('#4d7d68'),
        turfHigh: new THREE.Color('#6d9786'),
        peakCap: new THREE.Color('#e8f1f8'),
        blossomOrSnowAccent: new THREE.Color('#dce9f5'),
      };
  }
}

interface IndexedAccumulator {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  indices: Uint16Array;
  vCount: number;
  iCount: number;
}

function createIndexedAccumulator(maxVerts: number, maxIndices: number): IndexedAccumulator {
  return {
    positions: new Float32Array(Math.max(9, maxVerts * 3)),
    normals: new Float32Array(Math.max(9, maxVerts * 3)),
    colors: new Float32Array(Math.max(9, maxVerts * 3)),
    indices: new Uint16Array(Math.max(9, maxIndices)),
    vCount: 0,
    iCount: 0,
  };
}

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

function setShadedRgb(out: RgbColor, src: THREE.Color, lightDelta: number): void {
  const factor = 1 + lightDelta * 1.85;
  out.r = Math.min(1, Math.max(0, src.r * factor));
  out.g = Math.min(1, Math.max(0, src.g * factor));
  out.b = Math.min(1, Math.max(0, src.b * factor));
}

function setScaledRgb(out: RgbColor, src: RgbColor | THREE.Color, scale: number): void {
  out.r = Math.min(1, Math.max(0, src.r * scale));
  out.g = Math.min(1, Math.max(0, src.g * scale));
  out.b = Math.min(1, Math.max(0, src.b * scale));
}

function setLerpRgb(
  out: RgbColor,
  a: RgbColor | THREE.Color,
  b: RgbColor | THREE.Color,
  t: number
): void {
  const inv = 1 - t;
  out.r = a.r * inv + b.r * t;
  out.g = a.g * inv + b.g * t;
  out.b = a.b * inv + b.b * t;
}

const _wobbleUx = new Float64Array(6);
const _wobbleUz = new Float64Array(6);

function prepareWobbledHexBasis(jitterSeed: number): void {
  for (let i = 0; i < 6; i++) {
    const w = jitterSeed !== 0 ? 1 + Math.sin(jitterSeed + i * 2.1) * 0.018 : 1;
    _wobbleUx[i] = HEX_UNIT_X[i] * w;
    _wobbleUz[i] = HEX_UNIT_Z[i] * w;
  }
}

/**
 * Emits a 6-vertex hex ring at `(cx, y, cz)` with radius `r` and returns its base vertex index.
 */
function pushHexRingVertices(
  acc: IndexedAccumulator,
  cx: number,
  cz: number,
  y: number,
  r: number,
  color: RgbColor,
  nyBias = 0.25
): number {
  const startV = acc.vCount;
  const pos = acc.positions;
  const nrm = acc.normals;
  const col = acc.colors;
  const nHoriz = Math.sqrt(Math.max(0, 1 - nyBias * nyBias));

  for (let i = 0; i < 6; i++) {
    const o = (startV + i) * 3;
    pos[o] = cx + _wobbleUx[i] * r;
    pos[o + 1] = y;
    pos[o + 2] = cz + _wobbleUz[i] * r;

    nrm[o] = HEX_UNIT_X[i] * nHoriz;
    nrm[o + 1] = nyBias;
    nrm[o + 2] = HEX_UNIT_Z[i] * nHoriz;

    col[o] = color.r;
    col[o + 1] = color.g;
    col[o + 2] = color.b;
  }

  acc.vCount = startV + 6;
  return startV;
}

/**
 * Connects two 6-vertex hex rings (`ring0` -> `ring1`) with 12 outward-facing indexed triangles.
 */
function stitchHexRings(acc: IndexedAccumulator, ring0: number, ring1: number): void {
  const idx = acc.indices;
  let ic = acc.iCount;
  for (let i = 0; i < 6; i++) {
    const next = i === 5 ? 0 : i + 1;
    const a = ring0 + i;
    const b = ring0 + next;
    const d = ring1 + i;
    const e = ring1 + next;

    idx[ic] = a;
    idx[ic + 1] = d;
    idx[ic + 2] = e;
    idx[ic + 3] = a;
    idx[ic + 4] = e;
    idx[ic + 5] = b;
    ic += 6;
  }
  acc.iCount = ic;
}

/**
 * Caps a 6-vertex rim ring with 1 center crown vertex and 6 upward-facing indexed triangles.
 */
function capHexRingWithCenter(
  acc: IndexedAccumulator,
  rimRing: number,
  cx: number,
  centerY: number,
  cz: number,
  centerColor: RgbColor
): void {
  const centerV = acc.vCount;
  const o = centerV * 3;
  acc.positions[o] = cx;
  acc.positions[o + 1] = centerY;
  acc.positions[o + 2] = cz;
  acc.normals[o] = 0;
  acc.normals[o + 1] = 1;
  acc.normals[o + 2] = 0;
  acc.colors[o] = centerColor.r;
  acc.colors[o + 1] = centerColor.g;
  acc.colors[o + 2] = centerColor.b;
  acc.vCount = centerV + 1;

  const idx = acc.indices;
  let ic = acc.iCount;
  for (let i = 0; i < 6; i++) {
    const next = i === 5 ? 0 : i + 1;
    idx[ic] = centerV;
    idx[ic + 1] = rimRing + next;
    idx[ic + 2] = rimRing + i;
    ic += 3;
  }
  acc.iCount = ic;
}

function appendCoastalBoulderIndexed(
  acc: IndexedAccumulator,
  cx: number,
  cy: number,
  cz: number,
  radius: number,
  height: number,
  rotY: number,
  baseColor: RgbColor,
  topColor: RgbColor
): void {
  const baseRing = acc.vCount;
  const midRing = baseRing + 6;
  const pos = acc.positions;
  const nrm = acc.normals;
  const col = acc.colors;

  const y0 = cy - height * 0.45;
  const y1 = cy + height * 0.35;
  const y2 = cy + height * 0.68;

  for (let i = 0; i < 6; i++) {
    const a = rotY + (i * Math.PI) / 3;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const r = radius * ((i & 1) === 0 ? 1.0 : 0.84);
    const x = ca * r;
    const z = sa * r;

    const o0 = (baseRing + i) * 3;
    pos[o0] = cx + x;
    pos[o0 + 1] = y0;
    pos[o0 + 2] = cz + z;
    nrm[o0] = ca * 0.92;
    nrm[o0 + 1] = 0.39;
    nrm[o0 + 2] = sa * 0.92;
    col[o0] = baseColor.r;
    col[o0 + 1] = baseColor.g;
    col[o0 + 2] = baseColor.b;

    const o1 = (midRing + i) * 3;
    pos[o1] = cx + x * 0.88;
    pos[o1 + 1] = y1;
    pos[o1 + 2] = cz + z * 0.88;
    nrm[o1] = ca * 0.7;
    nrm[o1 + 1] = 0.71;
    nrm[o1 + 2] = sa * 0.7;
    col[o1] = topColor.r;
    col[o1 + 1] = topColor.g;
    col[o1 + 2] = topColor.b;
  }

  acc.vCount = baseRing + 12;
  stitchHexRings(acc, baseRing, midRing);
  capHexRingWithCenter(acc, midRing, cx, y2, cz, topColor);
}

interface RawIndexedBuffers {
  cliffPos: Float32Array;
  cliffNrm: Float32Array;
  cliffCol: Float32Array;
  cliffIdx: Uint16Array;
  capPos: Float32Array;
  capNrm: Float32Array;
  capCol: Float32Array;
  capIdx: Uint16Array;
}

const TERRAIN_RAW_CACHE_MAX = 48;
const terrainRawBufferCache = new Map<string, RawIndexedBuffers>();

function makeIndexedTerrainGeom(
  pos: Float32Array,
  nrm: Float32Array,
  col: Float32Array,
  idx: Uint16Array
): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geom.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geom.setIndex(new THREE.BufferAttribute(idx, 1));
  geom.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.2, 0), 15.0);
  return geom;
}

export interface MergedIslandGeometries {
  cliffGeometry: THREE.BufferGeometry;
  capGeometry: THREE.BufferGeometry;
}

/**
 * Builds merged, indexed, vertex-colored chamfered hex cliff & overhanging turf/sand/snow cap geometries
 * for an entire IslandBlueprint in just 2 draw calls (< 55 KB per buffer, V8 nursery-friendly!).
 */
export function buildMergedIslandTerrainGeometries(
  blueprint: IslandBlueprint
): MergedIslandGeometries {
  const cacheKey = `${blueprint.seed.seed >>> 0}:${blueprint.seed.biome}`;
  const cachedRaw = terrainRawBufferCache.get(cacheKey);
  if (cachedRaw) {
    return {
      cliffGeometry: makeIndexedTerrainGeom(
        cachedRaw.cliffPos,
        cachedRaw.cliffNrm,
        cachedRaw.cliffCol,
        cachedRaw.cliffIdx
      ),
      capGeometry: makeIndexedTerrainGeom(
        cachedRaw.capPos,
        cachedRaw.capNrm,
        cachedRaw.capCol,
        cachedRaw.capIdx
      ),
    };
  }

  const palette = getBiomeTerrainPalette(blueprint.seed.biome);
  const rng = createPrng((blueprint.seed.seed ^ 0x9e3779b9) >>> 0);

  const cellCount = blueprint.cells.length;
  // Indexed ring stacks keep vertex buffers compact (< 64 KB -> zero OS VirtualAlloc stalls!)
  const maxCliffVerts = Math.max(24, cellCount * 42);
  const maxCliffIndices = Math.max(36, cellCount * 234);
  const maxCapVerts = Math.max(25, cellCount * 25);
  const maxCapIndices = Math.max(36, cellCount * 126);

  const cliffAcc = createIndexedAccumulator(maxCliffVerts, maxCliffIndices);
  const capAcc = createIndexedAccumulator(maxCapVerts, maxCapIndices);

  const cBottom: RgbColor = { r: 0, g: 0, b: 0 };
  const cWaterline: RgbColor = { r: 0, g: 0, b: 0 };
  const cMidCliff: RgbColor = { r: 0, g: 0, b: 0 };
  const cUpperCliff: RgbColor = { r: 0, g: 0, b: 0 };
  const cUndercut: RgbColor = { r: 0, g: 0, b: 0 };
  setScaledRgb(cUndercut, palette.cliffMid, 0.76);

  const cCapUnder: RgbColor = { r: 0, g: 0, b: 0 };
  const cCapRimLow: RgbColor = { r: 0, g: 0, b: 0 };
  const cCapRimHigh: RgbColor = { r: 0, g: 0, b: 0 };
  const cCapBevel: RgbColor = { r: 0, g: 0, b: 0 };
  const cCapTop: RgbColor = { r: 0, g: 0, b: 0 };

  const R = HEX_CELL_RADIUS;
  const rSeabed = R * 1.07;
  const rWater = R * 0.985;
  const rMid = R * 0.975;
  const rStrata = R * 0.95;
  const rUpper = R * 0.955;
  const rNeck = R * 0.9;
  const rTopBevel = R * 0.85;

  for (let idx = 0; idx < cellCount; idx++) {
    const cell = blueprint.cells[idx];
    const shadeJitter = (rng() - 0.5) * 0.065;
    const geomJitter = rng() * Math.PI * 2;
    prepareWobbledHexBasis(geomJitter);

    const isBeach = cell.tier === 0;
    const capThickness = isBeach ? 0.16 : 0.23;
    const capBottomY = cell.surfaceY - capThickness;
    const seabedY = -1.45;
    const waterlineY = Math.min(-0.08, capBottomY - 0.14);

    // 1. Indexed chamfered cliff column
    setShadedRgb(cBottom, palette.cliffDeep, -0.06 + shadeJitter * 0.4);
    setShadedRgb(
      cWaterline,
      cell.isCoastline ? palette.wetShoreRock : palette.cliffDeep,
      shadeJitter * 0.5
    );
    setShadedRgb(cMidCliff, palette.cliffMid, shadeJitter);
    setShadedRgb(cUpperCliff, palette.cliffHigh, shadeJitter);

    let prevCliffRing: number;
    if (cell.isCoastline) {
      const r0 = pushHexRingVertices(cliffAcc, cell.localX, cell.localZ, seabedY, rSeabed, cBottom, 0.1);
      const r1 = pushHexRingVertices(cliffAcc, cell.localX, cell.localZ, waterlineY, rWater, cWaterline, 0.1);
      stitchHexRings(cliffAcc, r0, r1);
      prevCliffRing = r1;
    } else {
      prevCliffRing = pushHexRingVertices(cliffAcc, cell.localX, cell.localZ, waterlineY, rWater, cWaterline, 0.1);
    }

    if (cell.tier >= 2 && capBottomY > 0.95) {
      const strataY = capBottomY * 0.52;
      const r2 = pushHexRingVertices(cliffAcc, cell.localX, cell.localZ, strataY - 0.05, rMid, cMidCliff, 0.15);
      const r3 = pushHexRingVertices(cliffAcc, cell.localX, cell.localZ, strataY + 0.05, rStrata, cUpperCliff, 0.25);
      const r4 = pushHexRingVertices(cliffAcc, cell.localX, cell.localZ, capBottomY - 0.05, rUpper, cUpperCliff, 0.15);
      stitchHexRings(cliffAcc, prevCliffRing, r2);
      stitchHexRings(cliffAcc, r2, r3);
      stitchHexRings(cliffAcc, r3, r4);
      prevCliffRing = r4;
    } else {
      const r4 = pushHexRingVertices(cliffAcc, cell.localX, cell.localZ, capBottomY - 0.05, rUpper, cUpperCliff, 0.15);
      stitchHexRings(cliffAcc, prevCliffRing, r4);
      prevCliffRing = r4;
    }

    const rNeckRing = pushHexRingVertices(
      cliffAcc,
      cell.localX,
      cell.localZ,
      capBottomY + 0.01,
      rNeck,
      cUndercut,
      -0.25
    );
    stitchHexRings(cliffAcc, prevCliffRing, rNeckRing);

    // 2. Indexed overhanging beveled pillow cap (25 vertices total per cell!)
    chooseCapColorsFast(
      cell,
      blueprint.seed.biome,
      palette,
      shadeJitter,
      rng,
      cCapUnder,
      cCapRimLow,
      cCapRimHigh,
      cCapBevel,
      cCapTop
    );

    const overhangScale = isBeach ? 1.02 : 1.045;
    const rOverhang = R * overhangScale;
    const rOverhangUpper = R * (overhangScale - 0.015);
    const midLowY = capBottomY + capThickness * 0.26;
    const midHighY = capBottomY + capThickness * 0.72;
    const bevelTopY = cell.surfaceY - 0.015;
    const crownY = cell.surfaceY + (isBeach ? 0.018 : 0.03);

    const capR0 = pushHexRingVertices(capAcc, cell.localX, cell.localZ, capBottomY, rNeck, cCapUnder, -0.5);
    const capR1 = pushHexRingVertices(capAcc, cell.localX, cell.localZ, midLowY, rOverhang, cCapRimLow, 0.1);
    const capR2 = pushHexRingVertices(capAcc, cell.localX, cell.localZ, midHighY, rOverhangUpper, cCapRimHigh, 0.35);
    const capR3 = pushHexRingVertices(capAcc, cell.localX, cell.localZ, bevelTopY, rTopBevel, cCapBevel, 0.85);
    stitchHexRings(capAcc, capR0, capR1);
    stitchHexRings(capAcc, capR1, capR2);
    stitchHexRings(capAcc, capR2, capR3);
    capHexRingWithCenter(capAcc, capR3, cell.localX, crownY, cell.localZ, cCapTop);

    // 3. Occasional chamfered coastal boulders along rocky shorelines
    if (cell.isCoastline && rng() < 0.34) {
      const outAngle = Math.atan2(cell.localZ, cell.localX) + (rng() - 0.5) * 0.65;
      const distOut = R * (0.78 + rng() * 0.38);
      const bx = cell.localX + Math.cos(outAngle) * distOut;
      const bz = cell.localZ + Math.sin(outAngle) * distOut;
      const bRadius = 0.16 + rng() * 0.17;
      const bHeight = 0.22 + rng() * 0.24;
      appendCoastalBoulderIndexed(
        cliffAcc,
        bx,
        0.04 + rng() * 0.12,
        bz,
        bRadius,
        bHeight,
        rng() * Math.PI,
        cWaterline,
        cUpperCliff
      );
    }
  }

  const cliffVFloats = cliffAcc.vCount * 3;
  const cliffPos = cliffAcc.positions.subarray(0, cliffVFloats);
  const cliffNrm = cliffAcc.normals.subarray(0, cliffVFloats);
  const cliffCol = cliffAcc.colors.subarray(0, cliffVFloats);
  const cliffIdx = cliffAcc.indices.subarray(0, cliffAcc.iCount);

  const capVFloats = capAcc.vCount * 3;
  const capPos = capAcc.positions.subarray(0, capVFloats);
  const capNrm = capAcc.normals.subarray(0, capVFloats);
  const capCol = capAcc.colors.subarray(0, capVFloats);
  const capIdx = capAcc.indices.subarray(0, capAcc.iCount);

  if (terrainRawBufferCache.size >= TERRAIN_RAW_CACHE_MAX) {
    const oldest = terrainRawBufferCache.keys().next().value;
    if (oldest !== undefined) terrainRawBufferCache.delete(oldest);
  }
  terrainRawBufferCache.set(cacheKey, {
    cliffPos,
    cliffNrm,
    cliffCol,
    cliffIdx,
    capPos,
    capNrm,
    capCol,
    capIdx,
  });

  return {
    cliffGeometry: makeIndexedTerrainGeom(cliffPos, cliffNrm, cliffCol, cliffIdx),
    capGeometry: makeIndexedTerrainGeom(capPos, capNrm, capCol, capIdx),
  };
}

function chooseCapColorsFast(
  cell: TerrainCell,
  biome: BiomeId,
  palette: BiomeTerrainPalette,
  shadeJitter: number,
  rng: () => number,
  outUnder: RgbColor,
  outRimLow: RgbColor,
  outRimHigh: RgbColor,
  outBevel: RgbColor,
  outTop: RgbColor
): void {
  if (cell.tier === 0) {
    setShadedRgb(outTop, palette.beachSand, shadeJitter * 0.6);
    setLerpRgb(outBevel, palette.beachSand, palette.beachAccent, 0.35);
    setScaledRgb(outRimHigh, palette.beachAccent, 1.0);
    setScaledRgb(outRimLow, palette.beachAccent, 0.88);
    setScaledRgb(outUnder, palette.beachAccent, 0.72);
    return;
  }

  if (biome === 'fjord' && cell.tier >= 3) {
    const snowMix = cell.tier === 4 ? 0.94 : 0.68;
    setLerpRgb(outTop, palette.turfHigh, palette.peakCap, snowMix);
    setScaledRgb(outTop, outTop, 1 + shadeJitter * 0.55);
    setLerpRgb(outBevel, palette.turfMid, palette.blossomOrSnowAccent, snowMix * 0.85);
    setLerpRgb(outRimHigh, palette.turfMid, palette.blossomOrSnowAccent, snowMix * 0.6);
    setScaledRgb(outRimLow, palette.turfLow, 0.84);
    setScaledRgb(outUnder, palette.cliffMid, 0.7);
    return;
  }

  const baseTurf =
    cell.tier === 1
      ? palette.turfLow
      : cell.tier === 2
        ? palette.turfMid
        : cell.tier === 3
          ? palette.turfHigh
          : palette.peakCap;

  setShadedRgb(outTop, baseTurf, shadeJitter * 0.75);

  if (biome === 'sakura' && cell.tier >= 2 && rng() < 0.28) {
    setLerpRgb(outTop, outTop, palette.blossomOrSnowAccent, 0.28);
  }

  setScaledRgb(outBevel, outTop, 1.06);
  setScaledRgb(outRimHigh, baseTurf, 0.92);
  setScaledRgb(outRimLow, baseTurf, 0.78);
  setScaledRgb(outUnder, baseTurf, 0.58);
}
