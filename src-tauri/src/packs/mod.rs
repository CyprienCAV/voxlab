pub mod catalog;

use crate::audio::dsp::convolver::IrPreset;
use crate::audio::dsp::effects::RingModWaveform;
use crate::audio::dsp::pitch_formant::LatencyMode;
use crate::audio::dsp::rack::{
    apply_macros_to_nodes, DspNode, DspNodeConfig, MacroDefinition, MacroTarget, TransitionMode,
    MAX_DSP_NODES, MAX_MACROS,
};
use crate::audio::dsp::vocal_trigger::VocalTriggerMode;
use crate::audio::engine::{check_preset_assets_dir, AudioEngineState, EngineStateSnapshot};
use crate::config::ConfigState;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine as _;
use flate2::read::DeflateDecoder;
use flate2::write::DeflateEncoder;
use flate2::Compression;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::io::{Cursor, Read, Write};
use std::path::{Path, PathBuf};
use tauri::State;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

pub const VOXPACK_SCHEMA_VERSION: u32 = 1;
pub const VOXPACK_MAX_BYTES: usize = 10 * 1024 * 1024; // 10 MiB compressed limit
pub const VOXPACK_MAX_UNCOMPRESSED_BYTES: u64 = 24 * 1024 * 1024; // 24 MiB zip-bomb guard
pub const VOXCODE_PREFIX: &str = "VOX1:";
pub const VOXCODE_MAX_CHARS: usize = 32 * 1024;
pub const VOXCODE_MAX_JSON_BYTES: usize = 128 * 1024;

const ALLOWED_ASSET_EXTENSIONS: &[&str] = &["wav", "ogg", "png", "jpg", "webp"];
const VALID_PERFORMANCE_TIERS: &[&str] = &["ultra-light", "light", "medium", "heavy"];

fn default_author() -> String {
    "User".to_string()
}
fn default_category() -> String {
    "custom".to_string()
}
fn default_perf_tier() -> String {
    "light".to_string()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum PresetSource {
    Builtin,
    #[default]
    Local,
    Catalog,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoicePreset {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default = "default_author")]
    pub author: String,
    #[serde(default = "default_category")]
    pub category: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default = "default_perf_tier")]
    pub performance_tier: String,
    #[serde(default)]
    pub built_in: bool,
    #[serde(default)]
    pub source: PresetSource,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub catalog_version: Option<String>,
    #[serde(default)]
    pub transition_mode: TransitionMode,
    #[serde(default)]
    pub nodes: Vec<DspNode>,
    #[serde(default)]
    pub macros: Vec<MacroDefinition>,
}

impl VoicePreset {
    pub fn sanitized(mut self) -> Result<Self, String> {
        self.id = sanitize_preset_id(&self.id);
        if self.id.is_empty() {
            return Err("Identifiant de preset vide ou invalide.".to_string());
        }
        if self.name.trim().is_empty() {
            self.name = self.id.clone();
        }
        if self.nodes.len() > MAX_DSP_NODES {
            return Err(format!(
                "Ce preset contient {} nœuds DSP (maximum autorisé : {MAX_DSP_NODES}).",
                self.nodes.len()
            ));
        }
        if self.macros.len() > MAX_MACROS {
            self.macros.truncate(MAX_MACROS);
        }
        self.nodes = self.nodes.into_iter().map(DspNode::sanitized).collect();
        self.macros = self
            .macros
            .into_iter()
            .map(MacroDefinition::sanitized)
            .collect();
        if self.built_in {
            self.source = PresetSource::Builtin;
        }
        let tier = self.performance_tier.trim().to_ascii_lowercase();
        if VALID_PERFORMANCE_TIERS.contains(&tier.as_str()) {
            self.performance_tier = tier;
        } else {
            self.performance_tier = compute_performance_tier(&self.nodes).to_string();
        }
        Ok(self)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoxpackManifest {
    pub schema_version: u32,
    pub preset: VoicePreset,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportVoxpackResult {
    pub file_path: String,
    pub file_name: String,
    pub size_bytes: usize,
}

pub fn sanitize_preset_id(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for ch in raw.trim().chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
        } else if ch == '-' || ch == '_' || ch == ' ' {
            if !out.ends_with('-') && !out.is_empty() {
                out.push('-');
            }
        }
    }
    out.trim_matches('-').chars().take(48).collect()
}

pub fn compute_performance_tier(nodes: &[DspNode]) -> &'static str {
    let enabled: Vec<&DspNode> = nodes.iter().filter(|n| n.enabled).collect();
    if enabled.is_empty() {
        return "ultra-light";
    }
    let mut weight = 0u32;
    for n in enabled {
        weight += match n.config {
            DspNodeConfig::PitchFormant { .. } => 3,
            DspNodeConfig::Harmonizer { .. } => 5,
            DspNodeConfig::Convolver { .. } => 2,
            DspNodeConfig::Vocoder { .. } => 2,
            DspNodeConfig::PitchQuantizer { .. } => 2,
            _ => 1,
        };
    }
    if weight <= 2 {
        "ultra-light"
    } else if weight <= 5 {
        "light"
    } else if weight <= 9 {
        "medium"
    } else {
        "heavy"
    }
}

