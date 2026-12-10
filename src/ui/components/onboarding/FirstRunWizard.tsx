import '../../../locales/lazy/components';
import '../../../locales/lazy/onboarding';
import { InlineAlert } from '../ui/InlineAlert';
import '../../../locales/lazy/home';
import '../../../locales/lazy/settings';
import { useRef, useState } from 'react';
import { t } from '../../../locales';
import type { LanguageCode } from '../../../core/storage/types';
import { useAppStore } from '../../../state/appStore';
import { useOnboardingStore } from '../../../state/onboardingStore';
import { GeminiApiKeyPanel } from '../GeminiApiKeyPanel';
import { getStartBlock, unlockAudioOnGesture } from '../home/startGuard';
import { startCurrentSetup } from '../home/launchPlanItem';
import { Button } from '../ui/Button';
import { Sheet } from '../ui/Sheet';

type WizardStep = 'language' | 'key' | 'level' | 'ready';

const LANGUAGES = ['en', 'zh', 'ja', 'ko'] as const;
const LEVELS = [
  { band: 'A0', labelKey: 'uxOnboarding.wizard.level.a0' },
  { band: 'A2', labelKey: 'uxOnboarding.wizard.level.a2' },
  { band: 'B1', labelKey: 'uxOnboarding.wizard.level.b1' },
  { band: 'B2', labelKey: 'uxOnboarding.wizard.level.b2' },
] as const;
const STEP_NUMBER: Record<WizardStep, number> = { language: 1, key: 2, level: 3, ready: 3 };

export interface FirstRunWizardProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenPlacement: () => void;
  onTry: () => void;
}

/**
 * First-run wizard (`UX-NAV-08/09/12`): language -> key -> level -> "Nói ngay" in at most 5 taps to
 * `Connecting` (pick language, paste, save, pick level, Nói ngay). Every step has "Bỏ qua". Saving
 * the key only advances the wizard; the session starts from the final tap, inside which
 * `AudioContext` is unlocked synchronously (`ADR-002`). Language and level are written through
 * `selectSetupAxis` when picked, never at the end.
 */
