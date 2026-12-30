import { KINDS } from './fieldReports';
import type { ReportKind } from './fieldReports';

/* A farmer has no account, and the database accepts records only from staff. So the farmer page writes a message,
   the farmer texts it to the office, and staff paste it into Field Reports. The first words stay in English so it can be read back. */
export interface FarmerMessage { kind: ReportKind; topic: string; farm: string; date: string; notes: string }
export const FARMER_KINDS = ['Request', 'Complaint', 'Feedback', 'Pest or disease', 'Flood'] as const satisfies readonly ReportKind[];
export const NOTE_LIMIT = 300;
const TITLE = 'SILAGO MAO, MY FARM';
const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim();

export const writeMessage = (message: FarmerMessage, farmer: string) =>
  [TITLE, `Kind: ${message.kind}`, `About: ${message.topic}`, `Farm: ${message.farm}`, `Farmer: ${oneLine(farmer)}`, `Date: ${message.date}`, `Message: ${oneLine(message.notes).slice(0, NOTE_LIMIT)}`].join('\n');

/** Reads a pasted text. Nothing when it is not from the farmer page or a part is missing. */
export function readMessage(pasted: string): FarmerMessage | null {
  // Some phones join the lines, so each part ends where the next name begins.
  const found = pasted.match(/Kind:\s*(.+?)\s*About:\s*(.+?)\s*Farm:\s*(\S+)\s*Farmer:\s*.*?\s*Date:\s*(\d{4}-\d{2}-\d{2})\s*Message:\s*([\s\S]+)/);
  if (!found) return null;
  const [, kind, topic, farm, date, notes] = found, known = FARMER_KINDS.find((name) => name === kind);
  if (!known || !KINDS[known].topics.includes(topic) || Number.isNaN(Date.parse(date)) || !notes.trim()) return null;
  return { kind: known, topic, farm, date, notes: oneLine(notes).slice(0, NOTE_LIMIT) };
}

/** A Philippine mobile number as 11 digits, or nothing. */
export const mobileDigits = (value: unknown) => {
  const digits = String(value ?? '').replace(/\D/g, ''), local = digits.startsWith('63') && digits.length === 12 ? '0' + digits.slice(2) : digits;
  return /^09\d{9}$/.test(local) ? local : '';
};
/** Opens the phone's own text app with the message typed in. The farmer still presses send. */
export const textLink = (mobile: string, message: string) => `sms:+63${mobile.slice(1)}?&body=${encodeURIComponent(message)}`;
