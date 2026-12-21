use super::convolver::load_wav_ir;
use super::effects::{Biquad, FastRng};
use super::{db_to_linear, DSP_BLOCK_SIZE, ENGINE_SAMPLE_RATE};
use serde::{Deserialize, Serialize};
use std::f32::consts::TAU;
use std::path::Path;

const SR: f32 = ENGINE_SAMPLE_RATE as f32;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum VocalTriggerMode {
    #[default]
    RadioSquelch,
    DenDenStatic,
    Custom,
}

fn generate_start_sfx(mode: VocalTriggerMode) -> Vec<f32> {
    let mut rng = FastRng::new(0xABCD_1001);
    match mode {
        VocalTriggerMode::RadioSquelch => {
            // Crisp 48 ms VHF PTT onset click + 1.8 kHz chirp
            let len = (SR * 0.048) as usize;
            let mut out = vec![0.0f32; len];
            let mut bp = Biquad::default();
            bp.set_bandpass(1_900.0, 2.2);
            for i in 0..len {
                let t = i as f32 / SR;
                let env = (1.0 - (i as f32 / len as f32)).powf(1.5);
                let tone = (TAU * 1_850.0 * t).sin() * 0.45;
                let noise = bp.process(rng.next_f32_signed()) * 0.55;
                out[i] = (tone + noise) * env;
            }
            out
        }
        VocalTriggerMode::DenDenStatic => {
            // Organic 55 ms receiver pickup click + soft warm crackle
            let len = (SR * 0.055) as usize;
            let mut out = vec![0.0f32; len];
            let mut bp = Biquad::default();
            bp.set_bandpass(1_100.0, 1.8);
            for i in 0..len {
                let t = i as f32 / SR;
                let click = if i < 240 {
                    (TAU * 620.0 * t).sin() * (1.0 - i as f32 / 240.0)
                } else {
                    0.0
                };
                let env = (1.0 - i as f32 / len as f32).powf(2.0);
                let crackle = bp.process(rng.next_f32_signed()) * 0.35 * env;
                out[i] = (click * 0.7 + crackle).clamp(-1.0, 1.0);
            }
            out
        }
        VocalTriggerMode::Custom => Vec::new(),
    }
}

fn generate_end_sfx(mode: VocalTriggerMode) -> Vec<f32> {
    let mut rng = FastRng::new(0xDCBA_2002);
    match mode {
        VocalTriggerMode::RadioSquelch => {
            // Classic 85 ms VHF roger-squelch burst
            let len = (SR * 0.085) as usize;
            let mut out = vec![0.0f32; len];
            let mut bp = Biquad::default();
            bp.set_bandpass(2_200.0, 1.4);
            for i in 0..len {
                let p = i as f32 / len as f32;
                let attack = (p * 12.0).min(1.0);
                let release = (1.0 - p).powf(1.4);
                let noise = bp.process(rng.next_f32_signed());
                out[i] = (noise * 0.85 * attack * release).clamp(-1.0, 1.0);
            }
            out
        }
        VocalTriggerMode::DenDenStatic => {
            // Soft 65 ms analog receiver drop-off click + gentle hush
            let len = (SR * 0.065) as usize;
            let mut out = vec![0.0f32; len];
            let mut bp = Biquad::default();
            bp.set_bandpass(950.0, 1.6);
            for i in 0..len {
                let p = i as f32 / len as f32;
                let t = i as f32 / SR;
                let pop = if i < 180 {
                    (TAU * 420.0 * t).sin() * (1.0 - i as f32 / 180.0) * 0.6
                } else {
                    0.0
                };
                let hush = bp.process(rng.next_f32_signed()) * 0.45 * (1.0 - p);
                out[i] = (pop + hush).clamp(-1.0, 1.0);
            }
            out
        }
        VocalTriggerMode::Custom => Vec::new(),
    }
}

/// Envelope-triggered voice SFX node: fires onset/offset squelch/clicks and blends subtle
/// band-limited radio/Den-Den static ONLY while the user is actively speaking (0 alloc in process).
pub struct VocalTriggerNode {
    mode: VocalTriggerMode,
    threshold_linear: f32,
    release_samples: usize,
    sfx_gain: f32,
    start_clip: Vec<f32>,
    end_clip: Vec<f32>,
    start_play_pos: Option<usize>,
    end_play_pos: Option<usize>,
    envelope: f32,
    speaking: bool,
    release_counter: usize,
    static_gain_smoothed: f32,
    rng: FastRng,
    static_bp: Biquad,
}

impl VocalTriggerNode {
    pub fn new(
        mode: VocalTriggerMode,
        threshold_db: f32,
        release_ms: f32,
        sfx_gain_db: f32,
        start_wav: Option<&Path>,
        end_wav: Option<&Path>,
    ) -> Self {
        let start_clip = start_wav
            .and_then(|p| load_wav_ir(p).ok())
            .unwrap_or_else(|| generate_start_sfx(mode));
        let end_clip = end_wav
            .and_then(|p| load_wav_ir(p).ok())
            .unwrap_or_else(|| generate_end_sfx(mode));

        let mut static_bp = Biquad::default();
        match mode {
            VocalTriggerMode::DenDenStatic => static_bp.set_bandpass(1_800.0, 1.4),
            _ => static_bp.set_bandpass(2_600.0, 1.2),
        }

        let mut node = Self {
            mode,
            threshold_linear: db_to_linear(-38.0),
            release_samples: (SR * 0.18) as usize,
            sfx_gain: db_to_linear(-14.0),
            start_clip,
            end_clip,
            start_play_pos: None,
            end_play_pos: None,
            envelope: 0.0,
            speaking: false,
            release_counter: 0,
            static_gain_smoothed: 0.0,
            rng: FastRng::new(0x5A17_C331),
            static_bp,
        };
        node.update(threshold_db, release_ms, sfx_gain_db);
        node
    }

