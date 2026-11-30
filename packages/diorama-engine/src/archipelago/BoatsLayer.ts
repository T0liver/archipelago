import * as THREE from 'three';
import {
  findFacingPierSlotIndex,
  getNeighborDockAngleRad,
  getNeighborWorldCenter,
  type ArchipelagoWorldState,
  type BoatTransit,
  type IslandBlueprint,
  type IslandState,
} from '@archipelago/schema';
import { resolvePierEndpointWorld, type Vec3Point } from './BridgesLayer.ts';

interface BoatVisualRecord {
  id: string;
  boat: BoatTransit;
  group: THREE.Group;
  sailMesh: THREE.Mesh;
  startHarbor: Vec3Point;
  endHarbor: Vec3Point;
  celebrationLight: THREE.PointLight | null;
  wakeDots: THREE.Mesh[];
}

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

export class BoatsLayer {
  public readonly group: THREE.Group;
  private readonly records = new Map<string, BoatVisualRecord>();

  private readonly hullGeom: THREE.BufferGeometry;
  private readonly trimGeom: THREE.BufferGeometry;
  private readonly mastGeom: THREE.BufferGeometry;
  private readonly sailGeom: THREE.BufferGeometry;
  private readonly lanternGeom: THREE.BufferGeometry;
  private readonly pennantGeom: THREE.BufferGeometry;
  private readonly wakeGeom: THREE.BufferGeometry;

  private readonly hullMat: THREE.MeshStandardMaterial;
  private readonly trimMat: THREE.MeshStandardMaterial;
  private readonly sailMat: THREE.MeshStandardMaterial;
  private readonly ambientLanternMat: THREE.MeshStandardMaterial;
  private readonly celebrationLanternMat: THREE.MeshStandardMaterial;
  private readonly wakeMat: THREE.MeshBasicMaterial;

