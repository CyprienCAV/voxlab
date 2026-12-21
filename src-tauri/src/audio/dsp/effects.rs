use super::{db_to_linear, DSP_BLOCK_SIZE, ENGINE_SAMPLE_RATE};
use serde::{Deserialize, Serialize};
use std::f32::consts::{PI, TAU};

const SR: f32 = ENGINE_SAMPLE_RATE as f32;

// ---------------------------------------------------------------------------
// Reusable Direct Form II Transposed Biquad Filter (allocation-free)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy)]
pub struct Biquad {
    b0: f32,
    b1: f32,
    b2: f32,
    a1: f32,
    a2: f32,
    z1: f32,
    z2: f32,
}

impl Default for Biquad {
    fn default() -> Self {
        Self {
            b0: 1.0,
            b1: 0.0,
            b2: 0.0,
            a1: 0.0,
            a2: 0.0,
            z1: 0.0,
            z2: 0.0,
        }
    }
}

impl Biquad {
    pub fn set_highpass(&mut self, freq_hz: f32, q: f32) {
        let f = freq_hz.clamp(20.0, SR * 0.45);
        let q = q.clamp(0.3, 12.0);
        let w0 = TAU * f / SR;
        let cos_w0 = w0.cos();
        let alpha = w0.sin() / (2.0 * q);
        let a0 = 1.0 + alpha;
        self.b0 = ((1.0 + cos_w0) * 0.5) / a0;
        self.b1 = -(1.0 + cos_w0) / a0;
        self.b2 = ((1.0 + cos_w0) * 0.5) / a0;
        self.a1 = (-2.0 * cos_w0) / a0;
        self.a2 = (1.0 - alpha) / a0;
    }

    pub fn set_lowpass(&mut self, freq_hz: f32, q: f32) {
        let f = freq_hz.clamp(80.0, SR * 0.45);
        let q = q.clamp(0.3, 12.0);
        let w0 = TAU * f / SR;
        let cos_w0 = w0.cos();
        let alpha = w0.sin() / (2.0 * q);
        let a0 = 1.0 + alpha;
        self.b0 = ((1.0 - cos_w0) * 0.5) / a0;
        self.b1 = (1.0 - cos_w0) / a0;
        self.b2 = ((1.0 - cos_w0) * 0.5) / a0;
        self.a1 = (-2.0 * cos_w0) / a0;
        self.a2 = (1.0 - alpha) / a0;
    }

    pub fn set_peaking(&mut self, freq_hz: f32, gain_db: f32, q: f32) {
        let f = freq_hz.clamp(60.0, SR * 0.45);
        let q = q.clamp(0.3, 12.0);
        let a = 10.0f32.powf(gain_db.clamp(-24.0, 24.0) / 40.0);
        let w0 = TAU * f / SR;
        let cos_w0 = w0.cos();
        let alpha = w0.sin() / (2.0 * q);
        let a0 = 1.0 + alpha / a;
        self.b0 = (1.0 + alpha * a) / a0;
        self.b1 = (-2.0 * cos_w0) / a0;
        self.b2 = (1.0 - alpha * a) / a0;
        self.a1 = (-2.0 * cos_w0) / a0;
        self.a2 = (1.0 - alpha / a) / a0;
    }

    pub fn set_bandpass(&mut self, freq_hz: f32, q: f32) {
        let f = freq_hz.clamp(50.0, SR * 0.45);
        let q = q.clamp(0.5, 24.0);
        let w0 = TAU * f / SR;
        let cos_w0 = w0.cos();
        let alpha = w0.sin() / (2.0 * q);
        let a0 = 1.0 + alpha;
        self.b0 = alpha / a0;
        self.b1 = 0.0;
        self.b2 = -alpha / a0;
        self.a1 = (-2.0 * cos_w0) / a0;
        self.a2 = (1.0 - alpha) / a0;
    }

    #[inline]
    pub fn process(&mut self, x: f32) -> f32 {
        let y = self.b0 * x + self.z1;
        let nz1 = self.b1 * x - self.a1 * y + self.z2;
        let nz2 = self.b2 * x - self.a2 * y;
        self.z1 = if nz1.abs() < 1e-24 { 0.0 } else { nz1 };
        self.z2 = if nz2.abs() < 1e-24 { 0.0 } else { nz2 };
        y
    }

    pub fn reset(&mut self) {
        self.z1 = 0.0;
        self.z2 = 0.0;
    }
}

// ---------------------------------------------------------------------------
// 3. EQ / Bandpass (Radio, Escargophone, Telephone, Broadcast)
// ---------------------------------------------------------------------------

pub struct EqBandpassNode {
    hpf1: Biquad,
    hpf2: Biquad,
    lpf1: Biquad,
    lpf2: Biquad,
    mid_eq: Biquad,
    low_cut_hz: f32,
    high_cut_hz: f32,
    mid_freq_hz: f32,
    mid_gain_db: f32,
    resonance: f32,
}

