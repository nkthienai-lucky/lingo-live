import '../../../locales/lazy/components';
import { ArrowRight } from 'lucide-react';
import { findMistakeByExtractedPattern } from '../../../core/scoring/MistakeBankManager';
import type { UpgradeLadderItem } from '../../../core/storage/types';
import { t } from '../../../locales';
import { RubyText } from '../RubyText';
import { CoachingActionCluster } from './CoachingActionCluster';
import type { CoachingContext } from './coachingShared';
import '../../../locales/lazy/uxReview';

export interface CoachingLadderItemProps {
  ctx: CoachingContext;
  idx: number;
  item: UpgradeLadderItem;
}

/** One upgrade-ladder row: what you said -> +1 band version, natural version folded away. */
export function CoachingLadderItem({ ctx, idx, item }: CoachingLadderItemProps) {
  const { session, isRubyAst } = ctx;
  const said = item.userSaid.trim().toLowerCase();
  const extracted = said
    ? session.evaluation?.extractedMistakes.find(
        (em) => em.userUtterance.trim().toLowerCase() === said,
      )
    : undefined;
  const matchingMistake =
    (extracted
      ? findMistakeByExtractedPattern(
          ctx.mistakes,
          session.language,
          extracted.category,
          extracted.patternSummary,
        )
      : undefined) ??
    (said
      ? ctx.mistakes.find(
          (m) =>
            m.deletedAt == null &&
            !m.dismissedAt &&
            m.status === 'open' &&
            m.language === session.language &&
            m.userUtterance.trim().toLowerCase() === said,
        )
      : undefined);
  const upgradePhrase = (item.plusOneBand || item.naturalTargetBand).trim();
  const source = ctx.sourceFor(item.turnIndex, item.userSaid);
  const pinKey = `upgrade-${idx}`;
  const ruby = (text: string) =>
    isRubyAst ? <RubyText text={text} lang={session.language} /> : text;

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-sm">
      <div className="flex flex-col gap-2">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs font-semibold text-[var(--text-secondary)]">
            {t('uxDebrief.ladder.userSaid')}
          </span>
          <p
            lang={session.language}
            className="text-[var(--text-secondary)] line-through decoration-[var(--state-recording)]/60"
          >
            {ruby(item.userSaid)}
          </p>
        </div>
        <div className="flex flex-col gap-0.5 rounded-lg border-l-2 border-l-[var(--state-success)] bg-[var(--tint-success-bg)] p-3">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--state-success)]">
            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {t('uxDebrief.ladder.plusOne')}
          </span>
          <p lang={session.language} className="font-medium text-[var(--text-primary)]">
            {ruby(item.plusOneBand)}
          </p>
        </div>
        <details className="group/nat rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1">
          <summary className="lingo-focusable flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-[var(--state-ai-speaking)] [&::-webkit-details-marker]:hidden">
            <span>{t('uxDebrief.ladder.natural', { band: session.targetBand })}</span>
          </summary>
          <p lang={session.language} className="pb-2 text-[var(--text-primary)]">
            {ruby(item.naturalTargetBand)}
          </p>
        </details>
      </div>

      <div className="flex flex-col gap-2.5 border-t border-[var(--border-subtle)] pt-2.5">
        <p className="text-sm text-[var(--text-secondary)]">
          <strong className="font-semibold text-[var(--text-primary)]">
            {t('components.debriefScoreCard.whyBetterLabel')}:{' '}
          </strong>
          {item.whyBetterVi}
        </p>
        <CoachingActionCluster
          phrase={upgradePhrase}
          bcp47={ctx.bcp47}
          languageName={ctx.languageName}
          isRubyAst={isRubyAst}
          ab={{
            sessionId: session.id,
            source,
            storeBlob: source ? ctx.blobFor(source.turn) : null,
            testId: `ab-upgrade-${idx}`,
          }}
          isPinned={ctx.pin.isPinned(upgradePhrase)}
          isPinning={ctx.pin.pinningKey === pinKey}
          onPin={() =>
            void ctx.pin.pin(pinKey, {
              phrase: upgradePhrase,
              meaningVi: item.meaningVi ?? item.naturalTargetBand,
              contextNote: item.whyBetterVi,
            })
          }
          retryTestId={`retry-upgrade-${idx}`}
          onRetry={() =>
            ctx.onLaunchRetryDrill(
              [item.naturalTargetBand, item.plusOneBand],
              matchingMistake ? [matchingMistake.id] : [],
            )
          }
        />
      </div>
    </li>
  );
}
