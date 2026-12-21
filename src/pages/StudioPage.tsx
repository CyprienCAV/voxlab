import { useMemo } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Cable,
  Cpu,
  Filter,
  Headphones,
  Info,
  Link2,
  Mic,
  Power,
  RotateCcw,
  Settings,
  Shield,
  ShieldAlert,
  Sliders,
  Sparkles,
  Volume2,
  Waves,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DualVuMeter } from '../components/DualVuMeter';
import { useAppStore } from '../stores/useAppStore';

const PITCH_PRESETS = [-12, -6, 0, 6, 12] as const;

interface CleanMicToggleProps {
  id: string;
  title: string;
  description: string;
  checked: boolean;
  icon: React.ReactNode;
  badge?: React.ReactNode;
  onChange: (next: boolean) => void;
}

function CleanMicToggle({
  id,
  title,
  description,
  checked,
  icon,
  badge,
  onChange,
}: CleanMicToggleProps) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-3.5">
      <div className="flex items-start gap-3">
        <div
          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
            checked
              ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
              : 'bg-[var(--bg-elevated)] text-[var(--text-muted)]'
          }`}
        >
          {icon}
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor={id}
              className="cursor-pointer text-xs font-semibold text-[var(--text-primary)]"
            >
              {title}
            </label>
            {badge}
          </div>
          <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            {description}
          </p>
        </div>
      </div>

      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative mt-1 inline-flex h-5.5 w-10 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
          checked
            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]'
            : 'border-[var(--border-strong)] bg-[var(--bg-elevated)]'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 transform rounded-full shadow-sm transition-transform ${
            checked
              ? 'translate-x-5 bg-[var(--accent-contrast)]'
              : 'translate-x-1 bg-[var(--text-secondary)]'
          }`}
        />
      </button>
    </div>
  );
}

