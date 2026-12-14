# FindIt test report

**Verdict: ❌ FAIL** · 12/14/2026, 6:35:23 AM · 18.3 s · Linux 7.0.0-1020-azure, Node 22.23.5

| Total | Passed | Failed | Skipped | Not run |
|---|---|---|---|---|
| 176 | 31 | 14 | 0 | 131 |

## Preflight checks

| Check | Result | Detail |
|---|---|---|
| Node.js 20+ | ✅ | v22.23.5 |
| Dependencies installed | ✅ |  |
| backend/.env present | ✅ |  |
| TEST_DATABASE_URL configured | ✅ | postgresql://findit:***@localhost:5433/findit_test?schema=public |
| Test database reachable | ✅ | 127.0.0.1:5433 |
| E2E ports 4100/5174 free | ✅ |  |

## Stages

| Stage | Status | Result | Duration | Log | Notes |
|---|---|---|---|---|---|
| Typecheck – backend | Passed | No type errors | 3.1 s | typecheck-backend.log |  |
| Typecheck – frontend | Passed | No type errors | 3.9 s | typecheck-frontend.log |  |
| Backend API & engine tests (Vitest + Supertest) | Failed | 13 failed | 5.0 s | backend.log |  |
| Frontend component tests (Vitest + RTL) | Passed | 31 passed | 3.3 s | frontend.log |  |
| End-to-end workflows (Playwright) | Failed | 1 failed | 2.9 s | e2e.log |  |

## Failures (14)

### TC-INFRA-001 – Test file loads and runs

Test infrastructure · API integration · `backend/tests/ai-suggestions.api.test.ts`

```
Invalid environment configuration
```

### TC-INFRA-002 – Test file loads and runs

Test infrastructure · API integration · `backend/tests/ai.api.test.ts`

```
Invalid environment configuration
```

### TC-INFRA-003 – Test file loads and runs

Test infrastructure · API integration · `backend/tests/auth.api.test.ts`

```
Invalid environment configuration
```

### TC-INFRA-004 – Test file loads and runs

Test infrastructure · API integration · `backend/tests/claims.api.test.ts`

```
Invalid environment configuration
```

### TC-INFRA-005 – Test file loads and runs

Test infrastructure · API integration · `backend/tests/concurrency-hardening.api.test.ts`

```
Invalid environment configuration
```

### TC-INFRA-006 – Test file loads and runs

Test infrastructure · API integration · `backend/tests/email.api.test.ts`

```
Invalid environment configuration
```

### TC-INFRA-007 – Test file loads and runs

Test infrastructure · API integration · `backend/tests/matching.api.test.ts`

```
Invalid environment configuration
```

### TC-INFRA-008 – Test file loads and runs

Test infrastructure · Unit · `backend/tests/matching.engine.test.ts`

```
Invalid environment configuration
```

### TC-INFRA-009 – Test file loads and runs

Test infrastructure · API integration · `backend/tests/notifications-admin.api.test.ts`

```
Invalid environment configuration
```

### TC-INFRA-010 – Test file loads and runs

Test infrastructure · API integration · `backend/tests/reports.api.test.ts`

```
Invalid environment configuration
```

### TC-INFRA-011 – Test file loads and runs

Test infrastructure · API integration · `backend/tests/search.api.test.ts`

```
Invalid environment configuration
```

### TC-INFRA-012 – Test file loads and runs

Test infrastructure · API integration · `backend/tests/security-correctness.api.test.ts`

```
Invalid environment configuration
```

### TC-INFRA-013 – Test file loads and runs

Test infrastructure · API integration · `backend/tests/similar-found.api.test.ts`

```
Invalid environment configuration
```

### TC-INFRA-014 – Test file loads and runs

Test infrastructure · End-to-end (browser) · `e2e`

```
Error: Process from config.webServer was not able to start. Exit code: 1
```


## Coverage by area

