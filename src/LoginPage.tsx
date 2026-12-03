import { useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { Eye, EyeOff } from "lucide-react";
import { canAdmin, useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Logo, ThemeSwitcher } from "@/components/app";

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
    setBusy(true);
    try {
      const m = await login(form.login, form.password);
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
          {import.meta.env.DEV && (
            <div className="mt-10 rounded-lg border border-border p-3 text-xs text-muted-foreground">
              <div className="mb-1.5 font-medium text-foreground">Test hesabları</div>
              <div className="num grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                <span>admin / admin123</span><span>Administrator + əməkdaş</span>
                <span>r.aliyev / demo123</span><span>Əməkdaş, tarixçə var</span>
                <span>n.huseynova / demo123</span><span>Yeni əməkdaş</span>
                <span>o.quliyev / demo123</span><span>Analitik</span>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
