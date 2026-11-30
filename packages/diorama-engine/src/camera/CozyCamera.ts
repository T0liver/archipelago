import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  getNeighborWorldCenter,
  type ArchipelagoWorldState,
  type CameraPreset,
} from '@archipelago/schema';

interface CameraPoseSpec {
  offset: THREE.Vector3;
  targetY: number;
  autoRotate: boolean;
}

const PRESET_OFFSETS: Record<CameraPreset, CameraPoseSpec> = {
  isometric_home: {
    offset: new THREE.Vector3(19.5, 16.2, 19.5),
    targetY: 1.35,
    autoRotate: false,
  },
  archipelago_overview: {
    offset: new THREE.Vector3(44.0, 37.5, 44.0),
    targetY: 0.6,
    autoRotate: false,
  },
  cozy_orbit: {
    offset: new THREE.Vector3(21.0, 15.8, 21.0),
    targetY: 1.3,
    autoRotate: true,
  },
  compact_corner: {
    offset: new THREE.Vector3(13.6, 12.0, 13.6),
    targetY: 1.45,
    autoRotate: false,
  },
};

export class CozyCamera {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly target: THREE.Vector3;

  private controls: OrbitControls | null = null;
  private currentPreset: CameraPreset = 'isometric_home';
  private preCompactPreset: CameraPreset = 'isometric_home';
  private compactMode = false;
  private focusedNeighborMode = false;

  private focusAnchor = new THREE.Vector3(0, 0, 0);
  private desiredTarget = new THREE.Vector3(0, 1.35, 0);
  private desiredPosition = new THREE.Vector3(19.5, 17.55, 19.5);
  private isGliding = false;
  private orbitAngleRad = Math.PI / 4;

  public constructor() {
    this.camera = new THREE.PerspectiveCamera(35, 16 / 9, 0.5, 420);
    this.target = new THREE.Vector3(0, 1.35, 0);
    this.camera.position.copy(this.desiredPosition);
    this.camera.lookAt(this.target);
  }

  public mount(domElement: HTMLElement): void {
    this.disposeControls();
    const controls = new OrbitControls(this.camera, domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.rotateSpeed = 0.72;
    controls.panSpeed = 0.75;
    controls.zoomSpeed = 0.85;
    controls.minPolarAngle = 0.24;
    controls.maxPolarAngle = Math.PI * 0.445;
    controls.minDistance = 8.5;
    controls.maxDistance = 105;
    controls.target.copy(this.target);

    // Cancel automatic preset glide if user manually grabs the diorama
    controls.addEventListener('start', () => {
      this.isGliding = false;
    });

    this.controls = controls;
    this.applyControlConstraints();
  }

  public resize(width: number, height: number): void {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    this.camera.aspect = safeW / safeH;
    this.camera.updateProjectionMatrix();
  }

  public setPreset(preset: CameraPreset): void {
    this.currentPreset = preset;
    if (preset !== 'compact_corner') {
      this.preCompactPreset = preset;
    }
    this.recomputeGlideGoal();
  }

  public getPreset(): CameraPreset {
    return this.currentPreset;
  }

  public setCompactMode(compact: boolean): void {
    this.compactMode = compact;
    if (compact) {
      if (this.currentPreset !== 'compact_corner') {
        this.preCompactPreset = this.currentPreset;
      }
      this.focusAnchor.set(0, 0, 0);
      this.focusedNeighborMode = false;
      this.currentPreset = 'compact_corner';
    } else if (this.currentPreset === 'compact_corner') {
      this.currentPreset = this.preCompactPreset;
    }
    this.applyControlConstraints();
    this.recomputeGlideGoal();
  }

  public focusIsland(peerIdOrHome: 'home' | string, world: ArchipelagoWorldState | null): void {
    if (peerIdOrHome === 'home' || !world) {
      this.focusAnchor.set(0, 0, 0);
      this.focusedNeighborMode = false;
    } else {
      const match = world.neighbors.find((n) => n.peerId === peerIdOrHome);
      if (match) {
        const center = getNeighborWorldCenter(match.dockIndex);
        // Pull anchor slightly inward toward the harbor channel so the neighbor's pier & swaying bridge stay framed
        this.focusAnchor.set(center.x * 0.88, 0, center.z * 0.88);
        this.focusedNeighborMode = true;
      } else {
        this.focusAnchor.set(0, 0, 0);
        this.focusedNeighborMode = false;
      }
    }

    if (this.currentPreset === 'archipelago_overview' && peerIdOrHome !== 'home') {
      this.currentPreset = 'isometric_home';
    }
    this.recomputeGlideGoal();
  }

  private recomputeGlideGoal(): void {
    const spec = PRESET_OFFSETS[this.currentPreset];
    const isOverview = this.currentPreset === 'archipelago_overview';
    const anchorX = isOverview ? 0 : this.focusAnchor.x;
    const anchorZ = isOverview ? 0 : this.focusAnchor.z;
    const framingScale = !isOverview && this.focusedNeighborMode ? 1.08 : 1.0;

    this.desiredTarget.set(anchorX, spec.targetY, anchorZ);
    this.desiredPosition.set(
      anchorX + spec.offset.x * framingScale,
      spec.targetY + spec.offset.y * framingScale,
      anchorZ + spec.offset.z * framingScale
    );
    this.orbitAngleRad = Math.atan2(spec.offset.z, spec.offset.x);
    this.isGliding = true;
    this.applyControlConstraints();
  }

  private applyControlConstraints(): void {
    if (!this.controls) return;
    this.controls.enablePan = !this.compactMode && this.currentPreset !== 'compact_corner';
    this.controls.minDistance = this.compactMode ? 9.5 : 8.5;
    this.controls.maxDistance = this.compactMode ? 26.0 : 105.0;
  }

  public update(dt: number): void {
    const spec = PRESET_OFFSETS[this.currentPreset];

    if (spec.autoRotate && !this.isGliding) {
      // Peaceful 0.06 rad/s turntable orbit around current target
      this.orbitAngleRad += 0.06 * dt;
      const horizRadius = Math.hypot(
        this.camera.position.x - this.target.x,
        this.camera.position.z - this.target.z
      );
      const curY = this.camera.position.y;
      this.camera.position.set(
        this.target.x + Math.cos(this.orbitAngleRad) * horizRadius,
        curY,
        this.target.z + Math.sin(this.orbitAngleRad) * horizRadius
      );
    }

    if (this.isGliding && dt > 0) {
      // Frame-rate-independent damped exponential interpolation
      const alpha = 1 - Math.exp(-5.4 * dt);
      this.target.lerp(this.desiredTarget, alpha);
      this.camera.position.lerp(this.desiredPosition, alpha);
      if (this.controls) {
        this.controls.target.copy(this.target);
      }

      if (
        this.camera.position.distanceTo(this.desiredPosition) < 0.04 &&
        this.target.distanceTo(this.desiredTarget) < 0.025
      ) {
        this.camera.position.copy(this.desiredPosition);
        this.target.copy(this.desiredTarget);
        if (this.controls) {
          this.controls.target.copy(this.target);
        }
        this.isGliding = false;
      }
    }

    if (this.controls) {
      this.controls.update();
      this.target.copy(this.controls.target);
    } else {
      this.camera.lookAt(this.target);
    }
  }

  private disposeControls(): void {
    if (this.controls) {
      this.controls.dispose();
      this.controls = null;
    }
  }

  public dispose(): void {
    this.disposeControls();
  }
}
