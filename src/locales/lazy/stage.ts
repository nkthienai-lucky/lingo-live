import { registerLocaleFragment } from '../index';
import retellMask from '../vi/retellMask.json';
import shortcuts from '../vi/shortcuts.json';
import stageMic from '../vi/stageMic.json';
import uxMode from '../vi/uxMode.json';
import uxMic from '../vi/uxMic.json';
import uxStage from '../vi/uxStage.json';

/** Strings that only the Stage chunk renders; imported first by `StageScreen` (see `../index.ts`). */
registerLocaleFragment({ retellMask, shortcuts, stageMic, uxMic, uxMode, uxStage });
