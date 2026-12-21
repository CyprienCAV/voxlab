import { useEffect, useState } from 'react';
import { Keyboard, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface HotkeyRecorderProps {
  value: string | null;
  onChange: (next: string | null) => void;
  disabled?: boolean;
  compact?: boolean;
  id?: string;
}

const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'OS']);

function keyEventToAccelerator(e: KeyboardEvent): string | null {
  if (MODIFIER_KEYS.has(e.key)) return null;

  let mainKey = '';
  if (/^F([1-9]|1[0-9]|2[0-4])$/i.test(e.key)) {
    mainKey = e.key.toUpperCase();
  } else if (e.code.startsWith('Key') && e.code.length === 4) {
    mainKey = e.code.slice(3).toUpperCase();
  } else if (e.code.startsWith('Digit') && e.code.length === 6) {
    mainKey = e.code.slice(5);
  } else if (e.code.startsWith('Numpad')) {
    mainKey = e.code;
  } else if (e.key === ' ') {
    mainKey = 'Space';
  } else if (e.key === 'ArrowUp') {
    mainKey = 'Up';
  } else if (e.key === 'ArrowDown') {
    mainKey = 'Down';
  } else if (e.key === 'ArrowLeft') {
    mainKey = 'Left';
  } else if (e.key === 'ArrowRight') {
    mainKey = 'Right';
  } else if (e.key.length === 1) {
    mainKey = e.key.toUpperCase();
  } else {
    mainKey = e.key;
  }

  if (!mainKey) return null;

  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  if (e.metaKey) parts.push('Super');
  parts.push(mainKey);
  return parts.join('+');
}

export function HotkeyRecorder({
  value,
  onChange,
  disabled = false,
  compact = false,
  id,
}: HotkeyRecorderProps) {
  const { t } = useTranslation();
  const [capturing, setCapturing] = useState(false);

  useEffect(() => {
    if (!capturing) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape') {
        setCapturing(false);
        return;
      }
      if ((e.key === 'Backspace' || e.key === 'Delete') && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        onChange(null);
        setCapturing(false);
        return;
      }

      const acc = keyEventToAccelerator(e);
      if (acc) {
        onChange(acc);
        setCapturing(false);
      }
    };

    const handleBlur = () => setCapturing(false);

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('blur', handleBlur);
    };
  }, [capturing, onChange]);

  return (
    <div className="inline-flex items-center gap-1.5">
      <button
        id={id}
        type="button"
        disabled={disabled}
        onClick={() => setCapturing((v) => !v)}
        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border font-mono transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
        } ${
          capturing
            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-secondary)] ring-1 ring-[var(--accent-primary)]'
            : value
              ? 'border-[var(--border-strong)] bg-[var(--bg-elevated)] font-semibold text-[var(--text-primary)] hover:border-[var(--accent-border)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-app)]/70 text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-secondary)]'
        }`}
      >
        <Keyboard className="h-3 w-3 shrink-0 text-[var(--accent-primary)]" />
        <span className="truncate">
          {capturing
            ? t('hotkeys.pressKeys')
            : value || t('hotkeys.notBound')}
        </span>
      </button>

      {value && !disabled && (
        <button
          type="button"
          onClick={() => {
            setCapturing(false);
            onChange(null);
          }}
          title={t('hotkeys.clearBtn')}
          aria-label={t('hotkeys.clearBtn')}
          className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-muted)] transition-colors hover:border-[var(--status-danger)]/50 hover:text-[var(--status-danger)]"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}
