import { supabase } from '../supabase';
import { normalizeLftAccount } from './supabaseClient';
import type { LftAccount } from '../types';

async function requestStaffAccount(body: object, token?: string) {
  let response: Response;
  try {
    response = await fetch('/api/staff-accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body)
    });
  } catch {
    throw new Error(token
      ? 'Could not reach the staff account API. Check your connection and the account list before retrying.'
      : 'Could not reach staff sign-in. Check your connection and try again.');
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

export async function provisionLftAccount(account: Omit<LftAccount, 'id'>, password: string): Promise<LftAccount> {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error || !session) throw new Error('Your admin session is unavailable. Sign in as Central Admin and try again.');
  const result = await requestStaffAccount({ ...account, password, action: 'create' }, session.access_token);
  if (typeof result?.id !== 'string' || !result.id) {
    throw new Error('The staff account API did not confirm creation. Check the account list before retrying.');
  }
  return normalizeLftAccount(result.account?.id === result.id ? result.account : { ...account, id: result.id });
}

export async function signInLftByUsername(username: string, password: string) {
  const result = await requestStaffAccount({ action: 'signIn', username, password });
  if (typeof result?.access_token !== 'string' || typeof result?.refresh_token !== 'string') {
    throw new Error('The staff account API did not return a sign-in session. Ask the deployment administrator to check the function logs.');
  }
  return supabase.auth.setSession({ access_token: result.access_token, refresh_token: result.refresh_token });
}
