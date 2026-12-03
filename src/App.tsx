import { lazy, Suspense, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router";
import { Toaster } from "sonner";
import { AuthProvider, canAdmin, useAuth } from "@/lib/auth";
import { ThemeProvider, useTheme } from "@/lib/theme";
import { BootstrapProvider } from "@/lib/bootstrap";
import { TooltipProvider } from "@/components/ui/menu";
import { LoginPage } from "./LoginPage";
import { EmployeeLayout } from "./employee/EmployeeLayout";
import { CalculatorPage } from "./employee/CalculatorPage";

const CatalogPage = lazy(() => import("./employee/CatalogPage"));
const HistoryPage = lazy(() => import("./employee/HistoryPage"));
const ReportPage = lazy(() => import("./employee/ReportPage"));
const AdminApp = lazy(() => import("./admin/AdminApp"));

function Loading() {
  return <div className="min-h-[50vh]" aria-busy="true" />;
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { me, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <Loading />;
  if (!me) return <Navigate to="/login" state={{ from: loc.pathname + loc.search }} replace />;
  return <BootstrapProvider>{children}</BootstrapProvider>;
}

function Home() {
  const { me } = useAuth();
  if (!me) return <Navigate to="/login" replace />;
  return <Navigate to={me.employee ? "/calculator" : canAdmin(me) ? "/admin" : "/calculator"} replace />;
}

function Toasts() {
  const { resolved } = useTheme();
  return (
    <Toaster
      theme={resolved}
      position="bottom-left"
      offset={20}
      mobileOffset={{ bottom: 84 }}
      toastOptions={{
        classNames: {
          toast: "!rounded-lg !border !border-border !bg-surface !text-foreground !shadow-pop !text-[13px] !font-sans",
          description: "!text-muted-foreground",
          actionButton: "!bg-primary !text-primary-foreground !rounded-md !font-medium",
        },
      }}
    />
  );
}

export function App() {
  return (
    <ThemeProvider>
      <TooltipProvider delayDuration={300}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<Home />} />
            <Route element={<RequireAuth><EmployeeLayout /></RequireAuth>}>
              <Route path="/calculator" element={<CalculatorPage />} />
              <Route path="/catalog" element={<Suspense fallback={<Loading />}><CatalogPage /></Suspense>} />
              <Route path="/history" element={<Suspense fallback={<Loading />}><HistoryPage /></Suspense>} />
            </Route>
            <Route path="/report/:year" element={<RequireAuth><Suspense fallback={<Loading />}><ReportPage /></Suspense></RequireAuth>} />
            <Route path="/admin/*" element={<RequireAuth><Suspense fallback={<Loading />}><AdminApp /></Suspense></RequireAuth>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <Toasts />
        </AuthProvider>
      </TooltipProvider>
    </ThemeProvider>
  );
}
