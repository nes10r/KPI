import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Plus, Search, Star, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import type { CalcItem, CatalogItem, Category, PersonalTemplate } from "@shared/types";
import { newUid } from "@shared/engine";
import { api } from "@/lib/api";
import { cn, norm, useDebounced } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/misc";
import { Tip } from "@/components/ui/menu";

export function itemFromCatalog(c: CatalogItem): CalcItem {
  return {
    uid: newUid(), catalog_id: c.id, name: c.name, description: c.description, category_id: c.category_id, unit: c.unit,
    method: c.method, direction: c.direction, target: c.recommended_target, actual: null, weight: null,
    template_id: c.template_id, custom_thresholds: null, input_fields: c.input_fields, values: {}, entries: [],
    formula: c.formula, notes: "",
  };
}

export function itemFromPersonal(p: PersonalTemplate): CalcItem {
  return {
    uid: newUid(), catalog_id: null, name: p.name, description: p.description ?? "", category_id: p.category_id, unit: p.unit,
    method: p.method, direction: p.direction, target: p.target, actual: null, weight: null, template_id: p.template_id,
    custom_thresholds: p.custom_thresholds, input_fields: p.input_fields ?? [], values: {}, entries: [], formula: p.formula, notes: p.notes ?? "",
  };
}

export function useCatalog(enabled = true) {
  const [items, setItems] = useState<CatalogItem[] | null>(null);
  const [personal, setPersonal] = useState<PersonalTemplate[]>([]);
  const [error, setError] = useState<string | null>(null);
  const loaded = useRef(false);

  const load = useCallback(() => {
    Promise.all([api.get<CatalogItem[]>("/api/catalog"), api.get<PersonalTemplate[]>("/api/personal-templates")])
      .then(([c, p]) => { setItems(c); setPersonal(p); setError(null); loaded.current = true; })
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => { if (enabled) load(); }, [enabled, load]);

  const toggleFavorite = useCallback(async (id: number) => {
    const cur = items?.find((i) => i.id === id);
    if (!cur) return;
    const on = !cur.favorite;
    setItems((xs) => xs?.map((x) => (x.id === id ? { ...x, favorite: on } : x)) ?? xs);
    try {
      await api.post(`/api/catalog/${id}/favorite`, { favorite: on });
    } catch (e) {
      setItems((xs) => xs?.map((x) => (x.id === id ? { ...x, favorite: !on } : x)) ?? xs);
      toast.error("Sevimlilər yenilənmədi.", { description: (e as Error).message });
    }
  }, [items]);

  const removePersonal = useCallback(async (id: number) => {
    const prev = personal;
    setPersonal((p) => p.filter((x) => x.id !== id));
    try { await api.del(`/api/personal-templates/${id}`); }
    catch (e) { setPersonal(prev); toast.error("Şablon silinmədi.", { description: (e as Error).message }); }
  }, [personal]);

  return { items, personal, error, reload: load, toggleFavorite, removePersonal };
}

function CatalogRow({
  item, added, onAdd, onFavorite, readonly,
}: { item: CatalogItem; added: boolean; onAdd: () => void; onFavorite: () => void; readonly?: boolean }) {
  return (
    <li className="group flex items-start gap-3 px-5 py-3 transition-colors duration-100 hover:bg-surface-2">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium leading-5">{item.name}</div>
        {item.description && <p className="mt-0.5 line-clamp-2 text-[13px] leading-5 text-muted-foreground">{item.description}</p>}
        <div className="mt-1 text-xs text-muted-foreground">
          {[item.category_name, item.unit, item.method !== "direct" ? "Hesablama ilə" : null].filter(Boolean).join(" · ")}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Tip content={item.favorite ? "Sevimlilərdən çıxar" : "Sevimlilərə əlavə et"}>
          <Button
            variant="muted"
            size="icon-sm"
            onClick={onFavorite}
            aria-pressed={item.favorite}
            aria-label={item.favorite ? `${item.name}: sevimlilərdən çıxar` : `${item.name}: sevimlilərə əlavə et`}
          >
            <Star className={cn(item.favorite && "fill-current text-foreground")} />
          </Button>
        </Tip>
        {added ? (
          <span className="inline-flex h-8 w-[108px] items-center justify-center gap-1.5 text-[13px] font-medium text-success" role="status">
            <Check className="size-4" />Əlavə edilib
          </span>
        ) : (
          <Button size="sm" className="w-[108px]" onClick={onAdd} disabled={readonly} aria-label={`${item.name}: əlavə et`}>
            <Plus />Əlavə et
          </Button>
        )}
      </div>
    </li>
  );
}

function Section({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-surface px-5 py-2 text-xs font-medium text-muted-foreground">
        {title}
        {count != null && <span className="num">{count}</span>}
      </h3>
      <ul className="divide-y divide-border">{children}</ul>
    </section>
  );
}

export function CatalogList({
  catalog, categories, addedIds, addedPersonal, onAdd, onAddPersonal, readonly, autoFocus, stickyTop = 0,
}: {
  catalog: ReturnType<typeof useCatalog>;
  categories: Category[];
  addedIds: Set<number>;
  addedPersonal: Set<number>;
  onAdd: (c: CatalogItem) => void;
  onAddPersonal: (p: PersonalTemplate) => void;
  readonly?: boolean;
  autoFocus?: boolean;
  stickyTop?: number;
}) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<number | "all">("all");
  const dq = useDebounced(q, 150);
  const { items, personal, error, toggleFavorite, removePersonal } = catalog;

  const filtered = useMemo(() => {
    if (!items) return [];
    const nq = norm(dq.trim());
    return items.filter((i) =>
      (cat === "all" || i.category_id === cat) &&
      (!nq || norm(`${i.name} ${i.description} ${i.category_name ?? ""}`).includes(nq)),
    );
  }, [items, dq, cat]);

  const browsing = !dq.trim() && cat === "all";
  const recent = useMemo(() => (items ?? []).filter((i) => i.recent_at).sort((a, b) => (b.recent_at! > a.recent_at! ? 1 : -1)).slice(0, 5), [items]);
  const favorites = (items ?? []).filter((i) => i.favorite);
  const recommended = (items ?? []).filter((i) => i.recommended);
  const personalFiltered = personal.filter((p) => !dq.trim() || norm(p.name).includes(norm(dq.trim())));

  const row = (i: CatalogItem, key: string) => (
    <CatalogRow key={key + i.id} item={i} added={addedIds.has(i.id)} onAdd={() => onAdd(i)} onFavorite={() => toggleFavorite(i.id)} readonly={readonly} />
  );

  return (
    <div className="flex flex-col">
      <div className="sticky z-20 flex flex-col gap-3 border-b border-border bg-surface px-5 py-3" style={{ top: stickyTop }}>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="KPI axtar..."
            className="pl-9 pr-9"
            aria-label="KPI axtar"
            autoFocus={autoFocus}
            type="search"
          />
          {q && (
            <button onClick={() => setQ("")} className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:text-foreground" aria-label="Axtarışı təmizlə">
              <X className="size-4" />
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Kateqoriya">
          {[{ id: "all" as const, name: "Hamısı" }, ...categories].map((c) => (
            <button
              key={c.id}
              role="radio"
              aria-checked={cat === c.id}
              onClick={() => setCat(c.id)}
              className={cn(
                "h-7 shrink-0 rounded-md border px-2.5 text-[13px] font-medium transition-colors duration-100",
                cat === c.id ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:bg-hover hover:text-foreground",
              )}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="p-5 text-sm text-destructive" role="alert">{error}</p>}
      {!items && !error && (
        <div className="flex flex-col gap-4 p-5">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12" />)}</div>
      )}

      {items && browsing && (
        <>
          {personal.length > 0 && (
            <Section title="Şəxsi şablonlar" count={personal.length}>
              {personal.map((p) => (
                <li key={`p${p.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-surface-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{p.name}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">{[p.unit, p.target != null ? `Hədəf: ${p.target}` : null].filter(Boolean).join(" · ")}</div>
                  </div>
                  <Tip content="Şablonu sil">
                    <Button variant="muted" size="icon-sm" onClick={() => removePersonal(p.id)} aria-label={`${p.name}: şablonu sil`}><Trash2 /></Button>
                  </Tip>
                  {addedPersonal.has(p.id) ? (
                    <span className="inline-flex h-8 w-[108px] items-center justify-center gap-1.5 text-[13px] font-medium text-success" role="status"><Check className="size-4" />Əlavə edilib</span>
                  ) : (
                    <Button size="sm" className="w-[108px]" onClick={() => onAddPersonal(p)} disabled={readonly}><Plus />Əlavə et</Button>
                  )}
                </li>
              ))}
            </Section>
          )}
          {recent.length > 0 && <Section title="Son istifadə olunan">{recent.map((i) => row(i, "r"))}</Section>}
          {favorites.length > 0 && <Section title="Sevimlilər">{favorites.map((i) => row(i, "f"))}</Section>}
          {recommended.length > 0 && <Section title="Vəzifənizə tövsiyə olunan">{recommended.map((i) => row(i, "t"))}</Section>}
          <Section title="Bütün kataloq" count={items.length}>{items.map((i) => row(i, "a"))}</Section>
        </>
      )}

      {items && !browsing && (
        <>
          {personalFiltered.length > 0 && dq.trim() && (
            <Section title="Şəxsi şablonlar">
              {personalFiltered.map((p) => (
                <li key={`ps${p.id}`} className="flex items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1 text-sm font-medium">{p.name}</div>
                  {addedPersonal.has(p.id)
                    ? <span className="text-[13px] font-medium text-success">Əlavə edilib</span>
                    : <Button size="sm" onClick={() => onAddPersonal(p)} disabled={readonly}><Plus />Əlavə et</Button>}
                </li>
              ))}
            </Section>
          )}
          {filtered.length ? (
            <Section title="Nəticələr" count={filtered.length}>{filtered.map((i) => row(i, "s"))}</Section>
          ) : (
            <div className="px-5 py-12 text-center">
              <p className="text-sm font-medium">Uyğun KPI tapılmadı</p>
              <p className="mt-1 text-[13px] text-muted-foreground">Axtarış sözünü dəyişin və ya fərdi KPI yaradın.</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
