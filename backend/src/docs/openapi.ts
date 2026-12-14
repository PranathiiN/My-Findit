/**
 * OpenAPI 3.0 description of the FindIt REST API, served at /api/docs (Swagger UI) and /api/openapi.json.
 * Kept compact: each operation is declared in a table and expanded into the spec below.
 */
type Op = [method: string, path: string, tag: string, summary: string, opts?: { auth?: "none" | "user" | "admin" | "super"; body?: string; multipart?: string; query?: string[]; noContent?: boolean }];

const ops: Op[] = [
  ["get", "/health", "System", "Health check", { auth: "none" }],
  ["post", "/auth/register", "Authentication", "Register an EMPLOYEE account (role cannot be chosen) and start a session", { auth: "none", body: "Register" }],
  ["post", "/auth/login", "Authentication", "Sign in; sets the HTTP-only session cookie", { auth: "none", body: "Login" }],
  ["post", "/auth/logout", "Authentication", "Sign out of the current session", { noContent: true }],
  ["post", "/auth/logout-all", "Authentication", "Sign out of all sessions", { noContent: true }],
  ["get", "/auth/me", "Authentication", "Current user"],
  ["post", "/auth/forgot-password", "Authentication", "Create a password-reset token (generic response)", { auth: "none", body: "Email" }],
  ["post", "/auth/reset-password", "Authentication", "Reset password with a token", { auth: "none", body: "ResetPassword" }],
  ["get", "/profile", "Profile", "Get own profile"],
  ["patch", "/profile", "Profile", "Update display name / department / phone", { body: "Profile" }],
  ["patch", "/profile/preferences", "Profile", "Update notification preferences", { body: "Preferences" }],
  ["post", "/profile/change-password", "Profile", "Change password (signs out other sessions)", { body: "ChangePassword" }],
  ["get", "/dashboard", "Dashboard", "Employee dashboard (scoped to the signed-in user)"],
  ["get", "/categories", "Configuration", "Active categories"],
  ["get", "/locations", "Configuration", "Active locations"],
  ["get", "/reports", "Reports", "Browse/search reports", { query: ["page", "pageSize", "type", "q", "categoryId", "locationId", "status", "dateFrom", "dateTo", "sort", "mine"] }],
  ["post", "/reports/lost", "Reports", "Create a lost report (multipart: data=JSON, images[])", { multipart: "ReportFields" }],
  ["post", "/reports/found", "Reports", "Create a found report (multipart: data=JSON, images[])", { multipart: "ReportFields" }],
  ["get", "/reports/{id}", "Reports", "Report details (privacy rules applied)"],
  ["patch", "/reports/{id}", "Reports", "Edit own OPEN report (multipart; data may include removeImageIds)", { multipart: "ReportFields" }],
  ["post", "/reports/{id}/withdraw", "Reports", "Withdraw own OPEN report", { body: "Reason" }],
  ["get", "/ai/status", "AI assist", "Whether photo-based form suggestions are available ({ photoSuggestions: boolean })"],
  ["post", "/ai/photo-suggestions", "AI assist", "Suggest category + description from one photo (multipart field `image`; processed in memory, never stored). Returns { available, category: { id, name, confidence } | null, description | null }"],
  ["get", "/matches", "Matches","Potential matches for my reports", { query: ["page", "pageSize", "reportId", "includeDismissed"] }],
  ["get", "/matches/{id}", "Matches", "Match details with score, reasons and differences"],
  ["get", "/reports/similar-found", "Reports", "Found items resembling a lost report still being written (name required; category, location, date, description, brand, color optional)"],
  ["post", "/matches/{id}/review", "Matches", "Dismiss / restore / confirm a suggestion (lost-report owner or admin)", { body: "MatchReview" }],
  ["post", "/claims", "Claims", "Submit an ownership claim (multipart: data=JSON, evidence[])", { multipart: "Claim" }],
  ["get", "/claims", "Claims", "My claims", { query: ["page", "pageSize", "status"] }],
  ["get", "/claims/{id}", "Claims", "Claim details (claimant or admin only)"],
  ["post", "/claims/{id}/withdraw", "Claims", "Withdraw own pending claim"],
  ["post", "/claims/{id}/evidence", "Claims", "Add private evidence (multipart evidence[])", { multipart: "Evidence" }],
  ["post", "/claims/{id}/notes", "Claims", "Add a message (claimant) or note (admin)", { body: "Note" }],
  ["get", "/recoveries/{id}", "Recovery", "Recovery record visible to the recipient / finder"],
  ["get", "/notifications", "Notifications", "List notifications", { query: ["page", "pageSize", "unread"] }],
  ["get", "/notifications/unread-count", "Notifications", "Unread count"],
  ["post", "/notifications/read-all", "Notifications", "Mark all as read"],
  ["patch", "/notifications/{id}/read", "Notifications", "Mark one as read"],
  ["patch", "/notifications/{id}/unread", "Notifications", "Mark one as unread"],
  ["get", "/files/{id}", "Files", "Download an item image or (authorised) claim evidence file"],
  ["get", "/admin/dashboard", "Admin", "Admin dashboard figures", { auth: "admin" }],
  ["get", "/admin/reports", "Admin – Reports", "All reports with filters", { auth: "admin", query: ["page", "pageSize", "type", "q", "status", "flagged", "categoryId", "locationId", "dateFrom", "dateTo", "sort", "creatorId"] }],
  ["get", "/admin/reports/{id}", "Admin – Reports", "Report management details incl. history", { auth: "admin" }],
  ["patch", "/admin/reports/{id}", "Admin – Reports", "Update permitted fields / internal note", { auth: "admin", body: "ReportFields" }],
  ["post", "/admin/reports/{id}/status", "Admin – Reports", "Change status through a valid transition", { auth: "admin", body: "StatusChange" }],
  ["post", "/admin/reports/{id}/flag", "Admin – Reports", "Flag / unflag a report", { auth: "admin", body: "Flag" }],
  ["post", "/admin/reports/{id}/refresh-matches", "Admin – Matches", "Re-run matching for a report", { auth: "admin" }],
  ["get", "/admin/matches", "Admin – Matches", "All match suggestions", { auth: "admin", query: ["page", "pageSize", "status", "minScore", "maxScore", "q", "activeOnly"] }],
  ["post", "/admin/matches/refresh", "Admin – Matches", "Re-run matching for every active report", { auth: "admin" }],
  ["get", "/admin/claims", "Admin – Claims", "Claim review queue", { auth: "admin", query: ["page", "pageSize", "status", "q", "foundReportId", "sort", "conflictsOnly"] }],
  ["post", "/admin/claims/{id}/start-review", "Admin – Claims", "Move a pending claim to Under Review", { auth: "admin" }],
  ["post", "/admin/claims/{id}/approve", "Admin – Claims", "Approve (blocked if another claim is approved)", { auth: "admin", body: "Reason" }],
  ["post", "/admin/claims/{id}/reject", "Admin – Claims", "Reject with mandatory reason", { auth: "admin", body: "RequiredReason" }],
  ["get", "/admin/recoveries", "Admin – Recovery", "Recovery records", { auth: "admin", query: ["page", "pageSize", "q", "dateFrom", "dateTo"] }],
  ["get", "/admin/recoveries/awaiting", "Admin – Recovery", "Approved claims awaiting handover", { auth: "admin" }],
  ["get", "/admin/recoveries/{id}", "Admin – Recovery", "Recovery record details", { auth: "admin" }],
  ["post", "/admin/recoveries", "Admin – Recovery", "Record handover (completes claim, returns item)", { auth: "admin", body: "Handover" }],
  ["get", "/admin/users", "Admin – Users", "List users", { auth: "admin", query: ["page", "pageSize", "q", "role", "status"] }],
  ["get", "/admin/users/{id}", "Admin – Users", "User details", { auth: "admin" }],
  ["patch", "/admin/users/{id}", "Admin – Users", "Edit profile fields", { auth: "admin", body: "Profile" }],
  ["patch", "/admin/users/{id}/status", "Admin – Users", "Activate / deactivate (admins: Super Admin only)", { auth: "admin", body: "UserStatus" }],
  ["patch", "/admin/users/{id}/role", "Admin – Users", "Change role (Super Admin only)", { auth: "super", body: "UserRole" }],
  ["post", "/admin/users/{id}/revoke-sessions", "Admin – Users", "Sign the user out everywhere", { auth: "admin" }],
  ["get", "/admin/categories", "Admin – Configuration", "All categories with usage", { auth: "admin" }],
  ["post", "/admin/categories", "Admin – Configuration", "Create category", { auth: "admin", body: "Category" }],
  ["patch", "/admin/categories/{id}", "Admin – Configuration", "Update / deactivate category", { auth: "admin", body: "Category" }],
  ["delete", "/admin/categories/{id}", "Admin – Configuration", "Delete unreferenced category", { auth: "admin", noContent: true }],
  ["get", "/admin/locations", "Admin – Configuration", "All locations with usage", { auth: "admin" }],
  ["post", "/admin/locations", "Admin – Configuration", "Create location", { auth: "admin", body: "Location" }],
  ["patch", "/admin/locations/{id}", "Admin – Configuration", "Update / deactivate location", { auth: "admin", body: "Location" }],
  ["delete", "/admin/locations/{id}", "Admin – Configuration", "Delete unreferenced location", { auth: "admin", noContent: true }],
  ["get", "/admin/audit-logs", "Admin – Audit", "Query audit log", { auth: "admin", query: ["page", "pageSize", "q", "action", "targetType", "targetId", "actorId", "outcome", "dateFrom", "dateTo"] }],
  ["get", "/admin/audit-logs/{id}", "Admin – Audit", "Audit entry with before/after", { auth: "admin" }],
  ["get", "/admin/settings", "Admin – Settings", "Matching & privacy settings + system info", { auth: "admin" }],
  ["put", "/admin/settings", "Admin – Settings", "Update settings (Super Admin only)", { auth: "super", body: "Settings" }],
];

