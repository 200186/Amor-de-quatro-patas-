import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';

process.env.AQP_NO_LISTEN = '1';
process.env.TOTP_ENCRYPTION_KEY = 'audit-test-encryption-key-32-bytes!';
process.env.SESSION_SIGNING_KEY = 'audit-test-signing-key-32-bytes!';

import { createApp } from '../server.ts';
import {
  BruteForceGuard,
  buildOtpAuthUri,
  computeTotpAtStep,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  sealTwoFactorEnvelope,
  unsealTwoFactorEnvelope,
  verifyAndConsumeRecoveryCode,
  verifyTotpWithWindow,
} from '../src/server/twoFactor.ts';
import { resolveRoleFromVerifiedEmail } from '../src/server/authVerify.ts';
import { calculatePetMetrics } from '../src/utils/pdfReport.ts';
import { findTriggeredGeofences, haversineDistanceMeters } from '../src/utils/geolocation.ts';
import {
  buildIcsContent,
  getGoogleCalendarEventUrl,
  getOutlookCalendarEventUrl,
} from '../src/utils/calendarExport.ts';
import {
  buildSafeExportBackup,
  getDefaultState,
  parseAndValidateBackupJson,
} from '../src/utils/storage.ts';
import {
  BRAZIL_DOG_BREEDS,
  FCI_GROUP_FILTERS,
  findBreedById,
  matchesGroupFilter,
} from '../src/data/brazilBreeds.ts';

describe('1. Cálculos Clínicos, Nutrição e Catálogo CBKC', () => {
  test('calculatePetMetrics calcula RER/MER, água e status corporal corretamente', () => {
    const breed = findBreedById('golden-retriever');
    assert.ok(breed, 'Golden Retriever deve existir no catálogo');

    const idealDog = {
      id: 'p1',
      name: 'Max',
      breedId: 'golden-retriever',
      weightKg: 30,
      ageYears: 4,
      size: 'grande' as const,
      activityLevel: 'ativo' as const,
      neutered: false,
      notes: '',
      updatedAt: new Date().toISOString(),
    };
    const m1 = calculatePetMetrics(idealDog, breed);
    assert.ok(m1.kcalDay > 1200 && m1.kcalDay < 2200);
    assert.equal(m1.waterMl, 1650);
    assert.equal(m1.bmiStatus, 'Peso dentro da faixa saudável');

    const heavySenior = { ...idealDog, weightKg: 48, ageYears: 10, neutered: true };
    const m2 = calculatePetMetrics(heavySenior, breed);
    assert.match(m2.bmiStatus, /Sobrepeso/);
    assert.ok(m2.exerciseMin <= breed.exerciseMinDay);
  });

  test('BRAZIL_DOG_BREEDS possui SRD, campos completos e todos os IDs compatíveis com Firestore Rules', () => {
    const srd = findBreedById('srd-caramelo');
    assert.ok(srd, 'Entrada SRD Caramelo obrigatória');
    assert.ok(BRAZIL_DOG_BREEDS.length >= 25, 'Catálogo CBKC deve conter ampla cobertura de raças');

    const firestoreIdRegex = /^[a-zA-Z0-9_-]{1,80}$/;
    const seenIds = new Set<string>();
    for (const b of BRAZIL_DOG_BREEDS) {
      assert.match(b.id, firestoreIdRegex, `ID inválido para Firestore: ${b.id}`);
      assert.equal(seenIds.has(b.id), false, `ID duplicado: ${b.id}`);
      seenIds.add(b.id);
      assert.ok(b.behavioralTraits.trim().length > 10, `behavioralTraits ausente em ${b.id}`);
      assert.ok(b.exerciseNeeds.trim().length > 10, `exerciseNeeds ausente em ${b.id}`);
      assert.ok(b.geneticPredispositions.trim().length > 10, `geneticPredispositions ausente em ${b.id}`);
    }
  });

  test('matchesGroupFilter aplica filtro combinado para grupos CBKC e SRD corretamente', () => {
    const golden = findBreedById('golden-retriever')!;
    const srd = findBreedById('srd-caramelo')!;
    const terrier = findBreedById('terrier-brasileiro')!;
    assert.ok(terrier);
    assert.equal(matchesGroupFilter(golden, "Grupo 8 — Retrievers e Cães d'Água"), true);
    assert.equal(matchesGroupFilter(golden, 'SRD — Sem Raça Definida'), false);
    assert.equal(matchesGroupFilter(srd, 'SRD — Sem Raça Definida'), true);
    assert.equal(matchesGroupFilter(srd, 'Grupo 11 — Raças Reconhecidas CBKC'), false);
    assert.equal(matchesGroupFilter(terrier, 'Grupo 11 — Raças Reconhecidas CBKC'), true);
  });
});

