import * as THREE from 'three';
import {
  createPrng,
  getNeighborWorldCenter,
  type ArchipelagoWorldState,
  type BiomeId,
  type IslandBlueprint,
  type IslandState,
  type MoodId,
} from '@archipelago/schema';

export const MAX_BIOME_PARTICLES = 560;

const HOME_PARTICLE_BUDGET = 164;
const NEIGHBOR_PARTICLE_BUDGET = 66;

export type BiomeParticleCounts = Record<BiomeId, number>;

function biomeToCode(biome: BiomeId): number {
  switch (biome) {
    case 'pine':
      return 0;
    case 'sakura':
      return 1;
    case 'tropical':
      return 2;
    case 'fjord':
      return 3;
  }
}

function moodToNightFactor(mood: MoodId): number {
  switch (mood) {
    case 'golden_hour':
      return 0.0;
    case 'cozy_rain':
      return 0.35;
    case 'aurora':
      return 0.88;
    case 'starry_night':
      return 1.0;
  }
}

function moodToAuroraFactor(mood: MoodId): number {
  return mood === 'aurora' ? 1.0 : 0.0;
}

const BIOME_PARTICLE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;

  attribute vec4 aSeed;     // x: phase [0..1], y: radial spread, z: speed, w: size scale
  attribute float aBiome;   // 0 = pine, 1 = sakura, 2 = tropical, 3 = fjord

  varying float vBiome;
  varying float vPhase;
  varying float vSpin;
  varying float vLifeAlpha;
  varying float vAltitude;

  void main() {
    float phase = aSeed.x;
    float spread = aSeed.y;
    float speed = aSeed.z;
    float scale = aSeed.w;

    vec3 p = position;
    float lifeAlpha = 1.0;
    float spin = uTime * 1.4 + phase * 6.2831853;

    if (aBiome < 0.5) {
      // 0: PINE — floating sunlit golden pollen motes (day) & forest fireflies (night)
      float t = uTime * (0.55 + speed * 0.45) + phase * 18.849;
      p.x += sin(t * 0.92 + phase * 6.283) * (0.45 + spread * 0.45);
      p.y += sin(t * 1.35 + phase * 12.56) * 0.38 + 0.25;
      p.z += cos(t * 0.84 + phase * 9.42) * (0.45 + spread * 0.45);
      lifeAlpha = 0.45 + 0.55 * (0.5 + 0.5 * sin(uTime * 2.6 + phase * 25.13));
    } else if (aBiome < 1.5) {
      // 1: SAKURA — pink blossom petals spiraling gently from terrace canopies toward the sea
      float cycle = fract(uTime * (0.075 + speed * 0.055) + phase);
      float spiralAngle = cycle * 9.4247 + phase * 6.2831853;
      float driftRadius = (0.35 + cycle * 1.65) * (0.65 + spread * 0.55);

      // Gentle prevailing coastal breeze toward the shoreline/water
      p.x += cos(spiralAngle) * driftRadius + cycle * 1.35 * cos(phase * 6.2831853);
      p.z += sin(spiralAngle) * driftRadius + cycle * 1.35 * sin(phase * 6.2831853);
      p.y = mix(p.y + 1.65, 0.12, cycle) + sin(spiralAngle * 2.0) * 0.08;

      spin = uTime * (1.8 + speed) + phase * 12.566;
      // Smooth fade-in at canopy & soft dissolve as petal kisses the water
      lifeAlpha = smoothstep(0.0, 0.14, cycle) * (1.0 - smoothstep(0.82, 1.0, cycle));
    } else if (aBiome < 2.5) {
      // 2: TROPICAL — shimmering turquoise sea-spray & sunlit lagoon sparkles along beaches & piers
      float cycle = fract(uTime * (0.32 + speed * 0.28) + phase);
      float hop = sin(cycle * 3.1415926);
      float swirl = uTime * 1.25 + phase * 15.707;
      p.x += cos(swirl) * (0.28 + spread * 0.35);
      p.z += sin(swirl * 1.15) * (0.28 + spread * 0.35);
      p.y = max(0.1, p.y) + hop * (0.48 + spread * 0.32);

      spin = uTime * 2.4 + phase * 6.2831853;
      float glint = 0.5 + 0.5 * sin(uTime * 5.2 + phase * 31.415);
      lifeAlpha = hop * (0.45 + 0.55 * glint);
    } else {
      // 3: FJORD — crisp alpine snow & silver mist motes drifting across dark basalt cliffs
      float cycle = fract(uTime * (0.085 + speed * 0.06) + phase);
      float sway = uTime * 0.85 + phase * 12.566;
      p.x += sin(sway) * (0.55 + spread * 0.4) + (cycle - 0.5) * 2.1;
      p.z += cos(sway * 0.82) * (0.55 + spread * 0.4) + (cycle - 0.5) * 1.1;
      p.y = mix(p.y + 2.35, 0.22, cycle);

      spin = uTime * 0.9 + phase * 6.2831853;
      lifeAlpha = smoothstep(0.0, 0.16, cycle) * (1.0 - smoothstep(0.8, 1.0, cycle));
    }

    vBiome = aBiome;
    vPhase = phase;
    vSpin = spin;
    vLifeAlpha = lifeAlpha;
    vAltitude = p.y;

    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    float baseSize = aBiome > 0.5 && aBiome < 1.5 ? 132.0 : 112.0;
    gl_PointSize = clamp(scale * uPixelRatio * (baseSize / max(-mvPos.z, 4.0)), 1.5, 42.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const BIOME_PARTICLE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uNightFactor;
  uniform float uAuroraFactor;
  uniform float uRainFactor;

  varying float vBiome;
  varying float vPhase;
  varying float vSpin;
  varying float vLifeAlpha;
  varying float vAltitude;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float c = cos(vSpin);
    float s = sin(vSpin);
    vec2 ruv = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c);

    vec3 col = vec3(1.0);
    float alpha = 0.0;

    if (vBiome < 0.5) {
      // PINE: warm golden sunlit pollen in daylight -> glowing lime/emerald forest fireflies at night
      float d = length(uv);
      if (d > 0.5) discard;
      float softOrb = pow(1.0 - d * 2.0, 2.0);

      vec3 dayPollen = mix(vec3(1.0, 0.86, 0.46), vec3(1.0, 0.95, 0.72), fract(vPhase * 7.3));
      vec3 nightFirefly = mix(
        vec3(0.84, 1.0, 0.38),
        vec3(0.42, 0.98, 0.82),
        uAuroraFactor * 0.75
      ) * 1.45;

      col = mix(dayPollen, nightFirefly, uNightFactor);
      float moodVis = mix(0.72, 0.95, uNightFactor) * (1.0 - uRainFactor * 0.35);
      alpha = softOrb * vLifeAlpha * moodVis;
    } else if (vBiome < 1.5) {
      // SAKURA: delicate tilted oval cherry-blossom petal with subtle tip notch
      vec2 petalUv = vec2(ruv.x * 1.55, ruv.y * 0.95);
      petalUv.x += abs(ruv.y) * 0.18;
      float d = length(petalUv);
      if (d > 0.48) discard;

      float petalMask = smoothstep(0.48, 0.2, d);
      vec3 blushA = vec3(1.0, 0.68, 0.80);
      vec3 blushB = vec3(1.0, 0.85, 0.91);
      vec3 basePetal = mix(blushA, blushB, fract(vPhase * 13.7));
      // Catch warm lantern/moonlight softly at night while staying crisp rose-pink in daylight
      vec3 nightPetal = basePetal * mix(vec3(1.0), vec3(1.08, 0.96, 1.04), uNightFactor);
      col = nightPetal;
      alpha = petalMask * vLifeAlpha * 0.9;
    } else if (vBiome < 2.5) {
      // TROPICAL: 4-ray diamond sea-spray & turquoise lagoon sun-sparkles
      float d = length(uv);
      if (d > 0.5) discard;
      float core = pow(max(0.0, 1.0 - d * 2.1), 2.4);
      float rays = max(
        exp(-abs(ruv.x) * 18.0) * exp(-abs(ruv.y) * 4.5),
        exp(-abs(ruv.y) * 18.0) * exp(-abs(ruv.x) * 4.5)
      );
      float sparkle = clamp(core + rays * 0.65, 0.0, 1.0);

      vec3 aquaSpray = vec3(0.32, 0.98, 0.90);
      vec3 sunGlint = vec3(1.0, 0.97, 0.80);
      col = mix(aquaSpray, sunGlint, fract(vPhase * 19.1) * (1.0 - uNightFactor * 0.5)) * 1.25;
      alpha = sparkle * vLifeAlpha * 0.88;
    } else {
      // FJORD: crisp alpine snow & mist motes catching warm cabin hearth glow near terraces
      float d = length(uv);
      if (d > 0.5) discard;
      float flake = smoothstep(0.5, 0.12, d);

      vec3 crispSnow = vec3(0.92, 0.96, 1.0);
      vec3 hearthTint = vec3(1.0, 0.82, 0.58);
      float lowTerraceWarmth = (1.0 - smoothstep(0.6, 2.8, vAltitude)) * uNightFactor * 0.45;
      col = mix(crispSnow, hearthTint, lowTerraceWarmth) * 1.12;
      alpha = flake * vLifeAlpha * 0.84;
    }

    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

export class BiomeParticlesLayer {
  public readonly group: THREE.Group;
  private readonly points: THREE.Points;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;

  private readonly positions: Float32Array;
  private readonly seeds: Float32Array;
  private readonly biomes: Float32Array;

  private currentMood: MoodId = 'golden_hour';
  private worldSignature = '';
  private activeCount = 0;
  private biomeCounts: BiomeParticleCounts = {
    pine: 0,
    sakura: 0,
    tropical: 0,
    fjord: 0,
  };

  public constructor() {
    this.group = new THREE.Group();
    this.group.name = 'archipelago-biome-particles';

    this.positions = new Float32Array(MAX_BIOME_PARTICLES * 3);
    this.seeds = new Float32Array(MAX_BIOME_PARTICLES * 4);
    this.biomes = new Float32Array(MAX_BIOME_PARTICLES);

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('aSeed', new THREE.BufferAttribute(this.seeds, 4));
    this.geometry.setAttribute('aBiome', new THREE.BufferAttribute(this.biomes, 1));
    this.geometry.setDrawRange(0, 0);

    this.material = new THREE.ShaderMaterial({
      vertexShader: BIOME_PARTICLE_VERTEX_SHADER,
      fragmentShader: BIOME_PARTICLE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uNightFactor: { value: 0 },
        uAuroraFactor: { value: 0 },
        uRainFactor: { value: 0 },
      },
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.group.add(this.points);
  }

  public syncWorld(
    world: ArchipelagoWorldState,
    blueprintLookup: (island: IslandState) => IslandBlueprint
  ): void {
    this.currentMood = world.mood;

    const sig = this.computeSignature(world);
    if (sig === this.worldSignature) {
      return;
    }
    this.worldSignature = sig;

    const counts: BiomeParticleCounts = {
      pine: 0,
      sakura: 0,
      tropical: 0,
      fjord: 0,
    };

    let cursor = 0;
    cursor = this.populateIslandParticles(
      world.homeIsland,
      0,
      0,
      blueprintLookup(world.homeIsland),
      HOME_PARTICLE_BUDGET,
      cursor,
      counts
    );

    for (const neighbor of world.neighbors) {
      if (cursor >= MAX_BIOME_PARTICLES) break;
      const center = getNeighborWorldCenter(neighbor.dockIndex);
      const budget = Math.min(NEIGHBOR_PARTICLE_BUDGET, MAX_BIOME_PARTICLES - cursor);
      cursor = this.populateIslandParticles(
        neighbor.island,
        center.x,
        center.z,
        blueprintLookup(neighbor.island),
        budget,
        cursor,
        counts
      );
    }

    this.activeCount = cursor;
    this.biomeCounts = counts;
    this.geometry.setDrawRange(0, cursor);

    (this.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute('aSeed') as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute('aBiome') as THREE.BufferAttribute).needsUpdate = true;
  }

  private computeSignature(world: ArchipelagoWorldState): string {
    const home = world.homeIsland;
    const homePiers = home.props.filter((p) => p.kind === 'pier').length;
    const homeTrees = home.props.filter((p) => p.kind === 'tree').length;
    const neighborSig = world.neighbors
      .map((n) => `${n.dockIndex}:${n.island.seed.seed}:${n.island.seed.biome}:${n.island.props.length}`)
      .join('|');
    return `${home.seed.seed}:${home.seed.biome}:${homePiers}:${homeTrees}::${neighborSig}`;
  }

  private populateIslandParticles(
    island: IslandState,
    originX: number,
    originZ: number,
    blueprint: IslandBlueprint,
    budget: number,
    startCursor: number,
    counts: BiomeParticleCounts
  ): number {
    const biome = island.seed.biome;
    const biomeCode = biomeToCode(biome);
    const rng = createPrng((island.seed.seed ^ 0x6c8e9cf5) >>> 0);

    // Build biome-appropriate spawn anchors so particles hug trees, terraces, beaches & piers
    const anchors: { x: number; y: number; z: number }[] = [];

    if (biome === 'tropical') {
      // Prioritize piers and coral beaches/coastlines for turquoise sea-spray & lagoon sparkles
      for (const prop of island.props) {
        if (prop.kind === 'pier') {
          const slot = blueprint.slots[prop.slotIndex];
          if (slot) {
            anchors.push({
              x: originX + slot.localX + Math.cos(slot.outwardAngleRad) * 1.85,
              y: 0.22,
              z: originZ + slot.localZ + Math.sin(slot.outwardAngleRad) * 1.85,
            });
          }
        }
      }
      for (const cell of blueprint.cells) {
        if (cell.isCoastline || cell.tier === 0) {
          const outRad = Math.atan2(cell.localZ, cell.localX);
          anchors.push({
            x: originX + cell.localX + Math.cos(outRad) * 0.72,
            y: 0.18,
            z: originZ + cell.localZ + Math.sin(outRad) * 0.72,
          });
        }
      }
    } else if (biome === 'sakura') {
      // Prioritize blossom tree crowns & upper terraces so petals spiral gently toward the sea
      for (const prop of island.props) {
        if (prop.kind === 'tree' || prop.kind === 'shrine' || prop.kind === 'shrub_flower') {
          const slot = blueprint.slots[prop.slotIndex];
          if (slot) {
            anchors.push({
              x: originX + slot.localX,
              y: slot.localY + (prop.kind === 'tree' ? 1.05 : 0.55),
              z: originZ + slot.localZ,
            });
          }
        }
      }
      for (const cell of blueprint.cells) {
        if (cell.tier >= 1) {
          anchors.push({
            x: originX + cell.localX,
            y: cell.surfaceY + 0.65,
            z: originZ + cell.localZ,
          });
        }
      }
    } else if (biome === 'fjord') {
      // Alpine cliffs, snow-capped peaks & cozy cottage hearths
      for (const cell of blueprint.cells) {
        anchors.push({
          x: originX + cell.localX,
          y: cell.surfaceY + 0.85,
          z: originZ + cell.localZ,
        });
      }
    } else {
      // Pine: sunlit clearings, conifers & wildflowers
      for (const prop of island.props) {
        if (prop.kind === 'tree' || prop.kind === 'shrub_flower' || prop.kind === 'lantern') {
          const slot = blueprint.slots[prop.slotIndex];
          if (slot) {
            anchors.push({
              x: originX + slot.localX,
              y: slot.localY + 0.6,
              z: originZ + slot.localZ,
            });
          }
        }
      }
      for (const cell of blueprint.cells) {
        if (!cell.isCoastline) {
          anchors.push({
            x: originX + cell.localX,
            y: cell.surfaceY + 0.55,
            z: originZ + cell.localZ,
          });
        }
      }
    }

    if (anchors.length === 0) {
      anchors.push({ x: originX, y: 1.5, z: originZ });
    }

    let cursor = startCursor;
    const end = Math.min(MAX_BIOME_PARTICLES, startCursor + budget);

    while (cursor < end) {
      const anchor = anchors[Math.floor(rng() * anchors.length)];
      const jitterAngle = rng() * Math.PI * 2;
      const jitterRadius = rng() * (biome === 'tropical' ? 1.15 : 0.85);

      const pBase = cursor * 3;
      this.positions[pBase] = anchor.x + Math.cos(jitterAngle) * jitterRadius;
      this.positions[pBase + 1] = anchor.y + (rng() - 0.3) * 0.45;
      this.positions[pBase + 2] = anchor.z + Math.sin(jitterAngle) * jitterRadius;

      const sBase = cursor * 4;
      this.seeds[sBase] = rng(); // phase [0..1]
      this.seeds[sBase + 1] = 0.4 + rng() * 0.9; // radial spread
      this.seeds[sBase + 2] = 0.55 + rng() * 0.85; // speed
      this.seeds[sBase + 3] =
        biome === 'sakura'
          ? 0.82 + rng() * 0.65
          : biome === 'tropical'
            ? 0.72 + rng() * 0.68
            : 0.68 + rng() * 0.62;

      this.biomes[cursor] = biomeCode;
      counts[biome] += 1;
      cursor += 1;
    }

    return cursor;
  }

  public setMood(mood: MoodId): void {
    this.currentMood = mood;
  }

  public setPixelRatio(dpr: number): void {
    this.material.uniforms.uPixelRatio.value = dpr;
  }

  public update(dt: number, elapsedSeconds: number): void {
    const alpha = Math.min(1, dt * 3.5);
    const u = this.material.uniforms;
    u.uTime.value = elapsedSeconds;

    const targetNight = moodToNightFactor(this.currentMood);
    const targetAurora = moodToAuroraFactor(this.currentMood);
    const targetRain = this.currentMood === 'cozy_rain' ? 1.0 : 0.0;

    u.uNightFactor.value += (targetNight - u.uNightFactor.value) * alpha;
    u.uAuroraFactor.value += (targetAurora - u.uAuroraFactor.value) * alpha;
    u.uRainFactor.value += (targetRain - u.uRainFactor.value) * alpha;
  }

  public getActiveParticleCount(): number {
    return this.activeCount;
  }

  public getBiomeParticleCounts(): BiomeParticleCounts {
    return { ...this.biomeCounts };
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
