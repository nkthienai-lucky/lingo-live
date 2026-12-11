import { ChevronRight, Play } from 'lucide-react';
import type { WeaknessAxisId } from '../../../core/scoring/WeaknessRadarCalc';
import type { DailyPlanItem } from '../../../core/scoring/DailySpeakingPlanner';
import { t } from '../../../locales';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

const AXIS_LABEL = {
  fluency: 'uxHome.more.axis.fluency',
  lexical: 'uxHome.more.axis.lexical',
  grammar: 'uxHome.more.axis.grammar',
  pronunciation: 'uxHome.more.axis.pronunciation',
} as const satisfies Record<WeaknessAxisId, string>;

export interface MoreSuggestionsProps {
  /** Study Path lesson that is next but not already the hero. */
  nextLesson: DailyPlanItem | null;
  drills: ReadonlyArray<DailyPlanItem>;
  weakestAxis: WeaknessAxisId | null;
  weakestScorePct: number | null;
  pathError: boolean;
  isLaunching: boolean;
  onLaunch: (item: DailyPlanItem) => void;
  onRetryPath: () => void;
  onOpenProgress: () => void;
}

interface RowProps {
  testId: string;
  label: string;
  icon: 'play' | 'chevron';
  disabled?: boolean;
  onClick: () => void;
}

function Row({ testId, label, icon, disabled, onClick }: RowProps) {
  const Icon = icon === 'play' ? Play : ChevronRight;
  return (
    <li>
      <button
        type="button"
        data-testid={testId}
        disabled={disabled}
        onClick={onClick}
        className="lingo-press lingo-focusable flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-60"
      >
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <Icon className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
      </button>
    </li>
  );
}

/** Secondary suggestions as 2-3 plain rows instead of competing CTAs (`UX-NAV-18`). */
export function MoreSuggestions({
  nextLesson,
  drills,
  weakestAxis,
  weakestScorePct,
  pathError,
  isLaunching,
  onLaunch,
  onRetryPath,
  onOpenProgress,
}: MoreSuggestionsProps) {
  const hasRows = nextLesson !== null || drills.length > 0 || weakestAxis !== null || pathError;
  if (!hasRows) {
    return null;
  }
  return (
    <Card
      as="section"
      aria-label={t('uxHome.more.title')}
      data-testid="continue-study-path-card"
      className="flex flex-col gap-1 p-2"
    >
      <h2 className="px-3 pt-1.5 text-xs font-semibold text-[var(--text-secondary)]">
        {t('uxHome.more.title')}
      </h2>
      <ul className="flex flex-col">
        {nextLesson && (
          <Row
            testId="continue-study-path-btn"
            icon="play"
            disabled={isLaunching}
            label={t('uxHome.more.nextLesson', { title: nextLesson.titleVi })}
            onClick={() => onLaunch(nextLesson)}
          />
        )}
        {drills.map((drill) => (
          <Row
            key={drill.id}
            testId={`daily-quick-drill-${drill.id}`}
            icon="play"
            disabled={isLaunching}
            label={drill.titleVi}
            onClick={() => onLaunch(drill)}
          />
        ))}
        {weakestAxis && weakestScorePct !== null && (
          <Row
            testId="home-weakest-axis-pill"
            icon="chevron"
            label={t('uxHome.more.weakest', {
              axis: t(AXIS_LABEL[weakestAxis]),
              pct: weakestScorePct,
            })}
            onClick={onOpenProgress}
          />
        )}
      </ul>
      {pathError && (
        <div
          role="alert"
          data-testid="home-path-error"
          className="mx-1 mb-1 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--state-waiting)]/50 bg-[var(--tint-wait-bg)] px-3 py-2 text-sm"
        >
          <span>{t('uxHome.more.pathError')}</span>
          <Button variant="secondary" size="sm" data-testid="home-path-retry" onClick={onRetryPath}>
            {t('uxHome.more.retry')}
          </Button>
        </div>
      )}
    </Card>
  );
}
