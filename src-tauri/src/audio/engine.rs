use super::dsp::clean_mic::{CleanMicChain, CleanMicParams};
use super::dsp::pitch_formant::{
    LatencyMode, FORMANT_MAX_SEMITONES, FORMANT_MIN_SEMITONES, PITCH_MAX_SEMITONES,
    PITCH_MIN_SEMITONES,
};
use super::dsp::rack::{
    CompiledRack, DspNode, DspNodeConfig, MacroDefinition, TransitionMode, TransitionRack,
    MAX_DSP_NODES,
};
use super::dsp::{db_to_linear, measure_block_levels, DSP_BLOCK_SIZE, ENGINE_SAMPLE_RATE};
use super::monitor::AudioMonitorState;
use super::soundboard::{
    PrivateCueKind, SoundTriggerCommand, SoundboardMixer, SoundboardSettings, SoundboardState,
    SOUNDBOARD_SLOTS,
};
use super::tools::{LoopControl, LoopStatus, LoopTester, RecordingStatus, WavRecorderHandle};
use crate::config::{AppConfig, ConfigState, MicProfile, VoiceActivationMode};
use crossbeam_channel::Sender;
use rtrb::Producer;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, AtomicU8, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, State};

pub const DEFAULT_MIC_PROFILE_KEY: &str = "default";

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct EngineParams {
    // Clean Mic chain
    pub input_gain_db: f32,
    pub hpf_enabled: bool,
    pub rnnoise_enabled: bool,
    pub gate_enabled: bool,
    pub gate_threshold_db: f32,
    pub limiter_enabled: bool,
    // Simple Mode Pitch & Formants controls (mirrored to first pitch_formant node)
    pub pitch_semitones: f32,
    pub formant_semitones: f32,
    pub preserve_formants: bool,
    // Output routing levels
    pub master_volume: f32,
    pub monitor_volume: f32,
}

impl Default for EngineParams {
    fn default() -> Self {
        let mic = CleanMicParams::default();
        Self {
            input_gain_db: mic.input_gain_db,
            hpf_enabled: mic.hpf_enabled,
            rnnoise_enabled: mic.rnnoise_enabled,
            gate_enabled: mic.gate_enabled,
            gate_threshold_db: mic.gate_threshold_db,
            limiter_enabled: mic.limiter_enabled,
            pitch_semitones: 0.0,
            formant_semitones: 0.0,
            preserve_formants: true,
            master_volume: 1.0,
            monitor_volume: 0.8,
        }
    }
}

impl EngineParams {
    pub fn from_config(config: &AppConfig, mic_profile: &MicProfile) -> Self {
        Self {
            input_gain_db: mic_profile.input_gain_db,
            hpf_enabled: mic_profile.hpf_enabled,
            rnnoise_enabled: mic_profile.rnnoise_enabled,
            gate_enabled: mic_profile.gate_enabled,
            gate_threshold_db: mic_profile.gate_threshold_db,
            limiter_enabled: mic_profile.limiter_enabled,
            pitch_semitones: config.pitch_semitones,
            formant_semitones: config.formant_semitones,
            preserve_formants: config.preserve_formants,
            master_volume: config.master_volume,
            monitor_volume: config.monitor_volume,
        }
        .sanitized()
    }

    pub fn clean_mic(&self) -> CleanMicParams {
        CleanMicParams {
            input_gain_db: self.input_gain_db,
            hpf_enabled: self.hpf_enabled,
            rnnoise_enabled: self.rnnoise_enabled,
            gate_enabled: self.gate_enabled,
            gate_threshold_db: self.gate_threshold_db,
            limiter_enabled: self.limiter_enabled,
        }
        .sanitized()
    }

