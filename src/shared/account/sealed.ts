// How what an account holds is encrypted on the device before it leaves it: AES-256-GCM with a key made
// from the account's password (PBKDF2-SHA-256). The server has the sealed text, and never the key. Each
// device brings its own implementation (webcrypto.ts on the TV, mobile/src/account/vault.ts on the phone);
// they must agree on everything here.

export const KDF_ITERATIONS = 100_000;
export const IV_BYTES = 12;
export const kdfSalt = (uid: string) => `seyir:v1:${uid}`;

export interface Vault {
  /** A 256-bit key. Slow on purpose: once when signing in. */
  deriveKey(password: string, uid: string): Promise<Uint8Array>;
  /** The text encrypted, as base64 of the nonce followed by the ciphertext and its tag. */
  seal(key: Uint8Array, text: string): Promise<string>;
  /** Fails when the key is not the one the text was sealed with. */
  open(key: Uint8Array, sealed: string): Promise<string>;
}

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  // In pieces: a call takes only so many arguments.
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(binary);
}

export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
