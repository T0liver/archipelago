# Archipelago developer guide

This guide covers everything you need to run, test, debug, and extend **Archipelago** locally across web, WebSocket relay, and the native Tauri v2 Windows companion.

For deep architectural rationale and exact wire types, pair this guide with:
- [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md) : Algorithms, shader math, audio lookahead scheduling, and state boundaries.
- [`docs/CONTRACTS.md`](./CONTRACTS.md) : Frozen `@archipelago/schema` interfaces, WebSocket JSON messages, and Tauri IPC signatures.

---

## 1. Prerequisites & environment setup

- **Node.js:** `v22.0+` (tested on `v24.x`)
- **npm:** `v10.0+` (uses native npm workspaces across `packages/*` and `apps/*`)
- **Rust & Cargo (optional, for `apps/desktop` only):** `rustc 1.80+` with MSVC build tools and Windows WebView2 runtime (pre-installed on Windows 10/11).

Install all workspace dependencies from the repository root:

```bash
npm install
```

> **Note for Windows PowerShell 5.1 users:** Classic Windows PowerShell (`powershell.exe` 5.1) treats `&&` as a syntax error. Run commands on separate lines or prefix scripts with `$ErrorActionPreference = "Stop"; cmd1; cmd2`.

---

## 2. Workspace package map

Archipelago is organized as a strict-boundary TypeScript + Rust monorepo. Notably, `@archipelago/schema` exports `./src/index.ts` directly so Vite, Vitest, `tsx`, and `tsc --noEmit` always consume live types without intermediate `dist/` staleness.

```text
archipelago/
├── packages/
│   ├── schema/           # @archipelago/schema: Frozen types, Mulberry32 PRNG, hex island blueprints, presets, mocks
│   ├── diorama-engine/   # @archipelago/diorama-engine: Imperative 60fps Three.js islands, GLSL ocean/aurora, bridges
│   ├── soundscape/       # @archipelago/soundscape: Zero-asset WebAudio lookahead synth, 4-stem mixer, MediaStream tap
│   ├── focus-relay/      # @archipelago/focus-relay: Browser FocusRelayAPI + Node HTTP/WS room server (:4318)
│   └── web-app/          # @archipelago/web-app: React 19 + Tailwind v4 HUD, Polaroid/video exporter, Tauri IPC seam
├── apps/
│   └── desktop/          # @archipelago/desktop: Tauri v2 native Windows companion & Win32 GetLastInputInfo pulse
└── scripts/
    └── worktrees.ps1     # Sibling Git worktree manager for parallel multi-branch development
```

### Key architectural rule: browser bundle purity in `focus-relay`
`packages/focus-relay` has two distinct entrypoints in its `package.json`:
- `"."` (`./src/index.ts`): Imported by Vite in `packages/web-app`. Must stay **100% browser-pure** (`globalThis.WebSocket`, `globalThis.localStorage`). Never import `ws`, `node:http`, or `node:fs` anywhere reachable from `src/index.ts`.
- `"./server"` (`./src/server.ts`) and `./src/cli.ts`: Node-only HTTP + `ws` server.

---

## 3. Everyday development workflows

### Option A: All-in-one production server + WebSocket relay (`:4318`)
When `packages/web-app/dist` exists, `@archipelago/focus-relay` serves the static SPA alongside `/api/health` and `/ws` on the same port:

```bash
npm run build
npm run relay
# Listening at http://127.0.0.1:4318 (WS: ws://127.0.0.1:4318/ws)
```

Supported environment variables for `npm run relay`:
- `PORT` (default `4318`)
- `HOST` (default `127.0.0.1`; set `0.0.0.0` to let friends on your LAN join rooms!)
- `STATIC_DIR` (defaults to `packages/web-app/dist` when built)

### Option B: Fast Vite HMR dev server (`:5173`) + optional relay
For rapid React UI, Three.js shader, or WebAudio iteration:

```bash
npm run dev
```

Open `http://localhost:5173`. Everything works offline with simulated co-focus companions; start `npm run relay` in a second terminal if you also want live WebSocket room codes during development.

### Option C: Isolated 3D shader & WebAudio playgrounds (`dev.html`)
Both engines ship standalone Vite harnesses so you can tune shaders, geometries, or synth voices without mounting the React app:

```bash
# Launch standalone 3D island, bathymetry foam & mood harness
npm --workspace @archipelago/diorama-engine run dev

# Launch standalone 4-stem WebAudio synth console & spectrum analyzer
npm --workspace @archipelago/soundscape run dev
```

### Option D: Tauri v2 native desktop companion
Runs Vite automatically via `beforeDevCommand` and opens the native Windows shell:

```bash
npm run desktop:dev
```

To regenerate the procedural `.png`, multi-frame Windows `.ico`, and macOS `.icns` icons from scratch (zero external dependencies, pure `node:zlib`):

```bash
npm --workspace @archipelago/desktop run icons
```

---

## 4. Verification, testing & production builds