| Area | Cases | Passed | Failed | Skipped | Not run |
|---|---|---|---|---|---|
| Authentication & accounts | 14 | 0 | 0 | 0 | 14 |
| Lost & found reporting | 9 | 0 | 0 | 0 | 9 |
| Search & browse | 10 | 0 | 0 | 0 | 10 |
| Matching engine | 20 | 0 | 0 | 0 | 20 |
| AI assistance | 12 | 0 | 0 | 0 | 12 |
| Claims & recovery | 11 | 0 | 0 | 0 | 11 |
| Notifications & administration | 21 | 0 | 0 | 0 | 21 |
| Security & concurrency | 20 | 0 | 0 | 0 | 20 |
| Frontend UI | 31 | 31 | 0 | 0 | 0 |
| End-to-end workflows | 6 | 0 | 0 | 0 | 6 |
| Other | 8 | 0 | 0 | 0 | 8 |
| Test infrastructure | 14 | 0 | 14 | 0 | 0 |

## Test cases

### Authentication & accounts

| ID | Test case | Suite | Layer | Status | Duration | Location |
|---|---|---|---|---|---|---|
| TC-AUTH-001 | registers an employee, sets an HTTP-only cookie and never accepts a role from input | authentication | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/auth.api.test.ts:9` |
| TC-AUTH-002 | rejects duplicate registration | authentication | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/auth.api.test.ts:21` |
| TC-AUTH-003 | rejects weak passwords with field-level validation errors | authentication | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/auth.api.test.ts:29` |
| TC-AUTH-004 | logs in, returns the current user, and logs out | authentication | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/auth.api.test.ts:35` |
| TC-AUTH-005 | gives the same generic error for a wrong password and an unknown email | authentication | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/auth.api.test.ts:46` |
| TC-AUTH-006 | blocks disabled accounts at login and revokes access for existing sessions | authentication | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/auth.api.test.ts:55` |
| TC-AUTH-007 | enforces role authorization on the backend | authentication | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/auth.api.test.ts:65` |
| TC-AUTH-008 | supports the password reset flow and invalidates sessions | authentication | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/auth.api.test.ts:76` |
| TC-AUTH-009 | changes password from account settings and requires the current password | authentication | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/auth.api.test.ts:91` |
| TC-AUTH-010 | rejects state-changing requests from a foreign origin (CSRF defence-in-depth) | web security hardening | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/auth.api.test.ts:103` |
| TC-AUTH-011 | sets security headers and hides framework details | web security hardening | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/auth.api.test.ts:109` |
| TC-AUTH-012 | returns generic errors without stack traces for malformed input | web security hardening | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/auth.api.test.ts:116` |
| TC-AUTH-013 | rejects non-UUID identifiers and unknown routes cleanly | web security hardening | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/auth.api.test.ts:122` |
| TC-AUTH-014 | serves the OpenAPI document | web security hardening | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/auth.api.test.ts:129` |

### Lost & found reporting