/// 4 ultra-light built-in presets seeded on first launch (100% DSP + procedural IR/triggers).
pub fn builtin_presets() -> Vec<VoicePreset> {
    vec![
        VoicePreset {
            id: "original".to_string(),
            name: "Voix Claire".to_string(),
            description: "Votre voix naturelle sublimée par la chaîne Clean Mic (zéro latence d'effets).".to_string(),
            author: "VOXLAB".to_string(),
            category: "utility".to_string(),
            tags: vec!["clean".into(), "hrp".into(), "broadcast".into()],
            performance_tier: "ultra-light".to_string(),
            built_in: true,
            source: PresetSource::Builtin,
            catalog_version: None,
            transition_mode: TransitionMode::Crossfade,
            nodes: Vec::new(),
            macros: Vec::new(),
        },
        VoicePreset {
            id: "escargophone".to_string(),
            name: "Escargophone".to_string(),
            description: "Transmission radio analogique chaude avec haut-parleur miniature et grésillement vocal.".to_string(),
            author: "VOXLAB".to_string(),
            category: "radio".to_string(),
            tags: vec!["radio".into(), "escargophone".into(), "rp".into(), "retro".into()],
            performance_tier: "light".to_string(),
            built_in: true,
            source: PresetSource::Builtin,
            catalog_version: None,
            transition_mode: TransitionMode::Crossfade,
            nodes: vec![
                DspNode {
                    id: "eq_radio".into(),
                    enabled: true,
                    config: DspNodeConfig::EqBandpass {
                        low_cut_hz: 460.0,
                        high_cut_hz: 3_250.0,
                        mid_freq_hz: 1_650.0,
                        mid_gain_db: 5.5,
                        resonance: 1.45,
                    },
                },
                DspNode {
                    id: "sat_radio".into(),
                    enabled: true,
                    config: DspNodeConfig::Saturation {
                        drive: 0.34,
                        tone: 0.58,
                        output_gain_db: -1.5,
                    },
                },
                DspNode {
                    id: "conv_tiny".into(),
                    enabled: true,
                    config: DspNodeConfig::Convolver {
                        ir_preset: IrPreset::TinySpeaker,
                        ir_file: None,
                        wet: 0.48,
                    },
                },
                DspNode {
                    id: "trig_denden".into(),
                    enabled: true,
                    config: DspNodeConfig::VocalTrigger {
                        mode: VocalTriggerMode::DenDenStatic,
                        threshold_db: -38.0,
                        release_ms: 170.0,
                        sfx_gain_db: -15.5,
                        start_sfx_file: None,
                        end_sfx_file: None,
                    },
                },
            ],
            macros: vec![
                MacroDefinition {
                    id: "m_static".into(),
                    label: "Grésillement".into(),
                    value: 0.48,
                    targets: vec![
                        MacroTarget {
                            node_id: "trig_denden".into(),
                            param: "sfxGainDb".into(),
                            min: -28.0,
                            max: -8.0,
                        },
                        MacroTarget {
                            node_id: "sat_radio".into(),
                            param: "drive".into(),
                            min: 0.14,
                            max: 0.68,
                        },
                    ],
                },
                MacroDefinition {
                    id: "m_speaker".into(),
                    label: "Boîtier Radio".into(),
                    value: 0.48,
                    targets: vec![
                        MacroTarget {
                            node_id: "conv_tiny".into(),
                            param: "wet".into(),
                            min: 0.15,
                            max: 0.82,
                        },
                        MacroTarget {
                            node_id: "eq_radio".into(),
                            param: "midGainDb".into(),
                            min: 1.5,
                            max: 9.0,
                        },
                    ],
                },
            ],
        },
        VoicePreset {
            id: "demon-boss".to_string(),
            name: "Démon / Boss".to_string(),
            description: "Voix abyssale grave et intelligible en jeu : double harmonisation (-12/-5 st), coupe-bas net, ring mod maîtrisé et salle courte.".to_string(),
            author: "VOXLAB".to_string(),
            category: "character".to_string(),
            tags: vec!["demon".into(), "boss".into(), "grave".into(), "fantasy".into()],
            performance_tier: "heavy".to_string(),
            built_in: true,
            source: PresetSource::Builtin,
            catalog_version: None,
            transition_mode: TransitionMode::Crossfade,
            nodes: vec![
                DspNode {
                    id: "pf_demon".into(),
                    enabled: true,
                    config: DspNodeConfig::PitchFormant {
                        pitch_semitones: -6.0,
                        formant_semitones: -3.8,
                        preserve_formants: true,
                        mix: 1.0,
                    },
                },
                DspNode {
                    id: "harm_demon".into(),
                    enabled: true,
                    config: DspNodeConfig::Harmonizer {
                        voice1_semitones: -12.0,
                        voice1_mix: 0.36,
                        voice2_semitones: -5.0,
                        voice2_mix: 0.22,
                        dry_mix: 0.94,
                    },
                },
                DspNode {
                    id: "ring_demon".into(),
                    enabled: true,
                    config: DspNodeConfig::RingMod {
                        freq_hz: 44.0,
                        waveform: RingModWaveform::Sine,
                        mix: 0.12,
                    },
                },
                DspNode {
                    id: "eq_demon_clarity".into(),
                    enabled: true,
                    config: DspNodeConfig::EqBandpass {
                        low_cut_hz: 115.0,
                        high_cut_hz: 7_200.0,
                        mid_freq_hz: 2_350.0,
                        mid_gain_db: 4.0,
                        resonance: 1.05,
                    },
                },
                DspNode {
                    id: "conv_hall".into(),
                    enabled: true,
                    config: DspNodeConfig::Convolver {
                        ir_preset: IrPreset::LargeHall,
                        ir_file: None,
                        wet: 0.22,
                    },
                },
            ],
            macros: vec![
                MacroDefinition {
                    id: "m_depth".into(),
                    label: "Profondeur".into(),
                    value: 0.50,
                    targets: vec![
                        MacroTarget {
                            node_id: "pf_demon".into(),
                            param: "pitchSemitones".into(),
                            min: -2.0,
                            max: -10.0,
                        },
                        MacroTarget {
                            node_id: "pf_demon".into(),
                            param: "formantSemitones".into(),
                            min: -1.0,
                            max: -6.2,
                        },
                    ],
                },
                MacroDefinition {
                    id: "m_aura".into(),
                    label: "Aura Infernale".into(),
                    value: 0.40,
                    targets: vec![
                        MacroTarget {
                            node_id: "harm_demon".into(),
                            param: "voice1Mix".into(),
                            min: 0.10,
                            max: 0.68,
                        },
                        MacroTarget {
                            node_id: "ring_demon".into(),
                            param: "mix".into(),
                            min: 0.0,
                            max: 0.28,
                        },
                        MacroTarget {
                            node_id: "conv_hall".into(),
                            param: "wet".into(),
                            min: 0.06,
                            max: 0.45,
                        },
                    ],
                },
            ],
        },
        VoicePreset {
            id: "cyborg-pacifista".to_string(),
            name: "Cyborg Pacifista".to_string(),
            description: "Synthèse robotique nette par Vocoder 14 bandes, présence médium-aiguë, Bitcrusher, casque sec et transition glitch.".to_string(),
            author: "VOXLAB".to_string(),
            category: "scifi".to_string(),
            tags: vec!["cyborg".into(), "robot".into(), "scifi".into(), "glitch".into()],
            performance_tier: "medium".to_string(),
            built_in: true,
            source: PresetSource::Builtin,
            catalog_version: None,
            transition_mode: TransitionMode::GlitchBurst,
            nodes: vec![
                DspNode {
                    id: "voc_cyborg".into(),
                    enabled: true,
                    config: DspNodeConfig::Vocoder {
                        carrier_hz: 112.0,
                        mix: 0.80,
                    },
                },
                DspNode {
                    id: "crush_cyborg".into(),
                    enabled: true,
                    config: DspNodeConfig::Bitcrusher {
                        downsample: 2,
                        bits: 10.5,
                        mix: 0.34,
                    },
                },
                DspNode {
                    id: "eq_cyborg_clarity".into(),
                    enabled: true,
                    config: DspNodeConfig::EqBandpass {
                        low_cut_hz: 160.0,
                        high_cut_hz: 6_400.0,
                        mid_freq_hz: 2_450.0,
                        mid_gain_db: 3.5,
                        resonance: 1.15,
                    },
                },
                DspNode {
                    id: "conv_helmet".into(),
                    enabled: true,
                    config: DspNodeConfig::Convolver {
                        ir_preset: IrPreset::Helmet,
                        ir_file: None,
                        wet: 0.34,
                    },
                },
            ],
            macros: vec![
                MacroDefinition {
                    id: "m_robot".into(),
                    label: "Synthèse Robot".into(),
                    value: 0.50,
                    targets: vec![
                        MacroTarget {
                            node_id: "voc_cyborg".into(),
                            param: "carrierHz".into(),
                            min: 72.0,
                            max: 165.0,
                        },
                        MacroTarget {
                            node_id: "voc_cyborg".into(),
                            param: "mix".into(),
                            min: 0.45,
                            max: 1.0,
                        },
                    ],
                },
                MacroDefinition {
                    id: "m_glitch".into(),
                    label: "Glitch Numérique".into(),
                    value: 0.42,
                    targets: vec![
                        MacroTarget {
                            node_id: "crush_cyborg".into(),
                            param: "mix".into(),
                            min: 0.0,
                            max: 0.85,
                        },
                        MacroTarget {
                            node_id: "crush_cyborg".into(),
                            param: "bits".into(),
                            min: 14.0,
                            max: 5.0,
                        },
                    ],
                },
            ],
        },
    ]
}

