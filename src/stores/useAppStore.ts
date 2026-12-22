import { create } from 'zustand';
import { buildVoxLabFaviconDataUri } from '../components/brand/voxlabGeometry';
import i18n from '../i18n';
import { DEFAULT_THEME_ID, THEMES, isValidTheme } from '../themes/themes';
import {
  DEFAULT_CONFIG,
  DEFAULT_ENGINE_PARAMS,
  IDLE_ENGINE_TELEMETRY,
  activatePreset as bridgeActivatePreset,
  activateScene as bridgeActivateScene,
  addSoundboardPage as bridgeAddSoundboardPage,
  checkForUpdates as bridgeCheckForUpdates,
  checkLoopbackGuard as bridgeCheckLoopbackGuard,
  clearCache as bridgeClearCache,
  clearLoop as bridgeClearLoop,
  decodeVoxcode as bridgeDecodeVoxcode,
  deletePreset as bridgeDeletePreset,
  deleteScene as bridgeDeleteScene,
  deleteSoundboardPad as bridgeDeleteSoundboardPad,
  deleteSoundboardPage as bridgeDeleteSoundboardPage,
  duplicatePreset as bridgeDuplicatePreset,
  encodeVoxcode as bridgeEncodeVoxcode,
  exportFullBackup as bridgeExportFullBackup,
  exportVoxpack as bridgeExportVoxpack,
  fetchCatalog as bridgeFetchCatalog,
  getAppInfo,
  getConfig,
  getEngineState,
  getHotkeysStatus as bridgeGetHotkeysStatus,
  getMicProfile,
  getSoundboardState as bridgeGetSoundboardState,
  getStorageStats as bridgeGetStorageStats,
  getVbCableStatus,
  importFullBackup as bridgeImportFullBackup,
  importSoundboardAudio as bridgeImportSoundboardAudio,
  importVoxpack as bridgeImportVoxpack,
  installCatalogPack as bridgeInstallCatalogPack,
  installUpdate as bridgeInstallUpdate,
  installVbCable as bridgeInstallVbCable,
  isTauriRuntime,
  listAudioDevices,
  listPresets as bridgeListPresets,
  playSoundboardPad as bridgePlaySoundboardPad,
  removeCatalogPack as bridgeRemoveCatalogPack,
  renameVbCableToVoxlab as bridgeRenameVbCable,
  restoreVbCableNames as bridgeRestoreVbCable,
  saveConfig,
  saveHotkeysConfig as bridgeSaveHotkeysConfig,
  saveMicProfile as bridgeSaveMicProfile,
  savePreset as bridgeSavePreset,
  saveScene as bridgeSaveScene,
  setBypassHrp as bridgeSetBypassHrp,
  setDspChain as bridgeSetDspChain,
  setEngineParams as bridgeSetEngineParams,
  setHoldVoiceActive as bridgeSetHoldVoiceActive,
  setLatencyMode as bridgeSetLatencyMode,
  setLoopPlayback as bridgeSetLoopPlayback,
  setMacroValue as bridgeSetMacroValue,
  setMicMuted as bridgeSetMicMuted,
  setMonitorEnabled as bridgeSetMonitorEnabled,
  setVoiceMode as bridgeSetVoiceMode,
  showMainStudioWindow as bridgeShowMainStudioWindow,
  startEngine as bridgeStartEngine,
  startLoopRecord as bridgeStartLoopRecord,
  startWavRecording as bridgeStartWavRecording,
  stopAllSoundboard as bridgeStopAllSoundboard,
  stopEngine as bridgeStopEngine,
  stopLoopRecord as bridgeStopLoopRecord,
  stopSoundboardPad as bridgeStopSoundboardPad,
  stopWavRecording as bridgeStopWavRecording,
  subscribeCatalogProgress,
  subscribeEngineTelemetry,
  subscribeStateSync,
  subscribeTrayMode,
  toggleCompactWindow as bridgeToggleCompactWindow,
  triggerPanicHrp as bridgeTriggerPanicHrp,
  updateSoundboardPad as bridgeUpdateSoundboardPad,
  updateSoundboardSettings as bridgeUpdateSoundboardSettings,
  type AppConfig,
  type AppInfo,
  type AudioDeviceInfo,
  type CatalogDownloadProgress,
  type CatalogFetchResult,
  type DspNode,
  type EngineParams,
  type EngineStateSnapshot,
  type EngineTelemetry,
  type ExportVoxpackResult,
  type HotkeyConfig,
  type HotkeySyncStatus,
  type LatencyMode,
  type LoopbackCheckResult,
  type MicProfile,
  type SceneDefinition,
  type SoundboardPad,
  type SoundboardSettings,
  type SoundboardSnapshot,
  type StorageStats,
  type TransitionMode,
  type UpdateCheckResult,
  type VbCableStatus,
  type VoiceActivationMode,
  type VoicePreset,
} from '../lib/tauriBridge';