| ID | Test case | Suite | Layer | Status | Duration | Location |
|---|---|---|---|---|---|---|
| TC-REP-001 | creates a valid lost report owned by the creator with an initial OPEN status | lost & found reporting | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/reports.api.test.ts:12` |
| TC-REP-002 | rejects an invalid lost report with field errors and creates nothing | lost & found reporting | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/reports.api.test.ts:25` |
| TC-REP-003 | rejects future dates and inactive categories | lost & found reporting | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/reports.api.test.ts:33` |
| TC-REP-004 | creates a valid found report with an image, stored privately and served only to signed-in users | lost & found reporting | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/reports.api.test.ts:43` |
| TC-REP-005 | rejects an invalid image (wrong content disguised as .png) and oversized files | lost & found reporting | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/reports.api.test.ts:58` |
| TC-REP-006 | lets the creator edit an open report (audited, re-queues matching) but blocks other users | lost & found reporting | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/reports.api.test.ts:69` |
| TC-REP-007 | supports image removal and replacement on edit | lost & found reporting | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/reports.api.test.ts:84` |
| TC-REP-008 | withdraws (never hard-deletes) an open report and hides it from other employees | lost & found reporting | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/reports.api.test.ts:94` |
| TC-REP-009 | hides identifying marks of found items from other employees but not from the finder or admins | lost & found reporting | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/reports.api.test.ts:106` |

### Search & browse

| ID | Test case | Suite | Layer | Status | Duration | Location |
|---|---|---|---|---|---|---|
| TC-SRCH-001 | keyword search across name and brand | browse & search | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/search.api.test.ts:22` |
| TC-SRCH-002 | search by report reference | browse & search | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/search.api.test.ts:28` |
| TC-SRCH-003 | filters by type and returns per-type counts | browse & search | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/search.api.test.ts:33` |
| TC-SRCH-004 | filters by category and location | browse & search | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/search.api.test.ts:39` |
| TC-SRCH-005 | filters by date range | browse & search | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/search.api.test.ts:44` |
| TC-SRCH-006 | filters by status | browse & search | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/search.api.test.ts:49` |
| TC-SRCH-007 | paginates with a consistent envelope | browse & search | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/search.api.test.ts:54` |
| TC-SRCH-008 | sorts by event date | browse & search | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/search.api.test.ts:63` |
| TC-SRCH-009 | rejects invalid query parameters | browse & search | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/search.api.test.ts:68` |
| TC-SRCH-010 | never exposes private fields in browse results | browse & search | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/search.api.test.ts:73` |

### Matching engine

| ID | Test case | Suite | Layer | Status | Duration | Location |
|---|---|---|---|---|---|---|
| TC-MATCH-001 | generates an explainable match asynchronously and notifies the lost-report owner | matching workflow | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/matching.api.test.ts:24` |
| TC-MATCH-002 | a suggestion never changes ownership or report status (FR-MATCH-04) | matching workflow | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/matching.api.test.ts:37` |
| TC-MATCH-003 | does not create duplicate match records when matching re-runs (FR-MATCH-05) | matching workflow | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/matching.api.test.ts:44` |
| TC-MATCH-004 | refreshes on material update and drops suggestions that fall below the threshold | matching workflow | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/matching.api.test.ts:53` |
| TC-MATCH-005 | no match: unrelated report stays open for future matching (FR-MATCH-08) | matching workflow | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/matching.api.test.ts:60` |
| TC-MATCH-006 | lets the owner dismiss a suggestion, audited; other employees cannot | matching workflow | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/matching.api.test.ts:74` |
| TC-MATCH-007 | works with AI disabled – the image signal is absent and matching still succeeds (fallback) | matching workflow | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/matching.api.test.ts:90` |
| TC-MATCH-008 | admin can list, filter by score and re-run matching for all reports | matching workflow | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/matching.api.test.ts:97` |
| TC-MATCH-009 | scores an exact category / similar item very high with explanations | matching engine | Unit | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/matching.engine.test.ts:13` |
| TC-MATCH-010 | treats synonyms as the same object type (headset ≈ headphones) | matching engine | Unit | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/matching.engine.test.ts:21` |
| TC-MATCH-011 | penalises different colors and reports the difference | matching engine | Unit | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/matching.engine.test.ts:27` |
| TC-MATCH-012 | gives partial credit for color in the same family (navy vs blue) | matching engine | Unit | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/matching.engine.test.ts:34` |
| TC-MATCH-013 | penalises different locations, with partial credit for the same building | matching engine | Unit | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/matching.engine.test.ts:39` |
| TC-MATCH-014 | rewards date proximity and flags items found before they were lost | matching engine | Unit | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/matching.engine.test.ts:48` |
| TC-MATCH-015 | keeps unrelated items below the default threshold (no match) | matching engine | Unit | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/matching.engine.test.ts:61` |
| TC-MATCH-016 | different objects in the same category don't pass on category alone | matching engine | Unit | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/matching.engine.test.ts:66` |
| TC-MATCH-017 | excludes the image signal entirely when AI is disabled (fallback) | matching engine | Unit | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/matching.engine.test.ts:71` |
| TC-MATCH-018 | CLIP description-to-photo: scores a photo-less lost report against the found photo, relative to other item types | matching engine | Unit | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/matching.engine.test.ts:79` |
| TC-MATCH-019 | photo-to-photo AI similarity only rewards clearly similar photos | matching engine | Unit | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/matching.engine.test.ts:101` |
| TC-MATCH-020 | always returns a bounded integer score | matching engine | Unit | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/matching.engine.test.ts:109` |

### AI assistance

