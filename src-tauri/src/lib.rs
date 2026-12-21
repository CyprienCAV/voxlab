pub mod audio;
pub mod backup;
pub mod config;
pub mod hotkeys;
pub mod packs;
pub mod updater;

use audio::engine::{check_preset_assets_dir, AudioEngineState};
use audio::monitor::AudioMonitorState;
use audio::soundboard::SoundboardState;
use config::ConfigState;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_opener::OpenerExt;

const TRAY_ID: &str = "main-tray";
const COMPACT_WINDOW_LABEL: &str = "compact";

fn tray_labels(language: &str) -> (&'static str, &'static str, &'static str, &'static str) {
    if language == "en" {
        ("Show VOXLAB", "Compact Window", "Panic / OOC Bypass", "Quit")
    } else {
        (
            "Afficher VOXLAB",
            "Mini-fenêtre Compacte",
            "Panique / Bypass HRP",
            "Quitter",
        )
    }
}

fn build_tray_menu(app: &AppHandle, language: &str) -> tauri::Result<Menu<tauri::Wry>> {
    let (show_label, compact_label, panic_label, quit_label) = tray_labels(language);
    let show_item = MenuItem::with_id(app, "show", show_label, true, None::<&str>)?;
    let compact_item = MenuItem::with_id(app, "compact", compact_label, true, None::<&str>)?;
    let panic_item = MenuItem::with_id(app, "panic", panic_label, true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "quit", quit_label, true, None::<&str>)?;
    Menu::with_items(
        app,
        &[&show_item, &compact_item, &panic_item, &separator, &quit_item],
    )
}

pub fn update_tray_language(app: &AppHandle, language: &str) -> tauri::Result<()> {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let menu = build_tray_menu(app, language)?;
        tray.set_menu(Some(menu))?;
    }
    Ok(())
}

pub fn show_main_window(app: &AppHandle) {
    if let Some(engine) = app.try_state::<AudioEngineState>() {
        engine.set_tray_sleeping(false);
    }
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
    let _ = app.emit("tray-mode-changed", false);
}

/// Opens, shows, or hides the optional Always-on-Top Compact Mini-Window.
pub fn toggle_compact_window_internal(app: &AppHandle) -> Result<bool, String> {
    if let Some(win) = app.get_webview_window(COMPACT_WINDOW_LABEL) {
        let visible = win.is_visible().unwrap_or(false);
        if visible {
            let _ = win.hide();
            return Ok(false);
        } else {
            let _ = win.show();
            let _ = win.unminimize();
            let _ = win.set_focus();
            return Ok(true);
        }
    }

    let builder = WebviewWindowBuilder::new(
        app,
        COMPACT_WINDOW_LABEL,
        WebviewUrl::App("index.html?compact=1".into()),
    )
    .title("VOXLAB Compact")
    .inner_size(340.0, 490.0)
    .min_inner_size(290.0, 360.0)
    .resizable(true)
    .always_on_top(true)
    .decorations(true)
    .theme(Some(tauri::Theme::Dark));

    let win = builder
        .build()
        .map_err(|e| format!("Impossible d'ouvrir la mini-fenêtre compacte : {e}"))?;
    let _ = win.set_focus();
    Ok(true)
}

#[tauri::command]
fn toggle_compact_window(app: AppHandle) -> Result<bool, String> {
    toggle_compact_window_internal(&app)
}

