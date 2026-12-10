import { Download, Share2 } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import type { SessionRecord } from '../../../core/storage/types';
import '../../../locales/lazy/progress';
import { t } from '../../../locales';
import { getEvaluationTrustLevel } from '../../../state/evaluationHelpers';
import { formatTrackLabel, formatTrainingModeLabel } from '../../utils/languageHelpers';
import { Button } from '../ui/Button';

const MAX_MISTAKES = 2;

/**
 * Plain-text summary of one session (`UX-DBF-41`). The transcript and the learner's own sentences
 * are left out unless `includeTranscript` is set; the main mistakes are described by their pattern
 * only. Built on the device and never sent to LingoLive servers (`BR-35`), never logged.
 */
export function buildShareSummaryText(
  session: SessionRecord,
  options: { includeTranscript?: boolean } = {},
): string {
  const lines: string[] = [t('uxProgress.share.heading')];
  lines.push(t('uxProgress.share.lineTopic', { topic: session.topicTitle.replace(/[{}|]/g, '') }));
  lines.push(
    t('uxProgress.share.lineMode', {
      language: session.language.toUpperCase(),
      track: formatTrackLabel(session.track),
      mode: formatTrainingModeLabel(session.mode),
    }),
  );
  const trust = getEvaluationTrustLevel(session);
  const band = session.evaluation?.overallBand;
  if (trust === 'audio' && band) {
    lines.push(t('uxProgress.share.lineBand', { band }));
  } else if (trust === 'estimated' && band) {
    lines.push(t('uxProgress.share.lineBandEstimated', { band }));
  } else {
    lines.push(t('uxProgress.share.lineBandNone'));
  }
  lines.push(t('uxProgress.share.lineTarget', { band: session.targetBand }));
  if (session.speedMetric !== null) {
    lines.push(
      t('uxProgress.share.lineSpeed', {
        speed: session.speedMetric,
        unit: session.speedUnit.toUpperCase(),
        minutes: Math.round((session.activeSpeakingSec / 60) * 10) / 10,
      }),
    );
  }
  const scored = trust === 'audio' || trust === 'estimated';
  const dimensions = scored ? (session.evaluation?.dimensions ?? []) : [];
  if (dimensions.length > 0) {
    lines.push('', `${t('uxProgress.share.lineDimensions')}:`);
    for (const dim of dimensions) {
      lines.push(`- ${dim.labelVi}: ${dim.score}/${dim.maxScore}`);
    }
  }
  const mistakes = scored ? (session.evaluation?.extractedMistakes ?? []) : [];
  if (mistakes.length > 0) {
    lines.push('', `${t('uxProgress.share.lineMistakes')}:`);
    for (const mistake of mistakes.slice(0, MAX_MISTAKES)) {
      lines.push(`- ${mistake.patternSummary}`);
    }
  }
  if (options.includeTranscript && session.turns.length > 0) {
    lines.push('', `${t('uxProgress.share.lineTranscript')}:`);
    for (const turn of session.turns) {
      const speaker =
        turn.speaker === 'user'
          ? t('uxProgress.share.speakerUser')
          : t('uxProgress.share.speakerAi');
      lines.push(`${speaker}: ${turn.text}`);
    }
  }
  return lines.join('\n');
}

export interface ShareSummaryPanelProps {
  session: SessionRecord;
}

/** Inline panel under the Debrief header: preview, transcript opt-in, share or download. */
export function ShareSummaryPanel({ session }: ShareSummaryPanelProps) {
  const [includeTranscript, setIncludeTranscript] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const checkboxId = useId();
  const hintId = useId();
  const text = useMemo(
    () => buildShareSummaryText(session, { includeTranscript }),
    [session, includeTranscript],
  );
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `lingolive-summary-${session.id}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    setNotice(t('uxProgress.share.downloadedOk'));
  };

  const share = async () => {
    try {
      await navigator.share({ title: t('uxProgress.share.heading'), text });
      setNotice(t('uxProgress.share.sharedOk'));
    } catch (error) {
      // Dismissing the system sheet rejects with AbortError: not a failure worth reporting.
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      setNotice(t('uxProgress.share.failed'));
    }
  };

  return (
    <section
      data-testid="share-summary-panel"
      aria-label={t('uxProgress.share.title')}
      className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 [box-shadow:var(--shadow-card)]"
    >
      <h2 className="text-sm font-semibold text-[var(--text-primary)]">
        {t('uxProgress.share.title')}
      </h2>
      <p className="text-xs text-[var(--text-secondary)]">{t('uxProgress.share.intro')}</p>
      <div className="flex items-start gap-2">
        <input
          id={checkboxId}
          type="checkbox"
          data-testid="share-include-transcript"
          checked={includeTranscript}
          aria-describedby={hintId}
          onChange={(event) => setIncludeTranscript(event.target.checked)}
          className="lingo-focusable mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent-solid-bg)]"
        />
        <div className="flex flex-col">
          <label htmlFor={checkboxId} className="text-sm font-medium text-[var(--text-primary)]">
            {t('uxProgress.share.includeTranscript')}
          </label>
          <span id={hintId} className="text-xs text-[var(--text-secondary)]">
            {t('uxProgress.share.includeTranscriptHint')}
          </span>
        </div>
      </div>
      <label className="flex flex-col gap-1 text-xs font-medium text-[var(--text-secondary)]">
        {t('uxProgress.share.preview')}
        <textarea
          readOnly
          data-testid="share-preview"
          value={text}
          rows={8}
          className="lingo-field w-full rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] p-2.5 font-mono text-xs text-[var(--text-primary)]"
        />
      </label>
      <div className="flex flex-wrap gap-2">
        {canShare && (
          <Button variant="primary" data-testid="share-native-btn" onClick={() => void share()}>
            <Share2 className="h-4 w-4" aria-hidden="true" />
            {t('uxProgress.share.send')}
          </Button>
        )}
        <Button
          variant={canShare ? 'secondary' : 'primary'}
          data-testid="share-download-btn"
          onClick={download}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          {t('uxProgress.share.download')}
        </Button>
      </div>
      <p role="status" className="min-h-4 text-xs text-[var(--text-secondary)]">
        {notice ?? ''}
      </p>
    </section>
  );
}
