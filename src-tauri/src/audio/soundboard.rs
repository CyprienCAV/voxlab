use super::dsp::resampler::StreamResampler;
use super::dsp::{DSP_BLOCK_SIZE, ENGINE_SAMPLE_RATE};
use super::engine::{AudioEngineState, DspCommand};
use crate::config::ConfigState;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::f32::consts::{PI, TAU};
use std::fs;
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::DecoderOptions;
use symphonia::core::errors::Error as SymphoniaError;
use symphonia::core::formats::FormatOptions;
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;
use tauri::State;

pub const SOUNDBOARD_SLOTS: usize = 4;
pub const SOUNDBOARD_PEAK_CEILING: f32 = 0.794_328_2; // -2.0 dBFS safe ceiling for GMod/Discord voice
pub const SOUNDBOARD_MAX_FILE_BYTES: usize = 25 * 1024 * 1024; // 25 MiB max imported audio file
pub const SOUNDBOARD_MAX_SAMPLES: usize = ENGINE_SAMPLE_RATE as usize * 60; // 60 s cap @ 48 kHz
const FADE_SAMPLES: usize = 384; // 8 ms anti-click fade @ 48 kHz

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum SoundPlayMode {
    #[default]
    Once,
    Loop,
    Hold,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BuiltinSoundKind {
    SnailRing,
    ReceiverClick,
    ShipBell,
    Foghorn,
    ThunderSwell,
    RadioSquelch,
    CensorBeep1k,
}

impl BuiltinSoundKind {
    pub const ALL: [BuiltinSoundKind; 7] = [
        BuiltinSoundKind::SnailRing,
        BuiltinSoundKind::ReceiverClick,
        BuiltinSoundKind::ShipBell,
        BuiltinSoundKind::Foghorn,
        BuiltinSoundKind::ThunderSwell,
        BuiltinSoundKind::RadioSquelch,
        BuiltinSoundKind::CensorBeep1k,
    ];
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SoundboardPad {
    pub id: String,
    pub name: String,
    #[serde(default = "default_pad_color")]
    pub color: String,
    #[serde(default = "default_pad_icon")]
    pub icon: String,
    #[serde(default = "default_pad_category")]
    pub category: String,
    #[serde(default = "default_pad_page")]
    pub page: String,
    #[serde(default = "default_pad_volume")]
    pub volume: f32,
    #[serde(default)]
    pub play_mode: SoundPlayMode,
    #[serde(default)]
    pub hotkey: Option<String>,
    #[serde(default = "default_true")]
    pub auto_normalize: bool,
    #[serde(default)]
    pub duck_mic: bool,
    #[serde(default)]
    pub favorite: bool,
    #[serde(default)]
    pub built_in: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub builtin_kind: Option<BuiltinSoundKind>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub file_name: Option<String>,
    #[serde(default)]
    pub duration_sec: f32,
}

fn default_pad_color() -> String {
    "#d8b88c".to_string()
}
fn default_pad_icon() -> String {
    "volume".to_string()
}
fn default_pad_category() -> String {
    "rp".to_string()
}
fn default_pad_page() -> String {
    "RP / Pirate".to_string()
}
fn default_pad_volume() -> f32 {
    0.85
}
fn default_true() -> bool {
    true
}

impl SoundboardPad {
    pub fn sanitized(mut self) -> Self {
        self.id = sanitize_id(&self.id);
        if self.id.is_empty() {
            self.id = "pad-custom".to_string();
        }
        if self.name.trim().is_empty() {
            self.name = self.id.clone();
        }
        if self.page.trim().is_empty() {
            self.page = default_pad_page();
        }
        if self.category.trim().is_empty() {
            self.category = default_pad_category();
        }
        self.volume = if self.volume.is_finite() {
            self.volume.clamp(0.0, 1.5)
        } else {
            0.85
        };
        if let Some(ref hk) = self.hotkey {
            if hk.trim().is_empty() {
                self.hotkey = None;
            }
        }
        self
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SoundboardSettings {
    pub enabled: bool,
    pub master_volume: f32,
    pub route_to_virtual: bool,
    pub route_to_monitor: bool,
    pub duck_amount_db: f32,
    pub pages: Vec<String>,
    pub active_page: String,
}

impl Default for SoundboardSettings {
    fn default() -> Self {
        Self {
            enabled: true,
            master_volume: 0.85,
            route_to_virtual: true,
            route_to_monitor: true,
            duck_amount_db: -10.0,
            pages: vec!["RP / Pirate".to_string(), "Radio & Utility".to_string()],
            active_page: "RP / Pirate".to_string(),
        }
    }
}

impl SoundboardSettings {
    pub fn sanitized(mut self) -> Self {
        self.master_volume = if self.master_volume.is_finite() {
            self.master_volume.clamp(0.0, 1.5)
        } else {
            0.85
        };
        self.duck_amount_db = if self.duck_amount_db.is_finite() {
            self.duck_amount_db.clamp(-24.0, 0.0)
        } else {
            -10.0
        };
        self.pages.retain(|p| !p.trim().is_empty());
        if self.pages.is_empty() {
            self.pages = vec!["RP / Pirate".to_string(), "Radio & Utility".to_string()];
        }
        if !self.pages.iter().any(|p| p == &self.active_page) {
            self.active_page = self.pages[0].clone();
        }
        self
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SoundboardStoreFile {
    pub schema_version: u32,
    pub settings: SoundboardSettings,
    pub pads: Vec<SoundboardPad>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SoundboardSnapshot {
    pub settings: SoundboardSettings,
    pub pads: Vec<SoundboardPad>,
    pub active_slot_count: usize,
}

pub fn pad_id_hash(id: &str) -> u64 {
    // Stable FNV-1a 64-bit hash (zero allocation on RT thread)
    let mut h: u64 = 0xcbf29ce484222325;
    for &b in id.as_bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}

pub fn sanitize_id(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for ch in raw.trim().chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
        } else if (ch == '-' || ch == '_' || ch == ' ') && !out.is_empty() && !out.ends_with('-') {
            out.push('-');
        }
    }
    out.trim_matches('-').chars().take(48).collect()
}

// ---------------------------------------------------------------------------
// 7 Original Procedural RP / Pirate Sounds (100% Royalty-Free Rust Synthesis)
// ---------------------------------------------------------------------------

struct LcgRng(u64);

impl LcgRng {
    fn new(seed: u64) -> Self {
        Self(seed | 1)
    }

    #[inline]
    fn next_bipolar(&mut self) -> f32 {
        self.0 = self.0.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        let bits = ((self.0 >> 32) as u32) as f32 / (u32::MAX as f32);
        bits * 2.0 - 1.0
    }
}

pub fn normalize_peak(samples: &mut [f32], target_peak: f32) {
    let mut peak = 0.0f32;
    for &s in samples.iter() {
        if s.is_finite() {
            let a = s.abs();
            if a > peak {
                peak = a;
            }
        }
    }
    if peak > 1e-6 {
        let scale = target_peak / peak;
        for s in samples.iter_mut() {
            *s = if s.is_finite() {
                (*s * scale).clamp(-1.0, 1.0)
            } else {
                0.0
            };
        }
    }
}

fn apply_edge_fades(samples: &mut [f32], fade_in_samples: usize, fade_out_samples: usize) {
    let n = samples.len();
    let fi = fade_in_samples.min(n / 2);
    for (i, s) in samples.iter_mut().take(fi).enumerate() {
        let g = 0.5 - 0.5 * (PI * i as f32 / fi as f32).cos();
        *s *= g;
    }
    let fo = fade_out_samples.min(n / 2);
    for i in 0..fo {
        let g = 0.5 - 0.5 * (PI * i as f32 / fo as f32).cos();
        samples[n - 1 - i] *= g;
    }
}

/// Synthesizes one of the 7 original built-in RP/pirate sounds at 48 kHz mono.
pub fn generate_builtin_sound(kind: BuiltinSoundKind) -> Vec<f32> {
    let sr = ENGINE_SAMPLE_RATE as f32;
    let mut out = match kind {
        BuiltinSoundKind::SnailRing => {
            // 1. Acoustic shell-like modulated double trill ("puru-puru-puru")
            let len = (sr * 1.48) as usize;
            let mut buf = vec![0.0f32; len];
            let mut phase = 0.0f32;
            let mut phase2 = 0.0f32;
            for (i, slot) in buf.iter_mut().enumerate() {
                let t = i as f32 / sr;
                // Two distinct rhythmic bursts: 0.02..0.60s and 0.78..1.38s
                let burst_env = if (0.02..0.60).contains(&t) {
                    let lt = (t - 0.02) / 0.58;
                    (lt * 18.0).min(1.0) * ((1.0 - lt) * 14.0).min(1.0)
                } else if (0.78..1.38).contains(&t) {
                    let lt = (t - 0.78) / 0.60;
                    (lt * 18.0).min(1.0) * ((1.0 - lt) * 12.0).min(1.0)
                } else {
                    0.0
                };
                if burst_env > 0.0 {
                    let trill = (TAU * 23.0 * t).sin();
                    let freq = 790.0 + 165.0 * trill + 28.0 * (TAU * 4.5 * t).sin();
                    let am = 0.68 + 0.32 * (TAU * 23.0 * t).cos();
                    phase += TAU * freq / sr;
                    phase2 += TAU * (freq * 1.502) / sr;
                    let body = 0.75 * phase.sin() + 0.22 * (2.0 * phase).sin() + 0.14 * phase2.sin();
                    *slot = body * am * burst_env;
                }
            }
            apply_edge_fades(&mut buf, 120, 480);
            buf
        }
        BuiltinSoundKind::ReceiverClick => {
            // 2. Crisp mechanical pickup / hangup bakelite handset click
            let len = (sr * 0.22) as usize;
            let mut buf = vec![0.0f32; len];
            let mut rng = LcgRng::new(0x51a7_c11c_u64);
            let mut lp = 0.0f32;
            for (i, slot) in buf.iter_mut().enumerate() {
                let t = i as f32 / sr;
                let noise = rng.next_bipolar();
                lp = lp * 0.68 + noise * 0.32;
                let hp = noise - lp;

                // First transient: handset lifted (0.002..0.04s)
                let e1 = if t >= 0.002 {
                    let dt = t - 0.002;
                    (-dt * 95.0).exp() * (0.55 * (TAU * 1950.0 * dt).sin() + 0.45 * hp)
                        + (-dt * 52.0).exp() * 0.45 * (TAU * 360.0 * dt).sin()
                } else {
                    0.0
                };
                // Second transient: mechanical switch latch (0.088..0.18s)
                let e2 = if t >= 0.088 {
                    let dt = t - 0.088;
                    (-dt * 110.0).exp() * (0.50 * (TAU * 2450.0 * dt).sin() + 0.40 * hp)
                        + (-dt * 48.0).exp() * 0.55 * (TAU * 290.0 * dt).sin()
                } else {
                    0.0
                };
                *slot = e1 + e2 * 0.85;
            }
            apply_edge_fades(&mut buf, 48, 480);
            buf
        }
        BuiltinSoundKind::ShipBell => {
            // 3. Inharmonic bronze ship's bell (classic double-strike)
            let len = (sr * 2.15) as usize;
            let mut buf = vec![0.0f32; len];
            let mut rng = LcgRng::new(0xb311_5419_u64);
            let partials: [(f32, f32, f32); 6] = [
                (587.0, 1.00, 1.65),
                (1182.0, 0.58, 2.40),
                (1624.0, 0.42, 3.10),
                (2018.0, 0.30, 4.20),
                (2460.0, 0.22, 5.50),
                (3195.0, 0.14, 7.20),
            ];
            let strikes = [0.002f32, 0.43f32];
            for (i, slot) in buf.iter_mut().enumerate() {
                let t = i as f32 / sr;
                let mut acc = 0.0f32;
                for &st in &strikes {
                    if t >= st {
                        let dt = t - st;
                        let attack = (dt * 420.0).min(1.0);
                        let clapper = (-dt * 190.0).exp() * rng.next_bipolar() * 0.25;
                        let mut ring = 0.0f32;
                        for &(freq, amp, decay) in &partials {
                            // Subtle shimmer beat on bronze body
                            let shimmer = 1.0 + 0.08 * (TAU * 5.2 * dt).sin();
                            ring += amp * (-dt * decay).exp() * (TAU * freq * dt).sin() * shimmer;
                        }
                        acc += attack * (ring + clapper);
                    }
                }
                *slot = acc;
            }
            apply_edge_fades(&mut buf, 64, 1440);
            buf
        }
        BuiltinSoundKind::Foghorn => {
            // 4. Distant marine brass foghorn with gentle pitch sag and atmospheric warmth
            let len = (sr * 2.35) as usize;
            let mut buf = vec![0.0f32; len];
            let mut rng = LcgRng::new(0xf094_0812_u64);
            let mut phase = 0.0f32;
            let mut lp = 0.0f32;
            let mut air_lp = 0.0f32;
            for (i, slot) in buf.iter_mut().enumerate() {
                let t = i as f32 / sr;
                let env = if t < 0.28 {
                    0.5 - 0.5 * (PI * t / 0.28).cos()
                } else if t < 1.55 {
                    1.0 - 0.08 * ((t - 0.28) / 1.27)
                } else {
                    let rt = ((t - 1.55) / 0.80).clamp(0.0, 1.0);
                    0.92 * (0.5 + 0.5 * (PI * rt).cos())
                };
                // Classic distant horn fundamental (118 Hz) sagging slightly at tail
                let sag = 1.0 - 0.028 * (t / 2.35).powf(2.0) + 0.004 * (TAU * 2.2 * t).sin();
                let freq = 118.0 * sag;
                phase += TAU * freq / sr;
                let brass = 0.90 * phase.sin()
                    + 0.62 * (2.0 * phase).sin()
                    + 0.40 * (3.0 * phase).sin()
                    + 0.22 * (4.0 * phase).sin()
                    + 0.14 * (5.0 * phase).sin();
                let saturated = (brass * 0.9).tanh();
                // Distance low-pass smoothing
                lp = lp * 0.84 + saturated * 0.16;
                air_lp = air_lp * 0.94 + rng.next_bipolar() * 0.06;
                *slot = (lp + air_lp * 0.08) * env;
            }
            apply_edge_fades(&mut buf, 240, 1920);
            buf
        }
        BuiltinSoundKind::ThunderSwell => {
            // 5. Deep rolling thunder + dark ocean swell (zero mud below 45 Hz)
            let len = (sr * 2.65) as usize;
            let mut buf = vec![0.0f32; len];
            let mut rng = LcgRng::new(0x7404_de70_u64);
            let mut lp1 = 0.0f32;
            let mut lp2 = 0.0f32;
            let mut dc_x = 0.0f32;
            let mut dc_y = 0.0f32;
            let mut surf_lp = 0.0f32;
            for (i, slot) in buf.iter_mut().enumerate() {
                let t = i as f32 / sr;
                let n = rng.next_bipolar();
                lp1 = lp1 * 0.965 + n * 0.035;
                lp2 = lp2 * 0.955 + lp1 * 0.045;
                // Gentle 45 Hz HPF DC-blocker so GMod codec doesn't distort
                let rumble = lp2 - dc_x + 0.994 * dc_y;
                dc_x = lp2;
                dc_y = rumble;

                // Initial thunder crack + secondary distant roll
                let crack = (t * 25.0).min(1.0) * (-t * 1.45).exp();
                let roll = if t > 0.35 {
                    let rt = t - 0.35;
                    (rt * 6.0).min(1.0) * (-rt * 1.15).exp()
                } else {
                    0.0
                };
                let thunder_env = (crack + 0.72 * roll).min(1.3);

                // Ocean swell mid-band wash
                let n2 = rng.next_bipolar();
                surf_lp = surf_lp * 0.90 + n2 * 0.10;
                let swell_env = 0.5 * (1.0 - (TAU * t / 2.65).cos());

                let mixed = rumble * 9.5 * thunder_env
                    + (n * 0.14 * (-t * 14.0).exp())
                    + surf_lp * 0.55 * swell_env;
                *slot = (mixed * 0.85).tanh();
            }
            apply_edge_fades(&mut buf, 240, 2400);
            buf
        }
        BuiltinSoundKind::RadioSquelch => {
            // 6. Crisp VHF radio squelch burst + short roger pip
            let len = (sr * 0.24) as usize;
            let mut buf = vec![0.0f32; len];
            let mut rng = LcgRng::new(0x590e_1c40_u64);
            let mut lp = 0.0f32;
            let mut hp_prev = 0.0f32;
            for (i, slot) in buf.iter_mut().enumerate() {
                let t = i as f32 / sr;
                let w = rng.next_bipolar();
                lp = lp * 0.76 + w * 0.24;
                let bp = lp - hp_prev * 0.65;
                hp_prev = lp;

                let burst = if t < 0.145 {
                    let e = (t * 220.0).min(1.0) * (((0.145 - t) / 0.035).clamp(0.0, 1.0));
                    bp * e * 0.95
                } else {
                    0.0
                };
                let pip = if (0.150..0.205).contains(&t) {
                    let lt = (t - 0.150) / 0.055;
                    let e = (lt * 10.0).min(1.0) * ((1.0 - lt) * 10.0).min(1.0);
                    0.55 * (TAU * 1520.0 * t).sin() * e
                } else {
                    0.0
                };
                *slot = burst + pip;
            }
            apply_edge_fades(&mut buf, 48, 240);
            buf
        }
        BuiltinSoundKind::CensorBeep1k => {
            // 7. Broadcast 1 kHz censor beep (clean sine, zero clicks)
            let len = (sr * 0.65) as usize;
            let mut buf = vec![0.0f32; len];
            for (i, slot) in buf.iter_mut().enumerate() {
                let t = i as f32 / sr;
                *slot = (TAU * 1000.0 * t).sin();
            }
            apply_edge_fades(&mut buf, 288, 288);
            buf
        }
    };

    normalize_peak(&mut out, SOUNDBOARD_PEAK_CEILING);
    out
}

pub fn builtin_soundboard_pads() -> Vec<SoundboardPad> {
    let entries: [(
        &str,
        &str,
        &str,
        &str,
        &str,
        &str,
        SoundPlayMode,
        bool,
        bool,
        BuiltinSoundKind,
    ); 7] = [
        (
            "sb-snail-ring",
            "Sonnerie Escargot",
            "#d8b88c",
            "phone",
            "marine",
            "RP / Pirate",
            SoundPlayMode::Once,
            false,
            true,
            BuiltinSoundKind::SnailRing,
        ),
        (
            "sb-receiver-click",
            "Déclic Combiné",
            "#c4b5fd",
            "click",
            "radio",
            "RP / Pirate",
            SoundPlayMode::Once,
            false,
            true,
            BuiltinSoundKind::ReceiverClick,
        ),
        (
            "sb-ship-bell",
            "Cloche de Navire",
            "#f59e0b",
            "bell",
            "marine",
            "RP / Pirate",
            SoundPlayMode::Once,
            false,
            true,
            BuiltinSoundKind::ShipBell,
        ),
        (
            "sb-foghorn",
            "Corne de Brume",
            "#06b6d4",
            "horn",
            "marine",
            "RP / Pirate",
            SoundPlayMode::Once,
            true,
            false,
            BuiltinSoundKind::Foghorn,
        ),
        (
            "sb-thunder-swell",
            "Tonnerre & Houle",
            "#6366f1",
            "storm",
            "marine",
            "RP / Pirate",
            SoundPlayMode::Once,
            false,
            false,
            BuiltinSoundKind::ThunderSwell,
        ),
        (
            "sb-radio-squelch",
            "Squelch Radio",
            "#22c55e",
            "radio",
            "radio",
            "Radio & Utility",
            SoundPlayMode::Once,
            false,
            true,
            BuiltinSoundKind::RadioSquelch,
        ),
        (
            "sb-censor-1k",
            "Bip Censure 1 kHz",
            "#ef4444",
            "beep",
            "utility",
            "Radio & Utility",
            SoundPlayMode::Once,
            true,
            true,
            BuiltinSoundKind::CensorBeep1k,
        ),
    ];

    entries
        .into_iter()
        .map(
            |(id, name, color, icon, category, page, play_mode, duck_mic, favorite, kind)| {
                let dur = generate_builtin_sound(kind).len() as f32 / ENGINE_SAMPLE_RATE as f32;
                SoundboardPad {
                    id: id.to_string(),
                    name: name.to_string(),
                    color: color.to_string(),
                    icon: icon.to_string(),
                    category: category.to_string(),
                    page: page.to_string(),
                    volume: 0.85,
                    play_mode,
                    hotkey: None,
                    auto_normalize: true,
                    duck_mic,
                    favorite,
                    built_in: true,
                    builtin_kind: Some(kind),
                    file_name: None,
                    duration_sec: (dur * 100.0).round() / 100.0,
                }
            },
        )
        .collect()
}

// ---------------------------------------------------------------------------
// Offline Audio Decoder (.wav / .mp3 / .ogg -> 48 kHz Mono Vec<f32>)
// ---------------------------------------------------------------------------

pub fn decode_audio_bytes_to_48k_mono(
    bytes: &[u8],
    ext_hint: Option<&str>,
    auto_normalize: bool,
) -> Result<Vec<f32>, String> {
    if bytes.is_empty() {
        return Err("Le fichier audio est vide.".to_string());
    }
    if bytes.len() > SOUNDBOARD_MAX_FILE_BYTES {
        return Err("Le fichier audio dépasse la limite de 25 Mo.".to_string());
    }

    let cursor = Cursor::new(bytes.to_vec());
    let mss = MediaSourceStream::new(Box::new(cursor), Default::default());
    let mut hint = Hint::new();
    if let Some(ext) = ext_hint {
        hint.with_extension(ext);
    }

    let probed = symphonia::default::get_probe()
        .format(
            &hint,
            mss,
            &FormatOptions::default(),
            &MetadataOptions::default(),
        )
        .map_err(|e| format!("Format audio non supporté (.wav, .mp3, .ogg requis) : {e}"))?;

    let mut format = probed.format;
    let track = format
        .default_track()
        .ok_or_else(|| "Aucune piste audio trouvée dans ce fichier.".to_string())?;
    let track_id = track.id;
    let src_sr = track
        .codec_params
        .sample_rate
        .unwrap_or(ENGINE_SAMPLE_RATE);

    let mut decoder = symphonia::default::get_codecs()
        .make(&track.codec_params, &DecoderOptions::default())
        .map_err(|e| format!("Codec audio non supporté : {e}"))?;

    let mut resampler = StreamResampler::new(src_sr, ENGINE_SAMPLE_RATE);
    let mut mono_48k = Vec::<f32>::with_capacity(ENGINE_SAMPLE_RATE as usize * 4);
    let mut sample_buf: Option<SampleBuffer<f32>> = None;

    loop {
        let packet = match format.next_packet() {
            Ok(p) => p,
            Err(SymphoniaError::IoError(err))
                if err.kind() == std::io::ErrorKind::UnexpectedEof =>
            {
                break;
            }
            Err(SymphoniaError::ResetRequired) => break,
            Err(_) => break,
        };
        if packet.track_id() != track_id {
            continue;
        }
        let decoded = match decoder.decode(&packet) {
            Ok(buf) => buf,
            Err(SymphoniaError::DecodeError(_)) => continue,
            Err(_) => break,
        };

        let spec = *decoded.spec();
        let channels = spec.channels.count().max(1);
        let frames = decoded.frames();
        if frames == 0 {
            continue;
        }

        let sb = sample_buf.get_or_insert_with(|| SampleBuffer::<f32>::new(decoded.capacity() as u64, spec));
        if sb.capacity() < decoded.capacity() * channels {
            *sb = SampleBuffer::<f32>::new(decoded.capacity() as u64, spec);
        }
        sb.copy_interleaved_ref(decoded);
        let interleaved = sb.samples();
        let inv_ch = 1.0f32 / channels as f32;

        for frame in interleaved.chunks_exact(channels) {
            let mut sum = 0.0f32;
            for &s in frame {
                if s.is_finite() {
                    sum += s;
                }
            }
            let mono = (sum * inv_ch).clamp(-1.0, 1.0);
            resampler.push_sample(mono, |out_s| {
                if mono_48k.len() < SOUNDBOARD_MAX_SAMPLES {
                    mono_48k.push(out_s);
                }
            });
            if mono_48k.len() >= SOUNDBOARD_MAX_SAMPLES {
                break;
            }
        }
        if mono_48k.len() >= SOUNDBOARD_MAX_SAMPLES {
            break;
        }
    }

    if mono_48k.is_empty() {
        return Err("Aucun échantillon audio décodable trouvé dans ce fichier.".to_string());
    }

    if auto_normalize {
        normalize_peak(&mut mono_48k, SOUNDBOARD_PEAK_CEILING);
    } else {
        // Still guard against >0 dBFS peaks
        for s in &mut mono_48k {
            *s = s.clamp(-0.98, 0.98);
        }
    }
    apply_edge_fades(&mut mono_48k, 96, 192);
    Ok(mono_48k)
}

// ---------------------------------------------------------------------------
// Lock-Free Real-Time Soundboard Mixer & Private Headphone Cue Synthesizer
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PrivateCueKind {
    /// Two-tone descending private HRP/Panic confirmation beep (headphones ONLY).
    PanicBeep,
    /// Subtle Hold-to-Voice radio engage pip.
    VoiceEngageClick,
    /// Subtle Hold-to-Voice radio release pip.
    VoiceReleaseClick,
}

#[derive(Debug, Clone)]
pub struct SoundTriggerCommand {
    pub pad_hash: u64,
    pub samples: Arc<Vec<f32>>,
    pub gain: f32,
    pub play_mode: SoundPlayMode,
    pub route_virtual: bool,
    pub route_monitor: bool,
    pub duck_mic: bool,
}

struct ActiveSlot {
    pad_hash: u64,
    samples: Arc<Vec<f32>>,
    pos: usize,
    gain: f32,
    play_mode: SoundPlayMode,
    route_virtual: bool,
    route_monitor: bool,
    duck_mic: bool,
    fade_out_remaining: usize,
    stopping: bool,
}

struct PrivateCueSynth {
    kind: Option<PrivateCueKind>,
    pos: usize,
    total: usize,
    route_virtual: bool,
}

impl PrivateCueSynth {
    fn new() -> Self {
        Self {
            kind: None,
            pos: 0,
            total: 0,
            route_virtual: false,
        }
    }

    fn trigger(&mut self, kind: PrivateCueKind, route_virtual: bool) {
        self.kind = Some(kind);
        self.pos = 0;
        self.total = match kind {
            PrivateCueKind::PanicBeep => (ENGINE_SAMPLE_RATE as f32 * 0.125) as usize,
            PrivateCueKind::VoiceEngageClick | PrivateCueKind::VoiceReleaseClick => {
                (ENGINE_SAMPLE_RATE as f32 * 0.022) as usize
            }
        };
        // Safety invariant: PanicBeep is STRICTLY headphones-only, never routed to VB-CABLE.
        self.route_virtual = match kind {
            PrivateCueKind::PanicBeep => false,
            PrivateCueKind::VoiceEngageClick | PrivateCueKind::VoiceReleaseClick => route_virtual,
        };
    }

    #[inline]
    fn is_active(&self) -> bool {
        self.kind.is_some() && self.pos < self.total
    }

    #[inline]
    fn next_sample(&mut self) -> (f32, bool) {
        let Some(kind) = self.kind else {
            return (0.0, false);
        };
        if self.pos >= self.total {
            self.kind = None;
            return (0.0, false);
        }
        let sr = ENGINE_SAMPLE_RATE as f32;
        let t = self.pos as f32 / sr;
        let progress = self.pos as f32 / self.total.max(1) as f32;
        self.pos += 1;

        let sample = match kind {
            PrivateCueKind::PanicBeep => {
                // Soft, unmistakable two-tone descending chime: 880 Hz -> 620 Hz (-14 dBFS)
                let freq = if progress < 0.48 { 880.0 } else { 620.0 };
                let local = if progress < 0.48 {
                    progress / 0.48
                } else {
                    (progress - 0.48) / 0.52
                };
                let env = (local * 12.0).min(1.0) * ((1.0 - local) * 10.0).min(1.0);
                0.20 * env * (TAU * freq * t).sin()
            }
            PrivateCueKind::VoiceEngageClick => {
                let env = (-t * 145.0).exp();
                0.14 * env * (TAU * 1380.0 * t).sin()
            }
            PrivateCueKind::VoiceReleaseClick => {
                let env = (-t * 145.0).exp();
                0.14 * env * (TAU * 940.0 * t).sin()
            }
        };

        if self.pos >= self.total {
            self.kind = None;
        }
        (sample, self.route_virtual)
    }
}

pub struct SoundboardMixStatus {
    pub active_slots: usize,
    pub monitor_has_audio: bool,
    pub retired_count: usize,
}

#[inline]
fn soft_limit(x: f32) -> f32 {
    if !x.is_finite() {
        return 0.0;
    }
    let a = x.abs();
    if a <= 0.88 {
        x
    } else {
        x.signum() * (0.88 + 0.10 * ((a - 0.88) / 0.10).tanh())
    }
}

/// 100% pre-allocated, zero-allocation real-time Soundboard mixer running inside `DspPipeline`.
pub struct SoundboardMixer {
    slots: [Option<ActiveSlot>; SOUNDBOARD_SLOTS],
    cue: PrivateCueSynth,
    duck_gain: f32,
}

impl Default for SoundboardMixer {
    fn default() -> Self {
        Self::new()
    }
}

impl SoundboardMixer {
    pub fn new() -> Self {
        Self {
            slots: [None, None, None, None],
            cue: PrivateCueSynth::new(),
            duck_gain: 1.0,
        }
    }

    pub fn trigger_cue(&mut self, kind: PrivateCueKind, route_virtual: bool) {
        self.cue.trigger(kind, route_virtual);
    }

    /// Starts or toggles a pad on a free slot. Returns any retired `Arc<Vec<f32>>` so caller
    /// can drop it safely off the real-time audio thread.
    pub fn trigger_pad(&mut self, cmd: SoundTriggerCommand) -> Option<Arc<Vec<f32>>> {
        if cmd.samples.is_empty() {
            return Some(cmd.samples);
        }

        // Toggle-off if an identical looping pad is already active
        if cmd.play_mode == SoundPlayMode::Loop {
            for slot in self.slots.iter_mut().flatten() {
                if slot.pad_hash == cmd.pad_hash && !slot.stopping {
                    slot.stopping = true;
                    slot.fade_out_remaining = FADE_SAMPLES;
                    return Some(cmd.samples);
                }
            }
        }

        let new_slot = ActiveSlot {
            pad_hash: cmd.pad_hash,
            samples: cmd.samples,
            pos: 0,
            gain: cmd.gain.clamp(0.0, 1.5),
            play_mode: cmd.play_mode,
            route_virtual: cmd.route_virtual,
            route_monitor: cmd.route_monitor,
            duck_mic: cmd.duck_mic,
            fade_out_remaining: 0,
            stopping: false,
        };

        // 1. Prefer replacing an existing slot of the same pad (retrigger cleanly)
        for slot_opt in &mut self.slots {
            if let Some(existing) = slot_opt {
                if existing.pad_hash == new_slot.pad_hash {
                    let old = slot_opt.replace(new_slot);
                    return old.map(|s| s.samples);
                }
            }
        }

        // 2. Use first empty slot
        for slot_opt in &mut self.slots {
            if slot_opt.is_none() {
                *slot_opt = Some(new_slot);
                return None;
            }
        }

        // 3. Evict slot 0 (oldest/first active slot)
        let old = self.slots[0].replace(new_slot);
        old.map(|s| s.samples)
    }

    pub fn stop_pad(&mut self, pad_hash: u64) {
        for slot in self.slots.iter_mut().flatten() {
            if slot.pad_hash == pad_hash && !slot.stopping {
                slot.stopping = true;
                slot.fade_out_remaining = FADE_SAMPLES;
            }
        }
    }

    pub fn stop_all(&mut self) {
        for slot in self.slots.iter_mut().flatten() {
            if !slot.stopping {
                slot.stopping = true;
                slot.fade_out_remaining = FADE_SAMPLES;
            }
        }
    }

    pub fn active_count(&self) -> usize {
        self.slots.iter().filter(|s| s.is_some()).count()
    }

    /// Mixes voice + up to 4 active Soundboard slots + private headphone cue into
    /// separate virtual (VB-CABLE) and monitor (headphone) 480-sample blocks.
    /// Performs ZERO heap allocations and NEVER drops `Arc<Vec<f32>>` directly.
    #[allow(clippy::too_many_arguments)]
    pub fn mix_block(
        &mut self,
        voice_virtual: &[f32; DSP_BLOCK_SIZE],
        voice_monitor: &[f32; DSP_BLOCK_SIZE],
        virtual_out: &mut [f32; DSP_BLOCK_SIZE],
        monitor_out: &mut [f32; DSP_BLOCK_SIZE],
        master_sb_gain: f32,
        duck_floor: f32,
        retired: &mut [Option<Arc<Vec<f32>>>; SOUNDBOARD_SLOTS],
    ) -> SoundboardMixStatus {
        let mut retired_count = 0usize;
        let sb_gain = master_sb_gain.clamp(0.0, 1.5);
        let target_duck = if self
            .slots
            .iter()
            .flatten()
            .any(|s| s.duck_mic && s.route_virtual && !s.stopping)
        {
            duck_floor.clamp(0.06, 1.0)
        } else {
            1.0
        };

        let mut monitor_has_audio = self.cue.is_active();
        for slot in self.slots.iter().flatten() {
            if slot.route_monitor {
                monitor_has_audio = true;
                break;
            }
        }

        // Smooth ducking coefficients (fast ~15 ms attack, smooth ~180 ms release)
        let attack_coeff = 0.0028f32;
        let release_coeff = 0.00025f32;

        for i in 0..DSP_BLOCK_SIZE {
            let coeff = if target_duck < self.duck_gain {
                attack_coeff
            } else {
                release_coeff
            };
            self.duck_gain += (target_duck - self.duck_gain) * coeff;

            let mut sb_virt = 0.0f32;
            let mut sb_mon = 0.0f32;

            for slot_opt in &mut self.slots {
                let mut finished = false;
                if let Some(slot) = slot_opt {
                    let len = slot.samples.len();
                    if slot.pos < len {
                        let mut sample = slot.samples[slot.pos] * slot.gain * sb_gain;
                        if slot.stopping {
                            if slot.fade_out_remaining > 0 {
                                sample *= slot.fade_out_remaining as f32 / FADE_SAMPLES as f32;
                                slot.fade_out_remaining -= 1;
                            } else {
                                sample = 0.0;
                                finished = true;
                            }
                        }
                        if slot.route_virtual {
                            sb_virt += sample;
                        }
                        if slot.route_monitor {
                            sb_mon += sample;
                        }
                        slot.pos += 1;
                        if slot.pos >= len {
                            if slot.play_mode == SoundPlayMode::Loop && !slot.stopping {
                                slot.pos = 0;
                            } else {
                                finished = true;
                            }
                        }
                    } else {
                        finished = true;
                    }
                }
                if finished {
                    if let Some(done) = slot_opt.take() {
                        if retired_count < SOUNDBOARD_SLOTS {
                            retired[retired_count] = Some(done.samples);
                            retired_count += 1;
                        }
                    }
                }
            }

            let (cue_sample, cue_virtual) = self.cue.next_sample();
            let v_sum = voice_virtual[i] * self.duck_gain
                + sb_virt
                + if cue_virtual { cue_sample } else { 0.0 };
            let m_sum = voice_monitor[i] * self.duck_gain + sb_mon + cue_sample;

            virtual_out[i] = soft_limit(v_sum);
            monitor_out[i] = soft_limit(m_sum);
        }

        SoundboardMixStatus {
            active_slots: self.active_count(),
            monitor_has_audio,
            retired_count,
        }
    }
}

// ---------------------------------------------------------------------------
// Managed Soundboard State & Persistence
// ---------------------------------------------------------------------------

struct SoundboardInner {
    settings: SoundboardSettings,
    pads: Vec<SoundboardPad>,
    buffers: HashMap<String, Arc<Vec<f32>>>,
    storage_dir: PathBuf,
}

pub struct SoundboardState {
    inner: Mutex<SoundboardInner>,
}

impl SoundboardState {
    pub fn load_or_init(storage_dir: PathBuf) -> Self {
        let store_path = storage_dir.join("soundboard.json");
        let audio_dir = storage_dir.join("soundboard");

        let (settings, mut pads) = match fs::read_to_string(&store_path)
            .ok()
            .and_then(|raw| serde_json::from_str::<SoundboardStoreFile>(&raw).ok())
        {
            Some(store) => (
                store.settings.sanitized(),
                store
                    .pads
                    .into_iter()
                    .map(SoundboardPad::sanitized)
                    .collect::<Vec<_>>(),
            ),
            None => (SoundboardSettings::default(), builtin_soundboard_pads()),
        };

        // Ensure all 7 built-in RP pads exist if user hasn't deleted them on first boot
        if pads.is_empty() {
            pads = builtin_soundboard_pads();
        }

        let mut buffers = HashMap::new();
        for pad in &mut pads {
            if let Some(kind) = pad.builtin_kind {
                let pcm = generate_builtin_sound(kind);
                pad.duration_sec = (pcm.len() as f32 / ENGINE_SAMPLE_RATE as f32 * 100.0).round() / 100.0;
                buffers.insert(pad.id.clone(), Arc::new(pcm));
            } else if let Some(ref fname) = pad.file_name {
                let path = audio_dir.join(fname);
                if let Ok(bytes) = fs::read(&path) {
                    let ext = path.extension().and_then(|e| e.to_str());
                    if let Ok(pcm) = decode_audio_bytes_to_48k_mono(&bytes, ext, pad.auto_normalize) {
                        pad.duration_sec =
                            (pcm.len() as f32 / ENGINE_SAMPLE_RATE as f32 * 100.0).round() / 100.0;
                        buffers.insert(pad.id.clone(), Arc::new(pcm));
                    }
                }
            }
        }

        let state = Self {
            inner: Mutex::new(SoundboardInner {
                settings,
                pads,
                buffers,
                storage_dir,
            }),
        };
        let _ = state.persist();
        state
    }

    pub fn reload_from_disk(&self) -> Result<SoundboardSnapshot, String> {
        let storage_dir = {
            let guard = self
                .inner
                .lock()
                .map_err(|_| "Verrou Soundboard corrompu.".to_string())?;
            guard.storage_dir.clone()
        };
        let reloaded = Self::load_or_init(storage_dir);
        let new_inner = reloaded
            .inner
            .into_inner()
            .map_err(|_| "Verrou Soundboard corrompu.".to_string())?;
        {
            let mut guard = self
                .inner
                .lock()
                .map_err(|_| "Verrou Soundboard corrompu.".to_string())?;
            *guard = new_inner;
        }
        self.snapshot(0)
    }

    fn persist(&self) -> Result<(), String> {
        let guard = self
            .inner
            .lock()
            .map_err(|_| "Verrou Soundboard corrompu.".to_string())?;
        Self::persist_inner(&guard)
    }

    fn persist_inner(inner: &SoundboardInner) -> Result<(), String> {
        fs::create_dir_all(&inner.storage_dir)
            .map_err(|e| format!("Impossible de créer le dossier de stockage : {e}"))?;
        let store = SoundboardStoreFile {
            schema_version: 1,
            settings: inner.settings.clone(),
            pads: inner.pads.clone(),
        };
        let json = serde_json::to_string_pretty(&store)
            .map_err(|e| format!("Erreur de sérialisation soundboard.json : {e}"))?;
        fs::write(inner.storage_dir.join("soundboard.json"), json)
            .map_err(|e| format!("Impossible d'écrire soundboard.json : {e}"))
    }

    pub fn snapshot(&self, active_slot_count: usize) -> Result<SoundboardSnapshot, String> {
        let guard = self
            .inner
            .lock()
            .map_err(|_| "Verrou Soundboard corrompu.".to_string())?;
        Ok(SoundboardSnapshot {
            settings: guard.settings.clone(),
            pads: guard.pads.clone(),
            active_slot_count,
        })
    }

    pub fn settings(&self) -> SoundboardSettings {
        self.inner
            .lock()
            .map(|g| g.settings.clone())
            .unwrap_or_default()
    }

    pub fn set_active_page(&self, page: &str) -> Result<SoundboardSnapshot, String> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| "Verrou Soundboard corrompu.".to_string())?;
        if guard.settings.pages.iter().any(|p| p == page) {
            guard.settings.active_page = page.to_string();
            Self::persist_inner(&guard)?;
        }
        Ok(SoundboardSnapshot {
            settings: guard.settings.clone(),
            pads: guard.pads.clone(),
            active_slot_count: 0,
        })
    }

    pub fn prepare_trigger(
        &self,
        pad_id: &str,
        preview_only: bool,
    ) -> Result<(SoundTriggerCommand, SoundPlayMode), String> {
        let guard = self
            .inner
            .lock()
            .map_err(|_| "Verrou Soundboard corrompu.".to_string())?;
        if !guard.settings.enabled && !preview_only {
            return Err("Le Soundboard est désactivé dans les paramètres.".to_string());
        }
        let pad = guard
            .pads
            .iter()
            .find(|p| p.id == pad_id)
            .ok_or_else(|| format!("Pad Soundboard introuvable : {pad_id}"))?;

        let samples = guard
            .buffers
            .get(&pad.id)
            .cloned()
            .ok_or_else(|| format!("Tampon audio introuvable pour « {} ».", pad.name))?;

        let route_virtual = if preview_only {
            false
        } else {
            guard.settings.route_to_virtual
        };
        let route_monitor = if preview_only {
            true
        } else {
            guard.settings.route_to_monitor
        };

        Ok((
            SoundTriggerCommand {
                pad_hash: pad_id_hash(&pad.id),
                samples,
                gain: pad.volume,
                play_mode: pad.play_mode,
                route_virtual,
                route_monitor,
                duck_mic: !preview_only && pad.duck_mic,
            },
            pad.play_mode,
        ))
    }

    pub fn play_pad_on_engine(
        &self,
        engine: &AudioEngineState,
        pad_id: &str,
        preview_only: bool,
    ) -> Result<SoundPlayMode, String> {
        let (cmd, mode) = self.prepare_trigger(pad_id, preview_only)?;
        engine.send_dsp_command(DspCommand::TriggerSound(cmd))?;
        Ok(mode)
    }

    pub fn stop_pad_on_engine(&self, engine: &AudioEngineState, pad_id: &str) {
        let _ = engine.send_dsp_command(DspCommand::StopSound(pad_id_hash(pad_id)));
    }
}

fn safe_audio_filename(raw: &str, id: &str) -> Result<(String, String), String> {
    let base = Path::new(raw)
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or_else(|| "Nom de fichier audio invalide.".to_string())?;
    let ext = Path::new(base)
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .ok_or_else(|| "Extension audio manquante (.wav, .mp3 ou .ogg requis).".to_string())?;

    if !matches!(ext.as_str(), "wav" | "mp3" | "ogg") {
        return Err(format!(
            "Extension .{ext} non supportée (seuls .wav, .mp3 et .ogg sont acceptés)."
        ));
    }
    Ok((format!("{id}.{ext}"), ext))
}

// ---------------------------------------------------------------------------
// Tauri IPC Commands — Soundboard
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn get_soundboard_state(
    sb: State<'_, SoundboardState>,
    engine: State<'_, AudioEngineState>,
) -> Result<SoundboardSnapshot, String> {
    sb.snapshot(engine.active_soundboard_slots())
}

#[tauri::command]
pub fn update_soundboard_settings(
    sb: State<'_, SoundboardState>,
    engine: State<'_, AudioEngineState>,
    settings: SoundboardSettings,
) -> Result<SoundboardSnapshot, String> {
    let clean = settings.sanitized();
    engine.apply_soundboard_settings(&clean);
    {
        let mut guard = sb
            .inner
            .lock()
            .map_err(|_| "Verrou Soundboard corrompu.".to_string())?;
        guard.settings = clean;
        SoundboardState::persist_inner(&guard)?;
    }
    sb.snapshot(engine.active_soundboard_slots())
}

#[tauri::command]
pub fn play_soundboard_pad(
    sb: State<'_, SoundboardState>,
    engine: State<'_, AudioEngineState>,
    pad_id: String,
    preview_only: Option<bool>,
) -> Result<SoundPlayMode, String> {
    let preview = preview_only.unwrap_or(false);
    sb.play_pad_on_engine(&engine, &pad_id, preview)
}

#[tauri::command]
pub fn stop_soundboard_pad(
    sb: State<'_, SoundboardState>,
    engine: State<'_, AudioEngineState>,
    pad_id: String,
) -> Result<(), String> {
    sb.stop_pad_on_engine(&engine, &pad_id);
    Ok(())
}

#[tauri::command]
pub fn stop_all_soundboard(engine: State<'_, AudioEngineState>) -> Result<(), String> {
    engine.stop_all_sounds();
    Ok(())
}

#[tauri::command]
pub fn import_soundboard_audio(
    sb: State<'_, SoundboardState>,
    config_state: State<'_, ConfigState>,
    engine: State<'_, AudioEngineState>,
    file_name: String,
    bytes: Vec<u8>,
    page: Option<String>,
    category: Option<String>,
) -> Result<SoundboardSnapshot, String> {
    let stem = Path::new(&file_name)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Son")
        .trim()
        .to_string();
    let base_id = sanitize_id(&stem);
    let pad_id = format!(
        "sb-{}-{}",
        if base_id.is_empty() { "clip" } else { &base_id },
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis() % 100_000)
            .unwrap_or(1)
    );
    let (stored_file, ext) = safe_audio_filename(&file_name, &pad_id)?;

    // Decode & normalize completely off the real-time audio thread!
    let pcm = decode_audio_bytes_to_48k_mono(&bytes, Some(&ext), true)?;
    let duration_sec = (pcm.len() as f32 / ENGINE_SAMPLE_RATE as f32 * 100.0).round() / 100.0;

    let audio_dir = config_state.soundboard_dir();
    fs::create_dir_all(&audio_dir)
        .map_err(|e| format!("Impossible de créer le dossier soundboard/ : {e}"))?;
    fs::write(audio_dir.join(&stored_file), &bytes)
        .map_err(|e| format!("Impossible d'enregistrer le fichier audio : {e}"))?;

    {
        let mut guard = sb
            .inner
            .lock()
            .map_err(|_| "Verrou Soundboard corrompu.".to_string())?;
        let target_page = page
            .filter(|p| !p.trim().is_empty())
            .unwrap_or_else(|| guard.settings.active_page.clone());
        if !guard.settings.pages.iter().any(|p| p == &target_page) {
            guard.settings.pages.push(target_page.clone());
        }
        let pad = SoundboardPad {
            id: pad_id.clone(),
            name: if stem.is_empty() {
                "Nouveau Son".to_string()
            } else {
                stem
            },
            color: "#d8b88c".to_string(),
            icon: "music".to_string(),
            category: category
                .filter(|c| !c.trim().is_empty())
                .unwrap_or_else(|| "custom".to_string()),
            page: target_page,
            volume: 0.85,
            play_mode: SoundPlayMode::Once,
            hotkey: None,
            auto_normalize: true,
            duck_mic: false,
            favorite: false,
            built_in: false,
            builtin_kind: None,
            file_name: Some(stored_file),
            duration_sec,
        }
        .sanitized();

        guard.buffers.insert(pad.id.clone(), Arc::new(pcm));
        guard.pads.push(pad);
        SoundboardState::persist_inner(&guard)?;
    }

    sb.snapshot(engine.active_soundboard_slots())
}

#[tauri::command]
pub fn update_soundboard_pad(
    app: tauri::AppHandle,
    config_state: State<'_, ConfigState>,
    sb: State<'_, SoundboardState>,
    engine: State<'_, AudioEngineState>,
    pad: SoundboardPad,
) -> Result<SoundboardSnapshot, String> {
    let clean = pad.sanitized();
    {
        let mut guard = sb
            .inner
            .lock()
            .map_err(|_| "Verrou Soundboard corrompu.".to_string())?;
        let audio_dir = guard.storage_dir.join("soundboard");
        let existing_idx = guard
            .pads
            .iter()
            .position(|p| p.id == clean.id)
            .ok_or_else(|| format!("Pad introuvable : {}", clean.id))?;
        let prev = &guard.pads[existing_idx];
        let norm_changed = prev.auto_normalize != clean.auto_normalize;
        let file_name = prev.file_name.clone();
        let builtin_kind = prev.builtin_kind;

        let mut updated = clean;
        updated.built_in = prev.built_in;
        updated.builtin_kind = builtin_kind;
        updated.file_name = file_name.clone();
        updated.duration_sec = prev.duration_sec;

        if norm_changed {
            if let Some(ref fname) = file_name {
                let path = audio_dir.join(fname);
                if let Ok(bytes) = fs::read(&path) {
                    let ext = path.extension().and_then(|e| e.to_str());
                    if let Ok(pcm) =
                        decode_audio_bytes_to_48k_mono(&bytes, ext, updated.auto_normalize)
                    {
                        guard.buffers.insert(updated.id.clone(), Arc::new(pcm));
                    }
                }
            }
        }

        if !guard.settings.pages.iter().any(|p| p == &updated.page) {
            guard.settings.pages.push(updated.page.clone());
        }
        guard.pads[existing_idx] = updated;
        SoundboardState::persist_inner(&guard)?;
    }
    if let Ok(cfg) = config_state.snapshot() {
        let effective = crate::hotkeys::collect_effective_hotkeys(&cfg, Some(&sb));
        let _ = crate::hotkeys::apply_hotkeys(&app, &effective);
    }
    let _ = tauri::Emitter::emit(&app, "voxlab-state-sync", "soundboard-updated");
    sb.snapshot(engine.active_soundboard_slots())
}

#[tauri::command]
pub fn delete_soundboard_pad(
    app: tauri::AppHandle,
    config_state: State<'_, ConfigState>,
    sb: State<'_, SoundboardState>,
    engine: State<'_, AudioEngineState>,
    pad_id: String,
) -> Result<SoundboardSnapshot, String> {
    sb.stop_pad_on_engine(&engine, &pad_id);
    {
        let mut guard = sb
            .inner
            .lock()
            .map_err(|_| "Verrou Soundboard corrompu.".to_string())?;
        let idx = guard
            .pads
            .iter()
            .position(|p| p.id == pad_id)
            .ok_or_else(|| format!("Pad introuvable : {pad_id}"))?;
        let removed = guard.pads.remove(idx);
        guard.buffers.remove(&removed.id);
        if let Some(fname) = removed.file_name {
            let _ = fs::remove_file(guard.storage_dir.join("soundboard").join(fname));
        }
        SoundboardState::persist_inner(&guard)?;
    }
    if let Ok(cfg) = config_state.snapshot() {
        let effective = crate::hotkeys::collect_effective_hotkeys(&cfg, Some(&sb));
        let _ = crate::hotkeys::apply_hotkeys(&app, &effective);
    }
    let _ = tauri::Emitter::emit(&app, "voxlab-state-sync", "soundboard-updated");
    sb.snapshot(engine.active_soundboard_slots())
}

#[tauri::command]
pub fn add_soundboard_page(
    sb: State<'_, SoundboardState>,
    engine: State<'_, AudioEngineState>,
    name: String,
) -> Result<SoundboardSnapshot, String> {
    let trimmed = name.trim().to_string();
    if trimmed.is_empty() {
        return Err("Le nom de la page ne peut pas être vide.".to_string());
    }
    {
        let mut guard = sb
            .inner
            .lock()
            .map_err(|_| "Verrou Soundboard corrompu.".to_string())?;
        if !guard.settings.pages.iter().any(|p| p.eq_ignore_ascii_case(&trimmed)) {
            guard.settings.pages.push(trimmed.clone());
        }
        guard.settings.active_page = trimmed;
        SoundboardState::persist_inner(&guard)?;
    }
    sb.snapshot(engine.active_soundboard_slots())
}

#[tauri::command]
pub fn delete_soundboard_page(
    sb: State<'_, SoundboardState>,
    engine: State<'_, AudioEngineState>,
    name: String,
) -> Result<SoundboardSnapshot, String> {
    {
        let mut guard = sb
            .inner
            .lock()
            .map_err(|_| "Verrou Soundboard corrompu.".to_string())?;
        if guard.settings.pages.len() <= 1 {
            return Err("Impossible de supprimer la dernière page Soundboard.".to_string());
        }
        guard.settings.pages.retain(|p| p != &name);
        let fallback_page = guard.settings.pages[0].clone();
        for pad in &mut guard.pads {
            if pad.page == name {
                pad.page = fallback_page.clone();
            }
        }
        if guard.settings.active_page == name {
            guard.settings.active_page = fallback_page;
        }
        SoundboardState::persist_inner(&guard)?;
    }
    sb.snapshot(engine.active_soundboard_slots())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn all_seven_procedural_rp_sounds_are_finite_audible_and_peak_bounded() {
        for kind in BuiltinSoundKind::ALL {
            let pcm = generate_builtin_sound(kind);
            assert!(
                pcm.len() >= (ENGINE_SAMPLE_RATE as usize / 10),
                "Sound {kind:?} too short: {} samples",
                pcm.len()
            );
            let mut peak = 0.0f32;
            let mut sum_sq = 0.0f32;
            for &s in &pcm {
                assert!(s.is_finite(), "Non-finite sample in {kind:?}");
                peak = peak.max(s.abs());
                sum_sq += s * s;
            }
            let rms = (sum_sq / pcm.len() as f32).sqrt();
            assert!(
                peak <= SOUNDBOARD_PEAK_CEILING + 1e-3,
                "Peak exceeded ceiling for {kind:?}: {peak}"
            );
            assert!(rms > 0.02, "Sound {kind:?} too quiet (rms={rms})");
        }
    }

    #[test]
    fn lock_free_mixer_preview_only_never_leaks_into_vbcable_channel() {
        let mut mixer = SoundboardMixer::new();
        let pcm = Arc::new(generate_builtin_sound(BuiltinSoundKind::CensorBeep1k));

        // 1. Trigger in Headphone Preview Only mode (route_virtual = false, route_monitor = true)
        //    Even with duck_mic = true, a preview-only pad MUST NOT bleed into OR duck VB-CABLE.
        let evicted = mixer.trigger_pad(SoundTriggerCommand {
            pad_hash: pad_id_hash("sb-censor-1k"),
            samples: Arc::clone(&pcm),
            gain: 1.0,
            play_mode: SoundPlayMode::Once,
            route_virtual: false,
            route_monitor: true,
            duck_mic: true,
        });
        assert!(evicted.is_none());

        // Also trigger private headphone Panic Beep (must NEVER leak to virtual_out)
        mixer.trigger_cue(PrivateCueKind::PanicBeep, false);

        let silent_voice = [0.0f32; DSP_BLOCK_SIZE];
        let mut virtual_out = [0.0f32; DSP_BLOCK_SIZE];
        let mut monitor_out = [0.0f32; DSP_BLOCK_SIZE];
        let mut retired: [Option<Arc<Vec<f32>>>; SOUNDBOARD_SLOTS] = [None, None, None, None];

        let status = mixer.mix_block(
            &silent_voice,
            &silent_voice,
            &mut virtual_out,
            &mut monitor_out,
            1.0,
            0.32,
            &mut retired,
        );
        assert!(status.monitor_has_audio);
        assert_eq!(status.active_slots, 1);

        // STRICT INVARIANT: virtual_out (VB-CABLE) must be identically 0.0!
        let virt_peak = virtual_out.iter().fold(0.0f32, |m, &x| m.max(x.abs()));
        let mon_peak = monitor_out.iter().fold(0.0f32, |m, &x| m.max(x.abs()));
        assert_eq!(
            virt_peak, 0.0,
            "Preview-only sound or private panic beep leaked into VB-CABLE! peak={virt_peak}"
        );
        assert!(
            mon_peak > 0.2,
            "Expected audible monitor output during headphone preview, got peak={mon_peak}"
        );

        // Even while speaking, preview-only pad must NOT duck the VB-CABLE voice bus
        let speaking_voice = [0.30f32; DSP_BLOCK_SIZE];
        let _ = mixer.mix_block(
            &speaking_voice,
            &silent_voice,
            &mut virtual_out,
            &mut monitor_out,
            1.0,
            0.20,
            &mut retired,
        );
        for &x in &virtual_out {
            assert!(
                (x - 0.30).abs() < 1e-5,
                "Headphone preview-only pad unexpectedly altered/ducked VB-CABLE voice: {x}"
            );
        }

        // 2. Now trigger a normal sound routed to VB-CABLE with ducking enabled
        mixer.stop_all();
        let _ = mixer.trigger_pad(SoundTriggerCommand {
            pad_hash: pad_id_hash("sb-ship-bell"),
            samples: Arc::new(generate_builtin_sound(BuiltinSoundKind::ShipBell)),
            gain: 0.9,
            play_mode: SoundPlayMode::Once,
            route_virtual: true,
            route_monitor: true,
            duck_mic: true,
        });
        let voice_block = [0.25f32; DSP_BLOCK_SIZE];
        let mut virt_peak_active = 0.0f32;
        for _ in 0..3 {
            let _ = mixer.mix_block(
                &voice_block,
                &voice_block,
                &mut virtual_out,
                &mut monitor_out,
                0.9,
                0.32,
                &mut retired,
            );
            for &x in &virtual_out {
                virt_peak_active = virt_peak_active.max(x.abs());
            }
        }
        assert!(
            virt_peak_active > 0.30 && virt_peak_active <= 0.985,
            "Expected active virtual peak in (0.30, 0.985], got {virt_peak_active}"
        );
    }

    #[test]
    fn symphonia_decodes_wav_bytes_to_48k_mono() {
        // Synthesize an in-memory 44.1 kHz stereo WAV via hound and decode via symphonia
        let mut cursor = Cursor::new(Vec::<u8>::new());
        {
            let spec = hound::WavSpec {
                channels: 2,
                sample_rate: 44_100,
                bits_per_sample: 16,
                sample_format: hound::SampleFormat::Int,
            };
            let mut writer = hound::WavWriter::new(&mut cursor, spec).expect("wav writer");
            for i in 0..4410 {
                let s = (0.5 * (TAU * 440.0 * i as f32 / 44_100.0).sin() * 32767.0) as i16;
                writer.write_sample(s).unwrap();
                writer.write_sample(s).unwrap();
            }
            writer.finalize().unwrap();
        }
        let decoded = decode_audio_bytes_to_48k_mono(&cursor.into_inner(), Some("wav"), true)
            .expect("decode wav");
        // 0.1s at 48 kHz ≈ 4800 samples
        assert!(decoded.len() > 4500 && decoded.len() < 5100);
        assert!(decoded.iter().all(|s| s.is_finite()));
        let peak = decoded.iter().fold(0.0f32, |m, &x| m.max(x.abs()));
        assert!((peak - SOUNDBOARD_PEAK_CEILING).abs() < 0.02);
    }
}
