import { bytesToBase64 } from '../../core/audio/wavEncoder';

export type PlatformExportHandler = (
  content: string | Blob,
  filename: string,
  mimeType: string,
) => Promise<void> | void;

declare global {
  var __LINGO_EXPORT_FILE__: PlatformExportHandler | undefined;
}

async function blobToUint8Array(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  if (typeof FileReader !== 'undefined') {
    const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error ?? new Error('Failed to read Blob'));
      reader.readAsArrayBuffer(blob);
    });
    return new Uint8Array(buffer);
  }
  return new Uint8Array(await new Response(blob).arrayBuffer());
}

async function contentToBase64(content: string | Blob): Promise<string> {
  if (typeof content === 'string') {
    return bytesToBase64(new TextEncoder().encode(content));
  }
  return bytesToBase64(await blobToUint8Array(content));
}

async function contentToTextOrBytes(
  content: string | Blob,
): Promise<{ text?: string; bytes?: Uint8Array }> {
  if (typeof content === 'string') {
    return { text: content };
  }
  return { bytes: await blobToUint8Array(content) };
}

/**
 * Exports a client-side file (JSON backup, redacted diagnostics, Anki CSV) across Web,
 * Capacitor (`@capacitor/filesystem` + `@capacitor/share`), and Tauri (`dialog` + `fs`).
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

  if (import.meta.env.VITE_TARGET === 'capacitor') {
    const [{ Directory, Filesystem }, { Share }] = await Promise.all([
      import('@capacitor/filesystem'),
      import('@capacitor/share'),
    ]);
    const safeName = filename.replace(/[^A-Za-z0-9._-]/g, '_');
    const base64Data = await contentToBase64(content);
    await Filesystem.writeFile({
      path: safeName,
      data: base64Data,
      directory: Directory.Cache,
    });
    const { uri } = await Filesystem.getUri({
      path: safeName,
      directory: Directory.Cache,
    });
    await Share.share({
      title: safeName,
      files: [uri],
    });
    return;
  }

  if (import.meta.env.VITE_TARGET === 'tauri') {
    const [{ save }, { writeFile, writeTextFile }] = await Promise.all([
      import('@tauri-apps/plugin-dialog'),
      import('@tauri-apps/plugin-fs'),
    ]);
    const extMatch = /\.([A-Za-z0-9]+)$/.exec(filename);
    const ext = extMatch?.[1]?.toLowerCase();
    const filters =
      ext === 'csv'
        ? [{ name: 'Anki CSV', extensions: ['csv'] }]
        : ext === 'json'
          ? [{ name: 'JSON', extensions: ['json'] }]
          : undefined;
    const targetPath = await save({ defaultPath: filename, ...(filters ? { filters } : {}) });
    if (!targetPath) {
      return;
    }
    const payload = await contentToTextOrBytes(content);
    if (payload.text !== undefined) {
      await writeTextFile(targetPath, payload.text);
    } else if (payload.bytes) {
      await writeFile(targetPath, payload.bytes);
    }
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