export type NavPage = 'voices' | 'studio' | 'soundboard' | 'catalog' | 'settings' | 'feedback';

export interface FeedbackNotice {
  tone: 'success' | 'error' | 'info';
  message: string;
}

let telemetrySubscribed = false;
let catalogProgressSubscribed = false;
let stateSyncSubscribed = false;
let trayModeSubscribed = false;

interface AppStoreState {
  initialized: boolean;
  isTauri: boolean;
  activePage: NavPage;
  sidebarCollapsed: boolean;
  isWindowActive: boolean;
  traySleeping: boolean;

  config: AppConfig;
  appInfo: AppInfo | null;
  devices: AudioDeviceInfo[];
  vbCableStatus: VbCableStatus | null;
  loopbackCheck: LoopbackCheckResult | null;

  // Milestone 2 & 3 Audio Engine + Voice Lab + Presets
  presets: VoicePreset[];
  engineState: EngineStateSnapshot | null;
  engineParams: EngineParams;
  engineTelemetry: EngineTelemetry;
  isEngineBusy: boolean;
  engineError: string | null;
  studioNotice: FeedbackNotice | null;

  // Milestone 4 On-Demand Catalog & Storage Manager
  catalogResult: CatalogFetchResult | null;
  isFetchingCatalog: boolean;
  catalogProgress: Record<string, CatalogDownloadProgress>;
  catalogNotice: FeedbackNotice | null;
  storageStats: StorageStats | null;
  isLoadingStorage: boolean;
  isClearingCache: boolean;
  removingPackId: string | null;
  storageNotice: FeedbackNotice | null;

  // Milestone 5 Soundboard, Hotkeys, Backup & Updater
  soundboard: SoundboardSnapshot | null;
  soundboardNotice: FeedbackNotice | null;
  isImportingSound: boolean;
  hotkeysStatus: HotkeySyncStatus | null;
  isSavingHotkeys: boolean;
  isBackupBusy: boolean;
  backupNotice: FeedbackNotice | null;
  updateResult: UpdateCheckResult | null;
  isCheckingUpdates: boolean;
  isInstallingUpdate: boolean;

  isRefreshingAudio: boolean;
  isBusyVbCable: boolean;
  vbCableNotice: FeedbackNotice | null;
  vbCableModalOpen: boolean;
  vbCableModalSkipped: boolean;
  configError: string | null;

  // Local UI preferences (Simple mode default, dismissible 3-step quick-start card)
  editorMode: 'simple' | 'expert';
  quickStartDismissed: boolean;
  quickStartSteamDone: boolean;

  setActivePage: (page: NavPage) => void;
  toggleSidebar: () => void;
  setEditorMode: (mode: 'simple' | 'expert') => void;
  setQuickStartDismissed: (dismissed: boolean) => void;
  setQuickStartSteamDone: (done: boolean) => void;
  openVbCableModal: () => void;
  dismissVbCableModal: () => void;
  setWindowActive: (active: boolean) => void;
  clearVbCableNotice: () => void;
  clearEngineError: () => void;
  clearStudioNotice: () => void;
  setStudioNotice: (notice: FeedbackNotice | null) => void;
  clearCatalogNotice: () => void;
  clearStorageNotice: () => void;
  clearSoundboardNotice: () => void;
  clearBackupNotice: () => void;

  initialize: () => Promise<void>;
  updateConfig: (patch: Partial<AppConfig>) => Promise<void>;
  refreshAudioDevices: () => Promise<void>;
  refreshLoopbackCheck: () => Promise<void>;
  installVbCable: () => Promise<void>;
  renameVbCableToVoxlab: () => Promise<void>;
  restoreVbCableNames: () => Promise<void>;

