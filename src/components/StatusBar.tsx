import { Activity, Cable, Cpu, HardDrive, Pause, Sparkles, Zap } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../stores/useAppStore';

export function StatusBar() {
  const { t } = useTranslation();
  const vbCableStatus = useAppStore((s) => s.vbCableStatus);
  const appInfo = useAppStore((s) => s.appInfo);
  const config = useAppStore((s) => s.config);
  const isTauri = useAppStore((s) => s.isTauri);
  const isWindowActive = useAppStore((s) => s.isWindowActive);
  const telemetry = useAppStore((s) => s.engineTelemetry);
  const setActivePage = useAppStore((s) => s.setActivePage);

  // Live Engine status pill
  let engineLabel = t('statusBar.engineOff');
  let engineDotClass = 'bg-[var(--text-muted)]';
  if (telemetry.isRunning && telemetry.bypassHrp) {
    engineLabel = t('statusBar.engineBypass', { ms: telemetry.latencyMs.toFixed(0) });
    engineDotClass = 'bg-[var(--status-warning)]';
  } else if (telemetry.isRunning) {
    engineLabel = t('statusBar.engineOn', { ms: telemetry.latencyMs.toFixed(0) });
    engineDotClass = 'bg-[var(--status-success)]';
  }

  // VB-CABLE status pill
  let vbLabel = t('statusBar.vbcableMissing');
  let vbDotClass = 'bg-[var(--status-danger)]';

  if (vbCableStatus && !vbCableStatus.platformSupported) {
    vbLabel = t('statusBar.vbcableUnsupported');
    vbDotClass = 'bg-[var(--text-muted)]';
  } else if (vbCableStatus?.installed && vbCableStatus.isRenamedToVoxlab) {
    vbLabel = t('statusBar.vbcableReady');
    vbDotClass = 'bg-[var(--status-success)]';
  } else if (vbCableStatus?.installed && vbCableStatus.bothEndpointsActive) {
    vbLabel = t('statusBar.vbcableDefault');
    vbDotClass = 'bg-[var(--status-warning)]';
  } else if (vbCableStatus?.installed) {
    vbLabel = t('statusBar.vbcablePartial');
    vbDotClass = 'bg-[var(--status-warning)]';
  }

  // Animation / Performance badge
  let perfLabel = t('statusBar.animStatic');
  let PerfIcon = Cpu;
  if (config.potatoMode) {
    perfLabel = t('statusBar.animPotato');
    PerfIcon = Zap;
  } else if (config.animatedTheme && isWindowActive) {
    perfLabel = t('statusBar.animActive');
    PerfIcon = Sparkles;
  } else if (config.animatedTheme && !isWindowActive) {
    perfLabel = t('statusBar.animPaused');
    PerfIcon = Pause;
  }

  return (
    <footer className="relative z-10 flex h-9 shrink-0 items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/95 px-4 text-xs text-[var(--text-secondary)]">
      <div className="flex items-center gap-2.5 overflow-hidden">
        {/* Live Engine Status */}
        <button
          id="status-engine-btn"
          type="button"
          onClick={() => setActivePage('studio')}
          className="flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <span className={`h-2 w-2 rounded-full ${engineDotClass}`} />
          <Activity className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          <span className="truncate font-medium">{engineLabel}</span>
        </button>

        <span className="h-3.5 w-px bg-[var(--border-subtle)]" aria-hidden="true" />

        {/* Clickable VB-CABLE status */}
        <button
          id="status-vbcable-btn"
          type="button"
          onClick={() => setActivePage('settings')}
          className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          title={t('settings.vbcable.title')}
        >
          <span className={`h-2 w-2 rounded-full ${vbDotClass}`} />
          <Cable className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          <span className="truncate font-medium">{vbLabel}</span>
        </button>

        <span className="hidden h-3.5 w-px bg-[var(--border-subtle)] md:inline-block" aria-hidden="true" />

        {/* Portable Mode Indicator */}
        <div
          className="hidden items-center gap-1.5 text-[var(--text-secondary)] md:flex"
          title={appInfo?.configPath ?? ''}
        >
          <HardDrive className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          <span>
            {appInfo?.isPortable ? t('statusBar.portableOn') : t('statusBar.portableOff')}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5 rounded-md bg-[var(--bg-panel)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">
          <PerfIcon className="h-3 w-3 text-[var(--accent-primary)]" />
          <span>{perfLabel}</span>
        </div>

        <span className="h-3.5 w-px bg-[var(--border-subtle)]" aria-hidden="true" />

        <span className="font-mono text-[11px] text-[var(--text-muted)]">
          {isTauri ? t('statusBar.engineNative') : t('statusBar.engineWeb')} · v
          {appInfo?.version ?? '1.0.0'}
        </span>
      </div>
    </footer>
  );
}
