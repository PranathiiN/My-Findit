# Known limitations & future enhancements

## Pending business decisions (see `open-questions.md`)
- Retention / archival policy is **not** implemented (OQ-12). Nothing is auto-deleted.
- KPI definitions, the final status model, mandatory fields and the privacy defaults are provisional and configurable.
- Categories and locations are placeholders until the organisation supplies the real lists (OQ-06).

## Functional limitations
- **Email covers potential-match alerts only so far** ("your lost item may have been found"); claim decisions,
  password reset and registration verification are not emailed yet. No Teams / SMS delivery (FR-NOTIF-07).
  Failed emails are retried and then marked `FAILED` in `EmailOutbox`, but there is no admin screen for them yet.
  Password-reset tokens are shown on screen outside production;
  production has no self-service reset until a delivery channel is approved. Admins can still help users
  (e.g. revoke sessions, edit profile); an admin-initiated password reset is a candidate enhancement.
- No SSO / identity-provider integration (out of scope, OQ-03).
- "Request more information" is implemented as reviewer messages plus a claimant reply, without a dedicated claim status (OQ-10).
- No granular permission table: permissions are role-based (Employee / Admin / Super Admin) (OQ-08).
- Admins edit report text fields but cannot replace report photos (only owners can, while the report is open).
- No data export (CSV/PDF) of reports or KPIs (PRD §15 lists export as "to confirm").
- In-app notifications refresh every 30 s (polling), not via push/websocket.

## AI
- CLIP ViT-B-32/openai (MIT) runs locally on CPU (torch 2.15 CPU build + ~580 MB weights). Calibration used only
  14 public photos of 7 item types – a small sample. **Retune the thresholds in `engine.ts` once real office
  reports with photos accumulate**, and complete licence sign-off for production use (FR-AI-05).
- CLIP compares *kinds* of objects well (text→photo picked the right item type 12/14 times) but cannot reliably
  tell two different black backpacks apart; image similarity is therefore one 15-point signal, never decisive.
- Report-form pre-fill (Category + Description from the first photo) takes ~5 s on a laptop CPU and is a
  suggestion only. Florence-2 can describe the background or misjudge colours; CLIP mis-filed 2 of 14 sample photos
  (e.g. a car key fob as Electronics). Only empty fields are filled and everything is editable. Location, date and
  time are never suggested (a photo can't tell them reliably; photo metadata is stripped for privacy).
- The seeded demo "photos" are flat colour placeholders, so AI scores on demo data reflect colour only.
- The AI service must be started separately (`npm run ai`); if it is down, matching silently falls back to
  perceptual hashing + rules.
- Optional image descriptions via a local vision-language model (Ollama) are not implemented.
- Embeddings are stored as `float[]` and compared in Node; fine for thousands of images. Consider `pgvector` at larger volumes.

## Technical
- **Registration reveals whether an email is already registered** (`409 EMAIL_ALREADY_REGISTERED`). This cannot be
  closed without an out-of-band channel: the fix is email verification at sign-up ("we've sent you a link"), planned
  with the email-notifications feature. Mitigations today: per-IP rate limit on `/register` and `ALLOWED_EMAIL_DOMAINS`.
- The per-account login lockout is kept in memory: it resets when the API restarts and is per process
  (fine for the documented single-process deployment; move it to the database if the API is ever scaled out).
- Matching runs in-process (DB-backed queue, SKIP LOCKED). A separate worker process is a simple future split.
- The embedded PostgreSQL is ideal for local and demo use. For a shared internal server, use a managed local
  PostgreSQL service with `pg_dump` backups (docs/operations.md).
- E2E tests run on Chromium only. No automated cross-browser, screen-reader or load testing yet.
- The `SUPER_ADMIN_PASSWORD` in the existing local `backend/.env` is shorter than the 12-character policy.
  The seed warns about this; change the password after first sign-in (Account Settings enforces the policy).
- Fonts: the UI uses the system font stack (Inter if installed); no web font is bundled.

## Suggested next enhancements
1. Email notifications + secure password-reset delivery (after OQ-02/OQ-13).
2. Retention jobs (auto-archive unclaimed found items after N days, purge evidence after closure).
3. CSV export for admins; KPI date-range selector.
4. Admin-initiated password reset; account invitation flow.
5. Retune CLIP thresholds on real data; optional pgvector; optional MiniLM text embeddings for description-to-description matching.
6. QR-code labels for physical found items linking to the report.
