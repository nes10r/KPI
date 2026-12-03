import { useEffect, useMemo, useState } from "react";
import { ChevronRight, Plus, Trash2 } from "lucide-react";
import type { CalcItem, CatalogItem, Category, Direction, InputField, MethodCode, PersonalTemplate, ScientificContext, ScientificEntry, TargetTemplate } from "@shared/types";
import {
  absoluteThresholds, computeActual, evaluateItem, newUid, scientificPoints, validateFormula, validateThresholds, type ItemResult,
} from "@shared/engine";
import { METHOD_OPTIONS } from "@shared/admin-schema";
import { cn, fmt, fmtFixed } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/overlay";
import { Field, Input, NumberInput, Select, Textarea } from "@/components/ui/input";
import { ScorePill } from "@/components/ui/misc";
import { CatalogList, useCatalog } from "./catalog";
import { TargetScalePreview } from "./TargetTemplate";

/* ───────────────────────── Catalog drawer ───────────────────────── */

export function KpiCatalogDrawer({
  open, onOpenChange, categories, items, onAdd, onAddPersonal,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  categories: Category[];
  items: CalcItem[];
  onAdd: (c: CatalogItem) => void;
  onAddPersonal: (p: PersonalTemplate) => void;
}) {
  const catalog = useCatalog(open);
  const [sessionAdded, setSessionAdded] = useState(0);
  const [addedPersonal, setAddedPersonal] = useState<Set<number>>(new Set());
  useEffect(() => { if (open) { setSessionAdded(0); setAddedPersonal(new Set()); } }, [open]);
  const addedIds = useMemo(() => new Set(items.map((i) => i.catalog_id).filter((x): x is number => x != null)), [items]);

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      width="2xl"
      title="KPI kataloqu"
      description="Göstəricini bir kliklə hesablamanıza əlavə edin."
      footer={
        <>
          <span className="mr-auto text-[13px] text-muted-foreground" role="status" aria-live="polite">
            {sessionAdded > 0 ? `${sessionAdded} göstərici əlavə edildi` : ""}
          </span>
          <Button variant="primary" onClick={() => onOpenChange(false)}>Hazırdır</Button>
        </>
      }
    >
      <CatalogList
        catalog={catalog}
        categories={categories}
        addedIds={addedIds}
        addedPersonal={addedPersonal}
        onAdd={(c) => { onAdd(c); setSessionAdded((n) => n + 1); }}
        onAddPersonal={(p) => { onAddPersonal(p); setAddedPersonal((s) => new Set(s).add(p.id)); setSessionAdded((n) => n + 1); }}
        autoFocus
      />
    </Drawer>
  );
}

/* ───────────────────────── Custom KPI drawer ───────────────────────── */

const LETTERS = "abcdefghijklmnopqrstuvwxyz";
const CUSTOM_METHODS: MethodCode[] = ["direct", "sum", "weighted_sum", "formula"];

interface CustomForm {
  name: string;
  unit: string;
  target: number | null;
  template_id: number | null;
  weight: number | null;
  direction: Direction;
  method: MethodCode;
  input_fields: InputField[];
  formula: string;
  category_id: number | null;
  useCustom: boolean;
  thresholds: (number | null)[];
  notes: string;
}

function blankForm(templates: TargetTemplate[]): CustomForm {
  const def = templates.find((t) => t.is_default && t.direction === "higher") ?? templates[0];
  return {
    name: "", unit: "", target: null, template_id: def?.id ?? null, weight: null, direction: "higher", method: "direct",
    input_fields: [{ key: "a", label: "" }, { key: "b", label: "" }], formula: "", category_id: null, useCustom: false,
    thresholds: [null, null, null, null], notes: "",
  };
}

