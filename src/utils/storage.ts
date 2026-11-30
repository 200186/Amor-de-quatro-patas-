import type { AppState, DiaryEntry, GeofenceReminder, PetProfile, RoutineTask, VaccineRecord } from '../types';

const DB_NAME = 'amor_de_quatro_patas_db';
const DB_VERSION = 1;
const STORE_NAME = 'app_state';
const STATE_KEY = 'primary_state';
const LS_FALLBACK_KEY = 'aqp_local_state_v2';
const PREFS_KEY = 'aqp_pet_ui_prefs_v1';
const ALERTS_FEED_KEY = 'aqp_alerts_feed_v1';

export interface PetUiPrefs {
  spineChecks: Record<string, boolean>;
  strengthDoneIds: string[];
  eccScore: number;
}

export interface AlertFeedItem {
  id: string;
  title: string;
  body: string;
  time: string;
}

export function loadPetUiPrefs(petId: string): PetUiPrefs {
  const defaults: PetUiPrefs = {
    spineChecks: { c1: true, c2: false, c3: true, c4: true },
    strengthDoneIds: ['f1'],
    eccScore: 5,
  };
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Record<string, Partial<PetUiPrefs>>;
    const entry = parsed?.[petId];
    if (!entry) return defaults;
    return {
      spineChecks:
        entry.spineChecks && typeof entry.spineChecks === 'object'
          ? entry.spineChecks
          : defaults.spineChecks,
      strengthDoneIds: Array.isArray(entry.strengthDoneIds)
        ? entry.strengthDoneIds.filter((x): x is string => typeof x === 'string')
        : defaults.strengthDoneIds,
      eccScore:
        typeof entry.eccScore === 'number' && entry.eccScore >= 1 && entry.eccScore <= 9
          ? entry.eccScore
          : defaults.eccScore,
    };
  } catch {
    return defaults;
  }
}

