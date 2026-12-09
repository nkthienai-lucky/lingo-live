import { Clock } from 'lucide-react';
import { memo } from 'react';
import { t } from '../../../locales';
import { useSessionStore } from '../../../state/sessionStore';
import { formatClock } from '../../utils/formatClock';

/**
 * Active speaking time (`BR-12`). Subscribes to the whole second only, so the 10 Hz `activeSpeakingSec`
 * updates do not re-render the Stage (`UX-STG-15`, `UX-XC-35`). It is a measurement, not a recording
 * indicator, so it has no pulsing dot (`UX-STG-13`); the live REC cue belongs to the mic dock.
 */
export const ActiveClock = memo(function ActiveClock() {
  const wholeSeconds = useSessionStore((s) => Math.floor(s.activeSpeakingSec));
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-recessed)]/85 px-2.5 py-1 text-xs text-[var(--text-secondary)]">
      <Clock className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
      <span
        data-testid="active-clock"
        className="tabular-nums font-semibold text-[var(--text-primary)]"
      >
        {t('uxMic.clockLabel', { time: formatClock(wholeSeconds) })}
      </span>
    </span>
  );
});
