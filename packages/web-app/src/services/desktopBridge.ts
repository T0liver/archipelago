export type CornerSnapPosition =
  | 'bottom_right'
  | 'bottom_left'
  | 'top_right'
  | 'top_left';

export interface DesktopActivityPulse {
  idleSeconds: number;
  isActive: boolean;
}

interface TauriInternalsLike {
  invoke?: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

function getTauriInvoke(): TauriInternalsLike['invoke'] | undefined {
  if (typeof globalThis === 'undefined') return undefined;
  const win = (globalThis as { window?: { __TAURI_INTERNALS__?: TauriInternalsLike } }).window;
  const invoke = win?.__TAURI_INTERNALS__?.invoke;
  return typeof invoke === 'function' ? invoke.bind(win?.__TAURI_INTERNALS__) : undefined;
}

/**
 * Returns true when running inside the Tauri v2 desktop companion shell.
 */
export function isDesktopApp(): boolean {
  return Boolean(getTauriInvoke());
}

/**
 * Invokes Tauri v2 `set_compact_corner_mode` when available; gracefully resolves false in standard browsers.
 */
export async function setDesktopCompactCornerMode(
  compact: boolean,
  corner: CornerSnapPosition = 'bottom_right'
): Promise<boolean> {
  const invoke = getTauriInvoke();
  if (!invoke) return false;

  try {
    await invoke('set_compact_corner_mode', { compact, corner });
    return true;
  } catch {
    return false;
  }
}

/**
 * Polls privacy-safe Tauri v2 `get_system_activity_pulse` (`Win32 GetLastInputInfo`).
 * Returns null in standard web browsers or if the native command is unavailable.
 */
export async function pollDesktopActivityPulse(): Promise<DesktopActivityPulse | null> {
  const invoke = getTauriInvoke();
  if (!invoke) return null;

  try {
    const res = await invoke<DesktopActivityPulse>('get_system_activity_pulse', {});
    if (
      res &&
      typeof res.idleSeconds === 'number' &&
      typeof res.isActive === 'boolean'
    ) {
      return {
        idleSeconds: Math.max(0, res.idleSeconds),
        isActive: res.isActive,
      };
    }
    return null;
  } catch {
    return null;
  }
}