| ID | Test case | Suite | Layer | Status | Duration | Location |
|---|---|---|---|---|---|---|
| TC-AI-001 | suggests the top category and a description; the photo is not stored | AI photo suggestions for the report form | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/ai-suggestions.api.test.ts:59` |
| TC-AI-002 | leaves the category empty when the model isn't confident, and drops too-short descriptions | AI photo suggestions for the report form | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/ai-suggestions.api.test.ts:91` |
| TC-AI-003 | reports unavailable (never errors) when AI is disabled or the service is down | AI photo suggestions for the report form | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/ai-suggestions.api.test.ts:102` |
| TC-AI-004 | validates the upload and requires sign-in | AI photo suggestions for the report form | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/ai-suggestions.api.test.ts:118` |
| TC-AI-005 | auto-fills item name, colour, brand and visible text from the photo | AI photo suggestions for the report form | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/ai-suggestions.api.test.ts:133` |
| TC-AI-006 | leaves name and colour empty when the model is unsure or two answers are too close | AI photo suggestions for the report form | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/ai-suggestions.api.test.ts:157` |
| TC-AI-007 | sanitises what the model returns | AI photo suggestions for the report form | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/ai-suggestions.api.test.ts:166` |
| TC-AI-008 | builds category prompts from the name and example items | AI photo suggestions for the report form | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/ai-suggestions.api.test.ts:174` |
| TC-AI-009 | AI disabled: no AI calls, matching uses rules only | optional AI image matching | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/ai.api.test.ts:35` |
| TC-AI-010 | AI enabled but service unreachable: falls back to perceptual hashing, never fails | optional AI image matching | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/ai.api.test.ts:45` |
| TC-AI-011 | AI enabled and available: stores embeddings once per image and uses cosine similarity | optional AI image matching | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/ai.api.test.ts:59` |
| TC-AI-012 | AI enabled: a photo-less lost report is compared with the found photo via CLIP text embeddings | optional AI image matching | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/ai.api.test.ts:97` |

### Claims & recovery

| ID | Test case | Suite | Layer | Status | Duration | Location |
|---|---|---|---|---|---|---|
| TC-CLM-001 | submits a claim with private evidence, moves the item to UNDER_REVIEW and notifies admins | claims & ownership verification | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/claims.api.test.ts:23` |
| TC-CLM-002 | keeps evidence private: other employees and the finder cannot see the claim or its files | claims & ownership verification | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/claims.api.test.ts:35` |
| TC-CLM-003 | rejects self-claims, duplicate active claims and non-found items | claims & ownership verification | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/claims.api.test.ts:50` |
| TC-CLM-004 | requires an explanation and the accuracy declaration | claims & ownership verification | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/claims.api.test.ts:61` |
| TC-CLM-005 | an employee can never approve or reject a claim (API denies) | claims & ownership verification | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/claims.api.test.ts:69` |
| TC-CLM-006 | admin review → approval records reviewer/timestamp and notifies the claimant | claims & ownership verification | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/claims.api.test.ts:77` |
| TC-CLM-007 | rejection requires a reason, records it, notifies the claimant and reopens the item | claims & ownership verification | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/claims.api.test.ts:93` |
| TC-CLM-008 | claimant can withdraw a pending claim; withdrawn claims cannot be approved | claims & ownership verification | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/claims.api.test.ts:105` |
| TC-CLM-009 | conflicting claims: only one can be approved; handover completes one and closes the rest | claims & ownership verification | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/claims.api.test.ts:113` |
| TC-CLM-010 | reviewer messages visible to the claimant and claimant replies (internal notes stay hidden) | claims & ownership verification | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/claims.api.test.ts:142` |
| TC-CLM-011 | full recovery links the claimant's lost report, resolves it and notifies everyone | claims & ownership verification | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/claims.api.test.ts:154` |

### Notifications & administration

