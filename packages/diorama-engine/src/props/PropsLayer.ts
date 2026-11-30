import * as THREE from 'three';
import {
  createPrng,
  getNeighborWorldCenter,
  type ArchipelagoWorldState,
  type BiomeId,
  type IslandBlueprint,
  type IslandState,
  type PropKind,
  type SproutedProp,
  type ToyboxCueKind,
} from '@archipelago/schema';
import {
  PropAssetCache,
  buildPropArchetype,
  type BuiltPropParts,
} from './propGeometries.ts';

export interface SpringState {
  value: number;
  velocity: number;
}

/**
 * Analytically exact underdamped harmonic oscillator step (`zeta < 1`).
 * Unconditionally stable for arbitrary `dt` while giving lively cozy overshoot (`~12%` at `zeta = 0.56`).
 */
export function stepUnderdampedSpring(
  state: SpringState,
  target: number,
  dt: number,
  omega = 14.5,
  zeta = 0.56
): SpringState {
  if (dt <= 0) return state;
  const clampedZeta = Math.min(0.99, Math.max(0.05, zeta));
  const omegaD = omega * Math.sqrt(1 - clampedZeta * clampedZeta);
  const dx = state.value - target;

  const expTerm = Math.exp(-clampedZeta * omega * dt);
  const cosTerm = Math.cos(omegaD * dt);
  const sinTerm = Math.sin(omegaD * dt);

  const c1 = dx;
  const c2 = (state.velocity + clampedZeta * omega * dx) / omegaD;

  const nextValue = target + expTerm * (c1 * cosTerm + c2 * sinTerm);
  const nextVelocity =
    expTerm *
    ((c2 * omegaD - c1 * clampedZeta * omega) * cosTerm -
      (c1 * omegaD + c2 * clampedZeta * omega) * sinTerm);

  if (Math.abs(nextValue - target) < 0.0005 && Math.abs(nextVelocity) < 0.001) {
    return { value: target, velocity: 0 };
  }

  return { value: nextValue, velocity: nextVelocity };
}

export function mapPropKindToToyboxCue(kind: PropKind): ToyboxCueKind {
  switch (kind) {
    case 'cottage':
      return 'cottage_hearth';
    case 'shrine':
      return 'shrine_bell';
    case 'lighthouse':
      return 'lighthouse_flare';
    case 'windmill':
      return 'windmill_gust';
    case 'campfire':
    case 'lantern':
      return 'campfire_spark';
    case 'pier':
      return 'water_plop';
    case 'tree':
    case 'shrub_flower':
      return 'foliage_rustle';
  }
}

export interface PropRaycastHit {
  islandId: string;
  islandName: string;
  prop: SproutedProp;
  worldPoint: THREE.Vector3;
}

interface PropInstanceRecord {
  key: string;
  islandId: string;
  islandName: string;
  biome: BiomeId;
  prop: SproutedProp;
  worldPos: THREE.Vector3;
  baseRotationY: number;
  parts: BuiltPropParts;
  spring: SpringState;
  gustBoost: number;
  flareBoost: number;
  bellSwing: number;
  wiggleTime: number;
  smokeTimer: number;
  emberTimer: number;
}

interface EphemeralPuff {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  velocity: THREE.Vector3;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  isRing: boolean;
}

export class PropsLayer {
  public readonly group: THREE.Group;
  private readonly cache: PropAssetCache;
  private readonly instances = new Map<string, PropInstanceRecord>();
  private readonly seenPropIds = new Set<string>();
  private readonly initializedIslandIds = new Set<string>();

  private readonly puffs: EphemeralPuff[] = [];
  private readonly puffSphereGeom: THREE.BufferGeometry;
  private readonly haloRingGeom: THREE.BufferGeometry;
  private readonly rng = createPrng(445566);

  public constructor() {
    this.group = new THREE.Group();
    this.group.name = 'archipelago-props';
    this.cache = new PropAssetCache();

    this.puffSphereGeom = new THREE.IcosahedronGeometry(0.11, 1);
    this.haloRingGeom = new THREE.RingGeometry(0.22, 0.34, 24);
    this.haloRingGeom.rotateX(-Math.PI / 2);
  }

