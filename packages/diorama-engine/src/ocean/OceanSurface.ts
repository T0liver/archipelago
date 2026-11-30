import * as THREE from 'three';
import { BATHYMETRY_HALF_EXTENT } from '../terrain/bathymetryField.ts';

export const MAX_OCEAN_RIPPLES = 6;

export interface OceanMoodUniformTarget {
  shallowColor: THREE.Color;
  midColor: THREE.Color;
  deepColor: THREE.Color;
  foamColor: THREE.Color;
  horizonColor: THREE.Color;
  sunDirection: THREE.Vector3;
  sunColor: THREE.Color;
  sunGlintStrength: number;
  bioluminescence: number;
  auroraStrength: number;
}

const OCEAN_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform sampler2D uBathymetry;
  uniform float uHalfExtent;
  uniform vec4 uRipples[${MAX_OCEAN_RIPPLES}];

  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying vec2 vBathyUv;

  vec3 gerstnerWave(vec2 pos, vec2 dir, float steepness, float wavelength, float speed, inout vec3 tangent, inout vec3 binormal) {
    float k = 6.2831853 / wavelength;
    float c = sqrt(9.8 / k) * speed;
    vec2 d = normalize(dir);
    float f = k * (dot(d, pos) - c * uTime);
    float a = steepness / k;

    tangent += vec3(
      -d.x * d.x * (steepness * sin(f)),
      d.x * (steepness * cos(f)),
      -d.x * d.y * (steepness * sin(f))
    );
    binormal += vec3(
      -d.x * d.y * (steepness * sin(f)),
      d.y * (steepness * cos(f)),
      -d.y * d.y * (steepness * sin(f))
    );

    return vec3(
      d.x * (a * cos(f)),
      a * sin(f),
      d.y * (a * cos(f))
    );
  }

  void main() {
    vec4 worldBase = modelMatrix * vec4(position, 1.0);
    vec2 xz = worldBase.xz;

    vec2 bathyUv = clamp((xz + uHalfExtent) / (2.0 * uHalfExtent), 0.0, 1.0);
    vBathyUv = bathyUv;

    vec4 bathySample = texture2D(uBathymetry, bathyUv);
    float sdBroad = bathySample.g * 28.0 - 4.0;
    float pierCalm = bathySample.b;

    // Calm wave amplitude gently inside shallow coves and next to shoreline piers
    float shoreDamp = smoothstep(-0.2, 3.8, sdBroad);
    float waveAmp = shoreDamp * (1.0 - 0.75 * pierCalm);

    vec3 tangent = vec3(1.0, 0.0, 0.0);
    vec3 binormal = vec3(0.0, 0.0, 1.0);
    vec3 disp = vec3(0.0);

    disp += gerstnerWave(xz, vec2(0.86, 0.51), 0.075 * waveAmp, 11.5, 0.72, tangent, binormal);
    disp += gerstnerWave(xz, vec2(-0.42, 0.91), 0.055 * waveAmp, 7.3, 0.84, tangent, binormal);
    disp += gerstnerWave(xz, vec2(0.31, -0.95), 0.038 * waveAmp, 4.6, 0.95, tangent, binormal);
    disp += gerstnerWave(xz, vec2(-0.92, -0.38), 0.024 * waveAmp, 2.9, 1.08, tangent, binormal);

    // Subtle vertex lift from interactive click/rain ripples
    float rippleLift = 0.0;
    for (int i = 0; i < ${MAX_OCEAN_RIPPLES}; i++) {
      vec4 r = uRipples[i];
      float age = uTime - r.z;
      if (r.w > 0.001 && age >= 0.0 && age < 3.4) {
        float dist = length(xz - r.xy);
        float radius = age * 4.1;
        float env = exp(-age * 1.15) * exp(-abs(dist - radius) * 1.35) * r.w;
        rippleLift += sin((dist - radius) * 7.5) * 0.075 * env;
      }
    }
    disp.y += rippleLift;

    vec3 displacedWorld = worldBase.xyz + disp;
    vWorldPos = displacedWorld;
    vNormal = normalize(cross(binormal, tangent));

    gl_Position = projectionMatrix * viewMatrix * vec4(displacedWorld, 1.0);
  }
