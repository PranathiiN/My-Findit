import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, LockKeyhole, Mail, UserRound } from "lucide-react";
import { forwardRef, useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import type { z } from "zod";
import { Alert } from "../../components/ui/Feedback";
import { useAuth } from "../../features/auth/AuthContext";
import { loginSchema, registerSchema, resetSchema } from "../../features/auth/schemas";
import { api, ApiError, errorMessage } from "../../services/api";

type IconInputProps = React.InputHTMLAttributes<HTMLInputElement> & { icon: ReactNode; error?: string; id: string };
// forwardRef is required so react-hook-form's register() can read the input value.
const IconInput = forwardRef<HTMLInputElement, IconInputProps>(({ icon, error, id, ...props }, ref) => (
  <div>
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-3 text-ink-soft">{icon}</span>
      <input ref={ref} id={id} className={`input pl-10 ${error ? "input-error" : ""}`} aria-invalid={!!error || undefined} aria-describedby={error ? `${id}-error` : undefined} {...props} />
    </div>
    {error && <p id={`${id}-error`} className="field-error" role="alert">{error}</p>}
  </div>
));
IconInput.displayName = "IconInput";

const ico = "h-4 w-4";

// ---------------------------------------------------------------- Screen 1: Login
export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as { from?: string; message?: string } | null;
  const [error, setError] = useState("");
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema), defaultValues: { remember: true } });

  const onSubmit = handleSubmit(async (v) => {
    setError("");
    try {
      const u = await login(v.email, v.password);
      navigate(state?.from ?? (u.role === "EMPLOYEE" ? "/dashboard" : "/admin"), { replace: true });
    } catch (e) {
      setError(errorMessage(e, "Unable to sign in"));
    }
  });

  return (
    <div>
      <h1 className="text-3xl">Find. Claim. Reclaim.</h1>
      <p className="mt-2 text-ink-muted">Sign in with your registered office account.</p>
      {state?.message && <Alert kind="success" className="mt-6">{state.message}</Alert>}
      {error && <Alert kind="error" className="mt-6">{error}</Alert>}
      <form onSubmit={onSubmit} className="mt-8 space-y-4" noValidate>
        <div><label className="label" htmlFor="email">Email address</label><IconInput id="email" icon={<Mail className={ico} />} type="email" autoComplete="email" placeholder="you@company.com" error={errors.email?.message} {...register("email")} /></div>
        <div><label className="label" htmlFor="password">Password</label><IconInput id="password" icon={<LockKeyhole className={ico} />} type="password" autoComplete="current-password" placeholder="Your password" error={errors.password?.message} {...register("password")} /></div>
        <div className="flex items-center justify-between text-sm">
          <label className="flex items-center gap-2 text-ink-muted"><input type="checkbox" className="h-4 w-4 rounded border-slate-300 text-primary" {...register("remember")} /> Remember me</label>
          <Link to="/forgot-password" className="link">Forgot password?</Link>
        </div>
        <button className="btn-primary w-full py-3" disabled={isSubmitting}>{isSubmitting ? "Signing in…" : "Sign In"}</button>
      </form>
      <p className="mt-6 text-center text-sm text-ink-muted">Don't have an account? <Link to="/register" className="link">Register</Link></p>
    </div>
  );
}

// ---------------------------------------------------------------- Screen 2: Registration
export function RegisterPage() {
  const { register: signUp } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const { register, handleSubmit, setError: setFieldError, formState: { errors, isSubmitting } } = useForm<z.infer<typeof registerSchema>>({ resolver: zodResolver(registerSchema) });

  const onSubmit = handleSubmit(async (v) => {
    setError("");
    try {
      await signUp({ displayName: v.displayName, email: v.email, password: v.password, department: v.department || undefined });
      navigate("/dashboard", { replace: true });
    } catch (e) {
      if (e instanceof ApiError && e.details) for (const [k, msgs] of Object.entries(e.details)) setFieldError(k as "email", { message: msgs[0] });
      setError(errorMessage(e, "Registration failed"));
    }
  });

  return (
    <div>
      <h1 className="text-3xl">Create your account</h1>
      <p className="mt-2 text-ink-muted">Registration creates an <strong>Employee</strong> account. Administrator access is granted separately.</p>
      {error && <Alert kind="error" className="mt-6">{error}</Alert>}
      <form onSubmit={onSubmit} className="mt-8 space-y-4" noValidate>
        <div><label className="label" htmlFor="displayName">Full name</label><IconInput id="displayName" icon={<UserRound className={ico} />} autoComplete="name" error={errors.displayName?.message} {...register("displayName")} /></div>
        <div><label className="label" htmlFor="reg-email">Work email</label><IconInput id="reg-email" icon={<Mail className={ico} />} type="email" autoComplete="email" error={errors.email?.message} {...register("email")} /></div>
        <div><label className="label" htmlFor="department">Department <span className="font-normal text-ink-muted">(optional)</span></label><IconInput id="department" icon={<Building2 className={ico} />} error={errors.department?.message} {...register("department")} /></div>
        <div><label className="label" htmlFor="reg-password">Password</label><IconInput id="reg-password" icon={<LockKeyhole className={ico} />} type="password" autoComplete="new-password" error={errors.password?.message} {...register("password")} />
          {!errors.password && <p className="field-hint">12+ characters with uppercase, lowercase, number and special character.</p>}</div>
        <div><label className="label" htmlFor="confirm">Confirm password</label><IconInput id="confirm" icon={<LockKeyhole className={ico} />} type="password" autoComplete="new-password" error={errors.confirm?.message} {...register("confirm")} /></div>
        <button className="btn-primary w-full py-3" disabled={isSubmitting}>{isSubmitting ? "Creating account…" : "Create account"}</button>
      </form>
      <p className="mt-6 text-center text-sm text-ink-muted">Already registered? <Link to="/login" className="link">Sign in</Link></p>
    </div>
  );
}