function formatSigned(value: number, suffix: string): string {
  const rounded = Math.abs(value) < 0.05 ? 0 : value;
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded.toFixed(1)} ${suffix}`;
}

export function StudioPage() {
  const { t } = useTranslation();

  const config = useAppStore((s) => s.config);
  const devices = useAppStore((s) => s.devices);
  const vbCableStatus = useAppStore((s) => s.vbCableStatus);
  const engineState = useAppStore((s) => s.engineState);
  const params = useAppStore((s) => s.engineParams);
  const telemetry = useAppStore((s) => s.engineTelemetry);
  const isEngineBusy = useAppStore((s) => s.isEngineBusy);
  const engineError = useAppStore((s) => s.engineError);

  const toggleEngine = useAppStore((s) => s.toggleEngine);
  const setBypassHrp = useAppStore((s) => s.setBypassHrp);
  const setMonitorEnabled = useAppStore((s) => s.setMonitorEnabled);
  const updateEngineParams = useAppStore((s) => s.updateEngineParams);
  const updateMicProfile = useAppStore((s) => s.updateMicProfile);
  const resetPitchFormants = useAppStore((s) => s.resetPitchFormants);
  const clearEngineError = useAppStore((s) => s.clearEngineError);
  const setActivePage = useAppStore((s) => s.setActivePage);

  const isRunning = telemetry.isRunning;
  const bypassHrp = engineState?.bypassHrp ?? telemetry.bypassHrp;
  const monitorEnabled = engineState?.monitorEnabled ?? false;

  // Resolve friendly microphone & VB-CABLE display names
  const activeMicName = useMemo(() => {
    if (engineState?.activeInputName) return engineState.activeInputName;
    const found = devices.find(
      (d) => d.direction === 'input' && d.id === config.inputDeviceId,
    );
    if (found) return found.deviceDesc || found.name;
    const def = devices.find((d) => d.direction === 'input' && d.isDefault && !d.isVbcable);
    return def ? def.deviceDesc || def.name : t('studio.health.micDefault');
  }, [engineState?.activeInputName, devices, config.inputDeviceId, t]);

  const activeVbCableName = useMemo(() => {
    if (vbCableStatus?.captureDeviceDesc) return vbCableStatus.captureDeviceDesc;
    if (vbCableStatus?.captureDeviceName) return vbCableStatus.captureDeviceName;
    if (engineState?.activeVirtualName) return engineState.activeVirtualName;
    return t('studio.health.vbcableFallback');
  }, [vbCableStatus, engineState?.activeVirtualName, t]);

  const activeCleanMicStages = useMemo(() => {
    let count = 0;
    if (params.hpfEnabled) count += 1;
    if (params.rnnoiseEnabled) count += 1;
    if (params.gateEnabled) count += 1;
    if (params.limiterEnabled) count += 1;
    return count;
  }, [params.hpfEnabled, params.rnnoiseEnabled, params.gateEnabled, params.limiterEnabled]);

  // Theoretical latency preview when stopped (~100 ms Signalsmith + 10 ms RNNoise + ~20 ms WASAPI)
  const displayedLatencyMs = useMemo(() => {
    if (isRunning && telemetry.latencyMs > 0) {
      return telemetry.latencyMs;
    }
    const algoMs = (params.rnnoiseEnabled ? 10 : 0) + (bypassHrp ? 0 : 100);
    return algoMs + 20;
  }, [isRunning, telemetry.latencyMs, params.rnnoiseEnabled, bypassHrp]);

  const cpuColorClass =
    telemetry.dspCpuPercent > 70
      ? 'text-[var(--status-danger)]'
      : telemetry.dspCpuPercent > 35
        ? 'text-[var(--status-warning)]'
        : 'text-[var(--status-success)]';

  const micLed = isRunning ? 'bg-[var(--status-success)]' : 'bg-[var(--text-muted)]';
  const cleanLed = !isRunning
    ? 'bg-[var(--text-muted)]'
    : params.gateEnabled && !telemetry.gateOpen
      ? 'bg-[var(--status-warning)]'
      : 'bg-[var(--status-success)]';
  const pitchLed = !isRunning
    ? 'bg-[var(--text-muted)]'
    : bypassHrp
      ? 'bg-[var(--status-warning)]'
      : 'bg-[var(--status-success)]';
  const vbLed =
    vbCableStatus && !vbCableStatus.platformSupported
      ? 'bg-[var(--text-muted)]'
      : !vbCableStatus?.installed
        ? 'bg-[var(--status-danger)]'
        : vbCableStatus.isRenamedToVoxlab
          ? 'bg-[var(--status-success)]'
          : 'bg-[var(--status-warning)]';

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 pb-4">
      {/* Page Header */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {t('studio.title')}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{t('studio.subtitle')}</p>
        </div>

        <button
          id="studio-open-settings-btn"
          type="button"
          onClick={() => setActivePage('settings')}
          className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
        >
          <Settings className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
          <span>{t('studio.health.configureDevices')}</span>
        </button>
      </header>

      {/* ================================================================= */}
      {/* 1. AUDIO HEALTH BANNER (SCHÉMA PIPELINE + CPU + LATENCE + XRUNS)   */}
      {/* ================================================================= */}
      <section className="studio-panel flex flex-col gap-4 rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-[var(--accent-primary)]" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              {t('studio.health.title')}
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                isRunning && bypassHrp
                  ? 'bg-[var(--status-warning)]/15 text-[var(--status-warning)]'
                  : isRunning
                    ? 'bg-[var(--status-success)]/15 text-[var(--status-success)]'
                    : 'bg-[var(--bg-elevated)] text-[var(--text-muted)]'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isRunning && bypassHrp
                    ? 'bg-[var(--status-warning)]'
                    : isRunning
                      ? 'bg-[var(--status-success)]'
                      : 'bg-[var(--text-muted)]'
                }`}
              />
              {isRunning && bypassHrp
                ? t('studio.health.statusBypass')
                : isRunning
                  ? t('studio.health.statusRunning')
                  : t('studio.health.statusStopped')}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
            <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">
              {t('studio.health.rateLabel')}
            </span>
            <span className="text-[var(--text-secondary)]">
              {t('studio.health.latencyLabel')}:{' '}
              <strong className="text-[var(--text-primary)]">
                {displayedLatencyMs.toFixed(0)} ms
              </strong>
            </span>
            <span className="text-[var(--text-secondary)]">
              {t('studio.health.cpuLabel')}:{' '}
              <strong className={isRunning ? cpuColorClass : 'text-[var(--text-muted)]'}>
                {telemetry.dspCpuPercent.toFixed(1)}%
              </strong>
            </span>
            <span className="text-[var(--text-secondary)]">
              {t('studio.health.xrunsLabel')}:{' '}
              <strong
                className={
                  telemetry.xruns > 0
                    ? 'text-[var(--status-danger)]'
                    : 'text-[var(--text-primary)]'
                }
              >
                {telemetry.xruns}
              </strong>
            </span>
          </div>
        </div>

        {/* Horizontal Signal Flow Schematic */}
        <div className="grid items-center gap-2 lg:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr]">
          {/* Stage 1: Mic */}
          <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/75 px-3 py-2.5">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${micLed}`} />
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {t('studio.health.micNode')}
              </p>
              <p className="truncate text-xs font-semibold text-[var(--text-primary)]" title={activeMicName}>
                {activeMicName}
              </p>
            </div>
          </div>

          <ArrowRight className="mx-auto hidden h-4 w-4 text-[var(--text-muted)] lg:block" />

          {/* Stage 2: Clean Mic */}
          <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/75 px-3 py-2.5">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${cleanLed}`} />
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {t('studio.health.cleanMicNode')}
              </p>
              <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                {t('studio.health.cleanMicSummary', { count: activeCleanMicStages })}
              </p>
            </div>
          </div>

          <ArrowRight className="mx-auto hidden h-4 w-4 text-[var(--text-muted)] lg:block" />

          {/* Stage 3: Pitch & Formants */}
          <div
            className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 ${
              bypassHrp
                ? 'border-[var(--status-warning)]/40 bg-[var(--status-warning)]/8'
                : 'border-[var(--border-subtle)] bg-[var(--bg-app)]/75'
            }`}
          >
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${pitchLed}`} />
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {t('studio.health.pitchNode')}
              </p>
              <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                {bypassHrp
                  ? t('studio.health.pitchBypassed')
                  : `${formatSigned(params.pitchSemitones, 'st')} · ${displayedLatencyMs.toFixed(0)} ms`}
              </p>
            </div>
          </div>

          <ArrowRight className="mx-auto hidden h-4 w-4 text-[var(--text-muted)] lg:block" />

          {/* Stage 4: VB-CABLE Output */}
          <button
            type="button"
            onClick={() => setActivePage('settings')}
            className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/75 px-3 py-2.5 text-left transition-colors hover:border-[var(--border-strong)]"
          >
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${vbLed}`} />
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {t('studio.health.vbcableNode')}
              </p>
              <p
                className="truncate text-xs font-semibold text-[var(--text-primary)]"
                title={activeVbCableName}
              >
                {activeVbCableName}
              </p>
            </div>
          </button>
        </div>
      </section>

      {/* ================================================================= */}
      {/* 2. MAIN TRANSPORT CONTROLS (POWER + BYPASS HRP + HEAR MYSELF)     */}
      {/* ================================================================= */}
      <section className="studio-panel flex flex-col gap-4 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-3">
          {/* Primary Power Button */}
          <button
            id="studio-engine-power-btn"
            type="button"
            disabled={isEngineBusy}
            onClick={() => void toggleEngine()}
            className={`inline-flex cursor-pointer items-center gap-2.5 rounded-xl px-5 py-3 text-sm font-bold shadow-sm transition-all disabled:cursor-wait disabled:opacity-60 ${
              isRunning
                ? 'border border-[var(--status-danger)]/50 bg-[var(--status-danger)]/15 text-[var(--status-danger)] hover:bg-[var(--status-danger)]/25'
                : 'bg-[var(--accent-primary)] text-[var(--accent-contrast)] hover:opacity-90'
            }`}
          >
            <Power className="h-4 w-4" />
            <span>
              {isEngineBusy
                ? isRunning
                  ? t('studio.transport.stopping')
                  : t('studio.transport.starting')
                : isRunning
                  ? t('studio.transport.stopEngine')
                  : t('studio.transport.startEngine')}
            </span>
          </button>

          {/* Quick Bypass HRP */}
          <button
            id="studio-bypass-hrp-btn"
            type="button"
            onClick={() => void setBypassHrp(!bypassHrp)}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold transition-colors ${
              bypassHrp
                ? 'border-[var(--status-warning)] bg-[var(--status-warning)]/20 text-[var(--status-warning)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <ShieldAlert className="h-4 w-4" />
            <span>{t('studio.transport.bypassHrp')}</span>
          </button>

          {/* Hear Myself (Monitor Toggle) */}
          <button
            id="studio-hear-myself-btn"
            type="button"
            onClick={() => void setMonitorEnabled(!monitorEnabled)}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold transition-colors ${
              monitorEnabled
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Headphones
              className={`h-4 w-4 ${
                monitorEnabled ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'
              }`}
            />
            <span>{t('studio.transport.hearMyself')}</span>
          </button>

          {/* Volume Sliders */}
          <div className="ml-auto grid min-w-[260px] flex-1 grid-cols-1 gap-3 sm:grid-cols-2 lg:max-w-md">
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="flex items-center gap-1 font-medium text-[var(--text-secondary)]">
                  <Headphones className="h-3 w-3 text-[var(--accent-primary)]" />
                  {t('studio.transport.monitorVolume')}
                </span>
                <span className="font-mono font-semibold text-[var(--text-primary)]">
                  {Math.round(params.monitorVolume * 100)}%
                </span>
              </div>
              <input
                id="slider-monitor-volume"
                type="range"
                min={0}
                max={1.5}
                step={0.05}
                value={params.monitorVolume}
                onChange={(e) =>
                  void setMonitorEnabled(monitorEnabled, Number(e.target.value))
                }
                className="studio-slider"
              />
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="flex items-center gap-1 font-medium text-[var(--text-secondary)]">
                  <Cable className="h-3 w-3 text-[var(--accent-primary)]" />
                  {t('studio.transport.masterVolume')}
                </span>
                <span className="font-mono font-semibold text-[var(--text-primary)]">
                  {Math.round(params.masterVolume * 100)}%
                </span>
              </div>
              <input
                id="slider-master-volume"
                type="range"
                min={0}
                max={1.5}
                step={0.05}
                value={params.masterVolume}
                onChange={(e) =>
                  void updateEngineParams({ masterVolume: Number(e.target.value) })
                }
                className="studio-slider"
              />
            </div>
          </div>
        </div>

        {/* Engine Errors / Warnings */}
        {engineError && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-xl border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 px-3.5 py-2.5 text-xs text-[var(--status-danger)]"
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{engineError}</span>
            </span>
            <button
              type="button"
              onClick={clearEngineError}
              className="cursor-pointer font-bold opacity-80 hover:opacity-100"
            >
              ×
            </button>
          </div>
        )}

        {engineState?.monitorWarning && (
          <div className="flex items-center gap-2 rounded-xl border border-[var(--status-warning)]/35 bg-[var(--status-warning)]/10 px-3.5 py-2 text-xs text-[var(--status-warning)]">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{engineState.monitorWarning}</span>
          </div>
        )}

        {engineState && !engineState.platformSupported && (
          <div className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 px-3.5 py-2 text-xs text-[var(--text-secondary)]">
            <Info className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
            <span>{t('studio.transport.nonWindowsNotice')}</span>
          </div>
        )}
      </section>

      {/* ================================================================= */}
      {/* 3. HERO CUSTOM PITCH & FORMANTS  +  CLEAN MIC PANEL               */}
      {/* ================================================================= */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* HERO: Custom Pitch & Formants (7 cols) */}
        <section className="studio-panel flex flex-col gap-5 rounded-2xl p-5 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
                <Sliders className="h-4 w-4 text-[var(--accent-primary)]" />
                <span>{t('studio.pitch.title')}</span>
              </h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {t('studio.pitch.subtitle')}
              </p>
            </div>

            <button
              id="studio-pitch-reset-btn"
              type="button"
              onClick={() => void resetPitchFormants()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
            >
              <RotateCcw className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              <span>{t('studio.pitch.reset')}</span>
            </button>
          </div>

          {bypassHrp && (
            <div className="flex items-center gap-2 rounded-xl border border-[var(--status-warning)]/40 bg-[var(--status-warning)]/12 px-3.5 py-2.5 text-xs text-[var(--status-warning)]">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{t('studio.pitch.bypassNotice')}</span>
            </div>
          )}

          {/* Pitch Slider (-24.0 to +24.0, step 0.1) */}
          <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-4">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="slider-pitch-semitones"
                className="text-sm font-semibold text-[var(--text-primary)]"
              >
                {t('studio.pitch.pitchLabel')}
              </label>
              <span className="rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 font-mono text-sm font-bold text-[var(--accent-secondary)]">
                {formatSigned(params.pitchSemitones, t('studio.pitch.semitonesUnit'))}
              </span>
            </div>

            <input
              id="slider-pitch-semitones"
              type="range"
              min={-24}
              max={24}
              step={0.1}
              value={params.pitchSemitones}
              onChange={(e) =>
                void updateEngineParams({ pitchSemitones: Number(e.target.value) })
              }
              className="studio-slider"
            />

            <div className="flex items-center justify-between font-mono text-[10px] text-[var(--text-muted)]">
              <span>-24.0</span>
              <span>-12.0</span>
              <span>0.0</span>
              <span>+12.0</span>
              <span>+24.0</span>
            </div>

            {/* Quick Semitone Buttons */}
            <div className="mt-1 grid grid-cols-5 gap-2">
              {PITCH_PRESETS.map((preset) => {
                const isSelected = Math.abs(params.pitchSemitones - preset) < 0.05;
                return (
                  <button
                    key={preset}
                    id={`pitch-preset-${preset}`}
                    type="button"
                    onClick={() => void updateEngineParams({ pitchSemitones: preset })}
                    className={`cursor-pointer rounded-lg border py-1.5 font-mono text-xs font-semibold transition-colors ${
                      isSelected
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-contrast)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {preset > 0 ? `+${preset}` : preset}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Formants Slider (-12.0 to +12.0, step 0.1) */}
          <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-4">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="slider-formant-semitones"
                className="text-sm font-semibold text-[var(--text-primary)]"
              >
                {t('studio.pitch.formantLabel')}
              </label>
              <span className="rounded-lg bg-[var(--bg-elevated)] px-2.5 py-1 font-mono text-sm font-bold text-[var(--text-primary)]">
                {formatSigned(params.formantSemitones, t('studio.pitch.semitonesUnit'))}
              </span>
            </div>

            <input
              id="slider-formant-semitones"
              type="range"
              min={-12}
              max={12}
              step={0.1}
              value={params.formantSemitones}
              onChange={(e) =>
                void updateEngineParams({ formantSemitones: Number(e.target.value) })
              }
              className="studio-slider"
            />

            <div className="flex items-center justify-between font-mono text-[10px] text-[var(--text-muted)]">
              <span>-12.0</span>
              <span>-6.0</span>
              <span>0.0</span>
              <span>+6.0</span>
              <span>+12.0</span>
            </div>
          </div>

          {/* Preserve Formants Toggle */}
          <CleanMicToggle
            id="toggle-preserve-formants"
            title={t('studio.pitch.preserveFormants')}
            description={t('studio.pitch.preserveFormantsDesc')}
            checked={params.preserveFormants}
            icon={<Link2 className="h-4 w-4" />}
            onChange={(next) => void updateEngineParams({ preserveFormants: next })}
          />
        </section>

        {/* CLEAN MIC PANEL (5 cols) */}
        <section className="studio-panel flex flex-col gap-4 rounded-2xl p-5 lg:col-span-5">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
              <Mic className="h-4 w-4 text-[var(--accent-primary)]" />
              <span>{t('studio.cleanMic.title')}</span>
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {t('studio.cleanMic.subtitle')}
            </p>
            <p className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-secondary)]">
              <Mic className="h-3 w-3 shrink-0" />
              <span className="truncate">
                {t('studio.cleanMic.savedForMic', { mic: activeMicName })}
              </span>
            </p>
          </div>

          {/* Input Gain (-12 dB to +24 dB) */}
          <div className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-3.5">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="slider-input-gain"
                className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]"
              >
                <Volume2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                <span>{t('studio.cleanMic.inputGain')}</span>
              </label>
              <span className="font-mono font-bold text-[var(--accent-secondary)]">
                {formatSigned(params.inputGainDb, 'dB')}
              </span>
            </div>
            <input
              id="slider-input-gain"
              type="range"
              min={-12}
              max={24}
              step={0.5}
              value={params.inputGainDb}
              onChange={(e) =>
                void updateMicProfile({ inputGainDb: Number(e.target.value) })
              }
              className="studio-slider"
            />
            <div className="flex items-center justify-between font-mono text-[10px] text-[var(--text-muted)]">
              <span>-12 dB</span>
              <span>0 dB</span>
              <span>+12 dB</span>
              <span>+24 dB</span>
            </div>
          </div>

          {/* HPF 80 Hz */}
          <CleanMicToggle
            id="toggle-hpf"
            title={t('studio.cleanMic.hpf.title')}
            description={t('studio.cleanMic.hpf.desc')}
            checked={params.hpfEnabled}
            icon={<Filter className="h-4 w-4" />}
            onChange={(next) => void updateMicProfile({ hpfEnabled: next })}
          />

          {/* RNNoise AI CPU */}
          <CleanMicToggle
            id="toggle-rnnoise"
            title={t('studio.cleanMic.rnnoise.title')}
            description={t('studio.cleanMic.rnnoise.desc')}
            checked={params.rnnoiseEnabled}
            icon={<Sparkles className="h-4 w-4" />}
            onChange={(next) => void updateMicProfile({ rnnoiseEnabled: next })}
          />

          {/* Noise Gate + Threshold + Live Open/Closed LED */}
          <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                    params.gateEnabled
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                      : 'bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                  }`}
                >
                  <Waves className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      htmlFor="toggle-noise-gate"
                      className="cursor-pointer text-xs font-semibold text-[var(--text-primary)]"
                    >
                      {t('studio.cleanMic.gate.title')}
                    </label>
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                        !params.gateEnabled
                          ? 'bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                          : telemetry.gateOpen && isRunning
                            ? 'bg-[var(--status-success)]/15 text-[var(--status-success)]'
                            : 'bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          params.gateEnabled && telemetry.gateOpen && isRunning
                            ? 'bg-[var(--status-success)]'
                            : 'bg-[var(--text-muted)]'
                        }`}
                      />
                      {params.gateEnabled && telemetry.gateOpen && isRunning
                        ? t('studio.cleanMic.gate.open')
                        : t('studio.cleanMic.gate.closed')}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    {t('studio.cleanMic.gate.desc')}
                  </p>
                </div>
              </div>

              <button
                id="toggle-noise-gate"
                type="button"
                role="switch"
                aria-checked={params.gateEnabled}
                onClick={() => void updateMicProfile({ gateEnabled: !params.gateEnabled })}
                className={`relative mt-1 inline-flex h-5.5 w-10 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                  params.gateEnabled
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]'
                    : 'border-[var(--border-strong)] bg-[var(--bg-elevated)]'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full shadow-sm transition-transform ${
                    params.gateEnabled
                      ? 'translate-x-5 bg-[var(--accent-contrast)]'
                      : 'translate-x-1 bg-[var(--text-secondary)]'
                  }`}
                />
              </button>
            </div>

            <div className="flex flex-col gap-1.5 border-t border-[var(--border-subtle)] pt-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[var(--text-secondary)]">
                  {t('studio.cleanMic.gate.threshold')}
                </span>
                <span className="font-mono font-semibold text-[var(--text-primary)]">
                  {params.gateThresholdDb.toFixed(0)} dB
                </span>
              </div>
              <input
                id="slider-gate-threshold"
                type="range"
                min={-60}
                max={-15}
                step={1}
                disabled={!params.gateEnabled}
                value={params.gateThresholdDb}
                onChange={(e) =>
                  void updateMicProfile({ gateThresholdDb: Number(e.target.value) })
                }
                className="studio-slider"
              />
            </div>
          </div>

          {/* Safety Limiter -1.0 dBFS */}
          <CleanMicToggle
            id="toggle-limiter"
            title={t('studio.cleanMic.limiter.title')}
            description={t('studio.cleanMic.limiter.desc')}
            checked={params.limiterEnabled}
            icon={<Shield className="h-4 w-4" />}
            onChange={(next) => void updateMicProfile({ limiterEnabled: next })}
          />
        </section>
      </div>

      {/* ================================================================= */}
      {/* 4. DUAL CANVAS VU METER (RAW INPUT vs PROCESSED OUTPUT)           */}
      {/* ================================================================= */}
      <DualVuMeter />
    </div>
  );
}
