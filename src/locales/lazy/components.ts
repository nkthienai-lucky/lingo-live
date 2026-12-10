import { registerLocaleFragment } from '../index';
import components from '../vi/components.json';

/** Copy of the lazily loaded components/modals; imported by each chunk that renders it (see `../index.ts`). */
registerLocaleFragment({ components });
