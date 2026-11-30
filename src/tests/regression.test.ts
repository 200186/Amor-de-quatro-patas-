import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addVaccineInState,
  createPetInState,
  deletePetInState,
  isValidFirestoreId,
  syncStateToFirestore,
  verifyAndRepairFirestoreIntegrity,
  type AuthenticatedCloudUser,
  type CloudBatchOp,
  type CloudPetDoc,
  type CloudPrivatePayload,
  type CloudRecordDoc,
  type CloudSyncAdapter,
  type CloudUserPayload,
} from '../utils/cloudSync';
import { deriveEncryptionKey, encryptText, generateSalt } from '../utils/crypto';
import { getDefaultState } from '../utils/storage';
import { findBreedById } from '../data/brazilBreeds';
import {
  analyzeWeightTrend,
  buildBreedGrowthComparisonSeries,
  buildWeightHistorySeries,
  evaluateBreedGrowthComparison,
  getBreedExpectedWeightForAge,
} from '../utils/weightChart';
import { getTrainingAndExercisePlan } from '../utils/trainingRecommendations';
import { findDueRoutineReminders, formatReminderNotification } from '../utils/notifications';

interface SimulatedFirestoreStore {
  users: Map<string, CloudUserPayload>;
  privateProfiles: Map<string, CloudPrivatePayload>;
  pets: Map<string, Map<string, CloudPetDoc>>;
  records: Map<string, Map<string, CloudRecordDoc>>;
  commitHistory: CloudBatchOp[][];
}

function createSimulatedFirestoreStore(): SimulatedFirestoreStore {
  return {
    users: new Map(),
    privateProfiles: new Map(),
    pets: new Map(),
    records: new Map(),
    commitHistory: [],
  };
}

/**
 * Simulates Firestore client adapter while enforcing core firestore.rules invariants:
 * - Document ID regex ^[a-zA-Z0-9_-]{1,128}$
 * - ownerId === uid
 * - Numeric and string bounds from firestore.rules
 * - Parent pet existence (exists / existsAfter) before writing child records
 */
