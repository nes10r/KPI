import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { toast } from "sonner";
import { ArrowLeft, FileSpreadsheet, FileText, Printer } from "lucide-react";
import type { CalcItem } from "@shared/types";
import { resultLabel, weightMessage, type ItemResult, type Summary } from "@shared/engine";
import { api, download } from "@/lib/api";
import { fmt, fmtDate, fmtFixed } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";

interface Report {
  org: string;
  note: string;
  year: number;
  employee: { full_name?: string; position?: string; department?: string; tabel_no?: string };
  items: CalcItem[];
  results: ItemResult[];
  summary: Summary;
  updated_at: string;
}

/** Printable report. Always rendered on white, regardless of theme. */
export default function ReportPage() {
  const { year } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const user = params.get("user");
  const q = user ? `?user=${user}` : "";
  const [r, setR] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { api.get<Report>(`/api/report/${year}${q}`).then(setR).catch((e) => setError(e.message)); }, [year, q]);
  useEffect(() => {
    if (r && params.get("print")) setTimeout(() => window.print(), 300);
  }, [r, params]);

  const exp = (f: "pdf" | "xlsx") =>
    download(`/api/calculations/${year}/export.${f}${q}`).catch((e) => toast.error("Fayl hazırlanmadı.", { description: e.message }));

  return (
    <div className="min-h-dvh bg-muted print:bg-white">
      <div className="no-print sticky top-0 z-10 border-b border-border bg-background">
        <div className="mx-auto flex h-14 max-w-[900px] items-center gap-2 px-4">
          <Button variant="ghost" size="sm" onClick={() => (history.length > 1 ? nav(-1) : nav("/history"))}><ArrowLeft />Geri</Button>
          <div className="ml-auto flex gap-2">
            <Button size="sm" onClick={() => exp("pdf")}><FileText />PDF</Button>
            <Button size="sm" onClick={() => exp("xlsx")}><FileSpreadsheet />Excel</Button>
            <Button size="sm" variant="primary" onClick={() => window.print()}><Printer />Çap</Button>
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-[900px] p-4 sm:p-8 print:max-w-none print:p-0">
        <article className="force-light rounded-lg border border-border p-6 sm:p-10 print:rounded-none print:border-0 print:p-0">
          {error ? <p className="text-sm text-destructive">{error}</p> : !r ? <Skeleton className="h-96" /> : <ReportBody r={r} />}
        </article>
      </div>
    </div>
  );
}

function ReportBody({ r }: { r: Report }) {
  const s = r.summary;
  const label = resultLabel(s.final);
  const wm = weightMessage(s.totalWeight);
  return (
    <>
      <header className="flex items-start justify-between gap-6 border-b border-border pb-5">
        <div>
          <div className="text-xs font-semibold text-muted-foreground">{r.org} KPI</div>
          <h1 className="mt-1 text-[22px] font-semibold tracking-[-0.01em]">KPI hesablaması — <span className="num">{r.year}</span></h1>
        </div>
        <div className="text-right text-xs text-muted-foreground">Son dəyişiklik<br /><span className="num text-foreground">{fmtDate(r.updated_at)}</span></div>
      </header>
      <dl className="grid grid-cols-2 gap-4 border-b border-border py-5 sm:grid-cols-4">
        {[["Ad və soyad", r.employee.full_name], ["Vəzifə", r.employee.position], ["Struktur bölmə", r.employee.department], ["Tabel nömrəsi", r.employee.tabel_no]].map(([k, v]) => (
          <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="mt-0.5 text-[13px] font-medium">{v ?? "—"}</dd></div>
        ))}
      </dl>
      <section className="flex flex-wrap items-end justify-between gap-4 py-6">
        <div>
          <div className="text-xs text-muted-foreground">Yekun KPI balı</div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="num text-[36px] font-semibold leading-none">{s.final != null ? fmtFixed(s.final) : "—"}</span>
            <span className="num text-muted-foreground">/ 5.00</span>
          </div>
          <div className="mt-2 text-sm font-medium">{label.label}</div>
        </div>
        <dl className="num grid grid-cols-2 gap-x-6 gap-y-1 text-[13px]">
          <dt className="text-muted-foreground">KPI sayı</dt><dd className="text-right font-medium">{s.count}</dd>
          <dt className="text-muted-foreground">Ümumi ağırlıq</dt><dd className="text-right font-medium">{fmt(s.totalWeight)}%</dd>
          <dt className="text-muted-foreground">Hədəfə çatan</dt><dd className="text-right font-medium">{s.met} / {s.count}</dd>
        </dl>
      </section>
      {(wm || s.missingActual > 0) && (
        <p className="mb-4 text-[13px] text-warning">
          {[wm, s.missingActual ? `${s.missingActual} göstəricinin faktiki nəticəsi daxil edilməyib.` : null].filter(Boolean).join(" ")}
        </p>
      )}
      <table className="w-full border-collapse text-[13px]">
        <thead>
          <tr className="border-y border-border bg-surface-2 text-left text-xs text-muted-foreground">
            <th className="w-8 py-2 pl-2 font-medium">№</th>
            <th className="py-2 font-medium">KPI göstəricisi</th>
            <th className="py-2 text-right font-medium">Hədəf</th>
            <th className="py-2 text-right font-medium">Faktiki</th>
            <th className="py-2 text-right font-medium">Ağırlıq</th>
            <th className="py-2 text-right font-medium">Qiymət</th>
            <th className="py-2 pr-2 text-right font-medium">Çəkili bal</th>
          </tr>
        </thead>
        <tbody className="num">
          {r.items.map((it, i) => {
            const res = r.results[i];
            return (
              <tr key={it.uid} className="break-inside-avoid border-b border-border">
                <td className="py-2.5 pl-2 text-muted-foreground">{i + 1}</td>
                <td className="py-2.5 pr-3">
                  <div className="font-medium">{it.name}</div>
                  {it.unit && <div className="text-xs text-muted-foreground">{it.unit}</div>}
                </td>
                <td className="py-2.5 text-right">{fmt(it.target)}</td>
                <td className="py-2.5 text-right">{fmt(res.actual)}</td>
                <td className="py-2.5 text-right">{it.weight != null ? `${fmt(it.weight)}%` : "—"}</td>
                <td className="py-2.5 text-right">{res.score ?? "—"}</td>
                <td className="py-2.5 pr-2 text-right font-medium">{res.weighted != null ? fmtFixed(res.weighted) : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <footer className="mt-12 grid grid-cols-2 gap-8 text-[13px]">
        <div>Əməkdaş: ______________________</div>
        <div>Tarix: ______________________</div>
      </footer>
      {r.note && <p className="mt-8 text-[11px] text-muted-foreground">{r.note}</p>}
    </>
  );
}
