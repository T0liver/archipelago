# Wave 1 · Agent 1 Spec — 3D Chamfered Voxel Island & Ocean Engine (`@archipelago/diorama-engine`)

## Worktree & Ownership
- **Worktree Path:** `C:\Users\taschner\Codebases\archipelago-worktrees\wt-diorama`
- **Branch:** `feat/diorama-engine`
- **Owned Directory:** `packages/diorama-engine/`
- **Strict Isolation Rule:** Create and modify files **only** inside `packages/diorama-engine/`. Do **not** touch root files, `packages/schema/`, or any other package.
- **Windows Shell Rule:** PowerShell 5.1 rejects `&&`. Always chain commands with `$ErrorActionPreference = "Stop"; cmd1; cmd2`.

Read first:
- `docs/ARCHITECTURE.md`
- `docs/CONTRACTS.md`

---

## Mission
Build `@archipelago/diorama-engine`: an imperative, 60fps Three.js isometric diorama engine implementing `DioramaEngineAPI` (`docs/CONTRACTS.md §3`)—featuring **chamfered cozy voxel terraces**, a **Signed Coastline Bathymetry GLSL Ocean Shader** (animated waves, concentric shoreline foam, shallow lagoon reefs, caustics, and interactive click ripples), **9 procedural prop archetypes** with bouncy spring emergence, **swaying catenary rope-and-lantern suspension bridges**, **sailing lantern boats**, **4 biomes × 4 atmospheric moods** (including starry fireflies, gentle rain streaks/ripples, and GLSL aurora curtains), and **tactile toybox raycast interactions**.

Include a standalone `dev.html` playground (`npm --workspace @archipelago/diorama-engine run dev`) driven by `getShowcasePresets()` from `@archipelago/schema`.

---

## Package Structure (`packages/diorama-engine/`)
```text
packages/diorama-engine/
├── package.json              # deps: three, @archipelago/schema; devDeps: @types/three, vite, typescript, vitest
├── tsconfig.json
├── dev.html                  # Standalone interactive shader & biome playground
├── vite.config.ts
├── src/
│   ├── index.ts              # Exports createDioramaEngine(): DioramaEngineAPI
│   ├── DioramaEngine.ts      # Main lifecycle, rAF loop, preserveDrawingBuffer WebGLRenderer, stats
│   ├── terrain/
│   │   ├── chamferedVoxel.ts # Beveled/chamfered column & turf-cap BufferGeometry builders
│   │   ├── IslandMeshGroup.ts# Builds terraced island strata + biome cliff/turf colors from IslandBlueprint
│   │   └── bathymetryField.ts# Rasters 256x256 world-space Signed Coastline Distance DataTexture
│   ├── ocean/
│   │   └── OceanSurface.ts   # Custom GLSL Gerstner swells, bathymetry foam rings, caustics & click ripples
│   ├── props/
│   │   ├── propGeometries.ts # Cozy Ghibli/Townscaper geometries for all 9 PropKinds + biome variants
│   │   └── PropsLayer.ts     # Spring emergence, windmill spin, lighthouse sweep, chimney smoke & raycast
│   ├── archipelago/
│   │   ├── BridgesLayer.ts   # Sagging catenary rope/plank bridges + swaying warm string-lanterns
│   │   └── BoatsLayer.ts     # Sailing wooden lantern boats interpolating smoothly between piers
│   ├── atmosphere/
│   │   └── MoodDirector.ts   # Golden hour, Starry night + fireflies, Cozy rain + droplets, GLSL Aurora sky
│   ├── camera/
│   │   └── CozyCamera.ts     # Damped OrbitControls + isometric_home, archipelago_overview, cozy_orbit, compact_corner
│   └── devHarness.ts         # Floating biome/mood/preset/sprout debug controls for dev.html
└── test/
    └── bathymetryAndLayout.test.ts # Tests bathymetry shoreline zero-crossing, spring convergence & bridge catenaries
```

---

## Core Visual & Technical Requirements

### 1. WebGLRenderer Setup for Clean Export
- Initialize `THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' })` with `ACESFilmicToneMapping` so `web-app`'s Polaroid PNG & 60fps Video Compositor never capture blank frames.

### 2. Chamfered Cozy Terraces (`chamferedVoxel.ts` + `IslandMeshGroup.ts`)
- Render each `TerrainCell` from `generateIslandBlueprint(island.seed)` as a **chamfered hexagonal/beveled square column**:
  - Crisp stone/earth cliff body + slightly overhanging beveled turf/sand/moss/snow cap (`tier === 0` warm sand/pebble shoal, `tier 1..3` lush stepped terraces, `tier 4` highland stone peak).
  - Biome palettes (`pine`, `sakura`, `tropical`, `fjord`) shift turf hues, cliff stone tones, and subtle vertex ambient occlusion at terrace steps.