function createRuleEnforcedCloudAdapter(store: SimulatedFirestoreStore): CloudSyncAdapter {
  const ensureUserPets = (uid: string) => {
    let col = store.pets.get(uid);
    if (!col) {
      col = new Map();
      store.pets.set(uid, col);
    }
    return col;
  };

  const ensureUserRecords = (uid: string) => {
    let col = store.records.get(uid);
    if (!col) {
      col = new Map();
      store.records.set(uid, col);
    }
    return col;
  };

  const validatePetData = (uid: string, id: string, data: Omit<CloudPetDoc, 'id' | 'existsInCloud'>) => {
    assert.ok(isValidFirestoreId(id), `Invalid Firestore pet ID: ${id}`);
    assert.equal(data.ownerId, uid, 'pet.ownerId must match authenticated uid');
    assert.ok(data.name.length >= 1 && data.name.length <= 80, 'pet.name length out of bounds');
    assert.ok(data.breedId.length >= 1 && data.breedId.length <= 80, 'pet.breedId length out of bounds');
    assert.ok(data.weightKg >= 0.3 && data.weightKg <= 130, 'pet.weightKg out of bounds');
    assert.ok(data.ageYears >= 0 && data.ageYears <= 30, 'pet.ageYears out of bounds');
    assert.ok(data.encryptedNotes.length <= 4000, 'pet.encryptedNotes exceeds 4000 chars');
  };

  const validateRecordData = (
    uid: string,
    id: string,
    data: Omit<CloudRecordDoc, 'id' | 'existsInCloud'>,
    petsSnapshot: Map<string, CloudPetDoc>
  ) => {
    assert.ok(isValidFirestoreId(id), `Invalid Firestore record ID: ${id}`);
    assert.equal(data.ownerId, uid, 'record.ownerId must match authenticated uid');
    assert.ok(isValidFirestoreId(data.petId), `Invalid record.petId: ${data.petId}`);
    assert.ok(
      petsSnapshot.has(data.petId),
      `Firestore rule violation: parent pet "${data.petId}" does not exist for record "${id}"`
    );
    assert.ok(data.title.length >= 1 && data.title.length <= 160, 'record.title length out of bounds');
    assert.ok(data.date.length >= 1 && data.date.length <= 40, 'record.date length out of bounds');
    assert.ok(data.encryptedPayload.length <= 10000, 'record.encryptedPayload exceeds 10000 chars');
  };

  return {
    async readUserExists(uid: string): Promise<boolean> {
      return store.users.has(uid);
    },

    async upsertUser(uid: string, data: CloudUserPayload, exists: boolean): Promise<void> {
      assert.equal(data.ownerId, uid, 'user.ownerId must match uid');
      assert.equal(store.users.has(uid), exists, 'upsertUser exists flag mismatch');
      assert.ok(data.displayName.length >= 1 && data.displayName.length <= 100);
      assert.ok(data.reminderIntervalHours >= 1 && data.reminderIntervalHours <= 720);
      store.users.set(uid, { ...data });
    },

    async readPrivateExists(uid: string): Promise<boolean> {
      return store.privateProfiles.has(uid);
    },

    async upsertPrivate(uid: string, data: CloudPrivatePayload, exists: boolean): Promise<void> {
      assert.equal(data.ownerId, uid, 'private.ownerId must match uid');
      assert.equal(store.privateProfiles.has(uid), exists, 'upsertPrivate exists flag mismatch');
      assert.ok(data.email.length <= 160);
      assert.ok(data.phone.length <= 40);
      assert.ok(data.vetContact.length <= 240);
      store.privateProfiles.set(uid, { ...data });
    },

    async listPets(uid: string): Promise<CloudPetDoc[]> {
      return Array.from(ensureUserPets(uid).values()).map((p) => ({ ...p, existsInCloud: true }));
    },

    async listRecords(uid: string): Promise<CloudRecordDoc[]> {
      return Array.from(ensureUserRecords(uid).values()).map((r) => ({ ...r, existsInCloud: true }));
    },

    async commitBatch(uid: string, ops: CloudBatchOp[]): Promise<void> {
      const stagedPets = new Map(ensureUserPets(uid));
      const stagedRecords = new Map(ensureUserRecords(uid));

      // Execute operations atomically in order so parent pet writes happen before child record writes
      for (const op of ops) {
        if (op.kind === 'setPet') {
          validatePetData(uid, op.id, op.data);
          stagedPets.set(op.id, { id: op.id, ...op.data, existsInCloud: true });
        } else if (op.kind === 'updatePet') {
          assert.ok(stagedPets.has(op.id), `Cannot update non-existent pet ${op.id}`);
          validatePetData(uid, op.id, op.data);
          stagedPets.set(op.id, { id: op.id, ...op.data, existsInCloud: true });
        } else if (op.kind === 'deletePet') {
          stagedPets.delete(op.id);
        } else if (op.kind === 'setRecord') {
          validateRecordData(uid, op.id, op.data, stagedPets);
          stagedRecords.set(op.id, { id: op.id, ...op.data, existsInCloud: true });
        } else if (op.kind === 'updateRecord') {
          assert.ok(stagedRecords.has(op.id), `Cannot update non-existent record ${op.id}`);
          validateRecordData(uid, op.id, op.data, stagedPets);
          stagedRecords.set(op.id, { id: op.id, ...op.data, existsInCloud: true });
        } else if (op.kind === 'deleteRecord') {
          stagedRecords.delete(op.id);
        }
      }

      store.pets.set(uid, stagedPets);
      store.records.set(uid, stagedRecords);
      store.commitHistory.push(ops);
    },
  };
}

const TEST_USER: AuthenticatedCloudUser = {
  uid: 'uid_tutor_gabriel_001',
  email: 'tutor@amordequatropatas.app',
  displayName: 'Gabriel Tutor',
  emailVerified: true,
};

