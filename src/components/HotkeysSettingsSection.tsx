import { useMemo } from 'react';
import { AlertCircle, AlertTriangle, Keyboard } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  analyzeLocalHotkeyWarnings,
  type HotkeyAction,
  type HotkeyBinding,
} from '../lib/tauriBridge';
import { useAppStore } from '../stores/useAppStore';
import { HotkeyRecorder } from './HotkeyRecorder';

const CORE_ACTION_TYPES = [
  'hold_to_voice',
  'panic_hrp',
  'stop_all_sounds',
  'toggle_mic_mute',
  'toggle_monitor',
  'next_favorite_voice',
  'prev_favorite_voice',
  'toggle_compact_window',
] as const;

export function HotkeysSettingsSection() {
  const { t } = useTranslation();
  const config = useAppStore((s) => s.config);
  const presets = useAppStore((s) => s.presets);
  const soundboard = useAppStore((s) => s.soundboard);
  const hotkeysStatus = useAppStore((s) => s.hotkeysStatus);
  const isSavingHotkeys = useAppStore((s) => s.isSavingHotkeys);

  const saveHotkeysConfig = useAppStore((s) => s.saveHotkeysConfig);
  const saveScene = useAppStore((s) => s.saveScene);
  const updateSoundboardPad = useAppStore((s) => s.updateSoundboardPad);

  const hotkeys = config.hotkeys;

  const favoritePresets = useMemo(() => {
    const favSet = new Set(config.favoritePresetIds);
    return presets.filter((p) => favSet.has(p.id));
  }, [presets, config.favoritePresetIds]);

  const soundboardPads = soundboard?.pads ?? [];

  // Aggregate all effective bindings so duplicate & GMod K/X/V warnings work instantaneously across core, presets, scenes & pads
  const allEffectiveBindings = useMemo<HotkeyBinding[]>(() => {
    const list: HotkeyBinding[] = [...hotkeys.bindings];
    for (const scene of config.scenes) {
      if (scene.hotkey) {
        list.push({
          id: `hk-scene-${scene.id}`,
          action: { type: 'activate_scene', scene_id: scene.id },
          accelerator: scene.hotkey,
        });
      }
    }
    for (const pad of soundboardPads) {
      if (pad.hotkey) {
        list.push({
          id: `hk-pad-${pad.id}`,
          action: { type: 'play_sound_pad', pad_id: pad.id },
          accelerator: pad.hotkey,
        });
      }
    }
    return list;
  }, [hotkeys.bindings, config.scenes, soundboardPads]);

  const warnings = useMemo(
    () =>
      hotkeysStatus?.warnings && hotkeysStatus.warnings.length > 0
        ? hotkeysStatus.warnings
        : analyzeLocalHotkeyWarnings(allEffectiveBindings),
    [hotkeysStatus?.warnings, allEffectiveBindings],
  );

  const warningByBindingId = useMemo(() => {
    const map = new Map<string, { duplicate: boolean; gmod: boolean }>();
    for (const w of warnings) {
      for (const id of w.bindingIds) {
        const cur = map.get(id) ?? { duplicate: false, gmod: false };
        if (w.kind === 'duplicate') cur.duplicate = true;
        if (w.kind === 'gmod_ptt') cur.gmod = true;
        map.set(id, cur);
      }
    }
    return map;
  }, [warnings]);

  const findBinding = (match: (a: HotkeyAction) => boolean): HotkeyBinding | undefined =>
    hotkeys.bindings.find((b) => match(b.action));

  const updateCoreOrPresetBinding = (
    id: string,
    action: HotkeyAction,
    accelerator: string | null,
  ) => {
    const exists = hotkeys.bindings.some((b) => b.id === id);
    const nextBindings = exists
      ? hotkeys.bindings.map((b) => (b.id === id ? { ...b, accelerator } : b))
      : [...hotkeys.bindings, { id, action, accelerator }];
    void saveHotkeysConfig({
      ...hotkeys,
      bindings: nextBindings,
    });
  };

  const renderBadge = (bindingId: string) => {
    const flag = warningByBindingId.get(bindingId);
    if (!flag) return null;
    return (
      <div className="flex items-center gap-1">
        {flag.duplicate && (
          <span className="inline-flex items-center gap-1 rounded-md border border-[var(--status-danger)]/50 bg-[var(--status-danger)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--status-danger)]">
            <AlertCircle className="h-2.5 w-2.5" />
            {t('hotkeys.duplicateBadge')}
          </span>
        )}
        {flag.gmod && (
          <span className="inline-flex items-center gap-1 rounded-md border border-[var(--status-warning)]/50 bg-[var(--status-warning)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--status-warning)]">
            <AlertTriangle className="h-2.5 w-2.5" />
            {t('hotkeys.gmodWarningBadge')}
          </span>
        )}
      </div>
    );
  };

  return (
    <section className="studio-panel flex flex-col gap-5 rounded-2xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
            <Keyboard className="h-4 w-4 text-[var(--accent-primary)]" />
            <span>{t('hotkeys.title')}</span>
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">{t('hotkeys.subtitle')}</p>
          <p className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--accent-secondary)]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>{t('hotkeys.gmodPttReminder')}</span>
          </p>
        </div>

        <span
          className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
            hotkeys.enabled
              ? 'border-[var(--status-success)]/40 bg-[var(--status-success)]/12 text-[var(--status-success)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)]'
          }`}
        >
          {hotkeys.enabled
            ? t('hotkeys.registeredBadge', { count: hotkeysStatus?.registeredCount ?? 0 })
            : t('hotkeys.disabledBadge')}
        </span>
      </div>

      {/* Optional Master Toggle */}
      <div className="flex items-start justify-between gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/65 p-4">
        <div>
          <label
            htmlFor="toggle-global-hotkeys"
            className="cursor-pointer text-sm font-semibold text-[var(--text-primary)]"
          >
            {t('hotkeys.masterToggleTitle')}
          </label>
          <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
            {t('hotkeys.masterToggleDesc')}
          </p>
        </div>

        <button
          id="toggle-global-hotkeys"
          type="button"
          role="switch"
          aria-checked={hotkeys.enabled}
          disabled={isSavingHotkeys}
          onClick={() => void saveHotkeysConfig({ ...hotkeys, enabled: !hotkeys.enabled })}
          className={`relative mt-1 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
            hotkeys.enabled
              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]'
              : 'border-[var(--border-strong)] bg-[var(--bg-elevated)]'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full shadow-sm transition-transform ${
              hotkeys.enabled
                ? 'translate-x-5.5 bg-[var(--accent-contrast)]'
                : 'translate-x-1 bg-[var(--text-secondary)]'
            }`}
          />
        </button>
      </div>

      {/* Platform / Conflict / GMod PTT Alerts */}
      {hotkeysStatus?.platformNote && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
          {hotkeysStatus.platformNote}
        </div>
      )}

      {warnings.length > 0 && (
        <div className="flex flex-col gap-2">
          {warnings.map((w, idx) => (
            <div
              key={`${w.kind}-${w.accelerator}-${idx}`}
              role="alert"
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs ${
                w.kind === 'duplicate'
                  ? 'border-[var(--status-danger)]/50 bg-[var(--status-danger)]/12 text-[var(--status-danger)]'
                  : 'border-[var(--status-warning)]/50 bg-[var(--status-warning)]/12 text-[var(--status-warning)]'
              }`}
            >
              {w.kind === 'duplicate' ? (
                <AlertCircle className="h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              <span>{w.message}</span>
            </div>
          ))}
        </div>
      )}

      {/* Core Global Actions */}
      <div className="flex flex-col gap-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          {t('hotkeys.coreSection')}
        </p>
        <div className="grid gap-2 md:grid-cols-2">
          {CORE_ACTION_TYPES.map((actionType) => {
            const existing = findBinding((a) => a.type === actionType);
            const id = existing?.id ?? `hk-${actionType}`;
            return (
              <div
                key={actionType}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/65 px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold leading-snug text-[var(--text-primary)]">
                    {t(`hotkeys.actions.${actionType}`)}
                  </p>
                  {renderBadge(id)}
                </div>
                <HotkeyRecorder
                  compact
                  id={`hotkey-input-${actionType}`}
                  value={existing?.accelerator ?? null}
                  onChange={(acc) =>
                    updateCoreOrPresetBinding(id, { type: actionType } as HotkeyAction, acc)
                  }
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Favorite Voices Hotkeys */}
      {favoritePresets.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            {t('hotkeys.favoritesSection')}
          </p>
          <div className="grid gap-2 md:grid-cols-2">
            {favoritePresets.map((preset) => {
              const existing = findBinding(
                (a) => a.type === 'activate_preset' && a.preset_id === preset.id,
              );
              const id = existing?.id ?? `hk-preset-${preset.id}`;
              return (
                <div
                  key={preset.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/65 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                      {preset.name}
                    </p>
                    {renderBadge(id)}
                  </div>
                  <HotkeyRecorder
                    compact
                    value={existing?.accelerator ?? null}
                    onChange={(acc) =>
                      updateCoreOrPresetBinding(
                        id,
                        { type: 'activate_preset', preset_id: preset.id },
                        acc,
                      )
                    }
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* RP Scenes Hotkeys */}
      {config.scenes.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            {t('hotkeys.scenesSection')}
          </p>
          <div className="grid gap-2 md:grid-cols-2">
            {config.scenes.map((scene) => {
              const id = `hk-scene-${scene.id}`;
              return (
                <div
                  key={scene.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/65 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                      {scene.name}
                    </p>
                    {renderBadge(id)}
                  </div>
                  <HotkeyRecorder
                    compact
                    value={scene.hotkey}
                    onChange={(acc) => void saveScene({ ...scene, hotkey: acc })}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Soundboard Pads Hotkeys */}
      {soundboardPads.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            {t('hotkeys.padsSection')}
          </p>
          <div className="grid gap-2 md:grid-cols-2">
            {soundboardPads.map((pad) => {
              const id = `hk-pad-${pad.id}`;
              return (
                <div
                  key={pad.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/65 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                      {pad.name}
                    </p>
                    {renderBadge(id)}
                  </div>
                  <HotkeyRecorder
                    compact
                    value={pad.hotkey}
                    onChange={(acc) => void updateSoundboardPad({ ...pad, hotkey: acc })}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
