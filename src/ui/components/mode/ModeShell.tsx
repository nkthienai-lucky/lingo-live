import type { ReactNode } from 'react';

export interface ModeShellProps {
  /** Accessible name of the whole mode region (e.g. the exam title). */
  label: string;
  /** Phase/timer bar; pinned to the top of the scroll area on desktop (`lg`), flat in the page flow on phones (`UX-1.8`). */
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
        className={
          sticky ? 'pb-0.5 lg:sticky lg:top-0 lg:z-10 lg:bg-[var(--bg-canvas)]' : undefined
        }
      >
        {bar}
      </div>
      {announcers}
      {children}
    </section>
  );
}
