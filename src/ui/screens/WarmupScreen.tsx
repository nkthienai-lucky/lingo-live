import { lazy, Suspense, useState } from 'react';
import { t } from '../../locales';
import { WarmupCard } from '../components/WarmupCard';

const KeyVaultModal = lazy(() => import('../components/KeyVaultModal'));

export interface WarmupScreenProps {
  onOpenKeyVault?: () => void;
}

/**
 * Screen 2: Pre-session Warm-up Cue Card (`DOC-03` §1).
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
        <header className="flex flex-col gap-1.5">
          <h1
            tabIndex={-1}
            className="text-2xl font-bold tracking-tight text-[var(--text-primary)] focus:outline-none"
          >
            {t('screens.warmup.title')}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">{t('screens.warmup.subtitle')}</p>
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
