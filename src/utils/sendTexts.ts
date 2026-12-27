import { listStored, newStoredId, putStored } from './settingsStore';
import { supabaseClient } from './supabaseClient';

/** What was handed to the SMS service. Numbers and names are not kept here. */
export interface SentText { id: string; at: string; message: string; people: number; barangay: string; by: string }

async function ask(body: object) {
  const { data: { session } } = await supabaseClient.auth.getSession();
  const response = await fetch('/api/send-text', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` }, body: JSON.stringify(body) });
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(answer.error || 'The texts were not confirmed. Check the TextBee app before you try again.');
  return answer;
}
export const textsReady = async () => { try { return (await ask({ check: true })).ready === true; } catch { return false; } };
/** The same "once" on a second try keeps the farmers from getting the text twice. */
export const sendTexts = async (message: string, numbers: string[], once: string): Promise<number> => {
  try { return Number((await ask({ message, numbers, once })).accepted); }
  catch (error) { throw error instanceof TypeError ? new Error('The internet stopped. Check the TextBee app before you try again.') : error; }
};
export const keepSent = async (row: Omit<SentText, 'id' | 'at'>) => { const saved = { ...row, id: newStoredId(), at: new Date().toISOString() }; await putStored('sent_text', saved.id, saved); return saved; };
export const loadSent = async () => (await listStored<SentText>('sent_text')).sort((a, b) => b.at.localeCompare(a.at));
