import { useId } from 'react';

export interface SwitchRowProps {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

/** Labelled on/off preference (`role="switch"`, 44px hit area, state also visible without colour). */
export function SwitchRow({ label, hint, checked, onChange }: SwitchRowProps) {
  const id = useId();
  return (
    <div className="flex min-h-11 items-start justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-0.5 pt-2">
        <span id={`${id}-label`} className="text-sm font-medium text-[var(--text-primary)]">
          {label}
        </span>
        {hint && (
          <span id={`${id}-hint`} className="text-xs text-[var(--text-secondary)]">
            {hint}
          </span>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onClick={() => onChange(!checked)}
        className="lingo-focusable inline-flex min-h-11 min-w-12 shrink-0 items-center justify-center rounded-xl"
      >
        <span
          aria-hidden="true"
          className={`relative inline-flex h-6 w-11 items-center rounded-full border transition-colors motion-reduce:transition-none ${
            checked
              ? 'border-[var(--accent-solid-bg)] bg-[var(--accent-solid-bg)]'
              : 'border-[var(--border-control)] bg-[var(--bg-recessed)]'
          }`}
        >
          <span
            className={`h-4 w-4 rounded-full bg-white shadow transition-transform motion-reduce:transition-none ${
              checked ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </span>
      </button>
    </div>
  );
}
