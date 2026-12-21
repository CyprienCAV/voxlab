/// Allocation-free streaming cubic Hermite resampler for adapting non-48 kHz devices
/// (e.g., 44.1 kHz or 96 kHz WASAPI endpoints) to/from the fixed 48 kHz DSP core.
///
/// When `in_rate == out_rate`, operates as a zero-overhead identity passthrough.
pub struct StreamResampler {
    in_rate: u32,
    out_rate: u32,
    step: f64,
    phase: f64,
    history: [f32; 4],
    primed: usize,
}

impl StreamResampler {
    pub fn new(in_rate: u32, out_rate: u32) -> Self {
        let safe_in = in_rate.max(8_000);
        let safe_out = out_rate.max(8_000);
        Self {
            in_rate: safe_in,
            out_rate: safe_out,
            step: safe_in as f64 / safe_out as f64,
            phase: 0.0,
            history: [0.0; 4],
            primed: 0,
        }
    }

    #[inline]
    pub fn is_passthrough(&self) -> bool {
        self.in_rate == self.out_rate
    }

    pub fn reset(&mut self) {
        self.phase = 0.0;
        self.history = [0.0; 4];
        self.primed = 0;
    }

    #[inline]
    fn hermite(y0: f32, y1: f32, y2: f32, y3: f32, t: f32) -> f32 {
        let c0 = y1;
        let c1 = 0.5 * (y2 - y0);
        let c2 = y0 - 2.5 * y1 + 2.0 * y2 - 0.5 * y3;
        let c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
        ((c3 * t + c2) * t + c1) * t + c0
    }

    #[inline]
    fn push_history(&mut self, sample: f32) {
        let safe = if sample.is_finite() { sample } else { 0.0 };
        self.history[0] = self.history[1];
        self.history[1] = self.history[2];
        self.history[2] = self.history[3];
        self.history[3] = safe;
        if self.primed < 4 {
            self.primed += 1;
        }
    }

    /// Push-mode resampling (ideal for capture callbacks pushing into an `rtrb::Producer`).
    #[inline]
    pub fn push_sample<F: FnMut(f32)>(&mut self, input_sample: f32, mut emit: F) {
        if self.is_passthrough() {
            emit(if input_sample.is_finite() {
                input_sample
            } else {
                0.0
            });
            return;
        }

        self.push_history(input_sample);
        if self.primed < 4 {
            return;
        }

        // Emit all output samples whose fractional input index falls within [0, 1).
        while self.phase < 1.0 {
            let y = Self::hermite(
                self.history[0],
                self.history[1],
                self.history[2],
                self.history[3],
                self.phase as f32,
            );
            emit(y.clamp(-1.5, 1.5));
            self.phase += self.step;
        }
        self.phase -= 1.0;
    }

    /// Pull-mode resampling (ideal for playback callbacks pulling from an `rtrb::Consumer`).
    /// Returns `None` only if the input source underruns.
    #[inline]
    pub fn pull_sample<F: FnMut() -> Option<f32>>(&mut self, mut pull_input: F) -> Option<f32> {
        if self.is_passthrough() {
            return pull_input().map(|s| if s.is_finite() { s } else { 0.0 });
        }

        while self.primed < 4 {
            let next = pull_input()?;
            self.push_history(next);
        }

        while self.phase >= 1.0 {
            let next = pull_input()?;
            self.push_history(next);
            self.phase -= 1.0;
        }

        let out = Self::hermite(
            self.history[0],
            self.history[1],
            self.history[2],
            self.history[3],
            self.phase as f32,
        );
        self.phase += self.step;
        Some(out.clamp(-1.5, 1.5))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::VecDeque;
    use std::f32::consts::TAU;

    #[test]
    fn resampler_44100_to_48000_to_44100_preserves_ratio_and_stability() {
        let mut up = StreamResampler::new(44_100, 48_000);
        let mut down = StreamResampler::new(48_000, 44_100);
        assert!(!up.is_passthrough());

        let mut mid = VecDeque::new();
        for i in 0..4_410 {
            let s = 0.5 * (TAU * 440.0 * (i as f32) / 44_100.0).sin();
            up.push_sample(s, |y| mid.push_back(y));
        }

        // 0.1 s at 44.1 kHz -> ~4800 samples at 48 kHz
        assert!(
            (mid.len() as i32 - 4_800).abs() <= 10,
            "Unexpected upsampled length: {}",
            mid.len()
        );

        let mut recovered = Vec::new();
        while let Some(y) = down.pull_sample(|| mid.pop_front()) {
            assert!(y.is_finite());
            recovered.push(y);
        }

        assert!(
            (recovered.len() as i32 - 4_410).abs() <= 12,
            "Unexpected roundtrip length: {}",
            recovered.len()
        );
        let rms = (recovered.iter().map(|s| s * s).sum::<f32>() / recovered.len() as f32).sqrt();
        assert!(rms > 0.30 && rms < 0.40, "Unexpected roundtrip RMS: {rms:.4}");
    }
}
