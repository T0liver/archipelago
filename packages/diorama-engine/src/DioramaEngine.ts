import * as THREE from 'three';
import {
  generateIslandBlueprint,
  getNeighborWorldCenter,
  type ArchipelagoWorldState,
  type CameraPreset,
  type DioramaEngineAPI,
  type DioramaEngineCallbacks,
  type IslandBlueprint,
  type IslandState,
  type MoodId,
} from '@archipelago/schema';
import { BoatsLayer } from './archipelago/BoatsLayer.ts';
import { BridgesLayer } from './archipelago/BridgesLayer.ts';
import {
  BiomeParticlesLayer,
  type BiomeParticleCounts,
} from './atmosphere/BiomeParticlesLayer.ts';
import { MoodDirector } from './atmosphere/MoodDirector.ts';
import { CozyCamera } from './camera/CozyCamera.ts';
import { OceanSurface } from './ocean/OceanSurface.ts';
import { PropsLayer } from './props/PropsLayer.ts';
import {
  IslandMeshGroup,
  type SharedTerrainMaterials,
} from './terrain/IslandMeshGroup.ts';
import {
  buildWorldBathymetryField,
  computeBathymetryField,
  getBathymetrySignature,
  type BathymetryField,
} from './terrain/bathymetryField.ts';

export class DioramaEngine implements DioramaEngineAPI {
  private readonly scene: THREE.Scene;
  private readonly islandsRoot: THREE.Group;
  private readonly cozyCamera: CozyCamera;
  private readonly moodDirector: MoodDirector;
  private readonly biomeParticlesLayer: BiomeParticlesLayer;
  private readonly oceanSurface: OceanSurface;
  private readonly propsLayer: PropsLayer;
  private readonly bridgesLayer: BridgesLayer;
  private readonly boatsLayer: BoatsLayer;

  private readonly islandGroups = new Map<string, IslandMeshGroup>();
  private readonly blueprintCache = new Map<string, IslandBlueprint>();
  private readonly sharedTerrainMaterials: SharedTerrainMaterials;

  // Event-driven GPU resource lifecycle sets for headless & diagnostic leak verification
  private readonly trackedGeometries = new Set<THREE.BufferGeometry>();
  private readonly trackedTextures = new Set<THREE.Texture>();

  private bathymetry: BathymetryField;
  private bathymetrySignature = '';

  private worldState: ArchipelagoWorldState | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private callbacks: DioramaEngineCallbacks = {};

  private rafId: number | null = null;
  private lastFrameMs = 0;
  private elapsedSeconds = 0;
  private smoothedFps = 60;
  private disposed = false;

  // Raycast & pointer state
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private pointerDownX = 0;
  private pointerDownY = 0;
  private pointerDownTimeMs = 0;
  private hoveredKey: string | null = null;

  private detachDomListeners: (() => void) | null = null;

