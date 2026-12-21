use super::effects::{Biquad, FastRng};
use super::resampler::StreamResampler;
use super::{DSP_BLOCK_SIZE, ENGINE_SAMPLE_RATE};
use realfft::{ComplexToReal, RealFftPlanner, RealToComplex};
use rustfft::num_complex::Complex;
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::Arc;

const SR: f32 = ENGINE_SAMPLE_RATE as f32;
const PART_SIZE: usize = 512;
const FFT_SIZE: usize = PART_SIZE * 2; // 1024-point real FFT
const FREQ_BINS: usize = FFT_SIZE / 2 + 1; // 513 bins
const MAX_IR_SAMPLES: usize = ENGINE_SAMPLE_RATE as usize * 2; // Cap at 2.0 s for low CPU

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum IrPreset {
    #[default]
    TinySpeaker,
    Megaphone,
    Helmet,
    Cave,
    LargeHall,
    Custom,
}

/// Generates a deterministic, lightweight procedural impulse response at 48 kHz mono.
pub fn generate_procedural_ir(preset: IrPreset) -> Vec<f32> {
    let mut rng = FastRng::new(match preset {
        IrPreset::TinySpeaker => 0x1111_2222,
        IrPreset::Megaphone => 0x3333_4444,
        IrPreset::Helmet => 0x5555_6666,
        IrPreset::Cave => 0x7777_8888,
        IrPreset::LargeHall => 0x9999_AAAA,
        IrPreset::Custom => 0x1234_5678,
    });

    let mut ir = match preset {
        IrPreset::TinySpeaker => {
            // Short 38 ms miniature piezo transducer (Escargophone / tiny walkie speaker)
            let len = (SR * 0.038) as usize;
            let mut out = vec![0.0f32; len];
            out[0] = 0.85;
            let mut bp = Biquad::default();
            bp.set_bandpass(1_550.0, 1.3);
            let mut peak = Biquad::default();
            peak.set_peaking(2_400.0, 7.0, 2.6);
            for i in 0..len {
                let t = i as f32 / len as f32;
                let decay = (-t * 7.5).exp();
                let burst = if i == 0 {
                    1.0
                } else {
                    rng.next_f32_signed() * 0.42 * decay
                };
                out[i] = peak.process(bp.process(burst));
            }
            out
        }
        IrPreset::Megaphone => {
            // 70 ms horn resonance + strong metallic early reflections
            let len = (SR * 0.070) as usize;
            let mut out = vec![0.0f32; len];
            let mut bp = Biquad::default();
            bp.set_bandpass(1_750.0, 1.1);
            let mut horn = Biquad::default();
            horn.set_peaking(1_150.0, 8.5, 3.2);
            for i in 0..len {
                let t = i as f32 / len as f32;
                let env = (-t * 6.0).exp();
                let mut exc = rng.next_f32_signed() * 0.35 * env;
                if i == 0 {
                    exc += 1.0;
                } else if i == 96 || i == 192 || i == 310 {
                    exc += 0.48 * env;
                }
                out[i] = horn.process(bp.process(exc));
            }
            out
        }
        IrPreset::Helmet => {
            // 95 ms enclosed visor/armor cavity with strong box modes
            let len = (SR * 0.095) as usize;
            let mut out = vec![0.0f32; len];
            let mut lp = Biquad::default();
            lp.set_lowpass(4_200.0, 0.8);
            let mut mode1 = Biquad::default();
            mode1.set_peaking(420.0, 7.0, 3.5);
            let mut mode2 = Biquad::default();
            mode2.set_peaking(1_050.0, 5.5, 4.0);
            for i in 0..len {
                let t = i as f32 / len as f32;
                let env = (-t * 5.2).exp();
                let mut exc = rng.next_f32_signed() * 0.32 * env;
                if i == 0 {
                    exc += 0.9;
                } else if i == 64 || i == 137 || i == 241 || i == 389 {
                    exc += 0.55 * env;
                }
                out[i] = mode2.process(mode1.process(lp.process(exc)));
            }
            out
        }
        IrPreset::Cave => {
            // 580 ms dark rocky cavern with distinct early slaps + warm low-pass tail
            let len = (SR * 0.58) as usize;
            let mut out = vec![0.0f32; len];
            let mut lp = Biquad::default();
            lp.set_lowpass(2_800.0, 0.707);
            for i in 0..len {
                let t = i as f32 / len as f32;
                let env = (-t * 4.8).exp();
                let mut exc = rng.next_f32_signed() * 0.24 * env;
                if i == 0 {
                    exc += 0.75;
                } else if i == 1_200 || i == 2_640 || i == 4_320 || i == 6_720 {
                    exc += 0.42 * env;
                }
                out[i] = lp.process(exc);
            }
            out
        }
        IrPreset::LargeHall => {
            // 950 ms majestic boss/demon hall with smooth diffused tail
            let len = (SR * 0.95) as usize;
            let mut out = vec![0.0f32; len];
            let mut lp = Biquad::default();
            lp.set_lowpass(4_800.0, 0.707);
            let mut hp = Biquad::default();
            hp.set_highpass(110.0, 0.707);
            for i in 0..len {
                let t = i as f32 / len as f32;
                let attack = (i as f32 / 600.0).min(1.0);
                let env = attack * (-t * 4.2).exp();
                let mut exc = rng.next_f32_signed() * 0.22 * env;
                if i == 0 {
                    exc += 0.6;
                } else if i == 960 || i == 2_100 || i == 3_750 {
                    exc += 0.28 * env;
                }
                out[i] = hp.process(lp.process(exc));
            }
            out
        }
        IrPreset::Custom => {
            // Unity impulse fallback when custom file is missing
            vec![1.0f32; 1]
        }
    };

    normalize_ir(&mut ir);
    ir
}

