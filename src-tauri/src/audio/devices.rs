use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AudioDirection {
    Input,
    Output,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioDeviceInfo {
    /// Native Windows WASAPI Endpoint ID (GUID), e.g. `{0.0.1.00000000}.{...}`
    pub id: String,
    /// Full friendly name (`PKEY_Device_FriendlyName`), e.g. `VoxLab Microphone (VB-Audio Virtual Cable)`
    pub name: String,
    /// Editable short endpoint description (`PKEY_Device_DeviceDesc`), e.g. `VoxLab Microphone`
    pub device_desc: String,
    /// Hardware/driver adapter name (`PKEY_DeviceInterface_FriendlyName`), e.g. `VB-Audio Virtual Cable`
    pub adapter_name: String,
    pub direction: AudioDirection,
    pub is_default: bool,
    pub is_vbcable: bool,
}

pub fn is_vbcable_adapter(adapter_name: &str, friendly_name: &str) -> bool {
    let adapter = adapter_name.to_ascii_lowercase();
    let friendly = friendly_name.to_ascii_lowercase();
    adapter.contains("vb-audio virtual cable") || friendly.contains("vb-audio virtual cable")
}

#[tauri::command]
pub fn list_audio_devices() -> Result<Vec<AudioDeviceInfo>, String> {
    list_audio_devices_internal()
}

#[cfg(target_os = "windows")]
pub(crate) mod platform {
    use super::{is_vbcable_adapter, AudioDeviceInfo, AudioDirection};
    use windows::core::PWSTR;
    use windows::Win32::Devices::FunctionDiscovery::{
        PKEY_DeviceInterface_FriendlyName, PKEY_Device_DeviceDesc, PKEY_Device_FriendlyName,
    };
    use windows::Win32::Foundation::{RPC_E_CHANGED_MODE, S_FALSE, S_OK};
    use windows::Win32::Media::Audio::{
        eCapture, eConsole, eRender, EDataFlow, IMMDeviceEnumerator, MMDeviceEnumerator,
        DEVICE_STATE_ACTIVE,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL,
        COINIT_MULTITHREADED, STGM_READ,
    };
    use windows::Win32::UI::Shell::PropertiesSystem::{IPropertyStore, PROPERTYKEY};

    /// RAII COM initializer safe to use on threads that may already be STA (Tauri/WebView2).
    pub(crate) struct ComGuard {
        should_uninit: bool,
    }

    impl ComGuard {
        pub(crate) fn init() -> Result<Self, String> {
            let hr = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
            if hr == S_OK || hr == S_FALSE {
                Ok(Self {
                    should_uninit: true,
                })
            } else if hr == RPC_E_CHANGED_MODE {
                Ok(Self {
                    should_uninit: false,
                })
            } else {
                Err(format!("Échec d'initialisation COM Windows ({hr:?})"))
            }
        }
    }

    impl Drop for ComGuard {
        fn drop(&mut self) {
            if self.should_uninit {
                unsafe {
                    CoUninitialize();
                }
            }
        }
    }

    unsafe fn pwstr_to_string_and_free(ptr: PWSTR) -> Option<String> {
        if ptr.is_null() {
            return None;
        }
        let text = ptr.to_string().ok();
        CoTaskMemFree(Some(ptr.0 as *const _));
        text
    }

    unsafe fn read_property_string(store: &IPropertyStore, key: &PROPERTYKEY) -> String {
        match store.GetValue(key) {
            Ok(prop) => prop.to_string().trim().to_string(),
            Err(_) => String::new(),
        }
    }

    unsafe fn get_default_endpoint_id(
        enumerator: &IMMDeviceEnumerator,
        flow: EDataFlow,
    ) -> Option<String> {
        let device = enumerator.GetDefaultAudioEndpoint(flow, eConsole).ok()?;
        let id_ptr = device.GetId().ok()?;
        pwstr_to_string_and_free(id_ptr)
    }

    unsafe fn enumerate_direction(
        enumerator: &IMMDeviceEnumerator,
        flow: EDataFlow,
        direction: AudioDirection,
    ) -> Result<Vec<AudioDeviceInfo>, String> {
        let default_id = get_default_endpoint_id(enumerator, flow);
        let collection = enumerator
            .EnumAudioEndpoints(flow, DEVICE_STATE_ACTIVE)
            .map_err(|e| format!("Échec EnumAudioEndpoints ({direction:?}): {e}"))?;

        let count = collection
            .GetCount()
            .map_err(|e| format!("Échec GetCount sur les périphériques audio : {e}"))?;

        let mut devices = Vec::with_capacity(count as usize);

        for index in 0..count {
            let Ok(device) = collection.Item(index) else {
                continue;
            };
            let Ok(id_ptr) = device.GetId() else {
                continue;
            };
            let Some(id) = pwstr_to_string_and_free(id_ptr) else {
                continue;
            };

            let (name, device_desc, adapter_name) = match device.OpenPropertyStore(STGM_READ) {
                Ok(store) => {
                    let friendly = read_property_string(&store, &PKEY_Device_FriendlyName);
                    let desc = read_property_string(&store, &PKEY_Device_DeviceDesc);
                    let adapter =
                        read_property_string(&store, &PKEY_DeviceInterface_FriendlyName);
                    (friendly, desc, adapter)
                }
                Err(_) => (String::new(), String::new(), String::new()),
            };

            let display_name = if !name.is_empty() {
                name
            } else if !device_desc.is_empty() {
                device_desc.clone()
            } else {
                id.clone()
            };

            let is_default = default_id.as_deref() == Some(id.as_str());
            let is_vbcable = is_vbcable_adapter(&adapter_name, &display_name);

            devices.push(AudioDeviceInfo {
                id,
                name: display_name,
                device_desc,
                adapter_name,
                direction,
                is_default,
                is_vbcable,
            });
        }

        Ok(devices)
    }

    pub fn list_audio_devices_internal() -> Result<Vec<AudioDeviceInfo>, String> {
        let _com = ComGuard::init()?;

        let enumerator: IMMDeviceEnumerator =
            unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) }
                .map_err(|e| format!("Impossible d'instancier IMMDeviceEnumerator : {e}"))?;

        let mut devices = Vec::new();
        devices.extend(unsafe { enumerate_direction(&enumerator, eCapture, AudioDirection::Input)? });
        devices.extend(unsafe { enumerate_direction(&enumerator, eRender, AudioDirection::Output)? });

        devices.sort_by(|a, b| {
            a.direction
                .cmp(&b.direction)
                .then_with(|| b.is_default.cmp(&a.is_default))
                .then_with(|| b.is_vbcable.cmp(&a.is_vbcable))
                .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
        });

        Ok(devices)
    }
}

