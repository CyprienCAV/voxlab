use crate::audio::dsp::clean_mic::CleanMicParams;
use crate::audio::dsp::pitch_formant::{
    LatencyMode, FORMANT_MAX_SEMITONES, FORMANT_MIN_SEMITONES, PITCH_MAX_SEMITONES,
    PITCH_MIN_SEMITONES,
};
use crate::audio::engine::AudioEngineState;
use crate::audio::soundboard::SoundboardState;
use crate::hotkeys::HotkeyConfig;
use directories::BaseDirs;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::RwLock;
use tauri::{AppHandle, Emitter, State};

pub const VALID_THEMES: &[&str] = &[
    "obsidian-gold",
    "voxlab-cyber",
    "obsidian-amber",
    "midnight-neon",
    "minimal-dark",
];

pub const VALID_LANGUAGES: &[&str] = &["fr", "en"];

pub const DEFAULT_CATALOG_URL: &str =
    "https://raw.githubusercontent.com/CyprienCAV/voxlab-catalog/main/catalog.json";

pub type MicProfile = CleanMicParams;

/// Optional voice activation mode: standard Toggle or Hold-to-Voice (Push-to-Voice).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum VoiceActivationMode {
    #[default]
    Toggle,
    HoldToVoice,
}

fn default_scene_icon() -> String {
    "sparkles".to_string()
}
fn default_scene_color() -> String {
    "#d8b88c".to_string()
}

/// Optional quick RP scene combining active voice + soundboard page + monitor & HRP bypass state.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneDefinition {
    pub id: String,
    pub name: String,
    #[serde(default = "default_scene_icon")]
    pub icon: String,
    #[serde(default = "default_scene_color")]
    pub color: String,
    pub preset_id: String,
    #[serde(default)]
    pub soundboard_page: Option<String>,
    #[serde(default)]
    pub monitor_enabled: bool,
    #[serde(default)]
    pub bypass_hrp: bool,
    #[serde(default)]
    pub hotkey: Option<String>,
}

impl SceneDefinition {
    pub fn sanitized(mut self) -> Self {
        self.id = crate::audio::soundboard::sanitize_id(&self.id);
        if self.id.is_empty() {
            self.id = "scene-custom".to_string();
        }
        if self.name.trim().is_empty() {
            self.name = self.id.clone();
        }
        if self.preset_id.trim().is_empty() {
            self.preset_id = "original".to_string();
        }
        self.hotkey = self
            .hotkey
            .as_deref()
            .map(crate::hotkeys::normalize_accelerator)
            .filter(|s| !s.is_empty());
        self
    }
}

