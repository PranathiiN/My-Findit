import type { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma.js";

type Tx = Prisma.TransactionClient | typeof prisma;

export type AuditInput = {
  actorId?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  outcome?: "SUCCESS" | "DENIED" | "FAILED";
  before?: unknown;
  after?: unknown;
  ipAddress?: string | null;
};

const REDACT = /password|token|hash|explanation|supportingInfo|storageName/i;

/** Remove secrets / private evidence content before persisting audit metadata. */
export function sanitizeForAudit(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;
  return JSON.parse(
    JSON.stringify(value, (key, v) => (key && REDACT.test(key) ? "[redacted]" : v)),
  ) as Prisma.InputJsonValue;
}

export async function audit(input: AuditInput, tx: Tx = prisma) {
  await tx.auditLog.create({
    data: {
      actorId: input.actorId ?? null,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId ?? null,
      outcome: input.outcome ?? "SUCCESS",
      before: sanitizeForAudit(input.before),
      after: sanitizeForAudit(input.after),
      ipAddress: input.ipAddress ?? null,
    },
  });
}

/** Pick only the listed keys – keeps audit before/after compact. */
export function pick<T extends object, K extends keyof T>(obj: T, keys: K[]): Pick<T, K> {
  const out = {} as Pick<T, K>;
  for (const k of keys) out[k] = obj[k];
  return out;
}

/** Returns only keys whose values changed between before/after. */
export function diff(before: Record<string, unknown>, after: Record<string, unknown>) {
  const b: Record<string, unknown> = {};
  const a: Record<string, unknown> = {};
  for (const k of Object.keys(after)) {
    const bv = before[k] instanceof Date ? (before[k] as Date).toISOString() : before[k];
    const av = after[k] instanceof Date ? (after[k] as Date).toISOString() : after[k];
    if (JSON.stringify(bv) !== JSON.stringify(av)) {
      b[k] = bv;
      a[k] = av;
    }
  }
  return { before: b, after: a, changed: Object.keys(a).length > 0 };
}