  // Engine actions
  toggleEngine: () => Promise<void>;
  setBypassHrp: (bypass: boolean) => Promise<void>;
  setMonitorEnabled: (enabled: boolean, volume?: number) => Promise<void>;
  setLatencyMode: (mode: LatencyMode) => Promise<void>;
  setVoiceMode: (mode: VoiceActivationMode, holdClickSfx?: boolean) => Promise<void>;
  setHoldVoiceActive: (active: boolean) => Promise<void>;
  setMicMuted: (muted: boolean) => Promise<void>;
  triggerPanicHrp: () => Promise<void>;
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

  // Milestone 4 Catalog & Storage actions
  fetchCatalog: (forceRefresh?: boolean) => Promise<void>;
  installCatalogPack: (voiceId: string) => Promise<VoicePreset | null>;
  removeCatalogPack: (voiceId: string, displayName?: string) => Promise<void>;
  refreshStorageStats: () => Promise<void>;
  clearCache: () => Promise<void>;

  // Milestone 5 Soundboard, Scenes, Hotkeys, Backup, Updater & Compact Window
  refreshSoundboard: () => Promise<void>;
  updateSoundboardSettings: (patch: Partial<SoundboardSettings>) => Promise<void>;
  playSoundboardPad: (padId: string, previewOnly?: boolean) => Promise<void>;
  stopSoundboardPad: (padId: string) => Promise<void>;
  stopAllSoundboard: () => Promise<void>;
  importSoundboardAudio: (fileName: string, bytes: number[], page?: string) => Promise<void>;
  updateSoundboardPad: (pad: SoundboardPad) => Promise<void>;
  deleteSoundboardPad: (padId: string) => Promise<void>;
  addSoundboardPage: (name: string) => Promise<void>;
  deleteSoundboardPage: (name: string) => Promise<void>;
  saveScene: (scene: SceneDefinition) => Promise<void>;
  deleteScene: (sceneId: string) => Promise<void>;
  activateScene: (sceneId: string) => Promise<void>;
  refreshHotkeysStatus: () => Promise<void>;
  saveHotkeysConfig: (hotkeys: HotkeyConfig) => Promise<void>;
  exportFullBackup: () => Promise<void>;
  importFullBackup: (bytes: number[]) => Promise<void>;
  checkForUpdates: () => Promise<void>;
  installUpdate: () => Promise<void>;
  toggleCompactWindow: () => Promise<void>;
  showMainStudioWindow: () => Promise<void>;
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
  traySleeping: false,

  config: { ...DEFAULT_CONFIG },
  appInfo: null,
  devices: [],
  vbCableStatus: null,
  loopbackCheck: null,

  presets: [],
  engineState: null,
  engineParams: { ...DEFAULT_ENGINE_PARAMS },
  engineTelemetry: { ...IDLE_ENGINE_TELEMETRY },
  isEngineBusy: false,
  engineError: null,
  studioNotice: null,

  catalogResult: null,
  isFetchingCatalog: false,
  catalogProgress: {},
  catalogNotice: null,
  storageStats: null,
  isLoadingStorage: false,
  isClearingCache: false,
  removingPackId: null,
  storageNotice: null,

  soundboard: null,
  soundboardNotice: null,
  isImportingSound: false,
  hotkeysStatus: null,
  isSavingHotkeys: false,
  isBackupBusy: false,
  backupNotice: null,
  updateResult: null,
  isCheckingUpdates: false,
  isInstallingUpdate: false,

  isRefreshingAudio: false,
  isBusyVbCable: false,
  vbCableNotice: null,
  vbCableModalOpen: false,
  vbCableModalSkipped: false,
  configError: null,

