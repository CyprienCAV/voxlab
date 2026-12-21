use super::{DSP_BLOCK_SIZE, ENGINE_SAMPLE_RATE};
use serde::{Deserialize, Serialize};
use std::ffi::{c_float, c_int};
use std::ptr::NonNull;

#[repr(C)]
struct VoxlabStretch {
    _private: [u8; 0],
}

extern "C" {
    fn voxlab_stretch_create_mode(
        channels: c_int,
        sample_rate: c_float,
        latency_mode: c_int,
    ) -> *mut VoxlabStretch;
    fn voxlab_stretch_configure_mode(
        handle: *mut VoxlabStretch,
        channels: c_int,
        sample_rate: c_float,
        latency_mode: c_int,
    );
    fn voxlab_stretch_destroy(handle: *mut VoxlabStretch);
    fn voxlab_stretch_reset(handle: *mut VoxlabStretch);
    fn voxlab_stretch_set_transpose_semitones(
        handle: *mut VoxlabStretch,
        semitones: c_float,
        tonality_limit: c_float,
    );
    fn voxlab_stretch_set_formant_semitones(
        handle: *mut VoxlabStretch,
        semitones: c_float,
        compensate_pitch: c_int,
    );
    fn voxlab_stretch_input_latency(handle: *const VoxlabStretch) -> c_int;
    fn voxlab_stretch_output_latency(handle: *const VoxlabStretch) -> c_int;
    fn voxlab_stretch_process_mono(
        handle: *mut VoxlabStretch,
        input: *const c_float,
        output: *mut c_float,
        num_samples: c_int,
    );
}

pub const PITCH_MIN_SEMITONES: f32 = -24.0;
pub const PITCH_MAX_SEMITONES: f32 = 24.0;
pub const FORMANT_MIN_SEMITONES: f32 = -12.0;
pub const FORMANT_MAX_SEMITONES: f32 = 12.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum LatencyMode {
    /// Default recommended for talking with headphone monitoring (~42.7 ms internal Signalsmith).
    #[default]
    Live,
    /// Maximum spectral smoothness for deep pitch shifting (~100 ms internal Signalsmith).
    Studio,
}

impl LatencyMode {
    fn as_ffi_int(self) -> c_int {
        match self {
            LatencyMode::Live => 0,
            LatencyMode::Studio => 1,
        }
    }
}

/// Safe Rust wrapper around the vendored C++ Signalsmith Stretch engine (48 kHz mono).
///
/// Supports `LatencyMode::Live` (2048/512, ~42.7 ms) and `LatencyMode::Studio` (~100 ms),
/// smooth parameter gliding to eliminate zipper/click artifacts, and dry/wet mix.
pub struct PitchFormantNode {
    raw: NonNull<VoxlabStretch>,
    sample_rate: f32,
    latency_mode: LatencyMode,
    tonality_limit: f32,
    target_pitch_semitones: f32,
    current_pitch_semitones: f32,
    target_formant_semitones: f32,
    current_formant_semitones: f32,
    preserve_formants: bool,
    mix: f32,
    applied_pitch: f32,
    applied_formant: f32,
    applied_preserve: bool,
    input_scratch: [f32; DSP_BLOCK_SIZE],
    wet_scratch: [f32; DSP_BLOCK_SIZE],
}

// SAFETY: `PitchFormantNode` exclusively owns the underlying C++ `VoxlabStretch` instance
// and never shares pointers concurrently across threads.
unsafe impl Send for PitchFormantNode {}

impl Drop for PitchFormantNode {
    fn drop(&mut self) {
        unsafe {
            voxlab_stretch_destroy(self.raw.as_ptr());
        }
    }
}

impl PitchFormantNode {
    /// Creates a new 48 kHz mono `PitchFormantNode` in `LatencyMode::Live` (recommended default).
    pub fn new_48khz_mono() -> Result<Self, String> {
        Self::new_with_mode(ENGINE_SAMPLE_RATE as f32, LatencyMode::Live)
    }

