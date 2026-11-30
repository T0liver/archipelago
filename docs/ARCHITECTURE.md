# Archipelago — Master Architecture & Parallel Sprint Blueprint

> **Vision:** A cozy procedural chamfered-voxel focus island that grows organically as you work, sings with zero-asset generative WebAudio lo-fi & nature synths, connects via swaying suspension bridges and lantern boats to simulated & live WebSocket co-focus neighbors, and shrinks into an Always-on-Top Tauri v2 desktop corner companion.

---

## 1. Guiding Principles for Zero-Conflict Parallel Execution

Archipelago is designed from the ground up for **parallel AI subagents executing in isolated Git worktrees** with zero merge conflicts:

1. **Strict Directory Ownership:** Every parallel subagent in Wave 1 and Wave 3 owns an exclusive directory (`packages/<pkg>` or `apps/desktop`). No two concurrent agents ever touch the same file.
2. **Frozen Contracts First (Wave 0):** Before any worktree branches off `main`, Wave 0 commits `@archipelago/schema` containing all frozen TypeScript interfaces, deterministic Mulberry32 PRNG, chamfered island elevation & bathymetry generators, append-only prop anchor slots, mock controllers, and 3 lush Showcase Archipelago fixtures.
3. **Direct TypeScript Source Exports:** `@archipelago/schema` exports `./src/index.ts` directly so Vite, Vitest, `tsx`, and `tsc --noEmit` resolve live types immediately across sibling worktrees without stale `dist/` build artifacts.
4. **Self-Contained Visual & Audio Harnesses (`dev.html`):** Both `@archipelago/diorama-engine` and `@archipelago/soundscape` ship standalone Vite `dev.html` playgrounds driven by `@archipelago/schema` fixtures so 3D shaders and WebAudio synths can be verified in isolation.
5. **Windows PowerShell 5.1 Discipline:** On this Windows workstation, PowerShell 5.1 treats `&&` as invalid syntax. Every script and agent command chains statements via `$ErrorActionPreference = "Stop"; cmd1; cmd2`.

---

## 2. Monorepo Layout & Sibling Worktree Topology

```text
archipelago/
├── package.json                          # Wave 0: npm workspaces (packages/*, apps/*) + root scripts
├── tsconfig.base.json                    # Wave 0: strict shared TypeScript config
├── scripts/
│   └── worktrees.ps1                     # Wave 0: PowerShell manager for ../archipelago-worktrees/*
├── docs/
│   ├── ARCHITECTURE.md                   # Master architecture & technical decisions
│   ├── CONTRACTS.md                      # Frozen TypeScript & WebSocket/HTTP/Tauri contracts
│   └── agents/                           # Self-contained per-wave & per-agent specs
├── packages/
│   ├── schema/                           # Wave 0 (FROZEN during Wave 1)
│   ├── diorama-engine/                   # Wave 1 — Agent 1 (wt-diorama)
│   ├── soundscape/                       # Wave 1 — Agent 2 (wt-audio)
│   ├── focus-relay/                      # Wave 1 — Agent 3 (wt-relay)
│   └── web-app/                          # Wave 1 — Agent 4 (wt-webapp) + Wave 2 Integration
└── apps/
    └── desktop/                          # Wave 3 — Agent 5 (wt-desktop, Tauri v2)
```

Sibling worktrees live outside the repository root to prevent nested `.git` confusion:

```text
C:\Users\taschner\Codebases\
├── archipelago\                          # Main integration workspace (branch: main)
└── archipelago-worktrees\
    ├── wt-diorama\                       # branch: feat/diorama-engine  (Wave 1)
    ├── wt-audio\                         # branch: feat/soundscape      (Wave 1)
    ├── wt-relay\                         # branch: feat/focus-relay     (Wave 1)
    ├── wt-webapp\                        # branch: feat/web-app         (Wave 1)
    ├── wt-desktop\                       # branch: feat/desktop         (Wave 3)
    └── wt-polish\                        # branch: feat/polish          (Wave 3)
```

---

## 3. Core Engineering Decisions & Trap Mitigations

