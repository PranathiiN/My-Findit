# Technical architecture

## Context
FindIt is an internal, locally hosted web application. It must stay fully functional without cloud services
or AI (PRD NFR-07, NFR-10). It is a React single-page app, an Express REST API, PostgreSQL via Prisma, and
local filesystem storage. Optionally, a local Python embedding service can be added.

```
 Browser (React SPA)  ──/api (Vite proxy in dev, same origin)──►  Express API (Node/TS)  ──Prisma──►  PostgreSQL (local)
                                                                        │   ├── uploads/items     (item images)
                                                                        │   └── uploads/evidence  (private claim evidence)
                                                                        └──HTTP localhost (optional)──► ai-service (FastAPI + open_clip)
```

## Components
1. **Frontend**: React 18 + TypeScript + Vite + Tailwind. Routing uses React Router with role-aware guards.
   Server state uses TanStack Query; forms use React Hook Form + Zod. The design system (`components/ui`)
   provides buttons, cards, badges, inputs, tables, modals, toasts, empty/error/loading states and file upload.
2. **Backend**: Express + TypeScript. Thin controllers parse input with Zod; services own business rules and
   transactions. A central error handler maps Zod, Multer and Prisma errors to a consistent envelope:
   `{ error: { code, message, details? } }`. Lists return `{ data, meta: { page, pageSize, total, totalPages } }`.
3. **Database**: PostgreSQL 17 via Prisma migrations. UUID keys, enums for statuses, indexes on search, status
   and date fields. Unique `(lostReportId, foundReportId)` prevents duplicate matches; unique
   `RecoveryRecord.claimId`/`foundReportId` guarantees a single recovery per item.
4. **Local PostgreSQL**: `backend/scripts/db.ts` runs real PostgreSQL binaries (`embedded-postgres`, MIT) from
   `backend/.pgdata`. No admin rights or system service are needed. Any PostgreSQL 15+ works by changing `DATABASE_URL`.
5. **Authentication**: argon2id hashes. Each session is an opaque random token in an HTTP-only, SameSite=Lax cookie
   (`Secure` in production), and only the token's SHA-256 is stored. Sessions are revocable: logout, logout-all,
   password change/reset, deactivation and role change all revoke them. A dummy hash verification equalises
   login timing to resist account enumeration.
6. **Authorization**: `requireAuth` → `requireAdmin` / `requireSuperAdmin` on whole routers, plus
   relationship checks inside services (report owner, claimant, lost-report owner). Unauthorised access to
   private records returns 404 so that their existence isn't revealed.
7. **Storage**: uploads are held in memory (size- and count-limited) and validated by magic bytes. Images are
   decoded and re-encoded with sharp, which auto-orients them, caps them at 1600px and strips EXIF/GPS. PDFs
   are allowed only as claim evidence. Files get random names under `uploads/`, which is **not statically
   mounted**: `GET /api/files/:id` authorises each request, so evidence is visible only to the claimant and admins.
8. **Matching**: report create or a material update commits first, then enqueues a `MatchJob` in the same
   transaction. An in-process worker claims jobs with `FOR UPDATE SKIP LOCKED`, retries up to 3 times, and
   upserts `ItemMatch` rows. Report creation is never blocked by matching. See "Matching engine" below.
9. **Notifications & audit**: written inside the same transaction as the state change they describe. Audit
   before/after values are scrubbed of secrets and claim content.
10. **Optional AI**: `ai.service.ts` calls the local FastAPI service only when `AI_ENABLED=true`. Every failure
    is caught and logged, and matching proceeds with perceptual hashing (computed in Node) plus the rules.
    Embeddings are cached per image SHA-256, so unchanged images are never re-embedded.
11. **API docs**: OpenAPI 3 spec (`src/docs/openapi.ts`) served at `/api/openapi.json`, with Swagger UI at `/api/docs`.

