import * as THREE from 'three';
import {
  createPrng,
  getNeighborWorldCenter,
  type ArchipelagoWorldState,
  type BiomeId,
  type MoodId,
} from '@archipelago/schema';
import type { OceanMoodUniformTarget, OceanSurface } from '../ocean/OceanSurface.ts';

interface MoodPresetConfig {
  skyZenith: THREE.Color;
  skyMid: THREE.Color;
  skyHorizon: THREE.Color;
  sunDirection: THREE.Vector3;
  sunLightColor: THREE.Color;
  sunLightIntensity: number;
  hemiSkyColor: THREE.Color;
  hemiGroundColor: THREE.Color;
  hemiIntensity: number;
  rimLightColor: THREE.Color;
  rimLightIntensity: number;
  starIntensity: number;
  auroraStrength: number;
  fireflyIntensity: number;
  rainIntensity: number;
  nocturnalGlow: number;
  ocean: OceanMoodUniformTarget;
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uZenithColor;
  uniform vec3 uMidColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunDirection;
  uniform vec3 uSunColor;
  uniform float uStarIntensity;
  uniform float uAuroraStrength;

  varying vec3 vWorldDir;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float noise2D(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453);
    float b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5453);
    float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
    float d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float elev = clamp(dir.y, -0.15, 1.0);

    // Smooth 3-stop atmospheric sky dome gradient
    float horizonMix = smoothstep(-0.02, 0.24, elev);
    float zenithMix = smoothstep(0.18, 0.78, elev);
    vec3 sky = mix(uHorizonColor, uMidColor, horizonMix);
    sky = mix(sky, uZenithColor, zenithMix);

    // Warm sun / silver moon disc & atmospheric halo
    vec3 sunDir = normalize(uSunDirection);
    float sunCos = max(dot(dir, sunDir), 0.0);
    float sunHalo = pow(sunCos, 12.0) * 0.28 + pow(sunCos, 96.0) * 0.45;
    float sunDisc = smoothstep(0.9975, 0.9992, sunCos);
    sky += uSunColor * (sunHalo + sunDisc * 1.35) * smoothstep(-0.05, 0.08, dir.y);

    // Twinkling procedural starfield in nocturnal moods
    if (uStarIntensity > 0.01 && dir.y > 0.04) {
      vec3 starGrid = floor(dir * 210.0);
      float h = hash31(starGrid);
      if (h > 0.9915) {
        vec3 cellCenter = normalize((starGrid + 0.5) / 210.0);
        float angDist = length(dir - cellCenter) * 210.0;
        float starDot = smoothstep(0.48, 0.06, angDist);
        float twinkle = 0.55 + 0.45 * sin(uTime * (2.2 + fract(h * 73.1) * 3.5) + h * 100.0);
        float horizonFade = smoothstep(0.04, 0.26, dir.y);
        vec3 starTint = mix(vec3(0.85, 0.92, 1.0), vec3(1.0, 0.92, 0.78), fract(h * 31.7));
        sky += starTint * starDot * twinkle * horizonFade * uStarIntensity * 1.75;
      }
    }

    // Animated GLSL Polar Aurora Borealis Curtains (emerald -> cyan -> violet)
    if (uAuroraStrength > 0.01 && dir.y > 0.03) {
      vec2 skyProj = dir.xz / (dir.y + 0.26);
      float curtainWarp = noise2D(skyProj * 0.85 + vec2(uTime * 0.06, -uTime * 0.04));
      float ribbonA = sin(skyProj.x * 2.1 + curtainWarp * 4.2 + uTime * 0.45);
      float ribbonB = sin(skyProj.x * 3.4 - skyProj.y * 1.3 + curtainWarp * 3.5 - uTime * 0.34);

      float bandA = smoothstep(0.35, 0.98, ribbonA);
      float bandB = smoothstep(0.45, 0.99, ribbonB);

      // Vertical curtain streaks
      float verticalStreaks = 0.65 + 0.35 * noise2D(vec2(skyProj.x * 14.0 + uTime * 0.3, dir.y * 9.0));
      float elevWindow = smoothstep(0.05, 0.22, dir.y) * (1.0 - smoothstep(0.58, 0.92, dir.y));

      vec3 emerald = vec3(0.12, 0.95, 0.64);
      vec3 cyanGlow = vec3(0.18, 0.78, 0.96);
      vec3 violetTop = vec3(0.58, 0.24, 0.95);

      vec3 curtainColor = mix(emerald, cyanGlow, bandB);
      curtainColor = mix(curtainColor, violetTop, smoothstep(0.24, 0.62, dir.y));

      float curtainAlpha = (bandA * 0.72 + bandB * 0.52) * verticalStreaks * elevWindow * uAuroraStrength;
      sky += curtainColor * curtainAlpha * 0.92;
    }

    gl_FragColor = vec4(sky, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const FIREFLY_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  attribute float aPhase;
  attribute float aScale;
  varying float vTwinkle;

  void main() {
    vec3 p = position;
    p.x += sin(uTime * 0.85 + aPhase * 6.283) * 0.55;
    p.y += sin(uTime * 1.35 + aPhase * 12.56) * 0.35;
    p.z += cos(uTime * 0.78 + aPhase * 9.42) * 0.55;

    vTwinkle = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 2.9 + aPhase * 19.0));

    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = aScale * uPixelRatio * (115.0 / max(-mvPos.z, 4.0));
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FIREFLY_FRAGMENT_SHADER = /* glsl */ `
  uniform float uOpacity;
  uniform vec3 uColor;
  varying float vTwinkle;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float glow = pow(1.0 - d * 2.0, 2.2);
    gl_FragColor = vec4(uColor * 1.4, glow * vTwinkle * uOpacity);
  }
`;

