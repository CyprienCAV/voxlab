use super::dsp::clean_mic::{CleanMicChain, CleanMicParams};
use super::dsp::pitch_formant::{
    PitchFormantNode, FORMANT_MAX_SEMITONES, FORMANT_MIN_SEMITONES, PITCH_MAX_SEMITONES,
    PITCH_MIN_SEMITONES,
};
use super::dsp::{measure_block_levels, DSP_BLOCK_SIZE, ENGINE_SAMPLE_RATE};
use super::monitor::AudioMonitorState;
use crate::config::{AppConfig, ConfigState, MicProfile};
use crossbeam_channel::Sender;
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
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
    // Signalsmith Stretch Pitch & Formants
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
}

impl EngineTelemetry {
    pub fn idle(bypass_hrp: bool) -> Self {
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
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineStateSnapshot {
    pub is_running: bool,
    pub bypass_hrp: bool,
    pub monitor_enabled: bool,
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
    pub platform_supported: bool,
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
}

impl SharedAtomics {
    pub fn new(initial_params: &EngineParams, refresh_hz: u32) -> Self {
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
        }
    }

    pub fn snapshot_telemetry(&self) -> EngineTelemetry {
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
        }
    }

    pub fn reset_meters(&self) {
        self.input_rms_db.store((-96.0f32).to_bits(), Ordering::Relaxed);
        self.input_peak_db.store((-96.0f32).to_bits(), Ordering::Relaxed);
        self.input_rms_linear.store(0.0f32.to_bits(), Ordering::Relaxed);
        self.input_peak_linear.store(0.0f32.to_bits(), Ordering::Relaxed);
        self.output_rms_db.store((-96.0f32).to_bits(), Ordering::Relaxed);
        self.output_peak_db.store((-96.0f32).to_bits(), Ordering::Relaxed);
        self.gate_open.store(false, Ordering::Relaxed);
        self.latency_ms.store(0.0f32.to_bits(), Ordering::Relaxed);
        self.dsp_cpu_percent.store(0.0f32.to_bits(), Ordering::Relaxed);
        self.is_running.store(false, Ordering::Relaxed);
    }
}

/// Core 48 kHz mono real-time DSP processor shared across Windows runtime and Linux unit tests.
/// Performs zero heap allocations per block.
pub struct DspPipeline {
    clean_mic: CleanMicChain,
    pitch_node: PitchFormantNode,
    clean_buf: [f32; DSP_BLOCK_SIZE],
    pitched_buf: [f32; DSP_BLOCK_SIZE],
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
}

impl DspPipeline {
    pub fn new(initial_params: EngineParams) -> Result<Self, String> {
        let params = initial_params.sanitized();
        let clean_mic = CleanMicChain::new(params.clean_mic());
        let mut pitch_node = PitchFormantNode::new_48khz_mono()?;
        pitch_node.set_params_immediate(
            params.pitch_semitones,
            params.formant_semitones,
            params.preserve_formants,
        );

        Ok(Self {
            clean_mic,
            pitch_node,
            clean_buf: [0.0; DSP_BLOCK_SIZE],
            pitched_buf: [0.0; DSP_BLOCK_SIZE],
            was_bypass: false,
            crossfade_remaining: 0,
            crossfade_to_bypass: false,
        })
    }

    pub fn update_params(&mut self, params: EngineParams) {
        let safe = params.sanitized();
        self.clean_mic.set_params(safe.clean_mic());
        self.pitch_node.set_params(
            safe.pitch_semitones,
            safe.formant_semitones,
            safe.preserve_formants,
        );
    }

    pub fn algorithmic_latency_samples(&self, bypass_hrp: bool) -> usize {
        let clean_lat = self.clean_mic.latency_samples();
        let pitch_lat = if bypass_hrp {
            0
        } else {
            self.pitch_node.latency_samples()
        };
        clean_lat + pitch_lat
    }

