# Security Specification — Amor de Quatro Patas

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections (`private`, `pets`, `records`) MUST be owned exclusively by the authenticated, email-verified user whose `request.auth.uid == userId`.
2. `ownerId` MUST equal `request.auth.uid` on creation and remain immutable on every update.
3. `createdAt` MUST equal `request.time` on creation and remain immutable on update; `updatedAt` MUST equal `request.time` on both create and update.
4. No shadow/ghost fields are permitted (`keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update).
5. All string fields enforce explicit `.size()` bounds; all document IDs (`userId`, `petId`, `recordId`) match `^[a-zA-Z0-9_\\-]+$` and `<= 128` chars.
6. PII (`email`, `phone`, `vetContact`, `totpSecretEncrypted`) is isolated in `/users/{userId}/private/{docId}` and never readable by other users.
7. Every `PetRecord` MUST reference an existing parent `/users/{userId}/pets/{petId}` document verified via `exists()`.

## 2. Dirty Dozen Attack Payloads (All Must Yield PERMISSION_DENIED)
1. **Cross-Tenant Read**: User B attempts `get(/users/userA/pets/pet1)`.
2. **Cross-Tenant List**: User B attempts `list(/users/userA/records)`.
3. **Identity Spoofing on Create**: User B attempts to create `/users/userB/pets/pet1` with `ownerId: "userA"`.
4. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts write to `/users/userA/pets/pet1`.
5. **Shadow / Ghost Field Injection**: User A creates `/users/userA` including an extra field `isAdmin: true`.
6. **OwnerId Mutation on Update**: User A updates `/users/userA/pets/pet1` changing `ownerId` to `"userB"`.
7. **Timestamp Forgery on Create**: User A creates `/users/userA/records/rec1` with client-supplied past `createdAt`.
8. **CreatedAt Mutation on Update**: User A updates `/users/userA/records/rec1` modifying `createdAt`.
9. **ID Poisoning**: User A writes to `/users/userA/pets/${"a".repeat(200)}` or `/users/userA/pets/invalid$id`.
10. **Denial of Wallet Payload**: User A writes `encryptedPayload` exceeding 10,000 characters.
11. **Orphaned Record Creation**: User A creates `/users/userA/records/rec1` referencing a non-existent `petId: "ghost_pet"`.
12. **PII Leak Attempt**: Unauthenticated or non-owner user requests `/users/userA/private/profile`.
