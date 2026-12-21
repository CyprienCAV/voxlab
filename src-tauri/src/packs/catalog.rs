//! VOXLAB Milestone 4 — On-Demand GitHub Voice Catalog, SHA-256 Verification & Storage Manager.
//!
//! Zero audio thread blocking: all network I/O, SHA-256 verification, ZIP security auditing,
//! and disk storage inspection run asynchronously off the real-time DSP thread.

use super::{
    load_preset_by_id_in_dir, sanitize_preset_id, validate_and_extract_voxpack_bytes, PresetSource,
    VoicePreset, VOXPACK_MAX_BYTES,
};
use crate::audio::dsp::rack::apply_macros_to_nodes;
use crate::audio::engine::{check_preset_assets_dir, AudioEngineState};
use crate::config::ConfigState;
use futures_util::StreamExt;
use reqwest::redirect::Policy;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::RwLock;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, State};
use url::Url;

pub const CATALOG_SCHEMA_VERSION: u32 = 1;
pub const CATALOG_MAX_JSON_BYTES: usize = 2 * 1024 * 1024; // 2 MiB max index size
pub const CATALOG_MEMORY_TTL_SECS: u64 = 120;
pub const CATALOG_PROGRESS_EVENT: &str = "catalog-download-progress";

/// Strict allowlist of GitHub domains permitted for catalog index, `.voxpack` downloads, and previews.
pub const ALLOWED_GITHUB_HOSTS: &[&str] = &[
    "raw.githubusercontent.com",
    "github.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
    "codeload.github.com",
];

// ---------------------------------------------------------------------------
// Data Models (Backwards-compatible with `docs/VOXPACK_SPEC.md` + FR/EN)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogDocument {
    #[serde(alias = "schema_version")]
    pub schema_version: u32,
    #[serde(default, alias = "updated_at")]
    pub updated_at: Option<String>,
    #[serde(default)]
    pub packs: Vec<CatalogPackEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogPackEntry {
    pub id: String,
    pub name: String,
    #[serde(default, alias = "name_en")]
    pub name_en: Option<String>,
    #[serde(default)]
    pub description: String,
    #[serde(default, alias = "description_en")]
    pub description_en: Option<String>,
    #[serde(default = "default_catalog_author")]
    pub author: String,
    #[serde(default = "default_pack_version")]
    pub version: String,
    #[serde(default = "default_pack_category")]
    pub category: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default = "default_perf_tier", alias = "performance_tier")]
    pub performance_tier: String,
    #[serde(default, alias = "requires_gpu")]
    pub requires_gpu: bool,
    #[serde(default, alias = "size_bytes")]
    pub size_bytes: u64,
    pub sha256: String,
    #[serde(alias = "download_url")]
    pub download_url: String,
    #[serde(default, alias = "preview_url")]
    pub preview_url: Option<String>,
    #[serde(default)]
    pub voxcode: Option<String>,
}

fn default_catalog_author() -> String {
    "VOXLAB".to_string()
}

fn default_pack_version() -> String {
    "1.0.0".to_string()
}

fn default_pack_category() -> String {
    "ambiance".to_string()
}

