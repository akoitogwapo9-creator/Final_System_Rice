/* Farmer access codes for a database that cannot check a code itself.
   The farmer's record is locked before it goes on the public page, and only the code opens it. The code is never saved.
   Staff can lock a newer copy with the public key, but nobody can open one without the code. */
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROUNDS = 600000;
const bytes = (value: string) => new TextEncoder().encode(value);
const pack = (value: ArrayBuffer | Uint8Array) => { let text = ''; for (const byte of new Uint8Array(value)) text += String.fromCharCode(byte); return btoa(text); };
const unpack = (value: string) => Uint8Array.from(atob(value), (letter) => letter.charCodeAt(0));
const CURVE = { name: 'ECDH', namedCurve: 'P-256' } as const;

export interface LockedRecord { id: string; lock: string; seal: string }

/** 60 random bits. The alphabet has 32 letters, so every letter is equally likely. */
export const newAccessCode = () => [...crypto.getRandomValues(new Uint8Array(12))].map((byte) => LETTERS[byte & 31]).join('');

/** The slow step that makes guessing useless. The first part finds the record and the rest opens it. */
async function keysOf(code: string) {
  const base = await crypto.subtle.importKey('raw', bytes(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes('silago-farmer-code-1'), iterations: ROUNDS }, base, 384));
  return { id: pack(bits.slice(0, 16)), key: await crypto.subtle.importKey('raw', bits.slice(16), 'AES-GCM', false, ['encrypt', 'decrypt']) };
}
/** Finds the record of a code. It cannot open it. */
export const codeId = async (code: string) => (await keysOf(code)).id;

async function hide(key: CryptoKey, value: Uint8Array<ArrayBuffer>) {
  const start = crypto.getRandomValues(new Uint8Array(12));
  return pack(start) + '.' + pack(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: start }, key, value));
}
async function show(key: CryptoKey, value: string) {
  const [start, body] = value.split('.');
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: unpack(start) }, key, unpack(body));
}
async function shared(mine: CryptoKey, theirs: CryptoKey) {
  const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, mine, 256);
  return crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', bits), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
const publicKey = (value: string) => crypto.subtle.importKey('raw', unpack(value), CURVE, false, []);

/** A new code with its own key pair. The private half is kept only in locked form. */
export async function makeLock(code: string) {
  const [{ id, key }, pair] = await Promise.all([keysOf(code), crypto.subtle.generateKey(CURVE, true, ['deriveBits'])]);
  return { id, pub: pack(await crypto.subtle.exportKey('raw', pair.publicKey)), lock: await hide(key, new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey))) };
}
export async function sealRecord(pub: string, record: unknown) {
  const once = await crypto.subtle.generateKey(CURVE, true, ['deriveBits']);
  return pack(await crypto.subtle.exportKey('raw', once.publicKey)) + '.' + await hide(await shared(once.privateKey, await publicKey(pub)), bytes(JSON.stringify(record)));
}
/** The record of this code, or null when no record has it. */
export async function openRecord<T>(code: string, records: LockedRecord[]): Promise<T | null> {
  const { id, key } = await keysOf(code), found = records.find((record) => record.id === id);
  if (!found) return null;
  const mine = await crypto.subtle.importKey('pkcs8', await show(key, found.lock), CURVE, false, ['deriveBits']);
  const cut = found.seal.indexOf('.');
  return JSON.parse(new TextDecoder().decode(await show(await shared(mine, await publicKey(found.seal.slice(0, cut))), found.seal.slice(cut + 1)))) as T;
}
export const fingerprint = async (record: unknown) => pack(await crypto.subtle.digest('SHA-256', bytes(JSON.stringify(record))));
