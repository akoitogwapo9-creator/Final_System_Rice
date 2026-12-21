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
