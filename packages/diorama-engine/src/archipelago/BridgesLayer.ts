import * as THREE from 'three';
import {
  getNeighborWorldCenter,
  type ArchipelagoWorldState,
  type BridgeLink,
  type IslandBlueprint,
  type IslandState,
} from '@archipelago/schema';
import { PIER_DECK_LOCAL_Y, PIER_TIP_FORWARD_OFFSET } from '../props/propGeometries.ts';

export interface Vec3Point {
  x: number;
  y: number;
  z: number;
}

export interface CatenaryBridgeCurve {
  points: Vec3Point[];
  tangents: Vec3Point[];
  spanLength: number;
  sag: number;
}

/**
 * Pure catenary/parabolic suspension curve generator between two pier anchors.
 * `y(t) = lerp(y0, y1, t) - sag * 4 * t * (1 - t)` with optional cross-wind sway
 * pinned cleanly to `(0, 0, 0)` at `t = 0` and `t = 1`.
 */
export function computeCatenaryBridgeCurve(
  start: Vec3Point,
  end: Vec3Point,
  segments = 36,
  sagOverride?: number,
  elapsedSeconds = 0,
  swayAmplitude = 0
): CatenaryBridgeCurve {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const spanLength = Math.hypot(dx, dz);
  const sag = sagOverride ?? Math.min(1.15, Math.max(0.45, spanLength * 0.042));

  const invSpan = spanLength > 1e-5 ? 1 / spanLength : 0;
  const perpX = -dz * invSpan;
  const perpZ = dx * invSpan;

  const count = Math.max(2, segments);
  const points: Vec3Point[] = [];

  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const envelope = 4 * t * (1 - t); // 0 at ends, 1 at midspan
    const sway =
      swayAmplitude !== 0
        ? Math.sin(elapsedSeconds * 1.6 + t * Math.PI * 2.0) * swayAmplitude * envelope
        : 0;

    points.push({
      x: start.x + dx * t + perpX * sway,
      y: start.y + (end.y - start.y) * t - sag * envelope,
      z: start.z + dz * t + perpZ * sway,
    });
  }

  const tangents: Vec3Point[] = [];
  for (let i = 0; i <= count; i++) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(count, i + 1)];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, ty, tz) || 1;
    tangents.push({ x: tx / len, y: ty / len, z: tz / len });
  }

  return { points, tangents, spanLength, sag };
}

export function resolvePierEndpointWorld(
  originX: number,
  originZ: number,
  blueprint: IslandBlueprint,
  pierSlotIndex: number
): Vec3Point {
  const slot = blueprint.slots[pierSlotIndex] ?? blueprint.slots[0];
  if (!slot) {
    return { x: originX, y: 0.9, z: originZ };
  }
  return {
    x: originX + slot.localX + Math.cos(slot.outwardAngleRad) * PIER_TIP_FORWARD_OFFSET,
    y: slot.localY + PIER_DECK_LOCAL_Y,
    z: originZ + slot.localZ + Math.sin(slot.outwardAngleRad) * PIER_TIP_FORWARD_OFFSET,
  };
}

const BRIDGE_SEGMENTS = 36;

interface BridgeVisualRecord {
  id: string;
  group: THREE.Group;
  startDeck: Vec3Point;
  endDeck: Vec3Point;
  targetProgress: number;
  displayedProgress: number;
  planks: THREE.Mesh[];
  lanterns: { pivot: THREE.Group; segIndex: number; side: number }[];
  leftRopeGeom: THREE.BufferGeometry;
  rightRopeGeom: THREE.BufferGeometry;
  leftRopePositions: Float32Array;
  rightRopePositions: Float32Array;
}

export class BridgesLayer {
  public readonly group: THREE.Group;
  private readonly records = new Map<string, BridgeVisualRecord>();

  private readonly plankGeom: THREE.BufferGeometry;
  private readonly postGeom: THREE.BufferGeometry;
  private readonly rampGeom: THREE.BufferGeometry;
  private readonly lanternCordGeom: THREE.BufferGeometry;
  private readonly lanternBulbGeom: THREE.BufferGeometry;
  private readonly lanternCapGeom: THREE.BufferGeometry;

