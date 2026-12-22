use crate::audio::engine::AudioEngineState;
use crate::audio::soundboard::{SoundPlayMode, SoundboardState};
use crate::config::ConfigState;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

/// Actions that can be bound to global desktop hotkeys.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum HotkeyAction {
    HoldToVoice,
    PanicHrp,
    StopAllSounds,
    ToggleMicMute,
    ToggleMonitor,
    NextFavoriteVoice,
    PrevFavoriteVoice,
    ToggleCompactWindow,
    ActivatePreset { preset_id: String },
    ActivateScene { scene_id: String },
    PlaySoundPad { pad_id: String },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HotkeyBinding {
    pub id: String,
    pub action: HotkeyAction,
    #[serde(default)]
    pub accelerator: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct HotkeyConfig {
    /// Master switch — optional, disabled by default so hotkeys never surprise new users.
    pub enabled: bool,
    pub bindings: Vec<HotkeyBinding>,
}

impl Default for HotkeyConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            bindings: default_hotkey_bindings(),
        }
    }
}

pub fn default_hotkey_bindings() -> Vec<HotkeyBinding> {
    vec![
        HotkeyBinding {
            id: "hk-hold-voice".to_string(),
            action: HotkeyAction::HoldToVoice,
            accelerator: None,
        },
        HotkeyBinding {
            id: "hk-panic-hrp".to_string(),
            action: HotkeyAction::PanicHrp,
            accelerator: None,
        },
        HotkeyBinding {
            id: "hk-stop-sounds".to_string(),
            action: HotkeyAction::StopAllSounds,
            accelerator: None,
        },
        HotkeyBinding {
            id: "hk-mic-mute".to_string(),
            action: HotkeyAction::ToggleMicMute,
            accelerator: None,
        },
        HotkeyBinding {
            id: "hk-monitor".to_string(),
            action: HotkeyAction::ToggleMonitor,
            accelerator: None,
        },
        HotkeyBinding {
            id: "hk-next-fav".to_string(),
            action: HotkeyAction::NextFavoriteVoice,
            accelerator: None,
        },
        HotkeyBinding {
            id: "hk-prev-fav".to_string(),
            action: HotkeyAction::PrevFavoriteVoice,
            accelerator: None,
        },
        HotkeyBinding {
            id: "hk-compact-window".to_string(),
            action: HotkeyAction::ToggleCompactWindow,
            accelerator: None,
        },
    ]
}

