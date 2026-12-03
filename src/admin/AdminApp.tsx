import { useEffect, useState, type ComponentType } from "react";
import { NavLink, Navigate, Route, Routes, useLocation } from "react-router";
import { Dialog as D } from "radix-ui";
import {
  Building2, BriefcaseBusiness, CalendarRange, Calculator, ChartColumn, ChevronRight, LayoutDashboard, Library, Menu as MenuIcon,
  PanelLeftClose, PanelLeftOpen, ScrollText, Settings, ShieldCheck, Sigma, SquareFunction, Tags, Target, UserCog, Users,
} from "lucide-react";
import type { Permission } from "@shared/admin-schema";
import { canAdmin, useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Tip } from "@/components/ui/menu";
import { Logo, ProfileMenu, ThemeSwitcher } from "@/components/app";
import { EntityPage } from "./EntityPage";
import { KpiConstructor } from "./KpiConstructor";
import { AdminDashboard, CalculationsPage, PermissionsPage, ReportsPage, SettingsPage } from "./pages";

interface NavItem { to: string; label: string; icon: ComponentType<{ className?: string }>; perm?: Permission }
interface NavGroup { id: string; label: string; items: NavItem[] }

const NAV: NavGroup[] = [
  { id: "general", label: "Ümumi", items: [{ to: "/admin", label: "Dashboard", icon: LayoutDashboard }] },
  {
    id: "org", label: "Təşkilat", items: [
      { to: "/admin/departments", label: "Struktur bölmələr", icon: Building2, perm: "org.manage" },
      { to: "/admin/employees", label: "Əməkdaşlar", icon: Users, perm: "org.manage" },
      { to: "/admin/positions", label: "Vəzifələr", icon: BriefcaseBusiness, perm: "org.manage" },
      { to: "/admin/categories", label: "Kateqoriyalar", icon: Tags, perm: "org.manage" },
    ],
  },
  {
    id: "kpi", label: "KPI idarəetməsi", items: [
      { to: "/admin/kpi-catalog", label: "KPI kataloqu", icon: Library, perm: "kpi.manage" },
      { to: "/admin/target-templates", label: "Hədəf şablonları", icon: Target, perm: "kpi.manage" },
      { to: "/admin/methods", label: "Hesablama metodları", icon: SquareFunction, perm: "kpi.manage" },
      { to: "/admin/coefficients", label: "Əmsallar", icon: Sigma, perm: "kpi.manage" },
      { to: "/admin/years", label: "Qiymətləndirmə illəri", icon: CalendarRange, perm: "kpi.manage" },
    ],
  },
  {
    id: "analytics", label: "Analitika", items: [
      { to: "/admin/calculations", label: "Hesablamalar", icon: Calculator, perm: "analytics.view" },
      { to: "/admin/reports", label: "Hesabatlar", icon: ChartColumn, perm: "analytics.view" },
    ],
  },
  {
    id: "system", label: "Sistem", items: [
      { to: "/admin/users", label: "İstifadəçilər", icon: UserCog, perm: "system.manage" },
      { to: "/admin/permissions", label: "Səlahiyyətlər", icon: ShieldCheck, perm: "system.manage" },
      { to: "/admin/audit", label: "Audit", icon: ScrollText, perm: "system.manage" },
      { to: "/admin/settings", label: "Tənzimləmələr", icon: Settings, perm: "system.manage" },
    ],
  },
];

function useStored<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try { const s = localStorage.getItem(key); return s ? (JSON.parse(s) as T) : initial; } catch { return initial; }
  });
  return [v, (n: T) => { setV(n); localStorage.setItem(key, JSON.stringify(n)); }];
}

