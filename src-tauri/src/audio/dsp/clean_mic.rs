use super::{db_to_linear, DSP_BLOCK_SIZE, ENGINE_SAMPLE_RATE};
use nnnoiseless::DenoiseState;
use serde::{Deserialize, Serialize};
use std::f32::consts::PI;

pub const GAIN_MIN_DB: f32 = -12.0;
pub const GAIN_MAX_DB: f32 = 24.0;
pub const GATE_MIN_DB: f32 = -60.0;
pub const GATE_MAX_DB: f32 = -15.0;
/// Safety limiter ceiling: -1.0 dBFS ≈ 0.89125094 linear.
pub const LIMITER_CEILING_LINEAR: f32 = 0.891_250_94;

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CleanMicParams {
    pub input_gain_db: f32,
    pub hpf_enabled: bool,
    pub rnnoise_enabled: bool,
    pub gate_enabled: bool,
    pub gate_threshold_db: f32,
    pub limiter_enabled: bool,
}

impl Default for CleanMicParams {
    fn default() -> Self {
        Self {
            input_gain_db: 0.0,
            hpf_enabled: true,
            rnnoise_enabled: true,
            gate_enabled: false,
            gate_threshold_db: -42.0,
            limiter_enabled: true,
        }
    }
}

impl CleanMicParams {
    pub fn sanitized(mut self) -> Self {
        self.input_gain_db = if self.input_gain_db.is_finite() {
            self.input_gain_db.clamp(GAIN_MIN_DB, GAIN_MAX_DB)
        } else {
            0.0
        };
        self.gate_threshold_db = if self.gate_threshold_db.is_finite() {
            self.gate_threshold_db.clamp(GATE_MIN_DB, GATE_MAX_DB)
        } else {
            -42.0
        };
        self
    }
}

/// 2nd-order Butterworth High-Pass Biquad Filter (Direct Form II Transposed).
struct HighPassBiquad {
    b0: f32,
    b1: f32,
    b2: f32,
    a1: f32,
    a2: f32,
    z1: f32,
    z2: f32,
}

impl HighPassBiquad {
    fn new_butterworth(cutoff_hz: f32, sample_rate: f32) -> Self {
        let w0 = 2.0 * PI * cutoff_hz / sample_rate;
        let cos_w0 = w0.cos();
        let sin_w0 = w0.sin();
        let q = std::f32::consts::FRAC_1_SQRT_2; // 0.7071 Butterworth Q
        let alpha = sin_w0 / (2.0 * q);
        let a0 = 1.0 + alpha;

        Self {
            b0: ((1.0 + cos_w0) * 0.5) / a0,
            b1: (-(1.0 + cos_w0)) / a0,
            b2: ((1.0 + cos_w0) * 0.5) / a0,
            a1: (-2.0 * cos_w0) / a0,
            a2: (1.0 - alpha) / a0,
            z1: 0.0,
            z2: 0.0,
        }
    }

    #[inline]
    fn process_sample(&mut self, x: f32) -> f32 {
        let y = self.b0 * x + self.z1;
        let next_z1 = self.b1 * x - self.a1 * y + self.z2;
        let next_z2 = self.b2 * x - self.a2 * y;

        // Flush tiny denormals to zero to avoid x86 FPU slowdowns on silence.
        self.z1 = if next_z1.abs() < 1e-24 { 0.0 } else { next_z1 };
        self.z2 = if next_z2.abs() < 1e-24 { 0.0 } else { next_z2 };
        y
    }

    fn reset(&mut self) {
        self.z1 = 0.0;
        self.z2 = 0.0;
    }
}

/// Smooth vocal noise gate with 3 dB hysteresis and hold time to prevent chatter.
struct NoiseGate {
    envelope: f32,
    gain: f32,
    is_open: bool,
    hold_counter: usize,
    hold_samples: usize,
    env_attack: f32,
    env_release: f32,
    gain_attack: f32,
    gain_release: f32,
}

impl NoiseGate {
    fn new(sample_rate: f32) -> Self {
        Self {
            envelope: 0.0,
            gain: 0.0,
            is_open: false,
            hold_counter: 0,
            hold_samples: (sample_rate * 0.065) as usize, // 65 ms hold
            env_attack: 1.0 - (-1.0 / (sample_rate * 0.003)).exp(),
            env_release: 1.0 - (-1.0 / (sample_rate * 0.080)).exp(),
            gain_attack: 1.0 - (-1.0 / (sample_rate * 0.004)).exp(),
            gain_release: 1.0 - (-1.0 / (sample_rate * 0.110)).exp(),
        }
    }

