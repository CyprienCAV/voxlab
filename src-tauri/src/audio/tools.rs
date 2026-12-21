use super::dsp::{DSP_BLOCK_SIZE, ENGINE_SAMPLE_RATE};
use rtrb::{Consumer, Producer, RingBuffer};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, AtomicU8, Ordering};
use std::sync::Arc;
use std::thread::{self, JoinHandle};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

pub const LOOP_MAX_SECONDS: usize = 4;
pub const LOOP_MAX_SAMPLES: usize = ENGINE_SAMPLE_RATE as usize * LOOP_MAX_SECONDS; // 192,000 floats
const LOOP_XFADE_SAMPLES: usize = 240; // 5 ms boundary smoothing for click-free loops

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum LoopStatus {
    #[default]
    Idle,
    Recording,
    Ready,
    Playing,
}

impl LoopStatus {
    pub fn to_u8(self) -> u8 {
        match self {
            LoopStatus::Idle => 0,
            LoopStatus::Recording => 1,
            LoopStatus::Ready => 2,
            LoopStatus::Playing => 3,
        }
    }

    pub fn from_u8(v: u8) -> Self {
        match v {
            1 => LoopStatus::Recording,
            2 => LoopStatus::Ready,
            3 => LoopStatus::Playing,
            _ => LoopStatus::Idle,
        }
    }
}

const CMD_NONE: u8 = 0;
const CMD_START_RECORD: u8 = 1;
const CMD_STOP_RECORD: u8 = 2;
const CMD_PLAY: u8 = 3;
const CMD_PAUSE: u8 = 4;
const CMD_CLEAR: u8 = 5;

/// Lock-free atomic command & telemetry bridge for `LoopTester`.
pub struct LoopControl {
    pending_cmd: AtomicU8,
    pub mute_virtual: AtomicBool,
    status: AtomicU8,
    recorded_samples: AtomicU32,
    play_pos: AtomicU32,
}

impl Default for LoopControl {
    fn default() -> Self {
        Self {
            pending_cmd: AtomicU8::new(CMD_NONE),
            mute_virtual: AtomicBool::new(true), // Default: protect Discord/GMod from loop spam
            status: AtomicU8::new(LoopStatus::Idle.to_u8()),
            recorded_samples: AtomicU32::new(0),
            play_pos: AtomicU32::new(0),
        }
    }
}

impl LoopControl {
    pub fn request_start_record(&self) {
        self.pending_cmd.store(CMD_START_RECORD, Ordering::Release);
    }

    pub fn request_stop_record(&self) {
        self.pending_cmd.store(CMD_STOP_RECORD, Ordering::Release);
    }

    pub fn request_playback(&self, playing: bool) {
        self.pending_cmd.store(
            if playing { CMD_PLAY } else { CMD_PAUSE },
            Ordering::Release,
        );
    }

    pub fn request_clear(&self) {
        self.pending_cmd.store(CMD_CLEAR, Ordering::Release);
    }

    pub fn set_mute_virtual(&self, mute: bool) {
        self.mute_virtual.store(mute, Ordering::Relaxed);
    }

    pub fn snapshot(&self) -> (LoopStatus, f32, f32, bool) {
        let st = LoopStatus::from_u8(self.status.load(Ordering::Relaxed));
        let dur = self.recorded_samples.load(Ordering::Relaxed) as f32 / ENGINE_SAMPLE_RATE as f32;
        let pos = self.play_pos.load(Ordering::Relaxed) as f32 / ENGINE_SAMPLE_RATE as f32;
        let mute = self.mute_virtual.load(Ordering::Relaxed);
        (st, dur, pos, mute)
    }

    pub fn reset_idle(&self) {
        self.pending_cmd.store(CMD_NONE, Ordering::Relaxed);
        self.status.store(LoopStatus::Idle.to_u8(), Ordering::Relaxed);
        self.recorded_samples.store(0, Ordering::Relaxed);
        self.play_pos.store(0, Ordering::Relaxed);
    }

