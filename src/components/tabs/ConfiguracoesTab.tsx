import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Cloud,
  Copy,
  Download,
  KeyRound,
  Lock,
  LogOut,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import type { AppState, PetProfile, ThemeMode, UserProfile } from '../../types';
import {
  activate2FAOnServer,
  disable2FAOnServer,
  getTotpSecondsRemaining,
  regenerateRecoveryOnServer,
  request2FASetup,
  rotate2FAOnServer,
  type Setup2FAResponse,
} from '../../utils/totp';
import { downloadIcsFile } from '../../utils/calendarExport';
import { buildSafeExportBackup, parseAndValidateBackupJson } from '../../utils/storage';
import { PWAInstallButton } from '../PWAInstallButton';

interface ConfiguracoesTabProps {
  state: AppState;
  firebaseUser: FirebaseUser | null;
  cloudSyncStatus: 'idle' | 'syncing' | 'synced' | 'offline' | 'error';
  e2eeUnlocked: boolean;
  isAdmin: boolean;
  onUpdateUser: (patch: Partial<UserProfile>) => void;
  onAddPet: (name: string) => void;
  onSelectPet: (petId: string) => void;
  onDeletePet: (petId: string) => void;
  onRestoreBackup: (restored: AppState) => void;
  onSignInGoogle: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
  onForceCloudSync: () => Promise<void>;
  onSetupE2EE: (passphrase: string) => Promise<void>;
  onUnlockE2EE: (passphrase: string) => Promise<boolean>;
  onDisableE2EE: () => void;
  on2FASessionToken: (token: string) => void;
}

