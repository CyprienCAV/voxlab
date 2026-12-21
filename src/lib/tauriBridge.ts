import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type { ThemeId } from '../themes/themes';
import type { AppLanguage } from '../i18n';

export type AudioDirection = 'input' | 'output';

export interface AppConfig {
  theme: ThemeId;
  animatedTheme: boolean;
  potatoMode: boolean;
  minimizeToTray: boolean;
  language: AppLanguage;
  inputDeviceId: string | null;
  monitorDeviceId: string | null;
  virtualOutputDeviceId: string | null;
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

export const DEFAULT_CONFIG: AppConfig = {
  theme: 'voxlab-cyber',
  animatedTheme: true,
  potatoMode: false,
  minimizeToTray: true,
  language: 'fr',
  inputDeviceId: null,
  monitorDeviceId: null,
  virtualOutputDeviceId: null,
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
// Web Preview only helpers (never invoked inside native Tauri Windows app)
// ---------------------------------------------------------------------------
let webPreviewListeners = new Set<(payload: AudioLevelPayload) => void>();
let webPreviewTimer: number | null = null;

function readWebPreviewConfig(): AppConfig {
  try {
    const raw = window.localStorage.getItem(WEB_PREVIEW_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONFIG };
    const parsed = JSON.parse(raw) as Partial<AppConfig>;
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      animatedTheme: parsed.potatoMode ? false : (parsed.animatedTheme ?? DEFAULT_CONFIG.animatedTheme),
    };
  } catch {
    return { ...DEFAULT_CONFIG };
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
  for (const listener of webPreviewListeners) {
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

// ---------------------------------------------------------------------------
// Public IPC Bridge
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
  // In Web Preview mode, emit an honest inactive floor without fabricating fake audio signals.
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
  webPreviewListeners.add(callback);
  return () => {
    webPreviewListeners.delete(callback);
  };
}

export async function openExternalUrl(url: string): Promise<void> {
  if (isTauriRuntime()) {
    return invoke<void>('open_external_url', { url });
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
