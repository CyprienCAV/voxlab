#ifndef VOXLAB_SIGNALSMITH_WRAPPER_H
#define VOXLAB_SIGNALSMITH_WRAPPER_H

#ifdef __cplusplus
extern "C" {
#endif

typedef struct VoxlabStretch VoxlabStretch;

// Latency mode constants:
// 0 = Live   (low latency ~42.7 ms at 48 kHz: block=2048, interval=512, split=false)
// 1 = Studio (maximum spectral smoothness ~100 ms at 48 kHz: presetCheaper split=false)
VoxlabStretch* voxlab_stretch_create_mode(int channels, float sample_rate, int latency_mode);
void voxlab_stretch_configure_mode(
    VoxlabStretch* handle,
    int channels,
    float sample_rate,
    int latency_mode
);

// Legacy helper kept for compatibility
VoxlabStretch* voxlab_stretch_create(int channels, float sample_rate, int use_cheaper);
void voxlab_stretch_destroy(VoxlabStretch* handle);
void voxlab_stretch_reset(VoxlabStretch* handle);

void voxlab_stretch_set_transpose_semitones(
    VoxlabStretch* handle,
    float semitones,
    float tonality_limit
);

void voxlab_stretch_set_formant_semitones(
    VoxlabStretch* handle,
    float semitones,
    int compensate_pitch
);

void voxlab_stretch_set_formant_base(
    VoxlabStretch* handle,
    float base_freq_normalized
);

int voxlab_stretch_input_latency(const VoxlabStretch* handle);
int voxlab_stretch_output_latency(const VoxlabStretch* handle);

void voxlab_stretch_process_mono(
    VoxlabStretch* handle,
    const float* input,
    float* output,
    int num_samples
);

#ifdef __cplusplus
}
#endif

#endif // VOXLAB_SIGNALSMITH_WRAPPER_H
