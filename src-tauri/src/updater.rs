use serde::{Deserialize, Serialize};
use tauri::AppHandle;
use tauri_plugin_updater::UpdaterExt;
use url::Url;

pub const UPDATER_ENDPOINT: &str =
    "https://github.com/CyprienCAV/voxlab/releases/latest/download/latest.json";
pub const GITHUB_LATEST_RELEASE_API: &str =
    "https://api.github.com/repos/CyprienCAV/voxlab/releases/latest";
pub const GITHUB_RELEASES_PAGE: &str = "https://github.com/CyprienCAV/voxlab/releases";

/// Compile-time minisign public key injected by CI/Release when `VOXLAB_UPDATER_PUBKEY` is set.
pub fn configured_updater_pubkey() -> Option<&'static str> {
    option_env!("VOXLAB_UPDATER_PUBKEY")
        .map(str::trim)
        .filter(|s| !s.is_empty())
}

pub fn build_updater_plugin() -> tauri::plugin::TauriPlugin<tauri::Wry, tauri_plugin_updater::Config>
{
    let mut builder = tauri_plugin_updater::Builder::new();
    if let Some(pk) = configured_updater_pubkey() {
        builder = builder.pubkey(pk);
    }
    builder.build()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    /// `"up_to_date"` | `"available"` | `"error"`
    pub status: String,
    pub current_version: String,
    pub latest_version: Option<String>,
    pub release_notes: Option<String>,
    pub release_url: String,
    pub can_auto_install: bool,
    pub signing_configured: bool,
    pub message: String,
}

#[derive(Debug, Deserialize)]
struct LatestManifestLite {
    version: String,
    #[serde(default)]
    notes: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GithubReleaseLite {
    tag_name: String,
    #[serde(default)]
    body: Option<String>,
    #[serde(default)]
    html_url: Option<String>,
}

fn parse_semver_tuple(raw: &str) -> Option<(u64, u64, u64)> {
    let cleaned = raw.trim().trim_start_matches('v').trim_start_matches('V');
    let main_part = cleaned.split('-').next()?;
    let mut it = main_part.split('.');
    let major = it.next()?.parse::<u64>().ok()?;
    let minor = it.next().unwrap_or("0").parse::<u64>().ok()?;
    let patch = it.next().unwrap_or("0").parse::<u64>().ok()?;
    Some((major, minor, patch))
}

pub fn is_newer_version(current: &str, candidate: &str) -> bool {
    match (parse_semver_tuple(current), parse_semver_tuple(candidate)) {
        (Some(cur), Some(cand)) => cand > cur,
        _ => false,
    }
}

#[tauri::command]
pub async fn check_for_updates(app: AppHandle) -> Result<UpdateCheckResult, String> {
    let current = env!("CARGO_PKG_VERSION").to_string();
    let pubkey = configured_updater_pubkey();

    // 1. If a signing public key is configured, use native signature-verified tauri-plugin-updater.
    if let Some(pk) = pubkey {
        let endpoint = Url::parse(UPDATER_ENDPOINT)
            .map_err(|e| format!("URL d'updater invalide : {e}"))?;
        let updater = app
            .updater_builder()
            .pubkey(pk)
            .endpoints(vec![endpoint])
            .map_err(|e| format!("Configuration updater invalide : {e}"))?
            .build()
            .map_err(|e| format!("Initialisation updater impossible : {e}"))?;

        match updater.check().await {
            Ok(Some(update)) => {
                let latest = update.version.clone();
                return Ok(UpdateCheckResult {
                    status: "available".to_string(),
                    current_version: current,
                    latest_version: Some(latest.clone()),
                    release_notes: update.body.clone(),
                    release_url: format!("{GITHUB_RELEASES_PAGE}/tag/v{latest}"),
                    can_auto_install: true,
                    signing_configured: true,
                    message: format!("Mise à jour v{latest} disponible (signature vérifiée)."),
                });
            }
            Ok(None) => {
                return Ok(UpdateCheckResult {
                    status: "up_to_date".to_string(),
                    current_version: current.clone(),
                    latest_version: Some(current),
                    release_notes: None,
                    release_url: GITHUB_RELEASES_PAGE.to_string(),
                    can_auto_install: false,
                    signing_configured: true,
                    message: "VOXLAB est déjà à jour.".to_string(),
                });
            }
            Err(err) => {
                return Ok(UpdateCheckResult {
                    status: "error".to_string(),
                    current_version: current,
                    latest_version: None,
                    release_notes: None,
                    release_url: GITHUB_RELEASES_PAGE.to_string(),
                    can_auto_install: false,
                    signing_configured: true,
                    message: format!("Impossible de contacter le serveur de mise à jour : {err}"),
                });
            }
        }
    }

    // 2. Fallback read-only HTTPS check against latest.json (then GitHub Releases API)
    //    so unsigned / dev builds work cleanly without requiring signing keys at build time.
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(8))
        .user_agent(format!("VOXLAB/{current}"))
        .build()
        .map_err(|e| format!("Erreur client HTTP : {e}"))?;