// ---------------------------------------------------------------- Screen 3: Forgot password
export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ message: string; token?: string } | null>(null);
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError("Enter a valid email address");
    setBusy(true);
    setError("");
    try {
      const r = await api<{ data: { message: string; developmentResetToken?: string } }>("/auth/forgot-password", { method: "POST", body: { email }, silentAuth: true });
      setResult({ message: r.data.message, token: r.data.developmentResetToken });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <h1 className="text-3xl">Forgot your password?</h1>
      <p className="mt-2 text-ink-muted">Enter your account email. For privacy, the response is the same whether or not an account exists.</p>
      {error && <Alert kind="error" className="mt-6">{error}</Alert>}
      {result && <Alert kind="success" className="mt-6">{result.message}</Alert>}
      {result?.token && (
        <Alert kind="warning" title="Development mode" className="mt-3">
          Email delivery is not configured in this local release (open question OQ-02), so the reset link is shown here.{" "}
          <Link className="link" to={`/reset-password?token=${encodeURIComponent(result.token)}`}>Continue to reset password →</Link>
        </Alert>
      )}
      <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
        <div><label className="label" htmlFor="fp-email">Email address</label><IconInput id="fp-email" icon={<Mail className={ico} />} type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <button className="btn-primary w-full py-3" disabled={busy}>{busy ? "Sending…" : "Send reset instructions"}</button>
      </form>
      <p className="mt-6 text-center text-sm"><Link to="/login" className="link">Back to sign in</Link></p>
    </div>
  );
}

// ---------------------------------------------------------------- Screen 4: Reset password
export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof resetSchema>>({ resolver: zodResolver(resetSchema), defaultValues: { token: params.get("token") ?? "" } });
  const onSubmit = handleSubmit(async (v) => {
    setError("");
    try {
      await api("/auth/reset-password", { method: "POST", body: { token: v.token, password: v.password }, silentAuth: true });
      navigate("/login", { replace: true, state: { message: "Password reset. Sign in with your new password." } });
    } catch (e) {
      setError(errorMessage(e, "Reset failed"));
    }
  });
  return (
    <div>
      <h1 className="text-3xl">Set a new password</h1>
      <p className="mt-2 text-ink-muted">Reset links expire after 30 minutes and can be used once. All your sessions will be signed out.</p>
      {error && <Alert kind="error" className="mt-6">{error}</Alert>}
      <form onSubmit={onSubmit} className="mt-8 space-y-4" noValidate>
        <div><label className="label" htmlFor="token">Reset token</label><input id="token" className={`input font-mono text-xs ${errors.token ? "input-error" : ""}`} {...register("token")} />{errors.token && <p className="field-error">{errors.token.message}</p>}</div>
        <div><label className="label" htmlFor="new-password">New password</label><IconInput id="new-password" icon={<LockKeyhole className={ico} />} type="password" autoComplete="new-password" error={errors.password?.message} {...register("password")} /></div>
        <div><label className="label" htmlFor="new-confirm">Confirm password</label><IconInput id="new-confirm" icon={<LockKeyhole className={ico} />} type="password" autoComplete="new-password" error={errors.confirm?.message} {...register("confirm")} /></div>
        <button className="btn-primary w-full py-3" disabled={isSubmitting}>{isSubmitting ? "Saving…" : "Reset password"}</button>
      </form>
      <p className="mt-6 text-center text-sm"><Link to="/login" className="link">Back to sign in</Link></p>
    </div>
  );
}
