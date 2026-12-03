import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import { ArrowRight, Download, Eye, FileSpreadsheet, FileText, Lock } from "lucide-react";
import { PERMISSIONS, ROLE_OPTIONS, type Permission } from "@shared/admin-schema";
import { api, download } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useBootstrap } from "@/lib/bootstrap";
import { cn, fmt, fmtDate } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, Input, NumberInput, Select, Textarea } from "@/components/ui/input";
import { Badge, Checkbox, PageHeader, Skeleton } from "@/components/ui/misc";
import { AdminDataTable, type Column } from "./AdminDataTable";

/* ───────── Dashboard ───────── */

interface Dash {
  openYear: number | null; employees: number; users: number; catalog: number; started: number; saved: number;
  recent: { user_id: number; year: number; total_score: number | null; item_count: number; updated_at: string; full_name: string; department: string }[];
  activity: { created_at: string; user_login: string; action: string; entity: string; detail: string }[];
}

const ACTION_LABEL: Record<string, string> = {
  create: "yaratdı", update: "yenilədi", delete: "sildi", "bulk-delete": "toplu sildi", import: "import etdi",
  login: "daxil oldu", "calculation.save": "hesablamanı saxladı", "calculation.copy": "hesablamanı kopyaladı",
};

export function AdminDashboard() {
  const { me } = useAuth();
  const [d, setD] = useState<Dash | null>(null);
  useEffect(() => { api.get<Dash>("/api/admin/dashboard").then(setD).catch((e) => toast.error(e.message)); }, []);
  const canAnalytics = me?.permissions.includes("analytics.view");

  const stats = d ? [
    { label: "Cari qiymətləndirmə ili", value: d.openYear ?? "—" },
    { label: "Aktiv əməkdaşlar", value: d.employees },
    { label: "Başlanmış hesablamalar", value: d.started, sub: d.openYear ? `${d.openYear}` : undefined },
    { label: "Yadda saxlanılmış", value: d.saved, sub: d.started ? `${Math.round((d.saved / Math.max(d.started, 1)) * 100)}%` : undefined },
  ] : [];

  return (
    <div>
      <PageHeader title="Dashboard" description="Sistemin ümumi vəziyyəti." />
      {!d ? <Skeleton className="mt-6 h-24" /> : (
        <>
          <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border lg:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="bg-background p-5">
                <dt className="text-[13px] text-muted-foreground">{s.label}</dt>
                <dd className="num mt-1 flex items-baseline gap-2 text-2xl font-semibold">{s.value}{s.sub && <span className="text-xs font-normal text-muted-foreground">{s.sub}</span>}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-lg border border-border">
              <div className="flex items-center justify-between border-b border-border px-5 py-3">
                <h2 className="text-[15px] font-semibold">Son hesablamalar</h2>
                {canAnalytics && <Link to="/admin/calculations" className={buttonVariants({ variant: "ghost", size: "sm" })}>Hamısı<ArrowRight /></Link>}
              </div>
              <ul className="divide-y divide-border">
                {d.recent.length === 0 && <li className="px-5 py-8 text-center text-[13px] text-muted-foreground">Hələ hesablama yoxdur.</li>}
                {d.recent.map((r) => (
                  <li key={`${r.user_id}-${r.year}`} className="flex items-center gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-medium">{r.full_name ?? "—"}</div>
                      <div className="truncate text-xs text-muted-foreground">{r.department ?? "—"} · <span className="num">{r.year}</span> · {r.item_count} KPI</div>
                    </div>
                    <div className="num text-right text-sm font-semibold">{r.total_score != null ? r.total_score.toFixed(2) : "—"}</div>
                  </li>
                ))}
              </ul>
            </section>
            <section className="rounded-lg border border-border">
              <div className="flex items-center justify-between border-b border-border px-5 py-3">
                <h2 className="text-[15px] font-semibold">Son fəaliyyət</h2>
                {me?.permissions.includes("system.manage") && <Link to="/admin/audit" className={buttonVariants({ variant: "ghost", size: "sm" })}>Audit<ArrowRight /></Link>}
              </div>
              <ul className="divide-y divide-border">
                {d.activity.map((a, i) => (
                  <li key={i} className="flex items-center gap-3 px-5 py-3 text-[13px]">
                    <span className="min-w-0 flex-1 truncate"><span className="font-medium">{a.user_login}</span> <span className="text-muted-foreground">{ACTION_LABEL[a.action] ?? a.action}</span> {a.entity !== "session" && <span className="text-muted-foreground">· {a.entity}</span>}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{fmtDate(a.created_at)}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </>
      )}
    </div>
  );
}

/* ───────── Calculations ───────── */

interface CalcRow {
  id: number; user_id: number; year: number; status: string; item_count: number; completed_count: number; total_weight: number;
  total_score: number | null; updated_at: string; full_name: string | null; tabel_no: string | null; department: string | null; position: string | null;
}

function YearPicker({ year, onChange, allowAll }: { year: number | null; onChange: (y: number | null) => void; allowAll?: boolean }) {
  const { data } = useBootstrap();
  return (
    <div className="w-36">
      <Select value={year ?? ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)} aria-label="İl">
        {allowAll && <option value="">Bütün illər</option>}
        {data?.years.map((y) => <option key={y.year} value={y.year}>{y.year}</option>)}
      </Select>
    </div>
  );
}

export function CalculationsPage() {
  const { data } = useBootstrap();
  const nav = useNavigate();
  const [year, setYear] = useState<number | null>(null);
  const [rows, setRows] = useState<CalcRow[] | null>(null);
  useEffect(() => { if (data && year == null) setYear(data.years.find((y) => y.status === "open")?.year ?? data.years[0]?.year ?? null); }, [data, year]);
  useEffect(() => {
    if (year == null) return;
    setRows(null);
    api.get<CalcRow[]>(`/api/admin/calculations?year=${year}`).then(setRows).catch((e) => toast.error(e.message));
  }, [year]);

  const deps = useMemo(() => [...new Set((rows ?? []).map((r) => r.department).filter(Boolean))].sort() as string[], [rows]);
  const columns: Column<CalcRow>[] = [
    { key: "full_name", header: "Əməkdaş", render: (r) => <div><div className="font-medium">{r.full_name ?? "—"}</div><div className="num text-xs text-muted-foreground">{r.tabel_no}</div></div> },
    { key: "department", header: "Struktur bölmə" },
    { key: "position", header: "Vəzifə", optional: true },
    { key: "item_count", header: "KPI sayı", align: "right" },
    { key: "total_weight", header: "Ağırlıq", align: "right", render: (r) => <span className={cn(Math.abs(r.total_weight - 100) > 0.001 && "text-warning")}>{fmt(r.total_weight)}%</span> },
    { key: "total_score", header: "Yekun KPI", align: "right", render: (r) => <span className="font-semibold">{r.total_score != null ? r.total_score.toFixed(2) : "—"}</span> },
    { key: "status", header: "Status", value: (r) => (r.status === "saved" ? "Saxlanılıb" : "Qaralama"), render: (r) => r.status === "saved" ? <Badge tone="success">Saxlanılıb</Badge> : <Badge>Qaralama</Badge> },
    { key: "updated_at", header: "Son dəyişiklik", render: (r) => <span className="text-muted-foreground">{fmtDate(r.updated_at)}</span> },
  ];
  const exp = (r: CalcRow, f: "pdf" | "xlsx") => download(`/api/calculations/${r.year}/export.${f}?user=${r.user_id}`).catch((e) => toast.error(e.message));

  return (
    <AdminDataTable<CalcRow>
      storageKey="calculations"
      title="Hesablamalar"
      description="Əməkdaşların KPI hesablamaları. Hesablama rəhbər təsdiqi tələb etmir."
      rows={rows}
      columns={columns}
      toolbarExtra={<YearPicker year={year} onChange={setYear} />}
      filters={[
        { key: "dep", label: "Struktur bölmə", options: deps.map((d) => ({ value: d, label: d })), match: (r, v) => r.department === v },
        { key: "st", label: "Status", options: [{ value: "saved", label: "Saxlanılıb" }, { value: "draft", label: "Qaralama" }], match: (r, v) => r.status === v },
      ]}
      onRowClick={(r) => nav(`/report/${r.year}?user=${r.user_id}`)}
      rowActions={[
        { label: "Aç", icon: <Eye />, onSelect: (r) => nav(`/report/${r.year}?user=${r.user_id}`) },
        { label: "PDF", icon: <FileText />, onSelect: (r) => exp(r, "pdf") },
        { label: "Excel", icon: <FileSpreadsheet />, onSelect: (r) => exp(r, "xlsx") },
      ]}
      onExport={year ? () => download(`/api/admin/reports/export.xlsx?year=${year}`).catch((e) => toast.error(e.message)) : undefined}
      emptyText="Bu il üçün hesablama yoxdur."
    />
  );
}

/* ───────── Reports ───────── */

interface ReportData {
  year: number; total: number; scored: number;
  byDepartment: { department: string; employees: number; calculations: number; saved: number; average: number | null; min: number | null; max: number | null }[];
  distribution: { label: string; count: number }[];
}

export function ReportsPage() {
  const { data } = useBootstrap();
  const [year, setYear] = useState<number | null>(null);
  const [r, setR] = useState<ReportData | null>(null);
  useEffect(() => { if (data && year == null) setYear(data.years.find((y) => y.status === "open")?.year ?? data.years[0]?.year ?? null); }, [data, year]);
  useEffect(() => { if (year) { setR(null); api.get<ReportData>(`/api/admin/reports?year=${year}`).then(setR).catch((e) => toast.error(e.message)); } }, [year]);
  const maxCount = Math.max(1, ...(r?.distribution.map((x) => x.count) ?? [1]));

  return (
    <div>
      <PageHeader
        title="Hesabatlar"
        description="Struktur bölmələr üzrə KPI nəticələrinin xülasəsi."
        actions={
          <>
            <YearPicker year={year} onChange={setYear} />
            <Button onClick={() => year && download(`/api/admin/reports/export.xlsx?year=${year}`).catch((e) => toast.error(e.message))}><Download />Excel</Button>
          </>
        }
      />
      {!r ? <Skeleton className="mt-6 h-64" /> : (
        <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <section className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[640px] border-collapse text-sm">
              <caption className="sr-only">Struktur bölmələr üzrə nəticələr, {r.year}</caption>
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th scope="col" className="h-10 pl-4 font-medium">Struktur bölmə</th>
                  <th scope="col" className="px-3 text-right font-medium">Əməkdaş</th>
                  <th scope="col" className="px-3 text-right font-medium">Hesablama</th>
                  <th scope="col" className="px-3 text-right font-medium">Saxlanılıb</th>
                  <th scope="col" className="px-3 text-right font-medium">Orta KPI</th>
                  <th scope="col" className="pr-4 text-right font-medium">Min – Maks</th>
                </tr>
              </thead>
              <tbody className="num">
                {r.byDepartment.map((d) => (
                  <tr key={d.department} className="h-12 border-b border-border last:border-0">
                    <td className="pl-4 font-medium">{d.department}</td>
                    <td className="px-3 text-right">{d.employees}</td>
                    <td className="px-3 text-right">{d.calculations}</td>
                    <td className="px-3 text-right">{d.saved}</td>
                    <td className="px-3 text-right font-semibold">{d.average != null ? d.average.toFixed(2) : "—"}</td>
                    <td className="pr-4 text-right text-muted-foreground">{d.min != null ? `${d.min.toFixed(2)} – ${d.max!.toFixed(2)}` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className="rounded-lg border border-border">
            <div className="border-b border-border px-5 py-3">
              <h2 className="text-[15px] font-semibold">Nəticələrin bölgüsü</h2>
              <p className="num text-xs text-muted-foreground">{r.scored} nəticə, {r.year}</p>
            </div>
            <ul className="flex flex-col gap-3 p-5">
              {r.distribution.map((x) => (
                <li key={x.label} className="text-[13px]">
                  <div className="flex justify-between"><span>{x.label}</span><span className="num font-medium">{x.count}</span></div>
                  <div className="mt-1 h-1.5 rounded-full bg-muted" aria-hidden>
                    <div className="h-full rounded-full bg-foreground/70" style={{ width: `${(x.count / maxCount) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}

/* ───────── Permissions ───────── */

export function PermissionsPage() {
  const [data, setData] = useState<{ roles: { role: string; permissions: Permission[]; locked: boolean }[] } | null>(null);
  const load = () => api.get<typeof data>("/api/admin/permissions").then(setData).catch((e) => toast.error(e.message));
  useEffect(() => { void load(); }, []);

  async function toggle(role: string, p: Permission, on: boolean) {
    if (!data) return;
    const cur = data.roles.find((r) => r.role === role)!;
    const next = on ? [...cur.permissions, p] : cur.permissions.filter((x) => x !== p);
    setData({ roles: data.roles.map((r) => (r.role === role ? { ...r, permissions: next } : r)) });
    try {
      await api.put(`/api/admin/permissions/${role}`, { permissions: next });
      toast.success("Səlahiyyətlər yeniləndi.");
    } catch (e) {
      toast.error("Yenilənmədi.", { description: (e as Error).message });
      void load();
    }
  }

  return (
    <div>
      <PageHeader title="Səlahiyyətlər" description="Rollar üzrə admin bölmələrinə giriş. Administrator rolu bütün səlahiyyətlərə malikdir." />
      {!data ? <Skeleton className="mt-6 h-64" /> : (
        <div className="mt-6 overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th scope="col" className="h-10 pl-4 font-medium">Səlahiyyət</th>
                {data.roles.map((r) => <th key={r.role} scope="col" className="w-36 px-3 text-center font-medium">{ROLE_OPTIONS.find((o) => o.value === r.role)?.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {PERMISSIONS.map((p) => (
                <tr key={p.key} className="h-14 border-b border-border last:border-0">
                  <td className="pl-4">
                    <div className="font-medium">{p.label}</div>
                    <div className="text-xs text-muted-foreground">{p.description}</div>
                  </td>
                  {data.roles.map((r) => (
                    <td key={r.role} className="px-3 text-center">
                      {r.locked ? (
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Lock className="size-3.5" aria-hidden />Həmişə</span>
                      ) : (
                        <Checkbox checked={r.permissions.includes(p.key)} onCheckedChange={(c) => toggle(r.role, p.key, c === true)}
                          aria-label={`${ROLE_OPTIONS.find((o) => o.value === r.role)?.label}: ${p.label}`} />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-muted-foreground">Əməkdaş rolu kalkulyatora həmişə çıxış əldə edir. Admin funksiyaları yalnız səlahiyyət verildikdə görünür.</p>
    </div>
  );
}

/* ───────── Settings ───────── */

export function SettingsPage() {
  const { reload } = useBootstrap();
  const [s, setS] = useState<{ org_name: string; report_note: string; session_hours: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get<typeof s>("/api/admin/settings").then(setS).catch((e) => toast.error(e.message)); }, []);

  async function save() {
    setBusy(true);
    try {
      await api.put("/api/admin/settings", s);
      toast.success("Tənzimləmələr saxlanıldı.");
      reload();
    } catch (e) {
      toast.error("Saxlanılmadı.", { description: (e as Error).message });
    } finally { setBusy(false); }
  }

  return (
    <div className="max-w-[640px]">
      <PageHeader title="Tənzimləmələr" description="Sistemin ümumi parametrləri." />
      {!s ? <Skeleton className="mt-6 h-64" /> : (
        <form className="mt-6 flex flex-col gap-5 rounded-lg border border-border p-5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <Field label="Təşkilatın adı" hint="Hesabatların başlığında göstərilir.">
            {(id, d) => <Input id={id} aria-describedby={d} value={s.org_name} onChange={(e) => setS({ ...s, org_name: e.target.value })} />}
          </Field>
          <Field label="Hesabat qeydi" hint="PDF və çap hesabatlarının altında göstərilir.">
            {(id, d) => <Textarea id={id} aria-describedby={d} value={s.report_note} onChange={(e) => setS({ ...s, report_note: e.target.value })} rows={2} />}
          </Field>
          <Field label="Sessiya müddəti (saat)" hint="1–168 saat.">
            {(id, d) => <div className="w-32"><NumberInput id={id} aria-describedby={d} value={Number(s.session_hours) || null} onValueChange={(v) => setS({ ...s, session_hours: v == null ? "" : String(v) })} /></div>}
          </Field>
          <div className="flex justify-end border-t border-border pt-4">
            <Button type="submit" variant="primary" loading={busy}>Yadda saxla</Button>
          </div>
        </form>
      )}
    </div>
  );
}
