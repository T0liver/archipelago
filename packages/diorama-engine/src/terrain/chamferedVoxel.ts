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
const HEX_UNIT_VERTS: readonly [number, number][] = Array.from({ length: 6 }, (_, i) => {
  const rad = ((i * 60 + 30) * Math.PI) / 180;
  return [Math.cos(rad), Math.sin(rad)] as [number, number];
});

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
  const dist = Math.hypot(ex, ez);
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

interface GeometryAccumulator {
  positions: number[];
  normals: number[];
  colors: number[];
}

function createAccumulator(): GeometryAccumulator {
  return { positions: [], normals: [], colors: [] };
}

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();
const _faceNormal = new THREE.Vector3();

function pushTriangle(
  acc: GeometryAccumulator,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
  cA: THREE.Color,
  cB: THREE.Color,
  cC: THREE.Color
): void {
  _vA.set(ax, ay, az);
  _vB.set(bx, by, bz);
  _vC.set(cx, cy, cz);
  _e1.subVectors(_vB, _vA);
  _e2.subVectors(_vC, _vA);
  _faceNormal.crossVectors(_e1, _e2);
  const len = _faceNormal.length();
  if (len > 1e-8) {
    _faceNormal.divideScalar(len);
  } else {
    _faceNormal.set(0, 1, 0);
  }

  acc.positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  acc.normals.push(
    _faceNormal.x,
    _faceNormal.y,
    _faceNormal.z,
    _faceNormal.x,
    _faceNormal.y,
    _faceNormal.z,
    _faceNormal.x,
    _faceNormal.y,
    _faceNormal.z
  );
  acc.colors.push(cA.r, cA.g, cA.b, cB.r, cB.g, cB.b, cC.r, cC.g, cC.b);
}

/**
 * Connects two 6-vertex hex rings (`lower` -> `upper`) with outward-facing quads.
 * Remember: HEX_UNIT_VERTS has angles increasing counter-clockwise in XZ (+X to +Z),
 * which when viewed from +Y is clockwise! To obtain outward-facing normals around +Y,
 * we wind (i, next, upperNext) -> e1 = next - curr, e2 = up - curr:
 * Let's verify: at i=0 (30°) to i=1 (90°), e1 = (-, 0, +), e2 = (0, +, 0),
 * e1 x e2 = (- * 0 - + * +, 0, - * + - 0) = (-, 0, -)... inward!
 * Reversing order (curr, upperCurr, upperNext) and (curr, upperNext, next):
 * e1 = (0, +, 0), e2 = (-, +, +), e1 x e2 = (+ * + - 0, 0, 0 - + * -) = (+, 0, +) OUTWARD!
 */
function appendHexRingBand(
  acc: GeometryAccumulator,
  cx: number,
  cz: number,
  y0: number,
  r0: number,
  c0: THREE.Color,
  y1: number,
  r1: number,
  c1: THREE.Color,
  jitterSeed = 0
): void {
  for (let i = 0; i < 6; i++) {
    const next = (i + 1) % 6;
    const [ux0, uz0] = HEX_UNIT_VERTS[i];
    const [ux1, uz1] = HEX_UNIT_VERTS[next];

    const wobble0 = jitterSeed !== 0 ? 1 + Math.sin(jitterSeed + i * 2.1) * 0.018 : 1;
    const wobble1 = jitterSeed !== 0 ? 1 + Math.sin(jitterSeed + next * 2.1) * 0.018 : 1;

    const ax = cx + ux0 * r0 * wobble0;
    const az = cz + uz0 * r0 * wobble0;
    const bx = cx + ux1 * r0 * wobble1;
    const bz = cz + uz1 * r0 * wobble1;

    const dx = cx + ux0 * r1 * wobble0;
    const dz = cz + uz0 * r1 * wobble0;
    const ex = cx + ux1 * r1 * wobble1;
    const ez = cz + uz1 * r1 * wobble1;

    pushTriangle(acc, ax, y0, az, dx, y1, dz, ex, y1, ez, c0, c1, c1);
    pushTriangle(acc, ax, y0, az, ex, y1, ez, bx, y0, bz, c0, c1, c0);
  }
}

