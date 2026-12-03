import { Link, useLocation, useNavigate } from "react-router";
import { AlertCircle, Check, CloudOff, LayoutGrid, LogOut, Monitor, Moon, Settings2, Sun, User } from "lucide-react";
import type { ReactNode } from "react";
import { useAuth, canAdmin } from "@/lib/auth";
import { useTheme, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger, Tip } from "./ui/menu";

export function Logo({ to = "/calculator", suffix }: { to?: string; suffix?: string }) {
  return (
    <Link to={to} className="flex items-center gap-2 rounded-md outline-offset-4" aria-label="NQETLİ KPI — əsas səhifə">
      <span className="grid size-7 place-items-center rounded-md bg-primary text-primary-foreground">
        <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden>
          <path d="M3 13V3h2.4l5.2 6.9V3H13v10h-2.4L5.4 6.1V13z" fill="currentColor" />
        </svg>
      </span>
      <span className="text-[15px] font-semibold tracking-[-0.01em]">
        NQETLİ <span className="text-muted-foreground">KPI</span>
      </span>
      {suffix && <span className="ml-1 rounded border border-border px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">{suffix}</span>}
    </Link>
  );
}

const THEMES: { value: Theme; label: string; icon: ReactNode }[] = [
  { value: "light", label: "İşıqlı", icon: <Sun /> },
  { value: "dark", label: "Tünd", icon: <Moon /> },
  { value: "system", label: "Sistem", icon: <Monitor /> },
];

export function ThemeSwitcher() {
  const { theme, setTheme, resolved } = useTheme();
  return (
    <Menu>
      <Tip content="Görünüş">
        <MenuTrigger asChild>
          <Button variant="muted" size="icon" aria-label={`Görünüş: ${THEMES.find((t) => t.value === theme)?.label}`}>
            {resolved === "dark" ? <Moon /> : <Sun />}
          </Button>
        </MenuTrigger>
      </Tip>
      <MenuContent className="min-w-[160px]">
        <MenuLabel>Görünüş</MenuLabel>
        <MenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as Theme)}>
          {THEMES.map((t) => (
            <MenuRadioItem key={t.value} value={t.value} icon={t.icon}>{t.label}</MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]).join("").toLocaleUpperCase("az");
}

export function ProfileMenu() {
  const { me, logout } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  if (!me) return null;
  const name = me.employee?.full_name ?? me.login;
  const inAdmin = loc.pathname.startsWith("/admin");
  return (
    <Menu>
      <MenuTrigger asChild>
        <button
          className="grid size-8 place-items-center rounded-full border border-border bg-muted text-xs font-semibold text-foreground transition-colors hover:border-muted-foreground/40"
          aria-label={`Profil menyusu: ${name}`}
        >
          {initials(name)}
        </button>
      </MenuTrigger>
      <MenuContent className="w-60">
        <div className="px-2 pb-2 pt-1.5">
          <div className="truncate text-[13px] font-medium">{name}</div>
          <div className="truncate text-xs text-muted-foreground">{me.employee?.position ?? me.login}</div>
        </div>
        <MenuSeparator />
        {canAdmin(me) && me.employee && (
          <>
            <MenuLabel>İş sahəsi</MenuLabel>
            <MenuItem icon={<User />} onSelect={() => nav("/calculator")} className={cn(!inAdmin && "bg-hover")}>
              Əməkdaş
              {!inAdmin && <Check className="ml-auto !text-foreground" />}
            </MenuItem>
            <MenuItem icon={<Settings2 />} onSelect={() => nav("/admin")} className={cn(inAdmin && "bg-hover")}>
              Administrator
              {inAdmin && <Check className="ml-auto !text-foreground" />}
            </MenuItem>
            <MenuSeparator />
          </>
        )}
        {canAdmin(me) && !me.employee && !inAdmin && (
          <MenuItem icon={<LayoutGrid />} onSelect={() => nav("/admin")}>Admin paneli</MenuItem>
        )}
        <MenuItem icon={<LogOut />} onSelect={async () => { await logout(); nav("/login"); }}>Çıxış</MenuItem>
      </MenuContent>
    </Menu>
  );
}

export function EmptyState({
  title, description, actions, icon, className,
}: { title: string; description?: ReactNode; actions?: ReactNode; icon?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-16 text-center", className)}>
      {icon && <div className="mb-4 grid size-10 place-items-center rounded-lg border border-border text-muted-foreground [&_svg]:size-5">{icon}</div>}
      <h2 className="text-base font-semibold">{title}</h2>
      {description && <p className="mt-1.5 max-w-md text-sm text-muted-foreground">{description}</p>}
      {actions && <div className="mt-6 flex flex-wrap items-center justify-center gap-2">{actions}</div>}
    </div>
  );
}

export type SaveState = "idle" | "saving" | "saved" | "error" | "readonly";

export function AutoSaveIndicator({ state, onRetry }: { state: SaveState; onRetry?: () => void }) {
  return (
    <div className="flex h-6 items-center gap-1.5 text-xs text-muted-foreground" role="status" aria-live="polite">
      {state === "saving" && (
        <>
          <span className="size-1.5 animate-pulse rounded-full bg-muted-foreground" aria-hidden />
          Saxlanılır...
        </>
      )}
      {state === "saved" && (
        <>
          <Check className="size-3.5" aria-hidden />
          Bütün dəyişikliklər saxlanıldı.
        </>
      )}
      {state === "error" && (
        <span className="flex items-center gap-1.5 text-destructive">
          <CloudOff className="size-3.5" aria-hidden />
          Saxlanılmadı.
          {onRetry && (
            <button className="font-medium underline underline-offset-2" onClick={onRetry}>Yenidən cəhd et</button>
          )}
        </span>
      )}
      {state === "readonly" && (
        <>
          <AlertCircle className="size-3.5" aria-hidden />
          Yalnız baxış
        </>
      )}
    </div>
  );
}