    /// Processes a single 480-sample (10 ms @ 48 kHz) block with zero allocations.
    pub fn process_block(
        &mut self,
        raw_input: &[f32; DSP_BLOCK_SIZE],
        output: &mut [f32; DSP_BLOCK_SIZE],
        bypass_hrp: bool,
    ) -> BlockMetrics {
        let (input_rms_db, input_peak_db, input_rms_linear, input_peak_linear) =
            measure_block_levels(raw_input);

        // Detect HRP Bypass transitions and schedule a smooth 10 ms (480-sample) clickless crossfade.
        if bypass_hrp != self.was_bypass {
            if !bypass_hrp {
                // Leaving HRP bypass: reset stale spectral history cleanly before crossfading back in.
                self.pitch_node.reset();
            }
            self.crossfade_remaining = DSP_BLOCK_SIZE;
            self.crossfade_to_bypass = bypass_hrp;
            self.was_bypass = bypass_hrp;
        }

        // Stage 1: Clean Mic (Gain -> 80 Hz HPF -> RNNoise -> Noise Gate -> -1 dBFS Limiter)
        self.clean_buf.copy_from_slice(raw_input);
        let gate_open = self.clean_mic.process_block(&mut self.clean_buf);

        // Stage 2: Signalsmith Stretch Pitch & Formants (or clean HRP bypass with 10 ms crossfade)
        if bypass_hrp && self.crossfade_remaining == 0 {
            output.copy_from_slice(&self.clean_buf);
        } else {
            self.pitch_node
                .process_block(&self.clean_buf, &mut self.pitched_buf);

            if self.crossfade_remaining > 0 {
                for i in 0..DSP_BLOCK_SIZE {
                    let progress = (i as f32 + 1.0) / DSP_BLOCK_SIZE as f32;
                    let bypass_weight = if self.crossfade_to_bypass {
                        progress
                    } else {
                        1.0 - progress
                    };
                    output[i] = self.clean_buf[i] * bypass_weight
                        + self.pitched_buf[i] * (1.0 - bypass_weight);
                }
                self.crossfade_remaining = 0;
            } else {
                output.copy_from_slice(&self.pitched_buf);
            }
        }

        let (output_rms_db, output_peak_db, _, _) = measure_block_levels(output);

        BlockMetrics {
            input_rms_db,
            input_peak_db,
            input_rms_linear,
            input_peak_linear,
            output_rms_db,
            output_peak_db,
            gate_open,
            algorithmic_latency_samples: self.algorithmic_latency_samples(bypass_hrp),
        }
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
    params_tx: Sender<EngineParams>,
    handle: platform::EngineHandle,
}

struct EngineInner {
    params: EngineParams,
    metadata: ActiveMetadata,
    runtime: Option<EngineRuntime>,
}

pub struct AudioEngineState {
    atomics: Arc<SharedAtomics>,
    inner: Mutex<EngineInner>,
}

impl AudioEngineState {
    pub fn from_config_state(config_state: &ConfigState) -> Self {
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
        let params = EngineParams::from_config(&cfg, &profile);
        let refresh_hz = if cfg.potato_mode { 10 } else { 30 };

        Self {
            atomics: Arc::new(SharedAtomics::new(&params, refresh_hz)),
            inner: Mutex::new(EngineInner {
                params,
                metadata: ActiveMetadata::default(),
                runtime: None,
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

    pub fn snapshot(&self) -> Result<EngineStateSnapshot, String> {
        let guard = self
            .inner
            .lock()
            .map_err(|_| "Verrou interne du moteur audio corrompu.".to_string())?;
        Ok(EngineStateSnapshot {
            is_running: self.atomics.is_running.load(Ordering::Relaxed),
            bypass_hrp: self.atomics.bypass_hrp.load(Ordering::Relaxed),
            monitor_enabled: self.atomics.monitor_enabled.load(Ordering::Relaxed),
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
            platform_supported: cfg!(target_os = "windows"),
        })
    }

    pub fn stop(&self, app: Option<&AppHandle>) {
        if let Ok(mut guard) = self.inner.lock() {
            if let Some(runtime) = guard.runtime.take() {
                runtime.handle.stop();
            }
            guard.metadata = ActiveMetadata::default();
        }
        self.atomics.reset_meters();

        if let Some(handle) = app {
            let bypass = self.atomics.bypass_hrp.load(Ordering::Relaxed);
            let _ = handle.emit("engine-telemetry", EngineTelemetry::idle(bypass));
            let _ = handle.emit(
                "audio-level",
                super::monitor::AudioLevelPayload::silent(false),
            );
        }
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
) -> Result<EngineStateSnapshot, String> {
    // Stop any standalone Jalon-1 input monitor before opening the microphone exclusively for the engine.
    monitor_state.stop(None);

    // Stop any previously running engine cleanly before restarting.
    engine.stop(None);

    let cfg = config_state.snapshot()?;
    let refresh_hz = if cfg.potato_mode { 10 } else { 30 };
    engine.set_telemetry_refresh_hz(refresh_hz);

    let params = {
        let guard = engine
            .inner
            .lock()
            .map_err(|_| "Verrou interne du moteur audio corrompu.".to_string())?;
        guard.params
    };

    engine
        .atomics
        .master_volume
        .store(params.master_volume.to_bits(), Ordering::Relaxed);
    engine
        .atomics
        .monitor_volume
        .store(params.monitor_volume.to_bits(), Ordering::Relaxed);
    engine.atomics.xruns.store(0, Ordering::Relaxed);

    let (params_tx, params_rx) = crossbeam_channel::unbounded::<EngineParams>();
    let rings = EngineRings::new();
    let (handle, metadata) = platform::start_engine_runtime(
        app,
        &cfg,
        params,
        params_rx,
        rings,
        Arc::clone(&engine.atomics),
    )?;

    {
        let mut guard = engine
            .inner
            .lock()
            .map_err(|_| "Verrou interne du moteur audio corrompu.".to_string())?;
        guard.metadata = metadata;
        guard.runtime = Some(EngineRuntime { params_tx, handle });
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

    {
        let mut guard = engine
            .inner
            .lock()
            .map_err(|_| "Verrou interne du moteur audio corrompu.".to_string())?;
        guard.params = safe;
        if let Some(runtime) = &guard.runtime {
            let _ = runtime.params_tx.send(safe);
        }
    }

    // Persist pitch/formant/volumes smoothly into AppConfig (mic profile saved via save_mic_profile).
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
pub fn set_bypass_hrp(
    engine: State<'_, AudioEngineState>,
    bypass: bool,
) -> Result<bool, String> {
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
            if let Some(runtime) = &guard.runtime {
                let _ = runtime.params_tx.send(guard.params);
            }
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

    // Also push updated Clean Mic profile immediately into the live DSP engine without blocking.
    if let Ok(mut guard) = engine.inner.lock() {
        guard.params.input_gain_db = saved.input_gain_db;
        guard.params.hpf_enabled = saved.hpf_enabled;
        guard.params.rnnoise_enabled = saved.rnnoise_enabled;
        guard.params.gate_enabled = saved.gate_enabled;
        guard.params.gate_threshold_db = saved.gate_threshold_db;
        guard.params.limiter_enabled = saved.limiter_enabled;
        if let Some(runtime) = &guard.runtime {
            let _ = runtime.params_tx.send(guard.params);
        }
    }

    Ok(saved)
}

#[cfg(target_os = "windows")]
mod platform {
    use super::{ActiveMetadata, DspPipeline, EngineParams, EngineRings, SharedAtomics};
    use crate::audio::devices::{list_audio_devices_internal, AudioDeviceInfo, AudioDirection};
    use crate::audio::dsp::resampler::StreamResampler;
    use crate::audio::dsp::{DSP_BLOCK_SIZE, ENGINE_SAMPLE_RATE};
    use crate::audio::monitor::AudioLevelPayload;
    use crate::config::AppConfig;
    use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
    use cpal::{Sample, SampleFormat, Stream, StreamConfig};
    use crossbeam_channel::Receiver;
    use rtrb::{Consumer, Producer};
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{mpsc, Arc};
    use std::thread::{self, JoinHandle};
    use std::time::{Duration, Instant};
    use tauri::{AppHandle, Emitter};

    /// Drift guard ceiling (~40 ms): prevents multi-hour clock drift between USB mics and VB-CABLE.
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

                        // If headphone monitor is disabled, drain cleanly and output silence (0 ms hot-toggle).
                        if is_monitor && !atomics.monitor_enabled.load(Ordering::Relaxed) {
                            if available > 0 {
                                if let Ok(chunk) = consumer.read_chunk(available) {
                                    chunk.commit_all();
                                }
                            }
                            primed = false;
                            last_sample = 0.0;
                            let zero = <$ty as Sample>::EQUILIBRIUM;
                            data.fill(zero);
                            return;
                        }

                        // Clock-drift guard: cap backlog so latency never creeps upward over hours.
                        if available > OUTPUT_DRIFT_HIGH_WATER {
                            let to_drop = available - OUTPUT_DRIFT_TARGET;
                            if let Ok(chunk) = consumer.read_chunk(to_drop) {
                                chunk.commit_all();
                            }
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
                                    // Smooth decay to zero on underrun to avoid audible clicks.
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

    pub fn start_engine_runtime(
        app: AppHandle,
        cfg: &AppConfig,
        initial_params: EngineParams,
        params_rx: Receiver<EngineParams>,
        rings: EngineRings,
        atomics: Arc<SharedAtomics>,
    ) -> Result<(EngineHandle, ActiveMetadata), String> {
        let wasapi_devices = list_audio_devices_internal()?;

        // Pick virtual output: configured virtual device, else auto-detected VB-CABLE render endpoint.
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

        // Pre-construct the DSP pipeline before launching streams so any init error surfaces cleanly.
        let mut dsp_pipeline = DspPipeline::new(initial_params)?;

        let EngineRings {
            in_prod,
            mut in_cons,
            mut virtual_prod,
            virtual_cons,
            mut monitor_prod,
            monitor_cons,
        } = rings;

        let stop_flag = Arc::new(AtomicBool::new(false));
        let (stop_tx, stop_rx) = mpsc::channel::<()>();
        let (ready_tx, ready_rx) = mpsc::channel::<Result<ActiveMetadata, String>>();

        // Thread 1: Owns cpal WASAPI streams (capture + virtual output + optional monitor output).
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

                // Optional headphone monitor output: never prevents main virtual routing from starting.
                let mut monitor_name_opt: Option<String> = None;
                let mut monitor_sr: u32 = 0;
                let mut monitor_warning: Option<String> = None;
                let mut monitor_stream: Option<Stream> = None;

                let is_same_as_virtual =
                    monitor_id.is_some() && monitor_id == virtual_id;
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
                                    Err(err) => {
                                        monitor_warning = Some(err);
                                    }
                                }
                            } else {
                                monitor_warning = Some(
                                    "Sélectionnez un casque distinct de VB-CABLE dans Paramètres pour activer « M'écouter »."
                                        .to_string(),
                                );
                            }
                        }
                        Err(err) => {
                            monitor_warning = Some(err);
                        }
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

                // Hold streams alive until stopped.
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

        // Thread 2: Dedicated lock-free 48 kHz DSP worker thread (480 samples = 10 ms blocks).
        let dsp_atomics = Arc::clone(&atomics);
        let dsp_stop = Arc::clone(&stop_flag);
        let dsp_handle = thread::Builder::new()
            .name("voxlab-dsp-engine".to_string())
            .spawn(move || {
                let mut raw_buf = [0.0f32; DSP_BLOCK_SIZE];
                let mut out_buf = [0.0f32; DSP_BLOCK_SIZE];
                let mut cpu_smoothed = 0.0f32;

                while !dsp_stop.load(Ordering::Relaxed) {
                    // Drain any live parameter updates without blocking.
                    while let Ok(new_params) = params_rx.try_recv() {
                        dsp_pipeline.update_params(new_params);
                    }

                    if in_cons.slots() < DSP_BLOCK_SIZE {
                        thread::sleep(Duration::from_millis(1));
                        continue;
                    }

                    let t0 = Instant::now();

                    // Pop 480 mono 48 kHz samples from lock-free input ring buffer.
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
                    let metrics = dsp_pipeline.process_block(&raw_buf, &mut out_buf, bypass_hrp);

                    // Push processed 480 samples to Virtual Output ring buffer (VB-CABLE).
                    let free_virt = virtual_prod.slots();
                    if free_virt >= DSP_BLOCK_SIZE {
                        if let Ok(mut chunk) = virtual_prod.write_chunk(DSP_BLOCK_SIZE) {
                            let (first, second) = chunk.as_mut_slices();
                            let n1 = first.len();
                            first.copy_from_slice(&out_buf[..n1]);
                            if !second.is_empty() {
                                second.copy_from_slice(&out_buf[n1..]);
                            }
                            chunk.commit_all();
                        }
                    } else {
                        dsp_atomics.xruns.fetch_add(1, Ordering::Relaxed);
                    }

                    // Push processed 480 samples to Headphone Monitor ring buffer only if enabled.
                    if dsp_atomics.monitor_enabled.load(Ordering::Relaxed)
                        && monitor_prod.slots() >= DSP_BLOCK_SIZE
                    {
                        if let Ok(mut chunk) = monitor_prod.write_chunk(DSP_BLOCK_SIZE) {
                            let (first, second) = chunk.as_mut_slices();
                            let n1 = first.len();
                            first.copy_from_slice(&out_buf[..n1]);
                            if !second.is_empty() {
                                second.copy_from_slice(&out_buf[n1..]);
                            }
                            chunk.commit_all();
                        }
                    }

                    // Measure DSP CPU load (% of 10 ms block budget) and true end-to-end latency.
                    let elapsed_ms = t0.elapsed().as_secs_f32() * 1000.0;
                    let block_budget_ms = (DSP_BLOCK_SIZE as f32 * 1000.0) / ENGINE_SAMPLE_RATE as f32;
                    let instant_cpu = ((elapsed_ms / block_budget_ms) * 100.0).clamp(0.0, 100.0);
                    cpu_smoothed = cpu_smoothed * 0.8 + instant_cpu * 0.2;

                    // Real latency: WASAPI shared input (~10 ms) + input ring + CleanMic/RNNoise + Signalsmith + output ring + WASAPI shared output (~10 ms)
                    let in_ring_ms = (in_cons.slots() as f32 * 1000.0) / ENGINE_SAMPLE_RATE as f32;
                    let out_ring_ms = (dsp_atomics.virtual_ring_fill.load(Ordering::Relaxed) as f32
                        * 1000.0)
                        / ENGINE_SAMPLE_RATE as f32;
                    let algo_ms = (metrics.algorithmic_latency_samples as f32 * 1000.0)
                        / ENGINE_SAMPLE_RATE as f32;
                    let wasapi_io_ms = 20.0f32; // ~10 ms capture + ~10 ms render Windows WASAPI shared periods
                    let total_latency_ms = wasapi_io_ms + in_ring_ms + algo_ms + out_ring_ms;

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
                        .latency_ms
                        .store(total_latency_ms.to_bits(), Ordering::Relaxed);
                    dsp_atomics
                        .dsp_cpu_percent
                        .store(cpu_smoothed.to_bits(), Ordering::Relaxed);
                }
            })
            .map_err(|e| format!("Impossible de créer le thread DSP audio : {e}"))?;

        // Thread 3: Throttled telemetry emitter (30 Hz normal, 10 Hz Potato Mode).
        let tel_atomics = Arc::clone(&atomics);
        let tel_stop = Arc::clone(&stop_flag);
        let telemetry_handle = thread::Builder::new()
            .name("voxlab-telemetry".to_string())
            .spawn(move || {
                loop {
                    let hz = tel_atomics.refresh_hz.load(Ordering::Relaxed).clamp(5, 60);
                    let interval = Duration::from_millis((1000 / hz) as u64);
                    match stop_rx.recv_timeout(interval) {
                        Ok(()) | Err(mpsc::RecvTimeoutError::Disconnected) => break,
                        Err(mpsc::RecvTimeoutError::Timeout) => {
                            if tel_stop.load(Ordering::Relaxed) {
                                break;
                            }
                            let telemetry = tel_atomics.snapshot_telemetry();
                            let _ = app.emit("engine-telemetry", telemetry);

                            // Keep SettingsPage VuMeter seamlessly synchronized while engine is running.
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
    use super::{ActiveMetadata, EngineParams, EngineRings, SharedAtomics};
    use crate::config::AppConfig;
    use crossbeam_channel::Receiver;
    use std::sync::Arc;
    use tauri::AppHandle;

    pub struct EngineHandle;

    impl EngineHandle {
        pub fn stop(self) {}
    }

    /// Clean non-Windows fallback: keeps the full DSP pipeline compiled and unit-tested
    /// while honestly reporting that live WASAPI capture/VB-CABLE routing requires Windows 10/11.
    pub fn start_engine_runtime(
        _app: AppHandle,
        _cfg: &AppConfig,
        _initial_params: EngineParams,
        _params_rx: Receiver<EngineParams>,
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
    fn lock_free_ringbuffer_pipeline_and_hrp_bypass_end_to_end() {
        let initial = EngineParams {
            input_gain_db: 2.0,
            hpf_enabled: true,
            rnnoise_enabled: true,
            gate_enabled: true,
            gate_threshold_db: -45.0,
            limiter_enabled: true,
            pitch_semitones: 5.0,
            formant_semitones: -2.0,
            preserve_formants: true,
            master_volume: 1.0,
            monitor_volume: 0.75,
        };

        let mut pipeline = DspPipeline::new(initial).expect("Failed to initialize DspPipeline");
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
        assert!(
            active_lat > bypass_lat,
            "Active pitch latency ({active_lat}) should exceed HRP bypass latency ({bypass_lat})"
        );

        // Run 45 blocks: first 30 with pitch active, next 15 in HRP Bypass.
        for block in 0..45 {
            for _ in 0..DSP_BLOCK_SIZE {
                let t = phase as f32 / ENGINE_SAMPLE_RATE as f32;
                let s = 0.25 * (TAU * 210.0 * t).sin() + 0.12 * (TAU * 420.0 * t).sin();
                in_prod.push(s).expect("Input ring buffer overflow in test");
                phase += 1;
            }

            for slot in &mut raw_buf {
                *slot = in_cons.pop().expect("Input ring buffer underflow in test");
            }

            let bypass = block >= 30;
            let metrics = pipeline.process_block(&raw_buf, &mut out_buf, bypass);
            assert!(metrics.input_rms_db.is_finite());
            assert!(metrics.output_rms_db.is_finite());
            // RNNoise warms up on the initial 1-2 frames (10-20 ms) before audio exits.
            if block >= 3 {
                assert!(
                    metrics.gate_open,
                    "Voice test signal should open the noise gate at block {block}"
                );
            }

            for &s in &out_buf {
                assert!(s.is_finite(), "Non-finite output sample at block {block}");
                assert!(s.abs() <= 1.2, "Excessive output amplitude {s} at block {block}");
                virt_prod.push(s).expect("Virtual ring buffer overflow");
                mon_prod.push(s * 0.75).expect("Monitor ring buffer overflow");
            }

            // Drain virtual & monitor ring buffers as output callbacks would
            let mut virt_sum_sq = 0.0f32;
            for _ in 0..DSP_BLOCK_SIZE {
                let v = virt_cons.pop().expect("Virtual pop failed");
                let m = mon_cons.pop().expect("Monitor pop failed");
                assert!((m - v * 0.75).abs() < 1e-5);
                virt_sum_sq += v * v;
            }

            if block == 28 || block == 44 {
                let rms = (virt_sum_sq / DSP_BLOCK_SIZE as f32).sqrt();
                assert!(
                    rms > 0.03,
                    "Expected audible output RMS at block {block} (bypass={bypass}), got {rms:.5}"
                );
            }
        }
    }
}
