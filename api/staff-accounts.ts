import { createClient } from '@supabase/supabase-js';
import { OFFICIAL_15_BARANGAYS } from '../src/data/officialBarangayNames.ts';
import { isAccountActive } from '../src/types.ts';

const validUsername = /^[a-z0-9][a-z0-9._-]{1,59}$/;
const reservedUsernames = new Set(['admin', 'administrator', 'mao', 'silago.test']);
const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const text = (value: unknown, maxLength = 240) =>
  typeof value === 'string' ? value.trim().slice(0, maxLength) : '';

function envValue(...names: string[]) {
  return names.map(name => process.env[name]?.trim())
    .find(value => value && !/^your_.+_here$/i.test(value));
}

function isProjectUrl(url: string) {
  try {
    const parsed = new URL(url);
    return ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

type UpstreamError = { code?: string; status?: number };

function serviceError(res: any, stage: string, error?: UpstreamError) {
  console.warn('Staff account backend error', { stage, code: error?.code, status: error?.status });
  if (['42P01', '42703', 'PGRST202', 'PGRST204', 'PGRST205'].includes(error?.code ?? '')) {
    return res.status(503).json({ error: 'The staff database schema is incomplete. Ask the deployment administrator to apply the staff accounts migrations.' });
  }
  if (error?.code === '42501' && stage.includes('LFT')) {
    return res.status(503).json({ error: 'The server cannot access the LFT roster. Ask the deployment administrator to apply the staff service grants migration and check the server-only Supabase key.' });
  }
  if (error?.status === 401 || error?.status === 403 || error?.code === '42501') {
    return res.status(503).json({ error: 'Supabase rejected the staff service credentials or permissions. Ask the deployment administrator to verify the project keys and staff database grants.' });
  }
  return res.status(503).json({ error: 'Supabase could not complete the staff account request. Check the account list before retrying. If it persists, ask the deployment administrator to check the function logs.' });
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST required.' });

  const body = req.body || {};
  if (body.action !== 'create' && body.action !== 'signIn') {
    return res.status(400).json({ error: 'Unknown staff account action.' });
  }
  const token = typeof req.headers.authorization === 'string' ? /^Bearer (\S+)$/i.exec(req.headers.authorization)?.[1] : undefined;
  if (body.action === 'create' && !token) {
    return res.status(401).json({ error: 'Sign in as Central Admin and try again.' });
  }

  const url = envValue('SUPABASE_URL', 'VITE_SUPABASE_URL');
  const publicKey = envValue('SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY', 'VITE_SUPABASE_PUBLISHABLE_KEY', 'VITE_SUPABASE_ANON_KEY');
  const secret = envValue('SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY');
  const missingConfig = !url || !isProjectUrl(url) ? 'SUPABASE_URL (or VITE_SUPABASE_URL)'
    : !publicKey || publicKey.startsWith('sb_secret_') ? 'the Supabase publishable or anon key'
    : !secret || secret === publicKey || secret.startsWith('sb_publishable_') ? 'SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY'
    : '';
  if (missingConfig) {
    return res.status(503).json({ error: `Staff account setup is incomplete. Ask the deployment administrator to verify ${missingConfig} in the API environment.` });
  }

  const username = text(body.username, 61).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  try {
    const authOptions = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
    const auth = createClient(url, publicKey, {
      ...authOptions,
      ...(body.action === 'create' && { global: { headers: { Authorization: `Bearer ${token}` } } })
    });
    const service = createClient(url, secret, authOptions);
    if (body.action === 'signIn') {
      const invalid = () => res.status(401).json({ error: 'Invalid username or password.' });
      if (!validUsername.test(username) || reservedUsernames.has(username) || !password || password.length > 1024) return invalid();
      const { data, error } = await service.from('lft_technicians')
        .select('email,status,auth_user_id').ilike('username', username.replaceAll('_', '\\_')).limit(2);
      if (error) return res.status(503).json({ error: 'Staff sign-in is unavailable. Please try again.' });
      if (data?.length !== 1 || !data[0].email || !isAccountActive(data[0].status)) return invalid();
      const officer = data[0];
      const signIn = await auth.auth.signInWithPassword({ email: officer.email, password });
      if (signIn.error || !signIn.data.session || !signIn.data.user ||
        (officer.auth_user_id && officer.auth_user_id !== signIn.data.user.id)) return invalid();
      const { access_token, refresh_token } = signIn.data.session;
      return res.status(200).json({ access_token, refresh_token });
    }

    // Use the same active-admin policy as portal role resolution and roster listing.
    const { data: isAdmin, error: adminError, status: adminStatus } = await auth.rpc('registry_is_admin');
    if (adminStatus === 401 && adminError?.code !== 'PGRST301') {
      return serviceError(res, 'verify admin', { code: adminError?.code, status: adminStatus });
    }
    if (adminStatus === 401) return res.status(401).json({ error: 'Your session expired or is invalid. Sign in as Central Admin and try again.' });
    if (adminError) return serviceError(res, 'verify admin', { code: adminError.code, status: adminStatus });
    if (isAdmin !== true) return res.status(403).json({ error: 'An active Central Admin account is required to create LFT accounts.' });

    const name = text(body.name);
    const email = text(body.email, 255).toLowerCase();
    const status = ['Active / Certified', 'Pending Activation', 'Disabled / Inactive'].includes(body.status)
      ? body.status : 'Active / Certified';
    const assigned: string[] = Array.isArray(body.assignedBarangays) ? [...new Set<string>(body.assignedBarangays)] : [];
    const allowed = new Set<string>(OFFICIAL_15_BARANGAYS);
    const validationError = !name ? 'Enter the officer’s full name.'
      : !validEmail.test(email) ? 'Enter a valid email address for the officer.'
      : !validUsername.test(username) || reservedUsernames.has(username) ? 'Choose a non-reserved username of 2–60 letters, digits, periods, underscores, or hyphens.'
      : password.length < 8 || password.length > 1024 ? 'Enter an initial password of 8–1024 characters.'
      : !assigned.length || assigned.some(value => !allowed.has(value)) ? 'Select at least one official Silago barangay.'
      : '';
    if (validationError) return res.status(400).json({ error: validationError });

    const { data: usernames, error: lookupError, status: lookupStatus } = await service.from('lft_technicians')
      .select('id').ilike('username', username.replaceAll('_', '\\_')).limit(1);
    if (lookupError) return serviceError(res, 'check LFT username', { code: lookupError.code, status: lookupStatus });
    if (usernames?.length) return res.status(409).json({ error: 'This username is already in use.' });

    const { data: created, error: createError } = await service.auth.admin.createUser({
      email, password, email_confirm: true
    });
    if (createError || !created?.user) {
      if (createError?.code === 'email_exists' || createError?.code === 'user_already_exists') {
        return res.status(409).json({ error: 'An Auth account already exists for this email.' });
      }
      if (createError?.code === 'weak_password' || createError?.code === 'email_address_invalid' ||
          createError?.code === 'validation_failed') {
        return res.status(400).json({ error: 'Supabase rejected the email or password. Check the address and choose a stronger initial password.' });
      }
      return serviceError(res, 'create Auth user', createError ?? undefined);
    }

    const id = crypto.randomUUID();
    const authUserId = created.user.id;
    const rosterEntry = {
      id, auth_user_id: authUserId, username, name, email,
      barangay: assigned.join(', '), assigned_barangays: assigned,
      contact_number: text(body.contactNumber, 30), terrain: text(body.terrain),
      area_ha: Math.max(0, Number(body.areaHa) || 0), puroks: Math.max(0, Math.trunc(Number(body.puroks) || 0)),
      photo_url: text(body.photoUrl, 2048), status
    };
    const rosterColumns = Object.keys(rosterEntry).join(',');
    const { data: savedAccount, error: rosterError, status: rosterStatus } = await service.from('lft_technicians')
      .insert(rosterEntry).select(rosterColumns).single();
    if (rosterError) {
      const check = await service.from('lft_technicians').select(rosterColumns).eq('id', id).maybeSingle();
      if (check.error) return res.status(503).json({ error: 'Supabase could not confirm the roster entry. Check whether the officer was saved before retrying.' });
      if (!check.data) {
        const cleanup = await service.auth.admin.deleteUser(authUserId);
        if (cleanup.error) {
          console.warn('Staff account rollback failed', { rosterCode: rosterError.code, authCode: cleanup.error.code });
          return res.status(503).json({ error: 'The roster entry failed and the new sign-in could not be removed. Ask the deployment administrator to check Supabase Auth before retrying.' });
        }
        if (rosterError.code === '23505') {
          return res.status(409).json({ error: 'The roster entry conflicts with an existing account. Check the username and email. The new sign-in was rolled back.' });
        }
        return serviceError(res, 'save LFT roster (Auth user rolled back)', { code: rosterError.code, status: rosterStatus });
      }
      return res.status(201).json({ id, account: check.data });
    }
    return res.status(201).json({ id, account: savedAccount });
  } catch {
    return serviceError(res, 'unexpected staff request failure');
  }
}