pub fn default_scenes() -> Vec<SceneDefinition> {
    vec![
        SceneDefinition {
            id: "hrp-chill".to_string(),
            name: "HRP / Chill".to_string(),
            icon: "shield".to_string(),
            color: "#22c55e".to_string(),
            preset_id: "original".to_string(),
            soundboard_page: Some("Radio & Utility".to_string()),
            monitor_enabled: false,
            bypass_hrp: true,
            hotkey: None,
        },
        SceneDefinition {
            id: "event-rp".to_string(),
            name: "Event RP".to_string(),
            icon: "sparkles".to_string(),
            color: "#d8b88c".to_string(),
            preset_id: "escargophone".to_string(),
            soundboard_page: Some("RP / Pirate".to_string()),
            monitor_enabled: false,
            bypass_hrp: false,
            hotkey: None,
        },
    ]
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AppConfig {
    pub theme: String,
    pub animated_theme: bool,
    pub potato_mode: bool,
    pub minimize_to_tray: bool,
    pub language: String,
    pub input_device_id: Option<String>,
    pub monitor_device_id: Option<String>,
    pub virtual_output_device_id: Option<String>,
    /// Per-microphone Clean Mic profiles keyed by WASAPI Endpoint GUID (or `"default"`).
    pub mic_profiles: HashMap<String, MicProfile>,
    pub pitch_semitones: f32,
    pub formant_semitones: f32,
    pub preserve_formants: bool,
    pub master_volume: f32,
    pub monitor_volume: f32,
    // Milestone 3 additions (backwards-compatible via #[serde(default)])
    pub latency_mode: LatencyMode,
    pub active_preset_id: String,
    pub favorite_preset_ids: Vec<String>,
    pub recent_preset_ids: Vec<String>,
    // Milestone 4 additions (configurable remote catalog URL)
    pub catalog_url: String,
    // Milestone 5 additions (all optional & backwards-compatible via #[serde(default)])
    pub voice_mode: VoiceActivationMode,
    pub hold_voice_click_sfx: bool,
    pub panic_beep_enabled: bool,
    pub scenes_enabled: bool,
    pub active_scene_id: Option<String>,
    pub scenes: Vec<SceneDefinition>,
    pub hotkeys: HotkeyConfig,
    pub low_footprint_tray_mode: bool,
    pub auto_check_updates: bool,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            theme: "obsidian-gold".to_string(),
            animated_theme: true,
            potato_mode: false,
            minimize_to_tray: true,
            language: "fr".to_string(),
            input_device_id: None,
            monitor_device_id: None,
            virtual_output_device_id: None,
            mic_profiles: HashMap::new(),
            pitch_semitones: 0.0,
            formant_semitones: 0.0,
            preserve_formants: true,
            master_volume: 1.0,
            monitor_volume: 0.8,
            latency_mode: LatencyMode::Live,
            active_preset_id: "original".to_string(),
            favorite_preset_ids: vec!["escargophone".to_string(), "demon-boss".to_string()],
            recent_preset_ids: vec!["original".to_string()],
            catalog_url: DEFAULT_CATALOG_URL.to_string(),
            voice_mode: VoiceActivationMode::Toggle,
            hold_voice_click_sfx: true,
            panic_beep_enabled: true,
            scenes_enabled: true,
            active_scene_id: None,
            scenes: default_scenes(),
            hotkeys: HotkeyConfig::default(),
            low_footprint_tray_mode: true,
            auto_check_updates: false,
        }
    }
}

impl AppConfig {
    pub fn sanitize(mut self) -> Self {
        if !VALID_THEMES.contains(&self.theme.as_str()) {
            self.theme = "obsidian-gold".to_string();
        }
        if !VALID_LANGUAGES.contains(&self.language.as_str()) {
            self.language = "fr".to_string();
        }
        if self.potato_mode {
            self.animated_theme = false;
        }
        self.pitch_semitones = if self.pitch_semitones.is_finite() {
            self.pitch_semitones
                .clamp(PITCH_MIN_SEMITONES, PITCH_MAX_SEMITONES)
        } else {
            0.0
        };
        self.formant_semitones = if self.formant_semitones.is_finite() {
            self.formant_semitones
                .clamp(FORMANT_MIN_SEMITONES, FORMANT_MAX_SEMITONES)
        } else {
            0.0
        };
        self.master_volume = if self.master_volume.is_finite() {
            self.master_volume.clamp(0.0, 2.0)
        } else {
            1.0
        };
        self.monitor_volume = if self.monitor_volume.is_finite() {
            self.monitor_volume.clamp(0.0, 2.0)
        } else {
            0.8
        };
        if self.active_preset_id.trim().is_empty() {
            self.active_preset_id = "original".to_string();
        }
        let trimmed_catalog = self.catalog_url.trim().to_string();
        if trimmed_catalog.is_empty()
            || crate::packs::catalog::validate_github_https_url(&trimmed_catalog).is_err()
        {
            self.catalog_url = DEFAULT_CATALOG_URL.to_string();
        } else {
            self.catalog_url = trimmed_catalog;
        }
        for profile in self.mic_profiles.values_mut() {
            *profile = profile.sanitized();
        }
        self.scenes = self
            .scenes
            .into_iter()
            .map(SceneDefinition::sanitized)
            .collect();
        self.hotkeys = self.hotkeys.sanitized();
        self
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub version: String,
    pub os: String,
    pub arch: String,
    pub is_portable: bool,
    pub config_path: String,
    pub storage_dir: String,
}

pub struct ConfigState {
    pub config: RwLock<AppConfig>,
    pub is_portable: bool,
    pub storage_dir: PathBuf,
    pub config_path: PathBuf,
}

impl ConfigState {
    pub fn load_or_init() -> Self {
        let (is_portable, storage_dir) = resolve_storage_location();
        let config_path = storage_dir.join("config.json");
        let config = read_config_file(&config_path).unwrap_or_default().sanitize();

        Self {
            config: RwLock::new(config),
            is_portable,
            storage_dir,
            config_path,
        }
    }