| ID | Test case | Suite | Layer | Status | Duration | Location |
|---|---|---|---|---|---|---|
| TC-ADM-001 | emails the lost-report owner once, with the found item's details and a link to the match | 'Your lost item may have been found' email | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/email.api.test.ts:39` |
| TC-ADM-002 | never sends twice for the same match when matching re-runs | 'Your lost item may have been found' email | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/email.api.test.ts:61` |
| TC-ADM-003 | respects the owner's email preference (the in-app alert is still created) | 'Your lost item may have been found' email | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/email.api.test.ts:71` |
| TC-ADM-004 | is not sent when the owner turned match alerts off | 'Your lost item may have been found' email | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/email.api.test.ts:78` |
| TC-ADM-005 | does nothing when email is disabled on the server | 'Your lost item may have been found' email | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/email.api.test.ts:85` |
| TC-ADM-006 | retries a failed send later, then delivers it | email queue | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/email.api.test.ts:94` |
| TC-ADM-007 | gives up after ${MAX_EMAIL_ATTEMPTS} attempts | email queue | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/email.api.test.ts:109` |
| TC-ADM-008 | re-queues an email left SENDING by a crash | email queue | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/email.api.test.ts:118` |
| TC-ADM-009 | lets a user turn email off and tells the UI whether the server sends email | email preference API | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/email.api.test.ts:127` |
| TC-ADM-010 | escapes user-provided text in the HTML version | email template | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/email.api.test.ts:140` |
| TC-ADM-011 | recognises reserved test domains that can never receive mail | test-only addresses | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/email.api.test.ts:151` |
| TC-ADM-012 | lists, counts unread, marks one and all as read – scoped to the owner | notifications | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/notifications-admin.api.test.ts:12` |
| TC-ADM-013 | respects the match-alert preference | notifications | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/notifications-admin.api.test.ts:29` |
| TC-ADM-014 | report management: valid transitions only, reason required, audited, reporter notified | admin management | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/notifications-admin.api.test.ts:44` |
| TC-ADM-015 | claim-driven statuses cannot be changed manually while claims are active | admin management | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/notifications-admin.api.test.ts:65` |
| TC-ADM-016 | user management: admins manage employees; only super admins manage roles/admins; last super admin protected | admin management | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/notifications-admin.api.test.ts:75` |
| TC-ADM-017 | category management: create, rename, deactivate; delete blocked when in use | admin management | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/notifications-admin.api.test.ts:97` |
| TC-ADM-018 | location management mirrors category rules | admin management | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/notifications-admin.api.test.ts:113` |
| TC-ADM-019 | audit logs are queryable by admins only and never contain secrets | admin management | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/notifications-admin.api.test.ts:122` |
| TC-ADM-020 | dashboards return database-backed figures scoped correctly | admin management | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/notifications-admin.api.test.ts:134` |
| TC-ADM-021 | settings: admins can read; only super admins can update (validated) | admin management | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/notifications-admin.api.test.ts:148` |

### Security & concurrency

| ID | Test case | Suite | Layer | Status | Duration | Location |
|---|---|---|---|---|---|---|
| TC-SEC-001 | an edit that started before a claim committed is refused once the claim lands | report changes cannot race a claim | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/concurrency-hardening.api.test.ts:51` |
| TC-SEC-002 | a withdrawal is refused if a claim commits first | report changes cannot race a claim | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/concurrency-hardening.api.test.ts:59` |
| TC-SEC-003 | an admin status change is refused if a claim commits first | report changes cannot race a claim | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/concurrency-hardening.api.test.ts:67` |
| TC-SEC-004 | evidence is refused if the claim was decided while the upload was in flight | report changes cannot race a claim | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/concurrency-hardening.api.test.ts:75` |
| TC-SEC-005 | uncontended edits still work | report changes cannot race a claim | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/concurrency-hardening.api.test.ts:87` |
| TC-SEC-006 | re-queues stale RUNNING jobs, fails exhausted ones and leaves fresh ones alone | abandoned matching jobs | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/concurrency-hardening.api.test.ts:103` |
| TC-SEC-007 | are visible only to the uploader and admins | item images without a report | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/concurrency-hardening.api.test.ts:121` |
| TC-SEC-008 | locks an account after 5 failures – even the correct password is refused while locked | per-account login lockout | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/security-correctness.api.test.ts:17` |
| TC-SEC-009 | treats unknown emails exactly like real ones, so the lock reveals nothing | per-account login lockout | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/security-correctness.api.test.ts:27` |
| TC-SEC-010 | resets the counter after a successful sign-in | per-account login lockout | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/security-correctness.api.test.ts:41` |
| TC-SEC-011 | locks per account, not globally – other users can still sign in | per-account login lockout | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/security-correctness.api.test.ts:48` |
| TC-SEC-012 | clears the cookie and deletes the session even when the session has expired | logout | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/security-correctness.api.test.ts:57` |
| TC-SEC-013 | succeeds without any session cookie | logout | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/security-correctness.api.test.ts:67` |
| TC-SEC-014 | refuses to restore a match that was never dismissed | match review transitions | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/security-correctness.api.test.ts:85` |
| TC-SEC-015 | treats repeating the same action as a no-op (no second audit entry) | match review transitions | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/security-correctness.api.test.ts:93` |
| TC-SEC-016 | allows dismiss → restore → confirm while both reports are active | match review transitions | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/security-correctness.api.test.ts:100` |
| TC-SEC-017 | refuses to restore or confirm once a report is no longer active | match review transitions | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/security-correctness.api.test.ts:108` |
| TC-SEC-018 | maps an office calendar day to the right UTC instants | office time zone date filters | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/security-correctness.api.test.ts:122` |
| TC-SEC-019 | includes an early-morning handover in its own office day when filtering recoveries | office time zone date filters | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/security-correctness.api.test.ts:132` |
| TC-SEC-020 | only Admin and Super Admin count as administrators | shared admin-role check | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/security-correctness.api.test.ts:143` |