## Design decision: unified `ItemReport` table
PRD §9 lists `LostItem` and `FoundItem` as conceptual entities. They share almost every field, and the
"All Items" browse view needs one correctly sorted, paginated query across both. They are therefore stored in one
`ItemReport` table with a `type` (`LOST` | `FOUND`) discriminator. Found-only data (`additionalInfo`) is
nullable, and type rules are enforced in services. No PRD field or behaviour is lost.

## Status models (PRD §8, provisional; see open questions)
| Entity | Statuses | Driven by |
|---|---|---|
| Lost report | OPEN → RESOLVED (on handover) / CLOSED / WITHDRAWN → ARCHIVED | owner, admin, recovery |
| Found report | OPEN → UNDER_REVIEW (active claim) → AWAITING_HANDOVER (claim approved) → RETURNED → ARCHIVED; or CLOSED / WITHDRAWN | claims workflow, admin |
| Claim | PENDING → UNDER_REVIEW → APPROVED / REJECTED → COMPLETED (approved only); WITHDRAWN by claimant | claimant, admin, handover |
| Match | SUGGESTED → VIEWED / DISMISSED / CONFIRMED | engine, owner, admin |
| User | active / disabled | admin, super admin |

"Potential match" is a computed indicator (active `ItemMatch` rows), not a report status (PRD §8 note).

## Key transactions (row lock on the found report: `SELECT … FOR UPDATE`)
- **Claim approval**: re-read the claim and verify it is PENDING/UNDER_REVIEW, and that no other claim on the item is APPROVED or COMPLETED (otherwise 409 `CONFLICTING_APPROVAL`). Then set APPROVED, item → AWAITING_HANDOVER, notify, audit.
- **Rejection / revocation / withdrawal**: update the claim, recompute the item status from the remaining active claims, notify, audit.
- **Handover**: the claim must be APPROVED. Create the RecoveryRecord, set claim → COMPLETED, found → RETURNED, and linked lost → RESOLVED. Then auto-reject competing active claims with a reason, notify the claimant, the finder and the competing claimants, audit, and re-queue matching.

## Matching engine (`services/matching/engine.ts`)
A pure function with no I/O, unit-tested separately. Signals (default weights, editable by a Super Admin):

| Signal | Weight | Method |
|---|---|---|
| Category | 20 | equal id |
| Item name | 25 | object-type canonicalisation (synonym groups, e.g. headset ≈ headphones, flask ≈ bottle) + token Dice + character trigrams; known different object types are heavily discounted |
| Description | 10 | token Dice over description + additional info (stop-words removed, light stemming) |
| Brand | 10 | normalised equality / containment |
| Color | 10 | exact colour 1.0, same colour family (navy ≈ blue) 0.7 |
| Identifying marks | 10 | overlap of lost marks with the found report's marks + text |
| Location | 5 | same location 1.0, same building + floor 0.75, same building 0.5 |
| Date proximity | 10 | ≤1 day 1.0 … >30 days 0.05; found >1 day *before* last seen = 0 |
| Image (AI only) | 15 | CLIP cosine when both sides have embeddings, otherwise perceptual-hash distance; excluded entirely when AI is disabled |

Missing values get partial credit (`unknownSignalCredit`, default 0.4). The score is `round(100 × Σ w·s / Σ w)`,
and suggestions are stored when the score ≥ threshold (default 55). Every match stores its signals, reasons and
differences for display. A dismissed match stays dismissed until either report's matching fingerprint
changes (OQ-11).

## Trust boundaries
- Browser input is untrusted; every route validates with Zod (unknown keys are stripped, so no mass assignment of `role`).
- State-changing requests from a foreign `Origin` are rejected (defence in depth on top of SameSite cookies).
- PostgreSQL data and `backend/uploads` must be backed up together (`docs/operations.md`).

## Deployment
Initial release: a single machine (developer workstation or internal server). For any shared deployment,
run `npm run build`, `NODE_ENV=production`, and `node backend/dist/src/server.js` behind a TLS reverse proxy
that also serves `frontend/dist` and forwards `/api`. The API is stateless apart from the DB-backed sessions and
job queue, so a second instance can be added later (the queue already uses SKIP LOCKED).