impl EqBandpassNode {
    pub fn new(
        low_cut_hz: f32,
        high_cut_hz: f32,
        mid_freq_hz: f32,
        mid_gain_db: f32,
        resonance: f32,
    ) -> Self {
        let mut node = Self {
            hpf1: Biquad::default(),
            hpf2: Biquad::default(),
            lpf1: Biquad::default(),
            lpf2: Biquad::default(),
            mid_eq: Biquad::default(),
            low_cut_hz: 0.0,
            high_cut_hz: 0.0,
            mid_freq_hz: 0.0,
            mid_gain_db: 0.0,
            resonance: 0.0,
        };
        node.update(low_cut_hz, high_cut_hz, mid_freq_hz, mid_gain_db, resonance);
        node
    }

    pub fn update(
        &mut self,
        low_cut_hz: f32,
        high_cut_hz: f32,
        mid_freq_hz: f32,
        mid_gain_db: f32,
        resonance: f32,
    ) {
        let lc = low_cut_hz.clamp(20.0, 4_000.0);
        let hc = high_cut_hz.clamp((lc + 200.0).min(20_000.0), 20_000.0);
        let mf = mid_freq_hz.clamp(150.0, 8_000.0);
        let mg = mid_gain_db.clamp(-18.0, 18.0);
        let q = resonance.clamp(0.4, 6.0);

        if (lc - self.low_cut_hz).abs() > 0.5
            || (hc - self.high_cut_hz).abs() > 0.5
            || (mf - self.mid_freq_hz).abs() > 0.5
            || (mg - self.mid_gain_db).abs() > 0.05
            || (q - self.resonance).abs() > 0.02
        {
            self.low_cut_hz = lc;
            self.high_cut_hz = hc;
            self.mid_freq_hz = mf;
            self.mid_gain_db = mg;
            self.resonance = q;
            self.hpf1.set_highpass(lc, 0.707);
            self.hpf2.set_highpass(lc, 0.707);
            self.lpf1.set_lowpass(hc, 0.707);
            self.lpf2.set_lowpass(hc, 0.707);
            self.mid_eq.set_peaking(mf, mg, q);
        }
    }

    pub fn process_in_place(&mut self, buf: &mut [f32; DSP_BLOCK_SIZE]) {
        for s in buf.iter_mut() {
            let mut x = if s.is_finite() { *s } else { 0.0 };
            if self.low_cut_hz > 25.0 {
                x = self.hpf1.process(x);
                x = self.hpf2.process(x);
            }
            if self.high_cut_hz < 19_500.0 {
                x = self.lpf1.process(x);
                x = self.lpf2.process(x);
            }
            if self.mid_gain_db.abs() > 0.05 {
                x = self.mid_eq.process(x);
            }
            *s = x.clamp(-2.0, 2.0);
        }
    }
}

// ---------------------------------------------------------------------------
// 4. Saturation (Soft-Clip / Tube Overdrive + Tone)
// ---------------------------------------------------------------------------

pub struct SaturationNode {
    drive: f32,
    tone: f32,
    output_gain: f32,
    lp_state: f32,
}

impl SaturationNode {
    pub fn new(drive: f32, tone: f32, output_gain_db: f32) -> Self {
        let mut n = Self {
            drive: 0.3,
            tone: 0.6,
            output_gain: 1.0,
            lp_state: 0.0,
        };
        n.update(drive, tone, output_gain_db);
        n
    }

    pub fn update(&mut self, drive: f32, tone: f32, output_gain_db: f32) {
        self.drive = drive.clamp(0.0, 1.0);
        self.tone = tone.clamp(0.0, 1.0);
        self.output_gain = db_to_linear(output_gain_db.clamp(-18.0, 12.0));
    }

    pub fn process_in_place(&mut self, buf: &mut [f32; DSP_BLOCK_SIZE]) {
        // Drive 0..1 maps to pre-gain 1.0..18.0 with gentle asymmetric tube warmth.
        let pre_gain = 1.0 + self.drive * self.drive * 17.0;
        let inv_norm = 1.0 / (pre_gain * 0.55).tanh().max(0.5);
        // Tone 0..1 maps low-pass cutoff ~1.2 kHz..16 kHz.
        let cutoff = 1_200.0 + self.tone * 14_800.0;
        let alpha = (TAU * cutoff / SR).clamp(0.02, 0.95);

        for s in buf.iter_mut() {
            let x = if s.is_finite() { *s } else { 0.0 };
            let driven = x * pre_gain;
            // Subtle even-harmonic asymmetry for warm overdrive
            let shaped = ((driven + 0.08 * driven * driven.abs()).tanh() * inv_norm)
                .clamp(-1.2, 1.2);
            self.lp_state += (shaped - self.lp_state) * alpha;
            if self.lp_state.abs() < 1e-24 {
                self.lp_state = 0.0;
            }
            *s = (self.lp_state * self.output_gain).clamp(-1.5, 1.5);
        }
    }
}

// ---------------------------------------------------------------------------
// 5. Bitcrusher (Sample-Rate Decimation + Bit Quantization)
// ---------------------------------------------------------------------------

