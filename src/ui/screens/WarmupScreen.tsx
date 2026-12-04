import { t } from '../../locales';
import { WarmupCard } from '../components/WarmupCard';

/**
 * Screen 2: Pre-session Warm-up Cue Card (`DOC-03` §1).
 */
export function WarmupScreen() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-4 py-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold text-[var(--text-primary)]">
          {t('screens.warmup.title')}
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">{t('screens.warmup.subtitle')}</p>
      </header>

      <WarmupCard />
    </main>
  );
}