test('Fluxo crítico E2E: cadastro de pet -> adição de vacina -> sincronização em nuvem', async () => {
  const store = createSimulatedFirestoreStore();
  const adapter = createRuleEnforcedCloudAdapter(store);

  // 1. Estado inicial padrão
  const initialState = getDefaultState();
  assert.equal(initialState.pets.length, 1);

  // 2. Cadastro de novo pet (Luna, Golden Retriever)
  const { nextState: stateWithPet, createdPet } = createPetInState(initialState, {
    id: 'pet_luna_e2e',
    name: 'Luna',
    breedId: 'golden-retriever',
    weightKg: 26.5,
    ageYears: 3,
    size: 'grande',
    activityLevel: 'ativo',
    neutered: true,
    notes: 'Alérgica a frango; prefere ração de salmão.',
  });

  assert.equal(stateWithPet.pets.length, 2);
  assert.equal(stateWithPet.activePetId, createdPet.id);
  assert.equal(createdPet.name, 'Luna');

  // 3. Adição de vacina vinculada à Luna
  const { nextState: stateWithVaccine, createdVaccine } = addVaccineInState(
    stateWithPet,
    createdPet.id,
    {
      id: 'vac_luna_v10',
      name: 'V10 Importada (Reforço)',
      dose: 'Dose Anual',
      appliedDate: '2026-11-01',
      nextDueDate: '2027-11-01',
      vetName: 'Dra. Marina Silva — Clínica Vet Vida',
      completed: true,
      notes: 'Aplicada no membro posterior direito, sem reação.',
    }
  );

  assert.equal(stateWithVaccine.vaccines[0].id, createdVaccine.id);
  assert.equal(stateWithVaccine.vaccines[0].petId, createdPet.id);

  // 4. Sincronização em nuvem (Cloud Firestore adapter)
  await syncStateToFirestore(adapter, stateWithVaccine, TEST_USER, null);

  // Valida que conta e perfil privado foram sincronizados
  assert.ok(store.users.has(TEST_USER.uid), 'User document should exist in cloud');
  assert.ok(store.privateProfiles.has(TEST_USER.uid), 'Private profile should exist in cloud');

  // Valida que ambos os pets existem na nuvem e a Luna foi persistida com seus dados
  const cloudPets = await adapter.listPets(TEST_USER.uid);
  const lunaCloud = cloudPets.find((p) => p.id === 'pet_luna_e2e');
  assert.ok(lunaCloud, 'Pet Luna must be synced to Firestore');
  assert.equal(lunaCloud.breedId, 'golden-retriever');
  assert.equal(lunaCloud.weightKg, 26.5);

  // Valida que a vacina da Luna foi persistida vinculada ao petId correto
  const cloudRecords = await adapter.listRecords(TEST_USER.uid);
  const lunaVaccineCloud = cloudRecords.find((r) => r.id === 'vac_luna_v10');
  assert.ok(lunaVaccineCloud, 'Luna vaccine must be synced to Firestore records');
  assert.equal(lunaVaccineCloud.type, 'vaccine');
  assert.equal(lunaVaccineCloud.petId, 'pet_luna_e2e');
  assert.equal(lunaVaccineCloud.completed, true);

  const parsedPayload = JSON.parse(lunaVaccineCloud.encryptedPayload) as {
    id: string;
    petId: string;
    name: string;
    vetName: string;
  };
  assert.equal(parsedPayload.id, 'vac_luna_v10');
  assert.equal(parsedPayload.petId, 'pet_luna_e2e');
  assert.equal(parsedPayload.name, 'V10 Importada (Reforço)');

  // Valida que a verificação de integridade pós-sincronização reporta estado saudável
  const integrity = await verifyAndRepairFirestoreIntegrity(
    adapter,
    TEST_USER.uid,
    stateWithVaccine,
    null
  );
  assert.equal(integrity.report.healthy, true);
  assert.deepEqual(integrity.report.removedCloudOrphanIds, []);
  assert.deepEqual(integrity.report.removedLocalOrphanIds, []);
});

