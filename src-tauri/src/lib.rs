pub mod audio;
pub mod config;

use audio::engine::AudioEngineState;
use audio::monitor::AudioMonitorState;
use config::ConfigState;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, WindowEvent};
use tauri_plugin_opener::OpenerExt;

const TRAY_ID: &str = "main-tray";

fn tray_labels(language: &str) -> (&'static str, &'static str) {
    if language == "en" {
        ("Show VOXLAB", "Quit")
    } else {
        ("Afficher VOXLAB", "Quitter")
    }
}

fn build_tray_menu(app: &AppHandle, language: &str) -> tauri::Result<Menu<tauri::Wry>> {
    let (show_label, quit_label) = tray_labels(language);
    let show_item = MenuItem::with_id(app, "show", show_label, true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "quit", quit_label, true, None::<&str>)?;
    Menu::with_items(app, &[&show_item, &separator, &quit_item])
}

pub fn update_tray_language(app: &AppHandle, language: &str) -> tauri::Result<()> {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let menu = build_tray_menu(app, language)?;
        tray.set_menu(Some(menu))?;
    }
    Ok(())
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

#[tauri::command]
fn open_external_url(app: AppHandle, url: String) -> Result<(), String> {
    if !url.starts_with("https://") {
        return Err("Seules les URL HTTPS sécurisées peuvent être ouvertes.".to_string());
    }
    app.opener()
        .open_url(&url, None::<&str>)
        .map_err(|e| format!("Impossible d'ouvrir l'URL dans le navigateur : {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let config_state = ConfigState::load_or_init();
    let initial_lang = config_state.language();
    let engine_state = AudioEngineState::from_config_state(&config_state);

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(config_state)
        .manage(engine_state)
        .manage(AudioMonitorState::default())
        .setup(move |app| {
            let app_handle = app.handle();
            let menu = build_tray_menu(app_handle, &initial_lang)?;

            let mut tray_builder = TrayIconBuilder::with_id(TRAY_ID)
                .menu(&menu)
                .tooltip("VOXLAB")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show" => show_main_window(app),
                    "quit" => {
                        let engine = app.state::<AudioEngineState>();
                        engine.stop(Some(app));
                        let monitor = app.state::<AudioMonitorState>();
                        monitor.stop(Some(app));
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
                        show_main_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }

            tray_builder.build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            if let WindowEvent::CloseRequested { api, .. } = event {
                let app = window.app_handle();
                let should_minimize = app
                    .try_state::<ConfigState>()
                    .map(|cfg| cfg.minimize_to_tray())
                    .unwrap_or(false);

                if should_minimize {
                    // Keep the real-time voice engine running while minimized in the System Tray;
                    // only stop any idle SettingsPage input monitor.
                    api.prevent_close();
                    if let Some(monitor) = app.try_state::<AudioMonitorState>() {
                        monitor.stop(None);
                    }
                    let _ = window.hide();
                } else {
                    if let Some(engine) = app.try_state::<AudioEngineState>() {
                        engine.stop(Some(app));
                    }
                    if let Some(monitor) = app.try_state::<AudioMonitorState>() {
                        monitor.stop(Some(app));
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            config::get_config,
            config::save_config,
            config::get_app_info,
            audio::devices::list_audio_devices,
            audio::vbcable::get_vbcable_status,
            audio::vbcable::install_vbcable,
            audio::vbcable::rename_vbcable_to_voxlab,
            audio::vbcable::restore_vbcable_names,
            audio::monitor::start_input_monitor,
            audio::monitor::stop_input_monitor,
            audio::engine::start_engine,
            audio::engine::stop_engine,
            audio::engine::set_engine_params,
            audio::engine::set_bypass_hrp,
            audio::engine::set_monitor_enabled,
            audio::engine::get_engine_state,
            audio::engine::get_mic_profile,
            audio::engine::save_mic_profile,
            open_external_url,
        ])
        .run(tauri::generate_context!())
        .expect("Erreur fatale lors du démarrage de VOXLAB");
}