    pub fn reload_from_disk(&self) -> Result<AppConfig, String> {
        let fresh = read_config_file(&self.config_path)
            .unwrap_or_default()
            .sanitize();
        let mut guard = self
            .config
            .write()
            .map_err(|_| "Verrou interne de configuration corrompu.".to_string())?;
        *guard = fresh.clone();
        Ok(fresh)
    }

    pub fn presets_dir(&self) -> PathBuf {
        self.storage_dir.join("presets")
    }

    pub fn packs_dir(&self) -> PathBuf {
        self.storage_dir.join("packs")
    }

    pub fn recordings_dir(&self) -> PathBuf {
        self.storage_dir.join("recordings")
    }

    pub fn exports_dir(&self) -> PathBuf {
        self.storage_dir.join("exports")
    }

    pub fn cache_dir(&self) -> PathBuf {
        self.storage_dir.join("cache")
    }

    pub fn soundboard_dir(&self) -> PathBuf {
        self.storage_dir.join("soundboard")
    }

    pub fn snapshot(&self) -> Result<AppConfig, String> {
        self.config
            .read()
            .map(|cfg| cfg.clone())
            .map_err(|_| "Verrou interne de configuration corrompu.".to_string())
    }

    pub fn minimize_to_tray(&self) -> bool {
        self.config
            .read()
            .map(|cfg| cfg.minimize_to_tray)
            .unwrap_or(true)
    }

    pub fn low_footprint_tray_mode(&self) -> bool {
        self.config
            .read()
            .map(|cfg| cfg.low_footprint_tray_mode)
            .unwrap_or(true)
    }

    pub fn language(&self) -> String {
        self.config
            .read()
            .map(|cfg| cfg.language.clone())
            .unwrap_or_else(|_| "fr".to_string())
    }

    pub fn get_mic_profile_for(&self, device_key: &str) -> Result<MicProfile, String> {
        let cfg = self.snapshot()?;
        Ok(cfg
            .mic_profiles
            .get(device_key)
            .copied()
            .unwrap_or_default()
            .sanitized())
    }

    pub fn save_mic_profile_for(
        &self,
        device_key: String,
        profile: MicProfile,
    ) -> Result<MicProfile, String> {
        let clean = profile.sanitized();
        let mut guard = self
            .config
            .write()
            .map_err(|_| "Verrou interne de configuration corrompu.".to_string())?;
        guard.mic_profiles.insert(device_key, clean);
        write_config_file(&self.config_path, &guard)?;
        Ok(clean)
    }

    pub fn update_and_persist<F: FnOnce(&mut AppConfig)>(
        &self,
        mutate: F,
    ) -> Result<AppConfig, String> {
        let mut guard = self
            .config
            .write()
            .map_err(|_| "Verrou interne de configuration corrompu.".to_string())?;
        mutate(&mut guard);
        let sanitized = guard.clone().sanitize();
        write_config_file(&self.config_path, &sanitized)?;
        *guard = sanitized.clone();
        Ok(sanitized)
    }
}

fn resolve_storage_location() -> (bool, PathBuf) {
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            if exe_dir.join("portable.flag").exists() {
                return (true, exe_dir.join("data"));
            }
        }
    }

    if let Some(base_dirs) = BaseDirs::new() {
        return (false, base_dirs.config_dir().join("VoxLab"));
    }

    let fallback = std::env::current_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("data");
    (false, fallback)
}