pub struct BitcrusherNode {
    downsample: u32,
    bits: f32,
    mix: f32,
    counter: u32,
    held_sample: f32,
}

impl BitcrusherNode {
    pub fn new(downsample: u32, bits: f32, mix: f32) -> Self {
        let mut n = Self {
            downsample: 1,
            bits: 12.0,
            mix: 0.5,
            counter: 0,
            held_sample: 0.0,
        };
        n.update(downsample, bits, mix);
        n
    }

    pub fn update(&mut self, downsample: u32, bits: f32, mix: f32) {
        self.downsample = downsample.clamp(1, 32);
        self.bits = bits.clamp(2.0, 16.0);
        self.mix = mix.clamp(0.0, 1.0);
    }

    pub fn process_in_place(&mut self, buf: &mut [f32; DSP_BLOCK_SIZE]) {
        let levels = 2.0f32.powf(self.bits - 1.0).max(2.0);
        let inv_levels = 1.0 / levels;
        let wet = self.mix;
        let dry = 1.0 - wet;

        for s in buf.iter_mut() {
            let x = if s.is_finite() { *s } else { 0.0 };
            if self.counter == 0 {
                let clamped = x.clamp(-1.0, 1.0);
                self.held_sample = (clamped * levels).round() * inv_levels;
            }
            self.counter += 1;
            if self.counter >= self.downsample {
                self.counter = 0;
            }
            *s = x * dry + self.held_sample * wet;
        }
    }
}

// ---------------------------------------------------------------------------
// 6. Ring Modulator (Alien / Abyssal / Dalek)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum RingModWaveform {
    #[default]
    Sine,
    Triangle,
}

pub struct RingModNode {
    freq_hz: f32,
    waveform: RingModWaveform,
    mix: f32,
    phase: f32,
}

impl RingModNode {
    pub fn new(freq_hz: f32, waveform: RingModWaveform, mix: f32) -> Self {
        let mut n = Self {
            freq_hz: 60.0,
            waveform,
            mix: 0.5,
            phase: 0.0,
        };
        n.update(freq_hz, waveform, mix);
        n
    }

    pub fn update(&mut self, freq_hz: f32, waveform: RingModWaveform, mix: f32) {
        self.freq_hz = freq_hz.clamp(15.0, 500.0);
        self.waveform = waveform;
        self.mix = mix.clamp(0.0, 1.0);
    }

    pub fn process_in_place(&mut self, buf: &mut [f32; DSP_BLOCK_SIZE]) {
        let phase_inc = self.freq_hz / SR;
        let wet = self.mix;
        let dry = 1.0 - wet;

        for s in buf.iter_mut() {
            let x = if s.is_finite() { *s } else { 0.0 };
            let carrier = match self.waveform {
                RingModWaveform::Sine => (self.phase * TAU).sin(),
                RingModWaveform::Triangle => {
                    let t = self.phase;
                    if t < 0.25 {
                        4.0 * t
                    } else if t < 0.75 {
                        2.0 - 4.0 * t
                    } else {
                        4.0 * t - 4.0
                    }
                }
            };
            self.phase += phase_inc;
            if self.phase >= 1.0 {
                self.phase -= 1.0;
            }
            *s = x * dry + (x * carrier) * wet;
        }
    }
}

// ---------------------------------------------------------------------------
// 7. 14-Band Channel Vocoder (Robotic / Pacifista Speech Synthesis)
// ---------------------------------------------------------------------------

const VOCODER_BANDS: usize = 14;
const VOCODER_FREQS: [f32; VOCODER_BANDS] = [
    140.0, 210.0, 310.0, 440.0, 620.0, 860.0, 1180.0, 1600.0, 2150.0, 2850.0, 3750.0, 4850.0,
    6100.0, 7600.0,
];

pub struct VocoderNode {
    carrier_hz: f32,
    mix: f32,
    carrier_phase: f32,
    sub_phase: f32,
    analysis: [Biquad; VOCODER_BANDS],
    synthesis: [Biquad; VOCODER_BANDS],
    envelopes: [f32; VOCODER_BANDS],
    sibilance_hpf: Biquad,
    env_attack: f32,
    env_release: f32,
}

impl VocoderNode {
    pub fn new(carrier_hz: f32, mix: f32) -> Self {
        let mut analysis = [Biquad::default(); VOCODER_BANDS];
        let mut synthesis = [Biquad::default(); VOCODER_BANDS];
        for i in 0..VOCODER_BANDS {
            let f = VOCODER_FREQS[i];
            let q = 4.2;
            analysis[i].set_bandpass(f, q);
            synthesis[i].set_bandpass(f, q);
        }
        let mut sibilance_hpf = Biquad::default();
        sibilance_hpf.set_highpass(4_500.0, 0.707);

        let mut node = Self {
            carrier_hz: 115.0,
            mix: 0.85,
            carrier_phase: 0.0,
            sub_phase: 0.0,
            analysis,
            synthesis,
            envelopes: [0.0; VOCODER_BANDS],
            sibilance_hpf,
            env_attack: 1.0 - (-1.0 / (SR * 0.004)).exp(),
            env_release: 1.0 - (-1.0 / (SR * 0.032)).exp(),
        };
        node.update(carrier_hz, mix);
        node
    }

