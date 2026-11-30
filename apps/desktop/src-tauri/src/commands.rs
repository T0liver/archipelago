use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{LogicalSize, PhysicalPosition, PhysicalSize, Position, Size, WebviewWindow};

pub const COMPACT_LOGICAL_SIZE: f64 = 360.0;
pub const STUDIO_DEFAULT_WIDTH: f64 = 1400.0;
pub const STUDIO_DEFAULT_HEIGHT: f64 = 880.0;
pub const CORNER_INSET_LOGICAL_PX: f64 = 20.0;
pub const ACTIVE_IDLE_THRESHOLD_SECONDS: f64 = 15.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CornerSnap {
    BottomRight,
    BottomLeft,
    TopRight,
    TopLeft,
}

impl CornerSnap {
    pub fn from_option_str(raw: Option<&str>) -> Self {
        match raw.map(str::trim) {
            Some("bottom_left") => Self::BottomLeft,
            Some("top_right") => Self::TopRight,
            Some("top_left") => Self::TopLeft,
            Some("bottom_right") | None | Some(_) => Self::BottomRight,
        }
    }
}

#[derive(Debug, Clone)]
pub struct SavedStudioBounds {
    pub position: Option<PhysicalPosition<i32>>,
    pub size: Option<PhysicalSize<u32>>,
    pub maximized: bool,
    pub is_compact: bool,
    pub corner: CornerSnap,
}

impl Default for SavedStudioBounds {
    fn default() -> Self {
        Self {
            position: None,
            size: None,
            maximized: false,
            is_compact: false,
            corner: CornerSnap::BottomRight,
        }
    }
}

#[derive(Default)]
pub struct WindowModeState(pub Mutex<SavedStudioBounds>);

