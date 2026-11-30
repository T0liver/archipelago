import * as THREE from 'three';
import type { BiomeId, PropKind } from '@archipelago/schema';

export const PIER_TIP_FORWARD_OFFSET = 2.38;
export const PIER_DECK_LOCAL_Y = 0.24;

export interface BuiltPropParts {
  root: THREE.Group;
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
    this.windowGlowMat.emissiveIntensity = 0.45 + nocturnalGlow * 2.15;
    this.lanternGlowMat.emissiveIntensity = (0.85 + nocturnalGlow * 2.35) * flicker;
    this.campfireCoreMat.emissiveIntensity = (1.8 + nocturnalGlow * 1.2) * flicker;
    this.campfireOuterMat.emissiveIntensity = (1.4 + nocturnalGlow * 1.0) * flicker;
    this.lighthouseCoreMat.emissiveIntensity = 1.2 + nocturnalGlow * 2.8;
    this.lighthouseBeamMat.opacity = 0.04 + nocturnalGlow * 0.28;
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
    const created = factory();
    this.geometries.set(key, created);
    return created;
  }

  public createFlareBeamMaterial(): THREE.MeshBasicMaterial {
    const m = this.lighthouseBeamMat.clone();
    this.basicMaterials.push(m);
    return m;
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
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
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
  const root = new THREE.Group();
  const v = variant % 4;
  const heightScale = 0.88 + v * 0.1;

  if (biome === 'sakura') {
    // Gnarled cherry trunk + puffy pastel blossom clouds
    const trunkMat = cache.mat('#5c3d36', 0.9);
    const trunkGeom = cache.geom('sakura-trunk', () => new THREE.CylinderGeometry(0.08, 0.15, 0.78, 6));
    const trunk = new THREE.Mesh(trunkGeom, trunkMat);
    trunk.position.y = 0.36;
    trunk.rotation.z = (v % 2 === 0 ? 1 : -1) * 0.08;
    root.add(trunk);

    const branchGeom = cache.geom('sakura-branch', () => new THREE.CylinderGeometry(0.04, 0.07, 0.48, 5));
    const b1 = new THREE.Mesh(branchGeom, trunkMat);
    b1.position.set(0.14, 0.72, 0.05);
    b1.rotation.z = -0.52;
    const b2 = new THREE.Mesh(branchGeom, trunkMat);
    b2.position.set(-0.13, 0.68, -0.06);
    b2.rotation.z = 0.48;
    root.add(b1, b2);

    const blossomHexes = ['#f9b8ca', '#f69eb7', '#fcd2df', '#f4a7c0'];
    const crownMat = cache.mat(blossomHexes[v], 0.76);
    const accentMat = cache.mat(blossomHexes[(v + 2) % 4], 0.76);
    const puffLarge = cache.geom('sakura-puff-lg', () => new THREE.IcosahedronGeometry(0.46, 1));
    const puffMed = cache.geom('sakura-puff-md', () => new THREE.IcosahedronGeometry(0.34, 1));

    const cMain = new THREE.Mesh(puffLarge, crownMat);
    cMain.position.set(0, 1.08, 0);
    cMain.scale.set(1.12, 0.82, 1.08);

    const cLeft = new THREE.Mesh(puffMed, accentMat);
    cLeft.position.set(-0.28, 0.93, 0.12);
    cLeft.scale.set(1.05, 0.8, 1.0);

    const cRight = new THREE.Mesh(puffMed, accentMat);
    cRight.position.set(0.3, 0.96, -0.1);
    cRight.scale.set(1.0, 0.78, 1.05);

    const cTop = new THREE.Mesh(puffMed, crownMat);
    cTop.position.set(0.04, 1.32, 0.04);
    cTop.scale.set(0.85, 0.72, 0.85);

    root.add(cMain, cLeft, cRight, cTop);
    root.scale.setScalar(heightScale);
    enableShadows(root);
    return { root };
  }

  if (biome === 'tropical') {
    // Gracefully curved segmented coconut palm + arching fronds + coconuts
    const barkMat = cache.mat('#8f6945', 0.88);
    const segGeom = cache.geom('palm-seg', () => new THREE.CylinderGeometry(0.075, 0.105, 0.34, 6));
    let curX = 0;
    let curY = 0.14;
    let curAngle = 0.08;
    const leanDir = v % 2 === 0 ? 1 : -1;

    for (let s = 0; s < 5; s++) {
      const seg = new THREE.Mesh(segGeom, barkMat);
      seg.position.set(curX, curY, 0);
      seg.rotation.z = -curAngle * leanDir;
      seg.scale.setScalar(1 - s * 0.08);
      root.add(seg);
      curX += Math.sin(curAngle) * 0.27 * leanDir;
      curY += Math.cos(curAngle) * 0.27;
      curAngle += 0.075;
    }

    const crownGroup = new THREE.Group();
    crownGroup.position.set(curX, curY + 0.02, 0);

    const frondHex = v % 2 === 0 ? '#3eb34f' : '#52c458';
    const frondMat = cache.mat(frondHex, 0.72);
    const frondGeom = cache.geom('palm-frond', () => {
      const g = new THREE.BoxGeometry(0.18, 0.04, 0.76);
      g.translate(0, 0, 0.36);
      return g;
    });

    const frondCount = 6;
    for (let f = 0; f < frondCount; f++) {
      const holder = new THREE.Group();
      holder.rotation.y = (f * Math.PI * 2) / frondCount + v * 0.3;
      const blade1 = new THREE.Mesh(frondGeom, frondMat);
      blade1.rotation.x = 0.28;
      const blade2 = new THREE.Mesh(frondGeom, frondMat);
      blade2.position.set(0, -0.05, 0.46);
      blade2.rotation.x = 0.68;
      blade2.scale.set(0.75, 0.8, 0.68);
      holder.add(blade1, blade2);
      crownGroup.add(holder);
    }

    const cocoMat = cache.mat('#543820', 0.75);
    const cocoGeom = cache.geom('palm-coconut', () => new THREE.IcosahedronGeometry(0.075, 0));
    for (let c = 0; c < 3; c++) {
      const a = (c * Math.PI * 2) / 3;
      const coco = new THREE.Mesh(cocoGeom, cocoMat);
      coco.position.set(Math.cos(a) * 0.09, -0.06, Math.sin(a) * 0.09);
      crownGroup.add(coco);
    }

    root.add(crownGroup);
    root.scale.setScalar(heightScale);
    enableShadows(root);
    return { root };
  }

  // Pine & Fjord tiered conical conifers (with cozy snow caps in fjord!)
  const trunkMat = cache.mat(biome === 'fjord' ? '#4a3529' : '#694732', 0.9);
  const trunkGeom = cache.geom('conifer-trunk', () => new THREE.CylinderGeometry(0.08, 0.14, 0.56, 6));
  const trunk = new THREE.Mesh(trunkGeom, trunkMat);
  trunk.position.y = 0.26;
  root.add(trunk);

  const pineGreens =
    biome === 'fjord'
      ? ['#2d5e52', '#265248', '#35695b', '#2b584d']
      : ['#2f7a44', '#3c8c4a', '#286c3d', '#479850'];
  const foliageMat = cache.mat(pineGreens[v], 0.8);
  const snowMat = biome === 'fjord' ? cache.mat('#edf4fa', 0.65) : null;

  const tiers = [
    { y: 0.68, r: 0.52, h: 0.58 },
    { y: 1.06, r: 0.41, h: 0.52 },
    { y: 1.39, r: 0.29, h: 0.46 },
  ];

  tiers.forEach((t, idx) => {
    const coneGeom = cache.geom(`conifer-cone-${idx}`, () => new THREE.ConeGeometry(t.r, t.h, 7));
    const cone = new THREE.Mesh(coneGeom, foliageMat);
    cone.position.y = t.y;
    cone.rotation.y = idx * 0.45 + v * 0.2;
    if (idx === 2) {
      cone.rotation.z = (v % 2 === 0 ? 1 : -1) * 0.06;
    }
    root.add(cone);

    if (snowMat) {
      const snowGeom = cache.geom(`conifer-snow-${idx}`, () =>
        new THREE.ConeGeometry(t.r * 0.66, t.h * 0.45, 7)
      );
      const snowCap = new THREE.Mesh(snowGeom, snowMat);
      snowCap.position.y = t.y + t.h * 0.28;
      snowCap.rotation.y = cone.rotation.y;
      snowCap.rotation.z = cone.rotation.z;
      root.add(snowCap);
    }
  });

  root.scale.setScalar(heightScale);
  enableShadows(root);
  return { root };
}