  private readonly woodMat: THREE.MeshStandardMaterial;
  private readonly darkTimberMat: THREE.MeshStandardMaterial;
  private readonly ropeMat: THREE.LineBasicMaterial;
  private readonly lanternGlowMat: THREE.MeshStandardMaterial;

  public constructor() {
    this.group = new THREE.Group();
    this.group.name = 'archipelago-bridges';

    this.plankGeom = new THREE.BoxGeometry(0.84, 0.055, 0.28);
    this.postGeom = new THREE.CylinderGeometry(0.065, 0.08, 2.35, 6);
    this.rampGeom = new THREE.BoxGeometry(0.82, 0.06, 0.95);
    this.lanternCordGeom = new THREE.CylinderGeometry(0.012, 0.012, 0.18, 4);
    this.lanternBulbGeom = new THREE.DodecahedronGeometry(0.085, 0);
    this.lanternCapGeom = new THREE.ConeGeometry(0.1, 0.07, 5);

    this.woodMat = new THREE.MeshStandardMaterial({
      color: '#9c7048',
      roughness: 0.85,
      flatShading: true,
    });
    this.darkTimberMat = new THREE.MeshStandardMaterial({
      color: '#593d28',
      roughness: 0.9,
      flatShading: true,
    });
    this.ropeMat = new THREE.LineBasicMaterial({
      color: '#dec397',
    });
    this.lanternGlowMat = new THREE.MeshStandardMaterial({
      color: '#fff1c4',
      emissive: '#ffaa38',
      emissiveIntensity: 1.65,
      roughness: 0.25,
    });
  }

  public syncWorld(
    world: ArchipelagoWorldState,
    blueprintLookup: (island: IslandState) => IslandBlueprint
  ): void {
    const activeIds = new Set<string>();
    const homeBp = blueprintLookup(world.homeIsland);

    for (const bridge of world.bridges) {
      const neighbor = world.neighbors.find((n) => n.peerId === bridge.toPeerId);
      if (!neighbor) continue;

      activeIds.add(bridge.id);
      const nCenter = getNeighborWorldCenter(neighbor.dockIndex);
      const nBp = blueprintLookup(neighbor.island);

      const pierStart = resolvePierEndpointWorld(0, 0, homeBp, bridge.fromPierSlotIndex);
      const pierEnd = resolvePierEndpointWorld(nCenter.x, nCenter.z, nBp, bridge.toPierSlotIndex);

      // Elevate bridge deck onto twin wooden harbor gate towers so sagging midspan clears ocean swells
      const startDeck: Vec3Point = { x: pierStart.x, y: pierStart.y + 0.92, z: pierStart.z };
      const endDeck: Vec3Point = { x: pierEnd.x, y: pierEnd.y + 0.92, z: pierEnd.z };

      const existing = this.records.get(bridge.id);
      if (existing) {
        existing.startDeck = startDeck;
        existing.endDeck = endDeck;
        existing.targetProgress = Math.max(0, Math.min(1, bridge.buildProgress));
        continue;
      }

      const created = this.createBridgeRecord(bridge, pierStart, pierEnd, startDeck, endDeck);
      this.records.set(bridge.id, created);
      this.group.add(created.group);
    }

    for (const [id, rec] of this.records.entries()) {
      if (!activeIds.has(id)) {
        this.group.remove(rec.group);
        rec.leftRopeGeom.dispose();
        rec.rightRopeGeom.dispose();
        this.records.delete(id);
      }
    }
  }