impl WindowModeState {
    pub fn is_compact(&self) -> bool {
        self.0.lock().map(|guard| guard.is_compact).unwrap_or(false)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ActivityPulseResponse {
    pub idle_seconds: f64,
    pub is_active: bool,
}

/// Computes the exact physical pixel position for the `360 x 360` logical-px
/// Corner Companion inset `20` logical px from the monitor work-area / bounds edges.
pub fn compute_corner_position(
    monitor_origin: PhysicalPosition<i32>,
    monitor_size: PhysicalSize<u32>,
    scale_factor: f64,
    corner: CornerSnap,
) -> PhysicalPosition<i32> {
    let safe_scale = if scale_factor.is_finite() && scale_factor > 0.0 {
        scale_factor
    } else {
        1.0
    };

    let widget_w = (COMPACT_LOGICAL_SIZE * safe_scale).round() as i32;
    let widget_h = (COMPACT_LOGICAL_SIZE * safe_scale).round() as i32;
    let inset = (CORNER_INSET_LOGICAL_PX * safe_scale).round() as i32;

    let mon_w = monitor_size.width as i32;
    let mon_h = monitor_size.height as i32;

    let x = match corner {
        CornerSnap::TopLeft | CornerSnap::BottomLeft => monitor_origin.x + inset,
        CornerSnap::TopRight | CornerSnap::BottomRight => {
            monitor_origin.x + (mon_w - widget_w - inset).max(inset)
        }
    };

    let y = match corner {
        CornerSnap::TopLeft | CornerSnap::TopRight => monitor_origin.y + inset,
        CornerSnap::BottomLeft | CornerSnap::BottomRight => {
            monitor_origin.y + (mon_h - widget_h - inset).max(inset)
        }
    };

    PhysicalPosition::new(x, y)
}

/// Converts raw Win32 32-bit millisecond ticks into an `ActivityPulseResponse`,
/// safely handling `GetTickCount` 49.7-day wraparound and minor SMP tick skew.
pub fn activity_pulse_from_ticks(tick_now: u32, last_input_tick: u32) -> ActivityPulseResponse {
    let raw_delta_ms = tick_now.wrapping_sub(last_input_tick);
    // Guard against 1-2ms SMP scheduling skew where `last_input_tick` appears slightly ahead of `tick_now`
    let safe_idle_ms = if raw_delta_ms > 0x7fff_ffff {
        0
    } else {
        raw_delta_ms
    };
    let idle_seconds = f64::from(safe_idle_ms) / 1000.0;
    ActivityPulseResponse {
        idle_seconds,
        is_active: idle_seconds < ACTIVE_IDLE_THRESHOLD_SECONDS,
    }
}

pub fn apply_compact_corner_mode(
    window: &WebviewWindow,
    state: &WindowModeState,
    compact: bool,
    corner: Option<&str>,
) -> Result<(), String> {
    if compact {
        let was_maximized = window.is_maximized().unwrap_or(false);
        let current_pos = window.outer_position().ok();
        let current_size = window.inner_size().ok();

        let target_corner = {
            let mut guard = state
                .0
                .lock()
                .map_err(|_| "Failed to lock WindowModeState".to_string())?;

            if !guard.is_compact {
                guard.maximized = was_maximized;
                if !was_maximized {
                    if let Some(size) = current_size {
                        // Only capture bounds that look like Full Studio (avoid clobbering with compact dimensions)
                        if size.width > 440 && size.height > 440 {
                            guard.size = Some(size);
                            guard.position = current_pos;
                        }
                    }
                }
                guard.is_compact = true;
            }

            if corner.is_some() {
                guard.corner = CornerSnap::from_option_str(corner);
            }
            guard.corner
        };

        if was_maximized {
            window.unmaximize().map_err(|e| e.to_string())?;
        }

        window.set_decorations(false).map_err(|e| e.to_string())?;
        window.set_always_on_top(true).map_err(|e| e.to_string())?;
        window
            .set_size(Size::Logical(LogicalSize::new(
                COMPACT_LOGICAL_SIZE,
                COMPACT_LOGICAL_SIZE,
            )))
            .map_err(|e| e.to_string())?;
        window.set_resizable(false).map_err(|e| e.to_string())?;

        let monitor = window
            .current_monitor()
            .map_err(|e| e.to_string())?
            .or(window.primary_monitor().map_err(|e| e.to_string())?);

        if let Some(mon) = monitor {
            let work_area = mon.work_area();
            let pos = compute_corner_position(
                work_area.position,
                work_area.size,
                mon.scale_factor(),
                target_corner,
            );
            window
                .set_position(Position::Physical(pos))
                .map_err(|e| e.to_string())?;
        }
    } else {
        let (saved_pos, saved_size, saved_maximized) = {
            let mut guard = state
                .0
                .lock()
                .map_err(|_| "Failed to lock WindowModeState".to_string())?;
            guard.is_compact = false;
            (guard.position, guard.size, guard.maximized)
        };

        window.set_always_on_top(false).map_err(|e| e.to_string())?;
        window.set_decorations(true).map_err(|e| e.to_string())?;
        window.set_resizable(true).map_err(|e| e.to_string())?;

        if let (Some(size), Some(pos)) = (saved_size, saved_pos) {
            window
                .set_size(Size::Physical(size))
                .map_err(|e| e.to_string())?;
            window
                .set_position(Position::Physical(pos))
                .map_err(|e| e.to_string())?;
        } else {
            window
                .set_size(Size::Logical(LogicalSize::new(
                    STUDIO_DEFAULT_WIDTH,
                    STUDIO_DEFAULT_HEIGHT,
                )))
                .map_err(|e| e.to_string())?;
            let _ = window.center();
        }

        if saved_maximized {
            let _ = window.maximize();
        }
    }

    Ok(())
}

#[tauri::command]
pub fn set_compact_corner_mode(
    window: WebviewWindow,
    state: tauri::State<'_, WindowModeState>,
    compact: bool,
    corner: Option<String>,
) -> Result<(), String> {
    apply_compact_corner_mode(&window, &state, compact, corner.as_deref())
}

#[tauri::command]
pub fn get_system_activity_pulse() -> Result<ActivityPulseResponse, String> {
    #[cfg(windows)]
    {
        use std::mem::size_of;
        use windows_sys::Win32::System::SystemInformation::GetTickCount;
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};

        let mut lii = LASTINPUTINFO {
            cbSize: size_of::<LASTINPUTINFO>() as u32,
            dwTime: 0,
        };

        // SAFETY: `lii` is stack-allocated and properly initialized with `cbSize`.
        // `GetLastInputInfo` reads only the global idle tick counter—zero input hooks or keystroke inspection.
        let ok = unsafe { GetLastInputInfo(&mut lii as *mut LASTINPUTINFO) };
        if ok == 0 {
            return Err("Win32 GetLastInputInfo failed".to_string());
        }

        // SAFETY: `GetTickCount` is a pure read of the 32-bit OS millisecond tick counter.
        let tick_now = unsafe { GetTickCount() };
        Ok(activity_pulse_from_ticks(tick_now, lii.dwTime))
    }

    #[cfg(not(windows))]
    {
        Ok(ActivityPulseResponse {
            idle_seconds: 0.0,
            is_active: true,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_all_four_corners_across_dpi_scales() {
        let origin = PhysicalPosition::new(0, 0);
        let size = PhysicalSize::new(3840, 2160);

        for &scale in &[1.0_f64, 1.25_f64, 1.5_f64, 2.0_f64] {
            let expected_w = (360.0 * scale).round() as i32;
            let expected_h = (360.0 * scale).round() as i32;
            let expected_inset = (20.0 * scale).round() as i32;

            let tl = compute_corner_position(origin, size, scale, CornerSnap::TopLeft);
            assert_eq!(tl, PhysicalPosition::new(expected_inset, expected_inset));

            let tr = compute_corner_position(origin, size, scale, CornerSnap::TopRight);
            assert_eq!(
                tr,
                PhysicalPosition::new(3840 - expected_w - expected_inset, expected_inset)
            );

            let bl = compute_corner_position(origin, size, scale, CornerSnap::BottomLeft);
            assert_eq!(
                bl,
                PhysicalPosition::new(expected_inset, 2160 - expected_h - expected_inset)
            );

            let br = compute_corner_position(origin, size, scale, CornerSnap::BottomRight);
            assert_eq!(
                br,
                PhysicalPosition::new(
                    3840 - expected_w - expected_inset,
                    2160 - expected_h - expected_inset
                )
            );
        }
    }

    #[test]
    fn supports_secondary_monitors_with_negative_origins() {
        let left_monitor_origin = PhysicalPosition::new(-1920, 40);
        let left_monitor_work_area = PhysicalSize::new(1920, 1040);

        let br = compute_corner_position(
            left_monitor_origin,
            left_monitor_work_area,
            1.0,
            CornerSnap::BottomRight,
        );
        assert_eq!(br, PhysicalPosition::new(-1920 + 1920 - 360 - 20, 40 + 1040 - 360 - 20));

        let tl = compute_corner_position(
            left_monitor_origin,
            left_monitor_work_area,
            1.5,
            CornerSnap::TopLeft,
        );
        assert_eq!(tl, PhysicalPosition::new(-1920 + 30, 40 + 30));
    }

    #[test]
    fn parses_corner_snap_options_with_safe_default() {
        assert_eq!(
            CornerSnap::from_option_str(Some("bottom_right")),
            CornerSnap::BottomRight
        );
        assert_eq!(
            CornerSnap::from_option_str(Some("bottom_left")),
            CornerSnap::BottomLeft
        );
        assert_eq!(
            CornerSnap::from_option_str(Some("top_right")),
            CornerSnap::TopRight
        );
        assert_eq!(
            CornerSnap::from_option_str(Some("top_left")),
            CornerSnap::TopLeft
        );
        assert_eq!(CornerSnap::from_option_str(None), CornerSnap::BottomRight);
        assert_eq!(
            CornerSnap::from_option_str(Some("unexpected")),
            CornerSnap::BottomRight
        );
    }

    #[test]
    fn handles_tick_wraparound_and_idle_threshold() {
        // Active right across 32-bit GetTickCount rollover
        let wrapped = activity_pulse_from_ticks(2_500, u32::MAX - 1_499);
        assert!((wrapped.idle_seconds - 4.0).abs() < 0.005);
        assert!(wrapped.is_active);

        // Idle at >= 15.0 seconds
        let idle = activity_pulse_from_ticks(50_000, 35_000);
        assert_eq!(idle.idle_seconds, 15.0);
        assert!(!idle.is_active);

        // Minor SMP skew clamps cleanly to 0.0s active
        let skew = activity_pulse_from_ticks(10_000, 10_002);
        assert_eq!(skew.idle_seconds, 0.0);
        assert!(skew.is_active);
    }

    #[test]
    fn serializes_activity_pulse_with_camel_case_keys() {
        let sample = ActivityPulseResponse {
            idle_seconds: 3.25,
            is_active: true,
        };
        let json = serde_json::to_value(&sample).expect("serialize ActivityPulseResponse");
        assert_eq!(json["idleSeconds"], serde_json::json!(3.25));
        assert_eq!(json["isActive"], serde_json::json!(true));
    }

    #[test]
    fn get_system_activity_pulse_returns_valid_reading() {
        let pulse = get_system_activity_pulse().expect("Win32 GetLastInputInfo should succeed");
        assert!(pulse.idle_seconds.is_finite());
        assert!(pulse.idle_seconds >= 0.0);
        assert_eq!(pulse.is_active, pulse.idle_seconds < ACTIVE_IDLE_THRESHOLD_SECONDS);
    }
}