    pub fn update(&mut self, threshold_db: f32, release_ms: f32, sfx_gain_db: f32) {
        self.threshold_linear = db_to_linear(threshold_db.clamp(-60.0, -10.0));
        self.release_samples = ((release_ms.clamp(40.0, 1_000.0) * 0.001) * SR) as usize;
        self.sfx_gain = db_to_linear(sfx_gain_db.clamp(-36.0, 6.0));
    }

    pub fn mode(&self) -> VocalTriggerMode {
        self.mode
    }

    pub fn process_in_place(&mut self, buf: &mut [f32; DSP_BLOCK_SIZE]) {
        let attack_coeff = 1.0 - (-1.0 / (SR * 0.005)).exp();
        let release_coeff = 1.0 - (-1.0 / (SR * 0.040)).exp();
        let close_thresh = self.threshold_linear * 0.65;

        for s in buf.iter_mut() {
            let x = if s.is_finite() { *s } else { 0.0 };
            let abs_x = x.abs();
            let env_c = if abs_x > self.envelope {
                attack_coeff
            } else {
                release_coeff
            };
            self.envelope += (abs_x - self.envelope) * env_c;
            if self.envelope < 1e-12 {
                self.envelope = 0.0;
            }

            if self.envelope >= self.threshold_linear {
                if !self.speaking {
                    self.speaking = true;
                    if !self.start_clip.is_empty() {
                        self.start_play_pos = Some(0);
                    }
                }
                self.release_counter = self.release_samples;
            } else if self.speaking {
                if self.envelope >= close_thresh {
                    self.release_counter = self.release_samples;
                } else if self.release_counter > 0 {
                    self.release_counter -= 1;
                } else {
                    self.speaking = false;
                    if !self.end_clip.is_empty() {
                        self.end_play_pos = Some(0);
                    }
                }
            }

            let mut sfx = 0.0f32;
            if let Some(pos) = self.start_play_pos {
                if pos < self.start_clip.len() {
                    sfx += self.start_clip[pos];
                    self.start_play_pos = Some(pos + 1);
                } else {
                    self.start_play_pos = None;
                }
            }
            if let Some(pos) = self.end_play_pos {
                if pos < self.end_clip.len() {
                    sfx += self.end_clip[pos];
                    self.end_play_pos = Some(pos + 1);
                } else {
                    self.end_play_pos = None;
                }
            }

            // Speech-gated subtle radio/Den-Den static bed (silent when user is not speaking)
            let target_static = if self.speaking { 1.0 } else { 0.0 };
            self.static_gain_smoothed += (target_static - self.static_gain_smoothed) * 0.008;
            if self.static_gain_smoothed > 1e-4 {
                let raw_noise = self.rng.next_f32_signed();
                let filtered = self.static_bp.process(raw_noise);
                // Add occasional subtle analog crackle spike for Den-Den Mushi character
                let crackle = if self.mode == VocalTriggerMode::DenDenStatic
                    && raw_noise.abs() > 0.985
                {
                    raw_noise * 0.45
                } else {
                    0.0
                };
                sfx += (filtered * 0.24 + crackle) * self.static_gain_smoothed;
            }

            *s = (x + sfx * self.sfx_gain).clamp(-1.5, 1.5);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vocal_trigger_fires_on_speech_onset_and_offset_without_nan() {
        let mut node = VocalTriggerNode::new(
            VocalTriggerMode::DenDenStatic,
            -35.0,
            60.0,
            -10.0,
            None,
            None,
        );
        let mut buf = [0.0f32; DSP_BLOCK_SIZE];

        // 5 blocks silence -> should stay quiet
        for _ in 0..5 {
            buf.fill(0.0);
            node.process_in_place(&mut buf);
            assert!(buf.iter().all(|s| s.is_finite() && s.abs() < 1e-4));
        }

        // 10 blocks speech -> onset click + static bed
        let mut phase = 0usize;
        for _ in 0..10 {
            for s in &mut buf {
                *s = 0.25 * (TAU * 250.0 * (phase as f32) / SR).sin();
                phase += 1;
            }
            node.process_in_place(&mut buf);
            assert!(buf.iter().all(|s| s.is_finite()));
        }

        // 12 blocks silence -> end squelch tail fires and then decays to silence
        let mut tail_energy = 0.0f32;
        for _ in 0..12 {
            buf.fill(0.0);
            node.process_in_place(&mut buf);
            for &s in &buf {
                assert!(s.is_finite());
                tail_energy += s * s;
            }
        }
        assert!(tail_energy > 1e-4, "Expected end squelch SFX energy on speech stop");
    }
}
