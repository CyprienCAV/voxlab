import { create } from 'zustand';
import i18n from '../i18n';
import { isValidTheme } from '../themes/themes';
import {
  DEFAULT_CONFIG,
  DEFAULT_ENGINE_PARAMS,
  IDLE_ENGINE_TELEMETRY,
  getAppInfo,
  getConfig,
  getEngineState,
  getMicProfile,
  getVbCableStatus,
  installVbCable as bridgeInstallVbCable,
  isTauriRuntime,
  listAudioDevices,
  renameVbCableToVoxlab as bridgeRenameVbCable,
  restoreVbCableNames as bridgeRestoreVbCable,
  saveConfig,
  saveMicProfile as bridgeSaveMicProfile,
  setBypassHrp as bridgeSetBypassHrp,
  setEngineParams as bridgeSetEngineParams,
  setMonitorEnabled as bridgeSetMonitorEnabled,
  startEngine as bridgeStartEngine,
  stopEngine as bridgeStopEngine,
  subscribeEngineTelemetry,
  type AppConfig,
  type AppInfo,
  type AudioDeviceInfo,
  type EngineParams,
  type EngineStateSnapshot,
  type EngineTelemetry,
  type MicProfile,
  type VbCableStatus,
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
  isWindowActive: boolean;

  config: AppConfig;
  appInfo: AppInfo | null;
  devices: AudioDeviceInfo[];
  vbCableStatus: VbCableStatus | null;

  // Milestone 2 Real-Time Audio Engine state
  engineState: EngineStateSnapshot | null;
  engineParams: EngineParams;
  engineTelemetry: EngineTelemetry;
  isEngineBusy: boolean;
  engineError: string | null;

  isRefreshingAudio: boolean;
  isBusyVbCable: boolean;
  vbCableNotice: FeedbackNotice | null;
  configError: string | null;

  setActivePage: (page: NavPage) => void;
  setWindowActive: (active: boolean) => void;
  clearVbCableNotice: () => void;
  clearEngineError: () => void;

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
  updateEngineParams: (patch: Partial<EngineParams>) => Promise<void>;
  updateMicProfile: (patch: Partial<MicProfile>) => Promise<void>;
  resetPitchFormants: () => Promise<void>;
}

function applyThemeAndPerformanceToDom(config: AppConfig): void {
  const theme = isValidTheme(config.theme) ? config.theme : 'voxlab-cyber';
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.potato = config.potatoMode ? 'true' : 'false';
  document.documentElement.lang = config.language;
}

function formatErrorMessage(err: unknown): string {
  if (typeof err === 'string') return err;
  if (err instanceof Error) return err.message;
  return String(err);
}

export const useAppStore = create<AppStoreState>((set, get) => ({
  initialized: false,
  isTauri: isTauriRuntime(),
  activePage: 'studio',
  isWindowActive:
    typeof document !== 'undefined' ? !document.hidden && document.hasFocus() : true,

  config: { ...DEFAULT_CONFIG },
  appInfo: null,
  devices: [],
  vbCableStatus: null,

  engineState: null,
  engineParams: { ...DEFAULT_ENGINE_PARAMS },
  engineTelemetry: { ...IDLE_ENGINE_TELEMETRY },
  isEngineBusy: false,
  engineError: null,

  isRefreshingAudio: false,
  isBusyVbCable: false,
  vbCableNotice: null,
  configError: null,

  setActivePage: (page) => set({ activePage: page }),
  setWindowActive: (active) => set({ isWindowActive: active }),
  clearVbCableNotice: () => set({ vbCableNotice: null }),
  clearEngineError: () => set({ engineError: null }),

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
                telemetry,
              }
            : null,
        }));
      });
    }

    try {
      const [loadedConfig, appInfo, engineSnapshot] = await Promise.all([
        getConfig(),
        getAppInfo(),
        getEngineState(),
      ]);
      applyThemeAndPerformanceToDom(loadedConfig);
      await i18n.changeLanguage(loadedConfig.language);

      set({
        config: loadedConfig,
        appInfo,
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
    const next: AppConfig = {
      ...previous,
      ...patch,
    };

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

      // When user switches physical microphone, load its dedicated saved Clean Mic profile!
      if (
        patch.inputDeviceId !== undefined &&
        patch.inputDeviceId !== previous.inputDeviceId
      ) {
        const micProfile = await getMicProfile(persisted.inputDeviceId);
        const merged: EngineParams = {
          ...get().engineParams,
          ...micProfile,
        };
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
        if (preferredInput) {
          patch.inputDeviceId = preferredInput.id;
        }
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
        if (preferredMonitor) {
          patch.monitorDeviceId = preferredMonitor.id;
        }
      }

      set({
        devices,
        vbCableStatus,
        isRefreshingAudio: false,
      });

      if (Object.keys(patch).length > 0) {
        await get().updateConfig(patch);
      }
    } catch (err) {
      set({
        isRefreshingAudio: false,
        vbCableNotice: {
          tone: 'error',
          message: formatErrorMessage(err),
        },
      });
    }
  },

  installVbCable: async (method) => {
    set({ isBusyVbCable: true, vbCableNotice: null });
    try {
      const message = await bridgeInstallVbCable(method);
      set({
        isBusyVbCable: false,
        vbCableNotice: {
          tone: 'info',
          message,
        },
      });
    } catch (err) {
      set({
        isBusyVbCable: false,
        vbCableNotice: {
          tone: 'error',
          message: formatErrorMessage(err),
        },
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
        vbCableNotice: {
          tone: 'success',
          message: i18n.t('settings.vbcable.renameSuccess'),
        },
      });
    } catch (err) {
      const raw = formatErrorMessage(err);
      const friendly = raw.startsWith('UAC_CANCELLED:')
        ? i18n.t('settings.vbcable.uacCancelled')
        : raw;
      set({
        isBusyVbCable: false,
        vbCableNotice: {
          tone: 'error',
          message: friendly,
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
        vbCableNotice: {
          tone: 'success',
          message: i18n.t('settings.vbcable.restoreSuccess'),
        },
      });
    } catch (err) {
      const raw = formatErrorMessage(err);
      const friendly = raw.startsWith('UAC_CANCELLED:')
        ? i18n.t('settings.vbcable.uacCancelled')
        : raw;
      set({
        isBusyVbCable: false,
        vbCableNotice: {
          tone: 'error',
          message: friendly,
        },
      });
    }
  },

  // --- Milestone 2 Engine Actions ---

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
      set({
        isEngineBusy: false,
        engineError: formatErrorMessage(err),
      });
    }
  },

  setBypassHrp: async (bypass) => {
    set((state) => ({
      engineState: state.engineState
        ? { ...state.engineState, bypassHrp: bypass }
        : null,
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
      engineState: state.engineState
        ? { ...state.engineState, monitorEnabled: enabled }
        : null,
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

  updateEngineParams: async (patch) => {
    const next: EngineParams = {
      ...get().engineParams,
      ...patch,
    };
    set({ engineParams: next, engineError: null });
    try {
      const persisted = await bridgeSetEngineParams(next);
      set({ engineParams: persisted });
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
    const nextParams: EngineParams = {
      ...current,
      ...nextProfile,
    };
    const deviceId = get().config.inputDeviceId;

    set({ engineParams: nextParams, engineError: null });
    try {
      const saved = await bridgeSaveMicProfile(deviceId, nextProfile);
      set((state) => ({
        engineParams: { ...state.engineParams, ...saved },
      }));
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
}));