### 3.1 Chamfered Cozy Terraces & Non-Teleporting Growth (`@archipelago/schema` + `diorama-engine`)
- **Terraced Elevation Blueprint:** Each `IslandSeed` (`seed`, `biome`, `name`) deterministically generates a `25 × 25` grid of chamfered voxel columns (`tier: 0..4`) shaped with multi-octave radial noise to form a cozy harbor cove, stepped green/blossom/sand/alpine terraces, and a highland promontory.
- **Append-Only Anchor Slots:** `generateIslandBlueprint(seed)` pre-computes stable `PropAnchorSlot`s categorized into `'shore_pier'`, `'terrace_flora'`, `'terrace_clearing'`, and `'highland_landmark'`. When focus activity unlocks a new `SproutedProp`, it permanently claims the next deterministic slot—existing cottages, windmills, and trees **never** jump coordinates.
- **Critically Damped Spring Emergence:** Newly sprouted props animate from `scale = 0 -> 1` with bouncy overshoot springs inside `diorama-engine`'s imperative `requestAnimationFrame` loop, accompanied by a subtle ring of pollen/sparkles.

### 3.2 Bathymetry-Driven GLSL Ocean & Shoreline Foam (Zero Depth-Buffer Hacks)
Screen-space WebGL depth-buffer foam breaks under MSAA, varying DPR, and transparent passes.
- **World-Space Signed Coastline Distance Texture:** Whenever `ArchipelagoWorldState` updates its docked islands, `diorama-engine` rasters a lightweight `256 × 256` single-channel world-space **Signed Bathymetry `DataTexture`** encoding exact distance to every island's shoreline and piers.
- **Custom Ocean `ShaderMaterial`:**
  - *Vertex Shader:* Layered Gerstner/trochoidal swells whose amplitude gently calms inside harbor coves and adjacent to piers.
  - *Fragment Shader:* Samples the bathymetry field in \(O(1)\) to render concentric animated shoreline foam bands, shallow turquoise/emerald reef tinting, procedural Voronoi underwater caustics, crisp sun/moon specular glints, and interactive click-ripple rings.

### 3.3 Decoupled 4 Biomes × 4 Atmospheric Moods
Biomes control **island palette, flora/building geometry accents, ambient particles, and musical instrument voice**, while Moods control **sky dome, directional lighting, fog, precipitation, and nocturnal emissives**:
- **Biomes (`BiomeId`):**
  1. `pine` (**Temperate Pine Cove**): Emerald turf, limestone cliffs, red/slate timber cottages, pine trees, wooden windmills; *Warm FM Rhodes + Acoustic Pluck*.
  2. `sakura` (**Sakura Shrine Cove**): Soft moss turf, pale warm stone, pink blossom trees + drifting petals, curved-eave tea cottages, torii/stone shrines; *Koto + Kalimba*.
  3. `tropical` (**Tropical Lagoon Atoll**): Coral sand beaches, lush jungle terraces, curved coconut palms, thatch cabanas, bamboo piers; *Woody Marimba + Harmonic Pan*.
  4. `fjord` (**Nordic Fjord Keep**): Dark basalt cliffs, frost-kissed alpine turf, snow-dusted spruce, A-frame hearth cabins, striped lighthouses; *Felt Piano + Celesta*.
- **Moods (`MoodId`):**
  1. `golden_hour`: Warm low-angle amber sun, coral-gold horizon, glittering water highlights.
  2. `starry_night`: Indigo starfield, warm glowing cottage windows & lanterns, drifting fireflies, faint bioluminescent foam.
  3. `cozy_rain`: Misty teal overcast sky, slanted rain streaks, surface raindrop ripples, cozy interior window glow.
  4. `aurora`: Polar twilight sky with animated GLSL emerald/violet aurora curtains reflecting across ocean swells.

### 3.4 Tactile Toybox Interactions & Task Provenance
- **Task & Session Provenance:** Every `SproutedProp` carries `PropProvenance` (`source`, `label`, `sproutedAtIso`). Hovering any structure emits `PropHoverSummary` so `web-app` displays a crisp floating pill showing *which task or focus session grew that landmark*.
- **Interactive Toybox Clicks:**
  - Clicking water spawns expanding shader/mesh ripple rings + a soft water-plop audio cue.
  - Clicking structures triggers signature reactions: puffing heart/chimney smoke from cottages, ringing a resonant shrine bell with golden shimmer, flaring the lighthouse beam, gust-spinning windmill sails, or bursting campfire embers.

### 3.5 Zero-Asset Generative WebAudio & 4-Stem Cozy Mixer (`@archipelago/soundscape`)
- **Lookahead Musical Scheduler:** Uses `audioCtx.currentTime` with a `100ms` lookahead window so pentatonic phrases never stutter under main-thread load.
- **4 Independent Mixer Stems (`SoundMixerState`):**
  1. `melody`: Biome-matched pentatonic FM/physical-modeling synth whose chord richness scales gently with island growth.
  2. `ocean`: Phase-offset stereo pink/brown noise surf modulated by a slow `0.12 Hz` tidal LFO.
  3. `rainWind`: Gentle breeze rustle + band-pass rain curtain & stochastic water droplets (auto-accentuated in `cozy_rain`).
  4. `warmth`: Subtle lo-fi vinyl dust & cozy campfire crackle.
