import { createClient } from 'npm:@supabase/supabase-js@2.117.2';
export function passwordChecks(value: string, username = '', email = '') {
  const normalized = value.normalize('NFKC').toLowerCase().trim();
  const base = normalized.replace(/@/g,'a').replace(/0/g,'o').replace(/\$/g,'s').replace(/[^a-z]/g, '').replace(/(.)\1{2,}/g, '$1');
  return [
    ['12 or more characters (72 bytes max)', value.length >= 12 && new TextEncoder().encode(value).length <= 72],
    ['Uppercase letter', /[A-Z]/.test(value)],
    ['Lowercase letter', /[a-z]/.test(value)],
    ['Number', /[0-9]/.test(value)],
    ['Special character', /[^\p{L}\p{N}\s]/u.test(value)],
    ['No common passwords or repeated patterns', !!base && !/^(password|passwrd|passw|admin|administrator|qwerty(uiop)?|welcome|letmein|silago|changeme|abc(def(ghijkl)?)?|iloveyou|test|default|secret|passwordpassword|monkey|dragon|football|superadmin|adminpassword)$/.test(base) && !/^(.{1,6})\1+$/i.test(value)],
    ['Different from username and email', !!normalized && ![username,email,email.split('@')[0]].some(x => normalized === x.normalize('NFKC').toLowerCase().trim())]
  ] as const;
}
export function passwordAllowed(value: string, confirmation: string, username = '', email = '') {
  return value === confirmation && passwordChecks(value, username, email).every(([,ok]) => ok);
}
export function isStaffEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email);
}

// Official 15 Barangays of Silago, Southern Leyte
export const OFFICIAL_15_BARANGAYS = [
  'Balagawan',
  'Catmon',
  'Hingatungan',
  'Imelda',
  'Katipunan',
  'Laguma',
  'Mercedes',
  'Poblacion District 1',
  'Poblacion District 2',
  'Puntana',
  'Salvacion',
  'Sap-ang',
  'Sudmon',
  'Tuba-on',
  'Tubod'
] as const;


export const isAccountActive = (status?: string): boolean => {
  if (!status) return true;
  const s = status.trim().toLowerCase();
  if (
    s.includes('inactive') ||
    s.includes('disabled') ||
    s.includes('pending') ||
    s.includes('deactivated') ||
    s.includes('suspended') ||
    s.includes('revoked') ||
    s === 'off'
  ) {
    return false;
  }
  return true;
};
const validUsername = /^[a-z0-9][a-z0-9._-]{1,59}$/;
const reservedUsernames = new Set(['admin', 'administrator', 'mao', 'silago.test']);
const text = (value: unknown, maxLength = 240) =>
  typeof value === 'string' ? value.trim().slice(0, maxLength) : '';

