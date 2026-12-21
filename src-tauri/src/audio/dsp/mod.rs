pub mod clean_mic;
pub mod convolver;
pub mod effects;
pub mod harmonizer;
pub mod pitch_formant;
pub mod rack;
pub mod resampler;
pub mod vocal_trigger;

pub use pitch_formant::LatencyMode;

pub const ENGINE_SAMPLE_RATE: u32 = 48_000;
pub const DSP_BLOCK_SIZE: usize = 480; // 10 ms at 48 kHz (exact RNNoise frame size)

#[inline]
pub fn db_to_linear(db: f32) -> f32 {
    10.0f32.powf(db / 20.0)
}

#[inline]
pub fn linear_to_dbfs(linear: f32) -> f32 {
    if !linear.is_finite() || linear <= 1.584_893_2e-5 {
        -96.0
    } else {
        (20.0 * linear.log10()).clamp(-96.0, 0.0)
    }
}

#[inline]
pub fn measure_block_levels(samples: &[f32]) -> (f32, f32, f32, f32) {
    if samples.is_empty() {
        return (-96.0, -96.0, 0.0, 0.0);
    }
    let mut sum_sq = 0.0f32;
    let mut peak = 0.0f32;
    for &sample in samples {
        let s = if sample.is_finite() { sample } else { 0.0 };
        let abs_s = s.abs();
        if abs_s > peak {
            peak = abs_s;
        }
        sum_sq += s * s;
    }
    let rms = (sum_sq / samples.len() as f32).sqrt().clamp(0.0, 1.0);
    let peak_clamped = peak.clamp(0.0, 1.0);
    (
        linear_to_dbfs(rms),
        linear_to_dbfs(peak_clamped),
        rms,
        peak_clamped,
    )
}
