import * as THREE from 'three';
import type { BiomeId, PropKind } from '@archipelago/schema';

export const PIER_TIP_FORWARD_OFFSET = 2.38;
export const PIER_DECK_LOCAL_Y = 0.24;

interface RawBakedGeomTemplate {
  positions: Float32Array;
  normals: Float32Array;
  index: Uint16Array | Uint32Array | null;
  groups: { start: number; count: number; materialIndex: number }[];
}

const GLOBAL_PROP_GEOM_TEMPLATES = new Map<string, RawBakedGeomTemplate>();

function instantiateTemplateGeometry(tpl: RawBakedGeomTemplate): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(tpl.positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(tpl.normals, 3));
  if (tpl.index) {
    g.setIndex(new THREE.BufferAttribute(tpl.index, 1));
  }
  for (let i = 0; i < tpl.groups.length; i++) {
    const grp = tpl.groups[i];
    g.addGroup(grp.start, grp.count, grp.materialIndex);
  }
  return g;
}

function captureTemplateGeometry(g: THREE.BufferGeometry): RawBakedGeomTemplate {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const nrm = g.getAttribute('normal') as THREE.BufferAttribute;
  const idx = g.index;
  return {
    positions: pos.array as Float32Array,
    normals: nrm ? (nrm.array as Float32Array) : new Float32Array(pos.count * 3),
    index: idx ? (idx.array as Uint16Array | Uint32Array) : null,
    groups: g.groups.map((grp) => ({
      start: grp.start,
      count: grp.count,
      materialIndex: grp.materialIndex ?? 0,
    })),
  };
}

export interface BuiltPropParts {
  root: THREE.Object3D;
  windmillRotor?: THREE.Object3D;
  lighthouseBeam?: THREE.Object3D;
  lighthouseBeamMats?: THREE.MeshBasicMaterial[];
  shrineBell?: THREE.Object3D;
  flameGroup?: THREE.Object3D;
  chimneyTopLocal?: THREE.Vector3;
}

/**
 * Shared geometry & material cache so hundreds of props across multiple islands
 * share GPU buffers cleanly without leaks.
 */
export class PropAssetCache {
  private readonly geometries = new Map<string, THREE.BufferGeometry>();
  private readonly standardMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly basicMaterials: THREE.Material[] = [];

  public readonly windowGlowMat: THREE.MeshStandardMaterial;
  public readonly lanternGlowMat: THREE.MeshStandardMaterial;
  public readonly campfireCoreMat: THREE.MeshStandardMaterial;
  public readonly campfireOuterMat: THREE.MeshStandardMaterial;
  public readonly lighthouseCoreMat: THREE.MeshStandardMaterial;
  public readonly lighthouseBeamMat: THREE.MeshBasicMaterial;

  public constructor() {
    this.windowGlowMat = new THREE.MeshStandardMaterial({
      color: '#ffe3a3',
      emissive: '#ff9d3b',
      emissiveIntensity: 1.2,
      roughness: 0.35,
    });
    this.lanternGlowMat = new THREE.MeshStandardMaterial({
      color: '#fff0c2',
      emissive: '#ffaa33',
      emissiveIntensity: 1.6,
      roughness: 0.25,
    });
    this.campfireCoreMat = new THREE.MeshStandardMaterial({
      color: '#fff3a8',
      emissive: '#ffcc33',
      emissiveIntensity: 2.2,
      roughness: 0.3,
      flatShading: true,
    });
    this.campfireOuterMat = new THREE.MeshStandardMaterial({
      color: '#ff7b29',
      emissive: '#ff5511',
      emissiveIntensity: 1.8,
      roughness: 0.4,
      flatShading: true,
    });
    this.lighthouseCoreMat = new THREE.MeshStandardMaterial({
      color: '#fff8d6',
      emissive: '#ffe07d',
      emissiveIntensity: 2.4,
      roughness: 0.15,
    });
    this.lighthouseBeamMat = new THREE.MeshBasicMaterial({
      color: '#ffe89e',
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.basicMaterials.push(
      this.windowGlowMat,
      this.lanternGlowMat,
      this.campfireCoreMat,
      this.campfireOuterMat,
      this.lighthouseCoreMat,
      this.lighthouseBeamMat
    );
  }

  public updateNocturnalGlow(nocturnalGlow: number, elapsedSeconds: number): void {
    const flicker = 0.94 + 0.06 * Math.sin(elapsedSeconds * 7.3);
    this.windowGlowMat.emissiveIntensity = 0.55 + nocturnalGlow * 2.45;
    this.lanternGlowMat.emissiveIntensity = (0.95 + nocturnalGlow * 2.55) * flicker;
    this.campfireCoreMat.emissiveIntensity = (1.9 + nocturnalGlow * 1.35) * flicker;
    this.campfireOuterMat.emissiveIntensity = (1.5 + nocturnalGlow * 1.15) * flicker;
    this.lighthouseCoreMat.emissiveIntensity = 1.3 + nocturnalGlow * 2.95;
    this.lighthouseBeamMat.opacity = 0.05 + nocturnalGlow * 0.3;
  }

  public mat(
    hex: string,
    roughness = 0.82,
    metalness = 0.04,
    flatShading = true
  ): THREE.MeshStandardMaterial {
    const key = `${hex}:${roughness}:${metalness}:${flatShading ? 1 : 0}`;
    const existing = this.standardMaterials.get(key);
    if (existing) return existing;
    const created = new THREE.MeshStandardMaterial({
      color: hex,
      roughness,
      metalness,
      flatShading,
    });
    this.standardMaterials.set(key, created);
    return created;
  }

  public geom(key: string, factory: () => THREE.BufferGeometry): THREE.BufferGeometry {
    const existing = this.geometries.get(key);
    if (existing) return existing;

    let tpl = GLOBAL_PROP_GEOM_TEMPLATES.get(key);
    if (!tpl) {
      const built = factory();
      tpl = captureTemplateGeometry(built);
      GLOBAL_PROP_GEOM_TEMPLATES.set(key, tpl);
      this.geometries.set(key, built);
      return built;
    }

    const clonedFromArrays = instantiateTemplateGeometry(tpl);
    this.geometries.set(key, clonedFromArrays);
    return clonedFromArrays;
  }

  public createFlareBeamMaterial(): THREE.MeshBasicMaterial {
    const m = this.lighthouseBeamMat.clone();
    this.basicMaterials.push(m);
    return m;
  }

  public releaseFlareBeamMaterial(mat: THREE.MeshBasicMaterial): void {
    const idx = this.basicMaterials.indexOf(mat);
    if (idx !== -1) {
      this.basicMaterials.splice(idx, 1);
    }
    mat.dispose();
  }

  public dispose(): void {
    for (const g of this.geometries.values()) {
      g.dispose();
    }
    this.geometries.clear();

    for (const m of this.standardMaterials.values()) {
      m.dispose();
    }
    this.standardMaterials.clear();

    for (const m of this.basicMaterials) {
      m.dispose();
    }
    this.basicMaterials.length = 0;
  }
}

function enableShadows(obj: THREE.Object3D, cast = true, receive = true): void {
  const stack: THREE.Object3D[] = [obj];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if ((cur as THREE.Mesh).isMesh) {
      cur.castShadow = cast;
      cur.receiveShadow = receive;
    }
    const children = cur.children;
    for (let i = 0; i < children.length; i++) {
      stack.push(children[i]);
    }
  }
}

/**
 * Merges static same-material sub-geometries into a single BufferGeometry (cached once per archetype key)
 * so 500+ props across 7 islands instantiate in < 10ms with minimal draw calls.
 */
function mergeBakedParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;
  let allIndexed = true;

