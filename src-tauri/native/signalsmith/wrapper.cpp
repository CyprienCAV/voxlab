#include "wrapper.h"
#include "signalsmith-stretch.h"

#include <cmath>
#include <cstddef>

struct VoxlabStretch {
    signalsmith::stretch::SignalsmithStretch<float> stretch;
};

static void apply_latency_mode(
    signalsmith::stretch::SignalsmithStretch<float>& stretch,
    int channels,
    float sample_rate,
    int latency_mode
) {
    if (latency_mode == 0) {
        // Live mode: pure radix-2 block=2048 (42.67 ms @ 48 kHz), interval=512 (10.67 ms),
        // splitComputation=false -> low total pipeline latency (~65-75 ms) with clean bass voice stability.
        const int block_samples = (sample_rate >= 40000.0f) ? 2048 : 1536;
        const int interval_samples = block_samples / 4;
        stretch.configure(channels, block_samples, interval_samples, false);
    } else {
        // Studio mode: presetCheaper with splitComputation=false (~100 ms internal @ 48 kHz)
        // for ultra-smooth large pitch shifts and studio voice sculpting.
        stretch.presetCheaper(channels, sample_rate, false);
    }

    // Center vocal formant analysis around human speech fundamental (~180 Hz).
    stretch.setFormantBase(180.0f / sample_rate);
}

extern "C" {

VoxlabStretch* voxlab_stretch_create_mode(int channels, float sample_rate, int latency_mode) {
    if (channels <= 0 || sample_rate <= 0.0f) {
        return nullptr;
    }

    VoxlabStretch* handle = new (std::nothrow) VoxlabStretch();
    if (!handle) {
        return nullptr;
    }

    apply_latency_mode(handle->stretch, channels, sample_rate, latency_mode);
    return handle;
}

void voxlab_stretch_configure_mode(
    VoxlabStretch* handle,
    int channels,
    float sample_rate,
    int latency_mode
) {
    if (!handle || channels <= 0 || sample_rate <= 0.0f) {
        return;
    }
    apply_latency_mode(handle->stretch, channels, sample_rate, latency_mode);
}

VoxlabStretch* voxlab_stretch_create(int channels, float sample_rate, int use_cheaper) {
    return voxlab_stretch_create_mode(channels, sample_rate, use_cheaper != 0 ? 1 : 0);
}

void voxlab_stretch_destroy(VoxlabStretch* handle) {
    delete handle;
}

void voxlab_stretch_reset(VoxlabStretch* handle) {
    if (!handle) {
        return;
    }
    handle->stretch.reset();
}

void voxlab_stretch_set_transpose_semitones(
    VoxlabStretch* handle,
    float semitones,
    float tonality_limit
) {
    if (!handle || !std::isfinite(semitones)) {
        return;
    }
    const float safe_limit = (std::isfinite(tonality_limit) && tonality_limit > 0.0f)
        ? tonality_limit
        : 0.0f;
    handle->stretch.setTransposeSemitones(semitones, safe_limit);
}

void voxlab_stretch_set_formant_semitones(
    VoxlabStretch* handle,
    float semitones,
    int compensate_pitch
) {
    if (!handle || !std::isfinite(semitones)) {
        return;
    }
    handle->stretch.setFormantSemitones(semitones, compensate_pitch != 0);
}

void voxlab_stretch_set_formant_base(
    VoxlabStretch* handle,
    float base_freq_normalized
) {
    if (!handle || !std::isfinite(base_freq_normalized) || base_freq_normalized < 0.0f) {
        return;
    }
    handle->stretch.setFormantBase(base_freq_normalized);
}

int voxlab_stretch_input_latency(const VoxlabStretch* handle) {
    if (!handle) {
        return 0;
    }
    return handle->stretch.inputLatency();
}

int voxlab_stretch_output_latency(const VoxlabStretch* handle) {
    if (!handle) {
        return 0;
    }
    return handle->stretch.outputLatency();
}

void voxlab_stretch_process_mono(
    VoxlabStretch* handle,
    const float* input,
    float* output,
    int num_samples
) {
    if (!handle || !input || !output || num_samples <= 0) {
        return;
    }
    const float* in_channels[1] = { input };
    float* out_channels[1] = { output };
    handle->stretch.process(in_channels, num_samples, out_channels, num_samples);
}

} // extern "C"
