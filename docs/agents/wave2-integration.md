# Wave 2 Spec — 4-Branch Integration, Real Engine Wiring & Tauri Desktop Seam

## Workspace & Branch
- **Workspace:** Main repository (`C:\Users\taschner\Codebases\archipelago`)
- **Branch:** `main`
- **Prerequisite:** All 4 Wave 1 branches (`feat/diorama-engine`, `feat/soundscape`, `feat/focus-relay`, `feat/web-app`) have passed their individual verification gates and committed cleanly.
- **Windows Shell Rule:** PowerShell 5.1 rejects `&&`. Always chain commands with `$ErrorActionPreference = "Stop"; cmd1; cmd2`.

Read first:
- `docs/ARCHITECTURE.md`
- `docs/CONTRACTS.md`

---

## Integration Checklist

### 1. Clean 4-Way Worktree Merge
1. Run `powershell -ExecutionPolicy Bypass -File .\scripts\worktrees.ps1 merge-wave1`.
2. Verify zero source file conflicts across `packages/diorama-engine`, `packages/soundscape`, `packages/focus-relay`, and `packages/web-app`, and regenerate the unified root `package-lock.json` via `npm install`.

### 2. Wire Real Engines in `packages/web-app`
1. Add workspace dependencies to `packages/web-app/package.json`:
   - `"@archipelago/diorama-engine": "*"`
   - `"@archipelago/soundscape": "*"`
   - `"@archipelago/focus-relay": "*"`
2. Update `packages/web-app/src/services/engineFactory.ts` to instantiate the real `createDioramaEngine()`, `createSoundscape()`, and `createFocusRelay()`.

### 3. Finalize Tauri v2 Desktop IPC Seam (`packages/web-app/src/services/desktopBridge.ts`)
Verify that `desktopBridge.ts` cleanly wraps `window.__TAURI_INTERNALS__` matching `docs/CONTRACTS.md §6`:
- `isDesktopApp(): boolean`
- `setDesktopCompactCornerMode(compact: boolean, corner?: 'bottom_right' | 'bottom_left' | 'top_right' | 'top_left'): Promise<void>` (no-op fallback in browser)
- `pollDesktopActivityPulse(): Promise<{ idleSeconds: number; isActive: boolean } | null>` (when `desktopPulseEnabled` is toggled on in Tauri, `App.tsx` polls every `5000ms` and feeds `focusRelay.recordDesktopActivityPulse(res.isActive)`!)

Completing this seam on `main` in Wave 2 guarantees **Agent 5 (`wt-desktop`)** in Wave 3 never has to edit `packages/web-app/`!

### 4. Static Bundle Serving in `packages/focus-relay`
Ensure `packages/focus-relay/src/cli.ts` automatically serves `packages/web-app/dist` when built so `npm run relay` hosts both the full web app AND the live WebSocket multiplayer relay on `http://127.0.0.1:4318`.

---

## Wave 2 Verification Gate
1. `npm run typecheck` passes across all workspaces with 0 errors.
2. `npm test` passes across all workspaces (`schema`, `diorama-engine`, `soundscape`, `focus-relay`, `web-app`).
3. `npm run build` succeeds cleanly across all workspaces.
4. Commit Wave 2 integration on `main` and run `.\scripts\worktrees.ps1 setup-wave3`.
