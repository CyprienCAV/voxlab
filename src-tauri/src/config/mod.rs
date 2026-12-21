use crate::audio::dsp::clean_mic::CleanMicParams;
use crate::audio::dsp::pitch_formant::{
    LatencyMode, FORMANT_MAX_SEMITONES, FORMANT_MIN_SEMITONES, PITCH_MAX_SEMITONES,
    PITCH_MIN_SEMITONES,
};
use directories::BaseDirs;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::RwLock;
use tauri::State;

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
    app: tauri::AppHandle,
    state: State<'_, ConfigState>,
    engine: State<'_, crate::audio::engine::AudioEngineState>,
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
