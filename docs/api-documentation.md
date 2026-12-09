# API documentation

The full, interactive documentation is generated from `backend/src/docs/openapi.ts`:

- Swagger UI: **http://localhost:4000/api/docs**
- OpenAPI 3.0 JSON: **http://localhost:4000/api/openapi.json**

## Conventions
- Base path `/api`. JSON in/out; uploads use `multipart/form-data` with structured fields JSON-encoded in a
  `data` field and files in `images[]` (reports) or `evidence[]` (claims).
- Auth: the `findit_session` HTTP-only cookie set by `POST /auth/login` or `/auth/register`. Browsers send it automatically;
  for API clients keep a cookie jar.
- Success: `{ "data": … }`. Lists: `{ "data": [...], "meta": { "page", "pageSize", "total", "totalPages", …extra } }`.
  Pagination: `?page=1&pageSize=12` (max 100).
- Errors: `{ "error": { "code", "message", "details?": { field: [messages] } } }`.

| Status | Meaning | Typical codes |
|---|---|---|
| 400 | validation / bad upload | `VALIDATION_ERROR`, `INVALID_FILE_CONTENT`, `FILE_TOO_LARGE`, `MALFORMED_JSON` |
| 401 | not signed in / expired | `AUTHENTICATION_REQUIRED`, `SESSION_EXPIRED`, `INVALID_CREDENTIALS` |
| 403 | role or origin not permitted, account disabled | `FORBIDDEN`, `ACCOUNT_DISABLED`, `INVALID_ORIGIN` |
| 404 | not found **or not visible to you** | `NOT_FOUND` |
| 409 | conflicts with current state | `INVALID_TRANSITION`, `CONFLICTING_APPROVAL`, `DUPLICATE_CLAIM`, `LOCKED_BY_CLAIM`, `IN_USE`, `DUPLICATE`, `LAST_SUPER_ADMIN` |
| 429 | rate limited | `RATE_LIMITED` |

## Endpoint groups
| Group | Endpoints | Access |
|---|---|---|
| Auth | `POST /auth/register`, `/login`, `/logout`, `/logout-all`, `/forgot-password`, `/reset-password`; `GET /auth/me` | public / signed in |
| Profile | `GET/PATCH /profile`, `PATCH /profile/preferences`, `POST /profile/change-password` | signed in |
| Dashboard | `GET /dashboard` | signed in (own data) |
| Catalog | `GET /categories`, `GET /locations` (active only) | signed in |
| Reports | `GET /reports`, `POST /reports/lost`, `POST /reports/found`, `GET/PATCH /reports/:id`, `POST /reports/:id/withdraw` | signed in; edit/withdraw = owner |
| Files | `GET /files/:id[?download=1]` | images: signed in; evidence: claimant + admins |
| Matches | `GET /matches`, `GET /matches/:id`, `POST /matches/:id/review` | report owners; review = lost owner / admin |
| Claims | `POST /claims`, `GET /claims`, `GET /claims/:id`, `POST /claims/:id/withdraw|evidence|notes` | claimant (+ admins) |
| Recovery | `GET /recoveries/:id` | recipient, finder, admins |
| Notifications | `GET /notifications`, `GET /notifications/unread-count`, `PATCH /notifications/:id/read|unread`, `POST /notifications/read-all` | own |
| Admin | `/admin/dashboard`, `/admin/reports…`, `/admin/matches…`, `/admin/claims…`, `/admin/recoveries…`, `/admin/users…`, `/admin/categories…`, `/admin/locations…`, `/admin/audit-logs…`, `/admin/settings` | Admin / Super Admin; role changes & settings writes = Super Admin |
| System | `GET /health`, `GET /openapi.json`, `/docs` | public |

## Example (curl)
```bash
curl -c jar -H "Content-Type: application/json" -d '{"email":"you@company.com","password":"…"}' http://localhost:4000/api/auth/login
curl -b jar -F 'data={"name":"Blue bottle","categoryId":"…","locationId":"…","description":"Steel bottle with lid","eventDate":"2026-11-17"}' \
     -F images=@bottle.jpg http://localhost:4000/api/reports/found
curl -b jar "http://localhost:4000/api/reports?type=FOUND&q=bottle&page=1&pageSize=12"
```
