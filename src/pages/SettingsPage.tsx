import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  Bell,
  Cable,
  Check,
  CheckCircle2,
  CloudDownload,
  Copy,
  Database,
  Download,
  ExternalLink,
  Globe,
  HardDrive,
  Headphones,
  Info,
  Mic,
  Minimize2,
  Moon,
  Package,
  Palette,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AudioQuickCheck } from '../components/AudioQuickCheck';
import { HotkeysSettingsSection } from '../components/HotkeysSettingsSection';
import { VoxLabLogo } from '../components/brand/VoxLabLogo';
import { VuMeter } from '../components/VuMeter';
import { openExternalUrl } from '../lib/tauriBridge';
import { THEMES, type ThemeId } from '../themes/themes';
import { useAppStore } from '../stores/useAppStore';
import type { AppLanguage } from '../i18n';

function formatStorageBytes(bytes: number, lang: string): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return lang === 'en' ? '0 B' : '0 o';
  if (bytes < 1024) return `${bytes} ${lang === 'en' ? 'B' : 'o'}`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} ${lang === 'en' ? 'KB' : 'Ko'}`;
  const mb = kb / 1024;
  return `${mb.toFixed(mb >= 10 ? 1 : 2)} ${lang === 'en' ? 'MB' : 'Mo'}`;
}

interface ToggleRowProps {
  id: string;
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  badge?: string;
  icon: React.ReactNode;
  onChange: (next: boolean) => void;
}

function ToggleRow({
  id,
  title,
  description,
  checked,
  disabled = false,
  badge,
  icon,
  onChange,
}: ToggleRowProps) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/65 p-4">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-elevated)] text-[var(--accent-primary)]">
          {icon}
        </div>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor={id}
              className={`text-sm font-semibold text-[var(--text-primary)] ${
                disabled ? 'opacity-60' : 'cursor-pointer'
              }`}
            >
              {title}
            </label>
            {badge && (
              <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                {badge}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
            {description}
          </p>
        </div>
      </div>

      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-1 inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
          disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer'
        } ${
          checked
            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]'
            : 'border-[var(--border-strong)] bg-[var(--bg-elevated)]'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full shadow-sm transition-transform ${
            checked
              ? 'translate-x-5.5 bg-[var(--accent-contrast)]'
              : 'translate-x-1 bg-[var(--text-secondary)]'
          }`}
        />
      </button>
    </div>
  );
}