export function CustomKpiDrawer({
  open, onOpenChange, templates, categories, editing, onSubmit,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  templates: TargetTemplate[];
  categories: Category[];
  editing: CalcItem | null;
  onSubmit: (item: CalcItem) => void;
}) {
  const [f, setF] = useState<CustomForm>(() => blankForm(templates));
  const [advanced, setAdvanced] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const fromCatalog = !!editing?.catalog_id;
  const methodLocked = fromCatalog || editing?.method === "scientific" || editing?.method === "ratio";

  useEffect(() => {
    if (!open) return;
    setErrors({});
    if (editing) {
      setF({
        name: editing.name, unit: editing.unit, target: editing.target, template_id: editing.template_id, weight: editing.weight,
        direction: editing.direction, method: editing.method,
        input_fields: editing.input_fields.length ? editing.input_fields : [{ key: "a", label: "" }, { key: "b", label: "" }],
        formula: editing.formula ?? "", category_id: editing.category_id, useCustom: !!editing.custom_thresholds,
        thresholds: editing.custom_thresholds ?? [null, null, null, null], notes: editing.notes,
      });
      setAdvanced(!!editing.custom_thresholds || editing.method !== "direct" || !!editing.notes);
    } else {
      setF(blankForm(templates));
      setAdvanced(false);
    }
  }, [open, editing, templates]);

  const set = <K extends keyof CustomForm>(k: K, v: CustomForm[K]) => setF((x) => ({ ...x, [k]: v }));
  const dirTemplates = templates.filter((t) => t.direction === f.direction && t.active);
  const tpl = templates.find((t) => t.id === f.template_id);
  const preview = f.useCustom
    ? (validateThresholds(f.thresholds, f.direction) ? null : (f.thresholds as number[]))
    : tpl && f.target != null && f.target > 0 ? absoluteThresholds(f.target, tpl.thresholds) : null;

  function changeDirection(d: Direction) {
    const def = templates.find((t) => t.is_default && t.direction === d) ?? templates.find((t) => t.direction === d);
    setF((x) => ({ ...x, direction: d, template_id: def?.id ?? null }));
  }

  function submit() {
    const e: Record<string, string> = {};
    if (!f.name.trim()) e.name = "KPI adını daxil edin.";
    if (f.weight != null && (f.weight < 0 || f.weight > 100)) e.weight = "Ağırlıq 0–100% arasında olmalıdır.";
    const usesFields = !methodLocked && f.method !== "direct";
    const fields = usesFields ? f.input_fields.filter((x) => x.label.trim()) : editing?.input_fields ?? [];
    if (usesFields && !fields.length) e.fields = "Ən azı bir input sahəsi daxil edin.";
    if (!methodLocked && f.method === "formula") {
      const err = validateFormula(f.formula, fields);
      if (err) e.formula = err;
    }
    if (f.useCustom) {
      const err = validateThresholds(f.thresholds, f.direction);
      if (err) e.thresholds = err;
    }
    setErrors(e);
    if (Object.keys(e).length) { if (e.fields || e.formula || e.thresholds) setAdvanced(true); return; }
    const base: CalcItem = editing ?? {
      uid: newUid(), catalog_id: null, name: "", description: "", category_id: null, unit: "", method: "direct", direction: "higher",
      target: null, actual: null, weight: null, template_id: null, custom_thresholds: null, input_fields: [], values: {}, entries: [], formula: null, notes: "",
    };
    const methodChanged = !methodLocked && base.method !== f.method;
    onSubmit({
      ...base,
      name: f.name.trim(), unit: f.unit.trim(), target: f.target, template_id: f.template_id, weight: f.weight,
      direction: methodLocked ? base.direction : f.direction,
      method: methodLocked ? base.method : f.method,
      input_fields: methodLocked ? base.input_fields : f.method === "direct" ? [] : fields,
      formula: methodLocked ? base.formula : f.method === "formula" ? f.formula.trim() : null,
      values: methodChanged ? {} : base.values,
      actual: methodChanged ? null : base.actual,
      category_id: f.category_id,
      custom_thresholds: f.useCustom ? (f.thresholds as number[]) : null,
      notes: f.notes,
    });
    onOpenChange(false);
  }

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      width="md"
      title={editing ? "KPI-nı redaktə et" : "Fərdi KPI yarat"}
      description={editing ? undefined : "Bir neçə sahəni doldurun — KPI dərhal cədvələ əlavə olunacaq."}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Ləğv et</Button>
          <Button variant="primary" onClick={submit}>{editing ? "Yadda saxla" : "Əlavə et"}</Button>
        </>
      }
    >
      <form className="flex flex-col gap-5 p-5" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Field label="KPI adı" required error={errors.name}>
          {(id, d) => <Input id={id} aria-describedby={d} aria-invalid={!!errors.name} value={f.name} onChange={(e) => set("name", e.target.value)} autoFocus placeholder="Məsələn: Hazırlanmış rəylər" />}
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Ölçü vahidi">
            {(id) => <Input id={id} value={f.unit} onChange={(e) => set("unit", e.target.value)} placeholder="ədəd, %, saat" />}
          </Field>
          <Field label="Ağırlıq" error={errors.weight}>
            {(id, d) => <NumberInput id={id} aria-describedby={d} value={f.weight} onValueChange={(v) => set("weight", v)} suffix="%" min={0} />}
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Hədəf">
            {(id) => <NumberInput id={id} value={f.target} onValueChange={(v) => set("target", v)} min={0} />}
          </Field>
          <Field label="Hədəf şablonu">
            {(id) => (
              <Select id={id} value={f.template_id ?? ""} onChange={(e) => set("template_id", e.target.value ? Number(e.target.value) : null)} disabled={f.useCustom}>
                {dirTemplates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
            )}
          </Field>
        </div>
        <div className="rounded-md border border-border p-3">
          <div className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground">
            <span>Qiymətləndirmə intervalları</span>
            {f.useCustom && <span>Fərdi</span>}
          </div>
          <TargetScalePreview thresholds={preview} direction={f.direction} unit={f.unit} />
        </div>

        <div className="border-t border-border pt-4">
          <button
            type="button"
            onClick={() => setAdvanced(!advanced)}
            className="flex items-center gap-1.5 text-[13px] font-medium"
            aria-expanded={advanced}
            aria-controls="adv-settings"
          >
            <ChevronRight className={cn("size-4 transition-transform duration-150", advanced && "rotate-90")} />
            Əlavə parametrlər
          </button>
          {advanced && (
            <div id="adv-settings" className="mt-4 flex flex-col gap-5">
              <Field label="Hesablama istiqaməti">
                {(id) => (
                  <Select id={id} value={f.direction} onChange={(e) => changeDirection(e.target.value as Direction)} disabled={methodLocked}>
                    <option value="higher">Yüksək nəticə daha yaxşıdır</option>
                    <option value="lower">Aşağı nəticə daha yaxşıdır</option>
                  </Select>
                )}
              </Field>
              <Field label="Faktiki nəticənin hesablanması" hint={methodLocked ? "Hesablama metodu kataloqdan gəlir və dəyişdirilə bilməz." : undefined}>
                {(id, d) => (
                  <Select id={id} aria-describedby={d} value={f.method} onChange={(e) => set("method", e.target.value as MethodCode)} disabled={methodLocked}>
                    {(methodLocked ? METHOD_OPTIONS : METHOD_OPTIONS.filter((m) => CUSTOM_METHODS.includes(m.value as MethodCode))).map((m) => (
                      <option key={m.value} value={m.value}>{m.label}</option>
                    ))}
                  </Select>
                )}
              </Field>
              {!methodLocked && f.method !== "direct" && (
                <div className="flex flex-col gap-2">
                  <div className="text-[13px] font-medium">Input sahələri</div>
                  {f.input_fields.map((fld, i) => (
                    <div key={fld.key} className="flex items-center gap-2">
                      <span className="grid size-9 shrink-0 place-items-center rounded-md bg-muted font-mono text-xs" aria-hidden>{fld.key}</span>
                      <Input
                        value={fld.label}
                        onChange={(e) => set("input_fields", f.input_fields.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                        placeholder={`Sahənin adı (${fld.key})`}
                        aria-label={`Input sahəsi ${fld.key}`}
                      />
                      {f.method === "weighted_sum" && (
                        <div className="w-24 shrink-0">
                          <NumberInput
                            value={fld.coef ?? 1}
                            onValueChange={(v) => set("input_fields", f.input_fields.map((x, j) => (j === i ? { ...x, coef: v ?? 1 } : x)))}
                            aria-label={`${fld.key} əmsalı`}
                            suffix="×"
                          />
                        </div>
                      )}
                      <Button variant="muted" size="icon" onClick={() => set("input_fields", f.input_fields.filter((_, j) => j !== i))} aria-label={`${fld.key} sahəsini sil`} disabled={f.input_fields.length <= 1}>
                        <Trash2 />
                      </Button>
                    </div>
                  ))}
                  {errors.fields && <p className="text-xs text-destructive" role="alert">{errors.fields}</p>}
                  {f.input_fields.length < 8 && (
                    <Button
                      variant="ghost" size="sm" className="self-start"
                      onClick={() => {
                        const used = new Set(f.input_fields.map((x) => x.key));
                        const key = [...LETTERS].find((l) => !used.has(l)) ?? `x${f.input_fields.length}`;
                        set("input_fields", [...f.input_fields, { key, label: "", ...(f.method === "weighted_sum" ? { coef: 1 } : {}) }]);
                      }}
                    >
                      <Plus />Sahə əlavə et
                    </Button>
                  )}
                </div>
              )}
              {!methodLocked && f.method === "formula" && (
                <Field label="Formula" error={errors.formula} hint="Sahə kodlarından, + − × / və min, max, abs, round funksiyalarından istifadə edin. Məs.: a / b * 100">
                  {(id, d) => <Input id={id} aria-describedby={d} aria-invalid={!!errors.formula} value={f.formula} onChange={(e) => set("formula", e.target.value)} className="font-mono" placeholder="a / b * 100" />}
                </Field>
              )}
              <Field label="Kateqoriya" optional>
                {(id) => (
                  <Select id={id} value={f.category_id ?? ""} onChange={(e) => set("category_id", e.target.value ? Number(e.target.value) : null)}>
                    <option value="">—</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </Select>
                )}
              </Field>
              <div className="flex flex-col gap-2">
                <label className="flex items-center gap-2 text-[13px] font-medium">
                  <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={f.useCustom} onChange={(e) => {
                    const on = e.target.checked;
                    const seed = tpl && f.target ? absoluteThresholds(f.target, tpl.thresholds) : f.thresholds;
                    setF((x) => ({ ...x, useCustom: on, thresholds: on && x.thresholds.every((t) => t == null) ? seed : x.thresholds }));
                  }} />
                  Fərdi qiymətləndirmə intervalları
                </label>
                {f.useCustom && <ThresholdInputs value={f.thresholds} direction={f.direction} onChange={(t) => set("thresholds", t)} error={errors.thresholds} unit={f.unit} />}
              </div>
              <Field label="Qeydlər" optional>
                {(id) => <Textarea id={id} value={f.notes} onChange={(e) => set("notes", e.target.value)} rows={3} />}
              </Field>
            </div>
          )}
        </div>
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </Drawer>
  );
}

function ThresholdInputs({ value, direction, onChange, error, unit }: {
  value: (number | null)[]; direction: Direction; onChange: (v: (number | null)[]) => void; error?: string; unit?: string;
}) {
  const labels = direction === "higher"
    ? ["2 bal — minimum", "3 bal — minimum", "4 bal — minimum", "5 bal — minimum"]
    : ["2 bal — maksimum", "3 bal — maksimum", "4 bal — maksimum", "5 bal — maksimum"];
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-3">
        {labels.map((l, i) => (
          <Field key={l} label={<span className="font-normal text-muted-foreground">{l}</span>}>
            {(id) => (
              <NumberInput id={id} value={value[i]} onValueChange={(v) => onChange(value.map((x, j) => (j === i ? v : x)))}
                suffix={unit === "%" ? "%" : undefined} aria-invalid={!!error} />
            )}
          </Field>
        ))}
      </div>
      <p className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")} role={error ? "alert" : undefined}>
        {error ?? (direction === "higher" ? "Nəticə göstərilən dəyərə bərabər və ya ondan çox olduqda müvafiq bal verilir." : "Nəticə göstərilən dəyərə bərabər və ya ondan az olduqda müvafiq bal verilir.")}
      </p>
    </div>
  );
}