  public syncWorld(
    world: ArchipelagoWorldState,
    blueprintLookup: (island: IslandState) => IslandBlueprint
  ): void {
    const activeKeys = new Set<string>();

    this.syncIslandProps(
      world.homeIsland,
      0,
      0,
      blueprintLookup(world.homeIsland),
      activeKeys
    );

    for (const neighbor of world.neighbors) {
      const center = getNeighborWorldCenter(neighbor.dockIndex);
      this.syncIslandProps(
        neighbor.island,
        center.x,
        center.z,
        blueprintLookup(neighbor.island),
        activeKeys
      );
    }

    // Remove props belonging to undocked islands or rolled sandboxes
    for (const [key, rec] of this.instances.entries()) {
      if (!activeKeys.has(key)) {
        this.releaseInstanceResources(rec.parts);
        this.group.remove(rec.parts.root);
        this.instances.delete(key);
      }
    }
  }

  private releaseInstanceResources(parts: BuiltPropParts): void {
    if (parts.lighthouseBeamMats) {
      for (const bm of parts.lighthouseBeamMats) {
        this.cache.releaseFlareBeamMaterial(bm);
      }
    }
  }

  private syncIslandProps(
    island: IslandState,
    originX: number,
    originZ: number,
    blueprint: IslandBlueprint,
    activeKeys: Set<string>
  ): void {
    const isFirstSyncForIsland = !this.initializedIslandIds.has(island.id);
    this.initializedIslandIds.add(island.id);

    for (const prop of island.props) {
      const key = `${island.id}::${prop.id}`;
      activeKeys.add(key);

      const slot = blueprint.slots[prop.slotIndex] ?? blueprint.slots[0];
      if (!slot) continue;

      const worldX = originX + slot.localX;
      const worldY = slot.localY;
      const worldZ = originZ + slot.localZ;

      const existing = this.instances.get(key);
      if (existing) {
        // Update coordinates if dock moved or biome switched on home island
        if (existing.biome !== island.seed.biome) {
          this.releaseInstanceResources(existing.parts);
          this.group.remove(existing.parts.root);
          const rebuilt = buildPropArchetype(prop.kind, island.seed.biome, prop.variant, this.cache);
          rebuilt.root.position.set(worldX, worldY, worldZ);
          rebuilt.root.rotation.y = slot.rotationY;
          rebuilt.root.userData.propHit = {
            islandId: island.id,
            islandName: island.seed.name,
            prop,
          };
          existing.parts = rebuilt;
          existing.worldPos = rebuilt.root.position;
          existing.biome = island.seed.biome;
          this.group.add(rebuilt.root);
        } else {
          existing.parts.root.position.set(worldX, worldY, worldZ);
          existing.parts.root.rotation.y = slot.rotationY;
          existing.islandName = island.seed.name;
          existing.prop = prop;
          existing.parts.root.userData.propHit = {
            islandId: island.id,
            islandName: island.seed.name,
            prop,
          };
        }
        continue;
      }

      const isBrandNewSprout = !isFirstSyncForIsland && !this.seenPropIds.has(prop.id);
      this.seenPropIds.add(prop.id);

      const parts = buildPropArchetype(prop.kind, island.seed.biome, prop.variant, this.cache);
      const initialScale = isBrandNewSprout ? 0.01 : 1.0;

      parts.root.position.set(worldX, worldY, worldZ);
      parts.root.rotation.y = slot.rotationY;
      parts.root.scale.setScalar(initialScale);
      parts.root.userData.propHit = {
        islandId: island.id,
        islandName: island.seed.name,
        prop,
      };

      this.group.add(parts.root);

      const record: PropInstanceRecord = {
        key,
        islandId: island.id,
        islandName: island.seed.name,
        biome: island.seed.biome,
        prop,
        worldPos: parts.root.position,
        baseRotationY: slot.rotationY,
        parts,
        spring: { value: initialScale, velocity: isBrandNewSprout ? 1.8 : 0 },
        gustBoost: 0,
        flareBoost: 0,
        bellSwing: 0,
        wiggleTime: 0,
        smokeTimer: this.rng() * 1.2,
        emberTimer: this.rng() * 0.6,
      };

      this.instances.set(key, record);

      if (isBrandNewSprout) {
        this.spawnSproutSparkles(record.worldPos);
      }
    }
  }