`;

const OCEAN_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform sampler2D uBathymetry;
  uniform float uHalfExtent;

  uniform vec3 uShallowColor;
  uniform vec3 uMidColor;
  uniform vec3 uDeepColor;
  uniform vec3 uFoamColor;
  uniform vec3 uHorizonColor;

  uniform vec3 uSunDirection;
  uniform vec3 uSunColor;
  uniform float uSunGlintStrength;
  uniform float uBioluminescence;
  uniform float uAuroraStrength;

  uniform vec4 uRipples[${MAX_OCEAN_RIPPLES}];

  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying vec2 vBathyUv;

  vec2 hash22(vec2 p) {
    p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
    return fract(sin(p) * 43758.5453);
  }

  // Smooth cellular Voronoi distance for crisp shallow-water caustics
  float voronoiCaustic(vec2 x, float timeShift) {
    vec2 n = floor(x);
    vec2 f = fract(x);
    float md = 8.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(float(i), float(j));
        vec2 o = hash22(n + g);
        o = 0.5 + 0.45 * sin(timeShift + 6.2831 * o);
        vec2 r = g + o - f;
        float d = dot(r, r);
        md = min(md, d);
      }
    }
    return pow(clamp(md, 0.0, 1.0), 1.65);
  }

  float valueNoise(vec2 p) {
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
    vec4 bathy = texture2D(uBathymetry, vBathyUv);
    float sdFine = bathy.r * 6.0 - 2.0;
    float sdBroad = bathy.g * 28.0 - 4.0;

    // Fade bathymetry cleanly outside the [-75..75] texture domain so distant open sea is deep cerulean
    float domainEdge = max(abs(vWorldPos.x), abs(vWorldPos.z));
    float outsideDomain = smoothstep(uHalfExtent - 6.0, uHalfExtent, domainEdge);
    sdFine = mix(sdFine, 4.0, outsideDomain);
    sdBroad = mix(sdBroad, 24.0, outsideDomain);

    // 1. Lagoon-to-abyss water depth gradient
    float shallowFactor = 1.0 - smoothstep(0.0, 3.1, sdBroad);
    float midFactor = 1.0 - smoothstep(2.2, 11.5, sdBroad);

    vec3 waterCol = mix(uDeepColor, uMidColor, midFactor);
    waterCol = mix(waterCol, uShallowColor, shallowFactor);

    // 2. Procedural dual-layer Voronoi caustics in shallow turquoise coves
    if (sdBroad > -0.35 && sdBroad < 6.8) {
      float causticFade = (1.0 - smoothstep(0.6, 6.4, sdBroad)) * smoothstep(-0.35, 0.15, sdBroad);
      vec2 cUv1 = vWorldPos.xz * 0.68 + vec2(uTime * 0.09, -uTime * 0.07);
      vec2 cUv2 = vWorldPos.xz * 0.92 + vec2(-uTime * 0.06, uTime * 0.11);
      float c1 = voronoiCaustic(cUv1, uTime * 1.15);
      float c2 = voronoiCaustic(cUv2, -uTime * 0.95);
      float caustic = smoothstep(0.18, 0.76, (c1 + c2) * 0.56);
      waterCol += uShallowColor * caustic * causticFade * 0.48;
    }

    // 3. Normal micro-ripples & interactive click/raindrop ring perturbations
    vec3 N = normalize(vNormal);
    float micro1 = valueNoise(vWorldPos.xz * 1.6 + vec2(uTime * 0.35, uTime * 0.22));
    float micro2 = valueNoise(vWorldPos.xz * 3.1 - vec2(uTime * 0.28, -uTime * 0.41));
    N = normalize(N + vec3((micro1 - 0.5) * 0.09, 0.0, (micro2 - 0.5) * 0.09));

    float rippleFoam = 0.0;
    vec2 rippleNormalShift = vec2(0.0);

    for (int i = 0; i < ${MAX_OCEAN_RIPPLES}; i++) {
      vec4 r = uRipples[i];
      float age = uTime - r.z;
      if (r.w > 0.001 && age >= 0.0 && age < 3.4) {
        vec2 delta = vWorldPos.xz - r.xy;
        float dist = length(delta);
        float radius = age * 4.1;
        float bandEnv = exp(-age * 1.05) * exp(-abs(dist - radius) * 1.15) * r.w;
        float wave = cos((dist - radius) * 8.5);
        vec2 dir = dist > 0.001 ? delta / dist : vec2(1.0, 0.0);
        rippleNormalShift += dir * sin((dist - radius) * 8.5) * bandEnv * 0.32;
        rippleFoam += smoothstep(0.42, 0.95, wave) * bandEnv * 0.85;
      }
    }
    N = normalize(N + vec3(rippleNormalShift.x, 0.0, rippleNormalShift.y));

    // 4. Concentric animated shoreline foam bands (dist 0..2.6)
    float foamMask = 0.0;
    if (sdFine > -0.22 && sdFine < 2.65) {
      float organicWarp = (valueNoise(vWorldPos.xz * 1.35 + vec2(uTime * 0.18, -uTime * 0.14)) - 0.5) * 0.32;
      float dShore = sdFine + organicWarp;

      // Primary frothy shoreline lip right against beaches & cliffs
      float edgeLip = (1.0 - smoothstep(-0.04, 0.34, dShore)) * smoothstep(-0.22, -0.02, sdFine);

      // Animated concentric surf rings washing toward shore
      float ringWave = sin(dShore * 8.2 - uTime * 2.55);
      float ringEnvelope = (1.0 - smoothstep(0.15, 2.58, sdFine)) * smoothstep(-0.05, 0.22, sdFine);
      float surfRings = smoothstep(0.38, 0.84, ringWave) * ringEnvelope * 0.82;

      foamMask = clamp(max(edgeLip, surfRings), 0.0, 1.0);
    }

    float totalFoam = clamp(foamMask + rippleFoam, 0.0, 1.0);

    // 5. View-dependent Fresnel, Sun/Moon glints, and Polar Aurora water reflections
    vec3 V = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);
    waterCol = mix(waterCol, uHorizonColor, fresnel * 0.42);

    vec3 L = normalize(uSunDirection);
    vec3 H = normalize(L + V);
    float specTight = pow(max(dot(N, H), 0.0), 140.0);
    float specBroad = pow(max(dot(N, H), 0.0), 26.0);
    vec3 glint = uSunColor * (specTight * 1.65 + specBroad * 0.22) * uSunGlintStrength * (1.0 - totalFoam * 0.75);
    waterCol += glint;

    if (uAuroraStrength > 0.01) {
      float auroraWave = sin(vWorldPos.x * 0.09 + uTime * 0.65 + sin(vWorldPos.z * 0.07 - uTime * 0.4) * 1.8);
      vec3 auroraEmerald = vec3(0.08, 0.88, 0.62);
      vec3 auroraViolet = vec3(0.48, 0.22, 0.88);
      vec3 auroraTint = mix(auroraEmerald, auroraViolet, auroraWave * 0.5 + 0.5);
      waterCol += auroraTint * uAuroraStrength * (0.12 + fresnel * 0.28) * (0.65 + 0.35 * auroraWave);
    }

    // Apply crisp white/bioluminescent shoreline & ripple foam
    vec3 bioTint = vec3(0.28, 0.92, 0.98);
    vec3 activeFoamColor = mix(uFoamColor, bioTint, uBioluminescence * 0.38);
    waterCol = mix(waterCol, activeFoamColor, totalFoam);
    waterCol += bioTint * totalFoam * uBioluminescence * 0.26;

    // 6. Smooth radial horizon mist blend so ocean merges seamlessly into sky dome
    float radialDist = length(vWorldPos.xz);
    float horizonBlend = smoothstep(58.0, 118.0, radialDist);
    vec3 finalColor = mix(waterCol, uHorizonColor, horizonBlend);

    gl_FragColor = vec4(finalColor, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class OceanSurface {
  public readonly mesh: THREE.Mesh;
  public readonly material: THREE.ShaderMaterial;

  private readonly rippleVectors: THREE.Vector4[];
  private nextRippleSlot = 0;
  private currentElapsed = 0;

  public constructor(initialBathymetryTexture: THREE.DataTexture) {
    this.rippleVectors = Array.from(
      { length: MAX_OCEAN_RIPPLES },
      () => new THREE.Vector4(0, 0, -100, 0)
    );

    const geometry = new THREE.PlaneGeometry(250, 250, 224, 224);
    geometry.rotateX(-Math.PI / 2);

    this.material = new THREE.ShaderMaterial({
      vertexShader: OCEAN_VERTEX_SHADER,
      fragmentShader: OCEAN_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uBathymetry: { value: initialBathymetryTexture },
        uHalfExtent: { value: BATHYMETRY_HALF_EXTENT },
        uShallowColor: { value: new THREE.Color('#30d5c8') },
        uMidColor: { value: new THREE.Color('#1385a8') },
        uDeepColor: { value: new THREE.Color('#0c4370') },
        uFoamColor: { value: new THREE.Color('#fffaf0') },
        uHorizonColor: { value: new THREE.Color('#f2b885') },
        uSunDirection: { value: new THREE.Vector3(0.55, 0.42, 0.65).normalize() },
        uSunColor: { value: new THREE.Color('#ffd394') },
        uSunGlintStrength: { value: 1.0 },
        uBioluminescence: { value: 0.0 },
        uAuroraStrength: { value: 0.0 },
        uRipples: { value: this.rippleVectors },
      },
    });

    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.name = 'archipelago-ocean';
    this.mesh.receiveShadow = false;
    this.mesh.frustumCulled = false;
  }

  public setBathymetryTexture(texture: THREE.DataTexture): void {
    this.material.uniforms.uBathymetry.value = texture;
  }

  public spawnRipple(worldX: number, worldZ: number, strength = 1.0): void {
    const slot = this.rippleVectors[this.nextRippleSlot];
    slot.set(worldX, worldZ, this.currentElapsed, strength);
    this.nextRippleSlot = (this.nextRippleSlot + 1) % MAX_OCEAN_RIPPLES;
  }

  public applyMoodUniforms(target: OceanMoodUniformTarget, lerpAlpha: number): void {
    const u = this.material.uniforms;
    (u.uShallowColor.value as THREE.Color).lerp(target.shallowColor, lerpAlpha);
    (u.uMidColor.value as THREE.Color).lerp(target.midColor, lerpAlpha);
    (u.uDeepColor.value as THREE.Color).lerp(target.deepColor, lerpAlpha);
    (u.uFoamColor.value as THREE.Color).lerp(target.foamColor, lerpAlpha);
    (u.uHorizonColor.value as THREE.Color).lerp(target.horizonColor, lerpAlpha);
    (u.uSunDirection.value as THREE.Vector3).lerp(target.sunDirection, lerpAlpha).normalize();
    (u.uSunColor.value as THREE.Color).lerp(target.sunColor, lerpAlpha);
    u.uSunGlintStrength.value += (target.sunGlintStrength - u.uSunGlintStrength.value) * lerpAlpha;
    u.uBioluminescence.value += (target.bioluminescence - u.uBioluminescence.value) * lerpAlpha;
    u.uAuroraStrength.value += (target.auroraStrength - u.uAuroraStrength.value) * lerpAlpha;
  }

  public update(elapsedSeconds: number): void {
    this.currentElapsed = elapsedSeconds;
    this.material.uniforms.uTime.value = elapsedSeconds;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
