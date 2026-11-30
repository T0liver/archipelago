# Wave 1 · Agent 3 Spec — Focus Engine, Persistence, Co-Focus Bots & WS Relay (`@archipelago/focus-relay`)

## Worktree & Ownership
- **Worktree Path:** `C:\Users\taschner\Codebases\archipelago-worktrees\wt-relay`
- **Branch:** `feat/focus-relay`
- **Owned Directory:** `packages/focus-relay/`
- **Strict Isolation Rule:** Create and modify files **only** inside `packages/focus-relay/`. Do **not** touch root files, `packages/schema/`, or any other package.
- **Windows Shell Rule:** PowerShell 5.1 rejects `&&`. Always chain commands with `$ErrorActionPreference = "Stop"; cmd1; cmd2`.

Read first:
- `docs/ARCHITECTURE.md`
- `docs/CONTRACTS.md`

---

## Mission
Build `@archipelago/focus-relay`: both the **browser-safe `FocusRelayAPI` state controller** (`docs/CONTRACTS.md §5.1`) AND the **Node HTTP + WebSocket Multiplayer Relay Server** (`docs/CONTRACTS.md §5.2` on port `4318`).

Your package powers:
1. **Pomodoro & Deep-Work Timer** + optional **Shared Room Timer Sync**
2. **Task Checklist -> Landmark Growth** (stamping task provenance onto every sprouted cottage/windmill/shrine/lighthouse!)
3. **Hybrid Continuous Growth + Desktop Activity Pulse Accumulator + Instant Time-Lapse Bloom**
4. **Local Persistence (`localStorage`)** for the user's **Home Island**, tasks, and streak—while allowing instant non-destructive switching to **Showcase Presets** and **Sandbox Seeds**
5. **Simulated Co-Focus Neighbor Islands** (default `2` cozy companions active on launch so bridges and lantern boats work immediately offline!) seamlessly blended with **Live WebSocket Room Peers** (`COVE-XXXX` room codes)

---

## Package Structure (`packages/focus-relay/`)
```text
packages/focus-relay/
├── package.json              # browser entry "." -> ./src/index.ts, node server script -> ./src/cli.ts; deps: ws, @archipelago/schema
├── tsconfig.json
├── src/
│   ├── index.ts              # Browser-safe exports ONLY: createFocusRelay(options?): FocusRelayAPI (NEVER import 'ws' or 'node:http' here!)
│   ├── FocusRelayClient.ts   # Implements FocusRelayAPI: timer, tasks, growth, persistence, bots + browser WebSocket sync
│   ├── persistence.ts        # Safe localStorage load/save (with in-memory fallback for Node/Vitest)
│   ├── simulatedNeighbors.ts # Deterministic cozy co-focus bot islands ("Mika's Cove", "Soren's Atoll", etc.) + bridge/boat builder
│   ├── bridgeBuilder.ts      # Selects optimal facing 'shore_pier' slots between homeIsland & each docked neighbor
│   ├── server.ts             # Node HTTP (:4318 /api/health) + ws WebSocket room coordinator (used by CLI & tests)
│   └── cli.ts                # Starts relay server on port 4318 (or PORT env var)
└── test/
    ├── focusGrowth.test.ts   # Tests Pomodoro transitions, task->landmark provenance, persistence & timelapse
    └── wsRelay.test.ts       # Spawns real local server on ephemeral port & tests 2-peer room join, bridges, boats & timer sync!
```

> **CRITICAL BROWSER BUNDLING RULE:** `src/index.ts` is imported by Vite inside `packages/web-app`. It must use standard `globalThis.WebSocket` and `globalThis.localStorage`—**never** import `node:http`, `node:fs`, or `ws` from `src/index.ts`! Keep Node server code strictly in `src/server.ts` and `src/cli.ts`.

---

## Core Functional Requirements

