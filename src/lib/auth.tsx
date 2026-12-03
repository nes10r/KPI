import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Me } from "@shared/types";
import { api } from "./api";

interface AuthCtx {
  me: Me | null;
  loading: boolean;
  login: (login: string, password: string) => Promise<Me>;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get<Me | null>("/api/auth/me").then(setMe).catch(() => setMe(null)).finally(() => setLoading(false));
    const onUnauth = () => setMe(null);
    window.addEventListener("kpi:unauthorized", onUnauth);
    return () => window.removeEventListener("kpi:unauthorized", onUnauth);
  }, []);

  const login = useCallback(async (login: string, password: string) => {
    const m = await api.post<Me>("/api/auth/login", { login, password });
    setMe(m);
    return m;
  }, []);

  const logout = useCallback(async () => {
    await api.post("/api/auth/logout").catch(() => {});
    setMe(null);
  }, []);

  return <Ctx.Provider value={{ me, loading, login, logout }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);

export function canAdmin(me: Me | null) {
  return !!me && me.permissions.length > 0;
}