    if let Ok(resp) = client.get(UPDATER_ENDPOINT).send().await {
        if resp.status().is_success() {
            if let Ok(manifest) = resp.json::<LatestManifestLite>().await {
                let newer = is_newer_version(&current, &manifest.version);
                return Ok(UpdateCheckResult {
                    status: if newer { "available" } else { "up_to_date" }.to_string(),
                    current_version: current,
                    latest_version: Some(manifest.version.clone()),
                    release_notes: manifest.notes,
                    release_url: format!("{GITHUB_RELEASES_PAGE}/latest"),
                    can_auto_install: false,
                    signing_configured: false,
                    message: if newer {
                        format!(
                            "Nouvelle version v{} disponible sur GitHub Releases.",
                            manifest.version
                        )
                    } else {
                        "VOXLAB est à jour.".to_string()
                    },
                });
            }
        }
    }

    match client.get(GITHUB_LATEST_RELEASE_API).send().await {
        Ok(resp) if resp.status().is_success() => {
            if let Ok(rel) = resp.json::<GithubReleaseLite>().await {
                let latest_clean = rel.tag_name.trim_start_matches('v').to_string();
                let newer = is_newer_version(&current, &latest_clean);
                return Ok(UpdateCheckResult {
                    status: if newer { "available" } else { "up_to_date" }.to_string(),
                    current_version: current,
                    latest_version: Some(latest_clean.clone()),
                    release_notes: rel.body,
                    release_url: rel
                        .html_url
                        .unwrap_or_else(|| GITHUB_RELEASES_PAGE.to_string()),
                    can_auto_install: false,
                    signing_configured: false,
                    message: if newer {
                        format!("Nouvelle version v{latest_clean} disponible sur GitHub Releases.")
                    } else {
                        "VOXLAB est à jour.".to_string()
                    },
                });
            }
        }
        Ok(resp) if resp.status().as_u16() == 404 => {
            return Ok(UpdateCheckResult {
                status: "up_to_date".to_string(),
                current_version: current.clone(),
                latest_version: Some(current),
                release_notes: None,
                release_url: GITHUB_RELEASES_PAGE.to_string(),
                can_auto_install: false,
                signing_configured: false,
                message: "Aucune release plus récente publiée pour le moment.".to_string(),
            });
        }
        _ => {}
    }

    Ok(UpdateCheckResult {
        status: "error".to_string(),
        current_version: current,
        latest_version: None,
        release_notes: None,
        release_url: GITHUB_RELEASES_PAGE.to_string(),
        can_auto_install: false,
        signing_configured: false,
        message: "Vérification impossible hors-ligne ou serveur GitHub injoignable.".to_string(),
    })
}

#[tauri::command]
pub async fn install_update(app: AppHandle) -> Result<(), String> {
    let Some(pk) = configured_updater_pubkey() else {
        return Err(
            "La clé publique de signature n'est pas configurée dans cette build. Téléchargez la mise à jour depuis GitHub Releases (voir docs/RELEASE_GUIDE.md)."
                .to_string(),
        );
    };

    let endpoint =
        Url::parse(UPDATER_ENDPOINT).map_err(|e| format!("URL d'updater invalide : {e}"))?;
    let updater = app
        .updater_builder()
        .pubkey(pk)
        .endpoints(vec![endpoint])
        .map_err(|e| format!("Configuration updater invalide : {e}"))?
        .build()
        .map_err(|e| format!("Initialisation updater impossible : {e}"))?;

    let update = updater
        .check()
        .await
        .map_err(|e| format!("Échec vérification mise à jour : {e}"))?
        .ok_or_else(|| "Aucune mise à jour disponible.".to_string())?;

    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|e| format!("Échec d'installation de la mise à jour : {e}"))?;

    app.restart();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semver_comparison_handles_v_prefix_and_prereleases() {
        assert!(is_newer_version("1.0.0", "1.0.1"));
        assert!(is_newer_version("1.0.0", "v1.1.0"));
        assert!(!is_newer_version("1.0.0", "1.0.0"));
        assert!(!is_newer_version("1.2.0", "1.1.9"));
    }
}
