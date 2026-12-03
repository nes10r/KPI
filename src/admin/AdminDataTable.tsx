import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Columns3, Download, MoreHorizontal, Search, Trash2, Upload, X,
} from "lucide-react";
import { cn, norm, useDebounced } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Menu, MenuCheckboxItem, MenuContent, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import { Checkbox, PageHeader, Skeleton } from "@/components/ui/misc";

export interface Column<T> {
  key: string;
  header: string;
  render?: (row: T) => ReactNode;
  /** value used for search/sort; defaults to row[key] */
  value?: (row: T) => string | number | null | undefined;
  align?: "left" | "right";
  width?: string;
  /** hidden by default; user can enable */
  optional?: boolean;
  sortable?: boolean;
}

export interface FilterDef<T> {
  key: string;
  label: string;
  options: { value: string; label: string }[];
  match: (row: T, value: string) => boolean;
}

export interface RowAction<T> {
  label: string;
  icon?: ReactNode;
  onSelect: (row: T) => void;
  destructive?: boolean;
  hidden?: (row: T) => boolean;
}

export function AdminDataTable<T extends { id: number | string }>({
  title, description, rows, columns, filters = [], primaryAction, toolbarExtra, rowActions = [], onRowClick,
  onBulkDelete, onImport, onExport, storageKey, loading, error, emptyText = "Hələ qeyd yoxdur.", pageSize = 20,
}: {
  title: string;
  description?: string;
  rows: T[] | null;
  columns: Column<T>[];
  filters?: FilterDef<T>[];
  primaryAction?: ReactNode;
  toolbarExtra?: ReactNode;
  rowActions?: RowAction<T>[];
  onRowClick?: (row: T) => void;
  onBulkDelete?: (rows: T[]) => void;
  onImport?: (file: File) => void;
  onExport?: () => void;
  storageKey: string;
  loading?: boolean;
  error?: string | null;
  emptyText?: string;
  pageSize?: number;
}) {
  const [q, setQ] = useState("");
  const dq = useDebounced(q, 200);
  const [fv, setFv] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Set<T["id"]>>(new Set());
  const fileRef = useRef<HTMLInputElement>(null);
  const [hidden, setHidden] = useState<string[]>(() => {
    try { const s = localStorage.getItem(`kpi-cols-${storageKey}`); if (s) return JSON.parse(s); } catch { /* ignore */ }
    return columns.filter((c) => c.optional).map((c) => c.key);
  });
  useEffect(() => { localStorage.setItem(`kpi-cols-${storageKey}`, JSON.stringify(hidden)); }, [hidden, storageKey]);
  useEffect(() => { setPage(0); }, [dq, fv]);
  useEffect(() => { setSelected(new Set()); }, [rows]);

  const visibleCols = columns.filter((c) => !hidden.includes(c.key));
  const val = (c: Column<T>, r: T) => (c.value ? c.value(r) : (r as Record<string, unknown>)[c.key]) as string | number | null | undefined;

  const filtered = useMemo(() => {
    if (!rows) return [];
    const nq = norm(dq.trim());
    let out = rows.filter((r) => {
      for (const f of filters) if (fv[f.key] && !f.match(r, fv[f.key])) return false;
      if (!nq) return true;
      return columns.some((c) => { const v = val(c, r); return v != null && norm(String(v)).includes(nq); });
    });
    if (sort) {
      const c = columns.find((x) => x.key === sort.key)!;
      out = [...out].sort((a, b) => {
        const va = val(c, a), vb = val(c, b);
        if (va == null) return 1;
        if (vb == null) return -1;
        return (typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "az")) * sort.dir;
      });
    }
    return out;
  }, [rows, dq, fv, sort, columns, filters]); // eslint-disable-line react-hooks/exhaustive-deps

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageRows = filtered.slice(page * pageSize, page * pageSize + pageSize);
  const allOnPage = pageRows.length > 0 && pageRows.every((r) => selected.has(r.id));
  const someOnPage = pageRows.some((r) => selected.has(r.id));
  const activeFilters = Object.values(fv).filter(Boolean).length + (dq ? 1 : 0);

  const toggleSort = (k: string) => setSort((s) => (s?.key !== k ? { key: k, dir: 1 } : s.dir === 1 ? { key: k, dir: -1 } : null));

  return (
    <div>
      <PageHeader title={title} description={description} actions={primaryAction} />

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Axtar..." className="pl-9" aria-label={`${title}: axtar`} type="search" />
        </div>
        {filters.map((f) => (
          <div key={f.key} className="w-full sm:w-auto sm:min-w-[160px]">
            <Select value={fv[f.key] ?? ""} onChange={(e) => setFv({ ...fv, [f.key]: e.target.value })} aria-label={f.label}>
              <option value="">{f.label}: hamısı</option>
              {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </div>
        ))}
        {activeFilters > 0 && (
          <Button variant="ghost" size="sm" onClick={() => { setQ(""); setFv({}); }}><X />Təmizlə</Button>
        )}
        {toolbarExtra}
        <div className="ml-auto flex items-center gap-1">
          {onImport && (
            <>
              <input ref={fileRef} type="file" accept=".xlsx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onImport(f); e.target.value = ""; }} />
              <Button variant="ghost" size="sm" onClick={() => fileRef.current?.click()}><Upload />İmport</Button>
            </>
          )}
          {onExport && <Button variant="ghost" size="sm" onClick={onExport}><Download />Eksport</Button>}
          <Menu>
            <MenuTrigger asChild><Button variant="ghost" size="sm" aria-label="Sütunlar"><Columns3 /><span className="hidden sm:inline">Sütunlar</span></Button></MenuTrigger>
            <MenuContent className="w-56">
              <MenuLabel>Görünən sütunlar</MenuLabel>
              {columns.map((c) => (
                <MenuCheckboxItem
                  key={c.key}
                  checked={!hidden.includes(c.key)}
                  onCheckedChange={(on) => setHidden(on ? hidden.filter((h) => h !== c.key) : [...hidden, c.key])}
                  disabled={!hidden.includes(c.key) && visibleCols.length === 1}
                >
                  {c.header}
                </MenuCheckboxItem>
              ))}
            </MenuContent>
          </Menu>
        </div>
      </div>

      {selected.size > 0 && (
        <div className="mt-3 flex items-center gap-3 rounded-md border border-border bg-surface-2 px-3 py-1.5 text-[13px]" role="status">
          <span className="num font-medium">{selected.size} seçilib</span>
          {onBulkDelete && (
            <Button variant="destructive-ghost" size="sm" onClick={() => onBulkDelete((rows ?? []).filter((r) => selected.has(r.id)))}><Trash2 />Sil</Button>
          )}
          <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setSelected(new Set())}>Seçimi ləğv et</Button>
        </div>
      )}

      <div className="mt-3 overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              {onBulkDelete && (
                <th className="w-10 pl-4">
                  <Checkbox
                    checked={allOnPage ? true : someOnPage ? "indeterminate" : false}
                    onCheckedChange={() => {
                      const s = new Set(selected);
                      if (allOnPage) pageRows.forEach((r) => s.delete(r.id)); else pageRows.forEach((r) => s.add(r.id));
                      setSelected(s);
                    }}
                    aria-label="Səhifədəki bütün sətirləri seç"
                  />
                </th>
              )}
              {visibleCols.map((c, i) => (
                <th key={c.key} scope="col" className={cn("h-10 px-3 font-medium", i === 0 && !onBulkDelete && "pl-4", c.align === "right" && "text-right", c.width)}
                  aria-sort={sort?.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
                  {c.sortable === false ? c.header : (
                    <button onClick={() => toggleSort(c.key)} className={cn("inline-flex items-center gap-1 rounded hover:text-foreground", c.align === "right" && "flex-row-reverse")}>
                      {c.header}
                      {sort?.key === c.key ? (sort.dir === 1 ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />) : <ArrowUpDown className="size-3.5 opacity-40" />}
                    </button>
                  )}
                </th>
              ))}
              {rowActions.length > 0 && <th className="w-12 pr-3"><span className="sr-only">Əməliyyatlar</span></th>}
            </tr>
          </thead>
          <tbody>
            {loading || !rows ? (
              Array.from({ length: 5 }, (_, i) => (
                <tr key={i} className="h-12 border-b border-border last:border-0">
                  <td colSpan={visibleCols.length + 2} className="px-4"><Skeleton className="h-4 w-full" /></td>
                </tr>
              ))
            ) : error ? (
              <tr><td colSpan={visibleCols.length + 2} className="px-4 py-10 text-center text-sm text-destructive">{error}</td></tr>
            ) : pageRows.length === 0 ? (
              <tr><td colSpan={visibleCols.length + 2} className="px-4 py-12 text-center text-sm text-muted-foreground">{activeFilters ? "Filtrə uyğun nəticə tapılmadı." : emptyText}</td></tr>
            ) : (
              pageRows.map((r) => (
                <tr
                  key={r.id}
                  className={cn("h-12 border-b border-border last:border-0 hover:bg-surface-2", selected.has(r.id) && "bg-surface-2", onRowClick && "cursor-pointer")}
                  onClick={onRowClick ? (e) => { if (!(e.target as HTMLElement).closest("button,a,input,[role=checkbox],[role=menuitem]")) onRowClick(r); } : undefined}
                >
                  {onBulkDelete && (
                    <td className="pl-4">
                      <Checkbox
                        checked={selected.has(r.id)}
                        onCheckedChange={(on) => { const s = new Set(selected); if (on) s.add(r.id); else s.delete(r.id); setSelected(s); }}
                        aria-label="Sətri seç"
                      />
                    </td>
                  )}
                  {visibleCols.map((c, i) => (
                    <td key={c.key} className={cn("px-3 py-2", i === 0 && !onBulkDelete && "pl-4", c.align === "right" && "num text-right")}>
                      {c.render ? c.render(r) : (val(c, r) ?? <span className="text-muted-foreground">—</span>)}
                    </td>
                  ))}
                  {rowActions.length > 0 && (
                    <td className="pr-3 text-right">
                      <Menu>
                        <MenuTrigger asChild><Button variant="muted" size="icon-sm" aria-label="Əməliyyatlar"><MoreHorizontal /></Button></MenuTrigger>
                        <MenuContent className="w-48">
                          {rowActions.filter((a) => !a.hidden?.(r)).map((a) => (
                            <MenuItemAction key={a.label} a={a} row={r} />
                          ))}
                        </MenuContent>
                      </Menu>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex items-center justify-between text-[13px] text-muted-foreground">
        <span className="num">{filtered.length} qeyd</span>
        {pages > 1 && (
          <div className="flex items-center gap-2">
            <span className="num">{page + 1} / {pages}</span>
            <Button variant="secondary" size="icon-sm" onClick={() => setPage(page - 1)} disabled={page === 0} aria-label="Əvvəlki səhifə"><ChevronLeft /></Button>
            <Button variant="secondary" size="icon-sm" onClick={() => setPage(page + 1)} disabled={page >= pages - 1} aria-label="Növbəti səhifə"><ChevronRight /></Button>
          </div>
        )}
      </div>
    </div>
  );
}

function MenuItemAction<T>({ a, row }: { a: RowAction<T>; row: T }) {
  return <MenuItem icon={a.icon} destructive={a.destructive} onSelect={() => a.onSelect(row)}>{a.label}</MenuItem>;
}