fn preset_json_path(presets_dir: &Path, id: &str) -> PathBuf {
    presets_dir.join(id).join("preset.json")
}

/// Ensures the 4 built-in presets exist on disk inside `<storage_dir>/presets/`.
pub fn ensure_builtin_presets(presets_dir: &Path) -> Result<(), String> {
    fs::create_dir_all(presets_dir)
        .map_err(|e| format!("Impossible de créer le dossier presets : {e}"))?;

    for preset in builtin_presets() {
        let path = preset_json_path(presets_dir, &preset.id);
        if !path.exists() {
            write_preset_disk(presets_dir, &preset)?;
        }
    }
    Ok(())
}

pub fn write_preset_disk(presets_dir: &Path, preset: &VoicePreset) -> Result<(), String> {
    let dir = presets_dir.join(&preset.id);
    fs::create_dir_all(&dir)
        .map_err(|e| format!("Impossible de créer le dossier du preset : {e}"))?;
    let json = serde_json::to_string_pretty(preset)
        .map_err(|e| format!("Erreur sérialisation preset : {e}"))?;
    fs::write(dir.join("preset.json"), json)
        .map_err(|e| format!("Impossible d'écrire preset.json : {e}"))
}

fn load_presets_from_dir(dir: &Path, forced_source: Option<PresetSource>) -> Vec<VoicePreset> {
    let mut list = Vec::new();
    let Ok(entries) = fs::read_dir(dir) else {
        return list;
    };

    for entry in entries.flatten() {
        let path = entry.path().join("preset.json");
        if !path.is_file() {
            continue;
        }
        if let Ok(raw) = fs::read_to_string(&path) {
            if let Ok(mut parsed) = serde_json::from_str::<VoicePreset>(&raw) {
                if let Some(src) = forced_source {
                    parsed.source = src;
                    if src == PresetSource::Catalog {
                        parsed.built_in = false;
                    }
                }
                if let Ok(clean) = parsed.sanitized() {
                    list.push(clean);
                }
            }
        }
    }
    list
}

