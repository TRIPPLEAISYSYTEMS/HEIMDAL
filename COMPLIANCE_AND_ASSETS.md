# Compliance, Third-Party SDKs, Asset Licensing & External Setup

This document summarizes the third-party dependencies, bundled media assets, and external configuration steps required before commercial deployment of Heimdal.

---

## 1. Third-Party SDK & External Resource Audit (Item 8)

### Runtime Dependencies (`package.json`)
| Package / Service | Purpose | Data Sent | Storage / Gating |
| --- | --- | --- | --- |
| `@supabase/supabase-js` | Optional authentication, PostgreSQL workspace persistence, and file storage | Account email, encrypted password hash (Auth), user workspace JSON, uploaded attachments | Only initialized when `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY` are configured; session cookies/storage remain strictly essential for signed-in users. |
| `@google/genai` (server-side proxy only) | AI chat & synthesis when Gemini is enabled | Conversation prompts & selected workspace context (user-initiated) | Runs exclusively behind `/api/agent/*` in `server.ts`; API key never shipped to browser. |
| Google Identity Services (`accounts.google.com/gsi/client`) & Workspace APIs | Optional Google Calendar & Google Tasks integration | Google OAuth access token (client memory), user-requested calendar/task items | Dynamically loaded only when `VITE_GOOGLE_CLIENT_ID` is set AND user invokes Google integration. |
| Safaricom M-Pesa Daraja (server-side `/api/billing/mpesa/*`) | Optional $29/mo (KES 3,770/mo) Autonomous Agent Pass checkout | Payer phone number (collected only inside M-Pesa billing), amount, invoice ref | Server-side only; credentials (`MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_PASSKEY`) kept in server env vars. |
| Browser PWA Service Worker (`vite-plugin-pwa`) | Offline app shell caching | Static bundled app assets only | Essential offline functionality; IndexedDB/localStorage purged cleanly on account deletion. |
| `lucide-react`, `date-fns`, `zod`, `express`, `cors`, `ws`, `dotenv`, `tsx` | UI icons, date math, validation, HTTP/WebSocket server | No third-party tracking or telemetry | Zero third-party analytics, ad pixels, or session-replay SDKs exist in this codebase. |

### External Stylesheets (`index.html`)
- Google Fonts (`fonts.googleapis.com` for `Plus Jakarta Sans`, `DM Sans`, `JetBrains Mono`). Note: for strict EU/GDPR environments wishing to avoid Google Fonts IP requests, self-host these `.woff2` fonts inside `public/fonts/` and remove the external `<link>` tags in `index.html`.

---

## 2. Bundled Media & Stock Asset Licensing Checklist (Item 19)

Every bundled image in `public/` was audited. Two unreferenced scratch/markdown files (`HEIMDAL_Multi_Model_AI_Build_Plan_and_Master_Prompt__1__4ed689a2.md` and `Paste_December_06__2026_-_12_08AM_dbaf275c`) were removed from `public/assets/aistudio/` so internal notes are not served publicly.

Before commercial distribution, confirm ownership or commercial license for each remaining media asset:

| Asset Path | Usage in App | Status / Verification Required |
| --- | --- | --- |
| `public/assets/aistudio/Electric_Blue_Cosmic_God_1c2c57f0.png` | Auth screen emblem, Sidebar & TopBar brand mark | **[VERIFY LICENSE / ORIGIN]** Confirm AI Studio / creator ownership and commercial usage rights, or replace with your commissioned brand mark. |
| `public/assets/aistudio/Electrified_Cosmic_Guardian_Portrait_921896e7.png` | God Mode cosmic backdrop (`ConstellationBackground.tsx`) | **[VERIFY LICENSE / ORIGIN]** Confirm commercial license / generation terms or replace with self-owned artwork. |
| `public/assets/aistudio/image_1cd938f3.png` | Unreferenced bundled asset (`public/assets/aistudio/`) | **[REVIEW / REMOVE IF UNUSED]** Not imported in `src/`; remove if unused or archive license proof. |
| `public/assets/aistudio/image_8673730b.png` | Unreferenced bundled asset (`public/assets/aistudio/`) | **[REVIEW / REMOVE IF UNUSED]** Not imported in `src/`; remove if unused or archive license proof. |
| `public/assets/aistudio/image_c2112653.png` | Unreferenced bundled asset (`public/assets/aistudio/`) | **[REVIEW / REMOVE IF UNUSED]** Not imported in `src/`; remove if unused or archive license proof. |
| `public/pwa-192x192.png`, `public/pwa-512x512.png`, `public/pwa-maskable-512x512.png`, `public/apple-touch-icon.png` | PWA Web App Manifest & iOS home icons | **[VERIFY LICENSE / ORIGIN]** Derived from brand artwork; ensure final commercial icon asset ownership. |

---

## 3. Manual Configuration & External Dashboard Steps

1. **Operator / Legal Identity Placeholders (`src/config/legalConfig.ts`)**:
   Replace `[YOUR BUSINESS NAME]`, `[SUPPORT EMAIL]`, `[PRIVACY EMAIL]`, `[JURISDICTION]`, `[REGISTERED ADDRESS]`, and `[BUSINESS REGISTRATION / TAX ID (IF APPLICABLE)]` with your real legal entity details before launch.
2. **Supabase Database & Auth Setup**:
   - Run `supabase/schema.sql` and `supabase/migrations/20261214_privacy_consent_and_deletion.sql` in your Supabase SQL Editor so the `user_preferences` consent columns, `profiles_delete_own` RLS policy, and `public.delete_my_account_data()` RPC exist.
   - Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` in environment secrets so server-side `DELETE /api/account` can delete Auth users (`supabaseAdmin.auth.admin.deleteUser`), tables, and Storage buckets cleanly.
   - Configure **Site URL** and **Redirect URLs** in Supabase Authentication -> URL Configuration.
3. **Email Provider & Unsubscribe Headers (`.env.example`)**:
   - Configure `EMAIL_PROVIDER`, `RESEND_API_KEY` (or your transactional provider), `EMAIL_FROM`, and `UNSUBSCRIBE_SECRET` when enabling outbound emails.
   - Always include `List-Unsubscribe: <https://YOUR_DOMAIN/#unsubscribe>` and a visible footer unsubscribe link pointing to `/#unsubscribe` in every non-essential email template, and filter recipients via `user_preferences.marketing_opt_in = true` / `product_updates_opt_in = true`.
4. **M-Pesa Daraja Dashboard (Optional Automated STK Push)**:
   - Configure `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE`, `MPESA_PASSKEY`, and `MPESA_CALLBACK_URL` in Safaricom Daraja Portal if enabling live STK push; set Safaricom tariff disclosures accurately if your business shortcode shifts charges to customers.
