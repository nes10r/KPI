import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { getEntity, type EntityDef, type EntityField, type Option } from "@shared/admin-schema";
import { api, download } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useBootstrap } from "@/lib/bootstrap";
import { fmtDate } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, Drawer } from "@/components/ui/overlay";
import { Field, Input, NumberInput, Select, Textarea } from "@/components/ui/input";
import { Badge, Checkbox, Switch } from "@/components/ui/misc";
import { AdminDataTable, type Column, type FilterDef } from "./AdminDataTable";
import { TargetScalePreview } from "../employee/TargetTemplate";

type Row = Record<string, any> & { id: number };

export function useOptions(def: EntityDef | undefined) {
  const [opts, setOpts] = useState<Record<string, Option[]>>({});
  const load = useCallback(() => {
    if (!def) return;
    const sources = [...new Set(def.fields.filter((f) => f.source).map((f) => f.source!))];
    Promise.all(sources.map((s) => api.get<Option[]>(`/api/admin/options/${s}`).then((o) => [s, o] as const)))
      .then((pairs) => setOpts(Object.fromEntries(pairs)))
      .catch(() => {});
  }, [def]);
  useEffect(load, [load]);
  return { opts, reload: load };
}

function optionsOf(f: EntityField, opts: Record<string, Option[]>): Option[] {
  return f.options ?? (f.source ? opts[f.source] ?? [] : []);
}

export function renderCell(f: EntityField, v: any, opts: Record<string, Option[]>) {
  if (v == null || v === "") return <span className="text-muted-foreground">—</span>;
  switch (f.type) {
    case "boolean": return v ? <Badge tone="success">Bəli</Badge> : <Badge>Xeyr</Badge>;
    case "select": return optionsOf(f, opts).find((o) => String(o.value) === String(v))?.label ?? String(v);
    case "multiselect": return Array.isArray(v) && v.length ? <span className="num">{v.length} seçilib</span> : <span className="text-muted-foreground">—</span>;
    case "thresholds": return Array.isArray(v) ? <span className="num text-muted-foreground">{v.map((x: number) => `${Math.round(x * 100)}%`).join(" · ")}</span> : "—";
    case "date": return <span className="text-muted-foreground">{fmtDate(v)}</span>;
    default: return String(v);
  }
}

/* ───────── Generic drawer form ───────── */

export function EntityForm({
  def, open, onOpenChange, editing, opts, onSaved,
}: {
  def: EntityDef; open: boolean; onOpenChange: (o: boolean) => void; editing: Row | null; opts: Record<string, Option[]>; onSaved: () => void;
}) {
  const fields = def.fields.filter((f) => !f.formHidden);
  const [v, setV] = useState<Record<string, any>>({});
  const [err, setErr] = useState<string | null>(null);
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErr(null);
    setFieldErr({});
    const init: Record<string, any> = {};
    for (const f of def.fields) init[f.key] = editing ? editing[f.key] : f.defaultValue ?? (f.type === "multiselect" ? [] : f.type === "boolean" ? 0 : "");
    if (def.key === "users") init.password = "";
    setV(init);
  }, [open, editing, def]);

  async function save() {
    const fe: Record<string, string> = {};
    for (const f of fields) {
      if (f.required && (v[f.key] === "" || v[f.key] == null) && !(f.type === "password" && editing)) fe[f.key] = `"${f.label}" tələb olunur.`;
    }
    if (def.key === "users" && !editing && !v.password) fe.password = "Şifrə tələb olunur.";
    setFieldErr(fe);
    if (Object.keys(fe).length) return;
    setBusy(true);
    setErr(null);
    try {
      const body = { ...v };
      for (const f of def.fields) if (f.createOnly && editing) delete body[f.key];
      if (editing) await api.put(`/api/admin/entities/${def.key}/${editing.id}`, body);
      else await api.post(`/api/admin/entities/${def.key}`, body);
      toast.success(editing ? "Dəyişikliklər saxlanıldı." : `${def.singular} əlavə edildi.`);
      onSaved();
      onOpenChange(false);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? `${def.singular}: redaktə` : `Yeni ${def.singular.toLocaleLowerCase("az")}`}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Ləğv et</Button>
          <Button variant="primary" onClick={save} loading={busy}>{editing ? "Yadda saxla" : "Əlavə et"}</Button>
        </>
      }
    >
      <form className="flex flex-col gap-5 p-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
        {fields.map((f) => (
          <FormField key={f.key} f={f} value={v[f.key]} onChange={(x) => setV((s) => ({ ...s, [f.key]: x }))} opts={opts}
            disabled={!!(f.createOnly && editing)} error={fieldErr[f.key]} direction={v.direction} />
        ))}
        {err && <p className="rounded-md bg-destructive-soft px-3 py-2 text-[13px] text-destructive" role="alert">{err}</p>}
        <button type="submit" hidden />
      </form>
    </Drawer>
  );
}