pub fn load_all_presets(presets_dir: &Path) -> Result<Vec<VoicePreset>, String> {
    ensure_builtin_presets(presets_dir)?;
    let mut presets = load_presets_from_dir(presets_dir, None);

    // Sort cleanly: `original` first, then built-ins, then alphabetical by name
    presets.sort_by(|a, b| {
        (a.id != "original")
            .cmp(&(b.id != "original"))
            .then_with(|| b.built_in.cmp(&a.built_in))
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    Ok(presets)
}

/// Loads built-in/local presets from `presets/` and installed catalog voices from `packs/`.
pub fn load_all_presets_with_packs(
    presets_dir: &Path,
    packs_dir: &Path,
) -> Result<Vec<VoicePreset>, String> {
    ensure_builtin_presets(presets_dir)?;
    let mut presets = load_presets_from_dir(presets_dir, None);
    let mut seen: HashSet<String> = presets.iter().map(|p| p.id.clone()).collect();

    for catalog_preset in load_presets_from_dir(packs_dir, Some(PresetSource::Catalog)) {
        if seen.insert(catalog_preset.id.clone()) {
            presets.push(catalog_preset);
        }
    }

    presets.sort_by(|a, b| {
        (a.id != "original")
            .cmp(&(b.id != "original"))
            .then_with(|| b.built_in.cmp(&a.built_in))
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    Ok(presets)
}

pub fn load_preset_by_id_in_dir(dir: &Path, id: &str) -> Result<VoicePreset, String> {
    let clean_id = sanitize_preset_id(id);
    let path = preset_json_path(dir, &clean_id);
    let raw = fs::read_to_string(&path)
        .map_err(|_| format!("Preset introuvable : « {clean_id} »."))?;
    let parsed: VoicePreset =
        serde_json::from_str(&raw).map_err(|e| format!("Preset JSON corrompu : {e}"))?;
    parsed.sanitized()
}

pub fn load_preset_by_id(presets_dir: &Path, id: &str) -> Result<VoicePreset, String> {
    ensure_builtin_presets(presets_dir)?;
    load_preset_by_id_in_dir(presets_dir, id)
}

/// Resolves a preset and its optional `assets/` directory across both `presets/` and `packs/`.
pub fn load_preset_and_assets_dir(
    presets_dir: &Path,
    packs_dir: &Path,
    id: &str,
) -> Result<(VoicePreset, Option<PathBuf>), String> {
    ensure_builtin_presets(presets_dir)?;
    let clean_id = sanitize_preset_id(id);
    if preset_json_path(presets_dir, &clean_id).is_file() {
        let preset = load_preset_by_id_in_dir(presets_dir, &clean_id)?;
        let assets = check_preset_assets_dir(presets_dir, &preset.id);
        return Ok((preset, assets));
    }
    if preset_json_path(packs_dir, &clean_id).is_file() {
        let mut preset = load_preset_by_id_in_dir(packs_dir, &clean_id)?;
        preset.source = PresetSource::Catalog;
        preset.built_in = false;
        let assets = check_preset_assets_dir(packs_dir, &preset.id);
        return Ok((preset, assets));
    }
    Err(format!("Preset introuvable : « {clean_id} »."))
}

fn find_assets_dir_for_preset(presets_dir: &Path, packs_dir: &Path, id: &str) -> Option<PathBuf> {
    check_preset_assets_dir(presets_dir, id).or_else(|| check_preset_assets_dir(packs_dir, id))
}

// ---------------------------------------------------------------------------
// VoxCode (`VOX1:<base64url>` JSON minified + Deflate + Base64URL no-pad)
// ---------------------------------------------------------------------------

pub fn encode_preset_to_voxcode(preset: &VoicePreset) -> Result<String, String> {
    let mut clean = preset.clone().sanitized()?;
    clean.built_in = false;
    let manifest = VoxpackManifest {
        schema_version: VOXPACK_SCHEMA_VERSION,
        preset: clean,
    };
    let minified = serde_json::to_vec(&manifest)
        .map_err(|e| format!("Erreur sérialisation VoxCode : {e}"))?;

    let mut encoder = DeflateEncoder::new(Vec::new(), Compression::best());
    encoder
        .write_all(&minified)
        .map_err(|e| format!("Erreur compression Deflate VoxCode : {e}"))?;
    let compressed = encoder
        .finish()
        .map_err(|e| format!("Erreur finalisation Deflate VoxCode : {e}"))?;

    let encoded = URL_SAFE_NO_PAD.encode(&compressed);
    Ok(format!("{VOXCODE_PREFIX}{encoded}"))
}

pub fn decode_preset_from_voxcode(code: &str) -> Result<VoicePreset, String> {
    if code.len() > VOXCODE_MAX_CHARS * 2 {
        return Err("VoxCode trop volumineux (limite 32 Ko).".to_string());
    }
    let cleaned: String = code.chars().filter(|c| !c.is_whitespace()).collect();
    if cleaned.len() > VOXCODE_MAX_CHARS {
        return Err("VoxCode trop volumineux (limite 32 Ko).".to_string());
    }
    let payload = cleaned
        .strip_prefix(VOXCODE_PREFIX)
        .ok_or_else(|| "Format VoxCode invalide : doit commencer par « VOX1: ».".to_string())?;

    let compressed = URL_SAFE_NO_PAD
        .decode(payload)
        .map_err(|_| "VoxCode corrompu : encodage Base64URL invalide.".to_string())?;

    let decoder = DeflateDecoder::new(Cursor::new(compressed));
    let mut json_bytes = Vec::new();
    decoder
        .take((VOXCODE_MAX_JSON_BYTES + 1) as u64)
        .read_to_end(&mut json_bytes)
        .map_err(|_| "VoxCode corrompu : flux Deflate invalide.".to_string())?;

    if json_bytes.len() > VOXCODE_MAX_JSON_BYTES {
        return Err("VoxCode rejeté : taille décompressée excessive.".to_string());
    }

    let manifest: VoxpackManifest = serde_json::from_slice(&json_bytes)
        .map_err(|e| format!("VoxCode JSON invalide : {e}"))?;

    if manifest.schema_version != VOXPACK_SCHEMA_VERSION {
        return Err(format!(
            "Version de schéma VoxCode non supportée : v{}.",
            manifest.schema_version
        ));
    }

    let mut preset = manifest.preset.sanitized()?;
    preset.built_in = false;
    Ok(preset)
}

// ---------------------------------------------------------------------------
// Secure `.voxpack` ZIP Export & Import (max 10 MB, max 12 nodes, zero Zip Slip)
// ---------------------------------------------------------------------------

fn is_safe_asset_entry_name(name: &str) -> Option<String> {
    if name.contains('\0') || name.contains('\\') || name.contains(':') || name.starts_with('/') {
        return None;
    }
    let rest = name.strip_prefix("assets/")?;
    if rest.is_empty() || rest.contains('/') || rest.contains("..") || rest.starts_with('.') {
        return None;
    }
    let ext = Path::new(rest)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())?;
    if !ALLOWED_ASSET_EXTENSIONS.contains(&ext.as_str()) {
        return None;
    }
    Some(rest.to_string())
}

fn validate_zip_entry_path(raw_name: &str) -> Result<(), String> {
    if raw_name.contains('\0')
        || raw_name.contains("..")
        || raw_name.starts_with('/')
        || raw_name.starts_with('\\')
        || raw_name.contains(':')
        || raw_name.contains('\\')
    {
        return Err(format!(
            "Archive .voxpack rejetée (chemin non sécurisé / path traversal) : « {raw_name} »."
        ));
    }

    if raw_name == "manifest.json" || raw_name == "assets/" {
        return Ok(());
    }

    if is_safe_asset_entry_name(raw_name).is_some() {
        return Ok(());
    }

    Err(format!(
        "Archive .voxpack rejetée : entrée non autorisée « {raw_name} »."
    ))
}

pub fn build_voxpack_zip_bytes(
    preset: &VoicePreset,
    assets_dir: Option<&Path>,
) -> Result<Vec<u8>, String> {
    let mut clean = preset.clone().sanitized()?;
    clean.built_in = false;
    let manifest = VoxpackManifest {
        schema_version: VOXPACK_SCHEMA_VERSION,
        preset: clean,
    };
    let manifest_bytes = serde_json::to_vec_pretty(&manifest)
        .map_err(|e| format!("Erreur sérialisation manifest.json : {e}"))?;

    let mut cursor = Cursor::new(Vec::new());
    {
        let mut zip = ZipWriter::new(&mut cursor);
        let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

        zip.start_file("manifest.json", opts)
            .map_err(|e| format!("Erreur création manifest.json dans ZIP : {e}"))?;
        zip.write_all(&manifest_bytes)
            .map_err(|e| format!("Erreur écriture manifest.json : {e}"))?;

        if let Some(dir) = assets_dir.filter(|d| d.is_dir()) {
            if let Ok(entries) = fs::read_dir(dir) {
                for entry in entries.flatten() {
                    let path = entry.path();
                    if !path.is_file() {
                        continue;
                    }
                    let Some(fname) = path.file_name().and_then(|f| f.to_str()) else {
                        continue;
                    };
                    let entry_name = format!("assets/{fname}");
                    if is_safe_asset_entry_name(&entry_name).is_none() {
                        continue;
                    }
                    let data = fs::read(&path)
                        .map_err(|e| format!("Impossible de lire l'asset {fname} : {e}"))?;
                    zip.start_file(&entry_name, opts)
                        .map_err(|e| format!("Erreur ajout asset {fname} dans ZIP : {e}"))?;
                    zip.write_all(&data)
                        .map_err(|e| format!("Erreur écriture asset {fname} : {e}"))?;
                }
            }
        }

        zip.finish()
            .map_err(|e| format!("Erreur finalisation archive .voxpack : {e}"))?;
    }

    let bytes = cursor.into_inner();
    if bytes.len() > VOXPACK_MAX_BYTES {
        return Err(format!(
            "Archive .voxpack trop volumineuse ({} octets, limite 10 Mo).",
            bytes.len()
        ));
    }
    Ok(bytes)
}

/// Validates all VOXPACK_SPEC security limits (10 MiB compressed, 24 MiB uncompressed,
/// 12 DSP nodes max, 3 macros max, zero path traversal) and extracts into `<target_root>/<id>/`
/// via a temporary staging folder so a failed extraction never leaves partial files.
pub fn validate_and_extract_voxpack_bytes(
    bytes: &[u8],
    target_root: &Path,
    forced_id: Option<&str>,
    source: PresetSource,
) -> Result<VoicePreset, String> {
    if bytes.len() > VOXPACK_MAX_BYTES {
        return Err("Archive .voxpack rejetée : taille supérieure à 10 Mo.".to_string());
    }

    let mut archive = ZipArchive::new(Cursor::new(bytes))
        .map_err(|e| format!("Archive .voxpack invalide (ZIP corrompu) : {e}"))?;

    // Pass 1: Strict security audit of EVERY entry before reading/extracting anything
    let mut total_uncompressed: u64 = 0;
    let mut has_manifest = false;
    for i in 0..archive.len() {
        let entry = archive
            .by_index(i)
            .map_err(|e| format!("Impossible de lire l'entrée ZIP #{i} : {e}"))?;
        let raw_name = entry.name().to_string();
        validate_zip_entry_path(&raw_name)?;
        if raw_name == "manifest.json" {
            has_manifest = true;
        }
        total_uncompressed = total_uncompressed.saturating_add(entry.size());
        if total_uncompressed > VOXPACK_MAX_UNCOMPRESSED_BYTES {
            return Err(
                "Archive .voxpack rejetée : taille décompressée supérieure à 24 Mo.".to_string(),
            );
        }
    }

    if !has_manifest {
        return Err("Archive .voxpack invalide : fichier manifest.json manquant.".to_string());
    }

    // Pass 2: Parse and validate manifest.json
    let manifest_raw = {
        let mf = archive
            .by_name("manifest.json")
            .map_err(|_| "manifest.json introuvable dans l'archive.".to_string())?;
        let mut buf = Vec::new();
        mf.take((VOXCODE_MAX_JSON_BYTES + 1) as u64)
            .read_to_end(&mut buf)
            .map_err(|e| format!("Erreur lecture manifest.json : {e}"))?;
        if buf.len() > VOXCODE_MAX_JSON_BYTES {
            return Err("manifest.json dépasse la taille maximale autorisée.".to_string());
        }
        buf
    };

    let manifest: VoxpackManifest = serde_json::from_slice(&manifest_raw)
        .map_err(|e| format!("manifest.json invalide : {e}"))?;

    if manifest.schema_version != VOXPACK_SCHEMA_VERSION {
        return Err(format!(
            "Version de manifest .voxpack non supportée : v{}.",
            manifest.schema_version
        ));
    }

    let mut preset = manifest.preset.sanitized()?;
    preset.built_in = false;
    preset.source = source;

    if let Some(forced) = forced_id {
        let clean_forced = sanitize_preset_id(forced);
        if clean_forced.is_empty() || clean_forced == "original" {
            return Err("Identifiant cible de pack invalide.".to_string());
        }
        preset.id = clean_forced;
    } else {
        // Never overwrite the protected `original` built-in preset
        if preset.id == "original" {
            preset.id = "imported-original".to_string();
        }
        // Avoid colliding with another built-in preset ID
        let target_path = preset_json_path(target_root, &preset.id);
        if target_path.exists() {
            if let Ok(existing) = load_preset_by_id_in_dir(target_root, &preset.id) {
                if existing.built_in {
                    preset.id = format!("{}-import", preset.id);
                }
            }
        }
    }

    // Pass 3: Stage validated assets into a temporary folder first
    fs::create_dir_all(target_root)
        .map_err(|e| format!("Impossible de créer le dossier destination : {e}"))?;
    let staging_dir = target_root.join(format!(".staging-{}", preset.id));
    let _ = fs::remove_dir_all(&staging_dir);
    fs::create_dir_all(&staging_dir)
        .map_err(|e| format!("Impossible de créer le dossier de staging : {e}"))?;

    let mut extracted_bytes: u64 = 0;
    let extract_result: Result<(), String> = (|| {
        let assets_target = staging_dir.join("assets");
        for i in 0..archive.len() {
            let mut entry = archive
                .by_index(i)
                .map_err(|e| format!("Erreur lecture entrée ZIP #{i} : {e}"))?;
            let raw_name = entry.name().to_string();
            if let Some(safe_file_name) = is_safe_asset_entry_name(&raw_name) {
                fs::create_dir_all(&assets_target)
                    .map_err(|e| format!("Impossible de créer le dossier assets : {e}"))?;
                let mut data = Vec::new();
                let remaining = VOXPACK_MAX_UNCOMPRESSED_BYTES.saturating_sub(extracted_bytes);
                entry
                    .by_ref()
                    .take(remaining + 1)
                    .read_to_end(&mut data)
                    .map_err(|e| format!("Erreur extraction asset {safe_file_name} : {e}"))?;
                extracted_bytes = extracted_bytes.saturating_add(data.len() as u64);
                if extracted_bytes > VOXPACK_MAX_UNCOMPRESSED_BYTES {
                    return Err(
                        "Archive .voxpack rejetée : quota décompression dépassé.".to_string(),
                    );
                }
                fs::write(assets_target.join(&safe_file_name), &data)
                    .map_err(|e| format!("Impossible d'écrire l'asset {safe_file_name} : {e}"))?;
            }
        }

        let json = serde_json::to_string_pretty(&preset)
            .map_err(|e| format!("Erreur sérialisation preset : {e}"))?;
        fs::write(staging_dir.join("preset.json"), json)
            .map_err(|e| format!("Impossible d'écrire preset.json : {e}"))?;
        Ok(())
    })();

    if let Err(err) = extract_result {
        let _ = fs::remove_dir_all(&staging_dir);
        return Err(err);
    }

    let final_dir = target_root.join(&preset.id);
    if final_dir.exists() {
        fs::remove_dir_all(&final_dir)
            .map_err(|e| format!("Impossible de remplacer l'ancien pack : {e}"))?;
    }
    fs::rename(&staging_dir, &final_dir).map_err(|e| {
        let _ = fs::remove_dir_all(&staging_dir);
        format!("Impossible de finaliser l'installation du pack : {e}")
    })?;

    Ok(preset)
}

pub fn import_voxpack_from_bytes(
    bytes: &[u8],
    presets_dir: &Path,
) -> Result<VoicePreset, String> {
    validate_and_extract_voxpack_bytes(bytes, presets_dir, None, PresetSource::Local)
}

// ---------------------------------------------------------------------------
// Tauri IPC Commands (12 Preset / Pack / Rack / Latency commands)
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn list_presets(config_state: State<'_, ConfigState>) -> Result<Vec<VoicePreset>, String> {
    load_all_presets_with_packs(&config_state.presets_dir(), &config_state.packs_dir())
}

pub fn activate_preset_internal(
    config_state: &ConfigState,
    engine: &AudioEngineState,
    preset_id: &str,
) -> Result<EngineStateSnapshot, String> {
    let presets_dir = config_state.presets_dir();
    let packs_dir = config_state.packs_dir();
    let (mut preset, assets_dir) =
        load_preset_and_assets_dir(&presets_dir, &packs_dir, preset_id)?;
    apply_macros_to_nodes(&mut preset.nodes, &preset.macros);

    let snapshot = engine.apply_preset_live(
        preset.id.clone(),
        preset.nodes,
        preset.macros,
        preset.transition_mode,
        assets_dir,
        true,
    )?;

    let active_id = preset.id.clone();
    let _ = config_state.update_and_persist(|cfg| {
        cfg.active_preset_id = active_id.clone();
        cfg.recent_preset_ids.retain(|id| id != &active_id);
        cfg.recent_preset_ids.insert(0, active_id);
        cfg.recent_preset_ids.truncate(8);
    });

    Ok(snapshot)
}

#[tauri::command]
pub fn activate_preset(
    config_state: State<'_, ConfigState>,
    engine: State<'_, AudioEngineState>,
    preset_id: String,
) -> Result<EngineStateSnapshot, String> {
    activate_preset_internal(&config_state, &engine, &preset_id)
}

#[tauri::command]
pub fn save_preset(
    config_state: State<'_, ConfigState>,
    engine: State<'_, AudioEngineState>,
    preset: VoicePreset,
) -> Result<VoicePreset, String> {
    let presets_dir = config_state.presets_dir();
    let packs_dir = config_state.packs_dir();
    let mut clean = preset.sanitized()?;
    if clean.id == "original" {
        clean.built_in = true;
        clean.source = PresetSource::Builtin;
    }

    let target_root = if clean.source == PresetSource::Catalog
        && preset_json_path(&packs_dir, &clean.id).is_file()
        && !preset_json_path(&presets_dir, &clean.id).is_file()
    {
        &packs_dir
    } else {
        &presets_dir
    };
    write_preset_disk(target_root, &clean)?;

    // If saving the currently active preset, push any updates straight to the live engine.
    if let Ok(state) = engine.snapshot() {
        if state.active_preset_id == clean.id {
            let mut nodes = clean.nodes.clone();
            apply_macros_to_nodes(&mut nodes, &clean.macros);
            let assets_dir = find_assets_dir_for_preset(&presets_dir, &packs_dir, &clean.id);
            let _ = engine.apply_preset_live(
                clean.id.clone(),
                nodes,
                clean.macros.clone(),
                clean.transition_mode,
                assets_dir,
                false,
            );
        }
    }

    Ok(clean)
}

#[tauri::command]
pub fn duplicate_preset(
    config_state: State<'_, ConfigState>,
    preset_id: String,
    new_name: Option<String>,
) -> Result<VoicePreset, String> {
    let presets_dir = config_state.presets_dir();
    let packs_dir = config_state.packs_dir();
    let (source, src_assets) = load_preset_and_assets_dir(&presets_dir, &packs_dir, &preset_id)?;

    let base_name = new_name
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("{} (Copie)", source.name));

    let base_id = sanitize_preset_id(&base_name);
    let mut candidate_id = if base_id.is_empty() {
        format!("{}-copy", source.id)
    } else {
        base_id
    };
    let mut suffix = 2u32;
    while preset_json_path(&presets_dir, &candidate_id).exists()
        || preset_json_path(&packs_dir, &candidate_id).exists()
    {
        candidate_id = format!("{}-{}", sanitize_preset_id(&source.id), suffix);
        suffix += 1;
    }

    let mut copy = source.clone();
    copy.id = candidate_id;
    copy.name = base_name;
    copy.built_in = false;
    copy.source = PresetSource::Local;
    copy.catalog_version = None;
    let copy = copy.sanitized()?;

    // Copy any binary assets folder if present
    if let Some(src_assets_dir) = src_assets.filter(|d| d.is_dir()) {
        let dst_assets = presets_dir.join(&copy.id).join("assets");
        let _ = fs::create_dir_all(&dst_assets);
        if let Ok(entries) = fs::read_dir(&src_assets_dir) {
            for entry in entries.flatten() {
                if entry.path().is_file() {
                    let _ = fs::copy(entry.path(), dst_assets.join(entry.file_name()));
                }
            }
        }
    }

    write_preset_disk(&presets_dir, &copy)?;
    Ok(copy)
}

#[tauri::command]
pub fn delete_preset(
    config_state: State<'_, ConfigState>,
    engine: State<'_, AudioEngineState>,
    preset_id: String,
) -> Result<(), String> {
    let clean_id = sanitize_preset_id(&preset_id);
    if clean_id == "original" {
        return Err("Le preset intégré « original » ne peut pas être supprimé.".to_string());
    }

    let presets_dir = config_state.presets_dir();
    let packs_dir = config_state.packs_dir();
    let local_dir = presets_dir.join(&clean_id);
    let catalog_dir = packs_dir.join(&clean_id);

    if local_dir.exists() {
        fs::remove_dir_all(&local_dir)
            .map_err(|e| format!("Impossible de supprimer le preset : {e}"))?;
    }
    if catalog_dir.exists() {
        fs::remove_dir_all(&catalog_dir)
            .map_err(|e| format!("Impossible de supprimer le pack catalogue : {e}"))?;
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
            if let Ok(orig) = load_preset_by_id(&presets_dir, "original") {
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
pub fn set_macro_value(
    config_state: State<'_, ConfigState>,
    engine: State<'_, AudioEngineState>,
    macro_id: String,
    value: f32,
) -> Result<EngineStateSnapshot, String> {
    let clamped = if value.is_finite() {
        value.clamp(0.0, 1.0)
    } else {
        0.5
    };
    let current = engine.snapshot()?;
    let mut macros = current.macros;
    if let Some(mac) = macros.iter_mut().find(|m| m.id == macro_id) {
        mac.value = clamped;
    } else {
        return Err(format!("Macro introuvable : {macro_id}"));
    }

    let mut nodes = current.dsp_nodes;
    apply_macros_to_nodes(&mut nodes, &macros);

    let assets_dir = find_assets_dir_for_preset(
        &config_state.presets_dir(),
        &config_state.packs_dir(),
        &current.active_preset_id,
    );
    engine.apply_preset_live(
        current.active_preset_id,
        nodes,
        macros,
        current.transition_mode,
        assets_dir,
        false,
    )
}

#[tauri::command]
pub fn set_dsp_chain(
    config_state: State<'_, ConfigState>,
    engine: State<'_, AudioEngineState>,
    nodes: Vec<DspNode>,
    transition_mode: Option<TransitionMode>,
) -> Result<EngineStateSnapshot, String> {
    let current = engine.snapshot()?;
    let next_transition = transition_mode.unwrap_or(current.transition_mode);
    let assets_dir = find_assets_dir_for_preset(
        &config_state.presets_dir(),
        &config_state.packs_dir(),
        &current.active_preset_id,
    );

    engine.apply_preset_live(
        current.active_preset_id,
        nodes,
        current.macros,
        next_transition,
        assets_dir,
        false,
    )
}

#[tauri::command]
pub fn export_voxpack(
    config_state: State<'_, ConfigState>,
    preset_id: String,
    output_path: Option<String>,
) -> Result<ExportVoxpackResult, String> {
    let presets_dir = config_state.presets_dir();
    let packs_dir = config_state.packs_dir();
    let (preset, assets_dir) = load_preset_and_assets_dir(&presets_dir, &packs_dir, &preset_id)?;
    let bytes = build_voxpack_zip_bytes(&preset, assets_dir.as_deref())?;

    let file_name = format!("{}.voxpack", preset.id);
    let target_path = if let Some(custom) = output_path.filter(|s| !s.trim().is_empty()) {
        PathBuf::from(custom)
    } else {
        let exports_dir = config_state.exports_dir();
        fs::create_dir_all(&exports_dir)
            .map_err(|e| format!("Impossible de créer le dossier exports : {e}"))?;
        exports_dir.join(&file_name)
    };

    if let Some(parent) = target_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Impossible de créer le dossier destination : {e}"))?;
    }
    fs::write(&target_path, &bytes)
        .map_err(|e| format!("Impossible d'écrire l'archive .voxpack : {e}"))?;

    Ok(ExportVoxpackResult {
        file_path: target_path.to_string_lossy().into_owned(),
        file_name,
        size_bytes: bytes.len(),
    })
}

#[tauri::command]
pub fn import_voxpack(
    config_state: State<'_, ConfigState>,
    file_path: Option<String>,
    bytes: Option<Vec<u8>>,
) -> Result<VoicePreset, String> {
    let raw_bytes = if let Some(data) = bytes {
        data
    } else if let Some(path) = file_path.filter(|s| !s.trim().is_empty()) {
        let meta = fs::metadata(&path)
            .map_err(|e| format!("Fichier .voxpack introuvable : {e}"))?;
        if meta.len() > VOXPACK_MAX_BYTES as u64 {
            return Err("Archive .voxpack rejetée : taille supérieure à 10 Mo.".to_string());
        }
        fs::read(&path).map_err(|e| format!("Impossible de lire le fichier .voxpack : {e}"))?
    } else {
        return Err("Aucun fichier ou contenu .voxpack fourni.".to_string());
    };

    import_voxpack_from_bytes(&raw_bytes, &config_state.presets_dir())
}

#[tauri::command]
pub fn encode_voxcode(
    config_state: State<'_, ConfigState>,
    preset_id: String,
) -> Result<String, String> {
    let (preset, _) = load_preset_and_assets_dir(
        &config_state.presets_dir(),
        &config_state.packs_dir(),
        &preset_id,
    )?;
    encode_preset_to_voxcode(&preset)
}

#[tauri::command]
pub fn decode_voxcode(code: String) -> Result<VoicePreset, String> {
    decode_preset_from_voxcode(&code)
}

#[tauri::command]
pub fn set_latency_mode(
    config_state: State<'_, ConfigState>,
    engine: State<'_, AudioEngineState>,
    mode: LatencyMode,
) -> Result<EngineStateSnapshot, String> {
    let _ = config_state.update_and_persist(|cfg| {
        cfg.latency_mode = mode;
    });
    engine.set_latency_mode_live(mode)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::audio::dsp::rack::CompiledRack;

    #[test]
    fn voxcode_roundtrip_and_corrupted_rejection() {
        let presets = builtin_presets();
        let demon = presets
            .iter()
            .find(|p| p.id == "demon-boss")
            .expect("Missing demon-boss built-in preset");

        let code = encode_preset_to_voxcode(demon).expect("Failed to encode VoxCode");
        assert!(code.starts_with(VOXCODE_PREFIX));

        let decoded = decode_preset_from_voxcode(&code).expect("Failed to decode VoxCode");
        assert_eq!(decoded.id, demon.id);
        assert_eq!(decoded.name, demon.name);
        assert_eq!(decoded.nodes.len(), demon.nodes.len());
        assert_eq!(decoded.macros.len(), demon.macros.len());

        // Corrupted codes must be rejected cleanly
        assert!(decode_preset_from_voxcode("INVALID:abc").is_err());
        assert!(decode_preset_from_voxcode("VOX1:!!!not-base64!!!").is_err());
        assert!(decode_preset_from_voxcode("VOX1:AAAA").is_err());
    }

    #[test]
    fn voxpack_security_rejects_path_traversal_and_too_many_nodes() {
        let tmp_dir = std::env::temp_dir().join("voxlab_voxpack_sec_test");
        let _ = fs::remove_dir_all(&tmp_dir);

        // 1. Valid roundtrip export + import
        let escargophone = builtin_presets()
            .into_iter()
            .find(|p| p.id == "escargophone")
            .unwrap();
        let valid_zip =
            build_voxpack_zip_bytes(&escargophone, None).expect("Failed to build valid .voxpack");
        let imported = import_voxpack_from_bytes(&valid_zip, &tmp_dir)
            .expect("Valid .voxpack should import cleanly");
        assert_eq!(imported.nodes.len(), escargophone.nodes.len());

        // 2. Reject archive containing `../evil.txt` (Zip Slip / path traversal)
        let mut evil_cursor = Cursor::new(Vec::new());
        {
            let mut zip = ZipWriter::new(&mut evil_cursor);
            let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
            let mf = serde_json::to_vec(&VoxpackManifest {
                schema_version: 1,
                preset: escargophone.clone(),
            })
            .unwrap();
            zip.start_file("manifest.json", opts).unwrap();
            zip.write_all(&mf).unwrap();
            zip.start_file("../evil.txt", opts).unwrap();
            zip.write_all(b"pwned").unwrap();
            zip.finish().unwrap();
        }
        let evil_err = import_voxpack_from_bytes(&evil_cursor.into_inner(), &tmp_dir)
            .expect_err("Path traversal archive MUST be rejected");
        assert!(
            evil_err.contains("path traversal") || evil_err.contains("non sécurisé"),
            "Unexpected error message: {evil_err}"
        );

        // 3. Reject archive containing > 12 DSP nodes
        let mut bloated = escargophone.clone();
        bloated.id = "too-many-nodes".into();
        bloated.nodes = (0..13)
            .map(|i| DspNode {
                id: format!("n{i}"),
                enabled: true,
                config: DspNodeConfig::Saturation {
                    drive: 0.2,
                    tone: 0.5,
                    output_gain_db: 0.0,
                },
            })
            .collect();
        let mut bloated_cursor = Cursor::new(Vec::new());
        {
            let mut zip = ZipWriter::new(&mut bloated_cursor);
            let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
            let mf = serde_json::to_vec(&VoxpackManifest {
                schema_version: 1,
                preset: bloated,
            })
            .unwrap();
            zip.start_file("manifest.json", opts).unwrap();
            zip.write_all(&mf).unwrap();
            zip.finish().unwrap();
        }
        let bloated_err = import_voxpack_from_bytes(&bloated_cursor.into_inner(), &tmp_dir)
            .expect_err("Preset with > 12 DSP nodes MUST be rejected");
        assert!(
            bloated_err.contains("12"),
            "Expected node limit error message, got: {bloated_err}"
        );

        let _ = fs::remove_dir_all(&tmp_dir);
    }

    #[test]
    fn website_example_voxcode_decodes_and_compiles_in_rust() {
        use crate::audio::dsp::{DSP_BLOCK_SIZE, ENGINE_SAMPLE_RATE};
        use std::f32::consts::TAU;

        // Read the exact EXAMPLE_VOXCODE embedded in website/js/voxcode.js so any drift fails CI immediately.
        let voxcode_js = include_str!("../../../website/js/voxcode.js");
        let decl_idx = voxcode_js
            .find("export const EXAMPLE_VOXCODE")
            .expect("export const EXAMPLE_VOXCODE declaration not found in website/js/voxcode.js");
        let after_decl = &voxcode_js[decl_idx..];
        let start_idx = after_decl
            .find("'VOX1:")
            .expect("EXAMPLE_VOXCODE literal not found in website/js/voxcode.js")
            + 1;
        let rest = &after_decl[start_idx..];
        let end_idx = rest
            .find('\'')
            .expect("Unterminated EXAMPLE_VOXCODE literal in website/js/voxcode.js");
        let example_code = &rest[..end_idx];
        assert!(example_code.starts_with(VOXCODE_PREFIX));
        assert!(
            example_code.len() > 100,
            "Extracted EXAMPLE_VOXCODE unexpectedly short: {example_code}"
        );

        // 1. Direct decode from website example
        let preset = decode_preset_from_voxcode(example_code)
            .expect("Website EXAMPLE_VOXCODE MUST decode cleanly in Rust");
        assert_eq!(preset.id, "escargophone-gmod");
        assert_eq!(preset.nodes.len(), 4);
        assert_eq!(preset.macros.len(), 2);

        // 2. Line-wrapped Discord paste decode must match identically
        let wrapped = format!(
            "  {}\n  {}  \r\n",
            &example_code[..64],
            &example_code[64..]
        );
        let preset_wrapped = decode_preset_from_voxcode(&wrapped)
            .expect("Line-wrapped VoxCode MUST decode cleanly in Rust");
        assert_eq!(preset_wrapped.id, preset.id);
        assert_eq!(preset_wrapped.nodes.len(), preset.nodes.len());

        // 3. Re-encode roundtrip & compile DSP rack + 48 kHz sine test
        let reencoded = encode_preset_to_voxcode(&preset).expect("Re-encode failed");
        let redecoded = decode_preset_from_voxcode(&reencoded).expect("Re-decode failed");
        assert_eq!(redecoded.nodes.len(), 4);

        let mut nodes = preset.nodes.clone();
        apply_macros_to_nodes(&mut nodes, &preset.macros);
        let mut rack = CompiledRack::build(&nodes, LatencyMode::Live, None)
            .expect("CompiledRack::build failed for website EXAMPLE_VOXCODE");
        let mut sample_idx = 0usize;
        let mut max_peak = 0.0f32;
        for _ in 0..8 {
            let mut buf = [0.0f32; DSP_BLOCK_SIZE];
            for s in buf.iter_mut() {
                let t = sample_idx as f32 / ENGINE_SAMPLE_RATE as f32;
                *s = (TAU * 220.0 * t).sin() * 0.45;
                sample_idx += 1;
            }
            rack.process_in_place(&mut buf);
            for &out in &buf {
                assert!(out.is_finite(), "Non-finite sample from EXAMPLE_VOXCODE rack");
                max_peak = max_peak.max(out.abs());
            }
        }
        assert!(max_peak > 0.02, "Expected audible output from EXAMPLE_VOXCODE rack");
    }

    #[test]
    fn all_builtin_presets_compile_and_process_48khz_sine_without_nan() {
        use crate::audio::dsp::{DSP_BLOCK_SIZE, ENGINE_SAMPLE_RATE};
        use std::f32::consts::TAU;

        for preset in builtin_presets() {
            let mut nodes = preset.nodes.clone();
            apply_macros_to_nodes(&mut nodes, &preset.macros);
            let mut rack = CompiledRack::build(&nodes, LatencyMode::Live, None)
                .unwrap_or_else(|e| panic!("Built-in preset {} failed to compile: {e}", preset.id));

            let mut sample_idx = 0usize;
            for _ in 0..8 {
                let mut buf = [0.0f32; DSP_BLOCK_SIZE];
                for s in buf.iter_mut() {
                    let t = sample_idx as f32 / ENGINE_SAMPLE_RATE as f32;
                    *s = (TAU * 220.0 * t).sin() * 0.45;
                    sample_idx += 1;
                }
                rack.process_in_place(&mut buf);
                assert!(
                    buf.iter().all(|x| x.is_finite()),
                    "Non-finite output for built-in preset {}",
                    preset.id
                );
            }
        }
    }
}
