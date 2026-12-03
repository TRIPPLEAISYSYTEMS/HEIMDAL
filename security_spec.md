# Heimdal Firestore Security Specification

## 1. Data Invariants
1. **Owner-Isolated Identity**: A `/users/{userId}` document can only be read, created, or updated by the verified Google-authenticated user whose `request.auth.uid == userId`, `data.uid == request.auth.uid`, `data.email == request.auth.token.email`, and `photoURL` is either empty or `https://`.
2. **Master Gate Sync**: A `/users/{userId}/workspaces/primary` document cannot exist without a verified parent `/users/{userId}` document belonging to `request.auth.uid`, and `ownerId` and `schemaVersion` are immutable after creation; direct workspace document deletion is disabled (`allow delete: if false`).
3. **Server-Authoritative Timestamps**: Both `createdAt` and `updatedAt` must equal `request.time` on creation; `createdAt` is immutable on update and `updatedAt` must equal `request.time`.
4. **No Collection Scraping**: `allow list` is disabled (`false`) across `/users` and `/users/{userId}/workspaces` because the client exclusively reads deterministic document IDs (`users/{uid}` and `users/{uid}/workspaces/primary`).
5. **Strict Key & Bounds Validation**: Shadow fields, oversized strings, negative streak counters, non-map array items (head and tail), and oversized arrays (> cap) are rejected on every `create` and `update`.

## 2. Adversarial Payloads ("Dirty Dozen")
1. **Identity & Email-Claim Spoofing on User Create**: Write `/users/{uid}` with `uid: "attackerUid"` or mismatched `email` != `request.auth.token.email` -> `PERMISSION_DENIED`.
2. **Unverified Email Bypass**: Write `/users/{uid}` with `request.auth.token.email_verified == false` -> `PERMISSION_DENIED`.
3. **PII Read Leak & Avatar URI Injection**: Read `/users/otherUid` or write `photoURL: "javascript:alert(1)"` -> `PERMISSION_DENIED`.
4. **List Scraping**: Query `collection(db, 'users')` or `collection(db, 'users', uid, 'workspaces')` -> `PERMISSION_DENIED`.
5. **Shadow / Ghost Field Injection**: Create/update workspace with extra key `isAdmin: true` -> `PERMISSION_DENIED`.
6. **Document ID Poisoning & Probing**: Read/write workspace with `workspaceId != 'primary'`, 1,500-character ID, or `../admin` -> `PERMISSION_DENIED`.
7. **Orphan Workspace Write**: Create `/users/{uid}/workspaces/primary` without parent `/users/{uid}` existing -> `PERMISSION_DENIED`.
8. **Immutable Ownership / Schema Tampering & Destructive Delete**: Update `ownerId`/`schemaVersion` or call `deleteDoc` on `/users/{uid}/workspaces/primary` -> `PERMISSION_DENIED`.
9. **Timestamp Forgery**: Create or update workspace with client-supplied past `updatedAt` != `request.time` -> `PERMISSION_DENIED`.
10. **Array Element Type Poisoning**: Write `priorityTasks: [{...}, "malicious-string"]` or `priorityTasks: ["malicious-string"]` -> `PERMISSION_DENIED`.
11. **Denial of Wallet Size Exhaustion**: Write `displayName` of 5,000 chars or `workHistory` with 500 items -> `PERMISSION_DENIED`.
12. **Out-of-Range Route / Counter Manipulation**: Write `activeRoute: "admin"` or `smokeFreeDays: -99` -> `PERMISSION_DENIED`.
