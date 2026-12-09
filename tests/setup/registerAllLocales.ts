import { registerLocaleFragment } from '../../src/locales';

/**
 * Production ships lazy locale fragments with their screen chunks (`src/locales/lazy/*`). Unit tests
 * render single components in isolation, so register EVERY `vi` fragment up front; the lazy-loading
 * contract itself is covered by `tests/locales/ux-v2-lazy-fragments.test.ts`.
 */
const fragments = import.meta.glob<Record<string, unknown>>('../../src/locales/vi/*.json', {
  eager: true,
  import: 'default',
});

for (const [path, body] of Object.entries(fragments)) {
  const namespace = (path.split('/').pop() as string).split('.')[0];
  registerLocaleFragment({ [namespace]: body });
}