  public getPropCount(): number {
    return this.instances.size;
  }

  public getPropSpringScale(islandId: string, propId: string): number | null {
    const rec = this.instances.get(`${islandId}::${propId}`);
    return rec ? rec.spring.value : null;
  }

  public getPierTipWorldPosition(islandId: string, slotIndex: number): THREE.Vector3 | null {
    for (const rec of this.instances.values()) {
      if (rec.islandId === islandId && rec.prop.slotIndex === slotIndex) {
        // Local +Z points along outwardAngleRad
        const rot = rec.baseRotationY;
        const dirX = Math.cos(rot);
        const dirZ = -Math.sin(rot);
        // Wait: under Three.js rotation.y = theta, local (0, 0, Z) maps to (sin(theta)*Z, 0, cos(theta)*Z)!
        void dirX;
        void dirZ;
        return new THREE.Vector3(
          rec.worldPos.x + Math.sin(rot) * 2.38,
          rec.worldPos.y + 0.24,
          rec.worldPos.z + Math.cos(rot) * 2.38
        );
      }
    }
    return null;
  }

  public triggerInteraction(
    islandId: string,
    propId: string
  ): { prop: SproutedProp; cue: ToyboxCueKind; worldPos: THREE.Vector3 } | null {
    const rec = this.instances.get(`${islandId}::${propId}`);
    if (!rec) return null;

    // Lively squash-and-stretch spring impulse
    rec.spring.velocity += 5.6;

    switch (rec.prop.kind) {
      case 'cottage': {
        for (let i = 0; i < 4; i++) {
          this.spawnChimneyPuff(rec, true, i * 0.12);
        }
        break;
      }
      case 'shrine': {
        rec.bellSwing = 1.0;
        this.spawnGoldenHalo(rec.worldPos);
        break;
      }
      case 'windmill': {
        rec.gustBoost = 6.8;
        break;
      }
      case 'lighthouse': {
        rec.flareBoost = 1.0;
        this.spawnGoldenHalo(new THREE.Vector3(rec.worldPos.x, rec.worldPos.y + 2.3, rec.worldPos.z));
        break;
      }
      case 'campfire':
      case 'lantern': {
        this.spawnEmberBurst(rec.worldPos, 7);
        break;
      }
      case 'tree':
      case 'shrub_flower': {
        rec.wiggleTime = 0.75;
        this.spawnFoliageBurst(rec.worldPos, rec.biome);
        break;
      }
      case 'pier': {
        rec.wiggleTime = 0.45;
        break;
      }
    }

    return {
      prop: rec.prop,
      cue: mapPropKindToToyboxCue(rec.prop.kind),
      worldPos: rec.worldPos.clone(),
    };
  }

  public raycastProps(raycaster: THREE.Raycaster): PropRaycastHit | null {
    const intersects = raycaster.intersectObjects(this.group.children, true);
    for (const hit of intersects) {
      let cur: THREE.Object3D | null = hit.object;
      while (cur && cur !== this.group) {
        const meta = cur.userData?.propHit as
          | { islandId: string; islandName: string; prop: SproutedProp }
          | undefined;
        if (meta) {
          return {
            islandId: meta.islandId,
            islandName: meta.islandName,
            prop: meta.prop,
            worldPoint: hit.point.clone(),
          };
        }
        cur = cur.parent;
      }
    }
    return null;
  }

