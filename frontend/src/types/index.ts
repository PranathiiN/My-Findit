export type Role = "EMPLOYEE" | "ADMIN" | "SUPER_ADMIN";
export type ReportType = "LOST" | "FOUND";
export type ReportStatus = "OPEN" | "UNDER_REVIEW" | "AWAITING_HANDOVER" | "RETURNED" | "RESOLVED" | "CLOSED" | "WITHDRAWN" | "ARCHIVED";
export type ClaimStatus = "PENDING" | "UNDER_REVIEW" | "APPROVED" | "REJECTED" | "COMPLETED" | "WITHDRAWN";
export type MatchStatus = "SUGGESTED" | "VIEWED" | "DISMISSED" | "CONFIRMED";

export type User = {
  id: string; email: string; displayName: string; role: Role; isActive: boolean;
  department?: string | null; phone?: string | null; notifyMatches?: boolean; notifyClaims?: boolean; emailNotifications?: boolean; /** Server has email delivery configured (profile only). */ emailDelivery?: boolean; lastLoginAt?: string | null; createdAt?: string;
};

export type PageMeta = { page: number; pageSize: number; total: number; totalPages: number };
export type Paged<T, M = object> = { data: T[]; meta: PageMeta & M };
export type One<T> = { data: T };

export type Category = { id: string; name: string; description?: string | null; isActive: boolean; usageCount?: number };
export type Location = { id: string; name: string; building?: string | null; floor?: string | null; isActive: boolean; usageCount?: number };

export type Report = {
  id: string; ref: string; refNo: number; type: ReportType; name: string; description: string;
  brand: string | null; color: string | null; identifyingMarks: string | null; identifyingMarksHidden: boolean; additionalInfo: string | null;
  eventDate: string; approximateTime: string | null; status: ReportStatus;
  category: { id: string; name: string }; location: { id: string; name: string; building?: string | null; floor?: string | null };
  creator: { id: string; displayName: string; email?: string; department?: string | null } | null;
  images: { id: string; url: string; originalName: string; sizeBytes: number }[];
  isFlagged?: boolean; flagReason?: string | null; internalNote?: string | null;
  recovery: { id: string; handedOverAt: string } | null;
  isOwner: boolean; createdAt: string; updatedAt: string;
  matchScore?: number | null; matchCount?: number; activeClaimCount?: number;
  myClaim?: { id: string; status: ClaimStatus } | null;
  permissions?: { canEdit: boolean; canWithdraw: boolean; canClaim: boolean; canViewMatches: boolean; canManage: boolean };
};

export type AuditEntry = {
  id: string; action: string; targetType: string; targetId: string | null; outcome: string; createdAt: string;
  before?: unknown; after?: unknown; ipAddress?: string | null; actor: { id: string; displayName: string; email?: string } | null;
};

export type AdminReport = Report & {
  allowedTransitions: ReportStatus[];
  claims: { id: string; refNo: number; status: ClaimStatus; createdAt: string; claimant: { id: string; displayName: string; email: string } }[];
  history: AuditEntry[];
};

export type MatchReportSummary = {
  id: string; ref: string; type: ReportType; name: string; description: string; brand: string | null; color: string | null;
  identifyingMarks: string | null; identifyingMarksHidden: boolean; status: ReportStatus; eventDate: string; approximateTime: string | null;
  category: { id: string; name: string }; location: { id: string; name: string }; creator: { id: string; displayName: string }; imageId: string | null;
};
export type MatchSignal = { signal: string; label: string; weight: number; score: number | null; detail: string };
export type Match = {
  id: string; score: number; status: MatchStatus; reasons: string[]; differences: string[]; signals: MatchSignal[];
  scoringVersion: string; calculatedAt: string; createdAt: string; reviewedAt: string | null; reviewNote: string | null; reviewedBy: { id: string; displayName: string } | null;
  lostReport: MatchReportSummary; foundReport: MatchReportSummary; viewerSide: "LOST_OWNER" | "FOUND_REPORTER" | "ADMIN" | "NONE";
};

export type Claim = {
  id: string; ref: string; status: ClaimStatus; explanation: string; supportingInfo: string | null;
  decisionReason: string | null; decidedAt: string | null; reviewStartedAt: string | null; withdrawnAt: string | null; createdAt: string; updatedAt: string;
  claimant: { id: string; displayName: string; email?: string; department?: string | null; phone?: string | null };
  reviewer: { id: string; displayName: string } | null;
  foundReport: { id: string; ref: string; name: string; description: string; status: ReportStatus; brand: string | null; color: string | null; identifyingMarks?: string | null; eventDate: string; approximateTime: string | null; category: string; location: string; creator?: { id: string; displayName: string }; imageIds: string[] };
  lostReport: { id: string; ref: string; name: string; status: ReportStatus; eventDate: string; location: string; category: string; identifyingMarks: string | null; description: string } | null;
  evidence: { id: string; originalName: string; mimeType: string; sizeBytes: number; createdAt: string; url: string }[];
  notes: { id: string; body: string; visibleToClaimant: boolean; createdAt: string; author: { id: string; displayName: string; isStaff: boolean } }[];
  recovery: { id: string; handedOverAt: string; recipientName: string; verifier: { id: string; displayName: string } } | null;
  permissions: { canWithdraw: boolean; canAddEvidence: boolean; canMessage: boolean; canStartReview: boolean; canApprove: boolean; canReject: boolean; canHandover: boolean };
  competingClaims?: { id: string; ref: string; status: ClaimStatus; createdAt: string; claimant: { id: string; displayName: string } }[];
  hasConflict?: boolean; activeClaimsOnItem?: number;
  match?: { id: string; score: number; reasons: string[]; differences: string[] } | null;
  history?: AuditEntry[];
};

export type Notification = { id: string; type: string; title: string; message: string; entityType: string | null; entityId: string | null; readAt: string | null; createdAt: string };

export type Recovery = {
  id: string; ref: string; handedOverAt: string; recipientName: string; notes: string | null; createdAt: string;
  foundReport: { id: string; ref: string; name: string; status: ReportStatus; category: string; location: string; eventDate: string; creator: { id: string; displayName: string; email?: string }; createdAt: string };
  lostReport: { id: string; ref: string; name: string; status: ReportStatus } | null;
  claim: { id: string; ref: string; status: ClaimStatus; decidedAt: string | null; createdAt: string };
  recipient: { id: string; displayName: string; email?: string; department?: string | null };
  verifier: { id: string; displayName: string; email?: string };
};

export type AwaitingHandover = {
  id: string; ref: string; decidedAt: string; decisionReason: string | null;
  claimant: { id: string; displayName: string; email: string; department: string | null }; reviewer: { id: string; displayName: string } | null;
  foundReport: { id: string; ref: string; name: string; location: string; imageId: string | null }; lostReport: { id: string; ref: string; name: string } | null;
};

export type Settings = {
  matching: { threshold: number; dateWindowDays: number; unknownSignalCredit: number; weights: Record<"category" | "name" | "description" | "brand" | "color" | "identifyingMarks" | "location" | "date" | "image", number> };
  privacy: { hideFoundIdentifyingMarks: boolean; allowSelfClaim: boolean; showReporterName: boolean };
};
