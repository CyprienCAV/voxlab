import {
  ArrowRight,
  Compass,
  DownloadCloud,
  HardDrive,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../stores/useAppStore';

export function CatalogPage() {
  const { t } = useTranslation();
  const setActivePage = useAppStore((s) => s.setActivePage);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-secondary)]">
            <Sparkles className="h-3.5 w-3.5" />
            <span>{t('catalog.badge')}</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {t('catalog.title')}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{t('catalog.subtitle')}</p>
        </div>

        <button
          id="catalog-request-voice-btn"
          type="button"
          onClick={() => setActivePage('feedback')}
          className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90"
        >
          <span>{t('catalog.ctaFeedback')}</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </header>

      {/* Catalog Source Banner */}
      <section className="studio-panel flex flex-col items-center rounded-2xl px-6 py-10 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)]">
          <Compass className="h-7 w-7 text-[var(--accent-primary)]" />
        </div>
        <p className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)]/80 px-3 py-1 font-mono text-xs text-[var(--text-secondary)]">
          {t('catalog.repoLabel')}
        </p>
      </section>

      {/* Planned Catalog Pillars */}
      <div className="grid gap-4 md:grid-cols-3">
        <article className="studio-panel rounded-2xl p-5">
          <DownloadCloud className="mb-3 h-5 w-5 text-[var(--accent-primary)]" />
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {t('catalog.cards.ondemand.title')}
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {t('catalog.cards.ondemand.desc')}
          </p>
        </article>

        <article className="studio-panel rounded-2xl p-5">
          <ShieldCheck className="mb-3 h-5 w-5 text-[var(--accent-primary)]" />
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {t('catalog.cards.security.title')}
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {t('catalog.cards.security.desc')}
          </p>
        </article>

        <article className="studio-panel rounded-2xl p-5">
          <HardDrive className="mb-3 h-5 w-5 text-[var(--accent-primary)]" />
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {t('catalog.cards.preview.title')}
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {t('catalog.cards.preview.desc')}
          </p>
        </article>
      </div>
    </div>
  );
}