export function FormField({ f, value, onChange, opts, disabled, error, direction }: {
  f: EntityField; value: any; onChange: (v: any) => void; opts: Record<string, Option[]>; disabled?: boolean; error?: string; direction?: string;
}) {
  if (f.type === "boolean") {
    return (
      <label className="flex items-center justify-between gap-4 text-[13px] font-medium">
        {f.label}
        <Switch checked={!!value} onCheckedChange={(c) => onChange(c ? 1 : 0)} disabled={disabled} />
      </label>
    );
  }
  if (f.type === "thresholds") {
    const t: (number | null)[] = Array.isArray(value) ? value : [null, null, null, null];
    const ok = t.every((x) => x != null);
    return (
      <Field label={f.label} hint={f.hint} error={error}>
        {() => (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-4 gap-2">
              {[2, 3, 4, 5].map((s, i) => (
                <div key={s}>
                  <div className="mb-1 text-xs text-muted-foreground">{s} bal</div>
                  <NumberInput value={t[i] != null ? Math.round((t[i] as number) * 1000) / 10 : null} suffix="%"
                    onValueChange={(n) => onChange(t.map((x, j) => (j === i ? (n == null ? null : n / 100) : x)))}
                    aria-label={`${s} bal üçün hədd (%)`} />
                </div>
              ))}
            </div>
            <div className="rounded-md border border-border p-2">
              <div className="mb-1 px-2 text-xs text-muted-foreground">Önizləmə (hədəfə nisbətdə)</div>
              <TargetScalePreview thresholds={ok ? (t as number[]) : null} asRatio direction={direction === "lower" ? "lower" : "higher"} />
            </div>
          </div>
        )}
      </Field>
    );
  }
  if (f.type === "multiselect") {
    const arr: any[] = Array.isArray(value) ? value : [];
    const options = optionsOf(f, opts);
    return (
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-[13px] font-medium">{f.label}</legend>
        <div className="max-h-52 overflow-y-auto rounded-md border border-border p-1">
          {options.map((o) => (
            <label key={o.value} className="flex h-8 cursor-pointer items-center gap-2.5 rounded px-2 text-[13px] hover:bg-hover">
              <Checkbox checked={arr.includes(o.value)} onCheckedChange={(c) => onChange(c ? [...arr, o.value] : arr.filter((x) => x !== o.value))} />
              {o.label}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }
  return (
    <Field label={f.label} required={f.required} hint={f.hint} error={error}>
      {(id, d) => {
        const common = { id, "aria-describedby": d, "aria-invalid": !!error || undefined, disabled };
        switch (f.type) {
          case "textarea": return <Textarea {...common} value={value ?? ""} onChange={(e) => onChange(e.target.value)} rows={3} />;
          case "number": return <NumberInput {...common} value={value === "" ? null : value ?? null} onValueChange={onChange} className="text-left" />;
          case "password": return <Input {...common} type="password" autoComplete="new-password" value={value ?? ""} onChange={(e) => onChange(e.target.value)} />;
          case "select": return (
            <Select {...common} value={value ?? ""} onChange={(e) => onChange(e.target.value)}>
              {!f.required && <option value="">—</option>}
              {optionsOf(f, opts).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          );
          default: return <Input {...common} value={value ?? ""} onChange={(e) => onChange(e.target.value)} placeholder={f.placeholder} />;
        }
      }}
    </Field>
  );
}

/* ───────── Page ───────── */

export function EntityPage() {
  const { entity = "" } = useParams();
  const def = getEntity(entity);
  const nav = useNavigate();
  const { me } = useAuth();
  const { reload: reloadBoot } = useBootstrap();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [confirm, setConfirm] = useState<Row[] | null>(null);
  const { opts, reload: reloadOpts } = useOptions(def);

  const load = useCallback(() => {
    if (!def) return;
    setRows(null);
    api.get<Row[]>(`/api/admin/entities/${def.key}`).then((r) => { setRows(r); setError(null); }).catch((e) => { setError(e.message); setRows([]); });
  }, [def]);
  useEffect(load, [load]);

  const afterChange = useCallback(() => {
    load();
    reloadOpts();
    if (def && ["target-templates", "categories", "years", "coefficients"].includes(def.key)) reloadBoot();
  }, [load, reloadOpts, reloadBoot, def]);

  const columns = useMemo<Column<Row>[]>(() => (def ? def.fields.filter((f) => !f.tableHidden && f.type !== "password").map((f) => ({
    key: f.key,
    header: f.label,
    optional: f.tableOptional,
    align: f.type === "number" ? "right" as const : undefined,
    render: (r: Row) => renderCell(f, r[f.key], opts),
    value: (r: Row) => {
      const v = r[f.key];
      if (f.type === "select") return optionsOf(f, opts).find((o) => String(o.value) === String(v))?.label ?? v;
      if (f.type === "boolean") return v ? 1 : 0;
      if (Array.isArray(v)) return v.join(" ");
      return v;
    },
  })) : []), [def, opts]);

  const filters = useMemo<FilterDef<Row>[]>(() => (def ? def.fields.filter((f) => f.filter).map((f) => ({
    key: f.key,
    label: f.label,
    options: f.type === "boolean"
      ? [{ value: "1", label: "Bəli" }, { value: "0", label: "Xeyr" }]
      : f.type === "text"
        ? [...new Set((rows ?? []).map((r) => r[f.key]).filter(Boolean))].sort().map((x) => ({ value: String(x), label: String(x) }))
        : optionsOf(f, opts).map((o) => ({ value: String(o.value), label: o.label })),
    match: (r: Row, v: string) => String(f.type === "boolean" ? (r[f.key] ? 1 : 0) : r[f.key]) === v,
  })) : []), [def, opts, rows]);

  if (!def || !me?.permissions.includes(def.permission)) {
    return <p className="text-sm text-muted-foreground">Bölmə tapılmadı və ya baxmaq üçün səlahiyyətiniz yoxdur.</p>;
  }

  const isPage = def.editMode === "page";
  const openEdit = (r: Row | null) => {
    if (isPage) nav(`/admin/${def.key}/${r ? r.id : "new"}`);
    else { setEditing(r); setFormOpen(true); }
  };

  async function doDelete(list: Row[]) {
    try {
      if (list.length === 1) await api.del(`/api/admin/entities/${def!.key}/${list[0].id}`);
      else await api.post(`/api/admin/entities/${def!.key}/bulk-delete`, { ids: list.map((r) => r.id) });
      toast.success(list.length === 1 ? "Silindi." : `${list.length} qeyd silindi.`);
      afterChange();
    } catch (e) {
      toast.error("Silinmədi.", { description: (e as Error).message });
    }
    setConfirm(null);
  }

  async function doImport(file: File) {
    const fd = new FormData();
    fd.append("file", file);
    const t = toast.loading("İmport edilir...");
    try {
      const r = await api.post<{ created: number; updated: number; errors: string[] }>(`/api/admin/entities/${def!.key}/import`, fd);
      toast.dismiss(t);
      const msg = `${r.created} yeni, ${r.updated} yenilənib.`;
      if (r.errors.length) toast.warning(`İmport tamamlandı: ${msg}`, { description: r.errors.slice(0, 4).join("\n"), duration: 10000 });
      else toast.success(`İmport tamamlandı: ${msg}`);
      afterChange();
    } catch (e) {
      toast.dismiss(t);
      toast.error("İmport alınmadı.", { description: (e as Error).message });
    }
  }

  const label = (r: Row) => r.name ?? r.full_name ?? r.login ?? r.year ?? `#${r.id}`;

  return (
    <>
      <AdminDataTable<Row>
        key={def.key}
        storageKey={def.key}
        title={def.title}
        description={def.description}
        rows={rows}
        error={error}
        columns={columns}
        filters={filters}
        primaryAction={!def.readonly && <Button variant="primary" onClick={() => openEdit(null)}><Plus />Yeni {def.singular.toLocaleLowerCase("az")}</Button>}
        onRowClick={def.readonly ? undefined : (r) => openEdit(r)}
        rowActions={def.readonly ? [] : [
          { label: "Redaktə et", icon: <Pencil />, onSelect: (r) => openEdit(r) },
          ...(def.canDelete ? [{ label: "Sil", icon: <Trash2 />, destructive: true, onSelect: (r: Row) => setConfirm([r]) }] : []),
        ]}
        onBulkDelete={def.canDelete && !def.readonly ? (list) => setConfirm(list) : undefined}
        onImport={def.canImport ? doImport : undefined}
        onExport={() => download(`/api/admin/entities/${def.key}/export.xlsx`).catch((e) => toast.error(e.message))}
      />
      {!isPage && <EntityForm def={def} open={formOpen} onOpenChange={setFormOpen} editing={editing} opts={opts} onSaved={afterChange} />}
      <Dialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.length === 1 ? `"${label(confirm[0])}" silinsin?` : `${confirm?.length} qeyd silinsin?`}
        description="Bu əməliyyat geri qaytarıla bilməz."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>Ləğv et</Button>
            <Button variant="destructive" onClick={() => confirm && doDelete(confirm)}>Sil</Button>
          </>
        }
      />
    </>
  );
}