  editorMode: (() => {
    try {
      const saved = typeof window !== 'undefined' ? window.localStorage.getItem('voxlab_editor_mode') : null;
      return saved === 'expert' ? 'expert' : 'simple';
    } catch {
      return 'simple';
    }
  })(),
  quickStartDismissed: (() => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem('voxlab_quickstart_dismissed') === '1';
    } catch {
      return false;
    }
  })(),
  quickStartSteamDone: (() => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem('voxlab_quickstart_steam_done') === '1';
    } catch {
      return false;
    }
  })(),

  setActivePage: (page) => set({ activePage: page }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setEditorMode: (mode) => {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('voxlab_editor_mode', mode);
      }
    } catch {
      // Ignore storage errors
    }
    set({ editorMode: mode });
  },
  setQuickStartDismissed: (dismissed) => {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('voxlab_quickstart_dismissed', dismissed ? '1' : '0');
      }
    } catch {
      // Ignore storage errors
    }
    set({ quickStartDismissed: dismissed });
  },
  setQuickStartSteamDone: (done) => {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('voxlab_quickstart_steam_done', done ? '1' : '0');
      }
    } catch {
      // Ignore storage errors
    }
    set({ quickStartSteamDone: done });
  },
  openVbCableModal: () => set({ vbCableModalOpen: true }),
  dismissVbCableModal: () => {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem('voxlab_vbcable_awaiting_restart');
      }
    } catch {
      // Ignore storage errors
    }
    set({ vbCableModalOpen: false, vbCableModalSkipped: true });
  },
  setWindowActive: (active) => set({ isWindowActive: active }),
  clearVbCableNotice: () => set({ vbCableNotice: null }),
  clearEngineError: () => set({ engineError: null }),
  clearStudioNotice: () => set({ studioNotice: null }),
  setStudioNotice: (notice) => set({ studioNotice: notice }),
  clearCatalogNotice: () => set({ catalogNotice: null }),
  clearStorageNotice: () => set({ storageNotice: null }),
  clearSoundboardNotice: () => set({ soundboardNotice: null }),
  clearBackupNotice: () => set({ backupNotice: null }),

  initialize: async () => {
    if (get().initialized) return;

    if (!telemetrySubscribed) {
      telemetrySubscribed = true;
      void subscribeEngineTelemetry((telemetry) => {
        set((state) => ({
          engineTelemetry: telemetry,
          traySleeping: telemetry.traySleeping,
          engineState: state.engineState
            ? {
                ...state.engineState,
                isRunning: telemetry.isRunning,
                bypassHrp: telemetry.bypassHrp,
                latencyMode: telemetry.latencyMode,
                voiceMode: telemetry.voiceMode,
                holdVoiceActive: telemetry.holdVoiceActive,
                micMuted: telemetry.micMuted,
                activeSoundboardSlots: telemetry.activeSoundboardSlots,
                traySleeping: telemetry.traySleeping,
                isRecordingWav: telemetry.isRecordingWav,
                telemetry,
              }
            : null,
        }));
      });
    }

    if (!catalogProgressSubscribed) {
      catalogProgressSubscribed = true;
      void subscribeCatalogProgress((progress) => {
        set((state) => {
          const next = { ...state.catalogProgress };
          if (progress.stage === 'done' || progress.stage === 'error') {
            delete next[progress.voiceId];
          } else {
            next[progress.voiceId] = progress;
          }
          return { catalogProgress: next };
        });
      });
    }

    if (!trayModeSubscribed) {
      trayModeSubscribed = true;
      void subscribeTrayMode((sleeping) => {
        set({ traySleeping: sleeping });
      });
    }

    if (!stateSyncSubscribed) {
      stateSyncSubscribed = true;
      void subscribeStateSync(() => {
        void (async () => {
          try {
            const [cfg, snap, presets, soundboard, hk] = await Promise.all([
              getConfig(),
              getEngineState(),
              bridgeListPresets(),
              bridgeGetSoundboardState(),
              bridgeGetHotkeysStatus(),
            ]);
            applyThemeAndPerformanceToDom(cfg);
            if (cfg.language !== i18n.language) {
              await i18n.changeLanguage(cfg.language);
            }
            set({
              config: cfg,
              engineState: snap,
              engineParams: snap.params,
              engineTelemetry: snap.telemetry,
              presets,
              soundboard,
              hotkeysStatus: hk,
            });
          } catch {
            // Ignore transient sync error
          }
        })();
      });
    }

    try {
      const [loadedConfig, appInfo, engineSnapshot, presets, soundboard, hotkeysStatus] =
        await Promise.all([
          getConfig(),
          getAppInfo(),
          getEngineState(),
          bridgeListPresets(),
          bridgeGetSoundboardState(),
          bridgeGetHotkeysStatus(),
        ]);
      applyThemeAndPerformanceToDom(loadedConfig);
      await i18n.changeLanguage(loadedConfig.language);

      set({
        config: loadedConfig,
        appInfo,
        presets,
        soundboard,
        hotkeysStatus,
        engineState: engineSnapshot,
        engineParams: engineSnapshot.params,
        engineTelemetry: engineSnapshot.telemetry,
        initialized: true,
        configError: null,
      });

      await get().refreshAudioDevices();

      // Guided VB-CABLE first-launch check:
      // - Auto-opens in native Windows desktop app when VB-CABLE is missing
      //   (or right after restart when installed and awaiting 1-click rename).
      // - Never auto-blocks Web Preview unless explicitly requested via `?vbcable_setup=1`.
      const vb = get().vbCableStatus;
      const forcePreviewModal =
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('vbcable_setup') === '1';

      if (forcePreviewModal) {
        set({ vbCableModalOpen: true });
      } else if (isTauriRuntime() && vb && vb.platformSupported && !get().vbCableModalSkipped) {
        let awaitingRestart = false;
        try {
          awaitingRestart =
            typeof window !== 'undefined' &&
            window.localStorage.getItem('voxlab_vbcable_awaiting_restart') === '1';
        } catch {
          awaitingRestart = false;
        }

        if (!vb.installed) {
          set({ vbCableModalOpen: true });
        } else if (!vb.isRenamedToVoxlab && awaitingRestart) {
          set({ vbCableModalOpen: true });
        } else if (vb.isRenamedToVoxlab && awaitingRestart) {
          try {
            window.localStorage.removeItem('voxlab_vbcable_awaiting_restart');
          } catch {
            // Ignore
          }
        }
      }

      if (loadedConfig.autoCheckUpdates) {
        void get().checkForUpdates();
      }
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

      if (
        patch.inputDeviceId !== undefined ||
        patch.virtualOutputDeviceId !== undefined ||
        patch.monitorDeviceId !== undefined
      ) {
        await get().refreshLoopbackCheck();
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
      } else {
        await get().refreshLoopbackCheck();
      }
    } catch (err) {
      set({
        isRefreshingAudio: false,
        vbCableNotice: { tone: 'error', message: formatErrorMessage(err) },
      });
    }
  },

  refreshLoopbackCheck: async () => {
    try {
      const result = await bridgeCheckLoopbackGuard();
      set({ loopbackCheck: result });
    } catch {
      // Non-fatal
    }
  },

  installVbCable: async () => {
    set({ isBusyVbCable: true, vbCableNotice: null });
    try {
      try {
        if (typeof window !== 'undefined') {
          window.localStorage.setItem('voxlab_vbcable_awaiting_restart', '1');
        }
      } catch {
        // Ignore storage errors
      }
      const message = await bridgeInstallVbCable();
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
      try {
        if (typeof window !== 'undefined') {
          window.localStorage.removeItem('voxlab_vbcable_awaiting_restart');
        }
      } catch {
        // Ignore storage errors
      }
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
      if (get().catalogResult) {
        void get().fetchCatalog(false);
      }
      if (get().storageStats) {
        void get().refreshStorageStats();
      }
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
      source: 'local',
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

  // --- Milestone 4: Remote GitHub Catalog & Storage Manager ---

  fetchCatalog: async (forceRefresh = false) => {
    set({ isFetchingCatalog: true });
    try {
      const result = await bridgeFetchCatalog(forceRefresh);
      set({ catalogResult: result, isFetchingCatalog: false });
    } catch (err) {
      set({
        isFetchingCatalog: false,
        catalogNotice: { tone: 'error', message: formatErrorMessage(err) },
      });
    }
  },

  installCatalogPack: async (voiceId) => {
    set((state) => ({
      catalogNotice: null,
      catalogProgress: {
        ...state.catalogProgress,
        [voiceId]: {
          voiceId,
          stage: 'downloading',
          downloadedBytes: 0,
          totalBytes: 0,
          percent: 5,
        },
      },
    }));

    try {
      const installed = await bridgeInstallCatalogPack(voiceId);
      const [presets, catalogResult, storageStats] = await Promise.all([
        bridgeListPresets(),
        bridgeFetchCatalog(false),
        bridgeGetStorageStats(),
      ]);
      set((state) => {
        const nextProgress = { ...state.catalogProgress };
        delete nextProgress[voiceId];
        return {
          presets,
          catalogResult,
          storageStats,
          catalogProgress: nextProgress,
          catalogNotice: {
            tone: 'success',
            message: i18n.t('catalog.notices.installed', { name: installed.name }),
          },
        };
      });
      return installed;
    } catch (err) {
      set((state) => {
        const nextProgress = { ...state.catalogProgress };
        delete nextProgress[voiceId];
        return {
          catalogProgress: nextProgress,
          catalogNotice: { tone: 'error', message: formatErrorMessage(err) },
        };
      });
      return null;
    }
  },

  removeCatalogPack: async (voiceId, displayName) => {
    set({ removingPackId: voiceId, catalogNotice: null, storageNotice: null });
    try {
      await bridgeRemoveCatalogPack(voiceId);
      const [presets, snap, cfg, storageStats] = await Promise.all([
        bridgeListPresets(),
        getEngineState(),
        getConfig(),
        bridgeGetStorageStats(),
      ]);
      const refreshedCatalog = get().catalogResult
        ? await bridgeFetchCatalog(false)
        : null;
      const label = displayName || voiceId;
      set({
        presets,
        config: cfg,
        engineState: snap,
        engineParams: snap.params,
        engineTelemetry: snap.telemetry,
        storageStats,
        ...(refreshedCatalog ? { catalogResult: refreshedCatalog } : {}),
        removingPackId: null,
        catalogNotice: {
          tone: 'info',
          message: i18n.t('catalog.notices.removed', { id: label }),
        },
        storageNotice: {
          tone: 'success',
          message: i18n.t('settings.storage.packRemoved', { name: label }),
        },
      });
    } catch (err) {
      const msg = formatErrorMessage(err);
      set({
        removingPackId: null,
        catalogNotice: { tone: 'error', message: msg },
        storageNotice: { tone: 'error', message: msg },
      });
    }
  },

  refreshStorageStats: async () => {
    set({ isLoadingStorage: true });
    try {
      const stats = await bridgeGetStorageStats();
      set({ storageStats: stats, isLoadingStorage: false });
    } catch (err) {
      set({
        isLoadingStorage: false,
        storageNotice: { tone: 'error', message: formatErrorMessage(err) },
      });
    }
  },

  clearCache: async () => {
    set({ isClearingCache: true, storageNotice: null });
    try {
      const res = await bridgeClearCache();
      const lang = get().config.language;
      const formatted =
        res.freedBytes < 1024
          ? `${res.freedBytes} ${lang === 'en' ? 'B' : 'o'}`
          : res.freedBytes < 1024 * 1024
            ? `${(res.freedBytes / 1024).toFixed(1)} ${lang === 'en' ? 'KB' : 'Ko'}`
            : `${(res.freedBytes / (1024 * 1024)).toFixed(2)} ${lang === 'en' ? 'MB' : 'Mo'}`;
      set({
        storageStats: res.stats,
        isClearingCache: false,
        storageNotice: {
          tone: 'success',
          message: i18n.t('settings.storage.cacheCleared', { size: formatted }),
        },
      });
    } catch (err) {
      set({
        isClearingCache: false,
        storageNotice: { tone: 'error', message: formatErrorMessage(err) },
      });
    }
  },

  // --- Milestone 5: RP Controls (Hold-to-Voice, Mic Mute, Panic/HRP) ---

  setVoiceMode: async (mode, holdClickSfx) => {
    try {
      const snapshot = await bridgeSetVoiceMode(mode, holdClickSfx);
      const cfg = await getConfig();
      set({
        config: cfg,
        engineState: snapshot,
        engineTelemetry: snapshot.telemetry,
      });
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
    }
  },

  setHoldVoiceActive: async (active) => {
    set((state) => ({
      engineState: state.engineState ? { ...state.engineState, holdVoiceActive: active } : null,
      engineTelemetry: { ...state.engineTelemetry, holdVoiceActive: active },
    }));
    try {
      await bridgeSetHoldVoiceActive(active);
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
    }
  },

  setMicMuted: async (muted) => {
    set((state) => ({
      engineState: state.engineState ? { ...state.engineState, micMuted: muted } : null,
      engineTelemetry: { ...state.engineTelemetry, micMuted: muted },
    }));
    try {
      await bridgeSetMicMuted(muted);
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
    }
  },

  triggerPanicHrp: async () => {
    try {
      const snapshot = await bridgeTriggerPanicHrp();
      set({
        engineState: snapshot,
        engineTelemetry: snapshot.telemetry,
      });
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
    }
  },

  // --- Milestone 5: Native Rust Soundboard ---

  refreshSoundboard: async () => {
    try {
      const sb = await bridgeGetSoundboardState();
      set({ soundboard: sb });
    } catch (err) {
      set({ soundboardNotice: { tone: 'error', message: formatErrorMessage(err) } });
    }
  },

  updateSoundboardSettings: async (patch) => {
    const current = get().soundboard;
    if (!current) return;
    const nextSettings: SoundboardSettings = { ...current.settings, ...patch };
    set({ soundboard: { ...current, settings: nextSettings } });
    try {
      const persisted = await bridgeUpdateSoundboardSettings(nextSettings);
      set({ soundboard: persisted });
    } catch (err) {
      set({ soundboardNotice: { tone: 'error', message: formatErrorMessage(err) } });
    }
  },

  playSoundboardPad: async (padId, previewOnly = false) => {
    try {
      await bridgePlaySoundboardPad(padId, previewOnly);
      if (previewOnly) {
        set({
          soundboardNotice: {
            tone: 'info',
            message: i18n.t('soundboard.notices.previewOnlyToast'),
          },
        });
      }
    } catch (err) {
      set({ soundboardNotice: { tone: 'error', message: formatErrorMessage(err) } });
    }
  },

  stopSoundboardPad: async (padId) => {
    try {
      await bridgeStopSoundboardPad(padId);
    } catch (err) {
      set({ soundboardNotice: { tone: 'error', message: formatErrorMessage(err) } });
    }
  },

  stopAllSoundboard: async () => {
    try {
      await bridgeStopAllSoundboard();
      set({
        soundboardNotice: {
          tone: 'info',
          message: i18n.t('soundboard.notices.stoppedAll'),
        },
      });
    } catch (err) {
      set({ soundboardNotice: { tone: 'error', message: formatErrorMessage(err) } });
    }
  },

  importSoundboardAudio: async (fileName, bytes, page) => {
    set({ isImportingSound: true, soundboardNotice: null });
    try {
      const snap = await bridgeImportSoundboardAudio(fileName, bytes, page);
      set({
        soundboard: snap,
        isImportingSound: false,
        soundboardNotice: {
          tone: 'success',
          message: i18n.t('soundboard.notices.imported', { name: fileName }),
        },
      });
    } catch (err) {
      set({
        isImportingSound: false,
        soundboardNotice: { tone: 'error', message: formatErrorMessage(err) },
      });
    }
  },

  updateSoundboardPad: async (pad) => {
    try {
      const snap = await bridgeUpdateSoundboardPad(pad);
      const hk = await bridgeGetHotkeysStatus();
      set({ soundboard: snap, hotkeysStatus: hk });
    } catch (err) {
      set({ soundboardNotice: { tone: 'error', message: formatErrorMessage(err) } });
    }
  },

  deleteSoundboardPad: async (padId) => {
    try {
      const snap = await bridgeDeleteSoundboardPad(padId);
      const hk = await bridgeGetHotkeysStatus();
      set({ soundboard: snap, hotkeysStatus: hk });
    } catch (err) {
      set({ soundboardNotice: { tone: 'error', message: formatErrorMessage(err) } });
    }
  },

  addSoundboardPage: async (name) => {
    try {
      const snap = await bridgeAddSoundboardPage(name);
      set({ soundboard: snap });
    } catch (err) {
      set({ soundboardNotice: { tone: 'error', message: formatErrorMessage(err) } });
    }
  },

  deleteSoundboardPage: async (name) => {
    try {
      const snap = await bridgeDeleteSoundboardPage(name);
      set({ soundboard: snap });
    } catch (err) {
      set({ soundboardNotice: { tone: 'error', message: formatErrorMessage(err) } });
    }
  },

  // --- Milestone 5: Quick RP Scenes ---

  saveScene: async (scene) => {
    try {
      const scenes = await bridgeSaveScene(scene);
      const hk = await bridgeGetHotkeysStatus();
      set((state) => ({
        config: { ...state.config, scenes },
        hotkeysStatus: hk,
      }));
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
    }
  },

  deleteScene: async (sceneId) => {
    try {
      const scenes = await bridgeDeleteScene(sceneId);
      const hk = await bridgeGetHotkeysStatus();
      set((state) => ({
        config: {
          ...state.config,
          scenes,
          activeSceneId: state.config.activeSceneId === sceneId ? null : state.config.activeSceneId,
        },
        hotkeysStatus: hk,
      }));
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
    }
  },

  activateScene: async (sceneId) => {
    try {
      const snapshot = await bridgeActivateScene(sceneId);
      const [cfg, sb] = await Promise.all([getConfig(), bridgeGetSoundboardState()]);
      set({
        config: cfg,
        soundboard: sb,
        engineState: snapshot,
        engineParams: snapshot.params,
        engineTelemetry: snapshot.telemetry,
      });
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
    }
  },

  // --- Milestone 5: Global Hotkeys ---

  refreshHotkeysStatus: async () => {
    try {
      const status = await bridgeGetHotkeysStatus();
      set({ hotkeysStatus: status });
    } catch {
      // Non-fatal
    }
  },

  saveHotkeysConfig: async (hotkeys) => {
    set({ isSavingHotkeys: true });
    try {
      const status = await bridgeSaveHotkeysConfig(hotkeys);
      const cfg = await getConfig();
      set({
        config: cfg,
        hotkeysStatus: status,
        isSavingHotkeys: false,
      });
    } catch (err) {
      set({
        isSavingHotkeys: false,
        configError: formatErrorMessage(err),
      });
    }
  },

  // --- Milestone 5: Full Backup (.zip) ---

  exportFullBackup: async () => {
    set({ isBackupBusy: true, backupNotice: null });
    try {
      const res = await bridgeExportFullBackup();
      set({
        isBackupBusy: false,
        backupNotice: {
          tone: 'success',
          message: i18n.t('backup.exportSuccess', {
            path: res.filePath,
            presets: res.presetsCount,
            sounds: res.soundboardFilesCount,
          }),
        },
      });
    } catch (err) {
      set({
        isBackupBusy: false,
        backupNotice: { tone: 'error', message: formatErrorMessage(err) },
      });
    }
  },

  importFullBackup: async (bytes) => {
    set({ isBackupBusy: true, backupNotice: null });
    try {
      const res = await bridgeImportFullBackup(bytes);
      const [cfg, presets, sb, snap, hk, stats] = await Promise.all([
        getConfig(),
        bridgeListPresets(),
        bridgeGetSoundboardState(),
        getEngineState(),
        bridgeGetHotkeysStatus(),
        bridgeGetStorageStats(),
      ]);
      applyThemeAndPerformanceToDom(cfg);
      if (cfg.language !== i18n.language) {
        await i18n.changeLanguage(cfg.language);
      }
      set({
        config: cfg,
        presets,
        soundboard: sb,
        engineState: snap,
        engineParams: snap.params,
        engineTelemetry: snap.telemetry,
        hotkeysStatus: hk,
        storageStats: stats,
        isBackupBusy: false,
        backupNotice: {
          tone: 'success',
          message: i18n.t('backup.importSuccess', {
            presets: res.restoredPresets,
            sounds: res.restoredAudioFiles,
          }),
        },
      });
    } catch (err) {
      set({
        isBackupBusy: false,
        backupNotice: { tone: 'error', message: formatErrorMessage(err) },
      });
    }
  },

  // --- Milestone 5: Optional Auto-Updater ---

  checkForUpdates: async () => {
    set({ isCheckingUpdates: true });
    try {
      const res = await bridgeCheckForUpdates();
      set({ updateResult: res, isCheckingUpdates: false });
    } catch (err) {
      set({
        isCheckingUpdates: false,
        updateResult: {
          status: 'error',
          currentVersion: get().appInfo?.version ?? '1.0.0',
          latestVersion: null,
          releaseNotes: null,
          releaseUrl: 'https://github.com/CyprienCAV/voxlab/releases',
          canAutoInstall: false,
          signingConfigured: false,
          message: formatErrorMessage(err),
        },
      });
    }
  },

  installUpdate: async () => {
    set({ isInstallingUpdate: true });
    try {
      await bridgeInstallUpdate();
      set({ isInstallingUpdate: false });
    } catch (err) {
      set({
        isInstallingUpdate: false,
        configError: formatErrorMessage(err),
      });
    }
  },

  // --- Milestone 5: Compact Always-on-Top Window ---

  toggleCompactWindow: async () => {
    try {
      await bridgeToggleCompactWindow();
    } catch (err) {
      set({ engineError: formatErrorMessage(err) });
    }
  },

  showMainStudioWindow: async () => {
    try {
      await bridgeShowMainStudioWindow();
    } catch {
      // Non-fatal
    }
  },
}));
