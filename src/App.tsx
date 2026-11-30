import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { Bell, Share2, ShieldAlert } from 'lucide-react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  onSnapshot,
  type DocumentData,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  logoutUser,
  OperationType,
  signInWithGoogle,
  testConnection,
} from './firebase';
import type {
  AppState,
  CustomReminderType,
  DiaryEntry,
  DogBreed,
  GeofenceReminder,
  PetProfile,
  RoutineTask,
  TabId,
  UserProfile,
  VaccineRecord,
} from './types';
import { findBreedById } from './data/brazilBreeds';
import {
  getDefaultState,
  loadAlertsFeed,
  loadLocalState,
  saveAlertsFeed,
  saveLocalState,
  type AlertFeedItem,
} from './utils/storage';
import {
  addVaccineInState,
  createBrowserFirestoreAdapter,
  createPetInState,
  deletePetInState,
  LOCKED_NOTES_PLACEHOLDER,
  pruneLocalOrphanRecords,
  syncStateToFirestore,
  verifyAndRepairFirestoreIntegrity,
} from './utils/cloudSync';
import {
  createKeyVerifier,
  decryptText,
  deriveEncryptionKey,
  generateSalt,
  isEncryptedPayload,
  verifyKeyWithToken,
} from './utils/crypto';
import { findTriggeredGeofences } from './utils/geolocation';
import {
  findDueRoutineReminders,
  inferReminderType,
  loadNotifiedRoutineKeys,
  saveNotifiedRoutineKeys,
  sendPushNotification,
} from './utils/notifications';
import { fetchServerSessionRole, verify2FAOnServer } from './utils/totp';
import { TabIcon } from './components/TabIcons';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator, useOnlineStatus } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ShareModal } from './components/ShareModal';
import { PainelTab } from './components/tabs/PainelTab';
import { RacasTab } from './components/tabs/RacasTab';
import { ExercicioTab, NutricaoTab, PesoTab, ReceitasTab } from './components/tabs/CalculadorasTabs';
import { ColunaTab, ForcaTab, VacinasTab } from './components/tabs/SaudeEstruturaTabs';
import { DiarioTab, RelatorioTab, RotinaTab } from './components/tabs/RotinaRelatorioTabs';
import { AlertasTab } from './components/tabs/AlertasTab';
import { IaTab } from './components/tabs/IaTab';
import { BibliotecaTab } from './components/tabs/BibliotecaTab';
import { ConfiguracoesTab } from './components/tabs/ConfiguracoesTab';

interface NavTabDef {
  id: TabId;
  label: string;
}

const NAV_TABS: NavTabDef[] = [
  { id: 'painel', label: 'Painel' },
  { id: 'racas', label: 'Raças' },
  { id: 'exercicio', label: 'Exercício' },
  { id: 'nutricao', label: 'Nutrição' },
  { id: 'receitas', label: 'Receitas' },
  { id: 'peso', label: 'Peso & IMC' },
  { id: 'coluna', label: 'Coluna' },
  { id: 'forca', label: 'Força' },
  { id: 'vacinas', label: 'Vacinas' },
  { id: 'rotina', label: 'Rotina' },
  { id: 'relatorio', label: 'Relatório' },
  { id: 'alertas', label: 'Alertas' },
  { id: 'ia', label: 'IA' },
  { id: 'diario', label: 'Diário' },
  { id: 'literatura', label: 'Biblioteca Científica' },
  { id: 'configuracoes', label: 'Configurações' },
];

