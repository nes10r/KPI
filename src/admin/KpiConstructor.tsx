import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import type { CalcItem, CatalogItem, Direction, MethodCode } from "@shared/types";
import { getEntity, METHOD_OPTIONS } from "@shared/admin-schema";
import { absoluteThresholds, evaluateItem, METHOD_DEFAULT_FIELDS, validateFormula } from "@shared/engine";
import { api } from "@/lib/api";
import { useBootstrap } from "@/lib/bootstrap";
import { cn, fmt, fmtFixed } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, Input, NumberInput, Select, Textarea } from "@/components/ui/input";
import { ScorePill, Skeleton, Switch } from "@/components/ui/misc";
import { TargetScalePreview } from "../employee/TargetTemplate";
import { FormField, useOptions } from "./EntityPage";

type Draft = Omit<CatalogItem, "id" | "category_name" | "favorite" | "recommended" | "recent_at">;

const BASIC_METHODS: MethodCode[] = ["direct", "ratio", "sum", "weighted_sum", "scientific"];

function Section({ title, description, children, aside }: { title: string; description?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="rounded-lg border border-border">
      <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
        <div>
          <h2 className="text-[15px] font-semibold">{title}</h2>
          {description && <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>}
        </div>
        {aside}
      </div>
      <div className="flex flex-col gap-5 p-5">{children}</div>
    </section>
  );
}