/**
 * Appends an upward-facing hex cap fan at center `(cx, centerY, cz)` with rim at `(rimY, rimRadius)`.
 * Winding `(center, rim[next], rim[i])`:
 * From i=0 (30°) to next=1 (90°): e1 = rim[1] - center = (0, 0, R), e2 = rim[0] - center = (r, 0, R/2),
 * e1 x e2 = (0, R*r - 0, 0) = (0, +R*r, 0) -> UPWARD (+Y)!
 */
function appendHexTopFan(
  acc: GeometryAccumulator,
  cx: number,
  cz: number,
  rimY: number,
  rimRadius: number,
  rimColor: THREE.Color,
  centerY: number,
  centerColor: THREE.Color,
  jitterSeed = 0
): void {
  for (let i = 0; i < 6; i++) {
    const next = (i + 1) % 6;
    const [ux0, uz0] = HEX_UNIT_VERTS[i];
    const [ux1, uz1] = HEX_UNIT_VERTS[next];

    const wobble0 = jitterSeed !== 0 ? 1 + Math.sin(jitterSeed + i * 2.1) * 0.018 : 1;
    const wobble1 = jitterSeed !== 0 ? 1 + Math.sin(jitterSeed + next * 2.1) * 0.018 : 1;

    const rx0 = cx + ux0 * rimRadius * wobble0;
    const rz0 = cz + uz0 * rimRadius * wobble0;
    const rx1 = cx + ux1 * rimRadius * wobble1;
    const rz1 = cz + uz1 * rimRadius * wobble1;

    pushTriangle(
      acc,
      cx,
      centerY,
      cz,
      rx1,
      rimY,
      rz1,
      rx0,
      rimY,
      rz0,
      centerColor,
      rimColor,
      rimColor
    );
  }
}

function appendCoastalBoulder(
  acc: GeometryAccumulator,
  cx: number,
  cy: number,
  cz: number,
  radius: number,
  height: number,
  rotY: number,
  baseColor: THREE.Color,
  topColor: THREE.Color
): void {
  const verts: [number, number][] = Array.from({ length: 6 }, (_, i) => {
    const a = rotY + (i * Math.PI) / 3;
    const r = radius * (i % 2 === 0 ? 1.0 : 0.84);
    return [Math.cos(a) * r, Math.sin(a) * r];
  });

  const y0 = cy - height * 0.45;
  const y1 = cy + height * 0.35;
  const y2 = cy + height * 0.68;

  for (let i = 0; i < 6; i++) {
    const next = (i + 1) % 6;
    const [x0, z0] = verts[i];
    const [x1, z1] = verts[next];

    pushTriangle(
      acc,
      cx + x0,
      y0,
      cz + z0,
      cx + x0 * 0.88,
      y1,
      cz + z0 * 0.88,
      cx + x1 * 0.88,
      y1,
      cz + z1 * 0.88,
      baseColor,
      topColor,
      topColor
    );
    pushTriangle(
      acc,
      cx + x0,
      y0,
      cz + z0,
      cx + x1 * 0.88,
      y1,
      cz + z1 * 0.88,
      cx + x1,
      y0,
      cz + z1,
      baseColor,
      topColor,
      baseColor
    );
    pushTriangle(
      acc,
      cx,
      y2,
      cz,
      cx + x1 * 0.88,
      y1,
      cz + z1 * 0.88,
      cx + x0 * 0.88,
      y1,
      cz + z0 * 0.88,
      topColor,
      topColor,
      topColor
    );
  }
}

function toBufferGeometry(acc: GeometryAccumulator, smoothNormals = false): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(acc.positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(acc.normals, 3));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(acc.colors, 3));
  if (smoothNormals) {
    geom.computeVertexNormals();
  }
  geom.computeBoundingSphere();
  return geom;
}

export interface MergedIslandGeometries {
  cliffGeometry: THREE.BufferGeometry;
  capGeometry: THREE.BufferGeometry;
}

/**
 * Builds merged, vertex-colored chamfered hex cliff & overhanging turf/sand/snow cap geometries
 * for an entire IslandBlueprint in just 2 draw calls.
 */
