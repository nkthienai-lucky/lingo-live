import '../../locales/lazy/settings';
import { t } from '../../locales';
import { LibrarySettingsPanel } from '../components/library/LibrarySettingsPanel';
import { SettingsNav } from '../components/settings/SettingsNav';

/**
 * Dedicated Settings Screen (separated cleanly from Learner Library): eight ordered groups
 * (AI connection, speaking, accessibility, appearance, data & sync, my content, advanced, danger zone).
 */
export function SettingsScreen() {
  return (
    <main
      tabIndex={-1}
      className="lingo-panel-in mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-5 pb-28 sm:py-6 sm:pb-10 focus:outline-none"
    >
      <header className="flex flex-col gap-1">
        <h1
          tabIndex={-1}
          className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl focus:outline-none"
        >
          {t('screens.settings.title')}
        </h1>
        <p className="text-xs text-[var(--text-secondary)] sm:text-sm">
          {t('uxSettings.page.subtitle')}
        </p>
      </header>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8">
        <SettingsNav />
        <LibrarySettingsPanel />
      </div>
    </main>
  );
}

export default SettingsScreen;