fn default_perf_tier() -> String {
    "ultra-light".to_string()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CatalogPackStatus {
    Available,
    Installed,
    UpdateAvailable,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledPackMeta {
    pub voice_id: String,
    pub version: String,
    pub sha256: String,
    pub size_bytes: u64,
    pub installed_at_unix: u64,
    pub source_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogPackView {
    pub id: String,
    pub name: String,
    pub name_en: Option<String>,
    pub description: String,
    pub description_en: Option<String>,
    pub author: String,
    pub version: String,
    pub category: String,
    pub tags: Vec<String>,
    pub performance_tier: String,
    pub requires_gpu: bool,
    pub size_bytes: u64,
    pub sha256: String,
    pub download_url: String,
    pub preview_url: Option<String>,
    pub voxcode: Option<String>,
    pub status: CatalogPackStatus,
    pub installed_version: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CatalogFetchStatus {
    Ok,
    OfflineCache,
    NotPublished,
    NetworkError,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogFetchResult {
    pub status: CatalogFetchStatus,
    pub source_url: String,
    pub updated_at: Option<String>,
    pub from_cache: bool,
    pub error_message: Option<String>,
    pub packs: Vec<CatalogPackView>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogDownloadProgress {
    pub voice_id: String,
    pub stage: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub percent: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageCategoryStats {
    pub bytes: u64,
    pub item_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledPackStorageInfo {
    pub id: String,
    pub name: String,
    pub version: Option<String>,
    pub category: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageStats {
    pub packs: StorageCategoryStats,
    pub presets: StorageCategoryStats,
    pub recordings: StorageCategoryStats,
    pub cache: StorageCategoryStats,
    pub total_bytes: u64,
    pub installed_packs: Vec<InstalledPackStorageInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClearCacheResult {
    pub freed_bytes: u64,
    pub stats: StorageStats,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DiskCatalogCache {
    fetched_at_unix: u64,
    source_url: String,
    document: CatalogDocument,
}

struct MemoryCatalogCache {
    fetched_at: Instant,
    source_url: String,
    document: CatalogDocument,
}

pub struct CatalogState {
    client: reqwest::Client,
    memory_cache: RwLock<Option<MemoryCatalogCache>>,
}

impl Default for CatalogState {
    fn default() -> Self {
        Self::new()
    }
}

impl CatalogState {
    pub fn new() -> Self {
        let redirect_policy = Policy::custom(|attempt| {
            if attempt.previous().len() >= 5 {
                return attempt.error("Trop de redirections HTTP lors du téléchargement.");
            }
            if validate_github_https_url(attempt.url().as_str()).is_err() {
                return attempt.error("Redirection rejetée vers un domaine non autorisé ou non HTTPS.");
            }
            attempt.follow()
        });

        let client = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(8))
            .timeout(Duration::from_secs(25))
            .redirect(redirect_policy)
            .user_agent(format!("VOXLAB/{} (com.voxlab.studio)", env!("CARGO_PKG_VERSION")))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());

        Self {
            client,
            memory_cache: RwLock::new(None),
        }
    }

    pub fn invalidate_memory_cache(&self) {
        if let Ok(mut guard) = self.memory_cache.write() {
            *guard = None;
        }
    }
}

// ---------------------------------------------------------------------------
// Security & Validation Helpers
// ---------------------------------------------------------------------------

/// Strictly validates that `raw` is an `https://` URL pointing to an allowlisted GitHub host,
/// with no embedded credentials and no non-standard port.
pub fn validate_github_https_url(raw: &str) -> Result<Url, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("URL vide refusée.".to_string());
    }

    let parsed = Url::parse(trimmed).map_err(|e| format!("URL invalide : {e}"))?;

    if parsed.scheme() != "https" {
        return Err(format!(
            "Protocole refusé (« {} ») : seul HTTPS est autorisé.",
            parsed.scheme()
        ));
    }

    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("URL avec identifiants intégrés refusée.".to_string());
    }

    if let Some(port) = parsed.port() {
        if port != 443 {
            return Err(format!("Port non standard refusé : {port}."));
        }
    }

    let host = parsed
        .host_str()
        .map(|h| h.to_ascii_lowercase())
        .ok_or_else(|| "URL sans nom d'hôte refusée.".to_string())?;

    if !ALLOWED_GITHUB_HOSTS.contains(&host.as_str()) {
        return Err(format!(
            "Domaine non autorisé (« {host} ») : seuls les domaines GitHub officiels sont acceptés."
        ));
    }

    Ok(parsed)
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    encode_hex_lower(&digest)
}

pub fn encode_hex_lower(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
}

pub fn is_valid_sha256_hex(raw: &str) -> bool {
    let trimmed = raw.trim();
    trimmed.len() == 64 && trimmed.bytes().all(|b| b.is_ascii_hexdigit())
}

/// Computes SHA-256 on `bytes` and verifies strict case-insensitive equality against `expected_hex`.
pub fn verify_sha256_bytes(bytes: &[u8], expected_hex: &str) -> Result<String, String> {
    let expected = expected_hex.trim().to_ascii_lowercase();
    if !is_valid_sha256_hex(&expected) {
        return Err("Empreinte SHA-256 attendue invalide dans le manifeste catalogue.".to_string());
    }
    let actual = sha256_hex(bytes);
    if actual != expected {
        return Err(format!(
            "Échec de vérification SHA-256 : empreinte attendue {expected}, reçue {actual}."
        ));
    }
    Ok(actual)
}

pub fn validate_catalog_document(mut doc: CatalogDocument) -> Result<CatalogDocument, String> {
    if doc.schema_version != CATALOG_SCHEMA_VERSION {
        return Err(format!(
            "Version de schéma catalog.json non supportée : v{}.",
            doc.schema_version
        ));
    }

    let mut clean_packs = Vec::with_capacity(doc.packs.len());
    for mut entry in doc.packs.drain(..) {
        entry.id = sanitize_preset_id(&entry.id);
        if entry.id.is_empty() || entry.id == "original" {
            continue;
        }
        if validate_github_https_url(&entry.download_url).is_err() {
            continue;
        }
        if !is_valid_sha256_hex(&entry.sha256) {
            continue;
        }
        entry.sha256 = entry.sha256.trim().to_ascii_lowercase();
        if entry.size_bytes > VOXPACK_MAX_BYTES as u64 {
            continue;
        }
        entry.preview_url = entry
            .preview_url
            .filter(|u| validate_github_https_url(u).is_ok());
        if entry.name.trim().is_empty() {
            entry.name = entry.id.clone();
        }
        clean_packs.push(entry);
    }

    doc.packs = clean_packs;
    Ok(doc)
}

/// RAII drop guard ensuring temporary downloaded files are always removed even on early error.
struct TempFileGuard(PathBuf);

impl Drop for TempFileGuard {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

fn unix_now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

// ---------------------------------------------------------------------------
// Disk Cache & Installed Pack Metadata Helpers
// ---------------------------------------------------------------------------

fn catalog_cache_path(cache_dir: &Path) -> PathBuf {
    cache_dir.join("catalog.json")
}

fn pack_meta_path(packs_dir: &Path, voice_id: &str) -> PathBuf {
    packs_dir.join(voice_id).join("catalog_meta.json")
}

fn read_disk_catalog_cache(cache_dir: &Path) -> Option<DiskCatalogCache> {
    let raw = fs::read_to_string(catalog_cache_path(cache_dir)).ok()?;
    let parsed = serde_json::from_str::<DiskCatalogCache>(&raw).ok()?;
    let validated = validate_catalog_document(parsed.document).ok()?;
    Some(DiskCatalogCache {
        fetched_at_unix: parsed.fetched_at_unix,
        source_url: parsed.source_url,
        document: validated,
    })
}

fn write_disk_catalog_cache(
    cache_dir: &Path,
    source_url: &str,
    document: &CatalogDocument,
) -> Result<(), String> {
    fs::create_dir_all(cache_dir)
        .map_err(|e| format!("Impossible de créer le dossier cache : {e}"))?;
    let payload = DiskCatalogCache {
        fetched_at_unix: unix_now_secs(),
        source_url: source_url.to_string(),
        document: document.clone(),
    };
    let json = serde_json::to_string_pretty(&payload)
        .map_err(|e| format!("Erreur sérialisation cache catalogue : {e}"))?;
    fs::write(catalog_cache_path(cache_dir), json)
        .map_err(|e| format!("Impossible d'écrire cache/catalog.json : {e}"))
}

pub fn read_installed_packs_meta(packs_dir: &Path) -> HashMap<String, InstalledPackMeta> {
    let mut map = HashMap::new();
    let Ok(entries) = fs::read_dir(packs_dir) else {
        return map;
    };

    for entry in entries.flatten() {
        let dir = entry.path();
        if !dir.is_dir() {
            continue;
        }
        let preset_file = dir.join("preset.json");
        if !preset_file.is_file() {
            continue;
        }
        let meta_file = dir.join("catalog_meta.json");
        if let Ok(raw) = fs::read_to_string(&meta_file) {
            if let Ok(meta) = serde_json::from_str::<InstalledPackMeta>(&raw) {
                map.insert(meta.voice_id.clone(), meta);
                continue;
            }
        }
        // Fallback if preset.json exists in packs/ without metadata file
        if let Some(dir_name) = dir.file_name().and_then(|n| n.to_str()) {
            let clean_id = sanitize_preset_id(dir_name);
            if !clean_id.is_empty() {
                map.insert(
                    clean_id.clone(),
                    InstalledPackMeta {
                        voice_id: clean_id,
                        version: "0.0.0".to_string(),
                        sha256: String::new(),
                        size_bytes: 0,
                        installed_at_unix: 0,
                        source_url: String::new(),
                    },
                );
            }
        }
    }

    map
}

fn build_pack_views(
    doc: &CatalogDocument,
    installed_map: &HashMap<String, InstalledPackMeta>,
) -> Vec<CatalogPackView> {
    doc.packs
        .iter()
        .map(|entry| {
            let (status, installed_version) = match installed_map.get(&entry.id) {
                None => (CatalogPackStatus::Available, None),
                Some(meta) => {
                    let up_to_date =
                        meta.version == entry.version && meta.sha256 == entry.sha256;
                    if up_to_date {
                        (CatalogPackStatus::Installed, Some(meta.version.clone()))
                    } else {
                        (
                            CatalogPackStatus::UpdateAvailable,
                            Some(meta.version.clone()),
                        )
                    }
                }
            };

            CatalogPackView {
                id: entry.id.clone(),
                name: entry.name.clone(),
                name_en: entry.name_en.clone(),
                description: entry.description.clone(),
                description_en: entry.description_en.clone(),
                author: entry.author.clone(),
                version: entry.version.clone(),
                category: entry.category.clone(),
                tags: entry.tags.clone(),
                performance_tier: entry.performance_tier.clone(),
                requires_gpu: entry.requires_gpu,
                size_bytes: entry.size_bytes,
                sha256: entry.sha256.clone(),
                download_url: entry.download_url.clone(),
                preview_url: entry.preview_url.clone(),
                voxcode: entry.voxcode.clone(),
                status,
                installed_version,
            }
        })
        .collect()
}

// ---------------------------------------------------------------------------
// Real Storage Calculation & Cache Cleanup
// ---------------------------------------------------------------------------

fn walk_dir_bytes_and_files(dir: &Path) -> (u64, u64) {
    if !dir.exists() {
        return (0, 0);
    }
    let mut bytes = 0u64;
    let mut files = 0u64;
    let mut stack = vec![dir.to_path_buf()];

    while let Some(current) = stack.pop() {
        let Ok(entries) = fs::read_dir(&current) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if let Ok(meta) = entry.metadata() {
                if meta.is_dir() {
                    stack.push(path);
                } else if meta.is_file() {
                    bytes = bytes.saturating_add(meta.len());
                    files = files.saturating_add(1);
                }
            }
        }
    }

    (bytes, files)
}

fn count_subdirs_with_file(parent: &Path, expected_file: &str) -> u64 {
    let Ok(entries) = fs::read_dir(parent) else {
        return 0;
    };
    entries
        .flatten()
        .filter(|e| e.path().join(expected_file).is_file())
        .count() as u64
}

pub fn compute_storage_stats(storage_dir: &Path) -> StorageStats {
    let packs_dir = storage_dir.join("packs");
    let presets_dir = storage_dir.join("presets");
    let recordings_dir = storage_dir.join("recordings");
    let cache_dir = storage_dir.join("cache");

    let (packs_bytes, _) = walk_dir_bytes_and_files(&packs_dir);
    let packs_count = count_subdirs_with_file(&packs_dir, "preset.json");

    let (presets_bytes, _) = walk_dir_bytes_and_files(&presets_dir);
    let presets_count = count_subdirs_with_file(&presets_dir, "preset.json");

    let (recordings_bytes, recordings_files) = walk_dir_bytes_and_files(&recordings_dir);
    let (cache_bytes, cache_files) = walk_dir_bytes_and_files(&cache_dir);

    let mut installed_packs = Vec::new();
    if let Ok(entries) = fs::read_dir(&packs_dir) {
        for entry in entries.flatten() {
            let dir = entry.path();
            if !dir.is_dir() || !dir.join("preset.json").is_file() {
                continue;
            }
            let (dir_bytes, _) = walk_dir_bytes_and_files(&dir);
            let fallback_id = dir
                .file_name()
                .and_then(|n| n.to_str())
                .map(sanitize_preset_id)
                .unwrap_or_default();
            if fallback_id.is_empty() {
                continue;
            }
            let preset = fs::read_to_string(dir.join("preset.json"))
                .ok()
                .and_then(|s| serde_json::from_str::<VoicePreset>(&s).ok());
            let meta = fs::read_to_string(dir.join("catalog_meta.json"))
                .ok()
                .and_then(|s| serde_json::from_str::<InstalledPackMeta>(&s).ok());

            installed_packs.push(InstalledPackStorageInfo {
                id: preset.as_ref().map(|p| p.id.clone()).unwrap_or(fallback_id),
                name: preset
                    .as_ref()
                    .map(|p| p.name.clone())
                    .unwrap_or_else(|| "Pack".to_string()),
                version: meta.map(|m| m.version),
                category: preset
                    .map(|p| p.category)
                    .unwrap_or_else(|| "ambiance".to_string()),
                size_bytes: dir_bytes,
            });
        }
    }
    installed_packs.sort_by(|a, b| {
        b.size_bytes
            .cmp(&a.size_bytes)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    let total_bytes = packs_bytes
        .saturating_add(presets_bytes)
        .saturating_add(recordings_bytes)
        .saturating_add(cache_bytes);

    StorageStats {
        packs: StorageCategoryStats {
            bytes: packs_bytes,
            item_count: packs_count,
        },
        presets: StorageCategoryStats {
            bytes: presets_bytes,
            item_count: presets_count,
        },
        recordings: StorageCategoryStats {
            bytes: recordings_bytes,
            item_count: recordings_files,
        },
        cache: StorageCategoryStats {
            bytes: cache_bytes,
            item_count: cache_files,
        },
        total_bytes,
        installed_packs,
    }
}

/// Empties ONLY `<storage_dir>/cache/` without touching `packs/`, `presets/`, or `recordings/`.
pub fn clear_cache_dir(cache_dir: &Path) -> Result<u64, String> {
    if !cache_dir.exists() {
        return Ok(0);
    }
    let (before_bytes, _) = walk_dir_bytes_and_files(cache_dir);
    let entries = fs::read_dir(cache_dir)
        .map_err(|e| format!("Impossible de lire le dossier cache : {e}"))?;

    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            fs::remove_dir_all(&path)
                .map_err(|e| format!("Impossible de nettoyer le sous-dossier cache : {e}"))?;
        } else {
            fs::remove_file(&path)
                .map_err(|e| format!("Impossible de supprimer un fichier cache : {e}"))?;
        }
    }

    Ok(before_bytes)
}

// ---------------------------------------------------------------------------
// Internal Async Fetch & Verified Install Helpers
// ---------------------------------------------------------------------------

async fn fetch_remote_catalog_doc(
    client: &reqwest::Client,
    url: &Url,
) -> Result<CatalogDocument, (CatalogFetchStatus, String)> {
    let response = client.get(url.clone()).send().await.map_err(|e| {
        (
            CatalogFetchStatus::NetworkError,
            format!("Impossible de contacter le catalogue distant : {e}"),
        )
    })?;

    if response.status() == reqwest::StatusCode::NOT_FOUND {
        return Err((
            CatalogFetchStatus::NotPublished,
            "Le fichier catalog.json n'est pas encore publié sur le dépôt voxlab-catalog (HTTP 404)."
                .to_string(),
        ));
    }

    if !response.status().is_success() {
        return Err((
            CatalogFetchStatus::NetworkError,
            format!("Erreur HTTP {} lors du chargement du catalogue.", response.status()),
        ));
    }

    if let Some(len) = response.content_length() {
        if len > CATALOG_MAX_JSON_BYTES as u64 {
            return Err((
                CatalogFetchStatus::NetworkError,
                "Le fichier catalog.json dépasse la limite de sécurité (2 Mo).".to_string(),
            ));
        }
    }

    let mut stream = response.bytes_stream();
    let mut raw = Vec::new();
    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res.map_err(|e| {
            (
                CatalogFetchStatus::NetworkError,
                format!("Erreur de lecture réseau du catalogue : {e}"),
            )
        })?;
        if raw.len().saturating_add(chunk.len()) > CATALOG_MAX_JSON_BYTES {
            return Err((
                CatalogFetchStatus::NetworkError,
                "Le fichier catalog.json dépasse la limite de sécurité (2 Mo).".to_string(),
            ));
        }
        raw.extend_from_slice(&chunk);
    }

    let parsed: CatalogDocument = serde_json::from_slice(&raw).map_err(|e| {
        (
            CatalogFetchStatus::NetworkError,
            format!("Format catalog.json invalide : {e}"),
        )
    })?;

    validate_catalog_document(parsed).map_err(|e| (CatalogFetchStatus::NetworkError, e))
}

/// Core verified install routine usable both from Tauri IPC and unit tests.
pub fn install_verified_voxpack_bytes(
    bytes: &[u8],
    expected_sha256: &str,
    voice_id: &str,
    version: &str,
    source_url: &str,
    packs_dir: &Path,
) -> Result<VoicePreset, String> {
    let verified_hash = verify_sha256_bytes(bytes, expected_sha256)?;
    let clean_id = sanitize_preset_id(voice_id);
    if clean_id.is_empty() || clean_id == "original" {
        return Err("Identifiant de pack catalogue invalide.".to_string());
    }

    fs::create_dir_all(packs_dir)
        .map_err(|e| format!("Impossible de créer le dossier packs : {e}"))?;

    let mut installed = validate_and_extract_voxpack_bytes(
        bytes,
        packs_dir,
        Some(&clean_id),
        PresetSource::Catalog,
    )?;
    installed.catalog_version = Some(version.to_string());

    // Re-persist preset.json with catalog_version & source metadata cleanly written
    super::write_preset_disk(packs_dir, &installed)?;

    let meta = InstalledPackMeta {
        voice_id: clean_id.clone(),
        version: version.to_string(),
        sha256: verified_hash,
        size_bytes: bytes.len() as u64,
        installed_at_unix: unix_now_secs(),
        source_url: source_url.to_string(),
    };
    let meta_json = serde_json::to_string_pretty(&meta)
        .map_err(|e| format!("Erreur sérialisation métadonnées pack : {e}"))?;
    fs::write(pack_meta_path(packs_dir, &clean_id), meta_json)
        .map_err(|e| format!("Impossible d'écrire catalog_meta.json : {e}"))?;

    Ok(installed)
}

fn emit_progress(
    app: &AppHandle,
    voice_id: &str,
    stage: &str,
    downloaded_bytes: u64,
    total_bytes: u64,
) {
    let percent = if total_bytes > 0 {
        ((downloaded_bytes as f64 / total_bytes as f64) * 100.0).clamp(0.0, 100.0) as f32
    } else if stage == "done" {
        100.0
    } else {
        0.0
    };
    let _ = app.emit(
        CATALOG_PROGRESS_EVENT,
        CatalogDownloadProgress {
            voice_id: voice_id.to_string(),
            stage: stage.to_string(),
            downloaded_bytes,
            total_bytes,
            percent,
        },
    );
}

// ---------------------------------------------------------------------------
// Tauri IPC Commands (Milestone 4)
// ---------------------------------------------------------------------------

#[tauri::command]
pub async fn fetch_catalog(
    config_state: State<'_, ConfigState>,
    catalog_state: State<'_, CatalogState>,
    force_refresh: bool,
) -> Result<CatalogFetchResult, String> {
    let cfg = config_state.snapshot()?;
    let source_url = cfg.catalog_url.clone();
    let parsed_url = validate_github_https_url(&source_url)?;
    let packs_dir = config_state.packs_dir();
    let cache_dir = config_state.cache_dir();

    // 1. Short in-memory cache check unless force_refresh was requested
    if !force_refresh {
        if let Ok(guard) = catalog_state.memory_cache.read() {
            if let Some(mem) = guard.as_ref() {
                if mem.source_url == source_url
                    && mem.fetched_at.elapsed() < Duration::from_secs(CATALOG_MEMORY_TTL_SECS)
                {
                    let installed = read_installed_packs_meta(&packs_dir);
                    return Ok(CatalogFetchResult {
                        status: CatalogFetchStatus::Ok,
                        source_url,
                        updated_at: mem.document.updated_at.clone(),
                        from_cache: true,
                        error_message: None,
                        packs: build_pack_views(&mem.document, &installed),
                    });
                }
            }
        }
    }

    // 2. Fetch fresh catalog index over HTTPS
    match fetch_remote_catalog_doc(&catalog_state.client, &parsed_url).await {
        Ok(doc) => {
            let _ = write_disk_catalog_cache(&cache_dir, &source_url, &doc);
            if let Ok(mut guard) = catalog_state.memory_cache.write() {
                *guard = Some(MemoryCatalogCache {
                    fetched_at: Instant::now(),
                    source_url: source_url.clone(),
                    document: doc.clone(),
                });
            }
            let installed = read_installed_packs_meta(&packs_dir);
            Ok(CatalogFetchResult {
                status: CatalogFetchStatus::Ok,
                source_url,
                updated_at: doc.updated_at.clone(),
                from_cache: false,
                error_message: None,
                packs: build_pack_views(&doc, &installed),
            })
        }
        Err((err_status, err_msg)) => {
            // 3. Offline / remote unavailable fallback using disk cache if present
            if let Some(disk_cache) = read_disk_catalog_cache(&cache_dir) {
                if let Ok(mut guard) = catalog_state.memory_cache.write() {
                    *guard = Some(MemoryCatalogCache {
                        fetched_at: Instant::now(),
                        source_url: disk_cache.source_url.clone(),
                        document: disk_cache.document.clone(),
                    });
                }
                let installed = read_installed_packs_meta(&packs_dir);
                return Ok(CatalogFetchResult {
                    status: CatalogFetchStatus::OfflineCache,
                    source_url,
                    updated_at: disk_cache.document.updated_at.clone(),
                    from_cache: true,
                    error_message: Some(err_msg),
                    packs: build_pack_views(&disk_cache.document, &installed),
                });
            }

            Ok(CatalogFetchResult {
                status: err_status,
                source_url,
                updated_at: None,
                from_cache: false,
                error_message: Some(err_msg),
                packs: Vec::new(),
            })
        }
    }
}

#[tauri::command]
pub async fn install_catalog_pack(
    app: AppHandle,
    config_state: State<'_, ConfigState>,
    engine: State<'_, AudioEngineState>,
    catalog_state: State<'_, CatalogState>,
    voice_id: String,
) -> Result<VoicePreset, String> {
    let clean_id = sanitize_preset_id(&voice_id);
    if clean_id.is_empty() || clean_id == "original" {
        return Err("Identifiant de voix catalogue invalide.".to_string());
    }

    let cfg = config_state.snapshot()?;
    let packs_dir = config_state.packs_dir();
    let cache_dir = config_state.cache_dir();

    // Locate entry from memory cache, disk cache, or fresh fetch
    let mut entry = catalog_state
        .memory_cache
        .read()
        .ok()
        .and_then(|g| g.as_ref().and_then(|m| m.document.packs.iter().find(|p| p.id == clean_id).cloned()));

    if entry.is_none() {
        entry = read_disk_catalog_cache(&cache_dir)
            .and_then(|d| d.document.packs.into_iter().find(|p| p.id == clean_id));
    }

    if entry.is_none() {
        let parsed = validate_github_https_url(&cfg.catalog_url)?;
        if let Ok(doc) = fetch_remote_catalog_doc(&catalog_state.client, &parsed).await {
            let _ = write_disk_catalog_cache(&cache_dir, &cfg.catalog_url, &doc);
            entry = doc.packs.iter().find(|p| p.id == clean_id).cloned();
            if let Ok(mut guard) = catalog_state.memory_cache.write() {
                *guard = Some(MemoryCatalogCache {
                    fetched_at: Instant::now(),
                    source_url: cfg.catalog_url.clone(),
                    document: doc,
                });
            }
        }
    }

    let pack_entry = entry.ok_or_else(|| {
        format!("Pack « {clean_id} » introuvable dans le catalogue distant.")
    })?;

    // Strict HTTPS + allowed GitHub domain check before any download
    let download_url = validate_github_https_url(&pack_entry.download_url)?;
    if !is_valid_sha256_hex(&pack_entry.sha256) {
        return Err("Le pack catalogue ne dispose pas d'une empreinte SHA-256 valide.".to_string());
    }

    emit_progress(&app, &clean_id, "downloading", 0, pack_entry.size_bytes);

    fs::create_dir_all(&cache_dir)
        .map_err(|e| format!("Impossible de créer le dossier cache : {e}"))?;
    let tmp_path = cache_dir.join(format!("tmp-{clean_id}-{}.voxpack", unix_now_secs()));
    let _cleanup_guard = TempFileGuard(tmp_path.clone());

    let response = catalog_state
        .client
        .get(download_url.clone())
        .send()
        .await
        .map_err(|e| {
            emit_progress(&app, &clean_id, "error", 0, pack_entry.size_bytes);
            format!("Échec du téléchargement du pack : {e}")
        })?;

    if !response.status().is_success() {
        emit_progress(&app, &clean_id, "error", 0, pack_entry.size_bytes);
        return Err(format!(
            "Téléchargement impossible (HTTP {}) pour « {clean_id} ».",
            response.status()
        ));
    }

    let total_bytes = response.content_length().unwrap_or(pack_entry.size_bytes);
    if total_bytes > VOXPACK_MAX_BYTES as u64 {
        emit_progress(&app, &clean_id, "error", 0, total_bytes);
        return Err("Archive .voxpack rejetée : taille annoncée supérieure à 10 Mo.".to_string());
    }

    let mut tmp_file = File::create(&tmp_path)
        .map_err(|e| format!("Impossible de créer le fichier temporaire de téléchargement : {e}"))?;
    let mut hasher = Sha256::new();
    let mut downloaded: u64 = 0;
    let mut last_emit = Instant::now();

    let mut stream = response.bytes_stream();
    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res.map_err(|e| {
            emit_progress(&app, &clean_id, "error", downloaded, total_bytes);
            format!("Interruption réseau pendant le téléchargement : {e}")
        })?;

        downloaded = downloaded.saturating_add(chunk.len() as u64);
        if downloaded > VOXPACK_MAX_BYTES as u64 {
            emit_progress(&app, &clean_id, "error", downloaded, total_bytes);
            return Err("Archive .voxpack rejetée : taille téléchargée supérieure à 10 Mo.".to_string());
        }

        tmp_file
            .write_all(&chunk)
            .map_err(|e| format!("Erreur d'écriture temporaire sur disque : {e}"))?;
        hasher.update(&chunk);

        if last_emit.elapsed() >= Duration::from_millis(75) {
            emit_progress(&app, &clean_id, "downloading", downloaded, total_bytes);
            last_emit = Instant::now();
        }
    }
    tmp_file
        .flush()
        .map_err(|e| format!("Erreur de finalisation du fichier temporaire : {e}"))?;
    drop(tmp_file);

    // Mandatory SHA-256 verification before any ZIP inspection or extraction
    emit_progress(&app, &clean_id, "verifying", downloaded, total_bytes.max(downloaded));
    let actual_hash = encode_hex_lower(&hasher.finalize());
    let expected_hash = pack_entry.sha256.trim().to_ascii_lowercase();
    if actual_hash != expected_hash {
        emit_progress(&app, &clean_id, "error", downloaded, total_bytes.max(downloaded));
        return Err(format!(
            "Vérification SHA-256 échouée pour « {clean_id} » : le fichier temporaire a été supprimé (attendu {expected_hash}, reçu {actual_hash})."
        ));
    }

    // Read verified temp file and perform full VOXPACK_SPEC validation + safe extraction
    emit_progress(&app, &clean_id, "extracting", downloaded, total_bytes.max(downloaded));
    let verified_bytes = fs::read(&tmp_path)
        .map_err(|e| format!("Impossible de relire le pack vérifié : {e}"))?;

    let installed = install_verified_voxpack_bytes(
        &verified_bytes,
        &expected_hash,
        &clean_id,
        &pack_entry.version,
        download_url.as_str(),
        &packs_dir,
    )
    .map_err(|e| {
        emit_progress(&app, &clean_id, "error", downloaded, total_bytes.max(downloaded));
        e
    })?;

    // If this pack was already the active voice (e.g. during an update), reload live engine off-thread
    if let Ok(snap) = engine.snapshot() {
        if snap.active_preset_id == installed.id {
            let mut nodes = installed.nodes.clone();
            apply_macros_to_nodes(&mut nodes, &installed.macros);
            let assets_dir = check_preset_assets_dir(&packs_dir, &installed.id);
            let _ = engine.apply_preset_live(
                installed.id.clone(),
                nodes,
                installed.macros.clone(),
                installed.transition_mode,
                assets_dir,
                true,
            );
        }
    }

    emit_progress(&app, &clean_id, "done", downloaded, total_bytes.max(downloaded));
    Ok(installed)
}

#[tauri::command]
pub fn remove_catalog_pack(
    config_state: State<'_, ConfigState>,
    engine: State<'_, AudioEngineState>,
    voice_id: String,
) -> Result<(), String> {
    let clean_id = sanitize_preset_id(&voice_id);
    if clean_id.is_empty() || clean_id == "original" {
        return Err("Impossible de supprimer la voix intégrée « original ».".to_string());
    }

    let packs_dir = config_state.packs_dir();
    let target_dir = packs_dir.join(&clean_id);
    if target_dir.exists() {
        fs::remove_dir_all(&target_dir)
            .map_err(|e| format!("Impossible de supprimer le pack « {clean_id} » : {e}"))?;
    }

    let _ = config_state.update_and_persist(|cfg| {
        cfg.favorite_preset_ids.retain(|id| id != &clean_id);
        cfg.recent_preset_ids.retain(|id| id != &clean_id);
        if cfg.active_preset_id == clean_id {
            cfg.active_preset_id = "original".to_string();
        }
    });

    if let Ok(snap) = engine.snapshot() {
        if snap.active_preset_id == clean_id {
            let presets_dir = config_state.presets_dir();
            if let Ok(orig) = load_preset_by_id_in_dir(&presets_dir, "original") {
                let _ = engine.apply_preset_live(
                    orig.id,
                    orig.nodes,
                    orig.macros,
                    orig.transition_mode,
                    None,
                    true,
                );
            }
        }
    }

    Ok(())
}

#[tauri::command]
pub fn get_storage_stats(config_state: State<'_, ConfigState>) -> Result<StorageStats, String> {
    Ok(compute_storage_stats(&config_state.storage_dir))
}

#[tauri::command]
pub fn clear_cache(
    config_state: State<'_, ConfigState>,
    catalog_state: State<'_, CatalogState>,
) -> Result<ClearCacheResult, String> {
    let freed_bytes = clear_cache_dir(&config_state.cache_dir())?;
    catalog_state.invalidate_memory_cache();
    let stats = compute_storage_stats(&config_state.storage_dir);
    Ok(ClearCacheResult { freed_bytes, stats })
}

// ---------------------------------------------------------------------------
// Launch Catalog Source Schema (shared by tools/generate_launch_catalog & tests)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchVoiceSource {
    pub id: String,
    pub version: String,
    pub name_fr: String,
    pub name_en: String,
    pub description_fr: String,
    pub description_en: String,
    pub author: String,
    pub category: String,
    pub tags: Vec<String>,
    pub performance_tier: String,
    #[serde(default)]
    pub requires_gpu: bool,
    #[serde(default)]
    pub transition_mode: crate::audio::dsp::rack::TransitionMode,
    pub nodes: Vec<crate::audio::dsp::rack::DspNode>,
    pub macros: Vec<crate::audio::dsp::rack::MacroDefinition>,
}

impl LaunchVoiceSource {
    pub fn to_voice_preset(&self) -> Result<VoicePreset, String> {
        let preset = VoicePreset {
            id: self.id.clone(),
            name: self.name_fr.clone(),
            description: self.description_fr.clone(),
            author: self.author.clone(),
            category: self.category.clone(),
            tags: self.tags.clone(),
            performance_tier: self.performance_tier.clone(),
            built_in: false,
            source: PresetSource::Catalog,
            catalog_version: Some(self.version.clone()),
            transition_mode: self.transition_mode,
            nodes: self.nodes.clone(),
            macros: self.macros.clone(),
        };
        preset.sanitized()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchCatalogSources {
    pub schema_version: u32,
    pub base_download_url: String,
    pub voices: Vec<LaunchVoiceSource>,
}

pub fn generate_voxpack_and_catalog_entry(
    source: &LaunchVoiceSource,
    base_download_url: &str,
) -> Result<(Vec<u8>, CatalogPackEntry), String> {
    if source.macros.is_empty() || source.macros.len() > crate::audio::dsp::rack::MAX_MACROS {
        return Err(format!(
            "La voix « {} » doit définir 1 à 3 macros (trouvé : {}).",
            source.id,
            source.macros.len()
        ));
    }

    let preset = source.to_voice_preset()?;
    let zip_bytes = super::build_voxpack_zip_bytes(&preset, None)?;
    let sha256 = sha256_hex(&zip_bytes);
    let voxcode = super::encode_preset_to_voxcode(&preset)?;
    let trimmed_base = base_download_url.trim_end_matches('/');
    let download_url = format!("{trimmed_base}/{}.voxpack", preset.id);
    validate_github_https_url(&download_url)?;

    let entry = CatalogPackEntry {
        id: preset.id.clone(),
        name: source.name_fr.clone(),
        name_en: Some(source.name_en.clone()),
        description: source.description_fr.clone(),
        description_en: Some(source.description_en.clone()),
        author: preset.author.clone(),
        version: source.version.clone(),
        category: preset.category.clone(),
        tags: preset.tags.clone(),
        performance_tier: preset.performance_tier.clone(),
        requires_gpu: source.requires_gpu,
        size_bytes: zip_bytes.len() as u64,
        sha256,
        download_url,
        preview_url: None,
        voxcode: Some(voxcode),
    };

    Ok((zip_bytes, entry))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::audio::dsp::pitch_formant::LatencyMode;
    use crate::audio::dsp::rack::CompiledRack;
    use crate::audio::dsp::{DSP_BLOCK_SIZE, ENGINE_SAMPLE_RATE};
    use std::f32::consts::TAU;

    #[test]
    fn url_validation_rejects_non_https_and_untrusted_domains() {
        // Valid GitHub HTTPS URLs
        assert!(validate_github_https_url(
            "https://raw.githubusercontent.com/CyprienCAV/voxlab-catalog/main/catalog.json"
        )
        .is_ok());
        assert!(validate_github_https_url(
            "https://github.com/CyprienCAV/voxlab-catalog/releases/download/v1.0.0/pack.voxpack"
        )
        .is_ok());
        assert!(validate_github_https_url(
            "https://objects.githubusercontent.com/some/asset.voxpack"
        )
        .is_ok());

        // Non-HTTPS protocols MUST fail
        assert!(validate_github_https_url(
            "http://raw.githubusercontent.com/CyprienCAV/voxlab-catalog/main/catalog.json"
        )
        .is_err());
        assert!(validate_github_https_url("file:///etc/passwd").is_err());
        assert!(validate_github_https_url("ftp://github.com/pack.voxpack").is_err());

        // Untrusted domains & lookalike hostnames MUST fail
        assert!(validate_github_https_url("https://evil.example.com/catalog.json").is_err());
        assert!(validate_github_https_url(
            "https://raw.githubusercontent.com.evil.com/CyprienCAV/voxlab-catalog/main/catalog.json"
        )
        .is_err());
        assert!(validate_github_https_url(
            "https://user:pass@raw.githubusercontent.com/CyprienCAV/voxlab-catalog/main/catalog.json"
        )
        .is_err());
        assert!(validate_github_https_url(
            "https://raw.githubusercontent.com:8443/CyprienCAV/voxlab-catalog/main/catalog.json"
        )
        .is_err());
    }

    #[test]
    fn sha256_verification_passes_exact_and_rejects_tampered() {
        let tmp_root = std::env::temp_dir().join("voxlab_m4_sha256_test");
        let _ = fs::remove_dir_all(&tmp_root);
        let packs_dir = tmp_root.join("packs");

        let esc = super::super::builtin_presets()
            .into_iter()
            .find(|p| p.id == "escargophone")
            .expect("built-in escargophone");
        let zip_bytes = super::super::build_voxpack_zip_bytes(&esc, None).unwrap();
        let exact_hash = sha256_hex(&zip_bytes);

        // 1. Exact hash succeeds and installs cleanly into packs/
        let installed = install_verified_voxpack_bytes(
            &zip_bytes,
            &exact_hash,
            "escargophone-test",
            "1.0.0",
            "https://raw.githubusercontent.com/CyprienCAV/voxlab-catalog/main/packs/escargophone-test.voxpack",
            &packs_dir,
        )
        .expect("Exact SHA-256 install must succeed");
        assert_eq!(installed.source, PresetSource::Catalog);
        assert_eq!(installed.id, "escargophone-test");
        assert!(packs_dir.join("escargophone-test").join("preset.json").is_file());
        assert!(packs_dir
            .join("escargophone-test")
            .join("catalog_meta.json")
            .is_file());

        // 2. Tampered hash MUST be rejected strictly
        let mut wrong_hash = exact_hash.clone();
        let replacement = if wrong_hash.starts_with('a') { 'b' } else { 'a' };
        wrong_hash.replace_range(0..1, &replacement.to_string());
        let err = install_verified_voxpack_bytes(
            &zip_bytes,
            &wrong_hash,
            "tampered-pack",
            "1.0.0",
            "https://raw.githubusercontent.com/CyprienCAV/voxlab-catalog/main/packs/tampered.voxpack",
            &packs_dir,
        )
        .expect_err("Tampered SHA-256 must be rejected");
        assert!(err.contains("SHA-256"), "Unexpected error: {err}");
        assert!(!packs_dir.join("tampered-pack").exists());

        // 3. Tampered payload byte with original hash MUST be rejected strictly
        let mut tampered_bytes = zip_bytes.clone();
        tampered_bytes[0] ^= 0x01;
        assert!(verify_sha256_bytes(&tampered_bytes, &exact_hash).is_err());

        let _ = fs::remove_dir_all(&tmp_root);
    }

    #[test]
    fn storage_stats_and_clear_cache_preserve_packs_presets_and_recordings() {
        let tmp_root = std::env::temp_dir().join("voxlab_m4_storage_test");
        let _ = fs::remove_dir_all(&tmp_root);

        // Seed packs/, presets/, recordings/, cache/
        let pack_dir = tmp_root.join("packs").join("radio-qg-tactique");
        fs::create_dir_all(&pack_dir).unwrap();
        let sample_preset = super::super::builtin_presets().remove(1);
        let preset_json = serde_json::to_vec_pretty(&sample_preset).unwrap();
        fs::write(pack_dir.join("preset.json"), &preset_json).unwrap();
        fs::write(
            pack_dir.join("catalog_meta.json"),
            br#"{"voiceId":"radio-qg-tactique","version":"1.0.0","sha256":"abc","sizeBytes":100,"installedAtUnix":1,"sourceUrl":"https://github.com/a"}"#,
        )
        .unwrap();

        let preset_dir = tmp_root.join("presets").join("original");
        fs::create_dir_all(&preset_dir).unwrap();
        fs::write(preset_dir.join("preset.json"), b"{}").unwrap();

        let rec_dir = tmp_root.join("recordings");
        fs::create_dir_all(&rec_dir).unwrap();
        fs::write(rec_dir.join("clip.wav"), vec![0u8; 4096]).unwrap();

        let cache_dir = tmp_root.join("cache");
        fs::create_dir_all(&cache_dir).unwrap();
        fs::write(cache_dir.join("catalog.json"), vec![b'x'; 2048]).unwrap();
        fs::write(cache_dir.join("tmp-leftover.voxpack"), vec![b'y'; 1024]).unwrap();

        let stats_before = compute_storage_stats(&tmp_root);
        assert_eq!(stats_before.packs.item_count, 1);
        assert!(stats_before.packs.bytes > 0);
        assert_eq!(stats_before.presets.item_count, 1);
        assert_eq!(stats_before.presets.bytes, 2);
        assert_eq!(stats_before.recordings.item_count, 1);
        assert_eq!(stats_before.recordings.bytes, 4096);
        assert_eq!(stats_before.cache.item_count, 2);
        assert_eq!(stats_before.cache.bytes, 3072);
        assert_eq!(
            stats_before.total_bytes,
            stats_before.packs.bytes
                + stats_before.presets.bytes
                + stats_before.recordings.bytes
                + stats_before.cache.bytes
        );
        assert_eq!(stats_before.installed_packs.len(), 1);

        let freed = clear_cache_dir(&cache_dir).expect("clear_cache_dir must succeed");
        assert_eq!(freed, 3072);

        let stats_after = compute_storage_stats(&tmp_root);
        assert_eq!(stats_after.cache.bytes, 0);
        assert_eq!(stats_after.cache.item_count, 0);
        // Voices, presets and recordings MUST remain untouched
        assert_eq!(stats_after.packs.bytes, stats_before.packs.bytes);
        assert_eq!(stats_after.packs.item_count, 1);
        assert_eq!(stats_after.presets.bytes, stats_before.presets.bytes);
        assert_eq!(stats_after.recordings.bytes, 4096);

        let _ = fs::remove_dir_all(&tmp_root);
    }

    #[test]
    fn launch_catalog_15_voices_deserialize_import_and_process_48khz_sine_without_nan() {
        let sources_path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("..")
            .join("tools")
            .join("generate_launch_catalog")
            .join("voices.json");
        let raw = fs::read_to_string(&sources_path)
            .unwrap_or_else(|e| panic!("Impossible de lire {}: {e}", sources_path.display()));
        let catalog_src: LaunchCatalogSources =
            serde_json::from_str(&raw).expect("voices.json must deserialize cleanly");

        assert_eq!(
            catalog_src.schema_version,
            super::super::VOXPACK_SCHEMA_VERSION
        );
        assert_eq!(
            catalog_src.voices.len(),
            15,
            "Launch catalog must contain exactly 15 voices"
        );

        let tmp_packs = std::env::temp_dir().join("voxlab_m4_15_voices_test");
        let _ = fs::remove_dir_all(&tmp_packs);

        let mut seen_ids = std::collections::HashSet::new();
        for voice in &catalog_src.voices {
            assert!(
                seen_ids.insert(voice.id.clone()),
                "Duplicate launch voice id: {}",
                voice.id
            );
            assert_eq!(
                voice.performance_tier, "ultra-light",
                "Voice {} should have ultra-light tier",
                voice.id
            );
            assert!(
                !voice.nodes.is_empty() && voice.nodes.len() <= crate::audio::dsp::rack::MAX_DSP_NODES,
                "Voice {} has invalid DSP node count: {}",
                voice.id,
                voice.nodes.len()
            );
            assert!(
                !voice.macros.is_empty() && voice.macros.len() <= crate::audio::dsp::rack::MAX_MACROS,
                "Voice {} must expose 1 to 3 macros",
                voice.id
            );

            // Generate .voxpack archive + SHA-256 + catalog entry
            let (zip_bytes, entry) =
                generate_voxpack_and_catalog_entry(voice, &catalog_src.base_download_url)
                    .unwrap_or_else(|e| panic!("Pack generation failed for {}: {e}", voice.id));

            // Re-import with mandatory SHA-256 verification
            let installed = install_verified_voxpack_bytes(
                &zip_bytes,
                &entry.sha256,
                &entry.id,
                &entry.version,
                &entry.download_url,
                &tmp_packs,
            )
            .unwrap_or_else(|e| panic!("Verified install failed for {}: {e}", voice.id));

            // Apply macros and compile DSP rack in Live mode
            let mut nodes = installed.nodes.clone();
            apply_macros_to_nodes(&mut nodes, &installed.macros);
            let mut rack = CompiledRack::build(&nodes, LatencyMode::Live, None)
                .unwrap_or_else(|e| panic!("CompiledRack::build failed for {}: {e}", voice.id));

            // Feed 10 blocks (100 ms) of 48 kHz 220 Hz sine wave and verify zero NaN/Inf
            let mut sample_idx = 0usize;
            for _block in 0..10 {
                let mut buf = [0.0f32; DSP_BLOCK_SIZE];
                for s in buf.iter_mut() {
                    let t = sample_idx as f32 / ENGINE_SAMPLE_RATE as f32;
                    *s = (TAU * 220.0 * t).sin() * 0.45;
                    sample_idx += 1;
                }
                rack.process_in_place(&mut buf);
                for (i, &out) in buf.iter().enumerate() {
                    assert!(
                        out.is_finite(),
                        "Non-finite output sample ({out}) at index {i} for voice {}",
                        voice.id
                    );
                }
            }
        }

        let _ = fs::remove_dir_all(&tmp_packs);
    }
}
