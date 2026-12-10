import type { PhrasebookEntry } from '../../../core/storage/types';

/** Downloads `entries` as an Anki CSV (lazy-loaded exporter) and returns the file name. */
export async function exportPhrasesAsAnki(
  entries: PhrasebookEntry[],
  languageFilter: string,
): Promise<string> {
  const [{ exportPhrasebookToAnkiCsv }, { exportDownloadFile }] = await Promise.all([
    import('../../../core/storage/AnkiCsvExporter'),
    import('../../utils/exportFile'),
  ]);
  const csv = exportPhrasebookToAnkiCsv(entries);
  const filename = `lingo-live-phrasebook-${languageFilter}-${new Date().toISOString().slice(0, 10)}.csv`;
  await exportDownloadFile(csv, filename, 'text/csv;charset=utf-8');
  return filename;
}