### Frontend UI

| ID | Test case | Suite | Layer | Status | Duration | Location |
|---|---|---|---|---|---|---|
| TC-UI-001 | renders human-readable statuses | status badges | Component / unit | Passed | 23 ms | `frontend/src/test/components.test.tsx:23` |
| TC-UI-002 | labels match scores as similarity, not ownership probability | status badges | Component / unit | Passed | 4 ms | `frontend/src/test/components.test.tsx:28` |
| TC-UI-003 | shows an empty state with action and an error state with retry | feedback states | Component / unit | Passed | 75 ms | `frontend/src/test/components.test.tsx:35` |
| TC-UI-004 | pagination disables prev on first page and moves to next | feedback states | Component / unit | Passed | 27 ms | `frontend/src/test/components.test.tsx:42` |
| TC-UI-005 | requires a reason before confirming a destructive action | confirmation dialog | Component / unit | Passed | 79 ms | `frontend/src/test/components.test.tsx:53` |
| TC-UI-006 | accepts valid images and rejects wrong types, oversized and empty files | file upload validation | Component / unit | Passed | 4 ms | `frontend/src/test/components.test.tsx:68` |
| TC-UI-007 | previews selected files and lets the user remove them | file upload validation | Component / unit | Passed | 39 ms | `frontend/src/test/components.test.tsx:75` |
| TC-UI-008 | shows a validation message for invalid files | file upload validation | Component / unit | Passed | 14 ms | `frontend/src/test/components.test.tsx:88` |
| TC-UI-009 | requires mandatory fields and rejects future dates | report form validation | Component / unit | Passed | 3 ms | `frontend/src/test/components.test.tsx:96` |
| TC-UI-010 | login shows validation errors without calling the API | auth pages | Component / unit | Passed | 30 ms | `frontend/src/test/components.test.tsx:105` |
| TC-UI-011 | registration enforces the password policy and matching confirmation | auth pages | Component / unit | Passed | 113 ms | `frontend/src/test/components.test.tsx:115` |
| TC-UI-012 | maps entities to the right screen per role | notification navigation | Component / unit | Passed | 1 ms | `frontend/src/test/components.test.tsx:131` |
| TC-UI-013 | maps the calibrated score to High / Medium / Low bands | image similarity presentation | Component / unit | Passed | 1 ms | `frontend/src/test/imageSignal.test.ts:5` |
| TC-UI-014 | describes AI photo comparison in plain language without the raw cosine | image similarity presentation | Component / unit | Passed | 2 ms | `frontend/src/test/imageSignal.test.ts:13` |
| TC-UI-015 | handles description-to-photo, legacy and perceptual-hash details | image similarity presentation | Component / unit | Passed | 1 ms | `frontend/src/test/imageSignal.test.ts:21` |
| TC-UI-016 | fills empty Category and Description, tags them, and Undo clears a suggestion | AI photo suggestions on the report form | Component / unit | Passed | 98 ms | `frontend/src/test/photoSuggestions.test.tsx:61` |
| TC-UI-017 | never overwrites what the user already entered | AI photo suggestions on the report form | Component / unit | Passed | 10 ms | `frontend/src/test/photoSuggestions.test.tsx:75` |
| TC-UI-018 | removes untouched suggestions when the photo is deleted, but keeps the user's edits | AI photo suggestions on the report form | Component / unit | Passed | 24 ms | `frontend/src/test/photoSuggestions.test.tsx:83` |
| TC-UI-019 | replacing the photo replaces the suggestions | AI photo suggestions on the report form | Component / unit | Passed | 16 ms | `frontend/src/test/photoSuggestions.test.tsx:96` |
| TC-UI-020 | deleting the photo while it is being analysed means nothing gets filled | AI photo suggestions on the report form | Component / unit | Passed | 29 ms | `frontend/src/test/photoSuggestions.test.tsx:109` |
| TC-UI-021 | does nothing (and sends no photo) when AI is unavailable | AI photo suggestions on the report form | Component / unit | Passed | 5 ms | `frontend/src/test/photoSuggestions.test.tsx:127` |
| TC-UI-022 | fills item name, color, brand and visible text too, and lists what it filled | AI photo suggestions on the report form | Component / unit | Passed | 17 ms | `frontend/src/test/photoSuggestions.test.tsx:135` |
| TC-UI-023 | Undo all clears the untouched suggestions but keeps the user's edits | AI photo suggestions on the report form | Component / unit | Passed | 69 ms | `frontend/src/test/photoSuggestions.test.tsx:146` |
| TC-UI-024 | doesn't touch fields the user already filled, and still asks for the empty ones | AI photo suggestions on the report form | Component / unit | Passed | 10 ms | `frontend/src/test/photoSuggestions.test.tsx:159` |
| TC-UI-025 | works with an older service that only suggests category and description | AI photo suggestions on the report form | Component / unit | Passed | 9 ms | `frontend/src/test/photoSuggestions.test.tsx:169` |
| TC-UI-026 | stays hidden and silent until at least 3 characters of the item name are typed | 'Is it one of these?' panel on Report Lost | Component / unit | Passed | 622 ms | `frontend/src/test/similarFoundPanel.test.tsx:21` |
| TC-UI-027 | lists similar found items with View and This is mine actions | 'Is it one of these?' panel on Report Lost | Component / unit | Passed | 124 ms | `frontend/src/test/similarFoundPanel.test.tsx:29` |
| TC-UI-028 | says so when nothing similar has been found yet | 'Is it one of these?' panel on Report Lost | Component / unit | Passed | 8 ms | `frontend/src/test/similarFoundPanel.test.tsx:47` |
| TC-UI-029 | replaces 'This is mine' for items the person has already claimed, and links to more results | 'Is it one of these?' panel on Report Lost | Component / unit | Passed | 15 ms | `frontend/src/test/similarFoundPanel.test.tsx:53` |
| TC-UI-030 | waits for typing to pause before searching | 'Is it one of these?' panel on Report Lost | Component / unit | Passed | 406 ms | `frontend/src/test/similarFoundPanel.test.tsx:61` |
| TC-UI-031 | disappears quietly if the lookup fails, leaving the form usable | 'Is it one of these?' panel on Report Lost | Component / unit | Passed | 702 ms | `frontend/src/test/similarFoundPanel.test.tsx:75` |

