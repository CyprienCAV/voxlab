import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type { ThemeId } from '../themes/themes';
import type { AppLanguage } from '../i18n';

export type AudioDirection = 'input' | 'output';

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
}

export interface EngineStateSnapshot {
  isRunning: boolean;
  bypassHrp: boolean;
  monitorEnabled: boolean;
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
};

export const DEFAULT_CONFIG: AppConfig = {
  theme: 'voxlab-cyber',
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
};

const WEB_PREVIEW_STORAGE_KEY = 'voxlab.webPreview.config';

/**
 * Strictly detects the native Tauri v2 WebView2 runtime.
 * In native Tauri mode, every API call invokes real Rust backend commands with zero simulation.
 */
export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

// ---------------------------------------------------------------------------
// Web Preview only state (never used inside native Tauri Windows app)
// ---------------------------------------------------------------------------
const webPreviewLevelListeners = new Set<(payload: AudioLevelPayload) => void>();
const webPreviewTelemetryListeners = new Set<(payload: EngineTelemetry) => void>();
let webPreviewTimer: number | null = null;
let webPreviewBypassHrp = false;
let webPreviewMonitorEnabled = false;

function readWebPreviewConfig(): AppConfig {
  try {
    const raw = window.localStorage.getItem(WEB_PREVIEW_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONFIG, micProfiles: {} };
    const parsed = JSON.parse(raw) as Partial<AppConfig>;
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      micProfiles: parsed.micProfiles ?? {},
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
    // Ignore storage quota errors in web preview
  }
  return sanitized;
}

function emitWebPreviewLevel(payload: AudioLevelPayload): void {
  for (const listener of webPreviewLevelListeners) {
    listener(payload);
  }
}

function stopWebPreviewMeter(): void {
  if (webPreviewTimer !== null) {
    window.clearInterval(webPreviewTimer);
    webPreviewTimer = null;
  }
  emitWebPreviewLevel({
    rmsDb: -96,
    peakDb: -96,
    rmsLinear: 0,
    peakLinear: 0,
    clipping: false,
    active: false,
  });
}

function buildWebPreviewSnapshot(): EngineStateSnapshot {
  const cfg = readWebPreviewConfig();
  const micKey = cfg.inputDeviceId || 'default';
  const profile = cfg.micProfiles[micKey] ?? DEFAULT_MIC_PROFILE;
  return {
    isRunning: false,
    bypassHrp: webPreviewBypassHrp,
    monitorEnabled: webPreviewMonitorEnabled,
    params: {
      ...profile,
      pitchSemitones: cfg.pitchSemitones,
      formantSemitones: cfg.formantSemitones,
      preserveFormants: cfg.preserveFormants,
      masterVolume: cfg.masterVolume,
      monitorVolume: cfg.monitorVolume,
    },
    telemetry: {
      ...IDLE_ENGINE_TELEMETRY,
      bypassHrp: webPreviewBypassHrp,
    },
    activeInputName: null,
    activeVirtualName: null,
    activeMonitorName: null,
    inputSampleRate: 0,
    virtualSampleRate: 0,
    monitorSampleRate: 0,
    dspSampleRate: 48000,
    monitorWarning: null,
    platformSupported: false,
  };
}

// ---------------------------------------------------------------------------
// Public IPC Bridge — Milestone 1 & Milestone 2
// ---------------------------------------------------------------------------

export async function getConfig(): Promise<AppConfig> {
  if (isTauriRuntime()) {
    return invoke<AppConfig>('get_config');
  }
  return readWebPreviewConfig();
}

export async function saveConfig(config: AppConfig): Promise<AppConfig> {
  if (isTauriRuntime()) {
    return invoke<AppConfig>('save_config', { config });
  }
  return writeWebPreviewConfig(config);
}

export async function getAppInfo(): Promise<AppInfo> {
  if (isTauriRuntime()) {
    return invoke<AppInfo>('get_app_info');
  }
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
  if (isTauriRuntime()) {
    return invoke<AudioDeviceInfo[]>('list_audio_devices');
  }
  return [];
}

export async function getVbCableStatus(): Promise<VbCableStatus> {
  if (isTauriRuntime()) {
    return invoke<VbCableStatus>('get_vbcable_status');
  }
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
  if (isTauriRuntime()) {
    return invoke<string>('install_vbcable', { method });
  }
  if (method === 'website') {
    window.open('https://vb-audio.com/Cable/', '_blank', 'noopener,noreferrer');
    return 'Page officielle VB-CABLE ouverte dans le navigateur.';
  }
  throw new Error("L'installation via winget nécessite l'application Windows native (Tauri).");
}

export async function renameVbCableToVoxlab(): Promise<VbCableStatus> {
  if (isTauriRuntime()) {
    return invoke<VbCableStatus>('rename_vbcable_to_voxlab');
  }
  throw new Error("Le renommage WASAPI / VB-CABLE nécessite l'application Windows native (Tauri).");
}

