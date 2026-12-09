# Open questions & configurable defaults

The PRD (§17) leaves these business decisions open. FindIt does **not** silently fix them: each has a
documented, reversible default, made configurable where practical (Admin Settings, environment, or one isolated
code location). Please confirm or change each one.

| PRD ID | Question | Current default in FindIt | Where to change |
|---|---|---|---|
| OQ-01 | One office, multiple offices, or the whole organisation? | One organisation; locations carry optional building/floor | Admin → Locations |
| OQ-02 | Self-registration or admin-created accounts? Reset delivery? | Self-registration (always Employee). The reset token is shown on screen outside production; in production nothing is returned until a delivery channel is approved | `ALLOWED_EMAIL_DOMAINS`; future email integration |
| OQ-03 | Authoritative identifier / SSO? | Work email (unique, lower-cased). No SSO | `ALLOWED_EMAIL_DOMAINS` restricts domains |
| OQ-04 | Who owns found items / verifies / hands over? Can the finder claim their own report? | Admin / Super Admin verify and record handover. Finders cannot claim their own found report | Admin Settings → "Allow claiming items you reported as found" |
| OQ-05 | Mandatory vs optional fields | Required: name, category, description (≥10 chars), location, date. Optional: brand, colour, marks, time, additional info, photo | `validators/report.validators.ts` + `ReportFormPage` schema |
| OQ-06 | Categories / buildings / floors / rooms | 9 placeholder categories, 9 placeholder locations | Admin → Categories / Locations |
| OQ-07 | Can employees see identifying marks? | Hidden on **found** reports from other employees (shown to the finder and admins), and excluded from their search. Shown on lost reports. Reporter names shown | Admin Settings → privacy toggles |
| OQ-08 | Multiple simultaneous claims? Escalation? | Allowed and flagged "Conflict" in the queue. Only one can be approved; at handover the others are auto-rejected with a reason and notified | `claim.service.ts`, `recovery.service.ts` |
| OQ-09 | Exact status transitions; edits after a claim? | See `docs/architecture.md`. Owners can edit or withdraw only OPEN reports without active claims. Admins change status only via the allowed transition map (claim-driven statuses are locked while claims are active) | `report.service.ts` `ADMIN_TRANSITIONS` |
| OQ-10 | Can admins request more information? | Yes, provisionally: reviewer messages visible to the claimant (with notification) plus internal notes. The claimant can reply and add evidence while the claim is pending/under review. No separate "info requested" status | `claim.service.ts addNote` |
| OQ-11 | Acceptable ownership evidence | Free-text explanation + up to 5 files (images/PDF), checked by the reviewer; an identity-verified checkbox is required at handover | – |
| OQ-12 | Retention / archival | **Not implemented.** Nothing is auto-deleted. Admins can archive reports. Sessions expire after 7 days; reset tokens after 30 minutes | Needs a policy decision |
| OQ-13 | Email / Teams notifications? | In-app only (FR-NOTIF-07). The "Email notifications" preference is visible but disabled | Future integration |
| OQ-14 | Volumes | Designed for hundreds of users and thousands of reports: paginated, indexed; matching compares against ≤1000 candidates in a ±60-day window | Admin Settings → date window |
| OQ-15 | Browser / device matrix, accessibility level | Current Chrome/Edge/Firefox/Safari; responsive down to 320px; WCAG 2.1 AA practices (labels, focus, contrast, keyboard) | – |
| OQ-16 | Local only or internal server? | Local; production notes in README §8 | – |
| OQ-17 | AI required in first release? | Optional and off by default; perceptual hashing works offline when enabled; CLIP service documented but weights not downloaded | `AI_ENABLED` |
| OQ-18 | KPIs | Admin dashboard: totals, open reports, pending claims, active matches, returned, 14-day trend, average hours to recovery (found-report creation → handover), average claim decision time. All provisional | `dashboard.service.ts` |
| OQ-19 | Privacy / security standards | Implemented per NFR-01/02; a formal review by Security/IT is still required | – |
| OQ-20 | Operational ownership, backups, upgrades | Backup/restore procedure in `docs/operations.md`; an owner must be named | – |

Additional technical decisions taken without a business impact:
- Matching weights and threshold are tuning hypotheses (PRD §6.5) and need validation against real data.
- The match date window is ±60 days. A dismissal holds until either report's matching fields change.
- Office timezone: `OFFICE_TIMEZONE` (default from `.env`), used for "today" validation and dashboard days.
