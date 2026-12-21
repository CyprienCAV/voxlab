import {
  Activity,
  ArrowRight,
  Cpu,
  Layers,
  Repeat,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../stores/useAppStore';

export function StudioPage() {
  const { t } = useTranslation();
  const setActivePage = useAppStore((s) => s.setActivePage);

  const pipelineSteps = [
    t('studio.pipelineSteps.input'),
    t('studio.pipelineSteps.cleanup'),
    t('studio.pipelineSteps.stretch'),
    t('studio.pipelineSteps.output'),
  ];

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-secondary)]">
            <Sparkles className="h-3.5 w-3.5" />
            <span>{t('studio.badge')}</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {t('studio.title')}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{t('studio.subtitle')}</p>
        </div>

        <button
          id="studio-goto-settings-btn"
          type="button"
          onClick={() => setActivePage('settings')}
          className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90"
        >
          <span>{t('studio.ctaSettings')}</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </header>

      {/* Lock-Free 48 kHz Pipeline Diagram */}
      <section className="studio-panel rounded-2xl p-5">
        <div className="mb-4 flex items-center gap-2">
          <Cpu className="h-4 w-4 text-[var(--accent-primary)]" />
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            {t('studio.pipelineTitle')}
          </h2>
        </div>

        <div className="grid gap-3 md:grid-cols-4">
          {pipelineSteps.map((step, idx) => (
            <div
              key={step}
              className="relative flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 p-3.5"
            >
              <span className="font-mono text-[11px] font-semibold text-[var(--accent-secondary)]">
                0{idx + 1}
              </span>
              <p className="mt-2 text-xs font-medium leading-snug text-[var(--text-primary)]">
                {step}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Upcoming Studio Modules */}
      <div className="grid gap-4 md:grid-cols-2">
        <article className="studio-panel rounded-2xl p-5">
          <Repeat className="mb-3 h-5 w-5 text-[var(--accent-primary)]" />
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {t('studio.cards.loop.title')}
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {t('studio.cards.loop.desc')}
          </p>
        </article>

        <article className="studio-panel rounded-2xl p-5">
          <Layers className="mb-3 h-5 w-5 text-[var(--accent-primary)]" />
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {t('studio.cards.rack.title')}
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {t('studio.cards.rack.desc')}
          </p>
        </article>

        <article className="studio-panel rounded-2xl p-5">
          <Sliders className="mb-3 h-5 w-5 text-[var(--accent-primary)]" />
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {t('studio.cards.macros.title')}
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {t('studio.cards.macros.desc')}
          </p>
        </article>

        <article className="studio-panel rounded-2xl p-5">
          <Activity className="mb-3 h-5 w-5 text-[var(--accent-primary)]" />
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {t('studio.cards.health.title')}
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {t('studio.cards.health.desc')}
          </p>
        </article>
      </div>
    </div>
  );
}