### End-to-end workflows

| ID | Test case | Suite | Layer | Status | Duration | Location |
|---|---|---|---|---|---|---|
| TC-E2E-001 | Workflow A: lost report → found report → match → claim → approval → handover → returned |  | End-to-end (browser) | Not run – Stage failed before this test reported a result | – | `e2e/workflows.spec.ts:55` |
| TC-E2E-002 | Workflow B: found report matches existing lost report → owner notified → claim → admin rejects → claimant notified |  | End-to-end (browser) | Not run – Stage failed before this test reported a result | – | `e2e/workflows.spec.ts:141` |
| TC-E2E-003 | Workflow C: two employees claim the same item → only the authorised decision completes recovery |  | End-to-end (browser) | Not run – Stage failed before this test reported a result | – | `e2e/workflows.spec.ts:195` |
| TC-E2E-004 | Access control: employees are blocked from admin screens; unknown routes show 404 |  | End-to-end (browser) | Not run – Stage failed before this test reported a result | – | `e2e/workflows.spec.ts:248` |
| TC-E2E-005 | Session expiry shows the re-authentication dialog and resumes the session |  | End-to-end (browser) | Not run – Stage failed before this test reported a result | – | `e2e/workflows.spec.ts:257` |
| TC-E2E-006 | Forgot / reset password flow |  | End-to-end (browser) | Not run – Stage failed before this test reported a result | – | `e2e/workflows.spec.ts:271` |

