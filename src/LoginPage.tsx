import { useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { canAdmin, useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Logo, ThemeSwitcher } from "@/components/app";
import { DEMO } from "@/lib/api";

const TEST_ACCOUNTS = [
  { login: "admin", password: "admin123", role: "Administrator + əməkdaş" },
  { login: "r.aliyev", password: "demo123", role: "Əməkdaş, tarixçə var" },
  { login: "n.huseynova", password: "demo123", role: "Yeni əməkdaş" },
  { login: "o.quliyev", password: "demo123", role: "Analitik" },
];

export function LoginPage() {
  const { me, login } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [form, setForm] = useState({ login: "", password: "" });
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (me) return <Navigate to="/" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!form.login.trim() || !form.password) {
      setError("Login və şifrəni daxil edin.");
      return;
    }
    await signIn(form.login, form.password);
  }

  async function reset() {
    if (import.meta.env.VITE_DEMO !== "1") return;
    (await import("@/demo/backend")).resetDemo();
    toast.success("Demo məlumatları ilkin vəziyyətə qaytarıldı.");
  }

  async function signIn(loginName: string, password: string) {
    setForm({ login: loginName, password });
    setError(null);
    setBusy(true);
    try {
      const m = await login(loginName, password);
      const from = (loc.state as { from?: string } | null)?.from;
      nav(from && from !== "/login" ? from : m.employee ? "/calculator" : canAdmin(m) ? "/admin" : "/calculator", { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-16 items-center justify-between px-6">
        <Logo to="/login" />
        <ThemeSwitcher />
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pt-[12vh]">
        <div className="w-full max-w-[360px]">
          <h1 className="text-[26px] font-semibold tracking-[-0.015em]">Daxil olun</h1>
          <p className="mt-1 text-sm text-muted-foreground">KPI hesablamanıza davam etmək üçün hesabınıza daxil olun.</p>
          <form onSubmit={submit} className="mt-8 flex flex-col gap-4" noValidate>
            <Field label="Login">
              {(id) => (
                <Input id={id} autoComplete="username" autoFocus value={form.login} onChange={(e) => setForm({ ...form, login: e.target.value })} className="h-10" />
              )}
            </Field>
            <Field label="Şifrə">
              {(id) => (
                <div className="relative">
                  <Input
                    id={id}
                    type={show ? "text" : "password"}
                    autoComplete="current-password"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    className="h-10 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShow(!show)}
                    className="absolute right-1 top-1 grid size-8 place-items-center rounded-md text-muted-foreground hover:text-foreground"
                    aria-label={show ? "Şifrəni gizlət" : "Şifrəni göstər"}
                  >
                    {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              )}
            </Field>
            {error && <p className="text-[13px] text-destructive" role="alert">{error}</p>}
            <Button type="submit" variant="primary" size="lg" loading={busy} className="mt-2 w-full">Daxil ol</Button>
          </form>
          {(import.meta.env.DEV || DEMO) && (
            <div className="mt-10 rounded-lg border border-border">
              <div className="border-b border-border px-3 py-2">
                <div className="text-[13px] font-medium">Test hesabları</div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {DEMO ? "Demo rejimi: məlumatlar yalnız bu brauzerdə saxlanılır. Daxil olmaq üçün hesabı seçin." : "Daxil olmaq üçün hesabı seçin."}
                </p>
              </div>
              <ul className="py-1">
                {TEST_ACCOUNTS.map((a) => (
                  <li key={a.login}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => signIn(a.login, a.password)}
                      className="flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-xs hover:bg-hover disabled:opacity-50"
                    >
                      <span className="num text-foreground">{a.login} / {a.password}</span>
                      <span className="text-muted-foreground">{a.role}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {DEMO && (
                <div className="border-t border-border px-3 py-2">
                  <button type="button" onClick={reset} className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground">
                    Demo məlumatlarını sıfırla
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