    #[inline]
    fn process_block(&mut self, buf: &mut [f32; DSP_BLOCK_SIZE], threshold_db: f32) -> bool {
        let open_thresh = db_to_linear(threshold_db);
        let close_thresh = db_to_linear((threshold_db - 3.0).max(-72.0));

        for sample in buf.iter_mut() {
            let level = sample.abs();
            let env_coeff = if level > self.envelope {
                self.env_attack
            } else {
                self.env_release
            };
            self.envelope += (level - self.envelope) * env_coeff;
            if self.envelope < 1e-12 {
                self.envelope = 0.0;
            }

            if self.envelope >= open_thresh {
                self.is_open = true;
                self.hold_counter = self.hold_samples;
            } else if self.is_open {
                if self.envelope >= close_thresh {
                    self.hold_counter = self.hold_samples;
                } else if self.hold_counter > 0 {
                    self.hold_counter -= 1;
                } else {
                    self.is_open = false;
                }
            }

            let target_gain = if self.is_open { 1.0 } else { 0.0 };
            let gain_coeff = if target_gain > self.gain {
                self.gain_attack
            } else {
                self.gain_release
            };
            self.gain += (target_gain - self.gain) * gain_coeff;
            if self.gain < 1e-6 && !self.is_open {
                self.gain = 0.0;
            }
            *sample *= self.gain;
        }

        self.is_open
    }

    fn reset(&mut self) {
        self.envelope = 0.0;
        self.gain = 1.0;
        self.is_open = true;
        self.hold_counter = 0;
    }
}

/// Vocal soft compressor + brickwall -1.0 dBFS safety limiter to prevent screaming distortion.
struct SafetyLimiter {
    gain_reduction: f32,
    attack_coeff: f32,
    release_coeff: f32,
}

impl SafetyLimiter {
    fn new(sample_rate: f32) -> Self {
        Self {
            gain_reduction: 1.0,
            attack_coeff: 1.0 - (-1.0 / (sample_rate * 0.0005)).exp(), // 0.5 ms fast attack
            release_coeff: 1.0 - (-1.0 / (sample_rate * 0.065)).exp(), // 65 ms musical release
        }
    }

    #[inline]
    fn process_block(&mut self, buf: &mut [f32; DSP_BLOCK_SIZE]) {
        // Gentle leveling knee above -10 dBFS (~0.316), strict brickwall at -1.0 dBFS (0.89125).
        const COMP_THRESHOLD: f32 = 0.316_227_76;
        const COMP_RATIO: f32 = 2.5;
        const CEILING: f32 = LIMITER_CEILING_LINEAR;

        for sample in buf.iter_mut() {
            let x = if sample.is_finite() { *sample } else { 0.0 };
            let abs_x = x.abs();

            let mut desired_gain = 1.0f32;
            if abs_x > COMP_THRESHOLD {
                // Soft vocal compression above -10 dBFS.
                let over_ratio = abs_x / COMP_THRESHOLD;
                let compressed = COMP_THRESHOLD * over_ratio.powf(1.0 / COMP_RATIO);
                desired_gain = (compressed / abs_x).min(1.0);
            }

            let projected = abs_x * desired_gain;
            if projected > CEILING * 0.96 {
                desired_gain = desired_gain.min((CEILING * 0.96) / abs_x.max(1e-9));
            }

            let coeff = if desired_gain < self.gain_reduction {
                self.attack_coeff
            } else {
                self.release_coeff
            };
            self.gain_reduction += (desired_gain - self.gain_reduction) * coeff;

            let mut y = x * self.gain_reduction;

            // Final transparent tanh safety saturation guaranteeing strict <= -1.0 dBFS ceiling.
            if y.abs() > CEILING * 0.92 {
                let norm = y / CEILING;
                y = CEILING * norm.tanh();
            }
            *sample = y.clamp(-CEILING, CEILING);
        }
    }

    fn reset(&mut self) {
        self.gain_reduction = 1.0;
    }
}

/// Complete allocation-free 48 kHz / 480-sample Clean Mic DSP chain:
/// 1. Input Gain (-12..+24 dB, smoothed)
/// 2. 80 Hz Butterworth High-Pass Filter (optional)
/// 3. RNNoise CPU AI Noise Suppression via `nnnoiseless` (optional)
/// 4. Noise Gate with hysteresis & live `gate_open` state (optional)
/// 5. Compressor / -1.0 dBFS Safety Limiter (optional)
pub struct CleanMicChain {
    params: CleanMicParams,
    gain_smoothed: f32,
    gain_coeff: f32,
    hpf: HighPassBiquad,
    was_hpf_enabled: bool,
    rnnoise: Box<DenoiseState<'static>>,
    rnnoise_in: [f32; DSP_BLOCK_SIZE],
    rnnoise_out: [f32; DSP_BLOCK_SIZE],
    gate: NoiseGate,
    limiter: SafetyLimiter,
    gate_open: bool,
}

