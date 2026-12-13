import { Router } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../config/env.js";
import { asyncHandler } from "../utils/async-handler.js";
import * as controller from "../controllers/auth.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { validateBody } from "../middleware/validate.middleware.js";
import { forgotPasswordSchema, loginSchema, registerSchema, resetPasswordSchema } from "../validators/auth.validators.js";

const limiter = (limit: number, windowMs = 15 * 60_000) =>
  rateLimit({ windowMs, limit, standardHeaders: true, legacyHeaders: false, skip: () => !env.RATE_LIMIT_ENABLED, message: { error: { code: "RATE_LIMITED", message: "Too many attempts. Please try again later." } } });

export const authRouter = Router();
authRouter.post("/register", limiter(10, 60 * 60_000), validateBody(registerSchema), asyncHandler(controller.register));
authRouter.post("/login", limiter(20), validateBody(loginSchema), asyncHandler(controller.login));
authRouter.post("/forgot-password", limiter(5), validateBody(forgotPasswordSchema), asyncHandler(controller.forgotPassword));
authRouter.post("/reset-password", limiter(10), validateBody(resetPasswordSchema), asyncHandler(controller.resetPassword));
authRouter.get("/me", requireAuth, asyncHandler(controller.me));
// No requireAuth: an expired or revoked session must still be able to clear its cookie.
authRouter.post("/logout", asyncHandler(controller.logout));
authRouter.post("/logout-all", requireAuth, asyncHandler(controller.logoutAll));

export const profileRouter = Router();
profileRouter.use(requireAuth);
profileRouter.get("/", asyncHandler(controller.getProfile));
profileRouter.patch("/", asyncHandler(controller.updateProfile));
profileRouter.patch("/preferences", asyncHandler(controller.updatePreferences));
profileRouter.post("/change-password", limiter(10), asyncHandler(controller.changePassword));