describe('2. Geolocalização e Exportação de Calendário (.ICS)', () => {
  test('haversineDistanceMeters e findTriggeredGeofences respeitam raio, status ativo e cooldown de 30min', () => {
    const distSame = haversineDistanceMeters(-23.55052, -46.63331, -23.55052, -46.63331);
    assert.equal(distSame, 0);

    const distSp = haversineDistanceMeters(-23.55052, -46.63331, -23.56141, -46.65588);
    assert.ok(distSp > 2000 && distSp < 3500, `Distância esperada ~2.6km, obtida ${distSp}m`);

    const nowIso = new Date().toISOString();
    const oldIso = new Date(Date.now() - 45 * 60_000).toISOString();
    const matches = findTriggeredGeofences(-23.55052, -46.63331, [
      {
        id: 'l1',
        petId: 'p1',
        placeName: 'Vet Ativo Sem Cooldown',
        placeType: 'veterinario',
        latitude: -23.5506,
        longitude: -46.6333,
        radiusMeters: 300,
        pendingTask: 'Vacina',
        active: true,
        lastTriggeredAt: oldIso,
      },
      {
        id: 'l2',
        petId: 'p1',
        placeName: 'Em Cooldown',
        placeType: 'petshop',
        latitude: -23.55052,
        longitude: -46.63331,
        radiusMeters: 300,
        pendingTask: 'Ração',
        active: true,
        lastTriggeredAt: nowIso,
      },
      {
        id: 'l3',
        petId: 'p1',
        placeName: 'Pausado',
        placeType: 'parque',
        latitude: -23.55052,
        longitude: -46.63331,
        radiusMeters: 300,
        pendingTask: 'Passeio',
        active: false,
      },
    ]);

    assert.equal(matches.length, 1);
    assert.equal(matches[0].reminder.id, 'l1');
  });

  test('buildIcsContent e URLs de calendário escapam CRLF e toleram datas/horas inválidas sem exceção', () => {
    const ics = buildIcsContent([
      {
        id: 'ev;1',
        title: 'Vacina V10\r\nACTION:AUDIO',
        description: 'Clínica; Dr, João\nLevar carteira',
        dateStr: 'data-invalida',
        timeStr: 'hora-ruim',
      },
    ]);
    assert.ok(ics.includes('BEGIN:VCALENDAR'));
    assert.ok(ics.includes('SUMMARY:Vacina V10\\nACTION:AUDIO'));
    assert.equal(ics.includes('\r\nACTION:AUDIO'), false, 'CRLF não deve injetar nova propriedade ICS');

    const outlook = getOutlookCalendarEventUrl({
      id: 'ev2',
      title: 'Consulta',
      description: 'Retorno',
      dateStr: '9999-99-99',
      timeStr: 'xx:yy',
    });
    assert.ok(outlook.startsWith('https://outlook.live.com/'));

    const gcal = getGoogleCalendarEventUrl({
      id: 'ev3',
      title: 'Consulta',
      description: 'Retorno',
      dateStr: '2026-12-01',
      timeStr: '14:30',
    });
    assert.ok(gcal.includes('20261201T143000'));
  });
});

