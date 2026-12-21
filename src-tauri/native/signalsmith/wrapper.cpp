#include "wrapper.h"
#include "signalsmith-stretch.h"

#include <cmath>
#include <cstddef>

struct VoxlabStretch {
    signalsmith::stretch::SignalsmithStretch<float> stretch;
};

extern "C" {

VoxlabStretch* voxlab_stretch_create(int channels, float sample_rate, int use_cheaper) {
    if (channels <= 0 || sample_rate <= 0.0f) {
        return nullptr;
    }

    VoxlabStretch* handle = new (std::nothrow) VoxlabStretch();
    if (!handle) {
        return nullptr;
    }

    if (use_cheaper != 0) {
        // splitComputation = false avoids adding an extra 40ms interval to outputLatency
        // while keeping presetCheaper's lower CPU and smaller block length for live voice.
        handle->stretch.presetCheaper(channels, sample_rate, false);
    } else {
        handle->stretch.presetDefault(channels, sample_rate, false);
    }

    // Center vocal formant analysis around human speech fundamental (~180 Hz).
    handle->stretch.setFormantBase(180.0f / sample_rate);
    return handle;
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
    // Signalsmith requires distinct input/output buffers and buffer[channel][sample] access.
    const float* in_channels[1] = { input };
    float* out_channels[1] = { output };
    handle->stretch.process(in_channels, num_samples, out_channels, num_samples);
}

} // extern "C"