fn normalize_ir(ir: &mut [f32]) {
    if ir.is_empty() {
        return;
    }
    let energy: f32 = ir.iter().map(|s| s * s).sum();
    let norm = energy.sqrt();
    if norm > 1e-6 {
        let scale = (1.0 / norm).min(4.0);
        for s in ir.iter_mut() {
            *s *= scale;
        }
    }
}

/// Loads a mono/stereo WAV impulse response from disk (off the audio thread) and adapts it to 48 kHz.
pub fn load_wav_ir(path: &Path) -> Result<Vec<f32>, String> {
    let mut reader = hound::WavReader::open(path)
        .map_err(|e| format!("Impossible d'ouvrir l'IR WAV ({}) : {e}", path.display()))?;
    let spec = reader.spec();
    let channels = spec.channels.max(1) as usize;

    let raw_interleaved: Vec<f32> = match spec.sample_format {
        hound::SampleFormat::Float => reader
            .samples::<f32>()
            .filter_map(Result::ok)
            .collect(),
        hound::SampleFormat::Int => {
            let max_val = (1i64 << (spec.bits_per_sample.saturating_sub(1).max(1))) as f32;
            reader
                .samples::<i32>()
                .filter_map(Result::ok)
                .map(|s| s as f32 / max_val)
                .collect()
        }
    };

    if raw_interleaved.is_empty() {
        return Err("Le fichier WAV d'IR est vide.".to_string());
    }

    let inv_ch = 1.0 / channels as f32;
    let mut mono = Vec::with_capacity(raw_interleaved.len() / channels);
    for frame in raw_interleaved.chunks_exact(channels) {
        let sum: f32 = frame.iter().copied().sum();
        mono.push(sum * inv_ch);
    }

    let mut resampled = if spec.sample_rate != ENGINE_SAMPLE_RATE {
        let mut r = StreamResampler::new(spec.sample_rate, ENGINE_SAMPLE_RATE);
        let mut out = Vec::with_capacity(
            (mono.len() as f64 * ENGINE_SAMPLE_RATE as f64 / spec.sample_rate.max(8_000) as f64)
                as usize
                + 16,
        );
        for sample in mono {
            r.push_sample(sample, |y| {
                if out.len() < MAX_IR_SAMPLES {
                    out.push(y);
                }
            });
        }
        out
    } else {
        mono
    };

    if resampled.len() > MAX_IR_SAMPLES {
        resampled.truncate(MAX_IR_SAMPLES);
    }
    normalize_ir(&mut resampled);
    Ok(resampled)
}

