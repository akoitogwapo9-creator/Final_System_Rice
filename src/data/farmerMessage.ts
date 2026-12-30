import type { ReportKind } from './fieldReports';

/** A message that a farmer writes on the farmer page. It becomes a field report when the office receives it. */
export interface FarmerMessage { id: string; kind: string; topic: string; farm: string; date: string; notes: string }
export const FARMER_KINDS = ['Request', 'Complaint', 'Feedback', 'Pest or disease', 'Flood'] as const satisfies readonly ReportKind[];
export const NOTE_LIMIT = 500;

/** The phone keeps each message until the office has it, because the waiting place on the way is not permanent. */
export type Kept = FarmerMessage & { sent: boolean };
/** Messages that the office has not saved yet. Older ones are dropped after a month. */
export const stillWaiting = (kept: Kept[], reports: { id: string }[], today: string) =>
  kept.filter((item) => !reports.some((report) => report.id === 's-' + item.id) && Date.parse(today) - Date.parse(item.date) <= 30 * 86400000);

/** A Philippine mobile number as 11 digits, or nothing. */
export const mobileDigits = (value: unknown) => {
  const digits = String(value ?? '').replace(/\D/g, ''), local = digits.startsWith('63') && digits.length === 12 ? '0' + digits.slice(2) : digits;
  return /^09\d{9}$/.test(local) ? local : '';
};