test('Verificação de integridade na inicialização: remove órfãos do Firestore e repara inconsistências de sync', async () => {
  const store = createSimulatedFirestoreStore();
  const adapter = createRuleEnforcedCloudAdapter(store);

  // Estado inicial sincronizado com apenas 1 pet real no cloud ("pet_thor")
  const baseState = getDefaultState();
  const { nextState: syncedState, createdPet: thor } = createPetInState(baseState, {
    id: 'pet_thor_sync',
    name: 'Thor',
    breedId: 'srd-caramelo',
    weightKg: 18,
  });

  // Seed direto na nuvem simulando um estado inconsistente legado:
  // - Apenas pet_thor_sync existe na coleção pets
  // - Existem registros órfãos apontando para pet deletado ("pet_deleted_legacy")
  // - Existe registro com payload JSON corrompido e outro com petId interno divergente
  const userPetsCol = new Map<string, CloudPetDoc>();
  userPetsCol.set(thor.id, {
    id: thor.id,
    ownerId: TEST_USER.uid,
    name: thor.name,
    breedId: thor.breedId,
    weightKg: thor.weightKg,
    ageYears: thor.ageYears,
    size: thor.size,
    activityLevel: thor.activityLevel,
    neutered: thor.neutered,
    encryptedNotes: thor.notes,
    existsInCloud: true,
  });
  store.pets.set(TEST_USER.uid, userPetsCol);

  const userRecordsCol = new Map<string, CloudRecordDoc>();
  userRecordsCol.set('vac_orphan_1', {
    id: 'vac_orphan_1',
    ownerId: TEST_USER.uid,
    petId: 'pet_deleted_legacy',
    type: 'vaccine',
    title: 'Vacina Órfã',
    date: '2025-05-10',
    completed: true,
    encryptedPayload: JSON.stringify({ id: 'vac_orphan_1', petId: 'pet_deleted_legacy' }),
    existsInCloud: true,
  });
  userRecordsCol.set('diary_corrupt_1', {
    id: 'diary_corrupt_1',
    ownerId: TEST_USER.uid,
    petId: thor.id,
    type: 'diary',
    title: 'Diário Corrompido',
    date: '2026-01-01',
    completed: true,
    encryptedPayload: '{json_invalido_sem_fechamento',
    existsInCloud: true,
  });
  userRecordsCol.set('rot_payload_mismatch', {
    id: 'rot_payload_mismatch',
    ownerId: TEST_USER.uid,
    petId: thor.id,
    type: 'routine',
    title: 'Rotina com petId órfão interno',
    date: '2026-01-01',
    completed: false,
    encryptedPayload: JSON.stringify({ id: 'rot_payload_mismatch', petId: 'pet_ghost_999' }),
    existsInCloud: true,
  });
  store.records.set(TEST_USER.uid, userRecordsCol);

  // No estado local: temos um novo pet criado offline + vacina offline que ainda não foram pro Firestore,
  // além de uma rotina órfã local e activePetId apontando para pet inexistente.
  const { nextState: withOfflinePet, createdPet: offlinePet } = createPetInState(syncedState, {
    id: 'pet_mel_offline',
    name: 'Mel',
    breedId: 'poodle',
    weightKg: 6.5,
  });
  const { nextState: withOfflineVaccine, createdVaccine: offlineVaccine } = addVaccineInState(
    withOfflinePet,
    offlinePet.id,
    {
      id: 'vac_mel_raiva',
      name: 'Antirrábica',
      dose: 'Anual',
      appliedDate: '2026-10-15',
      nextDueDate: '2027-10-15',
      vetName: 'Vet Central',
      completed: true,
      notes: '',
    }
  );

  const dirtyLocalState = {
    ...withOfflineVaccine,
    activePetId: 'pet_inexistente_99',
    routines: [
      ...withOfflineVaccine.routines,
      {
        id: 'rot_local_orphan',
        petId: 'pet_inexistente_99',
        title: 'Rotina Órfã Local',
        time: '09:00',
        category: 'exercicio' as const,
        completedToday: false,
        streakDays: 0,
      },
    ],
  };

  // Executa rotina de verificação de integridade da inicialização
  const { report, repairedLocalState } = await verifyAndRepairFirestoreIntegrity(
    adapter,
    TEST_USER.uid,
    dirtyLocalState,
    null
  );

  assert.equal(report.healthy, false);
  assert.deepEqual(
    new Set(report.removedCloudOrphanIds),
    new Set(['vac_orphan_1', 'diary_corrupt_1', 'rot_payload_mismatch'])
  );
  assert.deepEqual(report.removedLocalOrphanIds, ['rot_local_orphan']);
  assert.equal(report.repairedActivePetId, true);
  assert.ok(repairedLocalState.pets.some((p) => p.id === repairedLocalState.activePetId));
  assert.ok(!repairedLocalState.routines.some((r) => r.id === 'rot_local_orphan'));

  // Deve ter reparado automaticamente enviando pet_mel_offline e vac_mel_raiva ao Firestore
  assert.ok(report.repairedMissingCloudPetIds.includes(offlinePet.id));
  assert.ok(report.repairedMissingCloudRecordIds.includes(offlineVaccine.id));

  // Confirma estado final no Firestore: zero órfãos e Mel + vacina presentes
  const finalCloudPets = await adapter.listPets(TEST_USER.uid);
  const finalCloudRecords = await adapter.listRecords(TEST_USER.uid);
  assert.ok(finalCloudPets.some((p) => p.id === offlinePet.id));
  assert.ok(finalCloudRecords.some((r) => r.id === offlineVaccine.id));
  assert.ok(!finalCloudRecords.some((r) => r.id === 'vac_orphan_1'));
  assert.ok(!finalCloudRecords.some((r) => r.id === 'diary_corrupt_1'));
  assert.ok(!finalCloudRecords.some((r) => r.id === 'rot_payload_mismatch'));

  // Segunda execução deve confirmar integridade 100% saudável
  const secondPass = await verifyAndRepairFirestoreIntegrity(
    adapter,
    TEST_USER.uid,
    repairedLocalState,
    null
  );
  assert.equal(secondPass.report.healthy, true);
});

