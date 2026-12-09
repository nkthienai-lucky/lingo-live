import { registerLocaleFragment } from '../index';
import settingsRecovery from '../vi/settingsRecovery.json';
import uxSettings from '../vi/uxSettings.json';

/** Settings copy shared by SettingsScreen, KeyVaultModal and the BYO/custom-language modals (see `../index.ts`). */
registerLocaleFragment({ settingsRecovery, uxSettings });