- **Clean Export Tap:** Master bus routes through abrickwall `DynamicsCompressorNode` (`-1.5 dB`) to both `audioCtx.destination` and a `MediaStreamAudioDestinationNode` for WebM/MP4 capture.

### 3.6 Unified Co-Focus Neighbors + WebSocket Multiplayer (`@archipelago/focus-relay`)
- **Unified Presence Model:** Both built-in **Simulated Co-Focus Bot Neighbors** (default `2` active on launch so bridges and boats are immediately alive offline) and real **WebSocket Room Peers** (`ws://127.0.0.1:4318/ws`, short codes like `COVE-4821`) populate `ArchipelagoWorldState.neighbors` (up to 6 radial orbit docks around `(0, 0)`).
- **Swaying Bridges & Lantern Boats:** Each docked neighbor automatically links its harbor pier to your home island's facing pier via a sagging catenary rope-and-plank suspension bridge strung with swaying warm lanterns, while tiny lantern sailboats cruise between piers and launch celebratory voyages whenever anyone finishes a task or Pomodoro.
- **Optional Shared Group Pomodoro:** Rooms support toggling `sharedTimer` so co-focusing friends synchronize focus/break countdowns automatically.

### 3.7 React ↔ Imperative Engine Boundary & Tauri v2 Corner Mode
- **Zero 60Hz React State:** `diorama-engine` owns its `requestAnimationFrame` loop; React subscribes only to 1Hz timer ticks and discrete UI events.
- **Studio ↔ Compact Corner Companion (`apps/desktop` + `web-app`):**
  - Switching to `'compact'` mode (`C` hotkey, TopBar pin button, or viewport `<= 440px`) collapses the React HUD into a draggable `360 × 360` glass corner widget (`data-tauri-drag-region`) and tells `diorama-engine` to frame the home island tightly.
  - Inside Tauri v2, `desktopBridge.ts` invokes Rust commands `set_compact_corner_mode` (borderless `always_on_top` corner snap with saved Studio window bounds) and optional privacy-safe `get_system_activity_pulse` (`Win32 GetLastInputInfo` idle check—zero keystroke logging—feeding gentle active-coding warmth & micro-sprouts).

---

## 4. 4-Wave Execution Timeline

1. **Wave 0 (`main`):** Root workspaces, `scripts/worktrees.ps1`, `@archipelago/schema` (types, deterministic blueprint/slot/bathymetry helpers, mocks, 3 Showcase Archipelagos, unit tests), and creation of Wave 1 sibling worktrees.
2. **Wave 1 (4 Concurrent Subagents):**
   - `wt-diorama` (`packages/diorama-engine`): Three.js chamfered voxel engine, GLSL ocean/foam/aurora shaders, 9 prop archetypes, catenary bridges, lantern boats, toybox raycasts, `dev.html`.
   - `wt-audio` (`packages/soundscape`): Pure WebAudio 4-stem synth & nature soundscape, biome instruments, toybox/Pomodoro chimes, `MediaStream` tap, `dev.html`.
   - `wt-relay` (`packages/focus-relay`): Pomodoro/task/growth state machine, `localStorage` persistence, simulated co-focus neighbors, Node `ws` room relay server + resilient client.
   - `wt-webapp` (`packages/web-app`): React 19 + Tailwind v4 Studio & Compact HUD, Pomodoro/Task dock, 4-stem mixer, Archipelago Room drawer, Polaroid PNG & 60fps Video+Audio exporter.
3. **Wave 2 (`main`):** Clean 4-branch merge, unified `npm install`, real engine wiring in `engineFactory.ts`, static web serving in `focus-relay`, and `desktopBridge.ts` Tauri IPC seam.
4. **Wave 3 (2 Concurrent Subagents):**
   - `wt-desktop` (`apps/desktop`): Tauri v2 Windows companion, Always-on-Top Corner Mode controller, Win32 `GetLastInputInfo` activity pulse, system tray, custom icons.
   - `wt-polish` (`packages/*`): Distinct 4-biome geometry/shader nuances, fireflies/petals/aurora polish, keyboard shortcuts (`Space`, `B`, `M`, `T`, `C`, `L`, `R`, `H`, `?`), and 1,000-prop/multi-island leak & FPS benchmarks.
5. **Wave 4 (`main`):** Final merge, full TS + Vitest + Cargo verification, production build, and live visual verification in `cursor-ide-browser`.
