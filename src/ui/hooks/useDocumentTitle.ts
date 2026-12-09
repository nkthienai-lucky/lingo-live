import { useEffect } from 'react';

const APP_TITLE = 'LingoLive';

/** Sets `document.title` to `<title> · LingoLive` (just `LingoLive` when empty) — `UX-XC-13`. */
export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_TITLE}` : APP_TITLE;
  }, [title]);
}