export const ConfiguracoesTab: React.FC<ConfiguracoesTabProps> = ({
  state,
  firebaseUser,
  cloudSyncStatus,
  e2eeUnlocked,
  isAdmin,
  onUpdateUser,
  onAddPet,
  onSelectPet,
  onDeletePet,
  onRestoreBackup,
  onSignInGoogle,
  onSignOutGoogle,
  onForceCloudSync,
  onSetupE2EE,
  onUnlockE2EE,
  onDisableE2EE,
  on2FASessionToken,
}) => {
  const [newPetName, setNewPetName] = useState('');
  const [petError, setPetError] = useState('');
  const [confirmDeletePetId, setConfirmDeletePetId] = useState<string | null>(null);
  const [emailError, setEmailError] = useState('');

  const [passphraseInput, setPassphraseInput] = useState('');
  const [e2eeMessage, setE2eeMessage] = useState('');
  const [e2eeIsError, setE2eeIsError] = useState(false);

  // Backend 2FA State
  const [setupData, setSetupData] = useState<Setup2FAResponse | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [totpVerifyInput, setTotpVerifyInput] = useState('');
  const [totpActionCode, setTotpActionCode] = useState('');
  const [totpRemaining, setTotpRemaining] = useState(getTotpSecondsRemaining());
  const [totpFeedback, setTotpFeedback] = useState('');
  const [totpIsError, setTotpIsError] = useState(false);
  const [totpBusy, setTotpBusy] = useState(false);
  const [recoveryCodesOnce, setRecoveryCodesOnce] = useState<string[] | null>(null);
  const [copiedRecovery, setCopiedRecovery] = useState(false);

  // Auth & Backup Restore feedback
  const [authError, setAuthError] = useState('');
  const [backupMessage, setBackupMessage] = useState('');
  const [backupIsError, setBackupIsError] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const subjectId = firebaseUser?.uid || 'local_preview_user';

  useEffect(() => {
    const timer = setInterval(() => {
      setTotpRemaining(getTotpSecondsRemaining());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    if (!setupData?.otpauthUri) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(setupData.otpauthUri, {
      width: 192,
      margin: 1,
      color: { dark: '#08152A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [setupData?.otpauthUri]);

  const getFirebaseIdToken = async (): Promise<string | null> => {
    if (!firebaseUser) return null;
    try {
      return await firebaseUser.getIdToken();
    } catch {
      return null;
    }
  };

  const handleStart2FASetup = async () => {
    setTotpBusy(true);
    setTotpFeedback('');
    setTotpIsError(false);
    try {
      const idToken = await getFirebaseIdToken();
      const label = state.user.email || firebaseUser?.email || state.user.displayName || 'Tutor';
      const data = await request2FASetup(label, subjectId, idToken);
      setSetupData(data);
      setRecoveryCodesOnce(null);
      setTotpVerifyInput('');
    } catch (err: unknown) {
      setTotpIsError(true);
      setTotpFeedback(err instanceof Error ? err.message : 'Falha ao iniciar configuração 2FA.');
    } finally {
      setTotpBusy(false);
    }
  };

  const handleActivate2FA = async () => {
    if (!setupData) return;
    if (!/^\d{6}$/.test(totpVerifyInput.replace(/\s+/g, ''))) {
      setTotpIsError(true);
      setTotpFeedback('Digite os 6 dígitos exibidos pelo Google Authenticator ou Authy.');
      return;
    }
    setTotpBusy(true);
    setTotpFeedback('');
    setTotpIsError(false);
    try {
      const idToken = await getFirebaseIdToken();
      const res = await activate2FAOnServer(setupData.setupToken, totpVerifyInput, subjectId, idToken);
      onUpdateUser({
        twoFactorEnabled: true,
        totpEnvelope: res.envelope,
        totpRecoveryCount: res.recoveryCount,
        totpSecret: undefined,
      });
      on2FASessionToken(res.sessionToken);
      sessionStorage.setItem('aqp_2fa_ok', '1');
      setSetupData(null);
      setTotpVerifyInput('');
      setRecoveryCodesOnce(res.recoveryCodes);
      setTotpIsError(false);
      setTotpFeedback(
        '2FA TOTP validado no servidor e ativado! Guarde os códigos de recuperação abaixo em local seguro.'
      );
    } catch (err: unknown) {
      setTotpIsError(true);
      setTotpFeedback(err instanceof Error ? err.message : 'Código TOTP inválido.');
    } finally {
      setTotpBusy(false);
    }
  };

  const handleRotate2FASecret = async () => {
    if (!state.user.totpEnvelope || !totpActionCode.trim()) {
      setTotpIsError(true);
      setTotpFeedback('Informe o código atual de 6 dígitos para rotacionar a chave secreta.');
      return;
    }
    setTotpBusy(true);
    setTotpFeedback('');
    try {
      const idToken = await getFirebaseIdToken();
      const label = state.user.email || firebaseUser?.email || state.user.displayName || 'Tutor';
      const newSetup = await rotate2FAOnServer(
        state.user.totpEnvelope,
        totpActionCode,
        label,
        subjectId,
        idToken
      );
      setSetupData(newSetup);
      setTotpActionCode('');
      setTotpIsError(false);
      setTotpFeedback('Nova chave gerada. Escaneie o QR Code e confirme o novo código de 6 dígitos.');
    } catch (err: unknown) {
      setTotpIsError(true);
      setTotpFeedback(err instanceof Error ? err.message : 'Não foi possível rotacionar a chave.');
    } finally {
      setTotpBusy(false);
    }
  };

  const handleRegenerateRecovery = async () => {
    if (!state.user.totpEnvelope || !totpActionCode.trim()) {
      setTotpIsError(true);
      setTotpFeedback('Informe o código atual de 6 dígitos para gerar novos códigos de recuperação.');
      return;
    }
    setTotpBusy(true);
    setTotpFeedback('');
    try {
      const idToken = await getFirebaseIdToken();
      const res = await regenerateRecoveryOnServer(
        state.user.totpEnvelope,
        totpActionCode,
        subjectId,
        idToken
      );
      onUpdateUser({
        totpEnvelope: res.envelope,
        totpRecoveryCount: res.recoveryCount,
      });
      setRecoveryCodesOnce(res.recoveryCodes);
      setTotpActionCode('');
      setTotpIsError(false);
      setTotpFeedback('Novos códigos de recuperação gerados. Os códigos anteriores foram invalidados.');
    } catch (err: unknown) {
      setTotpIsError(true);
      setTotpFeedback(err instanceof Error ? err.message : 'Falha ao gerar códigos de recuperação.');
    } finally {
      setTotpBusy(false);
    }
  };

  const handleDisable2FA = async () => {
    if (isAdmin) {
      setTotpIsError(true);
      setTotpFeedback(
        'Contas de administrador exigem autenticação em dois fatores obrigatória e não podem desativá-la.'
      );
      return;
    }
    if (!state.user.totpEnvelope) {
      onUpdateUser({ twoFactorEnabled: false, totpEnvelope: '', totpRecoveryCount: 0 });
      return;
    }
    if (!totpActionCode.trim()) {
      setTotpIsError(true);
      setTotpFeedback('Digite o código TOTP atual (6 dígitos) ou um código de recuperação para desativar.');
      return;
    }
    setTotpBusy(true);
    setTotpFeedback('');
    try {
      const idToken = await getFirebaseIdToken();
      await disable2FAOnServer(state.user.totpEnvelope, totpActionCode, subjectId, idToken);
      onUpdateUser({
        twoFactorEnabled: false,
        totpEnvelope: '',
        totpRecoveryCount: 0,
        totpSecret: undefined,
      });
      setTotpActionCode('');
      setRecoveryCodesOnce(null);
      setSetupData(null);
      setTotpIsError(false);
      setTotpFeedback('2FA desativado após confirmação no servidor.');
    } catch (err: unknown) {
      setTotpIsError(true);
      setTotpFeedback(err instanceof Error ? err.message : 'Código de confirmação inválido.');
    } finally {
      setTotpBusy(false);
    }
  };

  const handleCopyRecoveryCodes = async () => {
    if (!recoveryCodesOnce) return;
    try {
      await navigator.clipboard.writeText(recoveryCodesOnce.join('\n'));
      setCopiedRecovery(true);
      setTimeout(() => setCopiedRecovery(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleDownloadRecoveryCodes = () => {
    if (!recoveryCodesOnce) return;
    const content = [
      'AMOR DE QUATRO PATAS — CÓDIGOS DE RECUPERAÇÃO 2FA (USO ÚNICO)',
      `Gerado em: ${new Date().toLocaleString('pt-BR')}`,
      'Guarde em local seguro. Cada código pode ser usado apenas uma vez.',
      '',
      ...recoveryCodesOnce,
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Codigos_Recuperacao_2FA_${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleE2EESubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setE2eeIsError(false);
    if (passphraseInput.length < 6) {
      setE2eeIsError(true);
      setE2eeMessage('Use uma frase-chave com pelo menos 6 caracteres.');
      return;
    }
    if (state.user.e2eeEnabled && !e2eeUnlocked) {
      const ok = await onUnlockE2EE(passphraseInput);
      setE2eeIsError(!ok);
      setE2eeMessage(ok ? 'Cofre E2EE desbloqueado com sucesso!' : 'Frase-chave incorreta.');
    } else {
      await onSetupE2EE(passphraseInput);
      setE2eeIsError(false);
      setE2eeMessage('Criptografia Ponta a Ponta (AES-GCM-256) configurada e ativa!');
    }
    setPassphraseInput('');
  };

  const handleExportFullBackup = () => {
    const safeBackup = buildSafeExportBackup(state);
    const blob = new Blob([JSON.stringify(safeBackup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `AmorDeQuatroPatas_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setBackupIsError(false);
    setBackupMessage('Backup seguro (.JSON) exportado sem exposição de chaves secretas.');
  };

  const handleImportBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setBackupIsError(true);
      setBackupMessage('Arquivo muito grande (máximo 2 MB).');
      return;
    }
    try {
      const text = await file.text();
      const restored = parseAndValidateBackupJson(text, state);
      onRestoreBackup(restored);
      setBackupIsError(false);
      setBackupMessage(
        `Backup restaurado com sucesso: ${restored.pets.length} cão(ães) e ${restored.diary.length} registro(s) no diário.`
      );
    } catch (err: unknown) {
      setBackupIsError(true);
      setBackupMessage(err instanceof Error ? err.message : 'Arquivo de backup inválido.');
    }
  };

  const handleExportAllCalendar = () => {
    const today = new Date().toISOString().slice(0, 10);
    const events = [
      ...state.vaccines.map((v) => ({
        id: v.id,
        title: `Vacina: ${v.name}`,
        description: `${v.dose} — ${v.vetName}`,
        dateStr: v.nextDueDate,
        timeStr: '10:00',
      })),
      ...state.routines.map((r) => ({
        id: r.id,
        title: `Rotina: ${r.title}`,
        description: r.category,
        dateStr: today,
        timeStr: r.time,
      })),
    ];
    downloadIcsFile('Agenda_Completa_AmorDeQuatroPatas.ics', events);
  };

  return (
    <div className="space-y-6">
      {/* User Profile */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Perfil do Tutor &amp; Preferências
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Gerencie suas informações, contato veterinário de emergência e múltiplos cães.
            </p>
          </div>
          <PWAInstallButton />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Nome do Tutor
            </label>
            <input
              type="text"
              maxLength={100}
              value={state.user.displayName}
              onChange={(e) => onUpdateUser({ displayName: e.target.value })}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3.5 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              E-mail para relatórios e compartilhamento
            </label>
            <input
              type="email"
              maxLength={160}
              value={state.user.email}
              onChange={(e) => {
                const val = e.target.value;
                onUpdateUser({ email: val });
                if (val.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim())) {
                  setEmailError('Formato de e-mail inválido.');
                } else {
                  setEmailError('');
                }
              }}
              placeholder="tutor@exemplo.com"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3.5 py-2 text-sm text-slate-900 dark:text-white"
            />
            {emailError && <p className="mt-1 text-xs text-red-500">{emailError}</p>}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Telefone do Tutor
            </label>
            <input
              type="tel"
              maxLength={40}
              value={state.user.phone}
              onChange={(e) => onUpdateUser({ phone: e.target.value })}
              placeholder="(11) 99999-9999"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3.5 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Contato do Veterinário / Clínica 24h
            </label>
            <input
              type="text"
              maxLength={240}
              value={state.user.vetContact}
              onChange={(e) => onUpdateUser({ vetContact: e.target.value })}
              placeholder="Dra. Ana — (11) 3333-4444"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3.5 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>
        </div>

        {/* Theme Mode */}
        <div className="mt-5 pt-5 border-t border-slate-100 dark:border-[#1F3A5F]">
          <div className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
            Aparência (Modo Escuro Automático do Sistema &amp; Nativo)
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            {(
              [
                { id: 'system', label: 'Automático', icon: Monitor },
                { id: 'dark', label: 'Escuro Nativo', icon: Moon },
                { id: 'light', label: 'Claro', icon: Sun },
              ] as Array<{ id: ThemeMode; label: string; icon: React.ComponentType<{ className?: string }> }>
            ).map((opt) => {
              const Icon = opt.icon;
              const active = state.user.themeMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateUser({ themeMode: opt.id })}
                  className={`min-h-[44px] flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs sm:text-sm font-medium transition ${
                    active
                      ? 'border-[#D4AF37] bg-[#D4AF37] text-[#08152A] font-semibold'
                      : 'border-slate-300 dark:border-[#2A4A75] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1A3354]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Multi-pet Management */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm">
        <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          Meus Cães ({state.pets.length})
        </h3>
        <div className="mt-3 flex gap-2">
          <input
            type="text"
            maxLength={80}
            value={newPetName}
            onChange={(e) => {
              setNewPetName(e.target.value);
              if (petError) setPetError('');
            }}
            placeholder="Adicionar outro cão (ex: Luna)"
            className="flex-1 min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3.5 py-2 text-sm text-slate-900 dark:text-white"
          />
          <button
            type="button"
            onClick={() => {
              if (!newPetName.trim()) {
                setPetError('Informe o nome do cão antes de adicionar.');
                return;
              }
              setPetError('');
              onAddPet(newPetName.trim());
              setNewPetName('');
            }}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-4 py-2 text-sm font-semibold text-[#08152A] whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Adicionar</span>
          </button>
        </div>
        {petError && <p className="mt-1.5 text-xs text-red-500">{petError}</p>}

        <div className="mt-3 space-y-2">
          {state.pets.map((p: PetProfile) => (
            <div
              key={p.id}
              className={`rounded-xl border p-3 flex items-center justify-between gap-3 ${
                p.id === state.activePetId
                  ? 'border-[#D4AF37] bg-[#D4AF37]/10'
                  : 'border-slate-200 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830]'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectPet(p.id)}
                className="flex-1 text-left"
              >
                <div className="font-semibold text-sm text-slate-900 dark:text-white">
                  {p.name} {p.id === state.activePetId ? '(Ativo)' : ''}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {p.weightKg} kg · {p.ageYears} anos
                </div>
              </button>
              {state.pets.length > 1 &&
                (confirmDeletePetId === p.id ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onDeletePet(p.id);
                        setConfirmDeletePetId(null);
                      }}
                      className="min-h-[36px] rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white"
                    >
                      Confirmar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeletePetId(null)}
                      className="min-h-[36px] rounded-lg border border-slate-300 dark:border-[#2A4A75] px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeletePetId(p.id)}
                    aria-label={`Remover ${p.name}`}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-500"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                ))}
            </div>
          ))}
        </div>
      </section>

      {/* Cloud Sync + Security (E2EE & 2FA) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Cloud Sync */}
        <section className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Cloud className="w-5 h-5 text-[#B88E14] dark:text-[#FFD966]" />
              <span>Sincronização em Nuvem Multi-Dispositivos</span>
            </h3>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Conecte sua conta Google para sincronizar em tempo real entre smartphone, tablet e computador com cache offline automático.
          </p>

          {firebaseUser ? (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  Conectado como {firebaseUser.displayName || firebaseUser.email}
                </div>
                {isAdmin && (
                  <span className="text-[11px] font-semibold text-[#9A7409] dark:text-[#FFD966]">
                    Perfil Administrador
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300">
                Estado da nuvem: <strong>{cloudSyncStatus === 'synced' ? 'Sincronizado em tempo real' : cloudSyncStatus}</strong>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onForceCloudSync}
                  className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-3.5 py-2 text-xs font-semibold text-[#08152A]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Sincronizar Agora</span>
                </button>
                <button
                  type="button"
                  onClick={onSignOutGoogle}
                  className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-[#2A4A75] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Desconectar</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                onClick={async () => {
                  setAuthError('');
                  try {
                    await onSignInGoogle();
                  } catch (err: unknown) {
                    setAuthError(
                      err instanceof Error ? err.message : 'Falha ao conectar com o Google.'
                    );
                  }
                }}
                className="min-h-[44px] inline-flex items-center gap-3 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 shadow-sm hover:bg-slate-50 transition"
              >
                <svg className="w-4 h-4" viewBox="0 0 48 48" aria-hidden="true">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                </svg>
                <span>Entrar com Google para Sincronizar</span>
              </button>
              {authError && <p className="text-xs text-red-500">{authError}</p>}
            </div>
          )}

          {/* E2EE Box */}
          <div className="pt-4 border-t border-slate-100 dark:border-[#1F3A5F] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                {state.user.e2eeEnabled ? (
                  e2eeUnlocked ? <Unlock className="w-4 h-4 text-emerald-500" /> : <Lock className="w-4 h-4 text-amber-500" />
                ) : (
                  <ShieldCheck className="w-4 h-4 text-[#B88E14] dark:text-[#FFD966]" />
                )}
                <span>Criptografia Ponta a Ponta (AES-GCM-256)</span>
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {state.user.e2eeEnabled
                ? e2eeUnlocked
                  ? 'Cofre E2EE ativo e desbloqueado nesta sessão. Seus registros são cifrados antes de sair do aparelho.'
                  : 'Cofre E2EE bloqueado. Digite sua frase-chave para decifrar os registros na nuvem.'
                : 'Defina uma frase-chave pessoal para cifrar dados sensíveis antes da sincronização em nuvem.'}
            </p>
            <form onSubmit={handleE2EESubmit} className="flex gap-2">
              <input
                type="password"
                value={passphraseInput}
                onChange={(e) => setPassphraseInput(e.target.value)}
                placeholder={state.user.e2eeEnabled && !e2eeUnlocked ? 'Digite sua frase-chave' : 'Nova frase-chave E2EE'}
                className="flex-1 min-h-[42px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                className="min-h-[42px] rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#08152A] whitespace-nowrap"
              >
                {state.user.e2eeEnabled && !e2eeUnlocked ? 'Desbloquear' : 'Ativar E2EE'}
              </button>
            </form>
            {state.user.e2eeEnabled && (
              <button
                type="button"
                onClick={onDisableE2EE}
                className="text-xs text-slate-500 hover:text-red-500 underline"
              >
                Desativar frase-chave personalizada
              </button>
            )}
            {e2eeMessage && (
              <p className={`text-xs ${e2eeIsError ? 'text-red-500' : 'text-emerald-600 dark:text-emerald-400'}`}>
                {e2eeMessage}
              </p>
            )}
          </div>
        </section>

        {/* Two-Factor Authentication (2FA TOTP) + Backup & Restore */}
        <section className="rounded-2xl border border-slate-200 dark:border-[#1F3A5F] bg-white dark:bg-[#122845] p-6 shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-[#B88E14] dark:text-[#FFD966]" />
              <span>Autenticação de Dois Fatores (2FA TOTP)</span>
            </h3>
            {isAdmin && (
              <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 whitespace-nowrap">
                Obrigatório (Admin)
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Validação criptográfica no servidor compatível com Google Authenticator, Authy, 1Password e Microsoft Authenticator. Inclui códigos de recuperação de uso único e proteção contra força bruta.
          </p>

          {isAdmin && !state.user.twoFactorEnabled && (
            <div className="rounded-xl border border-amber-400/50 bg-amber-500/10 p-3 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Sua conta possui privilégios de administrador. Conclua a ativação do 2FA abaixo para proteger o acesso administrativo.
              </span>
            </div>
          )}

          {setupData ? (
            <div className="rounded-xl border border-[#D4AF37]/50 bg-slate-50 dark:bg-[#0A1830] p-4 space-y-3">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-200">
                1. Escaneie o QR Code no Google Authenticator / Authy ou copie a chave manual:
              </div>
              {qrDataUrl && (
                <div className="flex justify-center">
                  <img
                    src={qrDataUrl}
                    alt="QR Code para configuração de autenticação em dois fatores"
                    className="w-40 h-40 rounded-xl bg-white p-2 border border-slate-200"
                  />
                </div>
              )}
              <div className="rounded-lg bg-white dark:bg-[#122845] border border-slate-200 dark:border-[#1F3A5F] p-2.5 font-mono-num text-xs break-all select-all text-slate-900 dark:text-[#FFD966]">
                {setupData.secret}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <a
                  href={setupData.otpauthUri}
                  className="underline text-[#9A7409] dark:text-[#FFD966]"
                >
                  Abrir direto no aplicativo autenticador
                </a>
                <span className="font-mono-num">Janela TOTP: {totpRemaining}s</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={totpVerifyInput}
                  onChange={(e) => setTotpVerifyInput(e.target.value)}
                  placeholder="Código de 6 dígitos"
                  className="flex-1 min-h-[42px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-white dark:bg-[#122845] px-3 py-2 text-sm font-mono-num text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  disabled={totpBusy}
                  onClick={handleActivate2FA}
                  className="min-h-[42px] rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#08152A] disabled:opacity-50 whitespace-nowrap"
                >
                  {totpBusy ? 'Validando...' : 'Confirmar 2FA'}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSetupData(null)}
                className="text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white underline"
              >
                Cancelar configuração
              </button>
            </div>
          ) : state.user.twoFactorEnabled ? (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                  <Smartphone className="w-4 h-4" />
                  <span>2FA Ativo e Validado no Servidor</span>
                </div>
                <span className="text-[11px] font-mono-num text-slate-600 dark:text-slate-300">
                  Códigos rest.: {state.user.totpRecoveryCount ?? 0}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                A chave secreta permanece cifrada no servidor e nunca é exposta após a ativação.
              </p>
              <input
                type="text"
                maxLength={12}
                value={totpActionCode}
                onChange={(e) => setTotpActionCode(e.target.value)}
                placeholder="Informe o código TOTP atual (6 dígitos) para alterar"
                className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-white dark:bg-[#0A1830] px-3 py-1.5 text-xs font-mono-num text-slate-900 dark:text-white"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={totpBusy}
                  onClick={handleRotate2FASecret}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/50 bg-[#D4AF37]/15 px-3 py-1.5 text-xs font-semibold text-[#9A7409] dark:text-[#FFD966] hover:bg-[#D4AF37]/25"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Rotacionar Chave</span>
                </button>
                <button
                  type="button"
                  disabled={totpBusy}
                  onClick={handleRegenerateRecovery}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#2A4A75] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1A3354]"
                >
                  <span>Gerar Novos Códigos</span>
                </button>
                {!isAdmin && (
                  <button
                    type="button"
                    disabled={totpBusy}
                    onClick={handleDisable2FA}
                    className="min-h-[38px] rounded-lg border border-red-400/50 px-3 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10"
                  >
                    Desativar 2FA
                  </button>
                )}
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={totpBusy}
              onClick={handleStart2FASetup}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#08152A] hover:brightness-105 transition"
            >
              <KeyRound className="w-4 h-4" />
              <span>{totpBusy ? 'Gerando chave...' : 'Configurar 2FA com QR Code'}</span>
            </button>
          )}

          {recoveryCodesOnce && recoveryCodesOnce.length > 0 && (
            <div className="rounded-xl border border-amber-400/50 bg-amber-500/10 p-4 space-y-2.5">
              <div className="text-xs font-bold text-amber-800 dark:text-amber-200">
                Códigos de Recuperação (exibição única — guarde agora):
              </div>
              <div className="grid grid-cols-2 gap-1.5 font-mono-num text-xs text-slate-900 dark:text-white">
                {recoveryCodesOnce.map((code) => (
                  <div
                    key={code}
                    className="rounded-lg border border-slate-200 dark:border-[#2A4A75] bg-white dark:bg-[#0A1830] px-2.5 py-1.5 text-center"
                  >
                    {code}
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleCopyRecoveryCodes}
                  className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#2A4A75] bg-white dark:bg-[#122845] px-3 py-1 text-xs font-medium text-slate-800 dark:text-slate-100"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedRecovery ? 'Copiado!' : 'Copiar Códigos'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadRecoveryCodes}
                  className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-1 text-xs font-semibold text-[#08152A]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Baixar Códigos (.TXT)</span>
                </button>
              </div>
            </div>
          )}

          {totpFeedback && (
            <p
              className={`text-xs ${
                totpIsError ? 'text-red-500 font-medium' : 'text-[#9A7409] dark:text-[#FFD966]'
              }`}
            >
              {totpFeedback}
            </p>
          )}

          {/* Backup, Restore & Calendar Export */}
          <div className="pt-4 border-t border-slate-100 dark:border-[#1F3A5F] space-y-2.5">
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              Backup, Restauração &amp; Calendário Externo
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleExportFullBackup}
                className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-[#2A4A75] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1A3354]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Backup Completo (.JSON)</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-[#2A4A75] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1A3354]"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Restaurar Backup (.JSON)</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleImportBackupFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={handleExportAllCalendar}
                className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-3.5 py-2 text-xs font-medium text-[#9A7409] dark:text-[#FFD966] hover:bg-[#D4AF37]/20"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Agenda Geral (.ICS)</span>
              </button>
            </div>
            {backupMessage && (
              <p
                className={`text-xs ${
                  backupIsError ? 'text-red-500 font-medium' : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {backupMessage}
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
