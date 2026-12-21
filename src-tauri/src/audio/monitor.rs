use super::engine::AudioEngineState;
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, State};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioLevelPayload {
    pub rms_db: f32,
    pub peak_db: f32,
    pub rms_linear: f32,
    pub peak_linear: f32,
    pub clipping: bool,
    pub active: bool,
}

impl AudioLevelPayload {
    pub fn silent(active: bool) -> Self {
        Self {
            rms_db: -96.0,
            peak_db: -96.0,
            rms_linear: 0.0,
            peak_linear: 0.0,
            clipping: false,
            active,
        }
    }
}

pub struct AudioMonitorState {
    inner: Mutex<Option<platform::MonitorHandle>>,
}

impl Default for AudioMonitorState {
    fn default() -> Self {
        Self {
            inner: Mutex::new(None),
        }
    }
}

impl AudioMonitorState {
    pub fn stop(&self, app: Option<&AppHandle>) {
        if let Ok(mut guard) = self.inner.lock() {
            if let Some(handle) = guard.take() {
                handle.stop();
            }
        }
        if let Some(handle) = app {
            let _ = handle.emit("audio-level", AudioLevelPayload::silent(false));
        }
    }
}

#[tauri::command]
pub fn start_input_monitor(
    app: AppHandle,
    state: State<'_, AudioMonitorState>,
    engine: State<'_, AudioEngineState>,
    device_id: Option<String>,
    refresh_hz: Option<u32>,
) -> Result<(), String> {
    let clamped_hz = refresh_hz.unwrap_or(30).clamp(5, 60);

    // If the full Milestone 2 audio engine is already running, reuse its live `audio-level`
    // telemetry stream instead of opening a duplicate WASAPI capture handle on the microphone.
    if engine.is_running() {
        engine.set_telemetry_refresh_hz(clamped_hz);
        state.stop(None);
        return Ok(());
    }

    state.stop(None);

    let handle = platform::start_monitor(app, device_id, clamped_hz)?;
    let mut guard = state
        .inner
        .lock()
        .map_err(|_| "Verrou interne du moniteur audio corrompu.".to_string())?;
    *guard = Some(handle);
    Ok(())
}

#[tauri::command]
pub fn stop_input_monitor(
    app: AppHandle,
    state: State<'_, AudioMonitorState>,
    engine: State<'_, AudioEngineState>,
) -> Result<(), String> {
    if engine.is_running() {
        state.stop(None);
    } else {
        state.stop(Some(&app));
    }
    Ok(())
}

#[cfg(target_os = "windows")]
mod platform {
    use super::AudioLevelPayload;
    use crate::audio::devices::{list_audio_devices_internal, AudioDirection};
    use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
    use cpal::{FromSample, Sample, SampleFormat};
    use std::sync::atomic::{AtomicU32, Ordering};
    use std::sync::{mpsc, Arc};
    use std::thread::{self, JoinHandle};
    use std::time::Duration;
    use tauri::{AppHandle, Emitter};

    pub struct MonitorHandle {
        stop_tx: mpsc::Sender<()>,
        join_handle: Option<JoinHandle<()>>,
    }

    impl MonitorHandle {
        pub fn stop(mut self) {
            let _ = self.stop_tx.send(());
            if let Some(handle) = self.join_handle.take() {
                let _ = handle.join();
            }
        }
    }

    #[inline]
    fn atomic_store_max(target: &AtomicU32, value: f32) {
        let mut current_bits = target.load(Ordering::Relaxed);
        loop {
            let current = f32::from_bits(current_bits);
            if value <= current {
                break;
            }
            match target.compare_exchange_weak(
                current_bits,
                value.to_bits(),
                Ordering::Relaxed,
                Ordering::Relaxed,
            ) {
                Ok(_) => break,
                Err(next_bits) => current_bits = next_bits,
            }
        }
    }

    #[inline]
    fn process_samples<T: Sample>(data: &[T], rms_acc: &AtomicU32, peak_acc: &AtomicU32)
    where
        f32: FromSample<T>,
    {
        if data.is_empty() {
            return;
        }
        let mut sum_sq = 0.0f32;
        let mut buf_peak = 0.0f32;
        for &sample in data {
            let s: f32 = f32::from_sample(sample);
            let abs_s = s.abs();
            if abs_s > buf_peak {
                buf_peak = abs_s;
            }
            sum_sq += s * s;
        }
        let buf_rms = (sum_sq / data.len() as f32).sqrt();
        atomic_store_max(rms_acc, buf_rms);
        atomic_store_max(peak_acc, buf_peak);
    }

    #[inline]
    fn linear_to_dbfs(linear: f32) -> f32 {
        if linear <= 1.584_893_2e-5 {
            -96.0
        } else {
            (20.0 * linear.log10()).clamp(-96.0, 0.0)
        }
    }

    fn resolve_cpal_input_device(device_id: Option<&str>) -> Result<cpal::Device, String> {
        let host = cpal::default_host();

        if let Some(requested_id) = device_id.filter(|id| !id.trim().is_empty()) {
            let devices = list_audio_devices_internal()?;
            let target_device = devices
                .into_iter()
                .find(|d| d.direction == AudioDirection::Input && d.id == requested_id);

            if let Some(target) = target_device {
                let cpal_devices = host
                    .input_devices()
                    .map_err(|e| format!("Échec d'énumération des entrées cpal : {e}"))?;

                for dev in cpal_devices {
                    if let Ok(name) = dev.name() {
                        if name == target.name
                            || (!target.device_desc.is_empty() && name == target.device_desc)
                        {
                            return Ok(dev);
                        }
                    }
                }
            }
        }

        host.default_input_device()
            .ok_or_else(|| "Aucun microphone d'entrée WASAPI actif détecté.".to_string())
    }

