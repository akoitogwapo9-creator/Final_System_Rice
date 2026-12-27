/** A Philippine mobile number as +63 and ten digits, or nothing. */
export const worldNumber = (value: unknown) => {
  const digits = String(value ?? '').replace(/\D/g, ''), local = digits.length === 12 && digits.startsWith('63') ? digits.slice(2) : digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;
  return /^9\d{9}$/.test(local) ? '+63' + local : '';
};

/** Hands one text for many farmers to the SMS service (TextBee, which sends from the office phone).
 * Central Admin only, and only to numbers that are in the farm records, so this can never be used to text strangers. */
export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST required.' });
  const service = process.env.TEXTBEE_API_KEY?.trim(), url = process.env.VITE_SUPABASE_URL;
  const publishable = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !publishable) return res.status(503).json({ error: 'Missing Supabase project configuration.' });
  const authorization = String(req.headers.authorization || '');
  if (!/^Bearer \S+$/.test(authorization)) return res.status(401).json({ error: 'Sign in first.' });
  const headers = { 'Content-Type': 'application/json', apikey: publishable, Authorization: authorization };
  try {
    const staff = await fetch(new URL('/rest/v1/rpc/registry_staff_account', url), { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000), body: '{}', headers });
    const person = staff.ok ? await staff.json() : null;
    if (person?.role !== 'Central Admin') return res.status(403).json({ error: 'Only the Central Admin can text many farmers at once.' });
    if (req.body?.check === true) return res.status(200).json({ ready: Boolean(service) });
    if (!service) return res.status(503).json({ error: 'The SMS service is not set up yet.' });

    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '', once = String(req.body?.once || '');
    const asked: string[] = Array.isArray(req.body?.numbers) ? [...new Set<string>(req.body.numbers.map(worldNumber))] : [];
    if (!message || message.length > 600) return res.status(400).json({ error: 'Write a text of up to 600 letters.' });
    if (!asked.length || asked.length > 3000 || asked.includes('')) return res.status(400).json({ error: 'A mobile number is not correct. Nothing was sent.' });
    if (!/^[\w-]{16,64}$/.test(once)) return res.status(400).json({ error: 'Open the page again, then send. Nothing was sent.' });

    const known = new Set<string>();
    for (let offset = 0; offset < 50000; offset += 1000) {
      const page = await fetch(new URL(`/rest/v1/farmers?select=contact_number&order=id&limit=1000&offset=${offset}`, url), { redirect: 'error', signal: AbortSignal.timeout(8000), headers });
      if (!page.ok) return res.status(502).json({ error: 'The farm records could not be checked. Nothing was sent.' });
      const rows = await page.json(); for (const row of rows) known.add(worldNumber(row.contact_number));
      if (rows.length < 1000) break;
    }
    if (asked.some((number) => !known.has(number))) return res.status(400).json({ error: 'A number is not in the farm records. Open the page again. Nothing was sent.' });

    // The same key on a repeated request means the service does not send the text twice.
    const sent = await fetch('https://api.textbee.dev/api/v1/gateway/send-sms', { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(25000),
      headers: { 'Content-Type': 'application/json', 'x-api-key': service, 'Idempotency-Key': once }, body: JSON.stringify({ recipients: asked, message }) });
    const answer = await sent.json().catch(() => null);
    if (sent.status === 429) return res.status(429).json({ error: 'The SMS plan does not allow this many texts now. Nothing was sent. Choose one barangay, or wait until tomorrow.' });
    if (sent.status === 401 || sent.status === 403) return res.status(502).json({ error: 'The SMS service refused the key. Nothing was sent.' });
    if (sent.status === 400) return res.status(502).json({ error: 'The SMS service has no phone ready. Check that the office phone is on and connected. Nothing was sent.' });
    if (!sent.ok || answer?.data?.success !== true) { console.error('Texts not accepted:', sent.status); return res.status(502).json({ error: 'The SMS service did not confirm the text. Check the TextBee app before you try again.', unsure: true }); }
    return res.status(200).json({ accepted: Number(answer.data.recipientCount) || asked.length });
  } catch (error) {
    console.error('Texts failed:', error instanceof Error ? error.name : 'unknown');
    return res.status(502).json({ error: 'The SMS service did not answer. Check the TextBee app before you try again.', unsure: true });
  }
}