/* ───────────────────────── Intervals drawer ───────────────────────── */

export function IntervalsDrawer({
  item, result, templates, readonly, onClose, onApply,
}: {
  item: CalcItem | null;
  result: ItemResult | null;
  templates: TargetTemplate[];
  readonly: boolean;
  onClose: () => void;
  onApply: (custom: number[] | null) => void;
}) {
  const [vals, setVals] = useState<(number | null)[]>([null, null, null, null]);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (item) { setVals(result?.thresholds ?? [null, null, null, null]); setErr(null); }
  }, [item, result?.thresholds]);
  if (!item) return null;
  const tpl = templates.find((t) => t.id === item.template_id);
  const live = validateThresholds(vals, item.direction) ? null : (vals as number[]);

  return (
    <Drawer
      open={!!item}
      onOpenChange={(o) => !o && onClose()}
      width="sm"
      title="Qiymətləndirmə intervalları"
      description={item.name}
      footer={readonly ? <Button onClick={onClose}>Bağla</Button> : (
        <>
          {item.custom_thresholds && <Button variant="ghost" className="mr-auto" onClick={() => { onApply(null); onClose(); }}>Şablona qaytar</Button>}
          <Button variant="ghost" onClick={onClose}>Ləğv et</Button>
          <Button variant="primary" onClick={() => {
            const e = validateThresholds(vals, item.direction);
            if (e) { setErr(e); return; }
            onApply(vals as number[]);
            onClose();
          }}>Tətbiq et</Button>
        </>
      )}
    >
      <div className="flex flex-col gap-5 p-5">
        <div className="text-[13px] text-muted-foreground">
          {item.custom_thresholds ? "Bu KPI üçün fərdi intervallar tətbiq olunub. Dəyişikliklər orijinal şablona təsir etmir." : (
            <>Şablon: <span className="font-medium text-foreground">{tpl?.name ?? "—"}</span>. Burada etdiyiniz dəyişikliklər yalnız bu KPI-ya aiddir.</>
          )}
        </div>
        <div className="rounded-md border border-border p-2">
          <TargetScalePreview thresholds={live ?? result?.thresholds ?? null} direction={item.direction} unit={item.unit} activeScore={result?.score} />
        </div>
        {!readonly && (
          <div>
            <div className="mb-3 text-[13px] font-medium">Fərdi intervallar</div>
            <ThresholdInputs value={vals} direction={item.direction} onChange={(v) => { setVals(v); setErr(null); }} error={err ?? undefined} unit={item.unit} />
          </div>
        )}
      </div>
    </Drawer>
  );
}

