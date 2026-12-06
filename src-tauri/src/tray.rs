//! Tray icon: Today's next block, Start timer (on a goal), Stop timer, Confirm rest of day,
//! Show/Hide, Quit. What the menu says (the next block, your goals, the running timer) is
//! domain logic that lives in the webview, so the frontend sends it with `set_tray_menu` and
//! the Rust side rebuilds the menu. Clicking anything that needs app state emits a
//! `tray-action` event the webview acts on, rather than doing anything here.
use serde::Deserialize;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{
    AppHandle, Emitter, Manager, Wry,
    menu::{Menu, MenuItem, PredefinedMenuItem, Submenu},
    tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent},
};

const NO_NEXT_BLOCK: &str = "No upcoming block today";
const START_GOAL_PREFIX: &str = "start-goal:";

pub struct TrayState {
    pub close_to_tray: AtomicBool,
    tray: TrayIcon<Wry>,
}

impl TrayState {
    pub fn close_to_tray(&self) -> bool {
        self.close_to_tray.load(Ordering::Relaxed)
    }
}

/// A goal offered under "Start timer".
#[derive(Deserialize)]
pub struct TrayGoal {
    id: String,
    name: String,
}

pub fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn toggle_main_window(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    if window.is_visible().unwrap_or(false) {
        let _ = window.hide();
    } else {
        show_main_window(app);
    }
}

fn build_menu(
    app: &AppHandle,
    next_block: &str,
    goals: &[TrayGoal],
    running: Option<&str>,
) -> tauri::Result<Menu<Wry>> {
    let menu = Menu::new(app)?;
    menu.append(&MenuItem::with_id(
        app,
        "next-block",
        next_block,
        false,
        None::<&str>,
    )?)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    if let Some(running) = running {
        menu.append(&MenuItem::with_id(
            app,
            "stop-timer",
            format!("Stop timer: {running}"),
            true,
            None::<&str>,
        )?)?;
    } else {
        let start = Submenu::with_id(app, "start-timer-menu", "Start timer", true)?;
        for g in goals {
            start.append(&MenuItem::with_id(
                app,
                format!("{START_GOAL_PREFIX}{}", g.id),
                &g.name,
                true,
                None::<&str>,
            )?)?;
        }
        if !goals.is_empty() {
            start.append(&PredefinedMenuItem::separator(app)?)?;
        }
        start.append(&MenuItem::with_id(
            app,
            "start-timer",
            "No goal",
            true,
            None::<&str>,
        )?)?;
        menu.append(&start)?;
    }
    menu.append(&MenuItem::with_id(
        app,
        "confirm-rest",
        "Confirm rest of day",
        true,
        None::<&str>,
    )?)?;
    menu.append(&MenuItem::with_id(
        app,
        "show-hide",
        "Show/Hide",
        true,
        None::<&str>,
    )?)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?)?;
    Ok(menu)
}

/// Builds the tray icon and menu, and stores `TrayState` for the commands below. Skipped for
/// e2e builds, same reasoning as single-instance and window-state: a test run shouldn't depend
/// on (or leave behind) a real system tray.
pub fn build(app: &AppHandle) -> tauri::Result<()> {
    let menu = build_menu(app, NO_NEXT_BLOCK, &[], None)?;
    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("Timeblock")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "start-timer" => {
                let _ = app.emit("tray-action", "startTimer");
            }
            "stop-timer" => {
                let _ = app.emit("tray-action", "stopTimer");
            }
            "confirm-rest" => {
                let _ = app.emit("tray-action", "confirmRestOfDay");
            }
            "show-hide" => toggle_main_window(app),
            "quit" => app.exit(0),
            id => {
                if let Some(goal) = id.strip_prefix(START_GOAL_PREFIX) {
                    let _ = app.emit("tray-action", format!("startGoal:{goal}"));
                }
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_main_window(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    let tray = builder.build(app)?;

    app.manage(TrayState {
        close_to_tray: AtomicBool::new(false),
        tray,
    });
    Ok(())
}

/// Rebuilds the tray menu from what the webview says: the next block, the goals to start a
/// timer on, and the running timer (which swaps "Start timer" for "Stop timer").
#[tauri::command]
pub fn set_tray_menu(
    app: AppHandle,
    state: tauri::State<'_, TrayState>,
    next_block: Option<String>,
    goals: Vec<TrayGoal>,
    running: Option<String>,
) -> Result<(), String> {
    let next = next_block.unwrap_or_else(|| NO_NEXT_BLOCK.into());
    let menu = build_menu(&app, &next, &goals, running.as_deref()).map_err(|e| e.to_string())?;
    state.tray.set_menu(Some(menu)).map_err(|e| e.to_string())?;
    let tooltip = match running.as_deref() {
        Some(r) => format!("Timeblock: {r}"),
        None => "Timeblock".into(),
    };
    state
        .tray
        .set_tooltip(Some(tooltip))
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_close_to_tray(state: tauri::State<'_, TrayState>, enabled: bool) {
    state.close_to_tray.store(enabled, Ordering::Relaxed);
}

/// Shows and focuses the main window, e.g. after a notification click.
#[tauri::command]
pub fn show_window(app: AppHandle) {
    show_main_window(&app);
}