test('Exclusão de pet remove registros em cascata do Firestore sem deixar órfãos', async () => {
  const store = createSimulatedFirestoreStore();
  const adapter = createRuleEnforcedCloudAdapter(store);

  const base = getDefaultState();
  const { nextState: s1, createdPet: rex } = createPetInState(base, {
    id: 'pet_rex_cascade',
    name: 'Rex',
    breedId: 'pastor-alemao',
    weightKg: 34,
  });
  const { nextState: s2 } = addVaccineInState(s1, rex.id, {
    id: 'vac_rex_leish',
    name: 'Leishmaniose',
    dose: 'Reforço',
    appliedDate: '2026-09-01',
    nextDueDate: '2027-09-01',
    vetName: 'Vet Sul',
    completed: true,
    notes: '',
  });

  await syncStateToFirestore(adapter, s2, TEST_USER, null);

  const afterDeleteState = deletePetInState(s2, rex.id);
  assert.ok(!afterDeleteState.pets.some((p) => p.id === rex.id));
  assert.ok(!afterDeleteState.vaccines.some((v) => v.petId === rex.id));

  await syncStateToFirestore(adapter, afterDeleteState, TEST_USER, null);

  const cloudPets = await adapter.listPets(TEST_USER.uid);
  const cloudRecords = await adapter.listRecords(TEST_USER.uid);
  assert.ok(!cloudPets.some((p) => p.id === rex.id), 'Deleted pet must be removed from Firestore');
  assert.ok(
    !cloudRecords.some((r) => r.id === 'vac_rex_leish' || r.petId === rex.id),
    'Records belonging to deleted pet must be removed from Firestore'
  );

  const check = await verifyAndRepairFirestoreIntegrity(
    adapter,
    TEST_USER.uid,
    afterDeleteState,
    null
  );
  assert.equal(check.report.healthy, true);
});