    pub fn update(&mut self, carrier_hz: f32, mix: f32) {
        self.carrier_hz = carrier_hz.clamp(50.0, 400.0);
        self.mix = mix.clamp(0.0, 1.0);
    }

    #[inline]
    fn poly_blep(t: f32, dt: f32) -> f32 {
        if t < dt {
            let x = t / dt;
            x + x - x * x - 1.0
        } else if t > 1.0 - dt {
            let x = (t - 1.0) / dt;
            x * x + x + x + 1.0
        } else {
            0.0
        }
    }

    pub fn process_in_place(&mut self, buf: &mut [f32; DSP_BLOCK_SIZE]) {
        let dt = self.carrier_hz / SR;
        let sub_dt = (self.carrier_hz * 0.5) / SR;
        let wet = self.mix;
        let dry = 1.0 - wet;

        for s in buf.iter_mut() {
            let x = if s.is_finite() { *s } else { 0.0 };

            // Band-limited sawtooth carrier + gentle sub-octave pulse for robotic fullness
            let mut saw = 2.0 * self.carrier_phase - 1.0;
            saw -= Self::poly_blep(self.carrier_phase, dt);
            let sub = if self.sub_phase < 0.5 { 0.35 } else { -0.35 };
            let carrier = (saw * 0.75 + sub) * 0.8;

            self.carrier_phase += dt;
            if self.carrier_phase >= 1.0 {
                self.carrier_phase -= 1.0;
            }
            self.sub_phase += sub_dt;
            if self.sub_phase >= 1.0 {
                self.sub_phase -= 1.0;
            }

            let mut synth_sum = 0.0f32;
            for b in 0..VOCODER_BANDS {
                let mod_band = self.analysis[b].process(x).abs();
                let coeff = if mod_band > self.envelopes[b] {
                    self.env_attack
                } else {
                    self.env_release
                };
                self.envelopes[b] += (mod_band - self.envelopes[b]) * coeff;
                if self.envelopes[b] < 1e-12 {
                    self.envelopes[b] = 0.0;
                }
                let car_band = self.synthesis[b].process(carrier);
                synth_sum += car_band * self.envelopes[b];
            }

            // Preserve a subtle touch of natural sibilance ("s", "t", "ch") for high intelligibility.
            let sib = self.sibilance_hpf.process(x) * 0.16;
            let vocoded = (synth_sum * 5.2 + sib).tanh();
            *s = x * dry + vocoded * wet;
        }
    }
}

// ---------------------------------------------------------------------------
// 9. Schroeder / Freeverb Algorithmic Reverb (Pre-allocated)
// ---------------------------------------------------------------------------

// Tuned Freeverb delay lengths scaled to 48 kHz (prime/coprime lengths to prevent metallic ringing)
const COMB_LENGTHS: [usize; 8] = [1213, 1297, 1381, 1471, 1549, 1621, 1709, 1783];
const ALLPASS_LENGTHS: [usize; 4] = [607, 487, 373, 241];

struct CombFilter {
    buf: Vec<f32>,
    idx: usize,
    filter_store: f32,
}

impl CombFilter {
    fn new(len: usize) -> Self {
        Self {
            buf: vec![0.0; len],
            idx: 0,
            filter_store: 0.0,
        }
    }

    #[inline]
    fn process(&mut self, input: f32, feedback: f32, damp1: f32, damp2: f32) -> f32 {
        let output = self.buf[self.idx];
        self.filter_store = output * damp2 + self.filter_store * damp1;
        if self.filter_store.abs() < 1e-24 {
            self.filter_store = 0.0;
        }
        self.buf[self.idx] = input + self.filter_store * feedback;
        self.idx += 1;
        if self.idx >= self.buf.len() {
            self.idx = 0;
        }
        output
    }
}

struct AllpassFilter {
    buf: Vec<f32>,
    idx: usize,
}

impl AllpassFilter {
    fn new(len: usize) -> Self {
        Self {
            buf: vec![0.0; len],
            idx: 0,
        }
    }

    #[inline]
    fn process(&mut self, input: f32) -> f32 {
        let buf_out = self.buf[self.idx];
        let output = -input + buf_out;
        let next = input + buf_out * 0.5;
        self.buf[self.idx] = if next.abs() < 1e-24 { 0.0 } else { next };
        self.idx += 1;
        if self.idx >= self.buf.len() {
            self.idx = 0;
        }
        output
    }
}

pub struct ReverbNode {
    combs: Vec<CombFilter>,
    allpasses: Vec<AllpassFilter>,
    room_size: f32,
    damping: f32,
    wet: f32,
}

