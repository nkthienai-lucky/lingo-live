import { Clock, MessageCircle, Play, SlidersHorizontal } from 'lucide-react';
import { t } from '../../../locales';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

export interface HeroView {
  /** `plan`: today's planner suggestion; `setup`: the lesson currently selected in the store. */
  source: 'plan' | 'setup';
  title: string;
  levelLabel: string;
  modeLabel: string;
  minutes: number;
  /** "EN · B1 · Roleplay", the chip that opens the setup sheet. */
  configSummary: string;
}

export interface HomeHeroProps {
  hero: HeroView;
  isLaunching: boolean;
  isGrading: boolean;
  needsKey: boolean;
  /** True when the hero shows the lesson picked by hand and today's suggestion is hidden. */
  canReturnToPlan: boolean;
  /** Runs synchronously inside the click so `AudioContext` unlocks in the user gesture (`ADR-002`). */
  onStart: () => void;
  onChangeLesson: () => void;
  onOpenSetup: () => void;
  onReturnToPlan: () => void;
}

/**
 * Home hero (`UX-NAV-17/18`): the one primary CTA of the screen, showing exactly the lesson it
 * will start (name, level, mode, minutes). It is never disabled; reasons it cannot start are
 * explained by the caller (`UX-NAV-19`).
 */
export function HomeHero({
  hero,
  isLaunching,
  isGrading,
  needsKey,
  canReturnToPlan,
  onStart,
  onChangeLesson,
  onOpenSetup,
  onReturnToPlan,
}: HomeHeroProps) {
  const eyebrow =
    hero.source === 'plan' ? t('uxHome.hero.eyebrowPlan') : t('uxHome.hero.eyebrowSetup');
  return (
    <Card
      as="section"
      aria-label={t('uxHome.hero.regionLabel')}
      data-testid="home-hero"
      className="flex flex-col gap-3 p-4 sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--accent-text)]">
            {eyebrow}
          </p>
          <h2
            data-testid="home-hero-title"
            className="text-lg font-bold leading-snug text-[var(--text-primary)] sm:text-xl"
          >
            {hero.title}
          </h2>
        </div>
        <Button
          variant="ghost"
          size="sm"
          data-testid="home-change-lesson-btn"
          onClick={onChangeLesson}
          className="shrink-0"
        >
          {t('uxHome.hero.changeLesson')}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2" data-testid="home-hero-meta">
        <Badge tone="info">{hero.levelLabel}</Badge>
        <Badge tone="neutral">
          <MessageCircle className="mr-1 inline h-3 w-3" aria-hidden="true" />
          {hero.modeLabel}
        </Badge>
        <Badge tone="neutral">
          <Clock className="mr-1 inline h-3 w-3" aria-hidden="true" />
          {t('uxHome.hero.minutes', { count: hero.minutes })}
        </Badge>
      </div>

      {/* Plain <button>: `aria-disabled` while grading must keep the click (the store explains why). */}
      <button
        type="button"
        data-testid="start-session-btn"
        aria-disabled={isGrading || undefined}
        onClick={onStart}
        className="ll-btn ll-btn--primary ll-btn--lg lingo-press lingo-focusable w-full"
      >
        <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          {isGrading
            ? t('uxDebrief.blockedWhileGrading.startLabel')
            : isLaunching
              ? t('uxHome.hero.launching')
              : t('uxHome.hero.cta')}
        </span>
      </button>
      {needsKey && (
        <p className="text-xs text-[var(--text-secondary)]">{t('uxHome.hero.needKeyHint')}</p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          data-testid="home-config-chip"
          aria-label={t('uxHome.hero.configChipLabel', { summary: hero.configSummary })}
          onClick={onOpenSetup}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          <span aria-hidden="true">{hero.configSummary}</span>
        </Button>
        {canReturnToPlan && (
          <Button
            variant="ghost"
            size="sm"
            data-testid="home-back-to-plan-btn"
            onClick={onReturnToPlan}
          >
            {t('uxHome.hero.backToPlan')}
          </Button>
        )}
      </div>
    </Card>
  );
}
