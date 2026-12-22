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

const ALLOWED_PRESET_ASSET_EXTENSIONS: &[&str] = &["wav", "ogg", "png", "jpg", "webp"];

fn is_safe_preset_dir_id(id: &str) -> bool {
    !id.is_empty() && !id.starts_with('.') && crate::packs::sanitize_preset_id(id) == id
}

fn is_safe_single_filename(name: &str) -> bool {
    !name.is_empty()
        && !name.starts_with('.')
        && !name.contains('/')
        && !name.contains('\\')
        && !name.contains("..")
        && !name.contains(':')
        && !name.contains('\0')
}

fn is_safe_asset_file_name(name: &str) -> bool {
    if !is_safe_single_filename(name) {
        return false;
    }
    Path::new(name)
        .extension()
        .and_then(|e| e.to_str())
        .map(|ext| ALLOWED_PRESET_ASSET_EXTENSIONS.contains(&ext.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

fn is_safe_soundboard_audio_name(name: &str) -> bool {
    if !is_safe_single_filename(name) {
        return false;
    }
    let lower = name.to_ascii_lowercase();
    lower.ends_with(".wav") || lower.ends_with(".mp3") || lower.ends_with(".ogg")
}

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
        ["presets", preset_id, "preset.json"] if is_safe_preset_dir_id(preset_id) => true,
        ["presets", preset_id, "assets", asset_file]
            if is_safe_preset_dir_id(preset_id) && is_safe_asset_file_name(asset_file) =>
        {
            true
        }
        // Backwards-compatibility on import for legacy flat preset backups (`presets/<id>.json`)
        ["presets", file] if is_safe_single_filename(file) && file.ends_with(".json") => true,
        ["soundboard", file] if is_safe_soundboard_audio_name(file) => true,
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

        // Local user presets (`presets/<id>/preset.json`) + optional custom assets (`presets/<id>/assets/*`)
        let presets_dir = storage_dir.join("presets");
        if presets_dir.is_dir() {
            if let Ok(entries) = fs::read_dir(&presets_dir) {
                let mut dirs: Vec<_> = entries.flatten().collect();
                dirs.sort_by_key(|e| e.file_name());

                for entry in dirs {
                    let path = entry.path();
                    if !path.is_dir() {
                        continue;
                    }
                    let Some(preset_id) = path.file_name().and_then(|n| n.to_str()) else {
                        continue;
                    };
                    // Safely ignore hidden/staging folders (e.g. `.staging-*`) or invalid IDs / `..`
                    if !is_safe_preset_dir_id(preset_id) {
                        continue;
                    }

                    let preset_file = path.join("preset.json");
                    if !preset_file.is_file() {
                        continue;
                    }
                    if let Ok(bytes) = fs::read(&preset_file) {
                        zip.start_file(format!("presets/{preset_id}/preset.json"), options)
                            .map_err(|e| format!("Erreur ZIP preset : {e}"))?;
                        zip.write_all(&bytes)
                            .map_err(|e| format!("Erreur écriture ZIP preset : {e}"))?;
                        presets_count += 1;
                    }

                    let assets_dir = path.join("assets");
                    if assets_dir.is_dir() {
                        if let Ok(assets) = fs::read_dir(&assets_dir) {
                            let mut asset_entries: Vec<_> = assets.flatten().collect();
                            asset_entries.sort_by_key(|e| e.file_name());
                            for a in asset_entries {
                                let ap = a.path();
                                if !ap.is_file() {
                                    continue;
                                }
                                let Some(aname) = ap.file_name().and_then(|n| n.to_str()) else {
                                    continue;
                                };
                                if !is_safe_asset_file_name(aname) {
                                    continue;
                                }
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

        // Imported soundboard audio clips
        let sb_dir = storage_dir.join("soundboard");
        if sb_dir.is_dir() {
            if let Ok(entries) = fs::read_dir(&sb_dir) {
                let mut sb_entries: Vec<_> = entries.flatten().collect();
                sb_entries.sort_by_key(|e| e.file_name());
                for entry in sb_entries {
                    let path = entry.path();
                    if !path.is_file() {
                        continue;
                    }
                    let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
                        continue;
                    };
                    if !is_safe_soundboard_audio_name(name) {
                        continue;
                    }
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

        let remaining = BACKUP_MAX_UNCOMPRESSED_BYTES.saturating_sub(total_uncompressed);
        let mut buf = Vec::with_capacity(entry.size().min(4 * 1024 * 1024) as usize);
        entry
            .by_ref()
            .take(remaining.saturating_add(1))
            .read_to_end(&mut buf)
            .map_err(|e| format!("Erreur de lecture de « {name} » : {e}"))?;

        total_uncompressed = total_uncompressed.saturating_add(buf.len() as u64);
        if total_uncompressed > BACKUP_MAX_UNCOMPRESSED_BYTES {
            return Err("Archive de sauvegarde rejetée : taille décompressée excessive (> 120 Mo).".to_string());
        }

        staged_files.insert(name, buf);
    }

    if !staged_files.contains_key("config.json") && !staged_files.contains_key("soundboard.json") {
        return Err(
            "Archive non reconnue comme sauvegarde VOXLAB (config.json et soundboard.json absents)."
                .to_string(),
        );
    }

    // Validate ALL JSON payloads in memory before writing anything to disk
    let parsed_config: Option<AppConfig> = if let Some(raw) = staged_files.get("config.json") {
        let cfg: AppConfig = serde_json::from_slice(raw)
            .map_err(|e| format!("config.json invalide dans la sauvegarde : {e}"))?;
        Some(cfg.sanitize())
    } else {
        None
    };

    let parsed_soundboard: Option<crate::audio::soundboard::SoundboardStoreFile> =
        if let Some(raw) = staged_files.get("soundboard.json") {
            let parsed: crate::audio::soundboard::SoundboardStoreFile =
                serde_json::from_slice(raw)
                    .map_err(|e| format!("soundboard.json invalide dans la sauvegarde : {e}"))?;
            Some(crate::audio::soundboard::SoundboardStoreFile {
                schema_version: parsed.schema_version,
                settings: parsed.settings.sanitized(),
                pads: parsed
                    .pads
                    .into_iter()
                    .map(crate::audio::soundboard::SoundboardPad::sanitized)
                    .collect(),
            })
        } else {
            None
        };

    // Support canonical `presets/<id>/preset.json` (plus legacy flat `presets/<id>.json` migrated on restore)
    let mut validated_presets: HashMap<String, VoicePreset> = HashMap::new();
    let mut staged_keys: Vec<&String> = staged_files.keys().collect();
    staged_keys.sort();
    for name in staged_keys {
        let parts: Vec<&str> = name.split('/').filter(|s| !s.is_empty()).collect();
        let is_canonical =
            matches!(parts.as_slice(), ["presets", id, "preset.json"] if is_safe_preset_dir_id(id));
        let is_legacy_flat = matches!(parts.as_slice(), ["presets", file] if file.ends_with(".json"));

        if is_canonical || is_legacy_flat {
            let raw = &staged_files[name];
            let preset: VoicePreset = serde_json::from_slice(raw)
                .map_err(|e| format!("Preset invalide « {name} » : {e}"))?;
            let clean = preset.sanitized()?;
            if is_canonical || !validated_presets.contains_key(&clean.id) {
                validated_presets.insert(clean.id.clone(), clean);
            }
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
    if let Some(clean_sb) = parsed_soundboard {
        let json = serde_json::to_string_pretty(&clean_sb)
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
    let mut preset_ids: Vec<String> = validated_presets.keys().cloned().collect();
    preset_ids.sort();
    for pid in preset_ids {
        if let Some(preset) = validated_presets.get(&pid) {
            crate::packs::write_preset_disk(&presets_dir, preset)?;
            restored_presets += 1;
        }
    }

    // Restore preset assets (`presets/<id>/assets/*`) & soundboard audio clips (`soundboard/*`)
    let mut restored_audio_files = 0usize;
    for (name, raw) in &staged_files {
        let parts: Vec<&str> = name.split('/').filter(|s| !s.is_empty()).collect();
        if let ["presets", preset_id, "assets", asset_file] = parts.as_slice() {
            let dir = presets_dir.join(preset_id).join("assets");
            fs::create_dir_all(&dir)
                .map_err(|e| format!("Impossible de créer le dossier assets/ : {e}"))?;
            fs::write(dir.join(asset_file), raw)
                .map_err(|e| format!("Impossible d'écrire l'asset « {asset_file} » : {e}"))?;
        } else if let ["soundboard", audio_file] = parts.as_slice() {
            let dir = storage_dir.join("soundboard");
            fs::create_dir_all(&dir)
                .map_err(|e| format!("Impossible de créer soundboard/ : {e}"))?;
            fs::write(dir.join(audio_file), raw)
                .map_err(|e| format!("Impossible d'écrire « {audio_file} » : {e}"))?;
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
    use crate::audio::soundboard::{
        SoundPlayMode, SoundboardPad, SoundboardSettings, SoundboardStoreFile,
    };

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

        // 1. Write custom AppConfig
        let mut cfg = AppConfig::default();
        cfg.theme = "obsidian-amber".to_string();
        cfg.language = "en".to_string();
        cfg.hotkeys.enabled = true;
        cfg.active_preset_id = "capitaine-custom".to_string();
        fs::write(
            src_dir.join("config.json"),
            serde_json::to_string_pretty(&cfg).unwrap(),
        )
        .unwrap();

        // 2. Write custom local voice preset via canonical `presets/<id>/preset.json` + associated asset
        let mut custom_preset = crate::packs::builtin_presets().remove(1);
        custom_preset.id = "capitaine-custom".to_string();
        custom_preset.name = "Capitaine Custom".to_string();
        custom_preset.built_in = false;
        custom_preset.source = crate::packs::PresetSource::Local;
        crate::packs::write_preset_disk(&src_dir.join("presets"), &custom_preset).unwrap();

        let custom_ir_bytes = b"RIFF_FAKE_IR_PAYLOAD_48K".to_vec();
        let src_asset_dir = src_dir.join("presets").join("capitaine-custom").join("assets");
        fs::create_dir_all(&src_asset_dir).unwrap();
        fs::write(src_asset_dir.join("cabine_ir.wav"), &custom_ir_bytes).unwrap();

        // Hidden staging dir & invalid files in presets/ MUST be safely ignored on export
        let staging_dir = src_dir.join("presets").join(".staging-tmp");
        fs::create_dir_all(&staging_dir).unwrap();
        fs::write(staging_dir.join("preset.json"), b"{}").unwrap();

        // 3. Write custom soundboard.json + custom audio clip
        let mut sb_settings = SoundboardSettings::default();
        sb_settings.master_volume = 0.72;
        sb_settings.duck_amount_db = -14.0;
        let sb_store = SoundboardStoreFile {
            schema_version: 1,
            settings: sb_settings,
            pads: vec![SoundboardPad {
                id: "corne-custom".to_string(),
                name: "Corne Custom".to_string(),
                color: "#d8b88c".to_string(),
                icon: "megaphone".to_string(),
                category: "rp".to_string(),
                page: "RP / Pirate".to_string(),
                volume: 0.9,
                play_mode: SoundPlayMode::Once,
                hotkey: Some("Ctrl+Alt+F9".to_string()),
                auto_normalize: true,
                duck_mic: true,
                favorite: true,
                built_in: false,
                builtin_kind: None,
                file_name: Some("corne-custom.wav".to_string()),
                duration_sec: 1.5,
            }],
        };
        fs::write(
            src_dir.join("soundboard.json"),
            serde_json::to_string_pretty(&sb_store).unwrap(),
        )
        .unwrap();
        let sb_clip_bytes = b"RIFF_CUSTOM_SOUNDBOARD_CLIP".to_vec();
        fs::write(src_dir.join("soundboard").join("corne-custom.wav"), &sb_clip_bytes).unwrap();

        // 4. Export backup ZIP & inspect canonical archive layout
        let (zip_bytes, presets_count, sb_files_count) =
            build_backup_zip_bytes(&src_dir).expect("export backup");
        assert_eq!(presets_count, 1);
        assert_eq!(sb_files_count, 1);

        {
            let mut zf = ZipArchive::new(Cursor::new(&zip_bytes)).unwrap();
            let names: Vec<String> = (0..zf.len())
                .map(|i| zf.by_index(i).unwrap().name().to_string())
                .collect();
            assert!(names.contains(&"presets/capitaine-custom/preset.json".to_string()));
            assert!(names.contains(&"presets/capitaine-custom/assets/cabine_ir.wav".to_string()));
            assert!(names.contains(&"config.json".to_string()));
            assert!(names.contains(&"soundboard.json".to_string()));
            assert!(names.contains(&"soundboard/corne-custom.wav".to_string()));
            assert!(!names.iter().any(|n| n.contains(".staging-tmp")));
        }

        // 5. Restore backup ZIP into clean folder & verify exact parity via packs loader
        let restored = restore_backup_zip_bytes(&dst_dir, &zip_bytes).expect("restore backup");
        assert!(restored.restored_config);
        assert!(restored.restored_soundboard);
        assert_eq!(restored.restored_presets, 1);
        assert_eq!(restored.restored_audio_files, 1);

        let restored_cfg: AppConfig =
            serde_json::from_str(&fs::read_to_string(dst_dir.join("config.json")).unwrap())
                .unwrap();
        assert_eq!(restored_cfg.theme, "obsidian-amber");
        assert_eq!(restored_cfg.language, "en");
        assert!(restored_cfg.hotkeys.enabled);
        assert_eq!(restored_cfg.active_preset_id, "capitaine-custom");

        // Must be directly loadable by `packs::load_preset_by_id` at `presets/<id>/preset.json`
        let restored_preset =
            crate::packs::load_preset_by_id(&dst_dir.join("presets"), "capitaine-custom")
                .expect("restored custom preset must load via preset_json_path");
        assert_eq!(restored_preset, custom_preset.sanitized().unwrap());
        assert_eq!(
            fs::read(
                dst_dir
                    .join("presets")
                    .join("capitaine-custom")
                    .join("assets")
                    .join("cabine_ir.wav")
            )
            .unwrap(),
            custom_ir_bytes
        );

        let restored_sb: SoundboardStoreFile =
            serde_json::from_str(&fs::read_to_string(dst_dir.join("soundboard.json")).unwrap())
                .unwrap();
        assert!((restored_sb.settings.master_volume - 0.72).abs() < 1e-4);
        assert!((restored_sb.settings.duck_amount_db - (-14.0)).abs() < 1e-4);
        assert_eq!(restored_sb.pads.len(), 1);
        assert_eq!(restored_sb.pads[0].id, "corne-custom");
        assert_eq!(restored_sb.pads[0].hotkey.as_deref(), Some("Ctrl+Alt+F9"));
        assert_eq!(
            fs::read(dst_dir.join("soundboard").join("corne-custom.wav")).unwrap(),
            sb_clip_bytes
        );

        // 6. Malicious ZIPs with "../evil.txt" or "presets/../evil/preset.json" MUST be rejected atomically
        for evil_entry in ["../evil.txt", "presets/../evil/preset.json"] {
            let mut bad_cur = Cursor::new(Vec::<u8>::new());
            {
                let mut z = ZipWriter::new(&mut bad_cur);
                let opts = SimpleFileOptions::default();
                z.start_file("config.json", opts).unwrap();
                z.write_all(b"{}").unwrap();
                z.start_file(evil_entry, opts).unwrap();
                z.write_all(b"pwned").unwrap();
                z.finish().unwrap();
            }
            let evil_dir = tmp.join("evil-dst");
            let err = restore_backup_zip_bytes(&evil_dir, &bad_cur.into_inner())
                .expect_err("Expected Zip Slip rejection");
            assert!(
                err.contains("..") || err.contains("path traversal") || err.contains("rejet"),
                "Unexpected error for {evil_entry}: {err}"
            );
            assert!(!tmp.join("evil.txt").exists());
            assert!(!evil_dir.join("config.json").exists());
        }

        let _ = fs::remove_dir_all(&tmp);
    }
}
