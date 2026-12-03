import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { Copy, Eye, FileSpreadsheet, FileText, History, MoreHorizontal, Pencil } from "lucide-react";
import type { Calculation, HistoryRow } from "@shared/types";
import { resultLabel } from "@shared/engine";
import { api, download } from "@/lib/api";
import { useBootstrap } from "@/lib/bootstrap";
import { cn, fmt, fmtDate, useMediaQuery } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlay";
import { Select } from "@/components/ui/input";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Tip } from "@/components/ui/menu";
import { Badge, Checkbox, PageHeader, Skeleton } from "@/components/ui/misc";
import { EmptyState } from "@/components/app";

function CopyToYearDialog({ row, onClose, history }: { row: HistoryRow | null; onClose: () => void; history: HistoryRow[] }) {
  const { data: boot } = useBootstrap();
  const nav = useNavigate();
  const targets = (boot?.years ?? []).filter((y) => y.status === "open" && y.year !== row?.year);
  const [to, setTo] = useState<number | null>(null);
  const [withActuals, setWithActuals] = useState(false);
  const [mode, setMode] = useState<"append" | "replace">("replace");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (row) { setTo(targets[0]?.year ?? null); setWithActuals(false); setMode("replace"); } }, [row]); // eslint-disable-line react-hooks/exhaustive-deps
  const existing = history.find((h) => h.year === to && h.item_count > 0);

  async function run() {
    if (!row || to == null) return;
    setBusy(true);
    try {
      await api.post<Calculation>(`/api/calculations/${to}/copy-from/${row.year}`, { mode: existing ? mode : "replace", includeActuals: withActuals });
      toast.success(`${row.year} ilinin hesablaması ${to} ilinə kopyalandı.`);
      onClose();
      nav(`/calculator?year=${to}`);
    } catch (e) {
      toast.error("Kopyalama alınmadı.", { description: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={!!row}
      onOpenChange={(o) => !o && onClose()}
      title="Yeni ilə kopyala"
      description="Göstəricilər, hədəflər və ağırlıqlar kopyalanır. Faktiki nəticələr default olaraq gətirilmir."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Ləğv et</Button>
          <Button variant="primary" onClick={run} loading={busy} disabled={to == null}>Kopyala</Button>
        </>
      }
    >
      {targets.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">Hesablama üçün açıq qiymətləndirmə ili yoxdur.</p>
      ) : (
        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium">Hədəf il</span>
            <Select value={to ?? ""} onChange={(e) => setTo(Number(e.target.value))}>
              {targets.map((y) => <option key={y.year} value={y.year}>{y.year}</option>)}
            </Select>
          </label>
          {existing && (
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-[13px] font-medium">{to} ilində artıq {existing.item_count} göstərici var</legend>
              <label className="flex items-center gap-2.5 text-[13px]"><input type="radio" name="hmode" className="accent-[var(--primary)]" checked={mode === "replace"} onChange={() => setMode("replace")} />Mövcud göstəriciləri əvəz et</label>
              <label className="flex items-center gap-2.5 text-[13px]"><input type="radio" name="hmode" className="accent-[var(--primary)]" checked={mode === "append"} onChange={() => setMode("append")} />Mövcud göstəricilərə əlavə et</label>
            </fieldset>
          )}
          <label className="flex items-center gap-2.5 text-[13px]">
            <Checkbox checked={withActuals} onCheckedChange={(v) => setWithActuals(v === true)} />
            Faktiki nəticələri də kopyala
          </label>
        </div>
      )}
    </Dialog>
  );
}