Deno.serve(async (req) => {
  const reply = (status: number, data: unknown) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
  if (req.method !== 'POST') return reply(405, { error: 'POST required.' });

  const url = Deno.env.get('SUPABASE_URL');
  const publicKey = Deno.env.get('SUPABASE_ANON_KEY');
  const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !publicKey || !secret || secret === 'your_supabase_secret_key_here') {
    return reply(503, { error: 'Staff account service is unavailable. Configure the server Supabase credentials.' });
  }
  const authOptions = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
  const auth = createClient(url, publicKey, authOptions);
  const service = createClient(url, secret, authOptions);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return reply(400, { error: 'Invalid JSON.' });
  const username = text(body.username, 255).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';

  try {
    if (body.action === 'signIn') {
      const invalid = () => reply(401, { error: 'Invalid username or password.' });
      if (!username || !password || password.length > 1024) return invalid();
      let email = username;
      let expected = '';
      if (!isStaffEmail(username)) {
        if (!validUsername.test(username) || reservedUsernames.has(username)) return invalid();
        const {data,error} = await service.from('lft_technicians')
          .select('status,auth_user_id').ilike('username',username.replaceAll('_','\\_')).limit(2);
        if (error || data?.length !== 1 || !data[0].auth_user_id || !isAccountActive(data[0].status)) return invalid();
        expected = data[0].auth_user_id;
        const linked = await service.auth.admin.getUserById(expected);
        if (!linked.data.user?.email) return invalid();
        email = linked.data.user.email;
      }
      const {data: allowed, error: limitError} = await service.rpc('registry_login_budget',{identifier:email});
      if(limitError) return reply(503,{error:'Sign-in temporarily unavailable.'});
      if(!allowed) return reply(429,{error:'Too many attempts. Wait 15 minutes before signing in again.'});
      const signIn = await auth.auth.signInWithPassword({email,password});
      if(signIn.error || !signIn.data.session || !signIn.data.user || (expected && expected!==signIn.data.user.id)) return invalid();
      const {data: officer,error: lookupError} = await service.from('lft_technicians').select('status').eq('auth_user_id',signIn.data.user.id).maybeSingle();
      if(lookupError || (officer && !isAccountActive(officer.status))) return invalid();
      await service.rpc('registry_login_budget',{identifier:email,succeeded:true});
      const { access_token, refresh_token } = signIn.data.session;
      return reply(200, { access_token, refresh_token });
    }

    // First Central Admin only. The private link's code decides the email; the request cannot.
    if (body.action === 'setupAdmin') {
      const code = text(body.code, 100);
      const { data: adminEmail, error: codeError } = code ? await service.rpc('registry_admin_setup', { code }) : { data: null, error: null };
      if (codeError) return reply(503, { error: 'Administrator setup is unavailable right now. Try again later.' });
      if (!adminEmail) return reply(403, { error: 'This setup link was already used, has expired or is not valid.' });
      if (!passwordAllowed(password, body.confirmPassword, 'admin', adminEmail)) return reply(400, { error: 'Check the password requirements and confirmation.' });
      const { data: made, error: makeError } = await service.auth.admin.createUser({ email: adminEmail, password, email_confirm: true });
      if (makeError || !made.user) return reply(409, { error: 'The administrator login could not be created. It may already exist.' });
      const { data: linked, error: linkError } = await service.rpc('registry_admin_setup', { code, new_admin: made.user.id });
      if (linkError || !linked) {
        await service.auth.admin.deleteUser(made.user.id);
        return reply(409, { error: 'The administrator role could not be given, so nothing was saved. Try again.' });
      }
      return reply(201, { created: true });
    }

    if (!['create','changePassword'].includes(body.action)) return reply(400, { error: 'Unknown staff account action.' });
    const token = /^Bearer (\S+)$/i.exec(req.headers.get('authorization') || '')?.[1];
    if (!token) return reply(401, { error: 'Sign in as Central Admin.' });
    const { data: { user }, error: authError } = await auth.auth.getUser(token);
    if (authError || !user || user.is_anonymous) return reply(401, { error: 'Sign in as Central Admin.' });

    if (body.action === 'changePassword') {
      const {data:record,error:lookup} = await service.from('lft_technicians').select('username,status').eq('auth_user_id',user.id).maybeSingle();
      if (lookup || (record && !isAccountActive(record.status))) return reply(403,{error:'Inactive account.'});
      if (!passwordAllowed(password,body.confirmPassword,record?.username || 'admin',user.email || ''))
        return reply(400,{error:'Check the password requirements and confirmation.'});
      // getUser above verifies this token before its authentication method is read.
      const claims=JSON.parse(atob(token.split('.')[1].replaceAll('-','+').replaceAll('_','/')));
      const recovery=claims.amr?.some((a:{method:string,timestamp:number})=>a.method==='recovery' && a.timestamp>Date.now()/1000-900);
      if(!recovery) {
        if(!body.currentPassword || !user.email) return reply(401,{error:'Enter your current password or use a new recovery link.'});
        const budget=await service.rpc('registry_login_budget',{identifier:user.email});
        if(!budget.data) return reply(429,{error:'Too many attempts. Wait 15 minutes.'});
        const verified=await auth.auth.signInWithPassword({email:user.email,password:body.currentPassword});
        if(verified.error || verified.data.user?.id!==user.id) return reply(403,{error:'Incorrect current password.'});
        await auth.auth.signOut({scope:'local'});
        await service.rpc('registry_login_budget',{identifier:user.email,succeeded:true});
      }
      const changed=await fetch(url+'/auth/v1/user',{method:'PUT',headers:{apikey:publicKey,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({password,...(recovery?{}:{current_password:body.currentPassword})})});
      if(!changed.ok) return reply(400,{error:'Password update declined. Use a new password or request another recovery link.'});
      return reply(200,{updated:true});
    }

    {
      const { data: admin } = await service.from('admin_accounts').select('active')
        .eq('auth_user_id', user.id).eq('active', true).maybeSingle();
      if (!admin) return reply(403, { error: 'Only Central Admin can create LFT accounts.' });
    }

    const name = text(body.name);
    const email = text(body.email, 255).toLowerCase();
    const status = body.status;
    if (!['Active / Certified', 'Pending Activation', 'Disabled / Inactive'].includes(status)) {
      return reply(400, { error: 'Choose a valid account status.' });
    }
    if (body.photoUrl && (typeof body.photoUrl !== 'string' || body.photoUrl.length > 2048 || !/^https?:\/\//i.test(body.photoUrl))) {
      return reply(400, { error: 'Upload the photo or enter its web address.' });
    }
    const assigned: string[] = Array.isArray(body.assignedBarangays) ? [...new Set<string>(body.assignedBarangays)] : [];
    const allowed = new Set<string>(OFFICIAL_15_BARANGAYS);
    if (!name || !isStaffEmail(email) || !validUsername.test(username) || reservedUsernames.has(username) ||
        body.role !== 'LFT_OFFICER' || !passwordAllowed(password,body.confirmPassword,username,email) || !assigned.length || assigned.some((value) => !allowed.has(value))) {
      return reply(400, { error: 'Enter a name, valid email, available username, matching strong passwords, and assigned barangays.' });
    }

    const { data: usernames, error: lookupError } = await service.from('lft_technicians')
      .select('id').ilike('username', username.replaceAll('_', '\\_')).limit(1);
    if (lookupError) return reply(503, { error: 'Unable to check username availability.' });
    if (usernames?.length) return reply(409, { error: 'This username is already in use.' });

    const { data: created, error: createError } = await service.auth.admin.createUser({
      email, password, email_confirm: true
    });
    if (createError || !created.user) {
      if (createError?.code === 'email_exists' || createError?.code === 'user_already_exists') {
        return reply(409, { error: 'An Auth account already exists for this email.' });
      }
      return reply(400, { error: 'Supabase could not create this sign-in. Check the email and password requirements.' });
    }

    const id = crypto.randomUUID();
    const authUserId = created.user.id;
    const { error: rosterError } = await service.from('lft_technicians').insert({
      id, auth_user_id: authUserId, username, name, email, role:'LFT_OFFICER',
      barangay: assigned.join(', '), assigned_barangays: assigned,
      contact_number: text(body.contactNumber, 30), terrain: text(body.terrain),
      area_ha: Math.max(0, Number(body.areaHa) || 0), puroks: Math.max(0, Math.trunc(Number(body.puroks) || 0)),
      photo_url: text(body.photoUrl, 2048), status
    });
    if (rosterError) {
      const check = await service.from('lft_technicians').select('id').eq('id', id).maybeSingle();
      if (check.error) return reply(503, { error: 'Supabase could not confirm the roster entry. Check whether the officer was saved before retrying.' });
      if (!check.data) {
        const cleanup = await service.auth.admin.deleteUser(authUserId);
        return reply(409, {
          error: cleanup.error ? 'Roster creation failed and the new Auth user could not be removed. Check the Supabase account before retrying.'
            : 'The LFT roster entry could not be saved. The new sign-in was rolled back.'
        });
      }
    }
    return reply(201, { id, status, assignedBarangays: assigned });
  } catch {
    return reply(503, { error: 'Unable to connect to the staff account service.' });
  }
});


