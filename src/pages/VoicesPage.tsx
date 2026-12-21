import {
  AudioLines,
  ArrowRight,
  Heart,
  Clock,
  Search,
  Package,
  Keyboard,
  Sparkles,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../stores/useAppStore';

export function VoicesPage() {
  const { t } = useTranslation();
  const setActivePage = useAppStore((s) => s.setActivePage);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-secondary)]">
            <Sparkles className="h-3.5 w-3.5" />
            <span>{t('voices.badge')}</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {t('voices.title')}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{t('voices.subtitle')}</p>
        </div>

        <button
          id="voices-goto-settings-btn"
          type="button"
          onClick={() => setActivePage('settings')}
          className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90"
        >
          <span>{t('voices.ctaSettings')}</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </header>

      {/* Toolbar Preview */}
      <div className="studio-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            disabled
            placeholder={t('voices.searchPlaceholder')}
            className="studio-input w-full cursor-not-allowed pl-9 opacity-60"
          />
        </div>
        <div className="flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-1 text-xs">
          <span className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-soft)] px-3 py-1.5 font-semibold text-[var(--text-primary)]">
            <AudioLines className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            {t('voices.tabs.all')}
          </span>
          <span className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[var(--text-muted)]">
            <Heart className="h-3.5 w-3.5" />
            {t('voices.tabs.favorites')}
          </span>
          <span className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[var(--text-muted)]">
            <Clock className="h-3.5 w-3.5" />
            {t('voices.tabs.recent')}
          </span>
        </div>
      </div>

      {/* Empty state */}
      <section className="studio-panel flex flex-col items-center rounded-2xl px-6 py-10 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)]">
          <AudioLines className="h-7 w-7 text-[var(--accent-primary)]" />
        </div>
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">
          {t('voices.emptyTitle')}
        </h2>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-[var(--text-secondary)]">
          {t('voices.emptyDesc')}
        </p>
      </section>

      {/* Upcoming capabilities */}
      <div className="grid gap-4 md:grid-cols-3">
        <article className="studio-panel rounded-2xl p-5">
          <Heart className="mb-3 h-5 w-5 text-[var(--accent-primary)]" />
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {t('voices.cards.presets.title')}
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {t('voices.cards.presets.desc')}
          </p>
        </article>

        <article className="studio-panel rounded-2xl p-5">
          <Package className="mb-3 h-5 w-5 text-[var(--accent-primary)]" />
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {t('voices.cards.voxpack.title')}
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {t('voices.cards.voxpack.desc')}
          </p>
        </article>

        <article className="studio-panel rounded-2xl p-5">
          <Keyboard className="mb-3 h-5 w-5 text-[var(--accent-primary)]" />
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {t('voices.cards.hotkeys.title')}
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {t('voices.cards.hotkeys.desc')}
          </p>
        </article>
      </div>
    </div>
  );
}