function buildShrubFlowerProp(biome: BiomeId, variant: number, cache: PropAssetCache): BuiltPropParts {
  const root = new THREE.Group();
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
  const bushGeom = cache.geom('shrub-puff', () => new THREE.IcosahedronGeometry(0.22, 1));

  const offsets: [number, number, number, number][] = [
    [0, 0.16, 0, 1.05],
    [-0.17, 0.13, 0.1, 0.82],
    [0.18, 0.12, -0.08, 0.78],
  ];

  for (const [x, y, z, s] of offsets) {
    const m = new THREE.Mesh(bushGeom, bushMat);
    m.position.set(x, y, z);
    m.scale.set(s, s * 0.76, s);
    root.add(m);
  }

  const flowerPalettes: Record<BiomeId, string[]> = {
    pine: ['#ffd154', '#fff5d6', '#ff8c61', '#a3cef1'],
    sakura: ['#ff9ebb', '#ffd6e5', '#ff7aa2', '#fff0f5'],
    tropical: ['#ff5c8a', '#ffbe3b', '#ff7847', '#f765b8'],
    fjord: ['#c8a2f0', '#e8f1f8', '#90cdf4', '#f6ad55'],
  };
  const petalMat = cache.mat(flowerPalettes[biome][v], 0.55);
  const petalGeom = cache.geom('flower-bud', () => new THREE.DodecahedronGeometry(0.052, 0));

  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI * 2) / 6 + v * 0.4;
    const r = 0.08 + (i % 2) * 0.13;
    const bud = new THREE.Mesh(petalGeom, petalMat);
    bud.position.set(Math.cos(a) * r, 0.25 + (i % 2 === 0 ? 0.04 : -0.02), Math.sin(a) * r);
    root.add(bud);
  }

  enableShadows(root);
  return { root };
}