impl ReverbNode {
    pub fn new(room_size: f32, damping: f32, wet: f32) -> Self {
        let combs = COMB_LENGTHS.iter().map(|&l| CombFilter::new(l)).collect();
        let allpasses = ALLPASS_LENGTHS
            .iter()
            .map(|&l| AllpassFilter::new(l))
            .collect();
        let mut node = Self {
            combs,
            allpasses,
            room_size: 0.5,
            damping: 0.5,
            wet: 0.25,
        };
        node.update(room_size, damping, wet);
        node
    }

    pub fn update(&mut self, room_size: f32, damping: f32, wet: f32) {
        self.room_size = room_size.clamp(0.0, 1.0);
        self.damping = damping.clamp(0.0, 1.0);
        self.wet = wet.clamp(0.0, 1.0);
    }

    pub fn process_in_place(&mut self, buf: &mut [f32; DSP_BLOCK_SIZE]) {
        let feedback = 0.68 + self.room_size * 0.27;
        let damp1 = self.damping * 0.65;
        let damp2 = 1.0 - damp1;
        let wet = self.wet;
        let dry = 1.0 - wet * 0.45;

        for s in buf.iter_mut() {
            let x = if s.is_finite() { *s } else { 0.0 };
            let input = x * 0.14;
            let mut out = 0.0f32;
            for comb in &mut self.combs {
                out += comb.process(input, feedback, damp1, damp2);
            }
            for ap in &mut self.allpasses {
                out = ap.process(out);
            }
            *s = (x * dry + out * wet).clamp(-1.5, 1.5);
        }
    }
}

// ---------------------------------------------------------------------------
// 10. Echo / Delay Line (up to 1000 ms, feedback, low-pass tone)
// ---------------------------------------------------------------------------

const MAX_ECHO_SAMPLES: usize = ENGINE_SAMPLE_RATE as usize + 4; // 1000 ms + interpolation guard

pub struct EchoNode {
    buf: Vec<f32>,
    write_idx: usize,
    delay_ms: f32,
    feedback: f32,
    tone_hz: f32,
    mix: f32,
    lp_state: f32,
}

impl EchoNode {
    pub fn new(delay_ms: f32, feedback: f32, tone_hz: f32, mix: f32) -> Self {
        let mut n = Self {
            buf: vec![0.0; MAX_ECHO_SAMPLES],
            write_idx: 0,
            delay_ms: 240.0,
            feedback: 0.35,
            tone_hz: 4500.0,
            mix: 0.3,
            lp_state: 0.0,
        };
        n.update(delay_ms, feedback, tone_hz, mix);
        n
    }

    pub fn update(&mut self, delay_ms: f32, feedback: f32, tone_hz: f32, mix: f32) {
        self.delay_ms = delay_ms.clamp(10.0, 1_000.0);
        self.feedback = feedback.clamp(0.0, 0.90);
        self.tone_hz = tone_hz.clamp(600.0, 16_000.0);
        self.mix = mix.clamp(0.0, 1.0);
    }

    pub fn process_in_place(&mut self, buf: &mut [f32; DSP_BLOCK_SIZE]) {
        let delay_samples = (self.delay_ms * 0.001 * SR).clamp(1.0, (MAX_ECHO_SAMPLES - 2) as f32);
        let delay_int = delay_samples.floor() as usize;
        let frac = delay_samples - delay_int as f32;
        let len = self.buf.len();
        let alpha = (TAU * self.tone_hz / SR).clamp(0.02, 0.95);
        let wet = self.mix;
        let dry = 1.0 - wet * 0.4;

        for s in buf.iter_mut() {
            let x = if s.is_finite() { *s } else { 0.0 };
            let idx0 = (self.write_idx + len - delay_int) % len;
            let idx1 = (idx0 + len - 1) % len;
            let delayed = self.buf[idx0] * (1.0 - frac) + self.buf[idx1] * frac;

            self.lp_state += (delayed - self.lp_state) * alpha;
            if self.lp_state.abs() < 1e-24 {
                self.lp_state = 0.0;
            }

            let fb_sample = (x + self.lp_state * self.feedback).clamp(-1.5, 1.5);
            self.buf[self.write_idx] = fb_sample;
            self.write_idx += 1;
            if self.write_idx >= len {
                self.write_idx = 0;
            }

            *s = (x * dry + self.lp_state * wet).clamp(-1.5, 1.5);
        }
    }
}

// ---------------------------------------------------------------------------
// 11. Modulation (Chorus / Flanger / Tremolo)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum ModulationMode {
    #[default]
    Chorus,
    Flanger,
    Tremolo,
}

const MOD_DELAY_LEN: usize = 2_400; // 50 ms at 48 kHz

pub struct ModulationNode {
    mode: ModulationMode,
    rate_hz: f32,
    depth: f32,
    mix: f32,
    lfo_phase: f32,
    delay_buf: Vec<f32>,
    write_idx: usize,
}