    pub fn sanitized(mut self) -> Self {
        let mic = self.clean_mic();
        self.input_gain_db = mic.input_gain_db;
        self.hpf_enabled = mic.hpf_enabled;
        self.rnnoise_enabled = mic.rnnoise_enabled;
        self.gate_enabled = mic.gate_enabled;
        self.gate_threshold_db = mic.gate_threshold_db;
        self.limiter_enabled = mic.limiter_enabled;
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
        self
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineTelemetry {
    pub input_rms_db: f32,
    pub input_peak_db: f32,
    pub output_rms_db: f32,
    pub output_peak_db: f32,
    pub gate_open: bool,
    pub latency_ms: f32,
    pub dsp_cpu_percent: f32,
    pub is_running: bool,
    pub bypass_hrp: bool,
    pub xruns: u64,
    // Milestone 3 telemetry extensions
    pub latency_mode: LatencyMode,
    pub loop_status: LoopStatus,
    pub loop_duration_sec: f32,
    pub loop_position_sec: f32,
    pub loop_mute_virtual: bool,
    pub is_recording_wav: bool,
    pub wav_recording_sec: f32,
    // Milestone 5 telemetry extensions
    pub voice_mode: VoiceActivationMode,
    pub hold_voice_active: bool,
    pub mic_muted: bool,
    pub active_soundboard_slots: usize,
    pub tray_sleeping: bool,
}

impl EngineTelemetry {
    pub fn idle(
        bypass_hrp: bool,
        latency_mode: LatencyMode,
        voice_mode: VoiceActivationMode,
        mic_muted: bool,
    ) -> Self {
        Self {
            input_rms_db: -96.0,
            input_peak_db: -96.0,
            output_rms_db: -96.0,
            output_peak_db: -96.0,
            gate_open: false,
            latency_ms: 0.0,
            dsp_cpu_percent: 0.0,
            is_running: false,
            bypass_hrp,
            xruns: 0,
            latency_mode,
            loop_status: LoopStatus::Idle,
            loop_duration_sec: 0.0,
            loop_position_sec: 0.0,
            loop_mute_virtual: true,
            is_recording_wav: false,
            wav_recording_sec: 0.0,
            voice_mode,
            hold_voice_active: false,
            mic_muted,
            active_soundboard_slots: 0,
            tray_sleeping: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineStateSnapshot {
    pub is_running: bool,
    pub bypass_hrp: bool,
    pub monitor_enabled: bool,
    pub latency_mode: LatencyMode,
    pub voice_mode: VoiceActivationMode,
    pub hold_voice_active: bool,
    pub mic_muted: bool,
    pub active_soundboard_slots: usize,
    pub tray_sleeping: bool,
    pub active_preset_id: String,
    pub transition_mode: TransitionMode,
    pub dsp_nodes: Vec<DspNode>,
    pub macros: Vec<MacroDefinition>,
    pub params: EngineParams,
    pub telemetry: EngineTelemetry,
    pub active_input_name: Option<String>,
    pub active_virtual_name: Option<String>,
    pub active_monitor_name: Option<String>,
    pub input_sample_rate: u32,
    pub virtual_sample_rate: u32,
    pub monitor_sample_rate: u32,
    pub dsp_sample_rate: u32,
    pub monitor_warning: Option<String>,
    pub is_recording_wav: bool,
    pub last_wav_path: Option<String>,
    pub platform_supported: bool,
}

/// Non-blocking messages sent from IPC control threads to the dedicated DSP worker thread.
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
pub(crate) enum DspCommand {
    UpdateCleanMic(CleanMicParams),
    UpdateRackInPlace(Vec<DspNode>),
    SwapRack {
        rack: Box<CompiledRack>,
        transition: TransitionMode,
    },
    SetLatencyMode(LatencyMode),
    AttachWavRecorder(Producer<f32>, Arc<AtomicU64>),
    DetachWavRecorder,
    TriggerSound(SoundTriggerCommand),
    StopSound(u64),
    StopAllSounds,
    TriggerPrivateCue {
        kind: PrivateCueKind,
        route_virtual: bool,
    },
}

/// Lock-free atomic bridge shared between the real-time callbacks, DSP thread, and telemetry thread.
pub(crate) struct SharedAtomics {
    pub input_rms_db: AtomicU32,
    pub input_peak_db: AtomicU32,
    pub input_rms_linear: AtomicU32,
    pub input_peak_linear: AtomicU32,
    pub output_rms_db: AtomicU32,
    pub output_peak_db: AtomicU32,
    pub gate_open: AtomicBool,
    pub latency_ms: AtomicU32,
    pub dsp_cpu_percent: AtomicU32,
    pub is_running: AtomicBool,
    pub bypass_hrp: AtomicBool,
    pub monitor_enabled: AtomicBool,
    pub master_volume: AtomicU32,
    pub monitor_volume: AtomicU32,
    pub xruns: AtomicU64,
    #[cfg_attr(not(target_os = "windows"), allow(dead_code))]
    pub virtual_ring_fill: AtomicU32,
    pub refresh_hz: AtomicU32,
    pub latency_mode: AtomicU8, // 0 = Live, 1 = Studio
    pub is_recording_wav: AtomicBool,
    pub wav_recording_sec: AtomicU32,
    pub loop_ctrl: LoopControl,
    // Milestone 5 lock-free controls
    pub voice_mode: AtomicU8, // 0 = Toggle, 1 = HoldToVoice
    pub hold_voice_active: AtomicBool,
    pub hold_voice_click_sfx: AtomicBool,
    pub mic_muted: AtomicBool,
    pub sb_master_volume: AtomicU32,
    pub sb_duck_floor: AtomicU32,
    pub sb_active_slots: AtomicU32,
    pub tray_sleeping: AtomicBool,
}

impl SharedAtomics {
    pub fn new(
        initial_params: &EngineParams,
        latency_mode: LatencyMode,
        voice_mode: VoiceActivationMode,
        hold_click_sfx: bool,
        refresh_hz: u32,
    ) -> Self {
        Self {
            input_rms_db: AtomicU32::new((-96.0f32).to_bits()),
            input_peak_db: AtomicU32::new((-96.0f32).to_bits()),
            input_rms_linear: AtomicU32::new(0.0f32.to_bits()),
            input_peak_linear: AtomicU32::new(0.0f32.to_bits()),
            output_rms_db: AtomicU32::new((-96.0f32).to_bits()),
            output_peak_db: AtomicU32::new((-96.0f32).to_bits()),
            gate_open: AtomicBool::new(false),
            latency_ms: AtomicU32::new(0.0f32.to_bits()),
            dsp_cpu_percent: AtomicU32::new(0.0f32.to_bits()),
            is_running: AtomicBool::new(false),
            bypass_hrp: AtomicBool::new(false),
            monitor_enabled: AtomicBool::new(false),
            master_volume: AtomicU32::new(initial_params.master_volume.to_bits()),
            monitor_volume: AtomicU32::new(initial_params.monitor_volume.to_bits()),
            xruns: AtomicU64::new(0),
            virtual_ring_fill: AtomicU32::new(0),
            refresh_hz: AtomicU32::new(refresh_hz.clamp(5, 60)),
            latency_mode: AtomicU8::new(if latency_mode == LatencyMode::Studio { 1 } else { 0 }),
            is_recording_wav: AtomicBool::new(false),
            wav_recording_sec: AtomicU32::new(0.0f32.to_bits()),
            loop_ctrl: LoopControl::default(),
            voice_mode: AtomicU8::new(if voice_mode == VoiceActivationMode::HoldToVoice {
                1
            } else {
                0
            }),
            hold_voice_active: AtomicBool::new(false),
            hold_voice_click_sfx: AtomicBool::new(hold_click_sfx),
            mic_muted: AtomicBool::new(false),
            sb_master_volume: AtomicU32::new(0.85f32.to_bits()),
            sb_duck_floor: AtomicU32::new(db_to_linear(-10.0).to_bits()),
            sb_active_slots: AtomicU32::new(0),
            tray_sleeping: AtomicBool::new(false),
        }
    }

    pub fn current_latency_mode(&self) -> LatencyMode {
        if self.latency_mode.load(Ordering::Relaxed) == 1 {
            LatencyMode::Studio
        } else {
            LatencyMode::Live
        }
    }

    pub fn set_latency_mode(&self, mode: LatencyMode) {
        self.latency_mode.store(
            if mode == LatencyMode::Studio { 1 } else { 0 },
            Ordering::Relaxed,
        );
    }

    pub fn current_voice_mode(&self) -> VoiceActivationMode {
        if self.voice_mode.load(Ordering::Relaxed) == 1 {
            VoiceActivationMode::HoldToVoice
        } else {
            VoiceActivationMode::Toggle
        }
    }

    pub fn set_voice_mode(&self, mode: VoiceActivationMode) {
        self.voice_mode.store(
            if mode == VoiceActivationMode::HoldToVoice {
                1
            } else {
                0
            },
            Ordering::Relaxed,
        );
    }

    pub fn snapshot_telemetry(&self) -> EngineTelemetry {
        let (loop_status, loop_duration_sec, loop_position_sec, loop_mute_virtual) =
            self.loop_ctrl.snapshot();
        EngineTelemetry {
            input_rms_db: f32::from_bits(self.input_rms_db.load(Ordering::Relaxed)),
            input_peak_db: f32::from_bits(self.input_peak_db.load(Ordering::Relaxed)),
            output_rms_db: f32::from_bits(self.output_rms_db.load(Ordering::Relaxed)),
            output_peak_db: f32::from_bits(self.output_peak_db.load(Ordering::Relaxed)),
            gate_open: self.gate_open.load(Ordering::Relaxed),
            latency_ms: f32::from_bits(self.latency_ms.load(Ordering::Relaxed)),
            dsp_cpu_percent: f32::from_bits(self.dsp_cpu_percent.load(Ordering::Relaxed)),
            is_running: self.is_running.load(Ordering::Relaxed),
            bypass_hrp: self.bypass_hrp.load(Ordering::Relaxed),
            xruns: self.xruns.load(Ordering::Relaxed),
            latency_mode: self.current_latency_mode(),
            loop_status,
            loop_duration_sec,
            loop_position_sec,
            loop_mute_virtual,
            is_recording_wav: self.is_recording_wav.load(Ordering::Relaxed),
            wav_recording_sec: f32::from_bits(self.wav_recording_sec.load(Ordering::Relaxed)),
            voice_mode: self.current_voice_mode(),
            hold_voice_active: self.hold_voice_active.load(Ordering::Relaxed),
            mic_muted: self.mic_muted.load(Ordering::Relaxed),
            active_soundboard_slots: self.sb_active_slots.load(Ordering::Relaxed) as usize,
            tray_sleeping: self.tray_sleeping.load(Ordering::Relaxed),
        }
    }

    pub fn reset_meters(&self) {
        self.input_rms_db
            .store((-96.0f32).to_bits(), Ordering::Relaxed);
        self.input_peak_db
            .store((-96.0f32).to_bits(), Ordering::Relaxed);
        self.input_rms_linear
            .store(0.0f32.to_bits(), Ordering::Relaxed);
        self.input_peak_linear
            .store(0.0f32.to_bits(), Ordering::Relaxed);
        self.output_rms_db
            .store((-96.0f32).to_bits(), Ordering::Relaxed);
        self.output_peak_db
            .store((-96.0f32).to_bits(), Ordering::Relaxed);
        self.gate_open.store(false, Ordering::Relaxed);
        self.latency_ms.store(0.0f32.to_bits(), Ordering::Relaxed);
        self.dsp_cpu_percent
            .store(0.0f32.to_bits(), Ordering::Relaxed);
        self.is_running.store(false, Ordering::Relaxed);
        self.is_recording_wav.store(false, Ordering::Relaxed);
        self.wav_recording_sec
            .store(0.0f32.to_bits(), Ordering::Relaxed);
        self.sb_active_slots.store(0, Ordering::Relaxed);
        self.hold_voice_active.store(false, Ordering::Relaxed);
        self.loop_ctrl.reset_idle();
    }
}

/// Core 48 kHz mono real-time DSP processor shared across Windows runtime and Linux unit tests.
/// Runs Clean Mic -> LoopTester (Voice Lab 4s) -> Modular DSP Rack (up to 12 nodes) ->
/// Lock-Free 4-Slot Soundboard Mixer & Private Headphone Cue with ZERO heap allocations per block.
pub struct DspPipeline {
    clean_mic: CleanMicChain,
    rack: TransitionRack,
    loop_tester: LoopTester,
    soundboard: SoundboardMixer,
    clean_buf: [f32; DSP_BLOCK_SIZE],
    rack_buf: [f32; DSP_BLOCK_SIZE],
    voice_out_buf: [f32; DSP_BLOCK_SIZE],
    voice_virt_buf: [f32; DSP_BLOCK_SIZE],
    voice_mon_buf: [f32; DSP_BLOCK_SIZE],
    was_bypass: bool,
    crossfade_remaining: usize,
    crossfade_to_bypass: bool,
}

pub struct BlockMetrics {
    pub input_rms_db: f32,
    pub input_peak_db: f32,
    pub input_rms_linear: f32,
    pub input_peak_linear: f32,
    pub output_rms_db: f32,
    pub output_peak_db: f32,
    pub gate_open: bool,
    pub algorithmic_latency_samples: usize,
    pub mute_virtual_output: bool,
    pub monitor_has_audio: bool,
    pub active_soundboard_slots: usize,
    pub retired_rack: Option<Box<CompiledRack>>,
    pub retired_sounds: [Option<Arc<Vec<f32>>>; SOUNDBOARD_SLOTS],
    pub retired_sounds_count: usize,
}

impl DspPipeline {
    pub fn new(
        clean_mic_params: CleanMicParams,
        initial_rack: Box<CompiledRack>,
    ) -> Self {
        Self {
            clean_mic: CleanMicChain::new(clean_mic_params),
            rack: TransitionRack::new(initial_rack),
            loop_tester: LoopTester::new(),
            soundboard: SoundboardMixer::new(),
            clean_buf: [0.0; DSP_BLOCK_SIZE],
            rack_buf: [0.0; DSP_BLOCK_SIZE],
            voice_out_buf: [0.0; DSP_BLOCK_SIZE],
            voice_virt_buf: [0.0; DSP_BLOCK_SIZE],
            voice_mon_buf: [0.0; DSP_BLOCK_SIZE],
            was_bypass: false,
            crossfade_remaining: 0,
            crossfade_to_bypass: false,
        }
    }

    pub fn update_clean_mic(&mut self, params: CleanMicParams) {
        self.clean_mic.set_params(params);
    }

    pub fn try_update_rack_in_place(&mut self, nodes: &[DspNode]) -> bool {
        self.rack.try_update_in_place(nodes)
    }

    pub fn swap_rack(
        &mut self,
        next: Box<CompiledRack>,
        mode: TransitionMode,
    ) -> Option<Box<CompiledRack>> {
        self.rack.begin_transition(next, mode)
    }

    pub fn set_latency_mode(&mut self, mode: LatencyMode) {
        self.rack.set_latency_mode(mode);
    }

    pub fn trigger_sound(&mut self, cmd: SoundTriggerCommand) -> Option<Arc<Vec<f32>>> {
        self.soundboard.trigger_pad(cmd)
    }

    pub fn stop_sound(&mut self, pad_hash: u64) {
        self.soundboard.stop_pad(pad_hash);
    }

    pub fn stop_all_sounds(&mut self) {
        self.soundboard.stop_all();
    }

    pub fn trigger_cue(&mut self, kind: PrivateCueKind, route_virtual: bool) {
        self.soundboard.trigger_cue(kind, route_virtual);
    }

    pub fn algorithmic_latency_samples(&self, effective_bypass: bool) -> usize {
        let clean_lat = self.clean_mic.latency_samples();
        let rack_lat = if effective_bypass {
            0
        } else {
            self.rack.latency_samples()
        };
        clean_lat + rack_lat
    }

    /// Processes one 480-sample (10 ms @ 48 kHz) block with separate virtual (VB-CABLE)
    /// and monitor (headphone) output buses, performing ZERO heap allocations.
    #[allow(clippy::too_many_arguments)]
    pub fn process_block_routed(
        &mut self,
        raw_input: &[f32; DSP_BLOCK_SIZE],
        virtual_out: &mut [f32; DSP_BLOCK_SIZE],
        monitor_out: &mut [f32; DSP_BLOCK_SIZE],
        effective_bypass: bool,
        mic_muted: bool,
        monitor_voice_enabled: bool,
        sb_master_gain: f32,
        sb_duck_floor: f32,
        loop_ctrl: &LoopControl,
    ) -> BlockMetrics {
        let (input_rms_db, input_peak_db, input_rms_linear, input_peak_linear) =
            measure_block_levels(raw_input);

        if effective_bypass != self.was_bypass {
            if !effective_bypass {
                self.rack.reset();
            }
            self.crossfade_remaining = DSP_BLOCK_SIZE;
            self.crossfade_to_bypass = effective_bypass;
            self.was_bypass = effective_bypass;
        }

        // Stage 1: Clean Mic (Gain -> HPF 80 Hz -> RNNoise -> Gate -> Limiter)
        self.clean_buf.copy_from_slice(raw_input);
        let gate_open = self.clean_mic.process_block(&mut self.clean_buf);

        if mic_muted {
            self.clean_buf.fill(0.0);
        }

        // Stage 1.5: Voice Lab 4-second LoopTester (post-CleanMic, pre-DSP Rack)
        let mute_virtual_output = self
            .loop_tester
            .process_post_clean_mic(&mut self.clean_buf, loop_ctrl);
        let loop_playing = loop_ctrl.snapshot().0 == LoopStatus::Playing;

        // Stage 2: Modular DSP Rack (or click-free HRP / Hold-to-Voice Bypass)
        let mut retired_rack = None;
        if effective_bypass && self.crossfade_remaining == 0 {
            self.voice_out_buf.copy_from_slice(&self.clean_buf);
        } else {
            retired_rack = self.rack.process_block(&self.clean_buf, &mut self.rack_buf);

            if self.crossfade_remaining > 0 {
                for i in 0..DSP_BLOCK_SIZE {
                    let progress = (i as f32 + 1.0) / DSP_BLOCK_SIZE as f32;
                    let bypass_weight = if self.crossfade_to_bypass {
                        progress
                    } else {
                        1.0 - progress
                    };
                    self.voice_out_buf[i] = self.clean_buf[i] * bypass_weight
                        + self.rack_buf[i] * (1.0 - bypass_weight);
                }
                self.crossfade_remaining = 0;
            } else {
                self.voice_out_buf.copy_from_slice(&self.rack_buf);
            }
        }

        // Stage 3: Separate Virtual (VB-CABLE) vs Monitor (Headphones) voice buses + Soundboard Mixer
        if mute_virtual_output {
            self.voice_virt_buf.fill(0.0);
        } else {
            self.voice_virt_buf.copy_from_slice(&self.voice_out_buf);
        }

        if monitor_voice_enabled || loop_playing {
            self.voice_mon_buf.copy_from_slice(&self.voice_out_buf);
        } else {
            self.voice_mon_buf.fill(0.0);
        }

        let mut retired_sounds: [Option<Arc<Vec<f32>>>; SOUNDBOARD_SLOTS] = [None, None, None, None];
        let mix_status = self.soundboard.mix_block(
            &self.voice_virt_buf,
            &self.voice_mon_buf,
            virtual_out,
            monitor_out,
            sb_master_gain,
            sb_duck_floor,
            &mut retired_sounds,
        );

        let (output_rms_db, output_peak_db, _, _) = measure_block_levels(virtual_out);

        BlockMetrics {
            input_rms_db,
            input_peak_db,
            input_rms_linear,
            input_peak_linear,
            output_rms_db,
            output_peak_db,
            gate_open: gate_open && !mic_muted,
            algorithmic_latency_samples: self.algorithmic_latency_samples(effective_bypass),
            mute_virtual_output,
            monitor_has_audio: monitor_voice_enabled || loop_playing || mix_status.monitor_has_audio,
            active_soundboard_slots: mix_status.active_slots,
            retired_rack,
            retired_sounds,
            retired_sounds_count: mix_status.retired_count,
        }
    }

    /// Backwards-compatible single-bus helper used by unit tests.
    pub fn process_block(
        &mut self,
        raw_input: &[f32; DSP_BLOCK_SIZE],
        output: &mut [f32; DSP_BLOCK_SIZE],
        bypass_hrp: bool,
        loop_ctrl: &LoopControl,
    ) -> BlockMetrics {
        let mut mon_scratch = [0.0f32; DSP_BLOCK_SIZE];
        self.process_block_routed(
            raw_input,
            output,
            &mut mon_scratch,
            bypass_hrp,
            false,
            false,
            0.85,
            0.32,
            loop_ctrl,
        )
    }
}

struct ActiveMetadata {
    input_name: Option<String>,
    virtual_name: Option<String>,
    monitor_name: Option<String>,
    input_sample_rate: u32,
    virtual_sample_rate: u32,
    monitor_sample_rate: u32,
    monitor_warning: Option<String>,
}

impl Default for ActiveMetadata {
    fn default() -> Self {
        Self {
            input_name: None,
            virtual_name: None,
            monitor_name: None,
            input_sample_rate: 0,
            virtual_sample_rate: 0,
            monitor_sample_rate: 0,
            monitor_warning: None,
        }
    }
}

struct EngineRuntime {
    cmd_tx: Sender<DspCommand>,
    handle: platform::EngineHandle,
}

struct EngineInner {
    params: EngineParams,
    active_preset_id: String,
    transition_mode: TransitionMode,
    dsp_nodes: Vec<DspNode>,
    macros: Vec<MacroDefinition>,
    assets_dir: Option<PathBuf>,
    metadata: ActiveMetadata,
    runtime: Option<EngineRuntime>,
    wav_recorder: Option<WavRecorderHandle>,
    last_wav_path: Option<String>,
}

pub struct AudioEngineState {
    atomics: Arc<SharedAtomics>,
    inner: Mutex<EngineInner>,
}

fn extract_pitch_from_nodes(nodes: &[DspNode], fallback: &EngineParams) -> (f32, f32, bool) {
    for node in nodes {
        if let DspNodeConfig::PitchFormant {
            pitch_semitones,
            formant_semitones,
            preserve_formants,
            ..
        } = node.config
        {
            return (pitch_semitones, formant_semitones, preserve_formants);
        }
    }
    (
        fallback.pitch_semitones,
        fallback.formant_semitones,
        fallback.preserve_formants,
    )
}

impl AudioEngineState {
    pub fn from_config_state(
        config_state: &ConfigState,
        initial_preset: &crate::packs::VoicePreset,
        initial_assets_dir: Option<PathBuf>,
    ) -> Self {
        let cfg = config_state.snapshot().unwrap_or_default();
        let mic_key = cfg
            .input_device_id
            .as_deref()
            .filter(|s| !s.is_empty())
            .unwrap_or(DEFAULT_MIC_PROFILE_KEY);
        let profile = cfg
            .mic_profiles
            .get(mic_key)
            .copied()
            .unwrap_or_default()
            .sanitized();
        let mut params = EngineParams::from_config(&cfg, &profile);
        let (p, f, pres) = extract_pitch_from_nodes(&initial_preset.nodes, &params);
        params.pitch_semitones = p;
        params.formant_semitones = f;
        params.preserve_formants = pres;

        let refresh_hz = if cfg.potato_mode { 10 } else { 30 };
        Self {
            atomics: Arc::new(SharedAtomics::new(
                &params,
                cfg.latency_mode,
                cfg.voice_mode,
                cfg.hold_voice_click_sfx,
                refresh_hz,
            )),
            inner: Mutex::new(EngineInner {
                params,
                active_preset_id: initial_preset.id.clone(),
                transition_mode: initial_preset.transition_mode,
                dsp_nodes: initial_preset.nodes.clone(),
                macros: initial_preset.macros.clone(),
                assets_dir: initial_assets_dir,
                metadata: ActiveMetadata::default(),
                runtime: None,
                wav_recorder: None,
                last_wav_path: None,
            }),
        }
    }

    pub fn is_running(&self) -> bool {
        self.atomics.is_running.load(Ordering::Relaxed)
    }

    pub fn set_telemetry_refresh_hz(&self, hz: u32) {
        self.atomics
            .refresh_hz
            .store(hz.clamp(5, 60), Ordering::Relaxed);
    }

    pub fn set_tray_sleeping(&self, sleeping: bool) {
        self.atomics
            .tray_sleeping
            .store(sleeping, Ordering::Relaxed);
    }

    pub fn active_soundboard_slots(&self) -> usize {
        self.atomics.sb_active_slots.load(Ordering::Relaxed) as usize
    }

    pub fn apply_soundboard_settings(&self, settings: &SoundboardSettings) {
        self.atomics
            .sb_master_volume
            .store(settings.master_volume.clamp(0.0, 1.5).to_bits(), Ordering::Relaxed);
        self.atomics
            .sb_duck_floor
            .store(db_to_linear(settings.duck_amount_db).to_bits(), Ordering::Relaxed);
    }

    pub fn apply_voice_mode_config(&self, mode: VoiceActivationMode, click_sfx: bool) {
        self.atomics.set_voice_mode(mode);
        self.atomics
            .hold_voice_click_sfx
            .store(click_sfx, Ordering::Relaxed);
        if mode == VoiceActivationMode::Toggle {
            self.atomics.hold_voice_active.store(false, Ordering::Relaxed);
        }
    }

    pub fn set_bypass_hrp_internal(&self, bypass: bool) {
        self.atomics.bypass_hrp.store(bypass, Ordering::Relaxed);
    }

    pub fn is_monitor_enabled(&self) -> bool {
        self.atomics.monitor_enabled.load(Ordering::Relaxed)
    }

    pub fn set_monitor_enabled_internal(&self, enabled: bool) {
        self.atomics.monitor_enabled.store(enabled, Ordering::Relaxed);
    }

    pub fn is_mic_muted(&self) -> bool {
        self.atomics.mic_muted.load(Ordering::Relaxed)
    }

    pub fn set_mic_muted_internal(&self, muted: bool) {
        self.atomics.mic_muted.store(muted, Ordering::Relaxed);
    }

    pub fn set_hold_voice_active_internal(&self, active: bool) {
        let prev = self.atomics.hold_voice_active.swap(active, Ordering::Relaxed);
        if prev != active
            && self.atomics.current_voice_mode() == VoiceActivationMode::HoldToVoice
            && self.atomics.hold_voice_click_sfx.load(Ordering::Relaxed)
        {
            let kind = if active {
                PrivateCueKind::VoiceEngageClick
            } else {
                PrivateCueKind::VoiceReleaseClick
            };
            let _ = self.send_dsp_command(DspCommand::TriggerPrivateCue {
                kind,
                route_virtual: true,
            });
        }
    }

    pub(crate) fn send_dsp_command(&self, cmd: DspCommand) -> Result<(), String> {
        let guard = self
            .inner
            .lock()
            .map_err(|_| "Verrou interne du moteur audio corrompu.".to_string())?;
        if let Some(runtime) = &guard.runtime {
            runtime
                .cmd_tx
                .send(cmd)
                .map_err(|_| "Impossible de transmettre la commande au thread DSP.".to_string())
        } else {
            Err("Le moteur audio est arrêté : activez le moteur pour lire les sons dans VB-CABLE / le casque.".to_string())
        }
    }

    pub fn stop_all_sounds(&self) {
        if let Ok(guard) = self.inner.lock() {
            if let Some(runtime) = &guard.runtime {
                let _ = runtime.cmd_tx.send(DspCommand::StopAllSounds);
            }
        }
    }

    /// Instantly stops all Soundboard sounds, switches Rack DSP into Clean Mic HRP Bypass,
    /// and plays an optional private headphone-only confirmation beep (NEVER sent to VB-CABLE).
    pub fn trigger_panic_hrp_internal(&self, play_private_beep: bool) {
        self.atomics.bypass_hrp.store(true, Ordering::Relaxed);
        self.atomics.hold_voice_active.store(false, Ordering::Relaxed);
        if let Ok(guard) = self.inner.lock() {
            if let Some(runtime) = &guard.runtime {
                let _ = runtime.cmd_tx.send(DspCommand::StopAllSounds);
                if play_private_beep {
                    let _ = runtime.cmd_tx.send(DspCommand::TriggerPrivateCue {
                        kind: PrivateCueKind::PanicBeep,
                        route_virtual: false,
                    });
                }
            }
        }
    }

    /// Loads a preset's DSP chain & macros into the live engine (building off-thread for zero audio blocking).
    pub fn apply_preset_live(
        &self,
        preset_id: String,
        nodes: Vec<DspNode>,
        macros: Vec<MacroDefinition>,
        transition_mode: TransitionMode,
        assets_dir: Option<PathBuf>,
        force_swap: bool,
    ) -> Result<EngineStateSnapshot, String> {
        if nodes.len() > MAX_DSP_NODES {
            return Err(format!(
                "La chaîne DSP dépasse la limite stricte de {MAX_DSP_NODES} nœuds."
            ));
        }

        let latency_mode = self.atomics.current_latency_mode();
        let clean_nodes: Vec<DspNode> = nodes.into_iter().map(DspNode::sanitized).collect();
        let clean_macros: Vec<MacroDefinition> =
            macros.into_iter().map(MacroDefinition::sanitized).collect();

        // Decide whether we can update parameters in-place or need a compiled swap off the audio thread.
        let need_rebuild = {
            let guard = self
                .inner
                .lock()
                .map_err(|_| "Verrou interne du moteur audio corrompu.".to_string())?;
            if guard.runtime.is_none() {
                false
            } else if force_swap
                || guard.dsp_nodes.len() != clean_nodes.len()
                || guard.assets_dir != assets_dir
            {
                true
            } else {
                guard
                    .dsp_nodes
                    .iter()
                    .zip(clean_nodes.iter())
                    .any(|(a, b)| {
                        a.id != b.id
                            || std::mem::discriminant(&a.config)
                                != std::mem::discriminant(&b.config)
                            || assets_changed(&a.config, &b.config)
                    })
            }
        };

        // Compile new rack BEFORE acquiring the inner lock or touching the DSP thread (zero RT allocation).
        let compiled_opt = if need_rebuild {
            Some(Box::new(CompiledRack::build(
                &clean_nodes,
                latency_mode,
                assets_dir.as_deref(),
            )?))
        } else {
            None
        };

        {
            let mut guard = self
                .inner
                .lock()
                .map_err(|_| "Verrou interne du moteur audio corrompu.".to_string())?;
            let (p, f, pres) = extract_pitch_from_nodes(&clean_nodes, &guard.params);
            guard.params.pitch_semitones = p;
            guard.params.formant_semitones = f;
            guard.params.preserve_formants = pres;
            guard.active_preset_id = preset_id;
            guard.transition_mode = transition_mode;
            guard.dsp_nodes = clean_nodes.clone();
            guard.macros = clean_macros;
            guard.assets_dir = assets_dir;

            if let Some(runtime) = &guard.runtime {
                if let Some(compiled) = compiled_opt {
                    let _ = runtime.cmd_tx.send(DspCommand::SwapRack {
                        rack: compiled,
                        transition: transition_mode,
                    });
                } else {
                    let _ = runtime
                        .cmd_tx
                        .send(DspCommand::UpdateRackInPlace(clean_nodes));
                }
            }
        }

        self.snapshot()
    }

    pub fn set_latency_mode_live(&self, mode: LatencyMode) -> Result<EngineStateSnapshot, String> {
        self.atomics.set_latency_mode(mode);
        if let Ok(guard) = self.inner.lock() {
            if let Some(runtime) = &guard.runtime {
                let _ = runtime.cmd_tx.send(DspCommand::SetLatencyMode(mode));
            }
        }
        self.snapshot()
    }

    pub fn snapshot(&self) -> Result<EngineStateSnapshot, String> {
        let guard = self
            .inner
            .lock()
            .map_err(|_| "Verrou interne du moteur audio corrompu.".to_string())?;
        Ok(EngineStateSnapshot {
            is_running: self.atomics.is_running.load(Ordering::Relaxed),
            bypass_hrp: self.atomics.bypass_hrp.load(Ordering::Relaxed),
            monitor_enabled: self.atomics.monitor_enabled.load(Ordering::Relaxed),
            latency_mode: self.atomics.current_latency_mode(),
            voice_mode: self.atomics.current_voice_mode(),
            hold_voice_active: self.atomics.hold_voice_active.load(Ordering::Relaxed),
            mic_muted: self.atomics.mic_muted.load(Ordering::Relaxed),
            active_soundboard_slots: self.atomics.sb_active_slots.load(Ordering::Relaxed) as usize,
            tray_sleeping: self.atomics.tray_sleeping.load(Ordering::Relaxed),
            active_preset_id: guard.active_preset_id.clone(),
            transition_mode: guard.transition_mode,
            dsp_nodes: guard.dsp_nodes.clone(),
            macros: guard.macros.clone(),
            params: guard.params,
            telemetry: self.atomics.snapshot_telemetry(),
            active_input_name: guard.metadata.input_name.clone(),
            active_virtual_name: guard.metadata.virtual_name.clone(),
            active_monitor_name: guard.metadata.monitor_name.clone(),
            input_sample_rate: guard.metadata.input_sample_rate,
            virtual_sample_rate: guard.metadata.virtual_sample_rate,
            monitor_sample_rate: guard.metadata.monitor_sample_rate,
            dsp_sample_rate: ENGINE_SAMPLE_RATE,
            monitor_warning: guard.metadata.monitor_warning.clone(),
            is_recording_wav: self.atomics.is_recording_wav.load(Ordering::Relaxed),
            last_wav_path: guard.last_wav_path.clone(),
            platform_supported: cfg!(target_os = "windows"),
        })
    }

    pub fn stop(&self, app: Option<&AppHandle>) {
        let mut pending_wav = None;
        if let Ok(mut guard) = self.inner.lock() {
            if let Some(runtime) = &guard.runtime {
                let _ = runtime.cmd_tx.send(DspCommand::StopAllSounds);
                let _ = runtime.cmd_tx.send(DspCommand::DetachWavRecorder);
            }
            pending_wav = guard.wav_recorder.take();
            if let Some(runtime) = guard.runtime.take() {
                runtime.handle.stop();
            }
            guard.metadata = ActiveMetadata::default();
        }
        if let Some(wav) = pending_wav {
            let _ = wav.stop();
        }
        self.atomics.reset_meters();

        if let Some(handle) = app {
            let bypass = self.atomics.bypass_hrp.load(Ordering::Relaxed);
            let mode = self.atomics.current_latency_mode();
            let voice_mode = self.atomics.current_voice_mode();
            let mic_muted = self.atomics.mic_muted.load(Ordering::Relaxed);
            let _ = handle.emit(
                "engine-telemetry",
                EngineTelemetry::idle(bypass, mode, voice_mode, mic_muted),
            );
            let _ = handle.emit(
                "audio-level",
                super::monitor::AudioLevelPayload::silent(false),
            );
        }
    }
}

fn assets_changed(a: &DspNodeConfig, b: &DspNodeConfig) -> bool {
    match (a, b) {
        (
            DspNodeConfig::Convolver {
                ir_preset: p1,
                ir_file: f1,
                ..
            },
            DspNodeConfig::Convolver {
                ir_preset: p2,
                ir_file: f2,
                ..
            },
        ) => p1 != p2 || f1 != f2,
        (
            DspNodeConfig::VocalTrigger {
                mode: m1,
                start_sfx_file: s1,
                end_sfx_file: e1,
                ..
            },
            DspNodeConfig::VocalTrigger {
                mode: m2,
                start_sfx_file: s2,
                end_sfx_file: e2,
                ..
            },
        ) => m1 != m2 || s1 != s2 || e1 != e2,
        _ => false,
    }
}

/// 80 ms SPSC ring buffer capacity at 48 kHz mono (zero heap allocation after setup).
pub(crate) const RING_CAPACITY: usize = DSP_BLOCK_SIZE * 8;

#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
pub(crate) struct EngineRings {
    pub in_prod: rtrb::Producer<f32>,
    pub in_cons: rtrb::Consumer<f32>,
    pub virtual_prod: rtrb::Producer<f32>,
    pub virtual_cons: rtrb::Consumer<f32>,
    pub monitor_prod: rtrb::Producer<f32>,
    pub monitor_cons: rtrb::Consumer<f32>,
}

impl EngineRings {
    pub fn new() -> Self {
        let (in_prod, in_cons) = rtrb::RingBuffer::<f32>::new(RING_CAPACITY);
        let (virtual_prod, virtual_cons) = rtrb::RingBuffer::<f32>::new(RING_CAPACITY);
        let (monitor_prod, monitor_cons) = rtrb::RingBuffer::<f32>::new(RING_CAPACITY);
        Self {
            in_prod,
            in_cons,
            virtual_prod,
            virtual_cons,
            monitor_prod,
            monitor_cons,
        }
    }
}

#[tauri::command]
pub fn start_engine(
    app: AppHandle,
    engine: State<'_, AudioEngineState>,
    config_state: State<'_, ConfigState>,
    monitor_state: State<'_, AudioMonitorState>,
    soundboard_state: State<'_, SoundboardState>,
) -> Result<EngineStateSnapshot, String> {
    monitor_state.stop(None);
    engine.stop(None);

    let cfg = config_state.snapshot()?;

    // Safety guard: refuse to open WASAPI streams if input and virtual output form a VB-CABLE Larsen loop.
    if let Ok(devices) = super::devices::list_audio_devices_internal() {
        let guard = super::devices::is_loopback_risk(
            &devices,
            cfg.input_device_id.as_deref(),
            cfg.virtual_output_device_id.as_deref(),
            cfg.monitor_device_id.as_deref(),
        );
        if guard.has_loopback_risk {
            return Err(guard.reason.unwrap_or_else(|| {
                "Boucle audio VB-CABLE détectée (risque de larsen). Sélectionnez votre micro physique en entrée.".to_string()
            }));
        }
    }

    let refresh_hz = if cfg.potato_mode { 10 } else { 30 };
    engine.set_telemetry_refresh_hz(refresh_hz);
    engine.apply_voice_mode_config(cfg.voice_mode, cfg.hold_voice_click_sfx);
    engine.apply_soundboard_settings(&soundboard_state.settings());

    let (params, nodes, assets_dir) = {
        let guard = engine
            .inner
            .lock()
            .map_err(|_| "Verrou interne du moteur audio corrompu.".to_string())?;
        (
            guard.params,
            guard.dsp_nodes.clone(),
            guard.assets_dir.clone(),
        )
    };

    let latency_mode = engine.atomics.current_latency_mode();
    let initial_rack = Box::new(CompiledRack::build(
        &nodes,
        latency_mode,
        assets_dir.as_deref(),
    )?);

    engine
        .atomics
        .master_volume
        .store(params.master_volume.to_bits(), Ordering::Relaxed);
    engine
        .atomics
        .monitor_volume
        .store(params.monitor_volume.to_bits(), Ordering::Relaxed);
    engine.atomics.xruns.store(0, Ordering::Relaxed);

    let (cmd_tx, cmd_rx) = crossbeam_channel::unbounded::<DspCommand>();
    let rings = EngineRings::new();
    let (handle, metadata) = platform::start_engine_runtime(
        app,
        &cfg,
        params.clean_mic(),
        initial_rack,
        cmd_rx,
        rings,
        Arc::clone(&engine.atomics),
    )?;

    {
        let mut guard = engine
            .inner
            .lock()
            .map_err(|_| "Verrou interne du moteur audio corrompu.".to_string())?;
        guard.metadata = metadata;
        guard.runtime = Some(EngineRuntime { cmd_tx, handle });
    }

    engine.snapshot()
}

#[tauri::command]
pub fn stop_engine(
    app: AppHandle,
    engine: State<'_, AudioEngineState>,
) -> Result<EngineStateSnapshot, String> {
    engine.stop(Some(&app));
    engine.snapshot()
}

#[tauri::command]
pub fn set_voice_mode(
    engine: State<'_, AudioEngineState>,
    config_state: State<'_, ConfigState>,
    voice_mode: VoiceActivationMode,
    hold_click_sfx: Option<bool>,
) -> Result<EngineStateSnapshot, String> {
    let click = hold_click_sfx.unwrap_or_else(|| {
        config_state
            .snapshot()
            .map(|c| c.hold_voice_click_sfx)
            .unwrap_or(true)
    });
    engine.apply_voice_mode_config(voice_mode, click);
    let _ = config_state.update_and_persist(|cfg| {
        cfg.voice_mode = voice_mode;
        cfg.hold_voice_click_sfx = click;
    });
    engine.snapshot()
}

#[tauri::command]
pub fn set_hold_voice_active(
    engine: State<'_, AudioEngineState>,
    active: bool,
) -> Result<bool, String> {
    engine.set_hold_voice_active_internal(active);
    Ok(active)
}

#[tauri::command]
pub fn set_mic_muted(
    app: AppHandle,
    engine: State<'_, AudioEngineState>,
    muted: bool,
) -> Result<bool, String> {
    engine.set_mic_muted_internal(muted);
    let _ = app.emit("voxlab-state-sync", "mic-mute");
    Ok(muted)
}

#[tauri::command]
pub fn trigger_panic_hrp(
    app: AppHandle,
    engine: State<'_, AudioEngineState>,
    config_state: State<'_, ConfigState>,
) -> Result<EngineStateSnapshot, String> {
    let play_beep = config_state
        .snapshot()
        .map(|c| c.panic_beep_enabled)
        .unwrap_or(true);
    engine.trigger_panic_hrp_internal(play_beep);
    let _ = app.emit("voxlab-state-sync", "panic-hrp");
    engine.snapshot()
}

#[tauri::command]
pub fn set_engine_params(
    engine: State<'_, AudioEngineState>,
    config_state: State<'_, ConfigState>,
    params: EngineParams,
) -> Result<EngineParams, String> {
    let safe = params.sanitized();

    engine
        .atomics
        .master_volume
        .store(safe.master_volume.to_bits(), Ordering::Relaxed);
    engine
        .atomics
        .monitor_volume
        .store(safe.monitor_volume.to_bits(), Ordering::Relaxed);

    let mut updated_nodes: Option<Vec<DspNode>> = None;
    let mut need_swap_rack = false;
    let mut assets_dir_clone: Option<PathBuf> = None;
    let mut transition_mode = TransitionMode::Crossfade;

    {
        let mut guard = engine
            .inner
            .lock()
            .map_err(|_| "Verrou interne du moteur audio corrompu.".to_string())?;

        let pitch_changed = (safe.pitch_semitones - guard.params.pitch_semitones).abs() > 1e-4
            || (safe.formant_semitones - guard.params.formant_semitones).abs() > 1e-4
            || safe.preserve_formants != guard.params.preserve_formants;

        guard.params = safe;

        if let Some(runtime) = &guard.runtime {
            let _ = runtime
                .cmd_tx
                .send(DspCommand::UpdateCleanMic(safe.clean_mic()));
        }

        if pitch_changed {
            // Update the first PitchFormant node in-place, or append one if the user edits pitch on `original`.
            if let Some(pf_node) = guard
                .dsp_nodes
                .iter_mut()
                .find(|n| matches!(n.config, DspNodeConfig::PitchFormant { .. }))
            {
                if let DspNodeConfig::PitchFormant {
                    pitch_semitones,
                    formant_semitones,
                    preserve_formants,
                    ..
                } = &mut pf_node.config
                {
                    *pitch_semitones = safe.pitch_semitones;
                    *formant_semitones = safe.formant_semitones;
                    *preserve_formants = safe.preserve_formants;
                }
                updated_nodes = Some(guard.dsp_nodes.clone());
            } else if (safe.pitch_semitones.abs() > 0.05 || safe.formant_semitones.abs() > 0.05)
                && guard.dsp_nodes.len() < MAX_DSP_NODES
            {
                guard.dsp_nodes.insert(
                    0,
                    DspNode {
                        id: "pf_main".to_string(),
                        enabled: true,
                        config: DspNodeConfig::PitchFormant {
                            pitch_semitones: safe.pitch_semitones,
                            formant_semitones: safe.formant_semitones,
                            preserve_formants: safe.preserve_formants,
                            mix: 1.0,
                        },
                    },
                );
                updated_nodes = Some(guard.dsp_nodes.clone());
                need_swap_rack = guard.runtime.is_some();
                assets_dir_clone = guard.assets_dir.clone();
                transition_mode = guard.transition_mode;
            }
        }
    }

    if let Some(nodes) = updated_nodes {
        if need_swap_rack {
            let compiled = Box::new(CompiledRack::build(
                &nodes,
                engine.atomics.current_latency_mode(),
                assets_dir_clone.as_deref(),
            )?);
            if let Ok(guard) = engine.inner.lock() {
                if let Some(runtime) = &guard.runtime {
                    let _ = runtime.cmd_tx.send(DspCommand::SwapRack {
                        rack: compiled,
                        transition: transition_mode,
                    });
                }
            }
        } else if let Ok(guard) = engine.inner.lock() {
            if let Some(runtime) = &guard.runtime {
                let _ = runtime.cmd_tx.send(DspCommand::UpdateRackInPlace(nodes));
            }
        }
    }

    let _ = config_state.update_and_persist(|cfg| {
        cfg.pitch_semitones = safe.pitch_semitones;
        cfg.formant_semitones = safe.formant_semitones;
        cfg.preserve_formants = safe.preserve_formants;
        cfg.master_volume = safe.master_volume;
        cfg.monitor_volume = safe.monitor_volume;
    });

    Ok(safe)
}

#[tauri::command]
pub fn set_bypass_hrp(engine: State<'_, AudioEngineState>, bypass: bool) -> Result<bool, String> {
    engine.atomics.bypass_hrp.store(bypass, Ordering::Relaxed);
    Ok(bypass)
}

#[tauri::command]
pub fn set_monitor_enabled(
    engine: State<'_, AudioEngineState>,
    config_state: State<'_, ConfigState>,
    enabled: bool,
    volume: Option<f32>,
) -> Result<bool, String> {
    engine
        .atomics
        .monitor_enabled
        .store(enabled, Ordering::Relaxed);

    if let Some(vol) = volume.filter(|v| v.is_finite()) {
        let clamped = vol.clamp(0.0, 2.0);
        engine
            .atomics
            .monitor_volume
            .store(clamped.to_bits(), Ordering::Relaxed);
        if let Ok(mut guard) = engine.inner.lock() {
            guard.params.monitor_volume = clamped;
        }
        let _ = config_state.update_and_persist(|cfg| {
            cfg.monitor_volume = clamped;
        });
    }

    Ok(enabled)
}

#[tauri::command]
pub fn get_engine_state(
    engine: State<'_, AudioEngineState>,
) -> Result<EngineStateSnapshot, String> {
    engine.snapshot()
}

#[tauri::command]
pub fn get_mic_profile(
    config_state: State<'_, ConfigState>,
    device_id: Option<String>,
) -> Result<MicProfile, String> {
    let key = device_id
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(DEFAULT_MIC_PROFILE_KEY);
    config_state.get_mic_profile_for(key)
}

#[tauri::command]
pub fn save_mic_profile(
    config_state: State<'_, ConfigState>,
    engine: State<'_, AudioEngineState>,
    device_id: Option<String>,
    profile: MicProfile,
) -> Result<MicProfile, String> {
    let key = device_id
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(DEFAULT_MIC_PROFILE_KEY)
        .to_string();
    let saved = config_state.save_mic_profile_for(key, profile)?;

    if let Ok(mut guard) = engine.inner.lock() {
        guard.params.input_gain_db = saved.input_gain_db;
        guard.params.hpf_enabled = saved.hpf_enabled;
        guard.params.rnnoise_enabled = saved.rnnoise_enabled;
        guard.params.gate_enabled = saved.gate_enabled;
        guard.params.gate_threshold_db = saved.gate_threshold_db;
        guard.params.limiter_enabled = saved.limiter_enabled;
        if let Some(runtime) = &guard.runtime {
            let _ = runtime
                .cmd_tx
                .send(DspCommand::UpdateCleanMic(saved));
        }
    }

    Ok(saved)
}

// ---------------------------------------------------------------------------
// Voice Lab IPC Commands: 4s LoopTester & Lock-Free WAV Recorder
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn start_loop_record(engine: State<'_, AudioEngineState>) -> Result<EngineStateSnapshot, String> {
    if !engine.is_running() {
        return Err("Activez le moteur audio avant d'enregistrer une boucle 4 s.".to_string());
    }
    engine.atomics.loop_ctrl.request_start_record();
    engine.snapshot()
}

#[tauri::command]
pub fn stop_loop_record(engine: State<'_, AudioEngineState>) -> Result<EngineStateSnapshot, String> {
    engine.atomics.loop_ctrl.request_stop_record();
    engine.snapshot()
}

#[tauri::command]
pub fn set_loop_playback(
    engine: State<'_, AudioEngineState>,
    playing: bool,
    mute_virtual: Option<bool>,
) -> Result<EngineStateSnapshot, String> {
    if let Some(mute) = mute_virtual {
        engine.atomics.loop_ctrl.set_mute_virtual(mute);
    }
    engine.atomics.loop_ctrl.request_playback(playing);
    engine.snapshot()
}

#[tauri::command]
pub fn clear_loop(engine: State<'_, AudioEngineState>) -> Result<EngineStateSnapshot, String> {
    engine.atomics.loop_ctrl.request_clear();
    engine.snapshot()
}

#[tauri::command]
pub fn start_wav_recording(
    engine: State<'_, AudioEngineState>,
    config_state: State<'_, ConfigState>,
) -> Result<RecordingStatus, String> {
    if !engine.is_running() {
        return Err("Activez le moteur audio avant de lancer un enregistrement WAV.".to_string());
    }

    let recordings_dir = config_state.recordings_dir();
    let (handle, prod) = WavRecorderHandle::start(&recordings_dir)?;
    let path_str = handle.file_path_string();
    let written_arc = handle.samples_written_arc();

    let old_wav = {
        let mut guard = engine
            .inner
            .lock()
            .map_err(|_| "Verrou interne du moteur audio corrompu.".to_string())?;
        let prev = guard.wav_recorder.replace(handle);
        guard.last_wav_path = Some(path_str.clone());
        if let Some(runtime) = &guard.runtime {
            let _ = runtime
                .cmd_tx
                .send(DspCommand::AttachWavRecorder(prod, written_arc));
        }
        prev
    };
    if let Some(prev) = old_wav {
        let _ = prev.stop();
    }

    engine.atomics.is_recording_wav.store(true, Ordering::Relaxed);
    engine
        .atomics
        .wav_recording_sec
        .store(0.0f32.to_bits(), Ordering::Relaxed);

    Ok(RecordingStatus {
        is_recording: true,
        file_path: Some(path_str),
        duration_sec: 0.0,
    })
}

#[tauri::command]
pub fn stop_wav_recording(
    engine: State<'_, AudioEngineState>,
) -> Result<RecordingStatus, String> {
    let wav_opt = {
        let mut guard = engine
            .inner
            .lock()
            .map_err(|_| "Verrou interne du moteur audio corrompu.".to_string())?;
        if let Some(runtime) = &guard.runtime {
            let _ = runtime.cmd_tx.send(DspCommand::DetachWavRecorder);
        }
        guard.wav_recorder.take()
    };

    engine
        .atomics
        .is_recording_wav
        .store(false, Ordering::Relaxed);

    if let Some(wav) = wav_opt {
        let status = wav.stop()?;
        if let Ok(mut guard) = engine.inner.lock() {
            guard.last_wav_path = status.file_path.clone();
        }
        engine
            .atomics
            .wav_recording_sec
            .store(status.duration_sec.to_bits(), Ordering::Relaxed);
        Ok(status)
    } else {
        let last_path = engine
            .inner
            .lock()
            .ok()
            .and_then(|g| g.last_wav_path.clone());
        Ok(RecordingStatus {
            is_recording: false,
            file_path: last_path,
            duration_sec: 0.0,
        })
    }
}

pub fn check_preset_assets_dir(presets_dir: &Path, preset_id: &str) -> Option<PathBuf> {
    let dir = presets_dir.join(preset_id).join("assets");
    if dir.is_dir() {
        Some(dir)
    } else {
        None
    }
}

#[cfg(target_os = "windows")]
mod platform {
    use super::{ActiveMetadata, DspCommand, DspPipeline, EngineRings, SharedAtomics};
    use crate::audio::devices::{list_audio_devices_internal, AudioDeviceInfo, AudioDirection};
    use crate::audio::dsp::clean_mic::CleanMicParams;
    use crate::audio::dsp::rack::CompiledRack;
    use crate::audio::dsp::resampler::StreamResampler;
    use crate::audio::dsp::{DSP_BLOCK_SIZE, ENGINE_SAMPLE_RATE};
    use crate::audio::monitor::AudioLevelPayload;
    use crate::config::AppConfig;
    use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
    use cpal::{Sample, SampleFormat, Stream, StreamConfig};
    use crossbeam_channel::Receiver;
    use rtrb::{Consumer, Producer};
    use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
    use std::sync::{mpsc, Arc};
    use std::thread::{self, JoinHandle};
    use std::time::{Duration, Instant};
    use tauri::{AppHandle, Emitter};

    const OUTPUT_DRIFT_HIGH_WATER: usize = DSP_BLOCK_SIZE * 4;
    const OUTPUT_DRIFT_TARGET: usize = DSP_BLOCK_SIZE * 2;

    pub struct EngineHandle {
        stop_flag: Arc<AtomicBool>,
        stop_tx: mpsc::Sender<()>,
        audio_host_handle: Option<JoinHandle<()>>,
        dsp_handle: Option<JoinHandle<()>>,
        telemetry_handle: Option<JoinHandle<()>>,
    }

    impl EngineHandle {
        pub fn stop(mut self) {
            self.stop_flag.store(true, Ordering::SeqCst);
            let _ = self.stop_tx.send(());
            if let Some(h) = self.audio_host_handle.take() {
                let _ = h.join();
            }
            if let Some(h) = self.dsp_handle.take() {
                let _ = h.join();
            }
            if let Some(h) = self.telemetry_handle.take() {
                let _ = h.join();
            }
        }
    }

    fn resolve_cpal_device(
        host: &cpal::Host,
        devices: &[AudioDeviceInfo],
        direction: AudioDirection,
        requested_id: Option<&str>,
    ) -> Result<(cpal::Device, String), String> {
        let wanted = requested_id
            .filter(|id| !id.trim().is_empty())
            .and_then(|id| {
                devices
                    .iter()
                    .find(|d| d.direction == direction && d.id == id)
            });

        if let Some(target) = wanted {
            let iter = match direction {
                AudioDirection::Input => host
                    .input_devices()
                    .map_err(|e| format!("Échec d'énumération des micros cpal : {e}"))?,
                AudioDirection::Output => host
                    .output_devices()
                    .map_err(|e| format!("Échec d'énumération des sorties cpal : {e}"))?,
            };
            for dev in iter {
                if let Ok(name) = dev.name() {
                    if name == target.name
                        || (!target.device_desc.is_empty() && name == target.device_desc)
                    {
                        return Ok((dev, target.name.clone()));
                    }
                }
            }
        }

        let fallback = match direction {
            AudioDirection::Input => host
                .default_input_device()
                .ok_or_else(|| "Aucun microphone WASAPI actif détecté.".to_string())?,
            AudioDirection::Output => host
                .default_output_device()
                .ok_or_else(|| "Aucune sortie audio WASAPI active détectée.".to_string())?,
        };
        let name = fallback
            .name()
            .unwrap_or_else(|_| "Périphérique par défaut".to_string());
        Ok((fallback, name))
    }

    fn build_capture_stream(
        device: &cpal::Device,
        in_prod: Producer<f32>,
        atomics: Arc<SharedAtomics>,
    ) -> Result<(Stream, u32), String> {
        let supported = device
            .default_input_config()
            .map_err(|e| format!("Configuration d'entrée micro indisponible : {e}"))?;
        let sample_rate = supported.sample_rate().0;
        let channels = supported.channels().max(1) as usize;
        let sample_format = supported.sample_format();
        let config: StreamConfig = supported.into();

        let err_atomics = Arc::clone(&atomics);
        let err_fn = move |_err| {
            err_atomics.xruns.fetch_add(1, Ordering::Relaxed);
        };

        let mut producer = in_prod;
        let mut resampler = StreamResampler::new(sample_rate, ENGINE_SAMPLE_RATE);

        macro_rules! build_for_format {
            ($ty:ty) => {{
                device.build_input_stream(
                    &config,
                    move |data: &[$ty], _| {
                        let inv_ch = 1.0f32 / channels as f32;
                        for frame in data.chunks_exact(channels) {
                            let mut mono = 0.0f32;
                            for &s in frame {
                                mono += f32::from_sample(s);
                            }
                            mono *= inv_ch;
                            resampler.push_sample(mono, |resampled| {
                                if producer.push(resampled).is_err() {
                                    atomics.xruns.fetch_add(1, Ordering::Relaxed);
                                }
                            });
                        }
                    },
                    err_fn,
                    None,
                )
            }};
        }

        let stream = match sample_format {
            SampleFormat::F32 => build_for_format!(f32),
            SampleFormat::I16 => build_for_format!(i16),
            SampleFormat::U16 => build_for_format!(u16),
            SampleFormat::I32 => build_for_format!(i32),
            SampleFormat::I8 => build_for_format!(i8),
            SampleFormat::U8 => build_for_format!(u8),
            other => {
                return Err(format!("Format d'entrée micro non supporté : {other:?}"));
            }
        }
        .map_err(|e| format!("Impossible d'ouvrir le flux micro WASAPI : {e}"))?;

        Ok((stream, sample_rate))
    }

    fn build_playback_stream(
        device: &cpal::Device,
        out_cons: Consumer<f32>,
        atomics: Arc<SharedAtomics>,
        is_monitor: bool,
    ) -> Result<(Stream, u32), String> {
        let supported = device
            .default_output_config()
            .map_err(|e| format!("Configuration de sortie audio indisponible : {e}"))?;
        let sample_rate = supported.sample_rate().0;
        let channels = supported.channels().max(1) as usize;
        let sample_format = supported.sample_format();
        let config: StreamConfig = supported.into();

        let err_atomics = Arc::clone(&atomics);
        let err_fn = move |_err| {
            err_atomics.xruns.fetch_add(1, Ordering::Relaxed);
        };

        let mut consumer = out_cons;
        let mut resampler = StreamResampler::new(ENGINE_SAMPLE_RATE, sample_rate);
        let mut primed = false;
        let mut last_sample = 0.0f32;

        macro_rules! build_out_for_format {
            ($ty:ty) => {{
                device.build_output_stream(
                    &config,
                    move |data: &mut [$ty], _| {
                        let available = consumer.slots();
                        if !is_monitor {
                            atomics
                                .virtual_ring_fill
                                .store(available as u32, Ordering::Relaxed);
                        }

                        if available > OUTPUT_DRIFT_HIGH_WATER {
                            let to_drop = available - OUTPUT_DRIFT_TARGET;
                            if let Ok(chunk) = consumer.read_chunk(to_drop) {
                                chunk.commit_all();
                            }
                        }

                        if is_monitor && available == 0 && last_sample.abs() < 1e-4 {
                            primed = false;
                            last_sample = 0.0;
                            let zero = <$ty as Sample>::EQUILIBRIUM;
                            data.fill(zero);
                            return;
                        }

                        let gain = f32::from_bits(if is_monitor {
                            atomics.monitor_volume.load(Ordering::Relaxed)
                        } else {
                            atomics.master_volume.load(Ordering::Relaxed)
                        });

                        let mut underrun_seen = false;
                        for frame in data.chunks_exact_mut(channels) {
                            let sample = match resampler.pull_sample(|| consumer.pop().ok()) {
                                Some(s) => {
                                    primed = true;
                                    last_sample = (s * gain).clamp(-1.0, 1.0);
                                    last_sample
                                }
                                None => {
                                    if primed && !underrun_seen {
                                        underrun_seen = true;
                                        if !is_monitor {
                                            atomics.xruns.fetch_add(1, Ordering::Relaxed);
                                        }
                                    }
                                    last_sample *= 0.92;
                                    last_sample
                                }
                            };
                            let converted = <$ty>::from_sample(sample);
                            for ch in frame.iter_mut() {
                                *ch = converted;
                            }
                        }
                    },
                    err_fn,
                    None,
                )
            }};
        }

        let stream = match sample_format {
            SampleFormat::F32 => build_out_for_format!(f32),
            SampleFormat::I16 => build_out_for_format!(i16),
            SampleFormat::U16 => build_out_for_format!(u16),
            SampleFormat::I32 => build_out_for_format!(i32),
            SampleFormat::I8 => build_out_for_format!(i8),
            SampleFormat::U8 => build_out_for_format!(u8),
            other => {
                return Err(format!("Format de sortie audio non supporté : {other:?}"));
            }
        }
        .map_err(|e| format!("Impossible d'ouvrir le flux de sortie WASAPI : {e}"))?;

        Ok((stream, sample_rate))
    }

    #[allow(dead_code)]
    enum RetireItem {
        Rack(Box<CompiledRack>),
        Sound(Arc<Vec<f32>>),
    }

    pub fn start_engine_runtime(
        app: AppHandle,
        cfg: &AppConfig,
        clean_mic_params: CleanMicParams,
        initial_rack: Box<CompiledRack>,
        cmd_rx: Receiver<DspCommand>,
        rings: EngineRings,
        atomics: Arc<SharedAtomics>,
    ) -> Result<(EngineHandle, ActiveMetadata), String> {
        let wasapi_devices = list_audio_devices_internal()?;

        let virtual_id = cfg
            .virtual_output_device_id
            .clone()
            .filter(|id| !id.trim().is_empty())
            .or_else(|| {
                wasapi_devices
                    .iter()
                    .find(|d| d.is_vbcable && d.direction == AudioDirection::Output)
                    .map(|d| d.id.clone())
            });

        let input_id = cfg.input_device_id.clone();
        let monitor_id = cfg.monitor_device_id.clone();

        let mut dsp_pipeline = DspPipeline::new(clean_mic_params, initial_rack);

        let EngineRings {
            in_prod,
            mut in_cons,
            mut virtual_prod,
            virtual_cons,
            mut monitor_prod,
            monitor_cons,
        } = rings;

        // Off-thread retirement channel so Box<CompiledRack> and Arc<Vec<f32>> drops NEVER run on the DSP thread.
        let (retire_tx, retire_rx) = crossbeam_channel::unbounded::<RetireItem>();

        let stop_flag = Arc::new(AtomicBool::new(false));
        let (stop_tx, stop_rx) = mpsc::channel::<()>();
        let (ready_tx, ready_rx) = mpsc::channel::<Result<ActiveMetadata, String>>();

        // Thread 1: WASAPI streams host
        let host_atomics = Arc::clone(&atomics);
        let host_stop = Arc::clone(&stop_flag);
        let audio_host_handle = thread::Builder::new()
            .name("voxlab-wasapi-host".to_string())
            .spawn(move || {
                let host = cpal::default_host();

                let (input_dev, input_name) = match resolve_cpal_device(
                    &host,
                    &wasapi_devices,
                    AudioDirection::Input,
                    input_id.as_deref(),
                ) {
                    Ok(v) => v,
                    Err(e) => {
                        let _ = ready_tx.send(Err(e));
                        return;
                    }
                };

                let (virtual_dev, virtual_name) = match resolve_cpal_device(
                    &host,
                    &wasapi_devices,
                    AudioDirection::Output,
                    virtual_id.as_deref(),
                ) {
                    Ok(v) => v,
                    Err(e) => {
                        let _ = ready_tx.send(Err(e));
                        return;
                    }
                };

                let (in_stream, input_sr) =
                    match build_capture_stream(&input_dev, in_prod, Arc::clone(&host_atomics)) {
                        Ok(v) => v,
                        Err(e) => {
                            let _ = ready_tx.send(Err(e));
                            return;
                        }
                    };

                let (virtual_stream, virtual_sr) = match build_playback_stream(
                    &virtual_dev,
                    virtual_cons,
                    Arc::clone(&host_atomics),
                    false,
                ) {
                    Ok(v) => v,
                    Err(e) => {
                        let _ = ready_tx.send(Err(e));
                        return;
                    }
                };

                let mut monitor_name_opt: Option<String> = None;
                let mut monitor_sr: u32 = 0;
                let mut monitor_warning: Option<String> = None;
                let mut monitor_stream: Option<Stream> = None;

                let is_same_as_virtual = monitor_id.is_some() && monitor_id == virtual_id;
                if !is_same_as_virtual {
                    match resolve_cpal_device(
                        &host,
                        &wasapi_devices,
                        AudioDirection::Output,
                        monitor_id.as_deref(),
                    ) {
                        Ok((mon_dev, mon_name)) => {
                            if mon_name != virtual_name {
                                match build_playback_stream(
                                    &mon_dev,
                                    monitor_cons,
                                    Arc::clone(&host_atomics),
                                    true,
                                ) {
                                    Ok((stream, sr)) => {
                                        monitor_name_opt = Some(mon_name);
                                        monitor_sr = sr;
                                        monitor_stream = Some(stream);
                                    }
                                    Err(err) => monitor_warning = Some(err),
                                }
                            } else {
                                monitor_warning = Some(
                                    "Sélectionnez un casque distinct de VB-CABLE dans Paramètres pour activer « M'écouter »."
                                        .to_string(),
                                );
                            }
                        }
                        Err(err) => monitor_warning = Some(err),
                    }
                } else {
                    monitor_warning = Some(
                        "La sortie casque sélectionnée est identique à VB-CABLE : choisissez un casque distinct pour « M'écouter »."
                            .to_string(),
                    );
                }

                if let Err(e) = virtual_stream.play() {
                    let _ = ready_tx.send(Err(format!("Échec démarrage sortie virtuelle : {e}")));
                    return;
                }
                if let Some(ref mon) = monitor_stream {
                    if let Err(e) = mon.play() {
                        monitor_warning = Some(format!("Sortie casque indisponible : {e}"));
                        monitor_stream = None;
                    }
                }
                if let Err(e) = in_stream.play() {
                    let _ = ready_tx.send(Err(format!("Échec démarrage capture micro : {e}")));
                    return;
                }

                let meta = ActiveMetadata {
                    input_name: Some(input_name),
                    virtual_name: Some(virtual_name),
                    monitor_name: monitor_name_opt,
                    input_sample_rate: input_sr,
                    virtual_sample_rate: virtual_sr,
                    monitor_sample_rate: monitor_sr,
                    monitor_warning,
                };
                host_atomics.is_running.store(true, Ordering::SeqCst);
                let _ = ready_tx.send(Ok(meta));

                while !host_stop.load(Ordering::Relaxed) {
                    thread::sleep(Duration::from_millis(10));
                }

                drop(in_stream);
                drop(virtual_stream);
                drop(monitor_stream);
            })
            .map_err(|e| format!("Impossible de créer le thread hôte WASAPI : {e}"))?;

        let metadata = match ready_rx.recv() {
            Ok(Ok(meta)) => meta,
            Ok(Err(err)) => {
                stop_flag.store(true, Ordering::SeqCst);
                let _ = audio_host_handle.join();
                return Err(err);
            }
            Err(_) => {
                stop_flag.store(true, Ordering::SeqCst);
                let _ = audio_host_handle.join();
                return Err("Le thread hôte WASAPI s'est terminé inopinément.".to_string());
            }
        };

        // Thread 2: Dedicated lock-free 48 kHz DSP worker thread
        let dsp_atomics = Arc::clone(&atomics);
        let dsp_stop = Arc::clone(&stop_flag);
        let dsp_handle = thread::Builder::new()
            .name("voxlab-dsp-engine".to_string())
            .spawn(move || {
                let mut raw_buf = [0.0f32; DSP_BLOCK_SIZE];
                let mut virt_buf = [0.0f32; DSP_BLOCK_SIZE];
                let mut mon_buf = [0.0f32; DSP_BLOCK_SIZE];
                let mut cpu_smoothed = 0.0f32;
                let mut monitor_tail_blocks = 0usize;
                let mut wav_prod: Option<(Producer<f32>, Arc<AtomicU64>)> = None;

                while !dsp_stop.load(Ordering::Relaxed) {
                    // Drain all non-blocking DSP control commands
                    while let Ok(cmd) = cmd_rx.try_recv() {
                        match cmd {
                            DspCommand::UpdateCleanMic(cm) => dsp_pipeline.update_clean_mic(cm),
                            DspCommand::UpdateRackInPlace(nodes) => {
                                let _ = dsp_pipeline.try_update_rack_in_place(&nodes);
                            }
                            DspCommand::SwapRack { rack, transition } => {
                                if let Some(retired) = dsp_pipeline.swap_rack(rack, transition) {
                                    let _ = retire_tx.send(RetireItem::Rack(retired));
                                }
                            }
                            DspCommand::SetLatencyMode(mode) => {
                                dsp_pipeline.set_latency_mode(mode);
                            }
                            DspCommand::AttachWavRecorder(prod, written) => {
                                wav_prod = Some((prod, written));
                            }
                            DspCommand::DetachWavRecorder => {
                                wav_prod = None;
                            }
                            DspCommand::TriggerSound(sound_cmd) => {
                                if let Some(old_sound) = dsp_pipeline.trigger_sound(sound_cmd) {
                                    let _ = retire_tx.send(RetireItem::Sound(old_sound));
                                }
                            }
                            DspCommand::StopSound(hash) => {
                                dsp_pipeline.stop_sound(hash);
                            }
                            DspCommand::StopAllSounds => {
                                dsp_pipeline.stop_all_sounds();
                            }
                            DspCommand::TriggerPrivateCue {
                                kind,
                                route_virtual,
                            } => {
                                dsp_pipeline.trigger_cue(kind, route_virtual);
                            }
                        }
                    }

                    if in_cons.slots() < DSP_BLOCK_SIZE {
                        thread::sleep(Duration::from_millis(1));
                        continue;
                    }

                    let t0 = Instant::now();

                    if let Ok(chunk) = in_cons.read_chunk(DSP_BLOCK_SIZE) {
                        let (first, second) = chunk.as_slices();
                        let n1 = first.len();
                        raw_buf[..n1].copy_from_slice(first);
                        if !second.is_empty() {
                            raw_buf[n1..].copy_from_slice(second);
                        }
                        chunk.commit_all();
                    } else {
                        continue;
                    }

                    let bypass_hrp = dsp_atomics.bypass_hrp.load(Ordering::Relaxed);
                    let voice_mode = dsp_atomics.current_voice_mode();
                    let hold_active = dsp_atomics.hold_voice_active.load(Ordering::Relaxed);
                    let effective_bypass = bypass_hrp
                        || (voice_mode == crate::config::VoiceActivationMode::HoldToVoice
                            && !hold_active);
                    let mic_muted = dsp_atomics.mic_muted.load(Ordering::Relaxed);
                    let monitor_voice = dsp_atomics.monitor_enabled.load(Ordering::Relaxed);
                    let sb_master =
                        f32::from_bits(dsp_atomics.sb_master_volume.load(Ordering::Relaxed));
                    let sb_duck_floor =
                        f32::from_bits(dsp_atomics.sb_duck_floor.load(Ordering::Relaxed));

                    let mut metrics = dsp_pipeline.process_block_routed(
                        &raw_buf,
                        &mut virt_buf,
                        &mut mon_buf,
                        effective_bypass,
                        mic_muted,
                        monitor_voice,
                        sb_master,
                        sb_duck_floor,
                        &dsp_atomics.loop_ctrl,
                    );

                    if let Some(retired) = metrics.retired_rack.take() {
                        let _ = retire_tx.send(RetireItem::Rack(retired));
                    }
                    for slot in metrics
                        .retired_sounds
                        .iter_mut()
                        .take(metrics.retired_sounds_count)
                    {
                        if let Some(arc) = slot.take() {
                            let _ = retire_tx.send(RetireItem::Sound(arc));
                        }
                    }

                    // Push virtual bus (voice + non-preview soundboard) to VB-CABLE
                    if virtual_prod.slots() >= DSP_BLOCK_SIZE {
                        if let Ok(mut chunk) = virtual_prod.write_chunk(DSP_BLOCK_SIZE) {
                            let (first, second) = chunk.as_mut_slices();
                            let n1 = first.len();
                            first.copy_from_slice(&virt_buf[..n1]);
                            if !second.is_empty() {
                                second.copy_from_slice(&virt_buf[n1..]);
                            }
                            chunk.commit_all();
                        }
                    } else {
                        dsp_atomics.xruns.fetch_add(1, Ordering::Relaxed);
                    }

                    // Push monitor bus (Hear Myself voice + Soundboard preview + Private HRP beep)
                    if metrics.monitor_has_audio {
                        monitor_tail_blocks = 4;
                    }
                    if monitor_tail_blocks > 0 && monitor_prod.slots() >= DSP_BLOCK_SIZE {
                        if !metrics.monitor_has_audio {
                            monitor_tail_blocks -= 1;
                        }
                        if let Ok(mut chunk) = monitor_prod.write_chunk(DSP_BLOCK_SIZE) {
                            let (first, second) = chunk.as_mut_slices();
                            let n1 = first.len();
                            first.copy_from_slice(&mon_buf[..n1]);
                            if !second.is_empty() {
                                second.copy_from_slice(&mon_buf[n1..]);
                            }
                            chunk.commit_all();
                        }
                    }

                    // Push virtual bus into lock-free WAV recorder ring buffer if recording
                    if let Some((ref mut prod, ref written)) = wav_prod {
                        if prod.slots() >= DSP_BLOCK_SIZE {
                            if let Ok(mut chunk) = prod.write_chunk(DSP_BLOCK_SIZE) {
                                let (first, second) = chunk.as_mut_slices();
                                let n1 = first.len();
                                first.copy_from_slice(&virt_buf[..n1]);
                                if !second.is_empty() {
                                    second.copy_from_slice(&virt_buf[n1..]);
                                }
                                chunk.commit_all();
                            }
                        }
                        let dur =
                            written.load(Ordering::Relaxed) as f32 / ENGINE_SAMPLE_RATE as f32;
                        dsp_atomics
                            .wav_recording_sec
                            .store(dur.to_bits(), Ordering::Relaxed);
                    }

                    let elapsed_ms = t0.elapsed().as_secs_f32() * 1000.0;
                    let block_budget_ms =
                        (DSP_BLOCK_SIZE as f32 * 1000.0) / ENGINE_SAMPLE_RATE as f32;
                    let instant_cpu = ((elapsed_ms / block_budget_ms) * 100.0).clamp(0.0, 100.0);
                    cpu_smoothed = cpu_smoothed * 0.8 + instant_cpu * 0.2;

                    let in_ring_ms =
                        (in_cons.slots() as f32 * 1000.0) / ENGINE_SAMPLE_RATE as f32;
                    let out_ring_ms = (dsp_atomics.virtual_ring_fill.load(Ordering::Relaxed) as f32
                        * 1000.0)
                        / ENGINE_SAMPLE_RATE as f32;
                    let algo_ms = (metrics.algorithmic_latency_samples as f32 * 1000.0)
                        / ENGINE_SAMPLE_RATE as f32;
                    let total_latency_ms = 20.0 + in_ring_ms + algo_ms + out_ring_ms;

                    dsp_atomics
                        .input_rms_db
                        .store(metrics.input_rms_db.to_bits(), Ordering::Relaxed);
                    dsp_atomics
                        .input_peak_db
                        .store(metrics.input_peak_db.to_bits(), Ordering::Relaxed);
                    dsp_atomics
                        .input_rms_linear
                        .store(metrics.input_rms_linear.to_bits(), Ordering::Relaxed);
                    dsp_atomics
                        .input_peak_linear
                        .store(metrics.input_peak_linear.to_bits(), Ordering::Relaxed);
                    dsp_atomics
                        .output_rms_db
                        .store(metrics.output_rms_db.to_bits(), Ordering::Relaxed);
                    dsp_atomics
                        .output_peak_db
                        .store(metrics.output_peak_db.to_bits(), Ordering::Relaxed);
                    dsp_atomics
                        .gate_open
                        .store(metrics.gate_open, Ordering::Relaxed);
                    dsp_atomics
                        .sb_active_slots
                        .store(metrics.active_soundboard_slots as u32, Ordering::Relaxed);
                    dsp_atomics
                        .latency_ms
                        .store(total_latency_ms.to_bits(), Ordering::Relaxed);
                    dsp_atomics
                        .dsp_cpu_percent
                        .store(cpu_smoothed.to_bits(), Ordering::Relaxed);
                }
            })
            .map_err(|e| format!("Impossible de créer le thread DSP audio : {e}"))?;

        // Thread 3: Throttled telemetry emitter + off-thread deallocator (zero drop on DSP thread)
        let tel_atomics = Arc::clone(&atomics);
        let tel_stop = Arc::clone(&stop_flag);
        let telemetry_handle = thread::Builder::new()
            .name("voxlab-telemetry".to_string())
            .spawn(move || loop {
                // Free any retired racks & soundboard buffers safely off the real-time audio thread
                while let Ok(retired) = retire_rx.try_recv() {
                    drop(retired);
                }

                let tray_sleeping = tel_atomics.tray_sleeping.load(Ordering::Relaxed);
                let interval = if tray_sleeping {
                    Duration::from_millis(500) // Low-footprint Tray mode (2 Hz)
                } else {
                    let hz = tel_atomics.refresh_hz.load(Ordering::Relaxed).clamp(5, 60);
                    Duration::from_millis((1000 / hz) as u64)
                };

                match stop_rx.recv_timeout(interval) {
                    Ok(()) | Err(mpsc::RecvTimeoutError::Disconnected) => break,
                    Err(mpsc::RecvTimeoutError::Timeout) => {
                        if tel_stop.load(Ordering::Relaxed) {
                            break;
                        }
                        let telemetry = tel_atomics.snapshot_telemetry();
                        let _ = app.emit("engine-telemetry", telemetry);

                        if !tray_sleeping {
                            let peak_linear = f32::from_bits(
                                tel_atomics.input_peak_linear.load(Ordering::Relaxed),
                            );
                            let rms_linear = f32::from_bits(
                                tel_atomics.input_rms_linear.load(Ordering::Relaxed),
                            );
                            let _ = app.emit(
                                "audio-level",
                                AudioLevelPayload {
                                    rms_db: telemetry.input_rms_db,
                                    peak_db: telemetry.input_peak_db,
                                    rms_linear,
                                    peak_linear,
                                    clipping: peak_linear >= 0.99,
                                    active: telemetry.is_running,
                                },
                            );
                        }
                    }
                }
            })
            .map_err(|e| format!("Impossible de créer le thread de télémétrie : {e}"))?;

        Ok((
            EngineHandle {
                stop_flag,
                stop_tx,
                audio_host_handle: Some(audio_host_handle),
                dsp_handle: Some(dsp_handle),
                telemetry_handle: Some(telemetry_handle),
            },
            metadata,
        ))
    }
}

#[cfg(not(target_os = "windows"))]
mod platform {
    use super::{ActiveMetadata, DspCommand, EngineRings, SharedAtomics};
    use crate::audio::dsp::clean_mic::CleanMicParams;
    use crate::audio::dsp::rack::CompiledRack;
    use crate::config::AppConfig;
    use crossbeam_channel::Receiver;
    use std::sync::Arc;
    use tauri::AppHandle;

    pub struct EngineHandle;

    impl EngineHandle {
        pub fn stop(self) {}
    }

    pub fn start_engine_runtime(
        _app: AppHandle,
        _cfg: &AppConfig,
        _clean_mic_params: CleanMicParams,
        _initial_rack: Box<CompiledRack>,
        _cmd_rx: Receiver<DspCommand>,
        _rings: EngineRings,
        _atomics: Arc<SharedAtomics>,
    ) -> Result<(EngineHandle, ActiveMetadata), String> {
        Err(
            "Le moteur audio temps réel WASAPI (micro + VB-CABLE + casque) nécessite Windows 10/11."
                .to_string(),
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f32::consts::TAU;

    #[test]
    fn lock_free_ringbuffer_modular_pipeline_and_hrp_bypass_end_to_end() {
        let clean = CleanMicParams {
            input_gain_db: 2.0,
            hpf_enabled: true,
            rnnoise_enabled: true,
            gate_enabled: true,
            gate_threshold_db: -45.0,
            limiter_enabled: true,
        };
        let nodes = vec![
            DspNode {
                id: "pf".into(),
                enabled: true,
                config: DspNodeConfig::PitchFormant {
                    pitch_semitones: 5.0,
                    formant_semitones: -2.0,
                    preserve_formants: true,
                    mix: 1.0,
                },
            },
            DspNode {
                id: "sat".into(),
                enabled: true,
                config: DspNodeConfig::Saturation {
                    drive: 0.25,
                    tone: 0.65,
                    output_gain_db: 0.0,
                },
            },
        ];
        let rack = Box::new(
            CompiledRack::build(&nodes, LatencyMode::Live, None).expect("Failed to compile rack"),
        );
        let mut pipeline = DspPipeline::new(clean, rack);
        let loop_ctrl = LoopControl::default();

        let EngineRings {
            mut in_prod,
            mut in_cons,
            virtual_prod: mut virt_prod,
            virtual_cons: mut virt_cons,
            monitor_prod: mut mon_prod,
            monitor_cons: mut mon_cons,
        } = EngineRings::new();

        let mut raw_buf = [0.0f32; DSP_BLOCK_SIZE];
        let mut out_buf = [0.0f32; DSP_BLOCK_SIZE];
        let mut phase = 0usize;

        let active_lat = pipeline.algorithmic_latency_samples(false);
        let bypass_lat = pipeline.algorithmic_latency_samples(true);
        assert!(active_lat > bypass_lat);

        for block in 0..45 {
            for _ in 0..DSP_BLOCK_SIZE {
                let t = phase as f32 / ENGINE_SAMPLE_RATE as f32;
                let s = 0.25 * (TAU * 210.0 * t).sin() + 0.12 * (TAU * 420.0 * t).sin();
                in_prod.push(s).expect("Input ring overflow");
                phase += 1;
            }
            for slot in &mut raw_buf {
                *slot = in_cons.pop().expect("Input ring underflow");
            }

            let bypass = block >= 30;
            let metrics = pipeline.process_block(&raw_buf, &mut out_buf, bypass, &loop_ctrl);
            assert!(metrics.input_rms_db.is_finite());
            assert!(metrics.output_rms_db.is_finite());
            assert!(!metrics.mute_virtual_output);
            if block >= 3 {
                assert!(metrics.gate_open);
            }

            for &s in &out_buf {
                assert!(s.is_finite());
                assert!(s.abs() <= 1.6);
                virt_prod.push(s).expect("Virtual ring overflow");
                mon_prod.push(s * 0.75).expect("Monitor ring overflow");
            }

            let mut virt_sum_sq = 0.0f32;
            for _ in 0..DSP_BLOCK_SIZE {
                let v = virt_cons.pop().expect("Virtual pop failed");
                let m = mon_cons.pop().expect("Monitor pop failed");
                assert!((m - v * 0.75).abs() < 1e-5);
                virt_sum_sq += v * v;
            }
            if block == 28 || block == 44 {
                let rms = (virt_sum_sq / DSP_BLOCK_SIZE as f32).sqrt();
                assert!(rms > 0.03, "Expected audible output RMS, got {rms:.5}");
            }
        }
    }

    #[test]
    fn routed_pipeline_preview_and_panic_beep_never_leak_to_vbcable() {
        use crate::audio::soundboard::{
            generate_builtin_sound, pad_id_hash, BuiltinSoundKind, SoundPlayMode,
        };

        let clean = CleanMicParams::default();
        let rack = Box::new(CompiledRack::build(&[], LatencyMode::Live, None).unwrap());
        let mut pipeline = DspPipeline::new(clean, rack);
        let loop_ctrl = LoopControl::default();

        // 1. Trigger a headphone-only preview sound AND a private PanicBeep
        //    (even passing route_virtual = true for PanicBeep must be clamped to false!)
        let beep_pcm = Arc::new(generate_builtin_sound(BuiltinSoundKind::CensorBeep1k));
        let _ = pipeline.trigger_sound(SoundTriggerCommand {
            pad_hash: pad_id_hash("sb-censor-1k"),
            samples: beep_pcm,
            gain: 1.0,
            play_mode: SoundPlayMode::Once,
            route_virtual: false,
            route_monitor: true,
            duck_mic: true,
        });
        pipeline.trigger_cue(PrivateCueKind::PanicBeep, true);

        let silent_in = [0.0f32; DSP_BLOCK_SIZE];
        let mut virt_out = [0.0f32; DSP_BLOCK_SIZE];
        let mut mon_out = [0.0f32; DSP_BLOCK_SIZE];

        let mut max_virt = 0.0f32;
        let mut max_mon = 0.0f32;
        for _ in 0..4 {
            let m = pipeline.process_block_routed(
                &silent_in,
                &mut virt_out,
                &mut mon_out,
                false,
                false,
                false,
                1.0,
                0.32,
                &loop_ctrl,
            );
            assert!(m.monitor_has_audio);
            for &s in &virt_out {
                assert!(s.is_finite());
                max_virt = max_virt.max(s.abs());
            }
            for &s in &mon_out {
                assert!(s.is_finite());
                max_mon = max_mon.max(s.abs());
            }
        }
        assert_eq!(
            max_virt, 0.0,
            "Headphone preview / private PanicBeep leaked to VB-CABLE bus! peak={max_virt}"
        );
        assert!(
            max_mon > 0.2,
            "Expected audible monitor output for preview + private PanicBeep, got {max_mon}"
        );

        // 2. Panic / HRP sequence: start a loud virtual pad, then stop_all + PanicBeep + bypass
        let bell_pcm = Arc::new(generate_builtin_sound(BuiltinSoundKind::ShipBell));
        let _ = pipeline.trigger_sound(SoundTriggerCommand {
            pad_hash: pad_id_hash("sb-ship-bell"),
            samples: bell_pcm,
            gain: 1.0,
            play_mode: SoundPlayMode::Loop,
            route_virtual: true,
            route_monitor: true,
            duck_mic: false,
        });
        let _ = pipeline.process_block_routed(
            &silent_in,
            &mut virt_out,
            &mut mon_out,
            false,
            false,
            false,
            1.0,
            0.32,
            &loop_ctrl,
        );
        assert!(
            virt_out.iter().any(|&s| s.abs() > 0.1),
            "Active virtual Soundboard pad should be audible on VB-CABLE before Panic"
        );

        pipeline.stop_all_sounds();
        pipeline.trigger_cue(PrivateCueKind::PanicBeep, false);
        // After 2 blocks (20 ms > 3 ms fade-out), virtual bus must be completely silent while monitor plays PanicBeep
        let mut post_panic_virt_peak = 0.0f32;
        let mut post_panic_mon_peak = 0.0f32;
        for blk in 0..3 {
            let m = pipeline.process_block_routed(
                &silent_in,
                &mut virt_out,
                &mut mon_out,
                true,
                false,
                false,
                1.0,
                0.32,
                &loop_ctrl,
            );
            if blk >= 1 {
                assert_eq!(m.active_soundboard_slots, 0);
                for &s in &virt_out {
                    post_panic_virt_peak = post_panic_virt_peak.max(s.abs());
                }
                for &s in &mon_out {
                    post_panic_mon_peak = post_panic_mon_peak.max(s.abs());
                }
            }
        }
        assert_eq!(
            post_panic_virt_peak, 0.0,
            "VB-CABLE must be completely silent after Panic stop_all + private beep"
        );
        assert!(
            post_panic_mon_peak > 0.05,
            "Private PanicBeep must remain audible in headphones"
        );
    }
}
