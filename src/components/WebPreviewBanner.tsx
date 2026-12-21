import { Globe } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../stores/useAppStore';

export function WebPreviewBanner() {
  const { t } = useTranslation();
  const isTauri = useAppStore((s) => s.isTauri);

  if (isTauri) {
    return null;
  }

  return (
    <div
      role="status"
      className="relative z-20 flex items-center justify-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-1.5 text-xs text-[var(--text-secondary)]"
    >
      <Globe className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
      <span className="truncate font-medium">{t('app.webPreviewBanner')}</span>
    </div>
  );
}