function buildMoodConfigs(): Record<MoodId, MoodPresetConfig> {
  return {
    golden_hour: {
      skyZenith: new THREE.Color('#2f649e'),
      skyMid: new THREE.Color('#9589a8'),
      skyHorizon: new THREE.Color('#f5b37c'),
      sunDirection: new THREE.Vector3(0.66, 0.38, 0.64).normalize(),
      sunLightColor: new THREE.Color('#ffbe7b'),
      sunLightIntensity: 2.35,
      hemiSkyColor: new THREE.Color('#9ec5f8'),
      hemiGroundColor: new THREE.Color('#8c6b4f'),
      hemiIntensity: 0.92,
      rimLightColor: new THREE.Color('#ff8e61'),
      rimLightIntensity: 0.55,
      starIntensity: 0.0,
      auroraStrength: 0.0,
      fireflyIntensity: 0.0,
      rainIntensity: 0.0,
      nocturnalGlow: 0.25,
      ocean: {
        shallowColor: new THREE.Color('#34d2c0'),
        midColor: new THREE.Color('#1682a4'),
        deepColor: new THREE.Color('#0d446e'),
        foamColor: new THREE.Color('#fff5e6'),
        horizonColor: new THREE.Color('#f5b37c'),
        sunDirection: new THREE.Vector3(0.66, 0.38, 0.64).normalize(),
        sunColor: new THREE.Color('#ffd08a'),
        sunGlintStrength: 1.15,
        bioluminescence: 0.0,
        auroraStrength: 0.0,
      },
    },
    starry_night: {
      skyZenith: new THREE.Color('#070d21'),
      skyMid: new THREE.Color('#101f42'),
      skyHorizon: new THREE.Color('#1e355e'),
      sunDirection: new THREE.Vector3(-0.52, 0.58, 0.62).normalize(),
      sunLightColor: new THREE.Color('#9abcf2'),
      sunLightIntensity: 1.02,
      hemiSkyColor: new THREE.Color('#3b5994'),
      hemiGroundColor: new THREE.Color('#222b42'),
      hemiIntensity: 0.68,
      rimLightColor: new THREE.Color('#70a0f5'),
      rimLightIntensity: 0.44,
      starIntensity: 1.0,
      auroraStrength: 0.0,
      fireflyIntensity: 1.0,
      rainIntensity: 0.0,
      nocturnalGlow: 1.0,
      ocean: {
        shallowColor: new THREE.Color('#178a94'),
        midColor: new THREE.Color('#0d476b'),
        deepColor: new THREE.Color('#061d38'),
        foamColor: new THREE.Color('#d8f4ff'),
        horizonColor: new THREE.Color('#1e355e'),
        sunDirection: new THREE.Vector3(-0.52, 0.58, 0.62).normalize(),
        sunColor: new THREE.Color('#b8d4ff'),
        sunGlintStrength: 0.72,
        bioluminescence: 0.85,
        auroraStrength: 0.0,
      },
    },
    cozy_rain: {
      skyZenith: new THREE.Color('#263847'),
      skyMid: new THREE.Color('#3f5869'),
      skyHorizon: new THREE.Color('#688391'),
      sunDirection: new THREE.Vector3(0.35, 0.72, 0.59).normalize(),
      sunLightColor: new THREE.Color('#bcd2de'),
      sunLightIntensity: 1.05,
      hemiSkyColor: new THREE.Color('#7d99a8'),
      hemiGroundColor: new THREE.Color('#374649'),
      hemiIntensity: 0.88,
      rimLightColor: new THREE.Color('#90b2c4'),
      rimLightIntensity: 0.32,
      starIntensity: 0.0,
      auroraStrength: 0.0,
      fireflyIntensity: 0.0,
      rainIntensity: 1.0,
      nocturnalGlow: 0.88,
      ocean: {
        shallowColor: new THREE.Color('#2c9996'),
        midColor: new THREE.Color('#1c5f73'),
        deepColor: new THREE.Color('#12364a'),
        foamColor: new THREE.Color('#e4eff2'),
        horizonColor: new THREE.Color('#688391'),
        sunDirection: new THREE.Vector3(0.35, 0.72, 0.59).normalize(),
        sunColor: new THREE.Color('#cde0ea'),
        sunGlintStrength: 0.32,
        bioluminescence: 0.08,
        auroraStrength: 0.0,
      },
    },
    aurora: {
      skyZenith: new THREE.Color('#061120'),
      skyMid: new THREE.Color('#0d263b'),
      skyHorizon: new THREE.Color('#183f4e'),
      sunDirection: new THREE.Vector3(-0.44, 0.54, -0.71).normalize(),
      sunLightColor: new THREE.Color('#80e5c8'),
      sunLightIntensity: 1.12,
      hemiSkyColor: new THREE.Color('#2d7a78'),
      hemiGroundColor: new THREE.Color('#1b263b'),
      hemiIntensity: 0.68,
      rimLightColor: new THREE.Color('#a855f7'),
      rimLightIntensity: 0.52,
      starIntensity: 0.78,
      auroraStrength: 1.0,
      fireflyIntensity: 0.45,
      rainIntensity: 0.0,
      nocturnalGlow: 0.92,
      ocean: {
        shallowColor: new THREE.Color('#1eb5a6'),
        midColor: new THREE.Color('#0e5770'),
        deepColor: new THREE.Color('#07233b'),
        foamColor: new THREE.Color('#d9fff5'),
        horizonColor: new THREE.Color('#183f4e'),
        sunDirection: new THREE.Vector3(-0.44, 0.54, -0.71).normalize(),
        sunColor: new THREE.Color('#9af7dc'),
        sunGlintStrength: 0.58,
        bioluminescence: 0.65,
        auroraStrength: 1.0,
      },
    },
  };
}