    pub fn new_with_mode(sample_rate: f32, latency_mode: LatencyMode) -> Result<Self, String> {
        let ptr = unsafe {
            voxlab_stretch_create_mode(1, sample_rate, latency_mode.as_ffi_int())
        };
        let raw = NonNull::new(ptr).ok_or_else(|| {
            "Impossible d'allouer le moteur C++ Signalsmith Stretch.".to_string()
        })?;

        let tonality_limit = (8000.0 / sample_rate).clamp(0.05, 0.45);

        let mut node = Self {
            raw,
            sample_rate,
            latency_mode,
            tonality_limit,
            target_pitch_semitones: 0.0,
            current_pitch_semitones: 0.0,
            target_formant_semitones: 0.0,
            current_formant_semitones: 0.0,
            preserve_formants: true,
            mix: 1.0,
            applied_pitch: f32::NAN,
            applied_formant: f32::NAN,
            applied_preserve: true,
            input_scratch: [0.0; DSP_BLOCK_SIZE],
            wet_scratch: [0.0; DSP_BLOCK_SIZE],
        };
        node.apply_ffi_params(true);
        Ok(node)
    }

    pub fn latency_mode(&self) -> LatencyMode {
        self.latency_mode
    }

    /// Reconfigures latency mode safely on the DSP thread (never inside WASAPI callback).
    pub fn set_latency_mode(&mut self, mode: LatencyMode) {
        if mode == self.latency_mode {
            return;
        }
        self.latency_mode = mode;
        unsafe {
            voxlab_stretch_configure_mode(
                self.raw.as_ptr(),
                1,
                self.sample_rate,
                mode.as_ffi_int(),
            );
        }
        self.apply_ffi_params(true);
    }

    pub fn set_mix(&mut self, mix: f32) {
        self.mix = if mix.is_finite() {
            mix.clamp(0.0, 1.0)
        } else {
            1.0
        };
    }

    /// Updates target pitch/formant parameters. Actual DSP values smoothly glide across blocks.
    pub fn set_params(
        &mut self,
        pitch_semitones: f32,
        formant_semitones: f32,
        preserve_formants: bool,
    ) {
        self.target_pitch_semitones = if pitch_semitones.is_finite() {
            pitch_semitones.clamp(PITCH_MIN_SEMITONES, PITCH_MAX_SEMITONES)
        } else {
            0.0
        };
        self.target_formant_semitones = if formant_semitones.is_finite() {
            formant_semitones.clamp(FORMANT_MIN_SEMITONES, FORMANT_MAX_SEMITONES)
        } else {
            0.0
        };
        self.preserve_formants = preserve_formants;
    }

    /// Immediately applies target parameters without smoothing (useful on engine start/reset).
    pub fn set_params_immediate(
        &mut self,
        pitch_semitones: f32,
        formant_semitones: f32,
        preserve_formants: bool,
    ) {
        self.set_params(pitch_semitones, formant_semitones, preserve_formants);
        self.current_pitch_semitones = self.target_pitch_semitones;
        self.current_formant_semitones = self.target_formant_semitones;
        self.apply_ffi_params(true);
    }

    pub fn reset(&mut self) {
        unsafe {
            voxlab_stretch_reset(self.raw.as_ptr());
        }
    }

    pub fn input_latency_samples(&self) -> usize {
        unsafe { voxlab_stretch_input_latency(self.raw.as_ptr()).max(0) as usize }
    }

    pub fn output_latency_samples(&self) -> usize {
        unsafe { voxlab_stretch_output_latency(self.raw.as_ptr()).max(0) as usize }
    }

    /// Returns the true total Signalsmith algorithmic latency (`inputLatency + outputLatency`).
    pub fn latency_samples(&self) -> usize {
        self.input_latency_samples() + self.output_latency_samples()
    }

    pub fn latency_ms(&self) -> f32 {
        (self.latency_samples() as f32 * 1000.0) / self.sample_rate
    }

    #[inline]
    fn smooth_toward(current: f32, target: f32, alpha: f32) -> f32 {
        let diff = target - current;
        if diff.abs() < 0.005 {
            target
        } else {
            current + diff * alpha
        }
    }

    fn apply_ffi_params(&mut self, force: bool) {
        if force || (self.current_pitch_semitones - self.applied_pitch).abs() > 1e-4 {
            unsafe {
                voxlab_stretch_set_transpose_semitones(
                    self.raw.as_ptr(),
                    self.current_pitch_semitones,
                    self.tonality_limit,
                );
            }
            self.applied_pitch = self.current_pitch_semitones;
        }

        if force
            || (self.current_formant_semitones - self.applied_formant).abs() > 1e-4
            || self.preserve_formants != self.applied_preserve
        {
            unsafe {
                voxlab_stretch_set_formant_semitones(
                    self.raw.as_ptr(),
                    self.current_formant_semitones,
                    if self.preserve_formants { 1 } else { 0 },
                );
            }
            self.applied_formant = self.current_formant_semitones;
            self.applied_preserve = self.preserve_formants;
        }
    }

