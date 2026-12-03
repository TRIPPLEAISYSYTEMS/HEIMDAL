# Security Summary

**Reviewed Files**: 31
**Issues Resolved**: 7

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| User Profile Email Spoofing | `firestore.rules` | 106 | Any verified user could write an arbitrary `email` string into their own `/users/{uid}` document via direct database calls. | Medium | Fixed | Enforced `data.email == request.auth.token.email` in `isValidUser()` so stored profile emails must match the verified token claim. |
| Avatar URL Scheme Validation | `firestore.rules`, `src/lib/workspaceSync.ts`, `src/components/TopBar.tsx`, `src/components/MobileNavBar.tsx` | 108, 102, 38, 32 | Unchecked URL strings up to 512 characters were accepted for `photoURL` in Firestore rules and passed to `<img src>` avatar tags. | Medium | Fixed | Restricted `photoURL` in `firestore.rules` to empty or `https://.*` and enforced `safeHttpsUrl()` before Firestore writes and UI rendering. |
| Destructive Delete & Trailing Array Bypass | `firestore.rules` | 73, 228, 280 | Workspace reads allowed arbitrary `workspaceId` values, workspace deletion was allowed via direct SDK calls, and list checks only inspected element `0`. | Medium | Fixed | Locked `get` to `workspaceId == 'primary'`, disabled workspace deletion (`allow delete: if false;`), required `schemaVersion` immutability, and checked both first and last list items. |
| Unverified Email Sync Crashes | `src/context/AuthContext.tsx`, `src/context/WorkspaceContext.tsx` | 25, 391 | Client listeners and writes fired whenever `user` existed without checking `user.emailVerified`, triggering rule denials and app crashes for unverified sessions. | Medium | Fixed | Gated profile sync, offline flush, snapshot listeners, and cloud updates on `user.emailVerified`, keeping local offline work functional with a warning prompt. |
| Post-Logout Local Cache Residue | `src/context/AuthContext.tsx`, `src/lib/offlineCache.ts` | 109, 128 | Signing out left the user's private workspace mirror (`neural_track_workspace_v3_<uid>`) and pending edits cached in `localStorage` on shared devices. | High | Fixed | Added `clearUserLocalData(uid)` and invoked it inside `signOutUser()` so user-scoped mirrors and pending caches are removed on explicit sign-out. |
| Untrusted Storage Deserialization & Payload Overflow | `src/lib/offlineCache.ts`, `src/lib/workspaceSync.ts` | 22, 421 | Parsed `localStorage` and Firestore arrays were copied without stripping special prototype keys or bounding nested strings/arrays, risking prototype corruption and >1 MiB Firestore write lockouts. | High | Fixed | Added prototype-key filtering in `safeJsonParse()`, full field-allowlisted sanitizers for all entity arrays (`sanitizePersistedPayload`), and a 900 KB byte-budget trimmer (`enforceByteBudget`). |
| Unbounded Error Message Rendering & Referrer Leakage | `src/components/ErrorBoundary.tsx`, `index.html` | 19, 11 | Unexpected runtime errors rendered raw `error.message` strings in the fallback UI, and `index.html` lacked an explicit referrer policy meta tag. | Low | Fixed | Mapped non-JSON errors in `ErrorBoundary` to a safe generic message and added `<meta name="referrer" content="strict-origin-when-cross-origin" />`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Firestore PII & Ownership Isolation | `firestore.rules` | Default deny-all fallback (`/{document=**}`), collection scraping blocked (`allow list: if false`), verified-email and `request.auth.uid == userId` checks on every read/write, and parent document Master Gate verification. |
| Server-Authoritative Timestamps & Immutability | `firestore.rules` | Creation enforces `createdAt == request.time` and `updatedAt == request.time`; updates lock `uid`, `email`, `ownerId`, `schemaVersion`, and `createdAt` while restricting mutable fields via `affectedKeys().hasOnly(...)`. |
| XSS & DOM Sinks | `src/views/*`, `src/components/*` | React JSX text rendering is used throughout the codebase with zero `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `document.write` sinks. |
| Dependency Security (`bun audit`) | `bun.lock`, `package.json` | Audited installed dependencies via `bun audit`. The only two reported advisories reside in a transitive Node-only dependency (`@grpc/grpc-js@1.9.16` under `@firebase/firestore` for Node), which is unused and unreachable in the browser Vite bundle (`firebase@13.4.0`). |
| Firebase Configuration & Secrets | `firebase-applet-config.json`, `.env.example` | Only public Firebase Web client identifiers are bundled; no private server secrets, service account keys, or admin credentials exist in the client codebase. |

---

## PoC Verification

### User Profile Email Spoofing

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Token Claim Verification in Database Rules |
| Impact | Medium |
| Affected File | `firestore.rules:106` |
| Test Scenario | Authenticated user sends a direct `setDoc(doc(db, 'users', uid), { ..., email: 'spoofed-admin@example.com' })` request while signed in as `user@example.com`. |

#### How It Was Fixed
Added `data.email == request.auth.token.email` to `isValidUser()` in `firestore.rules` so the email written to `/users/{uid}` must match the signed-in Google token's verified email address.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Direct write arrives at `/users/{userId}` `allow create` rule (`firestore.rules:207`) | Enters rule evaluation |
| 2 | `isValidUser(incoming(), userId)` evaluates `data.email == request.auth.token.email` (`firestore.rules:106`) | `'spoofed-admin@example.com' == 'user@example.com'` evaluates to `false` |
| 3 | Firestore rejects the write operation | **Blocked (`PERMISSION_DENIED`)** |

#### Conclusion
**Fix Verified** - Verified users can no longer store arbitrary or spoofed email addresses in their profile document.

---

### Avatar URL Scheme Validation

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unvalidated External URL Scheme in Stored Data & UI |
| Impact | Medium |
| Affected File | `firestore.rules:108`, `src/lib/workspaceSync.ts:102`, `src/components/TopBar.tsx:38` |
| Test Scenario | Profile write or user object provides `photoURL: "javascript:alert(1)"` or `"http://insecure.example/avatar.png"`. |

#### How It Was Fixed
Enforced `data.photoURL == '' || data.photoURL.matches('^https://.*')` in `firestore.rules` and added `safeHttpsUrl()` in `src/lib/workspaceSync.ts` to strictly parse URLs and permit only `https:` before writing to Firestore or rendering `<img src>` avatars.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Malformed or non-HTTPS `photoURL` enters `syncUserProfileDoc()` (`src/context/AuthContext.tsx:29`) or `TopBar.tsx:38` | Passed to `safeHttpsUrl()` |
| 2 | `safeHttpsUrl()` parses the URL (`src/lib/workspaceSync.ts:108`) and checks `parsed.protocol !== 'https:'` | Returns empty string `''` |
| 3 | Even if bypassed via direct Firestore SDK call, `isValidUser()` checks `data.photoURL.matches('^https://.*')` (`firestore.rules:108`) | Rejects write and falls back to initials badge in UI |

#### Conclusion
**Fix Verified** - Both client rendering and database rules strictly allow only empty or valid `https://` avatar URLs.