const RAIN_DROP_COUNT = 520;
const FIREFLY_COUNT = 160;

export class MoodDirector {
  public readonly group: THREE.Group;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly rimLight: THREE.DirectionalLight;

  private readonly configs: Record<MoodId, MoodPresetConfig>;
  private currentMood: MoodId = 'golden_hour';
  private currentBiome: BiomeId = 'pine';
  private currentNocturnalGlow = 0.25;
  private readonly shallowScratch = new THREE.Color();
  private readonly tropicalDayShallow = new THREE.Color('#2af2da');
  private readonly tropicalNightShallow = new THREE.Color('#1ed1c4');

  private readonly skyMesh: THREE.Mesh;
  private readonly skyMaterial: THREE.ShaderMaterial;

  private readonly fireflies: THREE.Points;
  private readonly fireflyMaterial: THREE.ShaderMaterial;
  private readonly fireflyPositions: Float32Array;

  private readonly rainLines: THREE.LineSegments;
  private readonly rainMaterial: THREE.LineBasicMaterial;
  private readonly rainPositions: Float32Array;
  private readonly rainSpeeds: Float32Array;

  private rainRippleCooldown = 0;
  private readonly rng = createPrng(918273);
  private islandCenters: { x: number; z: number }[] = [{ x: 0, z: 0 }];

