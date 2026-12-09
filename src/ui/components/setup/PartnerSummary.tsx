import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import type { LanguageProfile } from '../../../core/storage/types';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { SpeakingPartnerBar } from '../m4/SpeakingPartnerBar';

export interface PartnerSummaryProps {
  profile: Pick<LanguageProfile, 'code' | 'defaultVoiceName'>;
}

/**
 * One-line summary of the AI partner (correction, pace, mood, voice) that expands into the full
 * `SpeakingPartnerBar`. The dedicated partner sheet is `UX-NAV-25` / `UX-STG-34` (moved to `WP-3.5`).
 */
export function PartnerSummary({ profile }: PartnerSummaryProps) {
  const settings = useAppStore((s) => s.settings);
  const [isOpen, setIsOpen] = useState(false);
  const voice = settings.voiceByLanguage?.[profile.code] || profile.defaultVoiceName || 'Aoede';
  const summary = t('uxHome.setup.partner.summary', {
    correction: t(`uxHome.setup.partner.correction.${settings.correctionIntensity ?? 'balanced'}`),
    pace: t(`uxHome.setup.partner.pace.${settings.aiPaceStyle ?? 'natural'}`),
    mood: t(`uxHome.setup.partner.mood.${settings.personaMood ?? 'friendly'}`),
    voice,
  });

  return (
    <div className="flex flex-col gap-2.5">
      <button
        type="button"
        data-testid="toggle-speaking-partner-btn"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        className="lingo-press lingo-focusable flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-recessed)] px-3.5 py-2 text-left text-sm hover:bg-[var(--bg-elevated)]"
      >
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--state-ai-speaking)]">
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {t('uxHome.setup.partner.title')}
          </span>
          <span className="text-xs text-[var(--text-secondary)]">{summary}</span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--accent-text)]">
          {isOpen ? t('uxHome.setup.partner.collapse') : t('uxHome.setup.partner.expand')}
          <ChevronDown
            className={`h-4 w-4 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </span>
      </button>
      {isOpen && (
        <SpeakingPartnerBar
          activeLanguage={profile.code}
          defaultVoiceName={profile.defaultVoiceName}
        />
      )}
    </div>
  );
}