#[cfg(not(target_os = "windows"))]
mod platform {
    use super::AudioDeviceInfo;

    /// Non-Windows fallback: returns an empty device list without fabricating fake devices.
    pub fn list_audio_devices_internal() -> Result<Vec<AudioDeviceInfo>, String> {
        Ok(Vec::new())
    }
}

pub use platform::list_audio_devices_internal;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoopbackCheckResult {
    pub has_loopback_risk: bool,
    pub monitor_is_vbcable: bool,
    pub resolved_input_name: Option<String>,
    pub resolved_virtual_name: Option<String>,
    pub reason: Option<String>,
}

/// Detects whether the effective microphone input and virtual output both point to VB-CABLE,
/// which would create an immediate infinite Larsen / acoustic feedback loop.
pub fn is_loopback_risk(
    devices: &[AudioDeviceInfo],
    input_device_id: Option<&str>,
    virtual_output_device_id: Option<&str>,
    monitor_device_id: Option<&str>,
) -> LoopbackCheckResult {
    let resolved_input = input_device_id
        .filter(|id| !id.trim().is_empty())
        .and_then(|id| {
            devices
                .iter()
                .find(|d| d.direction == AudioDirection::Input && d.id == id)
        })
        .or_else(|| {
            devices
                .iter()
                .find(|d| d.direction == AudioDirection::Input && d.is_default)
        })
        .or_else(|| devices.iter().find(|d| d.direction == AudioDirection::Input));

    let resolved_virtual = virtual_output_device_id
        .filter(|id| !id.trim().is_empty())
        .and_then(|id| {
            devices
                .iter()
                .find(|d| d.direction == AudioDirection::Output && d.id == id)
        })
        .or_else(|| {
            devices
                .iter()
                .find(|d| d.direction == AudioDirection::Output && d.is_vbcable)
        })
        .or_else(|| {
            devices
                .iter()
                .find(|d| d.direction == AudioDirection::Output && d.is_default)
        });

    let resolved_monitor = monitor_device_id
        .filter(|id| !id.trim().is_empty())
        .and_then(|id| {
            devices
                .iter()
                .find(|d| d.direction == AudioDirection::Output && d.id == id)
        })
        .or_else(|| {
            devices
                .iter()
                .find(|d| d.direction == AudioDirection::Output && d.is_default)
        });

    let input_is_vb = resolved_input.map(|d| d.is_vbcable).unwrap_or(false);
    let virtual_is_vb = resolved_virtual.map(|d| d.is_vbcable).unwrap_or(false);
    let monitor_is_vb = resolved_monitor.map(|d| d.is_vbcable).unwrap_or(false);
    let has_loopback_risk = input_is_vb && virtual_is_vb;

    let reason = if has_loopback_risk {
        Some(
            "Boucle audio (Larsen) détectée : votre micro d'entrée ET votre sortie virtuelle pointent tous deux vers VB-CABLE. Sélectionnez votre vrai microphone physique en entrée."
                .to_string(),
        )
    } else if monitor_is_vb {
        Some(
            "La sortie casque (« M'écouter ») pointe vers VB-CABLE : sélectionnez votre casque physique pour éviter un écho dans votre micro virtuel."
                .to_string(),
        )
    } else {
        None
    };

    LoopbackCheckResult {
        has_loopback_risk,
        monitor_is_vbcable: monitor_is_vb,
        resolved_input_name: resolved_input.map(|d| d.name.clone()),
        resolved_virtual_name: resolved_virtual.map(|d| d.name.clone()),
        reason,
    }
}