export function buildMergedIslandTerrainGeometries(
  blueprint: IslandBlueprint
): MergedIslandGeometries {
  const palette = getBiomeTerrainPalette(blueprint.seed.biome);
  const rng = createPrng((blueprint.seed.seed ^ 0x9e3779b9) >>> 0);

  const cliffAcc = createAccumulator();
  const capAcc = createAccumulator();

  const cBottom = new THREE.Color();
  const cWaterline = new THREE.Color();
  const cMidCliff = new THREE.Color();
  const cUpperCliff = new THREE.Color();
  const cUndercut = new THREE.Color();

  const cCapUnder = new THREE.Color();
  const cCapRimLow = new THREE.Color();
  const cCapRimHigh = new THREE.Color();
  const cCapBevel = new THREE.Color();
  const cCapTop = new THREE.Color();

  const R = HEX_CELL_RADIUS;

  for (const cell of blueprint.cells) {
    const shadeJitter = (rng() - 0.5) * 0.065;
    const geomJitter = rng() * Math.PI * 2;
    const isBeach = cell.tier === 0;
    const capThickness = isBeach ? 0.16 : 0.23;
    const capBottomY = cell.surfaceY - capThickness;
    const seabedY = -1.45;

    // 1. Chamfered stone/basalt/coral cliff column
    cBottom.copy(palette.cliffDeep).offsetHSL(0, 0, -0.06 + shadeJitter * 0.4);
    cWaterline
      .copy(cell.isCoastline ? palette.wetShoreRock : palette.cliffDeep)
      .offsetHSL(0, 0, shadeJitter * 0.5);
    cMidCliff.copy(palette.cliffMid).offsetHSL(0, 0, shadeJitter);
    cUpperCliff.copy(palette.cliffHigh).offsetHSL(0, 0, shadeJitter);
    cUndercut.copy(palette.cliffMid).multiplyScalar(0.76); // Cozy AO shadow beneath turf overhang

    const waterlineY = Math.min(-0.08, capBottomY - 0.14);
    appendHexRingBand(
      cliffAcc,
      cell.localX,
      cell.localZ,
      seabedY,
      R * 1.07,
      cBottom,
      waterlineY,
      R * 0.985,
      cWaterline,
      geomJitter
    );

    if (cell.tier >= 2 && capBottomY > 0.95) {
      const strataY = capBottomY * 0.52;
      appendHexRingBand(
        cliffAcc,
        cell.localX,
        cell.localZ,
        waterlineY,
        R * 0.985,
        cWaterline,
        strataY - 0.05,
        R * 0.975,
        cMidCliff,
        geomJitter
      );
      // Crisp horizontal strata bevel
      appendHexRingBand(
        cliffAcc,
        cell.localX,
        cell.localZ,
        strataY - 0.05,
        R * 0.975,
        cMidCliff,
        strataY + 0.05,
        R * 0.95,
        cUpperCliff,
        geomJitter
      );
      appendHexRingBand(
        cliffAcc,
        cell.localX,
        cell.localZ,
        strataY + 0.05,
        R * 0.95,
        cUpperCliff,
        capBottomY - 0.05,
        R * 0.955,
        cUpperCliff,
        geomJitter
      );
    } else {
      appendHexRingBand(
        cliffAcc,
        cell.localX,
        cell.localZ,
        waterlineY,
        R * 0.985,
        cWaterline,
        capBottomY - 0.05,
        R * 0.955,
        cUpperCliff,
        geomJitter
      );
    }

    // Neck tuck into overhanging cap
    appendHexRingBand(
      cliffAcc,
      cell.localX,
      cell.localZ,
      capBottomY - 0.05,
      R * 0.955,
      cUpperCliff,
      capBottomY + 0.01,
      R * 0.9,
      cUndercut,
      geomJitter
    );

    // 2. Overhanging beveled pillow cap (sand / turf / moss / snow)
    chooseCapColors(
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
    const midLowY = capBottomY + capThickness * 0.26;
    const midHighY = capBottomY + capThickness * 0.72;
    const bevelTopY = cell.surfaceY - 0.015;
    const crownY = cell.surfaceY + (isBeach ? 0.018 : 0.03);

    // Undercut lip flare
    appendHexRingBand(
      capAcc,
      cell.localX,
      cell.localZ,
      capBottomY,
      R * 0.9,
      cCapUnder,
      midLowY,
      R * overhangScale,
      cCapRimLow,
      geomJitter
    );
    // Cushioned vertical rim
    appendHexRingBand(
      capAcc,
      cell.localX,
      cell.localZ,
      midLowY,
      R * overhangScale,
      cCapRimLow,
      midHighY,
      R * (overhangScale - 0.015),
      cCapRimHigh,
      geomJitter
    );
    // Cozy top chamfer bevel
    appendHexRingBand(
      capAcc,
      cell.localX,
      cell.localZ,
      midHighY,
      R * (overhangScale - 0.015),
      cCapRimHigh,
      bevelTopY,
      R * 0.85,
      cCapBevel,
      geomJitter
    );
    // Gently crowned hex terrace top
    appendHexTopFan(
      capAcc,
      cell.localX,
      cell.localZ,
      bevelTopY,
      R * 0.85,
      cCapBevel,
      crownY,
      cCapTop,
      geomJitter
    );

    // 3. Occasional chamfered coastal boulders along rocky shorelines
    if (cell.isCoastline && rng() < 0.34) {
      const outAngle = Math.atan2(cell.localZ, cell.localX) + (rng() - 0.5) * 0.65;
      const distOut = R * (0.78 + rng() * 0.38);
      const bx = cell.localX + Math.cos(outAngle) * distOut;
      const bz = cell.localZ + Math.sin(outAngle) * distOut;
      const bRadius = 0.16 + rng() * 0.17;
      const bHeight = 0.22 + rng() * 0.24;
      appendCoastalBoulder(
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

  return {
    cliffGeometry: toBufferGeometry(cliffAcc, false),
    capGeometry: toBufferGeometry(capAcc, false),
  };
}

function chooseCapColors(
  cell: TerrainCell,
  biome: BiomeId,
  palette: BiomeTerrainPalette,
  shadeJitter: number,
  rng: () => number,
  outUnder: THREE.Color,
  outRimLow: THREE.Color,
  outRimHigh: THREE.Color,
  outBevel: THREE.Color,
  outTop: THREE.Color
): void {
  if (cell.tier === 0) {
    outTop.copy(palette.beachSand).offsetHSL(0, 0, shadeJitter * 0.6);
    outBevel.copy(palette.beachSand).lerp(palette.beachAccent, 0.35);
    outRimHigh.copy(palette.beachAccent);
    outRimLow.copy(palette.beachAccent).multiplyScalar(0.88);
    outUnder.copy(palette.beachAccent).multiplyScalar(0.72);
    return;
  }

  if (biome === 'fjord' && cell.tier >= 3) {
    const snowMix = cell.tier === 4 ? 0.94 : 0.68;
    outTop.copy(palette.turfHigh).lerp(palette.peakCap, snowMix).offsetHSL(0, 0, shadeJitter * 0.3);
    outBevel.copy(palette.turfMid).lerp(palette.blossomOrSnowAccent, snowMix * 0.85);
    outRimHigh.copy(palette.turfMid).lerp(palette.blossomOrSnowAccent, snowMix * 0.6);
    outRimLow.copy(palette.turfLow).multiplyScalar(0.84);
    outUnder.copy(palette.cliffMid).multiplyScalar(0.7);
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

  outTop.copy(baseTurf).offsetHSL(shadeJitter * 0.25, 0.02, shadeJitter * 0.75);

  // Subtle fallen sakura petal tint on upper sakura terraces
  if (biome === 'sakura' && cell.tier >= 2 && rng() < 0.28) {
    outTop.lerp(palette.blossomOrSnowAccent, 0.28);
  }

  outBevel.copy(outTop).offsetHSL(0, 0, 0.035);
  outRimHigh.copy(baseTurf).multiplyScalar(0.92);
  outRimLow.copy(baseTurf).multiplyScalar(0.78);
  outUnder.copy(baseTurf).multiplyScalar(0.58);
}
