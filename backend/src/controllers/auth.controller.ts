import type { Request, Response } from "express";
import { env } from "../config/env.js";
import * as authService from "../services/auth.service.js";
import * as userService from "../services/user.service.js";
import { changePasswordSchema, preferencesSchema, updateProfileSchema } from "../validators/auth.validators.js";

const cookieOptions = (expires?: Date) => ({ httpOnly: true, secure: env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", ...(expires ? { expires } : {}) });

export async function register(req: Request, res: Response) {
  const result = await authService.register(req.body, req.ip);
  res.cookie(env.SESSION_COOKIE_NAME, result.token, cookieOptions(result.expiresAt));
  res.status(201).json({ data: { user: result.user } });
}
export async function login(req: Request, res: Response) {
  const result = await authService.login(req.body, req.ip);
  res.cookie(env.SESSION_COOKIE_NAME, result.token, cookieOptions(result.expiresAt));
  res.json({ data: { user: result.user } });
}
export async function me(req: Request, res: Response) {
  const profile = await userService.getProfile(req.auth!.user.id);
  res.json({ data: { user: profile } });
}
export async function logout(req: Request, res: Response) {
  const token = req.cookies?.[env.SESSION_COOKIE_NAME];
  if (typeof token === "string" && token) await authService.logoutToken(token);
  res.clearCookie(env.SESSION_COOKIE_NAME, cookieOptions());
  res.status(204).send();
}
export async function logoutAll(req: Request, res: Response) {
  await authService.logoutAll(req.auth!.user.id);
  res.clearCookie(env.SESSION_COOKIE_NAME, cookieOptions());
  res.status(204).send();
}
export async function forgotPassword(req: Request, res: Response) {
  const result = await authService.requestPasswordReset(req.body.email, req.ip);
  res.status(202).json({ data: { message: "If an active account exists for this email, reset instructions have been created.", ...result } });
}
export async function resetPassword(req: Request, res: Response) {
  await authService.resetPassword(req.body, req.ip);
  res.clearCookie(env.SESSION_COOKIE_NAME, cookieOptions());
  res.json({ data: { message: "Password reset successfully. Please sign in again." } });
}

// Profile & account settings
export async function getProfile(req: Request, res: Response) {
  // emailDelivery: whether this server sends email at all (the Settings toggle explains when it doesn't).
  res.json({ data: { ...(await userService.getProfile(req.auth!.user.id)), emailDelivery: env.EMAIL_ENABLED } });
}
export async function updateProfile(req: Request, res: Response) {
  res.json({ data: await userService.updateProfile(req.auth!.user.id, updateProfileSchema.parse(req.body), req.ip) });
}
export async function updatePreferences(req: Request, res: Response) {
  res.json({ data: await userService.updatePreferences(req.auth!.user.id, preferencesSchema.parse(req.body)) });
}
export async function changePassword(req: Request, res: Response) {
  const body = changePasswordSchema.parse(req.body);
  await userService.changePassword({ ...req.auth!.user, sessionId: req.auth!.sessionId }, body.currentPassword, body.newPassword, req.ip);
  res.json({ data: { message: "Password changed. Other sessions were signed out." } });
}
