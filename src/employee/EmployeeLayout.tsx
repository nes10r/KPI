import { NavLink, Outlet } from "react-router";
import { cn } from "@/lib/utils";
import { Logo, ProfileMenu, ThemeSwitcher } from "@/components/app";

const LINKS = [
  { to: "/calculator", label: "Kalkulyator" },
  { to: "/catalog", label: "Kataloq" },
  { to: "/history", label: "Tarixçə" },
];

function NavItems({ className }: { className?: string }) {
  return (
    <nav aria-label="Əsas naviqasiya" className={cn("flex items-center gap-1", className)}>
      {LINKS.map((l) => (
        <NavLink
          key={l.to}
          to={l.to}
          className={({ isActive }) =>
            cn(
              "inline-flex h-8 items-center rounded-md px-3 text-[13px] font-medium transition-colors duration-100",
              isActive ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-hover hover:text-foreground",
            )
          }
        >
          {l.label}
        </NavLink>
      ))}
    </nav>
  );
}

export function EmployeeLayout() {
  return (
    <div className="min-h-dvh bg-background">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[70] focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground">
        Əsas məzmuna keç
      </a>
      <header className="no-print sticky top-0 z-40 border-b border-border bg-background">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-6 px-4 sm:px-6 lg:px-8">
          <Logo />
          <NavItems className="hidden sm:flex" />
          <div className="ml-auto flex items-center gap-1.5">
            <ThemeSwitcher />
            <ProfileMenu />
          </div>
        </div>
        <NavItems className="border-t border-border px-3 py-1.5 sm:hidden" />
      </header>
      <main id="main" className="mx-auto max-w-[1440px] px-4 pb-24 pt-8 sm:px-6 lg:px-8 lg:pb-16">
        <Outlet />
      </main>
    </div>
  );
}
