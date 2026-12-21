use super::pitch_formant::{LatencyMode, PitchFormantNode};
use super::{DSP_BLOCK_SIZE, ENGINE_SAMPLE_RATE};

/// Dual-voice parallel vocal harmonizer (e.g., -12 st / -5 st for Boss / Demon voices).
///
/// Pre-allocates both Signalsmith Stretch voices off the audio thread; inactive voices
/// (`mix <= 0.001`) are skipped in `process_in_place` so they consume 0% CPU.
pub struct HarmonizerNode {
    voice1: PitchFormantNode,
    voice2: PitchFormantNode,
    voice1_semitones: f32,
    voice1_mix: f32,
    voice2_semitones: f32,
    voice2_mix: f32,
    dry_mix: f32,
    scratch_in: [f32; DSP_BLOCK_SIZE],
    scratch_v1: [f32; DSP_BLOCK_SIZE],
    scratch_v2: [f32; DSP_BLOCK_SIZE],
}

impl HarmonizerNode {
    pub fn new(
        latency_mode: LatencyMode,
        voice1_semitones: f32,
        voice1_mix: f32,
        voice2_semitones: f32,
        voice2_mix: f32,
        dry_mix: f32,
    ) -> Result<Self, String> {
        let mut voice1 = PitchFormantNode::new_with_mode(ENGINE_SAMPLE_RATE as f32, latency_mode)?;
        let mut voice2 = PitchFormantNode::new_with_mode(ENGINE_SAMPLE_RATE as f32, latency_mode)?;
        voice1.set_params_immediate(voice1_semitones.clamp(-24.0, 24.0), 0.0, true);
        voice2.set_params_immediate(voice2_semitones.clamp(-24.0, 24.0), 0.0, true);

        Ok(Self {
            voice1,
            voice2,
            voice1_semitones: voice1_semitones.clamp(-24.0, 24.0),
            voice1_mix: voice1_mix.clamp(0.0, 1.0),
            voice2_semitones: voice2_semitones.clamp(-24.0, 24.0),
            voice2_mix: voice2_mix.clamp(0.0, 1.0),
            dry_mix: dry_mix.clamp(0.0, 1.0),
            scratch_in: [0.0; DSP_BLOCK_SIZE],
            scratch_v1: [0.0; DSP_BLOCK_SIZE],
            scratch_v2: [0.0; DSP_BLOCK_SIZE],
        })
    }

    pub fn set_latency_mode(&mut self, mode: LatencyMode) {
        self.voice1.set_latency_mode(mode);
        self.voice2.set_latency_mode(mode);
    }

    pub fn update(
        &mut self,
        voice1_semitones: f32,
        voice1_mix: f32,
        voice2_semitones: f32,
        voice2_mix: f32,
        dry_mix: f32,
    ) {
        self.voice1_semitones = voice1_semitones.clamp(-24.0, 24.0);
        self.voice1_mix = voice1_mix.clamp(0.0, 1.0);
        self.voice2_semitones = voice2_semitones.clamp(-24.0, 24.0);
        self.voice2_mix = voice2_mix.clamp(0.0, 1.0);
        self.dry_mix = dry_mix.clamp(0.0, 1.0);

        self.voice1.set_params(self.voice1_semitones, 0.0, true);
        self.voice2.set_params(self.voice2_semitones, 0.0, true);
    }

    pub fn latency_samples(&self) -> usize {
        if self.voice1_mix > 0.001 || self.voice2_mix > 0.001 {
            self.voice1.latency_samples()
        } else {
            0
        }
    }

    pub fn process_in_place(&mut self, buf: &mut [f32; DSP_BLOCK_SIZE]) {
        self.scratch_in.copy_from_slice(buf);
        let use_v1 = self.voice1_mix > 0.001;
        let use_v2 = self.voice2_mix > 0.001;

        if use_v1 {
            self.voice1
                .process_block(&self.scratch_in, &mut self.scratch_v1);
        }
        if use_v2 {
            self.voice2
                .process_block(&self.scratch_in, &mut self.scratch_v2);
        }

        // Gentle energy compensation so stacking 2 voices doesn't clip wildly
        let total_weight = (self.dry_mix + self.voice1_mix + self.voice2_mix).max(1.0);
        let norm = 1.0 / total_weight.sqrt();

        for i in 0..DSP_BLOCK_SIZE {
            let mut sum = self.scratch_in[i] * self.dry_mix;
            if use_v1 {
                sum += self.scratch_v1[i] * self.voice1_mix;
            }
            if use_v2 {
                sum += self.scratch_v2[i] * self.voice2_mix;
            }
            buf[i] = (sum * norm).clamp(-1.5, 1.5);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f32::consts::TAU;

    #[test]
    fn harmonizer_produces_coherent_multi_voice_output() {
        let mut node = HarmonizerNode::new(LatencyMode::Live, -12.0, 0.55, -5.0, 0.35, 0.85)
            .expect("Failed to create HarmonizerNode");
        let mut buf = [0.0f32; DSP_BLOCK_SIZE];
        let mut phase = 0usize;

        for block in 0..30 {
            for s in &mut buf {
                let t = phase as f32 / ENGINE_SAMPLE_RATE as f32;
                *s = 0.25 * (TAU * 220.0 * t).sin() + 0.12 * (TAU * 440.0 * t).sin();
                phase += 1;
            }
            node.process_in_place(&mut buf);
            for &s in &buf {
                assert!(s.is_finite(), "Non-finite harmonizer output at block {block}");
            }
        }
        let rms = (buf.iter().map(|s| s * s).sum::<f32>() / DSP_BLOCK_SIZE as f32).sqrt();
        assert!(rms > 0.08, "Expected strong harmonized RMS, got {rms:.4}");
    }
}