function buildLanternProp(biome: BiomeId, _variant: number, cache: PropAssetCache): BuiltPropParts {
  const root = new THREE.Group();
  const isStone = biome === 'sakura';
  const frameMat = cache.mat(isStone ? '#9e958f' : biome === 'tropical' ? '#a67f4e' : '#573d2c', 0.85);
  const capMat = cache.mat(isStone ? '#7d7570' : '#382a23', 0.8);

  const baseGeom = cache.geom('lantern-base', () => new THREE.CylinderGeometry(0.13, 0.17, 0.12, 6));
  const postGeom = cache.geom('lantern-post', () => new THREE.CylinderGeometry(0.045, 0.055, 0.62, 6));
  const coreGeom = cache.geom('lantern-core', () => new THREE.BoxGeometry(0.16, 0.2, 0.16));
  const roofGeom = cache.geom('lantern-roof', () => new THREE.ConeGeometry(0.19, 0.14, 4));

  const base = new THREE.Mesh(baseGeom, frameMat);
  base.position.y = 0.06;

  const post = new THREE.Mesh(postGeom, frameMat);
  post.position.y = 0.4;

  const core = new THREE.Mesh(coreGeom, cache.lanternGlowMat);
  core.position.y = 0.78;
  core.rotation.y = Math.PI / 4;

  const roof = new THREE.Mesh(roofGeom, capMat);
  roof.position.y = 0.94;
  roof.rotation.y = Math.PI / 4;

  root.add(base, post, core, roof);
  enableShadows(root, true, false);
  return { root };
}

