import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AudioLines,
  Check,
  ClipboardPaste,
  Clock,
  Copy,
  Download,
  Layers,
  Plus,
  Search,
  Sliders,
  Star,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { VoicePreset } from '../lib/tauriBridge';
import { useAppStore } from '../stores/useAppStore';

type FilterTab = 'all' | 'favorites' | 'recent';

const CATEGORIES = [
  'all',
  'utility',
  'radio',
  'boss',
  'human',
  'character',
  'scifi',
  'ambiance',
  'custom',
] as const;

export function VoicesPage() {
  const { t } = useTranslation();
  const presets = useAppStore((s) => s.presets);
  const config = useAppStore((s) => s.config);
  const activePresetId = useAppStore(
    (s) => s.engineState?.activePresetId ?? s.config.activePresetId,
  );
  const studioNotice = useAppStore((s) => s.studioNotice);
  const engineError = useAppStore((s) => s.engineError);

  const activatePreset = useAppStore((s) => s.activatePreset);
  const savePreset = useAppStore((s) => s.savePreset);
  const duplicatePreset = useAppStore((s) => s.duplicatePreset);
  const deletePreset = useAppStore((s) => s.deletePreset);
  const toggleFavoritePreset = useAppStore((s) => s.toggleFavoritePreset);
  const exportVoxpack = useAppStore((s) => s.exportVoxpack);
  const importVoxpackBytes = useAppStore((s) => s.importVoxpackBytes);
  const encodeVoxcode = useAppStore((s) => s.encodeVoxcode);
  const decodeVoxcode = useAppStore((s) => s.decodeVoxcode);
  const createNewVoice = useAppStore((s) => s.createNewVoice);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const clearStudioNotice = useAppStore((s) => s.clearStudioNotice);
  const clearEngineError = useAppStore((s) => s.clearEngineError);

  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<FilterTab>('all');
  const [category, setCategory] = useState<string>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // VoxCode Import Modal state
  const [showVoxcodeModal, setShowVoxcodeModal] = useState(false);
  const [voxcodeInput, setVoxcodeInput] = useState('');
  const [voxcodePreview, setVoxcodePreview] = useState<VoicePreset | null>(null);
  const [voxcodeError, setVoxcodeError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const favoriteSet = useMemo(
    () => new Set(config.favoritePresetIds ?? []),
    [config.favoritePresetIds],
  );
  const recentOrder = useMemo(
    () => config.recentPresetIds ?? [],
    [config.recentPresetIds],
  );

  const filteredPresets = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = presets.filter((preset) => {
      if (tab === 'favorites' && !favoriteSet.has(preset.id)) return false;
      if (tab === 'recent' && !recentOrder.includes(preset.id)) return false;
      if (category !== 'all' && preset.category !== category) return false;
      if (!q) return true;
      return (
        preset.name.toLowerCase().includes(q) ||
        preset.description.toLowerCase().includes(q) ||
        preset.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => {
      if (tab === 'recent') {
        return recentOrder.indexOf(a.id) - recentOrder.indexOf(b.id);
      }
      // Pin favorites to top, then keep original first
      const favDiff = Number(favoriteSet.has(b.id)) - Number(favoriteSet.has(a.id));
      if (favDiff !== 0) return favDiff;
      if (a.id === 'original') return -1;
      if (b.id === 'original') return 1;
      return a.name.localeCompare(b.name);
    });
  }, [presets, search, tab, category, favoriteSet, recentOrder]);

  const handleCopyVoxcode = async (presetId: string) => {
    const code = await encodeVoxcode(presetId);
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(presetId);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const buffer = await file.arrayBuffer();
    const imported = await importVoxpackBytes(Array.from(new Uint8Array(buffer)));
    if (imported) {
      await activatePreset(imported.id);
    }
  };

  const handleInspectVoxcode = async () => {
    setVoxcodeError(null);
    setVoxcodePreview(null);
    if (!voxcodeInput.trim()) return;
    try {
      const decoded = await decodeVoxcode(voxcodeInput.trim());
      setVoxcodePreview(decoded);
    } catch (err) {
      setVoxcodeError(typeof err === 'string' ? err : err instanceof Error ? err.message : String(err));
    }
  };

  const handleImportVoxcodePreview = async () => {
    if (!voxcodePreview) return;
    const uniqueId =
      voxcodePreview.id === 'original'
        ? `voxcode-${Date.now().toString(36)}`
        : presets.some((p) => p.id === voxcodePreview.id)
          ? `${voxcodePreview.id}-${Date.now().toString(36).slice(-4)}`
          : voxcodePreview.id;
    const saved = await savePreset({
      ...voxcodePreview,
      id: uniqueId,
      builtIn: false,
    });
    if (saved) {
      await activatePreset(saved.id);
      setShowVoxcodeModal(false);
      setVoxcodeInput('');
      setVoxcodePreview(null);
    }
  };

  const tierBadgeClass = (tier: string) => {
    switch (tier) {
      case 'ultra-light':
        return 'bg-[var(--status-success)]/15 text-[var(--status-success)]';
      case 'light':
        return 'bg-[var(--accent-soft)] text-[var(--accent-secondary)]';
      case 'medium':
        return 'bg-[var(--status-warning)]/15 text-[var(--status-warning)]';
      default:
        return 'bg-[var(--status-danger)]/15 text-[var(--status-danger)]';
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 pb-4">
      <input
        ref={fileInputRef}
        type="file"
        accept=".voxpack,.zip"
        className="hidden"
        onChange={(e) => void handleFileChange(e)}
      />

      {/* Header & Top Action Buttons */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {t('voices.title')}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{t('voices.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="voices-import-voxpack-btn"
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
          >
            <Upload className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            <span>{t('voices.importVoxpack')}</span>
          </button>

          <button
            id="voices-paste-voxcode-btn"
            type="button"
            title={t('voices.voxcodeTechTip')}
            onClick={() => {
              setVoxcodeError(null);
              setVoxcodePreview(null);
              setShowVoxcodeModal(true);
            }}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
          >
            <ClipboardPaste className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            <span>{t('voices.pasteVoxcode')}</span>
          </button>

          <button
            id="voices-new-btn"
            type="button"
            onClick={() => void createNewVoice()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-contrast)] transition-opacity hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
            <span>{t('voices.newVoice')}</span>
          </button>
        </div>
      </header>

      {/* Notices & Errors */}
      {studioNotice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-[var(--status-success)]/40 bg-[var(--status-success)]/12 px-4 py-2.5 text-xs text-[var(--status-success)]"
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

      {engineError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 px-4 py-2.5 text-xs text-[var(--status-danger)]"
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

      {/* Search, Tabs (All / Favorites / Recent) & Category Chips */}
      <section className="studio-panel flex flex-col gap-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              id="voices-search-input"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('voices.searchPlaceholder')}
              className="studio-input w-full pl-10"
            />
          </div>

          <div className="flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-1 text-xs">
            {(
              [
                { id: 'all', icon: AudioLines, label: t('voices.tabs.all') },
                { id: 'favorites', icon: Star, label: t('voices.tabs.favorites') },
                { id: 'recent', icon: Clock, label: t('voices.tabs.recent') },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                    active
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-contrast)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  active
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-secondary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-app)]/60 text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t(`voices.categories.${cat}`)}
              </button>
            );
          })}
        </div>
      </section>

      {/* Preset Cards Grid */}
      {filteredPresets.length === 0 ? (
        <div className="studio-panel rounded-2xl p-10 text-center text-sm text-[var(--text-secondary)]">
          {t('voices.emptyFilter')}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredPresets.map((preset) => {
            const isActive = preset.id === activePresetId;
            const isFavorite = favoriteSet.has(preset.id);

            return (
              <article
                key={preset.id}
                onClick={() => void activatePreset(preset.id)}
                className={`studio-panel group flex cursor-pointer flex-col justify-between gap-4 rounded-2xl p-5 transition-all ${
                  isActive
                    ? 'border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)]'
                    : 'hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate text-base font-bold text-[var(--text-primary)]">
                          {preset.name}
                        </h2>
                        {isActive && (
                          <span className="rounded-md bg-[var(--accent-primary)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-contrast)]">
                            {t('voices.activeBadge')}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {preset.description || t(`voices.categories.${preset.category}`, { defaultValue: preset.category })}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void toggleFavoritePreset(preset.id);
                      }}
                      className="cursor-pointer rounded-lg p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--status-warning)]"
                      aria-label="Toggle favorite"
                    >
                      <Star
                        className={`h-4 w-4 ${
                          isFavorite
                            ? 'fill-[var(--status-warning)] text-[var(--status-warning)]'
                            : ''
                        }`}
                      />
                    </button>
                  </div>

                  {/* Metadata Badges */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                    <span
                      className={`rounded-md px-2 py-0.5 ${tierBadgeClass(preset.performanceTier)}`}
                    >
                      {t(`voices.tiers.${preset.performanceTier}`, {
                        defaultValue: preset.performanceTier,
                      })}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 px-2 py-0.5 text-[var(--text-secondary)]">
                      <Layers className="h-3 w-3" />
                      {t('voices.nodesCount', { count: preset.nodes.length })}
                    </span>
                    {preset.transitionMode === 'glitch_burst' && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[var(--accent-secondary)]">
                        <Zap className="h-3 w-3" />
                        {t('voices.glitchBadge')}
                      </span>
                    )}
                    {preset.builtIn && (
                      <span className="rounded-md border border-[var(--border-subtle)] px-2 py-0.5 text-[var(--text-muted)]">
                        {t('voices.builtInBadge')}
                      </span>
                    )}
                    {preset.source === 'catalog' && (
                      <span className="rounded-md border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 text-[var(--accent-secondary)]">
                        {t('voices.catalogBadge')}
                      </span>
                    )}
                  </div>
                </div>

                {/* Card Quick Actions */}
                <div
                  className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[var(--border-subtle)] pt-3"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={async () => {
                      await activatePreset(preset.id);
                      setActivePage('studio');
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    <Sliders className="h-3 w-3 text-[var(--accent-primary)]" />
                    <span>{t('voices.actions.edit')}</span>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void duplicatePreset(preset.id)}
                      title={t('voices.actions.duplicate')}
                      className="cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 px-2 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                    >
                      {t('voices.actions.duplicate')}
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCopyVoxcode(preset.id)}
                      title={t('voices.actions.copyVoxcode')}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 px-2 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                    >
                      {copiedId === preset.id ? (
                        <>
                          <Check className="h-3 w-3 text-[var(--status-success)]" />
                          <span>{t('voices.actions.copiedVoxcode')}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>{t('voices.actions.copyVoxcode')}</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => void exportVoxpack(preset.id)}
                      title={t('voices.actions.exportVoxpack')}
                      className="cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-1.5 text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>

                    {preset.id !== 'original' && (
                      <button
                        type="button"
                        onClick={() => void deletePreset(preset.id)}
                        title={t('voices.actions.delete')}
                        className="cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-1.5 text-[var(--text-muted)] hover:border-[var(--status-danger)]/40 hover:text-[var(--status-danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* ================================================================= */}
      {/* VOXCODE PASTE & PREVIEW MODAL                                     */}
      {/* ================================================================= */}
      {showVoxcodeModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <div className="studio-panel flex w-full max-w-lg flex-col gap-4 rounded-2xl p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[var(--text-primary)]">
                  {t('voices.voxcodeModal.title')}
                </h2>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {t('voices.voxcodeModal.subtitle')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowVoxcodeModal(false)}
                className="cursor-pointer rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <textarea
              id="voxcode-paste-textarea"
              rows={4}
              value={voxcodeInput}
              onChange={(e) => {
                setVoxcodeInput(e.target.value);
                setVoxcodePreview(null);
                setVoxcodeError(null);
              }}
              placeholder={t('voices.voxcodeModal.placeholder')}
              className="studio-input w-full font-mono text-xs"
            />

            {voxcodeError && (
              <p className="rounded-xl border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 px-3 py-2 text-xs text-[var(--status-danger)]">
                {voxcodeError}
              </p>
            )}

            {voxcodePreview && (
              <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--accent-border)] bg-[var(--bg-app)]/80 p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[var(--text-primary)]">
                    {voxcodePreview.name}
                  </span>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${tierBadgeClass(voxcodePreview.performanceTier)}`}
                  >
                    {t(`voices.tiers.${voxcodePreview.performanceTier}`, {
                      defaultValue: voxcodePreview.performanceTier,
                    })}
                  </span>
                </div>
                {voxcodePreview.description && (
                  <p className="text-[var(--text-secondary)]">{voxcodePreview.description}</p>
                )}
                <div>
                  <p className="mb-1.5 font-semibold text-[var(--accent-secondary)]">
                    {t('voices.voxcodeModal.chainLabel', {
                      count: voxcodePreview.nodes.length,
                    })}
                  </p>
                  {voxcodePreview.nodes.length === 0 ? (
                    <p className="text-[var(--text-muted)]">
                      {t('voices.voxcodeModal.emptyChain')}
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {voxcodePreview.nodes.map((node, i) => (
                        <span
                          key={`${node.id}-${i}`}
                          className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-primary)]"
                        >
                          {i + 1}. {t(`studio.rack.types.${node.type}`)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowVoxcodeModal(false)}
                className="cursor-pointer rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {t('voices.voxcodeModal.cancel')}
              </button>

              {!voxcodePreview ? (
                <button
                  id="voxcode-preview-btn"
                  type="button"
                  disabled={!voxcodeInput.trim()}
                  onClick={() => void handleInspectVoxcode()}
                  className="cursor-pointer rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-contrast)] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {t('voices.voxcodeModal.previewBtn')}
                </button>
              ) : (
                <button
                  id="voxcode-confirm-import-btn"
                  type="button"
                  onClick={() => void handleImportVoxcodePreview()}
                  className="cursor-pointer rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-contrast)]"
                >
                  {t('voices.voxcodeModal.importBtn')}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
