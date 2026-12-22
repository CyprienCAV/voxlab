import { Cable, CheckCircle2, Circle, EyeOff, Gamepad2, Mic, Settings } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../stores/useAppStore';

/**
 * Compact, dismissible 3-step onboarding banner for new Garry's Mod players on StudioPage.
 * Automatically hides once dismissed or once all 3 steps are complete.
 */
export function QuickStartCard() {
  const { t } = useTranslation();

  const devices = useAppStore((s) => s.devices);
  const config = useAppStore((s) => s.config);
  const vbCableStatus = useAppStore((s) => s.vbCableStatus);
  const loopbackCheck = useAppStore((s) => s.loopbackCheck);
  const dismissed = useAppStore((s) => s.quickStartDismissed);
  const steamDone = useAppStore((s) => s.quickStartSteamDone);
  const setDismissed = useAppStore((s) => s.setQuickStartDismissed);
  const setSteamDone = useAppStore((s) => s.setQuickStartSteamDone);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const openVbCableModal = useAppStore((s) => s.openVbCableModal);

  const inputDevices = devices.filter((d) => d.direction === 'input');
  const activeMic =
    inputDevices.find((d) => d.id === config.inputDeviceId) ??
    inputDevices.find((d) => d.isDefault && !d.isVbcable) ??
    inputDevices[0];
  const hasLoopbackRisk = loopbackCheck?.hasLoopbackRisk ?? false;

  const step1Done = Boolean(activeMic) && !hasLoopbackRisk && !activeMic?.isVbcable;
  const step2Done = Boolean(vbCableStatus?.installed && vbCableStatus.isRenamedToVoxlab);
  const step2Installed = Boolean(vbCableStatus?.installed);
  const allDone = step1Done && step2Done && steamDone;

  if (dismissed || allDone) {
    return null;
  }

  return (
    <section
      id="quick-start-guide"
      className="studio-panel flex flex-col gap-3 rounded-2xl border border-[var(--accent-border)]/70 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--accent-secondary)]">
            {t('quickStart.badge')}
          </span>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">
            {t('quickStart.title')}
          </h2>
        </div>

        <button
          id="quick-start-dismiss-btn"
          type="button"
          onClick={() => setDismissed(true)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <EyeOff className="h-3.5 w-3.5" />
          <span>{t('quickStart.hideBtn')}</span>
        </button>
      </div>

      <div className="grid gap-2.5 md:grid-cols-3">
        {/* Step 1: Choose physical mic */}
        <div
          className={`flex flex-col justify-between gap-2 rounded-xl border p-3 text-xs ${
            step1Done
              ? 'border-[var(--status-success)]/35 bg-[var(--status-success)]/8'
              : 'border-[var(--border-subtle)] bg-[var(--bg-app)]/70'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {step1Done ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-success)]" />
            ) : (
              <Mic className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
            )}
            <div className="min-w-0">
              <p className="font-semibold text-[var(--text-primary)]">
                {t('quickStart.step1Title')}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                {step1Done
                  ? t('quickStart.step1Ok', {
                      name: activeMic?.deviceDesc || activeMic?.name,
                    })
                  : t('quickStart.step1Todo')}
              </p>
            </div>
          </div>

          {!step1Done && (
            <button
              type="button"
              onClick={() => setActivePage('settings')}
              className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent-border)]"
            >
              <Settings className="h-3 w-3 text-[var(--accent-primary)]" />
              <span>{t('quickStart.openSettings')}</span>
            </button>
          )}
        </div>

        {/* Step 2: Enable VoxLab Microphone (VB-CABLE) */}
        <div
          className={`flex flex-col justify-between gap-2 rounded-xl border p-3 text-xs ${
            step2Done
              ? 'border-[var(--status-success)]/35 bg-[var(--status-success)]/8'
              : 'border-[var(--border-subtle)] bg-[var(--bg-app)]/70'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {step2Done ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-success)]" />
            ) : (
              <Cable className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
            )}
            <div className="min-w-0">
              <p className="font-semibold text-[var(--text-primary)]">
                {t('quickStart.step2Title')}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                {step2Done
                  ? t('quickStart.step2Ok')
                  : step2Installed
                    ? t('quickStart.step2Rename')
                    : t('quickStart.step2Install')}
              </p>
            </div>
          </div>

          {!step2Done && (
            <button
              id="quick-start-vbcable-btn"
              type="button"
              onClick={() => openVbCableModal()}
              className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-secondary)] hover:opacity-90"
            >
              <Cable className="h-3 w-3" />
              <span>{t('quickStart.step2Btn')}</span>
            </button>
          )}
        </div>

        {/* Step 3: Select VoxLab Microphone in Steam -> Settings -> Voice */}
        <div
          className={`flex flex-col justify-between gap-2 rounded-xl border p-3 text-xs ${
            steamDone
              ? 'border-[var(--status-success)]/35 bg-[var(--status-success)]/8'
              : 'border-[var(--border-subtle)] bg-[var(--bg-app)]/70'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {steamDone ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-success)]" />
            ) : (
              <Gamepad2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
            )}
            <div className="min-w-0">
              <p className="font-semibold text-[var(--text-primary)]">
                {t('quickStart.step3Title')}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                {t('quickStart.step3Desc')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSteamDone(!steamDone)}
            className={`inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              steamDone
                ? 'border-[var(--status-success)]/45 bg-[var(--status-success)]/15 text-[var(--status-success)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
            }`}
          >
            {steamDone ? <CheckCircle2 className="h-3 w-3" /> : <Circle className="h-3 w-3" />}
            <span>{steamDone ? t('quickStart.step3Done') : t('quickStart.step3MarkDone')}</span>
          </button>
        </div>
      </div>
    </section>
  );
}
