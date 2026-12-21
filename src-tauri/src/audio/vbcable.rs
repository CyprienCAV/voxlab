use super::devices::{list_audio_devices_internal, AudioDirection};
use serde::{Deserialize, Serialize};
use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;

pub const VBCABLE_WEBSITE_URL: &str = "https://vb-audio.com/Cable/";
pub const VOXLAB_CAPTURE_NAME: &str = "VoxLab Microphone";
pub const VOXLAB_RENDER_NAME: &str = "VoxLab Engine Input";
pub const DEFAULT_CAPTURE_NAME: &str = "CABLE Output";
pub const DEFAULT_RENDER_NAME: &str = "CABLE Input";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VbCableStatus {
    pub installed: bool,
    pub both_endpoints_active: bool,
    /// Render endpoint (`CABLE Input` -> `VoxLab Engine Input`)
    pub render_device_id: Option<String>,
    pub render_device_name: Option<String>,
    pub render_device_desc: Option<String>,
    /// Capture endpoint (`CABLE Output` -> `VoxLab Microphone`)
    pub capture_device_id: Option<String>,
    pub capture_device_name: Option<String>,
    pub capture_device_desc: Option<String>,
    pub is_renamed_to_voxlab: bool,
    pub platform_supported: bool,
}

fn matches_endpoint_label(desc: Option<&str>, full_name: Option<&str>, expected: &str) -> bool {
    if let Some(d) = desc {
        if d.eq_ignore_ascii_case(expected) {
            return true;
        }
    }
    if let Some(name) = full_name {
        if name.to_ascii_lowercase().starts_with(&expected.to_ascii_lowercase()) {
            return true;
        }
    }
    false
}

pub fn get_vbcable_status_internal() -> Result<VbCableStatus, String> {
    let devices = list_audio_devices_internal()?;

    let render = devices
        .iter()
        .find(|d| d.is_vbcable && d.direction == AudioDirection::Output);
    let capture = devices
        .iter()
        .find(|d| d.is_vbcable && d.direction == AudioDirection::Input);

    let installed = render.is_some() || capture.is_some();
    let both_endpoints_active = render.is_some() && capture.is_some();

    let capture_renamed = capture.is_some_and(|d| {
        matches_endpoint_label(Some(&d.device_desc), Some(&d.name), VOXLAB_CAPTURE_NAME)
    });
    let render_renamed = render.is_some_and(|d| {
        matches_endpoint_label(Some(&d.device_desc), Some(&d.name), VOXLAB_RENDER_NAME)
    });

    let is_renamed_to_voxlab = match (capture.is_some(), render.is_some()) {
        (true, true) => capture_renamed && render_renamed,
        (true, false) => capture_renamed,
        (false, true) => render_renamed,
        (false, false) => false,
    };

    Ok(VbCableStatus {
        installed,
        both_endpoints_active,
        render_device_id: render.map(|d| d.id.clone()),
        render_device_name: render.map(|d| d.name.clone()),
        render_device_desc: render.map(|d| d.device_desc.clone()),
        capture_device_id: capture.map(|d| d.id.clone()),
        capture_device_name: capture.map(|d| d.name.clone()),
        capture_device_desc: capture.map(|d| d.device_desc.clone()),
        is_renamed_to_voxlab,
        platform_supported: cfg!(target_os = "windows"),
    })
}

#[tauri::command]
pub fn get_vbcable_status() -> Result<VbCableStatus, String> {
    get_vbcable_status_internal()
}

#[tauri::command]
pub fn install_vbcable(app: AppHandle, method: Option<String>) -> Result<String, String> {
    let selected = method.unwrap_or_else(|| "winget".to_string());
    match selected.as_str() {
        "website" => {
            app.opener()
                .open_url(VBCABLE_WEBSITE_URL, None::<&str>)
                .map_err(|e| format!("Impossible d'ouvrir {VBCABLE_WEBSITE_URL} : {e}"))?;
            Ok("Page officielle VB-CABLE ouverte dans votre navigateur.".to_string())
        }
        "winget" => platform::launch_winget_install(),
        other => Err(format!("Méthode d'installation inconnue : {other}")),
    }
}

#[tauri::command]
pub fn rename_vbcable_to_voxlab() -> Result<VbCableStatus, String> {
    platform::rename_vbcable_endpoints(VOXLAB_CAPTURE_NAME, VOXLAB_RENDER_NAME)?;
    get_vbcable_status_internal()
}

#[tauri::command]
pub fn restore_vbcable_names() -> Result<VbCableStatus, String> {
    platform::rename_vbcable_endpoints(DEFAULT_CAPTURE_NAME, DEFAULT_RENDER_NAME)?;
    get_vbcable_status_internal()
}