impl CleanMicChain {
    pub fn new(initial_params: CleanMicParams) -> Self {
        let params = initial_params.sanitized();
        let sr = ENGINE_SAMPLE_RATE as f32;
        Self {
            gain_smoothed: db_to_linear(params.input_gain_db),
            gain_coeff: 1.0 - (-1.0 / (sr * 0.005)).exp(), // 5 ms gain smoothing
            hpf: HighPassBiquad::new_butterworth(80.0, sr),
            was_hpf_enabled: params.hpf_enabled,
            rnnoise: DenoiseState::new(),
            rnnoise_in: [0.0; DSP_BLOCK_SIZE],
            rnnoise_out: [0.0; DSP_BLOCK_SIZE],
            gate: NoiseGate::new(sr),
            limiter: SafetyLimiter::new(sr),
            gate_open: true,
            params,
        }
    }

    pub fn set_params(&mut self, params: CleanMicParams) {
        let sanitized = params.sanitized();
        if sanitized.hpf_enabled && !self.was_hpf_enabled {
            self.hpf.reset();
        }
        self.was_hpf_enabled = sanitized.hpf_enabled;
        self.params = sanitized;
    }

    pub fn params(&self) -> CleanMicParams {
        self.params
    }

    pub fn gate_open(&self) -> bool {
        self.gate_open
    }

    /// Algorithmic latency introduced by Clean Mic (480 samples / 10 ms when RNNoise is active).
    pub fn latency_samples(&self) -> usize {
        if self.params.rnnoise_enabled {
            DenoiseState::FRAME_SIZE
        } else {
            0
        }
    }

    pub fn reset(&mut self) {
        self.hpf.reset();
        self.gate.reset();
        self.limiter.reset();
        self.gate_open = true;
    }