  for (let i = 0; i < parts.length; i++) {
    const g = parts[i];
    const pos = g.getAttribute('position');
    totalVerts += pos.count;
    if (g.index) {
      totalIndices += g.index.count;
    } else {
      allIndexed = false;
    }
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const indices = allIndexed ? new Uint16Array(totalIndices) : null;

  let vOffset = 0;
  let iOffset = 0;

  for (let i = 0; i < parts.length; i++) {
    const g = parts[i];
    const pos = g.getAttribute('position');
    const nrm = g.getAttribute('normal');
    const count = pos.count;

    for (let v = 0; v < count; v++) {
      const dst = (vOffset + v) * 3;
      positions[dst] = pos.getX(v);
      positions[dst + 1] = pos.getY(v);
      positions[dst + 2] = pos.getZ(v);
      if (nrm) {
        normals[dst] = nrm.getX(v);
        normals[dst + 1] = nrm.getY(v);
        normals[dst + 2] = nrm.getZ(v);
      } else {
        normals[dst + 1] = 1;
      }
    }

    if (indices && g.index) {
      const idxArr = g.index;
      const ic = idxArr.count;
      for (let k = 0; k < ic; k++) {
        indices[iOffset + k] = idxArr.getX(k) + vOffset;
      }
      iOffset += ic;
    }

    vOffset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (indices) {
    merged.setIndex(new THREE.BufferAttribute(indices, 1));
  }
  return merged;
}

/**
 * Merges static sub-geometries into a single multi-material BufferGeometry with draw groups
 * so static props instantiate as 1 single THREE.Mesh instead of a Group + N child Meshes!
 */
function mergeMultiMaterialParts(subGeoms: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = subGeoms.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  for (let i = 0; i < nonIndexed.length; i++) {
    totalVerts += nonIndexed[i].getAttribute('position').count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const merged = new THREE.BufferGeometry();

  let vOffset = 0;
  for (let i = 0; i < nonIndexed.length; i++) {
    const g = nonIndexed[i];
    const pos = g.getAttribute('position');
    const nrm = g.getAttribute('normal');
    const count = pos.count;

    for (let v = 0; v < count; v++) {
      const dst = (vOffset + v) * 3;
      positions[dst] = pos.getX(v);
      positions[dst + 1] = pos.getY(v);
      positions[dst + 2] = pos.getZ(v);
      if (nrm) {
        normals[dst] = nrm.getX(v);
        normals[dst + 1] = nrm.getY(v);
        normals[dst + 2] = nrm.getZ(v);
      } else {
        normals[dst + 1] = 1;
      }
    }

    merged.addGroup(vOffset, count, i);
    vOffset += count;
    if (g !== subGeoms[i]) g.dispose();
  }

  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return merged;
}

export function buildPropArchetype(
  kind: PropKind,
  biome: BiomeId,
  variant: number,
  cache: PropAssetCache
): BuiltPropParts {
  switch (kind) {
    case 'tree':
      return buildTreeProp(biome, variant, cache);
    case 'shrub_flower':
      return buildShrubFlowerProp(biome, variant, cache);
    case 'lantern':
      return buildLanternProp(biome, variant, cache);
    case 'campfire':
      return buildCampfireProp(biome, variant, cache);
    case 'pier':
      return buildPierProp(biome, variant, cache);
    case 'cottage':
      return buildCottageProp(biome, variant, cache);
    case 'windmill':
      return buildWindmillProp(biome, variant, cache);
    case 'shrine':
      return buildShrineProp(biome, variant, cache);
    case 'lighthouse':
      return buildLighthouseProp(biome, variant, cache);
  }
}

function buildTreeProp(biome: BiomeId, variant: number, cache: PropAssetCache): BuiltPropParts {
  const v = variant % 4;
  const heightScale = 0.88 + v * 0.1;

  if (biome === 'sakura') {
    const trunkMat = cache.mat('#5c3d36', 0.9);
    const blossomHexes = ['#f9b8ca', '#f69eb7', '#fcd2df', '#f4a7c0'];
    const crownMat = cache.mat(blossomHexes[v], 0.76);
    const accentMat = cache.mat(blossomHexes[(v + 2) % 4], 0.76);

    const sakuraGeom = cache.geom(`sakura-tree-mm-${v}`, () => {
      const trunk = new THREE.CylinderGeometry(0.08, 0.15, 0.78, 6);
      trunk.rotateZ((v % 2 === 0 ? 1 : -1) * 0.08);
      trunk.translate(0, 0.36, 0);

      const b1 = new THREE.CylinderGeometry(0.04, 0.07, 0.48, 5);
      b1.rotateZ(-0.52);
      b1.translate(0.14, 0.72, 0.05);

      const b2 = new THREE.CylinderGeometry(0.04, 0.07, 0.48, 5);
      b2.rotateZ(0.48);
      b2.translate(-0.13, 0.68, -0.06);
      const wood = mergeBakedParts([trunk, b1, b2]);

      const cMain = new THREE.IcosahedronGeometry(0.46, 1);
      cMain.scale(1.12, 0.82, 1.08);
      cMain.translate(0, 1.08, 0);

      const cTop = new THREE.IcosahedronGeometry(0.34, 1);
      cTop.scale(0.85, 0.72, 0.85);
      cTop.translate(0.04, 1.32, 0.04);
      const mainCrown = mergeBakedParts([cMain, cTop]);

      const cLeft = new THREE.IcosahedronGeometry(0.34, 1);
      cLeft.scale(1.05, 0.8, 1.0);
      cLeft.translate(-0.28, 0.93, 0.12);

      const cRight = new THREE.IcosahedronGeometry(0.34, 1);
      cRight.scale(1.0, 0.78, 1.05);
      cRight.translate(0.3, 0.96, -0.1);
      const sideCrown = mergeBakedParts([cLeft, cRight]);

      const mm = mergeMultiMaterialParts([wood, mainCrown, sideCrown]);
      wood.dispose();
      mainCrown.dispose();
      sideCrown.dispose();
      mm.scale(heightScale, heightScale, heightScale);
      return mm;
    });

    const mesh = new THREE.Mesh(sakuraGeom, [trunkMat, crownMat, accentMat]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return { root: mesh };
  }

  if (biome === 'tropical') {
    const barkMat = cache.mat('#8f6945', 0.88);
    const frondHex = v % 2 === 0 ? '#3eb34f' : '#52c458';
    const frondMat = cache.mat(frondHex, 0.72);
    const cocoMat = cache.mat('#543820', 0.75);
    const leanDir = v % 2 === 0 ? 1 : -1;

    const palmGeom = cache.geom(`palm-tree-mm-${v}`, () => {
      const segs: THREE.BufferGeometry[] = [];
      let curX = 0;
      let curY = 0.14;
      let curAngle = 0.08;
      for (let s = 0; s < 5; s++) {
        const g = new THREE.CylinderGeometry(0.075, 0.105, 0.34, 6);
        g.scale(1 - s * 0.08, 1 - s * 0.08, 1 - s * 0.08);
        g.rotateZ(-curAngle * leanDir);
        g.translate(curX, curY, 0);
        segs.push(g);
        curX += Math.sin(curAngle) * 0.27 * leanDir;
        curY += Math.cos(curAngle) * 0.27;
        curAngle += 0.075;
      }
      const trunk = mergeBakedParts(segs);

      const blades: THREE.BufferGeometry[] = [];
      const frondCount = 6;
      for (let f = 0; f < frondCount; f++) {
        const yaw = (f * Math.PI * 2) / frondCount + v * 0.3;
        const b1 = new THREE.BoxGeometry(0.18, 0.04, 0.76);
        b1.translate(0, 0, 0.36);
        b1.rotateX(0.28);
        b1.rotateY(yaw);
        b1.translate(curX, curY + 0.02, 0);
        blades.push(b1);

        const b2 = new THREE.BoxGeometry(0.18, 0.04, 0.76);
        b2.translate(0, 0, 0.36);
        b2.scale(0.75, 0.8, 0.68);
        b2.rotateX(0.68);
        b2.translate(0, -0.05, 0.46);
        b2.rotateY(yaw);
        b2.translate(curX, curY + 0.02, 0);
        blades.push(b2);
      }
      const fronds = mergeBakedParts(blades);

      const cocosList: THREE.BufferGeometry[] = [];
      for (let c = 0; c < 3; c++) {
        const a = (c * Math.PI * 2) / 3;
        const g = new THREE.IcosahedronGeometry(0.075, 0);
        g.translate(curX + Math.cos(a) * 0.09, curY - 0.04, Math.sin(a) * 0.09);
        cocosList.push(g);
      }
      const cocos = mergeBakedParts(cocosList);

      const mm = mergeMultiMaterialParts([trunk, fronds, cocos]);
      trunk.dispose();
      fronds.dispose();
      cocos.dispose();
      mm.scale(heightScale, heightScale, heightScale);
      return mm;
    });

    const mesh = new THREE.Mesh(palmGeom, [barkMat, frondMat, cocoMat]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return { root: mesh };
  }

  // Pine & Fjord tiered conical conifers (with cozy snow caps in fjord!)
  const trunkMat = cache.mat(biome === 'fjord' ? '#4a3529' : '#694732', 0.9);
  const pineGreens =
    biome === 'fjord'
      ? ['#2d5e52', '#265248', '#35695b', '#2b584d']
      : ['#2f7a44', '#3c8c4a', '#286c3d', '#479850'];
  const foliageMat = cache.mat(pineGreens[v], 0.8);

  const tiers = [
    { y: 0.68, r: 0.52, h: 0.58 },
    { y: 1.06, r: 0.41, h: 0.52 },
    { y: 1.39, r: 0.29, h: 0.46 },
  ];

  if (biome === 'fjord') {
    const snowMat = cache.mat('#edf4fa', 0.65);
    const fjordGeom = cache.geom(`conifer-fjord-mm-${v}`, () => {
      const trunk = new THREE.CylinderGeometry(0.08, 0.14, 0.56, 6);
      trunk.translate(0, 0.26, 0);

      const cones = mergeBakedParts(
        tiers.map((t, idx) => {
          const g = new THREE.ConeGeometry(t.r, t.h, 7);
          if (idx === 2) g.rotateZ((v % 2 === 0 ? 1 : -1) * 0.06);
          g.rotateY(idx * 0.45 + v * 0.2);
          g.translate(0, t.y, 0);
          return g;
        })
      );

      const snow = mergeBakedParts(
        tiers.map((t, idx) => {
          const g = new THREE.ConeGeometry(t.r * 0.66, t.h * 0.45, 7);
          if (idx === 2) g.rotateZ((v % 2 === 0 ? 1 : -1) * 0.06);
          g.rotateY(idx * 0.45 + v * 0.2);
          g.translate(0, t.y + t.h * 0.28, 0);
          return g;
        })
      );

      const mm = mergeMultiMaterialParts([trunk, cones, snow]);
      trunk.dispose();
      cones.dispose();
      snow.dispose();
      mm.scale(heightScale, heightScale, heightScale);
      return mm;
    });

    const mesh = new THREE.Mesh(fjordGeom, [trunkMat, foliageMat, snowMat]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return { root: mesh };
  }

  const pineGeom = cache.geom(`conifer-pine-mm-${v}`, () => {
    const trunk = new THREE.CylinderGeometry(0.08, 0.14, 0.56, 6);
    trunk.translate(0, 0.26, 0);

    const cones = mergeBakedParts(
      tiers.map((t, idx) => {
        const g = new THREE.ConeGeometry(t.r, t.h, 7);
        if (idx === 2) g.rotateZ((v % 2 === 0 ? 1 : -1) * 0.06);
        g.rotateY(idx * 0.45 + v * 0.2);
        g.translate(0, t.y, 0);
        return g;
      })
    );

    const mm = mergeMultiMaterialParts([trunk, cones]);
    trunk.dispose();
    cones.dispose();
    mm.scale(heightScale, heightScale, heightScale);
    return mm;
  });

  const mesh = new THREE.Mesh(pineGeom, [trunkMat, foliageMat]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return { root: mesh };
}

function buildShrubFlowerProp(biome: BiomeId, variant: number, cache: PropAssetCache): BuiltPropParts {
  const v = variant % 4;
  const bushHex =
    biome === 'sakura'
      ? '#569c5b'
      : biome === 'tropical'
        ? '#39a84c'
        : biome === 'fjord'
          ? '#467a67'
          : '#479447';
  const bushMat = cache.mat(bushHex, 0.82);

  const flowerPalettes: Record<BiomeId, string[]> = {
    pine: ['#ffd154', '#fff5d6', '#ff8c61', '#a3cef1'],
    sakura: ['#ff9ebb', '#ffd6e5', '#ff7aa2', '#fff0f5'],
    tropical: ['#ff5c8a', '#ffbe3b', '#ff7847', '#f765b8'],
    fjord: ['#c8a2f0', '#e8f1f8', '#90cdf4', '#f6ad55'],
  };
  const petalMat = cache.mat(flowerPalettes[biome][v], 0.55);

  const shrubGeom = cache.geom(`shrub-mm-${v}`, () => {
    const offsets: [number, number, number, number][] = [
      [0, 0.16, 0, 1.05],
      [-0.17, 0.13, 0.1, 0.82],
      [0.18, 0.12, -0.08, 0.78],
    ];
    const bush = mergeBakedParts(
      offsets.map(([x, y, z, s]) => {
        const g = new THREE.IcosahedronGeometry(0.22, 1);
        g.scale(s, s * 0.76, s);
        g.translate(x, y, z);
        return g;
      })
    );

    const budsList: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI * 2) / 6 + v * 0.4;
      const r = 0.08 + (i % 2) * 0.13;
      const g = new THREE.DodecahedronGeometry(0.052, 0);
      g.translate(Math.cos(a) * r, 0.25 + (i % 2 === 0 ? 0.04 : -0.02), Math.sin(a) * r);
      budsList.push(g);
    }
    const buds = mergeBakedParts(budsList);

    const mm = mergeMultiMaterialParts([bush, buds]);
    bush.dispose();
    buds.dispose();
    return mm;
  });

  const mesh = new THREE.Mesh(shrubGeom, [bushMat, petalMat]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return { root: mesh };
}

function buildLanternProp(biome: BiomeId, _variant: number, cache: PropAssetCache): BuiltPropParts {
  const isStone = biome === 'sakura';
  const frameMat = cache.mat(isStone ? '#9e958f' : biome === 'tropical' ? '#a67f4e' : '#573d2c', 0.85);
  const capMat = cache.mat(isStone ? '#7d7570' : '#382a23', 0.8);

  const lanternGeom = cache.geom('lantern-mm', () => {
    const base = new THREE.CylinderGeometry(0.13, 0.17, 0.12, 6);
    base.translate(0, 0.06, 0);
    const post = new THREE.CylinderGeometry(0.045, 0.055, 0.62, 6);
    post.translate(0, 0.4, 0);
    const stand = mergeBakedParts([base, post]);

    const core = new THREE.BoxGeometry(0.16, 0.2, 0.16);
    core.rotateY(Math.PI / 4);
    core.translate(0, 0.78, 0);

    const roof = new THREE.ConeGeometry(0.19, 0.14, 4);
    roof.rotateY(Math.PI / 4);
    roof.translate(0, 0.94, 0);

    const mm = mergeMultiMaterialParts([stand, core, roof]);
    stand.dispose();
    core.dispose();
    roof.dispose();
    return mm;
  });

  const mesh = new THREE.Mesh(lanternGeom, [frameMat, cache.lanternGlowMat, capMat]);
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  return { root: mesh };
}

function buildCampfireProp(_biome: BiomeId, _variant: number, cache: PropAssetCache): BuiltPropParts {
  const root = new THREE.Group();

  const stoneMat = cache.mat('#75706b', 0.92);
  const logMat = cache.mat('#613f29', 0.88);
  const ashMat = cache.mat('#2e2927', 0.95);

  const ashGeom = cache.geom('campfire-ash', () => {
    const g = new THREE.CylinderGeometry(0.34, 0.38, 0.05, 8);
    g.translate(0, 0.025, 0);
    return g;
  });

  const stonesGeom = cache.geom('campfire-stones-merged', () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI * 2) / 8;
      const g = new THREE.DodecahedronGeometry(0.085, 0);
      g.scale(1.1, 0.75, 1.0);
      g.rotateY(a);
      g.translate(Math.cos(a) * 0.35, 0.06, Math.sin(a) * 0.35);
      parts.push(g);
    }
    return mergeBakedParts(parts);
  });

  const logsGeom = cache.geom('campfire-logs-merged', () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.CylinderGeometry(0.052, 0.058, 0.56, 6);
      g.rotateZ(Math.PI / 2 - 0.22);
      g.rotateY((i * Math.PI) / 2 + 0.35);
      g.translate(0, 0.1, 0);
      parts.push(g);
    }
    return mergeBakedParts(parts);
  });

  root.add(
    new THREE.Mesh(ashGeom, ashMat),
    new THREE.Mesh(stonesGeom, stoneMat),
    new THREE.Mesh(logsGeom, logMat)
  );

  const flameGroup = new THREE.Group();
  flameGroup.position.y = 0.12;

  const outerFlameGeom = cache.geom('campfire-flame-out', () => new THREE.ConeGeometry(0.16, 0.42, 5));
  const innerFlameGeom = cache.geom('campfire-flame-in', () => new THREE.ConeGeometry(0.095, 0.3, 5));

  const outerFlame = new THREE.Mesh(outerFlameGeom, cache.campfireOuterMat);
  outerFlame.position.y = 0.2;
  const innerFlame = new THREE.Mesh(innerFlameGeom, cache.campfireCoreMat);
  innerFlame.position.y = 0.15;
  innerFlame.rotation.y = 0.6;

  flameGroup.add(outerFlame, innerFlame);
  root.add(flameGroup);

  enableShadows(root, true, true);
  outerFlame.castShadow = false;
  innerFlame.castShadow = false;

  return { root, flameGroup };
}

function buildPierProp(biome: BiomeId, _variant: number, cache: PropAssetCache): BuiltPropParts {
  const deckMat = cache.mat(
    biome === 'tropical' ? '#b58d53' : biome === 'fjord' ? '#6b5344' : '#8a6240',
    0.86
  );
  const pilingMat = cache.mat('#4f3826', 0.92);
  const ropeMat = cache.mat('#d6be96', 0.85);

  const pierGeom = cache.geom('pier-mm', () => {
    const subParts: THREE.BufferGeometry[] = [];
    const pilingZ = [0.2, 0.95, 1.7, 2.38];
    for (const pz of pilingZ) {
      for (const px of [-0.36, 0.36]) {
        const post = new THREE.CylinderGeometry(0.065, 0.075, 1.68, 6);
        post.translate(px, -0.52, pz);
        subParts.push(post);
      }
    }
    for (const bx of [-0.32, 0.32]) {
      const beam = new THREE.BoxGeometry(0.08, 0.09, 2.68);
      beam.translate(bx, PIER_DECK_LOCAL_Y - 0.06, 1.2);
      subParts.push(beam);
    }
    const bollard = new THREE.CylinderGeometry(0.06, 0.075, 0.28, 6);
    bollard.translate(-0.34, PIER_DECK_LOCAL_Y + 0.14, 2.34);
    subParts.push(bollard);

    const lPost = new THREE.CylinderGeometry(0.038, 0.045, 0.64, 6);
    lPost.translate(0.35, PIER_DECK_LOCAL_Y + 0.32, 2.34);
    subParts.push(lPost);

    const lCap = new THREE.ConeGeometry(0.15, 0.11, 4);
    lCap.rotateY(Math.PI / 4);
    lCap.translate(0.35, PIER_DECK_LOCAL_Y + 0.81, 2.34);
    subParts.push(lCap);
    const substructure = mergeBakedParts(subParts);

    const plankList: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 10; i++) {
      const plank = new THREE.BoxGeometry(0.92, 0.055, 0.23);
      plank.rotateY((i % 2 === 0 ? 1 : -1) * 0.012);
      plank.translate(0, PIER_DECK_LOCAL_Y, -0.04 + i * 0.27);
      plankList.push(plank);
    }
    const planks = mergeBakedParts(plankList);

    const rope = new THREE.TorusGeometry(0.075, 0.02, 5, 10);
    rope.rotateX(Math.PI / 2);
    rope.translate(-0.34, PIER_DECK_LOCAL_Y + 0.12, 2.34);

    const lCore = new THREE.BoxGeometry(0.14, 0.17, 0.14);
    lCore.translate(0.35, PIER_DECK_LOCAL_Y + 0.68, 2.34);

    const mm = mergeMultiMaterialParts([substructure, planks, rope, lCore]);
    substructure.dispose();
    planks.dispose();
    rope.dispose();
    lCore.dispose();
    return mm;
  });