export default function HistoryPage() {
  const nav = useNavigate();
  const [rows, setRows] = useState<HistoryRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copyRow, setCopyRow] = useState<HistoryRow | null>(null);
  const mobile = useMediaQuery("(max-width: 767px)");

  useEffect(() => { api.get<HistoryRow[]>("/api/history").then(setRows).catch((e) => setError(e.message)); }, []);

  const exp = (year: number, f: "pdf" | "xlsx") =>
    download(`/api/calculations/${year}/export.${f}`).catch((e) => toast.error("Fayl hazırlanmadı.", { description: e.message }));
  const open = (r: HistoryRow) => nav(`/report/${r.year}`);
  const edit = (r: HistoryRow) => nav(`/calculator?year=${r.year}`);

  const actions = (r: HistoryRow) => (
    <div className="flex items-center justify-end gap-1">
      <Button variant="ghost" size="sm" onClick={() => open(r)}><Eye />Aç</Button>
      <Tip content={r.year_status === "closed" ? "İl bağlanıb — yalnız baxış" : ""}>
        <span>
          <Button variant="ghost" size="sm" onClick={() => edit(r)} disabled={r.year_status === "closed"}><Pencil />Redaktə et</Button>
        </span>
      </Tip>
      <Menu>
        <MenuTrigger asChild><Button variant="muted" size="icon-sm" aria-label={`${r.year}: digər əməliyyatlar`}><MoreHorizontal /></Button></MenuTrigger>
        <MenuContent className="w-52">
          <MenuItem icon={<Copy />} onSelect={() => setCopyRow(r)}>Yeni ilə kopyala</MenuItem>
          <MenuSeparator />
          <MenuItem icon={<FileText />} onSelect={() => exp(r.year, "pdf")}>PDF</MenuItem>
          <MenuItem icon={<FileSpreadsheet />} onSelect={() => exp(r.year, "xlsx")}>Excel</MenuItem>
        </MenuContent>
      </Menu>
    </div>
  );

  return (
    <div>
      <PageHeader title="Tarixçə" description="Əvvəlki illərin KPI hesablamaları." />
      <div className="mt-6">
        {error ? (
          <EmptyState title="Tarixçə yüklənmədi" description={error} />
        ) : !rows ? (
          <Skeleton className="h-48" />
        ) : rows.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border">
            <EmptyState icon={<History />} title="Hələ hesablama yoxdur" description="İlk hesablamanızı kalkulyatorda yaradın — o, burada görünəcək."
              actions={<Button variant="primary" onClick={() => nav("/calculator")}>Kalkulyatora keç</Button>} />
          </div>
        ) : mobile ? (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {rows.map((r) => (
              <li key={r.year} className="p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="num text-base font-semibold">{r.year}</div>
                    <div className="num mt-0.5 text-xs text-muted-foreground">{r.item_count} KPI · {fmt(r.total_weight)}% · {fmtDate(r.updated_at, false)}</div>
                  </div>
                  <div className="text-right">
                    <div className="num text-lg font-semibold">{r.total_score != null ? r.total_score.toFixed(2) : "—"}</div>
                    <div className="text-xs text-muted-foreground">{resultLabel(r.total_score).label}</div>
                  </div>
                </div>
                <div className="-mx-2 mt-2">{actions(r)}</div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="rounded-lg border border-border">
            <table className="w-full border-collapse text-sm">
              <caption className="sr-only">Hesablamalar tarixçəsi</caption>
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th scope="col" className="h-10 pl-4 font-medium">İl</th>
                  <th scope="col" className="px-3 text-right font-medium">KPI sayı</th>
                  <th scope="col" className="px-3 text-right font-medium">Ümumi ağırlıq</th>
                  <th scope="col" className="px-3 text-right font-medium">Yekun KPI</th>
                  <th scope="col" className="px-3 font-medium">Son dəyişiklik</th>
                  <th scope="col" className="pr-3 text-right font-medium"><span className="sr-only">Əməliyyatlar</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.year} className="h-14 border-b border-border last:border-0 hover:bg-surface-2">
                    <td className="pl-4">
                      <span className="num font-semibold">{r.year}</span>
                      {r.year_status === "open" ? <Badge className="ml-2">Cari</Badge> : <Badge tone="outline" className="ml-2">Bağlı</Badge>}
                    </td>
                    <td className="num px-3 text-right">{r.item_count}</td>
                    <td className={cn("num px-3 text-right", Math.abs(r.total_weight - 100) > 0.001 && "text-warning")}>{fmt(r.total_weight)}%</td>
                    <td className="px-3 text-right">
                      <span className="num font-semibold">{r.total_score != null ? r.total_score.toFixed(2) : "—"}</span>
                      <span className="ml-2 text-xs text-muted-foreground">{r.total_score != null ? resultLabel(r.total_score).label : ""}</span>
                    </td>
                    <td className="px-3 text-muted-foreground">{fmtDate(r.updated_at)}</td>
                    <td className="pr-3">{actions(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <CopyToYearDialog row={copyRow} onClose={() => setCopyRow(null)} history={rows ?? []} />
    </div>
  );
}
