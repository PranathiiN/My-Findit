# Requirements checklist (PRD v1.0)

Status: **T** = implemented and verified by automated tests · **I** = implemented and checked manually (screenshot / smoke test) ·
**D** = documented deferral / open question. Test file abbreviations: `auth` = backend/tests/auth.api.test.ts,
`rep` = reports.api, `srch` = search.api, `eng` = matching.engine, `mat` = matching.api, `clm` = claims.api,
`na` = notifications-admin.api, `ai` = ai.api, `fe` = frontend/src/test/components.test.tsx, `e2e` = e2e/workflows.spec.ts.

## 6.1 Authentication & accounts
| ID | Requirement | Status | Where verified |
|---|---|---|---|
| FR-AUTH-01 | Employee registration | T | auth "registers an employee…", e2e A |
| FR-AUTH-02 | Unique account (work email) | T | auth "rejects duplicate registration" |
| FR-AUTH-03 | Secure sign-in, generic errors | T | auth "same generic error…", fe login validation |
| FR-AUTH-04 | Adaptive password hash (argon2id) | T | auth (hash prefix asserted) |
| FR-AUTH-05 | HTTP-only cookie sessions, SameSite, Secure in prod | T | auth (HttpOnly asserted), origin check test |
| FR-AUTH-06 | Backend role enforcement | T | auth "enforces role authorization", clm "employee can never approve", e2e C/access |
| FR-AUTH-07 | Disabled accounts cannot sign in | T | auth "blocks disabled accounts", na user management |
| FR-AUTH-08 | Initial Super Admin via seed only | T | seed.ts; auth (role from input ignored) |

## 6.2 Employee dashboard
| FR-DASH-01 | Summary cards scoped to user | T | na "dashboards return database-backed figures" |
| FR-DASH-02 | Quick actions | I | DashboardPage (screenshot) |
| FR-DASH-03 | Recent activity | I | DashboardPage (notifications feed) |
| FR-DASH-04 | Data scoping | T | na dashboards test |

## 6.3 Lost & found reporting
| FR-ITEM-01/02 | Lost / found report | T | rep, e2e A/B |
| FR-ITEM-03 | Common fields + optional image | T | rep "creates a valid found report with an image" |
| FR-ITEM-04/05 | Location + date/time | T | rep, e2e A |
| FR-ITEM-06 | Validation (required, lengths, dates, valid category/location) | T | rep "rejects an invalid lost report", "future dates and inactive categories", fe report schema |
| FR-ITEM-07 | Image upload limits, content validation, non-executable storage | T | rep "rejects an invalid image…", fe file upload tests |
| FR-ITEM-08 | Ownership + timestamps | T | rep "owned by the creator" |
| FR-ITEM-09 | Editing with audit history | T | rep "lets the creator edit…", "image removal and replacement" |
| FR-ITEM-10 | Withdrawal without hard delete | T | rep "withdraws (never hard-deletes)" |
| FR-ITEM-11 | Status visibility | T | badges on all screens; fe badges; statuses asserted across tests (final model pending OQ-09) |

## 6.4 Browse, search, details
| FR-SEARCH-01 | Lost / Found tabs | T | srch "filters by type and returns per-type counts", BrowsePage |
| FR-SEARCH-02 | Keyword search | T | srch keyword + reference search |
| FR-SEARCH-03 | Category, location, date range, status filters | T | srch |
| FR-SEARCH-04 | Sorting | T | srch "sorts by event date" |
| FR-SEARCH-05 | Pagination | T | srch "paginates", fe pagination |
| FR-SEARCH-06 | Empty / loading / error states | T | fe feedback states; used on every list screen |
| FR-SEARCH-07 | Privacy in browse results | T | srch "never exposes private fields", rep "hides identifying marks…" |
| FR-SEARCH-08 | Item details with role-appropriate actions | T | rep, e2e A (claim action), ItemDetailsPage |

## 6.5 Matching engine
| FR-MATCH-01 | Match on create / material update | T | mat "generates…", "refreshes on material update" |
| FR-MATCH-02 | Signals: category, name, description, brand, color, marks, location, date | T | eng (all signals) |
| FR-MATCH-03 | Configurable score + human-readable reasons | T | eng, mat, e2e A ("Same brand (Sony)") |
| FR-MATCH-04 | Suggestion never changes ownership/status | T | mat "a suggestion never changes ownership" , ai |
| FR-MATCH-05 | No duplicate pair records; refresh existing | T | mat "does not create duplicate match records" |
| FR-MATCH-06 | Dismiss/flag irrelevant suggestions, recorded | T | mat "lets the owner dismiss… audited" |
| FR-MATCH-07 | Configurable thresholds & weights | T | na settings test; Admin Settings screen |
| FR-MATCH-08 | No-match → stays available for future matching | T | mat "no match: unrelated report stays open" |

