import {
  AudioLines,
  Compass,
  Grid,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
  PictureInPicture2,
  Settings,
  Sliders,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppStore, type NavPage } from '../stores/useAppStore';
import { VoxLabLogo } from './brand/VoxLabLogo';

interface NavItem {
  id: NavPage;
  labelKey: string;
  icon: LucideIcon;
  milestoneKey?: string;
}

const STUDIO_ITEMS: NavItem[] = [
  { id: 'voices', labelKey: 'nav.voices', icon: AudioLines },
  { id: 'studio', labelKey: 'nav.studio', icon: Sliders },
  { id: 'soundboard', labelKey: 'nav.soundboard', icon: Grid },
  { id: 'catalog', labelKey: 'nav.catalog', icon: Compass },
];

const SYSTEM_ITEMS: NavItem[] = [
  { id: 'settings', labelKey: 'nav.settings', icon: Settings },
  { id: 'feedback', labelKey: 'nav.feedback', icon: MessageSquarePlus },
];

export function Sidebar() {
  const { t } = useTranslation();
  const activePage = useAppStore((s) => s.activePage);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const collapsed = useAppStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const toggleCompactWindow = useAppStore((s) => s.toggleCompactWindow);
  const version = useAppStore((s) => s.appInfo?.version ?? '1.0.0');
  const engineRunning = useAppStore((s) => s.engineTelemetry.isRunning);
  const bypassHrp = useAppStore((s) => s.engineTelemetry.bypassHrp);
  const activeSoundSlots = useAppStore((s) => s.engineTelemetry.activeSoundboardSlots);
  const updateResult = useAppStore((s) => s.updateResult);

  const renderNavButton = (item: NavItem) => {
    const Icon = item.icon;
    const isActive = activePage === item.id;
    const label = t(item.labelKey);

    return (
      <button
        key={item.id}
        id={`nav-${item.id}`}
        type="button"
        title={collapsed ? label : undefined}
        aria-label={label}
        onClick={() => setActivePage(item.id)}
        className={`group relative flex w-full cursor-pointer items-center rounded-xl text-left text-sm font-medium transition-colors ${
          collapsed ? 'justify-center px-2 py-2.5' : 'justify-between px-3 py-2.5'
        } ${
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
        <span className={`flex items-center ${collapsed ? 'justify-center' : 'gap-3'}`}>
          <Icon
            className={`h-4 w-4 shrink-0 ${
              isActive
                ? 'text-[var(--accent-primary)]'
                : 'text-[var(--text-muted)] group-hover:text-[var(--text-secondary)]'
            }`}
          />
          {!collapsed && <span>{label}</span>}
        </span>

        {!collapsed &&
          (item.id === 'studio' && engineRunning ? (
            <span
              className={`h-2 w-2 rounded-full ${
                bypassHrp ? 'bg-[var(--status-warning)]' : 'bg-[var(--status-success)]'
              }`}
              title={
                bypassHrp ? t('studio.health.statusBypass') : t('studio.health.statusRunning')
              }
            />
          ) : item.id === 'soundboard' && activeSoundSlots > 0 ? (
            <span className="rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-secondary)]">
              {activeSoundSlots}
            </span>
          ) : item.id === 'settings' && updateResult?.status === 'available' ? (
            <span
              className="h-2 w-2 rounded-full bg-[var(--accent-primary)]"
              title={updateResult.message}
            />
          ) : item.milestoneKey ? (
            <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-[var(--text-muted)]">
              {t(item.milestoneKey)}
            </span>
          ) : null)}

        {collapsed && item.id === 'studio' && engineRunning && (
          <span
            className={`absolute right-2 top-2 h-1.5 w-1.5 rounded-full ${
              bypassHrp ? 'bg-[var(--status-warning)]' : 'bg-[var(--status-success)]'
            }`}
          />
        )}
      </button>
    );
  };

  return (
    <aside
      className={`relative z-10 flex shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/95 py-4 transition-[width] duration-200 ${
        collapsed ? 'w-[74px] px-2.5' : 'w-60 px-3.5'
      }`}
    >
      {/* Brand header — full stacked lockup when expanded, pure V mark when collapsed */}
      <div
        className={`relative mb-5 flex flex-col items-center ${
          collapsed
            ? 'gap-2.5 pt-1'
            : 'rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/55 px-3 pb-3 pt-4'
        }`}
      >
        <button
          id="sidebar-toggle-btn"
          type="button"
          onClick={toggleSidebar}
          title={collapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')}
          aria-label={collapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')}
          className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-transparent text-[var(--text-muted)] transition-colors hover:border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] ${
            collapsed ? 'order-2' : 'absolute right-2 top-2'
          }`}
        >
          {collapsed ? (
            <PanelLeftOpen className="h-3.5 w-3.5" />
          ) : (
            <PanelLeftClose className="h-3.5 w-3.5" />
          )}
        </button>

        {collapsed ? (
          <div className="order-1 flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--accent-border)]/70 bg-[var(--bg-app)]/80">
            <VoxLabLogo variant="mark" size={32} />
          </div>
        ) : (
          <>
            <VoxLabLogo variant="full" size={142} />
            <div className="mt-2 flex items-center gap-2">
              <span className="rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-secondary)]">
                v{version}
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">
                {t('app.milestoneBadge')}
              </span>
            </div>
          </>
        )}
      </div>

      <nav
        aria-label="Main navigation"
        className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto pr-0.5"
      >
        <div>
          {!collapsed && (
            <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {t('nav.sectionStudio')}
            </p>
          )}
          <div className="flex flex-col gap-1">{STUDIO_ITEMS.map(renderNavButton)}</div>
        </div>

        <div>
          {!collapsed && (
            <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {t('nav.sectionSystem')}
            </p>
          )}
          {collapsed && <div className="mx-2 mb-2 h-px bg-[var(--border-subtle)]" />}
          <div className="flex flex-col gap-1">{SYSTEM_ITEMS.map(renderNavButton)}</div>
        </div>
      </nav>

      {/* Quick Compact Mini-Window Launcher */}
      <button
        id="sidebar-compact-btn"
        type="button"
        onClick={() => void toggleCompactWindow()}
        title={t('nav.compactWindowTooltip')}
        className={`mt-3 flex cursor-pointer items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] ${
          collapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2'
        }`}
      >
        <span className="flex items-center gap-2">
          <PictureInPicture2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
          {!collapsed && <span>{t('nav.compactWindow')}</span>}
        </span>
      </button>

      {!collapsed && (
        <div className="mt-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)]/70 px-3 py-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--text-primary)]">{t('app.tagline')}</span>
            <span className="font-mono text-[10px] text-[var(--text-muted)]">
              com.voxlab.studio
            </span>
          </div>
        </div>
      )}
    </aside>
  );
}
