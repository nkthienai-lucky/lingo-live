import '../../locales/lazy/settings';
import { t } from '../../locales';
import { LibrarySettingsPanel } from '../components/library/LibrarySettingsPanel';

/**
 * Dedicated Settings Screen (separated cleanly from Learner Library): one calm list of eight rows
 * (AI connection, speaking, accessibility, appearance, data & sync, my content, advanced, danger zone),
 * each showing a summary of its current values and opening in place. Short enough to need no jump nav.
 */
export function SettingsScreen() {
  return (
    <main
      tabIndex={-1}
      className="lingo-panel-in mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 py-5 pb-28 sm:py-6 sm:pb-10 focus:outline-none"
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

      <LibrarySettingsPanel />
    </main>
  );
}

export default SettingsScreen;