Run these commands from the repository root before opening a pull request:

```bash
# 1. Build all web packages (splits Three.js & React vendor chunks into packages/web-app/dist)
npm run build

# 2. Typecheck all 5 TypeScript workspaces + run `cargo check` on apps/desktop
npm run typecheck

# 3. Run all Vitest unit, WebSocket integration, and 7-island stress/leak suites
npm test

# 4. Run Rust unit & Win32 GetLastInputInfo smoke tests
npm run desktop:test

# 5. (Optional) Bundle native Windows .exe / .msi / NSIS installer
npm run desktop:build
```

> **Tip:** Run `npm run build` at least once before `npm run typecheck` on a fresh clone so `packages/web-app/dist` exists on disk when `tauri::generate_context!()` runs during `cargo check`.

### What the test suite verifies
- `packages/schema/test/schema.test.ts`: PRNG determinism, connected hex island generation, Euclidean non-overlap across all anchor slots, 6 directional shore piers, and append-only coordinate stability.
- `packages/diorama-engine/test/bathymetryAndLayout.test.ts` & `stress.test.ts`: Exact shoreline zero-crossings on the `256x256` bathymetry field, catenary bridge geometry, `<80ms` rebuild budget on a 7-island / 523-prop / 6-bridge / 12-boat world, and zero GPU geometry/texture leaks (`0` remaining after `dispose()`).
- `packages/soundscape/test/soundscape.test.ts`: Pentatonic pitch voicings across all 4 biomes, stem clamping, `>=75ms` toybox foley rate-limiting, headless pre-unlock safety, and `onended` node cleanup.
- `packages/focus-relay/test/focusGrowth.test.ts` & `wsRelay.test.ts`: Browser bundle purity, Pomodoro & pulse growth rules, task provenance, Home/Showcase/Sandbox storage isolation, and a live 2-client WebSocket room sync test on an ephemeral port.
- `packages/web-app/test/exporterAndHud.test.ts`: Polaroid caption builders, countdown formatting, Tauri v2 `window.__TAURI_INTERNALS__` mock & fallback paths, and keyboard shortcut metadata.
- `apps/desktop/src-tauri/src/commands.rs`: Multi-DPI (`1.0x` – `2.0x`) and negative-origin multi-monitor corner math plus live Win32 activity pulse serialization.

---

## 5. Releasing the desktop companion

`.github/workflows/release-desktop.yml` builds and publishes cross-platform **Installer** and **Portable** desktop builds whenever commits are pushed to the `release` branch (or triggered manually via `workflow_dispatch`):

- **Windows (`x64`):** NSIS `*-setup.exe`, WiX `*.msi`, and standalone `*-portable.zip` (`Archipelago.exe`)
- **Linux (`x64`, Ubuntu 22.04 baseline):** `*.deb`, `*.rpm`, and single-file `*-portable.AppImage`
- **macOS (`universal-apple-darwin` — Apple Silicon + Intel):** `*.dmg` and `*-portable.zip` (`Archipelago.app`)
- **Checksums:** `SHA256SUMS.txt`

### Cutting or updating a release

1. **(When releasing a new version)** Bump `"version"` consistently across:
   - `apps/desktop/src-tauri/tauri.conf.json` *(canonical source read by the release workflow for the `v<version>` Git tag)*
   - `apps/desktop/src-tauri/Cargo.toml`
   - `apps/desktop/package.json`
   - `package.json`
2. Push your verified commit to the `release` branch:
   ```bash
   git push origin main:release
   ```
3. Once the `verify` job and all three OS matrix builds succeed, the `publish` job tags the commit as `v<version>` and creates (or updates in-place if `v<version>` already exists) the published GitHub Release using the built-in `GITHUB_TOKEN`.

---

## 6. Common extension recipes

### Adding a new structure or flora `PropKind`
1. Add the union member to `PropKind` in `packages/schema/src/types.ts` and configure its preferred `AnchorSlotZone` (`shore_pier`, `terrace_flora`, `terrace_clearing`, or `highland_landmark`) in `packages/schema/src/blueprint.ts`.
2. Build its procedural `BufferGeometry` in `packages/diorama-engine/src/props/propGeometries.ts` and map its click interaction cue in `PropsLayer.ts`.
3. Add or reuse a `ToyboxCueKind` synthesis patch in `packages/soundscape/src/voices/ToyboxAndChimes.ts`.
4. Add its display label and icon mapping in `packages/web-app/src/components/ProvenanceTooltip.tsx`.

### Tuning a biome's look & sound
- **Terrain & prop colors:** `packages/diorama-engine/src/terrain/chamferedVoxel.ts` and `src/props/propGeometries.ts`
- **Localized biome particles:** `packages/diorama-engine/src/atmosphere/BiomeParticlesLayer.ts`
- **Musical scale & instrument DSP:** `packages/soundscape/src/dsp/harmony.ts` and `src/voices/BiomeInstruments.ts`