impl HotkeyConfig {
    pub fn sanitized(mut self) -> Self {
        for b in &mut self.bindings {
            b.accelerator = b
                .accelerator
                .as_deref()
                .map(normalize_accelerator)
                .filter(|s| !s.is_empty());
        }
        // Ensure core action slots are always present for UI configuration
        for core in default_hotkey_bindings() {
            if !self.bindings.iter().any(|b| b.action == core.action) {
                self.bindings.push(core);
            }
        }
        self
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HotkeyWarning {
    pub kind: String, // "duplicate" | "gmod_ptt"
    pub severity: String, // "error" | "warning"
    pub accelerator: String,
    pub binding_ids: Vec<String>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HotkeySyncStatus {
    pub enabled: bool,
    pub platform_available: bool,
    pub registered_count: usize,
    pub failed_accelerators: Vec<String>,
    pub warnings: Vec<HotkeyWarning>,
    pub platform_note: Option<String>,
}

/// Normalizes an accelerator string (e.g. `"shift + ctrl + f9"` -> `"Ctrl+Shift+F9"`).
pub fn normalize_accelerator(raw: &str) -> String {
    let mut has_ctrl = false;
    let mut has_alt = false;
    let mut has_shift = false;
    let mut has_super = false;
    let mut key: Option<String> = None;

    for token in raw.split('+').map(str::trim).filter(|t| !t.is_empty()) {
        match token.to_ascii_lowercase().as_str() {
            "ctrl" | "control" | "commandorcontrol" => has_ctrl = true,
            "alt" | "option" => has_alt = true,
            "shift" => has_shift = true,
            "super" | "meta" | "win" | "cmd" | "command" => has_super = true,
            other => {
                let normalized = if other.len() == 1 {
                    other.to_ascii_uppercase()
                } else if other.starts_with('f')
                    && other[1..].chars().all(|c| c.is_ascii_digit())
                {
                    other.to_ascii_uppercase()
                } else {
                    let mut chars = other.chars();
                    match chars.next() {
                        Some(first) => {
                            let mut s = first.to_ascii_uppercase().to_string();
                            s.push_str(chars.as_str());
                            s
                        }
                        None => String::new(),
                    }
                };
                if !normalized.is_empty() {
                    key = Some(normalized);
                }
            }
        }
    }

    let Some(main_key) = key else {
        return String::new();
    };
    let mut parts = Vec::with_capacity(5);
    if has_ctrl {
        parts.push("Ctrl".to_string());
    }
    if has_alt {
        parts.push("Alt".to_string());
    }
    if has_shift {
        parts.push("Shift".to_string());
    }
    if has_super {
        parts.push("Super".to_string());
    }
    parts.push(main_key);
    parts.join("+")
}

/// Common Garry's Mod Push-to-Talk keys when bound bare (without Ctrl/Alt/Shift).
const GMOD_PTT_KEYS: &[&str] = &["K", "X", "V"];

/// Detects duplicate shortcuts and non-blocking Garry's Mod Push-to-Talk collisions (`K`, `X`, `V`).
pub fn analyze_hotkey_conflicts(bindings: &[HotkeyBinding]) -> Vec<HotkeyWarning> {
    let mut warnings = Vec::new();
    let mut by_accel: HashMap<String, Vec<String>> = HashMap::new();

    for binding in bindings {
        let Some(ref raw) = binding.accelerator else {
            continue;
        };
        let norm = normalize_accelerator(raw);
        if norm.is_empty() {
            continue;
        }
        by_accel
            .entry(norm.clone())
            .or_default()
            .push(binding.id.clone());

        if GMOD_PTT_KEYS.contains(&norm.as_str()) {
            warnings.push(HotkeyWarning {
                kind: "gmod_ptt".to_string(),
                severity: "warning".to_string(),
                accelerator: norm.clone(),
                binding_ids: vec![binding.id.clone()],
                message: format!(
                    "La touche « {norm} » est souvent utilisée pour le Push-to-Talk de Garry's Mod (avertissement non bloquant)."
                ),
            });
        }
    }

    for (accel, ids) in by_accel {
        if ids.len() > 1 {
            warnings.push(HotkeyWarning {
                kind: "duplicate".to_string(),
                severity: "error".to_string(),
                accelerator: accel.clone(),
                binding_ids: ids,
                message: format!(
                    "Doublon détecté : le raccourci « {accel} » est assigné à plusieurs actions."
                ),
            });
        }
    }

    warnings.sort_by(|a, b| a.kind.cmp(&b.kind).then_with(|| a.accelerator.cmp(&b.accelerator)));
    warnings
}

fn dispatch_hotkey_action(app: &AppHandle, action: &HotkeyAction, state: ShortcutState) {
    let pressed = state == ShortcutState::Pressed;

    match action {
        HotkeyAction::HoldToVoice => {
            if let Some(engine) = app.try_state::<AudioEngineState>() {
                engine.set_hold_voice_active_internal(pressed);
                let _ = app.emit("voxlab-state-sync", "hold-voice");
            }
        }
        HotkeyAction::PlaySoundPad { pad_id } => {
            if let (Some(sb), Some(engine)) = (
                app.try_state::<SoundboardState>(),
                app.try_state::<AudioEngineState>(),
            ) {
                if pressed {
                    let _ = sb.play_pad_on_engine(&engine, pad_id, false);
                } else {
                    // For Hold pads, releasing the hotkey smoothly stops playback
                    let is_hold = sb
                        .snapshot(0)
                        .ok()
                        .and_then(|s| {
                            s.pads
                                .into_iter()
                                .find(|p| p.id == *pad_id)
                                .map(|p| p.play_mode == SoundPlayMode::Hold)
                        })
                        .unwrap_or(false);
                    if is_hold {
                        sb.stop_pad_on_engine(&engine, pad_id);
                    }
                }
            }
        }
        _ if !pressed => {}
        HotkeyAction::PanicHrp => {
            if let (Some(engine), Some(cfg_state)) = (
                app.try_state::<AudioEngineState>(),
                app.try_state::<ConfigState>(),
            ) {
                let beep = cfg_state
                    .snapshot()
                    .map(|c| c.panic_beep_enabled)
                    .unwrap_or(true);
                engine.trigger_panic_hrp_internal(beep);
                let _ = app.emit("voxlab-state-sync", "panic-hrp");
            }
        }
        HotkeyAction::StopAllSounds => {
            if let Some(engine) = app.try_state::<AudioEngineState>() {
                engine.stop_all_sounds();
                let _ = app.emit("voxlab-state-sync", "stop-sounds");
            }
        }
        HotkeyAction::ToggleMicMute => {
            if let Some(engine) = app.try_state::<AudioEngineState>() {
                let next = !engine.is_mic_muted();
                engine.set_mic_muted_internal(next);
                let _ = app.emit("voxlab-state-sync", "mic-mute");
            }
        }
        HotkeyAction::ToggleMonitor => {
            if let Some(engine) = app.try_state::<AudioEngineState>() {
                let next = !engine.is_monitor_enabled();
                engine.set_monitor_enabled_internal(next);
                let _ = app.emit("voxlab-state-sync", "monitor");
            }
        }
        HotkeyAction::NextFavoriteVoice | HotkeyAction::PrevFavoriteVoice => {
            let forward = matches!(action, HotkeyAction::NextFavoriteVoice);
            if let (Some(cfg_state), Some(engine)) = (
                app.try_state::<ConfigState>(),
                app.try_state::<AudioEngineState>(),
            ) {
                if let Ok(cfg) = cfg_state.snapshot() {
                    let mut favs = cfg.favorite_preset_ids.clone();
                    if favs.is_empty() {
                        favs.push("original".to_string());
                    }
                    let current = cfg.active_preset_id;
                    let idx = favs.iter().position(|id| id == &current).unwrap_or(0);
                    let next_idx = if forward {
                        (idx + 1) % favs.len()
                    } else if idx == 0 {
                        favs.len() - 1
                    } else {
                        idx - 1
                    };
                    let target_id = favs[next_idx].clone();
                    let _ = crate::packs::activate_preset_internal(
                        &cfg_state, &engine, &target_id,
                    );
                    let _ = app.emit("voxlab-state-sync", "preset-changed");
                }
            }
        }
        HotkeyAction::ToggleCompactWindow => {
            let _ = crate::toggle_compact_window_internal(app);
        }
        HotkeyAction::ActivatePreset { preset_id } => {
            if let (Some(cfg_state), Some(engine)) = (
                app.try_state::<ConfigState>(),
                app.try_state::<AudioEngineState>(),
            ) {
                let _ = crate::packs::activate_preset_internal(&cfg_state, &engine, preset_id);
                let _ = app.emit("voxlab-state-sync", "preset-changed");
            }
        }
        HotkeyAction::ActivateScene { scene_id } => {
            if let (Some(cfg_state), Some(engine), Some(sb)) = (
                app.try_state::<ConfigState>(),
                app.try_state::<AudioEngineState>(),
                app.try_state::<SoundboardState>(),
            ) {
                let _ = crate::config::activate_scene_internal(
                    app, &cfg_state, &engine, &sb, scene_id,
                );
            }
        }
    }
}

/// Applies the current hotkey configuration to `tauri-plugin-global-shortcut`,
/// degrading gracefully on headless Linux / Wayland without crashing the app.
pub fn apply_hotkeys(app: &AppHandle, config: &HotkeyConfig) -> HotkeySyncStatus {
    let warnings = analyze_hotkey_conflicts(&config.bindings);
    let gs = app.global_shortcut();

    if let Err(err) = gs.unregister_all() {
        return HotkeySyncStatus {
            enabled: config.enabled,
            platform_available: false,
            registered_count: 0,
            failed_accelerators: Vec::new(),
            warnings,
            platform_note: Some(format!(
                "Raccourcis globaux indisponibles dans cet environnement ({err})."
            )),
        };
    }

    if !config.enabled {
        return HotkeySyncStatus {
            enabled: false,
            platform_available: true,
            registered_count: 0,
            failed_accelerators: Vec::new(),
            warnings,
            platform_note: None,
        };
    }

    let mut registered_count = 0usize;
    let mut failed_accelerators = Vec::new();
    let mut seen_accels = std::collections::HashSet::new();

    for binding in &config.bindings {
        let Some(ref raw) = binding.accelerator else {
            continue;
        };
        let norm = normalize_accelerator(raw);
        if norm.is_empty() || !seen_accels.insert(norm.clone()) {
            continue;
        }
        let action_clone = binding.action.clone();
        match gs.on_shortcut(norm.as_str(), move |handle, _shortcut, event| {
            dispatch_hotkey_action(handle, &action_clone, event.state);
        }) {
            Ok(()) => registered_count += 1,
            Err(_) => failed_accelerators.push(norm),
        }
    }

    let platform_note = if !failed_accelerators.is_empty() {
        Some(format!(
            "Impossible d'enregistrer : {} (déjà utilisé par une autre application ou environnement sans X11).",
            failed_accelerators.join(", ")
        ))
    } else {
        None
    };

    HotkeySyncStatus {
        enabled: true,
        platform_available: true,
        registered_count,
        failed_accelerators,
        warnings,
        platform_note,
    }
}

/// Collects all bindings including per-scene and per-soundboard-pad shortcut fields.
pub fn collect_effective_hotkeys(
    cfg: &crate::config::AppConfig,
    sb: Option<&SoundboardState>,
) -> HotkeyConfig {
    let mut effective = cfg.hotkeys.clone().sanitized();
    for scene in &cfg.scenes {
        if let Some(ref acc) = scene.hotkey {
            let norm = normalize_accelerator(acc);
            if !norm.is_empty()
                && !effective.bindings.iter().any(|b| {
                    matches!(&b.action, HotkeyAction::ActivateScene { scene_id } if scene_id == &scene.id)
                })
            {
                effective.bindings.push(HotkeyBinding {
                    id: format!("hk-scene-{}", scene.id),
                    action: HotkeyAction::ActivateScene {
                        scene_id: scene.id.clone(),
                    },
                    accelerator: Some(norm),
                });
            }
        }
    }
    if let Some(soundboard) = sb {
        if let Ok(snap) = soundboard.snapshot(0) {
            for pad in snap.pads {
                if let Some(ref acc) = pad.hotkey {
                    let norm = normalize_accelerator(acc);
                    if !norm.is_empty()
                        && !effective.bindings.iter().any(|b| {
                            matches!(&b.action, HotkeyAction::PlaySoundPad { pad_id } if pad_id == &pad.id)
                        })
                    {
                        effective.bindings.push(HotkeyBinding {
                            id: format!("hk-pad-{}", pad.id),
                            action: HotkeyAction::PlaySoundPad { pad_id: pad.id },
                            accelerator: Some(norm),
                        });
                    }
                }
            }
        }
    }
    effective
}

#[tauri::command]
pub fn get_hotkeys_status(
    config_state: State<'_, ConfigState>,
    sb: State<'_, SoundboardState>,
) -> Result<HotkeySyncStatus, String> {
    let cfg = config_state.snapshot()?;
    let effective = collect_effective_hotkeys(&cfg, Some(&sb));
    let warnings = analyze_hotkey_conflicts(&effective.bindings);
    let active_count = if effective.enabled {
        effective
            .bindings
            .iter()
            .filter(|b| b.accelerator.as_deref().map(|s| !s.is_empty()).unwrap_or(false))
            .count()
    } else {
        0
    };
    Ok(HotkeySyncStatus {
        enabled: effective.enabled,
        platform_available: true,
        registered_count: active_count,
        failed_accelerators: Vec::new(),
        warnings,
        platform_note: None,
    })
}

#[tauri::command]
pub fn save_hotkeys_config(
    app: AppHandle,
    config_state: State<'_, ConfigState>,
    sb: State<'_, SoundboardState>,
    hotkeys: HotkeyConfig,
) -> Result<HotkeySyncStatus, String> {
    let clean = hotkeys.sanitized();
    let updated_cfg = config_state.update_and_persist(|cfg| {
        cfg.hotkeys = clean.clone();
    })?;
    let effective = collect_effective_hotkeys(&updated_cfg, Some(&sb));
    Ok(apply_hotkeys(&app, &effective))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hotkey_conflict_and_gmod_ptt_detection() {
        let bindings = vec![
            HotkeyBinding {
                id: "b1".into(),
                action: HotkeyAction::PanicHrp,
                accelerator: Some("ctrl + shift + f9".into()),
            },
            HotkeyBinding {
                id: "b2".into(),
                action: HotkeyAction::StopAllSounds,
                accelerator: Some("Shift+Ctrl+F9".into()),
            },
            HotkeyBinding {
                id: "b3".into(),
                action: HotkeyAction::HoldToVoice,
                accelerator: Some("x".into()),
            },
            HotkeyBinding {
                id: "b4".into(),
                action: HotkeyAction::ToggleMonitor,
                accelerator: Some("Alt+X".into()), // Modifier present -> not bare GMod PTT
            },
        ];

        let warnings = analyze_hotkey_conflicts(&bindings);
        assert!(
            warnings
                .iter()
                .any(|w| w.kind == "duplicate" && w.accelerator == "Ctrl+Shift+F9" && w.binding_ids.len() == 2),
            "Expected duplicate warning for Ctrl+Shift+F9, got {warnings:?}"
        );
        assert!(
            warnings
                .iter()
                .any(|w| w.kind == "gmod_ptt" && w.severity == "warning" && w.accelerator == "X"),
            "Expected non-blocking GMod PTT warning for bare X, got {warnings:?}"
        );
        assert!(
            !warnings
                .iter()
                .any(|w| w.kind == "gmod_ptt" && w.accelerator == "Alt+X"),
            "Alt+X should not trigger bare GMod PTT warning"
        );
    }

    #[test]
    fn default_hotkeys_have_no_gmod_ptt_conflicts_and_are_opt_in() {
        let cfg = HotkeyConfig::default();
        assert!(!cfg.enabled, "Global hotkeys must be opt-in by default");
        assert_eq!(cfg.bindings.len(), 8);
        assert!(
            cfg.bindings.iter().all(|b| b.accelerator.is_none()),
            "Default bindings must start unbound so they never collide with GMod K/X/V"
        );
        assert!(analyze_hotkey_conflicts(&cfg.bindings).is_empty());

        // Assigning and clearing an action must cleanly disable it without losing the slot
        let mut custom = cfg;
        custom.enabled = true;
        custom.bindings[0].accelerator = Some("Ctrl+Shift+F8".into());
        let with_key = custom.clone().sanitized();
        assert_eq!(
            with_key.bindings[0].accelerator.as_deref(),
            Some("Ctrl+Shift+F8")
        );

        custom.bindings[0].accelerator = Some("   ".into());
        let cleared = custom.sanitized();
        assert_eq!(cleared.bindings[0].accelerator, None);
        assert_eq!(cleared.bindings.len(), 8);
    }
}