fn read_config_file(path: &Path) -> Option<AppConfig> {
    let raw = fs::read_to_string(path).ok()?;
    serde_json::from_str::<AppConfig>(&raw).ok()
}

fn write_config_file(path: &Path, config: &AppConfig) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Impossible de créer le dossier de configuration : {e}"))?;
    }

    let serialized = serde_json::to_string_pretty(config)
        .map_err(|e| format!("Erreur de sérialisation de la configuration : {e}"))?;

    fs::write(path, serialized)
        .map_err(|e| format!("Impossible d'écrire la configuration sur disque : {e}"))
}

fn formatted_os_name() -> String {
    #[cfg(target_os = "windows")]
    {
        "Windows 10/11".to_string()
    }
    #[cfg(target_os = "linux")]
    {
        "Linux".to_string()
    }
    #[cfg(target_os = "macos")]
    {
        "macOS".to_string()
    }
    #[cfg(not(any(target_os = "windows", target_os = "linux", target_os = "macos")))]
    {
        std::env::consts::OS.to_string()
    }
}

#[tauri::command]
pub fn get_config(state: State<'_, ConfigState>) -> Result<AppConfig, String> {
    state.snapshot()
}

#[tauri::command]
pub fn save_config(
    app: AppHandle,
    state: State<'_, ConfigState>,
    engine: State<'_, AudioEngineState>,
    sb: State<'_, SoundboardState>,
    config: AppConfig,
) -> Result<AppConfig, String> {
    let sanitized = config.sanitize();
    write_config_file(&state.config_path, &sanitized)?;

    {
        let mut guard = state
            .config
            .write()
            .map_err(|_| "Verrou interne de configuration corrompu.".to_string())?;
        *guard = sanitized.clone();
    }

    let _ = crate::update_tray_language(&app, &sanitized.language);
    engine.set_telemetry_refresh_hz(if sanitized.potato_mode { 10 } else { 30 });
    engine.apply_voice_mode_config(sanitized.voice_mode, sanitized.hold_voice_click_sfx);

    let effective_hk = crate::hotkeys::collect_effective_hotkeys(&sanitized, Some(&sb));
    let _ = crate::hotkeys::apply_hotkeys(&app, &effective_hk);

    Ok(sanitized)
}

#[tauri::command]
pub fn get_app_info(state: State<'_, ConfigState>) -> Result<AppInfo, String> {
    Ok(AppInfo {
        version: env!("CARGO_PKG_VERSION").to_string(),
        os: formatted_os_name(),
        arch: std::env::consts::ARCH.to_string(),
        is_portable: state.is_portable,
        config_path: state.config_path.to_string_lossy().into_owned(),
        storage_dir: state.storage_dir.to_string_lossy().into_owned(),
    })
}

// ---------------------------------------------------------------------------
// Quick RP Scenes IPC Commands
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn list_scenes(state: State<'_, ConfigState>) -> Result<Vec<SceneDefinition>, String> {
    Ok(state.snapshot()?.scenes)
}

#[tauri::command]
pub fn save_scene(
    app: AppHandle,
    state: State<'_, ConfigState>,
    sb: State<'_, SoundboardState>,
    scene: SceneDefinition,
) -> Result<Vec<SceneDefinition>, String> {
    let clean = scene.sanitized();
    let updated = state.update_and_persist(|cfg| {
        if let Some(existing) = cfg.scenes.iter_mut().find(|s| s.id == clean.id) {
            *existing = clean.clone();
        } else {
            cfg.scenes.push(clean.clone());
        }
    })?;
    let effective_hk = crate::hotkeys::collect_effective_hotkeys(&updated, Some(&sb));
    let _ = crate::hotkeys::apply_hotkeys(&app, &effective_hk);
    let _ = app.emit("voxlab-state-sync", "scenes-updated");
    Ok(updated.scenes)
}