    /// Processes a 480-sample (10 ms @ 48 kHz) mono block in-place with zero heap allocations.
    /// Returns whether the noise gate is currently open.
    pub fn process_block(&mut self, buf: &mut [f32; DSP_BLOCK_SIZE]) -> bool {
        // 1. Smoothed Input Gain (-12 dB .. +24 dB)
        let target_gain = db_to_linear(self.params.input_gain_db);
        for sample in buf.iter_mut() {
            let x = if sample.is_finite() { *sample } else { 0.0 };
            self.gain_smoothed += (target_gain - self.gain_smoothed) * self.gain_coeff;
            *sample = x * self.gain_smoothed;
        }

        // 2. High-Pass Filter (80 Hz Butterworth)
        if self.params.hpf_enabled {
            for sample in buf.iter_mut() {
                *sample = self.hpf.process_sample(*sample);
            }
        }

        // 3. RNNoise AI CPU Noise Suppression (`nnnoiseless` expects 16-bit PCM float range ±32768)
        if self.params.rnnoise_enabled {
            for i in 0..DSP_BLOCK_SIZE {
                self.rnnoise_in[i] = (buf[i] * 32_768.0).clamp(-32_768.0, 32_767.0);
            }
            let _vad = self
                .rnnoise
                .process_frame(&mut self.rnnoise_out, &self.rnnoise_in);
            for i in 0..DSP_BLOCK_SIZE {
                let y = self.rnnoise_out[i] * (1.0 / 32_768.0);
                buf[i] = if y.is_finite() { y } else { 0.0 };
            }
        }

        // 4. Noise Gate (-60 dB .. -15 dB)
        if self.params.gate_enabled {
            self.gate_open = self.gate.process_block(buf, self.params.gate_threshold_db);
        } else {
            self.gate_open = true;
        }

        // 5. Compressor / Safety Limiter (-1.0 dBFS ceiling)
        if self.params.limiter_enabled {
            self.limiter.process_block(buf);
        }

        self.gate_open
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f32::consts::TAU;

    fn rms_of(buf: &[f32]) -> f32 {
        let sum_sq: f32 = buf.iter().map(|s| s * s).sum();
        (sum_sq / buf.len() as f32).sqrt()
    }

    #[test]
    fn hpf_attenuates_sub_bass_rumble_and_preserves_voice() {
        let params = CleanMicParams {
            input_gain_db: 0.0,
            hpf_enabled: true,
            rnnoise_enabled: false,
            gate_enabled: false,
            limiter_enabled: false,
            ..Default::default()
        };

        let mut chain_low = CleanMicChain::new(params);
        let mut chain_voice = CleanMicChain::new(params);
        let mut buf_low = [0.0f32; DSP_BLOCK_SIZE];
        let mut buf_voice = [0.0f32; DSP_BLOCK_SIZE];
        let mut phase = 0usize;

        for _ in 0..20 {
            for i in 0..DSP_BLOCK_SIZE {
                let t = phase as f32 / ENGINE_SAMPLE_RATE as f32;
                buf_low[i] = 0.5 * (TAU * 25.0 * t).sin();
                buf_voice[i] = 0.5 * (TAU * 1000.0 * t).sin();
                phase += 1;
            }
            chain_low.process_block(&mut buf_low);
            chain_voice.process_block(&mut buf_voice);
        }

        let rms_low = rms_of(&buf_low);
        let rms_voice = rms_of(&buf_voice);
        assert!(rms_low < 0.08, "25 Hz rumble should be heavily attenuated (got {rms_low:.4})");
        assert!(rms_voice > 0.30, "1 kHz voice signal should pass cleanly (got {rms_voice:.4})");
    }

    #[test]
    fn rnnoise_processes_480_sample_frames_cleanly_without_muting_voice() {
        let params = CleanMicParams {
            input_gain_db: 0.0,
            hpf_enabled: false,
            rnnoise_enabled: true,
            gate_enabled: false,
            limiter_enabled: false,
            ..Default::default()
        };
        let mut chain = CleanMicChain::new(params);
        assert_eq!(chain.latency_samples(), 480);

        let mut buf = [0.0f32; DSP_BLOCK_SIZE];
        let mut phase = 0usize;
        let mut final_rms = 0.0f32;

        for block in 0..30 {
            for i in 0..DSP_BLOCK_SIZE {
                let t = phase as f32 / ENGINE_SAMPLE_RATE as f32;
                // Speech-like harmonic stack (180 Hz + 360 Hz + 540 Hz)
                buf[i] = 0.20 * (TAU * 180.0 * t).sin()
                    + 0.12 * (TAU * 360.0 * t).sin()
                    + 0.08 * (TAU * 540.0 * t).sin();
                phase += 1;
            }
            chain.process_block(&mut buf);
            for &s in &buf {
                assert!(s.is_finite(), "RNNoise produced non-finite value at block {block}");
            }
            if block == 29 {
                final_rms = rms_of(&buf);
            }
        }

        assert!(
            final_rms > 0.05,
            "RNNoise muted vocal-level signal (possible 32768 scaling bug): rms={final_rms:.5}"
        );
    }

    #[test]
    fn noise_gate_opens_on_voice_and_closes_on_silence() {
        let params = CleanMicParams {
            input_gain_db: 0.0,
            hpf_enabled: false,
            rnnoise_enabled: false,
            gate_enabled: true,
            gate_threshold_db: -30.0,
            limiter_enabled: false,
        };
        let mut chain = CleanMicChain::new(params);
        let mut buf = [0.0f32; DSP_BLOCK_SIZE];

        // Feed 25 blocks (250 ms) of silence -> gate should close
        let mut open = true;
        for _ in 0..25 {
            buf.fill(0.0001);
            open = chain.process_block(&mut buf);
        }
        assert!(!open, "Noise gate should close during silence");

        // Feed loud voice signal (-12 dBFS) -> gate should open immediately
        let mut phase = 0usize;
        for _ in 0..5 {
            for s in &mut buf {
                *s = 0.25 * (TAU * 300.0 * (phase as f32) / ENGINE_SAMPLE_RATE as f32).sin();
                phase += 1;
            }
            open = chain.process_block(&mut buf);
        }
        assert!(open, "Noise gate should open on voice signal above threshold");
    }

    #[test]
    fn safety_limiter_clamps_scream_below_minus_1_dbfs() {
        let params = CleanMicParams {
            input_gain_db: 18.0, // heavy boost simulating screaming in-game
            hpf_enabled: false,
            rnnoise_enabled: false,
            gate_enabled: false,
            limiter_enabled: true,
            ..Default::default()
        };
        let mut chain = CleanMicChain::new(params);
        let mut buf = [0.0f32; DSP_BLOCK_SIZE];
        let mut phase = 0usize;

        for _ in 0..10 {
            for s in &mut buf {
                *s = 0.9 * (TAU * 500.0 * (phase as f32) / ENGINE_SAMPLE_RATE as f32).sin();
                phase += 1;
            }
            chain.process_block(&mut buf);
            for &s in &buf {
                assert!(s.is_finite());
                assert!(
                    s.abs() <= LIMITER_CEILING_LINEAR + 1e-4,
                    "Limiter exceeded -1.0 dBFS ceiling: {s}"
                );
            }
        }
    }
}
