/**
 * Dirty Dozen Security Invariant Verification Suite for Amor de Quatro Patas.
 * Mirrors the 12 adversarial payloads documented in security_spec.md.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expectedResult: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Cross-Tenant Read',
    path: '/users/userA/pets/pet1',
    operation: 'get',
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-Tenant List',
    path: '/users/userA/records',
    operation: 'list',
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Identity Spoofing on Create',
    path: '/users/userB/pets/pet1',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: { ownerId: 'userA', name: 'Rex', breedId: 'srd-medio', weightKg: 15, ageYears: 3, size: 'medio', activityLevel: 'moderado', neutered: true },
  },
  {
    id: 4,
    name: 'Unverified Email Write',
    path: '/users/userA/pets/pet1',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow / Ghost Field Injection',
    path: '/users/userA',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: { ownerId: 'userA', displayName: 'Tutor', themeMode: 'system', twoFactorEnabled: false, notificationsEnabled: true, reminderIntervalHours: 24, isAdmin: true },
  },
  {
    id: 6,
    name: 'OwnerId Mutation on Update',
    path: '/users/userA/pets/pet1',
    operation: 'update',
    expectedResult: 'PERMISSION_DENIED',
    payload: { ownerId: 'userB' },
  },
  {
    id: 7,
    name: 'Timestamp Forgery on Create',
    path: '/users/userA/records/rec1',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 8,
    name: 'CreatedAt Mutation on Update',
    path: '/users/userA/records/rec1',
    operation: 'update',
    expectedResult: 'PERMISSION_DENIED',
    payload: { createdAt: '2026-01-01T00:00:00Z' },
  },
  {
    id: 9,
    name: 'ID Poisoning',
    path: `/users/userA/pets/${'a'.repeat(200)}`,
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Denial of Wallet Payload',
    path: '/users/userA/records/rec1',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: { encryptedPayload: 'x'.repeat(10001) },
  },
  {
    id: 11,
    name: 'Orphaned Record Creation',
    path: '/users/userA/records/rec1',
    operation: 'create',
    expectedResult: 'PERMISSION_DENIED',
    payload: { ownerId: 'userA', petId: 'ghost_pet', type: 'diary', title: 'Test', date: '2026-11-29', completed: false, encryptedPayload: 'abc' },
  },
  {
    id: 12,
    name: 'PII Leak Attempt',
    path: '/users/userA/private/profile',
    operation: 'get',
    expectedResult: 'PERMISSION_DENIED',
  },
];