/// Uniformly partitioned FFT overlap-add mono 48 kHz convolver (100% pre-allocated).
/// Performs zero heap allocations in `process_in_place`.
pub struct ConvolverNode {
    wet: f32,
    r2c: Arc<dyn RealToComplex<f32>>,
    c2r: Arc<dyn ComplexToReal<f32>>,
    ir_partitions: Vec<Vec<Complex<f32>>>,
    fdl: Vec<Vec<Complex<f32>>>,
    fdl_pos: usize,
    fft_in: Vec<f32>,
    fft_scratch: Vec<Complex<f32>>,
    ifft_scratch: Vec<Complex<f32>>,
    accum_freq: Vec<Complex<f32>>,
    ifft_out: Vec<f32>,
    overlap: [f32; PART_SIZE],
    // Fixed ring FIFOs bridging 480-sample DSP blocks with 512-sample FFT partitions
    in_fifo: [f32; PART_SIZE * 2],
    in_read: usize,
    in_write: usize,
    in_count: usize,
    out_fifo: [f32; PART_SIZE * 4],
    out_read: usize,
    out_write: usize,
    out_count: usize,
    dry_delay: [f32; PART_SIZE * 4],
    dry_read: usize,
    dry_write: usize,
    dry_count: usize,
}

impl ConvolverNode {
    pub fn from_ir_samples(ir_samples: &[f32], wet: f32) -> Self {
        let mut planner = RealFftPlanner::<f32>::new();
        let r2c = planner.plan_fft_forward(FFT_SIZE);
        let c2r = planner.plan_fft_inverse(FFT_SIZE);

        let clean_ir: &[f32] = if ir_samples.is_empty() {
            &[1.0]
        } else {
            &ir_samples[..ir_samples.len().min(MAX_IR_SAMPLES)]
        };

        let num_parts = clean_ir.len().div_ceil(PART_SIZE).max(1);
        let mut ir_partitions = Vec::with_capacity(num_parts);
        let mut temp_in = vec![0.0f32; FFT_SIZE];
        let mut temp_scratch = r2c.make_scratch_vec();

        for part_idx in 0..num_parts {
            temp_in.fill(0.0);
            let start = part_idx * PART_SIZE;
            let end = (start + PART_SIZE).min(clean_ir.len());
            temp_in[..end - start].copy_from_slice(&clean_ir[start..end]);

            let mut spectrum = vec![Complex::new(0.0, 0.0); FREQ_BINS];
            let _ = r2c.process_with_scratch(&mut temp_in, &mut spectrum, &mut temp_scratch);
            ir_partitions.push(spectrum);
        }

        let fdl = (0..num_parts)
            .map(|_| vec![Complex::new(0.0, 0.0); FREQ_BINS])
            .collect();

        // Pre-prime output & dry-alignment FIFOs with PART_SIZE zeros (10.67 ms fixed latency)
        // so every 480-sample block always pops exact aligned dry + wet audio with zero underrun.
        Self {
            wet: wet.clamp(0.0, 1.0),
            fft_in: vec![0.0; FFT_SIZE],
            fft_scratch: r2c.make_scratch_vec(),
            ifft_scratch: c2r.make_scratch_vec(),
            accum_freq: vec![Complex::new(0.0, 0.0); FREQ_BINS],
            ifft_out: vec![0.0; FFT_SIZE],
            r2c,
            c2r,
            ir_partitions,
            fdl,
            fdl_pos: 0,
            overlap: [0.0; PART_SIZE],
            in_fifo: [0.0; PART_SIZE * 2],
            in_read: 0,
            in_write: 0,
            in_count: 0,
            out_fifo: [0.0; PART_SIZE * 4],
            out_read: 0,
            out_write: PART_SIZE,
            out_count: PART_SIZE,
            dry_delay: [0.0; PART_SIZE * 4],
            dry_read: 0,
            dry_write: PART_SIZE,
            dry_count: PART_SIZE,
        }
    }

    pub fn from_preset(preset: IrPreset, custom_path: Option<&Path>, wet: f32) -> Self {
        let ir = if preset == IrPreset::Custom {
            custom_path
                .and_then(|p| load_wav_ir(p).ok())
                .unwrap_or_else(|| generate_procedural_ir(IrPreset::TinySpeaker))
        } else {
            generate_procedural_ir(preset)
        };
        Self::from_ir_samples(&ir, wet)
    }

    pub fn update_wet(&mut self, wet: f32) {
        self.wet = wet.clamp(0.0, 1.0);
    }

    pub fn latency_samples(&self) -> usize {
        PART_SIZE
    }