#[tauri::command]
fn show_main_studio_window(app: AppHandle) -> Result<(), String> {
    show_main_window(&app);
    Ok(())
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
    let presets_dir = config_state.presets_dir();
    let packs_dir = config_state.packs_dir();
    let storage_dir = config_state.storage_dir.clone();
    let _ = packs::ensure_builtin_presets(&presets_dir);

    let initial_cfg = config_state.snapshot().unwrap_or_default();
    let active_preset_id = initial_cfg.active_preset_id.clone();

    let (initial_preset, initial_assets) =
        packs::load_preset_and_assets_dir(&presets_dir, &packs_dir, &active_preset_id)
            .or_else(|_| packs::load_preset_and_assets_dir(&presets_dir, &packs_dir, "original"))
            .unwrap_or_else(|_| {
                let fallback = packs::builtin_presets().remove(0);
                let assets = check_preset_assets_dir(&presets_dir, &fallback.id);
                (fallback, assets)
            });

    let soundboard_state = SoundboardState::load_or_init(storage_dir);
    let engine_state =
        AudioEngineState::from_config_state(&config_state, &initial_preset, initial_assets);
    engine_state.apply_soundboard_settings(&soundboard_state.settings());

    let initial_hotkeys = hotkeys::collect_effective_hotkeys(&initial_cfg, Some(&soundboard_state));

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(updater::build_updater_plugin())
        .manage(config_state)
        .manage(engine_state)
        .manage(soundboard_state)
        .manage(AudioMonitorState::default())
        .manage(packs::catalog::CatalogState::new())
        .setup(move |app| {
            let app_handle = app.handle();
            let menu = build_tray_menu(app_handle, &initial_lang)?;

            let mut tray_builder = TrayIconBuilder::with_id(TRAY_ID)
                .menu(&menu)
                .tooltip("VOXLAB")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show" => show_main_window(app),
                    "compact" => {
                        let _ = toggle_compact_window_internal(app);
                    }
                    "panic" => {
                        if let (Some(engine), Some(cfg)) = (
                            app.try_state::<AudioEngineState>(),
                            app.try_state::<ConfigState>(),
                        ) {
                            let beep = cfg
                                .snapshot()
                                .map(|c| c.panic_beep_enabled)
                                .unwrap_or(true);
                            engine.trigger_panic_hrp_internal(beep);
                            let _ = app.emit("voxlab-state-sync", "panic-hrp");
                        }
                    }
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

            if let Ok(tray_icon) =
                tauri::image::Image::from_bytes(include_bytes!("../icons/tray-32.png"))
            {
                tray_builder = tray_builder.icon(tray_icon);
            } else if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }

            tray_builder.build(app)?;

            // Register saved global hotkeys (non-fatal on headless Linux / Wayland)
            let _ = hotkeys::apply_hotkeys(app_handle, &initial_hotkeys);

            Ok(())
        })
        .on_window_event(|window, event| {
            let label = window.label();
            if label == COMPACT_WINDOW_LABEL {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
                return;
            }
            if label != "main" {
                return;
            }
            if let WindowEvent::CloseRequested { api, .. } = event {
                let app = window.app_handle();
                let (should_minimize, low_footprint) = app
                    .try_state::<ConfigState>()
                    .map(|cfg| (cfg.minimize_to_tray(), cfg.low_footprint_tray_mode()))
                    .unwrap_or((false, true));

                if should_minimize {
                    api.prevent_close();
                    if let Some(monitor) = app.try_state::<AudioMonitorState>() {
                        monitor.stop(None);
                    }
                    if low_footprint {
                        if let Some(engine) = app.try_state::<AudioEngineState>() {
                            engine.set_tray_sleeping(true);
                        }
                        let _ = app.emit("tray-mode-changed", true);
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
            config::list_scenes,
            config::save_scene,
            config::delete_scene,
            config::activate_scene,
            audio::devices::list_audio_devices,
            audio::devices::check_loopback_guard,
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
            audio::engine::start_loop_record,
            audio::engine::stop_loop_record,
            audio::engine::set_loop_playback,
            audio::engine::clear_loop,
            audio::engine::start_wav_recording,
            audio::engine::stop_wav_recording,
            audio::engine::set_voice_mode,
            audio::engine::set_hold_voice_active,
            audio::engine::set_mic_muted,
            audio::engine::trigger_panic_hrp,
            audio::soundboard::get_soundboard_state,
            audio::soundboard::update_soundboard_settings,
            audio::soundboard::play_soundboard_pad,
            audio::soundboard::stop_soundboard_pad,
            audio::soundboard::stop_all_soundboard,
            audio::soundboard::import_soundboard_audio,
            audio::soundboard::update_soundboard_pad,
            audio::soundboard::delete_soundboard_pad,
            audio::soundboard::add_soundboard_page,
            audio::soundboard::delete_soundboard_page,
            packs::list_presets,
            packs::activate_preset,
            packs::save_preset,
            packs::duplicate_preset,
            packs::delete_preset,
            packs::set_macro_value,
            packs::set_dsp_chain,
            packs::export_voxpack,
            packs::import_voxpack,
            packs::encode_voxcode,
            packs::decode_voxcode,
            packs::set_latency_mode,
            packs::catalog::fetch_catalog,
            packs::catalog::install_catalog_pack,
            packs::catalog::remove_catalog_pack,
            packs::catalog::get_storage_stats,
            packs::catalog::clear_cache,
            hotkeys::get_hotkeys_status,
            hotkeys::save_hotkeys_config,
            backup::export_full_backup,
            backup::import_full_backup,
            updater::check_for_updates,
            updater::install_update,
            toggle_compact_window,
            show_main_studio_window,
            open_external_url,
        ])
        .run(tauri::generate_context!())
        .expect("Erreur fatale lors du démarrage de VOXLAB");
}
