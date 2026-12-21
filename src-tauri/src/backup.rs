use crate::audio::engine::AudioEngineState;
use crate::audio::soundboard::SoundboardState;
use crate::config::{AppConfig, ConfigState};
use crate::packs::VoicePreset;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::io::{Cursor, Read, Write};
use std::path::Path;
use tauri::{AppHandle, Emitter, State};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

pub const BACKUP_SCHEMA_VERSION: u32 = 1;
pub const BACKUP_MAX_COMPRESSED_BYTES: usize = 50 * 1024 * 1024; // 50 MiB
pub const BACKUP_MAX_UNCOMPRESSED_BYTES: u64 = 120 * 1024 * 1024; // 120 MiB

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupManifest {
    pub schema_version: u32,
    pub app_version: String,
    pub created_at_unix: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupExportResult {
    pub file_path: String,
    pub file_name: String,
    pub size_bytes: usize,
    pub presets_count: usize,
    pub soundboard_files_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupImportResult {
    pub restored_config: bool,
    pub restored_presets: usize,
    pub restored_soundboard: bool,
    pub restored_audio_files: usize,
}

/// Strictly validates every path inside a backup ZIP archive against Zip Slip / path traversal.
pub fn validate_backup_zip_path(entry_name: &str) -> Result<Vec<&str>, String> {
    if entry_name.is_empty()
        || entry_name.contains('\0')
        || entry_name.starts_with('/')
        || entry_name.starts_with('\\')
        || entry_name.contains('\\')
        || entry_name.contains(':')
    {
        return Err(format!("Chemin dangereux rejeté dans la sauvegarde : « {entry_name} »."));
    }

    let parts: Vec<&str> = entry_name.split('/').filter(|s| !s.is_empty()).collect();
    if parts.is_empty() {
        return Err("Entrée ZIP vide rejetée.".to_string());
    }
    for &p in &parts {
        if p == "." || p == ".." {
            return Err(format!(
                "Tentative de path traversal (« .. ») rejetée dans la sauvegarde : « {entry_name} »."
            ));
        }
    }

    let allowed = match parts.as_slice() {
        ["backup_manifest.json"] | ["config.json"] | ["soundboard.json"] => true,
        ["presets", file] if file.ends_with(".json") => true,
        ["presets", _preset_id, "assets", _asset_file] => true,
        ["soundboard", file] => {
            let lower = file.to_ascii_lowercase();
            lower.ends_with(".wav") || lower.ends_with(".mp3") || lower.ends_with(".ogg")
        }
        _ => false,
    };

    if !allowed {
        return Err(format!(
            "Emplacement non autorisé dans la sauvegarde : « {entry_name} »."
        ));
    }

    Ok(parts)
}

pub fn build_backup_zip_bytes(storage_dir: &Path) -> Result<(Vec<u8>, usize, usize), String> {
    let mut cursor = Cursor::new(Vec::<u8>::new());
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
    let mut presets_count = 0usize;
    let mut soundboard_files_count = 0usize;

    {
        let mut zip = ZipWriter::new(&mut cursor);

        let manifest = BackupManifest {
            schema_version: BACKUP_SCHEMA_VERSION,
            app_version: env!("CARGO_PKG_VERSION").to_string(),
            created_at_unix: std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_secs())
                .unwrap_or(0),
        };
        let manifest_json = serde_json::to_string_pretty(&manifest)
            .map_err(|e| format!("Erreur sérialisation backup_manifest.json : {e}"))?;
        zip.start_file("backup_manifest.json", options)
            .map_err(|e| format!("Erreur ZIP manifest : {e}"))?;
        zip.write_all(manifest_json.as_bytes())
            .map_err(|e| format!("Erreur écriture ZIP manifest : {e}"))?;

        let cfg_path = storage_dir.join("config.json");
        if cfg_path.is_file() {
            if let Ok(bytes) = fs::read(&cfg_path) {
                zip.start_file("config.json", options)
                    .map_err(|e| format!("Erreur ZIP config.json : {e}"))?;
                zip.write_all(&bytes)
                    .map_err(|e| format!("Erreur écriture ZIP config.json : {e}"))?;
            }
        }

        let sb_meta = storage_dir.join("soundboard.json");
        if sb_meta.is_file() {
            if let Ok(bytes) = fs::read(&sb_meta) {
                zip.start_file("soundboard.json", options)
                    .map_err(|e| format!("Erreur ZIP soundboard.json : {e}"))?;
                zip.write_all(&bytes)
                    .map_err(|e| format!("Erreur écriture ZIP soundboard.json : {e}"))?;
            }
        }

        // Local user presets + their optional custom assets
        let presets_dir = storage_dir.join("presets");
        if presets_dir.is_dir() {
            if let Ok(entries) = fs::read_dir(&presets_dir) {
                for entry in entries.flatten() {
                    let path = entry.path();
                    if path.is_file() && path.extension().and_then(|e| e.to_str()) == Some("json") {
                        if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                            if let Ok(bytes) = fs::read(&path) {
                                zip.start_file(format!("presets/{name}"), options)
                                    .map_err(|e| format!("Erreur ZIP preset : {e}"))?;
                                zip.write_all(&bytes)
                                    .map_err(|e| format!("Erreur écriture ZIP preset : {e}"))?;
                                presets_count += 1;
                            }
                        }
                    } else if path.is_dir() {
                        if let Some(preset_id) = path.file_name().and_then(|n| n.to_str()) {
                            let assets_dir = path.join("assets");
                            if assets_dir.is_dir() {
                                if let Ok(assets) = fs::read_dir(&assets_dir) {
                                    for a in assets.flatten() {
                                        let ap = a.path();
                                        if ap.is_file() {
                                            if let Some(aname) = ap.file_name().and_then(|n| n.to_str()) {
                                                if let Ok(bytes) = fs::read(&ap) {
                                                    zip.start_file(
                                                        format!("presets/{preset_id}/assets/{aname}"),
                                                        options,
                                                    )
                                                    .map_err(|e| format!("Erreur ZIP asset : {e}"))?;
                                                    zip.write_all(&bytes)
                                                        .map_err(|e| format!("Erreur écriture ZIP asset : {e}"))?;
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Imported soundboard audio clips
        let sb_dir = storage_dir.join("soundboard");
        if sb_dir.is_dir() {
            if let Ok(entries) = fs::read_dir(&sb_dir) {
                for entry in entries.flatten() {
                    let path = entry.path();
                    if path.is_file() {
                        if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                            let lower = name.to_ascii_lowercase();
                            if lower.ends_with(".wav") || lower.ends_with(".mp3") || lower.ends_with(".ogg") {
                                if let Ok(bytes) = fs::read(&path) {
                                    zip.start_file(format!("soundboard/{name}"), options)
                                        .map_err(|e| format!("Erreur ZIP soundboard : {e}"))?;
                                    zip.write_all(&bytes)
                                        .map_err(|e| format!("Erreur écriture ZIP soundboard : {e}"))?;
                                    soundboard_files_count += 1;
                                }
                            }
                        }
                    }
                }
            }
        }

        zip.finish().map_err(|e| format!("Finalisation ZIP sauvegarde échouée : {e}"))?;
    }

    Ok((cursor.into_inner(), presets_count, soundboard_files_count))
}

/// Validates and restores a full backup ZIP archive into `storage_dir` atomically (validate-all before writing).
pub fn restore_backup_zip_bytes(
    storage_dir: &Path,
    bytes: &[u8],
) -> Result<BackupImportResult, String> {
    if bytes.is_empty() {
        return Err("Archive de sauvegarde vide.".to_string());
    }
    if bytes.len() > BACKUP_MAX_COMPRESSED_BYTES {
        return Err("Archive de sauvegarde trop volumineuse (max 50 Mo).".to_string());
    }

    let mut archive = ZipArchive::new(Cursor::new(bytes))
        .map_err(|e| format!("Archive ZIP de sauvegarde invalide : {e}"))?;

    let mut total_uncompressed = 0u64;
    let mut staged_files: HashMap<String, Vec<u8>> = HashMap::new();

    // Pass 1: Strict security audit & in-memory staging before touching disk
    for i in 0..archive.len() {
        let mut entry = archive
            .by_index(i)
            .map_err(|e| format!("Lecture entrée ZIP impossible : {e}"))?;
        if entry.is_dir() {
            continue;
        }
        let name = entry.name().to_string();
        let _parts = validate_backup_zip_path(&name)?;

        total_uncompressed = total_uncompressed.saturating_add(entry.size());
        if total_uncompressed > BACKUP_MAX_UNCOMPRESSED_BYTES {
            return Err("Archive de sauvegarde rejetée : taille décompressée excessive (> 120 Mo).".to_string());
        }

        let mut buf = Vec::with_capacity(entry.size().min(4 * 1024 * 1024) as usize);
        entry
            .read_to_end(&mut buf)
            .map_err(|e| format!("Erreur de lecture de « {name} » : {e}"))?;
        staged_files.insert(name, buf);
    }

    if !staged_files.contains_key("config.json") && !staged_files.contains_key("soundboard.json") {
        return Err(
            "Archive non reconnue comme sauvegarde VOXLAB (config.json et soundboard.json absents)."
                .to_string(),
        );
    }

    // Validate JSON payloads before writing anything to disk
    let parsed_config: Option<AppConfig> = if let Some(raw) = staged_files.get("config.json") {
        let cfg: AppConfig = serde_json::from_slice(raw)
            .map_err(|e| format!("config.json invalide dans la sauvegarde : {e}"))?;
        Some(cfg.sanitize())
    } else {
        None
    };

    let mut validated_presets: Vec<(String, VoicePreset)> = Vec::new();
    for (name, raw) in &staged_files {
        if name.starts_with("presets/") && name.ends_with(".json") && name.matches('/').count() == 1 {
            let preset: VoicePreset = serde_json::from_slice(raw)
                .map_err(|e| format!("Preset invalide « {name} » : {e}"))?;
            let clean = preset.sanitized()?;
            validated_presets.push((name.clone(), clean));
        }
    }

    // Pass 2: Persist validated backup files
    fs::create_dir_all(storage_dir)
        .map_err(|e| format!("Impossible de créer le dossier de stockage : {e}"))?;

    let mut restored_config = false;
    if let Some(cfg) = parsed_config {
        let json = serde_json::to_string_pretty(&cfg)
            .map_err(|e| format!("Erreur sérialisation config.json : {e}"))?;
        fs::write(storage_dir.join("config.json"), json)
            .map_err(|e| format!("Impossible d'écrire config.json : {e}"))?;
        restored_config = true;
    }

    let mut restored_soundboard = false;
    if let Some(raw) = staged_files.get("soundboard.json") {
        // Validate structure cleanly
        let parsed: crate::audio::soundboard::SoundboardStoreFile = serde_json::from_slice(raw)
            .map_err(|e| format!("soundboard.json invalide dans la sauvegarde : {e}"))?;
        let clean = crate::audio::soundboard::SoundboardStoreFile {
            schema_version: parsed.schema_version,
            settings: parsed.settings.sanitized(),
            pads: parsed
                .pads
                .into_iter()
                .map(crate::audio::soundboard::SoundboardPad::sanitized)
                .collect(),
        };
        let json = serde_json::to_string_pretty(&clean)
            .map_err(|e| format!("Erreur sérialisation soundboard.json : {e}"))?;
        fs::write(storage_dir.join("soundboard.json"), json)
            .map_err(|e| format!("Impossible d'écrire soundboard.json : {e}"))?;
        restored_soundboard = true;
    }

    let presets_dir = storage_dir.join("presets");
    if !validated_presets.is_empty() {
        fs::create_dir_all(&presets_dir)
            .map_err(|e| format!("Impossible de créer presets/ : {e}"))?;
    }
    let mut restored_presets = 0usize;
    for (_, preset) in validated_presets {
        let out_path = presets_dir.join(format!("{}.json", preset.id));
        let json = serde_json::to_string_pretty(&preset)
            .map_err(|e| format!("Erreur sérialisation preset : {e}"))?;
        fs::write(out_path, json)
            .map_err(|e| format!("Impossible d'écrire le preset : {e}"))?;
        restored_presets += 1;
    }

    // Restore preset assets & soundboard audio clips
    let mut restored_audio_files = 0usize;
    for (name, raw) in &staged_files {
        let parts: Vec<&str> = name.split('/').collect();
        if parts.len() == 4 && parts[0] == "presets" && parts[2] == "assets" {
            let dir = presets_dir.join(parts[1]).join("assets");
            fs::create_dir_all(&dir)
                .map_err(|e| format!("Impossible de créer le dossier assets/ : {e}"))?;
            fs::write(dir.join(parts[3]), raw)
                .map_err(|e| format!("Impossible d'écrire l'asset « {} » : {e}", parts[3]))?;
        } else if parts.len() == 2 && parts[0] == "soundboard" {
            let dir = storage_dir.join("soundboard");
            fs::create_dir_all(&dir)
                .map_err(|e| format!("Impossible de créer soundboard/ : {e}"))?;
            fs::write(dir.join(parts[1]), raw)
                .map_err(|e| format!("Impossible d'écrire « {} » : {e}", parts[1]))?;
            restored_audio_files += 1;
        }
    }

    Ok(BackupImportResult {
        restored_config,
        restored_presets,
        restored_soundboard,
        restored_audio_files,
    })
}

#[tauri::command]
pub fn export_full_backup(
    config_state: State<'_, ConfigState>,
) -> Result<BackupExportResult, String> {
    let (bytes, presets_count, soundboard_files_count) =
        build_backup_zip_bytes(&config_state.storage_dir)?;
    let exports_dir = config_state.exports_dir();
    fs::create_dir_all(&exports_dir)
        .map_err(|e| format!("Impossible de créer exports/ : {e}"))?;

    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let file_name = format!("voxlab-backup-{stamp}.zip");
    let file_path = exports_dir.join(&file_name);
    fs::write(&file_path, &bytes)
        .map_err(|e| format!("Impossible d'enregistrer la sauvegarde : {e}"))?;

    Ok(BackupExportResult {
        file_path: file_path.to_string_lossy().into_owned(),
        file_name,
        size_bytes: bytes.len(),
        presets_count,
        soundboard_files_count,
    })
}

#[tauri::command]
pub fn import_full_backup(
    app: AppHandle,
    config_state: State<'_, ConfigState>,
    sb: State<'_, SoundboardState>,
    engine: State<'_, AudioEngineState>,
    bytes: Vec<u8>,
) -> Result<BackupImportResult, String> {
    let result = restore_backup_zip_bytes(&config_state.storage_dir, &bytes)?;

    // Reload config, soundboard, hotkeys & active preset live
    if let Ok(reloaded_cfg) = config_state.reload_from_disk() {
        let _ = crate::update_tray_language(&app, &reloaded_cfg.language);
        engine.set_telemetry_refresh_hz(if reloaded_cfg.potato_mode { 10 } else { 30 });
        engine.apply_voice_mode_config(reloaded_cfg.voice_mode, reloaded_cfg.hold_voice_click_sfx);
        let _ = sb.reload_from_disk();
        engine.apply_soundboard_settings(&sb.settings());
        let effective_hk = crate::hotkeys::collect_effective_hotkeys(&reloaded_cfg, Some(&sb));
        let _ = crate::hotkeys::apply_hotkeys(&app, &effective_hk);
        let _ = crate::packs::activate_preset_internal(
            &config_state,
            &engine,
            &reloaded_cfg.active_preset_id,
        );
    }

    let _ = app.emit("voxlab-state-sync", "backup-imported");
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn backup_export_import_roundtrip_and_zip_slip_rejection() {
        let tmp = std::env::temp_dir().join(format!(
            "voxlab-backup-test-{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let src_dir = tmp.join("src");
        let dst_dir = tmp.join("dst");
        fs::create_dir_all(src_dir.join("presets")).unwrap();
        fs::create_dir_all(src_dir.join("soundboard")).unwrap();

        let mut cfg = AppConfig::default();
        cfg.theme = "obsidian-amber".to_string();
        cfg.hotkeys.enabled = true;
        fs::write(
            src_dir.join("config.json"),
            serde_json::to_string_pretty(&cfg).unwrap(),
        )
        .unwrap();

        let preset = crate::packs::builtin_presets().remove(1);
        fs::write(
            src_dir.join("presets").join("custom-radio.json"),
            serde_json::to_string_pretty(&preset).unwrap(),
        )
        .unwrap();

        let (zip_bytes, presets_count, _) = build_backup_zip_bytes(&src_dir).expect("export backup");
        assert_eq!(presets_count, 1);

        let restored = restore_backup_zip_bytes(&dst_dir, &zip_bytes).expect("restore backup");
        assert!(restored.restored_config);
        assert_eq!(restored.restored_presets, 1);
        let restored_cfg: AppConfig =
            serde_json::from_str(&fs::read_to_string(dst_dir.join("config.json")).unwrap())
                .unwrap();
        assert_eq!(restored_cfg.theme, "obsidian-amber");
        assert!(restored_cfg.hotkeys.enabled);

        // Build malicious ZIP with "../evil.txt" -> MUST be rejected before writing anything
        let mut bad_cur = Cursor::new(Vec::<u8>::new());
        {
            let mut z = ZipWriter::new(&mut bad_cur);
            let opts = SimpleFileOptions::default();
            z.start_file("config.json", opts).unwrap();
            z.write_all(b"{}").unwrap();
            z.start_file("../evil.txt", opts).unwrap();
            z.write_all(b"pwned").unwrap();
            z.finish().unwrap();
        }
        let evil_dir = tmp.join("evil-dst");
        let err = restore_backup_zip_bytes(&evil_dir, &bad_cur.into_inner())
            .expect_err("Expected Zip Slip rejection");
        assert!(err.contains("..") || err.contains("path traversal") || err.contains("rejet"));
        assert!(!tmp.join("evil.txt").exists());
        assert!(!evil_dir.join("config.json").exists());

        let _ = fs::remove_dir_all(&tmp);
    }
}
