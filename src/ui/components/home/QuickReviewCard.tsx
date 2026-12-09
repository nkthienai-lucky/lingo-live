import { Sparkles } from 'lucide-react';
import { selectTopInjectedMistakes } from '../../../core/scoring/MistakeBankManager';
import type { DailyPlanItem } from '../../../core/scoring/DailySpeakingPlanner';
import type { LanguageCode } from '../../../core/storage/types';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { isRubyAstLanguage } from '../../utils/languageHelpers';
import { RubyText } from '../RubyText';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

export interface QuickReviewCardProps {
  language: LanguageCode;
  dueMistakes: number;
  duePhrases: number;
  /** Quick drill that can start right now (mistake or phrase drill), if the planner found one. */
  drill: DailyPlanItem | null;
  isLaunching: boolean;
  onLaunch: (item: DailyPlanItem) => void;
  onOpenMistakes: () => void;
}

/**
 * The single "open mistakes" card on Home (`UX-NAV-20`): due counts, the top 2 mistakes the AI will
 * weave into the next session (`BR-18`) and one secondary action to drill them now.
 */
export function QuickReviewCard({
  language,
  dueMistakes,
  duePhrases,
  drill,
  isLaunching,
  onLaunch,
  onOpenMistakes,
}: QuickReviewCardProps) {
  const mistakes = useAppStore((s) => s.mistakes);
  const registry = useAppStore((s) => s.languageRegistry);
  const top = selectTopInjectedMistakes(mistakes, language, 2);
  if (dueMistakes === 0 && duePhrases === 0 && top.length === 0) {
    return null;
  }
  const isRuby = isRubyAstLanguage(registry, language);
  return (
    <Card as="section" data-testid="home-quick-review" className="flex flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
            <Sparkles className="h-4 w-4 text-[var(--state-waiting)]" aria-hidden="true" />
            {t('uxHome.review.title')}
          </h2>
          <p data-testid="home-review-summary" className="text-sm text-[var(--text-secondary)]">
            {t('uxHome.review.summary', { mistakes: dueMistakes, phrases: duePhrases })}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          {drill && (
            <Button
              variant="secondary"
              size="sm"
              data-testid="home-review-start-btn"
              onClick={() => onLaunch(drill)}
              loading={isLaunching}
            >
              {t('uxHome.review.cta')}
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            data-testid="home-srs-due-summary"
            onClick={onOpenMistakes}
          >
            {t('uxHome.review.openList')}
          </Button>
        </div>
      </div>

      {top.length > 0 && (
        <div data-testid="mistake-bank-preview" className="flex flex-col gap-1.5">
          <p className="text-xs font-semibold text-[var(--text-secondary)]">
            {t('uxHome.review.previewTitle', { count: top.length })}
          </p>
          <ul className="flex flex-col gap-1.5 text-sm">
            {top.map((mistake) => (
              <li key={mistake.id} className="flex flex-wrap items-baseline justify-between gap-2">
                <span lang={mistake.language} className="font-medium text-[var(--text-primary)]">
                  {isRuby ? <RubyText text={mistake.patternSummary} /> : mistake.patternSummary}
                </span>
                <span className="text-xs tabular-nums text-[var(--text-secondary)]">
                  {t('components.quickSetupBar.mistakeOccurrences', {
                    count: mistake.occurrences,
                  })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
