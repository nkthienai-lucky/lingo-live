/**
 * Bóng mascot poses (spec §5.4). Import only from lazy chunks: never from `App.tsx`,
 * `HomeScreen.tsx` or anything else in the entry graph (`tests/ui/ux-v15-mascot.test.tsx`).
 * At most one Bóng per screen; never on Stage or exam results; always decorative.
 */
export type { BongProps } from './BongBase';
export { BongCelebrate } from './BongCelebrate';
export { BongListen } from './BongListen';
export { BongSleep } from './BongSleep';
export { BongWave } from './BongWave';