    fn run_partition(&mut self) {
        let in_cap = self.in_fifo.len();
        for i in 0..PART_SIZE {
            self.fft_in[i] = self.in_fifo[self.in_read];
            self.in_read = (self.in_read + 1) % in_cap;
        }
        self.in_count -= PART_SIZE;
        self.fft_in[PART_SIZE..].fill(0.0);

        // Forward real FFT into current FDL slot
        let slot = &mut self.fdl[self.fdl_pos];
        let _ = self
            .r2c
            .process_with_scratch(&mut self.fft_in, slot, &mut self.fft_scratch);

        // Frequency-domain partitioned multiply-accumulate
        for c in &mut self.accum_freq {
            *c = Complex::new(0.0, 0.0);
        }
        let num_parts = self.ir_partitions.len();
        for p in 0..num_parts {
            let fdl_idx = (self.fdl_pos + num_parts - p) % num_parts;
            let x_spec = &self.fdl[fdl_idx];
            let h_spec = &self.ir_partitions[p];
            for k in 0..FREQ_BINS {
                self.accum_freq[k] += x_spec[k] * h_spec[k];
            }
        }
        // Ensure real FFT DC/Nyquist imaginary components remain exact 0.0 for realfft c2r
        self.accum_freq[0].im = 0.0;
        self.accum_freq[FREQ_BINS - 1].im = 0.0;

        self.fdl_pos = (self.fdl_pos + 1) % num_parts;

        // Inverse real FFT + overlap-add
        let _ = self.c2r.process_with_scratch(
            &mut self.accum_freq,
            &mut self.ifft_out,
            &mut self.ifft_scratch,
        );

        let inv_n = 1.0 / FFT_SIZE as f32;
        let out_cap = self.out_fifo.len();
        for i in 0..PART_SIZE {
            let y = self.ifft_out[i] * inv_n + self.overlap[i];
            self.overlap[i] = self.ifft_out[PART_SIZE + i] * inv_n;
            self.out_fifo[self.out_write] = if y.is_finite() { y } else { 0.0 };
            self.out_write = (self.out_write + 1) % out_cap;
            self.out_count += 1;
        }
    }

    pub fn process_in_place(&mut self, buf: &mut [f32; DSP_BLOCK_SIZE]) {
        let in_cap = self.in_fifo.len();
        let dry_cap = self.dry_delay.len();
        for &s in buf.iter() {
            let clean = if s.is_finite() { s } else { 0.0 };
            self.in_fifo[self.in_write] = clean;
            self.in_write = (self.in_write + 1) % in_cap;
            self.in_count += 1;

            self.dry_delay[self.dry_write] = clean;
            self.dry_write = (self.dry_write + 1) % dry_cap;
            self.dry_count += 1;
        }

        while self.in_count >= PART_SIZE {
            self.run_partition();
        }

        let wet = self.wet;
        let dry = 1.0 - wet;
        let out_cap = self.out_fifo.len();
        for slot in buf.iter_mut() {
            let w = if self.out_count > 0 {
                let v = self.out_fifo[self.out_read];
                self.out_read = (self.out_read + 1) % out_cap;
                self.out_count -= 1;
                v
            } else {
                0.0
            };
            let d = if self.dry_count > 0 {
                let v = self.dry_delay[self.dry_read];
                self.dry_read = (self.dry_read + 1) % dry_cap;
                self.dry_count -= 1;
                v
            } else {
                0.0
            };
            *slot = (d * dry + w * wet).clamp(-1.5, 1.5);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f32::consts::TAU;

    #[test]
    fn convolver_all_procedural_presets_are_finite_and_coherent() {
        let presets = [
            IrPreset::TinySpeaker,
            IrPreset::Megaphone,
            IrPreset::Helmet,
            IrPreset::Cave,
            IrPreset::LargeHall,
        ];
        for preset in presets {
            let mut conv = ConvolverNode::from_preset(preset, None, 0.8);
            let mut buf = [0.0f32; DSP_BLOCK_SIZE];
            let mut phase = 0usize;
            for _ in 0..20 {
                for s in &mut buf {
                    let t = phase as f32 / SR;
                    *s = 0.3 * (TAU * 300.0 * t).sin() + 0.15 * (TAU * 1200.0 * t).sin();
                    phase += 1;
                }
                conv.process_in_place(&mut buf);
                for &s in &buf {
                    assert!(s.is_finite(), "Non-finite convolver output for {preset:?}");
                    assert!(s.abs() <= 1.51, "Unbounded convolver sample for {preset:?}");
                }
            }
            let rms = (buf.iter().map(|s| s * s).sum::<f32>() / DSP_BLOCK_SIZE as f32).sqrt();
            assert!(rms > 0.02, "Convolver {preset:?} collapsed to silence: {rms:.4}");
        }
    }
}