test('Integridade com E2EE bloqueado remove órfãos óbvios sem sobrescrever registros criptografados válidos', async () => {
  const store = createSimulatedFirestoreStore();
  const adapter = createRuleEnforcedCloudAdapter(store);

  const salt = generateSalt();
  const key = await deriveEncryptionKey('SenhaFortePet#2026', salt);

  const base = getDefaultState();
  base.user.e2eeEnabled = true;
  base.user.e2eeSalt = salt;

  const { nextState: s1, createdPet: luna } = createPetInState(base, {
    id: 'pet_e2ee_luna',
    name: 'Luna E2EE',
    breedId: 'border-collie',
    weightKg: 19,
    notes: 'Histórico clínico confidencial',
  });
  const { nextState: s2, createdVaccine } = addVaccineInState(s1, luna.id, {
    id: 'vac_e2ee_v10',
    name: 'V10 Confidencial',
    dose: 'Anual',
    appliedDate: '2026-11-20',
    nextDueDate: '2027-11-20',
    vetName: 'Clínica Segura',
    completed: true,
    notes: 'Lote protegido',
  });

  // Sync inicial com chave desbloqueada
  await syncStateToFirestore(adapter, s2, TEST_USER, key);

  const originalEncryptedRecord = (await adapter.listRecords(TEST_USER.uid)).find(
    (r) => r.id === createdVaccine.id
  );
  assert.ok(originalEncryptedRecord?.encryptedPayload.startsWith('E2EEv1:'));

  // Injeta registro órfão criptografado apontando para pet inexistente
  const recordsMap = store.records.get(TEST_USER.uid)!;
  recordsMap.set('vac_e2ee_orphan', {
    id: 'vac_e2ee_orphan',
    ownerId: TEST_USER.uid,
    petId: 'pet_e2ee_deleted',
    type: 'vaccine',
    title: 'Vacina Órfã E2EE',
    date: '2026-01-01',
    completed: true,
    encryptedPayload: await encryptText(JSON.stringify({ id: 'vac_e2ee_orphan', petId: 'pet_e2ee_deleted' }), key),
    existsInCloud: true,
  });

  // Executa verificação de integridade com E2EE bloqueado (e2eeKey = null)
  const { report } = await verifyAndRepairFirestoreIntegrity(adapter, TEST_USER.uid, s2, null);

  assert.deepEqual(report.removedCloudOrphanIds, ['vac_e2ee_orphan']);

  const remainingRecords = await adapter.listRecords(TEST_USER.uid);
  assert.ok(!remainingRecords.some((r) => r.id === 'vac_e2ee_orphan'));
  const survivingValid = remainingRecords.find((r) => r.id === createdVaccine.id);
  assert.equal(
    survivingValid?.encryptedPayload,
    originalEncryptedRecord?.encryptedPayload,
    'Encrypted record must stay untouched while vault is locked'
  );
});

test('Histórico de peso (Recharts): ordena cronologicamente e detecta tendência de sobrepeso pela raça', () => {
  const base = getDefaultState();
  const { createdPet } = createPetInState(base, {
    id: 'pet_weight_trend',
    name: 'Bidu',
    breedId: 'golden-retriever',
    weightKg: 41.5,
  });
  const golden = findBreedById('golden-retriever');
  assert.ok(golden);

  const diaryEntries = [
    {
      id: 'd_w3',
      petId: createdPet.id,
      date: '2026-11-15',
      category: 'peso' as const,
      title: 'Pesagem novembro',
      notes: 'Ganho recente',
      weightKg: 41.5,
    },
    {
      id: 'd_w1',
      petId: createdPet.id,
      date: '2026-06-10',
      category: 'peso' as const,
      title: 'Pesagem junho',
      notes: 'Faixa ideal',
      weightKg: 31.0,
    },
    {
      id: 'd_w2',
      petId: createdPet.id,
      date: '2026-09-01',
      category: 'consulta' as const,
      title: 'Checkup setembro',
      notes: 'Leve aumento',
      weightKg: 35.0,
    },
  ];

  const series = buildWeightHistorySeries(createdPet, diaryEntries, golden);
  assert.equal(series.length, 3);
  assert.equal(series[0].date, '2026-06-10');
  assert.equal(series[0].weightKg, 31.0);
  assert.equal(series[2].date, '2026-11-15');
  assert.equal(series[2].weightKg, 41.5);

  const analysis = analyzeWeightTrend(series, golden);
  assert.equal(analysis.direction, 'up');
  assert.equal(analysis.deltaKg, 10.5);
  assert.equal(analysis.statusTone, 'alert');
  assert.match(analysis.headline, /sobrepeso/i);
});

