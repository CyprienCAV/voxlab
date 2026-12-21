import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type { ThemeId } from '../themes/themes';
import type { AppLanguage } from '../i18n';

export type AudioDirection = 'input' | 'output';
export type LatencyMode = 'live' | 'studio';
export type TransitionMode = 'crossfade' | 'glitch_burst';
export type LoopStatus = 'idle' | 'recording' | 'ready' | 'playing';
export type RingModWaveform = 'sine' | 'triangle';
export type IrPreset =
  | 'tiny_speaker'
  | 'megaphone'
  | 'helmet'
  | 'cave'
  | 'large_hall'
  | 'custom';
export type ModulationMode = 'chorus' | 'flanger' | 'tremolo';
export type QuantizerScale = 'chromatic' | 'major' | 'minor' | 'monotone';
export type VocalTriggerMode = 'radio_squelch' | 'den_den_static' | 'custom';

export type DspNodeType =
  | 'pitch_formant'
  | 'harmonizer'
  | 'eq_bandpass'
  | 'saturation'
  | 'bitcrusher'
  | 'ring_mod'
  | 'vocoder'
  | 'convolver'
  | 'reverb'
  | 'echo'
  | 'modulation'
  | 'pitch_quantizer'
  | 'vocal_trigger';

interface DspNodeBase {
  id: string;
  enabled: boolean;
}

export type DspNode =
  | (DspNodeBase & {
      type: 'pitch_formant';
      pitchSemitones: number;
      formantSemitones: number;
      preserveFormants: boolean;
      mix: number;
    })
  | (DspNodeBase & {
      type: 'harmonizer';
      voice1Semitones: number;
      voice1Mix: number;
      voice2Semitones: number;
      voice2Mix: number;
      dryMix: number;
    })
  | (DspNodeBase & {
      type: 'eq_bandpass';
      lowCutHz: number;
      highCutHz: number;
      midFreqHz: number;
      midGainDb: number;
      resonance: number;
    })
  | (DspNodeBase & {
      type: 'saturation';
      drive: number;
      tone: number;
      outputGainDb: number;
    })
  | (DspNodeBase & {
      type: 'bitcrusher';
      downsample: number;
      bits: number;
      mix: number;
    })
  | (DspNodeBase & {
      type: 'ring_mod';
      freqHz: number;
      waveform: RingModWaveform;
      mix: number;
    })
  | (DspNodeBase & {
      type: 'vocoder';
      carrierHz: number;
      mix: number;
    })
  | (DspNodeBase & {
      type: 'convolver';
      irPreset: IrPreset;
      irFile: string | null;
      wet: number;
    })
  | (DspNodeBase & {
      type: 'reverb';
      roomSize: number;
      damping: number;
      wet: number;
    })
  | (DspNodeBase & {
      type: 'echo';
      delayMs: number;
      feedback: number;
      toneHz: number;
      mix: number;
    })
  | (DspNodeBase & {
      type: 'modulation';
      mode: ModulationMode;
      rateHz: number;
      depth: number;
      mix: number;
    })
  | (DspNodeBase & {
      type: 'pitch_quantizer';
      scale: QuantizerScale;
      rootNote: number;
      strength: number;
    })
  | (DspNodeBase & {
      type: 'vocal_trigger';
      mode: VocalTriggerMode;
      thresholdDb: number;
      releaseMs: number;
      sfxGainDb: number;
      startSfxFile: string | null;
      endSfxFile: string | null;
    });

export interface MacroTarget {
  nodeId: string;
  param: string;
  min: number;
  max: number;
}

export interface MacroDefinition {
  id: string;
  label: string;
  value: number;
  targets: MacroTarget[];
}

export type PresetSource = 'builtin' | 'local' | 'catalog';

export interface VoicePreset {
  id: string;
  name: string;
  description: string;
  author: string;
  category: string;
  tags: string[];
  performanceTier: string;
  builtIn: boolean;
  source?: PresetSource;
  catalogVersion?: string | null;
  transitionMode: TransitionMode;
  nodes: DspNode[];
  macros: MacroDefinition[];
}

export type CatalogPackStatus = 'available' | 'installed' | 'update_available';
export type CatalogFetchStatus = 'ok' | 'offline_cache' | 'not_published' | 'network_error';

export interface CatalogPackView {
  id: string;
  name: string;
  nameEn: string | null;
  description: string;
  descriptionEn: string | null;
  author: string;
  version: string;
  category: string;
  tags: string[];
  performanceTier: string;
  requiresGpu: boolean;
  sizeBytes: number;
  sha256: string;
  downloadUrl: string;
  previewUrl: string | null;
  voxcode: string | null;
  status: CatalogPackStatus;
  installedVersion: string | null;
}

export interface CatalogFetchResult {
  status: CatalogFetchStatus;
  sourceUrl: string;
  updatedAt: string | null;
  fromCache: boolean;
  errorMessage: string | null;
  packs: CatalogPackView[];
}

export interface CatalogDownloadProgress {
  voiceId: string;
  stage: 'downloading' | 'verifying' | 'extracting' | 'done' | 'error' | string;
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
}

export interface StorageCategoryStats {
  bytes: number;
  itemCount: number;
}