function buildCampfireProp(_biome: BiomeId, _variant: number, cache: PropAssetCache): BuiltPropParts {
  const root = new THREE.Group();

  const stoneMat = cache.mat('#75706b', 0.92);
  const logMat = cache.mat('#613f29', 0.88);
  const ashMat = cache.mat('#2e2927', 0.95);

  const ashGeom = cache.geom('campfire-ash', () => new THREE.CylinderGeometry(0.34, 0.38, 0.05, 8));
  const ash = new THREE.Mesh(ashGeom, ashMat);
  ash.position.y = 0.025;
  root.add(ash);

  const stoneGeom = cache.geom('campfire-stone', () => new THREE.DodecahedronGeometry(0.085, 0));
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI * 2) / 8;
    const stone = new THREE.Mesh(stoneGeom, stoneMat);
    stone.position.set(Math.cos(a) * 0.35, 0.06, Math.sin(a) * 0.35);
    stone.scale.set(1.1, 0.75, 1.0);
    stone.rotation.y = a;
    root.add(stone);
  }

  const logGeom = cache.geom('campfire-log', () => new THREE.CylinderGeometry(0.052, 0.058, 0.56, 6));
  for (let i = 0; i < 4; i++) {
    const log = new THREE.Mesh(logGeom, logMat);
    log.position.y = 0.1;
    log.rotation.z = Math.PI / 2 - 0.22;
    log.rotation.y = (i * Math.PI) / 2 + 0.35;
    root.add(log);
  }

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
  const root = new THREE.Group();

  const deckMat = cache.mat(
    biome === 'tropical' ? '#b58d53' : biome === 'fjord' ? '#6b5344' : '#8a6240',
    0.86
  );
  const pilingMat = cache.mat('#4f3826', 0.92);
  const ropeMat = cache.mat('#d6be96', 0.85);

  const pilingGeom = cache.geom('pier-piling', () => new THREE.CylinderGeometry(0.065, 0.075, 1.68, 6));
  const pilingZ = [0.2, 0.95, 1.7, 2.38];

  for (const pz of pilingZ) {
    for (const px of [-0.36, 0.36]) {
      const post = new THREE.Mesh(pilingGeom, pilingMat);
      post.position.set(px, -0.52, pz);
      root.add(post);
    }
  }

  // Twin longitudinal stringers
  const beamGeom = cache.geom('pier-beam', () => new THREE.BoxGeometry(0.08, 0.09, 2.68));
  for (const bx of [-0.32, 0.32]) {
    const beam = new THREE.Mesh(beamGeom, pilingMat);
    beam.position.set(bx, PIER_DECK_LOCAL_Y - 0.06, 1.2);
    root.add(beam);
  }

  // Individual weathered cross planks along +Z
  const plankGeom = cache.geom('pier-plank', () => new THREE.BoxGeometry(0.92, 0.055, 0.23));
  for (let i = 0; i < 10; i++) {
    const plank = new THREE.Mesh(plankGeom, deckMat);
    plank.position.set(0, PIER_DECK_LOCAL_Y, -0.04 + i * 0.27);
    plank.rotation.y = (i % 2 === 0 ? 1 : -1) * 0.012;
    root.add(plank);
  }

  // Mooring bollard + harbor lantern at pier tip
  const bollardGeom = cache.geom('pier-bollard', () => new THREE.CylinderGeometry(0.06, 0.075, 0.28, 6));
  const bollard = new THREE.Mesh(bollardGeom, pilingMat);
  bollard.position.set(-0.34, PIER_DECK_LOCAL_Y + 0.14, 2.34);

  const ropeRingGeom = cache.geom('pier-rope', () => new THREE.TorusGeometry(0.075, 0.02, 5, 10));
  const rope = new THREE.Mesh(ropeRingGeom, ropeMat);
  rope.rotation.x = Math.PI / 2;
  rope.position.set(-0.34, PIER_DECK_LOCAL_Y + 0.12, 2.34);

  const lanternPostGeom = cache.geom('pier-lpost', () => new THREE.CylinderGeometry(0.038, 0.045, 0.64, 6));
  const lPost = new THREE.Mesh(lanternPostGeom, pilingMat);
  lPost.position.set(0.35, PIER_DECK_LOCAL_Y + 0.32, 2.34);

  const lCoreGeom = cache.geom('pier-lcore', () => new THREE.BoxGeometry(0.14, 0.17, 0.14));
  const lCore = new THREE.Mesh(lCoreGeom, cache.lanternGlowMat);
  lCore.position.set(0.35, PIER_DECK_LOCAL_Y + 0.68, 2.34);

  const lCapGeom = cache.geom('pier-lcap', () => new THREE.ConeGeometry(0.15, 0.11, 4));
  const lCap = new THREE.Mesh(lCapGeom, pilingMat);
  lCap.position.set(0.35, PIER_DECK_LOCAL_Y + 0.81, 2.34);
  lCap.rotation.y = Math.PI / 4;

  root.add(bollard, rope, lPost, lCore, lCap);
  enableShadows(root);
  return { root };
}

