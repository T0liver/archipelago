# Wave 3 · Agent 5 Spec — Tauri v2 Desktop Corner Companion (`apps/desktop`)

## Worktree & Ownership
- **Worktree Path:** `C:\Users\taschner\Codebases\archipelago-worktrees\wt-desktop`
- **Branch:** `feat/desktop`
- **Owned Directory:** `apps/desktop/`
- **Strict Isolation Rule:** Create and modify files **only** inside `apps/desktop/`. Do **not** touch any file inside `packages/` or root `package.json` so your branch merges with zero conflicts alongside `feat/polish` (`wt-polish`). Note that `packages/web-app/src/services/desktopBridge.ts` already invokes `set_compact_corner_mode` and `get_system_activity_pulse`!
- **Windows Shell Rule:** PowerShell 5.1 rejects `&&`. Always chain commands with `$ErrorActionPreference = "Stop"; cmd1; cmd2`.

Read first:
- `docs/ARCHITECTURE.md`
- `docs/CONTRACTS.md`
- `docs/agents/wave2-integration.md`

---

## Mission
Build `apps/desktop`: a lightweight (`~8–12 MB`) native Windows desktop companion powered by **Tauri v2** that runs Archipelago both as a rich **1400 × 880 Studio Diorama** and as a borderless, **Always-on-Top `360 × 360` Compact Corner Companion** floating gently in the corner of your screen while you code—plus a privacy-safe Win32 idle/activity heartbeat (`GetLastInputInfo`) and system tray controls.

---

## Directory Structure (`apps/desktop/`)
```text
apps/desktop/
├── package.json              # "@archipelago/desktop", scripts: dev, build, typecheck (runs cargo check!)
├── scripts/
│   └── generateIcons.mjs     # Deterministic PNG + valid multi-size Windows .ico generator for cozy island icon
└── src-tauri/
    ├── Cargo.toml            # tauri v2 (with tray-icon feature), serde, serde_json, windows-sys (Win32_UI_Input_KeyboardAndMouse, Win32_System_SystemInformation)
    ├── build.rs
    ├── tauri.conf.json       # devUrl: http://localhost:5173, frontendDist: ../../../packages/web-app/dist, backgroundColor: "#07131c"
    ├── capabilities/
    │   └── default.json      # core:default, core:window:allow-start-dragging, etc.
    ├── icons/                # icon.ico, icon.png, 32x32.png, 128x128.png, 128x128@2x.png
    └── src/
        ├── main.rs           # Tauri builder, system tray ("Toggle Corner Mode", "Show Studio", "Quit"), state registration
        └── commands.rs       # set_compact_corner_mode + get_system_activity_pulse (+ unit tests)
```

---

## Core Technical Requirements

### 1. Exact Tauri IPC Commands (`commands.rs`)
Implement both commands matching `docs/CONTRACTS.md §6`:
1. **`#[tauri::command] pub fn set_compact_corner_mode(window: tauri::WebviewWindow, state: tauri::State<'_, WindowModeState>, compact: bool, corner: Option<String>) -> Result<(), String>`**
   - Maintain a `Mutex<SavedStudioBounds>` in managed state (`outer_position`, `inner_size`, `maximized`).
   - Entering `compact = true`:
     - Save current Studio size/position if not already in compact mode.
     - Unmaximize if maximized, call `window.set_decorations(false)`, `window.set_always_on_top(true)`, `window.set_resizable(false)`, and `window.set_size(LogicalSize::new(360.0, 360.0))`.
     - Compute target corner position from `window.current_monitor()` (converting `LogicalSize(360, 360)` with `scale_factor()` and inset `20px` from monitor edges for `'bottom_right'` default, `'bottom_left'`, `'top_right'`, `'top_left'`) and place with `window.set_position(...)`.
   - Exiting `compact = false`:
     - Call `window.set_always_on_top(false)`, `window.set_decorations(true)`, `window.set_resizable(true)`, and restore saved Studio size & position (defaulting to centered `1400 × 880`, min `340 × 340`).
2. **`#[tauri::command] pub fn get_system_activity_pulse() -> Result<ActivityPulseResponse, String>`**
   - Returns `{ "idleSeconds": f64, "isActive": bool }` (`#[serde(rename_all = "camelCase")]`).
   - On `#[cfg(windows)]`: call Win32 `GetLastInputInfo` + `GetTickCount` (`wrapping_sub` safe!) to compute `idle_ms / 1000.0` with **zero hooks, zero keylogging, zero window inspection**; `isActive = idle_seconds < 15.0`.
   - On `#[cfg(not(windows))]`: return safe fallback `{ idle_seconds: 0.0, is_active: true }`.

### 2. Window Polish, Drag Support & Icons (`tauri.conf.json` + `capabilities/default.json`)
- Set window `"backgroundColor": "#07131c"` in `tauri.conf.json` so startup never flashes white.
- Enable `"core:window:allow-start-dragging"` in `capabilities/default.json` so `data-tauri-drag-region` inside `CompactCornerHud.tsx` drags the borderless corner companion smoothly on Windows!
- Generate crisp procedural island/lantern `.png` and valid `.ico` icons in `src-tauri/icons/` so `cargo check` and `cargo test` succeed cleanly out of the box.
- Add `"typecheck": "cargo check --manifest-path src-tauri/Cargo.toml"` to `apps/desktop/package.json` so root `npm run typecheck` automatically verifies the Rust crate!

---

## Verification Gate
1. `cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml` compiles with 0 errors and 0 warnings.
2. `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml` passes Rust unit tests (corner coordinate math + Win32 `get_system_activity_pulse` smoke test).
3. Commit all work cleanly on `feat/desktop`.
