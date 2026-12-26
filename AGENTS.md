# Repository Instructions for AI Coding Agents

Before making changes in this repository:

1. **Read `AGENT_HANDOFF.md` in full** to understand current architecture, security guardrails, native companion requirements, and **all past project history**.
2. **Preserve branding:** Always use **Heimdal** (`"Hey Heimdal"`, `Heimdal AI`, `Heimdal Pilot`, `Heimdal Remote Desktop`). Do not reintroduce legacy `"Ultron"` naming.
3. **Follow the append-only versioned handoff contract:**
   - **Never delete, truncate, or overwrite past entries** in `AGENT_HANDOFF.md`.
   - After every completed task, **append/prepend a new semantically versioned entry** in `AGENT_HANDOFF.md` with date, summary, modified systems/contracts, verification results, and any required native rebuilds (Android APK / Windows EXE).
   - Keep `APP_RELEASE_VERSION` and `RELEASE_NOTES` in `src/data/releaseNotes.ts` in sync whenever shipping user-visible updates.
   - Include all past history whenever migrating or handing off context to another agent.
