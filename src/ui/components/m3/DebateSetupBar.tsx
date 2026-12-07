import { AlertTriangle, Scale } from 'lucide-react';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';

const ADVANCED_DEBATE_BANDS = new Set([
  'B2',
  'C1',
  'C2',
  'IELTS 7.0',
  'IELTS 7.5',
  'IELTS 8.0',
  '7.0',
  '7.5',
  '8.0',
  'HSK 5',
  'HSK 6',
  'N2',
  'N1',
  'J2',
  'J1',
  'J1+',
  'TOPIK 4',
  'TOPIK 5',
  'TOPIK 6',
]);

function isRecommendedDebateBand(band: string): boolean {
  const upper = band.trim().toUpperCase();
  if (ADVANCED_DEBATE_BANDS.has(upper)) {
    return true;
  }
  const num = Number.parseFloat(upper);
  return Number.isFinite(num) && num >= 7.0;
}

/**
 * Lazy-loaded setup panel for `Debate Mode` (`FR-16`) rendered inside `QuickSetupBar`:
 * lets learners pick a 1-line motion, stance (`pro`/`con`), and warns below `7.0+`/`B2+`.
 */
export default function DebateSetupBar({ disabled }: { disabled?: boolean }) {
  const targetBand = useAppStore((s) => s.settings.preferredBand);
  const debateDraft = useAppStore((s) => s.debateDraft);
  const setDebateDraft = useAppStore((s) => s.setDebateDraft);

  const showBandWarning = !isRecommendedDebateBand(targetBand);

  return (
    <div
      data-testid="debate-setup-bar"
      className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5"
    >
      <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
        <Scale className="h-4 w-4 text-[var(--state-ai-speaking)]" aria-hidden="true" />
        <span>{t('components.debateSetupBar.title')}</span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-xs sm:col-span-2">
          <span className="font-medium text-[var(--text-secondary)]">
            {t('components.debateSetupBar.motionLabel')}
          </span>
          <input
            type="text"
            disabled={disabled}
            aria-label={t('components.debateSetupBar.motionLabel')}
            value={debateDraft.motion}
            onChange={(e) => setDebateDraft({ motion: e.target.value })}
            placeholder={t('components.debateSetupBar.motionPlaceholder')}
            className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-60"
          />
        </label>

        <label className="flex flex-col gap-1 text-xs">
          <span className="font-medium text-[var(--text-secondary)]">
            {t('components.debateSetupBar.stanceLabel')}
          </span>
          <select
            aria-label={t('components.debateSetupBar.stanceLabel')}
            disabled={disabled}
            value={debateDraft.userStance}
            onChange={(e) =>
              setDebateDraft({ userStance: e.target.value === 'con' ? 'con' : 'pro' })
            }
            className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-60"
          >
            <option value="pro">{t('components.debateSetupBar.stancePro')}</option>
            <option value="con">{t('components.debateSetupBar.stanceCon')}</option>
          </select>
        </label>
      </div>

      {showBandWarning && (
        <p
          role="status"
          data-testid="debate-band-advisory"
          className="flex items-center gap-2 text-xs text-[var(--state-waiting)]"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t('components.debateSetupBar.bandAdvisory', { band: targetBand })}</span>
        </p>
      )}
    </div>
  );
}
