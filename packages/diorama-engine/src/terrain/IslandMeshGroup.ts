import * as THREE from 'three';
import {
  generateIslandBlueprint,
  type BiomeId,
  type FocusPhase,
  type IslandBlueprint,
  type IslandSeed,
} from '@archipelago/schema';
import { buildMergedIslandTerrainGeometries } from './chamferedVoxel.ts';

export interface IslandBadgeInfo {
  displayName: string;
  phase: FocusPhase;
  statusLabel: string;
}

function getBiomeHarborLightStyle(biome: BiomeId): {
  color: number;
  distance: number;
  dayBase: number;
  nightBoost: number;
} {
  switch (biome) {
    case 'fjord':
      // Extra-cozy warm hearth glow against dark Nordic basalt cliffs
      return { color: 0xff9642, distance: 22, dayBase: 0.58, nightBoost: 2.25 };
    case 'sakura':
      return { color: 0xffc098, distance: 19, dayBase: 0.3, nightBoost: 1.75 };
    case 'tropical':
      return { color: 0xffcf7a, distance: 19, dayBase: 0.28, nightBoost: 1.65 };
    case 'pine':
      return { color: 0xffb469, distance: 18, dayBase: 0.28, nightBoost: 1.7 };
  }
}

export interface SharedTerrainMaterials {
  cliffMaterial: THREE.MeshStandardMaterial;
  capMaterial: THREE.MeshStandardMaterial;
}

export class IslandMeshGroup {
  public readonly group: THREE.Group;
  public readonly islandId: string;
  public seedKey: string;
  public blueprint: IslandBlueprint;

  private cliffMesh: THREE.Mesh;
  private capMesh: THREE.Mesh;
  private cliffMaterial: THREE.MeshStandardMaterial;
  private capMaterial: THREE.MeshStandardMaterial;
  private readonly ownsTerrainMaterials: boolean;
  private harborLight: THREE.PointLight;
  private lightStyle: ReturnType<typeof getBiomeHarborLightStyle>;

  private badgeSprite: THREE.Sprite | null = null;
  private badgeTexture: THREE.CanvasTexture | null = null;
  private badgeMaterial: THREE.SpriteMaterial | null = null;
  private lastBadgeKey = '';

