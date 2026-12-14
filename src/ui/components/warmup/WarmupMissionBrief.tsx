import { ArrowLeftRight, Bot, UserRound } from 'lucide-react';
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

/** "Bạn ↔ vai AI" mission card at the top of the Warm-up (`UX-STG-32`), a role ticket since `UX-1.8`. */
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
      className="ll-card ll-card--sticker flex flex-col gap-3 bg-[linear-gradient(135deg,var(--tint-brand-bg)_0%,var(--bg-surface)_100%)] p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex min-w-0 items-center gap-2 rounded-full border-2 border-[var(--sticker-border-color)] bg-[var(--highlight)] py-1 pe-3 ps-1 text-xs font-bold text-[var(--ink)]">
          <span
            aria-hidden="true"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--ink)] text-[var(--on-ink)]"
          >
            <UserRound className="h-3.5 w-3.5" />
          </span>
          <span className="sr-only">{t('uxOnboarding.warmup.roleYou')}: </span>
          <span className="truncate">
            {isRubyAst ? <RubyText text={userRoleLabel} lang={resolvedLanguage} /> : userRoleLabel}
          </span>
        </span>
        <ArrowLeftRight
          className="h-4 w-4 shrink-0 text-[var(--text-secondary)]"
          aria-hidden="true"
        />
        <span className="inline-flex min-w-0 items-center gap-2 rounded-full border-2 border-[var(--sticker-border-color)] bg-[var(--family-talk-bg)] py-1 pe-3 ps-1 text-xs font-bold text-[var(--family-talk-fg)]">
          <span
            aria-hidden="true"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--text-primary)]"
          >
            <Bot className="h-3.5 w-3.5" />
          </span>
          <span className="sr-only">{t('uxOnboarding.warmup.roleAi')}: </span>
          <span className="truncate">
            {isRubyAst ? <RubyText text={aiRoleLabel} lang={resolvedLanguage} /> : aiRoleLabel}
          </span>
        </span>
        {missionBandLabel && (
          <span className="ms-auto rounded-full bg-[var(--bg-surface)] px-2.5 py-0.5 text-2xs font-extrabold text-[var(--accent-text)]">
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
        <div className="rounded-xl border-2 border-dashed border-[var(--border-control-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs">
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