test('Agendador de lembretes personalizados (Hora da Ração, Passeio, Medicação): dispara no horário exato sem duplicidade', () => {
  const base = getDefaultState();
  const pet = base.pets[0];

  const routines = [
    {
      id: 'rem_racao',
      petId: pet.id,
      title: 'Ração Super Premium',
      time: '08:00',
      category: 'alimentacao' as const,
      completedToday: false,
      streakDays: 3,
      reminderEnabled: true,
      reminderType: 'racao' as const,
    },
    {
      id: 'rem_passeio',
      petId: pet.id,
      title: 'Passeio no parque',
      time: '17:30',
      category: 'exercicio' as const,
      completedToday: false,
      streakDays: 2,
      reminderEnabled: true,
      reminderType: 'passeio' as const,
    },
    {
      id: 'rem_med',
      petId: pet.id,
      title: 'Condroprotetor diário',
      time: '20:00',
      category: 'medicacao' as const,
      completedToday: false,
      streakDays: 5,
      reminderEnabled: false,
      reminderType: 'medicacao' as const,
    },
  ];

  const morning = new Date(2026, 10, 29, 8, 0, 12);
  const notified = new Set<string>();
  const dueMorning = findDueRoutineReminders(routines, [pet], morning, notified);

  assert.equal(dueMorning.length, 1);
  assert.equal(dueMorning[0].task.id, 'rem_racao');
  assert.match(dueMorning[0].title, /Hora da Ração/);

  // Deduplica no mesmo dia/horário
  notified.add(dueMorning[0].dedupeKey);
  const dueMorningAgain = findDueRoutineReminders(
    routines,
    [pet],
    new Date(2026, 10, 29, 8, 1, 0),
    notified
  );
  assert.equal(dueMorningAgain.length, 0);

  // Tarde dispara Passeio e ignora Medicação (reminderEnabled = false)
  const afternoon = new Date(2026, 10, 29, 17, 30, 0);
  const dueAfternoon = findDueRoutineReminders(routines, [pet], afternoon, notified);
  assert.equal(dueAfternoon.length, 1);
  assert.equal(dueAfternoon[0].task.id, 'rem_passeio');
  assert.match(dueAfternoon[0].title, /Hora do Passeio/);

  const medPreview = formatReminderNotification(routines[2], pet.name);
  assert.match(medPreview.title, /Hora da Medicação/);
});

test('Estado inicial fornece evolução multi-ponto de peso e diferencia pesagens no mesmo dia', () => {
  const base = getDefaultState();
  const pet = base.pets[0];
  const breed = findBreedById(pet.breedId);
  const initialSeries = buildWeightHistorySeries(pet, base.diary, breed);
  assert.ok(initialSeries.length >= 3, 'Deve exibir ao menos 3 pontos iniciais na curva de peso');
  assert.ok(initialSeries[0].weightKg <= initialSeries[initialSeries.length - 1].weightKg);

  const sameDay = buildWeightHistorySeries(
    pet,
    [
      {
        id: 'diary_1001',
        petId: pet.id,
        date: '2026-11-29',
        category: 'peso',
        title: 'Manhã',
        notes: '',
        weightKg: 18.0,
      },
      {
        id: 'diary_1002',
        petId: pet.id,
        date: '2026-11-29',
        category: 'peso',
        title: 'Noite',
        notes: '',
        weightKg: 18.3,
      },
    ],
    breed
  );
  assert.equal(sameDay[0].dateLabel, '29/11/26');
  assert.equal(sameDay[1].dateLabel, '29/11/26 (#2)');
});

