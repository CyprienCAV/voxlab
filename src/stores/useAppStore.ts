import { create } from 'zustand';
import { buildVoxLabFaviconDataUri } from '../components/brand/voxlabGeometry';
import i18n from '../i18n';
import { DEFAULT_THEME_ID, THEMES, isValidTheme } from '../themes/themes';
import {
  DEFAULT_CONFIG,
  DEFAULT_ENGINE_PARAMS,
  IDLE_ENGINE_TELEMETRY,
  activatePreset as bridgeActivatePreset,
  clearLoop as bridgeClearLoop,
  decodeVoxcode as bridgeDecodeVoxcode,
  deletePreset as bridgeDeletePreset,
  duplicatePreset as bridgeDuplicatePreset,
  encodeVoxcode as bridgeEncodeVoxcode,
  exportVoxpack as bridgeExportVoxpack,
  getAppInfo,
  getConfig,
  getEngineState,
  getMicProfile,
  getVbCableStatus,
  importVoxpack as bridgeImportVoxpack,
  installVbCable as bridgeInstallVbCable,
  isTauriRuntime,
  listAudioDevices,
  listPresets as bridgeListPresets,
  renameVbCableToVoxlab as bridgeRenameVbCable,
  restoreVbCableNames as bridgeRestoreVbCable,
  saveConfig,
  saveMicProfile as bridgeSaveMicProfile,
  savePreset as bridgeSavePreset,
  setBypassHrp as bridgeSetBypassHrp,
  setDspChain as bridgeSetDspChain,
  setEngineParams as bridgeSetEngineParams,
  setLatencyMode as bridgeSetLatencyMode,
  setLoopPlayback as bridgeSetLoopPlayback,
  setMacroValue as bridgeSetMacroValue,
  setMonitorEnabled as bridgeSetMonitorEnabled,
  startEngine as bridgeStartEngine,
  startLoopRecord as bridgeStartLoopRecord,
  startWavRecording as bridgeStartWavRecording,
  stopEngine as bridgeStopEngine,
  stopLoopRecord as bridgeStopLoopRecord,
  stopWavRecording as bridgeStopWavRecording,
  subscribeEngineTelemetry,
  type AppConfig,
  type AppInfo,
  type AudioDeviceInfo,
  type DspNode,
  type EngineParams,
  type EngineStateSnapshot,
  type EngineTelemetry,
  type ExportVoxpackResult,
  type LatencyMode,
  type MicProfile,
  type TransitionMode,
  type VbCableStatus,
  type VoicePreset,
} from '../lib/tauriBridge';

export type NavPage = 'voices' | 'studio' | 'catalog' | 'settings' | 'feedback';

export interface FeedbackNotice {
  tone: 'success' | 'error' | 'info';
  message: string;
}

let telemetrySubscribed = false;

interface AppStoreState {
  initialized: boolean;
  isTauri: boolean;
  activePage: NavPage;
  sidebarCollapsed: boolean;
  isWindowActive: boolean;

  config: AppConfig;
  appInfo: AppInfo | null;
  devices: AudioDeviceInfo[];
  vbCableStatus: VbCableStatus | null;

  // Milestone 2 & 3 Audio Engine + Voice Lab + Presets
  presets: VoicePreset[];
  engineState: EngineStateSnapshot | null;
  engineParams: EngineParams;
  engineTelemetry: EngineTelemetry;
  isEngineBusy: boolean;
  engineError: string | null;
  studioNotice: FeedbackNotice | null;

  isRefreshingAudio: boolean;
  isBusyVbCable: boolean;
  vbCableNotice: FeedbackNotice | null;
  configError: string | null;

  setActivePage: (page: NavPage) => void;
  toggleSidebar: () => void;
  setWindowActive: (active: boolean) => void;
  clearVbCableNotice: () => void;
  clearEngineError: () => void;
  clearStudioNotice: () => void;
  setStudioNotice: (notice: FeedbackNotice | null) => void;

  initialize: () => Promise<void>;
  updateConfig: (patch: Partial<AppConfig>) => Promise<void>;
  refreshAudioDevices: () => Promise<void>;
  installVbCable: (method: 'winget' | 'website') => Promise<void>;
  renameVbCableToVoxlab: () => Promise<void>;
  restoreVbCableNames: () => Promise<void>;

