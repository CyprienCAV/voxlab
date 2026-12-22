import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Cable,
  Check,
  Circle,
  Copy,
  Cpu,
  Download,
  Filter,
  Headphones,
  Info,
  Layers,
  Link2,
  Mic,
  MicOff,
  Pause,
  PictureInPicture2,
  Play,
  Power,
  Radio,
  Repeat,
  RotateCcw,
  Save,
  Settings,
  Shield,
  ShieldAlert,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  Waves,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AudioQuickCheck } from '../components/AudioQuickCheck';
import { DspRackEditor } from '../components/DspRackEditor';
import { DualVuMeter } from '../components/DualVuMeter';
import { HelpTip } from '../components/HelpTip';
import { QuickScenesBar } from '../components/QuickScenesBar';
import { QuickStartCard } from '../components/QuickStartCard';
import type { LatencyMode, VoiceActivationMode } from '../lib/tauriBridge';
import { useAppStore } from '../stores/useAppStore';

const PITCH_PRESETS = [-12, -6, 0, 6, 12] as const;

interface CleanMicToggleProps {
  id: string;
  title: string;
  description: string;
  helpTip?: string;
  checked: boolean;
  icon: React.ReactNode;
  badge?: React.ReactNode;
  onChange: (next: boolean) => void;
}

