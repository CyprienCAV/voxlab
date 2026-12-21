#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // Handle self-elevated UAC helper mode for renaming VB-CABLE endpoints via IPropertyStore.
    if let Some(exit_code) = voxlab_lib::audio::vbcable::maybe_run_elevated_helper() {
        std::process::exit(exit_code);
    }

    voxlab_lib::run();
}