- Render both `world.homeIsland` at `(0, 0)` and every `world.neighbors[i]` at `getNeighborWorldCenter(neighbor.dockIndex)` (with a floating cozy nameplate pill or subtle harbor pennant).

### 3. Bathymetry-Driven Custom GLSL Ocean (`bathymetryField.ts` + `OceanSurface.ts`)
- Whenever the set of docked islands changes, compute a `256 × 256` world-space `DataTexture` covering `[-75..75]` on X and Z storing signed distance to the nearest island cell.
- Custom `ShaderMaterial`:
  - Gentle Gerstner vertex waves damped near shorelines so waves never clip ugly jagged triangles through low piers.
  - Shoreline foam: crisp stylized multi-band animated foam rings where distance-to-shore is `0 .. 2.4` units (`sin(dist * freq - uTime * speed)` stepped smoothly).
  - Depth coloring: shallow crystal turquoise/jade near beaches transitioning into rich deep cerulean/indigo open ocean, with procedural underwater caustics in shallow coves.
  - Up to **6 active click/rain ripple uniforms** (`vec4 uRipples[6]` = `(worldX, worldZ, startTime, strength)`) creating expanding concentric ring waves when the user clicks the water!

### 4. Nine Cozy Prop Archetypes & Toybox Animations (`propGeometries.ts` + `PropsLayer.ts`)
Build charming multi-part procedural geometries for all 9 `PropKind`s:
- `tree` (tiered conical pine / puffy pink sakura crown / curved coconut palm / snowy alpine spruce)
- `shrub_flower` (clustered bushes + bright blossom/wildflower dots)
- `lantern` (wooden/stone post + glowing warm amber core)
- `campfire` (crossed logs + flickering orange/gold flame + rising ember particles)
- `pier` (wooden pilings + plank deck oriented along `slot.outwardAngleRad` + mooring bollard lantern)
- `cottage` (chamfered plaster/timber walls, pitched tiled/thatch/A-frame roof, warm emissive windows, chimney with gentle rising smoke puffs)
- `windmill` (tapered stone/timber tower + 4 continuously spinning sails!)
- `shrine` (vermilion/stone torii or sanctuary pavilion + hanging brass bell)
- `lighthouse` (striped/stone coastal tower + glass lantern room + rotating volumetric/additive light cone visible in dusk/night/rain/aurora!)

**Spring Growth & Toybox Reactions:**
- Track seen `prop.id`s. Newly added props start at `scale = 0.01` and animate with a lively underdamped spring (`zeta ≈ 0.58`, `omega ≈ 14`) to `scale = 1.0`.
- Clicking a prop (`onPropClick` + `triggerPropInteraction`) triggers a lively squash-and-stretch bounce plus prop-specific visual flair (extra chimney smoke ring on `cottage`, golden expanding halo on `shrine`, fast sail gust on `windmill`, bright beam sweep on `lighthouse`, ember fountain on `campfire`) and maps to the matching `ToyboxCueKind`.

### 5. Swaying Catenary Bridges & Sailing Lantern Boats (`BridgesLayer.ts` + `BoatsLayer.ts`)
- For each `BridgeLink` in `world.bridges`: connect the world position of `homeIsland`'s `fromPierSlotIndex` to the neighbor island's `toPierSlotIndex` along a sagging catenary curve (`y(t) = lerp(y0, y1, t) - sag * 4 * t * (1 - t)`), placing instanced wooden planks, dual rope rails, and warm string-lanterns every ~4 planks that sway gently with `sin(uTime * 1.6 + t * 3.14)`. Animate `buildProgress` (`0..1`) smoothly!
- For each `BoatTransit` in `world.boats`: sail a miniature wooden boat with a small cream sail and warm bow lantern (`celebration_lantern` boats glow bright gold with trailing sparkles!) smoothly between piers with gentle wave bobbing and heading tangent alignment.

### 6. Four Atmospheric Moods & Camera Modes (`MoodDirector.ts` + `CozyCamera.ts`)
- `golden_hour`, `starry_night` (twinkling sky dome + drifting glowing fireflies over islands), `cozy_rain` (slanted rain streak lines + periodic ocean surface ripples), and `aurora` (custom GLSL sky ribbon shader casting subtle emerald/violet rim light).
- Camera presets: `isometric_home` (classic ~35° elevation framing home island + near bridges), `archipelago_overview` (wide framing all docked neighbors), `cozy_orbit` (slow peaceful 0.06 rad/s turntable), and `compact_corner` (tight, centered framing of home island for the `360×360` desktop widget).

---

## Verification Gate
1. `npm --workspace @archipelago/diorama-engine run typecheck` passes with 0 errors.
2. `npm --workspace @archipelago/diorama-engine test` passes unit tests (bathymetry field accuracy, catenary bridge geometry math, headless state transitions).
3. `npm --workspace @archipelago/diorama-engine run build` builds cleanly.
4. Commit all work cleanly on `feat/diorama-engine`.
