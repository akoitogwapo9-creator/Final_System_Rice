import { supabase } from '../supabase';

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