const str = { type: "string" };
const uuid = { type: "string", format: "uuid" };
const schemas: Record<string, object> = {
  Error: { type: "object", properties: { error: { type: "object", properties: { code: str, message: str, details: { type: "object", additionalProperties: { type: "array", items: str } } } } } },
  PageMeta: { type: "object", properties: { page: { type: "integer" }, pageSize: { type: "integer" }, total: { type: "integer" }, totalPages: { type: "integer" } } },
  Register: { type: "object", required: ["email", "displayName", "password"], properties: { email: str, displayName: str, department: str, password: { type: "string", minLength: 12 } } },
  Login: { type: "object", required: ["email", "password"], properties: { email: str, password: str } },
  Email: { type: "object", required: ["email"], properties: { email: str } },
  ResetPassword: { type: "object", required: ["token", "password"], properties: { token: str, password: str } },
  Profile: { type: "object", properties: { displayName: str, department: str, phone: str } },
  Preferences: { type: "object", properties: { notifyMatches: { type: "boolean" }, notifyClaims: { type: "boolean" }, emailNotifications: { type: "boolean" } } },
  ChangePassword: { type: "object", required: ["currentPassword", "newPassword"], properties: { currentPassword: str, newPassword: str } },
  ReportFields: { type: "object", required: ["name", "categoryId", "description", "locationId", "eventDate"], properties: { name: str, categoryId: uuid, description: str, brand: str, color: str, identifyingMarks: str, locationId: uuid, eventDate: { type: "string", format: "date" }, approximateTime: { type: "string", example: "14:30" }, additionalInfo: str, removeImageIds: { type: "array", items: uuid } } },
  Claim: { type: "object", required: ["foundReportId", "explanation", "declaration"], properties: { foundReportId: uuid, lostReportId: uuid, explanation: str, supportingInfo: str, declaration: { type: "boolean", enum: [true] } } },
  Evidence: { type: "object" },
  Note: { type: "object", required: ["body"], properties: { body: str, visibleToClaimant: { type: "boolean" } } },
  MatchReview: { type: "object", required: ["action"], properties: { action: { type: "string", enum: ["DISMISS", "RESTORE", "CONFIRM"] }, note: str } },
  Reason: { type: "object", properties: { reason: str } },
  RequiredReason: { type: "object", required: ["reason"], properties: { reason: str } },
  StatusChange: { type: "object", required: ["status", "reason"], properties: { status: str, reason: str } },
  Flag: { type: "object", required: ["flagged"], properties: { flagged: { type: "boolean" }, reason: str } },
  Handover: { type: "object", required: ["claimId", "handedOverAt", "recipientName", "identityVerified"], properties: { claimId: uuid, handedOverAt: { type: "string", format: "date-time" }, recipientName: str, identityVerified: { type: "boolean", enum: [true] }, notes: str, lostReportId: uuid } },
  UserStatus: { type: "object", required: ["isActive"], properties: { isActive: { type: "boolean" }, reason: str } },
  UserRole: { type: "object", required: ["role"], properties: { role: { type: "string", enum: ["EMPLOYEE", "ADMIN", "SUPER_ADMIN"] }, reason: str } },
  Category: { type: "object", properties: { name: str, description: str, isActive: { type: "boolean" } } },
  Location: { type: "object", properties: { name: str, building: str, floor: str, isActive: { type: "boolean" } } },
  Settings: { type: "object", description: "{ matching: { threshold, dateWindowDays, unknownSignalCredit, weights{...} }, privacy: { hideFoundIdentifyingMarks, allowSelfClaim, showReporterName } }" },
};

