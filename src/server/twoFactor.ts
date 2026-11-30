import crypto from 'node:crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ENVELOPE_PREFIX = 'AQP2FAv1:';

export interface SealedTwoFactorPayload {
  v: 1;
  sub: string;
  secret: string;
  lastVerifiedStep: number;
  recoveryHashes: Array<{ salt: string; hash: string }>;
  enabledAt: string;
}

export interface SignedTokenPayload {
  sub: string;
  email?: string;
  role: 'admin' | 'user';
  purpose: '2fa_setup' | '2fa_session';
  secret?: string;
  twoFactorVerified?: boolean;
  iat: number;
  exp: number;
}

export interface AttemptState {
  failures: number;
  lockedUntilMs: number;
}

export function getServerCryptoKeys(): { encryptionKey: Buffer; signingKey: Buffer } {
  const rawEnc = process.env.TOTP_ENCRYPTION_KEY?.trim();
  const rawSign = process.env.SESSION_SIGNING_KEY?.trim();

  // Ephemeral strong fallback kept strictly in server memory when env vars are unset in preview
  if (!globalThis.__aqpEphemeralKeys) {
    globalThis.__aqpEphemeralKeys = {
      enc: crypto.randomBytes(32),
      sign: crypto.randomBytes(32),
    };
  }

  const encryptionKey = rawEnc
    ? crypto.createHash('sha256').update(rawEnc, 'utf8').digest()
    : globalThis.__aqpEphemeralKeys.enc;

  const signingKey = rawSign
    ? crypto.createHash('sha256').update(rawSign, 'utf8').digest()
    : globalThis.__aqpEphemeralKeys.sign;

  return { encryptionKey, signingKey };
}

declare global {
  // eslint-disable-next-line no-var
  var __aqpEphemeralKeys: { enc: Buffer; sign: Buffer } | undefined;
}