export function savePetUiPrefs(petId: string, patch: Partial<PetUiPrefs>): void {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, PetUiPrefs>) : {};
    const current = loadPetUiPrefs(petId);
    parsed[petId] = { ...current, ...patch };
    localStorage.setItem(PREFS_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadAlertsFeed(): AlertFeedItem[] {
  try {
    const raw = localStorage.getItem(ALERTS_FEED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (x): x is AlertFeedItem =>
          Boolean(x) &&
          typeof x.id === 'string' &&
          typeof x.title === 'string' &&
          typeof x.body === 'string' &&
          typeof x.time === 'string'
      )
      .slice(0, 20);
  } catch {
    return [];
  }
}

export function saveAlertsFeed(items: AlertFeedItem[]): void {
  try {
    localStorage.setItem(ALERTS_FEED_KEY, JSON.stringify(items.slice(0, 20)));
  } catch {
    // Ignore storage quota errors
  }
}

function scrubLegacySecrets(state: AppState): AppState {
  return {
    ...state,
    user: {
      ...state.user,
      totpEnvelope: typeof state.user.totpEnvelope === 'string' ? state.user.totpEnvelope : '',
      totpRecoveryCount:
        typeof state.user.totpRecoveryCount === 'number' ? state.user.totpRecoveryCount : 0,
      totpSecret: undefined,
    },
  };
}

/**
 * Produces a safe, portable JSON backup payload without exposing private 2FA secrets or E2EE keys.
 */
export function buildSafeExportBackup(state: AppState): Record<string, unknown> {
  return {
    backupVersion: 2,
    exportedAt: new Date().toISOString(),
    user: {
      displayName: state.user.displayName,
      email: state.user.email,
      phone: state.user.phone,
      vetContact: state.user.vetContact,
      themeMode: state.user.themeMode,
      notificationsEnabled: state.user.notificationsEnabled,
      reminderIntervalHours: state.user.reminderIntervalHours,
    },
    pets: state.pets,
    activePetId: state.activePetId,
    diary: state.diary,
    vaccines: state.vaccines,
    routines: state.routines,
    locations: state.locations,
    weeklyHistory: state.weeklyHistory,
  };
}

function isSafeRecordId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

/**
 * Validates and sanitizes an imported JSON backup file, guarding against malformed structures
 * and prototype pollution before merging into active app state.
 */
export function parseAndValidateBackupJson(jsonText: string, currentState: AppState): AppState {
  const parsed = JSON.parse(jsonText) as Record<string, unknown>;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('O arquivo selecionado não contém um objeto de backup válido.');
  }
  if (!Array.isArray(parsed.pets) || parsed.pets.length === 0) {
    throw new Error('Backup inválido: nenhum perfil de cão encontrado.');
  }

  const validSizes = new Set(['mini', 'pequeno', 'medio', 'grande', 'gigante']);
  const validActivities = new Set(['sedentario', 'moderado', 'ativo', 'atleta']);

  const pets: PetProfile[] = parsed.pets
    .filter((p): p is Record<string, unknown> => Boolean(p) && typeof p === 'object')
    .slice(0, 20)
    .map((p, idx) => ({
      id: isSafeRecordId(p.id) ? p.id : `pet_restored_${Date.now()}_${idx}`,
      name: typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 80) : `Cão ${idx + 1}`,
      breedId: isSafeRecordId(p.breedId) ? p.breedId : 'srd-caramelo',
      weightKg:
        typeof p.weightKg === 'number' && Number.isFinite(p.weightKg)
          ? Math.min(130, Math.max(0.3, p.weightKg))
          : 12,
      ageYears:
        typeof p.ageYears === 'number' && Number.isFinite(p.ageYears)
          ? Math.min(30, Math.max(0, p.ageYears))
          : 2,
      size: (typeof p.size === 'string' && validSizes.has(p.size) ? p.size : 'medio') as PetProfile['size'],
      activityLevel: (typeof p.activityLevel === 'string' && validActivities.has(p.activityLevel)
        ? p.activityLevel
        : 'moderado') as PetProfile['activityLevel'],
      neutered: Boolean(p.neutered),
      notes: typeof p.notes === 'string' ? p.notes.slice(0, 2000) : '',
      updatedAt: new Date().toISOString(),
    }));

  if (pets.length === 0) {
    throw new Error('Nenhum perfil válido encontrado no arquivo de backup.');
  }

  const petIds = new Set(pets.map((p) => p.id));
  const fallbackPetId = pets[0].id;
  const activePetId =
    typeof parsed.activePetId === 'string' && petIds.has(parsed.activePetId)
      ? parsed.activePetId
      : fallbackPetId;

  const diary: DiaryEntry[] = Array.isArray(parsed.diary)
    ? parsed.diary
        .filter((d): d is Record<string, unknown> => Boolean(d) && typeof d === 'object')
        .slice(0, 500)
        .map((d, i) => ({
          id: isSafeRecordId(d.id) ? d.id : `diary_imp_${Date.now()}_${i}`,
          petId: typeof d.petId === 'string' && petIds.has(d.petId) ? d.petId : fallbackPetId,
          date: typeof d.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.date) ? d.date : new Date().toISOString().slice(0, 10),
          category: (['consulta', 'peso', 'sintoma', 'exame', 'geral'].includes(String(d.category))
            ? d.category
            : 'geral') as DiaryEntry['category'],
          title: typeof d.title === 'string' && d.title.trim() ? d.title.trim().slice(0, 160) : 'Registro importado',
          notes: typeof d.notes === 'string' ? d.notes.slice(0, 2000) : '',
          weightKg:
            typeof d.weightKg === 'number' && Number.isFinite(d.weightKg) && d.weightKg >= 0.3 && d.weightKg <= 130
              ? d.weightKg
              : undefined,
        }))
    : currentState.diary;

  const vaccines: VaccineRecord[] = Array.isArray(parsed.vaccines)
    ? parsed.vaccines
        .filter((v): v is Record<string, unknown> => Boolean(v) && typeof v === 'object')
        .slice(0, 200)
        .map((v, i) => ({
          id: isSafeRecordId(v.id) ? v.id : `vac_imp_${Date.now()}_${i}`,
          petId: typeof v.petId === 'string' && petIds.has(v.petId) ? v.petId : fallbackPetId,
          name: typeof v.name === 'string' && v.name.trim() ? v.name.trim().slice(0, 160) : 'Vacina',
          dose: typeof v.dose === 'string' ? v.dose.slice(0, 80) : 'Dose única',
          appliedDate: typeof v.appliedDate === 'string' ? v.appliedDate.slice(0, 20) : '',
          nextDueDate: typeof v.nextDueDate === 'string' ? v.nextDueDate.slice(0, 20) : new Date().toISOString().slice(0, 10),
          vetName: typeof v.vetName === 'string' ? v.vetName.slice(0, 120) : 'Clínica Veterinária',
          completed: Boolean(v.completed),
          notes: typeof v.notes === 'string' ? v.notes.slice(0, 500) : '',
        }))
    : currentState.vaccines;

  const routines: RoutineTask[] = Array.isArray(parsed.routines)
    ? parsed.routines
        .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === 'object')
        .slice(0, 200)
        .map((r, i) => ({
          id: isSafeRecordId(r.id) ? r.id : `rot_imp_${Date.now()}_${i}`,
          petId: typeof r.petId === 'string' && petIds.has(r.petId) ? r.petId : fallbackPetId,
          title: typeof r.title === 'string' && r.title.trim() ? r.title.trim().slice(0, 160) : 'Tarefa',
          time: typeof r.time === 'string' && /^\d{2}:\d{2}$/.test(r.time) ? r.time : '08:00',
          category: (['alimentacao', 'exercicio', 'hidratacao', 'higiene', 'medicacao'].includes(String(r.category))
            ? r.category
            : 'alimentacao') as RoutineTask['category'],
          completedToday: Boolean(r.completedToday),
          streakDays: typeof r.streakDays === 'number' && Number.isFinite(r.streakDays) ? Math.max(0, Math.round(r.streakDays)) : 0,
          reminderEnabled: Boolean(r.reminderEnabled),
          reminderType: (['racao', 'passeio', 'medicacao'].includes(String(r.reminderType))
            ? r.reminderType
            : undefined) as RoutineTask['reminderType'],
        }))
    : currentState.routines;

  const locations: GeofenceReminder[] = Array.isArray(parsed.locations)
    ? parsed.locations
        .filter((l): l is Record<string, unknown> => Boolean(l) && typeof l === 'object')
        .slice(0, 100)
        .map((l, i) => ({
          id: isSafeRecordId(l.id) ? l.id : `loc_imp_${Date.now()}_${i}`,
          petId: typeof l.petId === 'string' && petIds.has(l.petId) ? l.petId : fallbackPetId,
          placeName: typeof l.placeName === 'string' && l.placeName.trim() ? l.placeName.trim().slice(0, 120) : 'Local',
          placeType: (['veterinario', 'petshop', 'parque', 'farmacia', 'outro'].includes(String(l.placeType))
            ? l.placeType
            : 'outro') as GeofenceReminder['placeType'],
          latitude:
            typeof l.latitude === 'number' && Number.isFinite(l.latitude)
              ? Math.min(90, Math.max(-90, l.latitude))
              : -23.55052,
          longitude:
            typeof l.longitude === 'number' && Number.isFinite(l.longitude)
              ? Math.min(180, Math.max(-180, l.longitude))
              : -46.63331,
          radiusMeters:
            typeof l.radiusMeters === 'number' && Number.isFinite(l.radiusMeters)
              ? Math.min(50000, Math.max(50, Math.round(l.radiusMeters)))
              : 300,
          pendingTask: typeof l.pendingTask === 'string' ? l.pendingTask.slice(0, 240) : '',
          active: Boolean(l.active),
        }))
    : currentState.locations;

  const userPatch =
    parsed.user && typeof parsed.user === 'object' && !Array.isArray(parsed.user)
      ? (parsed.user as Record<string, unknown>)
      : {};

  return {
    ...currentState,
    user: {
      ...currentState.user,
      displayName:
        typeof userPatch.displayName === 'string' && userPatch.displayName.trim()
          ? userPatch.displayName.trim().slice(0, 100)
          : currentState.user.displayName,
      email: typeof userPatch.email === 'string' ? userPatch.email.slice(0, 160) : currentState.user.email,
      phone: typeof userPatch.phone === 'string' ? userPatch.phone.slice(0, 40) : currentState.user.phone,
      vetContact:
        typeof userPatch.vetContact === 'string'
          ? userPatch.vetContact.slice(0, 240)
          : currentState.user.vetContact,
      lastDataUpdateAt: new Date().toISOString(),
    },
    pets,
    activePetId,
    diary,
    vaccines,
    routines,
    locations,
    weeklyHistory: Array.isArray(parsed.weeklyHistory) ? (parsed.weeklyHistory as AppState['weeklyHistory']) : currentState.weeklyHistory,
  };
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveLocalState(state: AppState): Promise<void> {
  const sanitized = scrubLegacySecrets(state);
  try {
    localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(sanitized));
    localStorage.setItem('aqp_theme_mode', sanitized.user.themeMode);
  } catch {
    // Ignore quota warnings on localStorage fallback
  }

  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(sanitized, STATE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // localStorage already persisted synchronously
  }
}