## 6.6 Optional local AI
| FR-AI-01 | Optional; core works without it | T | ai "AI disabled", full suite runs with AI off |
| FR-AI-02 | Local processing only | I | ai-service runs on localhost; weights from local cache only |
| FR-AI-03 | Similarity ranks, never proves | T | ai "similarity alone never changes ownership" |
| FR-AI-04 | Failure handling | T | ai "service unreachable: falls back to perceptual hashing" |
| FR-AI-05 | Licence governance | D | ai-service/README.md licence table; weights not downloaded (OQ-17) |

## 6.7 Claims & ownership verification
| FR-CLAIM-01 | Submit claim with explanation | T | clm, e2e A/B |
| FR-CLAIM-02 | Private evidence | T | clm "keeps evidence private…" |
| FR-CLAIM-03 | Status lifecycle | T | clm (Pending → Under review → Approved/Rejected → Completed; Withdrawn) |
| FR-CLAIM-04 | Only admins decide | T | clm "employee can never approve", e2e C |
| FR-CLAIM-05 | Rejection reason, actor, timestamp | T | clm "rejection requires a reason…", "admin review → approval records reviewer/timestamp" |
| FR-CLAIM-06 | Conflicting claims can't independently complete | T | clm "conflicting claims…" (concurrent approvals), e2e C |
| FR-CLAIM-07 | Claimant tracks status & feedback | T | e2e B (reason shown), clm messages test |
| FR-CLAIM-08 | No automatic ownership | T | mat, ai, clm (no path approves without an admin call) |

## 6.8 Notifications
| FR-NOTIF-01 | Centre with read/unread | T | na notifications, fe |
| FR-NOTIF-02 | Potential match alert (threshold, preference) | T | mat, na "respects the match-alert preference" |
| FR-NOTIF-03 | New claim → admins | T | clm "notifies admins" |
| FR-NOTIF-04 | Decision alerts | T | clm approval/rejection, e2e B |
| FR-NOTIF-05 | Recovery alert | T | clm "full recovery… notifies everyone" |
| FR-NOTIF-06 | Navigation to related record | T | fe notificationLink, e2e A (click → match details) |
| FR-NOTIF-07 | In-app only | I | email toggle shown disabled (future) |

## 6.9 Admin & recovery
| FR-ADMIN-01 | Overview counts & queues | T | na dashboards; AdminDashboardPage |
| FR-ADMIN-02 | Report moderation | T | na "report management: valid transitions only…" |
| FR-ADMIN-03 | Claim queue filter/sort | T | clm (status filter, conflictsOnly), e2e C |
| FR-ADMIN-04 | Recovery record | T | clm "full recovery", e2e A/C |
| FR-ADMIN-05 | Complete recovery statuses | T | clm, e2e A (Resolved / Returned / Completed) |
| FR-ADMIN-06 | Categories & locations | T | na category / location tests |
| FR-ADMIN-07 | User administration | T | na "user management…" |
| FR-ADMIN-08 | Audit trail | T | na "audit logs…", audit rows asserted across suites |
| FR-ADMIN-09 | Dashboard analytics | T/D | na dashboards; KPI definitions provisional (OQ-18) |

## Non-functional
| NFR-01 | Security | T | auth hardening tests, rep upload tests, clm privacy; review in docs/test-summary.md |
| NFR-02 | Privacy | T | evidence/marks/internal-note tests |
| NFR-03 | Auditability | T | audit assertions across suites |
| NFR-04 | Responsive UI | I | mobile 390px check: no horizontal overflow on dashboard/browse/my-reports/matches/notifications |
| NFR-05 | Accessibility | I | labelled controls, focus rings, skip link, ARIA dialogs/tabs/alerts, keyboard Esc, validated palette, sr-only chart tables |
| NFR-06 | Performance | I | pagination, indexes, async matching, image downscaling, code-split bundles |
| NFR-07 | Reliability without AI | T | ai tests |
| NFR-08 | Maintainability | T | typed FE/BE, modular services, migrations, OpenAPI, 110 automated tests |
| NFR-09 | Browser compatibility | I | Chromium (E2E); matrix to agree (OQ-15) |
| NFR-10 | Local operation | T | embedded local PostgreSQL + local files; whole suite runs offline |
| NFR-11 | Backup & restore | I | `npm run backup/restore` exercised 2026-11-17 (docs/operations.md) |
| NFR-12 | Observability without secrets | T | logger scrubbing; audit secret test |

## Implementation-prompt additions beyond the PRD
| Item | Status |
|---|---|
| Forgot / reset password, session-expired re-auth | T (auth, e2e) |
| Profile & account settings (prefs, password change, sign-out-all) | T (auth change-password, na prefs) |
| Report flagging & internal notes | T (na) |
| Claim messages / additional evidence | T (clm) |
| Swagger / OpenAPI | T (auth "serves the OpenAPI document") |