  public constructor(scene: THREE.Scene) {
    this.configs = buildMoodConfigs();
    this.group = new THREE.Group();
    this.group.name = 'mood-director';

    // 1. Sky Dome
    const skyGeom = new THREE.SphereGeometry(165, 48, 32);
    const initCfg = this.configs.golden_hour;
    this.skyMaterial = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uZenithColor: { value: initCfg.skyZenith.clone() },
        uMidColor: { value: initCfg.skyMid.clone() },
        uHorizonColor: { value: initCfg.skyHorizon.clone() },
        uSunDirection: { value: initCfg.sunDirection.clone() },
        uSunColor: { value: initCfg.sunLightColor.clone() },
        uStarIntensity: { value: 0 },
        uAuroraStrength: { value: 0 },
      },
    });
    this.skyMesh = new THREE.Mesh(skyGeom, this.skyMaterial);
    this.skyMesh.frustumCulled = false;
    this.group.add(this.skyMesh);

    // 2. Lights & Scene Fog
    this.sunLight = new THREE.DirectionalLight(initCfg.sunLightColor, initCfg.sunLightIntensity);
    this.sunLight.position.copy(initCfg.sunDirection).multiplyScalar(48);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 6;
    this.sunLight.shadow.camera.far = 135;
    this.sunLight.shadow.camera.left = -46;
    this.sunLight.shadow.camera.right = 46;
    this.sunLight.shadow.camera.top = 46;
    this.sunLight.shadow.camera.bottom = -46;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;

    this.hemiLight = new THREE.HemisphereLight(
      initCfg.hemiSkyColor,
      initCfg.hemiGroundColor,
      initCfg.hemiIntensity
    );

    this.rimLight = new THREE.DirectionalLight(initCfg.rimLightColor, initCfg.rimLightIntensity);
    this.rimLight.position.set(-28, 16, -26);

    this.group.add(this.sunLight, this.sunLight.target, this.hemiLight, this.rimLight);
    scene.fog = new THREE.FogExp2(initCfg.skyHorizon.getHex(), 0.0042);

    // 3. Starry Night / Aurora Fireflies
    this.fireflyPositions = new Float32Array(FIREFLY_COUNT * 3);
    const fireflyPhases = new Float32Array(FIREFLY_COUNT);
    const fireflyScales = new Float32Array(FIREFLY_COUNT);
    for (let i = 0; i < FIREFLY_COUNT; i++) {
      fireflyPhases[i] = this.rng();
      fireflyScales[i] = 0.7 + this.rng() * 0.9;
    }
    this.reseedFirefliesAroundIslands();

    const fireflyGeom = new THREE.BufferGeometry();
    fireflyGeom.setAttribute('position', new THREE.BufferAttribute(this.fireflyPositions, 3));
    fireflyGeom.setAttribute('aPhase', new THREE.BufferAttribute(fireflyPhases, 1));
    fireflyGeom.setAttribute('aScale', new THREE.BufferAttribute(fireflyScales, 1));

    this.fireflyMaterial = new THREE.ShaderMaterial({
      vertexShader: FIREFLY_VERTEX_SHADER,
      fragmentShader: FIREFLY_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uOpacity: { value: 0 },
        uColor: { value: new THREE.Color('#d8ff72') },
      },
    });
    this.fireflies = new THREE.Points(fireflyGeom, this.fireflyMaterial);
    this.fireflies.frustumCulled = false;
    this.fireflies.visible = false;
    this.group.add(this.fireflies);

    // 4. Cozy Slanted Rain Streaks
    this.rainPositions = new Float32Array(RAIN_DROP_COUNT * 6);
    this.rainSpeeds = new Float32Array(RAIN_DROP_COUNT);
    for (let i = 0; i < RAIN_DROP_COUNT; i++) {
      const rx = (this.rng() - 0.5) * 86;
      const ry = this.rng() * 34;
      const rz = (this.rng() - 0.5) * 86;
      this.rainSpeeds[i] = 20 + this.rng() * 10;
      this.writeRainStreak(i, rx, ry, rz);
    }

    const rainGeom = new THREE.BufferGeometry();
    rainGeom.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainMaterial = new THREE.LineBasicMaterial({
      color: 0xcbe4f2,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeom, this.rainMaterial);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.group.add(this.rainLines);

    scene.add(this.group);
  }

  private writeRainStreak(idx: number, x: number, y: number, z: number): void {
    const base = idx * 6;
    // Slanted cozy breeze streak
    this.rainPositions[base] = x;
    this.rainPositions[base + 1] = y;
    this.rainPositions[base + 2] = z;
    this.rainPositions[base + 3] = x + 0.24;
    this.rainPositions[base + 4] = y + 1.15;
    this.rainPositions[base + 5] = z + 0.16;
  }

  private reseedFirefliesAroundIslands(): void {
    const count = this.islandCenters.length;
    for (let i = 0; i < FIREFLY_COUNT; i++) {
      const center = this.islandCenters[i % count];
      const angle = this.rng() * Math.PI * 2;
      const radius = 1.2 + Math.sqrt(this.rng()) * 8.6;
      this.fireflyPositions[i * 3] = center.x + Math.cos(angle) * radius;
      this.fireflyPositions[i * 3 + 1] = 1.1 + this.rng() * 4.2;
      this.fireflyPositions[i * 3 + 2] = center.z + Math.sin(angle) * radius;
    }
  }

  public syncIslands(world: ArchipelagoWorldState): void {
    this.currentBiome = world.homeIsland.seed.biome;
    const nextCenters = [{ x: 0, z: 0 }];
    for (const n of world.neighbors) {
      nextCenters.push(getNeighborWorldCenter(n.dockIndex));
    }
    if (nextCenters.length !== this.islandCenters.length) {
      this.islandCenters = nextCenters;
      this.reseedFirefliesAroundIslands();
      const attr = this.fireflies.geometry.getAttribute('position') as THREE.BufferAttribute;
      attr.needsUpdate = true;
    }
  }

  public setMood(mood: MoodId): void {
    this.currentMood = mood;
  }

  public getMood(): MoodId {
    return this.currentMood;
  }

  public getNocturnalGlow(): number {
    return this.currentNocturnalGlow;
  }

  public setPixelRatio(dpr: number): void {
    this.fireflyMaterial.uniforms.uPixelRatio.value = dpr;
  }

  public update(
    dt: number,
    elapsedSeconds: number,
    scene: THREE.Scene,
    ocean: OceanSurface,
    cameraTarget: THREE.Vector3
  ): void {
    const cfg = this.configs[this.currentMood];
    const alpha = Math.min(1, dt * 3.2);

    // Sky uniforms
    const su = this.skyMaterial.uniforms;
    su.uTime.value = elapsedSeconds;
    (su.uZenithColor.value as THREE.Color).lerp(cfg.skyZenith, alpha);
    (su.uMidColor.value as THREE.Color).lerp(cfg.skyMid, alpha);
    (su.uHorizonColor.value as THREE.Color).lerp(cfg.skyHorizon, alpha);
    (su.uSunDirection.value as THREE.Vector3).lerp(cfg.sunDirection, alpha).normalize();
    (su.uSunColor.value as THREE.Color).lerp(cfg.sunLightColor, alpha);
    su.uStarIntensity.value += (cfg.starIntensity - su.uStarIntensity.value) * alpha;
    su.uAuroraStrength.value += (cfg.auroraStrength - su.uAuroraStrength.value) * alpha;

    // Directional & hemisphere lighting
    this.sunLight.color.lerp(cfg.sunLightColor, alpha);
    this.sunLight.intensity += (cfg.sunLightIntensity - this.sunLight.intensity) * alpha;
    this.sunLight.target.position.set(cameraTarget.x * 0.4, 0, cameraTarget.z * 0.4);
    this.sunLight.position
      .copy(su.uSunDirection.value as THREE.Vector3)
      .multiplyScalar(48)
      .add(this.sunLight.target.position);

    this.hemiLight.color.lerp(cfg.hemiSkyColor, alpha);
    this.hemiLight.groundColor.lerp(cfg.hemiGroundColor, alpha);
    this.hemiLight.intensity += (cfg.hemiIntensity - this.hemiLight.intensity) * alpha;

    this.rimLight.color.lerp(cfg.rimLightColor, alpha);
    this.rimLight.intensity += (cfg.rimLightIntensity - this.rimLight.intensity) * alpha;

    this.currentNocturnalGlow += (cfg.nocturnalGlow - this.currentNocturnalGlow) * alpha;

    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.lerp(cfg.skyHorizon, alpha);
      const targetDensity = this.currentMood === 'cozy_rain' ? 0.0068 : 0.0038;
      scene.fog.density += (targetDensity - scene.fog.density) * alpha;
    }

    // Sync Ocean palette & glints (with luminous turquoise reef tint on tropical atolls)
    this.shallowScratch.copy(cfg.ocean.shallowColor);
    if (this.currentBiome === 'tropical') {
      const reefTint =
        this.currentMood === 'starry_night' || this.currentMood === 'aurora'
          ? this.tropicalNightShallow
          : this.tropicalDayShallow;
      this.shallowScratch.lerp(reefTint, 0.38);
    }
    ocean.applyMoodUniforms(
      {
        ...cfg.ocean,
        shallowColor: this.shallowScratch,
      },
      alpha
    );

    // Update Fireflies
    const ffOpacity =
      this.fireflyMaterial.uniforms.uOpacity.value +
      (cfg.fireflyIntensity - this.fireflyMaterial.uniforms.uOpacity.value) * alpha;
    this.fireflyMaterial.uniforms.uOpacity.value = ffOpacity;
    this.fireflies.visible = ffOpacity > 0.02;
    if (this.fireflies.visible) {
      this.fireflyMaterial.uniforms.uTime.value = elapsedSeconds;
      const targetFfColor =
        this.currentMood === 'aurora' ? new THREE.Color('#74f9d5') : new THREE.Color('#d8ff72');
      (this.fireflyMaterial.uniforms.uColor.value as THREE.Color).lerp(targetFfColor, alpha);
    }

    // Update Slanted Rain & Ocean Raindrop Ripples
    const targetRainOpacity = cfg.rainIntensity * 0.36;
    this.rainMaterial.opacity += (targetRainOpacity - this.rainMaterial.opacity) * alpha;
    this.rainLines.visible = this.rainMaterial.opacity > 0.015;

    if (this.rainLines.visible) {
      this.rainLines.position.set(cameraTarget.x, 0, cameraTarget.z);
      for (let i = 0; i < RAIN_DROP_COUNT; i++) {
        const base = i * 6;
        const speed = this.rainSpeeds[i];
        let x = this.rainPositions[base] - speed * 0.21 * dt;
        let y = this.rainPositions[base + 1] - speed * dt;
        let z = this.rainPositions[base + 2] - speed * 0.14 * dt;

        if (y < -0.5) {
          y = 30 + this.rng() * 6;
          x = (this.rng() - 0.5) * 86;
          z = (this.rng() - 0.5) * 86;
        }
        this.writeRainStreak(i, x, y, z);
      }
      const posAttr = this.rainLines.geometry.getAttribute('position') as THREE.BufferAttribute;
      posAttr.needsUpdate = true;

      // Spawn periodic gentle raindrop surface ripples across the water
      this.rainRippleCooldown -= dt;
      if (this.rainRippleCooldown <= 0) {
        this.rainRippleCooldown = 0.28 + this.rng() * 0.26;
        const rx = cameraTarget.x + (this.rng() - 0.5) * 38;
        const rz = cameraTarget.z + (this.rng() - 0.5) * 38;
        ocean.spawnRipple(rx, rz, 0.42);
      }
    }
  }

  public dispose(): void {
    this.skyMesh.geometry.dispose();
    this.skyMaterial.dispose();
    this.fireflies.geometry.dispose();
    this.fireflyMaterial.dispose();
    this.rainLines.geometry.dispose();
    this.rainMaterial.dispose();
  }
}
