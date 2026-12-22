import { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  Cable,
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  Tag,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isTauriRuntime } from '../lib/tauriBridge';
import { useAppStore } from '../stores/useAppStore';
import { VoxLabLogo } from './brand/VoxLabLogo';

/**
 * Guided first-launch VB-CABLE setup modal.
 *
 * - Auto-opens on Windows desktop launch whenever VB-CABLE is not installed
 *   (or right after a PC restart when VB-CABLE was just installed and needs renaming).
 * - Non-blocking in Web Preview mode (can still be opened manually from Settings or Quick-Start).
 * - Auto-rechecks WASAPI devices on window focus / visibility return and via the "Recheck" button.
 */
export function VbCableOnboardingModal() {
  const { t } = useTranslation();

  const open = useAppStore((s) => s.vbCableModalOpen);
  const config = useAppStore((s) => s.config);
  const vbCableStatus = useAppStore((s) => s.vbCableStatus);
  const isRefreshingAudio = useAppStore((s) => s.isRefreshingAudio);
  const isBusyVbCable = useAppStore((s) => s.isBusyVbCable);
  const vbCableNotice = useAppStore((s) => s.vbCableNotice);

  const dismissModal = useAppStore((s) => s.dismissVbCableModal);
  const installVbCable = useAppStore((s) => s.installVbCable);
  const renameVbCableToVoxlab = useAppStore((s) => s.renameVbCableToVoxlab);
  const refreshAudioDevices = useAppStore((s) => s.refreshAudioDevices);
  const clearVbCableNotice = useAppStore((s) => s.clearVbCableNotice);

  const lastAutoCheckRef = useRef<number>(0);

  const isInstalled = Boolean(vbCableStatus?.installed);
  const isRenamed = Boolean(vbCableStatus?.installed && vbCableStatus.isRenamedToVoxlab);
  const isWebPreview = !isTauriRuntime();

  // Auto-recheck VB-CABLE when user returns focus to the desktop window after running setup
  useEffect(() => {
    if (!open || isRenamed || isWebPreview) return;

    const triggerRecheck = () => {
      const now = Date.now();
      if (now - lastAutoCheckRef.current < 1200) return;
      lastAutoCheckRef.current = now;
      void refreshAudioDevices();
    };

    const handleVisibility = () => {
      if (!document.hidden) {
        triggerRecheck();
      }
    };

    window.addEventListener('focus', triggerRecheck);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('focus', triggerRecheck);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [open, isRenamed, isWebPreview, refreshAudioDevices]);

  // Allow Escape key to skip/close cleanly
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        dismissModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, dismissModal]);

  if (!open) return null;

  return (
    <div
      id="vbcable-onboarding-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vbcable-modal-title"
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${
        config.potatoMode ? 'bg-black/80' : 'bg-black/70 backdrop-blur-xs'
      }`}
    >
      <div
        id="vbcable-onboarding-modal"
        className="studio-panel relative flex max-h-[90vh] w-full max-w-xl flex-col gap-4 overflow-y-auto rounded-2xl border border-[var(--border-strong)] p-5 shadow-2xl sm:p-6"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)]">
              <VoxLabLogo variant="mark" size={26} animated={false} />
            </div>
            <div className="min-w-0">
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                  isRenamed
                    ? 'border-[var(--status-success)]/45 bg-[var(--status-success)]/15 text-[var(--status-success)]'
                    : isInstalled
                      ? 'border-[var(--status-success)]/45 bg-[var(--status-success)]/15 text-[var(--status-success)]'
                      : 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-secondary)]'
                }`}
              >
                {isInstalled ? (
                  <CheckCircle2 className="h-3 w-3 shrink-0" />
                ) : (
                  <Cable className="h-3 w-3 shrink-0" />
                )}
                <span>
                  {isRenamed
                    ? t('vbCableModal.badgeReady')
                    : isInstalled
                      ? t('vbCableModal.badgeDetected')
                      : t('vbCableModal.badgeMissing')}
                </span>
              </span>
              <h2
                id="vbcable-modal-title"
                className="mt-1.5 text-lg font-bold tracking-tight text-[var(--text-primary)]"
              >
                {isRenamed
                  ? t('vbCableModal.titleReady')
                  : isInstalled
                    ? t('vbCableModal.titleDetected')
                    : t('vbCableModal.titleMissing')}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                {isRenamed
                  ? t('vbCableModal.subtitleReady')
                  : isInstalled
                    ? t('vbCableModal.subtitleDetected')
                    : t('vbCableModal.subtitleMissing')}
              </p>
            </div>
          </div>

          <button
            id="vbcable-modal-close-btn"
            type="button"
            onClick={dismissModal}
            aria-label={t('vbCableModal.skipBtn')}
            className="shrink-0 cursor-pointer rounded-lg p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* STATE 1: VB-CABLE NOT DETECTED */}
        {!isInstalled && (
          <>
            {/* Primary Download CTA */}
            <button
              id="vbcable-modal-download-btn"
              type="button"
              disabled={isBusyVbCable}
              onClick={() => void installVbCable()}
              className="flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-[var(--accent-primary)] px-4 py-3 text-sm font-bold text-[var(--accent-contrast)] shadow-md transition-opacity hover:opacity-92 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-4 w-4 shrink-0" />
              <span>{t('vbCableModal.downloadBtn')}</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-80" />
            </button>

            {/* Important package notice: New Package Windows (NOT Voicemeeter) */}
            <div className="flex items-start gap-2.5 rounded-xl border border-[var(--status-warning)]/40 bg-[var(--status-warning)]/10 px-3.5 py-2.5 text-xs leading-relaxed text-[var(--text-primary)]">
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

            {/* 3-line visual install guide */}
            <ol className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/75 p-3.5 text-xs">
              <li className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] font-mono text-[11px] font-bold text-[var(--accent-secondary)]">
                  1
                </span>
                <span className="leading-snug text-[var(--text-primary)]">
                  {t('vbCableModal.step1')}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] font-mono text-[11px] font-bold text-[var(--accent-secondary)]">
                  2
                </span>
                <span className="leading-snug text-[var(--text-primary)]">
                  {t('vbCableModal.step2')}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] font-mono text-[11px] font-bold text-[var(--accent-secondary)]">
                  3
                </span>
                <span className="leading-snug text-[var(--text-primary)]">
                  {t('vbCableModal.step3')}
                </span>
              </li>
            </ol>

            <p className="text-[11px] text-[var(--text-muted)]">
              {t('vbCableModal.autoDetectHint')}
            </p>
          </>
        )}

        {/* STATE 2: VB-CABLE DETECTED, READY FOR 1-CLICK RENAME */}
        {isInstalled && !isRenamed && (
          <div className="flex flex-col gap-3 rounded-xl border border-[var(--status-success)]/35 bg-[var(--status-success)]/8 p-4">
            <div className="flex flex-col gap-1 text-xs">
              <p className="font-semibold text-[var(--text-primary)]">
                {t('vbCableModal.detectedDeviceLabel')}{' '}
                <span className="font-mono text-[var(--status-success)]">
                  {vbCableStatus?.captureDeviceName ?? 'CABLE Output'}
                </span>
              </p>
              <p className="text-[11px] leading-snug text-[var(--text-secondary)]">
                {t('vbCableModal.renameExplain')}
              </p>
            </div>

            <button
              id="vbcable-modal-rename-btn"
              type="button"
              disabled={isBusyVbCable}
              onClick={() => void renameVbCableToVoxlab()}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-3 text-sm font-bold text-[var(--accent-contrast)] transition-opacity hover:opacity-92 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Tag className="h-4 w-4 shrink-0" />
              <span>
                {isBusyVbCable
                  ? t('settings.vbcable.working')
                  : t('vbCableModal.renameBtn')}
              </span>
            </button>

            <p className="text-[11px] text-[var(--text-muted)]">
              {t('settings.vbcable.uacHint')}
            </p>
          </div>
        )}

        {/* STATE 3: INSTALLED & RENAMED */}
        {isRenamed && (
          <div className="flex flex-col gap-3 rounded-xl border border-[var(--status-success)]/40 bg-[var(--status-success)]/10 p-4 text-xs">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-success)]" />
              <div className="min-w-0">
                <p className="font-semibold text-[var(--text-primary)]">
                  {t('vbCableModal.readyNextTitle')}
                </p>
                <p className="mt-0.5 leading-relaxed text-[var(--text-secondary)]">
                  {t('vbCableModal.readyNextDesc')}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Live Notice (e.g. URL opened, rename success, UAC cancelled) */}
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
            <span className="leading-snug">{vbCableNotice.message}</span>
            <button
              type="button"
              onClick={clearVbCableNotice}
              className="shrink-0 cursor-pointer text-[11px] font-semibold opacity-75 hover:opacity-100"
            >
              ×
            </button>
          </div>
        )}

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--border-subtle)] pt-3">
          {!isRenamed ? (
            <>
              <button
                id="vbcable-modal-recheck-btn"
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
                <span>
                  {isRefreshingAudio
                    ? t('vbCableModal.rechecking')
                    : t('vbCableModal.recheckBtn')}
                </span>
              </button>

              <button
                id="vbcable-modal-skip-btn"
                type="button"
                onClick={dismissModal}
                className="cursor-pointer rounded-xl px-3 py-2 text-xs font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                {t('vbCableModal.skipBtn')}
              </button>
            </>
          ) : (
            <button
              id="vbcable-modal-done-btn"
              type="button"
              onClick={dismissModal}
              className="ml-auto inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-contrast)] transition-opacity hover:opacity-92"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{t('vbCableModal.doneBtn')}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