export function bytesToBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32ToBytes(base32: string): Buffer {
  const cleaned = base32.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const output: number[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(output);
}

export function generateTotpSecret(byteLength = 20): string {
  return bytesToBase32(crypto.randomBytes(byteLength));
}

export function computeTotpAtStep(secret: string, counter: number): string {
  const key = base32ToBytes(secret);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  counterBuf.writeUInt32BE(counter >>> 0, 4);

  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = binary % 1_000_000;
  return otp.toString().padStart(6, '0');
}

export function verifyTotpWithWindow(
  secret: string,
  inputCode: string,
  lastVerifiedStep = -1,
  nowMs = Date.now()
): { valid: boolean; matchedStep?: number; replayed?: boolean } {
  const normalized = typeof inputCode === 'string' ? inputCode.replace(/\s+/g, '') : '';
  if (!/^\d{6}$/.test(normalized)) {
    return { valid: false };
  }

  const currentStep = Math.floor(nowMs / 1000 / 30);
  const inputBuf = Buffer.from(normalized, 'utf8');

  for (const offset of [-1, 0, 1]) {
    const step = currentStep + offset;
    const candidate = computeTotpAtStep(secret, step);
    const candidateBuf = Buffer.from(candidate, 'utf8');
    if (candidateBuf.length === inputBuf.length && crypto.timingSafeEqual(candidateBuf, inputBuf)) {
      if (step <= lastVerifiedStep) {
        return { valid: false, replayed: true };
      }
      return { valid: true, matchedStep: step };
    }
  }

  return { valid: false };
}

export function buildOtpAuthUri(secret: string, accountLabel: string): string {
  const cleanLabel = (accountLabel || 'Tutor').replace(/[:\r\n]/g, '').slice(0, 80);
  const label = encodeURIComponent(`AmorDeQuatroPatas:${cleanLabel}`);
  const issuer = encodeURIComponent('Amor de Quatro Patas');
  return `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
}

export function generateRecoveryCodes(count = 8): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = crypto.randomBytes(8);
    let raw = '';
    for (let j = 0; j < 8; j++) {
      raw += RECOVERY_ALPHABET[bytes[j] % RECOVERY_ALPHABET.length];
    }
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
  }
  return codes;
}

export function hashRecoveryCode(code: string): { salt: string; hash: string } {
  const normalized = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(normalized, salt, 32).toString('hex');
  return { salt, hash };
}

export function verifyAndConsumeRecoveryCode(
  inputCode: string,
  storedHashes: Array<{ salt: string; hash: string }>
): { valid: boolean; remainingHashes: Array<{ salt: string; hash: string }> } {
  const normalized = typeof inputCode === 'string' ? inputCode.toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
  if (normalized.length !== 8) {
    return { valid: false, remainingHashes: storedHashes };
  }

  let matchedIndex = -1;
  for (let i = 0; i < storedHashes.length; i++) {
    const item = storedHashes[i];
    const derived = crypto.scryptSync(normalized, item.salt, 32);
    const expected = Buffer.from(item.hash, 'hex');
    if (derived.length === expected.length && crypto.timingSafeEqual(derived, expected)) {
      matchedIndex = i;
      break;
    }
  }

  if (matchedIndex === -1) {
    return { valid: false, remainingHashes: storedHashes };
  }

  const remainingHashes = storedHashes.filter((_, idx) => idx !== matchedIndex);
  return { valid: true, remainingHashes };
}

export function sealTwoFactorEnvelope(payload: SealedTwoFactorPayload, key?: Buffer): string {
  const encKey = key || getServerCryptoKeys().encryptionKey;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encKey, iv);
  const plaintext = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENVELOPE_PREFIX}${iv.toString('base64url')}.${encrypted.toString('base64url')}.${tag.toString('base64url')}`;
}

export function unsealTwoFactorEnvelope(envelope: string, key?: Buffer): SealedTwoFactorPayload | null {
  if (typeof envelope !== 'string' || !envelope.startsWith(ENVELOPE_PREFIX)) {
    return null;
  }
  const parts = envelope.slice(ENVELOPE_PREFIX.length).split('.');
  if (parts.length !== 3) return null;

  try {
    const encKey = key || getServerCryptoKeys().encryptionKey;
    const iv = Buffer.from(parts[0], 'base64url');
    const ciphertext = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');

    const decipher = crypto.createDecipheriv('aes-256-gcm', encKey, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decrypted) as SealedTwoFactorPayload;
    if (parsed && parsed.v === 1 && typeof parsed.secret === 'string') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function signToken(
  payload: Omit<SignedTokenPayload, 'iat' | 'exp'>,
  ttlSeconds: number,
  key?: Buffer
): string {
  const signKey = key || getServerCryptoKeys().signingKey;
  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload: SignedTokenPayload = {
    ...payload,
    iat: nowSec,
    exp: nowSec + ttlSeconds,
  };
  const body = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', signKey).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifySignedToken(token: string, key?: Buffer): SignedTokenPayload | null {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;

  const signKey = key || getServerCryptoKeys().signingKey;
  const expectedSig = crypto.createHmac('sha256', signKey).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SignedTokenPayload;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!decoded || typeof decoded.exp !== 'number' || decoded.exp < nowSec) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export class BruteForceGuard {
  private attempts = new Map<string, AttemptState>();
  private readonly maxFailures: number;
  private readonly lockoutMs: number;

  constructor(maxFailures = 5, lockoutMs = 5 * 60_000) {
    this.maxFailures = maxFailures;
    this.lockoutMs = lockoutMs;
  }

  check(key: string, nowMs = Date.now()): { blocked: boolean; retryAfterSeconds: number; remainingAttempts: number } {
    const state = this.attempts.get(key);
    if (!state) {
      return { blocked: false, retryAfterSeconds: 0, remainingAttempts: this.maxFailures };
    }
    if (state.lockedUntilMs > nowMs) {
      return {
        blocked: true,
        retryAfterSeconds: Math.ceil((state.lockedUntilMs - nowMs) / 1000),
        remainingAttempts: 0,
      };
    }
    if (state.lockedUntilMs > 0 && state.lockedUntilMs <= nowMs) {
      this.attempts.delete(key);
      return { blocked: false, retryAfterSeconds: 0, remainingAttempts: this.maxFailures };
    }
    return {
      blocked: false,
      retryAfterSeconds: 0,
      remainingAttempts: Math.max(0, this.maxFailures - state.failures),
    };
  }

  recordFailure(key: string, nowMs = Date.now()): { blocked: boolean; retryAfterSeconds: number; remainingAttempts: number } {
    const current = this.attempts.get(key) || { failures: 0, lockedUntilMs: 0 };
    const nextFailures = current.failures + 1;
    const lockedUntilMs = nextFailures >= this.maxFailures ? nowMs + this.lockoutMs : 0;
    this.attempts.set(key, { failures: nextFailures, lockedUntilMs });

    return {
      blocked: lockedUntilMs > nowMs,
      retryAfterSeconds: lockedUntilMs > nowMs ? Math.ceil(this.lockoutMs / 1000) : 0,
      remainingAttempts: Math.max(0, this.maxFailures - nextFailures),
    };
  }

  clear(key: string): void {
    this.attempts.delete(key);
  }
}