describe('3. Backup JSON Seguro e Sanitização Contra Entradas Malformadas', () => {
  test('buildSafeExportBackup omite segredos 2FA/E2EE e parseAndValidateBackupJson sanitiza payloads', () => {
    const base = getDefaultState();
    base.user.totpEnvelope = 'AQP2FAv1:segredo';
    base.user.e2eeSalt = 'salt123';
    base.user.e2eeVerifier = 'verifier123';

    const exported = buildSafeExportBackup(base);
    const jsonText = JSON.stringify(exported);
    assert.equal(jsonText.includes('AQP2FAv1'), false);
    assert.equal(jsonText.includes('e2eeSalt'), false);
    assert.equal(jsonText.includes('e2eeVerifier'), false);

    // Malformed / oversized / invalid IDs injection test
    const maliciousJson = JSON.stringify({
      pets: [
        {
          id: '../evil/path',
          name: 'Rex',
          breedId: '../../admin',
          weightKg: 99999,
          ageYears: -10,
          size: 'gigante',
          activityLevel: 'invalido',
          neutered: true,
        },
      ],
      diary: [
        {
          id: 'd1',
          petId: 'nao-existe',
          date: 'bad-date',
          category: 'script',
          title: 'Hemograma',
          weightKg: 9999,
        },
      ],
    });

    const restored = parseAndValidateBackupJson(maliciousJson, base);
    assert.match(restored.pets[0].id, /^[a-zA-Z0-9_-]{1,128}$/);
    assert.equal(restored.pets[0].breedId, 'srd-caramelo');
    assert.equal(restored.pets[0].weightKg, 130);
    assert.equal(restored.pets[0].ageYears, 0);
    assert.equal(restored.pets[0].activityLevel, 'moderado');
    assert.equal(restored.diary[0].category, 'geral');
    assert.equal(restored.diary[0].weightKg, undefined);

    assert.throws(() => parseAndValidateBackupJson('{"pets":[]}', base), /nenhum perfil/i);
  });
});

describe('4. Criptografia 2FA (RFC 6238 TOTP, Recovery Codes, Envelope AES-GCM & RBAC)', () => {
  test('computeTotpAtStep corresponde exatamente ao vetor oficial RFC 6238 SHA-1 (t=59 -> 287082)', () => {
    // RFC 6238 secret "12345678901234567890" -> Base32 "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
    const rfcSecret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    // T = 59s => floor(59/30) = 1 -> RFC 6238 8-digit 94287082 -> last 6 digits = 287082
    const otp6 = computeTotpAtStep(rfcSecret, 1);
    assert.equal(otp6, '287082');
  });

  test('verifyTotpWithWindow aceita tolerância [-1, 0, +1], rejeita +/-2 e bloqueia replay no mesmo step', () => {
    const secret = generateTotpSecret(20);
    const nowMs = 1_700_000_015_000;
    const step = Math.floor(nowMs / 1000 / 30);

    const prevCode = computeTotpAtStep(secret, step - 1);
    const currCode = computeTotpAtStep(secret, step);
    const tooOldCode = computeTotpAtStep(secret, step - 2);

    assert.equal(verifyTotpWithWindow(secret, tooOldCode, -1, nowMs).valid, false);
    assert.equal(verifyTotpWithWindow(secret, prevCode, -1, nowMs).valid, true);

    const okCurr = verifyTotpWithWindow(secret, currCode, -1, nowMs);
    assert.equal(okCurr.valid, true);
    assert.equal(okCurr.matchedStep, step);

    // Replay check with updated lastVerifiedStep
    const replay = verifyTotpWithWindow(secret, currCode, okCurr.matchedStep, nowMs);
    assert.equal(replay.valid, false);
    assert.equal(replay.replayed, true);
  });

  test('Códigos de recuperação scrypt são de uso único e envelopes AES-GCM detectam adulteração', () => {
    const codes = generateRecoveryCodes(8);
    assert.equal(codes.length, 8);
    const hashes = codes.map(hashRecoveryCode);

    const firstUse = verifyAndConsumeRecoveryCode(codes[0], hashes);
    assert.equal(firstUse.valid, true);
    assert.equal(firstUse.remainingHashes.length, 7);

    const secondUse = verifyAndConsumeRecoveryCode(codes[0], firstUse.remainingHashes);
    assert.equal(secondUse.valid, false);

    const envelope = sealTwoFactorEnvelope({
      v: 1,
      sub: 'user_123',
      secret: generateTotpSecret(20),
      lastVerifiedStep: 10,
      recoveryHashes: hashes,
      enabledAt: new Date().toISOString(),
    });
    assert.ok(envelope.startsWith('AQP2FAv1:'));
    assert.equal(unsealTwoFactorEnvelope(envelope)?.sub, 'user_123');

    // Tamper tag/ciphertext
    const tampered = `${envelope.slice(0, -4)}AAAA`;
    assert.equal(unsealTwoFactorEnvelope(tampered), null);
  });

  test('BruteForceGuard bloqueia após 5 falhas e resolveRoleFromVerifiedEmail protege admin', () => {
    const guard = new BruteForceGuard(5, 60_000);
    for (let i = 0; i < 4; i++) {
      const r = guard.recordFailure('k1', 1000);
      assert.equal(r.blocked, false);
    }
    const fifth = guard.recordFailure('k1', 1000);
    assert.equal(fifth.blocked, true);
    assert.equal(guard.check('k1', 2000).blocked, true);
    assert.equal(guard.check('k1', 62_000).blocked, false);

    assert.equal(resolveRoleFromVerifiedEmail('gabrielpinturaslimeira@gmail.com', true), 'admin');
    assert.equal(resolveRoleFromVerifiedEmail('gabrielpinturaslimeira@gmail.com', false), 'user');
    assert.equal(resolveRoleFromVerifiedEmail('outro@gmail.com', true), 'user');
  });
});