  public constructor(
    islandId: string,
    seed: IslandSeed,
    worldX: number,
    worldZ: number,
    badge?: IslandBadgeInfo,
    cachedBlueprint?: IslandBlueprint,
    sharedMaterials?: SharedTerrainMaterials
  ) {
    this.islandId = islandId;
    this.seedKey = `${seed.seed}:${seed.biome}:${seed.name}`;
    this.blueprint = cachedBlueprint ?? generateIslandBlueprint(seed);

    this.group = new THREE.Group();
    this.group.name = `island-${islandId}`;
    this.group.position.set(worldX, 0, worldZ);

    const { cliffGeometry, capGeometry } = buildMergedIslandTerrainGeometries(this.blueprint);

    if (sharedMaterials) {
      this.cliffMaterial = sharedMaterials.cliffMaterial;
      this.capMaterial = sharedMaterials.capMaterial;
      this.ownsTerrainMaterials = false;
    } else {
      this.cliffMaterial = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.9,
        metalness: 0.04,
        flatShading: true,
      });
      this.capMaterial = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.78,
        metalness: 0.02,
        flatShading: true,
      });
      this.ownsTerrainMaterials = true;
    }

    this.cliffMesh = new THREE.Mesh(cliffGeometry, this.cliffMaterial);
    this.cliffMesh.castShadow = true;
    this.cliffMesh.receiveShadow = true;

    this.capMesh = new THREE.Mesh(capGeometry, this.capMaterial);
    this.capMesh.castShadow = true;
    this.capMesh.receiveShadow = true;

    this.group.add(this.cliffMesh, this.capMesh);

    // Warm island hearth light tailored to biome (extra-cozy hearth contrast in fjord!)
    this.lightStyle = getBiomeHarborLightStyle(seed.biome);
    this.harborLight = new THREE.PointLight(
      this.lightStyle.color,
      this.lightStyle.dayBase + 0.35,
      this.lightStyle.distance,
      1.55
    );
    this.harborLight.position.set(0, 3.6, 0);
    this.group.add(this.harborLight);

    if (badge) {
      this.updateBadge(badge);
    }
  }

  public setWorldPosition(worldX: number, worldZ: number): void {
    this.group.position.set(worldX, 0, worldZ);
  }

  public rebuildIfSeedChanged(seed: IslandSeed, cachedBlueprint?: IslandBlueprint): boolean {
    const nextKey = `${seed.seed}:${seed.biome}:${seed.name}`;
    if (nextKey === this.seedKey) {
      return false;
    }
    this.seedKey = nextKey;
    this.blueprint = cachedBlueprint ?? generateIslandBlueprint(seed);
    this.lightStyle = getBiomeHarborLightStyle(seed.biome);
    this.harborLight.color.setHex(this.lightStyle.color);
    this.harborLight.distance = this.lightStyle.distance;

    const { cliffGeometry, capGeometry } = buildMergedIslandTerrainGeometries(this.blueprint);
    this.cliffMesh.geometry.dispose();
    this.capMesh.geometry.dispose();
    this.cliffMesh.geometry = cliffGeometry;
    this.capMesh.geometry = capGeometry;
    return true;
  }

  public setNocturnalGlow(glow: number, elapsedSeconds: number): void {
    const pulse = 0.92 + 0.08 * Math.sin(elapsedSeconds * 2.1 + this.blueprint.seed.seed * 0.01);
    this.harborLight.intensity = (this.lightStyle.dayBase + glow * this.lightStyle.nightBoost) * pulse;

    if (this.badgeSprite) {
      this.badgeSprite.position.y =
        6.3 + Math.sin(elapsedSeconds * 1.4 + this.group.position.x) * 0.14;
    }
  }

  public updateBadge(badge?: IslandBadgeInfo): void {
    if (!badge) {
      this.disposeBadge();
      return;
    }

    const key = `${badge.displayName}|${badge.phase}|${badge.statusLabel}`;
    if (key === this.lastBadgeKey) {
      return;
    }
    this.lastBadgeKey = key;

    if (typeof document === 'undefined') {
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Cozy rounded dark-glass nameplate pill
    const padX = 24;
    const padY = 18;
    const w = canvas.width - padX * 2;
    const h = canvas.height - padY * 2;
    const r = 42;

    ctx.fillStyle = 'rgba(15, 23, 38, 0.78)';
    ctx.strokeStyle = 'rgba(255, 236, 198, 0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(padX, padY, w, h, r);
    ctx.fill();
    ctx.stroke();

    // Status indicator dot
    const dotColor =
      badge.phase === 'focus' ? '#4ade80' : badge.phase === 'break' ? '#fbbf24' : '#94a3b8';
    ctx.fillStyle = dotColor;
    ctx.beginPath();
    ctx.arc(padX + 38, canvas.height * 0.5, 11, 0, Math.PI * 2);
    ctx.fill();

    // Name + concise status
    ctx.fillStyle = '#fff8eb';
    ctx.font = '600 30px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(badge.displayName, padX + 64, canvas.height * 0.41);

    const statusTrimmed =
      badge.statusLabel.length > 30 ? `${badge.statusLabel.slice(0, 29)}…` : badge.statusLabel;
    ctx.fillStyle = 'rgba(226, 232, 240, 0.86)';
    ctx.font = '400 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(statusTrimmed, padX + 64, canvas.height * 0.69);

    this.disposeBadge();

    this.badgeTexture = new THREE.CanvasTexture(canvas);
    this.badgeTexture.colorSpace = THREE.SRGBColorSpace;
    this.badgeTexture.needsUpdate = true;

    this.badgeMaterial = new THREE.SpriteMaterial({
      map: this.badgeTexture,
      transparent: true,
      depthWrite: false,
    });

    this.badgeSprite = new THREE.Sprite(this.badgeMaterial);
    this.badgeSprite.scale.set(6.8, 1.7, 1);
    this.badgeSprite.position.set(0, 6.3, 0);
    this.group.add(this.badgeSprite);
  }

  private disposeBadge(): void {
    if (this.badgeSprite) {
      this.group.remove(this.badgeSprite);
      this.badgeSprite = null;
    }
    if (this.badgeMaterial) {
      this.badgeMaterial.dispose();
      this.badgeMaterial = null;
    }
    if (this.badgeTexture) {
      this.badgeTexture.dispose();
      this.badgeTexture = null;
    }
  }

  public dispose(): void {
    this.disposeBadge();
    this.cliffMesh.geometry.dispose();
    this.capMesh.geometry.dispose();
    if (this.ownsTerrainMaterials) {
      this.cliffMaterial.dispose();
      this.capMaterial.dispose();
    }
  }
}