---

### Destructive Delete & Trailing Array Poisoning

#### Summary
| Field | Value |
|---|---|
| Issue Type | Overly Permissive Workspace Delete/Read & Incomplete Array Validation |
| Impact | Medium |
| Affected File | `firestore.rules:73-86, 225-281` |
| Test Scenario | Direct SDK `deleteDoc` on `/users/{uid}/workspaces/primary`, `getDoc` on `/users/{uid}/workspaces/other`, or `priorityTasks: [{ id: '1' }, "poison"]`. |

#### How It Was Fixed
Locked `allow get` to `workspaceId == 'primary'`, changed `allow delete` to `false`, enforced `incoming().schemaVersion == existing().schemaVersion`, and updated `isValidMapList()` / `isValidStringList()` to validate both the first (`arr[0]`) and last (`arr[arr.size() - 1]`) elements.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Direct `deleteDoc` targets `/users/{uid}/workspaces/primary` (`firestore.rules:280`) | Hits `allow delete: if false;` -> Rejected |
| 2 | Direct `getDoc` targets `/users/{uid}/workspaces/other` (`firestore.rules:228`) | Fails `workspaceId == 'primary'` -> Rejected |
| 3 | Array payload `[{ id: '1' }, "poison"]` reaches `isValidMapList()` (`firestore.rules:76`) | `arr[arr.size() - 1] is map` is `false` -> **Rejected (`PERMISSION_DENIED`)** |

#### Conclusion
**Fix Verified** - Arbitrary workspace IDs, direct workspace deletions, schema version changes, and trailing non-map array items are blocked at the rule layer.

---

### Unverified Email Sync Crashes

#### Summary
| Field | Value |
|---|---|
| Issue Type | Client/Server Auth Policy Mismatch |
| Impact | Medium |
| Affected File | `src/context/AuthContext.tsx:25`, `src/context/WorkspaceContext.tsx:391` |
| Test Scenario | Session authenticates with `user.emailVerified === false` while Firestore rules enforce `request.auth.token.email_verified == true`. |

#### How It Was Fixed
Checked `user.emailVerified` before executing profile writes (`AuthContext.tsx:25`), workspace snapshot listeners (`WorkspaceContext.tsx:391`), and cloud sync mutations (`WorkspaceContext.tsx:542`), keeping local edits safely cached offline while notifying the user.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Auth state resolves with `user.emailVerified === false` | Triggers listener/sync hooks |
| 2 | `WorkspaceContext.tsx:391` evaluates `if (!user.emailVerified)` | Skips Firestore `onSnapshot` / writes and shows warning toast |
| 3 | Local edits fall back to `saveOfflineCache()` (`WorkspaceContext.tsx:544`) | **Handled Safely without `PERMISSION_DENIED` crash** |