impl ModulationNode {
    pub fn new(mode: ModulationMode, rate_hz: f32, depth: f32, mix: f32) -> Self {
        let mut n = Self {
            mode,
            rate_hz: 1.5,
            depth: 0.5,
            mix: 0.5,
            lfo_phase: 0.0,
            delay_buf: vec![0.0; MOD_DELAY_LEN],
            write_idx: 0,
        };
        n.update(mode, rate_hz, depth, mix);
        n
    }

    pub fn update(&mut self, mode: ModulationMode, rate_hz: f32, depth: f32, mix: f32) {
        self.mode = mode;
        self.rate_hz = rate_hz.clamp(0.1, 20.0);
        self.depth = depth.clamp(0.0, 1.0);
        self.mix = mix.clamp(0.0, 1.0);
    }

    pub fn process_in_place(&mut self, buf: &mut [f32; DSP_BLOCK_SIZE]) {
        let phase_inc = self.rate_hz / SR;
        let len = self.delay_buf.len();
        let wet = self.mix;
        let dry = 1.0 - wet;

        for s in buf.iter_mut() {
            let x = if s.is_finite() { *s } else { 0.0 };
            let lfo = 0.5 + 0.5 * (self.lfo_phase * TAU).sin();
            self.lfo_phase += phase_inc;
            if self.lfo_phase >= 1.0 {
                self.lfo_phase -= 1.0;
            }

            let y = match self.mode {
                ModulationMode::Tremolo => {
                    let gain = 1.0 - self.depth * 0.85 * lfo;
                    x * dry + (x * gain) * wet
                }
                ModulationMode::Chorus | ModulationMode::Flanger => {
                    let (base_ms, swing_ms, fb) = if self.mode == ModulationMode::Chorus {
                        (14.0f32, 10.0f32 * self.depth, 0.12f32)
                    } else {
                        (1.2f32, 5.5f32 * self.depth, 0.45f32)
                    };
                    let delay_samples = ((base_ms + swing_ms * lfo) * 0.001 * SR)
                        .clamp(1.0, (len - 2) as f32);
                    let d_int = delay_samples.floor() as usize;
                    let frac = delay_samples - d_int as f32;
                    let idx0 = (self.write_idx + len - d_int) % len;
                    let idx1 = (idx0 + len - 1) % len;
                    let delayed = self.delay_buf[idx0] * (1.0 - frac) + self.delay_buf[idx1] * frac;

                    self.delay_buf[self.write_idx] = (x + delayed * fb).clamp(-1.5, 1.5);
                    self.write_idx += 1;
                    if self.write_idx >= len {
                        self.write_idx = 0;
                    }
                    x * (1.0 - wet * 0.5) + delayed * wet
                }
            };

            *s = y.clamp(-1.5, 1.5);
        }
    }
}

// ---------------------------------------------------------------------------
// 12. Pitch Quantizer (Lightweight YIN F0 Detector + Micro Pitch-Correction)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum QuantizerScale {
    #[default]
    Chromatic,
    Major,
    Minor,
    Monotone,
}

const YIN_WINDOW: usize = 1024;
const YIN_MAX_LAG: usize = 640; // ~75 Hz at 48 kHz
const YIN_MIN_LAG: usize = 80; // ~600 Hz at 48 kHz
const SHIFT_BUF_LEN: usize = 4096;
const SHIFT_WINDOW: f32 = 1200.0; // 25 ms dual-tap Hann grain

pub struct PitchQuantizerNode {
    scale: QuantizerScale,
    root_note: u8,
    strength: f32,
    // Pre-allocated YIN analysis window & CMND scratch
    analysis_ring: Vec<f32>,
    analysis_pos: usize,
    yin_diff: Vec<f32>,
    // Pre-allocated dual-tap overlap-add pitch shifter
    shift_buf: Vec<f32>,
    shift_write: usize,
    tap_phase: f32,
    smoothed_ratio: f32,
}

impl PitchQuantizerNode {
    pub fn new(scale: QuantizerScale, root_note: u8, strength: f32) -> Self {
        let mut n = Self {
            scale,
            root_note: 0,
            strength: 0.7,
            analysis_ring: vec![0.0; YIN_WINDOW],
            analysis_pos: 0,
            yin_diff: vec![0.0; YIN_MAX_LAG + 1],
            shift_buf: vec![0.0; SHIFT_BUF_LEN],
            shift_write: 0,
            tap_phase: 0.0,
            smoothed_ratio: 1.0,
        };
        n.update(scale, root_note, strength);
        n
    }

    pub fn update(&mut self, scale: QuantizerScale, root_note: u8, strength: f32) {
        self.scale = scale;
        self.root_note = root_note % 12;
        self.strength = strength.clamp(0.0, 1.0);
    }

