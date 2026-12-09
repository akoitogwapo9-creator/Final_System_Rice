import { supabase } from '../supabase';

export const isInternalLftLoginEmail = (email: string | undefined) =>
  /^lft-[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}@silago\.invalid$/i.test(email || '');

export async function encodeLftPassword(password: string): Promise<string> {
  // The account creation RPC prehashes the password before bcrypt.
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(password));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function signInDirectLft(identifier: string, password: string) {
  const { data: email, error } = await supabase.rpc('registry_lft_login_email', { identifier });
  if (error) throw error;
  if (email === null) return null;
  if (!email) throw new Error('Invalid username or password.');
  return supabase.auth.signInWithPassword({ email, password: await encodeLftPassword(password) });
}

async function requestStaffAccount(body: object) {
  let response: Response;
  try {
    response = await fetch('/api/staff-accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
  } catch {
    throw new Error('Could not reach staff sign-in. Check your connection and try again.');
  }

  const result = await response.json().catch(() => null);
  if (!response.ok && typeof result?.error === 'string' && result.error.trim()) throw new Error(result.error);
  if (response.status === 404 || response.status === 405 || (response.ok && !result)) {
    throw new Error('The staff account API is missing. For local use, start the app with npm run dev. For a hosted app, ask the deployment administrator to verify /api/staff-accounts is deployed.');
  }
  if (!response.ok) {
    throw new Error(`The staff account API returned HTTP ${response.status}. Ask the deployment administrator to check the function logs.`);
  }
  return result;
}

export async function signInLftByUsername(username: string, password: string) {
  const result = await requestStaffAccount({ action: 'signIn', username, password });
  if (typeof result?.access_token !== 'string' || typeof result?.refresh_token !== 'string') {
    throw new Error('The staff account API did not return a sign-in session. Ask the deployment administrator to check the function logs.');
  }
  return supabase.auth.setSession({ access_token: result.access_token, refresh_token: result.refresh_token });
}
