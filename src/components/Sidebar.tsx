import {
  AudioLines,
  Compass,
  MessageSquarePlus,
  Settings,
  Sliders,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppStore, type NavPage } from '../stores/useAppStore';

interface NavItem {
  id: NavPage;
  labelKey: string;
  icon: LucideIcon;
  milestoneKey?: string;
}

const STUDIO_ITEMS: NavItem[] = [
  { id: 'studio', labelKey: 'nav.studio', icon: Sliders },
  { id: 'voices', labelKey: 'nav.voices', icon: AudioLines, milestoneKey: 'nav.milestoneShort.m34' },
  { id: 'catalog', labelKey: 'nav.catalog', icon: Compass, milestoneKey: 'nav.milestoneShort.m4' },
];

const SYSTEM_ITEMS: NavItem[] = [
  { id: 'settings', labelKey: 'nav.settings', icon: Settings },
  { id: 'feedback', labelKey: 'nav.feedback', icon: MessageSquarePlus },
];

export function Sidebar() {
  const { t } = useTranslation();
  const activePage = useAppStore((s) => s.activePage);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const version = useAppStore((s) => s.appInfo?.version ?? '0.1.0');
  const engineRunning = useAppStore((s) => s.engineTelemetry.isRunning);
  const bypassHrp = useAppStore((s) => s.engineTelemetry.bypassHrp);

  const renderNavButton = (item: NavItem) => {
    const Icon = item.icon;
    const isActive = activePage === item.id;

    return (
      <button
        key={item.id}
        id={`nav-${item.id}`}
        type="button"
        onClick={() => setActivePage(item.id)}
        className={`group relative flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors ${
          isActive
            ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
        }`}
      >
        {isActive && (
          <span
            aria-hidden="true"
            className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[var(--accent-primary)]"
          />
        )}
        <span className="flex items-center gap-3">
          <Icon
            className={`h-4 w-4 shrink-0 ${
              isActive
                ? 'text-[var(--accent-primary)]'
                : 'text-[var(--text-muted)] group-hover:text-[var(--text-secondary)]'
            }`}
          />
          <span>{t(item.labelKey)}</span>
        </span>
        {item.id === 'studio' && engineRunning ? (
          <span
            className={`h-2 w-2 rounded-full ${
              bypassHrp ? 'bg-[var(--status-warning)]' : 'bg-[var(--status-success)]'
            }`}
            title={bypassHrp ? t('studio.health.statusBypass') : t('studio.health.statusRunning')}
          />
        ) : item.milestoneKey ? (
          <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-[var(--text-muted)]">
            {t(item.milestoneKey)}
          </span>
        ) : null}
      </button>
    );
  };

  return (
    <aside className="relative z-10 flex w-60 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/95 px-3.5 py-5">
      {/* Studio Brand Header */}
      <div className="mb-6 flex items-center gap-3 px-2">
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] shadow-sm"
          aria-hidden="true"
        >
          <svg viewBox="0 0 28 28" className="h-5 w-5" fill="none">
            <path
              d="M5 6.5L14 22L23 6.5"
              stroke="var(--accent-primary)"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M14 5.5V13"
              stroke="var(--accent-secondary)"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
          </svg>
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-base font-bold tracking-wider text-[var(--text-primary)]">
              {t('app.name')}
            </span>
            <span className="rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-secondary)]">
              v{version}
            </span>
          </div>
          <p className="truncate text-xs text-[var(--text-muted)]">{t('app.tagline')}</p>
        </div>
      </div>

      {/* Studio Navigation */}
      <nav aria-label="Main navigation" className="flex flex-1 flex-col gap-6">
        <div>
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            {t('nav.sectionStudio')}
          </p>
          <div className="flex flex-col gap-1">{STUDIO_ITEMS.map(renderNavButton)}</div>
        </div>

        <div>
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            {t('nav.sectionSystem')}
          </p>
          <div className="flex flex-col gap-1">{SYSTEM_ITEMS.map(renderNavButton)}</div>
        </div>
      </nav>

      {/* Milestone Footnote */}
      <div className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)]/70 px-3 py-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[var(--text-primary)]">
            {t('app.milestoneBadge')}
          </span>
          <span className="font-mono text-[11px] text-[var(--text-muted)]">
            com.voxlab.studio
          </span>
        </div>
      </div>
    </aside>
  );
}