/* ───────────────────────── Details drawer ───────────────────────── */

export function DetailsDrawer({
  item, result, templates, sci, onClose,
}: { item: CalcItem | null; result: ItemResult | null; templates: TargetTemplate[]; sci: ScientificContext; onClose: () => void }) {
  if (!item || !result) return null;
  const tpl = templates.find((t) => t.id === item.template_id);
  const method = METHOD_OPTIONS.find((m) => m.value === item.method)?.label;
  const rows: [string, React.ReactNode][] = [
    ["Hesablama metodu", method],
    ...(item.method === "formula" && item.formula ? [["Formula", <code key="f" className="font-mono text-xs">{item.formula}</code>] as [string, React.ReactNode]] : []),
    ...item.input_fields.map((f) => [f.label + (f.coef != null && item.method === "weighted_sum" ? ` (× ${f.coef})` : ""), fmt(item.values[f.key] ?? null)] as [string, React.ReactNode]),
    ...(item.method === "scientific" ? item.entries.filter((e) => e.count).map((e) => [
      `${sci.activities.find((a) => a.code === e.activity)?.name ?? e.activity} × ${e.count}`,
      `${fmt(scientificPoints(e, sci))} bal`,
    ] as [string, React.ReactNode]) : []),
    ["Faktiki nəticə", <span key="a" className="font-medium">{fmt(result.actual)} {item.unit}</span>],
    ["Hədəf", `${fmt(item.target)} ${item.unit}`],
    ["İstiqamət", item.direction === "higher" ? "Yüksək nəticə daha yaxşıdır" : "Aşağı nəticə daha yaxşıdır"],
    ["Hədəf şablonu", item.custom_thresholds ? "Fərdi intervallar" : tpl?.name ?? "—"],
  ];
  return (
    <Drawer open onOpenChange={(o) => !o && onClose()} width="sm" title="Hesablama detalları" description={item.name} footer={<Button onClick={onClose}>Bağla</Button>}>
      <div className="flex flex-col gap-5 p-5">
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-[13px]">
          {rows.map(([k, v], i) => (
            <div key={i} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="num text-right">{v}</dd>
            </div>
          ))}
        </dl>
        <div>
          <div className="mb-2 text-xs font-medium text-muted-foreground">Qiymətləndirmə intervalları</div>
          <div className="rounded-md border border-border p-2">
            <TargetScalePreview thresholds={result.thresholds} direction={item.direction} unit={item.unit} activeScore={result.score} />
          </div>
        </div>
        <div className="rounded-md bg-muted p-3 text-[13px]">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Qiymət</span>
            <ScorePill score={result.score} />
          </div>
          <div className="mt-2 flex items-center justify-between">
            <span className="text-muted-foreground">Çəkili bal</span>
            <span className="num font-medium">
              {result.weighted != null ? `${result.score} × ${fmt(item.weight)}% = ${fmtFixed(result.weighted)}` : "—"}
            </span>
          </div>
        </div>
        {item.notes && <p className="whitespace-pre-wrap text-[13px] text-muted-foreground">{item.notes}</p>}
      </div>
    </Drawer>
  );
}