export function SettingsPage() {
  const { t } = useTranslation();
  const config = useAppStore((s) => s.config);
  const appInfo = useAppStore((s) => s.appInfo);
  const devices = useAppStore((s) => s.devices);
  const vbCableStatus = useAppStore((s) => s.vbCableStatus);
  const isRefreshingAudio = useAppStore((s) => s.isRefreshingAudio);
  const isBusyVbCable = useAppStore((s) => s.isBusyVbCable);
  const vbCableNotice = useAppStore((s) => s.vbCableNotice);
  const configError = useAppStore((s) => s.configError);
  const isWindowActive = useAppStore((s) => s.isWindowActive);

  // Milestone 4 Storage Manager state
  const storageStats = useAppStore((s) => s.storageStats);
  const isLoadingStorage = useAppStore((s) => s.isLoadingStorage);
  const isClearingCache = useAppStore((s) => s.isClearingCache);
  const removingPackId = useAppStore((s) => s.removingPackId);
  const storageNotice = useAppStore((s) => s.storageNotice);

  // Milestone 5 Backup & Updater state
  const isBackupBusy = useAppStore((s) => s.isBackupBusy);
  const backupNotice = useAppStore((s) => s.backupNotice);
  const updateResult = useAppStore((s) => s.updateResult);
  const isCheckingUpdates = useAppStore((s) => s.isCheckingUpdates);
  const isInstallingUpdate = useAppStore((s) => s.isInstallingUpdate);

  const updateConfig = useAppStore((s) => s.updateConfig);
  const refreshAudioDevices = useAppStore((s) => s.refreshAudioDevices);
  const installVbCable = useAppStore((s) => s.installVbCable);
  const openVbCableModal = useAppStore((s) => s.openVbCableModal);
  const renameVbCableToVoxlab = useAppStore((s) => s.renameVbCableToVoxlab);
  const restoreVbCableNames = useAppStore((s) => s.restoreVbCableNames);
  const clearVbCableNotice = useAppStore((s) => s.clearVbCableNotice);
  const refreshStorageStats = useAppStore((s) => s.refreshStorageStats);
  const clearCache = useAppStore((s) => s.clearCache);
  const removeCatalogPack = useAppStore((s) => s.removeCatalogPack);
  const clearStorageNotice = useAppStore((s) => s.clearStorageNotice);
  const exportFullBackup = useAppStore((s) => s.exportFullBackup);
  const importFullBackup = useAppStore((s) => s.importFullBackup);
  const clearBackupNotice = useAppStore((s) => s.clearBackupNotice);
  const checkForUpdates = useAppStore((s) => s.checkForUpdates);
  const installUpdate = useAppStore((s) => s.installUpdate);
  const quickStartDismissed = useAppStore((s) => s.quickStartDismissed);
  const quickStartSteamDone = useAppStore((s) => s.quickStartSteamDone);
  const setQuickStartDismissed = useAppStore((s) => s.setQuickStartDismissed);
  const setQuickStartSteamDone = useAppStore((s) => s.setQuickStartSteamDone);
  const setActivePage = useAppStore((s) => s.setActivePage);

  const [copiedPath, setCopiedPath] = useState(false);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void refreshStorageStats();
  }, [refreshStorageStats]);

  const inputDevices = useMemo(
    () => devices.filter((d) => d.direction === 'input'),
    [devices],
  );
  const outputDevices = useMemo(
    () => devices.filter((d) => d.direction === 'output'),
    [devices],
  );

  // Determine VB-CABLE badge state
  const vbBadge = useMemo(() => {
    if (vbCableStatus && !vbCableStatus.platformSupported) {
      return {
        label: t('settings.vbcable.statusUnsupported'),
        cls: 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]',
      };
    }
    if (vbCableStatus?.installed && vbCableStatus.isRenamedToVoxlab) {
      return {
        label: t('settings.vbcable.statusReady'),
        cls: 'border-[var(--status-success)]/40 bg-[var(--status-success)]/15 text-[var(--status-success)]',
      };
    }
    if (vbCableStatus?.installed && vbCableStatus.bothEndpointsActive) {
      return {
        label: t('settings.vbcable.statusInstalled'),
        cls: 'border-[var(--status-warning)]/40 bg-[var(--status-warning)]/15 text-[var(--status-warning)]',
      };
    }
    if (vbCableStatus?.installed) {
      return {
        label: t('settings.vbcable.statusPartial'),
        cls: 'border-[var(--status-warning)]/40 bg-[var(--status-warning)]/15 text-[var(--status-warning)]',
      };
    }
    return {
      label: t('settings.vbcable.statusMissing'),
      cls: 'border-[var(--status-danger)]/40 bg-[var(--status-danger)]/15 text-[var(--status-danger)]',
    };
  }, [vbCableStatus, t]);

  // Live animation badge state
  const animatedBadge = useMemo(() => {
    if (config.potatoMode) return t('settings.appearance.animatedTheme.statePotato');
    if (!config.animatedTheme) return t('settings.appearance.animatedTheme.stateOff');
    return isWindowActive
      ? t('settings.appearance.animatedTheme.stateActive')
      : t('settings.appearance.animatedTheme.statePaused');
  }, [config.potatoMode, config.animatedTheme, isWindowActive, t]);

  const handleCopyConfigPath = async () => {
    if (!appInfo?.configPath) return;
    try {
      await navigator.clipboard.writeText(appInfo.configPath);
      setCopiedPath(true);
      window.setTimeout(() => setCopiedPath(false), 1800);
    } catch {
      // Ignore clipboard write failure in restricted contexts
    }
  };

  const handleImportBackupFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    await importFullBackup(Array.from(new Uint8Array(buf)));
  };

  const formatDeviceOption = (name: string, isDefault: boolean, isVbcable: boolean) => {
    const tags: string[] = [];
    if (isVbcable) tags.push(t('settings.audio.vbcableTag'));
    if (isDefault) tags.push(t('settings.audio.defaultTag'));
    return tags.length > 0 ? `${name} [${tags.join(' · ')}]` : name;
  };

  const handleThemeChange = (themeId: ThemeId) => {
    void updateConfig({ theme: themeId });
  };

  const handleLanguageChange = (language: AppLanguage) => {
    void updateConfig({ language });
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 pb-4">
      {/* Page Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {t('settings.title')}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {t('settings.subtitle')}
          </p>
        </div>

        {configError && (
          <div className="flex items-center gap-2 rounded-xl border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 px-3 py-2 text-xs text-[var(--status-danger)]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{configError}</span>
          </div>
        )}
      </header>

      {/* ================================================================= */}
      {/* 1. AUDIO & WASAPI ROUTING + ANTI-LARSEN GUARD + REAL-TIME VU      */}
      {/* ================================================================= */}
      <section className="studio-panel flex flex-col gap-5 rounded-2xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
              <Mic className="h-4 w-4 text-[var(--accent-primary)]" />
              <span>{t('settings.audio.title')}</span>
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {t('settings.audio.subtitle')}
            </p>
          </div>

          <button
            id="audio-refresh-btn"
            type="button"
            disabled={isRefreshingAudio}
            onClick={() => void refreshAudioDevices()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] disabled:cursor-wait disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingAudio ? 'animate-spin' : ''}`} />
            <span>
              {isRefreshingAudio ? t('settings.audio.refreshing') : t('settings.audio.refresh')}
            </span>
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {/* Input Microphone */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="select-input-device"
              className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]"
            >
              <Mic className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              <span>{t('settings.audio.inputLabel')}</span>
            </label>
            <select
              id="select-input-device"
              value={config.inputDeviceId ?? ''}
              onChange={(e) =>
                void updateConfig({ inputDeviceId: e.target.value || null })
              }
              className="studio-select w-full"
            >
              <option value="">
                {inputDevices.length > 0
                  ? t('settings.audio.autoDefault')
                  : t('settings.audio.noDevices')}
              </option>
              {inputDevices.map((dev) => (
                <option key={dev.id} value={dev.id}>
                  {formatDeviceOption(dev.name, dev.isDefault, dev.isVbcable)}
                </option>
              ))}
            </select>
          </div>

          {/* Headphone Monitoring Output */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="select-monitor-device"
              className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]"
            >
              <Headphones className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              <span>{t('settings.audio.monitorLabel')}</span>
            </label>
            <select
              id="select-monitor-device"
              value={config.monitorDeviceId ?? ''}
              onChange={(e) =>
                void updateConfig({ monitorDeviceId: e.target.value || null })
              }
              className="studio-select w-full"
            >
              <option value="">
                {outputDevices.length > 0
                  ? t('settings.audio.autoDefault')
                  : t('settings.audio.noDevices')}
              </option>
              {outputDevices.map((dev) => (
                <option key={dev.id} value={dev.id}>
                  {formatDeviceOption(dev.name, dev.isDefault, dev.isVbcable)}
                </option>
              ))}
            </select>
          </div>

          {/* Virtual Output (VB-CABLE) */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="select-virtual-device"
              className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]"
            >
              <Cable className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              <span>{t('settings.audio.virtualOutputLabel')}</span>
            </label>
            <select
              id="select-virtual-device"
              value={config.virtualOutputDeviceId ?? ''}
              onChange={(e) =>
                void updateConfig({ virtualOutputDeviceId: e.target.value || null })
              }
              className="studio-select w-full"
            >
              <option value="">
                {outputDevices.length > 0
                  ? t('settings.audio.selectPlaceholder')
                  : t('settings.audio.noDevices')}
              </option>
              {outputDevices.map((dev) => (
                <option key={dev.id} value={dev.id}>
                  {formatDeviceOption(dev.name, dev.isDefault, dev.isVbcable)}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-[var(--text-muted)]">
              {vbCableStatus?.renderDeviceId
                ? t('settings.audio.autoDetectedHint')
                : t('settings.audio.noVirtualHint')}
            </p>
          </div>
        </div>

        {/* Anti-Larsen Guard + 3-Point Quick Audio Checklist */}
        <AudioQuickCheck showChecklist />

        {/* Real-Time Canvas VU Meter */}
        <VuMeter />
      </section>

      {/* ================================================================= */}
      {/* 2. VB-CABLE ASSISTANT                                             */}
      {/* ================================================================= */}
      <section className="studio-panel flex flex-col gap-4 rounded-2xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
              <Cable className="h-4 w-4 text-[var(--accent-primary)]" />
              <span>{t('settings.vbcable.title')}</span>
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {t('settings.vbcable.subtitle')}
            </p>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${vbBadge.cls}`}
          >
            {vbCableStatus?.installed && vbCableStatus.isRenamedToVoxlab ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <Info className="h-3.5 w-3.5" />
            )}
            <span>{vbBadge.label}</span>
          </span>
        </div>

        {/* Detected Endpoints Overview */}
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--text-secondary)]">
                {t('settings.vbcable.captureEndpoint')}
              </span>
              <span className="font-mono text-[11px] text-[var(--accent-secondary)]">
                {t('settings.vbcable.targetHintCapture')}
              </span>
            </div>
            <p className="mt-1.5 truncate text-sm font-medium text-[var(--text-primary)]">
              {vbCableStatus?.captureDeviceName ?? t('settings.vbcable.notDetected')}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--text-secondary)]">
                {t('settings.vbcable.renderEndpoint')}
              </span>
              <span className="font-mono text-[11px] text-[var(--accent-secondary)]">
                {t('settings.vbcable.targetHintRender')}
              </span>
            </div>
            <p className="mt-1.5 truncate text-sm font-medium text-[var(--text-primary)]">
              {vbCableStatus?.renderDeviceName ?? t('settings.vbcable.notDetected')}
            </p>
          </div>
        </div>

        {/* Concise 3-step guidance when VB-CABLE is not installed yet */}
        {!vbCableStatus?.installed && (
          <div className="flex flex-col gap-2 rounded-xl border border-[var(--status-warning)]/35 bg-[var(--status-warning)]/8 p-3.5 text-xs">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warning)]" />
              <div className="min-w-0">
                <p className="font-semibold text-[var(--status-warning)]">
                  {t('vbCableModal.packageTitle')}
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                  {t('vbCableModal.packageNote')}
                </p>
              </div>
            </div>
            <ol className="flex flex-col gap-1 pl-6 text-[11px] leading-snug text-[var(--text-primary)] list-decimal">
              <li>{t('vbCableModal.step1')}</li>
              <li>{t('vbCableModal.step2')}</li>
              <li>{t('vbCableModal.step3')}</li>
            </ol>
          </div>
        )}

        {/* VB-CABLE Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            id="vbcable-install-web-btn"
            type="button"
            disabled={isBusyVbCable}
            onClick={() => void installVbCable()}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
              !vbCableStatus?.installed
                ? 'bg-[var(--accent-primary)] text-[var(--accent-contrast)] hover:opacity-90'
                : 'border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <Download className="h-3.5 w-3.5" />
            <span>{t('settings.vbcable.installWebsite')}</span>
            <ExternalLink className="h-3 w-3 opacity-80" />
          </button>

          <button
            id="vbcable-recheck-btn"
            type="button"
            disabled={isRefreshingAudio || isBusyVbCable}
            onClick={() => void refreshAudioDevices()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[var(--accent-primary)] ${
                isRefreshingAudio ? 'animate-spin' : ''
              }`}
            />
            <span>{t('settings.vbcable.recheckBtn')}</span>
          </button>

          <button
            id="vbcable-open-wizard-btn"
            type="button"
            onClick={() => openVbCableModal()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Cable className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            <span>{t('settings.vbcable.openWizard')}</span>
          </button>

          <span className="mx-1 hidden h-5 w-px bg-[var(--border-subtle)] sm:inline-block" />

          <button
            id="vbcable-rename-btn"
            type="button"
            disabled={isBusyVbCable || !vbCableStatus?.installed}
            onClick={() => void renameVbCableToVoxlab()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Tag className="h-3.5 w-3.5" />
            <span>
              {isBusyVbCable ? t('settings.vbcable.working') : t('settings.vbcable.renameToVoxlab')}
            </span>
          </button>

          <button
            id="vbcable-restore-btn"
            type="button"
            disabled={isBusyVbCable || !vbCableStatus?.installed}
            onClick={() => void restoreVbCableNames()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <span>{t('settings.vbcable.restoreNames')}</span>
          </button>
        </div>

        <p className="text-[11px] text-[var(--text-muted)]">{t('settings.vbcable.uacHint')}</p>

        {vbCableNotice && (
          <div
            role="alert"
            className={`flex items-start justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
              vbCableNotice.tone === 'success'
                ? 'border-[var(--status-success)]/40 bg-[var(--status-success)]/12 text-[var(--status-success)]'
                : vbCableNotice.tone === 'error'
                  ? 'border-[var(--status-danger)]/40 bg-[var(--status-danger)]/12 text-[var(--status-danger)]'
                  : 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
            }`}
          >
            <span>{vbCableNotice.message}</span>
            <button
              type="button"
              onClick={clearVbCableNotice}
              className="cursor-pointer text-[11px] font-semibold opacity-75 hover:opacity-100"
            >
              ×
            </button>
          </div>
        )}
      </section>

      {/* ================================================================= */}
      {/* 3. APPEARANCE & PERFORMANCE                                       */}
      {/* ================================================================= */}
      <section className="studio-panel flex flex-col gap-5 rounded-2xl p-5">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
            <Palette className="h-4 w-4 text-[var(--accent-primary)]" />
            <span>{t('settings.appearance.title')}</span>
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {t('settings.appearance.subtitle')}
          </p>
        </div>

        {/* 5 Themes Grid */}
        <div>
          <p className="mb-2.5 text-xs font-semibold text-[var(--text-secondary)]">
            {t('settings.appearance.themeLabel')}
          </p>
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
            {THEMES.map((theme) => {
              const selected = config.theme === theme.id;
              return (
                <button
                  key={theme.id}
                  id={`theme-card-${theme.id}`}
                  type="button"
                  onClick={() => handleThemeChange(theme.id)}
                  className={`group flex cursor-pointer flex-col gap-3 rounded-xl border p-3 text-left transition-all ${
                    selected
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-app)]/70 hover:border-[var(--border-strong)]'
                  }`}
                >
                  {/* Mini Studio Preview Swatch with Theme-Adaptive VOXLAB Monogram */}
                  <div
                    className="relative flex h-16 w-full items-center gap-2 overflow-hidden rounded-lg border border-white/10 p-2"
                    style={{ backgroundColor: theme.swatches.bg }}
                  >
                    <div
                      className="flex h-full w-9 shrink-0 items-center justify-center rounded-md border border-white/5"
                      style={{ backgroundColor: theme.swatches.panel }}
                    >
                      <VoxLabLogo
                        variant="mark"
                        size={24}
                        animated={false}
                        colors={{
                          primary: theme.swatches.accent,
                          secondary: theme.swatches.secondary,
                        }}
                      />
                    </div>
                    <div className="flex flex-1 flex-col justify-end gap-1.5 self-end pb-0.5">
                      <div
                        className="h-2 w-4/5 rounded-full"
                        style={{ backgroundColor: theme.swatches.accent }}
                      />
                      <div
                        className="h-1.5 w-3/5 rounded-full opacity-80"
                        style={{ backgroundColor: theme.swatches.secondary }}
                      />
                    </div>
                    {selected && (
                      <span
                        className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full"
                        style={{
                          backgroundColor: theme.swatches.accent,
                          color:
                            theme.id === 'voxlab-cyber' ? '#ffffff' : theme.swatches.bg,
                        }}
                      >
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      {t(theme.nameKey)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                      {t(theme.descKey)}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Performance & Tray Toggles */}
        <div className="flex flex-col gap-3">
          <ToggleRow
            id="toggle-animated-theme"
            title={t('settings.appearance.animatedTheme.title')}
            description={t('settings.appearance.animatedTheme.desc')}
            checked={config.animatedTheme && !config.potatoMode}
            disabled={config.potatoMode}
            badge={animatedBadge}
            icon={<Sparkles className="h-4 w-4" />}
            onChange={(next) => void updateConfig({ animatedTheme: next })}
          />

          <ToggleRow
            id="toggle-potato-mode"
            title={t('settings.appearance.potatoMode.title')}
            description={t('settings.appearance.potatoMode.desc')}
            checked={config.potatoMode}
            icon={<Zap className="h-4 w-4" />}
            onChange={(next) =>
              void updateConfig({
                potatoMode: next,
                ...(next ? { animatedTheme: false } : {}),
              })
            }
          />

          <ToggleRow
            id="toggle-minimize-tray"
            title={t('settings.appearance.minimizeToTray.title')}
            description={t('settings.appearance.minimizeToTray.desc')}
            checked={config.minimizeToTray}
            icon={<Minimize2 className="h-4 w-4" />}
            onChange={(next) => void updateConfig({ minimizeToTray: next })}
          />

          <ToggleRow
            id="toggle-low-footprint-tray"
            title={t('trayAndRpSettings.lowFootprintTrayTitle')}
            description={t('trayAndRpSettings.lowFootprintTrayDesc')}
            checked={config.lowFootprintTrayMode}
            icon={<Moon className="h-4 w-4" />}
            onChange={(next) => void updateConfig({ lowFootprintTrayMode: next })}
          />

          <ToggleRow
            id="toggle-panic-beep"
            title={t('trayAndRpSettings.panicBeepTitle')}
            description={t('trayAndRpSettings.panicBeepDesc')}
            checked={config.panicBeepEnabled}
            icon={<Bell className="h-4 w-4" />}
            onChange={(next) => void updateConfig({ panicBeepEnabled: next })}
          />

          <ToggleRow
            id="toggle-scenes-enabled"
            title={t('trayAndRpSettings.scenesToggleTitle')}
            description={t('trayAndRpSettings.scenesToggleDesc')}
            checked={config.scenesEnabled}
            icon={<Sparkles className="h-4 w-4" />}
            onChange={(next) => void updateConfig({ scenesEnabled: next })}
          />
        </div>
      </section>

      {/* ================================================================= */}
      {/* 4. RECONFIGURABLE GLOBAL KEYBOARD SHORTCUTS (OPTIONAL)            */}
      {/* ================================================================= */}
      <HotkeysSettingsSection />

      {/* ================================================================= */}
      {/* 5. LOCAL STORAGE MANAGER (PACKS, PRESETS, RECORDINGS, CACHE)      */}
      {/* ================================================================= */}
      <section className="studio-panel flex flex-col gap-4 rounded-2xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
              <Database className="h-4 w-4 text-[var(--accent-primary)]" />
              <span>{t('settings.storage.title')}</span>
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {t('settings.storage.subtitle')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              id="storage-refresh-btn"
              type="button"
              disabled={isLoadingStorage}
              onClick={() => void refreshStorageStats()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] disabled:cursor-wait disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-[var(--accent-primary)] ${
                  isLoadingStorage && !config.potatoMode ? 'animate-spin' : ''
                }`}
              />
              <span>{t('settings.storage.refresh')}</span>
            </button>

            <button
              id="storage-clear-cache-btn"
              type="button"
              disabled={isClearingCache || (storageStats?.cache.bytes ?? 0) === 0}
              onClick={() => void clearCache()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-border)] hover:text-[var(--accent-secondary)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Trash2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              <span>
                {isClearingCache
                  ? t('settings.storage.clearingCache')
                  : t('settings.storage.clearCache')}
              </span>
            </button>
          </div>
        </div>

        {/* Total Disk Footprint + Real Breakdown Cards */}
        <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 px-4 py-3">
          <span className="text-xs font-semibold text-[var(--text-secondary)]">
            {t('settings.storage.totalLabel')}
          </span>
          <span className="font-mono text-sm font-bold text-[var(--accent-secondary)]">
            {formatStorageBytes(storageStats?.totalBytes ?? 0, config.language)}
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(
            [
              {
                key: 'packs',
                label: t('settings.storage.packsLabel'),
                stat: storageStats?.packs,
              },
              {
                key: 'presets',
                label: t('settings.storage.presetsLabel'),
                stat: storageStats?.presets,
              },
              {
                key: 'recordings',
                label: t('settings.storage.recordingsLabel'),
                stat: storageStats?.recordings,
              },
              {
                key: 'cache',
                label: t('settings.storage.cacheLabel'),
                stat: storageStats?.cache,
              },
            ] as const
          ).map((entry) => {
            const bytes = entry.stat?.bytes ?? 0;
            const total = storageStats?.totalBytes ?? 0;
            const pct = total > 0 ? Math.min(100, Math.round((bytes / total) * 100)) : 0;
            return (
              <div
                key={entry.key}
                className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/65 p-3.5"
              >
                <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  {entry.label}
                </span>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono text-sm font-bold text-[var(--text-primary)]">
                    {formatStorageBytes(bytes, config.language)}
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {t('settings.storage.itemsCount', { count: entry.stat?.itemCount ?? 0 })}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                  <div
                    className="h-full rounded-full bg-[var(--accent-primary)]"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Storage Operation Notice */}
        {storageNotice && (
          <div
            role={storageNotice.tone === 'error' ? 'alert' : 'status'}
            className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
              storageNotice.tone === 'success'
                ? 'border-[var(--status-success)]/40 bg-[var(--status-success)]/12 text-[var(--status-success)]'
                : storageNotice.tone === 'error'
                  ? 'border-[var(--status-danger)]/40 bg-[var(--status-danger)]/12 text-[var(--status-danger)]'
                  : 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
            }`}
          >
            <span>{storageNotice.message}</span>
            <button
              type="button"
              onClick={clearStorageNotice}
              className="cursor-pointer font-bold opacity-80 hover:opacity-100"
            >
              ×
            </button>
          </div>
        )}

        {/* Quick 1-Click Removal List for Installed Catalog Packs */}
        <div className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/65 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
              <Package className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              <span>{t('settings.storage.installedPacksTitle')}</span>
            </span>
            <span className="font-mono text-[11px] text-[var(--text-muted)]">
              {storageStats?.installedPacks.length ?? 0}
            </span>
          </div>

          {!storageStats || storageStats.installedPacks.length === 0 ? (
            <p className="py-2 text-xs text-[var(--text-muted)]">
              {t('settings.storage.installedPacksEmpty')}
            </p>
          ) : (
            <div className="flex flex-col divide-y divide-[var(--border-subtle)]">
              {storageStats.installedPacks.map((pack) => {
                const isRemoving = removingPackId === pack.id;
                return (
                  <div
                    key={pack.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        {pack.name}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {pack.id}
                        {pack.version ? ` · v${pack.version}` : ''} ·{' '}
                        {t(`voices.categories.${pack.category}`, {
                          defaultValue: pack.category,
                        })}
                      </p>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-xs text-[var(--text-secondary)]">
                        {formatStorageBytes(pack.sizeBytes, config.language)}
                      </span>
                      <button
                        type="button"
                        disabled={isRemoving}
                        onClick={() => void removeCatalogPack(pack.id, pack.name)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--status-danger)]/40 hover:text-[var(--status-danger)] disabled:cursor-wait disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>
                          {isRemoving
                            ? t('settings.storage.removingPack')
                            : t('settings.storage.removePack')}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* ================================================================= */}
      {/* 6. FULL BACKUP (.zip) & OPTIONAL UPDATES                          */}
      {/* ================================================================= */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Full Backup (.zip) */}
        <section className="studio-panel flex flex-col justify-between gap-4 rounded-2xl p-5">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
              <Archive className="h-4 w-4 text-[var(--accent-primary)]" />
              <span>{t('backup.title')}</span>
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              {t('backup.subtitle')}
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              id="backup-export-btn"
              type="button"
              disabled={isBackupBusy}
              onClick={() => void exportFullBackup()}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-bold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{isBackupBusy ? t('backup.exporting') : t('backup.exportBtn')}</span>
            </button>

            <button
              id="backup-import-btn"
              type="button"
              disabled={isBackupBusy}
              onClick={() => backupInputRef.current?.click()}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              <span>{isBackupBusy ? t('backup.importing') : t('backup.importBtn')}</span>
            </button>

            <input
              ref={backupInputRef}
              type="file"
              accept=".zip,application/zip"
              className="hidden"
              onChange={(e) => {
                void handleImportBackupFile(e.target.files);
                e.target.value = '';
              }}
            />
          </div>

          {backupNotice && (
            <div
              role={backupNotice.tone === 'error' ? 'alert' : 'status'}
              className={`flex items-start justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                backupNotice.tone === 'success'
                  ? 'border-[var(--status-success)]/45 bg-[var(--status-success)]/12 text-[var(--status-success)]'
                  : 'border-[var(--status-danger)]/45 bg-[var(--status-danger)]/12 text-[var(--status-danger)]'
              }`}
            >
              <span className="break-all">{backupNotice.message}</span>
              <button
                type="button"
                onClick={clearBackupNotice}
                className="cursor-pointer font-bold opacity-80 hover:opacity-100"
              >
                ×
              </button>
            </div>
          )}
        </section>

        {/* Optional Auto-Updater */}
        <section className="studio-panel flex flex-col justify-between gap-4 rounded-2xl p-5">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
              <CloudDownload className="h-4 w-4 text-[var(--accent-primary)]" />
              <span>{t('updates.title')}</span>
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              {t('updates.subtitle')}
            </p>
          </div>

          <ToggleRow
            id="toggle-auto-updates"
            title={t('updates.autoCheckTitle')}
            description={t('updates.autoCheckDesc')}
            checked={config.autoCheckUpdates}
            icon={<RefreshCw className="h-4 w-4" />}
            onChange={(next) => void updateConfig({ autoCheckUpdates: next })}
          />

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              id="updates-check-btn"
              type="button"
              disabled={isCheckingUpdates}
              onClick={() => void checkForUpdates()}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-border)] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-[var(--accent-primary)] ${isCheckingUpdates ? 'animate-spin' : ''}`} />
              <span>{isCheckingUpdates ? t('updates.checking') : t('updates.checkBtn')}</span>
            </button>

            {updateResult?.status === 'available' && updateResult.canAutoInstall && (
              <button
                id="updates-install-btn"
                type="button"
                disabled={isInstallingUpdate}
                onClick={() => void installUpdate()}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-bold text-[var(--accent-contrast)] hover:opacity-90 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{isInstallingUpdate ? t('updates.installing') : t('updates.installBtn')}</span>
              </button>
            )}

            {updateResult?.status === 'available' && !updateResult.canAutoInstall && (
              <button
                type="button"
                onClick={() => void openExternalUrl(updateResult.releaseUrl)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-bold text-[var(--accent-contrast)] hover:opacity-90"
              >
                <span>{t('updates.openReleaseBtn')}</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {updateResult && (
            <p
              className={`rounded-xl border px-3 py-2 text-xs ${
                updateResult.status === 'available'
                  ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-secondary)]'
                  : updateResult.status === 'error'
                    ? 'border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 text-[var(--status-danger)]'
                    : 'border-[var(--status-success)]/35 bg-[var(--status-success)]/10 text-[var(--status-success)]'
              }`}
            >
              {updateResult.message}
            </p>
          )}
        </section>
      </div>

      {/* ================================================================= */}
      {/* 7. GENERAL & CONFIGURATION (LANGUAGE + PORTABLE MODE)             */}
      {/* ================================================================= */}
      <section className="studio-panel flex flex-col gap-4 rounded-2xl p-5">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
            <Globe className="h-4 w-4 text-[var(--accent-primary)]" />
            <span>{t('settings.general.title')}</span>
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {t('settings.general.subtitle')}
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {/* Language Switcher */}
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/65 p-4">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">
              {t('settings.general.languageLabel')}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(['fr', 'en'] as const).map((lang) => {
                const active = config.language === lang;
                return (
                  <button
                    key={lang}
                    id={`lang-btn-${lang}`}
                    type="button"
                    onClick={() => handleLanguageChange(lang)}
                    className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-contrast)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {lang === 'fr' ? 'Français (FR)' : 'English (EN)'}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Portable Mode & Config Path */}
          <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/65 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
                <HardDrive className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                <span>{t('settings.general.portableTitle')}</span>
              </span>
              <span
                className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                  appInfo?.isPortable
                    ? 'bg-[var(--status-success)]/15 text-[var(--status-success)]'
                    : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                {appInfo?.isPortable
                  ? t('settings.general.portableActive')
                  : t('settings.general.portableInactive')}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-input)] px-2.5 py-1.5">
              <code className="truncate font-mono text-[11px] text-[var(--text-primary)]">
                {appInfo?.configPath ?? '—'}
              </code>
              <button
                id="copy-config-path-btn"
                type="button"
                onClick={() => void handleCopyConfigPath()}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--accent-secondary)] transition-colors hover:bg-[var(--bg-hover)]"
                title={t('settings.general.copyPath')}
              >
                {copiedPath ? (
                  <>
                    <Check className="h-3 w-3" />
                    <span>{t('settings.general.copied')}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>{t('settings.general.copyPath')}</span>
                  </>
                )}
              </button>
            </div>

            <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
              {t('settings.general.portableHint')}
            </p>
          </div>
        </div>

        {(quickStartDismissed || quickStartSteamDone) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/55 px-4 py-2.5 text-xs">
            <span className="text-[var(--text-secondary)]">
              {t('quickStart.reopenHint')}
            </span>
            <button
              id="reopen-quickstart-btn"
              type="button"
              onClick={() => {
                setQuickStartDismissed(false);
                setQuickStartSteamDone(false);
                setActivePage('studio');
              }}
              className="cursor-pointer rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-1 text-[11px] font-semibold text-[var(--accent-secondary)] hover:opacity-90"
            >
              {t('quickStart.reopenBtn')}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
