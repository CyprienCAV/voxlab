//! Reproducible CLI generator for the 15 VOXLAB launch `.voxpack` bundles & `catalog.json`.
//!
//! Run from the repository root:
//! ```bash
//! cargo run --manifest-path src-tauri/Cargo.toml --bin generate_launch_catalog -- --output /tmp/voxlab-catalog-dist
//! ```
//!
//! Every generated `.voxpack` is immediately re-verified (SHA-256, ZIP security audit,
//! DSP rack compilation, and 48 kHz sine processing with zero NaN/Inf).

use std::env;
use std::f32::consts::TAU;
use std::fs;
use std::path::PathBuf;
use voxlab_lib::audio::dsp::pitch_formant::LatencyMode;
use voxlab_lib::audio::dsp::rack::{apply_macros_to_nodes, CompiledRack};
use voxlab_lib::audio::dsp::{DSP_BLOCK_SIZE, ENGINE_SAMPLE_RATE};
use voxlab_lib::packs::catalog::{
    generate_voxpack_and_catalog_entry, install_verified_voxpack_bytes, CatalogDocument,
    LaunchCatalogSources, CATALOG_SCHEMA_VERSION,
};

fn parse_args() -> (PathBuf, PathBuf, Option<String>) {
    let args: Vec<String> = env::args().collect();
    let default_sources = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("tools")
        .join("generate_launch_catalog")
        .join("voices.json");
    let mut sources_path = default_sources;
    let mut output_dir = env::temp_dir().join("voxlab-launch-catalog");
    let mut base_url_override = None;

    let mut i = 1;
    while i < args.len() {
        match args[i].as_str() {
            "--sources" | "-s" if i + 1 < args.len() => {
                sources_path = PathBuf::from(&args[i + 1]);
                i += 2;
            }
            "--output" | "-o" if i + 1 < args.len() => {
                output_dir = PathBuf::from(&args[i + 1]);
                i += 2;
            }
            "--base-url" if i + 1 < args.len() => {
                base_url_override = Some(args[i + 1].clone());
                i += 2;
            }
            "--help" | "-h" => {
                println!(
                    "Usage: generate_launch_catalog [--sources <voices.json>] [--output <dir>] [--base-url <https://raw.githubusercontent.com/...>]"
                );
                std::process::exit(0);
            }
            other => {
                eprintln!("Argument inconnu : {other}");
                std::process::exit(2);
            }
        }
    }

    (sources_path, output_dir, base_url_override)
}

fn main() -> Result<(), String> {
    let (sources_path, output_dir, base_url_override) = parse_args();
    let raw = fs::read_to_string(&sources_path)
        .map_err(|e| format!("Impossible de lire {} : {e}", sources_path.display()))?;
    let sources: LaunchCatalogSources =
        serde_json::from_str(&raw).map_err(|e| format!("JSON invalide dans voices.json : {e}"))?;

    let base_url = base_url_override.unwrap_or(sources.base_download_url);
    let packs_out_dir = output_dir.join("packs");
    fs::create_dir_all(&packs_out_dir)
        .map_err(|e| format!("Impossible de créer {} : {e}", packs_out_dir.display()))?;

    let verify_tmp_dir = env::temp_dir().join("voxlab_gen_verify_tmp");
    let _ = fs::remove_dir_all(&verify_tmp_dir);

    let mut entries = Vec::with_capacity(sources.voices.len());
    println!(
        "Génération et validation de {} voix VOXLAB vers {}...",
        sources.voices.len(),
        output_dir.display()
    );

    for voice in &sources.voices {
        let (zip_bytes, entry) = generate_voxpack_and_catalog_entry(voice, &base_url)?;
        let out_file = packs_out_dir.join(format!("{}.voxpack", entry.id));
        fs::write(&out_file, &zip_bytes)
            .map_err(|e| format!("Échec écriture {} : {e}", out_file.display()))?;

        // Immediate end-to-end validation: SHA-256 + ZIP import + CompiledRack + 48 kHz sine pass
        let installed = install_verified_voxpack_bytes(
            &zip_bytes,
            &entry.sha256,
            &entry.id,
            &entry.version,
            &entry.download_url,
            &verify_tmp_dir,
        )?;
        let mut nodes = installed.nodes.clone();
        apply_macros_to_nodes(&mut nodes, &installed.macros);
        let mut rack = CompiledRack::build(&nodes, LatencyMode::Live, None)?;

        let mut buf = [0.0f32; DSP_BLOCK_SIZE];
        for block in 0..6 {
            for (idx, sample) in buf.iter_mut().enumerate() {
                let t = (block * DSP_BLOCK_SIZE + idx) as f32 / ENGINE_SAMPLE_RATE as f32;
                *sample = (TAU * 220.0 * t).sin() * 0.45;
            }
            rack.process_in_place(&mut buf);
            if buf.iter().any(|s| !s.is_finite()) {
                return Err(format!(
                    "Échantillon NaN/Inf détecté lors du test 48 kHz pour « {} ».",
                    entry.id
                ));
            }
        }

        println!(
            "  [OK] {:<22} | {:>5} o | {} nœuds | {} macros | sha256={}...",
            entry.id,
            entry.size_bytes,
            installed.nodes.len(),
            installed.macros.len(),
            &entry.sha256[..12]
        );
        entries.push(entry);
    }

    let _ = fs::remove_dir_all(&verify_tmp_dir);

    let catalog = CatalogDocument {
        schema_version: CATALOG_SCHEMA_VERSION,
        updated_at: Some("2026-12-21T00:00:00Z".to_string()),
        packs: entries,
    };

    let catalog_json = serde_json::to_string_pretty(&catalog)
        .map_err(|e| format!("Erreur sérialisation catalog.json : {e}"))?;
    let catalog_path = output_dir.join("catalog.json");
    fs::write(&catalog_path, catalog_json)
        .map_err(|e| format!("Échec écriture {} : {e}", catalog_path.display()))?;

    println!(
        "\nTerminé : {} packs .voxpack + {} validés avec succès.",
        catalog.packs.len(),
        catalog_path.display()
    );
    Ok(())
}