  const mesh = new THREE.Mesh(pierGeom, [pilingMat, deckMat, ropeMat, cache.lanternGlowMat]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return { root: mesh };
}

function buildCottageProp(biome: BiomeId, variant: number, cache: PropAssetCache): BuiltPropParts {
  const v = variant % 4;

  const wallHex =
    biome === 'fjord'
      ? v % 2 === 0
        ? '#9e3a33'
        : '#4b3b32'
      : biome === 'tropical'
        ? '#e3c896'
        : biome === 'sakura'
          ? '#f5ede2'
          : '#f2e6d0';

  const roofHex =
    biome === 'fjord'
      ? '#2d3745'
      : biome === 'tropical'
        ? '#b88b4a'
        : biome === 'sakura'
          ? '#464d63'
          : v % 2 === 0
            ? '#b84b39'
            : '#526478';

  const trimHex = biome === 'tropical' ? '#7d5a36' : '#523828';

  const plinthMat = cache.mat('#7d766f', 0.9);
  const wallMat = cache.mat(wallHex, 0.82);
  const roofMat = cache.mat(roofHex, 0.78);
  const trimMat = cache.mat(trimHex, 0.86);

  const cottageGeom = cache.geom('cottage-mm', () => {
    const plinth = new THREE.BoxGeometry(1.06, 0.18, 0.92);
    plinth.translate(0, 0.09, 0);
    const step = new THREE.BoxGeometry(0.3, 0.08, 0.18);
    step.translate(0, 0.06, 0.5);
    const chimney = new THREE.BoxGeometry(0.18, 0.52, 0.18);
    chimney.translate(0.28, 1.18, -0.18);
    const stone = mergeBakedParts([plinth, step, chimney]);

    const body = new THREE.BoxGeometry(0.94, 0.66, 0.8).toNonIndexed();
    body.translate(0, 0.51, 0);
    const shape = new THREE.Shape();
    shape.moveTo(-0.4, 0);
    shape.lineTo(0.4, 0);
    shape.lineTo(0, 0.36);
    shape.closePath();
    const gable = new THREE.ExtrudeGeometry(shape, { depth: 0.94, bevelEnabled: false });
    gable.rotateY(Math.PI / 2);
    gable.translate(-0.47, 0.83, 0);
    const walls = mergeBakedParts([body, gable.index ? gable.toNonIndexed() : gable]);

    const trimParts: THREE.BufferGeometry[] = [];
    for (const px of [-0.45, 0.45]) {
      for (const pz of [-0.38, 0.38]) {
        const post = new THREE.BoxGeometry(0.07, 0.68, 0.07);
        post.translate(px, 0.51, pz);
        trimParts.push(post);
      }
    }
    const ridge = new THREE.BoxGeometry(1.16, 0.07, 0.09);
    ridge.translate(0, 1.21, 0);
    const door = new THREE.BoxGeometry(0.2, 0.36, 0.05);
    door.translate(0, 0.36, 0.41);
    const chimneyRim = new THREE.BoxGeometry(0.23, 0.06, 0.23);
    chimneyRim.translate(0.28, 1.45, -0.18);
    trimParts.push(ridge, door, chimneyRim);
    const trim = mergeBakedParts(trimParts);

    const leftSlope = new THREE.BoxGeometry(1.14, 0.08, 0.66);
    leftSlope.rotateX(0.62);
    leftSlope.translate(0, 1.02, -0.23);
    const rightSlope = new THREE.BoxGeometry(1.14, 0.08, 0.66);
    rightSlope.rotateX(-0.62);
    rightSlope.translate(0, 1.02, 0.23);
    const roof = mergeBakedParts([leftSlope, rightSlope]);

    const wFL = new THREE.BoxGeometry(0.17, 0.18, 0.05);
    wFL.translate(-0.27, 0.54, 0.4);
    const wFR = new THREE.BoxGeometry(0.17, 0.18, 0.05);
    wFR.translate(0.27, 0.54, 0.4);
    const wSL = new THREE.BoxGeometry(0.05, 0.2, 0.22);
    wSL.translate(-0.47, 0.55, 0);
    const wSR = new THREE.BoxGeometry(0.05, 0.2, 0.22);
    wSR.translate(0.47, 0.55, 0);
    const windows = mergeBakedParts([wFL, wFR, wSL, wSR]);

    const mm = mergeMultiMaterialParts([stone, walls, trim, roof, windows]);
    stone.dispose();
    walls.dispose();
    trim.dispose();
    roof.dispose();
    windows.dispose();
    return mm;
  });

  const mesh = new THREE.Mesh(cottageGeom, [
    plinthMat,
    wallMat,
    trimMat,
    roofMat,
    cache.windowGlowMat,
  ]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return {
    root: mesh,
    chimneyTopLocal: new THREE.Vector3(0.28, 1.52, -0.18),
  };
}

function buildWindmillProp(biome: BiomeId, _variant: number, cache: PropAssetCache): BuiltPropParts {
  const root = new THREE.Group();

  const stoneMat = cache.mat('#807972', 0.9);
  const towerMat = cache.mat(biome === 'fjord' ? '#d9d2c5' : '#f4ead8', 0.8);
  const woodMat = cache.mat('#5c3d28', 0.85);
  const sailMat = cache.mat('#fff8e8', 0.65);
  const capMat = cache.mat(biome === 'sakura' ? '#485066' : '#8f3f32', 0.78);

  const bodyGeom = cache.geom('mill-body-mm', () => {
    const base = new THREE.CylinderGeometry(0.5, 0.58, 0.42, 8);
    base.translate(0, 0.21, 0);
    const tower = new THREE.CylinderGeometry(0.34, 0.48, 1.28, 8);
    tower.translate(0, 1.04, 0);
    const cap = new THREE.ConeGeometry(0.4, 0.44, 8);
    cap.translate(0, 1.88, 0);
    const win = new THREE.BoxGeometry(0.16, 0.22, 0.08);
    win.translate(0, 1.02, 0.4);
    const mm = mergeMultiMaterialParts([base, tower, cap, win]);
    base.dispose();
    tower.dispose();
    cap.dispose();
    win.dispose();
    return mm;
  });

  const bodyMesh = new THREE.Mesh(bodyGeom, [
    stoneMat,
    towerMat,
    capMat,
    cache.windowGlowMat,
  ]);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;

  // Continuously spinning 4-blade sail rotor merged into a single multi-material Mesh!
  const rotorGeom = cache.geom('mill-rotor-mm', () => {
    const woodParts: THREE.BufferGeometry[] = [];
    const clothParts: THREE.BufferGeometry[] = [];

    const hub = new THREE.CylinderGeometry(0.08, 0.08, 0.24, 8);
    hub.rotateX(Math.PI / 2);
    woodParts.push(hub);

    for (let i = 0; i < 4; i++) {
      const rz = (i * Math.PI) / 2;
      const spar = new THREE.BoxGeometry(0.045, 0.98, 0.045);
      spar.translate(0, 0.48, 0);
      spar.rotateZ(rz);
      woodParts.push(spar);

      const cloth = new THREE.BoxGeometry(0.22, 0.72, 0.02);
      cloth.rotateY(0.16);
      cloth.translate(0.12, 0.54, 0.02);
      cloth.rotateZ(rz);
      clothParts.push(cloth);
    }

    const woodMerged = mergeBakedParts(woodParts);
    const clothMerged = mergeBakedParts(clothParts);
    const mm = mergeMultiMaterialParts([woodMerged, clothMerged]);
    woodMerged.dispose();
    clothMerged.dispose();
    return mm;
  });

  const rotor = new THREE.Mesh(rotorGeom, [woodMat, sailMat]);
  rotor.position.set(0, 1.56, 0.42);
  rotor.castShadow = true;
  rotor.receiveShadow = true;

  root.add(bodyMesh, rotor);
  return { root, windmillRotor: rotor };
}

function buildShrineProp(biome: BiomeId, _variant: number, cache: PropAssetCache): BuiltPropParts {
  const root = new THREE.Group();

  const stoneMat = cache.mat('#8f8881', 0.9);
  const vermilionMat = cache.mat(
    biome === 'fjord' ? '#7a4430' : biome === 'tropical' ? '#c95f38' : '#d63b2f',
    0.72
  );
  const darkCapMat = cache.mat('#2c2829', 0.8);
  const brassMat = cache.mat('#eab308', 0.32, 0.68);

  const toriiGeom = cache.geom('shrine-torii-mm', () => {
    const step1 = new THREE.BoxGeometry(1.04, 0.12, 0.78);
    step1.translate(0, 0.06, 0);
    const step2 = new THREE.BoxGeometry(0.86, 0.1, 0.62);
    step2.translate(0, 0.17, 0);
    const stones = mergeBakedParts([step1, step2]);

    const pL = new THREE.CylinderGeometry(0.065, 0.078, 1.12, 8);
    pL.rotateZ(-0.04);
    pL.translate(-0.34, 0.76, 0);
    const pR = new THREE.CylinderGeometry(0.065, 0.078, 1.12, 8);
    pR.rotateZ(0.04);
    pR.translate(0.34, 0.76, 0);
    const nuki = new THREE.BoxGeometry(0.98, 0.075, 0.09);
    nuki.translate(0, 1.06, 0);
    const lintel = new THREE.BoxGeometry(1.18, 0.09, 0.16);
    lintel.translate(0, 1.28, 0);
    const vermilion = mergeBakedParts([pL, pR, nuki, lintel]);

    const cap = new THREE.BoxGeometry(1.26, 0.06, 0.2);
    cap.translate(0, 1.35, 0);

    const mm = mergeMultiMaterialParts([stones, vermilion, cap]);
    stones.dispose();
    vermilion.dispose();
    cap.dispose();
    return mm;
  });

  const toriiMesh = new THREE.Mesh(toriiGeom, [stoneMat, vermilionMat, darkCapMat]);
  toriiMesh.castShadow = true;
  toriiMesh.receiveShadow = true;

  const bellGeom = cache.geom('shrine-bell-baked', () => {
    const g = new THREE.CylinderGeometry(0.055, 0.1, 0.18, 8);
    g.translate(0, -0.12, 0);
    return g;
  });
  const bell = new THREE.Mesh(bellGeom, brassMat);
  bell.position.set(0, 1.04, 0);
  bell.castShadow = true;

  root.add(toriiMesh, bell);
  return { root, shrineBell: bell };
}

function buildLighthouseProp(biome: BiomeId, _variant: number, cache: PropAssetCache): BuiltPropParts {
  const root = new THREE.Group();

  const rockMat = cache.mat('#6c6761', 0.92);
  const whiteMat = cache.mat('#f7f3eb', 0.76);
  const stripeMat = cache.mat(
    biome === 'sakura' ? '#c9556d' : biome === 'tropical' ? '#2c8fa3' : '#c93b32',
    0.76
  );
  const ironMat = cache.mat('#272c36', 0.65, 0.35);

  const towerGeom = cache.geom('lh-tower-mm', () => {
    const plinth = new THREE.CylinderGeometry(0.52, 0.6, 0.36, 8);
    plinth.translate(0, 0.18, 0);

    const b0 = new THREE.CylinderGeometry(0.42, 0.48, 0.46, 10);
    b0.translate(0, 0.58, 0);
    const b2 = new THREE.CylinderGeometry(0.31, 0.36, 0.46, 10);
    b2.translate(0, 1.5, 0);
    const whites = mergeBakedParts([b0, b2]);

    const b1 = new THREE.CylinderGeometry(0.36, 0.42, 0.46, 10);
    b1.translate(0, 1.04, 0);
    const b3 = new THREE.CylinderGeometry(0.28, 0.31, 0.38, 10);
    b3.translate(0, 1.92, 0);
    const stripes = mergeBakedParts([b1, b3]);

    const gallery = new THREE.CylinderGeometry(0.36, 0.33, 0.09, 10);
    gallery.translate(0, 2.15, 0);
    const dome = new THREE.ConeGeometry(0.28, 0.3, 10);
    dome.translate(0, 2.64, 0);
    const irons = mergeBakedParts([gallery, dome]);

    const lantern = new THREE.CylinderGeometry(0.22, 0.22, 0.32, 8);
    lantern.translate(0, 2.35, 0);

    const mm = mergeMultiMaterialParts([plinth, whites, stripes, irons, lantern]);
    plinth.dispose();
    whites.dispose();
    stripes.dispose();
    irons.dispose();
    lantern.dispose();
    return mm;
  });

  const towerMesh = new THREE.Mesh(towerGeom, [
    rockMat,
    whiteMat,
    stripeMat,
    ironMat,
    cache.lighthouseCoreMat,
  ]);
  towerMesh.castShadow = true;
  towerMesh.receiveShadow = true;

  const dualBeamGeom = cache.geom('lh-dual-beam', () => {
    const c1 = new THREE.ConeGeometry(0.95, 5.6, 14, 1, true);
    c1.translate(0, -2.8, 0);
    c1.rotateX(-Math.PI / 2 + 0.08);

    const c2 = new THREE.ConeGeometry(0.95, 5.6, 14, 1, true);
    c2.translate(0, -2.8, 0);
    c2.rotateX(-Math.PI / 2 + 0.08);
    c2.rotateY(Math.PI);

    return mergeBakedParts([c1, c2]);
  });

  const beamMat = cache.createFlareBeamMaterial();
  const beamMesh = new THREE.Mesh(dualBeamGeom, beamMat);
  beamMesh.position.y = 2.35;
  beamMesh.castShadow = false;
  beamMesh.receiveShadow = false;

  root.add(towerMesh, beamMesh);
  return {
    root,
    lighthouseBeam: beamMesh,
    lighthouseBeamMats: [beamMat],
  };
}
