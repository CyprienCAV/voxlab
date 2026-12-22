import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  CloudOff,
  Compass,
  Cpu,
  Download,
  Loader2,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Square,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { CatalogPackView } from '../lib/tauriBridge';
import { useAppStore } from '../stores/useAppStore';

const CATEGORIES = ['all', 'radio', 'boss', 'human', 'scifi', 'ambiance'] as const;
type StatusFilter = 'all' | 'installed' | 'updates';

function normalizeCatalogCategory(raw: string): string {
  const key = raw.trim().toLowerCase();
  if (key === 'radio') return 'radio';
  if (key === 'boss' || key === 'monster' || key === 'monsters') return 'boss';
  if (key === 'human' || key === 'humain' || key === 'character') return 'human';
  if (key === 'scifi' || key === 'sci-fi' || key === 'robot') return 'scifi';
  return 'ambiance';
}

function formatBytes(bytes: number, lang: string): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return lang === 'en' ? '0 B' : '0 o';
  if (bytes < 1024) return `${bytes} ${lang === 'en' ? 'B' : 'o'}`;
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb.toFixed(kb >= 100 ? 0 : 1)} ${lang === 'en' ? 'KB' : 'Ko'}`;
  }
  const mb = kb / 1024;
  return `${mb.toFixed(mb >= 10 ? 1 : 2)} ${lang === 'en' ? 'MB' : 'Mo'}`;
}

export function CatalogPage() {
  const { t } = useTranslation();
  const config = useAppStore((s) => s.config);
  const activePresetId = useAppStore(
    (s) => s.engineState?.activePresetId ?? s.config.activePresetId,
  );
  const catalogResult = useAppStore((s) => s.catalogResult);
  const isFetchingCatalog = useAppStore((s) => s.isFetchingCatalog);
  const catalogProgress = useAppStore((s) => s.catalogProgress);
  const catalogNotice = useAppStore((s) => s.catalogNotice);
  const removingPackId = useAppStore((s) => s.removingPackId);

  const fetchCatalog = useAppStore((s) => s.fetchCatalog);
  const installCatalogPack = useAppStore((s) => s.installCatalogPack);
  const removeCatalogPack = useAppStore((s) => s.removeCatalogPack);
  const activatePreset = useAppStore((s) => s.activatePreset);
  const clearCatalogNotice = useAppStore((s) => s.clearCatalogNotice);
  const setActivePage = useAppStore((s) => s.setActivePage);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [playingPreviewId, setPlayingPreviewId] = useState<string | null>(null);

  // Simple native HTML <audio> element for pre-install sample previews (ZERO JS DSP)
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!catalogResult && !isFetchingCatalog) {
      void fetchCatalog(false);
    }
  }, [catalogResult, isFetchingCatalog, fetchCatalog]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
        audioRef.current = null;
      }
    };
  }, []);

  const stopPreviewAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setPlayingPreviewId(null);
  };

  const handleTogglePreview = (pack: CatalogPackView) => {
    if (!pack.previewUrl) return;
    if (playingPreviewId === pack.id) {
      stopPreviewAudio();
      return;
    }
    stopPreviewAudio();
    const el = new Audio(pack.previewUrl);
    el.preload = 'none';
    el.onended = () => setPlayingPreviewId(null);
    el.onerror = () => setPlayingPreviewId(null);
    audioRef.current = el;
    setPlayingPreviewId(pack.id);
    void el.play().catch(() => {
      setPlayingPreviewId(null);
    });
  };

  const lang = config.language;
  const potatoMode = config.potatoMode;
  const packs = catalogResult?.packs ?? [];

  const installedCount = useMemo(
    () => packs.filter((p) => p.status === 'installed' || p.status === 'update_available').length,
    [packs],
  );
  const updatesCount = useMemo(
    () => packs.filter((p) => p.status === 'update_available').length,
    [packs],
  );

  const filteredPacks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return packs.filter((pack) => {
      if (statusFilter === 'installed' && pack.status === 'available') return false;
      if (statusFilter === 'updates' && pack.status !== 'update_available') return false;
      if (category !== 'all' && normalizeCatalogCategory(pack.category) !== category) {
        return false;
      }
      if (!q) return true;
      const displayName = lang === 'en' ? (pack.nameEn || pack.name) : pack.name;
      const displayDesc = lang === 'en' ? (pack.descriptionEn || pack.description) : pack.description;
      return (
        displayName.toLowerCase().includes(q) ||
        displayDesc.toLowerCase().includes(q) ||
        pack.author.toLowerCase().includes(q) ||
        pack.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });
  }, [packs, search, category, statusFilter, lang]);

  const performanceBadge = (pack: CatalogPackView) => {
    if (pack.requiresGpu) {
      return {
        label: t('catalog.badges.gpuRequired'),
        cls: 'border-[var(--status-warning)]/40 bg-[var(--status-warning)]/15 text-[var(--status-warning)]',
      };
    }
    switch (pack.performanceTier) {
      case 'ultra-light':
        return {
          label: t('catalog.badges.ultraLightCpu'),
          cls: 'border-[var(--status-success)]/35 bg-[var(--status-success)]/12 text-[var(--status-success)]',
        };
      case 'light':
        return {
          label: t('catalog.badges.lightCpu'),
          cls: 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-secondary)]',
        };
      case 'medium':
        return {
          label: t('catalog.badges.mediumCpu'),
          cls: 'border-[var(--status-warning)]/35 bg-[var(--status-warning)]/12 text-[var(--status-warning)]',
        };
      default:
        return {
          label: t('catalog.badges.heavyCpu'),
          cls: 'border-[var(--status-danger)]/35 bg-[var(--status-danger)]/12 text-[var(--status-danger)]',
        };
    }
  };

  const isEmptyRemote =
    !isFetchingCatalog &&
    catalogResult !== null &&
    catalogResult.packs.length === 0 &&
    (catalogResult.status === 'not_published' || catalogResult.status === 'network_error');

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 pb-4">
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {t('catalog.title')}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{t('catalog.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="catalog-refresh-btn"
            type="button"
            disabled={isFetchingCatalog}
            onClick={() => void fetchCatalog(true)}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] disabled:cursor-wait disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[var(--accent-primary)] ${
                isFetchingCatalog && !potatoMode ? 'animate-spin' : ''
              }`}
            />
            <span>{isFetchingCatalog ? t('catalog.refreshing') : t('catalog.refresh')}</span>
          </button>

          <button
            id="catalog-request-voice-btn"
            type="button"
            onClick={() => setActivePage('feedback')}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-contrast)] transition-opacity hover:opacity-90"
          >
            <span>{t('catalog.ctaFeedback')}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Offline Cache Banner */}
      {catalogResult?.status === 'offline_cache' && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--status-warning)]/40 bg-[var(--status-warning)]/12 px-4 py-2.5 text-xs text-[var(--status-warning)]"
        >
          <span className="flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>{t('catalog.notices.offlineCacheBanner')}</span>
          </span>
          <button
            type="button"
            onClick={() => void fetchCatalog(true)}
            className="cursor-pointer rounded-lg border border-[var(--status-warning)]/40 px-2.5 py-1 text-[11px] font-semibold hover:bg-[var(--status-warning)]/15"
          >
            {t('catalog.actions.retry')}
          </button>
        </div>
      )}

      {/* Action Feedback Notice */}
      {catalogNotice && (
        <div
          role={catalogNotice.tone === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs ${
            catalogNotice.tone === 'success'
              ? 'border-[var(--status-success)]/40 bg-[var(--status-success)]/12 text-[var(--status-success)]'
              : catalogNotice.tone === 'error'
                ? 'border-[var(--status-danger)]/40 bg-[var(--status-danger)]/12 text-[var(--status-danger)]'
                : 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
          }`}
        >
          <span className="flex items-center gap-2">
            {catalogNotice.tone === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            <span>{catalogNotice.message}</span>
          </span>
          <button
            type="button"
            onClick={clearCatalogNotice}
            className="cursor-pointer font-bold opacity-80 hover:opacity-100"
          >
            ×
          </button>
        </div>
      )}

      {/* Search Bar, Status Filter (All / Installed / Updates) & Category Pills */}
      <section className="studio-panel flex flex-col gap-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              id="catalog-search-input"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('catalog.searchPlaceholder')}
              className="studio-input w-full pl-10"
            />
          </div>

          <div className="flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-1 text-xs">
            {(
              [
                { id: 'all', label: t('catalog.statusFilters.all'), count: packs.length },
                {
                  id: 'installed',
                  label: t('catalog.statusFilters.installed'),
                  count: installedCount,
                },
                {
                  id: 'updates',
                  label: t('catalog.statusFilters.updates'),
                  count: updatesCount,
                },
              ] as const
            ).map((item) => {
              const active = statusFilter === item.id;
              return (
                <button
                  key={item.id}
                  id={`catalog-status-filter-${item.id}`}
                  type="button"
                  onClick={() => setStatusFilter(item.id)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                    active
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-contrast)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span>{item.label}</span>
                  <span
                    className={`rounded px-1.5 py-0.2 font-mono text-[10px] ${
                      active ? 'bg-black/15' : 'bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                    }`}
                  >
                    {item.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  id={`catalog-category-${cat}`}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-secondary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-app)]/60 text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {t(`catalog.categories.${cat}`)}
                </button>
              );
            })}
          </div>

          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--text-muted)]">
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            <span>{t('catalog.badges.verifiedSha')}</span>
          </span>
        </div>
      </section>

      {/* Main Content Area: Loading / Honest Empty-Offline / Voice Grid */}
      {isFetchingCatalog && !catalogResult ? (
        <div className="studio-panel flex flex-col items-center justify-center gap-3 rounded-2xl px-6 py-14 text-center">
          <Loader2
            className={`h-7 w-7 text-[var(--accent-primary)] ${!potatoMode ? 'animate-spin' : ''}`}
          />
          <p className="text-sm text-[var(--text-secondary)]">{t('catalog.empty.loading')}</p>
        </div>
      ) : isEmptyRemote ? (
        <section className="studio-panel flex flex-col items-center rounded-2xl px-6 py-12 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)]">
            {catalogResult.status === 'not_published' ? (
              <Compass className="h-7 w-7 text-[var(--accent-primary)]" />
            ) : (
              <CloudOff className="h-7 w-7 text-[var(--accent-primary)]" />
            )}
          </div>
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            {catalogResult.status === 'not_published'
              ? t('catalog.empty.notPublishedTitle')
              : t('catalog.empty.networkErrorTitle')}
          </h2>
          <p className="mt-2 max-w-xl text-xs leading-relaxed text-[var(--text-secondary)]">
            {catalogResult.status === 'not_published'
              ? t('catalog.empty.notPublishedDesc')
              : t('catalog.empty.networkErrorDesc')}
          </p>
          <p className="mt-4 max-w-full truncate rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)]/80 px-3 py-1.5 font-mono text-[11px] text-[var(--text-muted)]">
            {t('catalog.sourceLabel')} : {catalogResult.sourceUrl}
          </p>
          {catalogResult.errorMessage && (
            <p className="mt-2 font-mono text-[11px] text-[var(--text-muted)]">
              {catalogResult.errorMessage}
            </p>
          )}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <button
              id="catalog-retry-btn"
              type="button"
              onClick={() => void fetchCatalog(true)}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-[var(--accent-contrast)] transition-opacity hover:opacity-90"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{t('catalog.actions.retry')}</span>
            </button>
            <button
              type="button"
              onClick={() => setActivePage('feedback')}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)]"
            >
              <span>{t('catalog.ctaFeedback')}</span>
            </button>
          </div>
        </section>
      ) : filteredPacks.length === 0 ? (
        <div className="studio-panel rounded-2xl p-10 text-center text-sm text-[var(--text-secondary)]">
          {t('catalog.empty.noMatch')}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredPacks.map((pack) => {
            const displayName = lang === 'en' ? (pack.nameEn || pack.name) : pack.name;
            const displayDesc =
              lang === 'en' ? (pack.descriptionEn || pack.description) : pack.description;
            const perf = performanceBadge(pack);
            const progress = catalogProgress[pack.id];
            const isWorking =
              progress !== undefined &&
              (progress.stage === 'downloading' ||
                progress.stage === 'verifying' ||
                progress.stage === 'extracting');
            const isRemoving = removingPackId === pack.id;
            const isActiveVoice = pack.status !== 'available' && activePresetId === pack.id;
            const isPlayingPreview = playingPreviewId === pack.id;

            const progressText = progress
              ? progress.stage === 'verifying'
                ? t('catalog.progress.verifying')
                : progress.stage === 'extracting'
                  ? t('catalog.progress.extracting')
                  : t('catalog.progress.downloading', {
                      percent: Math.round(progress.percent),
                    })
              : null;

            return (
              <article
                key={pack.id}
                className={`studio-panel flex flex-col justify-between gap-4 rounded-2xl p-5 transition-all ${
                  isActiveVoice
                    ? 'border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)]'
                    : 'hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex flex-col gap-2.5">
                  {/* Top Title + Version + Status */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h2 className="truncate text-base font-bold text-[var(--text-primary)]">
                          {displayName}
                        </h2>
                        {isActiveVoice && (
                          <span className="rounded-md bg-[var(--accent-primary)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-contrast)]">
                            {t('catalog.badges.active')}
                          </span>
                        )}
                        {!isActiveVoice && pack.status === 'installed' && (
                          <span className="rounded-md border border-[var(--status-success)]/40 bg-[var(--status-success)]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--status-success)]">
                            {t('catalog.badges.installed')}
                          </span>
                        )}
                        {pack.status === 'update_available' && (
                          <span className="rounded-md border border-[var(--status-warning)]/40 bg-[var(--status-warning)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--status-warning)]">
                            {t('catalog.badges.updateAvailable')}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                        {pack.author} · v{pack.version}
                        {pack.status === 'update_available' && pack.installedVersion
                          ? ` (v${pack.installedVersion})`
                          : ''}
                      </p>
                    </div>

                    <span className="shrink-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                      {formatBytes(pack.sizeBytes, lang)}
                    </span>
                  </div>

                  {/* Description */}
                  <p className="line-clamp-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {displayDesc}
                  </p>

                  {/* Performance Badge + Tags */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px] font-semibold">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 ${perf.cls}`}
                    >
                      <Cpu className="h-3 w-3" />
                      <span>{perf.label}</span>
                    </span>
                    {pack.tags.slice(0, 4).map((tag) => (
                      <span
                        key={tag}
                        className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)]/65 px-2 py-0.5 font-medium text-[var(--text-muted)]"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Download & Verification Progress Bar */}
                {isWorking && progress && (
                  <div className="flex flex-col gap-1.5 rounded-xl border border-[var(--accent-border)] bg-[var(--bg-app)]/75 p-2.5">
                    <div className="flex items-center justify-between text-[11px] font-medium text-[var(--accent-secondary)]">
                      <span>{progressText}</span>
                      <span className="font-mono">{Math.round(progress.percent)}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                      <div
                        className="h-full rounded-full bg-[var(--accent-primary)] transition-[width] duration-150"
                        style={{
                          width: `${Math.max(6, Math.min(100, progress.percent || 10))}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Card Action Row: Audio Preview + Contextual Install/Activate/Update/Remove */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
                  <button
                    type="button"
                    disabled={!pack.previewUrl}
                    title={
                      pack.previewUrl
                        ? isPlayingPreview
                          ? t('catalog.preview.stop')
                          : t('catalog.preview.play')
                        : t('catalog.preview.unavailableTooltip')
                    }
                    onClick={() => handleTogglePreview(pack)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                      pack.previewUrl
                        ? isPlayingPreview
                          ? 'cursor-pointer border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-secondary)]'
                          : 'cursor-pointer border-[var(--border-subtle)] bg-[var(--bg-app)]/70 text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                        : 'cursor-not-allowed border-[var(--border-subtle)] bg-[var(--bg-app)]/40 text-[var(--text-muted)] opacity-55'
                    }`}
                  >
                    {isPlayingPreview ? (
                      <>
                        <Square className="h-3 w-3 fill-current" />
                        <span>{t('catalog.preview.stop')}</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3 w-3" />
                        <span>{t('catalog.preview.play')}</span>
                      </>
                    )}
                  </button>

                  <div className="flex items-center gap-1.5">
                    {pack.status === 'available' && (
                      <button
                        type="button"
                        disabled={isWorking}
                        onClick={() => void installCatalogPack(pack.id)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-[11px] font-bold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:cursor-wait disabled:opacity-55"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>{t('catalog.actions.install')}</span>
                      </button>
                    )}

                    {pack.status === 'update_available' && (
                      <>
                        <button
                          type="button"
                          disabled={isWorking || isRemoving}
                          onClick={() => void installCatalogPack(pack.id)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-[11px] font-bold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:cursor-wait disabled:opacity-55"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>{t('catalog.actions.update')}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isWorking || isRemoving}
                          onClick={() => void removeCatalogPack(pack.id, displayName)}
                          title={t('catalog.actions.remove')}
                          className="cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-1.5 text-[var(--text-muted)] hover:border-[var(--status-danger)]/40 hover:text-[var(--status-danger)] disabled:opacity-45"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}

                    {pack.status === 'installed' && (
                      <>
                        <button
                          type="button"
                          disabled={isRemoving}
                          onClick={() => void activatePreset(pack.id)}
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold transition-colors ${
                            isActiveVoice
                              ? 'border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-secondary)]'
                              : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>
                            {isActiveVoice
                              ? t('catalog.actions.active')
                              : t('catalog.actions.activate')}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={isRemoving}
                          onClick={() => void removeCatalogPack(pack.id, displayName)}
                          title={t('catalog.actions.remove')}
                          className="cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-1.5 text-[var(--text-muted)] hover:border-[var(--status-danger)]/40 hover:text-[var(--status-danger)] disabled:opacity-45"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