function buildPaths() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const [method, path, tag, summary, opts = {}] of ops) {
    const auth = opts.auth ?? "user";
    const params: object[] = [];
    if (path.includes("{id}")) params.push({ name: "id", in: "path", required: true, schema: uuid });
    for (const q of opts.query ?? []) params.push({ name: q, in: "query", required: false, schema: str });
    const err = (d: string) => ({ description: d, content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } });
    const responses: Record<string, unknown> = opts.noContent ? { 204: { description: "No content" } } : { 200: { description: "Success – `{ data }` or `{ data: [], meta }` for lists" } };
    if (method === "post" && !opts.noContent) responses[201] = { description: "Created" };
    responses[400] = err("Validation error");
    if (auth !== "none") {
      responses[401] = err("Not signed in / session expired");
      responses[403] = err("Insufficient role");
    }
    responses[404] = err("Not found");
    responses[409] = err("Conflict with current state (e.g. invalid status transition, conflicting approval)");
    const op: Record<string, unknown> = {
      tags: [tag],
      summary: auth === "admin" ? `${summary} [Admin/Super Admin]` : auth === "super" ? `${summary} [Super Admin]` : summary,
      parameters: params,
      responses,
      security: auth === "none" ? [] : [{ sessionCookie: [] }],
    };
    if (opts.body) op.requestBody = { required: true, content: { "application/json": { schema: { $ref: `#/components/schemas/${opts.body}` } } } };
    if (opts.multipart) {
      op.requestBody = {
        required: true,
        content: { "multipart/form-data": { schema: { type: "object", properties: { data: { type: "string", description: `JSON-encoded ${opts.multipart}` }, images: { type: "array", items: { type: "string", format: "binary" } }, evidence: { type: "array", items: { type: "string", format: "binary" } } } } } },
      };
    }
    (paths[path] ??= {})[method] = op;
  }
  return paths;
}

export const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "FindIt – Office Lost & Found API",
    version: "1.0.0",
    description: "REST API for the FindIt portal. Authentication uses an HTTP-only session cookie set by /auth/login. All list endpoints return `{ data, meta: { page, pageSize, total, totalPages } }`; errors return `{ error: { code, message, details? } }`.",
  },
  servers: [{ url: "/api" }],
  components: { securitySchemes: { sessionCookie: { type: "apiKey", in: "cookie", name: "findit_session" } }, schemas },
  paths: buildPaths(),
};