#### Conclusion
**Fix Verified** - Unverified sessions no longer trigger unhandled Firestore permission crashes and remain usable locally.

---

### Post-Logout Local Cache Residue

#### Summary
| Field | Value |
|---|---|
| Issue Type | Sensitive Local Cache Persistence Across Sign-Out |
| Impact | High |
| Affected File | `src/context/AuthContext.tsx:109`, `src/lib/offlineCache.ts:128` |
| Test Scenario | User signs out on a shared browser; inspect `localStorage` for `neural_track_workspace_v3_<uid>` and `neural_track_offline_pending_v1`. |

#### How It Was Fixed
Implemented `clearUserLocalData(uid)` in `src/lib/offlineCache.ts` and called it upon successful `signOut(auth)` in `AuthContext.tsx` to purge the signed-out user's workspace mirror and pending offline queue owned by that `uid`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | User clicks Sign Out (`signOutUser` in `src/context/AuthContext.tsx:102`) | Captures `currentUid` before sign-out |
| 2 | `await signOut(auth)` completes | Calls `clearUserLocalData(currentUid)` (`src/context/AuthContext.tsx:109`) |
| 3 | `clearUserLocalData` removes `neural_track_workspace_v3_<uid>` and matching `ownerUid` offline cache (`src/lib/offlineCache.ts:132-136`) | **Private workspace data purged from browser storage** |

#### Conclusion
**Fix Verified** - Explicit sign-out removes the user's cached workspace state from `localStorage` on the device.

---

### Untrusted Storage Deserialization & Payload Overflow

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe Local Storage Parsing & Missing Payload Bounds |
| Impact | High |
| Affected File | `src/lib/offlineCache.ts:22, 49, 152`, `src/lib/workspaceSync.ts:421` |
| Test Scenario | Tampered `localStorage` entry containing `{"__proto__": {"polluted": true}, "priorityTasks": [{"scratchpad": "<1.2MB string>"}]}`. |

#### How It Was Fixed
Added `safeJsonParse()` in `src/lib/offlineCache.ts` to strip `__proto__`, `constructor`, and `prototype` keys during parsing, enforced strict field-allowlisted sanitization across every entity type in `src/lib/workspaceSync.ts`, and added `enforceByteBudget()` to keep payloads below Firestore's 1 MiB limit.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Tampered JSON enters `getOfflineCache()` or `readLocalWorkspaceMirror()` (`src/lib/offlineCache.ts:49, 158`) | Parsed via `safeJsonParse()` (`src/lib/offlineCache.ts:22`) |
| 2 | `__proto__` / `constructor` / `prototype` keys are dropped, then `sanitizePersistedPayload()` rebuilds fresh allowlisted objects (`src/lib/workspaceSync.ts:421`) | Oversized `scratchpad` clamped to 8,000 chars and prototype keys discarded |
| 3 | `enforceByteBudget()` verifies serialized byte size <= 900,000 bytes (`src/lib/workspaceSync.ts:395`) | **Handled Safely — no prototype pollution or >1 MiB sync lockouts** |

#### Conclusion
**Fix Verified** - Tampered `localStorage` or malformed remote payloads are sanitized, bounded, and normalized before entering React state or Firestore.

---

### Unbounded Error Message Rendering & Referrer Leakage

#### Summary
| Field | Value |
|---|---|
| Issue Type | Internal Error Detail Exposure & Missing Referrer Policy |
| Impact | Low |
| Affected File | `src/components/ErrorBoundary.tsx:19`, `index.html:11` |
| Test Scenario | Uncaught JavaScript error thrown during render or external asset request initiated from the page. |

#### How It Was Fixed
Updated `ErrorBoundary.getDerivedStateFromError()` to return a fixed user-friendly message for unexpected exceptions instead of echoing raw `error.message` strings, and added `<meta name="referrer" content="strict-origin-when-cross-origin" />` to `index.html`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Component throws an internal runtime error | Caught by `ErrorBoundary.getDerivedStateFromError` (`src/components/ErrorBoundary.tsx:18`) |
| 2 | `readable` stays set to the bounded generic recovery message (`src/components/ErrorBoundary.tsx:19-28`) | Raw internal details are suppressed from UI |
| 3 | Outbound cross-origin requests respect `<meta name="referrer" content="strict-origin-when-cross-origin" />` (`index.html:11`) | **Handled Safely** |

#### Conclusion
**Fix Verified** - Internal runtime exception strings are hidden from the fallback UI and outbound referrer headers are restricted.
