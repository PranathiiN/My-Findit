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

- **Node.js 20.19+** (CI uses the version in `.nvmrc`; developed on Node 26) and npm 10+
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
npm run lint               # ESLint (TypeScript + React Hooks rules), whole repo
npm run format             # Prettier (config in .prettierrc.json; not enforced yet – see below)
```

**Automatic run on every commit:** a git `post-commit` hook (`.githooks/`, switched on by `npm install` or
`npm run hooks:install`) starts the test agent in the background after each `git commit` – the commit itself is never
delayed – and opens the report in your browser when it finishes (~3–4 min, including E2E). Each report shows the commit
it tested; `test-reports/index.html` lists every run; progress is in `test-reports/hook.log`. Commit again while a run is
going and one follow-up run tests the newest commit. Rebases, merges and cherry-picks are not tested commit-by-commit.
Keep `npm run db` running so the database stages can run.

| To… | Do |
|---|---|
| Skip one commit | `$env:FINDIT_SKIP_TESTS=1; git commit …; Remove-Item Env:FINDIT_SKIP_TESTS` (PowerShell) · `FINDIT_SKIP_TESTS=1 git commit …` (bash) |
| Skip the E2E stage | set `FINDIT_HOOK_E2E=0` in your environment |
| Turn the hook off | `git config --unset core.hooksPath` |

**CI:** `.github/workflows/ci.yml` runs lint and the full test agent (including E2E) against PostgreSQL 17 on every
push to `main` and every pull request; the report is attached to the run and shown in the job summary.
Every push to `main` also saves its report on the **`test-reports` branch** – open that branch on GitHub to see every
run (newest first) with the full test-case report, an Excel (CSV) copy and a link to the CI logs.
Prettier is configured but the codebase has not been reformatted yet; do that once as a formatting-only commit
(`npm run format`) before adding `npm run format:check` to CI.

**Test agent** – one command that checks the environment, runs every stage and writes a report listing every test case:

```bash
npm run test:agent               # typecheck + backend + frontend
npm run test:agent -- --e2e      # also the Playwright workflows
npm run test:agent -- --only=frontend,backend --no-typecheck
```

Reports go to `test-reports/<timestamp>/` (`report.html` – filterable, `report.md`, `results.json`, one log per stage);
the latest run is also copied to `test-reports/latest-report.html`. Each test case gets an ID (`TC-AUTH-001`…), its
functional area, layer, result, duration and file location; cases whose stage couldn't run are listed as *Not run* with
the reason. The exit code is non-zero if any stage failed or was blocked, so it can gate CI.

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
  Also fills in the **Item name**, **Category** and **Color** when a photo is added on Report Lost / Report Found.
- **Florence-2-base** (Microsoft, MIT) – writes a suggested **Description** and reads printed text: a known **Brand**
  (e.g. "MILTON", "iPhone" → Apple) and other text such as initials or serial numbers (→ **Identifying marks**). ~8–10 s.
  Suggestions only fill empty fields, are tagged "AI suggested", and can be undone one by one, with **Undo all**, or edited.
  Date, time and location are never suggested.

1. One-time setup: see `ai-service/README.md` (Python venv, CPU PyTorch, ~1.1 GB of model weights).
2. `npm run ai` (separate terminal) – starts the service on `127.0.0.1:8001`.
3. `AI_ENABLED=true` in `backend/.env`, then **restart the API** (`.env` changes aren't picked up by watch mode).
4. Admin → Matches → **Re-run all matching** to rescore existing reports.

The default is `AI_ENABLED=false`. If the service is down, FindIt keeps working with perceptual hashing plus
rule-based matching. **A similarity score never proves ownership and never approves a claim.**

## 8. Email notifications

When a newly reported **found** item matches someone's **lost** report, the owner gets an email –
*"Good news – your lost "Blue Water Bottle" may have been found"* – with the found item's name, category, location,
date and similarity, and a **Review the match** button. Identifying marks, evidence, photos and the finder's identity
are never included. Users can switch email off in **Settings → Email notifications** (in-app alerts continue).

Emails are queued in the database (`EmailOutbox`) and sent by a background worker with retries (1, 5, 15, 60 min;
`FAILED` after 5 attempts), so a slow or unavailable mail server never affects the app. Off by default:

```bash
# backend/.env
EMAIL_ENABLED=true
EMAIL_TRANSPORT=smtp            # or "log" to only log recipient + subject (no mail server needed)
SMTP_HOST=localhost             # your company's SMTP relay in production
SMTP_PORT=1025                  # 587 (STARTTLS) / 465 with SMTP_SECURE=true for a real server
EMAIL_FROM="FindIt Lost & Found <findit@yourcompany.com>"
APP_BASE_URL=https://findit.yourcompany.com   # used for links in emails
```

To try it locally, run [Mailpit](https://mailpit.axllent.org) (catches all mail on port 1025, inbox at
http://localhost:8025), set `EMAIL_ENABLED=true`, restart the API, then report a lost item and a matching found item
as two different users. Apply the new migration first: `npm run setup` (or `npm run prisma:deploy -w backend`).

## 9. Security notes

- Brute force: per-IP rate limits plus a per-account lockout (`LOGIN_MAX_FAILURES` failures within
  `LOGIN_FAILURE_WINDOW_MINUTES` → locked for `LOGIN_LOCK_MINUTES`; defaults 5 / 15 / 15). Unknown emails are
  throttled identically, so the lock does not reveal which accounts exist.
- Passwords: argon2id. Sessions: random opaque tokens in HTTP-only, SameSite=Lax cookies (`Secure` in production);
  only a SHA-256 of the token is stored. Disabled users and role changes revoke sessions immediately.
- Authorization is enforced on every API route; UI guards are convenience only.
- Uploads are validated by content (magic bytes), size and count; images are re-encoded (EXIF/GPS stripped).
  Nothing under `uploads/` is statically served – files go through an authorised endpoint; claim evidence is
  visible only to the claimant and administrators.
- Rate limiting on auth, uploads and the whole API; origin check on state-changing requests; helmet headers;
  errors never leak stack traces; logs scrub secrets and claim content.
- Set `NODE_ENV=production`, a real `FRONTEND_ORIGIN`, and serve behind HTTPS (e.g. Caddy/Nginx) for any shared deployment.

## 10. Operations

Backup/restore of the database **and** the `backend/uploads` folder: `npm run backup` / `npm run restore -- <folder>` (database stopped) – details in `docs/operations.md`.
Current status, known limitations and next steps: `docs/implementation-status.md`, `docs/known-limitations.md`.
