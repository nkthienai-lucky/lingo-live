/**
 * English (`en`) UI dictionary, EAGER part (`WP-3.9`): the same fragments `./index.ts` imports
 * for `vi` (entry chunk), shipped as a separate chunk that only loads when English is selected.
 * The lazy part lives in `./en-lazy.ts`; `tests/locales/en-locale.test.ts` keeps both in step with `vi`.
 */

import app from './en/app.json';
import nav from './en/nav.json';
import screens from './en/screens.json';
import componentsEntry from './en/components.entry.json';
import exam from './en/exam.json';
import errors from './en/errors.json';
import err from './en/err.json';
import uxOverlay from './en/uxOverlay.json';
import uxPrimitives from './en/uxPrimitives.json';
import uxShell from './en/uxShell.json';
import uxDebriefEntry from './en/uxDebrief.entry.json';
import uxMicEntry from './en/uxMic.entry.json';
import uxHomeEntry from './en/uxHome.entry.json';

export default {
  app,
  nav,
  screens,
  components: componentsEntry,
  exam,
  errors,
  err,
  uxOverlay,
  uxPrimitives,
  uxShell,
  uxDebrief: uxDebriefEntry,
  uxMic: uxMicEntry,
  uxHome: uxHomeEntry,
};
