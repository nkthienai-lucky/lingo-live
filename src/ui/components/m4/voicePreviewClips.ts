/**
 * Static preview clips for the Live voices ("Nghe thử", `UX-STG-34`). Product decision `D-3` is
 * still open (generating and redistributing model audio needs the owner's sign-off), so no clip
 * exists yet and the button stays hidden. To enable one, add its same-origin `.m4a` URL here,
 * e.g. `Aoede: '/voices/aoede.m4a'` (keep each clip <= 40 KB, `connect-src`/`media-src` `'self'`).
 */
const VOICE_PREVIEW_CLIPS: Readonly<Record<string, string>> = {};

export function getVoicePreviewClipUrl(voice: string): string | undefined {
  return Object.hasOwn(VOICE_PREVIEW_CLIPS, voice) ? VOICE_PREVIEW_CLIPS[voice] : undefined;
}
