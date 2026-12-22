import { useMemo, useRef, useState } from 'react';
import {
  Bell,
  CloudLightning,
  Edit3,
  Headphones,
  Megaphone,
  Music,
  Phone,
  Play,
  Plus,
  Radio,
  ShieldAlert,
  Sliders,
  Square,
  Star,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { HelpTip } from '../components/HelpTip';
import { HotkeyRecorder } from '../components/HotkeyRecorder';
import type { SoundPlayMode, SoundboardPad } from '../lib/tauriBridge';
import { useAppStore } from '../stores/useAppStore';

const PAD_COLORS = [
  '#d8b88c',
  '#f59e0b',
  '#eab308',
  '#22c55e',
  '#06b6d4',
  '#6366f1',
  '#8b5cf6',
  '#ec4899',
  '#ef4444',
];

function renderPadIcon(icon: string, className = 'h-5 w-5') {
  switch (icon) {
    case 'phone':
      return <Phone className={className} />;
    case 'bell':
      return <Bell className={className} />;
    case 'horn':
      return <Megaphone className={className} />;
    case 'storm':
      return <CloudLightning className={className} />;
    case 'radio':
      return <Radio className={className} />;
    case 'beep':
      return <ShieldAlert className={className} />;
    case 'click':
      return <Sliders className={className} />;
    default:
      return <Music className={className} />;
  }
}

export function SoundboardPage() {
  const { t } = useTranslation();
  const soundboard = useAppStore((s) => s.soundboard);
  const notice = useAppStore((s) => s.soundboardNotice);
  const isImporting = useAppStore((s) => s.isImportingSound);
  const activeSlots = useAppStore((s) => s.engineTelemetry.activeSoundboardSlots);

  const updateSettings = useAppStore((s) => s.updateSoundboardSettings);
  const playPad = useAppStore((s) => s.playSoundboardPad);
  const stopPad = useAppStore((s) => s.stopSoundboardPad);
  const stopAll = useAppStore((s) => s.stopAllSoundboard);
  const importAudio = useAppStore((s) => s.importSoundboardAudio);
  const updatePad = useAppStore((s) => s.updateSoundboardPad);
  const deletePad = useAppStore((s) => s.deleteSoundboardPad);
  const addPage = useAppStore((s) => s.addSoundboardPage);
  const deletePage = useAppStore((s) => s.deleteSoundboardPage);
  const clearNotice = useAppStore((s) => s.clearSoundboardNotice);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [newPageName, setNewPageName] = useState('');
  const [editingPad, setEditingPad] = useState<SoundboardPad | null>(null);

  const settings = soundboard?.settings;
  const pads = soundboard?.pads ?? [];
  const activePage = settings?.activePage ?? settings?.pages[0] ?? 'RP / Pirate';
  const pages = settings?.pages ?? ['RP / Pirate', 'Radio & Utility'];

  const visiblePads = useMemo(
    () => pads.filter((p) => p.page === activePage),
    [pads, activePage],
  );

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      const buf = await file.arrayBuffer();
      await importAudio(file.name, Array.from(new Uint8Array(buf)), activePage);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    void handleFiles(e.dataTransfer.files);
  };

  const handleAddPage = async () => {
    const trimmed = newPageName.trim();
    if (!trimmed) return;
    await addPage(trimmed);
    setNewPageName('');
  };

  const handleSavePad = async () => {
    if (!editingPad) return;
    await updatePad(editingPad);
    setEditingPad(null);
  };

  const enabled = settings?.enabled ?? true;

  return (
    <div
      className="mx-auto flex w-full max-w-6xl flex-col gap-5 pb-6"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={handleDrop}
    >
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {t('soundboard.title')}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {t('soundboard.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Optional Master Enable Toggle */}
          <button
            id="soundboard-enable-toggle"
            type="button"
            role="switch"
            aria-checked={enabled}
            onClick={() => void updateSettings({ enabled: !enabled })}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              enabled
                ? 'border-[var(--accent-primary)]/50 bg-[var(--accent-soft)] text-[var(--accent-secondary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)]'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                enabled ? 'bg-[var(--status-success)]' : 'bg-[var(--text-muted)]'
              }`}
            />
            <span>{t('soundboard.enabledLabel')}</span>
          </button>

          <button
            id="soundboard-import-btn"
            type="button"
            disabled={isImporting}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            <span>{t('soundboard.importBtn')}</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".wav,.mp3,.ogg,audio/wav,audio/mpeg,audio/ogg"
            multiple
            className="hidden"
            onChange={(e) => {
              void handleFiles(e.target.files);
              e.target.value = '';
            }}
          />

          <button
            id="soundboard-stop-all-btn"
            type="button"
            onClick={() => void stopAll()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--status-danger)]/50 bg-[var(--status-danger)]/15 px-3.5 py-2 text-xs font-bold text-[var(--status-danger)] transition-colors hover:bg-[var(--status-danger)]/25"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
            <span>{t('soundboard.stopAll')}</span>
            {activeSlots > 0 && (
              <span className="rounded-md bg-[var(--status-danger)]/25 px-1.5 py-0.5 font-mono text-[10px]">
                {t('soundboard.activeSlots', { count: activeSlots })}
              </span>
            )}
          </button>
        </div>
      </header>

      {!enabled && (
        <div className="rounded-xl border border-[var(--status-warning)]/40 bg-[var(--status-warning)]/10 px-4 py-3 text-xs text-[var(--status-warning)]">
          {t('soundboard.disabledBanner')}
        </div>
      )}

      {/* Global Mixer Controls Bar */}
      <section className="studio-panel flex flex-col gap-4 rounded-2xl p-4">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {/* Master Soundboard Volume */}
          <div className="flex flex-col gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-semibold text-[var(--text-secondary)]">
                <Volume2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                {t('soundboard.masterVolume')}
              </span>
              <span className="font-mono font-bold text-[var(--text-primary)]">
                {Math.round((settings?.masterVolume ?? 0.85) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.05}
              value={settings?.masterVolume ?? 0.85}
              onChange={(e) => void updateSettings({ masterVolume: parseFloat(e.target.value) })}
              className="studio-slider"
            />
          </div>

          {/* Mic Ducking Depth */}
          <div className="flex flex-col gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-3">
            <div className="flex items-center justify-between gap-1 text-xs">
              <span className="flex items-center gap-1 font-semibold text-[var(--text-secondary)]">
                <span>{t('soundboard.duckAmount')}</span>
                <HelpTip text={t('soundboard.duckTooltip')} />
              </span>
              <span className="shrink-0 font-mono font-bold text-[var(--text-primary)]">
                {(settings?.duckAmountDb ?? -10).toFixed(0)} dB
              </span>
            </div>
            <input
              type="range"
              min={-24}
              max={0}
              step={1}
              value={settings?.duckAmountDb ?? -10}
              onChange={(e) => void updateSettings({ duckAmountDb: parseFloat(e.target.value) })}
              className="studio-slider"
            />
          </div>

          {/* Routing Toggles */}
          <button
            type="button"
            onClick={() => void updateSettings({ routeToVirtual: !(settings?.routeToVirtual ?? true) })}
            className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 text-xs font-semibold transition-colors ${
              settings?.routeToVirtual ?? true
                ? 'border-[var(--accent-primary)]/50 bg-[var(--accent-soft)] text-[var(--text-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-app)]/60 text-[var(--text-muted)]'
            }`}
          >
            <span>{t('soundboard.routeVirtual')}</span>
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                settings?.routeToVirtual ?? true
                  ? 'bg-[var(--status-success)]'
                  : 'bg-[var(--text-muted)]'
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => void updateSettings({ routeToMonitor: !(settings?.routeToMonitor ?? true) })}
            className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 text-xs font-semibold transition-colors ${
              settings?.routeToMonitor ?? true
                ? 'border-[var(--accent-primary)]/50 bg-[var(--accent-soft)] text-[var(--text-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-app)]/60 text-[var(--text-muted)]'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <Headphones className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
              <span>{t('soundboard.routeMonitor')}</span>
            </span>
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                settings?.routeToMonitor ?? true
                  ? 'bg-[var(--status-success)]'
                  : 'bg-[var(--text-muted)]'
              }`}
            />
          </button>
        </div>

        <p className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
          <Headphones className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
          <span>{t('soundboard.previewHint')}</span>
        </p>
      </section>

      {/* Notice banner */}
      {notice && (
        <div
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
            notice.tone === 'error'
              ? 'border-[var(--status-danger)]/45 bg-[var(--status-danger)]/12 text-[var(--status-danger)]'
              : notice.tone === 'success'
                ? 'border-[var(--status-success)]/45 bg-[var(--status-success)]/12 text-[var(--status-success)]'
                : 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
          }`}
        >
          <span>{notice.message}</span>
          <button
            type="button"
            onClick={clearNotice}
            className="cursor-pointer font-bold opacity-80 hover:opacity-100"
          >
            ×
          </button>
        </div>
      )}

      {/* Pad Page Tabs + Create Page */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {pages.map((page) => {
            const active = page === activePage;
            return (
              <div key={page} className="inline-flex items-center">
                <button
                  type="button"
                  onClick={() => void updateSettings({ activePage: page })}
                  className={`cursor-pointer rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-contrast)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {page}
                </button>
                {pages.length > 1 && active && (
                  <button
                    type="button"
                    onClick={() => void deletePage(page)}
                    title={t('soundboard.deletePageTooltip')}
                    className="ml-1 inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] hover:border-[var(--status-danger)]/40 hover:text-[var(--status-danger)]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={newPageName}
            onChange={(e) => setNewPageName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleAddPage();
            }}
            placeholder={t('soundboard.addPagePlaceholder')}
            className="studio-input w-44 py-1.5 text-xs"
          />
          <button
            type="button"
            onClick={() => void handleAddPage()}
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-border)]"
          >
            <Plus className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            <span>{t('soundboard.addPageBtn')}</span>
          </button>
        </div>
      </div>

      {/* Drag & Drop Zone + Pads Grid */}
      <div
        className={`rounded-2xl border-2 border-dashed p-4 transition-colors ${
          isDragging
            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
            : 'border-[var(--border-subtle)] bg-[var(--bg-panel)]/40'
        }`}
      >
        {visiblePads.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
            <Upload className="h-7 w-7 text-[var(--text-muted)]" />
            <p className="text-sm text-[var(--text-secondary)]">{t('soundboard.emptyPage')}</p>
            <p className="text-xs text-[var(--text-muted)]">{t('soundboard.dropHint')}</p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {visiblePads.map((pad) => (
              <div
                key={pad.id}
                className="group relative flex flex-col justify-between gap-3 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-3.5 transition-all hover:border-[var(--border-strong)]"
                style={{
                  boxShadow: `inset 0 2px 0 0 ${pad.color}`,
                }}
              >
                {/* Top row: Icon + title + favorite star */}
                <div className="flex min-w-0 items-start justify-between gap-2">
                  <button
                    type="button"
                    disabled={!enabled}
                    onMouseDown={(e) => {
                      if (pad.playMode === 'hold') {
                        void playPad(pad.id, e.shiftKey);
                      }
                    }}
                    onMouseUp={() => {
                      if (pad.playMode === 'hold') {
                        void stopPad(pad.id);
                      }
                    }}
                    onMouseLeave={() => {
                      if (pad.playMode === 'hold') {
                        void stopPad(pad.id);
                      }
                    }}
                    onClick={(e) => {
                      if (pad.playMode !== 'hold') {
                        void playPad(pad.id, e.shiftKey);
                      }
                    }}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 overflow-hidden text-left disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <div
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 transition-transform active:scale-95"
                      style={{ backgroundColor: `${pad.color}22`, color: pad.color }}
                    >
                      {renderPadIcon(pad.icon)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p
                        className="line-clamp-2 text-sm font-bold leading-tight text-[var(--text-primary)]"
                        title={pad.name}
                      >
                        {pad.name}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span className="rounded bg-[var(--bg-app)] px-1.5 py-0.5 font-mono text-[var(--text-secondary)]">
                          {pad.durationSec.toFixed(1)}s
                        </span>
                        <span className="rounded bg-[var(--bg-app)] px-1.5 py-0.5 font-semibold text-[var(--text-muted)]">
                          {t(`soundboard.modes.${pad.playMode}`)}
                        </span>
                        {pad.duckMic && (
                          <span
                            title={t('soundboard.duckTooltip')}
                            className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-semibold text-[var(--accent-secondary)]"
                          >
                            {t('soundboard.duckBadge')}
                          </span>
                        )}
                        {pad.builtIn && (
                          <span className="rounded border border-[var(--border-subtle)] px-1 py-0.5 text-[var(--text-muted)]">
                            {t('soundboard.builtinBadge')}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  {/* Favorite star */}
                  <button
                    type="button"
                    title={t('soundboard.favorite')}
                    aria-label={t('soundboard.favorite')}
                    onClick={() => void updatePad({ ...pad, favorite: !pad.favorite })}
                    className={`flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-transparent transition-colors hover:border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] ${
                      pad.favorite
                        ? 'text-[var(--accent-primary)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Star className={`h-3.5 w-3.5 ${pad.favorite ? 'fill-current' : ''}`} />
                  </button>
                </div>

                {/* Footer bar: Play / Private Headphone Preview / Hotkey / Edit / Delete */}
                <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)]/80 pt-2.5">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!enabled}
                      onClick={() => void playPad(pad.id, false)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-bold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:opacity-45"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      <span>{Math.round(pad.volume * 100)}%</span>
                    </button>

                    <button
                      type="button"
                      disabled={!enabled}
                      title={t('soundboard.previewOnly')}
                      onClick={() => void playPad(pad.id, true)}
                      className="inline-flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--accent-secondary)] transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--bg-hover)] disabled:opacity-45"
                    >
                      <Headphones className="h-3.5 w-3.5" />
                    </button>

                    {pad.hotkey && (
                      <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                        {pad.hotkey}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title={t('soundboard.editPad')}
                      onClick={() => setEditingPad({ ...pad })}
                      className="inline-flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                    >
                      <Edit3 className="h-3 w-3" />
                    </button>
                    {!pad.builtIn && (
                      <button
                        type="button"
                        title={t('soundboard.deletePad')}
                        onClick={() => void deletePad(pad.id)}
                        className="inline-flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] hover:border-[var(--status-danger)]/45 hover:text-[var(--status-danger)]"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <p className="mt-3 text-center text-[11px] text-[var(--text-muted)]">
          {t('soundboard.dropHint')}
        </p>
      </div>

      {/* Pad Editor Modal */}
      {editingPad && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs">
          <div className="studio-panel flex w-full max-w-md flex-col gap-4 rounded-2xl border border-[var(--border-strong)] p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                {t('soundboard.editor.title')}
              </h2>
              <button
                type="button"
                onClick={() => setEditingPad(null)}
                className="cursor-pointer rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-col gap-3 text-xs">
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-[var(--text-secondary)]">
                  {t('soundboard.editor.name')}
                </span>
                <input
                  type="text"
                  value={editingPad.name}
                  onChange={(e) => setEditingPad({ ...editingPad, name: e.target.value })}
                  className="studio-input py-1.5 text-xs"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-[var(--text-secondary)]">
                    {t('soundboard.editor.page')}
                  </span>
                  <select
                    value={editingPad.page}
                    onChange={(e) => setEditingPad({ ...editingPad, page: e.target.value })}
                    className="studio-select py-1.5 text-xs"
                  >
                    {pages.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-[var(--text-secondary)]">
                    {t('soundboard.editor.playMode')}
                  </span>
                  <select
                    value={editingPad.playMode}
                    onChange={(e) =>
                      setEditingPad({
                        ...editingPad,
                        playMode: e.target.value as SoundPlayMode,
                      })
                    }
                    className="studio-select py-1.5 text-xs"
                  >
                    <option value="once">{t('soundboard.modes.once')}</option>
                    <option value="loop">{t('soundboard.modes.loop')}</option>
                    <option value="hold">{t('soundboard.modes.hold')}</option>
                  </select>
                </label>
              </div>

              <div>
                <div className="mb-1 flex justify-between">
                  <span className="font-semibold text-[var(--text-secondary)]">
                    {t('soundboard.editor.volume')}
                  </span>
                  <span className="font-mono font-bold text-[var(--text-primary)]">
                    {Math.round(editingPad.volume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={editingPad.volume}
                  onChange={(e) =>
                    setEditingPad({ ...editingPad, volume: parseFloat(e.target.value) })
                  }
                  className="studio-slider"
                />
              </div>

              <div>
                <span className="mb-1.5 block font-semibold text-[var(--text-secondary)]">
                  {t('soundboard.editor.color')}
                </span>
                <div className="flex flex-wrap gap-2">
                  {PAD_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setEditingPad({ ...editingPad, color: hex })}
                      className={`h-6 w-6 cursor-pointer rounded-full border-2 transition-transform ${
                        editingPad.color === hex
                          ? 'scale-110 border-white'
                          : 'border-transparent opacity-75 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 px-3 py-2">
                <span className="font-semibold text-[var(--text-secondary)]">
                  {t('soundboard.editor.hotkey')}
                </span>
                <HotkeyRecorder
                  compact
                  value={editingPad.hotkey}
                  onChange={(hk) => setEditingPad({ ...editingPad, hotkey: hk })}
                />
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/60 px-3 py-2">
                <span className="text-[var(--text-primary)]">
                  {t('soundboard.editor.autoNormalize')}
                </span>
                <input
                  type="checkbox"
                  checked={editingPad.autoNormalize}
                  onChange={(e) =>
                    setEditingPad({ ...editingPad, autoNormalize: e.target.checked })
                  }
                  className="accent-[var(--accent-primary)]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/60 px-3 py-2">
                <span className="text-[var(--text-primary)]">{t('soundboard.editor.duckMic')}</span>
                <input
                  type="checkbox"
                  checked={editingPad.duckMic}
                  onChange={(e) => setEditingPad({ ...editingPad, duckMic: e.target.checked })}
                  className="accent-[var(--accent-primary)]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/60 px-3 py-2">
                <span className="text-[var(--text-primary)]">{t('soundboard.editor.favorite')}</span>
                <input
                  type="checkbox"
                  checked={editingPad.favorite}
                  onChange={(e) => setEditingPad({ ...editingPad, favorite: e.target.checked })}
                  className="accent-[var(--accent-primary)]"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPad(null)}
                className="cursor-pointer rounded-xl border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {t('soundboard.editor.cancel')}
              </button>
              <button
                type="button"
                onClick={() => void handleSavePad()}
                className="cursor-pointer rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-contrast)] hover:opacity-90"
              >
                {t('soundboard.editor.save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
