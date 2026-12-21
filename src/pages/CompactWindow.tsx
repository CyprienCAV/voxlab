import { useMemo } from 'react';
import {
  ExternalLink,
  Headphones,
  Mic,
  MicOff,
  ShieldAlert,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { VoxLabLogo } from '../components/brand/VoxLabLogo';
import { useAppStore } from '../stores/useAppStore';

export function CompactWindow() {
  const { t } = useTranslation();
  const config = useAppStore((s) => s.config);
  const presets = useAppStore((s) => s.presets);
  const soundboard = useAppStore((s) => s.soundboard);
  const engineState = useAppStore((s) => s.engineState);
  const telemetry = useAppStore((s) => s.engineTelemetry);

  const activatePreset = useAppStore((s) => s.activatePreset);
  const activateScene = useAppStore((s) => s.activateScene);
  const playSoundboardPad = useAppStore((s) => s.playSoundboardPad);
  const stopAllSoundboard = useAppStore((s) => s.stopAllSoundboard);
  const triggerPanicHrp = useAppStore((s) => s.triggerPanicHrp);
  const setMicMuted = useAppStore((s) => s.setMicMuted);
  const setMonitorEnabled = useAppStore((s) => s.setMonitorEnabled);
  const showMainStudioWindow = useAppStore((s) => s.showMainStudioWindow);

  const activePresetId = engineState?.activePresetId ?? config.activePresetId;
  const bypassHrp = engineState?.bypassHrp ?? telemetry.bypassHrp;
  const micMuted = engineState?.micMuted ?? telemetry.micMuted;
  const monitorEnabled = engineState?.monitorEnabled ?? false;

  const favoriteVoices = useMemo(() => {
    const favSet = new Set(config.favoritePresetIds);
    const favs = presets.filter((p) => favSet.has(p.id));
    return (favs.length > 0 ? favs : presets).slice(0, 6);
  }, [presets, config.favoritePresetIds]);

  const favoritePads = useMemo(() => {
    const pads = soundboard?.pads ?? [];
    const favs = pads.filter((p) => p.favorite);
    return (favs.length > 0 ? favs : pads).slice(0, 6);
  }, [soundboard]);

  return (
    <div className="flex h-screen w-screen flex-col gap-3 overflow-y-auto bg-[var(--bg-app)] p-3 text-[var(--text-primary)]">
      {/* Compact Header */}
      <header className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-3 py-2">
        <div className="flex items-center gap-2">
          <VoxLabLogo variant="mark" size={22} animated={false} />
          <div>
            <p className="text-xs font-bold tracking-wide text-[var(--text-primary)]">
              {t('compact.title')}
            </p>
            <p className="font-mono text-[10px] text-[var(--text-muted)]">
              {telemetry.isRunning
                ? bypassHrp
                  ? t('studio.health.statusBypass')
                  : `${telemetry.latencyMs.toFixed(0)} ms`
                : t('studio.health.statusStopped')}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void showMainStudioWindow()}
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--text-primary)]"
        >
          <ExternalLink className="h-3 w-3 text-[var(--accent-primary)]" />
          <span>{t('compact.openFull')}</span>
        </button>
      </header>

      {/* Emergency Panic / HRP + Quick Utility Row */}
      <div className="grid grid-cols-[1fr_auto_auto_auto] gap-1.5">
        <button
          id="compact-panic-btn"
          type="button"
          onClick={() => void triggerPanicHrp()}
          className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
            bypassHrp
              ? 'border-[var(--status-warning)] bg-[var(--status-warning)]/25 text-[var(--status-warning)]'
              : 'border-[var(--status-danger)]/60 bg-[var(--status-danger)]/15 text-[var(--status-danger)] hover:bg-[var(--status-danger)]/25'
          }`}
        >
          <ShieldAlert className="h-3.5 w-3.5" />
          <span>{t('rpTools.panicHrp')}</span>
        </button>

        <button
          type="button"
          title={t('compact.stopSounds')}
          onClick={() => void stopAllSoundboard()}
          className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2.5 text-[var(--text-secondary)] hover:border-[var(--status-danger)]/50 hover:text-[var(--status-danger)]"
        >
          <Square className="h-3.5 w-3.5 fill-current" />
        </button>

        <button
          type="button"
          title={micMuted ? t('rpTools.micMute') : t('rpTools.micLive')}
          onClick={() => void setMicMuted(!micMuted)}
          className={`inline-flex cursor-pointer items-center justify-center rounded-xl border px-2.5 ${
            micMuted
              ? 'border-[var(--status-danger)]/60 bg-[var(--status-danger)]/15 text-[var(--status-danger)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          {micMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
        </button>

        <button
          type="button"
          title={t('studio.transport.hearMyself')}
          onClick={() => void setMonitorEnabled(!monitorEnabled)}
          className={`inline-flex cursor-pointer items-center justify-center rounded-xl border px-2.5 ${
            monitorEnabled
              ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-secondary)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Headphones className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Quick RP Scenes (if enabled) */}
      {config.scenesEnabled && config.scenes.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            <Sparkles className="h-3 w-3 text-[var(--accent-primary)]" />
            <span>{t('compact.scenes')}</span>
          </p>
          <div className="flex flex-wrap gap-1.5">
            {config.scenes.slice(0, 4).map((scene) => {
              const active = config.activeSceneId === scene.id;
              return (
                <button
                  key={scene.id}
                  type="button"
                  onClick={() => void activateScene(scene.id)}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-secondary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {scene.name}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Favorite Voices (4-6) */}
      <section className="flex flex-col gap-1.5">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          {t('compact.favVoices')}
        </p>
        {favoriteVoices.length === 0 ? (
          <p className="text-[11px] text-[var(--text-muted)]">{t('compact.noFavVoices')}</p>
        ) : (
          <div className="grid grid-cols-2 gap-1.5">
            {favoriteVoices.map((preset) => {
              const active = preset.id === activePresetId && !bypassHrp;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => void activatePreset(preset.id)}
                  className={`cursor-pointer truncate rounded-xl border px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                    active
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-contrast)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:border-[var(--accent-border)]'
                  }`}
                >
                  {preset.name}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Favorite Soundboard Pads */}
      <section className="flex flex-col gap-1.5">
        <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          <Volume2 className="h-3 w-3 text-[var(--accent-primary)]" />
          <span>{t('compact.favPads')}</span>
        </p>
        {favoritePads.length === 0 ? (
          <p className="text-[11px] text-[var(--text-muted)]">{t('compact.noFavPads')}</p>
        ) : (
          <div className="grid grid-cols-2 gap-1.5">
            {favoritePads.map((pad) => (
              <button
                key={pad.id}
                type="button"
                onClick={(e) => void playSoundboardPad(pad.id, e.shiftKey)}
                title={t('soundboard.previewHint')}
                className="flex cursor-pointer items-center gap-2 truncate rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] active:scale-98"
                style={{ borderLeftWidth: 3, borderLeftColor: pad.color }}
              >
                <span className="truncate">{pad.name}</span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