export async function loadLocalState(): Promise<AppState | null> {
  try {
    const db = await openDB();
    const result = await new Promise<AppState | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(STATE_KEY);
      req.onsuccess = () => resolve(req.result as AppState | undefined);
      req.onerror = () => reject(req.error);
    });
    if (result) return scrubLegacySecrets(result);
  } catch {
    // Fall back to localStorage
  }

  try {
    const raw = localStorage.getItem(LS_FALLBACK_KEY);
    if (raw) return scrubLegacySecrets(JSON.parse(raw) as AppState);
  } catch {
    return null;
  }
  return null;
}

export function getDefaultState(): AppState {
  const today = new Date().toISOString().slice(0, 10);
  const thirtyDaysAgo = new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10);
  const sixtyDaysAgo = new Date(Date.now() - 60 * 86400_000).toISOString().slice(0, 10);
  const nextMonth = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
  const nextYear = new Date(Date.now() + 365 * 86400_000).toISOString().slice(0, 10);

  return {
    user: {
      displayName: 'Tutor(a)',
      email: '',
      phone: '',
      vetContact: '',
      themeMode: 'system',
      notificationsEnabled: false,
      reminderIntervalHours: 24,
      lastDataUpdateAt: new Date().toISOString(),
      twoFactorEnabled: false,
      totpEnvelope: '',
      totpRecoveryCount: 0,
      role: 'user',
      e2eeEnabled: false,
      e2eeSalt: '',
      e2eeVerifier: '',
    },
    pets: [
      {
        id: 'pet_default_1',
        name: 'Thor',
        breedId: 'srd-caramelo',
        weightKg: 18,
        ageYears: 3,
        size: 'medio',
        activityLevel: 'moderado',
        neutered: true,
        notes: 'Cão alegre, ótima disposição para passeios matinais.',
        updatedAt: new Date().toISOString(),
      },
    ],
    activePetId: 'pet_default_1',
    diary: [
      {
        id: 'diary_1',
        petId: 'pet_default_1',
        date: today,
        category: 'consulta',
        title: 'Check-up preventivo anual',
        notes: 'Ausculta cardiopulmonar normal, escore corporal ideal (5/9).',
        weightKg: 18,
      },
      {
        id: 'diary_2',
        petId: 'pet_default_1',
        date: thirtyDaysAgo,
        category: 'peso',
        title: 'Pesagem mensal de acompanhamento',
        notes: 'Ganho controlado após ajuste da porção diária.',
        weightKg: 17.6,
      },
      {
        id: 'diary_3',
        petId: 'pet_default_1',
        date: sixtyDaysAgo,
        category: 'peso',
        title: 'Pesagem inicial na clínica',
        notes: 'Avaliação corporal de referência.',
        weightKg: 17.2,
      },
    ],
    vaccines: [
      {
        id: 'vac_1',
        petId: 'pet_default_1',
        name: 'V10 (Polivalente Óctupla/Décupla)',
        dose: 'Reforço Anual',
        appliedDate: today,
        nextDueDate: nextYear,
        vetName: 'Clínica Vet Vida',
        completed: true,
        notes: 'Sem reações adversas.',
      },
      {
        id: 'vac_2',
        petId: 'pet_default_1',
        name: 'Antirrábica',
        dose: 'Dose Anual',
        appliedDate: today,
        nextDueDate: nextYear,
        vetName: 'Clínica Vet Vida',
        completed: true,
        notes: 'Obrigatória por lei no Brasil.',
      },
      {
        id: 'vac_3',
        petId: 'pet_default_1',
        name: 'Antipulgas, Carrapatos & Vermífugo',
        dose: 'Mensal / Trimestral',
        appliedDate: today,
        nextDueDate: nextMonth,
        vetName: 'Uso doméstico orientado',
        completed: false,
        notes: 'Prevenção contra erliquiose e dirofilariose.',
      },
    ],
    routines: [
      {
        id: 'rot_1',
        petId: 'pet_default_1',
        title: 'Passeio matinal e exposição solar leve',
        time: '07:30',
        category: 'exercicio',
        completedToday: true,
        streakDays: 5,
      },
      {
        id: 'rot_2',
        petId: 'pet_default_1',
        title: 'Trocar água fresca e higienizar bebedouro',
        time: '08:00',
        category: 'hidratacao',
        completedToday: true,
        streakDays: 12,
      },
      {
        id: 'rot_3',
        petId: 'pet_default_1',
        title: 'Porção noturna balanceada',
        time: '19:00',
        category: 'alimentacao',
        completedToday: false,
        streakDays: 6,
      },
      {
        id: 'rot_4',
        petId: 'pet_default_1',
        title: 'Escovação dentária enzimática',
        time: '21:00',
        category: 'higiene',
        completedToday: false,
        streakDays: 3,
      },
    ],
    locations: [
      {
        id: 'loc_1',
        petId: 'pet_default_1',
        placeName: 'Clínica Veterinária Principal',
        placeType: 'veterinario',
        latitude: -23.55052,
        longitude: -46.633308,
        radiusMeters: 350,
        pendingTask: 'Levar carteirinha de vacinação e conferir peso na balança',
        active: true,
      },
      {
        id: 'loc_2',
        petId: 'pet_default_1',
        placeName: 'Pet Shop & Banho',
        placeType: 'petshop',
        latitude: -23.5531,
        longitude: -46.6365,
        radiusMeters: 250,
        pendingTask: 'Comprar antipulgas e ração super premium',
        active: true,
      },
    ],
    weeklyHistory: [
      { day: 'Seg', routinePct: 75, exerciseMin: 45, waterPct: 90 },
      { day: 'Ter', routinePct: 100, exerciseMin: 60, waterPct: 100 },
      { day: 'Qua', routinePct: 75, exerciseMin: 40, waterPct: 85 },
      { day: 'Qui', routinePct: 100, exerciseMin: 55, waterPct: 95 },
      { day: 'Sex', routinePct: 100, exerciseMin: 65, waterPct: 100 },
      { day: 'Sáb', routinePct: 80, exerciseMin: 75, waterPct: 100 },
      { day: 'Dom', routinePct: 50, exerciseMin: 50, waterPct: 80 },
    ],
  };
}
