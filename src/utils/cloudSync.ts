import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { OperationType } from '../firebase';
import type {
  AppState,
  DiaryEntry,
  GeofenceReminder,
  PetProfile,
  RoutineTask,
  VaccineRecord,
} from '../types';
import { decryptText, encryptText, isEncryptedPayload } from './crypto';

export const FIRESTORE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
export const LOCKED_NOTES_PLACEHOLDER = '[Bloqueado por E2EE — desbloqueie em Configurações]';

export function isValidFirestoreId(id: unknown): id is string {
  return typeof id === 'string' && FIRESTORE_ID_REGEX.test(id);
}

export interface CloudPetDoc {
  id: string;
  ownerId: string;
  name: string;
  breedId: string;
  weightKg: number;
  ageYears: number;
  size: PetProfile['size'];
  activityLevel: PetProfile['activityLevel'];
  neutered: boolean;
  encryptedNotes: string;
  existsInCloud?: boolean;
}

export interface CloudRecordDoc {
  id: string;
  ownerId: string;
  petId: string;
  type: 'diary' | 'vaccine' | 'weight' | 'routine' | 'location';
  title: string;
  date: string;
  completed: boolean;
  encryptedPayload: string;
  existsInCloud?: boolean;
}

export type CloudBatchOp =
  | { kind: 'setPet'; id: string; data: Omit<CloudPetDoc, 'id' | 'existsInCloud'> }
  | { kind: 'updatePet'; id: string; data: Omit<CloudPetDoc, 'id' | 'existsInCloud'> }
  | { kind: 'deletePet'; id: string }
  | { kind: 'setRecord'; id: string; data: Omit<CloudRecordDoc, 'id' | 'existsInCloud'> }
  | { kind: 'updateRecord'; id: string; data: Omit<CloudRecordDoc, 'id' | 'existsInCloud'> }
  | { kind: 'deleteRecord'; id: string };

export interface CloudUserPayload {
  ownerId: string;
  displayName: string;
  themeMode: AppState['user']['themeMode'];
  twoFactorEnabled: boolean;
  e2eeSalt: string;
  e2eeVerifier: string;
  notificationsEnabled: boolean;
  reminderIntervalHours: number;
}

export interface CloudPrivatePayload {
  ownerId: string;
  email: string;
  phone: string;
  vetContact: string;
  totpSecretEncrypted: string;
}

export interface CloudSyncAdapter {
  readUserExists(uid: string): Promise<boolean>;
  upsertUser(uid: string, data: CloudUserPayload, exists: boolean): Promise<void>;
  readPrivateExists(uid: string): Promise<boolean>;
  upsertPrivate(uid: string, data: CloudPrivatePayload, exists: boolean): Promise<void>;
  listPets(uid: string): Promise<CloudPetDoc[]>;
  listRecords(uid: string): Promise<CloudRecordDoc[]>;
  commitBatch(uid: string, ops: CloudBatchOp[]): Promise<void>;
}

export interface AuthenticatedCloudUser {
  uid: string;
  email?: string | null;
  displayName?: string | null;
  emailVerified: boolean;
}

export interface IntegrityReport {
  checkedAt: string;
  cloudPetCount: number;
  cloudRecordCount: number;
  removedCloudOrphanIds: string[];
  removedLocalOrphanIds: string[];
  repairedMissingCloudPetIds: string[];
  repairedMissingCloudRecordIds: string[];
  repairedActivePetId: boolean;
  healthy: boolean;
}

