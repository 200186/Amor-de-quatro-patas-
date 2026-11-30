wimport express, { type Request, type Response, type NextFunction } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import {
  BruteForceGuard,
  buildOtpAuthUri,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  sealTwoFactorEnvelope,
  signToken,
  unsealTwoFactorEnvelope,
  verifyAndConsumeRecoveryCode,
  verifySignedToken,
  verifyTotpWithWindow,
} from './src/server/twoFactor.ts';
import { verifyFirebaseIdToken } from './src/server/authVerify.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface ChatRequestBody {
  message?: unknown;
  history?: unknown;
  petContext?: {
    name?: unknown;
    breed?: unknown;
    weightKg?: unknown;
    ageYears?: unknown;
    size?: unknown;
    activityLevel?: unknown;
    neutered?: unknown;
    kcalDay?: unknown;
    waterMl?: unknown;
  };
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLen);
}

function sanitizeFiniteNumber(val: unknown, min: number, max: number): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—';
  const clamped = Math.min(max, Math.max(min, val));
  return String(Number(clamped.toFixed(2)));
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export function createApp() {
  const app = express();
  const twoFactorBruteForce = new BruteForceGuard(5, 5 * 60_000);
  const aiRateWindow = new Map<string, { count: number; resetAt: number }>();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  // Baseline security headers (iframe-compatible in AI Studio)
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=()');
    next();
  });

  // Origin check on state-changing API requests (CSRF safeguard)
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      return next();
    }
    const origin = req.headers.origin;
    if (!origin) {
      return next();
    }
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const requestHost = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().toLowerCase();
      const appUrlHost = process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
        ? new URL(process.env.APP_URL).host.toLowerCase()
        : '';

      if (originHost === requestHost || (appUrlHost && originHost === appUrlHost)) {
        return next();
      }
      res.status(403).json({ error: 'Origem da requisição não autorizada.' });
    } catch {
      res.status(403).json({ error: 'Cabeçalho Origin inválido.' });
    }
  });

  async function resolveCallerIdentity(req: Request): Promise<{
    sub: string;
    email: string;
    role: 'admin' | 'user';
    firebaseAuthenticated: boolean;
  }> {
    const authHeader = req.headers.authorization;
    const rawBearer =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';

    if (rawBearer) {
      const fbUser = await verifyFirebaseIdToken(rawBearer);
      if (fbUser && fbUser.emailVerified) {
        return {
          sub: fbUser.uid,
          email: fbUser.email,
          role: fbUser.role,
          firebaseAuthenticated: true,
        };
      }
    }

    const clientSub = sanitizeText(req.body?.subjectId, 96) || 'local_preview_user';
    return {
      sub: clientSub,
      email: '',
      role: 'user',
      firebaseAuthenticated: false,
    };
  }

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'amor-de-quatro-patas' });
  });

  // Verify Firebase session token and resolve server-authoritative role
  app.post('/api/auth/session', async (req: Request, res: Response) => {
    const identity = await resolveCallerIdentity(req);
    res.json({
      authenticated: identity.firebaseAuthenticated,
      uid: identity.firebaseAuthenticated ? identity.sub : null,
      email: identity.email || null,
      role: identity.role,
      requiresMandatory2FA: identity.role === 'admin',
    });
  });

  // ── 2FA Backend Endpoints (RFC 6238 TOTP + Recovery Codes + Rate Limit) ──
  app.post('/api/2fa/setup', async (req: Request, res: Response) => {
    const identity = await resolveCallerIdentity(req);
    const label = sanitizeText(req.body?.accountLabel, 80) || identity.email || 'Tutor';
    const secret = generateTotpSecret(20);
    const otpauthUri = buildOtpAuthUri(secret, label);

    const setupToken = signToken(
      {
        sub: identity.sub,
        email: identity.email,
        role: identity.role,
        purpose: '2fa_setup',
        secret,
      },
      600
    );

    res.json({
      setupToken,
      secret,
      otpauthUri,
      accountLabel: label,
      role: identity.role,
    });
  });

  app.post('/api/2fa/activate', async (req: Request, res: Response) => {
    const identity = await resolveCallerIdentity(req);
    const setupToken = typeof req.body?.setupToken === 'string' ? req.body.setupToken : '';
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const rateKey = `2fa_activate:${getClientIp(req)}:${identity.sub}`;

    const guardState = twoFactorBruteForce.check(rateKey);
    if (guardState.blocked) {
      res.setHeader('Retry-After', String(guardState.retryAfterSeconds));
      res.status(429).json({
        error: `Muitas tentativas inválidas. Aguarde ${guardState.retryAfterSeconds}s antes de tentar novamente.`,
        retryAfterSeconds: guardState.retryAfterSeconds,
      });
      return;
    }

    const decoded = verifySignedToken(setupToken);
    if (!decoded || decoded.purpose !== '2fa_setup' || !decoded.secret) {
      res.status(400).json({ error: 'Sessão de configuração 2FA expirada ou inválida. Gere uma nova chave.' });
      return;
    }
    if (decoded.sub !== identity.sub) {
      res.status(403).json({ error: 'Token de configuração não pertence à sessão atual.' });
      return;
    }

    const check = verifyTotpWithWindow(decoded.secret, code, -1);
    if (!check.valid || typeof check.matchedStep !== 'number') {
      const fail = twoFactorBruteForce.recordFailure(rateKey);
      res.status(fail.blocked ? 429 : 400).json({
        error: fail.blocked
          ? `Limite de tentativas atingido. Aguarde ${fail.retryAfterSeconds}s.`
          : 'Código TOTP de 6 dígitos inválido ou expirado.',
        remainingAttempts: fail.remainingAttempts,
      });
      return;
    }

    twoFactorBruteForce.clear(rateKey);
    const recoveryCodes = generateRecoveryCodes(8);
    const recoveryHashes = recoveryCodes.map(hashRecoveryCode);

    const envelope = sealTwoFactorEnvelope({
      v: 1,
      sub: identity.sub,
      secret: decoded.secret,
      lastVerifiedStep: check.matchedStep,
      recoveryHashes,
      enabledAt: new Date().toISOString(),
    });

    const sessionToken = signToken(
      {
        sub: identity.sub,
        email: identity.email,
        role: identity.role,
        purpose: '2fa_session',
        twoFactorVerified: true,
      },
      12 * 3600
    );

    res.json({
      ok: true,
      envelope,
      recoveryCodes,
      recoveryCount: recoveryHashes.length,
      sessionToken,
      role: identity.role,
    });
  });

  app.post('/api/2fa/verify', async (req: Request, res: Response) => {
    const identity = await resolveCallerIdentity(req);
    const envelope = typeof req.body?.envelope === 'string' ? req.body.envelope : '';
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const rateKey = `2fa_verify:${getClientIp(req)}:${identity.sub}`;

    const guardState = twoFactorBruteForce.check(rateKey);
    if (guardState.blocked) {
      res.setHeader('Retry-After', String(guardState.retryAfterSeconds));
      res.status(429).json({
        error: `Conta temporariamente bloqueada por excesso de tentativas. Aguarde ${guardState.retryAfterSeconds}s.`,
        retryAfterSeconds: guardState.retryAfterSeconds,
      });
      return;
    }

    const sealed = unsealTwoFactorEnvelope(envelope);
    if (!sealed) {
      res.status(400).json({ error: 'Configuração 2FA inválida ou incompatível com a chave do servidor.' });
      return;
    }
    if (sealed.sub !== identity.sub && sealed.sub !== 'local_preview_user') {
      res.status(403).json({ error: 'Cofre 2FA não pertence à conta autenticada.' });
      return;
    }

    const normalized = code.trim();
    const isSixDigitTotp = /^\d{6}$/.test(normalized.replace(/\s+/g, ''));

    if (isSixDigitTotp) {
      const check = verifyTotpWithWindow(sealed.secret, normalized, sealed.lastVerifiedStep);
      if (!check.valid || typeof check.matchedStep !== 'number') {
        const fail = twoFactorBruteForce.recordFailure(rateKey);
        res.status(fail.blocked ? 429 : 401).json({
          error: check.replayed
            ? 'Este código de 6 dígitos já foi utilizado. Aguarde o próximo ciclo de 30s.'
            : fail.blocked
            ? `Muitas tentativas incorretas. Aguarde ${fail.retryAfterSeconds}s.`
            : `Código de 6 dígitos incorreto (${fail.remainingAttempts} tentativa(s) restante(s)).`,
          remainingAttempts: fail.remainingAttempts,
          retryAfterSeconds: fail.retryAfterSeconds,
        });
        return;
      }

      twoFactorBruteForce.clear(rateKey);
      const updatedEnvelope = sealTwoFactorEnvelope({
        ...sealed,
        lastVerifiedStep: check.matchedStep,
      });
      const sessionToken = signToken(
        {
          sub: identity.sub,
          email: identity.email,
          role: identity.role,
          purpose: '2fa_session',
          twoFactorVerified: true,
        },
        12 * 3600
      );

      res.json({
        ok: true,
        usedRecoveryCode: false,
        recoveryCount: sealed.recoveryHashes.length,
        envelope: updatedEnvelope,
        sessionToken,
        role: identity.role,
      });
      return;
    }

    // Check 8-character single-use recovery code
    const recCheck = verifyAndConsumeRecoveryCode(normalized, sealed.recoveryHashes);
    if (!recCheck.valid) {
      const fail = twoFactorBruteForce.recordFailure(rateKey);
      res.status(fail.blocked ? 429 : 401).json({
        error: fail.blocked
          ? `Muitas tentativas incorretas. Aguarde ${fail.retryAfterSeconds}s.`
          : `Código de 6 dígitos ou código de recuperação inválido (${fail.remainingAttempts} restante(s)).`,
        remainingAttempts: fail.remainingAttempts,
        retryAfterSeconds: fail.retryAfterSeconds,
      });
      return;
    }

    twoFactorBruteForce.clear(rateKey);
    const updatedEnvelope = sealTwoFactorEnvelope({
      ...sealed,
      recoveryHashes: recCheck.remainingHashes,
    });
    const sessionToken = signToken(
      {
        sub: identity.sub,
        email: identity.email,
        role: identity.role,
        purpose: '2fa_session',
        twoFactorVerified: true,
      },
      12 * 3600
    );

    res.json({
      ok: true,
      usedRecoveryCode: true,
      recoveryCount: recCheck.remainingHashes.length,
      envelope: updatedEnvelope,
      sessionToken,
      role: identity.role,
    });
  });

  app.post('/api/2fa/rotate', async (req: Request, res: Response) => {
    const identity = await resolveCallerIdentity(req);
    const envelope = typeof req.body?.envelope === 'string' ? req.body.envelope : '';
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const label = sanitizeText(req.body?.accountLabel, 80) || identity.email || 'Tutor';
    const rateKey = `2fa_verify:${getClientIp(req)}:${identity.sub}`;

    const guardState = twoFactorBruteForce.check(rateKey);
    if (guardState.blocked) {
      res.status(429).json({
        error: `Aguarde ${guardState.retryAfterSeconds}s antes de rotacionar a chave.`,
        retryAfterSeconds: guardState.retryAfterSeconds,
      });
      return;
    }

    const sealed = unsealTwoFactorEnvelope(envelope);
    if (!sealed) {
      res.status(400).json({ error: 'Cofre 2FA atual inválido.' });
      return;
    }
    if (sealed.sub !== identity.sub && sealed.sub !== 'local_preview_user') {
      res.status(403).json({ error: 'Cofre 2FA não pertence à conta autenticada.' });
      return;
    }

    const check = verifyTotpWithWindow(sealed.secret, code, sealed.lastVerifiedStep);
    if (!check.valid) {
      const fail = twoFactorBruteForce.recordFailure(rateKey);
      res.status(fail.blocked ? 429 : 401).json({
        error: check.replayed
          ? 'Este código acabou de ser utilizado; aguarde o próximo ciclo de 30s para rotacionar a chave.'
          : 'Informe o código TOTP atual válido para rotacionar a chave secreta.',
        remainingAttempts: fail.remainingAttempts,
      });
      return;
    }

    twoFactorBruteForce.clear(rateKey);
    const newSecret = generateTotpSecret(20);
    const otpauthUri = buildOtpAuthUri(newSecret, label);
    const setupToken = signToken(
      {
        sub: identity.sub,
        email: identity.email,
        role: identity.role,
        purpose: '2fa_setup',
        secret: newSecret,
      },
      600
    );

    res.json({
      ok: true,
      setupToken,
      secret: newSecret,
      otpauthUri,
      accountLabel: label,
    });
  });

  app.post('/api/2fa/regenerate-recovery', async (req: Request, res: Response) => {
    const identity = await resolveCallerIdentity(req);
    const envelope = typeof req.body?.envelope === 'string' ? req.body.envelope : '';
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const rateKey = `2fa_verify:${getClientIp(req)}:${identity.sub}`;

    const guardState = twoFactorBruteForce.check(rateKey);
    if (guardState.blocked) {
      res.status(429).json({ error: `Aguarde ${guardState.retryAfterSeconds}s.` });
      return;
    }

    const sealed = unsealTwoFactorEnvelope(envelope);
    if (!sealed) {
      res.status(400).json({ error: 'Configuração 2FA inválida.' });
      return;
    }
    if (sealed.sub !== identity.sub && sealed.sub !== 'local_preview_user') {
      res.status(403).json({ error: 'Cofre 2FA não pertence à conta autenticada.' });
      return;
    }

    const check = verifyTotpWithWindow(sealed.secret, code, sealed.lastVerifiedStep);
    if (!check.valid || typeof check.matchedStep !== 'number') {
      const fail = twoFactorBruteForce.recordFailure(rateKey);
      res.status(fail.blocked ? 429 : 401).json({
        error: check.replayed
          ? 'Este código acabou de ser utilizado; aguarde o próximo ciclo de 30s.'
          : 'Código TOTP atual inválido para gerar novos códigos de recuperação.',
      });
      return;
    }

    twoFactorBruteForce.clear(rateKey);
    const recoveryCodes = generateRecoveryCodes(8);
    const recoveryHashes = recoveryCodes.map(hashRecoveryCode);
    const updatedEnvelope = sealTwoFactorEnvelope({
      ...sealed,
      lastVerifiedStep: check.matchedStep,
      recoveryHashes,
    });

    res.json({
      ok: true,
      envelope: updatedEnvelope,
      recoveryCodes,
      recoveryCount: recoveryHashes.length,
    });
  });

  app.post('/api/2fa/disable', async (req: Request, res: Response) => {
    const identity = await resolveCallerIdentity(req);

    // Mandatory 2FA policy for verified Administrators
    if (identity.role === 'admin') {
      res.status(403).json({
        error: 'Contas de administrador têm autenticação em dois fatores obrigatória e não podem desativá-la.',
      });
      return;
    }

    const envelope = typeof req.body?.envelope === 'string' ? req.body.envelope : '';
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const rateKey = `2fa_verify:${getClientIp(req)}:${identity.sub}`;

    const guardState = twoFactorBruteForce.check(rateKey);
    if (guardState.blocked) {
      res.status(429).json({ error: `Aguarde ${guardState.retryAfterSeconds}s.` });
      return;
    }

    const sealed = unsealTwoFactorEnvelope(envelope);
    if (!sealed) {
      res.status(400).json({ error: 'Configuração 2FA inválida para desativação segura.' });
      return;
    }
    if (sealed.sub !== identity.sub && sealed.sub !== 'local_preview_user') {
      res.status(403).json({ error: 'Cofre 2FA não pertence à conta autenticada.' });
      return;
    }

    const normalized = code.trim();
    const isTotp = /^\d{6}$/.test(normalized.replace(/\s+/g, ''));
    const valid = isTotp
      ? verifyTotpWithWindow(sealed.secret, normalized, sealed.lastVerifiedStep).valid
      : verifyAndConsumeRecoveryCode(normalized, sealed.recoveryHashes).valid;

    if (!valid) {
      const fail = twoFactorBruteForce.recordFailure(rateKey);
      res.status(fail.blocked ? 429 : 401).json({
        error: 'Confirme um código de 6 dígitos ou código de recuperação válido para desativar o 2FA.',
        remainingAttempts: fail.remainingAttempts,
      });
      return;
    }

    twoFactorBruteForce.clear(rateKey);
    res.json({ ok: true });
  });

  // ── Veterinary AI Assistant Endpoint (Rate-Limited & Input-Validated) ──
  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const now = Date.now();
    const bucket = aiRateWindow.get(ip);
    if (bucket && now < bucket.resetAt) {
      if (bucket.count >= 20) {
        res.status(429).json({
          error: 'Limite temporário de consultas atingido. Aguarde alguns instantes e tente novamente.',
        });
        return;
      }
      bucket.count += 1;
    } else {
      aiRateWindow.set(ip, { count: 1, resetAt: now + 60_000 });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error:
          'O serviço de assistente de IA não está configurado no servidor no momento.',
      });
      return;
    }

    const body = (req.body || {}) as ChatRequestBody;
    const userMessage = sanitizeText(body.message, 2000);

    if (!userMessage) {
      res.status(400).json({ error: 'Mensagem inválida ou vazia (máx. 2000 caracteres).' });
      return;
    }

    const pet = body.petContext && typeof body.petContext === 'object' ? body.petContext : null;
    const petSummary = pet
      ? `Perfil atual do cão: Nome=${sanitizeText(pet.name, 80) || 'Não informado'}, Raça=${sanitizeText(pet.breed, 80) || 'Não informada'}, Peso=${sanitizeFiniteNumber(pet.weightKg, 0.3, 130)} kg, Idade=${sanitizeFiniteNumber(pet.ageYears, 0, 30)} anos, Porte=${sanitizeText(pet.size, 20) || '—'}, Nível de atividade=${sanitizeText(pet.activityLevel, 20) || '—'}, Castrado=${pet.neutered === true ? 'Sim' : 'Não'}, Meta calórica=${sanitizeFiniteNumber(pet.kcalDay, 50, 12000)} kcal/dia, Hidratação=${sanitizeFiniteNumber(pet.waterMl, 20, 15000)} ml/dia.`
      : 'Sem perfil de cão selecionado.';

    const systemInstruction = `Você é a IA assistente do aplicativo "Amor de Quatro Patas — Saúde & Cuidados", especializada em medicina veterinária preventiva, nutrição canina, manejo de raças no clima brasileiro e bem-estar animal.
${petSummary}

Diretrizes:
1. Responda sempre em português do Brasil claro, empático, prático e baseado em evidências (diretrizes WSAVA, ACVIM, IRIS).
2. Adapte suas recomendações ao perfil específico do cão acima (peso, idade, raça e porte).
3. Em caso de sinais de emergência (convulsão, dificuldade respiratória, vômito persistente, sangramento, suspeita de intoxicação ou paralisia súbita da coluna), alerte imediatamente para buscar atendimento veterinário presencial de urgência.
4. Estruture respostas longas com tópicos curtos e objetivos para fácil leitura no celular.
5. Nunca substitua o diagnóstico clínico presencial de um médico-veterinário.`;

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const historyText = Array.isArray(body.history)
        ? body.history
            .slice(-6)
            .filter(
              (item): item is { role: 'user' | 'model'; text: string } =>
                Boolean(item) &&
                typeof item === 'object' &&
                (item.role === 'user' || item.role === 'model') &&
                typeof item.text === 'string'
            )
            .map((item) => `${item.role === 'user' ? 'Tutor' : 'Assistente'}: ${sanitizeText(item.text, 600)}`)
            .join('\n')
        : '';

      const fullPrompt = historyText
        ? `Histórico recente:\n${historyText}\n\nNova pergunta do tutor: ${userMessage}`
        : userMessage;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: fullPrompt,
        config: {
          systemInstruction,
        },
      });

      const text = response.text;
      if (!text) {
        res.status(502).json({ error: 'Resposta vazia do serviço de IA.' });
        return;
      }

      res.json({ reply: text });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erro desconhecido ao consultar IA.';
      console.error('Gemini API error:', message);
      res.status(502).json({
        error: 'Não foi possível concluir a consulta à IA no momento. Tente novamente em instantes.',
      });
    }
  });

  // Never let unknown /api/* requests fall through to index.html
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Rota de API não encontrada.' });
  });

  return app;
}

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const app = createApp();
  const isProd =
    process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(__dirname, 'dist'));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Amor de Quatro Patas server running on http://0.0.0.0:${PORT}`);
  });
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint && process.env.AQP_NO_LISTEN !== '1') {
  startServer();
}
