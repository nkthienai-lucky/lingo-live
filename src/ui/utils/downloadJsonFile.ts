import { exportDownloadFile } from './exportFile';

/**
 * Triggers a client-side JSON file download via the active platform exporter.
 */
export function downloadJsonFile(json: string, filename: string): void {
  void exportDownloadFile(json, filename, 'application/json');
}