  // Engine actions
  toggleEngine: () => Promise<void>;
  setBypassHrp: (bypass: boolean) => Promise<void>;
  setMonitorEnabled: (enabled: boolean, volume?: number) => Promise<void>;
  setLatencyMode: (mode: LatencyMode) => Promise<void>;
  updateEngineParams: (patch: Partial<EngineParams>) => Promise<void>;
  updateMicProfile: (patch: Partial<MicProfile>) => Promise<void>;
  resetPitchFormants: () => Promise<void>;

  // Voice Lab Loop & WAV
  startLoopRecord: () => Promise<void>;
  stopLoopRecord: () => Promise<void>;
  setLoopPlayback: (playing: boolean, muteVirtual?: boolean) => Promise<void>;
  clearLoop: () => Promise<void>;
  toggleWavRecording: () => Promise<void>;

  // Presets, DSP Rack, .voxpack & VoxCode
  refreshPresets: () => Promise<void>;
  activatePreset: (presetId: string) => Promise<void>;
  savePreset: (preset: VoicePreset) => Promise<VoicePreset | null>;
  saveActivePreset: (customName?: string) => Promise<VoicePreset | null>;
  duplicatePreset: (presetId: string, newName?: string) => Promise<VoicePreset | null>;
  deletePreset: (presetId: string) => Promise<void>;
  toggleFavoritePreset: (presetId: string) => Promise<void>;
  setMacroValue: (macroId: string, value: number) => Promise<void>;
  setDspChain: (nodes: DspNode[], transitionMode?: TransitionMode) => Promise<void>;
  exportVoxpack: (presetId: string) => Promise<ExportVoxpackResult | null>;
  importVoxpackBytes: (bytes: number[]) => Promise<VoicePreset | null>;
  encodeVoxcode: (presetId: string) => Promise<string | null>;
  decodeVoxcode: (code: string) => Promise<VoicePreset>;
  createNewVoice: () => Promise<void>;
}

function syncAdaptiveFavicon(themeId: string): void {
  if (typeof document === 'undefined') return;
  const def = THEMES.find((t) => t.id === themeId) ?? THEMES[0];
  if (!def) return;

  const dataUri = buildVoxLabFaviconDataUri(
    def.swatches.bg,
    def.swatches.accent,
    def.swatches.secondary,
  );
  let link = document.getElementById('voxlab-favicon') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.id = 'voxlab-favicon';
    link.rel = 'icon';
    link.type = 'image/svg+xml';
    document.head.appendChild(link);
  }
  link.href = dataUri;

  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) {
    themeColor.setAttribute('content', def.swatches.bg);
  }
}

function applyThemeAndPerformanceToDom(config: AppConfig): void {
  const theme = isValidTheme(config.theme) ? config.theme : DEFAULT_THEME_ID;
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.potato = config.potatoMode ? 'true' : 'false';
  document.documentElement.lang = config.language;
  syncAdaptiveFavicon(theme);
}

function formatErrorMessage(err: unknown): string {
  if (typeof err === 'string') return err;
  if (err instanceof Error) return err.message;
  return String(err);
}

function slugifyId(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 42) || `voice-${Date.now().toString(36)}`
  );
}