/// Entry point invoked early from `main.rs` when VOXLAB re-launches itself elevated via UAC.
pub fn maybe_run_elevated_helper() -> Option<i32> {
    platform::maybe_run_elevated_helper()
}

#[cfg(target_os = "windows")]
mod platform {
    use super::{
        get_vbcable_status_internal, DEFAULT_CAPTURE_NAME, DEFAULT_RENDER_NAME,
        VOXLAB_CAPTURE_NAME, VOXLAB_RENDER_NAME,
    };
    use crate::audio::devices::platform::ComGuard;
    use std::process::Command;
    use windows::core::{HSTRING, PCWSTR, PROPVARIANT};
    use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_DeviceDesc;
    use windows::Win32::Foundation::{
        CloseHandle, E_ACCESSDENIED, ERROR_CANCELLED, WAIT_OBJECT_0,
    };
    use windows::Win32::Media::Audio::{IMMDeviceEnumerator, MMDeviceEnumerator};
    use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_ALL, STGM_READWRITE};
    use windows::Win32::System::Threading::{GetExitCodeProcess, WaitForSingleObject};
    use windows::Win32::UI::Shell::{ShellExecuteExW, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW};
    use windows::Win32::UI::WindowsAndMessaging::SW_HIDE;

    const ELEVATED_ARG_FLAG: &str = "--elevated-rename-vbcable";
    const ALLOWED_TARGET_NAMES: &[&str] = &[
        VOXLAB_CAPTURE_NAME,
        VOXLAB_RENDER_NAME,
        DEFAULT_CAPTURE_NAME,
        DEFAULT_RENDER_NAME,
    ];

    enum RenameFailure {
        AccessDenied,
        Other(String),
    }

    pub fn launch_winget_install() -> Result<String, String> {
        Command::new("cmd.exe")
            .args([
                "/C",
                "start",
                "VOXLAB - Installation VB-CABLE",
                "cmd.exe",
                "/K",
                "winget install --id VB-Audio.Cable -e --accept-source-agreements --accept-package-agreements",
            ])
            .spawn()
            .map_err(|e| format!("Impossible de lancer le terminal winget : {e}"))?;

        Ok("Terminal winget ouvert pour installer VB-Audio Virtual Cable.".to_string())
    }

    fn apply_endpoint_renames(targets: &[(String, String)]) -> Result<(), RenameFailure> {
        let _com = ComGuard::init().map_err(RenameFailure::Other)?;

        let enumerator: IMMDeviceEnumerator =
            unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) }.map_err(|e| {
                RenameFailure::Other(format!("Impossible d'instancier IMMDeviceEnumerator : {e}"))
            })?;

        for (endpoint_id, new_desc) in targets {
            let id_hstring = HSTRING::from(endpoint_id.as_str());
            let device = unsafe { enumerator.GetDevice(PCWSTR(id_hstring.as_ptr())) }.map_err(
                |e| {
                    RenameFailure::Other(format!(
                        "Périphérique WASAPI introuvable ({endpoint_id}) : {e}"
                    ))
                },
            )?;

            let store = unsafe { device.OpenPropertyStore(STGM_READWRITE) }.map_err(|e| {
                if e.code() == E_ACCESSDENIED {
                    RenameFailure::AccessDenied
                } else {
                    RenameFailure::Other(format!(
                        "Impossible d'ouvrir IPropertyStore en écriture : {e}"
                    ))
                }
            })?;

            let prop_value = PROPVARIANT::from(new_desc.as_str());
            unsafe { store.SetValue(&PKEY_Device_DeviceDesc, &prop_value) }.map_err(|e| {
                if e.code() == E_ACCESSDENIED {
                    RenameFailure::AccessDenied
                } else {
                    RenameFailure::Other(format!("Échec SetValue(PKEY_Device_DeviceDesc) : {e}"))
                }
            })?;

            unsafe { store.Commit() }.map_err(|e| {
                if e.code() == E_ACCESSDENIED {
                    RenameFailure::AccessDenied
                } else {
                    RenameFailure::Other(format!("Échec Commit() sur IPropertyStore : {e}"))
                }
            })?;
        }

        Ok(())
    }

    fn is_valid_endpoint_id(id: &str) -> bool {
        id.starts_with('{') && id.ends_with('}') && !id.contains('"') && !id.contains('\n')
    }

    fn run_elevated_rename(targets: &[(String, String)]) -> Result<(), String> {
        let exe_path = std::env::current_exe()
            .map_err(|e| format!("Impossible de localiser l'exécutable VOXLAB : {e}"))?;

        let mut args = vec![ELEVATED_ARG_FLAG.to_string()];
        for (id, name) in targets {
            if !is_valid_endpoint_id(id) || !ALLOWED_TARGET_NAMES.contains(&name.as_str()) {
                return Err("Paramètres de renommage VB-CABLE invalides.".to_string());
            }
            args.push(format!("\"{id}\""));
            args.push(format!("\"{name}\""));
        }

        let verb = HSTRING::from("runas");
        let file = HSTRING::from(exe_path.as_os_str());
        let params = HSTRING::from(args.join(" "));

        let mut sei = SHELLEXECUTEINFOW {
            cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
            fMask: SEE_MASK_NOCLOSEPROCESS,
            lpVerb: PCWSTR(verb.as_ptr()),
            lpFile: PCWSTR(file.as_ptr()),
            lpParameters: PCWSTR(params.as_ptr()),
            nShow: SW_HIDE.0,
            ..Default::default()
        };

        if let Err(err) = unsafe { ShellExecuteExW(&mut sei) } {
            if err.code() == ERROR_CANCELLED.to_hresult() {
                return Err(
                    "UAC_CANCELLED: L'élévation administrateur (UAC) a été refusée par l'utilisateur."
                        .to_string(),
                );
            }
            return Err(format!("Impossible de demander l'élévation UAC : {err}"));
        }

        if sei.hProcess.is_invalid() {
            return Err("Le processus élevé n'a pas pu être suivi.".to_string());
        }

        let wait_status = unsafe { WaitForSingleObject(sei.hProcess, 30_000) };
        let mut exit_code: u32 = 1;
        let got_exit = unsafe { GetExitCodeProcess(sei.hProcess, &mut exit_code) }.is_ok();
        let _ = unsafe { CloseHandle(sei.hProcess) };

        if wait_status != WAIT_OBJECT_0 {
            return Err(
                "Délai dépassé en attendant la fin du renommage administrateur VB-CABLE."
                    .to_string(),
            );
        }

        if !got_exit || exit_code != 0 {
            return Err(match exit_code {
                2 => "Accès refusé lors de l'écriture dans IPropertyStore malgré l'élévation administrateur.".to_string(),
                _ => format!("Le renommage VB-CABLE a échoué (code de sortie {exit_code})."),
            });
        }

        Ok(())
    }

    pub fn rename_vbcable_endpoints(
        capture_target_name: &str,
        render_target_name: &str,
    ) -> Result<(), String> {
        let status = get_vbcable_status_internal()?;
        if !status.installed {
            return Err(
                "VB-CABLE n'est pas détecté. Installez VB-Audio Virtual Cable puis cliquez sur Rafraîchir."
                    .to_string(),
            );
        }

        let mut targets = Vec::new();
        if let Some(capture_id) = status.capture_device_id {
            targets.push((capture_id, capture_target_name.to_string()));
        }
        if let Some(render_id) = status.render_device_id {
            targets.push((render_id, render_target_name.to_string()));
        }

        if targets.is_empty() {
            return Err("Aucun endpoint VB-CABLE actif n'a été trouvé.".to_string());
        }

        match apply_endpoint_renames(&targets) {
            Ok(()) => Ok(()),
            Err(RenameFailure::AccessDenied) => run_elevated_rename(&targets),
            Err(RenameFailure::Other(msg)) => Err(msg),
        }
    }

    pub fn maybe_run_elevated_helper() -> Option<i32> {
        let args: Vec<String> = std::env::args().collect();
        let pos = args.iter().position(|arg| arg == ELEVATED_ARG_FLAG)?;
        let rest = &args[pos + 1..];

        if rest.is_empty() || rest.len() % 2 != 0 {
            return Some(3);
        }

        let mut targets = Vec::with_capacity(rest.len() / 2);
        for pair in rest.chunks_exact(2) {
            let id = &pair[0];
            let name = &pair[1];
            if !is_valid_endpoint_id(id) || !ALLOWED_TARGET_NAMES.contains(&name.as_str()) {
                return Some(3);
            }
            targets.push((id.clone(), name.clone()));
        }

        match apply_endpoint_renames(&targets) {
            Ok(()) => Some(0),
            Err(RenameFailure::AccessDenied) => Some(2),
            Err(RenameFailure::Other(_)) => Some(1),
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod platform {
    pub fn launch_winget_install() -> Result<String, String> {
        Err("L'installation via winget est uniquement disponible sur Windows 10/11.".to_string())
    }

    pub fn rename_vbcable_endpoints(
        _capture_target_name: &str,
        _render_target_name: &str,
    ) -> Result<(), String> {
        Err(
            "Le renommage WASAPI / IPropertyStore de VB-CABLE nécessite Windows 10/11."
                .to_string(),
        )
    }

    pub fn maybe_run_elevated_helper() -> Option<i32> {
        None
    }
}