describe('5. Testes de Integração HTTP, Segurança de APIs e Fluxo Completo 2FA', () => {
  let server: http.Server;
  let baseUrl = '';

  before(async () => {
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  test('Cabeçalhos de segurança, /api/health, 404 JSON em rota desconhecida e bloqueio CSRF por Origin', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(healthRes.headers.get('x-powered-by'), null);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.ok, true);

    const notFound = await fetch(`${baseUrl}/api/rota-inexistente`);
    assert.equal(notFound.status, 404);
    const nfJson = await notFound.json();
    assert.ok(nfJson.error);

    const csrfRes = await fetch(`${baseUrl}/api/2fa/setup`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil-attacker.example.com',
      },
      body: JSON.stringify({ accountLabel: 'Test' }),
    });
    assert.equal(csrfRes.status, 403);
  });

  test('/api/ai/chat valida payload vazio e falta de chave sem expor stacktraces', async () => {
    const origKey = process.env.GEMINI_API_KEY;
    try {
      delete process.env.GEMINI_API_KEY;
      const noKeyRes = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'Olá' }),
      });
      assert.equal(noKeyRes.status, 503);

      process.env.GEMINI_API_KEY = 'dummy-key-for-validation-test';
      const emptyRes = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: '   ' }),
      });
      assert.equal(emptyRes.status, 400);
    } finally {
      if (origKey !== undefined) process.env.GEMINI_API_KEY = origKey;
      else delete process.env.GEMINI_API_KEY;
    }
  });

  test('Fluxo ponta a ponta 2FA no backend: setup, activate, anti-replay, recovery code uso único, rotate, brute-force lockout e disable', async () => {
    const subjectId = 'test_user_e2e_1';

    // 1. Setup
    const setupRes = await fetch(`${baseUrl}/api/2fa/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountLabel: 'tutor@teste.com', subjectId }),
    });
    assert.equal(setupRes.status, 200);
    const setup = (await setupRes.json()) as {
      setupToken: string;
      secret: string;
      otpauthUri: string;
    };
    assert.ok(setup.otpauthUri.startsWith('otpauth://totp/'));
    assert.ok(setup.otpauthUri.includes('issuer=Amor%20de%20Quatro%20Patas'));

    // 2. Wrong activation code rejected
    const badActRes = await fetch(`${baseUrl}/api/2fa/activate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ setupToken: setup.setupToken, code: '000000', subjectId }),
    });
    assert.equal(badActRes.status, 400);

    // 3. Valid activation using current TOTP step (using step-1 so step+0 stays fresh for next check)
    const stepNow = Math.floor(Date.now() / 1000 / 30);
    const prevStepOtp = computeTotpAtStep(setup.secret, stepNow - 1);
    const actRes = await fetch(`${baseUrl}/api/2fa/activate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ setupToken: setup.setupToken, code: prevStepOtp, subjectId }),
    });
    assert.equal(actRes.status, 200);
    const activated = (await actRes.json()) as {
      ok: boolean;
      envelope: string;
      recoveryCodes: string[];
      sessionToken: string;
    };
    assert.equal(activated.ok, true);
    assert.equal(activated.recoveryCodes.length, 8);
    assert.ok(activated.envelope.startsWith('AQP2FAv1:'));

    // 4. Verify with current TOTP step -> succeeds & advances lastVerifiedStep
    const currOtp = computeTotpAtStep(setup.secret, stepNow);
    const ver1 = await fetch(`${baseUrl}/api/2fa/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ envelope: activated.envelope, code: currOtp, subjectId }),
    });
    assert.equal(ver1.status, 200);
    const ver1Json = (await ver1.json()) as { envelope: string; usedRecoveryCode: boolean };
    assert.equal(ver1Json.usedRecoveryCode, false);

    // 5. Replay same TOTP code -> blocked!
    const replayRes = await fetch(`${baseUrl}/api/2fa/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ envelope: ver1Json.envelope, code: currOtp, subjectId }),
    });
    assert.equal(replayRes.status, 401);

    // 6. Cross-user envelope rejected (403)
    const crossRes = await fetch(`${baseUrl}/api/2fa/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ envelope: ver1Json.envelope, code: currOtp, subjectId: 'attacker_uid' }),
    });
    assert.equal(crossRes.status, 403);

    // 7. Single-use recovery code works once and fails on second attempt
    const recCode = activated.recoveryCodes[0];
    const recRes1 = await fetch(`${baseUrl}/api/2fa/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ envelope: ver1Json.envelope, code: recCode, subjectId }),
    });
    assert.equal(recRes1.status, 200);
    const recJson1 = (await recRes1.json()) as { envelope: string; recoveryCount: number; usedRecoveryCode: boolean };
    assert.equal(recJson1.usedRecoveryCode, true);
    assert.equal(recJson1.recoveryCount, 7);

    const recRes2 = await fetch(`${baseUrl}/api/2fa/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ envelope: recJson1.envelope, code: recCode, subjectId }),
    });
    assert.equal(recRes2.status, 401);

    // 8. Rotate secret (using stepNow + 1 on recJson1.envelope) + Regenerate recovery + Disable
    const nextStepOtp = computeTotpAtStep(setup.secret, stepNow + 1);
    const rotRes = await fetch(`${baseUrl}/api/2fa/rotate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        envelope: recJson1.envelope,
        code: nextStepOtp,
        accountLabel: 'tutor@teste.com',
        subjectId,
      }),
    });
    assert.equal(rotRes.status, 200);
    const rotJson = (await rotRes.json()) as { setupToken: string; secret: string };
    assert.notEqual(rotJson.secret, setup.secret);

    const regenRes = await fetch(`${baseUrl}/api/2fa/regenerate-recovery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        envelope: recJson1.envelope,
        code: nextStepOtp,
        subjectId,
      }),
    });
    assert.equal(regenRes.status, 200);
    const regenJson = (await regenRes.json()) as {
      envelope: string;
      recoveryCodes: string[];
      recoveryCount: number;
    };
    assert.equal(regenJson.recoveryCodes.length, 8);
    assert.equal(regenJson.recoveryCount, 8);

    const disRes = await fetch(`${baseUrl}/api/2fa/disable`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        envelope: regenJson.envelope,
        code: regenJson.recoveryCodes[0],
        subjectId,
      }),
    });
    assert.equal(disRes.status, 200);

    // 9. Brute-force lockout on separate subject
    const bruteSub = 'brute_force_target';
    for (let i = 0; i < 4; i++) {
      const r = await fetch(`${baseUrl}/api/2fa/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ envelope: recJson1.envelope, code: '999999', subjectId: bruteSub }),
      });
      assert.equal(r.status, 403); // Cross-user returns 403; let's test own subject below
    }
    const ownBruteSub = 'test_brute_own';
    const setup2 = (await (
      await fetch(`${baseUrl}/api/2fa/setup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subjectId: ownBruteSub }),
      })
    ).json()) as { setupToken: string; secret: string };
    const act2 = (await (
      await fetch(`${baseUrl}/api/2fa/activate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          setupToken: setup2.setupToken,
          code: computeTotpAtStep(setup2.secret, Math.floor(Date.now() / 1000 / 30)),
          subjectId: ownBruteSub,
        }),
      })
    ).json()) as { envelope: string };

    for (let i = 0; i < 4; i++) {
      const r = await fetch(`${baseUrl}/api/2fa/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ envelope: act2.envelope, code: '123456', subjectId: ownBruteSub }),
      });
      assert.equal(r.status, 401);
    }
    const lockedRes = await fetch(`${baseUrl}/api/2fa/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ envelope: act2.envelope, code: '123456', subjectId: ownBruteSub }),
    });
    assert.equal(lockedRes.status, 429);
  });
});

describe('6. Contrato de Segurança Firestore Rules & Blueprint', () => {
  test('firestore.rules contém negação padrão, verificação de e-mail, isolamento de PII e limite 2048 para totpSecretEncrypted', () => {
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    assert.match(rules, /allow read, write: if false;/);
    assert.match(rules, /request\.auth\.token\.email_verified == true/);
    assert.match(rules, /totpSecretEncrypted\.size\(\) <= 2048/);
    assert.match(rules, /allow list: if false;/);
  });
});