    #[inline]
    fn take_command(&self) -> u8 {
        self.pending_cmd.swap(CMD_NONE, Ordering::Acquire)
    }
}

/// Pre-allocated 4-second lock-free Voice Lab loop buffer owned exclusively by the DSP thread.
/// Performs zero heap allocations during recording or looped playback.
pub struct LoopTester {
    buffer: Vec<f32>,
    recorded_len: usize,
    play_pos: usize,
    state: LoopStatus,
}

impl Default for LoopTester {
    fn default() -> Self {
        Self::new()
    }
}

impl LoopTester {
    pub fn new() -> Self {
        Self {
            buffer: vec![0.0; LOOP_MAX_SAMPLES],
            recorded_len: 0,
            play_pos: 0,
            state: LoopStatus::Idle,
        }
    }

    pub fn state(&self) -> LoopStatus {
        self.state
    }

    pub fn recorded_len(&self) -> usize {
        self.recorded_len
    }

    /// Processes a post-CleanMic 480-sample block according to lock-free `LoopControl`.
    /// Returns `true` when the virtual output (VB-CABLE) should be muted during loop auditioning.
    pub fn process_post_clean_mic(
        &mut self,
        clean_buf: &mut [f32; DSP_BLOCK_SIZE],
        ctrl: &LoopControl,
    ) -> bool {
        match ctrl.take_command() {
            CMD_START_RECORD => {
                self.recorded_len = 0;
                self.play_pos = 0;
                self.state = LoopStatus::Recording;
            }
            CMD_STOP_RECORD => {
                if self.state == LoopStatus::Recording {
                    self.play_pos = 0;
                    self.state = if self.recorded_len >= DSP_BLOCK_SIZE {
                        LoopStatus::Ready
                    } else {
                        self.recorded_len = 0;
                        LoopStatus::Idle
                    };
                }
            }
            CMD_PLAY => {
                if self.recorded_len >= DSP_BLOCK_SIZE {
                    self.state = LoopStatus::Playing;
                }
            }
            CMD_PAUSE => {
                if self.state == LoopStatus::Playing {
                    self.state = LoopStatus::Ready;
                }
            }
            CMD_CLEAR => {
                self.recorded_len = 0;
                self.play_pos = 0;
                self.state = LoopStatus::Idle;
            }
            _ => {}
        }

        match self.state {
            LoopStatus::Recording => {
                let remaining = LOOP_MAX_SAMPLES.saturating_sub(self.recorded_len);
                let to_copy = remaining.min(DSP_BLOCK_SIZE);
                if to_copy > 0 {
                    self.buffer[self.recorded_len..self.recorded_len + to_copy]
                        .copy_from_slice(&clean_buf[..to_copy]);
                    self.recorded_len += to_copy;
                }
                if self.recorded_len >= LOOP_MAX_SAMPLES {
                    self.play_pos = 0;
                    self.state = LoopStatus::Playing;
                }
            }
            LoopStatus::Playing if self.recorded_len >= DSP_BLOCK_SIZE => {
                let len = self.recorded_len;
                let fade = LOOP_XFADE_SAMPLES.min(len / 4).max(1);
                for slot in clean_buf.iter_mut() {
                    let idx = self.play_pos;
                    let mut sample = self.buffer[idx];
                    // Apply tiny 5 ms edge taper to guarantee click-free loop wraparound
                    if idx < fade {
                        sample *= idx as f32 / fade as f32;
                    } else if idx + fade >= len {
                        sample *= (len - 1 - idx) as f32 / fade as f32;
                    }
                    *slot = sample;
                    self.play_pos += 1;
                    if self.play_pos >= len {
                        self.play_pos = 0;
                    }
                }
            }
            _ => {}
        }

        ctrl.status.store(self.state.to_u8(), Ordering::Relaxed);
        ctrl.recorded_samples
            .store(self.recorded_len as u32, Ordering::Relaxed);
        ctrl.play_pos.store(self.play_pos as u32, Ordering::Relaxed);

        self.state == LoopStatus::Playing && ctrl.mute_virtual.load(Ordering::Relaxed)
    }
}