export default function App() {
  const [state, setState] = useState<AppState>(() => getDefaultState());
  const [hydrated, setHydrated] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('painel');
  const [shareOpen, setShareOpen] = useState(false);

  const isOnline = useOnlineStatus();
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<
    'idle' | 'syncing' | 'synced' | 'offline' | 'error'
  >('idle');
  const [fatalSyncError, setFatalSyncError] = useState<Error | null>(null);

  const firestoreAdapter = useMemo(
    () => createBrowserFirestoreAdapter(db, handleFirestoreError),
    []
  );
  const stateRef = useRef(state);
  stateRef.current = state;
  const integrityCheckedUidRef = useRef<string | null>(null);

  // E2EE key and raw cloud snapshot cache kept strictly in memory
  const e2eeKeyRef = useRef<CryptoKey | null>(null);
  const [e2eeUnlocked, setE2eeUnlocked] = useState(false);
  const rawCloudPetsRef = useRef<Array<{ id: string; data: DocumentData }>>([]);
  const rawCloudRecordsRef = useRef<Array<{ id: string; data: DocumentData }>>([]);

  // 2FA challenge modal and in-memory session token
  const twoFactorTokenRef = useRef<string | null>(null);
  const [twoFactorPromptOpen, setTwoFactorPromptOpen] = useState(false);
  const [twoFactorCodeInput, setTwoFactorCodeInput] = useState('');
  const [twoFactorError, setTwoFactorError] = useState('');
  const [twoFactorVerifying, setTwoFactorVerifying] = useState(false);

  // Geolocation & Alerts
  const [gpsTracking, setGpsTracking] = useState(false);
  const [currentCoords, setCurrentCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [alertsFeed, setAlertsFeed] = useState<AlertFeedItem[]>(() => loadAlertsFeed());
  const locationsRef = useRef(state.locations);
  locationsRef.current = state.locations;
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((curr) => (curr === msg ? null : curr)), 3500);
  }, []);

  const pushAlert = useCallback((title: string, body: string) => {
    setAlertsFeed((prev) => {
      const next: AlertFeedItem[] = [
        {
          id: `al_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          title,
          body,
          time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
        },
        ...prev.slice(0, 19),
      ];
      saveAlertsFeed(next);
      return next;
    });
  }, []);

  // 1. Hydrate local IndexedDB / localStorage on startup + prune local orphan records + test Firestore connectivity
  useEffect(() => {
    let mounted = true;
    loadLocalState().then((saved) => {
      if (mounted && saved) {
        const { cleanedState } = pruneLocalOrphanRecords(saved);
        setState(cleanedState);
        if (cleanedState.user.twoFactorEnabled && !sessionStorage.getItem('aqp_2fa_ok')) {
          setTwoFactorPromptOpen(true);
        }
      }
      if (mounted) setHydrated(true);
    });
    testConnection();
    return () => {
      mounted = false;
    };
  }, []);

  // 2. Persist state locally whenever it changes after hydration
  useEffect(() => {
    if (!hydrated) return;
    saveLocalState(state);
  }, [state, hydrated]);

  // 3. Automatic System Dark Mode + manual Dark/Light toggle
  useEffect(() => {
    const mode = state.user.themeMode;
    localStorage.setItem('aqp_theme_mode', mode);

    const applyTheme = () => {
      const prefersDark =
        window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      const shouldUseDark = mode === 'dark' || (mode === 'system' && prefersDark);
      document.documentElement.classList.toggle('dark', shouldUseDark);
    };

    applyTheme();
    if (mode === 'system' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', applyTheme);
      return () => mq.removeEventListener('change', applyTheme);
    }
  }, [state.user.themeMode]);

  // 4. Periodic Push Reminder checker
  useEffect(() => {
    if (!state.user.notificationsEnabled) return;
    const checkReminder = () => {
      const lastMs = Date.parse(state.user.lastDataUpdateAt || '');
      const intervalMs = (state.user.reminderIntervalHours || 24) * 3600_000;
      if (!lastMs || Date.now() - lastMs >= intervalMs) {
        const title = 'Lembrete — Amor de Quatro Patas';
        const body = 'Atualize o peso, a rotina diária e os cuidados do seu cão.';
        sendPushNotification(title, body, 'aqp-periodic');
        pushAlert(title, body);
      }
    };
    const timer = setInterval(checkReminder, 60_000);
    return () => clearInterval(timer);
  }, [
    state.user.notificationsEnabled,
    state.user.lastDataUpdateAt,
    state.user.reminderIntervalHours,
    pushAlert,
  ]);

  // 4b. Custom Routine Reminder Scheduler (Hora da Ração, Passeio, Medicação via Notification API)
  useEffect(() => {
    if (!hydrated) return;
    const checkRoutineReminders = () => {
      const current = stateRef.current;
      const notifiedKeys = loadNotifiedRoutineKeys();
      const dueList = findDueRoutineReminders(
        current.routines,
        current.pets,
        new Date(),
        notifiedKeys
      );
      if (dueList.length === 0) return;

      dueList.forEach((due) => {
        notifiedKeys.add(due.dedupeKey);
        void sendPushNotification(due.title, due.body, `routine_${due.task.id}`);
        pushAlert(due.title, due.body);
        showToast(due.title);
      });
      saveNotifiedRoutineKeys(notifiedKeys);
    };

    checkRoutineReminders();
    const timer = setInterval(checkRoutineReminders, 15_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkRoutineReminders();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [hydrated, pushAlert, showToast]);

  // 5. Geolocation proximity watcher (uses locationsRef to avoid restarting watch on lastTriggeredAt updates)
  useEffect(() => {
    if (!gpsTracking || !navigator.geolocation) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setCurrentCoords({ lat: latitude, lon: longitude });

        const matches = findTriggeredGeofences(latitude, longitude, locationsRef.current);
        if (matches.length > 0) {
          const nowIso = new Date().toISOString();
          setState((prev) => ({
            ...prev,
            locations: prev.locations.map((loc) =>
              matches.some((m) => m.reminder.id === loc.id)
                ? { ...loc, lastTriggeredAt: nowIso }
                : loc
            ),
          }));

          matches.forEach(({ reminder, distanceMeters }) => {
            const title = `Você está perto de: ${reminder.placeName} (${distanceMeters}m)`;
            const body = `Pendência: ${reminder.pendingTask}`;
            sendPushNotification(title, body, `geo_${reminder.id}`);
            pushAlert(title, body);
            showToast(`${reminder.placeName}: ${reminder.pendingTask}`);
          });
        }
      },
      () => {
        showToast('Não foi possível acessar a localização do dispositivo.');
        setGpsTracking(false);
      },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 10000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [gpsTracking, pushAlert, showToast]);

  // Helper to apply raw cloud snapshots with current E2EE key and reject orphan records
  const applyCloudSnapshots = useCallback(async () => {
    const rawPets = rawCloudPetsRef.current;
    const cloudPetIds = new Set(rawPets.map((item) => item.id));

    if (rawPets.length > 0) {
      const cloudPets: PetProfile[] = [];
      for (const item of rawPets) {
        const p = item.data;
        let notes = (p.encryptedNotes as string) || '';
        if (isEncryptedPayload(notes)) {
          if (e2eeKeyRef.current) {
            try {
              notes = await decryptText(notes, e2eeKeyRef.current);
            } catch {
              notes = LOCKED_NOTES_PLACEHOLDER;
            }
          } else {
            notes = LOCKED_NOTES_PLACEHOLDER;
          }
        }
        cloudPets.push({
          id: item.id,
          name: p.name,
          breedId: p.breedId,
          weightKg: p.weightKg,
          ageYears: p.ageYears,
          size: p.size,
          activityLevel: p.activityLevel,
          neutered: Boolean(p.neutered),
          notes,
          updatedAt: new Date().toISOString(),
        });
      }
      setState((prev) => ({
        ...prev,
        pets: cloudPets,
        activePetId: cloudPets.some((x) => x.id === prev.activePetId)
          ? prev.activePetId
          : cloudPets[0].id,
      }));
    }

    const rawRecords = rawCloudRecordsRef.current;
    if (rawRecords.length > 0) {
      const diary: DiaryEntry[] = [];
      const vaccines: VaccineRecord[] = [];
      const routines: RoutineTask[] = [];
      const locations: GeofenceReminder[] = [];

      for (const item of rawRecords) {
        const r = item.data;
        if (cloudPetIds.size > 0 && !cloudPetIds.has(String(r.petId || ''))) {
          continue;
        }
        let rawStr = r.encryptedPayload as string;
        if (isEncryptedPayload(rawStr)) {
          if (!e2eeKeyRef.current) continue;
          try {
            rawStr = await decryptText(rawStr, e2eeKeyRef.current);
          } catch {
            continue;
          }
        }
        try {
          const parsed = JSON.parse(rawStr);
          if (r.type === 'diary') diary.push(parsed as DiaryEntry);
          else if (r.type === 'vaccine') vaccines.push(parsed as VaccineRecord);
          else if (r.type === 'routine') routines.push(parsed as RoutineTask);
          else if (r.type === 'location') locations.push(parsed as GeofenceReminder);
        } catch {
          // Ignore malformed record
        }
      }

      setState((prev) => ({
        ...prev,
        diary: diary.length > 0 ? diary : prev.diary,
        vaccines: vaccines.length > 0 ? vaccines : prev.vaccines,
        routines: routines.length > 0 ? routines : prev.routines,
        locations: locations.length > 0 ? locations : prev.locations,
      }));
    }
  }, []);

  // 6. Firebase Auth + Firestore real-time cloud synchronization
  const syncStateToCloud = useCallback(
    async (targetState: AppState, user: FirebaseUser) => {
      if (!user.emailVerified) return;
      setCloudSyncStatus('syncing');
      try {
        await syncStateToFirestore(
          firestoreAdapter,
          targetState,
          {
            uid: user.uid,
            email: user.email,
            displayName: user.displayName,
            emailVerified: user.emailVerified,
          },
          e2eeKeyRef.current
        );
        setCloudSyncStatus('synced');
      } catch (err) {
        setCloudSyncStatus('error');
        if (err instanceof Error && err.message.startsWith('{"error":')) {
          throw err;
        }
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
      }
    },
    [firestoreAdapter]
  );

  // 7. Startup Firestore Integrity Verification: checks & removes orphan records and repairs sync inconsistencies
  useEffect(() => {
    if (!hydrated || !isOnline || !firebaseUser || !firebaseUser.emailVerified) {
      return;
    }
    if (integrityCheckedUidRef.current === firebaseUser.uid) {
      return;
    }

    let active = true;
    integrityCheckedUidRef.current = firebaseUser.uid;

    verifyAndRepairFirestoreIntegrity(
      firestoreAdapter,
      firebaseUser.uid,
      stateRef.current,
      e2eeKeyRef.current
    )
      .then(({ report, repairedLocalState }) => {
        if (!active) return;
        if (report.removedLocalOrphanIds.length > 0 || report.repairedActivePetId) {
          setState(repairedLocalState);
        }
        if (!report.healthy) {
          const totalFixed =
            report.removedCloudOrphanIds.length +
            report.removedLocalOrphanIds.length +
            report.repairedMissingCloudPetIds.length +
            report.repairedMissingCloudRecordIds.length;
          if (totalFixed > 0) {
            showToast(
              `Integridade verificada: ${report.removedCloudOrphanIds.length} órfão(s) removido(s) e ${
                report.repairedMissingCloudPetIds.length + report.repairedMissingCloudRecordIds.length
              } inconsistência(s) reparada(s) no Firestore.`
            );
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        setCloudSyncStatus('error');
        setFatalSyncError(err instanceof Error ? err : new Error(String(err)));
      });

    return () => {
      active = false;
    };
  }, [hydrated, isOnline, firebaseUser, firestoreAdapter, showToast]);

  useEffect(() => {
    let unsubUser: (() => void) | undefined;
    let unsubPrivate: (() => void) | undefined;
    let unsubPets: (() => void) | undefined;
    let unsubRecords: (() => void) | undefined;

    const cleanupSubs = () => {
      unsubUser?.();
      unsubPrivate?.();
      unsubPets?.();
      unsubRecords?.();
      unsubUser = undefined;
      unsubPrivate = undefined;
      unsubPets = undefined;
      unsubRecords = undefined;
    };

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      cleanupSubs();
      setFirebaseUser(user);
      if (!user) {
        setIsAdmin(false);
        setCloudSyncStatus(isOnline ? 'idle' : 'offline');
        return;
      }

      const uid = user.uid;
      setCloudSyncStatus('syncing');

      // Resolve authoritative role strictly from backend
      user
        .getIdToken()
        .then((idToken) => fetchServerSessionRole(idToken))
        .then((session) => {
          setIsAdmin(session.role === 'admin');
        })
        .catch(() => {
          setIsAdmin(false);
        });

      const handleSnapshotErr = (err: unknown, op: OperationType, path: string) => {
        setCloudSyncStatus('error');
        try {
          handleFirestoreError(err, op, path);
        } catch (wrapped) {
          setFatalSyncError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      };

      unsubUser = onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          if (snap.exists()) {
            const d = snap.data();
            const twoFa = Boolean(d.twoFactorEnabled);
            setState((prev) => ({
              ...prev,
              user: {
                ...prev.user,
                displayName: d.displayName || prev.user.displayName,
                themeMode: d.themeMode || prev.user.themeMode,
                twoFactorEnabled: twoFa,
                e2eeSalt: d.e2eeSalt || prev.user.e2eeSalt,
                e2eeVerifier: d.e2eeVerifier || prev.user.e2eeVerifier,
                e2eeEnabled: Boolean(d.e2eeVerifier),
                notificationsEnabled: Boolean(d.notificationsEnabled),
                reminderIntervalHours: d.reminderIntervalHours || prev.user.reminderIntervalHours,
              },
            }));
            if (twoFa && !sessionStorage.getItem('aqp_2fa_ok')) {
              setTwoFactorPromptOpen(true);
            }
          }
          setCloudSyncStatus('synced');
        },
        (error) => handleSnapshotErr(error, OperationType.GET, `users/${uid}`)
      );

      unsubPrivate = onSnapshot(
        doc(db, 'users', uid, 'private', 'profile'),
        (snap) => {
          if (snap.exists()) {
            const d = snap.data();
            const cloudEnvelope =
              typeof d.totpSecretEncrypted === 'string' &&
              d.totpSecretEncrypted.startsWith('AQP2FAv1:')
                ? d.totpSecretEncrypted
                : '';
            setState((prev) => ({
              ...prev,
              user: {
                ...prev.user,
                email: d.email || prev.user.email,
                phone: typeof d.phone === 'string' ? d.phone : prev.user.phone,
                vetContact: typeof d.vetContact === 'string' ? d.vetContact : prev.user.vetContact,
                totpEnvelope: cloudEnvelope || prev.user.totpEnvelope,
              },
            }));
          }
        },
        (error) => handleSnapshotErr(error, OperationType.GET, `users/${uid}/private/profile`)
      );

      unsubPets = onSnapshot(
        collection(db, 'users', uid, 'pets'),
        async (snapshot) => {
          if (snapshot.empty) return;
          rawCloudPetsRef.current = snapshot.docs.map((d) => ({ id: d.id, data: d.data() }));
          await applyCloudSnapshots();
        },
        (error) => handleSnapshotErr(error, OperationType.LIST, `users/${uid}/pets`)
      );

      unsubRecords = onSnapshot(
        collection(db, 'users', uid, 'records'),
        async (snapshot) => {
          if (snapshot.empty) return;
          rawCloudRecordsRef.current = snapshot.docs.map((d) => ({ id: d.id, data: d.data() }));
          await applyCloudSnapshots();
        },
        (error) => handleSnapshotErr(error, OperationType.LIST, `users/${uid}/records`)
      );
    });

    return () => {
      cleanupSubs();
      unsubAuth();
    };
  }, [isOnline, applyCloudSnapshots]);

  // Derived active pet and breed
  const activePet = useMemo(
    () => state.pets.find((p) => p.id === state.activePetId) || state.pets[0],
    [state.pets, state.activePetId]
  );
  const activeBreed = useMemo(() => findBreedById(activePet.breedId), [activePet.breedId]);

  const activeDiary = useMemo(
    () => state.diary.filter((d) => d.petId === activePet.id),
    [state.diary, activePet.id]
  );
  const activeVaccines = useMemo(
    () => state.vaccines.filter((v) => v.petId === activePet.id),
    [state.vaccines, activePet.id]
  );
  const activeRoutines = useMemo(
    () => state.routines.filter((r) => r.petId === activePet.id),
    [state.routines, activePet.id]
  );
  const activeLocations = useMemo(
    () => state.locations.filter((l) => l.petId === activePet.id),
    [state.locations, activePet.id]
  );

  // State updaters
  const touchUpdated = (prev: AppState): UserProfile => ({
    ...prev.user,
    lastDataUpdateAt: new Date().toISOString(),
  });

  const handleUpdateUser = (patch: Partial<UserProfile>) => {
    setState((prev) => ({
      ...prev,
      user: { ...prev.user, ...patch, lastDataUpdateAt: new Date().toISOString() },
    }));
  };

  const handleUpdatePet = (patch: Partial<PetProfile>) => {
    setState((prev) => ({
      ...prev,
      user: touchUpdated(prev),
      pets: prev.pets.map((p) =>
        p.id === activePet.id
          ? { ...p, ...patch, updatedAt: new Date().toISOString() }
          : p
      ),
    }));
  };

  const handleSelectBreedForPet = (breed: DogBreed) => {
    handleUpdatePet({ breedId: breed.id, size: breed.size });
    showToast(`Raça "${breed.name}" aplicada ao perfil de ${activePet.name}!`);
    setActiveTab('painel');
  };

  const handleAddPet = (name: string) => {
    setState((prev) => createPetInState(prev, { name }).nextState);
    showToast(`${name} adicionado aos seus perfis!`);
  };

  const handleDeletePet = (petId: string) => {
    const nextState = deletePetInState(stateRef.current, petId);
    setState(nextState);
    if (firebaseUser && isOnline) {
      void syncStateToCloud(nextState, firebaseUser);
    }
    showToast('Perfil do cão e registros vinculados removidos.');
  };

  const handleRestoreBackup = (restored: AppState) => {
    setState(restored);
    showToast('Backup restaurado com sucesso!');
  };

  const handleLogWeight = (weightKg: number, note?: string) => {
    const entry: DiaryEntry = {
      id: `diary_${Date.now()}`,
      petId: activePet.id,
      date: new Date().toISOString().slice(0, 10),
      category: 'peso',
      title: `Pesagem registrada: ${weightKg} kg`,
      notes: note || `Atualização periódica de peso de ${activePet.name}.`,
      weightKg,
      encrypted: state.user.e2eeEnabled,
    };
    setState((prev) => ({
      ...prev,
      user: touchUpdated(prev),
      pets: prev.pets.map((p) =>
        p.id === activePet.id
          ? { ...p, weightKg, updatedAt: new Date().toISOString() }
          : p
      ),
      diary: [entry, ...prev.diary],
    }));
    showToast(`Peso de ${weightKg} kg salvo no histórico!`);
  };

  const handleAddDiaryEntry = (entry: Omit<DiaryEntry, 'id' | 'petId'>) => {
    const newEntry: DiaryEntry = {
      ...entry,
      id: `diary_${Date.now()}`,
      petId: activePet.id,
    };
    setState((prev) => ({
      ...prev,
      user: touchUpdated(prev),
      diary: [newEntry, ...prev.diary],
    }));
    showToast('Registro salvo no diário!');
  };

  const handleDeleteDiaryEntry = (id: string) => {
    setState((prev) => ({
      ...prev,
      diary: prev.diary.filter((d) => d.id !== id),
    }));
  };

  const handleAddVaccine = (v: Omit<VaccineRecord, 'id' | 'petId'>) => {
    setState((prev) => addVaccineInState(prev, activePet.id, v).nextState);
    showToast('Vacina adicionada!');
  };

  const handleToggleVaccine = (id: string) => {
    setState((prev) => ({
      ...prev,
      user: touchUpdated(prev),
      vaccines: prev.vaccines.map((v) =>
        v.id === id ? { ...v, completed: !v.completed } : v
      ),
    }));
  };

  const handleDeleteVaccine = (id: string) => {
    setState((prev) => ({
      ...prev,
      vaccines: prev.vaccines.filter((v) => v.id !== id),
    }));
  };

  const handleToggleRoutine = (id: string) => {
    setState((prev) => ({
      ...prev,
      user: touchUpdated(prev),
      routines: prev.routines.map((r) =>
        r.id === id
          ? {
              ...r,
              completedToday: !r.completedToday,
              streakDays: !r.completedToday ? r.streakDays + 1 : Math.max(0, r.streakDays - 1),
            }
          : r
      ),
    }));
  };

  const handleAddRoutine = (
    title: string,
    time: string,
    category: RoutineTask['category'],
    options?: { reminderEnabled?: boolean; reminderType?: CustomReminderType }
  ) => {
    const task: RoutineTask = {
      id: `rot_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      petId: activePet.id,
      title,
      time,
      category,
      completedToday: false,
      streakDays: 0,
      reminderEnabled: Boolean(options?.reminderEnabled),
      reminderType: options?.reminderType,
    };
    setState((prev) => ({
      ...prev,
      user: touchUpdated(prev),
      routines: [...prev.routines, task],
    }));
  };

  const handleToggleRoutineReminder = (id: string) => {
    setState((prev) => ({
      ...prev,
      user: touchUpdated(prev),
      routines: prev.routines.map((r) =>
        r.id === id ? { ...r, reminderEnabled: !r.reminderEnabled } : r
      ),
    }));
  };

  const handleConfigurePresetReminder = (
    type: CustomReminderType,
    title: string,
    time: string,
    enable: boolean
  ) => {
    const categoryMap: Record<CustomReminderType, RoutineTask['category']> = {
      racao: 'alimentacao',
      passeio: 'exercicio',
      medicacao: 'medicacao',
    };
    setState((prev) => {
      const existing = prev.routines.find(
        (r) => r.petId === activePet.id && inferReminderType(r) === type
      );
      if (existing) {
        return {
          ...prev,
          user: touchUpdated(prev),
          routines: prev.routines.map((r) =>
            r.id === existing.id
              ? {
                  ...r,
                  title,
                  time,
                  reminderType: type,
                  reminderEnabled: enable,
                }
              : r
          ),
        };
      }
      const created: RoutineTask = {
        id: `rot_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        petId: activePet.id,
        title,
        time,
        category: categoryMap[type],
        completedToday: false,
        streakDays: 0,
        reminderType: type,
        reminderEnabled: enable,
      };
      return {
        ...prev,
        user: touchUpdated(prev),
        routines: [...prev.routines, created],
      };
    });
  };

  const handleDeleteRoutine = (id: string) => {
    setState((prev) => ({
      ...prev,
      routines: prev.routines.filter((r) => r.id !== id),
    }));
  };

  const handleAddLocation = (loc: Omit<GeofenceReminder, 'id' | 'petId'>) => {
    const item: GeofenceReminder = {
      ...loc,
      id: `loc_${Date.now()}`,
      petId: activePet.id,
    };
    setState((prev) => ({
      ...prev,
      locations: [item, ...prev.locations],
    }));
    showToast(`Local "${loc.placeName}" salvo para alertas por proximidade.`);
  };

  const handleToggleLocation = (id: string) => {
    setState((prev) => ({
      ...prev,
      locations: prev.locations.map((l) =>
        l.id === id ? { ...l, active: !l.active } : l
      ),
    }));
  };

  const handleDeleteLocation = (id: string) => {
    setState((prev) => ({
      ...prev,
      locations: prev.locations.filter((l) => l.id !== id),
    }));
  };

  const handleSimulateArrival = async (loc: GeofenceReminder) => {
    const title = `Você chegou perto de: ${loc.placeName}`;
    const body = `Pendência de ${activePet.name}: ${loc.pendingTask}`;
    await sendPushNotification(title, body, `sim_${loc.id}`);
    pushAlert(title, body);
    showToast(`${loc.placeName}: ${loc.pendingTask}`);
  };

  // E2EE Handlers
  const handleSetupE2EE = async (passphrase: string) => {
    const salt = generateSalt();
    const key = await deriveEncryptionKey(passphrase, salt);
    const verifier = await createKeyVerifier(key);
    e2eeKeyRef.current = key;
    setE2eeUnlocked(true);
    handleUpdateUser({
      e2eeEnabled: true,
      e2eeSalt: salt,
      e2eeVerifier: verifier,
    });
  };

  const handleUnlockE2EE = async (passphrase: string): Promise<boolean> => {
    if (!state.user.e2eeSalt || !state.user.e2eeVerifier) return false;
    const key = await deriveEncryptionKey(passphrase, state.user.e2eeSalt);
    const valid = await verifyKeyWithToken(key, state.user.e2eeVerifier);
    if (valid) {
      e2eeKeyRef.current = key;
      setE2eeUnlocked(true);
      await applyCloudSnapshots();
    }
    return valid;
  };

  const handleDisableE2EE = () => {
    e2eeKeyRef.current = null;
    setE2eeUnlocked(false);
    handleUpdateUser({ e2eeEnabled: false, e2eeSalt: '', e2eeVerifier: '' });
  };

  const handleSignInGoogle = async () => {
    const user = await signInWithGoogle();
    handleUpdateUser({
      displayName: user.displayName || state.user.displayName,
      email: user.email || state.user.email,
    });
    await syncStateToCloud(state, user);
    showToast('Conta Google conectada e sincronizada!');
  };

  const handleForceCloudSync = async () => {
    if (!firebaseUser) return;
    await syncStateToCloud(state, firebaseUser);
    showToast('Sincronização em nuvem concluída!');
  };

  const handleVerify2FASession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!state.user.totpEnvelope) {
      setTwoFactorError('Configuração 2FA inconsistente. Reconfigure o autenticador em Configurações.');
      setTwoFactorPromptOpen(false);
      setActiveTab('configuracoes');
      return;
    }
    setTwoFactorVerifying(true);
    setTwoFactorError('');
    try {
      const idToken = firebaseUser ? await firebaseUser.getIdToken() : null;
      const subjectId = firebaseUser?.uid || 'local_preview_user';
      const res = await verify2FAOnServer(
        state.user.totpEnvelope,
        twoFactorCodeInput,
        subjectId,
        idToken
      );
      twoFactorTokenRef.current = res.sessionToken;
      sessionStorage.setItem('aqp_2fa_ok', '1');
      handleUpdateUser({
        totpEnvelope: res.envelope,
        totpRecoveryCount: res.recoveryCount,
      });
      setTwoFactorPromptOpen(false);
      setTwoFactorCodeInput('');
      setTwoFactorError('');
      if (res.usedRecoveryCode) {
        showToast(`Código de recuperação aceito. Restam ${res.recoveryCount} código(s).`);
      }
    } catch (err: unknown) {
      setTwoFactorError(
        err instanceof Error ? err.message : 'Código 2FA ou de recuperação inválido.'
      );
    } finally {
      setTwoFactorVerifying(false);
    }
  };

  if (fatalSyncError) {
    throw fatalSyncError;
  }

  const totalAlertsCount =
    alertsFeed.length + activeVaccines.filter((v) => !v.completed).length;

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <div className="min-h-screen overflow-x-hidden bg-slate-50 dark:bg-[#08152A] text-slate-900 dark:text-white pb-24 lg:pb-12 transition-colors">
        {/* Top Bar Contract: 3 clean zones (Brand, 4 concise links, 1 primary action) */}
        <header className="sticky top-0 z-40 border-b border-slate-200 dark:border-[#D4AF37]/30 bg-white/95 dark:bg-[#0A1830]/95 backdrop-blur-md">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4 lg:gap-8">
            <button
              type="button"
              onClick={() => setActiveTab('painel')}
              className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
            >
              <img
                src="/assets/aistudio/file_000000000164820e88902dccd7d95062_e1128ee3.png"
                alt="Amor de Quatro Patas"
                className="w-8 h-8 rounded-full object-cover border border-[#D4AF37]/60"
              />
              <span className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-[#FFD966]">
                Amor de Quatro Patas
              </span>
            </button>

            <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
              {(
                [
                  { id: 'painel', label: 'Painel' },
                  { id: 'racas', label: 'Raças' },
                  { id: 'relatorio', label: 'Relatório' },
                  { id: 'configuracoes', label: 'Configurações' },
                ] as Array<{ id: TabId; label: string }>
              ).map((item) => (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`whitespace-nowrap shrink-0 py-1 transition-colors ${
                    activeTab === item.id
                      ? 'text-[#9A7409] dark:text-[#FFD966] underline underline-offset-8 decoration-2'
                      : 'hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>

            <div className="flex items-center gap-2 shrink-0">
              <PWAInstallButton compact />
              <button
                onClick={() => setActiveTab('alertas')}
                aria-label="Abrir alertas"
                className="relative min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-[#D4AF37]/30 bg-slate-50 dark:bg-[#122845] text-[#9A7409] dark:text-[#FFD966] hover:bg-slate-100 dark:hover:bg-[#1A3354]"
              >
                <Bell className="w-4 h-4" />
                {totalAlertsCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {totalAlertsCount}
                  </span>
                )}
              </button>
              <button
                onClick={() => setShareOpen(true)}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-[#08152A] hover:brightness-105 transition whitespace-nowrap shrink-0"
              >
                <Share2 className="w-4 h-4" />
                <span className="hidden sm:inline">Compartilhar</span>
              </button>
            </div>
          </div>

          {/* All 16 Tabs Strip with Custom SVG Icons */}
          <div className="border-t border-slate-200/80 dark:border-[#1F3A5F] bg-slate-100/70 dark:bg-[#08152A]/90">
            <div className="max-w-6xl mx-auto px-3 sm:px-6 flex items-center gap-1 overflow-x-auto no-scrollbar py-1.5">
              {NAV_TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition ${
                      isActive
                        ? 'bg-[#D4AF37] text-[#08152A] font-semibold shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-[#122845] hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <TabIcon tab={tab.id} className="w-4 h-4 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </header>

        {/* Main Content Viewport */}
        <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-6">
          {isAdmin && !state.user.twoFactorEnabled && (
            <div className="mb-5 rounded-2xl border border-amber-400/60 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
                <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div>
                  <strong>2FA Obrigatório para Administrador:</strong> Ative a autenticação em dois fatores com Google Authenticator ou Authy para proteger privilégios administrativos.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('configuracoes')}
                className="min-h-[40px] rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#08152A] whitespace-nowrap shrink-0"
              >
                Configurar 2FA Agora
              </button>
            </div>
          )}
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeTab === 'painel' && (
                <PainelTab
                  state={state}
                  pet={activePet}
                  breed={activeBreed}
                  recordsCount={activeDiary.length + activeVaccines.length + activeRoutines.length}
                  cloudSynced={cloudSyncStatus === 'synced'}
                  isOnline={isOnline}
                  onUpdatePet={handleUpdatePet}
                  onNavigate={setActiveTab}
                  onOpenShare={() => setShareOpen(true)}
                />
              )}
              {activeTab === 'racas' && (
                <RacasTab activePet={activePet} onSelectBreedForPet={handleSelectBreedForPet} />
              )}
              {activeTab === 'exercicio' && (
                <ExercicioTab pet={activePet} breed={activeBreed} onUpdatePet={handleUpdatePet} />
              )}
              {activeTab === 'nutricao' && (
                <NutricaoTab
                  pet={activePet}
                  breed={activeBreed}
                  onUpdatePet={handleUpdatePet}
                  onLogWeight={handleLogWeight}
                />
              )}
              {activeTab === 'receitas' && <ReceitasTab />}
              {activeTab === 'peso' && (
                <PesoTab
                  pet={activePet}
                  breed={activeBreed}
                  onUpdatePet={handleUpdatePet}
                  onLogWeight={handleLogWeight}
                />
              )}
              {activeTab === 'coluna' && <ColunaTab pet={activePet} breed={activeBreed} />}
              {activeTab === 'forca' && <ForcaTab pet={activePet} />}
              {activeTab === 'vacinas' && (
                <VacinasTab
                  pet={activePet}
                  vaccines={activeVaccines}
                  onAddVaccine={handleAddVaccine}
                  onToggleVaccine={handleToggleVaccine}
                  onDeleteVaccine={handleDeleteVaccine}
                />
              )}
              {activeTab === 'rotina' && (
                <RotinaTab
                  pet={activePet}
                  routines={activeRoutines}
                  onToggleRoutine={handleToggleRoutine}
                  onAddRoutine={handleAddRoutine}
                  onDeleteRoutine={handleDeleteRoutine}
                  onToggleRoutineReminder={handleToggleRoutineReminder}
                  onConfigurePresetReminder={handleConfigurePresetReminder}
                  onPushAlertToFeed={pushAlert}
                  onShowToast={showToast}
                />
              )}
              {activeTab === 'relatorio' && (
                <RelatorioTab
                  state={state}
                  pet={activePet}
                  breed={activeBreed}
                  onOpenShare={() => setShareOpen(true)}
                  onRecordWeightPoint={handleLogWeight}
                />
              )}
              {activeTab === 'alertas' && (
                <AlertasTab
                  pet={activePet}
                  user={state.user}
                  locations={activeLocations}
                  currentCoords={currentCoords}
                  gpsTracking={gpsTracking}
                  alertsFeed={alertsFeed}
                  onUpdateUser={handleUpdateUser}
                  onAddLocation={handleAddLocation}
                  onToggleLocation={handleToggleLocation}
                  onDeleteLocation={handleDeleteLocation}
                  onToggleGpsTracking={() => setGpsTracking((v) => !v)}
                  onSimulateArrival={handleSimulateArrival}
                  onPushAlertToFeed={pushAlert}
                />
              )}
              {activeTab === 'ia' && (
                <IaTab pet={activePet} breed={activeBreed} isOnline={isOnline} />
              )}
              {activeTab === 'diario' && (
                <DiarioTab
                  state={state}
                  pet={activePet}
                  breed={activeBreed}
                  entries={activeDiary}
                  e2eeEnabled={state.user.e2eeEnabled}
                  onAddEntry={handleAddDiaryEntry}
                  onDeleteEntry={handleDeleteDiaryEntry}
                />
              )}
              {activeTab === 'literatura' && <BibliotecaTab />}
              {activeTab === 'configuracoes' && (
                <ConfiguracoesTab
                  state={state}
                  firebaseUser={firebaseUser}
                  cloudSyncStatus={cloudSyncStatus}
                  e2eeUnlocked={e2eeUnlocked}
                  isAdmin={isAdmin}
                  onUpdateUser={handleUpdateUser}
                  onAddPet={handleAddPet}
                  onSelectPet={(petId) => setState((prev) => ({ ...prev, activePetId: petId }))}
                  onDeletePet={handleDeletePet}
                  onRestoreBackup={handleRestoreBackup}
                  onSignInGoogle={handleSignInGoogle}
                  onSignOutGoogle={async () => {
                    twoFactorTokenRef.current = null;
                    sessionStorage.removeItem('aqp_2fa_ok');
                    setIsAdmin(false);
                    await logoutUser();
                    showToast('Sessão Google desconectada.');
                  }}
                  onForceCloudSync={handleForceCloudSync}
                  onSetupE2EE={handleSetupE2EE}
                  onUnlockE2EE={handleUnlockE2EE}
                  onDisableE2EE={handleDisableE2EE}
                  on2FASessionToken={(token) => {
                    twoFactorTokenRef.current = token;
                  }}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        {/* Mobile Bottom Thumb Bar (<= 15% aggregate sticky height) */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-14 border-t border-slate-200 dark:border-[#1F3A5F] bg-white/95 dark:bg-[#0A1830]/95 backdrop-blur-md grid grid-cols-4">
          {(
            [
              { id: 'painel', label: 'Painel' },
              { id: 'racas', label: 'Raças' },
              { id: 'ia', label: 'IA' },
              { id: 'configuracoes', label: 'Ajustes' },
            ] as Array<{ id: TabId; label: string }>
          ).map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                  active
                    ? 'text-[#9A7409] dark:text-[#FFD966]'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <TabIcon tab={item.id} className="w-5 h-5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <ShareModal
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          state={state}
          pet={activePet}
          breed={activeBreed}
        />

        {/* 2FA Session Verification Modal */}
        {twoFactorPromptOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Verificação em Dois Fatores (2FA)"
          >
            <form
              onSubmit={handleVerify2FASession}
              className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-[#D4AF37]/40 bg-white dark:bg-[#122845] p-6 shadow-2xl space-y-4"
            >
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Verificação em Dois Fatores (2FA)
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Digite o código TOTP de 6 dígitos (Google Authenticator / Authy) ou um código de recuperação (XXXX-XXXX).
              </p>
              <input
                type="text"
                maxLength={12}
                value={twoFactorCodeInput}
                onChange={(e) => setTwoFactorCodeInput(e.target.value)}
                placeholder="000000 ou XXXX-XXXX"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-[#2A4A75] bg-slate-50 dark:bg-[#0A1830] px-4 py-2 text-center text-base font-mono-num tracking-widest text-slate-900 dark:text-white"
              />
              {twoFactorError && (
                <p className="text-xs text-red-500 font-medium" role="alert">
                  {twoFactorError}
                </p>
              )}
              <button
                type="submit"
                disabled={twoFactorVerifying}
                className="w-full min-h-[44px] rounded-xl bg-[#D4AF37] text-sm font-semibold text-[#08152A] disabled:opacity-50"
              >
                {twoFactorVerifying ? 'Validando no servidor...' : 'Verificar e Entrar'}
              </button>
            </form>
          </div>
        )}

        {/* Toast feedback */}
        {toastMsg && (
          <div
            role="status"
            className="fixed bottom-16 lg:bottom-5 right-4 z-50 rounded-xl border border-[#D4AF37]/50 bg-[#122845] px-4 py-2.5 text-xs font-medium text-white shadow-xl"
          >
            {toastMsg}
          </div>
        )}

        <OfflineIndicator />
      </div>
      </MotionConfig>
    </ErrorBoundary>
  );
}