export interface InstalledPackStorageInfo {
  id: string;
  name: string;
  version: string | null;
  category: string;
  sizeBytes: number;
}

export interface StorageStats {
  packs: StorageCategoryStats;
  presets: StorageCategoryStats;
  recordings: StorageCategoryStats;
  cache: StorageCategoryStats;
  totalBytes: number;
  installedPacks: InstalledPackStorageInfo[];
}

export interface ClearCacheResult {
  freedBytes: number;
  stats: StorageStats;
}

export interface ExportVoxpackResult {
  filePath: string;
  fileName: string;
  sizeBytes: number;
}

export interface RecordingStatus {
  isRecording: boolean;
  filePath: string | null;
  durationSec: number;
}

export interface MicProfile {
  inputGainDb: number;
  hpfEnabled: boolean;
  rnnoiseEnabled: boolean;
  gateEnabled: boolean;
  gateThresholdDb: number;
  limiterEnabled: boolean;
}

export interface AppConfig {
  theme: ThemeId;
  animatedTheme: boolean;
  potatoMode: boolean;
  minimizeToTray: boolean;
  language: AppLanguage;
  inputDeviceId: string | null;
  monitorDeviceId: string | null;
  virtualOutputDeviceId: string | null;
  micProfiles: Record<string, MicProfile>;
  pitchSemitones: number;
  formantSemitones: number;
  preserveFormants: boolean;
  masterVolume: number;
  monitorVolume: number;
  latencyMode: LatencyMode;
  activePresetId: string;
  favoritePresetIds: string[];
  recentPresetIds: string[];
  catalogUrl: string;
}

export interface AppInfo {
  version: string;
  os: string;
  arch: string;
  isPortable: boolean;
  configPath: string;
  storageDir: string;
}

export interface AudioDeviceInfo {
  id: string;
  name: string;
  deviceDesc: string;
  adapterName: string;
  direction: AudioDirection;
  isDefault: boolean;
  isVbcable: boolean;
}

export interface VbCableStatus {
  installed: boolean;
  bothEndpointsActive: boolean;
  renderDeviceId: string | null;
  renderDeviceName: string | null;
  renderDeviceDesc: string | null;
  captureDeviceId: string | null;
  captureDeviceName: string | null;
  captureDeviceDesc: string | null;
  isRenamedToVoxlab: boolean;
  platformSupported: boolean;
}

export interface AudioLevelPayload {
  rmsDb: number;
  peakDb: number;
  rmsLinear: number;
  peakLinear: number;
  clipping: boolean;
  active: boolean;
}

export interface EngineParams {
  inputGainDb: number;
  hpfEnabled: boolean;
  rnnoiseEnabled: boolean;
  gateEnabled: boolean;
  gateThresholdDb: number;
  limiterEnabled: boolean;
  pitchSemitones: number;
  formantSemitones: number;
  preserveFormants: boolean;
  masterVolume: number;
  monitorVolume: number;
}

export interface EngineTelemetry {
  inputRmsDb: number;
  inputPeakDb: number;
  outputRmsDb: number;
  outputPeakDb: number;
  gateOpen: boolean;
  latencyMs: number;
  dspCpuPercent: number;
  isRunning: boolean;
  bypassHrp: boolean;
  xruns: number;
  latencyMode: LatencyMode;
  loopStatus: LoopStatus;
  loopDurationSec: number;
  loopPositionSec: number;
  loopMuteVirtual: boolean;
  isRecordingWav: boolean;
  wavRecordingSec: number;
}

export interface EngineStateSnapshot {
  isRunning: boolean;
  bypassHrp: boolean;
  monitorEnabled: boolean;
  latencyMode: LatencyMode;
  activePresetId: string;
  transitionMode: TransitionMode;
  dspNodes: DspNode[];
  macros: MacroDefinition[];
  params: EngineParams;
  telemetry: EngineTelemetry;
  activeInputName: string | null;
  activeVirtualName: string | null;
  activeMonitorName: string | null;
  inputSampleRate: number;
  virtualSampleRate: number;
  monitorSampleRate: number;
  dspSampleRate: number;
  monitorWarning: string | null;
  isRecordingWav: boolean;
  lastWavPath: string | null;
  platformSupported: boolean;
}

export const DEFAULT_MIC_PROFILE: MicProfile = {
  inputGainDb: 0.0,
  hpfEnabled: true,
  rnnoiseEnabled: true,
  gateEnabled: false,
  gateThresholdDb: -42.0,
  limiterEnabled: true,
};

export const DEFAULT_ENGINE_PARAMS: EngineParams = {
  ...DEFAULT_MIC_PROFILE,
  pitchSemitones: 0.0,
  formantSemitones: 0.0,
  preserveFormants: true,
  masterVolume: 1.0,
  monitorVolume: 0.8,
};

export const IDLE_ENGINE_TELEMETRY: EngineTelemetry = {
  inputRmsDb: -96.0,
  inputPeakDb: -96.0,
  outputRmsDb: -96.0,
  outputPeakDb: -96.0,
  gateOpen: false,
  latencyMs: 0.0,
  dspCpuPercent: 0.0,
  isRunning: false,
  bypassHrp: false,
  xruns: 0,
  latencyMode: 'live',
  loopStatus: 'idle',
  loopDurationSec: 0.0,
  loopPositionSec: 0.0,
  loopMuteVirtual: true,
  isRecordingWav: false,
  wavRecordingSec: 0.0,
};

