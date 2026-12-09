# Test summary

Last full run: **2026-11-17**, Windows 11, Node 26.13, PostgreSQL 17 (embedded), Chromium (Playwright 1.65).

| Suite | Tool | Files | Tests | Result |
|---|---|---|---|---|
| Backend API & engine | Vitest + Supertest against real PostgreSQL (`findit_test`) | 9 | 83 | ✅ 83 passed |
| Frontend components & utils | Vitest + React Testing Library (jsdom) | 3 | 21 | ✅ 21 passed |
| End-to-end | Playwright (isolated API :4100 + web :5174, `findit_e2e`) | 1 | 6 | ✅ 6 passed |
| **Total** | | | **110** | **✅ all passing** |

Commands: `npm test` (backend + frontend), `npm run test:e2e`, `npm run typecheck` (clean), `npm run build` (clean).

## Coverage by area (prompt §22)

| Area | Covered cases |
|---|---|
| Authentication | registration (role cannot be injected), duplicate registration, weak password, login/me/logout, invalid login (generic error for wrong password vs unknown email), disabled account (login blocked + live session revoked), role authorization (401/403/200), password reset (single use, sessions revoked, generic response), change password |
| Reporting | valid lost, invalid lost (field errors, nothing created), future date, inactive category, valid found with image (re-encoded webp, nosniff, auth-only), invalid image content disguised as PNG, oversized file, edit by owner (audited, re-queues matching), unauthorized edit/withdraw (403), image remove + replace, withdraw without hard delete, identifying-mark privacy (incl. search) |
| Search | keyword, reference, type tabs + counts, category, location, date range, status, pagination envelope, sort, invalid params, no private fields |
| Matching | exact category, synonyms, different colours, colour family, different locations (building partial credit), date proximity (incl. found-before-lost), no match, different object types in same category, AI-disabled signal exclusion, bounded score; API: async generation + owner notification, no ownership/status change, duplicate prevention on re-runs, refresh on material update, future matching after no-match, dismiss permissions + audit + persistence, admin filters/refresh |
| AI | disabled (no calls), enabled + unreachable → perceptual-hash fallback with no failed jobs, enabled + available → embeddings stored once per image, photo-to-photo signal, no ownership change; CLIP description-to-photo for photo-less reports; engine: distractor-relative text scoring, calibrated photo ramp; form pre-fill: category ≥50% threshold, "Other" never suggested, description trimming, photo never stored, disabled/unreachable fallback, upload validation + auth; UI fills only empty fields, AI tag + Undo, suggestions withdrawn when the photo is removed/replaced (user edits kept) |
| Claims | submission with PDF + image evidence, evidence privacy (stranger, finder, claimant, admin), self-claim / duplicate / non-found rejected, explanation + declaration required, employee cannot approve/reject, review → approval (reviewer, timestamp, notifications, audit), rejection reason required + notification + item reopened, withdrawal, **concurrent conflicting approvals (exactly one succeeds)**, non-approved claim cannot complete recovery, double recovery blocked, messages/internal notes visibility, full recovery (lost resolved, found returned, notifications, audit, recipient-only access, future time rejected) |
| Notifications | list, unread count, mark read/unread/all, ownership scoping, match-alert preference |
| Admin | report transitions (invalid → 409, reason required, reporter notified), flag, internal note (hidden from employee), claim-driven status lock, user management (admin vs super admin rules, self-protection, last super admin, session revocation, audited role change), categories & locations (dup names, deactivate, delete blocked when in use), audit log query + no secrets, dashboards, settings (read vs Super Admin write, validation, audited) |
| Security hardening | foreign Origin rejected, security headers, no stack traces on malformed JSON, path traversal / non-UUID ids, OpenAPI served |
| Frontend | status badges, match-score labelling, empty/error states, pagination, confirmation dialog reason, file validation/preview/remove/invalid message, report-form schema, login & register validation, notification link mapping |
| E2E | **Workflow A** (UI: register → report lost → report found with photo → match notification → match details → claim → admin approve → handover → claim Completed, lost report Resolved), **Workflow B** (found report matches existing lost → owner notified → claim from match → admin review + reject with reason → claimant notified, reason shown), **Workflow C** (two claims → conflict flagged → approve one → second approval blocked → employee cannot record recovery → handover from Recovery screen → loser auto-rejected, item Returned), access control + 404, session-expiry re-auth, forgot/reset password |

## Defects found by tests and fixed
1. `IconInput` on auth pages didn't forward refs → login/registration would submit empty values (caught by RTL tests).
2. Handover rejected when recorded in the same minute as the claim (datetime-local minute precision) – caught by E2E A.
3. "Laptop bag" vs "Laptop charger" scored exactly at threshold – engine now discounts known different object types.
4. Origin check allowed any `localhost` origin in production – now development-only.
5. Mobile horizontal overflow on dashboard cards – fixed in the design system (`.card { min-width: 0 }`).
6. Documented `pg_dump` backup didn't exist in the embedded binaries – replaced by a verified cold backup script.

## Security review checklist (Phase 14)
| Concern | Control | Verified by |
|---|---|---|
| Password storage | argon2id | auth test |
| Session theft / fixation | random 256-bit token per login, HTTP-only, SameSite=Lax, Secure in prod, hash-only storage, revocation | auth tests |
| CSRF | SameSite cookies + Origin check on non-GET | hardening test |
| Broken access control / IDOR | server-side role + relationship checks; 404 for others' private records | claims/reports/notifications/matches/recovery tests |
| Mass assignment | Zod schemas strip unknown keys | register role test |
| Injection | Prisma parameterised queries; raw SQL only via tagged templates | code review |
| XSS | React escaping; no `dangerouslySetInnerHTML`; uploads served with `nosniff` + sandbox CSP; PDFs as attachments | upload tests |
| Malicious uploads | magic-byte detection, re-encoding, size/count limits, random names, no static serving | upload tests |
| Enumeration | generic login/reset responses, dummy hash timing | auth tests |
| Brute force | rate limits on login/register/reset/password change/uploads/API | config (disabled in tests only) |
| Information leakage | central error handler, no stacks; logs scrub secrets and claim text; audit sanitised | hardening + audit tests |
| Privacy | evidence ACL, hidden found-item marks, internal notes admin-only, email hidden from employees | privacy tests |

Not covered by automation: cross-browser runs beyond Chromium, assistive-technology testing, load testing,
visual regression. See `docs/known-limitations.md`.
