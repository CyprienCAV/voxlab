import { HelpCircle } from 'lucide-react';

interface HelpTipProps {
  text: string;
  label?: string;
}

/**
 * Compact, accessible "?" tooltip used in Simple Mode to expose short plain-language
 * explanations and optional technical terms without cluttering the interface.
 */
export function HelpTip({ text, label }: HelpTipProps) {
  return (
    <span className="group/tip relative inline-flex items-center align-middle">
      <button
        type="button"
        title={text}
        aria-label={label || text}
        onClick={(e) => e.stopPropagation()}
        className="inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:text-[var(--accent-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-primary)]"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>
      <span
        role="tooltip"
        className="pointer-events-none invisible absolute bottom-full left-1/2 z-50 mb-1.5 w-56 -translate-x-1/2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-2 text-left text-[11px] font-normal leading-snug text-[var(--text-primary)] opacity-0 shadow-xl transition-opacity group-hover/tip:visible group-hover/tip:opacity-100 group-focus-within/tip:visible group-focus-within/tip:opacity-100"
      >
        {text}
      </span>
    </span>
  );
}