export const DEFAULT_CATALOG_URL =
  'https://raw.githubusercontent.com/CyprienCAV/voxlab-catalog/main/catalog.json';

export const DEFAULT_CONFIG: AppConfig = {
  theme: 'obsidian-gold',
  animatedTheme: true,
  potatoMode: false,
  minimizeToTray: true,
  language: 'fr',
  inputDeviceId: null,
  monitorDeviceId: null,
  virtualOutputDeviceId: null,
  micProfiles: {},
  pitchSemitones: 0.0,
  formantSemitones: 0.0,
  preserveFormants: true,
  masterVolume: 1.0,
  monitorVolume: 0.8,
  latencyMode: 'live',
  activePresetId: 'original',
  favoritePresetIds: ['escargophone', 'demon-boss'],
  recentPresetIds: ['original'],
  catalogUrl: DEFAULT_CATALOG_URL,
};

const WEB_PREVIEW_STORAGE_KEY = 'voxlab.webPreview.config';
const WEB_PREVIEW_PRESETS_KEY = 'voxlab.webPreview.presets';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

// ---------------------------------------------------------------------------
// Web Preview only helpers (never invoked inside native Tauri Windows app)
// ---------------------------------------------------------------------------

const WEB_BUILTIN_PRESETS: VoicePreset[] = [
  {
    id: 'original',
    name: 'Voix Claire',
    description: 'Votre voix naturelle sublimée par la chaîne Clean Mic.',
    author: 'VOXLAB',
    category: 'utility',
    tags: ['clean', 'hrp', 'broadcast'],
    performanceTier: 'ultra-light',
    builtIn: true,
    transitionMode: 'crossfade',
    nodes: [],
    macros: [],
  },
  {
    id: 'escargophone',
    name: 'Escargophone',
    description: 'Transmission radio analogique chaude avec haut-parleur miniature et grésillement.',
    author: 'VOXLAB',
    category: 'radio',
    tags: ['radio', 'escargophone', 'rp'],
    performanceTier: 'light',
    builtIn: true,
    transitionMode: 'crossfade',
    nodes: [
      {
        id: 'eq_radio',
        enabled: true,
        type: 'eq_bandpass',
        lowCutHz: 420,
        highCutHz: 3100,
        midFreqHz: 1450,
        midGainDb: 5.5,
        resonance: 1.5,
      },
      {
        id: 'sat_radio',
        enabled: true,
        type: 'saturation',
        drive: 0.38,
        tone: 0.55,
        outputGainDb: -1.5,
      },
      {
        id: 'conv_tiny',
        enabled: true,
        type: 'convolver',
        irPreset: 'tiny_speaker',
        irFile: null,
        wet: 0.55,
      },
      {
        id: 'trig_denden',
        enabled: true,
        type: 'vocal_trigger',
        mode: 'den_den_static',
        thresholdDb: -38,
        releaseMs: 180,
        sfxGainDb: -14,
        startSfxFile: null,
        endSfxFile: null,
      },
    ],
    macros: [
      {
        id: 'm_static',
        label: 'Grésillement',
        value: 0.55,
        targets: [
          { nodeId: 'trig_denden', param: 'sfxGainDb', min: -28, max: -6 },
          { nodeId: 'sat_radio', param: 'drive', min: 0.15, max: 0.72 },
        ],
      },
      {
        id: 'm_speaker',
        label: 'Boîtier Radio',
        value: 0.55,
        targets: [
          { nodeId: 'conv_tiny', param: 'wet', min: 0.15, max: 0.9 },
          { nodeId: 'eq_radio', param: 'midGainDb', min: 1, max: 10 },
        ],
      },
    ],
  },
  {
    id: 'demon-boss',
    name: 'Démon / Boss',
    description: 'Voix abyssale grave avec harmonizer -12/-5 st, ring mod et cathédrale.',
    author: 'VOXLAB',
    category: 'character',
    tags: ['demon', 'boss', 'fantasy'],
    performanceTier: 'heavy',
    builtIn: true,
    transitionMode: 'crossfade',
    nodes: [
      {
        id: 'pf_demon',
        enabled: true,
        type: 'pitch_formant',
        pitchSemitones: -6.5,
        formantSemitones: -4.0,
        preserveFormants: true,
        mix: 1.0,
      },
      {
        id: 'harm_demon',
        enabled: true,
        type: 'harmonizer',
        voice1Semitones: -12,
        voice1Mix: 0.45,
        voice2Semitones: -5,
        voice2Mix: 0.28,
        dryMix: 0.9,
      },
      {
        id: 'ring_demon',
        enabled: true,
        type: 'ring_mod',
        freqHz: 42,
        waveform: 'sine',
        mix: 0.14,
      },
      {
        id: 'conv_hall',
        enabled: true,
        type: 'convolver',
        irPreset: 'large_hall',
        irFile: null,
        wet: 0.36,
      },
    ],
    macros: [
      {
        id: 'm_depth',
        label: 'Profondeur',
        value: 0.55,
        targets: [
          { nodeId: 'pf_demon', param: 'pitchSemitones', min: -2, max: -10.5 },
          { nodeId: 'pf_demon', param: 'formantSemitones', min: -1, max: -6.5 },
        ],
      },
      {
        id: 'm_aura',
        label: 'Aura Infernale',
        value: 0.45,
        targets: [
          { nodeId: 'harm_demon', param: 'voice1Mix', min: 0.1, max: 0.8 },
          { nodeId: 'ring_demon', param: 'mix', min: 0, max: 0.32 },
        ],
      },
    ],
  },
  {
    id: 'cyborg-pacifista',
    name: 'Cyborg Pacifista',
    description: 'Vocoder 14 bandes, Bitcrusher, casque fermé et transition glitch.',
    author: 'VOXLAB',
    category: 'scifi',
    tags: ['cyborg', 'robot', 'scifi', 'glitch'],
    performanceTier: 'medium',
    builtIn: true,
    transitionMode: 'glitch_burst',
    nodes: [
      {
        id: 'voc_cyborg',
        enabled: true,
        type: 'vocoder',
        carrierHz: 112,
        mix: 0.85,
      },
      {
        id: 'crush_cyborg',
        enabled: true,
        type: 'bitcrusher',
        downsample: 2,
        bits: 10,
        mix: 0.42,
      },
      {
        id: 'conv_helmet',
        enabled: true,
        type: 'convolver',
        irPreset: 'helmet',
        irFile: null,
        wet: 0.48,
      },
    ],
    macros: [
      {
        id: 'm_robot',
        label: 'Synthèse Robot',
        value: 0.5,
        targets: [
          { nodeId: 'voc_cyborg', param: 'carrierHz', min: 72, max: 165 },
          { nodeId: 'voc_cyborg', param: 'mix', min: 0.45, max: 1.0 },
        ],
      },
      {
        id: 'm_glitch',
        label: 'Glitch Numérique',
        value: 0.42,
        targets: [
          { nodeId: 'crush_cyborg', param: 'mix', min: 0, max: 0.85 },
          { nodeId: 'crush_cyborg', param: 'bits', min: 14, max: 5 },
        ],
      },
    ],
  },
];

