// OpenAI-Codex_Source_Code_2: signed desktop updates, mediated by the engine lock.
use std::time::{Duration, Instant};
use tauri::utils::config::BundleType;
use tauri::{Emitter, Manager};

use super::Engine;

const PUBLIC_KEY: &str = include_str!("../updater.pub");
const RELEASE_ROOT: &str =
    "https://github.com/KingsleyHK0323/Multimedia_Downloader/releases/download";

enum LeaseKind {
    OneShot,
    Update,
}

// A lease survives asynchronous download and installation, including error paths.
pub(super) struct WorkLease {
    app: tauri::AppHandle,
    kind: LeaseKind,
}

impl WorkLease {
    pub(super) fn one_shot(app: &tauri::AppHandle) -> Result<Self, String> {
        let engine = app.state::<Engine>();
        let mut state = engine.state.lock().map_err(|_| "busy")?;
        if state.update_active {
            return Err("busy".into());
        }
        state.one_shots = state.one_shots.checked_add(1).ok_or("busy")?;
        Ok(Self {
            app: app.clone(),
            kind: LeaseKind::OneShot,
        })
    }

    fn update(app: &tauri::AppHandle) -> Result<Self, String> {
        let engine = app.state::<Engine>();
        let mut state = engine.state.lock().map_err(|_| "busy")?;
        state.lifecycle.expire_at(Instant::now());
        if state.update_active || state.one_shots != 0 || !state.lifecycle.is_idle() {
            return Err("busy".into());
        }
        state.update_active = true;
        Ok(Self {
            app: app.clone(),
            kind: LeaseKind::Update,
        })
    }
}

impl Drop for WorkLease {
    fn drop(&mut self) {
        let engine = self.app.state::<Engine>();
        if let Ok(mut state) = engine.state.lock() {
            match self.kind {
                LeaseKind::OneShot => state.one_shots = state.one_shots.saturating_sub(1),
                LeaseKind::Update => state.update_active = false,
            }
        };
    }
}

fn stable_version(value: &str) -> Option<[u64; 3]> {
    if value.len() > 64 {
        return None;
    }
    let mut parts = value.split('.');
    let mut result = [0; 3];
    for item in &mut result {
        let part = parts.next()?;
        if part.is_empty()
            || (part.len() > 1 && part.starts_with('0'))
            || !part.bytes().all(|c| c.is_ascii_digit())
        {
            return None;
        }
        *item = part.parse().ok()?;
    }
    if parts.next().is_some() {
        return None;
    }
    Some(result)
}

// Bundle metadata is supplied by Tauri's bundler. Unknown formats fail closed.
fn target_for(
    bundle: Option<BundleType>,
    os: &str,
    arch: &str,
) -> Result<&'static str, &'static str> {
    match (os, arch, bundle) {
        ("linux", _, Some(BundleType::Deb | BundleType::Rpm)) => Err("package_manager"),
        ("windows", "x86_64", Some(BundleType::Msi)) => Ok("windows-x86_64-msi"),
        ("windows", "x86_64", Some(BundleType::Nsis)) => Ok("windows-x86_64-nsis"),
        ("linux", "x86_64", Some(BundleType::AppImage)) => Ok("linux-x86_64-appimage"),
        ("macos", "aarch64", Some(BundleType::App)) => Ok("darwin-aarch64-app"),
        _ => Err("unsupported"),
    }
}

fn current_target() -> Result<&'static str, &'static str> {
    target_for(
        tauri::utils::platform::bundle_type(),
        std::env::consts::OS,
        std::env::consts::ARCH,
    )
}

fn asset_name(target: &str, version: &str) -> Option<String> {
    let suffix = match target {
        "windows-x86_64-msi" => format!("{version}_x64_en-US.msi"),
        "windows-x86_64-nsis" => format!("{version}_x64-setup.exe"),
        "linux-x86_64-appimage" => format!("{version}_amd64.AppImage"),
        "darwin-aarch64-app" => format!("{version}_aarch64.app.tar.gz"),
        _ => return None,
    };
    Some(format!("Multimedia.Downloader_{suffix}"))
}

fn asset_url(target: &str, version: &str) -> Option<String> {
    stable_version(version)?;
    Some(format!(
        "{RELEASE_ROOT}/v{version}/{}",
        asset_name(target, version)?
    ))
}

#[tauri::command]
pub(crate) fn desktop_update_support(window: tauri::WebviewWindow) -> &'static str {
    if window.label() != "main" {
        return "unsupported";
    }
    match current_target() {
        Err("package_manager") => "package_manager",
        Err(_) => "unsupported",
        Ok(_) if PUBLIC_KEY.trim().is_empty() => "unconfigured",
        Ok(_) => "supported",
    }
}

