import '../../../locales/lazy/components';
import type { PhrasebookEntry, SessionRecord } from '../../../core/storage/types';
import { InlineAlert } from '../ui/InlineAlert';
import { t } from '../../../locales';
import { formatUiError } from '../../utils/formatUiError';

export interface ModeInterpretSummaryProps {
  session: SessionRecord;
  phrasebook: PhrasebookEntry[];
  pinnedPairIndices: Set<number>;
  pinError: string | null;
  onPinPair: (
    idx: number,
    payload: { language: string; phrase: string; meaningVi: string; contextNote: string },
  ) => Promise<void>;
}

/** Live Interpret: latency metrics and the bilingual pairs with a per-pair pin. */
export function ModeInterpretSummary({
  session,
  phrasebook,
  pinnedPairIndices,
  pinError,
  onPinPair,
}: ModeInterpretSummaryProps) {
  if (session.mode !== 'interpret' || !session.interpretMetrics) {
    return null;
  }
  return (
    <section
      data-testid="debrief-interpret-summary"
      className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          {t('components.debriefScoreCard.interpretSummaryTitle')}
        </h3>
        <div className="flex flex-wrap gap-2 text-xs text-[var(--text-secondary)]">
          <span className="tabular-nums">
            {t('components.debriefScoreCard.interpretAvgLatency', {
              ms: session.interpretMetrics.avgLatencyMs,
            })}
          </span>
          <span>·</span>
          <span className="tabular-nums">
            {t('components.debriefScoreCard.interpretP95Latency', {
              ms: session.interpretMetrics.p95LatencyMs,
            })}
          </span>
          <span>·</span>
          <span className="tabular-nums">
            {t('components.debriefScoreCard.interpretPeakTpm', {
              tokens: session.interpretMetrics.peakTpmTokens,
            })}
          </span>
          <span>·</span>
          <span className="tabular-nums">
            {t('components.debriefScoreCard.interpretRollovers', {
              count: session.interpretMetrics.rolloverCount,
            })}
          </span>
        </div>
      </div>

      {pinError && (
        <InlineAlert tone="danger" className="text-xs">
          {pinError}
        </InlineAlert>
      )}
      {session.interpretMetrics.bilingualPairs.length === 0 ? (
        <p className="text-xs text-[var(--text-secondary)]">
          {t('components.debriefScoreCard.interpretNoPairs')}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {session.interpretMetrics.bilingualPairs.map((pair, idx) => {
            const targetPhrase =
              pair.direction === 'to_target' ? pair.translatedText : pair.sourceText;
            const meaningVi =
              pair.direction === 'to_target' ? pair.sourceText : pair.translatedText;
            const isPinned =
              pinnedPairIndices.has(idx) ||
              phrasebook.some(
                (p) =>
                  p.deletedAt == null &&
                  p.language === session.language &&
                  p.phrase === targetPhrase,
              );
            return (
              <li
                key={`${idx}-${pair.sourceText.slice(0, 16)}`}
                className="lingo-card-hover flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs"
              >
                <div className="flex flex-col gap-0.5">
                  <span className="font-medium text-[var(--text-primary)]">
                    {pair.sourceText || '—'}
                  </span>
                  <span className="text-[var(--state-ai-speaking)]">
                    {pair.translatedText || '—'}
                  </span>
                </div>
                {targetPhrase.trim().length > 0 && (
                  <button
                    type="button"
                    disabled={isPinned}
                    onClick={() => {
                      void onPinPair(idx, {
                        language: session.language,
                        phrase: targetPhrase,
                        meaningVi: meaningVi || targetPhrase,
                        contextNote: 'Live Interpret',
                      }).catch((err) => formatUiError(err));
                    }}
                    className="lingo-press lingo-focusable min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] disabled:opacity-60"
                  >
                    {isPinned
                      ? t('components.debriefScoreCard.interpretPinned')
                      : t('components.debriefScoreCard.interpretPinBtn')}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
