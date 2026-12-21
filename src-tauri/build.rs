fn main() {
    println!("cargo:rerun-if-changed=native/signalsmith/wrapper.h");
    println!("cargo:rerun-if-changed=native/signalsmith/wrapper.cpp");
    println!("cargo:rerun-if-changed=native/signalsmith/signalsmith-stretch.h");
    println!("cargo:rerun-if-changed=native/signalsmith/signalsmith-linear/stft.h");
    println!("cargo:rerun-if-changed=native/signalsmith/signalsmith-linear/fft.h");
    println!("cargo:rerun-if-changed=native/signalsmith/signalsmith-linear/linear.h");

    let mut cpp = cc::Build::new();
    cpp.cpp(true)
        .file("native/signalsmith/wrapper.cpp")
        .include("native/signalsmith")
        .warnings(false);

    let target_env = std::env::var("CARGO_CFG_TARGET_ENV").unwrap_or_default();
    if target_env == "msvc" {
        cpp.flag("/std:c++17").flag("/O2").flag("/EHsc");
    } else {
        cpp.flag("-std=c++17").flag("-O3");
    }

    cpp.compile("voxlab_signalsmith");

    tauri_build::build();
}
