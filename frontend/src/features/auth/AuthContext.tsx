import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, SESSION_EXPIRED_EVENT } from "../../services/api";
import type { User } from "../../types";

type RegisterInput = { displayName: string; email: string; password: string; department?: string };
type AuthContextValue = {
  user: User | null;
  loading: boolean;
  sessionExpired: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (input: RegisterInput) => Promise<User>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  clearSessionExpired: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionExpired, setSessionExpired] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const r = await api<{ data: { user: User } }>("/auth/me", { silentAuth: true });
      setUser(r.data.user);
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    void refresh().finally(() => setLoading(false));
  }, [refresh]);

  // Screen 6: when any authenticated request reports an expired session, show the re-authentication dialog.
  useEffect(() => {
    const onExpired = () => setSessionExpired((prev) => prev || user !== null);
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, [user]);

  const value = useMemo<AuthContextValue>(() => ({
    user, loading, sessionExpired,
    login: async (email, password) => {
      const r = await api<{ data: { user: User } }>("/auth/login", { method: "POST", body: { email, password }, silentAuth: true });
      if (user && user.id !== r.data.user.id) qc.clear();
      setUser(r.data.user);
      setSessionExpired(false);
      await qc.invalidateQueries();
      return r.data.user;
    },
    register: async (input) => {
      const r = await api<{ data: { user: User } }>("/auth/register", { method: "POST", body: input, silentAuth: true });
      qc.clear();
      setUser(r.data.user);
      return r.data.user;
    },
    logout: async () => {
      try {
        await api<void>("/auth/logout", { method: "POST", silentAuth: true });
      } finally {
        setUser(null);
        setSessionExpired(false);
        qc.clear();
      }
    },
    refresh,
    clearSessionExpired: () => setSessionExpired(false),
  }), [user, loading, sessionExpired, qc, refresh]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
