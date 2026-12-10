import '../../locales/lazy/components';
import '../../locales/lazy/settings';
import { AlertTriangle, CheckCircle2, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { BYO_MAX_INPUT_LENGTH, type ByoAiAttitude } from '../../core/gemini/byoConstants';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { formatNumber } from '../utils/format';
import { formatUiError } from '../utils/formatUiError';
import { ModalShell } from './ModalShell';
import { SegmentedControl } from './ui/SegmentedControl';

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

  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setLocalError(null);
      setFallbackCreatedId(null);
    }
  }, [isOpen]);

  const trimmedTopic = topicTitle.trim();
  const combinedRawText = trimmedTopic ? `${trimmedTopic}\n\n${content}` : content;
  const charCount = combinedRawText.length;
  const isOverLimit = charCount > BYO_MAX_INPUT_LENGTH;
  const isBlank = combinedRawText.trim().length === 0;
  const maxLimit = formatNumber(BYO_MAX_INPUT_LENGTH);
  // Announced only when crossing 90% / 100%, never per keystroke (UX-XC-10).
  const limitAnnouncement =
    charCount >= BYO_MAX_INPUT_LENGTH
      ? t('uxSettings.byo.limitReached', { max: maxLimit })
      : charCount >= BYO_MAX_INPUT_LENGTH * 0.9
        ? t('uxSettings.byo.limitNear', { max: maxLimit })
        : '';
  const errorMessage = isOverLimit
    ? t('components.byoModal.charLimitError', { max: maxLimit })
    : localError;

  const submitByo = async () => {
    if (isSubmitting) {
      return;
    }
    if (isOverLimit) {
      setLocalError(t('components.byoModal.charLimitError', { max: maxLimit }));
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

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    await submitByo();
  };

  const handleCloseAfterFallback = () => {
    setFallbackCreatedId(null);
    onClose();
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={handleCloseAfterFallback}
      title={t('components.byoModal.title')}
      icon={<Sparkles className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />}
      closeLabel={t('components.byoModal.close')}
      initialFocusRef={closeButtonRef}
      closeButtonRef={closeButtonRef}
      footer={
        <>
          <button
            type="button"
            onClick={handleCloseAfterFallback}
            className="lingo-press lingo-focusable min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--surface-control-hover)]"
          >
            {t('uxSettings.byo.cancel')}
          </button>

          <button
            type="button"
            disabled={isSubmitting || isOverLimit}
            onClick={() => {
              void submitByo();
            }}
            className={`lingo-press lingo-focusable min-h-11 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
              isBlank
                ? 'border border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                : 'bg-[var(--accent-solid-bg)] text-white hover:bg-[var(--accent-solid-hover)] [box-shadow:var(--shadow-cta)]'
            }`}
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>
              {isSubmitting
                ? t('components.byoModal.submitting')
                : t('components.byoModal.submitBtn')}
            </span>
          </button>
        </>
      }
    >
      {byoFallbackNotice && (
        <div
          role="status"
          data-testid="byo-fallback-notice"
          className="flex flex-col gap-2.5 rounded-xl border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] p-3 text-xs text-[var(--state-waiting)]"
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
                className="lingo-press lingo-focusable min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-xs font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)]"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('components.byoModal.closeAndOpenLessonBtn')}</span>
              </button>
            </div>
          )}
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3.5">
        <label className="flex flex-col gap-1.5 text-sm">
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
            className="lingo-field min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-3 py-2 text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] [box-shadow:var(--shadow-control)]"
          />
        </label>

        <div className="flex flex-col gap-1.5 text-sm">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="byo-content-textarea"
              className="font-medium text-[var(--text-secondary)]"
            >
              {t('components.byoModal.contentLabel')}
            </label>
            <span
              data-testid="byo-char-counter"
              className={`shrink-0 whitespace-nowrap tabular-nums text-xs font-medium ${
                isOverLimit ? 'text-[var(--state-recording)]' : 'text-[var(--text-secondary)]'
              }`}
            >
              {formatNumber(charCount)} / {maxLimit}
            </span>
            <span data-testid="byo-limit-announcer" aria-live="polite" className="sr-only">
              {limitAnnouncement}
            </span>
          </div>
          <textarea
            id="byo-content-textarea"
            rows={6}
            aria-invalid={errorMessage ? true : undefined}
            aria-describedby={errorMessage ? 'byo-content-error' : undefined}
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              if (localError) {
                setLocalError(null);
              }
            }}
            placeholder={t('components.byoModal.contentPlaceholder')}
            className={`lingo-field w-full rounded-xl border bg-[var(--surface-control)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] [box-shadow:var(--shadow-control)] ${
              isOverLimit ? 'border-[var(--state-recording)]' : 'border-[var(--border-control)]'
            }`}
          />
        </div>

        <div className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-[var(--text-secondary)]">
            {t('components.byoModal.attitudeLabel')}
          </span>
          <SegmentedControl
            fullWidth
            ariaLabel={t('components.byoModal.attitudeLabel')}
            value={attitude}
            onChange={setAttitude}
            options={[
              { value: 'friendly', label: t('components.byoModal.attitudeFriendly') },
              { value: 'neutral', label: t('components.byoModal.attitudeNeutral') },
              { value: 'strict', label: t('components.byoModal.attitudeStrict') },
            ]}
          />
        </div>

        {errorMessage && (
          <p
            id="byo-content-error"
            role="alert"
            className="text-xs font-medium text-[var(--state-recording)]"
          >
            {errorMessage}
          </p>
        )}
      </form>
    </ModalShell>
  );
}

export default ByoContentModal;
