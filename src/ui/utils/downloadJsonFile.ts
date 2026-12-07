import { exportDownloadFile } from './exportFile';

/**
 * Triggers a client-side JSON file download via the active platform exporter.
 */
export function downloadJsonFile(json: string, filename: string): Promise<void> {
  return exportDownloadFile(json, filename, 'application/json');
}
