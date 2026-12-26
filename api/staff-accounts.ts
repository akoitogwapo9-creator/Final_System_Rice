// Vercel previews use this separate project. Production must have its own settings, so it can never land here.
// The publishable key is made to be public. Row security protects the records.
export const previewProject = {
  url: 'https://bxmjsmcrnpxrkyswspzx.supabase.co',
  key: 'sb_publishable_POgA0Wb4d9RAML1xqaEBLg_pIqd9eQE',
};

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST required.' });
  const location_hint=['city','country'].map(part=>{
    try{return decodeURIComponent(String(req.headers['x-vercel-ip-'+part]||'').replace(/\+/g,' ')).replace(/[^A-Za-z0-9 .()'-]/g,'').trim().slice(0,48)}
    catch{return ''}
  }).filter(Boolean).join(', ');
  const preview = process.env.VERCEL_ENV === 'preview' && !process.env.VITE_SUPABASE_URL;
  const url = preview ? previewProject.url : process.env.VITE_SUPABASE_URL;
  const key = preview ? previewProject.key : process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) return res.status(503).json({ error: 'Missing Supabase project configuration.' });
  const headers: Record<string, string> = { 'Content-Type': 'application/json', apikey: key };
  if (req.headers.authorization) headers.Authorization = req.headers.authorization;
  try {
    const result = await fetch(new URL('/functions/v1/staff-accounts', url), {
      method: 'POST', headers, body: JSON.stringify(req.body), redirect: 'error',
      signal: AbortSignal.timeout(25000)
    });
    const data = await result.json();
    if (result.ok && req.body?.action === 'signIn' && data?.access_token) {
      await fetch(new URL('/rest/v1/rpc/registry_note_device', url), {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(3500),
        headers: { 'Content-Type': 'application/json', apikey: key, Authorization: 'Bearer ' + data.access_token },
        body: JSON.stringify({ location_hint, agent: String(req.headers['user-agent'] || '').slice(0,512) })
      }).catch(() => null);
    }
    return res.status(result.status).json(data);
  } catch {
    return res.status(502).json({ error: 'Unable to reach the staff account service.' });
  }
}
