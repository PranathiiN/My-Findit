# Database schema

Authoritative source: `backend/prisma/schema.prisma`; migrations live in `backend/prisma/migrations/`.
The database is PostgreSQL, run locally. All primary keys are UUIDs.

## Entities (PRD §9 mapping)

| Table | PRD entity | Purpose / key columns | Notable constraints & indexes |
|---|---|---|---|
| `User` | User | email (unique), passwordHash (argon2id), displayName, department, phone, role (`EMPLOYEE`/`ADMIN`/`SUPER_ADMIN`), isActive, notifyMatches, notifyClaims, lastLoginAt | `@@index(role, isActive)` |
| `Session` | – | tokenHash (SHA-256, unique), expiresAt | cascade on user delete |
| `PasswordResetToken` | – | tokenHash, expiresAt, usedAt (single use) | |
| `Category` | Category | name (unique), description, isActive | deleted only when unreferenced |
| `Location` | Location | name (unique), building, floor, isActive | building/floor feed "nearby" matching |
| `ItemReport` | LostItem + FoundItem | type (`LOST`/`FOUND`), refNo (sequential, shown as L-/F-00012), creator, category, location, name, description, brand, color, identifyingMarks, additionalInfo (found), eventDate (date), approximateTime (HH:MM), status, isFlagged/flagReason, internalNote (admin only), matchFingerprint | indexes on (type,status,createdAt), (creator,type,status), (category,eventDate), (location,eventDate), eventDate |
| `FileAsset` | ItemImage + claim evidence references | kind (`ITEM_IMAGE`/`CLAIM_EVIDENCE`), report or claim, uploader, storageName (random, unique), originalName, mimeType, sizeBytes, sha256, perceptualHash | binaries stay on disk, never in the DB |
| `ImageEmbedding` | – (optional AI) | fileId (unique), model, vector (float[]), sourceSha | regenerated only if the image changes |
| `ItemMatch` | ItemMatch | lostReport, foundReport, score 0–100, signals (JSON), reasons[], differences[], status, scoringVersion, fingerprint, reviewedBy/At/Note | **unique (lostReportId, foundReportId)**, index (status, score) |
| `MatchJob` | – | reportId, status, attempts, lastError, runAfter | async queue, index (status, runAfter) |
| `Claim` | Claim | refNo (C-00001), foundReport, optional lostReport, claimant, explanation, supportingInfo, status, reviewer, decisionReason, decidedAt, reviewStartedAt, withdrawnAt | indexes (found,status), (claimant,status), (status,createdAt) |
| `ClaimNote` | – | reviewer notes / claimant messages; `visibleToClaimant` | |
| `Notification` | Notification | user, type, title, message, entityType/entityId (link target), readAt | index (user, readAt, createdAt) |
| `RecoveryRecord` | RecoveryRecord | refNo (R-00001), foundReport (**unique**), claim (**unique**), lostReport, recipient (claimant), recipientName (person collecting), verifier (admin), handedOverAt, notes | one recovery per item and per claim |
| `AuditLog` | AuditLog | actor, action, targetType, targetId, outcome, before/after (JSON, scrubbed), ipAddress | indexes (target), (actor,createdAt), (action,createdAt), createdAt |
| `AppConfig` | Role/permission config | key → JSON value (matching weights/threshold, privacy policy) | Super Admin edits only |

Role/Permission (PRD §9) is implemented as the `Role` enum plus code-level policy. No granular
permission table exists yet (OQ-08); the permission boundaries are summarised in `docs/requirements-checklist.md`.

## Integrity rules enforced in transactions
- One APPROVED/COMPLETED claim per found report (row lock + check), and one recovery per report and claim (unique).
- Reports are never hard-deleted by employees (withdraw instead); categories and locations in use can't be deleted.
- Report status and claim decisions are always written together with their audit rows and notifications.

## Seed (`prisma/seed.ts`)
- Always: the Super Admin from env (FR-AUTH-08), 9 categories, and 9 locations with building/floor (placeholders until OQ-06 is answered).
- `SEED_DEMO_DATA=true` (development only): 1 admin, 4 employees, 10 reports with generated images, matches and 1 pending claim.