### 1. Hybrid Island Growth & Task Provenance (`FocusRelayClient.ts`)
- **Micro-Sprouts:** Every `180` elapsed focus seconds (3 minutes of running focus timer), automatically sprout a `'micro'` prop on `homeIsland` (`provenance: { source: 'micro_focus', label: activeTask ? 'Focusing: ' + activeTask.title : 'Deep Focus Flow' }`) when `mode === 'home'` or `'sandbox'`.
- **Desktop Activity Pulse:** When `desktopPulseEnabled === true`, every `recordDesktopActivityPulse(true)` increments a pulse counter (`60` active 5-second pulses = 5 minutes of active coding -> sprouts a `'micro'` prop with `source: 'activity_pulse'`, even if the Pomodoro timer is idle!).
- **Milestone Landmarks:**
  - Marking an incomplete task as completed (`toggleTaskComplete`) increments `completedTasks`, sprouts a `'landmark'` prop (`cottage`, `windmill`, `shrine`, or `lighthouse`) with `provenance: { source: 'task_complete', label: 'Task: ' + task.title }`, stores `sproutedPropId` on the task, fires `onMilestone('task_complete', ...)`, and launches a `'celebration_lantern'` boat if any bridge is docked!
  - Finishing a Focus phase (`remainingSeconds` reaches `0`) increments `completedPomodoros` & `streakCount`, sprouts a `'landmark'` prop (`source: 'pomodoro_complete'`), launches a `'celebration_lantern'` boat, transitions to `'break'` phase, and fires `onMilestone('focus_complete', ...)`.
- **Instant Time-Lapse Bloom (`triggerTimelapseBloom(count = 10)`):** Schedules `count` staggered sprouts (`~280ms` apart, mixing ~70% `'micro'` and ~30% `'landmark'`) plus a celebratory lantern boat so users can experience rapid island evolution with one click!

### 2. Persistent Home Island + Showcase + Sandbox Modes (`persistence.ts`)
- Persist `homeIsland`, `tasks` (seed with 3 friendly starter tasks on first boot, e.g., *"Take a deep breath & start a focus block"*, *"Ship today's main milestone"*, *"Send a lantern boat across the cove"*), `mood`, `streakCount`, and durations under `archipelago.state.v1`.
- Switching to `loadShowcasePreset(presetId)` sets `mode = 'showcase'` and displays that preset's lush multi-island world without overwriting the saved `homeIsland`.
- Calling `rollSandboxIsland(...)` sets `mode = 'sandbox'` with a fresh seed/biome.
- Calling `switchToHomeIsland()` restores `mode = 'home'` and the persisted `homeIsland` immediately.

### 3. Simulated Co-Focus Neighbors & Automatic Pier Bridges (`simulatedNeighbors.ts` + `bridgeBuilder.ts`)
- Default `simulatedNeighborCount = 2` (clamped `0..4`). Provide 4 distinct charming companion personas (*"Mika's Sakura Cove"*, *"Soren's Fjord Keep"*, *"Koa's Coral Atoll"*, *"Linnea's Pine Point"*) with realistic cozy dev/art status labels.
- Combine live WebSocket room peers (taking priority on docks `0..5`) + up to `simulatedNeighborCount` simulated neighbors in remaining docks (max 6 total neighbors).
- **`bridgeBuilder.ts`:** For every docked neighbor at `dockIndex`, pick the `'shore_pier'` slot on `homeIsland` whose `outwardAngleRad` best faces `dockIndex`, and the neighbor's `'shore_pier'` slot facing back toward `(0, 0)` (auto-ensuring both islands have a `'pier'` prop on those slots if not yet present!), emitting a `BridgeLink` (`buildProgress` animating smoothly `0 -> 1` on newly docked neighbors) and periodic `'ambient_sail'` `BoatTransit`s every ~18 seconds!

### 4. Node WebSocket Room Server (`server.ts`)
- Lightweight HTTP + `ws` server (`createRelayServer({ port, staticDir? })` so Wave 2 can optionally pass `packages/web-app/dist`!):
  - `GET /api/health` with CORS headers `*`.
  - `ws://.../ws` managing rooms keyed by uppercase `COVE-XXXX` codes, broadcasting `room_peers_updated`, `boat_dispatched`, and `timer_synced`, and cleaning up disconnected sockets automatically.

---

## Verification Gate
1. `npm --workspace @archipelago/focus-relay run typecheck` passes with 0 errors.
2. `npm --workspace @archipelago/focus-relay test` passes both `focusGrowth.test.ts` and `wsRelay.test.ts` (real 2-client WebSocket room test).
3. `npm --workspace @archipelago/focus-relay run build` (or typecheck + Node import check) succeeds cleanly.
4. Commit all work cleanly on `feat/focus-relay`.
