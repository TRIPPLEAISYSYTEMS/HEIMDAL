# 03 — Data Rules

What data HEIMDAL keeps, why each item is needed, how payment data is kept out of the database, how encryption and deletion work, and which regional privacy laws apply.

## 1. Data Minimisation Inventory

| Category | Examples | Why Needed |
| --- | --- | --- |
| **Account Identity** | Email, display name, agent handle, hashed passphrase/API key | Authentication, account recovery, and ownership scoping. |
| **Workspace Content** | Tasks, notes, academic units, CRM contacts, wellness logs, KES entries | Core user-requested productivity and personal OS features. |
| **Attachments & Audio** | Uploaded documents/images, temporary voice audio sent for transcription | Previewing user files and executing requested AI/voice turns. |
| **Pilot Companion Metadata** | Device name, platform, capability flags, hashed token, 250-entry audit ring | Secure cross-device pairing, presence, approval routing, and Undo history. |
| **Communication Preferences** | Opt-in flags for `productUpdates` and `marketingEmails` (default `false`) | Honouring user email consent and unsubscribe requests. |
| **Billing References** | Invoice ID, plan ID, KES amount, M-Pesa receipt/checkout reference | Tracking Autonomous Agent Pass payment status. |

## 2. Payment Card Data

- **No card numbers (PANs), CVVs, or bank passwords touch HEIMDAL's database.**
- Payments use **M-Pesa** phone/reference workflows or external payment providers. HEIMDAL stores only invoice IDs, amounts, status, and transaction confirmation references.

## 3. Encryption & Hosting Location

- **In Transit**: Enforced over **HTTPS / WSS** in production with HSTS enabled.
- **At Rest**: Secrets, passphrases (`scrypt`), API keys (SHA-256), and device tokens (SHA-256) are hashed/never logged. Cloud records and attachments reside in the operator-configured **Supabase** project region (confirm the exact region before client onboarding).
- **Local Voice ID**: Voice embeddings stay strictly on the user's paired Windows PC and are never uploaded to the cloud.

## 4. Deletion Timeline & Verification

When a user triggers **Settings → Privacy, Legal & Data → Delete Account & Data** (requiring typed `DELETE` confirmation), `DELETE /api/account`:

1. Removes the **Agent identity**, handle, API key hash, custom modules, custom tools, and A2A tasks (`deleteAgentAccount`).
2. Removes all **Pilot paired devices**, device token hashes, active pairing codes, pending approvals, session approvals, queued platform actions, and audit logs (`sharedPilotHub.deleteUserData`).
3. Removes **M-Pesa session invoices**, user **Ollama endpoint**, **quota usage records**, and **communication preferences**.
4. Deletes **Supabase storage attachments**, workspace/V2/conversation/preference/profile rows, and attempts `auth.admin.deleteUser` when `SUPABASE_SERVICE_ROLE_KEY` is configured.
5. Returns a structured JSON verification summary (`deletedAgent`, `deletedDevices`, `deletedApprovals`, `deletedAuditEntries`, `deletedInvoices`, `supabaseTablesCleared`, `supabaseStorageCleared`, `supabaseAuthUserDeleted`) so deletion can be audited.

## 5. Regional Privacy Laws to Check

Check the law where each client lives, not only where the operator is based:

| Where Clients Live | Applicable Law |
| --- | --- |
| **European Union** | GDPR (General Data Protection Regulation) |
| **United Kingdom** | UK GDPR & Data Protection Act 2018 |
| **Brazil** | LGPD (Lei Geral de Proteção de Dados) |
| **Canada** | PIPEDA, or provincial laws in Alberta (PIPA), British Columbia (PIPA), or Québec (Law 25) |
| **Kenya** | Data Protection Act, 2019 (ODPC) |

**Retention rule**: Keep only what the service needs, and only for as long as the user maintains an active account or legal accounting retention requires.