const webPreviewLevelListeners = new Set<(payload: AudioLevelPayload) => void>();
const webPreviewTelemetryListeners = new Set<(payload: EngineTelemetry) => void>();
let webPreviewTimer: number | null = null;
let webPreviewBypassHrp = false;
let webPreviewMonitorEnabled = false;
let webPreviewLoopMuteVirtual = true;

function readWebPreviewConfig(): AppConfig {
  try {
    const raw = window.localStorage.getItem(WEB_PREVIEW_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONFIG, micProfiles: {} };
    const parsed = JSON.parse(raw) as Partial<AppConfig>;
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      micProfiles: parsed.micProfiles ?? {},
      favoritePresetIds: parsed.favoritePresetIds ?? DEFAULT_CONFIG.favoritePresetIds,
      recentPresetIds: parsed.recentPresetIds ?? DEFAULT_CONFIG.recentPresetIds,
      animatedTheme: parsed.potatoMode
        ? false
        : (parsed.animatedTheme ?? DEFAULT_CONFIG.animatedTheme),
    };
  } catch {
    return { ...DEFAULT_CONFIG, micProfiles: {} };
  }
}

function writeWebPreviewConfig(config: AppConfig): AppConfig {
  const sanitized: AppConfig = {
    ...config,
    animatedTheme: config.potatoMode ? false : config.animatedTheme,
  };
  try {
    window.localStorage.setItem(WEB_PREVIEW_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota errors
  }
  return sanitized;
}

function readWebPreviewPresets(): VoicePreset[] {
  try {
    const raw = window.localStorage.getItem(WEB_PREVIEW_PRESETS_KEY);
    if (!raw) {
      window.localStorage.setItem(
        WEB_PREVIEW_PRESETS_KEY,
        JSON.stringify(WEB_BUILTIN_PRESETS),
      );
      return structuredClone(WEB_BUILTIN_PRESETS);
    }
    const parsed = JSON.parse(raw) as VoicePreset[];
    return Array.isArray(parsed) && parsed.length > 0
      ? parsed
      : structuredClone(WEB_BUILTIN_PRESETS);
  } catch {
    return structuredClone(WEB_BUILTIN_PRESETS);
  }
}

function writeWebPreviewPresets(presets: VoicePreset[]): void {
  try {
    window.localStorage.setItem(WEB_PREVIEW_PRESETS_KEY, JSON.stringify(presets));
  } catch {
    // Ignore
  }
}

function stopWebPreviewMeter(): void {
  if (webPreviewTimer !== null) {
    window.clearInterval(webPreviewTimer);
    webPreviewTimer = null;
  }
  for (const listener of webPreviewLevelListeners) {
    listener({
      rmsDb: -96,
      peakDb: -96,
      rmsLinear: 0,
      peakLinear: 0,
      clipping: false,
      active: false,
    });
  }
}

function buildWebPreviewSnapshot(): EngineStateSnapshot {
  const cfg = readWebPreviewConfig();
  const presets = readWebPreviewPresets();
  const active = presets.find((p) => p.id === cfg.activePresetId) ?? presets[0];
  const micKey = cfg.inputDeviceId || 'default';
  const profile = cfg.micProfiles[micKey] ?? DEFAULT_MIC_PROFILE;
  const pfNode = active.nodes.find((n) => n.type === 'pitch_formant');

  return {
    isRunning: false,
    bypassHrp: webPreviewBypassHrp,
    monitorEnabled: webPreviewMonitorEnabled,
    latencyMode: cfg.latencyMode,
    activePresetId: active.id,
    transitionMode: active.transitionMode,
    dspNodes: active.nodes,
    macros: active.macros,
    params: {
      ...profile,
      pitchSemitones: pfNode?.type === 'pitch_formant' ? pfNode.pitchSemitones : cfg.pitchSemitones,
      formantSemitones:
        pfNode?.type === 'pitch_formant' ? pfNode.formantSemitones : cfg.formantSemitones,
      preserveFormants:
        pfNode?.type === 'pitch_formant' ? pfNode.preserveFormants : cfg.preserveFormants,
      masterVolume: cfg.masterVolume,
      monitorVolume: cfg.monitorVolume,
    },
    telemetry: {
      ...IDLE_ENGINE_TELEMETRY,
      bypassHrp: webPreviewBypassHrp,
      latencyMode: cfg.latencyMode,
      loopMuteVirtual: webPreviewLoopMuteVirtual,
    },
    activeInputName: null,
    activeVirtualName: null,
    activeMonitorName: null,
    inputSampleRate: 0,
    virtualSampleRate: 0,
    monitorSampleRate: 0,
    dspSampleRate: 48000,
    monitorWarning: null,
    isRecordingWav: false,
    lastWavPath: null,
    platformSupported: false,
  };
}

// ---------------------------------------------------------------------------
// Public IPC Bridge — Milestones 1, 2 & 3
// ---------------------------------------------------------------------------

export async function getConfig(): Promise<AppConfig> {
  if (isTauriRuntime()) return invoke<AppConfig>('get_config');
  return readWebPreviewConfig();
}

export async function saveConfig(config: AppConfig): Promise<AppConfig> {
  if (isTauriRuntime()) return invoke<AppConfig>('save_config', { config });
  return writeWebPreviewConfig(config);
}

export async function getAppInfo(): Promise<AppInfo> {
  if (isTauriRuntime()) return invoke<AppInfo>('get_app_info');
  return {
    version: '0.1.0',
    os: 'Web Preview (Browser)',
    arch: 'web',
    isPortable: false,
    configPath: 'localStorage (Aperçu Web)',
    storageDir: 'localStorage',
  };
}

export async function listAudioDevices(): Promise<AudioDeviceInfo[]> {
  if (isTauriRuntime()) return invoke<AudioDeviceInfo[]>('list_audio_devices');
  return [];
}

export async function getVbCableStatus(): Promise<VbCableStatus> {
  if (isTauriRuntime()) return invoke<VbCableStatus>('get_vbcable_status');
  return {
    installed: false,
    bothEndpointsActive: false,
    renderDeviceId: null,
    renderDeviceName: null,
    renderDeviceDesc: null,
    captureDeviceId: null,
    captureDeviceName: null,
    captureDeviceDesc: null,
    isRenamedToVoxlab: false,
    platformSupported: false,
  };
}

export async function installVbCable(method: 'winget' | 'website'): Promise<string> {
  if (isTauriRuntime()) return invoke<string>('install_vbcable', { method });
  if (method === 'website') {
    window.open('https://vb-audio.com/Cable/', '_blank', 'noopener,noreferrer');
    return 'Page officielle VB-CABLE ouverte dans le navigateur.';
  }
  throw new Error("L'installation via winget nécessite l'application Windows native (Tauri).");
}

export async function renameVbCableToVoxlab(): Promise<VbCableStatus> {
  if (isTauriRuntime()) return invoke<VbCableStatus>('rename_vbcable_to_voxlab');
  throw new Error("Le renommage WASAPI / VB-CABLE nécessite l'application Windows native (Tauri).");
}

export async function restoreVbCableNames(): Promise<VbCableStatus> {
  if (isTauriRuntime()) return invoke<VbCableStatus>('restore_vbcable_names');
  throw new Error("La restauration VB-CABLE nécessite l'application Windows native (Tauri).");
}

export async function startInputMonitor(
  deviceId: string | null,
  refreshHz: number,
): Promise<void> {
  if (isTauriRuntime()) {
    return invoke<void>('start_input_monitor', { deviceId, refreshHz });
  }
  stopWebPreviewMeter();
  const intervalMs = Math.max(33, Math.round(1000 / Math.max(5, refreshHz)));
  webPreviewTimer = window.setInterval(() => {
    for (const listener of webPreviewLevelListeners) {
      listener({
        rmsDb: -96,
        peakDb: -96,
        rmsLinear: 0,
        peakLinear: 0,
        clipping: false,
        active: false,
      });
    }
  }, intervalMs);
}

export async function stopInputMonitor(): Promise<void> {
  if (isTauriRuntime()) return invoke<void>('stop_input_monitor');
  stopWebPreviewMeter();
}

export async function subscribeAudioLevel(
  callback: (payload: AudioLevelPayload) => void,
): Promise<UnlistenFn> {
  if (isTauriRuntime()) {
    return listen<AudioLevelPayload>('audio-level', (event) => callback(event.payload));
  }
  webPreviewLevelListeners.add(callback);
  return () => {
    webPreviewLevelListeners.delete(callback);
  };
}

// --- Engine Controls ---

export async function startEngine(): Promise<EngineStateSnapshot> {
  if (isTauriRuntime()) return invoke<EngineStateSnapshot>('start_engine');
  throw new Error(
    "Le moteur audio temps réel WASAPI (48 kHz) nécessite l'application Windows native (Tauri).",
  );
}

export async function stopEngine(): Promise<EngineStateSnapshot> {
  if (isTauriRuntime()) return invoke<EngineStateSnapshot>('stop_engine');
  return buildWebPreviewSnapshot();
}

export async function setEngineParams(params: EngineParams): Promise<EngineParams> {
  if (isTauriRuntime()) return invoke<EngineParams>('set_engine_params', { params });
  const cfg = readWebPreviewConfig();
  writeWebPreviewConfig({
    ...cfg,
    pitchSemitones: params.pitchSemitones,
    formantSemitones: params.formantSemitones,
    preserveFormants: params.preserveFormants,
    masterVolume: params.masterVolume,
    monitorVolume: params.monitorVolume,
  });
  return params;
}

export async function setBypassHrp(bypass: boolean): Promise<boolean> {
  if (isTauriRuntime()) return invoke<boolean>('set_bypass_hrp', { bypass });
  webPreviewBypassHrp = bypass;
  for (const listener of webPreviewTelemetryListeners) {
    listener({ ...IDLE_ENGINE_TELEMETRY, bypassHrp: bypass });
  }
  return bypass;
}

export async function setMonitorEnabled(enabled: boolean, volume?: number): Promise<boolean> {
  if (isTauriRuntime()) {
    return invoke<boolean>('set_monitor_enabled', { enabled, volume: volume ?? null });
  }
  webPreviewMonitorEnabled = enabled;
  if (typeof volume === 'number') {
    const cfg = readWebPreviewConfig();
    writeWebPreviewConfig({ ...cfg, monitorVolume: volume });
  }
  return enabled;
}

export async function getEngineState(): Promise<EngineStateSnapshot> {
  if (isTauriRuntime()) return invoke<EngineStateSnapshot>('get_engine_state');
  return buildWebPreviewSnapshot();
}

export async function getMicProfile(deviceId: string | null): Promise<MicProfile> {
  if (isTauriRuntime()) return invoke<MicProfile>('get_mic_profile', { deviceId });
  const cfg = readWebPreviewConfig();
  return cfg.micProfiles[deviceId || 'default'] ?? { ...DEFAULT_MIC_PROFILE };
}

export async function saveMicProfile(
  deviceId: string | null,
  profile: MicProfile,
): Promise<MicProfile> {
  if (isTauriRuntime()) {
    return invoke<MicProfile>('save_mic_profile', { deviceId, profile });
  }
  const cfg = readWebPreviewConfig();
  writeWebPreviewConfig({
    ...cfg,
    micProfiles: { ...cfg.micProfiles, [deviceId || 'default']: profile },
  });
  return profile;
}

export async function subscribeEngineTelemetry(
  callback: (payload: EngineTelemetry) => void,
): Promise<UnlistenFn> {
  if (isTauriRuntime()) {
    return listen<EngineTelemetry>('engine-telemetry', (event) => callback(event.payload));
  }
  webPreviewTelemetryListeners.add(callback);
  return () => {
    webPreviewTelemetryListeners.delete(callback);
  };
}

// --- Milestone 3: Voice Lab Tools (4s Loop & WAV Recorder) ---

export async function startLoopRecord(): Promise<EngineStateSnapshot> {
  if (isTauriRuntime()) return invoke<EngineStateSnapshot>('start_loop_record');
  throw new Error("La boucle 4 s nécessite le moteur audio natif Windows (Tauri).");
}

export async function stopLoopRecord(): Promise<EngineStateSnapshot> {
  if (isTauriRuntime()) return invoke<EngineStateSnapshot>('stop_loop_record');
  return buildWebPreviewSnapshot();
}

export async function setLoopPlayback(
  playing: boolean,
  muteVirtual?: boolean,
): Promise<EngineStateSnapshot> {
  if (isTauriRuntime()) {
    return invoke<EngineStateSnapshot>('set_loop_playback', {
      playing,
      muteVirtual: muteVirtual ?? null,
    });
  }
  if (typeof muteVirtual === 'boolean') {
    webPreviewLoopMuteVirtual = muteVirtual;
  }
  return buildWebPreviewSnapshot();
}

export async function clearLoop(): Promise<EngineStateSnapshot> {
  if (isTauriRuntime()) return invoke<EngineStateSnapshot>('clear_loop');
  return buildWebPreviewSnapshot();
}

export async function startWavRecording(): Promise<RecordingStatus> {
  if (isTauriRuntime()) return invoke<RecordingStatus>('start_wav_recording');
  throw new Error("L'enregistreur WAV nécessite le moteur audio natif Windows (Tauri).");
}

export async function stopWavRecording(): Promise<RecordingStatus> {
  if (isTauriRuntime()) return invoke<RecordingStatus>('stop_wav_recording');
  return { isRecording: false, filePath: null, durationSec: 0 };
}

// --- Milestone 3: Presets, Rack, .voxpack, VoxCode & Latency Mode ---

export async function listPresets(): Promise<VoicePreset[]> {
  if (isTauriRuntime()) return invoke<VoicePreset[]>('list_presets');
  return readWebPreviewPresets();
}

export async function activatePreset(presetId: string): Promise<EngineStateSnapshot> {
  if (isTauriRuntime()) return invoke<EngineStateSnapshot>('activate_preset', { presetId });
  const cfg = readWebPreviewConfig();
  writeWebPreviewConfig({
    ...cfg,
    activePresetId: presetId,
    recentPresetIds: [presetId, ...cfg.recentPresetIds.filter((id) => id !== presetId)].slice(0, 8),
  });
  return buildWebPreviewSnapshot();
}

export async function savePreset(preset: VoicePreset): Promise<VoicePreset> {
  if (isTauriRuntime()) return invoke<VoicePreset>('save_preset', { preset });
  const list = readWebPreviewPresets();
  const idx = list.findIndex((p) => p.id === preset.id);
  if (idx >= 0) {
    list[idx] = preset;
  } else {
    list.push(preset);
  }
  writeWebPreviewPresets(list);
  return preset;
}

export async function duplicatePreset(
  presetId: string,
  newName?: string,
): Promise<VoicePreset> {
  if (isTauriRuntime()) {
    return invoke<VoicePreset>('duplicate_preset', { presetId, newName: newName ?? null });
  }
  const list = readWebPreviewPresets();
  const src = list.find((p) => p.id === presetId);
  if (!src) throw new Error(`Preset introuvable: ${presetId}`);
  const copy: VoicePreset = {
    ...structuredClone(src),
    id: `${src.id}-${Date.now().toString(36)}`,
    name: newName || `${src.name} (Copie)`,
    builtIn: false,
  };
  list.push(copy);
  writeWebPreviewPresets(list);
  return copy;
}

export async function deletePreset(presetId: string): Promise<void> {
  if (isTauriRuntime()) return invoke<void>('delete_preset', { presetId });
  if (presetId === 'original') throw new Error('Le preset original est protégé.');
  const list = readWebPreviewPresets().filter((p) => p.id !== presetId);
  writeWebPreviewPresets(list);
}

export async function setMacroValue(
  macroId: string,
  value: number,
): Promise<EngineStateSnapshot> {
  if (isTauriRuntime()) {
    return invoke<EngineStateSnapshot>('set_macro_value', { macroId, value });
  }
  const cfg = readWebPreviewConfig();
  const list = readWebPreviewPresets();
  const active = list.find((p) => p.id === cfg.activePresetId);
  if (active) {
    const mac = active.macros.find((m) => m.id === macroId);
    if (mac) mac.value = value;
    writeWebPreviewPresets(list);
  }
  return buildWebPreviewSnapshot();
}

export async function setDspChain(
  nodes: DspNode[],
  transitionMode?: TransitionMode,
): Promise<EngineStateSnapshot> {
  if (isTauriRuntime()) {
    return invoke<EngineStateSnapshot>('set_dsp_chain', {
      nodes,
      transitionMode: transitionMode ?? null,
    });
  }
  const cfg = readWebPreviewConfig();
  const list = readWebPreviewPresets();
  const active = list.find((p) => p.id === cfg.activePresetId);
  if (active) {
    active.nodes = nodes;
    if (transitionMode) active.transitionMode = transitionMode;
    writeWebPreviewPresets(list);
  }
  return buildWebPreviewSnapshot();
}

export async function exportVoxpack(
  presetId: string,
  outputPath?: string,
): Promise<ExportVoxpackResult> {
  if (isTauriRuntime()) {
    return invoke<ExportVoxpackResult>('export_voxpack', {
      presetId,
      outputPath: outputPath ?? null,
    });
  }
  throw new Error("L'export ZIP .voxpack natif nécessite l'application desktop (Tauri).");
}

export async function importVoxpack(payload: {
  filePath?: string;
  bytes?: number[];
}): Promise<VoicePreset> {
  if (isTauriRuntime()) {
    return invoke<VoicePreset>('import_voxpack', {
      filePath: payload.filePath ?? null,
      bytes: payload.bytes ?? null,
    });
  }
  throw new Error("L'import ZIP .voxpack natif nécessite l'application desktop (Tauri).");
}

export async function encodeVoxcode(presetId: string): Promise<string> {
  if (isTauriRuntime()) return invoke<string>('encode_voxcode', { presetId });
  const src = readWebPreviewPresets().find((p) => p.id === presetId);
  if (!src) throw new Error('Preset introuvable');
  const json = JSON.stringify({ schemaVersion: 1, preset: src });
  return `VOX1:${btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

export async function decodeVoxcode(code: string): Promise<VoicePreset> {
  if (isTauriRuntime()) return invoke<VoicePreset>('decode_voxcode', { code });
  if (!code.trim().startsWith('VOX1:')) {
    throw new Error('Format VoxCode invalide (doit commencer par VOX1:).');
  }
  const b64 = code.trim().slice(5).replace(/-/g, '+').replace(/_/g, '/');
  const parsed = JSON.parse(decodeURIComponent(escape(atob(b64)))) as {
    preset: VoicePreset;
  };
  return parsed.preset;
}

export async function setLatencyMode(mode: LatencyMode): Promise<EngineStateSnapshot> {
  if (isTauriRuntime()) return invoke<EngineStateSnapshot>('set_latency_mode', { mode });
  const cfg = readWebPreviewConfig();
  writeWebPreviewConfig({ ...cfg, latencyMode: mode });
  return buildWebPreviewSnapshot();
}

// --- Milestone 4: Remote GitHub Catalog, SHA-256 Install & Storage Manager ---

export async function fetchCatalog(forceRefresh = false): Promise<CatalogFetchResult> {
  if (isTauriRuntime()) {
    return invoke<CatalogFetchResult>('fetch_catalog', { forceRefresh });
  }

  const cfg = readWebPreviewConfig();
  const sourceUrl = cfg.catalogUrl || DEFAULT_CATALOG_URL;
  try {
    const res = await fetch(sourceUrl, { cache: forceRefresh ? 'reload' : 'default' });
    if (res.status === 404) {
      return {
        status: 'not_published',
        sourceUrl,
        updatedAt: null,
        fromCache: false,
        errorMessage: 'catalog.json non publié (HTTP 404).',
        packs: [],
      };
    }
    if (!res.ok) {
      return {
        status: 'network_error',
        sourceUrl,
        updatedAt: null,
        fromCache: false,
        errorMessage: `HTTP ${res.status}`,
        packs: [],
      };
    }
    const doc = (await res.json()) as {
      updatedAt?: string;
      packs?: Array<Partial<CatalogPackView>>;
    };
    const packs: CatalogPackView[] = (doc.packs ?? []).map((p) => ({
      id: p.id ?? 'unknown',
      name: p.name ?? p.id ?? 'Pack',
      nameEn: p.nameEn ?? null,
      description: p.description ?? '',
      descriptionEn: p.descriptionEn ?? null,
      author: p.author ?? 'VOXLAB',
      version: p.version ?? '1.0.0',
      category: p.category ?? 'ambiance',
      tags: Array.isArray(p.tags) ? p.tags : [],
      performanceTier: p.performanceTier ?? 'ultra-light',
      requiresGpu: Boolean(p.requiresGpu),
      sizeBytes: Number(p.sizeBytes ?? 0),
      sha256: p.sha256 ?? '',
      downloadUrl: p.downloadUrl ?? '',
      previewUrl: p.previewUrl ?? null,
      voxcode: p.voxcode ?? null,
      status: 'available',
      installedVersion: null,
    }));
    return {
      status: 'ok',
      sourceUrl,
      updatedAt: doc.updatedAt ?? null,
      fromCache: false,
      errorMessage: null,
      packs,
    };
  } catch (err) {
    return {
      status: 'network_error',
      sourceUrl,
      updatedAt: null,
      fromCache: false,
      errorMessage: err instanceof Error ? err.message : String(err),
      packs: [],
    };
  }
}

export async function installCatalogPack(voiceId: string): Promise<VoicePreset> {
  if (isTauriRuntime()) {
    return invoke<VoicePreset>('install_catalog_pack', { voiceId });
  }
  throw new Error(
    "Le téléchargement vérifié par SHA-256 et l'installation locale .voxpack nécessitent l'application desktop native (Tauri).",
  );
}

export async function removeCatalogPack(voiceId: string): Promise<void> {
  if (isTauriRuntime()) {
    return invoke<void>('remove_catalog_pack', { voiceId });
  }
  throw new Error("La suppression d'un pack catalogue nécessite l'application desktop native (Tauri).");
}

export async function getStorageStats(): Promise<StorageStats> {
  if (isTauriRuntime()) {
    return invoke<StorageStats>('get_storage_stats');
  }
  const presets = readWebPreviewPresets();
  return {
    packs: { bytes: 0, itemCount: 0 },
    presets: { bytes: 0, itemCount: presets.length },
    recordings: { bytes: 0, itemCount: 0 },
    cache: { bytes: 0, itemCount: 0 },
    totalBytes: 0,
    installedPacks: [],
  };
}

export async function clearCache(): Promise<ClearCacheResult> {
  if (isTauriRuntime()) {
    return invoke<ClearCacheResult>('clear_cache');
  }
  const stats = await getStorageStats();
  return { freedBytes: 0, stats };
}

export async function subscribeCatalogProgress(
  callback: (payload: CatalogDownloadProgress) => void,
): Promise<UnlistenFn> {
  if (isTauriRuntime()) {
    return listen<CatalogDownloadProgress>('catalog-download-progress', (event) =>
      callback(event.payload),
    );
  }
  return () => {};
}

export async function openExternalUrl(url: string): Promise<void> {
  if (isTauriRuntime()) return invoke<void>('open_external_url', { url });
  window.open(url, '_blank', 'noopener,noreferrer');
}
