/**
 * End-to-End Encryption (E2EE) using Web Crypto API (PBKDF2-SHA256 + AES-GCM-256).
 * Sensitive pet records, PII contacts, and clinical diary notes are encrypted client-side
 * before leaving the browser.
 */

const ITERATIONS = 100_000;
const KEY_PREFIX = 'E2EEv1:';

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function generateSalt(): string {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return toBase64(salt);
}

export async function deriveEncryptionKey(passphrase: string, saltBase64: string): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  const saltBytes = fromBase64(saltBase64);
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations: ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptText(plaintext: string, key: CryptoKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    key,
    encoded
  );
  const cipherBytes = new Uint8Array(cipherBuffer);
  return `${KEY_PREFIX}${toBase64(iv)}.${toBase64(cipherBytes)}`;
}

export async function decryptText(payload: string, key: CryptoKey): Promise<string> {
  if (!payload.startsWith(KEY_PREFIX)) {
    return payload;
  }
  const raw = payload.slice(KEY_PREFIX.length);
  const [ivB64, cipherB64] = raw.split('.');
  if (!ivB64 || !cipherB64) {
    throw new Error('Formato criptografado inválido.');
  }
  const iv = fromBase64(ivB64);
  const cipher = fromBase64(cipherB64);
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    key,
    cipher.buffer as ArrayBuffer
  );
  return new TextDecoder().decode(decrypted);
}

const VERIFIER_TOKEN = 'AMOR_DE_QUATRO_PATAS_E2EE_VERIFIED_V1';

export async function createKeyVerifier(key: CryptoKey): Promise<string> {
  return encryptText(VERIFIER_TOKEN, key);
}

export async function verifyKeyWithToken(key: CryptoKey, verifier: string): Promise<boolean> {
  try {
    const decoded = await decryptText(verifier, key);
    return decoded === VERIFIER_TOKEN;
  } catch {
    return false;
  }
}

export function isEncryptedPayload(value: string): boolean {
  return typeof value === 'string' && value.startsWith(KEY_PREFIX);
}