    pub fn start_monitor(
        app: AppHandle,
        device_id: Option<String>,
        refresh_hz: u32,
    ) -> Result<MonitorHandle, String> {
        let (stop_tx, stop_rx) = mpsc::channel::<()>();
        let (ready_tx, ready_rx) = mpsc::channel::<Result<(), String>>();

        let join_handle = thread::Builder::new()
            .name("voxlab-input-monitor".to_string())
            .spawn(move || {
                let device = match resolve_cpal_input_device(device_id.as_deref()) {
                    Ok(d) => d,
                    Err(err) => {
                        let _ = ready_tx.send(Err(err));
                        return;
                    }
                };

                let supported_config = match device.default_input_config() {
                    Ok(cfg) => cfg,
                    Err(err) => {
                        let _ = ready_tx.send(Err(format!(
                            "Impossible de lire la configuration d'entrée du microphone : {err}"
                        )));
                        return;
                    }
                };

                let rms_acc = Arc::new(AtomicU32::new(0.0f32.to_bits()));
                let peak_acc = Arc::new(AtomicU32::new(0.0f32.to_bits()));

                let rms_cb = Arc::clone(&rms_acc);
                let peak_cb = Arc::clone(&peak_acc);
                let err_app = app.clone();
                let err_fn = move |_err| {
                    let _ = err_app.emit("audio-level", AudioLevelPayload::silent(false));
                };

                let stream_config: cpal::StreamConfig = supported_config.clone().into();
                let stream_result = match supported_config.sample_format() {
                    SampleFormat::F32 => device.build_input_stream(
                        &stream_config,
                        move |data: &[f32], _| process_samples(data, &rms_cb, &peak_cb),
                        err_fn,
                        None,
                    ),
                    SampleFormat::I16 => device.build_input_stream(
                        &stream_config,
                        move |data: &[i16], _| process_samples(data, &rms_cb, &peak_cb),
                        err_fn,
                        None,
                    ),
                    SampleFormat::U16 => device.build_input_stream(
                        &stream_config,
                        move |data: &[u16], _| process_samples(data, &rms_cb, &peak_cb),
                        err_fn,
                        None,
                    ),
                    SampleFormat::I32 => device.build_input_stream(
                        &stream_config,
                        move |data: &[i32], _| process_samples(data, &rms_cb, &peak_cb),
                        err_fn,
                        None,
                    ),
                    SampleFormat::I8 => device.build_input_stream(
                        &stream_config,
                        move |data: &[i8], _| process_samples(data, &rms_cb, &peak_cb),
                        err_fn,
                        None,
                    ),
                    SampleFormat::U8 => device.build_input_stream(
                        &stream_config,
                        move |data: &[u8], _| process_samples(data, &rms_cb, &peak_cb),
                        err_fn,
                        None,
                    ),
                    other => {
                        let _ = ready_tx.send(Err(format!(
                            "Format d'échantillonnage microphone non supporté : {other:?}"
                        )));
                        return;
                    }
                };

                let stream = match stream_result {
                    Ok(s) => s,
                    Err(err) => {
                        let _ = ready_tx.send(Err(format!(
                            "Impossible d'ouvrir le flux d'entrée WASAPI : {err}"
                        )));
                        return;
                    }
                };

                if let Err(err) = stream.play() {
                    let _ = ready_tx.send(Err(format!(
                        "Impossible de démarrer la capture microphone WASAPI : {err}"
                    )));
                    return;
                }

                let _ = ready_tx.send(Ok(()));

                let interval = Duration::from_millis((1000 / refresh_hz.max(1)) as u64);
                loop {
                    match stop_rx.recv_timeout(interval) {
                        Ok(()) | Err(mpsc::RecvTimeoutError::Disconnected) => break,
                        Err(mpsc::RecvTimeoutError::Timeout) => {
                            let rms_linear = f32::from_bits(
                                rms_acc.swap(0.0f32.to_bits(), Ordering::Relaxed),
                            )
                            .clamp(0.0, 1.0);
                            let peak_linear = f32::from_bits(
                                peak_acc.swap(0.0f32.to_bits(), Ordering::Relaxed),
                            )
                            .clamp(0.0, 1.0);

                            let payload = AudioLevelPayload {
                                rms_db: linear_to_dbfs(rms_linear),
                                peak_db: linear_to_dbfs(peak_linear),
                                rms_linear,
                                peak_linear,
                                clipping: peak_linear >= 0.99,
                                active: true,
                            };

                            let _ = app.emit("audio-level", payload);
                        }
                    }
                }

                drop(stream);
                let _ = app.emit("audio-level", AudioLevelPayload::silent(false));
            })
            .map_err(|e| format!("Impossible de créer le thread du moniteur audio : {e}"))?;

        match ready_rx.recv() {
            Ok(Ok(())) => Ok(MonitorHandle {
                stop_tx,
                join_handle: Some(join_handle),
            }),
            Ok(Err(err)) => {
                let _ = join_handle.join();
                Err(err)
            }
            Err(_) => {
                let _ = join_handle.join();
                Err("Le thread du moniteur audio s'est arrêté inopinément.".to_string())
            }
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod platform {
    use super::AudioLevelPayload;
    use tauri::{AppHandle, Emitter};

    pub struct MonitorHandle;

    impl MonitorHandle {
        pub fn stop(self) {}
    }

    pub fn start_monitor(
        app: AppHandle,
        _device_id: Option<String>,
        _refresh_hz: u32,
    ) -> Result<MonitorHandle, String> {
        let _ = app.emit("audio-level", AudioLevelPayload::silent(false));
        Ok(MonitorHandle)
    }
}
