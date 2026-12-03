import fs from 'fs';
import path from 'path';
import ExcelJS from 'exceljs';
import type { Pool } from 'pg';
import Cursor from 'pg-cursor';
import { DATASETS, type Dataset } from './datasets';

/** Excel allows 1,048,576 rows per sheet; leave room for the header. */
export const MAX_ROWS_PER_SHEET = 1_000_000;
const MAX_CELL = 32_000; // Excel cell limit is 32,767 chars
const BATCH = 5_000;

export interface ExportResult {
  dir: string;
  xlsx: string;
  csvs: string[];
  rowCounts: Record<string, number>;
}

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = v instanceof Date ? v.toISOString() : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function xlsxCell(v: unknown, type: string): ExcelJS.CellValue {
  if (v === null || v === undefined) return null;
  if (type === 'number') return Number(v);
  if (typeof v === 'string' && v.length > MAX_CELL) return v.slice(0, MAX_CELL);
  return v as ExcelJS.CellValue;
}

export async function* rows(pool: Pool, sql: string): AsyncGenerator<Record<string, unknown>> {
  const client = await pool.connect();
  try {
    const cursor = client.query(new Cursor(sql));
    for (;;) {
      const batch: Record<string, unknown>[] = await cursor.read(BATCH);
      if (!batch.length) break;
      yield* batch;
    }
    await cursor.close();
  } finally {
    client.release();
  }
}

/** Streams every dataset to one multi-sheet .xlsx and one .csv each. */
export async function writeExportFiles(pool: Pool, outDir: string, xlsxName = 'dolpbrain_chess_data.xlsx'): Promise<ExportResult> {
  fs.mkdirSync(outDir, { recursive: true });
  const xlsxPath = path.join(outDir, xlsxName);
  const wb = new ExcelJS.stream.xlsx.WorkbookWriter({ filename: xlsxPath, useStyles: false, useSharedStrings: false });

  // Data dictionary first so analysts / ML engineers see it on open.
  const dict = wb.addWorksheet('data_dictionary');
  dict.addRow(['dataset', 'column', 'type', 'description']).commit();
  for (const ds of DATASETS) {
    dict.addRow([ds.name, '(table)', '', ds.description]).commit();
    for (const c of ds.columns) dict.addRow([ds.name, c.name, c.type, c.description]).commit();
  }
  dict.commit();

  const csvs: string[] = [];
  const rowCounts: Record<string, number> = {};

  for (const ds of DATASETS) {
    const csvPath = path.join(outDir, `${ds.name}.csv`);
    const csv = fs.createWriteStream(csvPath, { encoding: 'utf8' });
    csv.write(ds.columns.map(c => c.name).join(',') + '\n');
    csvs.push(csvPath);

    let part = 1, inSheet = 0, total = 0;
    let ws = wb.addWorksheet(ds.sheet);
    ws.addRow(ds.columns.map(c => c.name)).commit();

    for await (const r of rows(pool, ds.sql)) {
      if (inSheet >= MAX_ROWS_PER_SHEET) {
        ws.commit();
        part++; inSheet = 0;
        ws = wb.addWorksheet(`${ds.sheet}_${part}`);
        ws.addRow(ds.columns.map(c => c.name)).commit();
      }
      ws.addRow(ds.columns.map(c => xlsxCell(r[c.name], c.type))).commit();
      if (!csv.write(ds.columns.map(c => csvCell(r[c.name])).join(',') + '\n')) {
        await new Promise<void>(res => csv.once('drain', () => res()));
      }
      inSheet++; total++;
    }
    ws.commit();
    await new Promise<void>((res, rej) => csv.end((e?: Error | null) => (e ? rej(e) : res())));
    rowCounts[ds.name] = total;
  }

  await wb.commit();
  return { dir: outDir, xlsx: xlsxPath, csvs, rowCounts };
}

export type { Dataset };
