/** What to tell staff when sign-in fails for a reason other than a wrong password. */
export function signInMessage(error: unknown): string {
  // fetch throws a TypeError only when the request could not be sent or got no answer.
  if (error instanceof TypeError) return 'Unable to sign in. Check your connection and try again.';
  if (error instanceof Error && error.message.startsWith('Too many attempts')) return error.message;
  return 'The sign-in service is not working right now. Try again later or tell the registry administrator.';
}
