use directories::BaseDirs;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::RwLock;
use tauri::State;

pub const VALID_THEMES: &[&str] = &[
    "voxlab-cyber",
    "obsidian-amber",
    "midnight-neon",
    "minimal-dark",
];

pub const VALID_LANGUAGES: &[&str] = &["fr", "en"];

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
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            theme: "voxlab-cyber".to_string(),
            animated_theme: true,
            potato_mode: false,
            minimize_to_tray: true,
            language: "fr".to_string(),
            input_device_id: None,
            monitor_device_id: None,
            virtual_output_device_id: None,
        }
    }
}

impl AppConfig {
    pub fn sanitize(mut self) -> Self {
        if !VALID_THEMES.contains(&self.theme.as_str()) {
            self.theme = "voxlab-cyber".to_string();
        }
        if !VALID_LANGUAGES.contains(&self.language.as_str()) {
            self.language = "fr".to_string();
        }
        if self.potato_mode {
            self.animated_theme = false;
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
}

/// Detects `portable.flag` next to the current executable.
/// - If present: `./data/` relative to the executable directory.
/// - Otherwise: `%APPDATA%\VoxLab` on Windows (`~/.config/VoxLab` on Linux).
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

    // Last-resort fallback if user profile directories are unavailable.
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
    state
        .config
        .read()
        .map(|cfg| cfg.clone())
        .map_err(|_| "Verrou interne de configuration corrompu.".to_string())
}

#[tauri::command]
pub fn save_config(
    app: tauri::AppHandle,
    state: State<'_, ConfigState>,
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

    // Keep system tray menu labels synchronized with the active language.
    let _ = crate::update_tray_language(&app, &sanitized.language);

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
