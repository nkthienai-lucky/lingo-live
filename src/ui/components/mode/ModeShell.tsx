import type { ReactNode } from 'react';

export interface ModeShellProps {
  /** Accessible name of the whole mode region (e.g. the exam title). */
  label: string;
  /** Phase/timer bar; stays pinned to the top of the scroll area so the clock never scrolls away. */
  bar: ReactNode;
  /** Always-mounted live regions (`PhaseAnnouncer`). */
  announcers?: ReactNode;
  sticky?: boolean;
  children: ReactNode;
}

/**
 * Shared frame of a timed mode on the Stage (`UX-MODE-01`): sticky bar first, then the stimulus the
 * learner must read. Layout only; the bar and its timers belong to the mode.
 */
export function ModeShell({ label, bar, announcers, sticky = true, children }: ModeShellProps) {
  return (
    <section aria-label={label} data-testid="mode-shell" className="flex flex-col gap-3">
      <div
        data-testid="mode-shell-bar"
        className={sticky ? 'sticky top-0 z-10 bg-[var(--bg-canvas)] pb-0.5' : undefined}
      >
        {bar}
      </div>
      {announcers}
      {children}
    </section>
  );
}
