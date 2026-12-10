/**
 * English (`en`) UI dictionary, LAZY part (`WP-3.9`): mirrors the fragments `vi` loads through
 * `src/locales/lazy/*`. One chunk, fetched in parallel with `./en.ts` when English is selected; until it
 * lands `t()` falls back to `vi` for these keys and `registerLocaleFragment` re-renders the UI.
 */

import components from './en/components.json';
import debriefTrust from './en/debriefTrust.json';
import retellMask from './en/retellMask.json';
import settingsRecovery from './en/settingsRecovery.json';
import shortcuts from './en/shortcuts.json';
import stageMic from './en/stageMic.json';
import uxDebrief from './en/uxDebrief.json';
import uxDrill from './en/uxDrill.json';
import uxHome from './en/uxHome.json';
import uxMic from './en/uxMic.json';
import uxMode from './en/uxMode.json';
import uxNav from './en/uxNav.json';
import uxOnboarding from './en/uxOnboarding.json';
import uxPlatform from './en/uxPlatform.json';
import uxProgress from './en/uxProgress.json';
import uxReview from './en/uxReview.json';
import uxSettings from './en/uxSettings.json';
import uxStage from './en/uxStage.json';

export default {
  components,
  debriefTrust,
  retellMask,
  settingsRecovery,
  shortcuts,
  stageMic,
  uxDebrief,
  uxDrill,
  uxHome,
  uxMic,
  uxMode,
  uxNav,
  uxOnboarding,
  uxPlatform,
  uxProgress,
  uxReview,
  uxSettings,
  uxStage,
};
