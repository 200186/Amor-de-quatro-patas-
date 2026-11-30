/**
 * Client-side API client for backend 2FA (TOTP + Recovery Codes) and QR rendering helper.
 * All TOTP verification, recovery code checks, rate limiting, and secret sealing run on the server.
 */

export interface Setup2FAResponse {
  setupToken: string;
  secret: string;
  otpauthUri: string;
  accountLabel: string;
  role: 'admin' | 'user';
}

export interface Activate2FAResponse {
  ok: boolean;
  envelope: string;
  recoveryCodes: string[];
  recoveryCount: number;
  sessionToken: string;
  role: 'admin' | 'user';
}

export interface Verify2FAResponse {
  ok: boolean;
  usedRecoveryCode: boolean;
  recoveryCount: number;
  envelope: string;
  sessionToken: string;
  role: 'admin' | 'user';
}

async function apiPost<T>(
  path: string,
  body: Record<string, unknown>,
  firebaseIdToken?: string | null
): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (firebaseIdToken) {
    headers.Authorization = `Bearer ${firebaseIdToken}`;
  }

  const res = await fetch(path, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Falha na requisição (${res.status}).`);
  }
  return data;
}

export async function request2FASetup(
  accountLabel: string,
  subjectId: string,
  firebaseIdToken?: string | null
): Promise<Setup2FAResponse> {
  return apiPost<Setup2FAResponse>(
    '/api/2fa/setup',
    { accountLabel, subjectId },
    firebaseIdToken
  );
}

export async function activate2FAOnServer(
  setupToken: string,
  code: string,
  subjectId: string,
  firebaseIdToken?: string | null
): Promise<Activate2FAResponse> {
  return apiPost<Activate2FAResponse>(
    '/api/2fa/activate',
    { setupToken, code, subjectId },
    firebaseIdToken
  );
}

export async function verify2FAOnServer(
  envelope: string,
  code: string,
  subjectId: string,
  firebaseIdToken?: string | null
): Promise<Verify2FAResponse> {
  return apiPost<Verify2FAResponse>(
    '/api/2fa/verify',
    { envelope, code, subjectId },
    firebaseIdToken
  );
}

export async function rotate2FAOnServer(
  envelope: string,
  code: string,
  accountLabel: string,
  subjectId: string,
  firebaseIdToken?: string | null
): Promise<Setup2FAResponse> {
  return apiPost<Setup2FAResponse>(
    '/api/2fa/rotate',
    { envelope, code, accountLabel, subjectId },
    firebaseIdToken
  );
}

export async function regenerateRecoveryOnServer(
  envelope: string,
  code: string,
  subjectId: string,
  firebaseIdToken?: string | null
): Promise<{ ok: boolean; envelope: string; recoveryCodes: string[]; recoveryCount: number }> {
  return apiPost(
    '/api/2fa/regenerate-recovery',
    { envelope, code, subjectId },
    firebaseIdToken
  );
}

export async function disable2FAOnServer(
  envelope: string,
  code: string,
  subjectId: string,
  firebaseIdToken?: string | null
): Promise<{ ok: boolean }> {
  return apiPost(
    '/api/2fa/disable',
    { envelope, code, subjectId },
    firebaseIdToken
  );
}

export async function fetchServerSessionRole(
  firebaseIdToken?: string | null
): Promise<{
  authenticated: boolean;
  uid: string | null;
  email: string | null;
  role: 'admin' | 'user';
  requiresMandatory2FA: boolean;
}> {
  return apiPost('/api/auth/session', {}, firebaseIdToken);
}

export function getTotpSecondsRemaining(): number {
  return 30 - (Math.floor(Date.now() / 1000) % 30);
}
