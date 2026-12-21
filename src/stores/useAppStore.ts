import { create } from 'zustand';
import i18n from '../i18n';
import { isValidTheme } from '../themes/themes';
import {
  DEFAULT_CONFIG,
  getAppInfo,
  getConfig,
  getVbCableStatus,
  installVbCable as bridgeInstallVbCable,
  isTauriRuntime,
  listAudioDevices,
  renameVbCableToVoxlab as bridgeRenameVbCable,
  restoreVbCableNames as bridgeRestoreVbCable,
  saveConfig,
  type AppConfig,
  type AppInfo,
  type AudioDeviceInfo,
  type VbCableStatus,
} from '../lib/tauriBridge';

export type NavPage = 'voices' | 'studio' | 'catalog' | 'settings' | 'feedback';

export interface FeedbackNotice {
  tone: 'success' | 'error' | 'info';
  message: string;
}

interface AppStoreState {
  initialized: boolean;
  isTauri: boolean;
  activePage: NavPage;
  isWindowActive: boolean;

  config: AppConfig;
  appInfo: AppInfo | null;
  devices: AudioDeviceInfo[];
  vbCableStatus: VbCableStatus | null;

  isRefreshingAudio: boolean;
  isBusyVbCable: boolean;
  vbCableNotice: FeedbackNotice | null;
  configError: string | null;

  setActivePage: (page: NavPage) => void;
  setWindowActive: (active: boolean) => void;
  clearVbCableNotice: () => void;

  initialize: () => Promise<void>;
  updateConfig: (patch: Partial<AppConfig>) => Promise<void>;
  refreshAudioDevices: () => Promise<void>;
  installVbCable: (method: 'winget' | 'website') => Promise<void>;
  renameVbCableToVoxlab: () => Promise<void>;
  restoreVbCableNames: () => Promise<void>;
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
  activePage: 'settings',
  isWindowActive:
    typeof document !== 'undefined' ? !document.hidden && document.hasFocus() : true,

  config: { ...DEFAULT_CONFIG },
  appInfo: null,
  devices: [],
  vbCableStatus: null,

  isRefreshingAudio: false,
  isBusyVbCable: false,
  vbCableNotice: null,
  configError: null,

  setActivePage: (page) => set({ activePage: page }),
  setWindowActive: (active) => set({ isWindowActive: active }),
  clearVbCableNotice: () => set({ vbCableNotice: null }),

  initialize: async () => {
    if (get().initialized) return;

    try {
      const [loadedConfig, appInfo] = await Promise.all([getConfig(), getAppInfo()]);
      applyThemeAndPerformanceToDom(loadedConfig);
      await i18n.changeLanguage(loadedConfig.language);

      set({
        config: loadedConfig,
        appInfo,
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

    // Potato Mode immediately forces animations off.
    if (patch.potatoMode === true) {
      next.animatedTheme = false;
    }

    // Apply immediately for zero-latency theme/language/perf feedback.
    applyThemeAndPerformanceToDom(next);
    if (patch.language && patch.language !== previous.language) {
      await i18n.changeLanguage(patch.language);
    }
    set({ config: next, configError: null });

    try {
      const persisted = await saveConfig(next);
      applyThemeAndPerformanceToDom(persisted);
      set({ config: persisted, configError: null });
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

      // Auto-select VB-CABLE render endpoint if detected and virtual output is unset or stale.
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

      // Auto-select default physical microphone if input is unset and devices exist.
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

      // Auto-select default non-VB-CABLE output for headphone monitoring if unset.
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
}));
