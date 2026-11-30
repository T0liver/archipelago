# Wave 0 Spec — Monorepo Spine, Frozen Schema & Worktree Manager

## Role & Mission
You are **Wave 0 (Spine Architect)** working on `main` in `C:\Users\taschner\Codebases\archipelago`. Establish the npm workspace foundation, the PowerShell 5.1 worktree orchestration script, and the **100% frozen `@archipelago/schema` package** so that all 4 Wave 1 subagents can branch off cleanly with zero file overlap.

> **Windows Shell Rule:** PowerShell 5.1 does **not** allow `&&`. Always run multi-step commands with `$ErrorActionPreference = "Stop"; cmd1; cmd2`.

Read first:
- `docs/ARCHITECTURE.md`
- `docs/CONTRACTS.md`

---

## Strict Scope Boundaries
### Files Created in Wave 0
- `.gitignore`
- `package.json` (npm workspaces: `packages/*`, `apps/*`)
- `tsconfig.base.json`
- `scripts/worktrees.ps1`
- `packages/schema/package.json`
- `packages/schema/tsconfig.json`
- `packages/schema/src/types.ts`
- `packages/schema/src/prng.ts`
- `packages/schema/src/blueprint.ts`
- `packages/schema/src/presets.ts`
- `packages/schema/src/mocks.ts`
- `packages/schema/src/index.ts`
- `packages/schema/test/schema.test.ts`

### Out of Scope (Do NOT Create in Wave 0)
- Do **not** scaffold `packages/diorama-engine`, `packages/soundscape`, `packages/focus-relay`, `packages/web-app`, or `apps/desktop`. Leaving them absent ensures zero merge conflicts when Wave 1 branches merge back.

---

## Detailed Deliverables

### 1. Root Workspace Configuration
- `package.json`:
  - `"name": "archipelago-monorepo"`, `"private": true`, `"type": "module"`
  - `"workspaces": ["packages/*", "apps/*"]`
  - Root `devDependencies`: `typescript` (`^5.7.0`), `vitest` (`^3.0.0`), `@types/node` (`^22.0.0`)
  - Root scripts:
    - `"typecheck": "npm run typecheck --workspaces --if-present"`
    - `"test": "vitest run"`
    - `"build": "npm run build --workspaces --if-present"`
    - `"dev": "npm --workspace @archipelago/web-app run dev"`
    - `"relay": "npm --workspace @archipelago/focus-relay run start"`
- `tsconfig.base.json`:
  - `"target": "ES2023"`, `"module": "ESNext"`, `"moduleResolution": "bundler"`, `"strict": true`, `"skipLibCheck": true`, `"noEmit": true`, `"resolveJsonModule": true`, `"isolatedModules": true`.

### 2. `@archipelago/schema` Package
- `packages/schema/package.json` exports `{ ".": "./src/index.ts" }` directly.
- `src/types.ts`: Implement every interface and type in `docs/CONTRACTS.md` verbatim.
- `src/prng.ts`: Deterministic `createPrng(seed)` (Mulberry32) and `hashSeedPhrase(phrase)`. Never call `Math.random()`.
- `src/blueprint.ts`:
  - `generateIslandBlueprint(seed)`: Generates a natural cove-shaped terraced island within `[-11..11]` grid coordinates (`tier: 0..4`), computes `isCoastline`, and populates ~60–90 deterministic, non-overlapping `PropAnchorSlot`s across `'shore_pier'` (at least 6 distributed around the perimeter so bridges in any `dockIndex 0..5` find a natural facing pier!), `'terrace_flora'`, `'terrace_clearing'`, and `'highland_landmark'`.
  - `getNeighborWorldCenter(dockIndex)`: Places dock `0..5` at angles `30°, 90°, 150°, 210°, 270°, 330°` and radius `NEIGHBOR_ORBIT_RADIUS` (`34`).
  - `allocateNextPropSlot` & `sproutNextProp`: Deterministic append-only slot allocation so existing props never move when new props sprout.
- `src/presets.ts`:
  - `createInitialHomeIsland(biome = 'pine', seedNumber = 20261130)` starting with a cozy starter pier, campfire, lantern, and 4 trees so a brand-new island already feels welcoming.
  - `getShowcasePresets()` returning 3 rich, fully populated `ShowcasePreset`s:
    1. `grand_harbor` (*Grand Lantern Harbor* — `pine` home + `sakura` & `fjord` neighbors, `golden_hour`, bridges & celebratory boats)
    2. `sakura_sanctuary` (*Sakura Shrine Sanctuary* — `sakura` home + `pine` & `tropical` neighbors, `starry_night`)
    3. `northern_keep` (*Northern Lights Keep* — `fjord` home + `pine` & `sakura` neighbors, `aurora`)
- `src/mocks.ts`:
  - `createMockDioramaEngine(): DioramaEngineAPI` — renders an animated diagnostic 2D `<canvas>` top-down preview of the home island, neighbor islands, bridges, mood tint, and prop counts + emits synthetic hover/click callbacks on pointer events so `web-app` can build and test PNG/video export in Wave 1!
  - `createMockSoundscape(): SoundscapeAPI` — stateful mock with optional WebAudio sine chime + `MediaStreamAudioDestinationNode` tap when `AudioContext` exists.
  - `createMockFocusRelay(): FocusRelayAPI` — functional in-memory timer, task list, preset switcher, and timelapse bloom driver backed by `@archipelago/schema` helpers so `web-app` works end-to-end in Wave 1!

### 3. `scripts/worktrees.ps1`
PowerShell 5.1 manager for `..\archipelago-worktrees\`:
- Actions: `setup-wave1`, `setup-wave3`, `status`, `merge-wave1`, `merge-wave3`, `clean`.
- Wave 1 worktrees: `wt-diorama` (`feat/diorama-engine`), `wt-audio` (`feat/soundscape`), `wt-relay` (`feat/focus-relay`), `wt-webapp` (`feat/web-app`).
- Wave 3 worktrees: `wt-desktop` (`feat/desktop`), `wt-polish` (`feat/polish`).
- Automatically discards worktree-local `package-lock.json` noise on merge and regenerates one unified root `package-lock.json`.

---

## Verification Gate
1. `npm install` succeeds cleanly.
2. `npm run typecheck` passes with 0 errors.
3. `npm test` verifies PRNG determinism, blueprint non-overlap, all 6 pier directions, append-only slot stability, showcase presets, and mock controllers.
4. Commit on `main` and run `.\scripts\worktrees.ps1 setup-wave1`.
