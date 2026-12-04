/**
 * Triggers a client-side JSON file download and immediately revokes its temporary ObjectURL.
 */
export function downloadJsonFile(json: string, filename: string): void {
  if (typeof URL.createObjectURL !== 'function') {
    return;
  }
  const blob = new Blob([json], { type: 'application/json' });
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