#[tauri::command]
pub fn check_loopback_guard(
    config_state: tauri::State<'_, crate::config::ConfigState>,
) -> Result<LoopbackCheckResult, String> {
    let cfg = config_state.snapshot()?;
    let devices = list_audio_devices_internal()?;
    Ok(is_loopback_risk(
        &devices,
        cfg.input_device_id.as_deref(),
        cfg.virtual_output_device_id.as_deref(),
        cfg.monitor_device_id.as_deref(),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_devices() -> Vec<AudioDeviceInfo> {
        vec![
            AudioDeviceInfo {
                id: "mic-usb".into(),
                name: "HyperX QuadCast".into(),
                device_desc: "HyperX QuadCast".into(),
                adapter_name: "USB Audio".into(),
                direction: AudioDirection::Input,
                is_default: true,
                is_vbcable: false,
            },
            AudioDeviceInfo {
                id: "vb-cap".into(),
                name: "VoxLab Microphone (VB-Audio Virtual Cable)".into(),
                device_desc: "VoxLab Microphone".into(),
                adapter_name: "VB-Audio Virtual Cable".into(),
                direction: AudioDirection::Input,
                is_default: false,
                is_vbcable: true,
            },
            AudioDeviceInfo {
                id: "vb-ren".into(),
                name: "VoxLab Engine Input (VB-Audio Virtual Cable)".into(),
                device_desc: "VoxLab Engine Input".into(),
                adapter_name: "VB-Audio Virtual Cable".into(),
                direction: AudioDirection::Output,
                is_default: false,
                is_vbcable: true,
            },
            AudioDeviceInfo {
                id: "headset".into(),
                name: "Beyerdynamic DT 990".into(),
                device_desc: "Beyerdynamic DT 990".into(),
                adapter_name: "Realtek Audio".into(),
                direction: AudioDirection::Output,
                is_default: true,
                is_vbcable: false,
            },
        ]
    }

    #[test]
    fn loopback_guard_flags_vbcable_input_to_vbcable_output() {
        let devices = sample_devices();

        // Safe routing: physical mic -> VB-CABLE, headphones -> headset
        let safe = is_loopback_risk(&devices, Some("mic-usb"), Some("vb-ren"), Some("headset"));
        assert!(!safe.has_loopback_risk);
        assert!(!safe.monitor_is_vbcable);

        // Dangerous Larsen loop: VB-CABLE capture -> VB-CABLE render
        let danger = is_loopback_risk(&devices, Some("vb-cap"), Some("vb-ren"), Some("headset"));
        assert!(danger.has_loopback_risk);
        assert!(danger.reason.is_some());

        // Auto-detected VB-CABLE output when virtual_output_device_id is None
        let danger_auto = is_loopback_risk(&devices, Some("vb-cap"), None, Some("headset"));
        assert!(danger_auto.has_loopback_risk);

        // Monitor accidentally pointed at VB-CABLE
        let mon_warn = is_loopback_risk(&devices, Some("mic-usb"), Some("vb-ren"), Some("vb-ren"));
        assert!(!mon_warn.has_loopback_risk);
        assert!(mon_warn.monitor_is_vbcable);
    }
}