    /// Processes a mono audio block (allocation-free). `input` and `output` must have equal length.
    pub fn process_block(&mut self, input: &[f32], output: &mut [f32]) {
        let len = input.len().min(output.len());
        if len == 0 {
            return;
        }

        let block_sec = len as f32 / self.sample_rate;
        let alpha = 1.0 - (-block_sec / 0.025).exp();
        self.current_pitch_semitones =
            Self::smooth_toward(self.current_pitch_semitones, self.target_pitch_semitones, alpha);
        self.current_formant_semitones = Self::smooth_toward(
            self.current_formant_semitones,
            self.target_formant_semitones,
            alpha,
        );
        self.apply_ffi_params(false);

        if len <= DSP_BLOCK_SIZE {
            for i in 0..len {
                let s = input[i];
                self.input_scratch[i] = if s.is_finite() { s } else { 0.0 };
            }
            unsafe {
                voxlab_stretch_process_mono(
                    self.raw.as_ptr(),
                    self.input_scratch.as_ptr(),
                    self.wet_scratch.as_mut_ptr(),
                    len as c_int,
                );
            }
            let wet = self.mix;
            let dry = 1.0 - wet;
            for i in 0..len {
                let w = if self.wet_scratch[i].is_finite() {
                    self.wet_scratch[i]
                } else {
                    0.0
                };
                output[i] = self.input_scratch[i] * dry + w * wet;
            }
        } else {
            unsafe {
                voxlab_stretch_process_mono(
                    self.raw.as_ptr(),
                    input.as_ptr(),
                    output.as_mut_ptr(),
                    len as c_int,
                );
            }
            let wet = self.mix;
            let dry = 1.0 - wet;
            for i in 0..len {
                let w = if output[i].is_finite() { output[i] } else { 0.0 };
                let d = if input[i].is_finite() { input[i] } else { 0.0 };
                output[i] = d * dry + w * wet;
            }
        }
    }