function buildCottageProp(biome: BiomeId, variant: number, cache: PropAssetCache): BuiltPropParts {
  const root = new THREE.Group();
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

  // Stone foundation plinth
  const plinthGeom = cache.geom('cottage-plinth', () => new THREE.BoxGeometry(1.06, 0.18, 0.92));
  const plinth = new THREE.Mesh(plinthGeom, plinthMat);
  plinth.position.y = 0.09;
  root.add(plinth);

  // Cozy main walls
  const bodyGeom = cache.geom('cottage-body', () => new THREE.BoxGeometry(0.94, 0.66, 0.8));
  const body = new THREE.Mesh(bodyGeom, wallMat);
  body.position.y = 0.51;
  root.add(body);

  // Corner timber posts
  const postGeom = cache.geom('cottage-post', () => new THREE.BoxGeometry(0.07, 0.68, 0.07));
  for (const px of [-0.45, 0.45]) {
    for (const pz of [-0.38, 0.38]) {
      const post = new THREE.Mesh(postGeom, trimMat);
      post.position.set(px, 0.51, pz);
      root.add(post);
    }
  }

  // Pitched gabled roof built from two angled roof slopes for crisp overhanging eaves
  const slopeGeom = cache.geom('cottage-roof-slope', () => new THREE.BoxGeometry(1.14, 0.08, 0.66));
  const leftSlope = new THREE.Mesh(slopeGeom, roofMat);
  leftSlope.position.set(0, 1.02, -0.23);
  leftSlope.rotation.x = 0.62;

  const rightSlope = new THREE.Mesh(slopeGeom, roofMat);
  rightSlope.position.set(0, 1.02, 0.23);
  rightSlope.rotation.x = -0.62;

  // Gable filler prism
  const gableGeom = cache.geom('cottage-gable', () => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.4, 0);
    shape.lineTo(0.4, 0);
    shape.lineTo(0, 0.36);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.94, bevelEnabled: false });
    g.rotateY(Math.PI / 2);
    g.translate(-0.47, 0, 0);
    return g;
  });
  const gable = new THREE.Mesh(gableGeom, wallMat);
  gable.position.y = 0.83;

  const ridgeGeom = cache.geom('cottage-ridge', () => new THREE.BoxGeometry(1.16, 0.07, 0.09));
  const ridge = new THREE.Mesh(ridgeGeom, trimMat);
  ridge.position.y = 1.21;

  root.add(leftSlope, rightSlope, gable, ridge);

  // Front wooden door & porch awning
  const doorGeom = cache.geom('cottage-door', () => new THREE.BoxGeometry(0.2, 0.36, 0.05));
  const door = new THREE.Mesh(doorGeom, trimMat);
  door.position.set(0, 0.36, 0.41);

  const stepGeom = cache.geom('cottage-step', () => new THREE.BoxGeometry(0.3, 0.08, 0.18));
  const step = new THREE.Mesh(stepGeom, plinthMat);
  step.position.set(0, 0.06, 0.5);
  root.add(door, step);

  // Glowing warm hearth windows (front + two sides)
  const winGeom = cache.geom('cottage-win-front', () => new THREE.BoxGeometry(0.17, 0.18, 0.05));
  const winFrontL = new THREE.Mesh(winGeom, cache.windowGlowMat);
  winFrontL.position.set(-0.27, 0.54, 0.4);
  const winFrontR = new THREE.Mesh(winGeom, cache.windowGlowMat);
  winFrontR.position.set(0.27, 0.54, 0.4);

  const sideWinGeom = cache.geom('cottage-win-side', () => new THREE.BoxGeometry(0.05, 0.2, 0.22));
  const winSideL = new THREE.Mesh(sideWinGeom, cache.windowGlowMat);
  winSideL.position.set(-0.47, 0.55, 0);
  const winSideR = new THREE.Mesh(sideWinGeom, cache.windowGlowMat);
  winSideR.position.set(0.47, 0.55, 0);
  root.add(winFrontL, winFrontR, winSideL, winSideR);

  // Cozy stone chimney on roof
  const chimneyGeom = cache.geom('cottage-chimney', () => new THREE.BoxGeometry(0.18, 0.52, 0.18));
  const chimney = new THREE.Mesh(chimneyGeom, plinthMat);
  chimney.position.set(0.28, 1.18, -0.18);

  const chimneyRimGeom = cache.geom('cottage-chimney-rim', () => new THREE.BoxGeometry(0.23, 0.06, 0.23));
  const chimneyRim = new THREE.Mesh(chimneyRimGeom, trimMat);
  chimneyRim.position.set(0.28, 1.45, -0.18);
  root.add(chimney, chimneyRim);

  enableShadows(root);
  return {
    root,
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

  const baseGeom = cache.geom('mill-base', () => new THREE.CylinderGeometry(0.5, 0.58, 0.42, 8));
  const base = new THREE.Mesh(baseGeom, stoneMat);
  base.position.y = 0.21;

  const towerGeom = cache.geom('mill-tower', () => new THREE.CylinderGeometry(0.34, 0.48, 1.28, 8));
  const tower = new THREE.Mesh(towerGeom, towerMat);
  tower.position.y = 1.04;

  const capGeom = cache.geom('mill-cap', () => new THREE.ConeGeometry(0.4, 0.44, 8));
  const cap = new THREE.Mesh(capGeom, capMat);
  cap.position.y = 1.88;

  const winGeom = cache.geom('mill-win', () => new THREE.BoxGeometry(0.16, 0.22, 0.08));
  const win = new THREE.Mesh(winGeom, cache.windowGlowMat);
  win.position.set(0, 1.02, 0.4);

  root.add(base, tower, cap, win);

  // Continuously spinning 4-blade sail rotor
  const rotor = new THREE.Group();
  rotor.position.set(0, 1.56, 0.42);

  const hubGeom = cache.geom('mill-hub', () => new THREE.CylinderGeometry(0.08, 0.08, 0.24, 8));
  const hub = new THREE.Mesh(hubGeom, woodMat);
  hub.rotation.x = Math.PI / 2;
  rotor.add(hub);

  const sparGeom = cache.geom('mill-spar', () => new THREE.BoxGeometry(0.045, 0.98, 0.045));
  const canvasGeom = cache.geom('mill-canvas', () => new THREE.BoxGeometry(0.22, 0.72, 0.02));

  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = (i * Math.PI) / 2;

    const spar = new THREE.Mesh(sparGeom, woodMat);
    spar.position.y = 0.48;

    const cloth = new THREE.Mesh(canvasGeom, sailMat);
    cloth.position.set(0.12, 0.54, 0.02);
    cloth.rotation.y = 0.16;

    arm.add(spar, cloth);
    rotor.add(arm);
  }

  root.add(rotor);
  enableShadows(root);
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

  // Two-tier stepped stone dais
  const step1Geom = cache.geom('shrine-step1', () => new THREE.BoxGeometry(1.04, 0.12, 0.78));
  const step2Geom = cache.geom('shrine-step2', () => new THREE.BoxGeometry(0.86, 0.1, 0.62));
  const step1 = new THREE.Mesh(step1Geom, stoneMat);
  step1.position.y = 0.06;
  const step2 = new THREE.Mesh(step2Geom, stoneMat);
  step2.position.y = 0.17;
  root.add(step1, step2);

  // Twin pillars
  const pillarGeom = cache.geom('shrine-pillar', () => new THREE.CylinderGeometry(0.065, 0.078, 1.12, 8));
  const leftPillar = new THREE.Mesh(pillarGeom, vermilionMat);
  leftPillar.position.set(-0.34, 0.76, 0);
  leftPillar.rotation.z = -0.04;

  const rightPillar = new THREE.Mesh(pillarGeom, vermilionMat);
  rightPillar.position.set(0.34, 0.76, 0);
  rightPillar.rotation.z = 0.04;

  // Tie beam (nuki) + curved top lintels (kasagi)
  const nukiGeom = cache.geom('shrine-nuki', () => new THREE.BoxGeometry(0.98, 0.075, 0.09));
  const nuki = new THREE.Mesh(nukiGeom, vermilionMat);
  nuki.position.y = 1.06;

  const lintelGeom = cache.geom('shrine-lintel', () => new THREE.BoxGeometry(1.18, 0.09, 0.16));
  const lintel = new THREE.Mesh(lintelGeom, vermilionMat);
  lintel.position.y = 1.28;

  const capGeom = cache.geom('shrine-cap', () => new THREE.BoxGeometry(1.26, 0.06, 0.2));
  const cap = new THREE.Mesh(capGeom, darkCapMat);
  cap.position.y = 1.35;

  root.add(leftPillar, rightPillar, nuki, lintel, cap);

  // Hanging golden brass bell
  const bellPivot = new THREE.Group();
  bellPivot.position.set(0, 1.04, 0);

  const bellGeom = cache.geom('shrine-bell', () => new THREE.CylinderGeometry(0.055, 0.1, 0.18, 8));
  const bell = new THREE.Mesh(bellGeom, brassMat);
  bell.position.y = -0.12;
  bellPivot.add(bell);
  root.add(bellPivot);

  enableShadows(root);
  return { root, shrineBell: bellPivot };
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

  const plinthGeom = cache.geom('lh-plinth', () => new THREE.CylinderGeometry(0.52, 0.6, 0.36, 8));
  const plinth = new THREE.Mesh(plinthGeom, rockMat);
  plinth.position.y = 0.18;
  root.add(plinth);

  // 4 stacked tapered bands alternating crisp white & accent stripe
  const bandSpecs = [
    { y: 0.58, rTop: 0.42, rBot: 0.48, h: 0.46, mat: whiteMat },
    { y: 1.04, rTop: 0.36, rBot: 0.42, h: 0.46, mat: stripeMat },
    { y: 1.5, rTop: 0.31, rBot: 0.36, h: 0.46, mat: whiteMat },
    { y: 1.92, rTop: 0.28, rBot: 0.31, h: 0.38, mat: stripeMat },
  ];

  bandSpecs.forEach((b, idx) => {
    const g = cache.geom(`lh-band-${idx}`, () => new THREE.CylinderGeometry(b.rTop, b.rBot, b.h, 10));
    const m = new THREE.Mesh(g, b.mat);
    m.position.y = b.y;
    root.add(m);
  });

  // Gallery deck + glowing lantern room + cupola dome
  const galleryGeom = cache.geom('lh-gallery', () => new THREE.CylinderGeometry(0.36, 0.33, 0.09, 10));
  const gallery = new THREE.Mesh(galleryGeom, ironMat);
  gallery.position.y = 2.15;

  const lanternGeom = cache.geom('lh-lantern', () => new THREE.CylinderGeometry(0.22, 0.22, 0.32, 8));
  const lantern = new THREE.Mesh(lanternGeom, cache.lighthouseCoreMat);
  lantern.position.y = 2.35;

  const domeGeom = cache.geom('lh-dome', () => new THREE.ConeGeometry(0.28, 0.3, 10));
  const dome = new THREE.Mesh(domeGeom, ironMat);
  dome.position.y = 2.64;

  root.add(gallery, lantern, dome);

  // Rotating dual volumetric light-cone group
  const beamGroup = new THREE.Group();
  beamGroup.position.y = 2.35;

  const coneGeom = cache.geom('lh-beam-cone', () => {
    const g = new THREE.ConeGeometry(0.95, 5.6, 14, 1, true);
    // Apex at origin, flare outward along +Z
    g.translate(0, -2.8, 0);
    g.rotateX(-Math.PI / 2);
    return g;
  });

  const beamMat = cache.createFlareBeamMaterial();
  const cone1 = new THREE.Mesh(coneGeom, beamMat);
  cone1.rotation.x = 0.08; // Gentle downward graze toward sea
  const cone2 = new THREE.Mesh(coneGeom, beamMat);
  cone2.rotation.y = Math.PI;
  cone2.rotation.x = 0.08;

  beamGroup.add(cone1, cone2);
  root.add(beamGroup);

  enableShadows(root);
  cone1.castShadow = false;
  cone1.receiveShadow = false;
  cone2.castShadow = false;
  cone2.receiveShadow = false;

  return {
    root,
    lighthouseBeam: beamGroup,
    lighthouseBeamMats: [beamMat],
  };
}
