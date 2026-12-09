# FindIt – Office Lost & Found Portal

**Find. Match. Claim. Verify. Recover.**

FindIt is an internal web portal where employees report lost and found items, browse and search reports, get
explainable match suggestions, submit ownership claims with private evidence, and where administrators verify
ownership, record handovers and keep a full audit trail.

It runs **entirely on your machine**: React + Vite frontend, Express + TypeScript API, **local PostgreSQL** via
Prisma, local file storage. No cloud database, no paid APIs. AI image matching is optional and local-only.

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, React Hook Form + Zod, Lucide, Recharts |
| Backend | Node.js, Express, TypeScript, Zod, Prisma, argon2id, helmet, express-rate-limit, multer + sharp |
| Database | PostgreSQL 17 (bundled via the open-source `embedded-postgres` package, or your own PostgreSQL) |
| Tests | Vitest, React Testing Library, Supertest, Playwright |
| Docs | Swagger UI / OpenAPI 3 at `/api/docs` |
| Optional AI | Python FastAPI + open_clip (CLIP-compatible embeddings) + built-in perceptual hashing |

---

## 1. Prerequisites

- **Node.js 20+** (developed on Node 26) and npm 10+
- Windows, macOS or Linux. **No PostgreSQL installation is needed** – `npm run db` runs real PostgreSQL
  binaries from inside the project (`backend/.pgdata`). If you prefer your own PostgreSQL 15+, see §6.
- Optional: Python 3.11+ for the AI service.

## 2. First-time setup

```bash
# from the repository root
npm install

# environment files
cp backend/.env.example backend/.env       # Windows: copy backend\.env.example backend\.env
cp frontend/.env.example frontend/.env
#  → edit backend/.env: set SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD (12+ chars) and SEED_DEMO_PASSWORD

# start local PostgreSQL (first run initialises the cluster and creates findit, findit_test, findit_e2e)
npm run db            # leave this terminal running

# in a second terminal: apply migrations and seed
npm run setup         # = prisma migrate deploy + seed
```

> npm 11 blocks dependency install scripts by default. FindIt needs none of them for normal use
> (argon2, sharp, esbuild and the PostgreSQL binaries ship prebuilt). Do **not** approve `@scarf/scarf` (telemetry).

## 3. Run the application

```bash
npm run dev           # starts PostgreSQL + API (http://localhost:4000) + web (http://localhost:5173)
# or, if `npm run db` is already running in another terminal:
npm run dev:app
```

Open **http://localhost:5173**.

| Account | How it is created |
|---|---|
| Super Admin | `SUPER_ADMIN_EMAIL` / `SUPER_ADMIN_PASSWORD` from `backend/.env`, created by the seed (never by registration) |
| Demo Admin & employees (dev only, `SEED_DEMO_DATA=true`) | `admin.desk@findit.local`, `arjun.mehta@findit.local`, `sara.thomas@findit.local`, `rahul.verma@findit.local`, `neha.kapoor@findit.local` – password = `SEED_DEMO_PASSWORD` |
| Employees | Self-registration at `/register` – always the **Employee** role |

Useful URLs: API docs **http://localhost:4000/api/docs** · health **http://localhost:4000/api/health** ·
`npm run prisma:studio` to inspect the database.

Password reset: email delivery is out of scope for the first release (open question OQ-02). Outside
production the reset token is shown on the Forgot-password screen; in production it is never returned.

## 4. Tests

```bash
npm run db                 # PostgreSQL must be running (tests use separate databases)
npm test                   # backend (Vitest + Supertest, real PostgreSQL `findit_test`) + frontend (Vitest + RTL)
npm run test:e2e           # Playwright – workflows A, B, C on an isolated stack (:4100/:5174, `findit_e2e`)
npx playwright install chromium   # first time only, for E2E
npm run typecheck          # TypeScript, both workspaces
```

Results and coverage by requirement: `docs/test-summary.md` and `docs/requirements-traceability.md`.

## 5. Project structure

```
findit/
  frontend/src/
    components/      design system (ui/), charts, item card
    features/auth/   auth context, guards, session-expired dialog, schemas
    layouts/         app shell (sidebar + top bar), auth layout
    pages/           auth/, employee/, admin/, system/
    routes/          route table (role-aware)
    services/        API client     hooks/ queries     types/     utils/
    test/            component tests
  backend/
    src/config|controllers|routes|middleware|services|validators|utils|docs
    src/services/matching/   engine.ts (pure scoring) + match.service.ts (async job queue)
    prisma/          schema.prisma, migrations/, seed.ts
    scripts/db.ts    local PostgreSQL manager
    tests/           API + engine tests
    uploads/         item images & claim evidence (not web-served directly)
  ai-service/        optional FastAPI embedding service (see ai-service/README.md)
  e2e/               Playwright workflows
  docs/              architecture, requirements, traceability, status, API, tests, operations
```

## 6. Using your own PostgreSQL instead of the embedded one

```sql
CREATE USER findit WITH PASSWORD 'choose-a-password';
CREATE DATABASE findit OWNER findit;
CREATE DATABASE findit_test OWNER findit;   -- for automated tests
CREATE DATABASE findit_e2e OWNER findit;    -- for Playwright
```
Update `DATABASE_URL` / `TEST_DATABASE_URL` in `backend/.env` (and `e2e/e2e.config.ts`), then `npm run setup`
and `npm run dev:app` (skip `npm run db`).

## 7. Optional AI image matching

Uses free, open-source models running locally on CPU (no paid API; photos never leave the machine):
- **CLIP ViT-B-32** (OpenAI, MIT) – matching: photo↔photo and, when only one report has a photo, description↔photo.
  Also pre-selects the **Category** when a photo is added on Report Lost / Report Found.
- **Florence-2-base** (Microsoft, MIT) – writes a suggested **Description** from the photo (~5 s).
  Suggestions only fill empty fields, are tagged "AI suggested" and can be undone or edited.

1. One-time setup: see `ai-service/README.md` (Python venv, CPU PyTorch, ~1.1 GB of model weights).
2. `npm run ai` (separate terminal) – starts the service on `127.0.0.1:8001`.
3. `AI_ENABLED=true` in `backend/.env`, then **restart the API** (`.env` changes aren't picked up by watch mode).
4. Admin → Matches → **Re-run all matching** to rescore existing reports.

The default is `AI_ENABLED=false`. If the service is down, FindIt keeps working with perceptual hashing plus
rule-based matching. **A similarity score never proves ownership and never approves a claim.**

## 8. Security notes

- Passwords: argon2id. Sessions: random opaque tokens in HTTP-only, SameSite=Lax cookies (`Secure` in production);
  only a SHA-256 of the token is stored. Disabled users and role changes revoke sessions immediately.
- Authorization is enforced on every API route; UI guards are convenience only.
- Uploads are validated by content (magic bytes), size and count; images are re-encoded (EXIF/GPS stripped).
  Nothing under `uploads/` is statically served – files go through an authorised endpoint; claim evidence is
  visible only to the claimant and administrators.
- Rate limiting on auth, uploads and the whole API; origin check on state-changing requests; helmet headers;
  errors never leak stack traces; logs scrub secrets and claim content.
- Set `NODE_ENV=production`, a real `FRONTEND_ORIGIN`, and serve behind HTTPS (e.g. Caddy/Nginx) for any shared deployment.

## 9. Operations

Backup/restore of the database **and** the `backend/uploads` folder: `npm run backup` / `npm run restore -- <folder>` (database stopped) – details in `docs/operations.md`.
Current status, known limitations and next steps: `docs/implementation-status.md`, `docs/known-limitations.md`.
