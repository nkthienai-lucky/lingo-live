export interface PhaseAnnouncerProps {
  message: string;
  /** `assertive` for phase changes and 30/10/0s milestones; `polite` for tips (`SPEC-UX-01` §5). */
  politeness?: 'assertive' | 'polite';
  testId?: string;
}

/** Always-mounted `sr-only` live region shared by every mode (`UX-MODE-21`). */
export function PhaseAnnouncer({
  message,
  politeness = 'assertive',
  testId = 'phase-announcer',
}: PhaseAnnouncerProps) {
  return (
    <div data-testid={testId} aria-live={politeness} aria-atomic="true" className="sr-only">
      {message}
    </div>
  );
}