#[tauri::command]
pub(crate) async fn install_desktop_update(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    version: String,
) -> Result<&'static str, String> {
    if window.label() != "main" {
        return Err("unsupported".into());
    }
    let target = current_target().map_err(str::to_string)?;
    if PUBLIC_KEY.trim().is_empty() {
        return Err("unconfigured".into());
    }
    let wanted = stable_version(&version).ok_or("unavailable")?;
    let current = stable_version(&app.package_info().version.to_string()).ok_or("unavailable")?;
    if wanted <= current {
        return Err("unavailable".into());
    }
    let expected_url = asset_url(target, &version).ok_or("unsupported")?;
    let lease = WorkLease::update(&app)?;

    #[cfg(any(target_os = "windows", target_os = "linux", target_os = "macos"))]
    {
        use tauri_plugin_updater::UpdaterExt;
        let endpoint = format!("{RELEASE_ROOT}/v{version}/latest.json");
        let updater = app
            .updater_builder()
            .pubkey(PUBLIC_KEY.trim())
            .target(target)
            .endpoints(vec![endpoint.parse().map_err(|_| "unavailable")?])
            .map_err(|_| "unavailable")?
            .timeout(Duration::from_secs(20))
            .version_comparator(|current, remote| remote.version > current)
            .build()
            .map_err(|_| "unavailable")?;
        let mut update = updater
            .check()
            .await
            .map_err(|_| "unavailable")?
            .ok_or("unavailable")?;
        // Reject a manifest that redirects to another release or asset.
        if update.version != version
            || update.download_url.as_str() != expected_url
            || update.signature.trim().is_empty()
        {
            return Err("verification_failed".into());
        }
        // The plugin does not propagate the check timeout to the download.
        update.timeout = Some(Duration::from_secs(300));
        let progress_app = app.clone();
        let mut received = 0u64;
        let bytes = update
            .download(
                move |chunk, total| {
                    received = received.saturating_add(chunk as u64);
                    let _ = progress_app.emit_to(
                        "main",
                        "desktop-update-progress",
                        serde_json::json!({ "received": received, "total": total }),
                    );
                },
                || {},
            )
            .await
            .map_err(|error| match error {
                tauri_plugin_updater::Error::Minisign(_)
                | tauri_plugin_updater::Error::Base64(_)
                | tauri_plugin_updater::Error::SignatureUtf8(_)
                | tauri_plugin_updater::Error::SignedVersionMismatch { .. }
                | tauri_plugin_updater::Error::MissingSignedVersion => "verification_failed",
                _ => "unavailable",
            })?;
        // Installation re-verifies the downloaded bytes. Keep the lease in the
        // blocking task even if the webview disconnects while installation runs.
        tauri::async_runtime::spawn_blocking(move || {
            let _lease = lease;
            update
                .install(bytes)
                .map_err(|_| "install_failed".to_string())?;
            Ok(if cfg!(target_os = "windows") {
                "installing"
            } else {
                "restart_required"
            })
        })
        .await
        .map_err(|_| "install_failed".to_string())?
    }
    #[cfg(not(any(target_os = "windows", target_os = "linux", target_os = "macos")))]
    {
        let _ = (lease, expected_url);
        Err("unsupported".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_canonical_stable_versions() {
        assert_eq!(stable_version("4.3.31"), Some([4, 3, 31]));
        for value in [
            "",
            "v4.3.31",
            "4.03.31",
            "4.3",
            "4.3.31-beta",
            "4.3.31/../x",
            "18446744073709551616.0.0",
        ] {
            assert_eq!(stable_version(value), None, "{value}");
        }
    }

    #[test]
    fn limits_assets_to_known_bundles_and_versions() {
        assert_eq!(
            target_for(Some(BundleType::Deb), "linux", "x86_64"),
            Err("package_manager")
        );
        assert_eq!(
            target_for(Some(BundleType::Rpm), "linux", "x86_64"),
            Err("package_manager")
        );
        assert_eq!(target_for(None, "windows", "x86_64"), Err("unsupported"));
        assert_eq!(
            target_for(Some(BundleType::Msi), "windows", "x86_64"),
            Ok("windows-x86_64-msi")
        );
        assert_eq!(
            target_for(Some(BundleType::Nsis), "windows", "x86_64"),
            Ok("windows-x86_64-nsis")
        );
        assert_eq!(
            target_for(Some(BundleType::AppImage), "linux", "x86_64"),
            Ok("linux-x86_64-appimage")
        );
        assert_eq!(
            target_for(Some(BundleType::App), "macos", "aarch64"),
            Ok("darwin-aarch64-app")
        );
        assert!(asset_url("windows-x86_64-msi", "../bad").is_none());
        assert!(asset_url("unknown", "4.3.32").is_none());
        assert_eq!(
            asset_url("linux-x86_64-appimage", "4.3.32").unwrap(),
            format!("{RELEASE_ROOT}/v4.3.32/Multimedia.Downloader_4.3.32_amd64.AppImage")
        );
    }
}