test('Curva de crescimento da raça (brazilBreeds) modela filhotes e avalia peso esperado vs atual', () => {
  const golden = findBreedById('golden-retriever');
  assert.ok(golden, 'Golden Retriever deve existir em brazilBreeds');

  // Crescimento monotônico de 2m até maturidade (porte grande = 16m)
  const avgAdult = (golden.weightRange.min + golden.weightRange.max) / 2;
  const w2m = getBreedExpectedWeightForAge(avgAdult, golden.size, 2);
  const w6m = getBreedExpectedWeightForAge(avgAdult, golden.size, 6);
  const w16m = getBreedExpectedWeightForAge(avgAdult, golden.size, 16);
  assert.ok(w2m < w6m && w6m < w16m, 'Peso esperado deve crescer até a maturidade');
  assert.equal(w16m, Number(avgAdult.toFixed(1)));

  const base = getDefaultState();
  const puppy = {
    ...base.pets[0],
    name: 'Thor Filhote',
    breedId: golden.id,
    size: golden.size,
    ageYears: 0.5, // ~6 meses
    weightKg: w6m,
  };

  const growthSeries = buildBreedGrowthComparisonSeries(puppy, golden);
  const petSlot = growthSeries.find((pt) => pt.petWeightKg !== undefined);
  assert.ok(petSlot, 'Deve posicionar o peso do cão no marco de idade correspondente');
  assert.equal(petSlot.ageMonths, 6);
  assert.equal(petSlot.petWeightKg, Number(w6m.toFixed(1)));

  const healthyEval = evaluateBreedGrowthComparison(puppy, golden);
  assert.equal(healthyEval.statusTone, 'healthy');
  assert.match(healthyEval.statusLabel, /dentro do esperado/);

  const heavyAdult = {
    ...puppy,
    ageYears: 3,
    weightKg: golden.weightRange.max + 10,
  };
  const overweightEval = evaluateBreedGrowthComparison(heavyAdult, golden);
  assert.equal(overweightEval.statusTone, 'alert');
  assert.match(overweightEval.statusLabel, /Acima da média/);
});

test('Dicas curtas de treinamento variam por nível de atividade e integram porte da raça', () => {
  const base = getDefaultState();
  const basePet = base.pets[0];
  const miniBreed = findBreedById('srd-mini');
  const giantBreed = findBreedById('srd-gigante');
  assert.ok(miniBreed && giantBreed, 'Raças de porte mini e gigante devem existir');

  const sedentaryMiniPlan = getTrainingAndExercisePlan(
    { ...basePet, activityLevel: 'sedentario', size: 'mini' },
    miniBreed
  );
  assert.equal(sedentaryMiniPlan.activityLevel, 'sedentario');
  assert.equal(sedentaryMiniPlan.effectiveSize, 'mini');
  assert.equal(sedentaryMiniPlan.trainingTips.length, 3);
  assert.ok(sedentaryMiniPlan.sizeExercises.length >= 2);
  assert.match(sedentaryMiniPlan.trainingTips[0].title, /Micro-treinos/);

  const athleteLargePlan = getTrainingAndExercisePlan(
    { ...basePet, activityLevel: 'atleta', size: 'gigante' },
    giantBreed
  );
  assert.equal(athleteLargePlan.activityLevel, 'atleta');
  assert.equal(athleteLargePlan.effectiveSize, 'gigante');
  assert.equal(athleteLargePlan.trainingTips.length, 3);
  assert.notEqual(
    athleteLargePlan.trainingTips[0].id,
    sedentaryMiniPlan.trainingTips[0].id,
    'Dicas de treinamento devem diferir entre cão sedentário e atleta'
  );
  assert.notEqual(
    athleteLargePlan.sizeExercises[0].id,
    sedentaryMiniPlan.sizeExercises[0].id,
    'Sugestões de exercício devem diferir conforme o porte da raça'
  );
});



