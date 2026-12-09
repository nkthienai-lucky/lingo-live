import { useEffect, useRef, useState } from 'react';
import { formatMilestoneAnnouncement } from '../../state/sessionHelpers';

export interface TimerAnnouncerInput {
  /** Changes whenever the mode enters a new phase. */
  phaseKey: string;
  /** Spoken once when `phaseKey` changes (not on first mount). */
  phaseLabel?: string;
  remainingSec: number;
  /** Seconds at which to announce; only 30, 10 and 0 have copy. Default all three. */
  milestones?: readonly number[];
  enabled?: boolean;
}

const DEFAULT_MILESTONES: readonly number[] = [30, 10, 0];

/**
 * Returns the text for a {@link PhaseAnnouncer}: the phase label on a phase change and the
 * 30/10/0s milestone copy, never a per-second tick (`UX-XC-08`, `UX-MODE-21`).
 */
export function useTimerAnnouncer({
  phaseKey,
  phaseLabel,
  remainingSec,
  milestones = DEFAULT_MILESTONES,
  enabled = true,
}: TimerAnnouncerInput): string {
  const [message, setMessage] = useState('');
  const prev = useRef<{ phaseKey: string; remainingSec: number } | null>(null);

  useEffect(() => {
    const last = prev.current;
    prev.current = { phaseKey, remainingSec };
    if (!enabled || !last) return;
    if (last.phaseKey !== phaseKey) {
      if (phaseLabel) setMessage(phaseLabel);
      return;
    }
    if (last.remainingSec !== remainingSec && milestones.includes(remainingSec)) {
      const text = formatMilestoneAnnouncement(remainingSec);
      if (text) setMessage(text);
    }
  }, [phaseKey, phaseLabel, remainingSec, milestones, enabled]);

  return message;
}