function SidebarNav({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const { me } = useAuth();
  const [closed, setClosed] = useStored<string[]>("kpi-admin-groups", []);
  const groups = NAV.map((g) => ({ ...g, items: g.items.filter((i) => !i.perm || me?.permissions.includes(i.perm)) })).filter((g) => g.items.length);

  return (
    <nav aria-label="Admin naviqasiyası" className="flex flex-col gap-4 px-3 py-3">
      {groups.map((g) => {
        const isClosed = closed.includes(g.id) && !collapsed;
        return (
          <div key={g.id}>
            {!collapsed && g.id !== "general" && (
              <button
                onClick={() => setClosed(isClosed ? closed.filter((c) => c !== g.id) : [...closed, g.id])}
                className="flex h-7 w-full items-center gap-1 rounded px-2 text-xs font-medium text-muted-foreground hover:text-foreground"
                aria-expanded={!isClosed}
              >
                {g.label}
                <ChevronRight className={cn("ml-auto size-3.5 transition-transform duration-150", !isClosed && "rotate-90")} aria-hidden />
              </button>
            )}
            {collapsed && g.id !== "general" && <div className="mx-2 mb-2 h-px bg-border" aria-hidden />}
            {!isClosed && (
              <ul className="flex flex-col gap-0.5">
                {g.items.map((i) => {
                  const link = (
                    <NavLink
                      to={i.to}
                      end={i.to === "/admin"}
                      onClick={onNavigate}
                      className={({ isActive }) =>
                        cn(
                          "flex h-8 items-center gap-2.5 rounded-md px-2 text-[13px] transition-colors duration-100",
                          collapsed && "justify-center px-0",
                          isActive ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:bg-hover hover:text-foreground",
                        )
                      }
                      aria-label={collapsed ? i.label : undefined}
                    >
                      <i.icon className="size-4 shrink-0" />
                      {!collapsed && <span className="truncate">{i.label}</span>}
                    </NavLink>
                  );
                  return <li key={i.to}>{collapsed ? <Tip content={i.label} side="right">{link}</Tip> : link}</li>;
                })}
              </ul>
            )}
          </div>
        );
      })}
    </nav>
  );
}

export default function AdminApp() {
  const { me } = useAuth();
  const [collapsed, setCollapsed] = useStored("kpi-admin-collapsed", false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setMobileOpen(false), [loc.pathname]);

  if (!canAdmin(me)) return <Navigate to="/calculator" replace />;
  const has = (p: Permission) => me!.permissions.includes(p);

  return (
    <div className="flex min-h-dvh bg-background">
      <a href="#admin-main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[70] focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground">
        Əsas məzmuna keç
      </a>
      {/* Desktop sidebar */}
      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-border bg-surface-2 transition-[width] duration-150 lg:flex dark:bg-background",
          collapsed ? "w-[60px]" : "w-[240px]",
        )}
      >
        <div className={cn("flex h-16 items-center border-b border-border", collapsed ? "justify-center" : "px-5")}>
          {collapsed ? (
            <Tip content="Admin paneli" side="right">
              <span className="grid size-7 place-items-center rounded-md bg-primary text-primary-foreground" aria-label="NQETLİ KPI admin">
                <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden><path d="M3 13V3h2.4l5.2 6.9V3H13v10h-2.4L5.4 6.1V13z" fill="currentColor" /></svg>
              </span>
            </Tip>
          ) : (
            <Logo to="/admin" suffix="Admin" />
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto"><SidebarNav collapsed={collapsed} /></div>
        <div className={cn("border-t border-border p-3", collapsed && "flex justify-center")}>
          <Button
            variant="muted"
            size={collapsed ? "icon-sm" : "sm"}
            className={cn(!collapsed && "w-full justify-start")}
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? "Menyunu aç" : "Menyunu yığ"}
          >
            {collapsed ? <PanelLeftOpen /> : <><PanelLeftClose />Menyunu yığ</>}
          </Button>
        </div>
      </aside>

      {/* Mobile sidebar */}
      <D.Root open={mobileOpen} onOpenChange={setMobileOpen}>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-50 bg-overlay data-[state=open]:animate-fade-in lg:hidden" />
          <D.Content className="fixed inset-y-0 left-0 z-50 w-[264px] overflow-y-auto border-r border-border bg-surface outline-none lg:hidden">
            <D.Title className="sr-only">Admin menyusu</D.Title>
            <D.Description className="sr-only">Admin bölmələri</D.Description>
            <div className="flex h-16 items-center border-b border-border px-5"><Logo to="/admin" suffix="Admin" /></div>
            <SidebarNav collapsed={false} onNavigate={() => setMobileOpen(false)} />
          </D.Content>
        </D.Portal>
      </D.Root>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-2 border-b border-border bg-background px-4 sm:px-6">
          <Button variant="muted" size="icon" className="lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Menyunu aç"><MenuIcon /></Button>
          <div className="lg:hidden"><Logo to="/admin" suffix="Admin" /></div>
          <div className="ml-auto flex items-center gap-1.5">
            <ThemeSwitcher />
            <ProfileMenu />
          </div>
        </header>
        <main id="admin-main" className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-8 sm:px-6 lg:px-8">
          <Routes>
            <Route index element={<AdminDashboard />} />
            {has("analytics.view") && <Route path="calculations" element={<CalculationsPage />} />}
            {has("analytics.view") && <Route path="reports" element={<ReportsPage />} />}
            {has("system.manage") && <Route path="permissions" element={<PermissionsPage />} />}
            {has("system.manage") && <Route path="settings" element={<SettingsPage />} />}
            {has("kpi.manage") && <Route path="kpi-catalog/:id" element={<KpiConstructor />} />}
            <Route path=":entity" element={<EntityPage />} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}
