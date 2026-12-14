import '../../locales/lazy/onboarding';
import { lazy, Suspense, useState, type CSSProperties } from 'react';
import { t } from '../../locales';
import { BongWave } from '../components/mascot/BongWave';
import { WarmupCard } from '../components/WarmupCard';

const KeyVaultModal = lazy(() => import('../components/KeyVaultModal'));

const HERO_STEPS = ['stepListen', 'stepMic', 'stepSpeak'] as const;

export interface WarmupScreenProps {
  onOpenKeyVault?: () => void;
}

/**
 * Screen 2: Pre-session Warm-up Cue Card (`DOC-03` §1). `UX-1.8` (`SPEC-UX-01` §4.20): a sticker
 * hero with Bóng and the three steps before speaking; Bóng lives here, never on the Stage.
 */
export function WarmupScreen({ onOpenKeyVault }: WarmupScreenProps) {
  const [localVaultOpen, setLocalVaultOpen] = useState(false);

  const handleOpenKeyVault = () => {
    if (onOpenKeyVault) {
      onOpenKeyVault();
      return;
    }
    setLocalVaultOpen(true);
  };

  const isLocalModalBlocking = !onOpenKeyVault && localVaultOpen;

  return (
    <>
      <main
        tabIndex={-1}
        inert={isLocalModalBlocking ? true : undefined}
        aria-hidden={isLocalModalBlocking || undefined}
        className="lingo-panel-in mx-auto flex w-full max-w-4xl flex-col gap-5 px-4 py-5 pb-12 focus:outline-none"
      >
        <header
          data-testid="warmup-hero"
          className="ll-card ll-card--sticker relative flex items-center gap-4 overflow-hidden bg-gradient-to-br from-[var(--tint-brand-bg)] via-[var(--bg-surface)] to-[var(--tint-wait-bg)] p-4 sm:p-6"
        >
          <span
            aria-hidden="true"
            className="ll-blob -right-12 -top-16 h-44 w-44 bg-[var(--accent-solid-bg)] opacity-20"
          />
          <span
            aria-hidden="true"
            className="ll-blob -bottom-20 -left-10 h-40 w-40 bg-[var(--highlight)] opacity-25"
          />
          <div className="relative flex min-w-0 flex-1 flex-col gap-1.5">
            <p className="ll-highlight self-start rounded-full px-2.5 py-0.5 text-xs font-extrabold uppercase tracking-wide">
              {t('uxOnboarding.warmup.hero.eyebrow')}
            </p>
            <h1
              tabIndex={-1}
              className="ll-display text-2xl font-extrabold tracking-tight text-[var(--text-primary)] focus:outline-none"
            >
              {t('screens.warmup.title')}
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">{t('screens.warmup.subtitle')}</p>
            <ol
              aria-label={t('uxOnboarding.warmup.hero.stepsLabel')}
              className="mt-1 flex flex-wrap gap-1.5"
            >
              {HERO_STEPS.map((key, idx) => (
                <li
                  key={key}
                  className="lingo-rise inline-flex items-center gap-1.5 rounded-full border-[length:var(--border-sticker)] border-[var(--sticker-border-color)] bg-[var(--bg-surface)] py-0.5 pe-2.5 ps-0.5 text-xs font-bold text-[var(--text-primary)]"
                  style={{ '--i': idx } as CSSProperties}
                >
                  <span
                    aria-hidden="true"
                    className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--ink)] text-2xs text-[var(--on-ink)]"
                  >
                    {idx + 1}
                  </span>
                  {t(`uxOnboarding.warmup.hero.${key}`)}
                </li>
              ))}
            </ol>
          </div>
          <BongWave size={84} className="lingo-float relative shrink-0 max-sm:hidden" />
        </header>

        <WarmupCard onOpenKeyVault={handleOpenKeyVault} />
      </main>

      <Suspense fallback={null}>
        {!onOpenKeyVault && localVaultOpen && (
          <KeyVaultModal isOpen={localVaultOpen} onClose={() => setLocalVaultOpen(false)} />
        )}
      </Suspense>
    </>
  );
}
