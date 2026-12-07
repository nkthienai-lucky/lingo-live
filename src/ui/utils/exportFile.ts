export type PlatformExportHandler = (
  content: string | Blob,
  filename: string,
  mimeType: string,
) => Promise<void> | void;

declare global {
  var __LINGO_EXPORT_FILE__: PlatformExportHandler | undefined;
}

/**
 * Exports a client-side file (JSON backup, redacted diagnostics, Anki CSV) across Web,
 * Capacitor (`M3-B` `@capacitor/filesystem` + `@capacitor/share`), and Tauri (`dialog` + `fs`).
 */
export async function exportDownloadFile(
  content: string | Blob,
  filename: string,
  mimeType: string,
): Promise<void> {
  if (typeof globalThis.__LINGO_EXPORT_FILE__ === 'function') {
    await globalThis.__LINGO_EXPORT_FILE__(content, filename, mimeType);
    return;
  }

  if (typeof URL.createObjectURL !== 'function' || typeof document === 'undefined') {
    return;
  }
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
  } finally {
    if (typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(url);
    }
  }
}
