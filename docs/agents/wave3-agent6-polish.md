# Wave 3 · Agent 6 Spec — Biome Specializations, Keyboard UX, Visual Magic & Stress Benchmarks (`packages/*`)

## Worktree & Ownership
- **Worktree Path:** `C:\Users\taschner\Codebases\archipelago-worktrees\wt-polish`
- **Branch:** `feat/polish`
- **Owned Directories:** `packages/schema/`, `packages/diorama-engine/`, `packages/soundscape/`, `packages/focus-relay/`, `packages/web-app/`
- **Strict Isolation Rule:** Modify files **only** inside `packages/*`. Do **not** create or touch anything inside `apps/desktop/` or root `package.json` so your branch merges cleanly alongside `feat/desktop` (`wt-desktop`).
- **Windows Shell Rule:** PowerShell 5.1 rejects `&&`. Always chain commands with `$ErrorActionPreference = "Stop"; cmd1; cmd2`.

Read first:
- `docs/ARCHITECTURE.md`
- `docs/CONTRACTS.md`

---

## Mission
Elevate the integrated Wave 2 application to **flagship showcase quality**: deepen the visual identity of all 4 biomes & 4 moods, add full keyboard shortcut navigation + shortcut cheat-sheet modal, add corner-snap position selector for Compact Mode, and prove rock-solid performance & zero WebGL/listener leaks under heavy multi-island stress tests.

---

## Core Polish Deliverables

### 1. Distinct Biome & Mood Magic (`packages/diorama-engine`)
- **Biome-Specific Ambient Particles & Shoreline Nuances:**
  - `sakura`: Gently drifting pink blossom petals spiraling toward the water surface.
  - `pine`: Warm golden pollen motes in `golden_hour` / glowing forest fireflies in `starry_night`.
  - `tropical`: Bright turquoise reef shallows + sunlit sea-spray sparkles along piers.
  - `fjord`: Crisp drifting snow/mist motes + dramatic warm hearth window contrast against dark basalt cliffs.
- **Nocturnal Emissive Polish:** In `starry_night`, `cozy_rain`, and `aurora`, ensure cottage windows, bridge string-lanterns, pier bollards, campfires, and sailing celebration boats cast warm inviting reflections/halos while keeping terrain contours clearly readable!
- **Smooth Camera Fly-To:** Clicking a neighbor island card in `ArchipelagoDrawer` or pressing `focusIsland(peerId)` glides the camera smoothly via damped exponential interpolation to frame that neighbor's harbor and bridge.

### 2. Full Cozy Keyboard Shortcuts & Overlay (`packages/web-app`)
Bind intuitive single-key hotkeys (ignoring keypresses when focused inside `<input>` or `<textarea>`):
- **`Space`:** Start / Pause Focus Timer
- **`T`:** Open / Close Task Checklist Drawer
- **`B`:** Cycle Biome (`pine` → `sakura` → `tropical` → `fjord`)
- **`M`:** Cycle Sky/Weather Mood (`golden_hour` → `starry_night` → `cozy_rain` → `aurora`)
- **`L`:** Trigger Instant **Time-Lapse Bloom**
- **`C`:** Toggle **Compact Corner Mode** ↔ **Full Studio Mode** (syncing both UI layout, `dioramaEngine.setCompactMode`, and `desktopBridge.setDesktopCompactCornerMode`)
- **`S`:** Mute / Unmute Soundscape
- **`1` – `4`:** Switch Camera Preset (`1` Isometric Home, `2` Archipelago Overview, `3` Cozy Orbit, `4` Compact Framing)
- **`H`:** Hide / Show HUD Chrome ("Pure Wallpaper / Zen View" with subtle hover restore pill)
- **`?`:** Toggle crisp translucent **Keyboard Shortcuts Modal**
- **`Esc`:** Close open modal/drawer or reset camera to Home Island

### 3. Stress, Determinism & Zero-Leak Benchmark Suite (`packages/diorama-engine/test/stress.test.ts`)
Write automated Vitest stress & leak benchmarks verifying:
1. Generating & updating a **7-island archipelago (home + 6 max neighbors) with 500+ total props, 6 bridges, and 12 active boats** completes `setWorldState` + bathymetry field rebuild in **< 25 ms**.
2. Switching presets/worlds 15 times back-to-back leaves **zero unbounded geometry/material growth** (`engine.getStats().geometries` and `textures` stabilize cleanly and return to `0` on `dispose()`).

---

## Verification Gate
1. `npm run typecheck` passes across all workspaces with 0 errors.
2. `npm test` passes across all workspaces including the new multi-island stress & zero-leak benchmark.
3. `npm run build` succeeds cleanly across all workspaces.
4. Commit all work cleanly on `feat/polish`.
