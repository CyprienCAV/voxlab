import { AlertOctagon, AlertTriangle, Cable, CheckCircle2, Mic, Settings, Volume2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../stores/useAppStore';
import { HelpTip } from './HelpTip';

interface AudioQuickCheckProps {
  /** Show a quick Settings button (true in StudioPage, false inside SettingsPage) */
  showSettingsLink?: boolean;
  /** Render the 3-point checklist strip below alerts */
  showChecklist?: boolean;
}

export function AudioQuickCheck({
  showSettingsLink = false,
  showChecklist = true,
}: AudioQuickCheckProps) {
  const { t } = useTranslation();
  const loopbackCheck = useAppStore((s) => s.loopbackCheck);
  const devices = useAppStore((s) => s.devices);
  const vbCableStatus = useAppStore((s) => s.vbCableStatus);
  const telemetry = useAppStore((s) => s.engineTelemetry);
  const config = useAppStore((s) => s.config);
  const setActivePage = useAppStore((s) => s.setActivePage);

  const hasLoopbackRisk = loopbackCheck?.hasLoopbackRisk ?? false;
  const monitorIsVb = loopbackCheck?.monitorIsVbcable ?? false;

  // Step 1: Physical mic selected & safe
  const inputDevices = devices.filter((d) => d.direction === 'input');
  const activeMic =
    inputDevices.find((d) => d.id === config.inputDeviceId) ??
    inputDevices.find((d) => d.isDefault && !d.isVbcable) ??
    inputDevices[0];
  const micOk = Boolean(activeMic) && !hasLoopbackRisk && !activeMic?.isVbcable;

  // Step 2: Input signal health
  const peakDb = telemetry.inputPeakDb;
  const isClipping = telemetry.isRunning && peakDb > -1.0;
  const hasSignal = telemetry.isRunning && peakDb > -52.0;

  // Step 3: VB-CABLE ready
  const vbReady = Boolean(vbCableStatus?.installed && vbCableStatus.isRenamedToVoxlab);
  const vbInstalled = Boolean(vbCableStatus?.installed);

  return (
    <div className="flex flex-col gap-3">
      {/* Blocking Anti-Larsen / Loopback Alert */}
      {hasLoopbackRisk && (
        <div
          role="alert"
          id="loopback-guard-alert"
          className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border-2 border-[var(--status-danger)]/70 bg-[var(--status-danger)]/15 p-4 text-xs text-[var(--status-danger)]"
        >
          <div className="flex items-start gap-3">
            <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0" />
            <div className="flex flex-col gap-1">
              <p className="flex items-center gap-1.5 text-sm font-bold">
                <span>{t('audioCheck.larsenTitle')}</span>
                <HelpTip text={t('audioCheck.larsenTechTip')} />
              </p>
              <p className="leading-relaxed text-[var(--text-primary)]">
                {loopbackCheck?.reason || t('audioCheck.larsenDesc')}
              </p>
            </div>
          </div>

          {showSettingsLink && (
            <button
              type="button"
              onClick={() => setActivePage('settings')}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--status-danger)] px-3.5 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90"
            >
              <Settings className="h-3.5 w-3.5" />
              <span>{t('audioCheck.fixInSettings')}</span>
            </button>
          )}
        </div>
      )}

      {/* Non-blocking Monitor -> VB-CABLE Warning */}
      {!hasLoopbackRisk && monitorIsVb && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--status-warning)]/50 bg-[var(--status-warning)]/12 px-4 py-3 text-xs text-[var(--status-warning)]"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{t('audioCheck.monitorVbWarning')}</span>
          </div>
          {showSettingsLink && (
            <button
              type="button"
              onClick={() => setActivePage('settings')}
              className="cursor-pointer rounded-lg border border-[var(--status-warning)]/50 px-2.5 py-1 text-[11px] font-semibold hover:bg-[var(--status-warning)]/15"
            >
              {t('audioCheck.fixInSettings')}
            </button>
          )}
        </div>
      )}

      {/* 3-Point Quick Audio Readiness Checklist */}
      {showChecklist && (
        <div className="grid gap-2.5 sm:grid-cols-3">
          {/* 1. Physical Mic */}
          <div
            className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs ${
              hasLoopbackRisk
                ? 'border-[var(--status-danger)]/50 bg-[var(--status-danger)]/10'
                : micOk
                  ? 'border-[var(--status-success)]/30 bg-[var(--bg-app)]/70'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-app)]/60'
            }`}
          >
            {hasLoopbackRisk ? (
              <AlertOctagon className="h-4 w-4 shrink-0 text-[var(--status-danger)]" />
            ) : micOk ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--status-success)]" />
            ) : (
              <Mic className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
            )}
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {t('audioCheck.step1Title')}
              </p>
              <p className="leading-snug font-medium text-[var(--text-primary)]">
                {hasLoopbackRisk
                  ? t('audioCheck.step1Risk')
                  : micOk
                    ? t('audioCheck.step1Ok', { name: activeMic?.deviceDesc || activeMic?.name })
                    : t('audioCheck.step1Missing')}
              </p>
            </div>
          </div>

          {/* 2. Vocal Level */}
          <div
            className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs ${
              isClipping
                ? 'border-[var(--status-danger)]/50 bg-[var(--status-danger)]/10'
                : hasSignal
                  ? 'border-[var(--status-success)]/30 bg-[var(--bg-app)]/70'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-app)]/60'
            }`}
          >
            {isClipping ? (
              <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--status-danger)]" />
            ) : hasSignal ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--status-success)]" />
            ) : (
              <Volume2 className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
            )}
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {t('audioCheck.step2Title')}
              </p>
              <p className="leading-snug font-medium text-[var(--text-primary)]">
                {isClipping
                  ? t('audioCheck.step2Clip')
                  : hasSignal
                    ? t('audioCheck.step2Ok', { db: peakDb.toFixed(1) })
                    : t('audioCheck.step2Idle')}
              </p>
            </div>
          </div>

          {/* 3. VB-CABLE Ready */}
          <div
            className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs ${
              vbReady
                ? 'border-[var(--status-success)]/30 bg-[var(--bg-app)]/70'
                : vbInstalled
                  ? 'border-[var(--status-warning)]/35 bg-[var(--bg-app)]/70'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-app)]/60'
            }`}
          >
            {vbReady ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--status-success)]" />
            ) : vbInstalled ? (
              <Cable className="h-4 w-4 shrink-0 text-[var(--status-warning)]" />
            ) : (
              <Cable className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
            )}
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {t('audioCheck.step3Title')}
              </p>
              <p className="leading-snug font-medium text-[var(--text-primary)]">
                {vbReady
                  ? t('audioCheck.step3Ready')
                  : vbInstalled
                    ? t('audioCheck.step3Default')
                    : t('audioCheck.step3Missing')}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
