# Wave 1 · Agent 4 Spec — Cozy Studio & Compact HUD, Mixer & Postcard/Video Exporter (`@archipelago/web-app`)

## Worktree & Ownership
- **Worktree Path:** `C:\Users\taschner\Codebases\archipelago-worktrees\wt-webapp`
- **Branch:** `feat/web-app`
- **Owned Directory:** `packages/web-app/`
- **Strict Isolation Rule:** Create and modify files **only** inside `packages/web-app/`. Do **not** touch root files, `packages/schema/`, or any other package.
- **Windows Shell Rule:** PowerShell 5.1 rejects `&&`. Always chain commands with `$ErrorActionPreference = "Stop"; cmd1; cmd2`.

Read first:
- `docs/ARCHITECTURE.md`
- `docs/CONTRACTS.md`

---

## Mission
Build `@archipelago/web-app`: a warm, tactile, Studio-Ghibli-meets-Townscaper React 19 + Tailwind CSS v4 frontend orchestrating `DioramaEngineAPI`, `SoundscapeAPI`, and `FocusRelayAPI` (wired to `@archipelago/schema` mocks in `src/services/engineFactory.ts` during Wave 1 so Wave 2 integration is a clean 3-import swap!).

Deliver:
1. Full-bleed interactive 3D canvas host with **zero 60Hz React re-renders**
2. **Dual Adaptive Layout:**
   - **Full Studio Mode:** Cozy translucent glassmorphic Top Bar (Home / Showcase / Seed Sandbox switcher, 4 Biome pills, 4 Mood pills, Camera preset switcher, Archipelago Room badge, Export button, Corner Mode toggle) + Bottom Focus Dock (Pomodoro countdown ring, Play/Pause/Skip, **1-Click Time-Lapse Bloom** button, Task Checklist drawer with provenance jump, 4-Stem Soundscape Mixer popover)
   - **Compact Corner Companion Mode (`360 × 360` or toggled via button/`C`):** Draggable (`data-tauri-drag-region`) borderless floating widget layout with clean mini timer pill and hover-to-reveal quick controls
3. **Multiplayer Archipelago & Neighbor Drawer:** Live Room Code create/join (`COVE-XXXX`), copy code button, Shared Pomodoro toggle, Simulated Co-Focus Neighbors slider (`0..4`), click-to-visit neighbor island cards, and **"Send Lantern Boat"** button
4. **Hover Provenance Pill & Toast Celebrations:** Crisp floating tooltip showing which task/focus block sprouted a hovered cottage, windmill, shrine, or lighthouse
5. **Postcard PNG & 60fps Video+Audio Loop Exporter:** Framed Polaroid archival PNG download AND 60fps composited WebM/MP4 + generative WebAudio loop recorder

---

## Package Structure (`packages/web-app/`)
```text
packages/web-app/
├── package.json              # React 19, react-dom, tailwindcss v4 (@tailwindcss/vite), lucide-react, @archipelago/schema
├── tsconfig.json
├── index.html
├── vite.config.ts
├── src/
│   ├── main.tsx
│   ├── App.tsx
│   ├── styles.css            # Tailwind v4 + warm frosted-glass aesthetic & drag-region utilities
│   ├── services/
│   │   ├── engineFactory.ts  # SINGLE seam file returning mock Diorama, Soundscape & FocusRelay in Wave 1
│   │   ├── desktopBridge.ts  # Safe stub/detector for window.__TAURI_INTERNALS__ (ready for Wave 2/3)
│   │   └── exporter.ts       # Polaroid Postcard PNG renderer + 60fps Canvas+WebAudio MediaRecorder
│   ├── components/
│   │   ├── StageCanvas.tsx   # Imperative canvas mount, ResizeObserver, pointer & audio-unlock wiring
│   │   ├── TopStudioBar.tsx  # Island mode/preset/seed selector, Biome & Mood pickers, Camera, Room, Export, Corner pin
│   │   ├── FocusDock.tsx     # Pomodoro ring, durations, Play/Pause, Time-Lapse Bloom, Task & Mixer toggles
│   │   ├── TaskDrawer.tsx    # Add/complete tasks + badge showing sprouted landmark & click-to-highlight
│   │   ├── SoundMixerPopover.tsx # Master + 4 cozy stem sliders (Melody, Ocean, Rain/Wind, Warmth) + Mute
│   │   ├── ArchipelagoDrawer.tsx # WS Room create/join, Shared Timer, Bot Neighbor count (0..4), Send Boat, Peer list
│   │   ├── CompactCornerHud.tsx  # Minimalist 360x360 Always-on-Top companion overlay with drag handle
│   │   ├── ProvenanceTooltip.tsx # Floating hover pill displaying PropKind + Provenance label
│   │   └── ExportModal.tsx       # Live Polaroid preview, Download Postcard PNG, Record 10s Cozy Video Loop
└── test/
    └── exporterAndHud.test.ts    # Unit tests for Polaroid metadata formatting, time formatting & desktopBridge fallback
```