export const useAppStore = create<AppStoreState>((set, get) => ({
  initialized: false,
  isTauri: isTauriRuntime(),
  activePage: 'studio',
  sidebarCollapsed: false,
  isWindowActive:
    typeof document !== 'undefined' ? !document.hidden && document.hasFocus() : true,

  config: { ...DEFAULT_CONFIG },
  appInfo: null,
  devices: [],
  vbCableStatus: null,

  presets: [],
  engineState: null,
  engineParams: { ...DEFAULT_ENGINE_PARAMS },
  engineTelemetry: { ...IDLE_ENGINE_TELEMETRY },
  isEngineBusy: false,
  engineError: null,
  studioNotice: null,

  isRefreshingAudio: false,
  isBusyVbCable: false,
  vbCableNotice: null,
  configError: null,

  setActivePage: (page) => set({ activePage: page }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setWindowActive: (active) => set({ isWindowActive: active }),
  clearVbCableNotice: () => set({ vbCableNotice: null }),
  clearEngineError: () => set({ engineError: null }),
  clearStudioNotice: () => set({ studioNotice: null }),
  setStudioNotice: (notice) => set({ studioNotice: notice }),

  initialize: async () => {
    if (get().initialized) return;

    if (!telemetrySubscribed) {
      telemetrySubscribed = true;
      void subscribeEngineTelemetry((telemetry) => {
        set((state) => ({
          engineTelemetry: telemetry,
          engineState: state.engineState
            ? {
                ...state.engineState,
                isRunning: telemetry.isRunning,
                bypassHrp: telemetry.bypassHrp,
                latencyMode: telemetry.latencyMode,
                isRecordingWav: telemetry.isRecordingWav,
                telemetry,
              }
            : null,
        }));
      });
    }

    try {
      const [loadedConfig, appInfo, engineSnapshot, presets] = await Promise.all([
        getConfig(),
        getAppInfo(),
        getEngineState(),
        bridgeListPresets(),
      ]);
      applyThemeAndPerformanceToDom(loadedConfig);
      await i18n.changeLanguage(loadedConfig.language);

      set({
        config: loadedConfig,
        appInfo,
        presets,
        engineState: engineSnapshot,
        engineParams: engineSnapshot.params,
        engineTelemetry: engineSnapshot.telemetry,
        initialized: true,
        configError: null,
      });

      await get().refreshAudioDevices();
    } catch (err) {
      applyThemeAndPerformanceToDom(DEFAULT_CONFIG);
      set({
        initialized: true,
        configError: formatErrorMessage(err),
      });
    }
  },

  updateConfig: async (patch) => {
    const previous = get().config;
    const next: AppConfig = { ...previous, ...patch };
    if (patch.potatoMode === true) {
      next.animatedTheme = false;
    }

    applyThemeAndPerformanceToDom(next);
    if (patch.language && patch.language !== previous.language) {
      await i18n.changeLanguage(patch.language);
    }
    set({ config: next, configError: null });

    try {
      const persisted = await saveConfig(next);
      applyThemeAndPerformanceToDom(persisted);
      set({ config: persisted, configError: null });

      if (
        patch.inputDeviceId !== undefined &&
        patch.inputDeviceId !== previous.inputDeviceId
      ) {
        const micProfile = await getMicProfile(persisted.inputDeviceId);
        const merged: EngineParams = { ...get().engineParams, ...micProfile };
        set({ engineParams: merged });
        await bridgeSetEngineParams(merged);
      }
    } catch (err) {
      set({ configError: formatErrorMessage(err) });
    }
  },

  refreshAudioDevices: async () => {
    set({ isRefreshingAudio: true });
    try {
      const [devices, vbCableStatus] = await Promise.all([
        listAudioDevices(),
        getVbCableStatus(),
      ]);

      const currentConfig = get().config;
      const patch: Partial<AppConfig> = {};

      const outputIds = new Set(
        devices.filter((d) => d.direction === 'output').map((d) => d.id),
      );
      if (
        vbCableStatus.renderDeviceId &&
        (!currentConfig.virtualOutputDeviceId ||
          !outputIds.has(currentConfig.virtualOutputDeviceId))
      ) {
        patch.virtualOutputDeviceId = vbCableStatus.renderDeviceId;
      }

      const inputDevices = devices.filter((d) => d.direction === 'input');
      const inputIds = new Set(inputDevices.map((d) => d.id));
      if (
        inputDevices.length > 0 &&
        (!currentConfig.inputDeviceId || !inputIds.has(currentConfig.inputDeviceId))
      ) {
        const preferredInput =
          inputDevices.find((d) => d.isDefault && !d.isVbcable) ??
          inputDevices.find((d) => !d.isVbcable) ??
          inputDevices[0];
        if (preferredInput) patch.inputDeviceId = preferredInput.id;
      }

      const outputDevices = devices.filter((d) => d.direction === 'output');
      if (
        outputDevices.length > 0 &&
        (!currentConfig.monitorDeviceId || !outputIds.has(currentConfig.monitorDeviceId))
      ) {
        const preferredMonitor =
          outputDevices.find((d) => d.isDefault && !d.isVbcable) ??
          outputDevices.find((d) => !d.isVbcable) ??
          outputDevices[0];
        if (preferredMonitor) patch.monitorDeviceId = preferredMonitor.id;
      }

      set({ devices, vbCableStatus, isRefreshingAudio: false });
      if (Object.keys(patch).length > 0) {
        await get().updateConfig(patch);
      }
    } catch (err) {
      set({
        isRefreshingAudio: false,
        vbCableNotice: { tone: 'error', message: formatErrorMessage(err) },
      });
    }
  },

  installVbCable: async (method) => {
    set({ isBusyVbCable: true, vbCableNotice: null });
    try {
      const message = await bridgeInstallVbCable(method);
      set({ isBusyVbCable: false, vbCableNotice: { tone: 'info', message } });
    } catch (err) {
      set({
        isBusyVbCable: false,
        vbCableNotice: { tone: 'error', message: formatErrorMessage(err) },
      });
    }
  },

  renameVbCableToVoxlab: async () => {
    set({ isBusyVbCable: true, vbCableNotice: null });
    try {
      const updated = await bridgeRenameVbCable();
      const devices = await listAudioDevices();
      set({
        vbCableStatus: updated,
        devices,
        isBusyVbCable: false,
        vbCableNotice: { tone: 'success', message: i18n.t('settings.vbcable.renameSuccess') },
      });
    } catch (err) {
      const raw = formatErrorMessage(err);
      set({
        isBusyVbCable: false,
        vbCableNotice: {
          tone: 'error',
          message: raw.startsWith('UAC_CANCELLED:')
            ? i18n.t('settings.vbcable.uacCancelled')
            : raw,
        },
      });
    }
  },

  restoreVbCableNames: async () => {
    set({ isBusyVbCable: true, vbCableNotice: null });
    try {
      const updated = await bridgeRestoreVbCable();
      const devices = await listAudioDevices();
      set({
        vbCableStatus: updated,
        devices,
        isBusyVbCable: false,
        vbCableNotice: { tone: 'success', message: i18n.t('settings.vbcable.restoreSuccess') },
      });
    } catch (err) {
      const raw = formatErrorMessage(err);
      set({
        isBusyVbCable: false,
        vbCableNotice: {
          tone: 'error',
          message: raw.startsWith('UAC_CANCELLED:')
            ? i18n.t('settings.vbcable.uacCancelled')
            : raw,
        },
      });
    }
  },

  // --- Engine Controls ---

  toggleEngine: async () => {
    const running = get().engineState?.isRunning ?? false;
    set({ isEngineBusy: true, engineError: null });
    try {
      const snapshot = running ? await bridgeStopEngine() : await bridgeStartEngine();
      set({
        engineState: snapshot,
        engineParams: snapshot.params,
        engineTelemetry: snapshot.telemetry,
        isEngineBusy: false,
        engineError: null,
      });
    } catch (err) {
      set({ isEngineBusy: false, engineError: formatErrorMessage(err) });
    }
  },

  setBypassHrp: async (bypass) => {
    set((state) => ({
      engineState: state.engineState ? { ...state.engineState, bypassHrp: bypass } : null,
      engineTelemetry: { ...state.engineTelemetry, bypassHrp: bypass },
    }));
    try {
      await bridgeSetBypassHrp(bypass);
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
    }
  },

  setMonitorEnabled: async (enabled, volume) => {
    set((state) => ({
      engineState: state.engineState ? { ...state.engineState, monitorEnabled: enabled } : null,
      engineParams:
        typeof volume === 'number'
          ? { ...state.engineParams, monitorVolume: volume }
          : state.engineParams,
    }));
    try {
      await bridgeSetMonitorEnabled(enabled, volume);
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
    }
  },

  setLatencyMode: async (mode) => {
    set((state) => ({
      config: { ...state.config, latencyMode: mode },
      engineState: state.engineState ? { ...state.engineState, latencyMode: mode } : null,
      engineTelemetry: { ...state.engineTelemetry, latencyMode: mode },
    }));
    try {
      const snapshot = await bridgeSetLatencyMode(mode);
      set({
        engineState: snapshot,
        engineTelemetry: snapshot.telemetry,
      });
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
    }
  },

  updateEngineParams: async (patch) => {
    const next: EngineParams = { ...get().engineParams, ...patch };
    set({ engineParams: next, engineError: null });
    try {
      const persisted = await bridgeSetEngineParams(next);
      const snapshot = await getEngineState();
      set({
        engineParams: persisted,
        engineState: snapshot,
      });
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
    }
  },

  updateMicProfile: async (patch) => {
    const current = get().engineParams;
    const nextProfile: MicProfile = {
      inputGainDb: patch.inputGainDb ?? current.inputGainDb,
      hpfEnabled: patch.hpfEnabled ?? current.hpfEnabled,
      rnnoiseEnabled: patch.rnnoiseEnabled ?? current.rnnoiseEnabled,
      gateEnabled: patch.gateEnabled ?? current.gateEnabled,
      gateThresholdDb: patch.gateThresholdDb ?? current.gateThresholdDb,
      limiterEnabled: patch.limiterEnabled ?? current.limiterEnabled,
    };
    const nextParams: EngineParams = { ...current, ...nextProfile };
    const deviceId = get().config.inputDeviceId;
    set({ engineParams: nextParams, engineError: null });
    try {
      const saved = await bridgeSaveMicProfile(deviceId, nextProfile);
      set((state) => ({ engineParams: { ...state.engineParams, ...saved } }));
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
    }
  },

  resetPitchFormants: async () => {
    await get().updateEngineParams({
      pitchSemitones: 0.0,
      formantSemitones: 0.0,
      preserveFormants: true,
    });
  },

  // --- Voice Lab 4s Loop & WAV ---

  startLoopRecord: async () => {
    set({ engineError: null });
    try {
      const snapshot = await bridgeStartLoopRecord();
      set({ engineState: snapshot, engineTelemetry: snapshot.telemetry });
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
    }
  },

  stopLoopRecord: async () => {
    try {
      const snapshot = await bridgeStopLoopRecord();
      set({ engineState: snapshot, engineTelemetry: snapshot.telemetry });
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
    }
  },

  setLoopPlayback: async (playing, muteVirtual) => {
    try {
      const snapshot = await bridgeSetLoopPlayback(playing, muteVirtual);
      set({ engineState: snapshot, engineTelemetry: snapshot.telemetry });
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
    }
  },

  clearLoop: async () => {
    try {
      const snapshot = await bridgeClearLoop();
      set({ engineState: snapshot, engineTelemetry: snapshot.telemetry });
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
    }
  },

  toggleWavRecording: async () => {
    const isRec = get().engineTelemetry.isRecordingWav || get().engineState?.isRecordingWav;
    set({ engineError: null });
    try {
      const status = isRec ? await bridgeStopWavRecording() : await bridgeStartWavRecording();
      set((state) => ({
        engineState: state.engineState
          ? {
              ...state.engineState,
              isRecordingWav: status.isRecording,
              lastWavPath: status.filePath ?? state.engineState.lastWavPath,
            }
          : null,
        engineTelemetry: {
          ...state.engineTelemetry,
          isRecordingWav: status.isRecording,
          wavRecordingSec: status.durationSec,
        },
      }));
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
    }
  },

  // --- Presets, Rack, .voxpack & VoxCode ---

  refreshPresets: async () => {
    try {
      const presets = await bridgeListPresets();
      set({ presets });
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
    }
  },

  activatePreset: async (presetId) => {
    set({ engineError: null });
    try {
      const snapshot = await bridgeActivatePreset(presetId);
      const cfg = await getConfig();
      set({
        config: cfg,
        engineState: snapshot,
        engineParams: snapshot.params,
        engineTelemetry: snapshot.telemetry,
      });
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
    }
  },

  savePreset: async (preset) => {
    try {
      const saved = await bridgeSavePreset(preset);
      const presets = await bridgeListPresets();
      set({
        presets,
        studioNotice: {
          tone: 'success',
          message: i18n.t('studio.presetActions.savedToast', { name: saved.name }),
        },
      });
      return saved;
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
      return null;
    }
  },

  saveActivePreset: async (customName) => {
    const state = get();
    const snap = state.engineState;
    if (!snap) return null;

    const existing = state.presets.find((p) => p.id === snap.activePresetId);
    const isSaveAs = Boolean(customName && customName.trim().length > 0);
    const targetName = isSaveAs
      ? customName!.trim()
      : (existing?.name ?? snap.activePresetId);
    const targetId = isSaveAs
      ? slugifyId(targetName)
      : (existing?.id ?? snap.activePresetId);

    const presetToSave: VoicePreset = {
      id: targetId,
      name: targetName,
      description: existing?.description ?? '',
      author: existing?.author ?? 'User',
      category: existing?.category ?? 'custom',
      tags: existing?.tags ?? ['custom'],
      performanceTier: existing?.performanceTier ?? 'light',
      builtIn: isSaveAs ? false : (existing?.builtIn ?? false),
      transitionMode: snap.transitionMode,
      nodes: snap.dspNodes,
      macros: snap.macros,
    };

    const saved = await get().savePreset(presetToSave);
    if (saved && isSaveAs) {
      await get().activatePreset(saved.id);
    }
    return saved;
  },

  duplicatePreset: async (presetId, newName) => {
    try {
      const copy = await bridgeDuplicatePreset(presetId, newName);
      const presets = await bridgeListPresets();
      set({ presets });
      return copy;
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
      return null;
    }
  },

  deletePreset: async (presetId) => {
    try {
      await bridgeDeletePreset(presetId);
      const [presets, snap, cfg] = await Promise.all([
        bridgeListPresets(),
        getEngineState(),
        getConfig(),
      ]);
      set({
        presets,
        config: cfg,
        engineState: snap,
        engineParams: snap.params,
        engineTelemetry: snap.telemetry,
      });
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
    }
  },

  toggleFavoritePreset: async (presetId) => {
    const favs = get().config.favoritePresetIds;
    const next = favs.includes(presetId)
      ? favs.filter((id) => id !== presetId)
      : [...favs, presetId];
    await get().updateConfig({ favoritePresetIds: next });
  },

  setMacroValue: async (macroId, value) => {
    set((state) => ({
      engineState: state.engineState
        ? {
            ...state.engineState,
            macros: state.engineState.macros.map((m) =>
              m.id === macroId ? { ...m, value } : m,
            ),
          }
        : null,
    }));
    try {
      const snapshot = await bridgeSetMacroValue(macroId, value);
      set({ engineState: snapshot, engineParams: snapshot.params });
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
    }
  },

  setDspChain: async (nodes, transitionMode) => {
    set((state) => ({
      engineState: state.engineState
        ? {
            ...state.engineState,
            dspNodes: nodes,
            transitionMode: transitionMode ?? state.engineState.transitionMode,
          }
        : null,
    }));
    try {
      const snapshot = await bridgeSetDspChain(nodes, transitionMode);
      set({ engineState: snapshot, engineParams: snapshot.params });
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
    }
  },

  exportVoxpack: async (presetId) => {
    try {
      const result = await bridgeExportVoxpack(presetId);
      set({
        studioNotice: {
          tone: 'success',
          message: i18n.t('voices.exportedToast', { path: result.filePath }),
        },
      });
      return result;
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
      return null;
    }
  },

  importVoxpackBytes: async (bytes) => {
    try {
      const preset = await bridgeImportVoxpack({ bytes });
      const presets = await bridgeListPresets();
      set({
        presets,
        studioNotice: {
          tone: 'success',
          message: i18n.t('voices.importedToast', { name: preset.name }),
        },
      });
      return preset;
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
      return null;
    }
  },

  encodeVoxcode: async (presetId) => {
    try {
      return await bridgeEncodeVoxcode(presetId);
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
      return null;
    }
  },

  decodeVoxcode: async (code) => {
    return bridgeDecodeVoxcode(code);
  },

  createNewVoice: async () => {
    const id = `custom-${Date.now().toString(36)}`;
    const newPreset: VoicePreset = {
      id,
      name: i18n.language === 'en' ? 'New Voice' : 'Nouvelle Voix',
      description: '',
      author: 'User',
      category: 'custom',
      tags: ['custom'],
      performanceTier: 'light',
      builtIn: false,
      transitionMode: 'crossfade',
      nodes: [
        {
          id: 'pf_1',
          enabled: true,
          type: 'pitch_formant',
          pitchSemitones: 0,
          formantSemitones: 0,
          preserveFormants: true,
          mix: 1.0,
        },
      ],
      macros: [],
    };
    const saved = await get().savePreset(newPreset);
    if (saved) {
      await get().activatePreset(saved.id);
      set({ activePage: 'studio' });
    }
  },
}));
