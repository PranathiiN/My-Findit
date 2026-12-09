# Screen checklist (46 screens)

Status: **Tested** = exercised by an automated UI test (E2E or component) · **Implemented** = built and backed by API tests,
checked manually or by screenshot. Every screen is database-backed; none uses mock data.

| # | Screen | Route / location | Status | Evidence |
|---|---|---|---|---|
| 1 | Login | `/login` | Tested | e2e (all), fe login validation |
| 2 | Employee registration | `/register` | Tested | e2e A, fe register validation |
| 3 | Forgot password | `/forgot-password` | Tested | e2e "Forgot / reset" |
| 4 | Reset password | `/reset-password` | Tested | e2e "Forgot / reset" |
| 5 | Access denied | `/forbidden`, `/access-denied` | Tested | e2e access control |
| 6 | Session expired / re-authentication | dialog on any page + `/session-expired` | Tested | e2e "Session expiry" |
| 7 | Employee dashboard | `/dashboard` | Tested | e2e A, screenshot |
| 8 | Report Lost Item | `/report/lost` | Tested | e2e A |
| 9 | Report Found Item | `/report/found` | Tested | e2e A (with photo), e2e B |
| 10 | Browse Items | `/browse` | Implemented | srch API tests, screenshot, mobile check |
| 11 | Item Details | `/items/:id` | Tested | e2e A |
| 12 | Potential Matches | `/matches` | Tested | e2e B |
| 13 | Match Details | `/matches/:id` | Tested | e2e A/B, screenshot |
| 14 | My Reports | `/my-reports` | Implemented | API tests, mobile check |
| 15 | Edit Lost Report | `/items/:id/edit` | Implemented | rep edit/image-replace API tests |
| 16 | Edit Found Report | `/items/:id/edit` | Implemented | same form, found variant |
| 17 | Submit Ownership Claim | `/items/:id/claim` | Tested | e2e A/B |
| 18 | My Claims | `/claims` | Tested | e2e session test lands here |
| 19 | Claim Details | `/claims/:id` | Tested | e2e A/B |
| 20 | Notifications | `/notifications` | Tested | e2e A/B |
| 21 | User Profile | `/profile` | Implemented | profile API |
| 22 | Account Settings | `/settings` | Implemented | change-password & prefs API tests |
| 23 | Admin Dashboard | `/admin` | Implemented | na dashboard API, screenshot |
| 24 | All Lost Reports | `/admin/reports/lost` | Implemented | na report management API |
| 25 | All Found Reports | `/admin/reports/found` | Implemented | same |
| 26 | Report Details / Management | `/admin/reports/manage/:id` | Implemented | na transitions/flag/notes API |
| 27 | Match Management | `/admin/matches` | Implemented | mat admin list/refresh API |
| 28 | Match Review Details | `/admin/matches/:id` | Implemented | shares Match Details UI (tested) + admin actions |
| 29 | Claims Review Queue | `/admin/claims` | Tested | e2e A/C |
| 30 | Claim Review Details | `/admin/claims/:id` | Tested | e2e A/B/C |
| 31 | Handover / Recovery Management | `/admin/recovery` (+ handover dialog) | Tested | e2e C (from this screen), e2e A (dialog) |
| 32 | Recovery Record Details | `/admin/recovery/:id`, `/recoveries/:id` | Implemented | clm recovery-view API |
| 33 | User Management | `/admin/users` | Implemented | na user management API |
| 34 | User Details / Edit User | `/admin/users/:id` | Implemented | same |
| 35 | Category Management | `/admin/categories` | Implemented | na category API |
| 36 | Location Management | `/admin/locations` | Implemented | na location API |
| 37 | Audit Logs | `/admin/audit-logs` (+ detail dialog) | Implemented | na audit API |
| 38 | Admin Settings | `/admin/settings` | Implemented | na settings API |
| 39 | Loading states | `PageLoader`, `SkeletonCards`, button busy labels | Tested | used on every page in E2E |
| 40 | Empty states | `EmptyState` | Tested | fe |
| 41 | Error states | `ErrorState` (retry), inline field errors | Tested | fe, e2e |
| 42 | 404 Not Found | `*` | Tested | e2e access control |
| 43 | Unauthorized / Forbidden | `/forbidden` (+ API 401/403) | Tested | e2e, auth |
| 44 | Confirmation dialogs | `ConfirmDialog` (reason capture) | Tested | fe, e2e A/B/C |
| 45 | Success & failure feedback | `Toast`, `Alert` | Tested | e2e (toasts asserted) |
| 46 | File upload preview & validation | `FileUpload` | Tested | fe (preview/remove/invalid), e2e A |