  private createBridgeRecord(
    bridge: BridgeLink,
    pierStart: Vec3Point,
    pierEnd: Vec3Point,
    startDeck: Vec3Point,
    endDeck: Vec3Point
  ): BridgeVisualRecord {
    const bGroup = new THREE.Group();
    bGroup.name = `bridge-${bridge.id}`;

    const yaw = Math.atan2(endDeck.x - startDeck.x, endDeck.z - startDeck.z);

    // Build wooden suspension gate posts & approach ramps at both piers
    this.buildAnchorGate(bGroup, pierStart, yaw, 1);
    this.buildAnchorGate(bGroup, pierEnd, yaw + Math.PI, 1);

    const planks: THREE.Mesh[] = [];
    const lanterns: { pivot: THREE.Group; segIndex: number; side: number }[] = [];

    for (let i = 1; i < BRIDGE_SEGMENTS; i++) {
      const plank = new THREE.Mesh(this.plankGeom, this.woodMat);
      plank.castShadow = true;
      plank.receiveShadow = true;
      bGroup.add(plank);
      planks.push(plank);

      if (i % 4 === 0) {
        const side = (i / 4) % 2 === 0 ? 1 : -1;
        const pivot = new THREE.Group();

        const cord = new THREE.Mesh(this.lanternCordGeom, this.darkTimberMat);
        cord.position.y = -0.09;
        const cap = new THREE.Mesh(this.lanternCapGeom, this.darkTimberMat);
        cap.position.y = -0.17;
        const bulb = new THREE.Mesh(this.lanternBulbGeom, this.lanternGlowMat);
        bulb.position.y = -0.24;

        pivot.add(cord, cap, bulb);
        bGroup.add(pivot);
        lanterns.push({ pivot, segIndex: i, side });
      }
    }

    const leftRopePositions = new Float32Array((BRIDGE_SEGMENTS + 1) * 3);
    const rightRopePositions = new Float32Array((BRIDGE_SEGMENTS + 1) * 3);

    const leftRopeGeom = new THREE.BufferGeometry();
    leftRopeGeom.setAttribute('position', new THREE.BufferAttribute(leftRopePositions, 3));
    const rightRopeGeom = new THREE.BufferGeometry();
    rightRopeGeom.setAttribute('position', new THREE.BufferAttribute(rightRopePositions, 3));

    const leftLine = new THREE.Line(leftRopeGeom, this.ropeMat);
    const rightLine = new THREE.Line(rightRopeGeom, this.ropeMat);
    leftLine.frustumCulled = false;
    rightLine.frustumCulled = false;
    bGroup.add(leftLine, rightLine);

    const clampedProg = Math.max(0, Math.min(1, bridge.buildProgress));
    const record: BridgeVisualRecord = {
      id: bridge.id,
      group: bGroup,
      startDeck,
      endDeck,
      targetProgress: clampedProg,
      displayedProgress: clampedProg >= 0.99 ? 1.0 : Math.max(0.05, clampedProg * 0.6),
      planks,
      lanterns,
      leftRopeGeom,
      rightRopeGeom,
      leftRopePositions,
      rightRopePositions,
    };

    this.updateBridgeGeometry(record, 0);
    return record;
  }

  private buildAnchorGate(
    parent: THREE.Group,
    pierPoint: Vec3Point,
    facingYaw: number,
    _scale: number
  ): void {
    const gate = new THREE.Group();
    gate.position.set(pierPoint.x, pierPoint.y, pierPoint.z);
    gate.rotation.y = facingYaw;

    const leftPost = new THREE.Mesh(this.postGeom, this.darkTimberMat);
    leftPost.position.set(-0.44, 0.95, 0);
    leftPost.castShadow = true;

    const rightPost = new THREE.Mesh(this.postGeom, this.darkTimberMat);
    rightPost.position.set(0.44, 0.95, 0);
    rightPost.castShadow = true;

    // Approach ramp climbing from pier deck up to suspension deck
    const ramp = new THREE.Mesh(this.rampGeom, this.woodMat);
    ramp.position.set(0, 0.46, -0.42);
    ramp.rotation.x = -0.82;
    ramp.castShadow = true;
    ramp.receiveShadow = true;

    gate.add(leftPost, rightPost, ramp);
    parent.add(gate);
  }