export function createBrowserFirestoreAdapter(
  firestoreDb: Firestore,
  onError: (error: unknown, operationType: OperationType, path: string | null) => never
): CloudSyncAdapter {
  return {
    async readUserExists(uid: string): Promise<boolean> {
      try {
        const snap = await getDoc(doc(firestoreDb, 'users', uid));
        return snap.exists();
      } catch (err) {
        return onError(err, OperationType.GET, `users/${uid}`);
      }
    },

    async upsertUser(uid: string, data: CloudUserPayload, exists: boolean): Promise<void> {
      const ref = doc(firestoreDb, 'users', uid);
      try {
        if (!exists) {
          await setDoc(ref, {
            ...data,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(ref, {
            ...data,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        onError(err, exists ? OperationType.UPDATE : OperationType.CREATE, `users/${uid}`);
      }
    },

    async readPrivateExists(uid: string): Promise<boolean> {
      try {
        const snap = await getDoc(doc(firestoreDb, 'users', uid, 'private', 'profile'));
        return snap.exists();
      } catch (err) {
        return onError(err, OperationType.GET, `users/${uid}/private/profile`);
      }
    },

    async upsertPrivate(uid: string, data: CloudPrivatePayload, exists: boolean): Promise<void> {
      const ref = doc(firestoreDb, 'users', uid, 'private', 'profile');
      try {
        if (!exists) {
          await setDoc(ref, {
            ...data,
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(ref, {
            ...data,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        onError(
          err,
          exists ? OperationType.UPDATE : OperationType.CREATE,
          `users/${uid}/private/profile`
        );
      }
    },

    async listPets(uid: string): Promise<CloudPetDoc[]> {
      try {
        const snap = await getDocs(collection(firestoreDb, 'users', uid, 'pets'));
        return snap.docs.map((d) => {
          const raw = d.data();
          return {
            id: d.id,
            ownerId: String(raw.ownerId || uid),
            name: String(raw.name || 'Pet'),
            breedId: String(raw.breedId || 'srd-caramelo'),
            weightKg: Number(raw.weightKg ?? 12),
            ageYears: Number(raw.ageYears ?? 2),
            size: (raw.size || 'medio') as PetProfile['size'],
            activityLevel: (raw.activityLevel || 'moderado') as PetProfile['activityLevel'],
            neutered: Boolean(raw.neutered),
            encryptedNotes: typeof raw.encryptedNotes === 'string' ? raw.encryptedNotes : '',
            existsInCloud: true,
          };
        });
      } catch (err) {
        return onError(err, OperationType.LIST, `users/${uid}/pets`);
      }
    },

    async listRecords(uid: string): Promise<CloudRecordDoc[]> {
      try {
        const snap = await getDocs(collection(firestoreDb, 'users', uid, 'records'));
        return snap.docs.map((d) => {
          const raw = d.data();
          return {
            id: d.id,
            ownerId: String(raw.ownerId || uid),
            petId: String(raw.petId || ''),
            type: (raw.type || 'diary') as CloudRecordDoc['type'],
            title: String(raw.title || 'Registro'),
            date: String(raw.date || ''),
            completed: Boolean(raw.completed),
            encryptedPayload:
              typeof raw.encryptedPayload === 'string' ? raw.encryptedPayload : '',
            existsInCloud: true,
          };
        });
      } catch (err) {
        return onError(err, OperationType.LIST, `users/${uid}/records`);
      }
    },

    async commitBatch(uid: string, ops: CloudBatchOp[]): Promise<void> {
      try {
        for (let i = 0; i < ops.length; i += 400) {
          const chunk = ops.slice(i, i + 400);
          const batch = writeBatch(firestoreDb);
          for (const op of chunk) {
            if (op.kind === 'setPet') {
              batch.set(doc(firestoreDb, 'users', uid, 'pets', op.id), {
                ...op.data,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } else if (op.kind === 'updatePet') {
              batch.update(doc(firestoreDb, 'users', uid, 'pets', op.id), {
                ...op.data,
                updatedAt: serverTimestamp(),
              });
            } else if (op.kind === 'deletePet') {
              batch.delete(doc(firestoreDb, 'users', uid, 'pets', op.id));
            } else if (op.kind === 'setRecord') {
              batch.set(doc(firestoreDb, 'users', uid, 'records', op.id), {
                ...op.data,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } else if (op.kind === 'updateRecord') {
              batch.update(doc(firestoreDb, 'users', uid, 'records', op.id), {
                ...op.data,
                updatedAt: serverTimestamp(),
              });
            } else if (op.kind === 'deleteRecord') {
              batch.delete(doc(firestoreDb, 'users', uid, 'records', op.id));
            }
          }
          await batch.commit();
        }
      } catch (err) {
        onError(err, OperationType.WRITE, `users/${uid}`);
      }
    },
  };
}

export function createPetInState(
  state: AppState,
  input: {
    id?: string;
    name: string;
    breedId?: string;
    weightKg?: number;
    ageYears?: number;
    size?: PetProfile['size'];
    activityLevel?: PetProfile['activityLevel'];
    neutered?: boolean;
    notes?: string;
  }
): { nextState: AppState; createdPet: PetProfile } {
  const cleanName = (input.name || '').trim().slice(0, 80);
  if (!cleanName) {
    throw new Error('O nome do cão é obrigatório.');
  }
  const newId = isValidFirestoreId(input.id)
    ? input.id
    : `pet_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const breedId = isValidFirestoreId(input.breedId) ? input.breedId : 'srd-caramelo';

  const createdPet: PetProfile = {
    id: newId,
    name: cleanName,
    breedId: breedId.slice(0, 80),
    weightKg:
      typeof input.weightKg === 'number' && Number.isFinite(input.weightKg)
        ? Math.min(130, Math.max(0.3, input.weightKg))
        : 12,
    ageYears:
      typeof input.ageYears === 'number' && Number.isFinite(input.ageYears)
        ? Math.min(30, Math.max(0, input.ageYears))
        : 2,
    size: input.size || 'medio',
    activityLevel: input.activityLevel || 'moderado',
    neutered: input.neutered ?? true,
    notes: (input.notes || '').slice(0, 2000),
    updatedAt: new Date().toISOString(),
  };

  return {
    createdPet,
    nextState: {
      ...state,
      user: { ...state.user, lastDataUpdateAt: new Date().toISOString() },
      pets: [...state.pets, createdPet],
      activePetId: createdPet.id,
    },
  };
}

export function addVaccineInState(
  state: AppState,
  petId: string,
  input: Omit<VaccineRecord, 'id' | 'petId'> & { id?: string }
): { nextState: AppState; createdVaccine: VaccineRecord } {
  if (!state.pets.some((p) => p.id === petId)) {
    throw new Error(`Pet não encontrado para vincular vacina (${petId}).`);
  }
  const cleanName = (input.name || '').trim().slice(0, 160);
  if (!cleanName) {
    throw new Error('O nome da vacina é obrigatório.');
  }
  const newId = isValidFirestoreId(input.id)
    ? input.id
    : `vac_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const createdVaccine: VaccineRecord = {
    id: newId,
    petId,
    name: cleanName,
    dose: (input.dose || 'Dose única').trim().slice(0, 80),
    appliedDate: (input.appliedDate || '').slice(0, 20),
    nextDueDate: (input.nextDueDate || new Date().toISOString().slice(0, 10)).slice(0, 20),
    vetName: (input.vetName || 'Clínica Veterinária').trim().slice(0, 120),
    completed: Boolean(input.completed),
    notes: (input.notes || '').slice(0, 500),
  };

  return {
    createdVaccine,
    nextState: {
      ...state,
      user: { ...state.user, lastDataUpdateAt: new Date().toISOString() },
      vaccines: [createdVaccine, ...state.vaccines],
    },
  };
}

export function deletePetInState(state: AppState, petId: string): AppState {
  const remaining = state.pets.filter((p) => p.id !== petId);
  return {
    ...state,
    user: { ...state.user, lastDataUpdateAt: new Date().toISOString() },
    pets: remaining,
    diary: state.diary.filter((d) => d.petId !== petId),
    vaccines: state.vaccines.filter((v) => v.petId !== petId),
    routines: state.routines.filter((r) => r.petId !== petId),
    locations: state.locations.filter((l) => l.petId !== petId),
    activePetId:
      state.activePetId === petId ? remaining[0]?.id || '' : state.activePetId,
  };
}

export function pruneLocalOrphanRecords(state: AppState): {
  cleanedState: AppState;
  removedLocalOrphanIds: string[];
  repairedActivePetId: boolean;
} {
  const validPetIds = new Set(state.pets.map((p) => p.id).filter(isValidFirestoreId));
  const removedLocalOrphanIds: string[] = [];

  const filterList = <T extends { id: string; petId: string }>(items: T[]): T[] => {
    const seen = new Set<string>();
    const kept: T[] = [];
    for (const item of items) {
      if (!isValidFirestoreId(item.id) || !validPetIds.has(item.petId) || seen.has(item.id)) {
        removedLocalOrphanIds.push(item.id);
        continue;
      }
      seen.add(item.id);
      kept.push(item);
    }
    return kept;
  };

  const diary = filterList<DiaryEntry>(state.diary);
  const vaccines = filterList<VaccineRecord>(state.vaccines);
  const routines = filterList<RoutineTask>(state.routines);
  const locations = filterList<GeofenceReminder>(state.locations);

  const hasValidActive = validPetIds.has(state.activePetId);
  const nextActivePetId = hasValidActive ? state.activePetId : state.pets[0]?.id || '';
  const repairedActivePetId = nextActivePetId !== state.activePetId;

  if (removedLocalOrphanIds.length === 0 && !repairedActivePetId) {
    return { cleanedState: state, removedLocalOrphanIds: [], repairedActivePetId: false };
  }

  return {
    cleanedState: {
      ...state,
      activePetId: nextActivePetId,
      diary,
      vaccines,
      routines,
      locations,
    },
    removedLocalOrphanIds,
    repairedActivePetId,
  };
}

function collectFlattenedRecords(state: AppState): Array<{
  id: string;
  petId: string;
  type: 'diary' | 'vaccine' | 'routine' | 'location';
  title: string;
  date: string;
  completed: boolean;
  raw: unknown;
}> {
  const validPetIds = new Set(state.pets.map((p) => p.id).filter(isValidFirestoreId));
  const today = new Date().toISOString().slice(0, 10);

  return [
    ...state.diary.map((d) => ({
      id: d.id,
      petId: d.petId,
      type: 'diary' as const,
      title: d.title,
      date: d.date,
      completed: true,
      raw: d,
    })),
    ...state.vaccines.map((v) => ({
      id: v.id,
      petId: v.petId,
      type: 'vaccine' as const,
      title: v.name,
      date: v.nextDueDate,
      completed: v.completed,
      raw: v,
    })),
    ...state.routines.map((r) => ({
      id: r.id,
      petId: r.petId,
      type: 'routine' as const,
      title: r.title,
      date: today,
      completed: r.completedToday,
      raw: r,
    })),
    ...state.locations.map((l) => ({
      id: l.id,
      petId: l.petId,
      type: 'location' as const,
      title: l.placeName,
      date: today,
      completed: l.active,
      raw: l,
    })),
  ].filter((rec) => isValidFirestoreId(rec.id) && validPetIds.has(rec.petId));
}

function buildPetDocData(
  uid: string,
  pet: PetProfile,
  encryptedNotes: string
): Omit<CloudPetDoc, 'id' | 'existsInCloud'> {
  return {
    ownerId: uid,
    name: (pet.name || 'Pet').trim().slice(0, 80) || 'Pet',
    breedId: (isValidFirestoreId(pet.breedId) ? pet.breedId : 'srd-caramelo').slice(0, 80),
    weightKg: Math.min(130, Math.max(0.3, Number.isFinite(pet.weightKg) ? pet.weightKg : 12)),
    ageYears: Math.min(30, Math.max(0, Number.isFinite(pet.ageYears) ? pet.ageYears : 2)),
    size: pet.size,
    activityLevel: pet.activityLevel,
    neutered: Boolean(pet.neutered),
    encryptedNotes: encryptedNotes.slice(0, 4000),
  };
}

export async function syncStateToFirestore(
  adapter: CloudSyncAdapter,
  targetState: AppState,
  user: AuthenticatedCloudUser,
  e2eeKey: CryptoKey | null
): Promise<void> {
  if (!user.emailVerified) return;
  const uid = user.uid;

  const { cleanedState } = pruneLocalOrphanRecords(targetState);

  // 1) UserAccount doc
  const userExists = await adapter.readUserExists(uid);
  const rawHours = Number(cleanedState.user.reminderIntervalHours || 24);
  await adapter.upsertUser(
    uid,
    {
      ownerId: uid,
      displayName: (cleanedState.user.displayName || user.displayName || 'Tutor').trim().slice(0, 100) || 'Tutor',
      themeMode: cleanedState.user.themeMode,
      twoFactorEnabled: Boolean(cleanedState.user.twoFactorEnabled),
      e2eeSalt: (cleanedState.user.e2eeSalt || '').slice(0, 128),
      e2eeVerifier: (cleanedState.user.e2eeVerifier || '').slice(0, 256),
      notificationsEnabled: Boolean(cleanedState.user.notificationsEnabled),
      reminderIntervalHours: Math.min(720, Math.max(1, Number.isFinite(rawHours) ? rawHours : 24)),
    },
    userExists
  );

  // 2) Private PII profile
  const privExists = await adapter.readPrivateExists(uid);
  await adapter.upsertPrivate(
    uid,
    {
      ownerId: uid,
      email: (cleanedState.user.email || user.email || '').slice(0, 160),
      phone: (cleanedState.user.phone || '').slice(0, 40),
      vetContact: (cleanedState.user.vetContact || '').slice(0, 240),
      totpSecretEncrypted: (cleanedState.user.totpEnvelope || '').slice(0, 2048),
    },
    privExists
  );

  const isE2EELocked = Boolean(cleanedState.user.e2eeEnabled && !e2eeKey);
  const cloudPets = await adapter.listPets(uid);
  const cloudPetMap = new Map(cloudPets.map((p) => [p.id, p]));
  const cloudRecords = await adapter.listRecords(uid);
  const cloudRecordIds = new Set(cloudRecords.map((r) => r.id));

  const ops: CloudBatchOp[] = [];
  const activePetIds = new Set(cleanedState.pets.map((p) => p.id).filter(isValidFirestoreId));

  // 3) Sync pets first so records satisfy exists() / existsAfter()
  for (const pet of cleanedState.pets) {
    if (!isValidFirestoreId(pet.id)) continue;
    const existingCloudPet = cloudPetMap.get(pet.id);
    const existingNotes = existingCloudPet?.encryptedNotes || '';

    let notesEnc = pet.notes || '';
    if (isE2EELocked || notesEnc === LOCKED_NOTES_PLACEHOLDER) {
      notesEnc = isEncryptedPayload(existingNotes) ? existingNotes : '';
    } else if (notesEnc && e2eeKey) {
      notesEnc = await encryptText(notesEnc, e2eeKey);
    }

    const petData = buildPetDocData(uid, pet, notesEnc);
    if (!existingCloudPet) {
      ops.push({ kind: 'setPet', id: pet.id, data: petData });
    } else {
      ops.push({ kind: 'updatePet', id: pet.id, data: petData });
    }
  }

  // 4) Sync valid records + delete removed/orphan records
  const allRecords = collectFlattenedRecords(cleanedState);
  const activeRecordIds = new Set(allRecords.map((r) => r.id));

  if (!isE2EELocked) {
    for (const rec of allRecords) {
      const json = JSON.stringify(rec.raw);
      const payload = (e2eeKey ? await encryptText(json, e2eeKey) : json).slice(0, 10000);
      const recData: Omit<CloudRecordDoc, 'id' | 'existsInCloud'> = {
        ownerId: uid,
        petId: rec.petId,
        type: rec.type,
        title: (rec.title.trim() || 'Registro').slice(0, 160),
        date: (rec.date || new Date().toISOString().slice(0, 10)).slice(0, 40),
        completed: rec.completed,
        encryptedPayload: payload,
      };
      if (!cloudRecordIds.has(rec.id)) {
        ops.push({ kind: 'setRecord', id: rec.id, data: recData });
      } else {
        ops.push({ kind: 'updateRecord', id: rec.id, data: recData });
      }
    }

    for (const cloudRec of cloudRecords) {
      if (!activeRecordIds.has(cloudRec.id) || !activePetIds.has(cloudRec.petId)) {
        ops.push({ kind: 'deleteRecord', id: cloudRec.id });
      }
    }
  } else {
    // Even if E2EE is locked, still remove any record whose petId no longer exists
    for (const cloudRec of cloudRecords) {
      if (!activePetIds.has(cloudRec.petId)) {
        ops.push({ kind: 'deleteRecord', id: cloudRec.id });
      }
    }
  }

  // 5) Delete removed pets from cloud
  for (const cloudPet of cloudPets) {
    if (!activePetIds.has(cloudPet.id)) {
      ops.push({ kind: 'deletePet', id: cloudPet.id });
    }
  }

  if (ops.length > 0) {
    await adapter.commitBatch(uid, ops);
  }
}

/**
 * Startup & on-demand integrity verification script:
 * 1) Removes orphan records locally whose petId no longer exists.
 * 2) Scans Firestore users/{uid}/pets and users/{uid}/records and deletes any orphan record IDs
 *    referencing deleted/non-existent pets (including embedded payload mismatch detection).
 * 3) Repairs synchronization inconsistencies by pushing valid local pets/records absent from Firestore.
 */
export async function verifyAndRepairFirestoreIntegrity(
  adapter: CloudSyncAdapter,
  uid: string,
  localState: AppState,
  e2eeKey: CryptoKey | null
): Promise<{ report: IntegrityReport; repairedLocalState: AppState }> {
  const { cleanedState, removedLocalOrphanIds, repairedActivePetId } =
    pruneLocalOrphanRecords(localState);

  const cloudPets = await adapter.listPets(uid);
  const cloudRecords = await adapter.listRecords(uid);
  const cloudPetIds = new Set(cloudPets.map((p) => p.id).filter(isValidFirestoreId));

  const ops: CloudBatchOp[] = [];
  const removedCloudOrphanIds: string[] = [];
  const repairedMissingCloudPetIds: string[] = [];
  const repairedMissingCloudRecordIds: string[] = [];
  const survivingCloudRecordIds = new Set<string>();

  // 1) Detect & queue deletion of orphan or corrupted records in Firestore
  for (const rec of cloudRecords) {
    let isOrphan = !isValidFirestoreId(rec.id) || !isValidFirestoreId(rec.petId) || !cloudPetIds.has(rec.petId);

    // If payload is readable (plaintext or unlocked E2EE), verify embedded petId consistency as well
    if (!isOrphan && rec.encryptedPayload) {
      let decodedStr = rec.encryptedPayload;
      let canInspectPayload = !isEncryptedPayload(decodedStr);
      if (!canInspectPayload && e2eeKey) {
        try {
          decodedStr = await decryptText(decodedStr, e2eeKey);
          canInspectPayload = true;
        } catch {
          canInspectPayload = false;
        }
      }
      if (canInspectPayload) {
        try {
          const parsed = JSON.parse(decodedStr) as { petId?: unknown };
          if (typeof parsed?.petId === 'string' && !cloudPetIds.has(parsed.petId)) {
            isOrphan = true;
          }
        } catch {
          // Malformed unrecoverable payload -> mark for cleanup so snapshot parser never fails
          isOrphan = true;
        }
      }
    }

    if (isOrphan) {
      removedCloudOrphanIds.push(rec.id);
      ops.push({ kind: 'deleteRecord', id: rec.id });
    } else {
      survivingCloudRecordIds.add(rec.id);
    }
  }

  // 2) Auto-repair sync inconsistencies: push missing valid local pets & records to Firestore
  const isE2EELocked = Boolean(cleanedState.user.e2eeEnabled && !e2eeKey);
  const effectiveCloudPetIds = new Set(cloudPetIds);

  for (const pet of cleanedState.pets) {
    if (!isValidFirestoreId(pet.id)) continue;
    // If cloud already has synced pets from another session/device, do not pollute it with the untouched starter pet_default_1
    if (cloudPets.length > 0 && pet.id === 'pet_default_1') continue;
    if (!cloudPetIds.has(pet.id)) {
      let notesEnc = pet.notes || '';
      if (isE2EELocked || notesEnc === LOCKED_NOTES_PLACEHOLDER) {
        notesEnc = '';
      } else if (notesEnc && e2eeKey) {
        notesEnc = await encryptText(notesEnc, e2eeKey);
      }
      ops.push({
        kind: 'setPet',
        id: pet.id,
        data: buildPetDocData(uid, pet, notesEnc),
      });
      effectiveCloudPetIds.add(pet.id);
      repairedMissingCloudPetIds.push(pet.id);
    }
  }

  if (!isE2EELocked) {
    const localRecords = collectFlattenedRecords(cleanedState);
    for (const rec of localRecords) {
      if (!effectiveCloudPetIds.has(rec.petId)) continue;
      if (!survivingCloudRecordIds.has(rec.id)) {
        const json = JSON.stringify(rec.raw);
        const payload = (e2eeKey ? await encryptText(json, e2eeKey) : json).slice(0, 10000);
        ops.push({
          kind: 'setRecord',
          id: rec.id,
          data: {
            ownerId: uid,
            petId: rec.petId,
            type: rec.type,
            title: (rec.title.trim() || 'Registro').slice(0, 160),
            date: (rec.date || new Date().toISOString().slice(0, 10)).slice(0, 40),
            completed: rec.completed,
            encryptedPayload: payload,
          },
        });
        repairedMissingCloudRecordIds.push(rec.id);
      }
    }
  }

  if (ops.length > 0) {
    await adapter.commitBatch(uid, ops);
  }

  const healthy =
    removedCloudOrphanIds.length === 0 &&
    removedLocalOrphanIds.length === 0 &&
    repairedMissingCloudPetIds.length === 0 &&
    repairedMissingCloudRecordIds.length === 0 &&
    !repairedActivePetId;

  return {
    repairedLocalState: cleanedState,
    report: {
      checkedAt: new Date().toISOString(),
      cloudPetCount: cloudPets.length,
      cloudRecordCount: cloudRecords.length,
      removedCloudOrphanIds,
      removedLocalOrphanIds,
      repairedMissingCloudPetIds,
      repairedMissingCloudRecordIds,
      repairedActivePetId,
      healthy,
    },
  };
}