export function KpiConstructor() {
  const { id } = useParams();
  const isNew = id === "new";
  const nav = useNavigate();
  const { data: boot } = useBootstrap();
  const def = getEntity("kpi-catalog")!;
  const { opts } = useOptions(def);
  const [d, setD] = useState<Draft | null>(null);
  const [mode, setMode] = useState<"basic" | "advanced">("basic");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sample, setSample] = useState<{ values: Record<string, number | null>; actual: number | null; count: number | null; weight: number }>({
    values: {}, actual: null, count: 3, weight: 20,
  });

  useEffect(() => {
    if (!boot) return;
    if (isNew) {
      const tpl = boot.allTemplates.find((t) => t.is_default && t.direction === "higher");
      setD({
        name: "", description: "", category_id: boot.categories[0]?.id ?? null, unit: "ədəd", method: "direct", direction: "higher",
        template_id: tpl?.id ?? null, recommended_target: null, input_fields: [], formula: null, recommended_positions: [], active: 1,
      });
      return;
    }
    api.get<CatalogItem>(`/api/admin/entities/kpi-catalog/${id}`)
      .then((r) => { setD(r); if (r.method === "formula") setMode("advanced"); })
      .catch((e) => { toast.error(e.message); nav("/admin/kpi-catalog"); });
  }, [id, isNew, boot, nav]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => (x ? { ...x, [k]: v } : x));

  function changeMethod(m: MethodCode) {
    setD((x) => x && ({
      ...x, method: m,
      input_fields: m === x.method ? x.input_fields : METHOD_DEFAULT_FIELDS[m].map((f) => ({ ...f })),
      formula: m === "formula" ? x.formula ?? "a / b * 100" : null,
    }));
  }
  function changeDirection(dir: Direction) {
    const tpl = boot?.allTemplates.find((t) => t.is_default && t.direction === dir);
    setD((x) => x && { ...x, direction: dir, template_id: tpl?.id ?? x.template_id });
  }
  function switchMode(m: "basic" | "advanced") {
    setMode(m);
    if (m === "basic" && d?.method === "formula") changeMethod("direct");
  }

  /* live preview */
  const preview = useMemo(() => {
    if (!d || !boot) return null;
    const item: CalcItem = {
      uid: "preview", catalog_id: null, name: d.name, description: "", category_id: d.category_id, unit: d.unit, method: d.method,
      direction: d.direction, target: d.recommended_target, actual: sample.actual, weight: sample.weight, template_id: d.template_id,
      custom_thresholds: null, input_fields: d.input_fields, values: sample.values,
      entries: d.method === "scientific" ? [{ activity: boot.sci.activities[0]?.code ?? "", count: sample.count, authorship: boot.sci.authorship[0]?.code ?? "" }] : [],
      formula: d.formula, notes: "",
    };
    return { item, result: evaluateItem(item, boot.allTemplates, boot.sci) };
  }, [d, boot, sample]);

  if (!d || !boot) return <div className="flex flex-col gap-4"><Skeleton className="h-8 w-64" /><Skeleton className="h-96" /></div>;

  const formulaError = d.method === "formula" ? validateFormula(d.formula ?? "", d.input_fields) : null;
  const tpl = boot.allTemplates.find((t) => t.id === d.template_id);
  const usesFields = ["ratio", "sum", "weighted_sum", "formula"].includes(d.method);

  async function save() {
    const e: Record<string, string> = {};
    if (!d!.name.trim()) e.name = "Ad tələb olunur.";
    if (formulaError) e.formula = formulaError;
    if (usesFields && d!.input_fields.some((f) => !f.label.trim())) e.fields = "Bütün input sahələrinin adı olmalıdır.";
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      if (isNew) {
        const r = await api.post<{ id: number }>("/api/admin/entities/kpi-catalog", d);
        toast.success("KPI kataloqa əlavə edildi.");
        nav(`/admin/kpi-catalog/${r.id}`, { replace: true });
      } else {
        await api.put(`/api/admin/entities/kpi-catalog/${id}`, d);
        toast.success("Dəyişikliklər saxlanıldı.");
      }
    } catch (err) {
      toast.error("Saxlanılmadı.", { description: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const fieldEditor = (withKeys: boolean) => (
    <div className="flex flex-col gap-2">
      <div className="text-[13px] font-medium">Input sahələri</div>
      {d.input_fields.map((f, i) => (
        <div key={i} className="flex items-center gap-2">
          {withKeys ? (
            <Input className="w-28 shrink-0 font-mono text-xs" value={f.key} aria-label="Sahə kodu"
              onChange={(e) => set("input_fields", d.input_fields.map((x, j) => (j === i ? { ...x, key: e.target.value.replace(/[^A-Za-z0-9_]/g, "") } : x)))} />
          ) : (
            <span className="grid h-9 w-28 shrink-0 place-items-center truncate rounded-md bg-muted px-2 font-mono text-xs" aria-hidden>{f.key}</span>
          )}
          <Input value={f.label} placeholder="Sahənin adı" aria-label={`${f.key}: sahənin adı`}
            onChange={(e) => set("input_fields", d.input_fields.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
          {d.method === "weighted_sum" && (
            <div className="w-24 shrink-0">
              <NumberInput value={f.coef ?? 1} suffix="×" aria-label={`${f.key}: əmsal`}
                onValueChange={(v) => set("input_fields", d.input_fields.map((x, j) => (j === i ? { ...x, coef: v ?? 1 } : x)))} />
            </div>
          )}
          {d.method !== "ratio" && (
            <Button variant="muted" size="icon" onClick={() => set("input_fields", d.input_fields.filter((_, j) => j !== i))} aria-label="Sahəni sil" disabled={d.input_fields.length <= 1}><Trash2 /></Button>
          )}
        </div>
      ))}
      {errors.fields && <p className="text-xs text-destructive">{errors.fields}</p>}
      {d.method !== "ratio" && d.input_fields.length < 10 && (
        <Button variant="ghost" size="sm" className="self-start" onClick={() => {
          const used = new Set(d.input_fields.map((x) => x.key));
          const key = [..."abcdefghij"].find((l) => !used.has(l)) ?? `x${d.input_fields.length}`;
          set("input_fields", [...d.input_fields, { key, label: "", ...(d.method === "weighted_sum" ? { coef: 1 } : {}) }]);
        }}><Plus />Sahə əlavə et</Button>
      )}
    </div>
  );

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => nav("/admin/kpi-catalog")} aria-label="KPI kataloquna qayıt"><ArrowLeft /></Button>
        <div className="min-w-0 flex-1">
          <div className="text-xs text-muted-foreground">KPI kataloqu</div>
          <h1 className="truncate text-[22px] font-semibold tracking-[-0.01em]">{isNew ? "Yeni KPI göstəricisi" : d.name || "Adsız"}</h1>
        </div>
        <Button variant="ghost" onClick={() => nav("/admin/kpi-catalog")}>Ləğv et</Button>
        <Button variant="primary" onClick={save} loading={busy}>Yadda saxla</Button>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-6">
          <Section title="Əsas məlumat">
            <Field label="Ad" required error={errors.name}>
              {(fid) => <Input id={fid} value={d.name} onChange={(e) => set("name", e.target.value)} aria-invalid={!!errors.name} />}
            </Field>
            <Field label="Qısa təsvir" hint="Əməkdaş kataloqda bu mətni görəcək.">
              {(fid, hd) => <Textarea id={fid} aria-describedby={hd} value={d.description} onChange={(e) => set("description", e.target.value)} rows={2} />}
            </Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Kateqoriya">
                {(fid) => (
                  <Select id={fid} value={d.category_id ?? ""} onChange={(e) => set("category_id", e.target.value ? Number(e.target.value) : null)}>
                    <option value="">—</option>
                    {boot.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </Select>
                )}
              </Field>
              <Field label="Ölçü vahidi">
                {(fid) => <Input id={fid} value={d.unit} onChange={(e) => set("unit", e.target.value)} placeholder="ədəd, %, bal" />}
              </Field>
            </div>
            <label className="flex items-center justify-between text-[13px] font-medium">
              Kataloqda aktiv
              <Switch checked={!!d.active} onCheckedChange={(c) => set("active", c ? 1 : 0)} />
            </label>
          </Section>

          <Section
            title="Hesablama"
            description="Faktiki nəticənin necə hesablanacağını müəyyən edin."
            aside={
              <div className="flex rounded-md border border-border p-0.5" role="radiogroup" aria-label="Konfiqurasiya rejimi">
                {(["basic", "advanced"] as const).map((m) => (
                  <button key={m} role="radio" aria-checked={mode === m} onClick={() => switchMode(m)}
                    className={cn("h-7 rounded px-2.5 text-xs font-medium transition-colors", mode === m ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground")}>
                    {m === "basic" ? "Sadə" : "Ətraflı"}
                  </button>
                ))}
              </div>
            }
          >
            {mode === "basic" ? (
              <>
                <Field label="Hazır hesablama metodu" hint={METHOD_OPTIONS.find((m) => m.value === d.method) && d.method === "scientific" ? "Elmi fəaliyyət kalkulyatoru Əmsallar bölməsindəki baza ballar və müəlliflik əmsallarından istifadə edir." : "Metod seçildikdə uyğun input sahələri avtomatik yaradılır."}>
                  {(fid, hd) => (
                    <Select id={fid} aria-describedby={hd} value={d.method} onChange={(e) => changeMethod(e.target.value as MethodCode)}>
                      {METHOD_OPTIONS.filter((m) => BASIC_METHODS.includes(m.value as MethodCode)).map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                    </Select>
                  )}
                </Field>
                {usesFields && fieldEditor(false)}
              </>
            ) : (
              <>
                <Field label="Metod">
                  {(fid) => (
                    <Select id={fid} value={d.method} onChange={(e) => changeMethod(e.target.value as MethodCode)}>
                      {METHOD_OPTIONS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                    </Select>
                  )}
                </Field>
                {usesFields && fieldEditor(d.method === "formula")}
                {d.method === "formula" && (
                  <div className="flex flex-col gap-2">
                    <Field label="Formula" error={errors.formula ?? formulaError} hint="Operatorlar: + − * / ^ ( ). Funksiyalar: min, max, abs, round.">
                      {(fid, hd) => (
                        <Input id={fid} aria-describedby={hd} className="font-mono" value={d.formula ?? ""} aria-invalid={!!formulaError}
                          onChange={(e) => set("formula", e.target.value)} />
                      )}
                    </Field>
                    <div className="flex flex-wrap gap-1.5" aria-label="Formulaya əlavə et">
                      {[...d.input_fields.map((f) => f.key), "+", "-", "*", "/", "(", ")", "min(", "max(", "abs("].map((tok) => (
                        <button key={tok} type="button" onClick={() => set("formula", `${d.formula ?? ""}${/^[a-z_]/i.test(tok) && (d.formula ?? "").length ? " " : ""}${tok}`)}
                          className="h-7 rounded border border-border px-2 font-mono text-xs hover:bg-hover">{tok}</button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </Section>

          <Section title="Hədəf və qiymətləndirmə şkalası">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="İstiqamət">
                {(fid) => (
                  <Select id={fid} value={d.direction} onChange={(e) => changeDirection(e.target.value as Direction)}>
                    <option value="higher">Yüksək nəticə daha yaxşıdır</option>
                    <option value="lower">Aşağı nəticə daha yaxşıdır</option>
                  </Select>
                )}
              </Field>
              <Field label="Tövsiyə olunan hədəf">
                {(fid) => <NumberInput id={fid} value={d.recommended_target} onValueChange={(v) => set("recommended_target", v)} className="text-left" />}
              </Field>
            </div>
            <Field label="Hədəf şablonu">
              {(fid) => (
                <Select id={fid} value={d.template_id ?? ""} onChange={(e) => set("template_id", e.target.value ? Number(e.target.value) : null)}>
                  {boot.allTemplates.filter((t) => t.direction === d.direction).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </Select>
              )}
            </Field>
            <div className="rounded-md border border-border p-2">
              <TargetScalePreview
                thresholds={tpl ? (d.recommended_target ? absoluteThresholds(d.recommended_target, tpl.thresholds) : tpl.thresholds) : null}
                asRatio={!d.recommended_target}
                direction={d.direction}
                unit={d.unit}
              />
            </div>
          </Section>

          <Section title="Tövsiyə" description="Seçilmiş vəzifələrdə olan əməkdaşlar bu KPI-nı kataloqda “Tövsiyə olunan” bölməsində görəcək.">
            <FormField f={def.fields.find((f) => f.key === "recommended_positions")!} value={d.recommended_positions} onChange={(v) => set("recommended_positions", v)} opts={opts} />
          </Section>
        </div>

        {/* Live preview */}
        <aside className="lg:sticky lg:top-[88px] lg:self-start">
          <section className="rounded-lg border border-border" aria-labelledby="preview-title">
            <div className="border-b border-border px-5 py-4">
              <h2 id="preview-title" className="text-[15px] font-semibold">Canlı önizləmə</h2>
              <p className="mt-0.5 text-[13px] text-muted-foreground">Nümunə dəyərlərlə hesablamanı yoxlayın.</p>
            </div>
            <div className="flex flex-col gap-4 p-5">
              {d.method === "direct" && (
                <Field label="Nümunə faktiki nəticə">
                  {(fid) => <NumberInput id={fid} value={sample.actual} onValueChange={(v) => setSample((s) => ({ ...s, actual: v }))} />}
                </Field>
              )}
              {d.method === "scientific" && (
                <Field label={`Nümunə: ${boot.sci.activities[0]?.name ?? "fəaliyyət"} (say)`}>
                  {(fid) => <NumberInput id={fid} value={sample.count} onValueChange={(v) => setSample((s) => ({ ...s, count: v }))} />}
                </Field>
              )}
              {usesFields && d.input_fields.map((f) => (
                <Field key={f.key} label={f.label || f.key}>
                  {(fid) => <NumberInput id={fid} value={sample.values[f.key] ?? null} onValueChange={(v) => setSample((s) => ({ ...s, values: { ...s.values, [f.key]: v } }))} />}
                </Field>
              ))}
              <Field label="Nümunə ağırlıq">
                {(fid) => <NumberInput id={fid} value={sample.weight} onValueChange={(v) => setSample((s) => ({ ...s, weight: v ?? 0 }))} suffix="%" />}
              </Field>
            </div>
            {preview && (
              <>
                <dl className="grid grid-cols-2 gap-y-2.5 border-t border-border px-5 py-4 text-[13px]">
                  <dt className="text-muted-foreground">Faktiki nəticə</dt>
                  <dd className="num text-right font-medium">{fmt(preview.result.actual)} {preview.result.actual != null ? d.unit : ""}</dd>
                  <dt className="text-muted-foreground">Hədəf</dt>
                  <dd className="num text-right font-medium">{fmt(d.recommended_target)} {d.recommended_target != null ? d.unit : ""}</dd>
                  <dt className="text-muted-foreground">Qiymətləndirmə balı</dt>
                  <dd className="text-right"><ScorePill score={preview.result.score} /></dd>
                  <dt className="text-muted-foreground">Çəkili bal</dt>
                  <dd className="num text-right font-semibold">{preview.result.weighted != null ? fmtFixed(preview.result.weighted) : "—"}</dd>
                </dl>
                {preview.result.thresholds && (
                  <div className="border-t border-border p-3">
                    <TargetScalePreview thresholds={preview.result.thresholds} direction={d.direction} unit={d.unit} activeScore={preview.result.score} />
                  </div>
                )}
                {!d.recommended_target && <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">Balı görmək üçün tövsiyə olunan hədəfi daxil edin.</p>}
              </>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

