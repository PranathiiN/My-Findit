import type { Role } from "@prisma/client";

/**
 * The single definition of "administrator" (Admin or Super Admin). Use this everywhere instead of
 * comparing roles inline, so a new role can never be granted admin access by accident
 * (e.g. a check written as `role !== "EMPLOYEE"`).
 */
export const isAdminRole = (role: Role | string) => role === "ADMIN" || role === "SUPER_ADMIN";
