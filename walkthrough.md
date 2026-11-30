# Security Summary

This technical security audit and remediation covered the **Amor de Quatro Patas — Saúde & Cuidados** full-stack application (`server.ts`, React frontend in `src/`, and Cloud Firestore rules/blueprint).

## Files Reviewed & Hardened
- **`server.ts`** (Express API gateway, security headers, CSRF Origin validation, rate limiting, 2FA endpoints, and Gemini AI proxy)
- **`src/server/twoFactor.ts`** (RFC 6238 TOTP SHA-1 implementation, constant-time checks, step replay defense, `scrypt`-hashed single-use recovery codes, `AES-256-GCM` sealed envelopes, HMAC-SHA256 signed tokens, and `BruteForceGuard`)
- **`src/server/authVerify.ts`** (RS256 Firebase ID Token verification via Google public x509 certificates and server-authoritative admin role resolution)
- **`src/App.tsx`** & **`src/components/tabs/ConfiguracoesTab.tsx`** (client 2FA integration, mandatory admin 2FA notice, offline local QR rendering, Firestore PII profile sync, E2EE snapshot cache, cascade/cloud deletion, and sanitized JSON backup restore)
- **`src/utils/storage.ts`** (secret scrubbing for `localStorage`/IndexedDB/backups, strict backup JSON validation)
- **`src/utils/calendarExport.ts`** (CRLF stripping and safe date/time parsing)
- **`firestore.rules`** & **`firebase-blueprint.json`** (default-deny posture, verified-email owner checks, PII isolation, and `totpSecretEncrypted` size limit `<= 2048`)

## Key Findings Resolved
1. **Server-Authoritative 2FA (TOTP + Recovery Codes + Rate Limit)**: Migrated TOTP generation, verification, step anti-replay, secret sealing (`AQP2FAv1:` AES-256-GCM), `scrypt` single-use recovery codes, and brute-force lockout (`429 Too Many Requests` after 5 failures) from client-side code to `server.ts` and `src/server/twoFactor.ts`. Secrets are never exposed post-activation or stored in plaintext `localStorage`/JSON backups.
2. **Offline QR Code Generation**: Replaced any reliance on external QR URLs with local browser rendering via the `qrcode` library so TOTP secrets never leave the trusted boundary.
3. **Mandatory Admin 2FA Enforcement**: `src/server/authVerify.ts` resolves `admin` role strictly from verified Firebase ID tokens on the server; `POST /api/2fa/disable` rejects admin disable attempts with HTTP `403`, and `App.tsx` + `ConfiguracoesTab.tsx` enforce enrollment prompts for admin accounts.
4. **CSRF & HTTP Hardening**: `server.ts` sets `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, disables `X-Powered-By`, enforces `Origin` matching on mutating `/api/*` requests, limits JSON payloads to `256kb`, and returns JSON `404` on unknown `/api/*` paths.
5. **Firestore Sync & E2EE Data Integrity**: Fixed `App.tsx` to read `users/{uid}/private/profile`, cache raw encrypted snapshots in memory until E2EE unlock, avoid overwriting encrypted cloud data while locked, sync deletions to Firestore, and route listener errors into `ErrorBoundary`.
6. **Input & Export Sanitization**: Escaped CRLF sequences and hardened invalid date handling in `src/utils/calendarExport.ts`, sanitized malformed/out-of-range fields and path-like IDs in `parseAndValidateBackupJson`, and validated form inputs across tabs.

---

## PoC Verification

All checks below were executed directly against the codebase and live HTTP server instance in `tests/audit.test.ts` and shell commands:

1. **Automated Test Suite (`node --import tsx --test tests/audit.test.ts`)**:
   - **Result**: `14/14` tests passed (`0` failures).
   - **RFC 6238 TOTP & Replay Defense**: Verified test vector `GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ` at step `1` (`287082`), confirmed `[-1, 0, +1]` clock skew tolerance, confirmed rejection of steps outside window, and confirmed second use of the same 30s code returns `401` (`replayed: true`).
   - **Single-Use Recovery Codes & Tamper Check**: Activated 2FA via `POST /api/2fa/setup` + `POST /api/2fa/activate`, verified recovery code via `POST /api/2fa/verify` (decremented `recoveryCount` from `8` to `7`), confirmed second submission of the consumed code returns `401`, and verified AES-GCM envelope tampering fails `unsealTwoFactorEnvelope`.
   - **Brute-Force Lockout**: Submitted 5 invalid verification codes on `POST /api/2fa/verify`; confirmed HTTP `429` lockout response on the 5th failure.
   - **Cross-Account Envelope Rejection & CSRF Origin Guard**: Confirmed submitting another user's `envelope` returns HTTP `403`, and sending a cross-origin `Origin: https://evil-attacker.example.com` header to `POST /api/2fa/setup` returns HTTP `403`.
   - **AI Endpoint Input Validation**: Verified `POST /api/ai/chat` returns `503` without `GEMINI_API_KEY` and `400` on blank/whitespace messages without leaking stack traces.
   - **Backup & ICS Sanitization**: Verified `buildSafeExportBackup` omits `totpEnvelope` and `e2ee*` fields, `parseAndValidateBackupJson` sanitizes malformed `breedId`/`weightKg` values, and `buildIcsContent` neutralizes `\r\nACTION:` injection strings.

2. **Firestore Security Rules Validation & Deployment**:
   - Executed `npx eslint firestore.rules` (exit code `0`) and deployed updated rules to database `ai-studio-1db47740-02f4-40cb-b622-72aaf049f5c9`.

3. **Build, Typecheck & Live Server Checks**:
   - Verified `tsc --noEmit`, `vite build` (`compile_applet`), and live HTTP endpoints on port `3000`.
