#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager,
};

const MENU_TOGGLE_CORNER: &str = "toggle_corner";
const MENU_SHOW_STUDIO: &str = "show_studio";
const MENU_QUIT: &str = "quit";

fn reveal_and_focus(window: &tauri::WebviewWindow) {
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
}

fn setup_system_tray(app: &tauri::App) -> tauri::Result<()> {
    let toggle_corner = MenuItem::with_id(
        app,
        MENU_TOGGLE_CORNER,
        "Toggle Corner Companion",
        true,
        None::<&str>,
    )?;
    let show_studio = MenuItem::with_id(
        app,
        MENU_SHOW_STUDIO,
        "Show Full Studio",
        true,
        None::<&str>,
    )?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, MENU_QUIT, "Quit Archipelago", true, None::<&str>)?;

    let menu = Menu::with_items(app, &[&toggle_corner, &show_studio, &separator, &quit])?;

    let mut tray_builder = TrayIconBuilder::with_id("archipelago-tray")
        .tooltip("Archipelago — Cozy Focus Companion")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            MENU_TOGGLE_CORNER => {
                if let Some(window) = app.get_webview_window("main") {
                    let state = app.state::<commands::WindowModeState>();
                    let next_compact = !state.is_compact();
                    reveal_and_focus(&window);
                    let _ = commands::apply_compact_corner_mode(&window, &state, next_compact, None);
                    if !next_compact {
                        let _ = window.eval(
                            "document.querySelector('[aria-label=\"Expand to Full Studio\"]')?.click()",
                        );
                    }
                }
            }
            MENU_SHOW_STUDIO => {
                if let Some(window) = app.get_webview_window("main") {
                    let state = app.state::<commands::WindowModeState>();
                    reveal_and_focus(&window);
                    let _ = commands::apply_compact_corner_mode(&window, &state, false, None);
                    let _ = window.eval(
                        "document.querySelector('[aria-label=\"Expand to Full Studio\"]')?.click()",
                    );
                }
            }
            MENU_QUIT => {
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                if let Some(window) = tray.app_handle().get_webview_window("main") {
                    reveal_and_focus(&window);
                }
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        tray_builder = tray_builder.icon(icon);
    }

    tray_builder.build(app)?;
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .manage(commands::WindowModeState::default())
        .setup(|app| {
            setup_system_tray(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::set_compact_corner_mode,
            commands::get_system_activity_pulse,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Archipelago desktop companion");
}
