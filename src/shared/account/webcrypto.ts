// The vault of devices whose engine has Web Cryptography: the TV (and the tests).
import { fromBase64, IV_BYTES, KDF_ITERATIONS, kdfSalt, toBase64, type Vault } from './sealed';

const utf8 = (text: string) => new TextEncoder().encode(text);
const aes = (key: Uint8Array, use: 'encrypt' | 'decrypt') => crypto.subtle.importKey('raw', key as BufferSource, 'AES-GCM', false, [use]);

export const webVault: Vault = {
  async deriveKey(password, uid) {
    const material = await crypto.subtle.importKey('raw', utf8(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: utf8(kdfSalt(uid)), iterations: KDF_ITERATIONS }, material, 256);
    return new Uint8Array(bits);
  },
  async seal(key, text) {
    const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(key, 'encrypt'), utf8(text)));
    const all = new Uint8Array(iv.length + sealed.length);
    all.set(iv);
    all.set(sealed, iv.length);
    return toBase64(all);
  },
  async open(key, sealed) {
    const bytes = fromBase64(sealed);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, IV_BYTES) }, await aes(key, 'decrypt'), bytes.subarray(IV_BYTES));
    return new TextDecoder().decode(plain);
  },
};
