import { farmerKey } from '../data/officeRegistry';
import { FARMER_KINDS } from '../data/farmerMessage';
import type { FarmerMessage } from '../data/farmerMessage';
import { KINDS } from '../data/fieldReports';
import type { FieldReport } from '../data/fieldReports';
import type { FarmParcel } from '../types';
import { loadFarmerCodes } from './farmerCodes';
import { addReport } from './fieldService';
import { listStored } from './settingsStore';
import { supabaseClient } from './supabaseClient';

/** Tells open pages that messages came in. */
export const INBOX_EVENT = 'silago-farmer-messages';
async function post(body: object, token = '') {
  const answer = await fetch('/api/farmer-message', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) }, body: JSON.stringify(body) }).catch(() => { throw new Error('The message was not sent. Try again.'); });
  const data = await answer.json().catch(() => null);
  if (!answer.ok || !data) throw new Error(data?.error || 'The message was not sent. Try again.');
  return data;
}
export const sendMessage = (code: string, { id, kind, topic, farm, date, notes }: FarmerMessage) => post({ action: 'send', code, message: { id, kind, topic, farm, date, notes } });

/** Saves the messages that wait, as field reports. A message counts only for a farm of the farmer whose code sent it. Returns how many are new. */
async function collect(parcels: FarmParcel[]) {
  const codes = await loadFarmerCodes(), token = (await supabaseClient.auth.getSession()).data.session?.access_token;
  if (!codes.length || !parcels.length || !token) return 0;
  const { waiting } = await post({ action: 'collect' }, token) as { waiting: { farmer: string; messages: FarmerMessage[] }[] };
  if (!waiting.length) return 0;
  const have = new Set((await listStored<FieldReport>('registry_reports')).map((row) => row.id)); let added = 0;
  for (const { farmer, messages } of waiting) {
    const code = codes.find((item) => item.id === farmer); if (!code) continue;
    for (const { id, kind: name, topic, farm: tag, date, notes } of messages) {
      const kind = FARMER_KINDS.find((item) => item === name), farm = parcels.find((parcel) => parcel.tagNumber === tag && farmerKey(parcel) === code.farmer);
      // A message sent twice must not replace the report that staff may have answered already.
      if (!kind || !farm || !KINDS[kind].topics.includes(topic) || have.has('s-' + id)) continue;
      await addReport({ id, kind, parcel_id: farm.tagNumber, barangay: farm.barangay, topic, happened_on: date, severity: 'Medium', area_ha: null, stage: '', amount: null, notes }, '', farm.raiserName, true);
      have.add('s-' + id); added++;
    }
    await post({ action: 'saved', farmer, ids: messages.map((message) => message.id) }, token);
  }
  if (added) window.dispatchEvent(new Event(INBOX_EVENT));
  return added;
}
let running: Promise<number> | null = null;
export const collectMessages = (parcels: FarmParcel[]) => running ??= collect(parcels).finally(() => { running = null; });