### Other

| ID | Test case | Suite | Layer | Status | Duration | Location |
|---|---|---|---|---|---|---|
| TC-OTHER-001 | suggests a matching found item from the name alone, with a photo and reasons | similar found items while reporting a lost item | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/similar-found.api.test.ts:24` |
| TC-OTHER-002 | never exposes identifying marks or the finder | similar found items while reporting a lost item | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/similar-found.api.test.ts:37` |
| TC-OTHER-003 | doesn't penalise fields that haven't been filled in yet, but uses them once they are | similar found items while reporting a lost item | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/similar-found.api.test.ts:45` |
| TC-OTHER-004 | only offers found items that are still claimable and not the person's own | similar found items while reporting a lost item | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/similar-found.api.test.ts:55` |
| TC-OTHER-005 | ignores items found well before the date it was lost | similar found items while reporting a lost item | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/similar-found.api.test.ts:69` |
| TC-OTHER-006 | shows when the person has already claimed an item | similar found items while reporting a lost item | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/similar-found.api.test.ts:77` |
| TC-OTHER-007 | needs at least 3 characters and validates ids | similar found items while reporting a lost item | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/similar-found.api.test.ts:83` |
| TC-OTHER-008 | requires sign-in | similar found items while reporting a lost item | API integration | Not run – Test file failed to load (see Test infrastructure) | – | `backend/tests/similar-found.api.test.ts:90` |

### Test infrastructure

| ID | Test case | Suite | Layer | Status | Duration | Location |
|---|---|---|---|---|---|---|
| TC-INFRA-001 | Test file loads and runs |  | API integration | Failed | – | `backend/tests/ai-suggestions.api.test.ts` |
| TC-INFRA-002 | Test file loads and runs |  | API integration | Failed | – | `backend/tests/ai.api.test.ts` |
| TC-INFRA-003 | Test file loads and runs |  | API integration | Failed | – | `backend/tests/auth.api.test.ts` |
| TC-INFRA-004 | Test file loads and runs |  | API integration | Failed | – | `backend/tests/claims.api.test.ts` |
| TC-INFRA-005 | Test file loads and runs |  | API integration | Failed | – | `backend/tests/concurrency-hardening.api.test.ts` |
| TC-INFRA-006 | Test file loads and runs |  | API integration | Failed | – | `backend/tests/email.api.test.ts` |
| TC-INFRA-007 | Test file loads and runs |  | API integration | Failed | – | `backend/tests/matching.api.test.ts` |
| TC-INFRA-008 | Test file loads and runs |  | Unit | Failed | – | `backend/tests/matching.engine.test.ts` |
| TC-INFRA-009 | Test file loads and runs |  | API integration | Failed | – | `backend/tests/notifications-admin.api.test.ts` |
| TC-INFRA-010 | Test file loads and runs |  | API integration | Failed | – | `backend/tests/reports.api.test.ts` |
| TC-INFRA-011 | Test file loads and runs |  | API integration | Failed | – | `backend/tests/search.api.test.ts` |
| TC-INFRA-012 | Test file loads and runs |  | API integration | Failed | – | `backend/tests/security-correctness.api.test.ts` |
| TC-INFRA-013 | Test file loads and runs |  | API integration | Failed | – | `backend/tests/similar-found.api.test.ts` |
| TC-INFRA-014 | Test file loads and runs |  | End-to-end (browser) | Failed | – | `e2e` |
