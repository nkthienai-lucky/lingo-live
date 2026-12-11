import { Sparkles } from 'lucide-react';
import { useRef } from 'react';
import '../../../locales/lazy/nav';
import { t } from '../../../locales';
import { Button } from '../ui/Button';
import { Sheet } from '../ui/Sheet';

export interface CatalogAiSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** Level badge ("A1") and domain label that the batch will use. */
  levelLabel: string;
  domainLabel: string;
  topicHint: string;
  onTopicHintChange: (value: string) => void;
  isGenerating: boolean;
  disabled: boolean;
  onSubmit: () => void;
}

/**
 * "Tạo thêm bằng AI" sheet (`UX-NAV-34`): one place to say what the 10 new situations (#101+) are
 * about, replacing the inline hint field + "+10" button of the old catalog toolbar.
 */
export function CatalogAiSheet({
  isOpen,
  onClose,
  levelLabel,
  domainLabel,
  topicHint,
  onTopicHintChange,
  isGenerating,
  disabled,
  onSubmit,
}: CatalogAiSheetProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title={t('uxNav.catalog.ai.title')}
      subtitle={t('uxNav.catalog.ai.summary', { level: levelLabel, domain: domainLabel })}
      icon={<Sparkles className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />}
      initialFocusRef={inputRef}
      dialogTestId="catalog-ai-sheet"
      maxWidthClass="max-w-lg"
      footer={
        <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={onClose}>
            {t('uxNav.catalog.ai.cancel')}
          </Button>
          <Button
            variant="primary"
            data-testid="catalog-ai-expand-btn"
            disabled={disabled}
            loading={isGenerating}
            onClick={onSubmit}
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>
              {isGenerating ? t('uxNav.catalog.ai.generating') : t('uxNav.catalog.ai.submit')}
            </span>
          </Button>
        </div>
      }
    >
      <label className="flex flex-col gap-1.5 text-sm font-medium text-[var(--text-primary)]">
        <span>{t('uxNav.catalog.ai.hintLabel')}</span>
        <input
          ref={inputRef}
          type="text"
          data-testid="catalog-ai-hint-input"
          placeholder={t('uxNav.catalog.ai.hintPlaceholder')}
          value={topicHint}
          disabled={isGenerating || disabled}
          onChange={(event) => onTopicHintChange(event.target.value)}
          className="lingo-field h-11 w-full rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-3 py-1.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
        />
      </label>
      <p className="text-xs text-[var(--text-secondary)]">{t('uxNav.catalog.ai.note')}</p>
    </Sheet>
  );
}