  public constructor() {
    this.group = new THREE.Group();
    this.group.name = 'archipelago-boats';

    // Cozy chamfered wooden sailboat hull pointing along +Z
    this.hullGeom = new THREE.BoxGeometry(0.46, 0.2, 1.04);
    this.trimGeom = new THREE.ConeGeometry(0.26, 0.38, 4);
    this.trimGeom.rotateY(Math.PI / 4);
    this.trimGeom.rotateX(Math.PI / 2);

    this.mastGeom = new THREE.CylinderGeometry(0.025, 0.032, 1.05, 6);
    this.sailGeom = new THREE.ShapeGeometry(
      (() => {
        const s = new THREE.Shape();
        s.moveTo(0, 0);
        s.lineTo(0, 0.82);
        s.lineTo(0.54, 0.14);
        s.closePath();
        return s;
      })()
    );
    this.sailGeom.rotateY(Math.PI / 2); // Align sail along Z axis

    this.lanternGeom = new THREE.DodecahedronGeometry(0.095, 0);
    this.pennantGeom = new THREE.ConeGeometry(0.06, 0.28, 3);
    this.pennantGeom.rotateX(-Math.PI / 2);

    this.wakeGeom = new THREE.RingGeometry(0.08, 0.16, 12);
    this.wakeGeom.rotateX(-Math.PI / 2);

    this.hullMat = new THREE.MeshStandardMaterial({
      color: '#7c4e2d',
      roughness: 0.82,
      flatShading: true,
    });
    this.trimMat = new THREE.MeshStandardMaterial({
      color: '#52341e',
      roughness: 0.86,
      flatShading: true,
    });
    this.sailMat = new THREE.MeshStandardMaterial({
      color: '#fff8e7',
      roughness: 0.62,
      side: THREE.DoubleSide,
      flatShading: true,
    });
    this.ambientLanternMat = new THREE.MeshStandardMaterial({
      color: '#ffefc2',
      emissive: '#ff9d2e',
      emissiveIntensity: 1.8,
      roughness: 0.2,
    });
    this.celebrationLanternMat = new THREE.MeshStandardMaterial({
      color: '#fffbe0',
      emissive: '#ffe047',
      emissiveIntensity: 3.2,
      roughness: 0.15,
    });
    this.wakeMat = new THREE.MeshBasicMaterial({
      color: '#fff7d6',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  public syncWorld(
    world: ArchipelagoWorldState,
    blueprintLookup: (island: IslandState) => IslandBlueprint
  ): void {
    const activeIds = new Set<string>();
    const homeBp = blueprintLookup(world.homeIsland);

    for (const boat of world.boats) {
      const neighbor =
        world.neighbors.find((n) => n.peerId === boat.fromPeerId || n.peerId === boat.toPeerId) ??
        world.neighbors.find((n) => n.dockIndex === boat.dockIndex);
      if (!neighbor) continue;

      activeIds.add(boat.id);

      const dockRad = getNeighborDockAngleRad(neighbor.dockIndex);
      const nCenter = getNeighborWorldCenter(neighbor.dockIndex);
      const nBp = blueprintLookup(neighbor.island);

      const bridgeMatch = world.bridges.find((b) => b.toPeerId === neighbor.peerId);
      const homeSlotIdx =
        bridgeMatch?.fromPierSlotIndex ?? findFacingPierSlotIndex(homeBp, dockRad);
      const neighborSlotIdx =
        bridgeMatch?.toPierSlotIndex ?? findFacingPierSlotIndex(nBp, dockRad + Math.PI);

      const homePier = resolvePierEndpointWorld(0, 0, homeBp, homeSlotIdx);
      const neighborPier = resolvePierEndpointWorld(nCenter.x, nCenter.z, nBp, neighborSlotIdx);

      // Push harbor departure/arrival points slightly past pier tips into clear water
      const dirX = Math.cos(dockRad);
      const dirZ = Math.sin(dockRad);
      const homeWater: Vec3Point = {
        x: homePier.x + dirX * 1.15,
        y: 0.08,
        z: homePier.z + dirZ * 1.15,
      };
      const neighborWater: Vec3Point = {
        x: neighborPier.x - dirX * 1.15,
        y: 0.08,
        z: neighborPier.z - dirZ * 1.15,
      };

      const startHarbor = boat.fromPeerId === 'home' ? homeWater : neighborWater;
      const endHarbor = boat.fromPeerId === 'home' ? neighborWater : homeWater;

      const existing = this.records.get(boat.id);
      if (existing) {
        existing.boat = boat;
        existing.startHarbor = startHarbor;
        existing.endHarbor = endHarbor;
        continue;
      }

      const created = this.createBoatVisual(boat, startHarbor, endHarbor);
      this.records.set(boat.id, created);
      this.group.add(created.group);
    }

    for (const [id, rec] of this.records.entries()) {
      if (!activeIds.has(id)) {
        this.group.remove(rec.group);
        this.records.delete(id);
      }
    }
  }

  private createBoatVisual(
    boat: BoatTransit,
    startHarbor: Vec3Point,
    endHarbor: Vec3Point
  ): BoatVisualRecord {
    const bGroup = new THREE.Group();
    bGroup.name = `boat-${boat.id}`;

    const hull = new THREE.Mesh(this.hullGeom, this.hullMat);
    hull.position.y = 0.1;
    hull.castShadow = true;

    const bow = new THREE.Mesh(this.trimGeom, this.hullMat);
    bow.position.set(0, 0.11, 0.66);
    bow.castShadow = true;

    const mast = new THREE.Mesh(this.mastGeom, this.trimMat);
    mast.position.set(0, 0.62, 0.05);
    mast.castShadow = true;

    const sail = new THREE.Mesh(this.sailGeom, this.sailMat);
    sail.position.set(0, 0.28, 0.05);
    sail.rotation.y = 0.18;
    sail.castShadow = true;

    const isCelebration = boat.kind === 'celebration_lantern';
    const lantern = new THREE.Mesh(
      this.lanternGeom,
      isCelebration ? this.celebrationLanternMat : this.ambientLanternMat
    );
    lantern.position.set(0, 0.28, 0.72);
    if (isCelebration) {
      lantern.scale.setScalar(1.32);
    }

    bGroup.add(hull, bow, mast, sail, lantern);

    let celebrationLight: THREE.PointLight | null = null;
    if (isCelebration) {
      const pennant = new THREE.Mesh(this.pennantGeom, this.celebrationLanternMat);
      pennant.position.set(0, 1.14, -0.08);
      bGroup.add(pennant);

      celebrationLight = new THREE.PointLight(0xffdf5e, 1.8, 9, 1.8);
      celebrationLight.position.set(0, 0.55, 0.6);
      bGroup.add(celebrationLight);
    }

    const wakeDots: THREE.Mesh[] = [];
    for (let w = 0; w < 3; w++) {
      const ring = new THREE.Mesh(this.wakeGeom, this.wakeMat);
      ring.position.set(0, -0.02, -0.68 - w * 0.36);
      ring.scale.setScalar(1 + w * 0.45);
      bGroup.add(ring);
      wakeDots.push(ring);
    }

    return {
      id: boat.id,
      boat,
      group: bGroup,
      sailMesh: sail,
      startHarbor,
      endHarbor,
      celebrationLight,
      wakeDots,
    };
  }

  public update(nowMs: number, elapsedSeconds: number, nocturnalGlow: number): void {
    this.ambientLanternMat.emissiveIntensity = 1.2 + nocturnalGlow * 2.2;
    this.celebrationLanternMat.emissiveIntensity = 2.6 + nocturnalGlow * 2.4;

    for (const rec of this.records.values()) {
      const duration = Math.max(1000, rec.boat.durationMs);
      const rawElapsed = nowMs - rec.boat.departedAtMs;

      let forward = true;
      let u: number;

      if (rawElapsed >= 0 && rawElapsed <= duration) {
        u = smoothstep01(rawElapsed / duration);
      } else {
        // Continuous peaceful round-trip harbor voyage for ambient / preset showcase boats
        const cycle = (((rawElapsed / duration) % 2) + 2) % 2;
        if (cycle <= 1) {
          forward = true;
          u = smoothstep01(cycle);
        } else {
          forward = false;
          u = smoothstep01(cycle - 1);
        }
      }

      const p0 = forward ? rec.startHarbor : rec.endHarbor;
      const p1 = forward ? rec.endHarbor : rec.startHarbor;

      const dx = p1.x - p0.x;
      const dz = p1.z - p0.z;
      const dist = Math.hypot(dx, dz) || 1;
      // Lateral harbor channel arc to port/starboard so boats glide cleanly beside catenary bridges
      const perpX = -dz / dist;
      const perpZ = dx / dist;
      const arcRadius = 2.85;

      const arch = Math.sin(Math.PI * u) * arcRadius;
      const dArchDu = Math.PI * Math.cos(Math.PI * u) * arcRadius;

      const wx = p0.x + dx * u + perpX * arch;
      const wz = p0.z + dz * u + perpZ * arch;

      // Tangent vector for smooth heading alignment
      const tx = dx + perpX * dArchDu;
      const tz = dz + perpZ * dArchDu;

      const waveBob =
        Math.sin(elapsedSeconds * 2.3 + wx * 0.35 + wz * 0.25) * 0.075 +
        Math.cos(elapsedSeconds * 1.6 - wz * 0.3) * 0.04;

      rec.group.position.set(wx, 0.06 + waveBob, wz);
      rec.group.rotation.y = Math.atan2(tx, tz);
      rec.group.rotation.z = Math.sin(elapsedSeconds * 2.1 + u * 6.0) * 0.08;
      rec.group.rotation.x = Math.cos(elapsedSeconds * 1.8 + u * 4.0) * 0.05;

      rec.sailMesh.rotation.y = 0.2 + Math.sin(elapsedSeconds * 1.5) * 0.08;

      for (let w = 0; w < rec.wakeDots.length; w++) {
        const pulse = 1 + w * 0.45 + 0.18 * Math.sin(elapsedSeconds * 4.2 - w * 1.3);
        rec.wakeDots[w].scale.setScalar(pulse);
      }
    }
  }

  public dispose(): void {
    this.records.clear();
    this.hullGeom.dispose();
    this.trimGeom.dispose();
    this.mastGeom.dispose();
    this.sailGeom.dispose();
    this.lanternGeom.dispose();
    this.pennantGeom.dispose();
    this.wakeGeom.dispose();
    this.hullMat.dispose();
    this.trimMat.dispose();
    this.sailMat.dispose();
    this.ambientLanternMat.dispose();
    this.celebrationLanternMat.dispose();
    this.wakeMat.dispose();
  }
}
