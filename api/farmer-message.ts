import { pbkdf2 } from 'node:crypto';
import { promisify } from 'node:util';
import { getCache } from '@vercel/functions';

/* Messages from farmers, on their way to the office. The database accepts records only from staff, so a message waits here
   until a Central Admin's browser saves it. This waiting place may lose an item, so the farmer's phone keeps a copy and sends it again. */
const MOST = 10, DAYS = 30;
const slot = (farmer: string) => 'silago-farmer-message:' + farmer;
interface Waiting { id: string; kind: string; topic: string; farm: string; date: string; notes: string; at: string }
const short = (value: unknown, most: number) => typeof value === 'string' && value.trim().length > 0 && value.length <= most ? value.trim() : '';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST required.' });
  const url = process.env.VITE_SUPABASE_URL, key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) return res.status(503).json({ error: 'Missing Supabase project configuration.' });
  // On Vercel the waiting place must be the shared one. The stand-in in memory would lose every message.
  if (process.env.VERCEL && !(globalThis as any)[Symbol.for('@vercel/request-context')]?.get?.()?.cache) return res.status(503).json({ error: 'Messages cannot be sent now. Call or visit the office.' });
  const ask = (name: string, authorization = 'Bearer ' + key, body = '{}') => fetch(new URL('/rest/v1/rpc/' + name, url), { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000), body,
    headers: { 'Content-Type': 'application/json', apikey: key, ...(authorization.length > 7 && !authorization.endsWith(key) && { Authorization: authorization }) } });
  try {
    const cache = getCache(), body = req.body || {};
    const waiting = async (farmer: string) => { const found = await cache.get(slot(farmer)); return Array.isArray(found) ? found as Waiting[] : []; };
    /** The farmers who have a code now, as the public page lists them. */
    const farmers = async () => {
      const answer = await ask('registry_public_landing', undefined, '{"previous":""}'); if (!answer.ok) throw new Error('landing');
      const landing = (await answer.json())?.landing || {}, list = landing.officeFarmers ?? landing.footerHoursTitle?.landing?.officeFarmers;
      return new Set<string>((Array.isArray(list) ? list : []).map((row: any) => String(row?.id)));
    };

    if (body.action === 'send') {
      const code = String(body.code || ''), message = body.message || {};
      const item = { id: short(message.id, 36), kind: short(message.kind, 40), topic: short(message.topic, 80), farm: short(message.farm, 80), date: short(message.date, 10), notes: short(message.notes, 500) };
      if (!/^[A-Z2-9]{12}$/.test(code) || !/^[0-9a-f-]{36}$/.test(item.id) || !/^\d{4}-\d{2}-\d{2}$/.test(item.date) || Object.values(item).includes('')) return res.status(400).json({ error: 'Write a message of up to 500 letters.' });
      // The same slow step as in src/data/farmerCode.ts. Only somebody with the code can make this id.
      const farmer = (await promisify(pbkdf2)(code, 'silago-farmer-code-1', 600000, 48, 'sha256')).subarray(0, 16).toString('base64');
      if (!(await farmers()).has(farmer)) return res.status(403).json({ error: 'The access code is wrong or was replaced. Ask the office for a new one.' });
      const list = await waiting(farmer);
      if (!list.some((old) => old.id === item.id)) {
        if (list.length >= MOST) return res.status(429).json({ error: 'The office has not read your earlier messages yet. Try again later.' });
        await cache.set(slot(farmer), [...list, { ...item, at: new Date().toISOString() }], { ttl: DAYS * 86400 });
        if (!(await waiting(farmer)).some((saved) => saved.id === item.id)) throw new Error('not kept');
      }
      return res.status(200).json({ sent: true });
    }

    const authorization = String(req.headers.authorization || '');
    if (!/^Bearer \S+$/.test(authorization)) return res.status(401).json({ error: 'Sign in first.' });
    const staff = await ask('registry_staff_account', authorization), person = staff.ok ? await staff.json() : null;
    if (person?.role !== 'Central Admin') return res.status(403).json({ error: 'Only the Central Admin can receive these messages.' });
    if (body.action === 'collect') {
      const found = await Promise.all([...await farmers()].map(async (farmer) => ({ farmer, messages: await waiting(farmer) })));
      return res.status(200).json({ waiting: found.filter((row) => row.messages.length) });
    }
    if (body.action === 'saved' && typeof body.farmer === 'string' && Array.isArray(body.ids)) {
      const left = (await waiting(body.farmer)).filter((item) => !body.ids.includes(item.id));
      if (left.length) await cache.set(slot(body.farmer), left, { ttl: DAYS * 86400 }); else await cache.delete(slot(body.farmer));
      return res.status(200).json({ left: left.length });
    }
    return res.status(400).json({ error: 'Unknown request.' });
  } catch (error) {
    console.error('Farmer message failed:', error instanceof Error ? error.name : 'unknown');
    return res.status(502).json({ error: 'The message was not sent. Try again.' });
  }
}