/* ───────────────────────── Scientific calculator ───────────────────────── */

export function ScientificKpiCalculator({
  item, sci, templates, readonly, onClose, onApply,
}: {
  item: CalcItem | null;
  sci: ScientificContext;
  templates: TargetTemplate[];
  readonly: boolean;
  onClose: () => void;
  onApply: (entries: ScientificEntry[]) => void;
}) {
  const [entries, setEntries] = useState<ScientificEntry[]>([]);
  useEffect(() => {
    if (item) setEntries(item.entries.length ? item.entries : [{ activity: sci.activities[0]?.code ?? "", count: null, authorship: sci.authorship[0]?.code ?? "" }]);
  }, [item, sci]);
  if (!item) return null;
  const total = computeActual({ ...item, entries }, sci);
  const preview = evaluateItem({ ...item, entries }, templates, sci);
  const setE = (i: number, p: Partial<ScientificEntry>) => setEntries((es) => es.map((e, j) => (j === i ? { ...e, ...p } : e)));

  return (
    <Drawer
      open
      onOpenChange={(o) => !o && onClose()}
      width="xl"
      title="Elmi-texniki fəaliyyət kalkulyatoru"
      description="Fəaliyyət növünü, sayını və müəllifliyi seçin. Nəticə avtomatik cədvələ ötürüləcək."
      footer={
        <>
          <div className="mr-auto text-[13px]">
            <span className="text-muted-foreground">Ümumi bal: </span>
            <span className="num text-base font-semibold">{total != null ? fmt(total) : "—"}</span>
            {preview.score != null && <span className="ml-3 text-muted-foreground">Qiymət: <span className="font-medium text-foreground">{preview.score}</span></span>}
          </div>
          {readonly ? <Button onClick={onClose}>Bağla</Button> : (
            <>
              <Button variant="ghost" onClick={onClose}>Ləğv et</Button>
              <Button variant="primary" onClick={() => { onApply(entries.filter((e) => e.count != null && e.count > 0)); onClose(); }}>Nəticəni tətbiq et</Button>
            </>
          )}
        </>
      }
    >
      <div className="p-5">
        <div className="hidden grid-cols-[1fr_80px_190px_64px_36px] gap-2 pb-2 text-xs font-medium text-muted-foreground sm:grid">
          <span>Fəaliyyət növü</span><span className="text-right">Say</span><span>Müəlliflik</span><span className="text-right">Bal</span><span />
        </div>
        <ul className="flex flex-col gap-3 sm:gap-2">
          {entries.map((e, i) => (
            <li key={i} className="grid grid-cols-[1fr_88px] gap-2 rounded-md border border-border p-3 sm:grid-cols-[1fr_80px_190px_64px_36px] sm:items-center sm:border-0 sm:p-0">
              <Select value={e.activity} onChange={(ev) => setE(i, { activity: ev.target.value })} disabled={readonly} aria-label="Fəaliyyət növü">
                {sci.activities.map((a) => <option key={a.code} value={a.code}>{a.name} · {fmt(a.value)} bal</option>)}
              </Select>
              <NumberInput value={e.count} onValueChange={(v) => setE(i, { count: v })} min={0} disabled={readonly} aria-label="Say" placeholder="0" />
              <Select value={e.authorship} onChange={(ev) => setE(i, { authorship: ev.target.value })} disabled={readonly} aria-label="Müəlliflik">
                {sci.authorship.map((a) => <option key={a.code} value={a.code}>{a.name} · × {fmt(a.value)}</option>)}
              </Select>
              <div className="num flex items-center justify-between text-sm font-medium sm:block sm:text-right">
                <span className="text-xs font-normal text-muted-foreground sm:hidden">Bal</span>
                {fmt(scientificPoints(e, sci))}
              </div>
              {!readonly && (
                <Button variant="muted" size="icon" onClick={() => setEntries((es) => es.filter((_, j) => j !== i))} aria-label="Sətri sil" className="justify-self-end">
                  <Trash2 />
                </Button>
              )}
            </li>
          ))}
        </ul>
        {!readonly && (
          <Button variant="ghost" size="sm" className="mt-3" onClick={() => setEntries((es) => [...es, { activity: sci.activities[0]?.code ?? "", count: null, authorship: sci.authorship[0]?.code ?? "" }])}>
            <Plus />Fəaliyyət əlavə et
          </Button>
        )}
        <p className="mt-6 text-xs text-muted-foreground">Bal = baza bal × say × müəlliflik əmsalı. Baza ballar və əmsallar administrator tərəfindən təyin olunur.</p>
      </div>
    </Drawer>
  );
}

