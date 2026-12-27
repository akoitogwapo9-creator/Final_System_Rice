import type { FarmParcel } from '../types';

export interface TextPerson { number: string; name: string; barangay: string }

/** A Philippine mobile number as 09 and nine digits, or nothing when it cannot receive a text. */
export function mobileNumber(value?: string): string {
  const digits = String(value || '').replace(/\D/g, ''), local = digits.startsWith('63') && digits.length === 12 ? '0' + digits.slice(2) : digits.length === 10 && digits.startsWith('9') ? '0' + digits : digits;
  return /^09\d{9}$/.test(local) ? local : '';
}

/** One line per mobile number, so a farmer with three farms gets one text. */
export function textList(parcels: Pick<FarmParcel, 'raiserName' | 'barangay' | 'contactNumber' | 'isArchived'>[], barangay = ''): { people: TextPerson[]; without: string[] } {
  const people = new Map<string, TextPerson>(), without = new Map<string, string>(), reached = new Set<string>();
  const who = (row: { raiserName: string; barangay: string }) => `${row.raiserName}|${row.barangay}`.toLowerCase();
  const rows = parcels.filter((row) => !row.isArchived && (!barangay || row.barangay === barangay));
  for (const row of rows) { const number = mobileNumber(row.contactNumber); if (number) { reached.add(who(row)); const had = people.get(number); if (!had) people.set(number, { number, name: row.raiserName, barangay: row.barangay }); else if (!had.name.split(' / ').includes(row.raiserName)) had.name += ` / ${row.raiserName}`; } }
  for (const row of rows) if (!reached.has(who(row))) without.set(who(row), `${row.raiserName}, ${row.barangay}`);
  return { people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name)), without: [...without.values()].sort() };
}

/** A plain text holds 160 letters, and 153 in each part when it is longer. An emoji or a curly mark cuts this to 70 and 67. */
export function textParts(message: string): number {
  if (!message) return 0;
  const plain = /^[A-Za-z0-9 \r\n@£$¥èéùìòÇØøÅåÄÖÑÜ§¿äöñüà¡ÆæßÉ!"#¤%&'()*+,\-./:;<=>?_]*$/.test(message), [one, more] = plain ? [160, 153] : [70, 67];
  return message.length <= one ? 1 : Math.ceil(message.length / more);
}

/** Opens the phone's own text app with the number and words filled in. iPhones expect a different mark before the words. */
export const textLink = (number: string, message: string, apple = false) => `sms:${number}${apple ? '&' : '?'}body=${encodeURIComponent(message)}`;
