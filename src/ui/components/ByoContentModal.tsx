import { AlertTriangle, CheckCircle2, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { BYO_MAX_INPUT_LENGTH, type ByoAiAttitude } from '../../core/gemini/ByoGenerator';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { formatUiError } from '../utils/formatUiError';

export interface ByoContentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated?: (scenarioId: string) => void;
}

/**
 * Lazy-loaded Bring-Your-Own Content modal (`FR-13`, `SPEC-UX-01` §4, `TC-32`, `TC-39`).
 * Enforces `<= 4,000` UTF-16 character limit (`LL-CNT-704`), keeps fallback notice visible
 * when `429`/offline fallback activates, and selects the created BYO scenario.
 */
export function ByoContentModal({ isOpen, onClose, onCreated }: ByoContentModalProps) {
  const settings = useAppStore((s) => s.settings);
  const byoFallbackNotice = useAppStore((s) => s.byoFallbackNotice);
  const createByoScenario = useAppStore((s) => s.createByoScenario);
  const clearByoFallbackNotice = useAppStore((s) => s.clearByoFallbackNotice);

  const [topicTitle, setTopicTitle] = useState('');
  const [content, setContent] = useState('');
  const [attitude, setAttitude] = useState<ByoAiAttitude>('neutral');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [fallbackCreatedId, setFallbackCreatedId] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useDialogFocus({
    isOpen,
    dialogRef,
    initialFocusRef: closeButtonRef,
    onClose,
  });

  useEffect(() => {
    if (isOpen) {
      setLocalError(null);
      setFallbackCreatedId(null);
    }
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  const trimmedTopic = topicTitle.trim();
  const combinedRawText = trimmedTopic ? `${trimmedTopic}\n\n${content}` : content;
  const charCount = combinedRawText.length;
  const isOverLimit = charCount > BYO_MAX_INPUT_LENGTH;
  const isBlank = combinedRawText.trim().length === 0;
  const maxLimitEn = BYO_MAX_INPUT_LENGTH.toLocaleString('en-US');
  const maxLimitVi = BYO_MAX_INPUT_LENGTH.toLocaleString('vi-VN');

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }
    if (isOverLimit) {
      setLocalError(t('components.byoModal.charLimitError', { max: maxLimitVi }));
      return;
    }
    if (isBlank) {
      setLocalError(t('components.byoModal.emptyError'));
      return;
    }

    setLocalError(null);
    setFallbackCreatedId(null);
    clearByoFallbackNotice();
    setIsSubmitting(true);
    try {
      const result = await createByoScenario(combinedRawText, {
        language: settings.preferredLanguage,
        targetBand: settings.preferredBand,
        attitude,
      });
      setTopicTitle('');
      setContent('');
      onCreated?.(result.scenario.id);
      if (result.usedLocalFallback) {
        setFallbackCreatedId(result.scenario.id);
        return;
      }
      onClose();
    } catch (err) {
      setLocalError(formatUiError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCloseAfterFallback = () => {
    setFallbackCreatedId(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="byo-modal-title"
        className="flex max-h-[90vh] w-full max-w-xl flex-col gap-4 overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xl focus:outline-none"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
          <h2 id="byo-modal-title" className="text-base font-semibold text-[var(--text-primary)]">
            {t('components.byoModal.title')}
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            aria-label={t('components.byoModal.close')}
            onClick={handleCloseAfterFallback}
            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {byoFallbackNotice && (
          <div
            role="status"
            data-testid="byo-fallback-notice"
            className="flex flex-col gap-2.5 rounded-xl border border-[var(--state-waiting)] bg-[var(--bg-elevated)] p-3 text-xs text-[var(--state-waiting)]"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="flex flex-col gap-0.5">
                <span className="font-semibold">
                  {t('components.quickSetupBar.byoFallbackBanner')}
                </span>
                <span>{formatUiError(byoFallbackNotice)}</span>
              </div>
            </div>
            {fallbackCreatedId && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleCloseAfterFallback}
                  className="min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-[var(--state-recording-btn)] px-4 py-2 text-xs font-semibold text-white hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('components.byoModal.closeAndOpenLessonBtn')}</span>
                </button>
              </div>
            )}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3.5">
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium text-[var(--text-secondary)]">
              {t('components.byoModal.topicLabel')}
            </span>
            <input
              type="text"
              value={topicTitle}
              onChange={(e) => {
                setTopicTitle(e.target.value);
                if (localError) {
                  setLocalError(null);
                }
              }}
              placeholder={t('components.byoModal.topicPlaceholder')}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
            />
          </label>

          <div className="flex flex-col gap-1 text-sm">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="byo-content-textarea"
                className="font-medium text-[var(--text-secondary)]"
              >
                {t('components.byoModal.contentLabel')}
              </label>
              <span
                data-testid="byo-char-counter"
                aria-live="polite"
                className={`tabular-nums text-xs font-medium ${
                  isOverLimit ? 'text-[var(--state-recording)]' : 'text-[var(--text-secondary)]'
                }`}
              >
                {charCount.toLocaleString('en-US')} / {maxLimitEn}
              </span>
            </div>
            <textarea
              id="byo-content-textarea"
              rows={6}
              value={content}
              onChange={(e) => {
                setContent(e.target.value);
                if (localError) {
                  setLocalError(null);
                }
              }}
              placeholder={t('components.byoModal.contentPlaceholder')}
              className={`w-full rounded-xl border bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] ${
                isOverLimit ? 'border-[var(--state-recording)]' : 'border-[var(--border-subtle)]'
              }`}
            />
          </div>

          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium text-[var(--text-secondary)]">
              {t('components.byoModal.attitudeLabel')}
            </span>
            <select
              aria-label={t('components.byoModal.attitudeLabel')}
              value={attitude}
              onChange={(e) => setAttitude(e.target.value as ByoAiAttitude)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
            >
              <option value="friendly">{t('components.byoModal.attitudeFriendly')}</option>
              <option value="neutral">{t('components.byoModal.attitudeNeutral')}</option>
              <option value="strict">{t('components.byoModal.attitudeStrict')}</option>
            </select>
          </label>

          {(isOverLimit || localError) && (
            <p role="alert" className="text-xs font-medium text-[var(--state-recording)]">
              {isOverLimit
                ? t('components.byoModal.charLimitError', { max: maxLimitVi })
                : localError}
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={handleCloseAfterFallback}
              className="min-h-11 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
            >
              {t('components.byoModal.close')}
            </button>

            <button
              type="submit"
              disabled={isSubmitting || isOverLimit}
              className="min-h-11 inline-flex items-center gap-2 rounded-xl bg-[var(--state-recording-btn)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>
                {isSubmitting
                  ? t('components.byoModal.submitting')
                  : t('components.byoModal.submitBtn')}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default ByoContentModal;