/* ───────────────────────── Dynamic (method-based) calculator ───────────────────────── */

export function DynamicKpiCalculator({
  item, templates, readonly, onClose, onApply,
}: {
  item: CalcItem | null;
  templates: TargetTemplate[];
  readonly: boolean;
  onClose: () => void;
  onApply: (values: Record<string, number | null>) => void;
}) {
  const [values, setValues] = useState<Record<string, number | null>>({});
  useEffect(() => { if (item) setValues(item.values ?? {}); }, [item]);
  if (!item) return null;
  const fields = item.input_fields.length ? item.input_fields : item.method === "ratio"
    ? [{ key: "numerator", label: "İcra olunan" }, { key: "denominator", label: "Planlaşdırılan" }] : [];
  const draft = { ...item, input_fields: fields, values };
  const actual = computeActual(draft);
  const preview = evaluateItem(draft, templates);
  const explain = {
    ratio: `${fields[0]?.label} / ${fields[1]?.label} × 100`,
    sum: fields.map((f) => f.label).join(" + "),
    weighted_sum: fields.map((f) => `${f.label} × ${f.coef ?? 1}`).join(" + "),
    formula: item.formula ?? "",
  }[item.method as "ratio" | "sum" | "weighted_sum" | "formula"];

  return (
    <Drawer
      open
      onOpenChange={(o) => !o && onClose()}
      width="sm"
      title="Ətraflı hesabla"
      description={item.name}
      footer={readonly ? <Button onClick={onClose}>Bağla</Button> : (
        <>
          <Button variant="ghost" onClick={onClose}>Ləğv et</Button>
          <Button variant="primary" onClick={() => { onApply(values); onClose(); }}>Nəticəni tətbiq et</Button>
        </>
      )}
    >
      <div className="flex flex-col gap-4 p-5">
        {fields.map((f, i) => (
          <Field key={f.key} label={f.label + (item.method === "weighted_sum" ? ` (× ${f.coef ?? 1})` : "")}>
            {(id) => <NumberInput id={id} value={values[f.key] ?? null} onValueChange={(v) => setValues((x) => ({ ...x, [f.key]: v }))} disabled={readonly} autoFocus={i === 0} />}
          </Field>
        ))}
        <div className="rounded-md bg-muted p-3 text-[13px]">
          <div className="text-xs text-muted-foreground">{item.method === "formula" ? <code className="font-mono">{explain}</code> : explain}</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-muted-foreground">Faktiki nəticə</span>
            <span className="num text-lg font-semibold">{actual != null ? `${fmt(actual)}${item.unit === "%" ? "%" : ` ${item.unit}`}` : "—"}</span>
          </div>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-muted-foreground">Qiymət</span>
            <ScorePill score={preview.score} />
          </div>
        </div>
      </div>
    </Drawer>
  );
}
