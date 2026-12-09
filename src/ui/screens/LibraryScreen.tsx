/**
 * Compatibility alias: the Library screen is now the "Ôn tập" tab (`ReviewScreen`, `WP-2.7`).
 * Kept so existing imports and tests keep working; new code imports `ReviewScreen` directly.
 */
export {
  ReviewScreen as LibraryScreen,
  ReviewScreen as default,
  type ReviewScreenProps as LibraryScreenProps,
} from './ReviewScreen';
