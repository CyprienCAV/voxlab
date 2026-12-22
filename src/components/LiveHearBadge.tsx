import { useMemo } from 'react';
import {
  AudioLines,
  Headphones,
  Mic,
  MicOff,
  Repeat,
  Shield,
  Sparkles,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../stores/useAppStore';

/**
 * Permanent high-contrast top bar answering the #1 in-game question at a glance:
 * "What do other players currently hear?"
 */
export function LiveHearBadge() {
  const { t } = useTranslation();

  const config = useAppStore((s) => s.config);
  const presets = useAppStore((s) => s.presets);
  const engineState = useAppStore((s) => s.engineState);
  const telemetry = useAppStore((s) => s.engineTelemetry);
  const setBypassHrp = useAppStore((s) => s.setBypassHrp);
  const setMicMuted = useAppStore((s) => s.setMicMuted);
  const setActivePage = useAppStore((s) => s.setActivePage);

  const isRunning = telemetry.isRunning;
  const bypassHrp = engineState?.bypassHrp ?? telemetry.bypassHrp;
  const micMuted = engineState?.micMuted ?? telemetry.micMuted;
  const voiceMode = engineState?.voiceMode ?? config.voiceMode ?? 'toggle';
  const holdVoiceActive = engineState?.holdVoiceActive ?? telemetry.holdVoiceActive;
  const activePresetId = engineState?.activePresetId ?? config.activePresetId ?? 'original';
  const dspNodes = engineState?.dspNodes ?? [];
  const enabledNodesCount = dspNodes.filter((n) => n.enabled).length;

  const activePresetName = useMemo(() => {
    const found = presets.find((p) => p.id === activePresetId);
    return found?.name ?? activePresetId;
  }, [presets, activePresetId]);

  const loopStatus = telemetry.loopStatus;
  const loopMuteVirtual = telemetry.loopMuteVirtual;
  const isLoopActive = loopStatus === 'recording' || loopStatus === 'playing';

  // Determine exact state heard by other players in Garry's Mod / Discord
  const hasModifiedVoice =
    isRunning &&
    !micMuted &&
    !bypassHrp &&
    !(voiceMode === 'hold_to_voice' && !holdVoiceActive) &&
    activePresetId !== 'original' &&
    enabledNodesCount > 0;

  let badgeLabel = t('liveBadge.normalVoice');
  let badgeToneClass =
    'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)]';
  let dotClass = 'bg-[var(--status-success)]';
  let BadgeIcon = Mic;

  if (micMuted) {
    badgeLabel = t('liveBadge.micMuted');
    badgeToneClass =
      'border-[var(--status-danger)]/65 bg-[var(--status-danger)]/18 text-[var(--status-danger)]';
    dotClass = 'bg-[var(--status-danger)]';
    BadgeIcon = MicOff;
  } else if (hasModifiedVoice) {
    badgeLabel = t('liveBadge.modifiedVoice', { name: activePresetName });
    badgeToneClass =
      'border-[var(--accent-primary)]/70 bg-[var(--accent-soft)] text-[var(--accent-secondary)]';
    dotClass = 'bg-[var(--accent-primary)]';
    BadgeIcon = Sparkles;
  } else if (isRunning && bypassHrp) {
    badgeLabel = t('liveBadge.normalVoice');
    badgeToneClass =
      'border-[var(--status-warning)]/60 bg-[var(--status-warning)]/15 text-[var(--status-warning)]';
    dotClass = 'bg-[var(--status-warning)]';
    BadgeIcon = Shield;
  } else if (!isRunning) {
    badgeLabel = t('liveBadge.normalVoice');
    badgeToneClass =
      'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)]';
    dotClass = 'bg-[var(--text-muted)]';
    BadgeIcon = AudioLines;
  }

  return (
    <div
      id="live-hear-bar"
      className="relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)]/90 px-4 py-2 text-xs md:px-6"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="text-[11px] font-medium text-[var(--text-muted)]">
          {t('liveBadge.prefix')}
        </span>

        <button
          id="live-hear-status-badge"
          type="button"
          onClick={() => setActivePage('studio')}
          className={`inline-flex max-w-full cursor-pointer items-center gap-2 rounded-full border px-3 py-1 text-xs font-bold transition-colors ${badgeToneClass}`}
        >
          <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} />
          <BadgeIcon className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{badgeLabel}</span>
          {!isRunning && !micMuted && (
            <span className="hidden font-normal text-[var(--text-muted)] sm:inline">
              · {t('liveBadge.enginePausedHint')}
            </span>
          )}
        </button>

        {/* Distinct indicator when private 4s loop test is recording or playing */}
        {isLoopActive && (
          <span
            id="live-hear-loop-badge"
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
              loopStatus === 'recording'
                ? 'border-[var(--status-danger)]/55 bg-[var(--status-danger)]/15 text-[var(--status-danger)]'
                : loopMuteVirtual
                  ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-secondary)]'
                  : 'border-[var(--status-warning)]/60 bg-[var(--status-warning)]/15 text-[var(--status-warning)]'
            }`}
          >
            {loopStatus === 'playing' && loopMuteVirtual ? (
              <Headphones className="h-3 w-3 shrink-0" />
            ) : (
              <Repeat className="h-3 w-3 shrink-0" />
            )}
            <span>
              {loopStatus === 'recording'
                ? t('liveBadge.privateLoopRecording')
                : loopMuteVirtual
                  ? t('liveBadge.privateLoopActive')
                  : t('liveBadge.publicLoopActive')}
            </span>
          </span>
        )}
      </div>

      {/* Quick 1-click OOC / Mute controls always reachable */}
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          id="topbar-hrp-toggle-btn"
          type="button"
          onClick={() => void setBypassHrp(!bypassHrp)}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
            bypassHrp
              ? 'border-[var(--status-warning)] bg-[var(--status-warning)]/20 text-[var(--status-warning)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-app)]/70 text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Shield className="h-3 w-3" />
          <span>{t('studio.transport.bypassHrp')}</span>
        </button>

        <button
          id="topbar-mute-toggle-btn"
          type="button"
          onClick={() => void setMicMuted(!micMuted)}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
            micMuted
              ? 'border-[var(--status-danger)]/60 bg-[var(--status-danger)]/18 text-[var(--status-danger)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-app)]/70 text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
          }`}
        >
          {micMuted ? <MicOff className="h-3 w-3" /> : <Mic className="h-3 w-3" />}
          <span className="hidden sm:inline">
            {micMuted ? t('rpTools.micMute') : t('rpTools.micLive')}
          </span>
        </button>
      </div>
    </div>
  );
}