  private updateBridgeGeometry(rec: BridgeVisualRecord, elapsedSeconds: number): void {
    const curve = computeCatenaryBridgeCurve(
      rec.startDeck,
      rec.endDeck,
      BRIDGE_SEGMENTS,
      undefined,
      elapsedSeconds,
      0.16
    );

    const visibleSegments = Math.max(1, Math.round(rec.displayedProgress * BRIDGE_SEGMENTS));

    const dx = rec.endDeck.x - rec.startDeck.x;
    const dz = rec.endDeck.z - rec.startDeck.z;
    const span = Math.hypot(dx, dz) || 1;
    const rightX = -dz / span;
    const rightZ = dx / span;

    // Update planks
    for (let i = 0; i < rec.planks.length; i++) {
      const segIdx = i + 1;
      const plank = rec.planks[i];
      if (segIdx > visibleSegments) {
        plank.visible = false;
        continue;
      }
      plank.visible = true;
      const pt = curve.points[segIdx];
      const tan = curve.tangents[segIdx];
      plank.position.set(pt.x, pt.y, pt.z);
      plank.rotation.y = Math.atan2(tan.x, tan.z);
      plank.rotation.x = -Math.asin(Math.max(-0.6, Math.min(0.6, tan.y)));
      plank.rotation.z =
        Math.sin(elapsedSeconds * 1.9 + segIdx * 0.25) * 0.035 * (4 * (segIdx / BRIDGE_SEGMENTS) * (1 - segIdx / BRIDGE_SEGMENTS));
    }

    // Update handrail catenary ropes
    for (let i = 0; i <= BRIDGE_SEGMENTS; i++) {
      const clampedIdx = Math.min(i, visibleSegments);
      const pt = curve.points[clampedIdx];
      const t = clampedIdx / BRIDGE_SEGMENTS;
      // Handrails arch slightly higher near the timber gate posts
      const railHeight = 0.48 + (1 - 4 * t * (1 - t)) * 0.36;

      const base = i * 3;
      rec.leftRopePositions[base] = pt.x - rightX * 0.43;
      rec.leftRopePositions[base + 1] = pt.y + railHeight;
      rec.leftRopePositions[base + 2] = pt.z - rightZ * 0.43;

      rec.rightRopePositions[base] = pt.x + rightX * 0.43;
      rec.rightRopePositions[base + 1] = pt.y + railHeight;
      rec.rightRopePositions[base + 2] = pt.z + rightZ * 0.43;
    }

    (rec.leftRopeGeom.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (rec.rightRopeGeom.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;

    // Update swaying string-lanterns
    for (const l of rec.lanterns) {
      if (l.segIndex > visibleSegments) {
        l.pivot.visible = false;
        continue;
      }
      l.pivot.visible = true;
      const pt = curve.points[l.segIndex];
      const t = l.segIndex / BRIDGE_SEGMENTS;
      const railHeight = 0.48 + (1 - 4 * t * (1 - t)) * 0.36;

      l.pivot.position.set(
        pt.x + rightX * 0.43 * l.side,
        pt.y + railHeight,
        pt.z + rightZ * 0.43 * l.side
      );
      l.pivot.rotation.z = Math.sin(elapsedSeconds * 2.1 + t * Math.PI * 3.0) * 0.18;
      l.pivot.rotation.x = Math.cos(elapsedSeconds * 1.7 + t * 5.0) * 0.1;
    }
  }

  public update(dt: number, elapsedSeconds: number, nocturnalGlow: number): void {
    this.lanternGlowMat.emissiveIntensity = 0.95 + nocturnalGlow * 2.4;

    for (const rec of this.records.values()) {
      if (Math.abs(rec.displayedProgress - rec.targetProgress) > 0.001) {
        rec.displayedProgress += (rec.targetProgress - rec.displayedProgress) * Math.min(1, dt * 3.5);
      } else {
        rec.displayedProgress = rec.targetProgress;
      }
      this.updateBridgeGeometry(rec, elapsedSeconds);
    }
  }

  public dispose(): void {
    for (const rec of this.records.values()) {
      rec.leftRopeGeom.dispose();
      rec.rightRopeGeom.dispose();
    }
    this.records.clear();
    this.plankGeom.dispose();
    this.postGeom.dispose();
    this.rampGeom.dispose();
    this.lanternCordGeom.dispose();
    this.lanternBulbGeom.dispose();
    this.lanternCapGeom.dispose();
    this.woodMat.dispose();
    this.darkTimberMat.dispose();
    this.ropeMat.dispose();
    this.lanternGlowMat.dispose();
  }
}
