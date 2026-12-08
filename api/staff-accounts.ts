import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { DEFAULT_SUPABASE_URL, DEFAULT_SUPABASE_PUBLISHABLE_KEY } from '../src/data/supabaseProject.ts';
import { isAccountActive } from '../src/types.ts';

function envValue(...names: string[]) {
  return names.map(name => process.env[name]?.trim())
    .find(value => value && !/^your_.+_here$/i.test(value));
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST required.' });

  const body = req.body || {};
  if (body.action !== 'create' && body.action !== 'signIn') {
    return res.status(400).json({ error: 'Unknown staff account action.' });
  }

  const url = envValue('SUPABASE_URL', 'VITE_SUPABASE_URL') ?? DEFAULT_SUPABASE_URL;
  const publicKey = envValue('SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY', 'VITE_SUPABASE_ANON_KEY', 'VITE_SUPABASE_PUBLISHABLE_KEY')
    ?? (url.replace(/\/$/, '') === DEFAULT_SUPABASE_URL ? DEFAULT_SUPABASE_PUBLISHABLE_KEY : undefined);
  const unavailable = () => res.status(503).json({
    error: body.action === 'create' ? 'Could not save the LFT account. Please try again.' : 'Staff sign-in is unavailable. Please try again.'
  });
  if (!publicKey || publicKey.startsWith('sb_secret_')) return unavailable();

  try {
    const authOptions = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
    if (body.action === 'create') {
      // Older clients can use this route. The database authorizes the write.
      const authorization = req.headers?.authorization;
      const client = createClient(url, publicKey, {
        ...authOptions,
        ...(typeof authorization === 'string' && { global: { headers: { Authorization: authorization } } })
      });
      const { data, error, status } = await client.rpc('registry_create_lft_account', { account: body });
      if (error?.code === '23505') return res.status(409).json({ error: 'This username is already in use.' });
      if (error?.code === '22023') return res.status(400).json({ error: error.message });
      if (status === 401 || status === 403) return res.status(status).json({ error: 'Account write access is required.' });
      if (error || !data?.id) return unavailable();
      return res.status(201).json({ id: data.id, account: data });
    }

    const invalid = () => res.status(401).json({ error: 'Invalid username or password.' });
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!username || !password) return invalid();

    const secret = envValue('SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY');
    if (!secret || secret === publicKey || secret.startsWith('sb_publishable_')) return unavailable();
    const service = createClient(url, secret, authOptions);
    const roster = () => service.from('lft_technicians').select('id,email,status,auth_user_id,username');
    let lookup = await roster().eq('username', username).limit(2);
    if (!lookup.error && !lookup.data?.length) {
      // Older roster entries can have mixed-case usernames.
      lookup = await roster().ilike('username', username.replace(/[\\%_]/g, character => `\\${character}`)).limit(2);
    }
    if (lookup.error) return unavailable();
    if (lookup.data?.length !== 1) return invalid();

    const officer = lookup.data[0];
    if (officer.username.toLowerCase() !== username || !isAccountActive(officer.status)) return invalid();
    const usesInternalLogin = officer.id === officer.auth_user_id;
    const email = usesInternalLogin ? `lft-${officer.id}@silago.invalid` : officer.email;
    if (!email) return invalid();

    const auth = createClient(url, publicKey, authOptions);
    const signIn = await auth.auth.signInWithPassword({
      email,
      password: usesInternalLogin ? createHash('sha256').update(password).digest('hex') : password
    });
    if (signIn.error || !signIn.data.session || !signIn.data.user ||
      (officer.auth_user_id && officer.auth_user_id !== signIn.data.user.id)) return invalid();
    const { access_token, refresh_token } = signIn.data.session;
    return res.status(200).json({ access_token, refresh_token });
  } catch {
    return unavailable();
  }
}