// ---------------------------------------------------------------------------
// Lock-Free WAV Recorder (48 kHz Mono 16-bit PCM via hound on dedicated thread)
// ---------------------------------------------------------------------------

const WAV_RING_CAPACITY: usize = ENGINE_SAMPLE_RATE as usize * 2; // 2 s lock-free headroom

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordingStatus {
    pub is_recording: bool,
    pub file_path: Option<String>,
    pub duration_sec: f32,
}

pub struct WavRecorderHandle {
    stop_flag: Arc<AtomicBool>,
    samples_written: Arc<AtomicU64>,
    file_path: PathBuf,
    writer_thread: Option<JoinHandle<Result<(), String>>>,
}

impl WavRecorderHandle {
    /// Spawns a dedicated disk-writer thread reading from a lock-free `rtrb` ring buffer.
    /// Returns the recorder handle + the SPSC `Producer<f32>` to hand to the DSP thread.
    pub fn start(recordings_dir: &Path) -> Result<(Self, Producer<f32>), String> {
        fs::create_dir_all(recordings_dir)
            .map_err(|e| format!("Impossible de créer le dossier recordings : {e}"))?;

        let ts = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let file_path = recordings_dir.join(format!("voxlab_{ts}.wav"));

        let spec = hound::WavSpec {
            channels: 1,
            sample_rate: ENGINE_SAMPLE_RATE,
            bits_per_sample: 16,
            sample_format: hound::SampleFormat::Int,
        };
        let mut writer = hound::WavWriter::create(&file_path, spec)
            .map_err(|e| format!("Impossible de créer le fichier WAV : {e}"))?;

        let (prod, mut cons): (Producer<f32>, Consumer<f32>) = RingBuffer::new(WAV_RING_CAPACITY);
        let stop_flag = Arc::new(AtomicBool::new(false));
        let samples_written = Arc::new(AtomicU64::new(0));

        let t_stop = Arc::clone(&stop_flag);
        let t_written = Arc::clone(&samples_written);

        let writer_thread = thread::Builder::new()
            .name("voxlab-wav-writer".to_string())
            .spawn(move || -> Result<(), String> {
                let drain = |c: &mut Consumer<f32>, w: &mut hound::WavWriter<_>| -> Result<usize, String> {
                    let avail = c.slots();
                    if avail == 0 {
                        return Ok(0);
                    }
                    let chunk = c
                        .read_chunk(avail)
                        .map_err(|e| format!("Erreur lecture ringbuffer WAV : {e}"))?;
                    let (first, second) = chunk.as_slices();
                    for &s in first.iter().chain(second.iter()) {
                        let clamped = if s.is_finite() {
                            s.clamp(-1.0, 1.0)
                        } else {
                            0.0
                        };
                        let pcm = (clamped * 32_767.0).round() as i16;
                        w.write_sample(pcm)
                            .map_err(|e| format!("Erreur écriture WAV : {e}"))?;
                    }
                    let count = first.len() + second.len();
                    chunk.commit_all();
                    t_written.fetch_add(count as u64, Ordering::Relaxed);
                    Ok(count)
                };

                while !t_stop.load(Ordering::Acquire) {
                    let written = drain(&mut cons, &mut writer)?;
                    if written == 0 {
                        thread::sleep(Duration::from_millis(8));
                    }
                }
                // Flush any remaining buffered samples before finalizing WAV header
                let _ = drain(&mut cons, &mut writer);
                writer
                    .finalize()
                    .map_err(|e| format!("Erreur finalisation fichier WAV : {e}"))?;
                Ok(())
            })
            .map_err(|e| format!("Impossible de créer le thread d'enregistrement WAV : {e}"))?;

        Ok((
            Self {
                stop_flag,
                samples_written,
                file_path,
                writer_thread: Some(writer_thread),
            },
            prod,
        ))
    }

    pub fn file_path_string(&self) -> String {
        self.file_path.to_string_lossy().into_owned()
    }

