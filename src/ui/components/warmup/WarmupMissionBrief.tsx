import { Compass } from 'lucide-react';
import '../../../locales/lazy/onboarding';
import type { LanguageCode } from '../../../core/storage/types';
import { t } from '../../../locales';
import { RubyText } from '../RubyText';

export interface WarmupMissionBriefProps {
  language: LanguageCode;
  isRubyAst: boolean;
  userRoleLabel: string;
  aiRoleLabel: string;
  bandLabel: string | null;
  goal: string | null;
  starter: string | null;
}

/** "Bạn ↔ vai AI" mission card at the top of the Warm-up (`UX-STG-32`). */
export function WarmupMissionBrief({
  language: resolvedLanguage,
  isRubyAst,
  userRoleLabel,
  aiRoleLabel,
  bandLabel: missionBandLabel,
  goal: missionGoal,
  starter: missionStarter,
}: WarmupMissionBriefProps) {
  return (
    <div
      data-testid="warmup-mission-brief"
      className="flex flex-col gap-2 rounded-2xl border border-[var(--border-subtle)]/75 bg-[linear-gradient(135deg,var(--tint-brand-bg)_0%,var(--bg-surface)_100%)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-text)]">
          <Compass className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {isRubyAst ? <RubyText text={userRoleLabel} lang={resolvedLanguage} /> : userRoleLabel}{' '}
            ↔ {isRubyAst ? <RubyText text={aiRoleLabel} lang={resolvedLanguage} /> : aiRoleLabel}
          </span>
        </div>
        {missionBandLabel && (
          <span className="rounded-full bg-[var(--bg-surface)] px-2.5 py-0.5 text-2xs font-bold text-[var(--accent-text)]">
            {missionBandLabel}
          </span>
        )}
      </div>

      {missionGoal && (
        <p className="text-xs leading-relaxed text-[var(--text-primary)]">
          <span className="font-semibold">{t('uxOnboarding.warmup.goalLabel')}</span>
          {isRubyAst ? <RubyText text={missionGoal} lang={resolvedLanguage} /> : missionGoal}
        </p>
      )}

      {missionStarter && (
        <div className="rounded-xl bg-[var(--bg-surface)]/85 px-3 py-2 text-xs">
          <span className="font-medium text-[var(--text-secondary)]">
            {t('uxOnboarding.warmup.starterLabel')}
          </span>
          <span lang={resolvedLanguage} className="font-medium text-[var(--text-primary)]">
            {isRubyAst ? (
              <RubyText text={missionStarter} lang={resolvedLanguage} />
            ) : (
              missionStarter
            )}
          </span>
        </div>
      )}
    </div>
  );
}