    fn detect_f0_hz(&mut self) -> Option<f32> {
        // Compute energy gate first to skip unvoiced silence/consonants.
        let mut energy = 0.0f32;
        for &s in &self.analysis_ring {
            energy += s * s;
        }
        if (energy / YIN_WINDOW as f32).sqrt() < 0.015 {
            return None;
        }

        // YIN squared-difference function with stride-2 subsampling for ultra-low CPU (<0.1 ms).
        let n = YIN_WINDOW - YIN_MAX_LAG;
        self.yin_diff[0] = 0.0;
        let mut running_sum = 0.0f32;
        let mut best_tau = 0usize;
        let mut best_cmnd = 1.0f32;

        for tau in 1..=YIN_MAX_LAG {
            let mut sum = 0.0f32;
            let mut i = 0usize;
            while i < n {
                let idx_a = (self.analysis_pos + i) % YIN_WINDOW;
                let idx_b = (self.analysis_pos + i + tau) % YIN_WINDOW;
                let d = self.analysis_ring[idx_a] - self.analysis_ring[idx_b];
                sum += d * d;
                i += 2;
            }
            running_sum += sum;
            let cmnd = if running_sum > 1e-12 {
                sum * (tau as f32) / running_sum
            } else {
                1.0
            };
            self.yin_diff[tau] = cmnd;

            if tau >= YIN_MIN_LAG && cmnd < best_cmnd {
                best_cmnd = cmnd;
                best_tau = tau;
                if cmnd < 0.14 {
                    break;
                }
            }
        }

        if best_tau < YIN_MIN_LAG || best_cmnd > 0.35 {
            return None;
        }
        Some(SR / best_tau as f32)
    }

    fn nearest_scale_midi(&self, midi: f32) -> f32 {
        match self.scale {
            QuantizerScale::Monotone => {
                // Snap voice to comfortable vocal octave around MIDI 48..60 + root_note (~130..247 Hz)
                48.0 + self.root_note as f32
            }
            QuantizerScale::Chromatic => midi.round(),
            QuantizerScale::Major | QuantizerScale::Minor => {
                let intervals: &[i32] = if self.scale == QuantizerScale::Major {
                    &[0, 2, 4, 5, 7, 9, 11]
                } else {
                    &[0, 2, 3, 5, 7, 8, 10]
                };
                let root = self.root_note as i32;
                let base_oct = ((midi.floor() as i32) - root).div_euclid(12);
                let mut best_note = midi.round();
                let mut best_dist = 999.0f32;
                for oct_off in -1..=1 {
                    for &iv in intervals {
                        let candidate = ((base_oct + oct_off) * 12 + root + iv) as f32;
                        let dist = (candidate - midi).abs();
                        if dist < best_dist {
                            best_dist = dist;
                            best_note = candidate;
                        }
                    }
                }
                best_note
            }
        }
    }

    #[inline]
    fn read_delay(&self, delay_samples: f32) -> f32 {
        let d = delay_samples.clamp(1.0, (SHIFT_BUF_LEN - 2) as f32);
        let di = d.floor() as usize;
        let frac = d - di as f32;
        let idx0 = (self.shift_write + SHIFT_BUF_LEN - di) % SHIFT_BUF_LEN;
        let idx1 = (idx0 + SHIFT_BUF_LEN - 1) % SHIFT_BUF_LEN;
        self.shift_buf[idx0] * (1.0 - frac) + self.shift_buf[idx1] * frac
    }

    pub fn process_in_place(&mut self, buf: &mut [f32; DSP_BLOCK_SIZE]) {
        // Push incoming block into rolling YIN analysis window
        for &s in buf.iter() {
            self.analysis_ring[self.analysis_pos] = if s.is_finite() { s } else { 0.0 };
            self.analysis_pos += 1;
            if self.analysis_pos >= YIN_WINDOW {
                self.analysis_pos = 0;
            }
        }

        let target_ratio = if self.strength > 0.01 {
            if let Some(f0) = self.detect_f0_hz() {
                let midi = 69.0 + 12.0 * (f0 / 440.0).log2();
                let quantized_midi = self.nearest_scale_midi(midi);
                let corrected_midi = midi + (quantized_midi - midi) * self.strength;
                let semitone_shift = (corrected_midi - midi).clamp(-6.0, 6.0);
                2.0f32.powf(semitone_shift / 12.0)
            } else {
                1.0
            }
        } else {
            1.0
        };

        // Smooth pitch ratio per block for musical auto-tune glide
        self.smoothed_ratio += (target_ratio - self.smoothed_ratio) * 0.28;

        let rate_delta = (1.0 - self.smoothed_ratio) / SHIFT_WINDOW;
        for s in buf.iter_mut() {
            let x = if s.is_finite() { *s } else { 0.0 };
            self.shift_buf[self.shift_write] = x;

            if (self.smoothed_ratio - 1.0).abs() < 0.002 {
                // Transparent passthrough when pitch is already on note
                self.shift_write = (self.shift_write + 1) % SHIFT_BUF_LEN;
                continue;
            }

            let p1 = self.tap_phase;
            let p2 = (p1 + 0.5).fract();
            let w1 = 0.5 * (1.0 - (TAU * p1).cos());
            let w2 = 0.5 * (1.0 - (TAU * p2).cos());
            let y1 = self.read_delay(16.0 + p1 * SHIFT_WINDOW);
            let y2 = self.read_delay(16.0 + p2 * SHIFT_WINDOW);

            self.tap_phase = (self.tap_phase + rate_delta).rem_euclid(1.0);
            self.shift_write = (self.shift_write + 1) % SHIFT_BUF_LEN;
            *s = (y1 * w1 + y2 * w2).clamp(-1.5, 1.5);
        }
    }
}