  public update(dt: number, elapsedSeconds: number, nocturnalGlow: number): void {
    this.cache.updateNocturnalGlow(nocturnalGlow, elapsedSeconds);

    for (const rec of this.instances.values()) {
      // 1. Spring scale emergence & squash-and-stretch bounce
      if (rec.spring.value !== 1 || rec.spring.velocity !== 0) {
        rec.spring = stepUnderdampedSpring(rec.spring, 1.0, dt, 14.5, 0.56);
        const s = Math.max(0.01, rec.spring.value);
        // Subtle volume-preserving squash & stretch around 1.0
        const stretch = 1 + (s - 1) * 0.28;
        const squash = 1 / Math.sqrt(Math.max(0.2, stretch));
        rec.parts.root.scale.set(s * squash, s * stretch, s * squash);
      }

      // 2. Foliage rustle wiggle
      if (rec.wiggleTime > 0) {
        rec.wiggleTime = Math.max(0, rec.wiggleTime - dt);
        const w = Math.sin(elapsedSeconds * 28) * rec.wiggleTime * 0.14;
        rec.parts.root.rotation.z = w;
      } else if (rec.parts.root.rotation.z !== 0) {
        rec.parts.root.rotation.z = 0;
      }

      // 3. Windmill sail rotation
      if (rec.parts.windmillRotor) {
        rec.gustBoost = Math.max(0, rec.gustBoost - dt * 2.6);
        rec.parts.windmillRotor.rotation.z -= (1.18 + rec.gustBoost) * dt;
      }

      // 4. Lighthouse rotating beam & flare
      if (rec.parts.lighthouseBeam) {
        rec.flareBoost = Math.max(0, rec.flareBoost - dt * 1.1);
        rec.parts.lighthouseBeam.rotation.y += (0.72 + rec.flareBoost * 2.8) * dt;
        if (rec.parts.lighthouseBeamMats) {
          const baseOp = 0.05 + nocturnalGlow * 0.28;
          const op = Math.min(0.75, baseOp + rec.flareBoost * 0.42);
          for (const bm of rec.parts.lighthouseBeamMats) {
            bm.opacity = op;
          }
        }
      }

      // 5. Shrine bell swing
      if (rec.parts.shrineBell && rec.bellSwing > 0.002) {
        rec.bellSwing = Math.max(0, rec.bellSwing - dt * 0.85);
        rec.parts.shrineBell.rotation.z = Math.sin(elapsedSeconds * 16) * 0.42 * rec.bellSwing;
      }

      // 6. Campfire flame flicker & rising embers
      if (rec.parts.flameGroup) {
        const fScale = 0.9 + 0.16 * Math.sin(elapsedSeconds * 11.4 + rec.worldPos.x * 3.1);
        rec.parts.flameGroup.scale.set(
          0.95 + 0.08 * Math.cos(elapsedSeconds * 9.1),
          fScale,
          0.95 + 0.08 * Math.sin(elapsedSeconds * 8.7)
        );
        rec.emberTimer -= dt;
        if (rec.emberTimer <= 0) {
          rec.emberTimer = 0.34 + this.rng() * 0.4;
          this.spawnEmberBurst(rec.worldPos, 1);
        }
      }

      // 7. Cottage chimney smoke puffs
      if (rec.parts.chimneyTopLocal) {
        rec.smokeTimer -= dt;
        if (rec.smokeTimer <= 0) {
          rec.smokeTimer = 0.85 + this.rng() * 0.55;
          this.spawnChimneyPuff(rec, false, 0);
        }
      }
    }

    // Update ephemeral smoke, embers, petals & halo rings
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.group.remove(p.mesh);
        p.material.dispose();
        this.puffs.splice(i, 1);
        continue;
      }
      if (p.age < 0) {
        p.mesh.visible = false;
        continue;
      }
      p.mesh.visible = true;
      const t = p.age / p.maxAge;
      p.mesh.position.addScaledVector(p.velocity, dt);
      const curScale = p.startScale + (p.endScale - p.startScale) * t;
      p.mesh.scale.setScalar(curScale);
      p.material.opacity = (1 - t) * (p.isRing ? 0.85 : 0.68);
    }
  }

  private spawnChimneyPuff(rec: PropInstanceRecord, warmHeartTint: boolean, delay: number): void {
    if (!rec.parts.chimneyTopLocal || this.puffs.length > 180) return;
    const local = rec.parts.chimneyTopLocal.clone();
    local.applyAxisAngle(new THREE.Vector3(0, 1, 0), rec.baseRotationY);
    const spawnPos = rec.worldPos.clone().add(local);

    const mat = new THREE.MeshBasicMaterial({
      color: warmHeartTint ? '#ffd6c9' : '#f1ece4',
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.puffSphereGeom, mat);
    mesh.position.copy(spawnPos);
    this.group.add(mesh);

    this.puffs.push({
      mesh,
      material: mat,
      velocity: new THREE.Vector3(
        0.18 + (this.rng() - 0.5) * 0.16,
        0.58 + this.rng() * 0.22,
        0.1 + (this.rng() - 0.5) * 0.16
      ),
      age: -delay,
      maxAge: 2.1,
      startScale: 0.45,
      endScale: warmHeartTint ? 1.85 : 1.45,
      isRing: false,
    });
  }

  private spawnEmberBurst(worldPos: THREE.Vector3, count: number): void {
    if (this.puffs.length > 180) return;
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? '#ffcc4d' : '#ff7b29',
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.puffSphereGeom, mat);
      mesh.position.set(
        worldPos.x + (this.rng() - 0.5) * 0.22,
        worldPos.y + 0.34,
        worldPos.z + (this.rng() - 0.5) * 0.22
      );
      this.group.add(mesh);

      this.puffs.push({
        mesh,
        material: mat,
        velocity: new THREE.Vector3(
          (this.rng() - 0.5) * 0.55,
          0.95 + this.rng() * 0.75,
          (this.rng() - 0.5) * 0.55
        ),
        age: 0,
        maxAge: 1.15 + this.rng() * 0.45,
        startScale: 0.26,
        endScale: 0.04,
        isRing: false,
      });
    }
  }

  private spawnFoliageBurst(worldPos: THREE.Vector3, biome: BiomeId): void {
    if (this.puffs.length > 180) return;
    const color =
      biome === 'sakura' ? '#ffb3c6' : biome === 'fjord' ? '#e2eef8' : '#7ae068';
    for (let i = 0; i < 5; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.puffSphereGeom, mat);
      mesh.position.set(
        worldPos.x + (this.rng() - 0.5) * 0.45,
        worldPos.y + 0.85 + this.rng() * 0.35,
        worldPos.z + (this.rng() - 0.5) * 0.45
      );
      this.group.add(mesh);
      this.puffs.push({
        mesh,
        material: mat,
        velocity: new THREE.Vector3(
          (this.rng() - 0.5) * 0.75,
          0.35 + this.rng() * 0.35,
          (this.rng() - 0.5) * 0.75
        ),
        age: 0,
        maxAge: 1.3,
        startScale: 0.32,
        endScale: 0.08,
        isRing: false,
      });
    }
  }

  private spawnSproutSparkles(worldPos: THREE.Vector3): void {
    this.spawnGoldenHalo(worldPos);
    this.spawnEmberBurst(worldPos, 4);
  }

  private spawnGoldenHalo(worldPos: THREE.Vector3): void {
    if (this.puffs.length > 180) return;
    const mat = new THREE.MeshBasicMaterial({
      color: '#ffe074',
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this.haloRingGeom, mat);
    mesh.position.set(worldPos.x, worldPos.y + 0.16, worldPos.z);
    this.group.add(mesh);

    this.puffs.push({
      mesh,
      material: mat,
      velocity: new THREE.Vector3(0, 0.25, 0),
      age: 0,
      maxAge: 1.1,
      startScale: 0.65,
      endScale: 4.2,
      isRing: true,
    });
  }

  public dispose(): void {
    for (const p of this.puffs) {
      this.group.remove(p.mesh);
      p.material.dispose();
    }
    this.puffs.length = 0;
    this.instances.clear();
    this.seenPropIds.clear();
    this.initializedIslandIds.clear();
    this.puffSphereGeom.dispose();
    this.haloRingGeom.dispose();
    this.cache.dispose();
  }
}