    /// Convenience in-place block processing for modular DSP Rack (zero heap allocation).
    pub fn process_in_place(&mut self, buf: &mut [f32; DSP_BLOCK_SIZE]) {
        for i in 0..DSP_BLOCK_SIZE {
            let s = buf[i];
            self.input_scratch[i] = if s.is_finite() { s } else { 0.0 };
        }
        let block_sec = DSP_BLOCK_SIZE as f32 / self.sample_rate;
        let alpha = 1.0 - (-block_sec / 0.025).exp();
        self.current_pitch_semitones =
            Self::smooth_toward(self.current_pitch_semitones, self.target_pitch_semitones, alpha);
        self.current_formant_semitones = Self::smooth_toward(
            self.current_formant_semitones,
            self.target_formant_semitones,
            alpha,
        );
        self.apply_ffi_params(false);

        unsafe {
            voxlab_stretch_process_mono(
                self.raw.as_ptr(),
                self.input_scratch.as_ptr(),
                self.wet_scratch.as_mut_ptr(),
                DSP_BLOCK_SIZE as c_int,
            );
        }

        let wet = self.mix;
        let dry = 1.0 - wet;
        for i in 0..DSP_BLOCK_SIZE {
            let w = if self.wet_scratch[i].is_finite() {
                self.wet_scratch[i]
            } else {
                0.0
            };
            buf[i] = self.input_scratch[i] * dry + w * wet;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f32::consts::TAU;

    fn run_tone_test(
        mode: LatencyMode,
        pitch: f32,
        formant: f32,
        preserve_formants: bool,
        harmonic_voice: bool,
    ) {
        let mut node = PitchFormantNode::new_with_mode(ENGINE_SAMPLE_RATE as f32, mode)
            .expect("Failed to create PitchFormantNode");
        node.set_params_immediate(pitch, formant, preserve_formants);

        let latency = node.latency_samples();
        assert!(latency > 0, "Expected non-zero algorithmic latency");
        assert_eq!(
            latency,
            node.input_latency_samples() + node.output_latency_samples()
        );

        let mut input = [0.0f32; DSP_BLOCK_SIZE];
        let mut output = [0.0f32; DSP_BLOCK_SIZE];
        let mut phase = 0usize;

        let mut steady_energy = 0.0f64;
        let mut steady_count = 0usize;
        let mut max_abs = 0.0f32;

        for block_idx in 0..60 {
            for sample in &mut input {
                let t = (phase as f32) / ENGINE_SAMPLE_RATE as f32;
                *sample = if harmonic_voice {
                    0.22 * (TAU * 180.0 * t).sin()
                        + 0.16 * (TAU * 360.0 * t).sin()
                        + 0.12 * (TAU * 540.0 * t).sin()
                        + 0.08 * (TAU * 720.0 * t).sin()
                } else {
                    0.4 * (TAU * 440.0 * t).sin()
                };
                phase += 1;
            }
            node.process_block(&input, &mut output);

            for &s in &output {
                assert!(
                    s.is_finite(),
                    "Non-finite output sample at block {block_idx} (mode={mode:?}, pitch={pitch})"
                );
                max_abs = max_abs.max(s.abs());
                if block_idx >= 25 {
                    steady_energy += (s as f64) * (s as f64);
                    steady_count += 1;
                }
            }
        }

        let rms = (steady_energy / steady_count as f64).sqrt();
        assert!(
            rms > 0.08 && rms < 0.65,
            "Unexpected steady-state RMS {rms:.4} for mode={mode:?}, pitch={pitch}, formant={formant}"
        );
        assert!(
            max_abs < 1.5,
            "Output peak exploded ({max_abs:.4}) for mode={mode:?}, pitch={pitch}"
        );
    }

    #[test]
    fn live_latency_is_strictly_lower_than_studio_latency() {
        let mut node = PitchFormantNode::new_with_mode(ENGINE_SAMPLE_RATE as f32, LatencyMode::Live)
            .expect("Failed to create Live node");
        let live_samples = node.latency_samples();
        let live_ms = node.latency_ms();

        node.set_latency_mode(LatencyMode::Studio);
        let studio_samples = node.latency_samples();
        let studio_ms = node.latency_ms();

        assert!(
            live_samples < studio_samples,
            "Live latency ({live_samples} samples / {live_ms:.1} ms) must be strictly lower than Studio ({studio_samples} samples / {studio_ms:.1} ms)"
        );
        assert!(
            live_ms <= 50.0,
            "Live internal Signalsmith latency should stay <= 50 ms, got {live_ms:.1} ms"
        );
        assert!(
            studio_ms >= 80.0,
            "Studio internal Signalsmith latency should be ~100 ms, got {studio_ms:.1} ms"
        );
    }

    #[test]
    fn pitch_formant_sine_wave_coherence_and_no_nan() {
        for mode in [LatencyMode::Live, LatencyMode::Studio] {
            run_tone_test(mode, 0.0, 0.0, true, false);
            run_tone_test(mode, 7.0, 0.0, false, false);
            run_tone_test(mode, -12.0, -3.0, true, true);
            run_tone_test(mode, 12.0, 4.0, true, true);
        }
    }

    #[test]
    fn pitch_formant_dynamic_parameter_sweep_remains_finite() {
        let mut node = PitchFormantNode::new_48khz_mono().expect("Failed to create PitchFormantNode");
        let mut input = [0.0f32; DSP_BLOCK_SIZE];
        let mut output = [0.0f32; DSP_BLOCK_SIZE];
        let mut phase = 0usize;

        for block_idx in 0..50 {
            let t = block_idx as f32 / 49.0;
            let target_pitch = -24.0 + 48.0 * t;
            let target_formant = -12.0 + 24.0 * t;
            node.set_params(target_pitch, target_formant, block_idx % 2 == 0);

            for sample in &mut input {
                *sample = 0.35 * (TAU * 220.0 * (phase as f32) / ENGINE_SAMPLE_RATE as f32).sin();
                phase += 1;
            }
            node.process_block(&input, &mut output);

            for &s in &output {
                assert!(s.is_finite(), "Non-finite sample during sweep at block {block_idx}");
                assert!(s.abs() < 2.0, "Unbounded amplitude {s} during sweep");
            }
        }
    }
}
