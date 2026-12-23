import { csvText } from '../data/officeViews';

export function saveCsv(name: string, rows: unknown[][]) {
  const day = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  const url = URL.createObjectURL(new Blob(['\ufeff' + csvText(rows)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}-${day}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