    pub fn duration_sec(&self) -> f32 {
        self.samples_written.load(Ordering::Relaxed) as f32 / ENGINE_SAMPLE_RATE as f32
    }

    pub fn samples_written_arc(&self) -> Arc<AtomicU64> {
        Arc::clone(&self.samples_written)
    }

    pub fn stop(mut self) -> Result<RecordingStatus, String> {
        self.stop_flag.store(true, Ordering::Release);
        if let Some(handle) = self.writer_thread.take() {
            match handle.join() {
                Ok(res) => res?,
                Err(_) => return Err("Le thread d'enregistrement WAV a paniqué.".to_string()),
            }
        }
        Ok(RecordingStatus {
            is_recording: false,
            file_path: Some(self.file_path_string()),
            duration_sec: self.duration_sec(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f32::consts::TAU;

    #[test]
    fn loop_tester_records_and_plays_back_lock_free() {
        let mut tester = LoopTester::new();
        let ctrl = LoopControl::default();
        let mut buf = [0.0f32; DSP_BLOCK_SIZE];

        assert_eq!(tester.state(), LoopStatus::Idle);
        ctrl.request_start_record();

        // Record 10 blocks (100 ms) of a 440 Hz tone
        let mut phase = 0usize;
        for _ in 0..10 {
            for s in &mut buf {
                *s = 0.5 * (TAU * 440.0 * (phase as f32) / ENGINE_SAMPLE_RATE as f32).sin();
                phase += 1;
            }
            let muted = tester.process_post_clean_mic(&mut buf, &ctrl);
            assert!(!muted, "Virtual output should not be muted while recording");
        }
        assert_eq!(tester.recorded_len(), DSP_BLOCK_SIZE * 10);

        ctrl.request_stop_record();
        buf.fill(0.0);
        tester.process_post_clean_mic(&mut buf, &ctrl);
        assert_eq!(tester.state(), LoopStatus::Ready);

        // Start playback -> replaces silence input with recorded loop & mutes virtual output
        ctrl.request_playback(true);
        let mut playback_energy = 0.0f32;
        for _ in 0..15 {
            buf.fill(0.0);
            let muted = tester.process_post_clean_mic(&mut buf, &ctrl);
            assert!(muted, "Default mute_virtual should mute VB-CABLE during loop playback");
            for &s in &buf {
                assert!(s.is_finite());
                playback_energy += s * s;
            }
        }
        assert!(playback_energy > 10.0, "Loop playback should reproduce recorded tone");

        ctrl.request_clear();
        buf.fill(0.0);
        tester.process_post_clean_mic(&mut buf, &ctrl);
        assert_eq!(tester.state(), LoopStatus::Idle);
        assert_eq!(tester.recorded_len(), 0);
    }

    #[test]
    fn wav_recorder_writes_valid_48khz_16bit_mono_wav() {
        let tmp_dir = std::env::temp_dir().join("voxlab_wav_test");
        let (handle, mut prod) =
            WavRecorderHandle::start(&tmp_dir).expect("Failed to start WavRecorder");
        let path = PathBuf::from(handle.file_path_string());

        for i in 0..(DSP_BLOCK_SIZE * 10) {
            let s = 0.4 * (TAU * 440.0 * (i as f32) / ENGINE_SAMPLE_RATE as f32).sin();
            prod.push(s).expect("WAV ring buffer overflow");
        }
        thread::sleep(Duration::from_millis(30));

        let status = handle.stop().expect("Failed to finalize WAV");
        assert!(!status.is_recording);
        assert!(status.duration_sec >= 0.09, "Expected ~0.1 s duration");

        let reader = hound::WavReader::open(&path).expect("Failed to reopen written WAV");
        let spec = reader.spec();
        assert_eq!(spec.channels, 1);
        assert_eq!(spec.sample_rate, 48_000);
        assert_eq!(spec.bits_per_sample, 16);
        assert_eq!(reader.len(), (DSP_BLOCK_SIZE * 10) as u32);

        let _ = fs::remove_file(&path);
        let _ = fs::remove_dir(&tmp_dir);
    }
}
