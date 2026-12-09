# Phased implementation plan

Each phase ends with build/run, relevant tests, defect fixes, checklist update, and documentation update.

1. **Workspace and initialization**: inspect inputs, establish monorepo, lint/test/build conventions. Status: complete.
2. **Architecture and data**: Prisma schema, migrations, seed, filesystem boundaries, OpenAPI skeleton. Status: in progress.
3. **Authentication and authorization**: registration/login/logout/session/reset, Employee default role, seeded Super Admin, RBAC middleware, rate limits.
4. **Design system and shell**: tokens, responsive layouts, sidebar/header, route guards, shared forms/tables/dialogs/states.
5. **Employee dashboard and profile**: user-scoped metrics/activity, profile and account settings.
6. **Reporting and uploads**: lost/found CRUD, secure image pipeline, preview/replace/remove, queue matching jobs.
7. **Browse and reports**: filters, pagination, details, ownership-aware edit screens, My Reports.
8. **Matching**: worker, score configuration, reason/difference explanations, employee and admin screens, dismiss/refresh.
9. **Claims**: submission, private evidence, review transitions, transactional decisions, conflict tests.
10. **Notifications**: event generation, unread counts, navigation, mark read/all read.
11. **Admin modules**: dashboards, reports, users, categories, locations, settings.
12. **Handover and audit**: recovery transaction, record details, immutable audit views.
13. **Optional AI**: perceptual hash adapter first; optional local FastAPI CLIP service behind `AI_ENABLED`.
14. **Quality and security**: Vitest/RTL/Supertest/Playwright suites, OWASP review, access-control matrix, upload abuse tests.
15. **Documentation and verification**: Swagger, schema docs, clean-machine setup rehearsal, traceability closure and limitations.

**Status (2026-11-17): all 15 phases complete. See `implementation-status.md`.**