export function FirstRunWizard({ isOpen, onClose, onOpenPlacement, onTry }: FirstRunWizardProps) {
  const hasKey = useAppStore((s) => s.apiKeys.some((k) => k.id === s.activeKeyId || k.isActive));
  const selectSetupAxis = useAppStore((s) => s.selectSetupAxis);
  const language = useAppStore((s) => s.settings.preferredLanguage);
  const band = useAppStore((s) => s.settings.preferredBand);
  const [step, setStep] = useState<WizardStep>('language');
  const [blockedMessage, setBlockedMessage] = useState<string | null>(null);
  const keyInputRef = useRef<HTMLInputElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  const afterLanguage = (): WizardStep => (hasKey ? 'level' : 'key');

  const pickLanguage = (code: LanguageCode) => {
    void selectSetupAxis({ language: code });
    setStep(afterLanguage());
  };

  const pickBand = (nextBand: string) => {
    void selectSetupAxis({ band: nextBand });
    useOnboardingStore.getState().confirmLevel();
    setStep('ready');
  };

  const handleStart = () => {
    // Audio unlock is the first thing in the click, before any await or store round-trip.
    unlockAudioOnGesture();
    const block = getStartBlock(null);
    if (block === null) {
      onClose();
      startCurrentSetup();
      return;
    }
    if (block.kind === 'no_key') {
      setStep('key');
    } else if (block.kind === 'insecure') {
      setBlockedMessage(t('uxHome.blocked.https.body'));
    } else if (block.kind === 'offline') {
      setBlockedMessage(t('uxHome.blocked.offline.body'));
    }
  };

  const skip = () => {
    if (step === 'language') {
      setStep(afterLanguage());
    } else if (step === 'key') {
      setStep('level');
    } else if (step === 'level') {
      setStep('ready');
    } else {
      onClose();
    }
  };

  const languageLabel = t(
    `uxOnboarding.wizard.language.${LANGUAGES.includes(language as never) ? language : 'en'}` as 'uxOnboarding.wizard.language.en',
  );

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title={t('uxOnboarding.wizard.title')}
      subtitle={
        step === 'ready'
          ? undefined
          : t('uxOnboarding.wizard.step', { current: STEP_NUMBER[step], total: 3 })
      }
      closeLabel={t('components.keyVaultModal.close')}
      closeButtonRef={closeRef}
      initialFocusRef={step === 'key' ? keyInputRef : closeRef}
      dialogTestId="first-run-wizard"
      bodyClassName="flex flex-col gap-4"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <Button variant="ghost" data-testid="wizard-skip-btn" onClick={skip}>
            {t('uxOnboarding.wizard.skip')}
          </Button>
          {step === 'ready' && (
            <Button variant="primary" data-testid="wizard-start-btn" onClick={handleStart}>
              {t('uxOnboarding.wizard.ready.cta')}
            </Button>
          )}
        </div>
      }
    >
      {step === 'language' && (
        <section className="flex flex-col gap-3" aria-labelledby="wizard-language-title">
          <h3 id="wizard-language-title" className="text-base font-bold">
            {t('uxOnboarding.wizard.language.title')}
          </h3>
          <p className="text-sm text-[var(--text-secondary)]">
            {t('uxOnboarding.wizard.language.hint')}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {LANGUAGES.map((code) => (
              <Button
                key={code}
                variant="secondary"
                size="lg"
                data-testid={`wizard-language-${code}`}
                onClick={() => pickLanguage(code)}
              >
                {t(`uxOnboarding.wizard.language.${code}` as 'uxOnboarding.wizard.language.en')}
              </Button>
            ))}
          </div>
        </section>
      )}

      {step === 'key' && (
        <section className="flex flex-col gap-3" aria-labelledby="wizard-key-title">
          <h3 id="wizard-key-title" className="text-base font-bold">
            {t('uxOnboarding.wizard.key.title')}
          </h3>
          <p className="text-sm text-[var(--text-secondary)]">
            {t('uxOnboarding.wizard.key.body')}
          </p>
          <a
            href="https://aistudio.google.com/apikey"
            target="_blank"
            rel="noopener noreferrer"
            className="lingo-focusable inline-flex min-h-11 items-center self-start rounded font-medium text-[var(--accent-text)] underline underline-offset-2"
          >
            {t('uxOnboarding.wizard.key.openStudio')}
          </a>
          <GeminiApiKeyPanel
            keyInputRef={keyInputRef}
            showLocalSecurityBanner={false}
            onKeyAdded={() => setStep('level')}
          />
          <Button
            variant="ghost"
            data-testid="wizard-try-btn"
            className="self-start"
            onClick={() => {
              onClose();
              onTry();
            }}
          >
            {t('uxOnboarding.wizard.key.tryInstead')}
          </Button>
        </section>
      )}

      {step === 'level' && (
        <section className="flex flex-col gap-3" aria-labelledby="wizard-level-title">
          <h3 id="wizard-level-title" className="text-base font-bold">
            {t('uxOnboarding.wizard.level.title')}
          </h3>
          <p className="text-sm text-[var(--text-secondary)]">
            {t('uxOnboarding.wizard.level.hint')}
          </p>
          <div className="grid grid-cols-1 gap-2">
            {LEVELS.map((level) => (
              <Button
                key={level.band}
                variant="secondary"
                data-testid={`wizard-level-${level.band}`}
                className="justify-start"
                onClick={() => pickBand(level.band)}
              >
                <span className="font-bold">{level.band}</span>
                <span>{t(level.labelKey)}</span>
              </Button>
            ))}
          </div>
          <Button
            variant="ghost"
            data-testid="wizard-placement-btn"
            className="self-start"
            onClick={() => {
              onClose();
              onOpenPlacement();
            }}
          >
            {t('uxOnboarding.wizard.level.placement')}
          </Button>
        </section>
      )}

      {step === 'ready' && (
        <section className="flex flex-col gap-3" aria-labelledby="wizard-ready-title">
          <h3 id="wizard-ready-title" className="text-base font-bold">
            {t('uxOnboarding.wizard.ready.title')}
          </h3>
          <p data-testid="wizard-summary" className="text-sm font-semibold">
            {t('uxOnboarding.wizard.ready.summary', { language: languageLabel, band })}
          </p>
          <p className="text-sm text-[var(--text-secondary)]">
            {hasKey ? t('uxOnboarding.wizard.ready.body') : t('uxOnboarding.wizard.ready.noKey')}
          </p>
          {blockedMessage && (
            <InlineAlert tone="danger" className="text-sm">
              {blockedMessage}
            </InlineAlert>
          )}
        </section>
      )}
    </Sheet>
  );
}

export default FirstRunWizard;
