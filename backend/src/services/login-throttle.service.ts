import { env } from "../config/env.js";

/**
 * Per-account login throttling (complements the per-IP rate limit, which a distributed attack can bypass).
 *
 * After LOGIN_MAX_FAILURES failed attempts for one email within LOGIN_FAILURE_WINDOW_MINUTES, further attempts
 * for that email are refused for LOGIN_LOCK_MINUTES – without checking the password, so the lock gives an
 * attacker no signal. Unknown emails are tracked exactly like real ones, so the lock never reveals whether an
 * account exists. A successful sign-in clears the counter.
 *
 * State is in memory (one API process, as documented). A restart clears it, which is acceptable for throttling.
 */
type Entry = { failures: number[]; lockedUntil: number };
const entries = new Map<string, Entry>();
const MAX_TRACKED = 10_000;

const windowMs = () => env.LOGIN_FAILURE_WINDOW_MINUTES * 60_000;
const key = (email: string) => email.trim().toLowerCase();

/** Milliseconds until this email may try again (0 = not locked). */
export function lockRemainingMs(email: string, now = Date.now()) {
  const e = entries.get(key(email));
  return e && e.lockedUntil > now ? e.lockedUntil - now : 0;
}

/** Record a failed attempt. Returns true when this failure triggers a lock. */
export function recordLoginFailure(email: string, now = Date.now()) {
  if (entries.size >= MAX_TRACKED) prune(now);
  const k = key(email);
  const e = entries.get(k) ?? { failures: [], lockedUntil: 0 };
  e.failures = [...e.failures.filter((t) => now - t < windowMs()), now];
  let locked = false;
  if (e.failures.length >= env.LOGIN_MAX_FAILURES) {
    e.lockedUntil = now + env.LOGIN_LOCK_MINUTES * 60_000;
    e.failures = [];
    locked = true;
  }
  entries.set(k, e);
  return locked;
}

export function clearLoginFailures(email: string) {
  entries.delete(key(email));
}

/** Tests only. */
export function resetLoginThrottle() {
  entries.clear();
}

function prune(now: number) {
  for (const [k, e] of entries) if (e.lockedUntil <= now && e.failures.every((t) => now - t >= windowMs())) entries.delete(k);
}