export async function restoreVbCableNames(): Promise<VbCableStatus> {
  if (isTauriRuntime()) {
    return invoke<VbCableStatus>('restore_vbcable_names');
  }
  throw new Error("La restauration VB-CABLE nécessite l'application Windows native (Tauri).");
}

export async function startInputMonitor(
  deviceId: string | null,
  refreshHz: number,
): Promise<void> {
  if (isTauriRuntime()) {
    return invoke<void>('start_input_monitor', {
      deviceId,
      refreshHz,
    });
  }
  stopWebPreviewMeter();
  const intervalMs = Math.max(33, Math.round(1000 / Math.max(5, refreshHz)));
  webPreviewTimer = window.setInterval(() => {
    emitWebPreviewLevel({
      rmsDb: -96,
      peakDb: -96,
      rmsLinear: 0,
      peakLinear: 0,
      clipping: false,
      active: false,
    });
  }, intervalMs);
}

export async function stopInputMonitor(): Promise<void> {
  if (isTauriRuntime()) {
    return invoke<void>('stop_input_monitor');
  }
  stopWebPreviewMeter();
}

export async function subscribeAudioLevel(
  callback: (payload: AudioLevelPayload) => void,
): Promise<UnlistenFn> {
  if (isTauriRuntime()) {
    return listen<AudioLevelPayload>('audio-level', (event) => {
      callback(event.payload);
    });
  }
  webPreviewLevelListeners.add(callback);
  return () => {
    webPreviewLevelListeners.delete(callback);
  };
}

// --- Milestone 2 Audio Engine IPC ---

export async function startEngine(): Promise<EngineStateSnapshot> {
  if (isTauriRuntime()) {
    return invoke<EngineStateSnapshot>('start_engine');
  }
  throw new Error(
    "Le moteur audio temps réel WASAPI (48 kHz) nécessite l'application Windows native (Tauri).",
  );
}

export async function stopEngine(): Promise<EngineStateSnapshot> {
  if (isTauriRuntime()) {
    return invoke<EngineStateSnapshot>('stop_engine');
  }
  return buildWebPreviewSnapshot();
}

export async function setEngineParams(params: EngineParams): Promise<EngineParams> {
  if (isTauriRuntime()) {
    return invoke<EngineParams>('set_engine_params', { params });
  }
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
  if (isTauriRuntime()) {
    return invoke<boolean>('set_bypass_hrp', { bypass });
  }
  webPreviewBypassHrp = bypass;
  for (const listener of webPreviewTelemetryListeners) {
    listener({ ...IDLE_ENGINE_TELEMETRY, bypassHrp: bypass });
  }
  return bypass;
}

export async function setMonitorEnabled(
  enabled: boolean,
  volume?: number,
): Promise<boolean> {
  if (isTauriRuntime()) {
    return invoke<boolean>('set_monitor_enabled', {
      enabled,
      volume: volume ?? null,
    });
  }
  webPreviewMonitorEnabled = enabled;
  if (typeof volume === 'number') {
    const cfg = readWebPreviewConfig();
    writeWebPreviewConfig({ ...cfg, monitorVolume: volume });
  }
  return enabled;
}

export async function getEngineState(): Promise<EngineStateSnapshot> {
  if (isTauriRuntime()) {
    return invoke<EngineStateSnapshot>('get_engine_state');
  }
  return buildWebPreviewSnapshot();
}

export async function getMicProfile(deviceId: string | null): Promise<MicProfile> {
  if (isTauriRuntime()) {
    return invoke<MicProfile>('get_mic_profile', { deviceId });
  }
  const cfg = readWebPreviewConfig();
  const key = deviceId || 'default';
  return cfg.micProfiles[key] ?? { ...DEFAULT_MIC_PROFILE };
}

export async function saveMicProfile(
  deviceId: string | null,
  profile: MicProfile,
): Promise<MicProfile> {
  if (isTauriRuntime()) {
    return invoke<MicProfile>('save_mic_profile', { deviceId, profile });
  }
  const cfg = readWebPreviewConfig();
  const key = deviceId || 'default';
  writeWebPreviewConfig({
    ...cfg,
    micProfiles: {
      ...cfg.micProfiles,
      [key]: profile,
    },
  });
  return profile;
}

export async function subscribeEngineTelemetry(
  callback: (payload: EngineTelemetry) => void,
): Promise<UnlistenFn> {
  if (isTauriRuntime()) {
    return listen<EngineTelemetry>('engine-telemetry', (event) => {
      callback(event.payload);
    });
  }
  webPreviewTelemetryListeners.add(callback);
  return () => {
    webPreviewTelemetryListeners.delete(callback);
  };
}

export async function openExternalUrl(url: string): Promise<void> {
  if (isTauriRuntime()) {
    return invoke<void>('open_external_url', { url });
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
