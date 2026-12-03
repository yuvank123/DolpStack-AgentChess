import path from 'path';
import type { Pool } from 'pg';
import { config } from '../config';
import { writeExportFiles, type ExportResult } from './files';
import { graphConfigured, uploadFiles } from './graph';
import { sheetsConfigured, syncToGoogleSheets } from './sheets';

export interface RunResult extends ExportResult { uploaded: string[]; googleSheetRows?: Record<string, number> }

export interface RunOptions {
  /** Write the timestamped xlsx/csv folder under exports/. Default true. Automatic runs pass false. */
  writeFiles?: boolean;
}

/**
 * Exports ALL data (every user, every date) from Postgres.
 *  - writeFiles=true  : local xlsx + csv folder (+ Microsoft Graph upload if configured)
 *  - always           : full sync to the Google Sheet if GOOGLE_SHEET_ID + GOOGLE_SERVICE_ACCOUNT_JSON are set
 */
export async function runExport(
  pool: Pool,
  log: (m: string) => void = console.log,
  opts: RunOptions = {},
): Promise<RunResult> {
  const writeFiles = opts.writeFiles ?? true;

  let res: ExportResult = { dir: '', xlsx: '', csvs: [], rowCounts: {} };
  if (writeFiles) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dir = path.resolve(config.exportDir, stamp);
    res = await writeExportFiles(pool, dir);
    log(`Export written to ${dir} ${JSON.stringify(res.rowCounts)}`);
  }

  let uploaded: string[] = [];
  let googleSheetRows: Record<string, number> | undefined;

  if (sheetsConfigured(config.google)) {
    googleSheetRows = await syncToGoogleSheets(pool, config.google, log);
    log(`Google Sheet updated ${JSON.stringify(googleSheetRows)}`);
  }
  if (writeFiles && graphConfigured(config.graph)) {
    uploaded = await uploadFiles(config.graph, [res.xlsx, ...res.csvs]);
    log(`Uploaded ${uploaded.length} files to ${config.graph.folder}`);
  }
  if (!googleSheetRows && !uploaded.length) {
    log('Cloud sync skipped (set GOOGLE_SHEET_ID + GOOGLE_SERVICE_ACCOUNT_JSON to push to Google Sheets).');
  }
  return { ...res, uploaded, googleSheetRows };
}