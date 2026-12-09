import { LockKeyhole } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Modal } from "../../components/ui/Modal";
import { Alert } from "../../components/ui/Feedback";
import { errorMessage } from "../../services/api";
import { useAuth } from "./AuthContext";

/** Screen 6 – Session expired / re-authentication without losing the current page. */
export function SessionExpiredDialog() {
  const { user, sessionExpired, login, logout } = useAuth();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  if (!sessionExpired || !user) return null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(user!.email, password);
      setPassword("");
    } catch (err) {
      setError(errorMessage(err, "Unable to sign in"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={() => undefined} title="Your session has expired" description="For your security you were signed out. Sign in again to continue where you left off." size="sm">
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert kind="error">{error}</Alert>}
        <div>
          <p className="label">Email</p>
          <p className="text-sm text-ink-muted">{user.email}</p>
        </div>
        <div>
          <label className="label" htmlFor="reauth-password">Password</label>
          <div className="relative">
            <LockKeyhole className="absolute left-3 top-3 h-4 w-4 text-ink-soft" />
            <input id="reauth-password" type="password" className="input pl-9" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          </div>
        </div>
        <div className="flex justify-between gap-2">
          <button type="button" className="btn-ghost" onClick={async () => { await logout(); navigate("/login"); }}>Sign out</button>
          <button className="btn-primary" disabled={busy || !password}>{busy ? "Signing in…" : "Sign in again"}</button>
        </div>
      </form>
    </Modal>
  );
}
