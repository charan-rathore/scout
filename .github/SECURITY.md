# Security

Report vulnerabilities privately to the repository owner (GitHub: @charan-rathore) rather than in a public issue.

## Practices
- Secrets live only in environment variables on the server. `.env.example` holds placeholders.
- Every request body is validated against `packages/contracts`; every query is project-scoped; cross-project ids return 404 (tested).
- Retrieved pages, posts and ads are untrusted data. They are never sent to a tool-calling model and cannot trigger actions.
- External writes (Google Docs) happen only on an explicit user action; failures fall back to a local export.
- No raw microphone audio is collected by Scout; dictation happens in Wispr Flow on the user's device.
- Media is processed only when owned, licensed or consented; fingerprints never authorise redistribution.
- Supabase RLS (`supabase/migrations/0002_supabase_rls.sql`) protects any direct client access; the API uses the service role.

## Known gaps (tracked in docs/plan.md)
- SEC-01: shared API key instead of per-user auth.
- EV-04: prompt-injection regression test for retrieved content.
