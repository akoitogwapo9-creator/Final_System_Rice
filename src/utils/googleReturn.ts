/** What came back in the address after Google. Read before the sign-in library cleans the address. */
export function readGoogleReturn(search: string, hash: string): { back: boolean; note: string } {
  const answer = new URLSearchParams(hash.replace(/^#/, '')), query = new URLSearchParams(search);
  const read = (name: string) => answer.get(name) || query.get(name) || '';
  const error = read('error'), detail = `${read('error_code')} ${read('error_description')}`.toLowerCase();
  if (!error) return { back: answer.has('access_token') || query.has('code'), note: '' };
  if (/signup|sign up|not allowed/.test(detail)) return { back: true, note: NOT_STAFF };
  if (error === 'access_denied') return { back: true, note: 'Google sign-in was cancelled. Try again, or use your username and password.' };
  return { back: true, note: 'Google sign-in did not finish. Try again, or use your username and password.' };
}

export const NOT_STAFF = 'This Google account is not a staff account here. Choose the Google account with the same email as your staff account, or use your username and password.';
export const notStaff = (email?: string) => email ? NOT_STAFF.replace('This Google account', `${email}`) : NOT_STAFF;

const start = typeof window === 'undefined' ? { back: false, note: '' } : readGoogleReturn(window.location.search, window.location.hash);
let note = start.note;
const listeners = new Set<() => void>();
export const cameFromGoogle = start.back;
export const googleNote = () => note;
export const tellGoogle = (text: string) => { note = text; listeners.forEach((run) => run()); };
export const onGoogleNote = (run: () => void) => { listeners.add(run); return () => { listeners.delete(run); }; };

// An error is shown once. A reload must not show it again.
if (start.note) {
  const url = new URL(window.location.href);
  for (const name of ['error', 'error_code', 'error_description']) url.searchParams.delete(name);
  url.hash = '';
  window.history.replaceState({}, '', url.toString());
}