/// Deterministic helper PRNG (xorshift32) for zero-allocation DSP noise / glitch effects.
#[derive(Debug, Clone, Copy)]
pub struct FastRng {
    state: u32,
}

impl FastRng {
    pub fn new(seed: u32) -> Self {
        Self {
            state: if seed == 0 { 0x6D2B_79F5 } else { seed },
        }
    }

    #[inline]
    pub fn next_f32_signed(&mut self) -> f32 {
        let mut x = self.state;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.state = x;
        // Convert to [-1.0, 1.0]
        ((x as f32) / (u32::MAX as f32)) * 2.0 - 1.0
    }
}

pub fn hann_fade(progress: f32) -> f32 {
    0.5 * (1.0 - (PI * progress.clamp(0.0, 1.0)).cos())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_voice_block(phase: &mut usize) -> [f32; DSP_BLOCK_SIZE] {
        let mut buf = [0.0f32; DSP_BLOCK_SIZE];
        for s in &mut buf {
            let t = *phase as f32 / SR;
            *s = 0.25 * (TAU * 220.0 * t).sin()
                + 0.14 * (TAU * 440.0 * t).sin()
                + 0.08 * (TAU * 880.0 * t).sin();
            *phase += 1;
        }
        buf
    }

    fn assert_coherent(name: &str, buf: &[f32]) {
        let mut sum_sq = 0.0f32;
        for &s in buf {
            assert!(s.is_finite(), "{name} produced non-finite sample");
            assert!(s.abs() < 2.5, "{name} amplitude exploded: {s}");
            sum_sq += s * s;
        }
        let rms = (sum_sq / buf.len() as f32).sqrt();
        assert!(rms > 0.01, "{name} output collapsed to silence: rms={rms}");
    }

    #[test]
    fn all_core_effect_nodes_are_finite_and_coherent_at_48khz() {
        let mut phase = 0usize;
        let mut eq = EqBandpassNode::new(350.0, 3200.0, 1400.0, 4.0, 1.5);
        let mut sat = SaturationNode::new(0.45, 0.6, -1.0);
        let mut crush = BitcrusherNode::new(3, 8.0, 0.7);
        let mut ring = RingModNode::new(65.0, RingModWaveform::Sine, 0.6);
        let mut ring_tri = RingModNode::new(110.0, RingModWaveform::Triangle, 0.6);
        let mut voc = VocoderNode::new(120.0, 0.9);
        let mut rev = ReverbNode::new(0.6, 0.4, 0.4);
        let mut echo = EchoNode::new(180.0, 0.4, 4200.0, 0.35);
        let mut chorus = ModulationNode::new(ModulationMode::Chorus, 1.8, 0.6, 0.5);
        let mut flanger = ModulationNode::new(ModulationMode::Flanger, 0.6, 0.7, 0.5);
        let mut tremolo = ModulationNode::new(ModulationMode::Tremolo, 5.5, 0.7, 0.8);
        let mut quant = PitchQuantizerNode::new(QuantizerScale::Major, 0, 0.8);

        for block in 0..25 {
            let src = make_voice_block(&mut phase);
            let mut b;

            b = src;
            eq.process_in_place(&mut b);
            if block == 24 { assert_coherent("eq_bandpass", &b); }

            b = src;
            sat.process_in_place(&mut b);
            if block == 24 { assert_coherent("saturation", &b); }

            b = src;
            crush.process_in_place(&mut b);
            if block == 24 { assert_coherent("bitcrusher", &b); }

            b = src;
            ring.process_in_place(&mut b);
            if block == 24 { assert_coherent("ring_mod_sine", &b); }

            b = src;
            ring_tri.process_in_place(&mut b);
            if block == 24 { assert_coherent("ring_mod_tri", &b); }

            b = src;
            voc.process_in_place(&mut b);
            if block == 24 { assert_coherent("vocoder", &b); }

            b = src;
            rev.process_in_place(&mut b);
            if block == 24 { assert_coherent("reverb", &b); }

            b = src;
            echo.process_in_place(&mut b);
            if block == 24 { assert_coherent("echo", &b); }

            b = src;
            chorus.process_in_place(&mut b);
            if block == 24 { assert_coherent("chorus", &b); }

            b = src;
            flanger.process_in_place(&mut b);
            if block == 24 { assert_coherent("flanger", &b); }

            b = src;
            tremolo.process_in_place(&mut b);
            if block == 24 { assert_coherent("tremolo", &b); }

            b = src;
            quant.process_in_place(&mut b);
            if block == 24 { assert_coherent("pitch_quantizer", &b); }
        }
    }
}
