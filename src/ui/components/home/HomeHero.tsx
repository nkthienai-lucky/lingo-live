import { Clock, MessageCircle, Play, SlidersHorizontal, Sparkles } from 'lucide-react';
import type { ModeFamily } from '../../../core/scoring/modeFamily';
import { t } from '../../../locales';
import { BongWave } from '../mascot/BongWave';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

export interface HeroView {
  /** `plan`: today's planner suggestion; `setup`: the lesson currently selected in the store. */
  source: 'plan' | 'setup';
  title: string;
  levelLabel: string;
  modeLabel: string;
  /** Mode family, colours the mode chip (identification only). */
  family?: ModeFamily;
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
    <section
      aria-label={t('uxHome.hero.regionLabel')}
      data-testid="home-hero"
      className="ll-card ll-card--sticker relative flex flex-col gap-3.5 overflow-hidden bg-gradient-to-br from-[var(--tint-brand-bg)] via-[var(--bg-surface)] to-[var(--tint-wait-bg)] p-4 sm:p-6"
    >
      <span
        aria-hidden="true"
        className="ll-blob -right-12 -top-16 h-44 w-44 bg-[var(--accent-solid-bg)] opacity-20"
      />
      <span
        aria-hidden="true"
        className="ll-blob -bottom-20 -left-10 h-40 w-40 bg-[var(--highlight)] opacity-25"
      />
      <div className="relative flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--text-secondary)]">
            <Sparkles className="h-3.5 w-3.5 text-[var(--accent-strong)]" aria-hidden="true" />
            {eyebrow}
          </p>
          <h2
            data-testid="home-hero-title"
            className="text-xl leading-snug text-[var(--text-primary)] sm:text-2xl"
          >
            {hero.title}
          </h2>
        </div>
        <BongWave size={76} className="lingo-float max-sm:hidden -mt-1 shrink-0" />
      </div>

      <div className="relative flex flex-wrap items-center gap-2" data-testid="home-hero-meta">
        <Badge tone="info">{hero.levelLabel}</Badge>
        <Badge tone="neutral" family={hero.family}>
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
        className="ll-btn ll-btn--primary ll-btn--lg ll-btn--sticker lingo-press lingo-focusable relative w-full text-lg"
      >
        <span
          aria-hidden="true"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--ink)] text-[var(--on-ink)]"
        >
          <Play className="h-3.5 w-3.5 translate-x-px" />
        </span>
        <span>
          {isGrading
            ? t('uxDebrief.blockedWhileGrading.startLabel')
            : isLaunching
              ? t('uxHome.hero.launching')
              : t('uxHome.hero.cta')}
        </span>
      </button>
      {needsKey && (
        <p className="relative text-xs text-[var(--text-secondary)]">
          {t('uxHome.hero.needKeyHint')}
        </p>
      )}

      <div className="relative flex flex-wrap items-center gap-2">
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
        <Button
          variant="ghost"
          size="sm"
          data-testid="home-change-lesson-btn"
          onClick={onChangeLesson}
        >
          {t('uxHome.hero.changeLesson')}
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
    </section>
  );
}
