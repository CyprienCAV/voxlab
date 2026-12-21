use super::convolver::{ConvolverNode, IrPreset};
use super::effects::{
    hann_fade, BitcrusherNode, EchoNode, EqBandpassNode, FastRng, ModulationMode, ModulationNode,
    PitchQuantizerNode, QuantizerScale, ReverbNode, RingModNode, RingModWaveform, SaturationNode,
    VocoderNode,
};
use super::harmonizer::HarmonizerNode;
use super::pitch_formant::{LatencyMode, PitchFormantNode};
use super::{DSP_BLOCK_SIZE, ENGINE_SAMPLE_RATE};
use serde::{Deserialize, Serialize};
use std::path::Path;

pub const MAX_DSP_NODES: usize = 12;
pub const MAX_MACROS: usize = 3;
/// 80 ms preset transition duration (8 blocks of 480 samples at 48 kHz).
pub const TRANSITION_BLOCKS: usize = 8;

fn default_true() -> bool {
    true
}
fn default_one() -> f32 {
    1.0
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum TransitionMode {
    #[default]
    Crossfade,
    GlitchBurst,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum DspNodeConfig {
    #[serde(rename_all = "camelCase")]
    PitchFormant {
        #[serde(default)]
        pitch_semitones: f32,
        #[serde(default)]
        formant_semitones: f32,
        #[serde(default = "default_true")]
        preserve_formants: bool,
        #[serde(default = "default_one")]
        mix: f32,
    },
    #[serde(rename_all = "camelCase")]
    Harmonizer {
        #[serde(default = "default_harm_v1")]
        voice1_semitones: f32,
        #[serde(default = "default_harm_v1_mix")]
        voice1_mix: f32,
        #[serde(default = "default_harm_v2")]
        voice2_semitones: f32,
        #[serde(default)]
        voice2_mix: f32,
        #[serde(default = "default_one")]
        dry_mix: f32,
    },
    #[serde(rename_all = "camelCase")]
    EqBandpass {
        #[serde(default = "default_eq_lc")]
        low_cut_hz: f32,
        #[serde(default = "default_eq_hc")]
        high_cut_hz: f32,
        #[serde(default = "default_eq_mf")]
        mid_freq_hz: f32,
        #[serde(default)]
        mid_gain_db: f32,
        #[serde(default = "default_one")]
        resonance: f32,
    },
    #[serde(rename_all = "camelCase")]
    Saturation {
        #[serde(default = "default_sat_drive")]
        drive: f32,
        #[serde(default = "default_sat_tone")]
        tone: f32,
        #[serde(default)]
        output_gain_db: f32,
    },
    #[serde(rename_all = "camelCase")]
    Bitcrusher {
        #[serde(default = "default_crush_ds")]
        downsample: u32,
        #[serde(default = "default_crush_bits")]
        bits: f32,
        #[serde(default = "default_half")]
        mix: f32,
    },
    #[serde(rename_all = "camelCase")]
    RingMod {
        #[serde(default = "default_ring_freq")]
        freq_hz: f32,
        #[serde(default)]
        waveform: RingModWaveform,
        #[serde(default = "default_half")]
        mix: f32,
    },
    #[serde(rename_all = "camelCase")]
    Vocoder {
        #[serde(default = "default_voc_freq")]
        carrier_hz: f32,
        #[serde(default = "default_voc_mix")]
        mix: f32,
    },
    #[serde(rename_all = "camelCase")]
    Convolver {
        #[serde(default)]
        ir_preset: IrPreset,
        #[serde(default)]
        ir_file: Option<String>,
        #[serde(default = "default_half")]
        wet: f32,
    },
    #[serde(rename_all = "camelCase")]
    Reverb {
        #[serde(default = "default_half")]
        room_size: f32,
        #[serde(default = "default_half")]
        damping: f32,
        #[serde(default = "default_rev_wet")]
        wet: f32,
    },
    #[serde(rename_all = "camelCase")]
    Echo {
        #[serde(default = "default_echo_ms")]
        delay_ms: f32,
        #[serde(default = "default_echo_fb")]
        feedback: f32,
        #[serde(default = "default_echo_tone")]
        tone_hz: f32,
        #[serde(default = "default_rev_wet")]
        mix: f32,
    },
    #[serde(rename_all = "camelCase")]
    Modulation {
        #[serde(default)]
        mode: ModulationMode,
        #[serde(default = "default_mod_rate")]
        rate_hz: f32,
        #[serde(default = "default_half")]
        depth: f32,
        #[serde(default = "default_half")]
        mix: f32,
    },
    #[serde(rename_all = "camelCase")]
    PitchQuantizer {
        #[serde(default)]
        scale: QuantizerScale,
        #[serde(default)]
        root_note: u8,
        #[serde(default = "default_quant_strength")]
        strength: f32,
    },
    #[serde(rename_all = "camelCase")]
    VocalTrigger {
        #[serde(default)]
        mode: super::vocal_trigger::VocalTriggerMode,
        #[serde(default = "default_trig_thresh")]
        threshold_db: f32,
        #[serde(default = "default_trig_rel")]
        release_ms: f32,
        #[serde(default = "default_trig_gain")]
        sfx_gain_db: f32,
        #[serde(default)]
        start_sfx_file: Option<String>,
        #[serde(default)]
        end_sfx_file: Option<String>,
    },
}

fn default_harm_v1() -> f32 { -12.0 }
fn default_harm_v1_mix() -> f32 { 0.45 }
fn default_harm_v2() -> f32 { -5.0 }
fn default_eq_lc() -> f32 { 350.0 }
fn default_eq_hc() -> f32 { 3_200.0 }
fn default_eq_mf() -> f32 { 1_400.0 }
fn default_sat_drive() -> f32 { 0.35 }
fn default_sat_tone() -> f32 { 0.6 }
fn default_crush_ds() -> u32 { 3 }
fn default_crush_bits() -> f32 { 10.0 }
fn default_half() -> f32 { 0.5 }
fn default_ring_freq() -> f32 { 55.0 }
fn default_voc_freq() -> f32 { 115.0 }
fn default_voc_mix() -> f32 { 0.85 }
fn default_rev_wet() -> f32 { 0.28 }
fn default_echo_ms() -> f32 { 220.0 }
fn default_echo_fb() -> f32 { 0.35 }
fn default_echo_tone() -> f32 { 4_500.0 }
fn default_mod_rate() -> f32 { 1.8 }
fn default_quant_strength() -> f32 { 0.7 }
fn default_trig_thresh() -> f32 { -38.0 }
fn default_trig_rel() -> f32 { 180.0 }
fn default_trig_gain() -> f32 { -14.0 }

impl DspNodeConfig {
    pub fn sanitized(self) -> Self {
        match self {
            Self::PitchFormant {
                pitch_semitones,
                formant_semitones,
                preserve_formants,
                mix,
            } => Self::PitchFormant {
                pitch_semitones: safe_clamp(pitch_semitones, -24.0, 24.0, 0.0),
                formant_semitones: safe_clamp(formant_semitones, -12.0, 12.0, 0.0),
                preserve_formants,
                mix: safe_clamp(mix, 0.0, 1.0, 1.0),
            },
            Self::Harmonizer {
                voice1_semitones,
                voice1_mix,
                voice2_semitones,
                voice2_mix,
                dry_mix,
            } => Self::Harmonizer {
                voice1_semitones: safe_clamp(voice1_semitones, -24.0, 24.0, -12.0),
                voice1_mix: safe_clamp(voice1_mix, 0.0, 1.0, 0.45),
                voice2_semitones: safe_clamp(voice2_semitones, -24.0, 24.0, -5.0),
                voice2_mix: safe_clamp(voice2_mix, 0.0, 1.0, 0.0),
                dry_mix: safe_clamp(dry_mix, 0.0, 1.0, 1.0),
            },
            Self::EqBandpass {
                low_cut_hz,
                high_cut_hz,
                mid_freq_hz,
                mid_gain_db,
                resonance,
            } => Self::EqBandpass {
                low_cut_hz: safe_clamp(low_cut_hz, 20.0, 4_000.0, 350.0),
                high_cut_hz: safe_clamp(high_cut_hz, 800.0, 20_000.0, 3_200.0),
                mid_freq_hz: safe_clamp(mid_freq_hz, 150.0, 8_000.0, 1_400.0),
                mid_gain_db: safe_clamp(mid_gain_db, -18.0, 18.0, 0.0),
                resonance: safe_clamp(resonance, 0.4, 6.0, 1.0),
            },
            Self::Saturation {
                drive,
                tone,
                output_gain_db,
            } => Self::Saturation {
                drive: safe_clamp(drive, 0.0, 1.0, 0.35),
                tone: safe_clamp(tone, 0.0, 1.0, 0.6),
                output_gain_db: safe_clamp(output_gain_db, -18.0, 12.0, 0.0),
            },
            Self::Bitcrusher {
                downsample,
                bits,
                mix,
            } => Self::Bitcrusher {
                downsample: downsample.clamp(1, 32),
                bits: safe_clamp(bits, 2.0, 16.0, 10.0),
                mix: safe_clamp(mix, 0.0, 1.0, 0.5),
            },
            Self::RingMod {
                freq_hz,
                waveform,
                mix,
            } => Self::RingMod {
                freq_hz: safe_clamp(freq_hz, 15.0, 500.0, 55.0),
                waveform,
                mix: safe_clamp(mix, 0.0, 1.0, 0.5),
            },
            Self::Vocoder { carrier_hz, mix } => Self::Vocoder {
                carrier_hz: safe_clamp(carrier_hz, 50.0, 400.0, 115.0),
                mix: safe_clamp(mix, 0.0, 1.0, 0.85),
            },
            Self::Convolver {
                ir_preset,
                ir_file,
                wet,
            } => Self::Convolver {
                ir_preset,
                ir_file: ir_file.filter(|s| !s.trim().is_empty()),
                wet: safe_clamp(wet, 0.0, 1.0, 0.5),
            },
            Self::Reverb {
                room_size,
                damping,
                wet,
            } => Self::Reverb {
                room_size: safe_clamp(room_size, 0.0, 1.0, 0.5),
                damping: safe_clamp(damping, 0.0, 1.0, 0.5),
                wet: safe_clamp(wet, 0.0, 1.0, 0.28),
            },
            Self::Echo {
                delay_ms,
                feedback,
                tone_hz,
                mix,
            } => Self::Echo {
                delay_ms: safe_clamp(delay_ms, 10.0, 1_000.0, 220.0),
                feedback: safe_clamp(feedback, 0.0, 0.9, 0.35),
                tone_hz: safe_clamp(tone_hz, 600.0, 16_000.0, 4_500.0),
                mix: safe_clamp(mix, 0.0, 1.0, 0.28),
            },
            Self::Modulation {
                mode,
                rate_hz,
                depth,
                mix,
            } => Self::Modulation {
                mode,
                rate_hz: safe_clamp(rate_hz, 0.1, 20.0, 1.8),
                depth: safe_clamp(depth, 0.0, 1.0, 0.5),
                mix: safe_clamp(mix, 0.0, 1.0, 0.5),
            },
            Self::PitchQuantizer {
                scale,
                root_note,
                strength,
            } => Self::PitchQuantizer {
                scale,
                root_note: root_note % 12,
                strength: safe_clamp(strength, 0.0, 1.0, 0.7),
            },
            Self::VocalTrigger {
                mode,
                threshold_db,
                release_ms,
                sfx_gain_db,
                start_sfx_file,
                end_sfx_file,
            } => Self::VocalTrigger {
                mode,
                threshold_db: safe_clamp(threshold_db, -60.0, -10.0, -38.0),
                release_ms: safe_clamp(release_ms, 40.0, 1_000.0, 180.0),
                sfx_gain_db: safe_clamp(sfx_gain_db, -36.0, 6.0, -14.0),
                start_sfx_file: start_sfx_file.filter(|s| !s.trim().is_empty()),
                end_sfx_file: end_sfx_file.filter(|s| !s.trim().is_empty()),
            },
        }
    }

    pub fn set_numeric_param(&mut self, param: &str, value: f32) {
        if !value.is_finite() {
            return;
        }
        match self {
            Self::PitchFormant {
                pitch_semitones,
                formant_semitones,
                mix,
                ..
            } => match param {
                "pitchSemitones" => *pitch_semitones = value.clamp(-24.0, 24.0),
                "formantSemitones" => *formant_semitones = value.clamp(-12.0, 12.0),
                "mix" => *mix = value.clamp(0.0, 1.0),
                _ => {}
            },
            Self::Harmonizer {
                voice1_semitones,
                voice1_mix,
                voice2_semitones,
                voice2_mix,
                dry_mix,
            } => match param {
                "voice1Semitones" => *voice1_semitones = value.clamp(-24.0, 24.0),
                "voice1Mix" => *voice1_mix = value.clamp(0.0, 1.0),
                "voice2Semitones" => *voice2_semitones = value.clamp(-24.0, 24.0),
                "voice2Mix" => *voice2_mix = value.clamp(0.0, 1.0),
                "dryMix" => *dry_mix = value.clamp(0.0, 1.0),
                _ => {}
            },
            Self::EqBandpass {
                low_cut_hz,
                high_cut_hz,
                mid_freq_hz,
                mid_gain_db,
                resonance,
            } => match param {
                "lowCutHz" => *low_cut_hz = value.clamp(20.0, 4_000.0),
                "highCutHz" => *high_cut_hz = value.clamp(800.0, 20_000.0),
                "midFreqHz" => *mid_freq_hz = value.clamp(150.0, 8_000.0),
                "midGainDb" => *mid_gain_db = value.clamp(-18.0, 18.0),
                "resonance" => *resonance = value.clamp(0.4, 6.0),
                _ => {}
            },
            Self::Saturation {
                drive,
                tone,
                output_gain_db,
            } => match param {
                "drive" => *drive = value.clamp(0.0, 1.0),
                "tone" => *tone = value.clamp(0.0, 1.0),
                "outputGainDb" => *output_gain_db = value.clamp(-18.0, 12.0),
                _ => {}
            },
            Self::Bitcrusher {
                downsample,
                bits,
                mix,
            } => match param {
                "downsample" => *downsample = value.round().clamp(1.0, 32.0) as u32,
                "bits" => *bits = value.clamp(2.0, 16.0),
                "mix" => *mix = value.clamp(0.0, 1.0),
                _ => {}
            },
            Self::RingMod { freq_hz, mix, .. } => match param {
                "freqHz" => *freq_hz = value.clamp(15.0, 500.0),
                "mix" => *mix = value.clamp(0.0, 1.0),
                _ => {}
            },
            Self::Vocoder { carrier_hz, mix } => match param {
                "carrierHz" => *carrier_hz = value.clamp(50.0, 400.0),
                "mix" => *mix = value.clamp(0.0, 1.0),
                _ => {}
            },
            Self::Convolver { wet, .. } => {
                if param == "wet" {
                    *wet = value.clamp(0.0, 1.0);
                }
            }
            Self::Reverb {
                room_size,
                damping,
                wet,
            } => match param {
                "roomSize" => *room_size = value.clamp(0.0, 1.0),
                "damping" => *damping = value.clamp(0.0, 1.0),
                "wet" => *wet = value.clamp(0.0, 1.0),
                _ => {}
            },
            Self::Echo {
                delay_ms,
                feedback,
                tone_hz,
                mix,
            } => match param {
                "delayMs" => *delay_ms = value.clamp(10.0, 1_000.0),
                "feedback" => *feedback = value.clamp(0.0, 0.9),
                "toneHz" => *tone_hz = value.clamp(600.0, 16_000.0),
                "mix" => *mix = value.clamp(0.0, 1.0),
                _ => {}
            },
            Self::Modulation {
                rate_hz,
                depth,
                mix,
                ..
            } => match param {
                "rateHz" => *rate_hz = value.clamp(0.1, 20.0),
                "depth" => *depth = value.clamp(0.0, 1.0),
                "mix" => *mix = value.clamp(0.0, 1.0),
                _ => {}
            },
            Self::PitchQuantizer {
                root_note,
                strength,
                ..
            } => match param {
                "rootNote" => *root_note = (value.round().clamp(0.0, 11.0)) as u8,
                "strength" => *strength = value.clamp(0.0, 1.0),
                _ => {}
            },
            Self::VocalTrigger {
                threshold_db,
                release_ms,
                sfx_gain_db,
                ..
            } => match param {
                "thresholdDb" => *threshold_db = value.clamp(-60.0, -10.0),
                "releaseMs" => *release_ms = value.clamp(40.0, 1_000.0),
                "sfxGainDb" => *sfx_gain_db = value.clamp(-36.0, 6.0),
                _ => {}
            },
        }
    }
}

fn safe_clamp(val: f32, min: f32, max: f32, fallback: f32) -> f32 {
    if val.is_finite() {
        val.clamp(min, max)
    } else {
        fallback
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DspNode {
    pub id: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(flatten)]
    pub config: DspNodeConfig,
}

impl DspNode {
    pub fn sanitized(mut self) -> Self {
        if self.id.trim().is_empty() {
            self.id = "node".to_string();
        }
        self.config = self.config.sanitized();
        self
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MacroTarget {
    pub node_id: String,
    pub param: String,
    pub min: f32,
    pub max: f32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MacroDefinition {
    pub id: String,
    pub label: String,
    #[serde(default = "default_half")]
    pub value: f32,
    #[serde(default)]
    pub targets: Vec<MacroTarget>,
}

impl MacroDefinition {
    pub fn sanitized(mut self) -> Self {
        self.value = safe_clamp(self.value, 0.0, 1.0, 0.5);
        self
    }
}

/// Applies all active preset macro values (`0.0..=1.0`) to their targeted `(node_id, param)` slots.
pub fn apply_macros_to_nodes(nodes: &mut [DspNode], macros: &[MacroDefinition]) {
    for mac in macros.iter().take(MAX_MACROS) {
        let v = safe_clamp(mac.value, 0.0, 1.0, 0.5);
        for target in &mac.targets {
            if !target.min.is_finite() || !target.max.is_finite() {
                continue;
            }
            let mapped = target.min + (target.max - target.min) * v;
            if let Some(node) = nodes.iter_mut().find(|n| n.id == target.node_id) {
                node.config.set_numeric_param(&target.param, mapped);
            }
        }
    }
}

// ---------------------------------------------------------------------------
// Compiled Pre-Allocated Modular DSP Rack (0 Heap Allocation in process_block)
// ---------------------------------------------------------------------------

enum CompiledEffect {
    PitchFormant(PitchFormantNode),
    Harmonizer(HarmonizerNode),
    EqBandpass(EqBandpassNode),
    Saturation(SaturationNode),
    Bitcrusher(BitcrusherNode),
    RingMod(RingModNode),
    Vocoder(VocoderNode),
    Convolver {
        node: ConvolverNode,
        ir_preset: IrPreset,
        ir_file: Option<String>,
    },
    Reverb(ReverbNode),
    Echo(EchoNode),
    Modulation(ModulationNode),
    PitchQuantizer(PitchQuantizerNode),
    VocalTrigger {
        node: super::vocal_trigger::VocalTriggerNode,
        mode: super::vocal_trigger::VocalTriggerMode,
        start_sfx_file: Option<String>,
        end_sfx_file: Option<String>,
    },
}

struct CompiledSlot {
    id: String,
    enabled: bool,
    effect: CompiledEffect,
}

pub struct CompiledRack {
    slots: Vec<CompiledSlot>,
    latency_mode: LatencyMode,
}

impl CompiledRack {
    pub fn empty(latency_mode: LatencyMode) -> Self {
        Self {
            slots: Vec::new(),
            latency_mode,
        }
    }

    /// Compiles up to `MAX_DSP_NODES` (12) nodes off the audio thread with full pre-allocation.
    pub fn build(
        nodes: &[DspNode],
        latency_mode: LatencyMode,
        assets_dir: Option<&Path>,
    ) -> Result<Self, String> {
        if nodes.len() > MAX_DSP_NODES {
            return Err(format!(
                "La chaîne DSP dépasse la limite stricte de {MAX_DSP_NODES} nœuds."
            ));
        }

        let mut slots = Vec::with_capacity(nodes.len());
        for raw_node in nodes {
            let node = raw_node.clone().sanitized();
            let effect = match node.config {
                DspNodeConfig::PitchFormant {
                    pitch_semitones,
                    formant_semitones,
                    preserve_formants,
                    mix,
                } => {
                    let mut pf =
                        PitchFormantNode::new_with_mode(ENGINE_SAMPLE_RATE as f32, latency_mode)?;
                    pf.set_params_immediate(pitch_semitones, formant_semitones, preserve_formants);
                    pf.set_mix(mix);
                    CompiledEffect::PitchFormant(pf)
                }
                DspNodeConfig::Harmonizer {
                    voice1_semitones,
                    voice1_mix,
                    voice2_semitones,
                    voice2_mix,
                    dry_mix,
                } => CompiledEffect::Harmonizer(HarmonizerNode::new(
                    latency_mode,
                    voice1_semitones,
                    voice1_mix,
                    voice2_semitones,
                    voice2_mix,
                    dry_mix,
                )?),
                DspNodeConfig::EqBandpass {
                    low_cut_hz,
                    high_cut_hz,
                    mid_freq_hz,
                    mid_gain_db,
                    resonance,
                } => CompiledEffect::EqBandpass(EqBandpassNode::new(
                    low_cut_hz,
                    high_cut_hz,
                    mid_freq_hz,
                    mid_gain_db,
                    resonance,
                )),
                DspNodeConfig::Saturation {
                    drive,
                    tone,
                    output_gain_db,
                } => CompiledEffect::Saturation(SaturationNode::new(drive, tone, output_gain_db)),
                DspNodeConfig::Bitcrusher {
                    downsample,
                    bits,
                    mix,
                } => CompiledEffect::Bitcrusher(BitcrusherNode::new(downsample, bits, mix)),
                DspNodeConfig::RingMod {
                    freq_hz,
                    waveform,
                    mix,
                } => CompiledEffect::RingMod(RingModNode::new(freq_hz, waveform, mix)),
                DspNodeConfig::Vocoder { carrier_hz, mix } => {
                    CompiledEffect::Vocoder(VocoderNode::new(carrier_hz, mix))
                }
                DspNodeConfig::Convolver {
                    ir_preset,
                    ir_file,
                    wet,
                } => {
                    let full_path = ir_file
                        .as_deref()
                        .and_then(|f| assets_dir.map(|dir| dir.join(f)));
                    let conv = ConvolverNode::from_preset(ir_preset, full_path.as_deref(), wet);
                    CompiledEffect::Convolver {
                        node: conv,
                        ir_preset,
                        ir_file,
                    }
                }
                DspNodeConfig::Reverb {
                    room_size,
                    damping,
                    wet,
                } => CompiledEffect::Reverb(ReverbNode::new(room_size, damping, wet)),
                DspNodeConfig::Echo {
                    delay_ms,
                    feedback,
                    tone_hz,
                    mix,
                } => CompiledEffect::Echo(EchoNode::new(delay_ms, feedback, tone_hz, mix)),
                DspNodeConfig::Modulation {
                    mode,
                    rate_hz,
                    depth,
                    mix,
                } => CompiledEffect::Modulation(ModulationNode::new(mode, rate_hz, depth, mix)),
                DspNodeConfig::PitchQuantizer {
                    scale,
                    root_note,
                    strength,
                } => CompiledEffect::PitchQuantizer(PitchQuantizerNode::new(
                    scale, root_note, strength,
                )),
                DspNodeConfig::VocalTrigger {
                    mode,
                    threshold_db,
                    release_ms,
                    sfx_gain_db,
                    start_sfx_file,
                    end_sfx_file,
                } => {
                    let start_p = start_sfx_file
                        .as_deref()
                        .and_then(|f| assets_dir.map(|dir| dir.join(f)));
                    let end_p = end_sfx_file
                        .as_deref()
                        .and_then(|f| assets_dir.map(|dir| dir.join(f)));
                    let trig = super::vocal_trigger::VocalTriggerNode::new(
                        mode,
                        threshold_db,
                        release_ms,
                        sfx_gain_db,
                        start_p.as_deref(),
                        end_p.as_deref(),
                    );
                    CompiledEffect::VocalTrigger {
                        node: trig,
                        mode,
                        start_sfx_file,
                        end_sfx_file,
                    }
                }
            };

            slots.push(CompiledSlot {
                id: node.id,
                enabled: node.enabled,
                effect,
            });
        }

        Ok(Self {
            slots,
            latency_mode,
        })
    }

    /// Attempts a lock-free in-place parameter update when topology and binary assets are unchanged.
    /// Returns `false` if a full off-thread rebuild is required.
    pub fn try_update_in_place(&mut self, nodes: &[DspNode]) -> bool {
        if nodes.len() != self.slots.len() {
            return false;
        }
        for (slot, raw) in self.slots.iter_mut().zip(nodes.iter()) {
            if slot.id != raw.id {
                return false;
            }
            let cfg = raw.config.clone().sanitized();
            slot.enabled = raw.enabled;
            match (&mut slot.effect, cfg) {
                (
                    CompiledEffect::PitchFormant(pf),
                    DspNodeConfig::PitchFormant {
                        pitch_semitones,
                        formant_semitones,
                        preserve_formants,
                        mix,
                    },
                ) => {
                    pf.set_params(pitch_semitones, formant_semitones, preserve_formants);
                    pf.set_mix(mix);
                }
                (
                    CompiledEffect::Harmonizer(h),
                    DspNodeConfig::Harmonizer {
                        voice1_semitones,
                        voice1_mix,
                        voice2_semitones,
                        voice2_mix,
                        dry_mix,
                    },
                ) => h.update(
                    voice1_semitones,
                    voice1_mix,
                    voice2_semitones,
                    voice2_mix,
                    dry_mix,
                ),
                (
                    CompiledEffect::EqBandpass(eq),
                    DspNodeConfig::EqBandpass {
                        low_cut_hz,
                        high_cut_hz,
                        mid_freq_hz,
                        mid_gain_db,
                        resonance,
                    },
                ) => eq.update(low_cut_hz, high_cut_hz, mid_freq_hz, mid_gain_db, resonance),
                (
                    CompiledEffect::Saturation(sat),
                    DspNodeConfig::Saturation {
                        drive,
                        tone,
                        output_gain_db,
                    },
                ) => sat.update(drive, tone, output_gain_db),
                (
                    CompiledEffect::Bitcrusher(bc),
                    DspNodeConfig::Bitcrusher {
                        downsample,
                        bits,
                        mix,
                    },
                ) => bc.update(downsample, bits, mix),
                (
                    CompiledEffect::RingMod(rm),
                    DspNodeConfig::RingMod {
                        freq_hz,
                        waveform,
                        mix,
                    },
                ) => rm.update(freq_hz, waveform, mix),
                (CompiledEffect::Vocoder(v), DspNodeConfig::Vocoder { carrier_hz, mix }) => {
                    v.update(carrier_hz, mix);
                }
                (
                    CompiledEffect::Convolver {
                        node,
                        ir_preset: cur_preset,
                        ir_file: cur_file,
                    },
                    DspNodeConfig::Convolver {
                        ir_preset,
                        ir_file,
                        wet,
                    },
                ) => {
                    if *cur_preset != ir_preset || *cur_file != ir_file {
                        return false;
                    }
                    node.update_wet(wet);
                }
                (
                    CompiledEffect::Reverb(r),
                    DspNodeConfig::Reverb {
                        room_size,
                        damping,
                        wet,
                    },
                ) => r.update(room_size, damping, wet),
                (
                    CompiledEffect::Echo(e),
                    DspNodeConfig::Echo {
                        delay_ms,
                        feedback,
                        tone_hz,
                        mix,
                    },
                ) => e.update(delay_ms, feedback, tone_hz, mix),
                (
                    CompiledEffect::Modulation(m),
                    DspNodeConfig::Modulation {
                        mode,
                        rate_hz,
                        depth,
                        mix,
                    },
                ) => m.update(mode, rate_hz, depth, mix),
                (
                    CompiledEffect::PitchQuantizer(q),
                    DspNodeConfig::PitchQuantizer {
                        scale,
                        root_note,
                        strength,
                    },
                ) => q.update(scale, root_note, strength),
                (
                    CompiledEffect::VocalTrigger {
                        node,
                        mode: cur_mode,
                        start_sfx_file: cur_start,
                        end_sfx_file: cur_end,
                    },
                    DspNodeConfig::VocalTrigger {
                        mode,
                        threshold_db,
                        release_ms,
                        sfx_gain_db,
                        start_sfx_file,
                        end_sfx_file,
                    },
                ) => {
                    if *cur_mode != mode
                        || *cur_start != start_sfx_file
                        || *cur_end != end_sfx_file
                    {
                        return false;
                    }
                    node.update(threshold_db, release_ms, sfx_gain_db);
                }
                _ => return false,
            }
        }
        true
    }

    pub fn set_latency_mode(&mut self, mode: LatencyMode) {
        if mode == self.latency_mode {
            return;
        }
        self.latency_mode = mode;
        for slot in &mut self.slots {
            match &mut slot.effect {
                CompiledEffect::PitchFormant(pf) => pf.set_latency_mode(mode),
                CompiledEffect::Harmonizer(h) => h.set_latency_mode(mode),
                _ => {}
            }
        }
    }

    pub fn latency_samples(&self) -> usize {
        let mut total = 0usize;
        for slot in &self.slots {
            if !slot.enabled {
                continue;
            }
            total += match &slot.effect {
                CompiledEffect::PitchFormant(pf) => pf.latency_samples(),
                CompiledEffect::Harmonizer(h) => h.latency_samples(),
                CompiledEffect::Convolver { node, .. } => node.latency_samples(),
                _ => 0,
            };
        }
        total
    }

    pub fn reset(&mut self) {
        for slot in &mut self.slots {
            if let CompiledEffect::PitchFormant(pf) = &mut slot.effect {
                pf.reset();
            }
        }
    }

    pub fn process_in_place(&mut self, buf: &mut [f32; DSP_BLOCK_SIZE]) {
        for slot in &mut self.slots {
            if !slot.enabled {
                continue;
            }
            match &mut slot.effect {
                CompiledEffect::PitchFormant(pf) => pf.process_in_place(buf),
                CompiledEffect::Harmonizer(h) => h.process_in_place(buf),
                CompiledEffect::EqBandpass(eq) => eq.process_in_place(buf),
                CompiledEffect::Saturation(sat) => sat.process_in_place(buf),
                CompiledEffect::Bitcrusher(bc) => bc.process_in_place(buf),
                CompiledEffect::RingMod(rm) => rm.process_in_place(buf),
                CompiledEffect::Vocoder(v) => v.process_in_place(buf),
                CompiledEffect::Convolver { node, .. } => node.process_in_place(buf),
                CompiledEffect::Reverb(r) => r.process_in_place(buf),
                CompiledEffect::Echo(e) => e.process_in_place(buf),
                CompiledEffect::Modulation(m) => m.process_in_place(buf),
                CompiledEffect::PitchQuantizer(q) => q.process_in_place(buf),
                CompiledEffect::VocalTrigger { node, .. } => node.process_in_place(buf),
            }
        }
    }
}

/// Manages click-free 80 ms `Crossfade` and `GlitchBurst` transitions between two pre-allocated
/// `CompiledRack` instances without ever allocating or freeing memory on the audio thread.
pub struct TransitionRack {
    active: Box<CompiledRack>,
    fading: Option<Box<CompiledRack>>,
    transition_mode: TransitionMode,
    transition_block: usize,
    old_buf: [f32; DSP_BLOCK_SIZE],
    new_buf: [f32; DSP_BLOCK_SIZE],
    glitch_rng: FastRng,
}

impl TransitionRack {
    pub fn new(initial: Box<CompiledRack>) -> Self {
        Self {
            active: initial,
            fading: None,
            transition_mode: TransitionMode::Crossfade,
            transition_block: 0,
            old_buf: [0.0; DSP_BLOCK_SIZE],
            new_buf: [0.0; DSP_BLOCK_SIZE],
            glitch_rng: FastRng::new(0xC7B3_2026),
        }
    }

    /// Swaps in a newly compiled rack and returns any previously fading rack for off-thread drop.
    pub fn begin_transition(
        &mut self,
        next: Box<CompiledRack>,
        mode: TransitionMode,
    ) -> Option<Box<CompiledRack>> {
        let retired = self.fading.take();
        let previous = std::mem::replace(&mut self.active, next);
        self.fading = Some(previous);
        self.transition_mode = mode;
        self.transition_block = 0;
        retired
    }

    pub fn try_update_in_place(&mut self, nodes: &[DspNode]) -> bool {
        self.active.try_update_in_place(nodes)
    }

    pub fn set_latency_mode(&mut self, mode: LatencyMode) {
        self.active.set_latency_mode(mode);
        if let Some(ref mut old) = self.fading {
            old.set_latency_mode(mode);
        }
    }

    pub fn latency_samples(&self) -> usize {
        self.active.latency_samples()
    }

    pub fn reset(&mut self) {
        self.active.reset();
    }

    /// Processes one 480-sample block. Returns a retired `CompiledRack` once a transition completes
    /// so the caller can drop it on a non-realtime thread.
    pub fn process_block(
        &mut self,
        input: &[f32; DSP_BLOCK_SIZE],
        output: &mut [f32; DSP_BLOCK_SIZE],
    ) -> Option<Box<CompiledRack>> {
        let Some(ref mut old_rack) = self.fading else {
            output.copy_from_slice(input);
            self.active.process_in_place(output);
            return None;
        };

        self.old_buf.copy_from_slice(input);
        self.new_buf.copy_from_slice(input);
        old_rack.process_in_place(&mut self.old_buf);
        self.active.process_in_place(&mut self.new_buf);

        let total_samples = (TRANSITION_BLOCKS * DSP_BLOCK_SIZE) as f32;
        let base_sample = (self.transition_block * DSP_BLOCK_SIZE) as f32;
        let mut held = 0.0f32;

        for i in 0..DSP_BLOCK_SIZE {
            let p = (base_sample + i as f32 + 1.0) / total_samples;
            let blend = hann_fade(p);
            let mut mixed = self.old_buf[i] * (1.0 - blend) + self.new_buf[i] * blend;

            if self.transition_mode == TransitionMode::GlitchBurst {
                // Brief cyberpunk bitcrush + micro-stutter burst peaking at midpoint of transition
                let burst_env = (p * std::f32::consts::PI).sin();
                if i % 6 == 0 {
                    held = (mixed * 12.0).round() / 12.0;
                }
                let digital_zap = self.glitch_rng.next_f32_signed() * 0.08 * burst_env;
                mixed = mixed * (1.0 - 0.65 * burst_env) + (held + digital_zap) * (0.65 * burst_env);
            }
            output[i] = mixed.clamp(-1.5, 1.5);
        }

        self.transition_block += 1;
        if self.transition_block >= TRANSITION_BLOCKS {
            self.transition_block = 0;
            self.fading.take()
        } else {
            None
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f32::consts::TAU;

    #[test]
    fn rack_macros_and_crossfade_glitch_transitions_work_cleanly() {
        let mut nodes = vec![
            DspNode {
                id: "pf".into(),
                enabled: true,
                config: DspNodeConfig::PitchFormant {
                    pitch_semitones: 0.0,
                    formant_semitones: 0.0,
                    preserve_formants: true,
                    mix: 1.0,
                },
            },
            DspNode {
                id: "sat".into(),
                enabled: true,
                config: DspNodeConfig::Saturation {
                    drive: 0.1,
                    tone: 0.6,
                    output_gain_db: 0.0,
                },
            },
        ];
        let macros = vec![MacroDefinition {
            id: "m1".into(),
            label: "Power".into(),
            value: 0.5,
            targets: vec![
                MacroTarget {
                    node_id: "pf".into(),
                    param: "pitchSemitones".into(),
                    min: -12.0,
                    max: 0.0,
                },
                MacroTarget {
                    node_id: "sat".into(),
                    param: "drive".into(),
                    min: 0.0,
                    max: 0.8,
                },
            ],
        }];

        apply_macros_to_nodes(&mut nodes, &macros);
        if let DspNodeConfig::PitchFormant {
            pitch_semitones, ..
        } = nodes[0].config
        {
            assert!((pitch_semitones + 6.0).abs() < 1e-4);
        } else {
            panic!("Expected pitch_formant");
        }
        if let DspNodeConfig::Saturation { drive, .. } = nodes[1].config {
            assert!((drive - 0.4).abs() < 1e-4);
        } else {
            panic!("Expected saturation");
        }

        let r1 = Box::new(CompiledRack::build(&nodes, LatencyMode::Live, None).unwrap());
        let r2 = Box::new(
            CompiledRack::build(
                &[DspNode {
                    id: "voc".into(),
                    enabled: true,
                    config: DspNodeConfig::Vocoder {
                        carrier_hz: 115.0,
                        mix: 0.9,
                    },
                }],
                LatencyMode::Live,
                None,
            )
            .unwrap(),
        );

        let mut transition = TransitionRack::new(r1);
        assert!(transition.begin_transition(r2, TransitionMode::GlitchBurst).is_none());

        let mut input = [0.0f32; DSP_BLOCK_SIZE];
        let mut output = [0.0f32; DSP_BLOCK_SIZE];
        let mut phase = 0usize;
        let mut retired_received = false;

        for _ in 0..12 {
            for s in &mut input {
                let t = phase as f32 / ENGINE_SAMPLE_RATE as f32;
                *s = 0.25 * (TAU * 200.0 * t).sin() + 0.15 * (TAU * 400.0 * t).sin();
                phase += 1;
            }
            if transition.process_block(&input, &mut output).is_some() {
                retired_received = true;
            }
            assert!(output.iter().all(|s| s.is_finite()));
        }
        assert!(retired_received, "Old rack should be retired after 80 ms transition");
    }

    #[test]
    fn rack_rejects_more_than_12_nodes() {
        let too_many: Vec<DspNode> = (0..13)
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
        assert!(CompiledRack::build(&too_many, LatencyMode::Live, None).is_err());
    }
}
