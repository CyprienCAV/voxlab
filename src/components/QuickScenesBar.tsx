import { useState } from 'react';
import { Edit3, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { SceneDefinition } from '../lib/tauriBridge';
import { useAppStore } from '../stores/useAppStore';
import { HotkeyRecorder } from './HotkeyRecorder';

export function QuickScenesBar() {
  const { t } = useTranslation();
  const config = useAppStore((s) => s.config);
  const presets = useAppStore((s) => s.presets);
  const soundboard = useAppStore((s) => s.soundboard);

  const activateScene = useAppStore((s) => s.activateScene);
  const saveScene = useAppStore((s) => s.saveScene);
  const deleteScene = useAppStore((s) => s.deleteScene);

  const [editing, setEditing] = useState<SceneDefinition | null>(null);

  if (!config.scenesEnabled) return null;

  const pages = soundboard?.settings.pages ?? ['RP / Pirate', 'Radio & Utility'];

  const openNewScene = () => {
    setEditing({
      id: `scene-${Date.now().toString(36)}`,
      name: '',
      icon: 'sparkles',
      color: '#d8b88c',
      presetId: config.activePresetId || 'original',
      soundboardPage: soundboard?.settings.activePage ?? null,
      monitorEnabled: false,
      bypassHrp: false,
      hotkey: null,
    });
  };

  const handleSave = async () => {
    if (!editing || !editing.name.trim()) return;
    await saveScene(editing);
    setEditing(null);
  };

  return (
    <section className="studio-panel flex flex-col gap-3 rounded-2xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--accent-primary)]" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            {t('rpTools.scenes.title')}
          </h2>
        </div>

        <button
          id="scene-add-btn"
          type="button"
          onClick={openNewScene}
          className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-border)]"
        >
          <Plus className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
          <span>{t('rpTools.scenes.addBtn')}</span>
        </button>
      </div>

      {config.scenes.length === 0 ? (
        <p className="text-xs text-[var(--text-muted)]">{t('rpTools.scenes.empty')}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {config.scenes.map((scene) => {
            const active = config.activeSceneId === scene.id;
            const presetName =
              presets.find((p) => p.id === scene.presetId)?.name ?? scene.presetId;
            return (
              <div
                key={scene.id}
                className={`group flex items-center gap-1.5 rounded-xl border px-3 py-1.5 transition-colors ${
                  active
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-app)]/70 hover:border-[var(--border-strong)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => void activateScene(scene.id)}
                  className="flex cursor-pointer items-center gap-2 text-left"
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: scene.color || '#d8b88c' }}
                  />
                  <span className="text-xs font-bold text-[var(--text-primary)]">
                    {scene.name}
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    · {presetName}
                    {scene.bypassHrp ? ' (HRP)' : ''}
                  </span>
                  {scene.hotkey && (
                    <span className="rounded bg-[var(--bg-panel)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                      {scene.hotkey}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setEditing({ ...scene })}
                  title={t('rpTools.scenes.editTitle')}
                  className="ml-1 cursor-pointer rounded p-1 text-[var(--text-muted)] opacity-70 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] hover:opacity-100"
                >
                  <Edit3 className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Scene Editor Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs">
          <div className="studio-panel flex w-full max-w-md flex-col gap-4 rounded-2xl border border-[var(--border-strong)] p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                {t('rpTools.scenes.editTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="cursor-pointer rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-col gap-3 text-xs">
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-[var(--text-secondary)]">
                  {t('rpTools.scenes.nameLabel')}
                </span>
                <input
                  type="text"
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  placeholder="ex: Event RP"
                  className="studio-input py-1.5 text-xs"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold text-[var(--text-secondary)]">
                  {t('rpTools.scenes.presetLabel')}
                </span>
                <select
                  value={editing.presetId}
                  onChange={(e) => setEditing({ ...editing, presetId: e.target.value })}
                  className="studio-select py-1.5 text-xs"
                >
                  {presets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-semibold text-[var(--text-secondary)]">
                  {t('rpTools.scenes.pageLabel')}
                </span>
                <select
                  value={editing.soundboardPage ?? ''}
                  onChange={(e) =>
                    setEditing({ ...editing, soundboardPage: e.target.value || null })
                  }
                  className="studio-select py-1.5 text-xs"
                >
                  <option value="">{t('rpTools.scenes.noPage')}</option>
                  {pages.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 px-3 py-2">
                <span className="font-semibold text-[var(--text-secondary)]">
                  {t('rpTools.scenes.hotkeyLabel')}
                </span>
                <HotkeyRecorder
                  compact
                  value={editing.hotkey}
                  onChange={(hk) => setEditing({ ...editing, hotkey: hk })}
                />
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/60 px-3 py-2">
                <span>{t('rpTools.scenes.bypassHrp')}</span>
                <input
                  type="checkbox"
                  checked={editing.bypassHrp}
                  onChange={(e) => setEditing({ ...editing, bypassHrp: e.target.checked })}
                  className="accent-[var(--accent-primary)]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/60 px-3 py-2">
                <span>{t('rpTools.scenes.monitorEnabled')}</span>
                <input
                  type="checkbox"
                  checked={editing.monitorEnabled}
                  onChange={(e) => setEditing({ ...editing, monitorEnabled: e.target.checked })}
                  className="accent-[var(--accent-primary)]"
                />
              </label>
            </div>

            <div className="flex items-center justify-between pt-2">
              {config.scenes.some((s) => s.id === editing.id) ? (
                <button
                  type="button"
                  onClick={() => {
                    void deleteScene(editing.id);
                    setEditing(null);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[var(--status-danger)]/45 px-3 py-1.5 text-xs font-semibold text-[var(--status-danger)] hover:bg-[var(--status-danger)]/12"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{t('rpTools.scenes.delete')}</span>
                </button>
              ) : (
                <span />
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="cursor-pointer rounded-xl border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-semibold text-[var(--text-secondary)]"
                >
                  {t('rpTools.scenes.cancel')}
                </button>
                <button
                  type="button"
                  disabled={!editing.name.trim()}
                  onClick={() => void handleSave()}
                  className="cursor-pointer rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-contrast)] disabled:opacity-45"
                >
                  {t('rpTools.scenes.save')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
