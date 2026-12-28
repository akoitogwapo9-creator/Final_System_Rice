/** The QR holds only this link. The code is random and says nothing about the farmer. */
export const cardLink = (code: string, origin: string) => `${origin}/farmer#${code}`;
export const showCode = (code: string) => code.length === 12 ? code.match(/.{4}/g)!.join('-') : `${code.slice(0, 5)}-${code.slice(5)}`;
/** Reads a card number from a scan or from typing. Empty means it is not one of our cards. */
export function cardCode(text: string) {
  const code = (text.includes('#') ? text.slice(text.lastIndexOf('#') + 1) : text).toUpperCase().replace(/[\s-]/g, '');
  return /^(?:[A-Z2-9]{10}|[A-Z2-9]{12})$/.test(code) ? code : '';
}
