import { z } from "zod";
import { nullableText } from "../utils/http.js";

export const strongPassword = z.string().min(12, "Password must be at least 12 characters").max(128)
  .regex(/[a-z]/, "Password must contain a lowercase letter")
  .regex(/[A-Z]/, "Password must contain an uppercase letter")
  .regex(/[0-9]/, "Password must contain a number")
  .regex(/[^A-Za-z0-9]/, "Password must contain a special character");

const email = z.string().trim().email("Enter a valid email address").max(320).transform((value) => value.toLowerCase());

/** `.strict()` is NOT used so unknown fields (e.g. a smuggled "role") are silently dropped, never applied. */
export const registerSchema = z.object({
  email,
  displayName: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
  department: nullableText(120),
  password: strongPassword,
});

export const loginSchema = z.object({ email, password: z.string().min(1, "Password is required").max(128) });
export const forgotPasswordSchema = z.object({ email });
export const resetPasswordSchema = z.object({ token: z.string().min(32).max(256), password: strongPassword });

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(2).max(120).optional(),
  department: nullableText(120),
  phone: z.preprocess((v) => (v === "" ? null : v), z.string().trim().regex(/^[+\d][\d\s\-()]{5,24}$/, "Enter a valid phone number").nullable().optional()),
});

export const preferencesSchema = z.object({ notifyMatches: z.boolean().optional(), notifyClaims: z.boolean().optional(), emailNotifications: z.boolean().optional() });

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required").max(128),
  newPassword: strongPassword,
});