  public constructor() {
    this.scene = new THREE.Scene();

    this.cozyCamera = new CozyCamera();
    this.moodDirector = new MoodDirector(this.scene);

    // Start with an open-ocean fallback bathymetry field until first setWorldState()
    this.bathymetry = computeBathymetryField([]);
    this.registerTexture(this.bathymetry.texture);

    this.oceanSurface = new OceanSurface(this.bathymetry.texture);
    this.scene.add(this.oceanSurface.mesh);

    this.islandsRoot = new THREE.Group();
    this.islandsRoot.name = 'archipelago-islands';
    this.scene.add(this.islandsRoot);

    this.sharedTerrainMaterials = {
      cliffMaterial: new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.9,
        metalness: 0.04,
        flatShading: true,
      }),
      capMaterial: new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.78,
        metalness: 0.02,
        flatShading: true,
      }),
    };

    this.propsLayer = new PropsLayer();
    this.scene.add(this.propsLayer.group);

    this.bridgesLayer = new BridgesLayer();
    this.scene.add(this.bridgesLayer.group);

    this.boatsLayer = new BoatsLayer();
    this.scene.add(this.boatsLayer.group);

    this.biomeParticlesLayer = new BiomeParticlesLayer();
    this.scene.add(this.biomeParticlesLayer.group);

    this.syncTrackedSceneResources();
  }

  private registerGeometry(geom: THREE.BufferGeometry): void {
    if (this.trackedGeometries.has(geom)) return;
    this.trackedGeometries.add(geom);
    const onDispose = (): void => {
      geom.removeEventListener('dispose', onDispose);
      this.trackedGeometries.delete(geom);
    };
    geom.addEventListener('dispose', onDispose);
  }

  private registerTexture(tex: THREE.Texture): void {
    if (this.trackedTextures.has(tex)) return;
    this.trackedTextures.add(tex);
    const onDispose = (): void => {
      tex.removeEventListener('dispose', onDispose);
      this.trackedTextures.delete(tex);
    };
    tex.addEventListener('dispose', onDispose);
  }

  private inspectMaterialTextures(mat: THREE.Material): void {
    const withMap = mat as THREE.Material & { map?: unknown };
    if (withMap.map instanceof THREE.Texture) {
      this.registerTexture(withMap.map);
    }
    if (mat instanceof THREE.ShaderMaterial) {
      for (const key in mat.uniforms) {
        const val = mat.uniforms[key]?.value;
        if (val instanceof THREE.Texture) {
          this.registerTexture(val);
        }
      }
    }
  }

  private readonly traverseStack: THREE.Object3D[] = [];

  private syncTrackedSceneResources(): void {
    if (this.disposed) return;
    const stack = this.traverseStack;
    stack.length = 0;
    stack.push(this.scene);

    while (stack.length > 0) {
      const obj = stack.pop()!;
      const maybeGeom = (obj as { geometry?: unknown }).geometry;
      if (maybeGeom instanceof THREE.BufferGeometry) {
        this.registerGeometry(maybeGeom);
      }
      const maybeMat = (obj as { material?: unknown }).material;
      if (maybeMat instanceof THREE.Material) {
        this.inspectMaterialTextures(maybeMat);
      } else if (Array.isArray(maybeMat)) {
        for (let i = 0; i < maybeMat.length; i++) {
          const m = maybeMat[i];
          if (m instanceof THREE.Material) {
            this.inspectMaterialTextures(m);
          }
        }
      }
      const children = obj.children;
      for (let i = 0; i < children.length; i++) {
        stack.push(children[i]);
      }
    }
  }

  public mount(canvas: HTMLCanvasElement, callbacks?: DioramaEngineCallbacks): void {
    if (this.disposed) return;
    this.unmountDomOnly();

    this.canvas = canvas;
    this.callbacks = callbacks ?? {};

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.renderer = renderer;

    const initialW = canvas.clientWidth || canvas.width || 1280;
    const initialH = canvas.clientHeight || canvas.height || 720;
    const defaultDpr =
      typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    this.resize(initialW, initialH, defaultDpr);

    this.cozyCamera.mount(canvas);
    this.bindPointerEvents(canvas);

    // Render an immediate crisp initial frame so snapshots work immediately after mount
    this.stepSimulation(1 / 60);
    this.renderFrame();

    if (typeof requestAnimationFrame === 'function') {
      this.lastFrameMs = performance.now();
      const tick = (nowMs: number): void => {
        if (this.disposed || !this.renderer) return;
        const rawDt = (nowMs - this.lastFrameMs) / 1000;
        this.lastFrameMs = nowMs;
        const dt = Math.min(0.1, Math.max(0.001, rawDt));

        const instFps = 1 / Math.max(0.0005, rawDt);
        if (Number.isFinite(instFps)) {
          this.smoothedFps = this.smoothedFps * 0.92 + Math.min(240, instFps) * 0.08;
        }

        this.stepSimulation(dt, Date.now());
        this.renderFrame();
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }
  }

  public resize(width: number, height: number, dpr?: number): void {
    const safeW = Math.max(1, Math.floor(width));
    const safeH = Math.max(1, Math.floor(height));
    const effectiveDpr = Math.min(
      2,
      Math.max(1, dpr ?? (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1))
    );

    this.cozyCamera.resize(safeW, safeH);
    this.moodDirector.setPixelRatio(effectiveDpr);
    this.biomeParticlesLayer.setPixelRatio(effectiveDpr);

    if (this.renderer) {
      this.renderer.setPixelRatio(effectiveDpr);
      this.renderer.setSize(safeW, safeH, false);
      this.renderFrame();
    }
  }

  private getBlueprint(island: IslandState): IslandBlueprint {
    const key = `${island.seed.seed}:${island.seed.biome}`;
    const cached = this.blueprintCache.get(key);
    if (cached) return cached;
    const built = generateIslandBlueprint(island.seed);
    this.blueprintCache.set(key, built);
    return built;
  }

  public setWorldState(world: ArchipelagoWorldState): void {
    if (this.disposed) return;
    this.worldState = world;

    this.moodDirector.setMood(world.mood);
    this.moodDirector.syncIslands(world);

    const bpLookup = (isl: IslandState): IslandBlueprint => this.getBlueprint(isl);

    // 1. Sync Home & Docked Neighbor Island terrain meshes using shared cached blueprints
    const activeIslandKeys = new Set<string>();

    const homeKey = `home::${world.homeIsland.id}`;
    activeIslandKeys.add(homeKey);
    const homeBp = bpLookup(world.homeIsland);
    const existingHome = this.islandGroups.get(homeKey);
    if (existingHome) {
      existingHome.setWorldPosition(0, 0);
      existingHome.rebuildIfSeedChanged(world.homeIsland.seed, homeBp);
      existingHome.updateBadge(undefined);
    } else {
      const createdHome = new IslandMeshGroup(
        world.homeIsland.id,
        world.homeIsland.seed,
        0,
        0,
        undefined,
        homeBp,
        this.sharedTerrainMaterials
      );
      this.islandGroups.set(homeKey, createdHome);
      this.islandsRoot.add(createdHome.group);
    }

    for (const neighbor of world.neighbors) {
      const nKey = `peer::${neighbor.peerId}`;
      activeIslandKeys.add(nKey);
      const center = getNeighborWorldCenter(neighbor.dockIndex);
      const neighborBp = bpLookup(neighbor.island);
      const badge = {
        displayName: neighbor.displayName,
        phase: neighbor.phase,
        statusLabel: neighbor.statusLabel,
      };

      const existingPeer = this.islandGroups.get(nKey);
      if (existingPeer) {
        existingPeer.setWorldPosition(center.x, center.z);
        existingPeer.rebuildIfSeedChanged(neighbor.island.seed, neighborBp);
        existingPeer.updateBadge(badge);
      } else {
        const createdPeer = new IslandMeshGroup(
          neighbor.island.id,
          neighbor.island.seed,
          center.x,
          center.z,
          badge,
          neighborBp,
          this.sharedTerrainMaterials
        );
        this.islandGroups.set(nKey, createdPeer);
        this.islandsRoot.add(createdPeer.group);
      }
    }

    for (const [key, group] of this.islandGroups.entries()) {
      if (!activeIslandKeys.has(key)) {
        this.islandsRoot.remove(group.group);
        group.dispose();
        this.islandGroups.delete(key);
      }
    }

    // 2. Rebuild 256x256 Signed Coastline Bathymetry DataTexture if topology changed
    const nextSig = getBathymetrySignature(world);
    if (nextSig !== this.bathymetrySignature) {
      const prevTexture = this.bathymetry.texture;
      this.bathymetry = buildWorldBathymetryField(world, this.blueprintCache);
      this.registerTexture(this.bathymetry.texture);
      this.bathymetrySignature = nextSig;
      this.oceanSurface.setBathymetryTexture(this.bathymetry.texture);
      prevTexture.dispose();
    }

    // 3. Sync Props, Catenary Bridges, Sailing Lantern Boats & Biome Ambient Particles
    this.propsLayer.syncWorld(world, bpLookup);
    this.bridgesLayer.syncWorld(world, bpLookup);
    this.boatsLayer.syncWorld(world, bpLookup);
    this.biomeParticlesLayer.syncWorld(world, bpLookup);

    this.syncTrackedSceneResources();
  }

  public getWorldState(): ArchipelagoWorldState | null {
    return this.worldState;
  }

  public setMood(mood: MoodId): void {
    this.moodDirector.setMood(mood);
    this.biomeParticlesLayer.setMood(mood);
    if (this.worldState && this.worldState.mood !== mood) {
      this.worldState = {
        ...this.worldState,
        mood,
      };
    }
  }

  public getMood(): MoodId {
    return this.moodDirector.getMood();
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.cozyCamera.setPreset(preset);
  }

  public getCameraPreset(): CameraPreset {
    return this.cozyCamera.getPreset();
  }

  public setCompactMode(compact: boolean): void {
    this.cozyCamera.setCompactMode(compact);
  }

  public focusIsland(peerIdOrHome: 'home' | string): void {
    this.cozyCamera.focusIsland(peerIdOrHome, this.worldState);
  }

  public triggerPropInteraction(islandId: string, propId: string): void {
    const res = this.propsLayer.triggerInteraction(islandId, propId);
    if (res && res.prop.kind === 'pier') {
      const tip = this.propsLayer.getPierTipWorldPosition(islandId, res.prop.slotIndex);
      const pos = tip ?? res.worldPos;
      this.oceanSurface.spawnRipple(pos.x, pos.z, 0.95);
    }
    this.syncTrackedSceneResources();
  }

  public getCanvas(): HTMLCanvasElement | null {
    return this.canvas;
  }

  public getStats(): {
    fps: number;
    drawCalls: number;
    geometries: number;
    textures: number;
    propCount: number;
  } {
    return {
      fps: Math.round(this.smoothedFps),
      drawCalls: this.renderer ? this.renderer.info.render.calls : 0,
      geometries: this.renderer
        ? this.renderer.info.memory.geometries
        : this.trackedGeometries.size,
      textures: this.renderer ? this.renderer.info.memory.textures : this.trackedTextures.size,
      propCount: this.propsLayer.getPropCount(),
    };
  }

  /** Diagnostic breakdown of active ambient particles across all 4 biomes */
  public getBiomeParticleCounts(): BiomeParticleCounts {
    return this.biomeParticlesLayer.getBiomeParticleCounts();
  }

  /**
   * Advances simulation state deterministically (used both by the 60Hz rAF loop and headless unit tests).
   */
  public stepSimulation(dtSeconds: number, nowEpochMs: number = Date.now()): void {
    if (this.disposed) return;
    this.elapsedSeconds += dtSeconds;

    this.cozyCamera.update(dtSeconds);
    this.moodDirector.update(
      dtSeconds,
      this.elapsedSeconds,
      this.scene,
      this.oceanSurface,
      this.cozyCamera.target
    );

    const nocturnalGlow = this.moodDirector.getNocturnalGlow();

    for (const islGroup of this.islandGroups.values()) {
      islGroup.setNocturnalGlow(nocturnalGlow, this.elapsedSeconds);
    }

    this.oceanSurface.update(this.elapsedSeconds);
    this.propsLayer.update(dtSeconds, this.elapsedSeconds, nocturnalGlow);
    this.bridgesLayer.update(dtSeconds, this.elapsedSeconds, nocturnalGlow);
    this.boatsLayer.update(nowEpochMs, this.elapsedSeconds, nocturnalGlow);
    this.biomeParticlesLayer.update(dtSeconds, this.elapsedSeconds);
  }

  /** Exposes current spring scale of a prop for deterministic spring emergence tests */
  public getPropSpringScale(islandId: string, propId: string): number | null {
    return this.propsLayer.getPropSpringScale(islandId, propId);
  }

  /** Exposes active bathymetry field for shoreline distance inspection */
  public getBathymetryField(): BathymetryField {
    return this.bathymetry;
  }

  private renderFrame(): void {
    if (!this.renderer) return;
    this.renderer.render(this.scene, this.cozyCamera.camera);
  }

  private bindPointerEvents(canvas: HTMLCanvasElement): void {
    const updateNdcFromEvent = (ev: PointerEvent): { localX: number; localY: number } | null => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const localX = ev.clientX - rect.left;
      const localY = ev.clientY - rect.top;
      this.pointerNdc.x = (localX / rect.width) * 2 - 1;
      this.pointerNdc.y = -(localY / rect.height) * 2 + 1;
      return { localX, localY };
    };

    const onPointerMove = (ev: PointerEvent): void => {
      if (ev.buttons !== 0) return; // Skip hover raycasts while orbiting camera
      const coords = updateNdcFromEvent(ev);
      if (!coords) return;

      this.raycaster.setFromCamera(this.pointerNdc, this.cozyCamera.camera);
      const hit = this.propsLayer.raycastProps(this.raycaster);

      if (hit) {
        canvas.style.cursor = 'pointer';
        const key = `${hit.islandId}::${hit.prop.id}`;
        this.hoveredKey = key;
        this.callbacks.onPropHover?.({
          islandId: hit.islandId,
          islandName: hit.islandName,
          prop: hit.prop,
          screenX: ev.clientX,
          screenY: ev.clientY,
        });
      } else {
        if (canvas.style.cursor === 'pointer') {
          canvas.style.cursor = '';
        }
        if (this.hoveredKey !== null) {
          this.hoveredKey = null;
          this.callbacks.onPropHover?.(null);
        }
      }
    };

    const onPointerDown = (ev: PointerEvent): void => {
      this.pointerDownX = ev.clientX;
      this.pointerDownY = ev.clientY;
      this.pointerDownTimeMs = performance.now();
    };

    const onPointerUp = (ev: PointerEvent): void => {
      const moveDist = Math.hypot(ev.clientX - this.pointerDownX, ev.clientY - this.pointerDownY);
      const heldMs = performance.now() - this.pointerDownTimeMs;
      if (moveDist > 6 || heldMs > 550) return; // Orbit drag, not a crisp toybox click

      const coords = updateNdcFromEvent(ev);
      if (!coords) return;

      this.raycaster.setFromCamera(this.pointerNdc, this.cozyCamera.camera);

      // 1. Check 3D prop archetypes first
      const propHit = this.propsLayer.raycastProps(this.raycaster);
      if (propHit) {
        const res = this.propsLayer.triggerInteraction(propHit.islandId, propHit.prop.id);
        if (res) {
          if (res.prop.kind === 'pier') {
            const tip = this.propsLayer.getPierTipWorldPosition(
              propHit.islandId,
              res.prop.slotIndex
            );
            const rPos = tip ?? res.worldPos;
            this.oceanSurface.spawnRipple(rPos.x, rPos.z, 0.95);
          }
          this.callbacks.onPropClick?.(propHit.islandId, propHit.prop, res.cue);
        }
        return;
      }

      // 2. Intersect ocean water plane y = 0
      const waterHit = new THREE.Vector3();
      const hitPlane = this.raycaster.ray.intersectPlane(this.waterPlane, waterHit);
      if (hitPlane && Math.abs(waterHit.x) <= 72 && Math.abs(waterHit.z) <= 72) {
        const sd = this.bathymetry.sampleSignedDistance(waterHit.x, waterHit.z);
        if (sd > -0.25) {
          this.oceanSurface.spawnRipple(waterHit.x, waterHit.z, 1.0);
          this.callbacks.onWaterClick?.(waterHit.x, waterHit.z);
        }
      }
    };

    const onPointerLeave = (): void => {
      if (this.hoveredKey !== null) {
        this.hoveredKey = null;
        this.callbacks.onPropHover?.(null);
      }
      if (canvas.style.cursor === 'pointer') {
        canvas.style.cursor = '';
      }
    };

    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointerleave', onPointerLeave);

    this.detachDomListeners = () => {
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
    };
  }

  private unmountDomOnly(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.detachDomListeners) {
      this.detachDomListeners();
      this.detachDomListeners = null;
    }
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.hoveredKey !== null) {
      this.hoveredKey = null;
      this.callbacks.onPropHover?.(null);
    }

    this.unmountDomOnly();
    this.cozyCamera.dispose();

    for (const islGroup of this.islandGroups.values()) {
      this.islandsRoot.remove(islGroup.group);
      islGroup.dispose();
    }
    this.islandGroups.clear();
    this.blueprintCache.clear();
    this.sharedTerrainMaterials.cliffMaterial.dispose();
    this.sharedTerrainMaterials.capMaterial.dispose();

    this.bathymetry.texture.dispose();
    this.oceanSurface.dispose();
    this.propsLayer.dispose();
    this.bridgesLayer.dispose();
    this.boatsLayer.dispose();
    this.biomeParticlesLayer.dispose();
    this.moodDirector.dispose();

    this.canvas = null;
    this.worldState = null;
  }
}
