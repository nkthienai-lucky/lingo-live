import { lazy, Suspense, useState } from 'react';
import { t } from '../../locales';
import { LibrarySettingsPanel } from '../components/library/LibrarySettingsPanel';

const KeyVaultModal = lazy(() => import('../components/KeyVaultModal'));
const ByoContentModal = lazy(() => import('../components/ByoContentModal'));
const CustomLanguageModal = lazy(() => import('../components/CustomLanguageModal'));

export interface SettingsScreenProps {
  onOpenKeyVault?: () => void;
}

/**
 * Dedicated Settings Screen (separated cleanly from Learner Library):
 * hosts Google OAuth Cloud Sync, API Key Vault, audio/transcript preferences,
 * BYO & custom languages, JSON Backup/Restore, and Zero-Telemetry diagnostics.
 */
export function SettingsScreen({ onOpenKeyVault }: SettingsScreenProps) {
  const [localVaultOpen, setLocalVaultOpen] = useState(false);
  const [isByoOpen, setIsByoOpen] = useState(false);
  const [isCustomLangOpen, setIsCustomLangOpen] = useState(false);

  const handleOpenKeyVault = () => {
    if (onOpenKeyVault) {
      onOpenKeyVault();
      return;
    }
    setLocalVaultOpen(true);
  };

  const isLocalModalBlocking = (!onOpenKeyVault && localVaultOpen) || isByoOpen || isCustomLangOpen;

  return (
    <>
      <main
        tabIndex={-1}
        inert={isLocalModalBlocking ? true : undefined}
        aria-hidden={isLocalModalBlocking || undefined}
        className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-5 pb-24 sm:py-6 sm:pb-10 focus:outline-none"
      >
        <header className="flex flex-col gap-1">
          <h1
            tabIndex={-1}
            className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl focus:outline-none"
          >
            {t('screens.settings.title')}
          </h1>
          <p className="text-xs text-[var(--text-secondary)] sm:text-sm">
            {t('screens.settings.subtitle')}
          </p>
        </header>

        <LibrarySettingsPanel
          onOpenKeyVault={handleOpenKeyVault}
          onOpenByo={() => setIsByoOpen(true)}
          onOpenCustomLang={() => setIsCustomLangOpen(true)}
        />
      </main>

      <Suspense fallback={null}>
        {!onOpenKeyVault && localVaultOpen && (
          <KeyVaultModal isOpen={localVaultOpen} onClose={() => setLocalVaultOpen(false)} />
        )}
        {isByoOpen && <ByoContentModal isOpen={isByoOpen} onClose={() => setIsByoOpen(false)} />}
        {isCustomLangOpen && (
          <CustomLanguageModal
            isOpen={isCustomLangOpen}
            onClose={() => setIsCustomLangOpen(false)}
          />
        )}
      </Suspense>
    </>
  );
}

export default SettingsScreen;
