import { z } from "zod";

export const passwordRule = z.string().min(12, "At least 12 characters").max(128)
  .regex(/[a-z]/, "Include a lowercase letter")
  .regex(/[A-Z]/, "Include an uppercase letter")
  .regex(/[0-9]/, "Include a number")
  .regex(/[^A-Za-z0-9]/, "Include a special character");

export const loginSchema = z.object({
  email: z.string().trim().min(1, "Email is required").email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
  remember: z.boolean().optional(),
});

export const registerSchema = z.object({
  displayName: z.string().trim().min(2, "Enter your full name").max(120),
  email: z.string().trim().email("Enter a valid work email"),
  department: z.string().trim().max(120).optional(),
  password: passwordRule,
  confirm: z.string(),
}).refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords do not match" });

export const resetSchema = z.object({
  token: z.string().trim().min(32, "Paste the full reset token"),
  password: passwordRule,
  confirm: z.string(),
}).refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords do not match" });