function CleanMicToggle({
  id,
  title,
  description,
  helpTip,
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
          <div className="flex flex-wrap items-center gap-1.5">
            <label
              htmlFor={id}
              className="cursor-pointer text-xs font-semibold text-[var(--text-primary)]"
            >
              {title}
            </label>
            {helpTip && <HelpTip text={helpTip} />}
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
  const loopbackCheck = useAppStore((s) => s.loopbackCheck);
  const presets = useAppStore((s) => s.presets);
  const engineState = useAppStore((s) => s.engineState);
  const params = useAppStore((s) => s.engineParams);
  const telemetry = useAppStore((s) => s.engineTelemetry);
  const isEngineBusy = useAppStore((s) => s.isEngineBusy);
  const engineError = useAppStore((s) => s.engineError);
  const studioNotice = useAppStore((s) => s.studioNotice);
  const editorMode = useAppStore((s) => s.editorMode);
  const setEditorMode = useAppStore((s) => s.setEditorMode);
  const quickStartDismissed = useAppStore((s) => s.quickStartDismissed);
  const quickStartSteamDone = useAppStore((s) => s.quickStartSteamDone);

  const toggleEngine = useAppStore((s) => s.toggleEngine);
  const setBypassHrp = useAppStore((s) => s.setBypassHrp);
  const setMonitorEnabled = useAppStore((s) => s.setMonitorEnabled);
  const setLatencyMode = useAppStore((s) => s.setLatencyMode);
  const setVoiceMode = useAppStore((s) => s.setVoiceMode);
  const setHoldVoiceActive = useAppStore((s) => s.setHoldVoiceActive);
  const setMicMuted = useAppStore((s) => s.setMicMuted);
  const triggerPanicHrp = useAppStore((s) => s.triggerPanicHrp);
  const toggleCompactWindow = useAppStore((s) => s.toggleCompactWindow);
  const updateEngineParams = useAppStore((s) => s.updateEngineParams);
  const updateMicProfile = useAppStore((s) => s.updateMicProfile);
  const resetPitchFormants = useAppStore((s) => s.resetPitchFormants);
  const setMacroValue = useAppStore((s) => s.setMacroValue);
  const saveActivePreset = useAppStore((s) => s.saveActivePreset);
  const activatePreset = useAppStore((s) => s.activatePreset);
  const encodeVoxcode = useAppStore((s) => s.encodeVoxcode);
  const exportVoxpack = useAppStore((s) => s.exportVoxpack);
  const startLoopRecord = useAppStore((s) => s.startLoopRecord);
  const stopLoopRecord = useAppStore((s) => s.stopLoopRecord);
  const setLoopPlayback = useAppStore((s) => s.setLoopPlayback);
  const clearLoop = useAppStore((s) => s.clearLoop);
  const toggleWavRecording = useAppStore((s) => s.toggleWavRecording);
  const clearEngineError = useAppStore((s) => s.clearEngineError);
  const clearStudioNotice = useAppStore((s) => s.clearStudioNotice);
  const setActivePage = useAppStore((s) => s.setActivePage);

  const [showSaveAs, setShowSaveAs] = useState(false);
  const [saveAsName, setSaveAsName] = useState('');
  const [copiedVoxcode, setCopiedVoxcode] = useState(false);

  const isSimpleMode = editorMode === 'simple';
  const inputDevices = devices.filter((d) => d.direction === 'input');
  const activeMicDev =
    inputDevices.find((d) => d.id === config.inputDeviceId) ??
    inputDevices.find((d) => d.isDefault && !d.isVbcable) ??
    inputDevices[0];
  const quickStartAllDone =
    Boolean(activeMicDev) &&
    !(loopbackCheck?.hasLoopbackRisk ?? false) &&
    !activeMicDev?.isVbcable &&
    Boolean(vbCableStatus?.installed && vbCableStatus.isRenamedToVoxlab) &&
    quickStartSteamDone;
  const quickStartVisible = !quickStartDismissed && !quickStartAllDone;

  const isRunning = telemetry.isRunning;
  const bypassHrp = engineState?.bypassHrp ?? telemetry.bypassHrp;
  const monitorEnabled = engineState?.monitorEnabled ?? false;
  const micMuted = engineState?.micMuted ?? telemetry.micMuted;
  const voiceMode: VoiceActivationMode =
    engineState?.voiceMode ?? config.voiceMode ?? 'toggle';
  const holdVoiceActive = engineState?.holdVoiceActive ?? telemetry.holdVoiceActive;
  const latencyMode: LatencyMode =
    engineState?.latencyMode ?? config.latencyMode ?? 'live';
  const activePresetId = engineState?.activePresetId ?? config.activePresetId ?? 'original';
  const activePreset = useMemo(
    () => presets.find((p) => p.id === activePresetId),
    [presets, activePresetId],
  );
  const dspNodes = engineState?.dspNodes ?? [];
  const macros = engineState?.macros ?? [];
  const enabledNodesCount = dspNodes.filter((n) => n.enabled).length;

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

  // Theoretical latency preview when stopped (Live ~43 ms Signalsmith vs Studio ~100 ms)
  const displayedLatencyMs = useMemo(() => {
    if (isRunning && telemetry.latencyMs > 0) {
      return telemetry.latencyMs;
    }
    const hasStretch = dspNodes.some(
      (n) => n.enabled && (n.type === 'pitch_formant' || n.type === 'harmonizer'),
    );
    const hasConv = dspNodes.some((n) => n.enabled && n.type === 'convolver');
    const stretchMs =
      bypassHrp || !hasStretch ? 0 : latencyMode === 'live' ? 43 : 100;
    const convMs = bypassHrp || !hasConv ? 0 : 11;
    const rnnoiseMs = params.rnnoiseEnabled ? 10 : 0;
    return 20 + rnnoiseMs + stretchMs + convMs;
  }, [isRunning, telemetry.latencyMs, dspNodes, bypassHrp, latencyMode, params.rnnoiseEnabled]);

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
  const rackLed = !isRunning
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

  const handleCopyVoxcode = async () => {
    const code = await encodeVoxcode(activePresetId);
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopiedVoxcode(true);
      window.setTimeout(() => setCopiedVoxcode(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleConfirmSaveAs = async () => {
    if (!saveAsName.trim()) return;
    await saveActivePreset(saveAsName.trim());
    setSaveAsName('');
    setShowSaveAs(false);
  };

  const loopStatus = telemetry.loopStatus;
  const loopProgressPct =
    loopStatus === 'recording'
      ? Math.min(100, (telemetry.loopDurationSec / 4.0) * 100)
      : telemetry.loopDurationSec > 0
        ? Math.min(100, (telemetry.loopPositionSec / telemetry.loopDurationSec) * 100)
        : 0;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 pb-4">
      {/* Page Header + Simple/Expert Mode Switch */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {t('studio.title')}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{t('studio.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-1 text-xs">
            <button
              id="studio-mode-simple-btn"
              type="button"
              onClick={() => setEditorMode('simple')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                editorMode === 'simple'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-contrast)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Sliders className="h-3.5 w-3.5" />
              <span>{t('studio.modeSimple')}</span>
            </button>
            <button
              id="studio-mode-expert-btn"
              type="button"
              onClick={() => setEditorMode('expert')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                editorMode === 'expert'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-contrast)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>{t('studio.modeExpert')}</span>
            </button>
          </div>

          <button
            id="studio-compact-window-btn"
            type="button"
            onClick={() => void toggleCompactWindow()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--bg-hover)]"
          >
            <PictureInPicture2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            <span>{t('rpTools.compactBtn')}</span>
          </button>

          <button
            id="studio-open-settings-btn"
            type="button"
            onClick={() => setActivePage('settings')}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
          >
            <Settings className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            <span>{t('studio.health.configureDevices')}</span>
          </button>
        </div>
      </header>

      {/* Dismissible 3-Step Garry's Mod Quick-Start Guide */}
      <QuickStartCard />

      {/* Anti-Larsen Guard & 3-Point Quick Audio Readiness Check */}
      <AudioQuickCheck showSettingsLink showChecklist={!quickStartVisible} />

      {/* Optional Quick RP Scenes Bar */}
      <QuickScenesBar />

      {/* ================================================================= */}
      {/* 1. AUDIO HEALTH BANNER + LIVE / STUDIO LATENCY MODE SWITCH        */}
      {/* ================================================================= */}
      <section className="studio-panel flex flex-col gap-4 rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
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

            {/* Latency Mode Switch (Live vs Studio) */}
            <div className="ml-2 flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)]/80 p-0.5 text-[11px]">
              <button
                id="latency-mode-live-btn"
                type="button"
                onClick={() => void setLatencyMode('live')}
                className={`cursor-pointer rounded-md px-2 py-0.5 font-semibold transition-colors ${
                  latencyMode === 'live'
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-contrast)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t('studio.health.modeLive')}
              </button>
              <button
                id="latency-mode-studio-btn"
                type="button"
                onClick={() => void setLatencyMode('studio')}
                className={`cursor-pointer rounded-md px-2 py-0.5 font-semibold transition-colors ${
                  latencyMode === 'studio'
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-contrast)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t('studio.health.modeStudio')}
              </button>
            </div>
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
          <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/75 px-3 py-2.5">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${micLed}`} />
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {t('studio.health.micNode')}
              </p>
              <p
                className="truncate text-xs font-semibold text-[var(--text-primary)]"
                title={activeMicName}
              >
                {activeMicName}
              </p>
            </div>
          </div>

          <ArrowRight className="mx-auto hidden h-4 w-4 text-[var(--text-muted)] lg:block" />

          <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/75 px-3 py-2.5">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${cleanLed}`} />
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {isSimpleMode ? t('studio.health.cleanMicNodeSimple') : t('studio.health.cleanMicNode')}
              </p>
              <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                {t('studio.health.cleanMicSummary', { count: activeCleanMicStages })}
              </p>
            </div>
          </div>

          <ArrowRight className="mx-auto hidden h-4 w-4 text-[var(--text-muted)] lg:block" />

          <div
            className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 ${
              bypassHrp
                ? 'border-[var(--status-warning)]/40 bg-[var(--status-warning)]/8'
                : 'border-[var(--border-subtle)] bg-[var(--bg-app)]/75'
            }`}
          >
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${rackLed}`} />
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {isSimpleMode ? t('studio.health.rackNodeSimple') : t('studio.health.rackNode')}
              </p>
              <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                {bypassHrp
                  ? t('studio.health.pitchBypassed')
                  : t('studio.health.rackSummary', {
                      count: enabledNodesCount,
                      ms: displayedLatencyMs.toFixed(0),
                    })}
              </p>
            </div>
          </div>

          <ArrowRight className="mx-auto hidden h-4 w-4 text-[var(--text-muted)] lg:block" />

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
      {/* 2. ACTIVE PRESET ACTION BAR                                       */}
      {/* ================================================================= */}
      <section className="studio-panel flex flex-col gap-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="text-xs font-medium text-[var(--text-muted)]">
              {t('studio.activePresetLabel')}:
            </span>
            <select
              id="studio-active-preset-select"
              value={activePresetId}
              onChange={(e) => void activatePreset(e.target.value)}
              className="studio-select min-w-[200px] py-1.5 text-xs font-semibold"
            >
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              id="studio-save-preset-btn"
              type="button"
              onClick={() => void saveActivePreset()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{t('studio.presetActions.save')}</span>
            </button>

            <button
              id="studio-save-as-btn"
              type="button"
              onClick={() => {
                setSaveAsName(activePreset ? `${activePreset.name} Custom` : '');
                setShowSaveAs((v) => !v);
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)]"
            >
              <span>{t('studio.presetActions.saveAs')}</span>
            </button>

            <button
              id="studio-reset-preset-btn"
              type="button"
              onClick={() => void activatePreset(activePresetId)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t('studio.presetActions.reset')}</span>
            </button>

            <button
              id="studio-copy-voxcode-btn"
              type="button"
              title={t('voices.voxcodeTechTip')}
              onClick={() => void handleCopyVoxcode()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)]"
            >
              {copiedVoxcode ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[var(--status-success)]" />
                  <span>{t('studio.presetActions.copiedVoxcode')}</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  <span>{t('studio.presetActions.copyVoxcode')}</span>
                </>
              )}
            </button>

            <button
              id="studio-export-voxpack-btn"
              type="button"
              onClick={() => void exportVoxpack(activePresetId)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)]"
            >
              <Download className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              <span>{t('studio.presetActions.exportVoxpack')}</span>
            </button>
          </div>
        </div>

        {showSaveAs && (
          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
            <input
              type="text"
              value={saveAsName}
              onChange={(e) => setSaveAsName(e.target.value)}
              placeholder={t('studio.presetActions.saveAsPlaceholder')}
              className="studio-input min-w-[220px] flex-1 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={() => void handleConfirmSaveAs()}
              className="cursor-pointer rounded-xl bg-[var(--accent-primary)] px-3.5 py-1.5 text-xs font-bold text-[var(--accent-contrast)]"
            >
              {t('studio.presetActions.confirmSaveAs')}
            </button>
            <button
              type="button"
              onClick={() => setShowSaveAs(false)}
              className="cursor-pointer rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-secondary)]"
            >
              {t('studio.presetActions.cancel')}
            </button>
          </div>
        )}

        {studioNotice && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-xl border border-[var(--status-success)]/40 bg-[var(--status-success)]/12 px-3.5 py-2 text-xs text-[var(--status-success)]"
          >
            <span className="truncate">{studioNotice.message}</span>
            <button
              type="button"
              onClick={clearStudioNotice}
              className="cursor-pointer font-bold opacity-80 hover:opacity-100"
            >
              ×
            </button>
          </div>
        )}
      </section>

      {/* ================================================================= */}
      {/* 3. TRANSPORT + VOICE LAB 4s LOOP TESTER & WAV RECORDER            */}
      {/* ================================================================= */}
      <section className="studio-panel flex flex-col gap-4 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-3">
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

          <button
            id="studio-panic-hrp-btn"
            type="button"
            title={t('rpTools.panicHrpTooltip')}
            onClick={() => void triggerPanicHrp()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--status-danger)]/60 bg-[var(--status-danger)]/15 px-4 py-3 text-xs font-bold text-[var(--status-danger)] transition-colors hover:bg-[var(--status-danger)]/25"
          >
            <ShieldAlert className="h-4 w-4" />
            <span>{t('rpTools.panicHrp')}</span>
          </button>

          <button
            id="studio-bypass-hrp-btn"
            type="button"
            title={t('studio.transport.bypassHrpTip')}
            onClick={() => void setBypassHrp(!bypassHrp)}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold transition-colors ${
              bypassHrp
                ? 'border-[var(--status-warning)] bg-[var(--status-warning)]/20 text-[var(--status-warning)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <Shield className="h-4 w-4" />
            <span>{t('studio.transport.bypassHrp')}</span>
          </button>

          <button
            id="studio-mic-mute-btn"
            type="button"
            onClick={() => void setMicMuted(!micMuted)}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-3 text-xs font-semibold transition-colors ${
              micMuted
                ? 'border-[var(--status-danger)]/60 bg-[var(--status-danger)]/15 text-[var(--status-danger)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
            }`}
          >
            {micMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            <span>{micMuted ? t('rpTools.micMute') : t('rpTools.micLive')}</span>
          </button>

          <div className="flex flex-col gap-1">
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
            <span className="px-1 text-[10px] text-[var(--text-muted)]">
              {t('studio.transport.hearMyselfHint')}
            </span>
          </div>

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

        {/* Optional Voice Activation Mode: Toggle vs Hold-to-Voice */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/65 px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="flex items-center gap-1.5 font-semibold text-[var(--text-secondary)]">
              <Radio className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              <span>{t('rpTools.voiceModeLabel')}:</span>
              <HelpTip text={t('rpTools.holdTechTip')} />
            </span>

            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-0.5 text-[11px]">
              <button
                id="voice-mode-toggle-btn"
                type="button"
                onClick={() => void setVoiceMode('toggle')}
                className={`cursor-pointer rounded-md px-2.5 py-1 font-semibold transition-colors ${
                  voiceMode === 'toggle'
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-contrast)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t('rpTools.modeToggle')}
              </button>
              <button
                id="voice-mode-hold-btn"
                type="button"
                onClick={() => void setVoiceMode('hold_to_voice')}
                className={`cursor-pointer rounded-md px-2.5 py-1 text-left font-semibold transition-colors ${
                  voiceMode === 'hold_to_voice'
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-contrast)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t('rpTools.modeHold')}
              </button>
            </div>
          </div>

          {voiceMode === 'hold_to_voice' && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                id="studio-hold-voice-trigger"
                type="button"
                onMouseDown={() => void setHoldVoiceActive(true)}
                onMouseUp={() => void setHoldVoiceActive(false)}
                onMouseLeave={() => {
                  if (holdVoiceActive) void setHoldVoiceActive(false);
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                  holdVoiceActive
                    ? 'border-[var(--status-success)] bg-[var(--status-success)]/20 text-[var(--status-success)]'
                    : 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-secondary)]'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    holdVoiceActive ? 'bg-[var(--status-success)]' : 'bg-[var(--text-muted)]'
                  }`}
                />
                <span>
                  {holdVoiceActive ? t('rpTools.holdActive') : t('rpTools.holdButton')}
                </span>
              </button>

              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={config.holdVoiceClickSfx}
                  onChange={(e) => void setVoiceMode('hold_to_voice', e.target.checked)}
                  className="accent-[var(--accent-primary)]"
                />
                <span>{t('rpTools.holdClickSfx')}</span>
              </label>
            </div>
          )}
        </div>

        {/* Voice Lab Tools Row: 4s Loop Tester + Quick WAV Recorder */}
        <div className="grid gap-3 border-t border-[var(--border-subtle)] pt-3 lg:grid-cols-12">
          {/* 4-Second Loop Tester */}
          <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-3.5 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Repeat className="h-4 w-4 text-[var(--accent-primary)]" />
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {t('studio.voiceLab.loopTitle')}
                  </span>
                  <span className="rounded-md bg-[var(--bg-panel)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                    {t(`studio.voiceLab.loopStates.${loopStatus}`)} ·{' '}
                    {telemetry.loopDurationSec.toFixed(1)}s / 4.0s
                  </span>
                </div>
                <p className="text-[11px] text-[var(--accent-secondary)]">
                  {t('studio.voiceLab.loopPrivateHint')}
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                {loopStatus === 'recording' ? (
                  <button
                    id="loop-stop-rec-btn"
                    type="button"
                    onClick={() => void stopLoopRecord()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--status-danger)] bg-[var(--status-danger)]/20 px-2.5 py-1 text-xs font-semibold text-[var(--status-danger)]"
                  >
                    <Square className="h-3 w-3" />
                    <span>{t('studio.voiceLab.loopStopRec')}</span>
                  </button>
                ) : (
                  <button
                    id="loop-start-rec-btn"
                    type="button"
                    onClick={() => void startLoopRecord()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                  >
                    <Circle className="h-3 w-3 fill-[var(--status-danger)] text-[var(--status-danger)]" />
                    <span>{t('studio.voiceLab.loopRec')}</span>
                  </button>
                )}

                <button
                  id="loop-play-toggle-btn"
                  type="button"
                  disabled={loopStatus === 'idle' || loopStatus === 'recording'}
                  onClick={() => void setLoopPlayback(loopStatus !== 'playing')}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {loopStatus === 'playing' ? (
                    <>
                      <Pause className="h-3 w-3 text-[var(--accent-primary)]" />
                      <span>{t('studio.voiceLab.loopPause')}</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3 w-3 text-[var(--accent-primary)]" />
                      <span>{t('studio.voiceLab.loopPlay')}</span>
                    </>
                  )}
                </button>

                <button
                  id="loop-clear-btn"
                  type="button"
                  disabled={loopStatus === 'idle'}
                  onClick={() => void clearLoop()}
                  title={t('studio.voiceLab.loopClear')}
                  className="cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              <div
                className={`h-full transition-all ${
                  loopStatus === 'recording'
                    ? 'bg-[var(--status-danger)]'
                    : 'bg-[var(--accent-primary)]'
                }`}
                style={{ width: `${loopProgressPct}%` }}
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={telemetry.loopMuteVirtual}
                onChange={(e) =>
                  void setLoopPlayback(loopStatus === 'playing', e.target.checked)
                }
                className="h-3.5 w-3.5 accent-[var(--accent-primary)]"
              />
              <span>{t('studio.voiceLab.loopMuteVirtual')}</span>
            </label>
          </div>

          {/* Quick WAV Recorder */}
          <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-3.5 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Circle
                  className={`h-3.5 w-3.5 ${
                    telemetry.isRecordingWav
                      ? 'fill-[var(--status-danger)] text-[var(--status-danger)]'
                      : 'text-[var(--accent-primary)]'
                  }`}
                />
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  {t('studio.voiceLab.wavTitle')}
                </span>
              </div>

              <button
                id="wav-record-toggle-btn"
                type="button"
                onClick={() => void toggleWavRecording()}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${
                  telemetry.isRecordingWav
                    ? 'border-[var(--status-danger)] bg-[var(--status-danger)]/20 text-[var(--status-danger)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                }`}
              >
                {telemetry.isRecordingWav ? (
                  <>
                    <Square className="h-3 w-3" />
                    <span>
                      {t('studio.voiceLab.wavStop')} ({telemetry.wavRecordingSec.toFixed(1)}s)
                    </span>
                  </>
                ) : (
                  <>
                    <Circle className="h-3 w-3 fill-[var(--status-danger)] text-[var(--status-danger)]" />
                    <span>{t('studio.voiceLab.wavRec')}</span>
                  </>
                )}
              </button>
            </div>

            <div className="truncate font-mono text-[11px] text-[var(--text-muted)]">
              {engineState?.lastWavPath ? (
                <span title={engineState.lastWavPath}>
                  {t('studio.voiceLab.wavSaved')}{' '}
                  <strong className="text-[var(--text-secondary)]">
                    {engineState.lastWavPath}
                  </strong>
                </span>
              ) : (
                <span>{t('studio.voiceLab.wavIdle')}</span>
              )}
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
      {/* 4. MAIN WORKSPACE: SIMPLE (PITCH + MACROS) OR EXPERT (DSP RACK)   */}
      {/*    ALONGSIDE CLEAN MIC PANEL                                      */}
      {/* ================================================================= */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="flex flex-col gap-5 lg:col-span-7">
          {editorMode === 'simple' ? (
            <>
              {/* Macro Sliders (1-3 voice macros) */}
              <section className="studio-panel flex flex-col gap-3.5 rounded-2xl p-5">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
                    <Sparkles className="h-4 w-4 text-[var(--accent-primary)]" />
                    <span>{t('studio.macros.title')}</span>
                  </h2>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    {t('studio.macros.subtitle')}
                  </p>
                </div>

                {macros.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-app)]/50 px-3.5 py-3 text-xs text-[var(--text-muted)]">
                    {t('studio.macros.empty')}
                  </p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {macros.map((mac) => (
                      <div
                        key={mac.id}
                        className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-3.5"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[var(--text-primary)]">
                            {mac.label}
                          </span>
                          <span className="font-mono font-bold text-[var(--accent-secondary)]">
                            {Math.round(mac.value * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.01}
                          value={mac.value}
                          onChange={(e) =>
                            void setMacroValue(mac.id, Number(e.target.value))
                          }
                          className="studio-slider"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Hero Custom Pitch & Formants */}
              <section className="studio-panel flex flex-col gap-5 rounded-2xl p-5">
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

                <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <label
                        htmlFor="slider-pitch-semitones"
                        className="text-sm font-semibold text-[var(--text-primary)]"
                      >
                        {t('studio.pitch.pitchLabel')}
                      </label>
                      <HelpTip text={t('studio.pitch.pitchTip')} />
                    </div>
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

                <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <label
                        htmlFor="slider-formant-semitones"
                        className="text-sm font-semibold text-[var(--text-primary)]"
                      >
                        {t('studio.pitch.formantLabel')}
                      </label>
                      <HelpTip text={t('studio.pitch.formantTip')} />
                    </div>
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

                <CleanMicToggle
                  id="toggle-preserve-formants"
                  title={t('studio.pitch.preserveFormants')}
                  description={t('studio.pitch.preserveFormantsDesc')}
                  helpTip={t('studio.pitch.preserveFormantsTip')}
                  checked={params.preserveFormants}
                  icon={<Link2 className="h-4 w-4" />}
                  onChange={(next) => void updateEngineParams({ preserveFormants: next })}
                />
              </section>
            </>
          ) : (
            <DspRackEditor />
          )}
        </div>

        {/* CLEAN MIC PANEL (5 cols) */}
        <section className="studio-panel flex flex-col gap-4 rounded-2xl p-5 lg:col-span-5">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
              <Mic className="h-4 w-4 text-[var(--accent-primary)]" />
              <span>
                {editorMode === 'simple'
                  ? t('studio.cleanMic.titleSimple')
                  : t('studio.cleanMic.title')}
              </span>
              {editorMode === 'simple' && <HelpTip text={t('studio.cleanMic.techTip')} />}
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

          <CleanMicToggle
            id="toggle-hpf"
            title={
              editorMode === 'simple'
                ? t('studio.cleanMic.hpf.title')
                : t('studio.cleanMic.hpf.titleExpert')
            }
            description={t('studio.cleanMic.hpf.desc')}
            helpTip={editorMode === 'simple' ? t('studio.cleanMic.hpf.techTip') : undefined}
            checked={params.hpfEnabled}
            icon={<Filter className="h-4 w-4" />}
            onChange={(next) => void updateMicProfile({ hpfEnabled: next })}
          />

          <CleanMicToggle
            id="toggle-rnnoise"
            title={
              editorMode === 'simple'
                ? t('studio.cleanMic.rnnoise.titleSimple')
                : t('studio.cleanMic.rnnoise.title')
            }
            description={t('studio.cleanMic.rnnoise.desc')}
            helpTip={editorMode === 'simple' ? t('studio.cleanMic.rnnoise.techTip') : undefined}
            checked={params.rnnoiseEnabled}
            icon={<Sparkles className="h-4 w-4" />}
            onChange={(next) => void updateMicProfile({ rnnoiseEnabled: next })}
          />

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
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <label
                      htmlFor="toggle-noise-gate"
                      className="cursor-pointer text-xs font-semibold text-[var(--text-primary)]"
                    >
                      {editorMode === 'simple'
                        ? t('studio.cleanMic.gate.titleSimple')
                        : t('studio.cleanMic.gate.title')}
                    </label>
                    {editorMode === 'simple' && (
                      <HelpTip text={t('studio.cleanMic.gate.techTip')} />
                    )}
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
                  {editorMode === 'simple'
                    ? t('studio.cleanMic.gate.thresholdSimple')
                    : t('studio.cleanMic.gate.threshold')}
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

          <CleanMicToggle
            id="toggle-limiter"
            title={
              editorMode === 'simple'
                ? t('studio.cleanMic.limiter.title')
                : t('studio.cleanMic.limiter.titleExpert')
            }
            description={t('studio.cleanMic.limiter.desc')}
            helpTip={editorMode === 'simple' ? t('studio.cleanMic.limiter.techTip') : undefined}
            checked={params.limiterEnabled}
            icon={<Shield className="h-4 w-4" />}
            onChange={(next) => void updateMicProfile({ limiterEnabled: next })}
          />
        </section>
      </div>

      {/* 5. Dual Real-Time Canvas VU Meter */}
      <DualVuMeter />
    </div>
  );
}
