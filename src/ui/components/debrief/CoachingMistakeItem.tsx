import { ArrowRight } from 'lucide-react';
import {
  findMistakeByExtractedPattern,
  isPhonologicalMistakeCategory,
} from '../../../core/scoring/MistakeBankManager';
import type { ExtractedMistake } from '../../../core/storage/types';
import { t } from '../../../locales';
import { CategoryChip } from '../mistakes/CategoryChip';
import { RubyText } from '../RubyText';
import { CoachingActionCluster } from './CoachingActionCluster';
import type { CoachingContext } from './coachingShared';
import type { DebriefRankedMistake } from './useDebriefViewModel';
import '../../../locales/lazy/uxReview';

export interface CoachingMistakeItemProps {
  ctx: CoachingContext;
  idx: number;
  mistake: ExtractedMistake;
  ranked?: DebriefRankedMistake | undefined;
  compact: boolean;
}

/** One extracted mistake: before -> after, mastery progress, listen / A-B / pin / retry. */
export function CoachingMistakeItem({
  ctx,
  idx,
  mistake,
  ranked,
  compact,
}: CoachingMistakeItemProps) {
  const { session, isRubyAst } = ctx;
  const matchedEntry = findMistakeByExtractedPattern(
    ctx.mistakes,
    session.language,
    mistake.category,
    mistake.patternSummary,
  );
  const resolvedCount = matchedEntry?.resolvedCount ?? 0;
  const mastery = Math.max(0, Math.min(3, resolvedCount));
  const corrected = mistake.correctedUtterance.trim();
  const source = ctx.sourceFor(mistake.turnIndex, mistake.userUtterance);
  const pinKey = `mistake-${idx}`;
  const ruby = (text: string) =>
    isRubyAst ? <RubyText text={text} lang={session.language} /> : text;

  const cluster = (
    <CoachingActionCluster
      compact={compact}
      phrase={corrected}
      bcp47={ctx.bcp47}
      languageName={ctx.languageName}
      isRubyAst={isRubyAst}
      ab={{
        sessionId: session.id,
        source,
        storeBlob: source ? ctx.blobFor(source.turn) : null,
        testId: `ab-mistake-${idx}`,
      }}
      isPinned={corrected ? ctx.pin.isPinned(corrected) : false}
      isPinning={ctx.pin.pinningKey === pinKey}
      onPin={() =>
        void ctx.pin.pin(pinKey, {
          phrase: corrected,
          meaningVi: mistake.explanationVi || mistake.patternSummary,
          contextNote: mistake.patternSummary,
        })
      }
      retryTestId={`retry-mistake-${idx}`}
      onRetry={() =>
        ctx.onLaunchRetryDrill(
          [mistake.correctedUtterance],
          matchedEntry ? [matchedEntry.id] : [],
          {
            phonological: isPhonologicalMistakeCategory(mistake.category),
          },
        )
      }
      {...(compact
        ? {
            detail: (
              <>
                <p className="text-sm text-[var(--text-secondary)]">{mistake.explanationVi}</p>
                <span
                  data-testid={`debrief-mistake-progress-${idx}`}
                  className="tabular-nums text-xs font-medium text-[var(--text-secondary)]"
                >
                  {t('uxDebrief.mistakes.fixedProgress', { resolved: resolvedCount })}
                </span>
              </>
            ),
          }
        : {})}
    />
  );

  const headline = (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <CategoryChip category={mistake.category} />
      <span className="font-semibold text-[var(--text-primary)]">
        {ruby(mistake.patternSummary)}
      </span>
      {ranked && ranked.occurrences > 1 && (
        <span className="tabular-nums text-xs font-medium text-[var(--text-secondary)]">
          {t('uxDebrief.mistakes.times', { count: ranked.occurrences })}
        </span>
      )}
    </div>
  );

  if (compact) {
    return (
      <li
        data-testid={`debrief-mistake-item-${idx}`}
        className="flex flex-col gap-2 text-sm [&:not(:first-child)]:border-t [&:not(:first-child)]:border-[var(--border-subtle)] [&:not(:first-child)]:pt-3"
      >
        {headline}
        <div lang={session.language} className="flex flex-col gap-0.5">
          <del className="text-[var(--state-recording)] decoration-[var(--state-recording)]/70">
            {ruby(mistake.userUtterance)}
          </del>
          <span className="flex items-start gap-1.5 font-semibold text-[var(--state-success)]">
            <ArrowRight
              className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]"
              aria-hidden="true"
            />
            <span>{ruby(mistake.correctedUtterance)}</span>
          </span>
        </div>
        {cluster}
      </li>
    );
  }

  return (
    <li
      data-testid={`debrief-mistake-item-${idx}`}
      className="lingo-card-hover flex flex-col gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {headline}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1" aria-hidden="true">
            {[0, 1, 2].map((seg) => (
              <span
                key={seg}
                className={`h-1.5 w-4 rounded-full ${
                  seg < mastery ? 'bg-[var(--state-success)]' : 'bg-[var(--bg-recessed)]'
                }`}
              />
            ))}
          </div>
          <span
            data-testid={`debrief-mistake-progress-${idx}`}
            className="rounded-md bg-[var(--bg-surface)] px-2 py-0.5 tabular-nums text-xs font-medium text-[var(--text-secondary)]"
          >
            {t('uxDebrief.mistakes.fixedProgress', { resolved: resolvedCount })}
          </span>
        </div>
      </div>
      <div
        lang={session.language}
        className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
      >
        <del className="text-[var(--state-recording)] decoration-[var(--state-recording)]/70">
          {ruby(mistake.userUtterance)}
        </del>
        <ArrowRight
          className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]"
          aria-hidden="true"
        />
        <span className="font-semibold text-[var(--state-success)]">
          {ruby(mistake.correctedUtterance)}
        </span>
      </div>
      <p className="text-sm text-[var(--text-secondary)]">{mistake.explanationVi}</p>
      {cluster}
    </li>
  );
}
