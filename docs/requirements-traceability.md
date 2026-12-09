# Requirement → screen → API → test traceability

| PRD area | Screens (#, see screen-checklist) | API | Tests |
|---|---|---|---|
| Auth & accounts (FR-AUTH-01..08) | 1–6, 21–22 | `POST /auth/register|login|logout|logout-all|forgot-password|reset-password`, `GET /auth/me`, `/profile/*` | `auth.api.test.ts` (14), e2e A, Session expiry, Forgot/reset, `components.test.tsx` auth |
| Role enforcement | 5, 23–38, 43 | `requireAuth/requireAdmin/requireSuperAdmin` on all routers | auth role test, claims "employee can never approve", na user/settings, e2e access & C |
| Employee dashboard (FR-DASH) | 7 | `GET /dashboard` | na dashboards, e2e A |
| Reporting (FR-ITEM-01..11) | 8, 9, 11, 14–16, 46 | `POST /reports/lost|found`, `PATCH /reports/:id`, `POST /reports/:id/withdraw`, `GET /files/:id` | `reports.api.test.ts` (9), fe upload + schema, e2e A/B |
| Browse & search (FR-SEARCH) | 10, 11, 39–41 | `GET /reports?type,q,categoryId,locationId,status,dateFrom,dateTo,sort,page` | `search.api.test.ts` (10), fe pagination/states |
| Matching (FR-MATCH-01..08) | 12, 13, 27, 28, 38 | `GET /matches`, `GET /matches/:id`, `POST /matches/:id/review`, `GET /admin/matches`, `POST /admin/matches/refresh`, `POST /admin/reports/:id/refresh-matches` | `matching.engine.test.ts` (10), `matching.api.test.ts` (8), e2e A/B |
| Optional AI (FR-AI-01..05) | 23 (status), 38 (status) | ai-service `/health`, `/embed` | `ai.api.test.ts` (3) |
| Claims (FR-CLAIM-01..08) | 17–19, 29, 30 | `POST /claims`, `GET /claims[/:id]`, `POST /claims/:id/withdraw|evidence|notes`, `POST /admin/claims/:id/start-review|approve|reject` | `claims.api.test.ts` (11), e2e A/B/C |
| Notifications (FR-NOTIF-01..07) | 20, top-bar bell, 7 | `GET /notifications`, `/unread-count`, `PATCH /:id/read|unread`, `POST /read-all` | na notifications (2), claims & matching notification assertions, fe link mapping, e2e A/B |
| Admin overview (FR-ADMIN-01, 09) | 23 | `GET /admin/dashboard` | na dashboards |
| Report management (FR-ADMIN-02) | 24–26 | `GET/PATCH /admin/reports[/:id]`, `POST /:id/status|flag` | na report management, claim-driven lock |
| Claim queue (FR-ADMIN-03) | 29 | `GET /admin/claims?status,q,sort,conflictsOnly` | claims, e2e C |
| Handover & recovery (FR-ADMIN-04/05) | 31, 32 | `GET /admin/recoveries[/awaiting|/:id]`, `POST /admin/recoveries`, `GET /recoveries/:id` | claims "full recovery", "conflicting claims", e2e A/C |
| Catalog (FR-ADMIN-06) | 35, 36 | `/admin/categories`, `/admin/locations` (CRUD) | na category & location |
| Users (FR-ADMIN-07) | 33, 34 | `/admin/users[/:id][/status|/role|/revoke-sessions]` | na user management |
| Audit (FR-ADMIN-08) | 26, 30, 34, 37 | `GET /admin/audit-logs[/:id]` | na audit, audit assertions throughout |
| Settings | 38 | `GET/PUT /admin/settings` | na settings |
| Security & privacy (NFR-01/02) | all | origin check, helmet, rate limits, upload validation, evidence ACL | auth hardening (5), reports upload tests, claims privacy, search privacy |
| Local operation & backup (NFR-10/11) | – | `scripts/db.ts`, `scripts/backup.ts` | whole suite runs on local PostgreSQL; backup/restore exercised manually |
| API documentation | – | `/api/docs`, `/api/openapi.json` | auth "serves the OpenAPI document" |

Workflow coverage (prompt §22): **A** = `e2e/workflows.spec.ts` "Workflow A", **B** = "Workflow B", **C** = "Workflow C".
