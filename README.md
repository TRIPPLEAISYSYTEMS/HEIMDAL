# Heimdal

Personal execution workspace combining daily non-negotiable focus, degree & study tracking, solo venture telemetry, client delivery & scope discipline, habit/training streaks, idea waitlisting, and an achievement ledger — backed by Supabase Auth (Email/Password + Google OAuth) and Supabase PostgreSQL cloud sync.

## Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, Three.js interactive constellation backdrop
- **Auth & Persistence**: Supabase Auth (Email/Password + Google OAuth) + Supabase PostgreSQL (`public.profiles`, `public.workspaces`) with Row-Level Security, Realtime updates, and automatic offline write caching that uploads and clears its offline cache once back online

## Supabase Setup

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** in your Supabase project and run the contents of `supabase/schema.sql`.
3. In **Authentication → Providers**, enable **Email** and **Google** (to enable Google Calendar & Tasks sync, add Google Calendar API and Google Tasks API in your Google Cloud project and include `https://<project-ref>.supabase.co/auth/v1/callback` as the authorized redirect URI).
4. In **Authentication → URL Configuration**:
   - Set **Site URL** to your live URL (e.g. `https://<username>.github.io/HEIMDAL/`).
   - Add redirect URLs for local dev (`http://localhost:3000/`), AI Studio preview if used, and production (`https://<username>.github.io/HEIMDAL/`).
5. Copy `.env.example` to `.env` for local development and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

## Local Development

```bash
bun install
bun run dev
```

Runs at `http://localhost:3000`.

### Checks

```bash
bun run lint   # TypeScript type-check
bun run build  # Production bundle -> dist/
```

## Deploying from GitHub Pages

Heimdal builds as a static single-page app via `.github/workflows/deploy.yml`:

1. In your GitHub repository go to **Settings → Secrets and variables → Actions** and add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
2. In **Settings → Pages**, set **Source** to **GitHub Actions**.
3. Push to `main` to build with `VITE_BASE_PATH=/HEIMDAL/` and deploy to GitHub Pages.
