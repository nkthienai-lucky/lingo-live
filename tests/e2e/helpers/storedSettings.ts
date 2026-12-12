import type { Page } from '@playwright/test';

/** Reads the persisted `AppSettings` record straight from IndexedDB (what survives a reload). */
export function readStoredSettings(page: Page): Promise<Record<string, unknown> | null> {
  return page.evaluate(
    () =>
      new Promise<Record<string, unknown> | null>((resolve) => {
        const request = indexedDB.open('lingo_live_db');
        request.onerror = () => resolve(null);
        request.onsuccess = () => {
          const db = request.result;
          try {
            const get = db.transaction('settings').objectStore('settings').get('default');
            get.onsuccess = () => {
              db.close();
              resolve((get.result as Record<string, unknown> | undefined) ?? null);
            };
            get.onerror = () => {
              db.close();
              resolve(null);
            };
          } catch {
            db.close();
            resolve(null);
          }
        };
      }),
  );
}