---

## Core Product & UX Requirements

### 1. Single Seam Adapter (`src/services/engineFactory.ts`)
Isolate all three subsystem instantiations in `src/services/engineFactory.ts` so no UI component imports mock implementations directly:
```ts
import {
  createMockDioramaEngine,
  createMockSoundscape,
  createMockFocusRelay,
  type DioramaEngineAPI,
  type SoundscapeAPI,
  type FocusRelayAPI,
} from '@archipelago/schema';

export function instantiateDioramaEngine(): DioramaEngineAPI {
  return createMockDioramaEngine();
}
export function instantiateSoundscape(): SoundscapeAPI {
  return createMockSoundscape();
}
export function instantiateFocusRelay(): FocusRelayAPI {
  return createMockFocusRelay();
}
```

### 2. Seamless Engine ↔ Soundscape ↔ Relay Choreography
- On first user click anywhere on the stage or HUD: call `soundscape.unlock()` and `soundscape.setPlaying(true)`.
- Whenever `focusRelay` emits `onSnapshot(snap)`:
  - Push `snap.world` to `dioramaEngine.setWorldState(snap.world)` and `dioramaEngine.setMood(snap.world.mood)`.
  - Compute `floraCount` (`tree` + `shrub_flower`) and `landmarkCount` (`cottage` + `windmill` + `shrine` + `lighthouse`) and call `soundscape.updateWorldContext(...)`.
- Whenever `focusRelay` emits `onPropSprouted`: call `soundscape.triggerToyboxCue('prop_sprout')`.
- Whenever `focusRelay` emits `onMilestone(kind, msg)`: call `soundscape.triggerMilestoneCue(kind)` and show a gentle non-blocking cozy toast banner.
- Whenever `dioramaEngine` emits `onPropClick(_id, _prop, cue)` or `onWaterClick`: call `soundscape.triggerToyboxCue(cue)` or `soundscape.triggerToyboxCue('water_plop')`!

### 3. Framed Polaroid Postcard & 60fps Loop Recorder (`exporter.ts`)
- **Polaroid Postcard PNG:** Draws the live WebGL canvas onto an offscreen high-res 2D canvas surrounded by a warm cream archival border (`#faf6ee`) with crisp typography along the bottom margin: Island Name, Biome · Mood badge, Focus Minutes / Completed Tasks stamp, and `SEED #...`, downloading `archipelago-<slug>.png`.
- **10s Cozy Loop Video + Audio (`MediaRecorder`):** Composites the live WebGL canvas + subtle bottom-left translucent island title watermark at 60fps (`captureStream(60)`) muxed with `soundscape.getAudioCaptureStream()`, probing `video/mp4;codecs=avc1.42E01E,mp4a.40.2` -> `video/webm;codecs=vp9,opus` -> `video/webm`.

### 4. Aesthetic Craft
- Warm oceanic dark glass (`bg-slate-950/65 backdrop-blur-xl border-white/12 text-stone-100`) with warm amber/gold (`#f59e0b`), sage emerald (`#34d399`), and sakura coral accents—cozy, calm, and legible across all 4 sky moods without SaaS clutter.

---

## Verification Gate
1. `npm --workspace @archipelago/web-app run typecheck` passes with 0 errors.
2. `npm --workspace @archipelago/web-app test` passes unit tests.
3. `npm --workspace @archipelago/web-app run build` produces a clean production bundle in `packages/web-app/dist`.
4. Commit all work cleanly on `feat/web-app`.