#[tauri::command]
pub fn delete_scene(
    app: AppHandle,
    state: State<'_, ConfigState>,
    sb: State<'_, SoundboardState>,
    scene_id: String,
) -> Result<Vec<SceneDefinition>, String> {
    let updated = state.update_and_persist(|cfg| {
        cfg.scenes.retain(|s| s.id != scene_id);
        if cfg.active_scene_id.as_deref() == Some(scene_id.as_str()) {
            cfg.active_scene_id = None;
        }
    })?;
    let effective_hk = crate::hotkeys::collect_effective_hotkeys(&updated, Some(&sb));
    let _ = crate::hotkeys::apply_hotkeys(&app, &effective_hk);
    let _ = app.emit("voxlab-state-sync", "scenes-updated");
    Ok(updated.scenes)
}

pub fn activate_scene_internal(
    app: &AppHandle,
    config_state: &ConfigState,
    engine: &AudioEngineState,
    sb: &SoundboardState,
    scene_id: &str,
) -> Result<crate::audio::engine::EngineStateSnapshot, String> {
    let cfg = config_state.snapshot()?;
    let scene = cfg
        .scenes
        .iter()
        .find(|s| s.id == scene_id)
        .cloned()
        .ok_or_else(|| format!("Scène RP introuvable : {scene_id}"))?;

    // 1. Activate associated voice preset
    let _ = crate::packs::activate_preset_internal(config_state, engine, &scene.preset_id)?;

    // 2. Apply bypass & headphone monitor state
    engine.set_bypass_hrp_internal(scene.bypass_hrp);
    engine.set_monitor_enabled_internal(scene.monitor_enabled);

    // 3. Switch Soundboard active page if specified
    if let Some(ref page) = scene.soundboard_page {
        let _ = sb.set_active_page(page);
    }

    // 4. Persist active scene id
    let sid = scene.id.clone();
    let _ = config_state.update_and_persist(|c| {
        c.active_scene_id = Some(sid);
    });

    let _ = app.emit("voxlab-state-sync", "scene-activated");
    engine.snapshot()
}

#[tauri::command]
pub fn activate_scene(
    app: AppHandle,
    config_state: State<'_, ConfigState>,
    engine: State<'_, AudioEngineState>,
    sb: State<'_, SoundboardState>,
    scene_id: String,
) -> Result<crate::audio::engine::EngineStateSnapshot, String> {
    activate_scene_internal(&app, &config_state, &engine, &sb, &scene_id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scenes_and_m5_config_serialize_and_deserialize_cleanly() {
        let mut cfg = AppConfig::default();
        assert_eq!(cfg.voice_mode, VoiceActivationMode::Toggle);
        assert_eq!(cfg.scenes.len(), 2);

        cfg.voice_mode = VoiceActivationMode::HoldToVoice;
        cfg.scenes.push(SceneDefinition {
            id: "Boss Raid!".into(),
            name: "Boss Raid".into(),
            icon: "flame".into(),
            color: "#ef4444".into(),
            preset_id: "demon-boss".into(),
            soundboard_page: Some("RP / Pirate".into()),
            monitor_enabled: true,
            bypass_hrp: false,
            hotkey: Some("alt + f10".into()),
        });

        let json = serde_json::to_string(&cfg).expect("serialize config");
        let parsed: AppConfig = serde_json::from_str::<AppConfig>(&json)
            .expect("deserialize config")
            .sanitize();
        assert_eq!(parsed.voice_mode, VoiceActivationMode::HoldToVoice);
        let boss = parsed
            .scenes
            .iter()
            .find(|s| s.id == "boss-raid")
            .expect("sanitized scene id");
        assert_eq!(boss.preset_id, "demon-boss");
        assert_eq!(boss.hotkey.as_deref(), Some("Alt+F10"));
        assert!(boss.monitor_enabled);
        assert!(!boss.bypass_hrp);
    }
}
