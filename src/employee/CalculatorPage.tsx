import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { CalendarDays, ChevronDown, Copy, Equal, Lock, MoreHorizontal, Plus, RotateCcw, Scale, Library } from "lucide-react";
import type { CalcItem, Calculation, CatalogItem, HistoryRow, PersonalTemplate } from "@shared/types";
import { distributeRemaining, equalWeights, newUid } from "@shared/engine";
import { api, download } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useBootstrap } from "@/lib/bootstrap";
import { cn, fmtDate } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlay";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Checkbox, Skeleton } from "@/components/ui/misc";
import { EmptyState } from "@/components/app";
import { useCalculation } from "./useCalculation";
import { KpiCalculationTable, type RowAction } from "./KpiCalculationTable";
import { CalculationSummary, MobileSummaryBar } from "./CalculationSummary";
import {
  CustomKpiDrawer, DetailsDrawer, DynamicKpiCalculator, IntervalsDrawer, KpiCatalogDrawer, ScientificKpiCalculator,
} from "./drawers";
import { itemFromCatalog, itemFromPersonal } from "./catalog";

/* ───────── Employee header & year selector ───────── */

export function EmployeeHeader() {
  const { me } = useAuth();
  const e = me?.employee;
  if (!e) return null;
  const parts: [string, string | null][] = [
    ["Ad və soyad", e.full_name], ["Vəzifə", e.position], ["Struktur bölmə", e.department], ["Tabel nömrəsi", e.tabel_no],
  ];
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-3 border-y border-border py-3">
      {parts.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{k}</dt>
          <dd className="num truncate text-[13px] font-medium">{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function YearSelector({ year, onChange }: { year: number; onChange: (y: number) => void }) {
  const { data } = useBootstrap();
  const cur = data?.years.find((y) => y.year === year);
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="secondary" aria-label={`Qiymətləndirmə ili: ${year}. Dəyiş`} className="min-w-[132px] justify-between">
          <span className="flex items-center gap-2">
            <CalendarDays className="text-muted-foreground" />
            <span className="num">{year}</span>
            {cur?.status === "closed" && <Lock className="!size-3.5 text-muted-foreground" aria-label="bağlı" />}
          </span>
          <ChevronDown className="text-muted-foreground" />
        </Button>
      </MenuTrigger>
      <MenuContent className="min-w-[180px]">
        <MenuLabel>Qiymətləndirmə ili</MenuLabel>
        <MenuRadioGroup value={String(year)} onValueChange={(v) => onChange(Number(v))}>
          {data?.years.map((y) => (
            <MenuRadioItem key={y.year} value={String(y.year)}>
              <span className="num">{y.year}</span>
              {y.status === "closed" && <span className="text-xs text-muted-foreground">bağlı</span>}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}

/* ───────── Copy-from-year dialog ───────── */

function CopyYearDialog({
  open, onOpenChange, year, history, hasItems, onDone,
}: {
  open: boolean; onOpenChange: (o: boolean) => void; year: number; history: HistoryRow[]; hasItems: boolean; onDone: (c: Calculation) => void;
}) {
  const sources = history.filter((h) => h.year !== year && h.item_count > 0);
  const [from, setFrom] = useState<number | null>(null);
  const [mode, setMode] = useState<"append" | "replace">("append");
  const [withActuals, setWithActuals] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setFrom(sources.find((s) => s.year < year)?.year ?? sources[0]?.year ?? null); setMode("append"); setWithActuals(false); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  async function run() {
    if (from == null) return;
    setBusy(true);
    try {
      const c = await api.post<Calculation>(`/api/calculations/${year}/copy-from/${from}`, { mode: hasItems ? mode : "replace", includeActuals: withActuals });
      onDone(c);
      toast.success(`${from} ilinin göstəriciləri ${year} ilinə kopyalandı.`);
      onOpenChange(false);
    } catch (e) {
      toast.error("Kopyalama alınmadı.", { description: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Əvvəlki ildən kopyala"
      description="Göstəricilər, hədəflər və ağırlıqlar kopyalanır. Faktiki nəticələr yeni il üçün boş qalır."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Ləğv et</Button>
          <Button variant="primary" onClick={run} loading={busy} disabled={from == null}>Kopyala</Button>
        </>
      }
    >
      {sources.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">Kopyalamaq üçün əvvəlki hesablama tapılmadı.</p>
      ) : (
        <div className="flex flex-col gap-4">
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1.5 text-[13px] font-medium">Mənbə il</legend>
            {sources.map((s) => (
              <label key={s.year} className={cn("flex cursor-pointer items-center justify-between rounded-md border px-3 py-2 text-[13px]", from === s.year ? "border-primary" : "border-border hover:bg-hover")}>
                <span className="flex items-center gap-2.5">
                  <input type="radio" name="from" className="accent-[var(--primary)]" checked={from === s.year} onChange={() => setFrom(s.year)} />
                  <span className="num font-medium">{s.year}</span>
                </span>
                <span className="num text-muted-foreground">{s.item_count} KPI · {s.total_score != null ? s.total_score.toFixed(2) : "—"}</span>
              </label>
            ))}
          </fieldset>
          {hasItems && (
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-[13px] font-medium">{year} ilində artıq göstəricilər var</legend>
              <label className="flex items-center gap-2.5 text-[13px]"><input type="radio" name="mode" className="accent-[var(--primary)]" checked={mode === "append"} onChange={() => setMode("append")} />Mövcud göstəricilərə əlavə et</label>
              <label className="flex items-center gap-2.5 text-[13px]"><input type="radio" name="mode" className="accent-[var(--primary)]" checked={mode === "replace"} onChange={() => setMode("replace")} />Mövcud göstəriciləri əvəz et</label>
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

/* ───────── Page ───────── */

export function CalculatorPage() {
  const { data: boot } = useBootstrap();
  const [params, setParams] = useSearchParams();
  const defaultYear = boot?.years.find((y) => y.status === "open")?.year ?? boot?.years[0]?.year ?? new Date().getFullYear();
  const year = Number(params.get("year")) || (boot ? defaultYear : null);
  const calc = useCalculation(year);
  const { items, results, summary, readonly, loading } = calc;

  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [editing, setEditing] = useState<CalcItem | null>(null);
  const [copyOpen, setCopyOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState<string | null>(null);
  const [intervalsUid, setIntervalsUid] = useState<string | null>(null);
  const [detailsUid, setDetailsUid] = useState<string | null>(null);
  const [calcUid, setCalcUid] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const summaryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.get<HistoryRow[]>("/api/history").then(setHistory).catch(() => {});
  }, [calc.calc?.saved_at]);

  const flash = useCallback((uid: string) => {
    setHighlight(uid);
    setTimeout(() => setHighlight((h) => (h === uid ? null : h)), 1400);
  }, []);

  const byUid = useCallback((uid: string | null) => {
    const i = items.findIndex((x) => x.uid === uid);
    return i < 0 ? { item: null, result: null } : { item: items[i], result: results[i] };
  }, [items, results]);

  /* ── actions ── */
  const addItem = useCallback((it: CalcItem) => {
    calc.update((xs) => [...xs, it], { structural: true, failMessage: "KPI əlavə edilmədi." });
    flash(it.uid);
  }, [calc, flash]);

  const onCatalogAdd = useCallback((c: CatalogItem) => addItem(itemFromCatalog(c)), [addItem]);
  const onPersonalAdd = useCallback((p: PersonalTemplate) => addItem(itemFromPersonal(p)), [addItem]);

  const removeItem = useCallback((uid: string) => {
    const idx = items.findIndex((x) => x.uid === uid);
    const removed = items[idx];
    if (!removed) return;
    calc.update((xs) => xs.filter((x) => x.uid !== uid), { structural: true, failMessage: "KPI silinmədi." });
    toast(`"${removed.name}" silindi.`, {
      action: {
        label: "Geri qaytar",
        onClick: () => calc.update((xs) => { const n = [...xs]; n.splice(Math.min(idx, n.length), 0, removed); return n; }, { structural: true }),
      },
      duration: 6000,
    });
  }, [items, calc]);

  const onAction = useCallback((uid: string, action: RowAction) => {
    const { item } = byUid(uid);
    if (!item) return;
    switch (action) {
      case "template": setTemplateOpen(uid); break;
      case "intervals": setIntervalsUid(uid); break;
      case "details": setDetailsUid(uid); break;
      case "calc": setCalcUid(uid); break;
      case "edit": setEditing(item); setCustomOpen(true); break;
      case "delete": removeItem(uid); break;
      case "duplicate": {
        const copy = { ...item, uid: newUid(), name: `${item.name} (surət)`, weight: null };
        calc.update((xs) => { const i = xs.findIndex((x) => x.uid === uid); const n = [...xs]; n.splice(i + 1, 0, copy); return n; }, { structural: true });
        flash(copy.uid);
        break;
      }
      case "save-template":
        api.post("/api/personal-templates", item)
          .then(() => toast.success("Şəxsi şablon kimi saxlanıldı.", { description: "Onu kataloqda “Şəxsi şablonlar” bölməsində tapa bilərsiniz." }))
          .catch((e) => toast.error("Şablon saxlanılmadı.", { description: e.message }));
        break;
    }
  }, [byUid, removeItem, calc, flash]);

  const equalize = () => {
    const w = equalWeights(items.length);
    calc.update((xs) => xs.map((x, i) => ({ ...x, weight: w[i] })));
    toast.success("Çəkilər bərabərləşdirildi.");
  };
  const distribute = () => {
    const w = distributeRemaining(items.map((x) => x.weight));
    calc.update((xs) => xs.map((x, i) => ({ ...x, weight: w[i] })));
  };
  const reset = () => {
    const prev = items;
    calc.update(() => [], { structural: true });
    setResetOpen(false);
    toast("Hesablama sıfırlandı.", { action: { label: "Geri qaytar", onClick: () => calc.update(() => prev, { structural: true }) }, duration: 8000 });
  };

  const onSave = async () => { setSaving(true); await calc.saveExplicit(); setSaving(false); };
  const exportFile = async (fmt: "pdf" | "xlsx") => {
    await calc.flush();
    if (!items.length) { toast.error("Hesablamada göstərici yoxdur."); return; }
    try { await download(`/api/calculations/${year}/export.${fmt}`); }
    catch (e) { toast.error("Fayl hazırlanmadı.", { description: (e as Error).message }); }
  };
  const print = async () => { await calc.flush(); window.open(`/report/${year}?print=1`, "_blank", "noopener"); };

  const prevAvailable = useMemo(() => history.some((h) => h.year !== year && h.item_count > 0), [history, year]);
  const setYear = (y: number) => setParams(y === defaultYear ? {} : { year: String(y) });

  if (!boot || year == null) return <PageSkeleton />;

  const intervals = byUid(intervalsUid);
  const details = byUid(detailsUid);
  const calcTarget = byUid(calcUid).item;
  const hasItems = items.length > 0;

  return (
    <div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.015em]">Mənim KPI hesablamam</h1>
          <p className="mt-1 text-sm text-muted-foreground">İllik fəaliyyət nəticələrinizi hesablayın.</p>
        </div>
        <YearSelector year={year} onChange={setYear} />
      </div>

      <div className="mt-6"><EmployeeHeader /></div>

      {readonly && (
        <div className="mt-4 flex items-center gap-2 rounded-md border border-border bg-surface-2 px-3 py-2 text-[13px] text-muted-foreground" role="status">
          <Lock className="size-4" aria-hidden />
          {year} ili bağlanıb. Hesablama yalnız baxış üçün açıqdır.
        </div>
      )}

      {calc.loadError ? (
        <EmptyState title="Hesablama yüklənmədi" description={calc.loadError} actions={<Button onClick={calc.reload}>Yenidən cəhd et</Button>} />
      ) : loading && !calc.calc ? (
        <PageSkeleton inner />
      ) : !hasItems ? (
        <div className="mt-6 rounded-lg border border-dashed border-border">
          {readonly ? (
            <EmptyState title={`${year} ili üçün hesablama yoxdur`} description="Bu il bağlanıb və hesablama aparılmayıb." />
          ) : (
            <EmptyState
              icon={<Library />}
              title="İlk KPI hesablamanızı yaradın"
              description="Kataloqdan hazır göstəricilər seçin və ya fərdi KPI əlavə edin."
              actions={
                <>
                  <Button variant="primary" size="lg" onClick={() => setCatalogOpen(true)}><Plus />Kataloqdan əlavə et</Button>
                  <Button size="lg" onClick={() => { setEditing(null); setCustomOpen(true); }}>Fərdi KPI yarat</Button>
                  {prevAvailable && <Button variant="ghost" size="lg" onClick={() => setCopyOpen(true)}><Copy />Əvvəlki ildən kopyala</Button>}
                </>
              }
            />
          )}
        </div>
      ) : (
        <>
          {!readonly && (
            <div className="mt-6 flex flex-wrap items-center gap-2">
              <Button variant="primary" onClick={() => setCatalogOpen(true)}><Plus />Kataloqdan əlavə et</Button>
              <Button onClick={() => { setEditing(null); setCustomOpen(true); }}>Fərdi KPI yarat</Button>
              <Menu>
                <MenuTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label="Digər əməliyyatlar"><MoreHorizontal /></Button>
                </MenuTrigger>
                <MenuContent align="start" className="w-60">
                  <MenuItem icon={<Copy />} onSelect={() => setCopyOpen(true)} disabled={!prevAvailable}>Əvvəlki ildən kopyala</MenuItem>
                  <MenuItem icon={<Equal />} onSelect={equalize}>Çəkiləri bərabərləşdir</MenuItem>
                  <MenuItem icon={<Scale />} onSelect={distribute} disabled={summary.totalWeight >= 100}>Qalan çəkini bölüşdür</MenuItem>
                  <MenuSeparator />
                  <MenuItem icon={<RotateCcw />} destructive onSelect={() => setResetOpen(true)}>Hesablamanı sıfırla</MenuItem>
                </MenuContent>
              </Menu>
            </div>
          )}

          <div className="mt-4 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px] 2xl:grid-cols-[minmax(0,1fr)_340px]">
            <div className="min-w-0">
              <KpiCalculationTable
                items={items}
                results={results}
                templates={boot.allTemplates}
                categories={boot.categories}
                readonly={readonly}
                highlight={highlight}
                templateOpen={templateOpen}
                setTemplateOpen={setTemplateOpen}
                onPatch={calc.patchItem}
                onAction={onAction}
              />
              <p className="mt-3 hidden text-xs text-muted-foreground md:block">
                Tab — növbəti xana, Enter — növbəti sətir. Dəyişikliklər avtomatik saxlanılır.
              </p>
            </div>
            <div ref={summaryRef} className="xl:sticky xl:top-[88px] xl:self-start">
              <CalculationSummary
                summary={summary}
                saveState={calc.saveState}
                readonly={readonly}
                saving={saving}
                savedAt={calc.calc?.saved_at ? fmtDate(calc.calc.saved_at) : null}
                onSave={onSave}
                onPdf={() => exportFile("pdf")}
                onExcel={() => exportFile("xlsx")}
                onPrint={print}
                onRetry={calc.retry}
                onDistribute={distribute}
              />
            </div>
          </div>
          <MobileSummaryBar summary={summary} onSave={onSave} saving={saving} readonly={readonly} onOpen={() => summaryRef.current?.scrollIntoView({ behavior: "smooth" })} />
        </>
      )}

      <KpiCatalogDrawer open={catalogOpen} onOpenChange={setCatalogOpen} categories={boot.categories} items={items} onAdd={onCatalogAdd} onAddPersonal={onPersonalAdd} />
      <CustomKpiDrawer
        open={customOpen}
        onOpenChange={(o) => { setCustomOpen(o); if (!o) setEditing(null); }}
        templates={boot.allTemplates}
        categories={boot.categories}
        editing={editing}
        onSubmit={(it) => {
          if (editing) { calc.update((xs) => xs.map((x) => (x.uid === it.uid ? it : x))); flash(it.uid); }
          else { addItem(it); toast.success("Fərdi KPI əlavə edildi."); }
        }}
      />
      <IntervalsDrawer
        item={intervals.item}
        result={intervals.result}
        templates={boot.allTemplates}
        readonly={readonly}
        onClose={() => setIntervalsUid(null)}
        onApply={(t) => intervals.item && calc.patchItem(intervals.item.uid, { custom_thresholds: t })}
      />
      <DetailsDrawer item={details.item} result={details.result} templates={boot.allTemplates} sci={boot.sci} onClose={() => setDetailsUid(null)} />
      {calcTarget?.method === "scientific" ? (
        <ScientificKpiCalculator
          item={calcTarget} sci={boot.sci} templates={boot.allTemplates} readonly={readonly}
          onClose={() => setCalcUid(null)}
          onApply={(entries) => { calc.patchItem(calcTarget.uid, { entries }); flash(calcTarget.uid); }}
        />
      ) : calcTarget ? (
        <DynamicKpiCalculator
          item={calcTarget} templates={boot.allTemplates} readonly={readonly}
          onClose={() => setCalcUid(null)}
          onApply={(values) => { calc.patchItem(calcTarget.uid, { values }); flash(calcTarget.uid); }}
        />
      ) : null}
      <CopyYearDialog open={copyOpen} onOpenChange={setCopyOpen} year={year} history={history} hasItems={hasItems} onDone={calc.replaceAll} />
      <Dialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title="Hesablamanı sıfırlamaq?"
        description={`${year} ili üçün bütün ${items.length} göstərici silinəcək. Bu əməliyyatı dərhal geri qaytara bilərsiniz.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setResetOpen(false)}>Ləğv et</Button>
            <Button variant="destructive" onClick={reset}>Sıfırla</Button>
          </>
        }
      />
    </div>
  );
}

function PageSkeleton({ inner }: { inner?: boolean }) {
  return (
    <div className={cn("flex flex-col gap-4", inner ? "mt-6" : "")} aria-busy="true" aria-label="Yüklənir">
      {!inner && <><Skeleton className="h-8 w-72" /><Skeleton className="h-4 w-80" /><Skeleton className="mt-4 h-12 w-full" /></>}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Skeleton className="h-[320px]" />
        <Skeleton className="h-[320px]" />
      </div>
    </div>
  );
}
