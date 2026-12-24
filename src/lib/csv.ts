import { isNativeApp, shareFile } from './native';

type Cell = string | number | null | undefined;

export function toCsv(rows: Cell[][]): string {
  return rows.map((r) => r.map((c) => {
    const s = c == null ? '' : String(c);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',')).join('\r\n');
}

/** Download as CSV with a UTF-8 BOM so Excel shows Thai correctly. */
export function downloadCsv(filename: string, rows: Cell[][]) {
  const blob = new Blob(['﻿' + toCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const name = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  if (isNativeApp) { void shareFile(blob, name); return; }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
