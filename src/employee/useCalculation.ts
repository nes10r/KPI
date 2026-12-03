import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { CalcItem, Calculation } from "@shared/types";
import { evaluateItem, summarize } from "@shared/engine";
import { api, apiFetch } from "@/lib/api";
import { useBootstrap } from "@/lib/bootstrap";
import type { SaveState } from "@/components/app";

const DEBOUNCE_MS = 700;

interface UpdateOpts {
  /** Structural change (add/remove/reorder): saves immediately and reverts on failure. */
  structural?: boolean;
  /** Message to show if a structural change fails. */
  failMessage?: string;
}

export function useCalculation(year: number | null) {
  const { data: boot } = useBootstrap();
  const [calc, setCalc] = useState<Calculation | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");

  const yearInfo = boot?.years.find((y) => y.year === year);
  const readonly = yearInfo?.status === "closed";

  const itemsRef = useRef<CalcItem[]>([]);
  const confirmedRef = useRef<CalcItem[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef(false);
  const queued = useRef(false);
  const dirty = useRef(false);
  const yearRef = useRef(year);
  yearRef.current = year;

  /* ── load ── */
  const load = useCallback(async () => {
    if (year == null) return;
    setLoading(true);
    setLoadError(null);
    try {
      const c = await api.get<Calculation>(`/api/calculations/${year}`);
      if (yearRef.current !== year) return;
      itemsRef.current = c.items;
      confirmedRef.current = c.items;
      dirty.current = false;
      setCalc(c);
      setSaveState("idle");
    } catch (e) {
      setLoadError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [year]);

  useEffect(() => { void load(); }, [load]);

  /* ── persist ── */
  const persist = useCallback(async (status?: "saved", structural?: UpdateOpts): Promise<boolean> => {
    if (year == null || readonly || yearRef.current !== year) return false;
    if (saving.current) { queued.current = true; return true; }
    saving.current = true;
    dirty.current = false;
    setSaveState("saving");
    const snapshot = itemsRef.current;
    try {
      const res = await api.put<Calculation & { items: CalcItem[] }>(`/api/calculations/${year}`, { items: snapshot, status });
      confirmedRef.current = snapshot;
      setCalc((c) => (c ? { ...c, id: res.id, status: res.status, updated_at: res.updated_at, saved_at: res.saved_at } : c));
      setSaveState("saved");
      return true;
    } catch (e) {
      dirty.current = true;
      setSaveState("error");
      if (structural?.structural) {
        // Safely roll back the optimistic structural change
        itemsRef.current = confirmedRef.current;
        setCalc((c) => (c ? { ...c, items: confirmedRef.current } : c));
        dirty.current = false;
        toast.error(structural.failMessage ?? "Dəyişiklik saxlanılmadı və geri qaytarıldı.", { description: (e as Error).message });
      } else if (status) {
        toast.error("Hesablama saxlanılmadı.", { description: (e as Error).message });
      }
      return false;
    } finally {
      saving.current = false;
      if (queued.current) {
        queued.current = false;
        void persist();
      }
    }
  }, [year, readonly]);

  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null; void persist(); }, DEBOUNCE_MS);
  }, [persist]);

  const flush = useCallback(async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (dirty.current) return persist();
    return true;
  }, [persist]);

  /** Apply a change to items; UI updates instantly (optimistic), server save is debounced. */
  const update = useCallback((fn: (items: CalcItem[]) => CalcItem[], opts?: UpdateOpts) => {
    if (readonly) return;
    const next = fn(itemsRef.current);
    itemsRef.current = next;
    dirty.current = true;
    setCalc((c) => (c ? { ...c, items: next } : c));
    if (opts?.structural) {
      if (timer.current) { clearTimeout(timer.current); timer.current = null; }
      void persist(undefined, opts);
    } else {
      schedule();
    }
  }, [readonly, persist, schedule]);

  const patchItem = useCallback((uid: string, patch: Partial<CalcItem>) => {
    update((items) => items.map((i) => (i.uid === uid ? { ...i, ...patch } : i)));
  }, [update]);

  const saveExplicit = useCallback(async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const ok = await persist("saved");
    if (ok) toast.success("Hesablama yadda saxlanıldı.");
    return ok;
  }, [persist]);

  const replaceAll = useCallback((c: Calculation) => {
    itemsRef.current = c.items;
    confirmedRef.current = c.items;
    dirty.current = false;
    setCalc(c);
    setSaveState("saved");
  }, []);

  /* flush on tab close / navigation */
  useEffect(() => {
    const onHide = () => {
      if (!dirty.current || year == null || readonly) return;
      apiFetch(`/api/calculations/${year}`, {
        method: "PUT", keepalive: true, credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: itemsRef.current }),
      }).catch(() => {});
      dirty.current = false;
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => { if (saving.current) e.preventDefault(); onHide(); };
    window.addEventListener("pagehide", onHide);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("beforeunload", onBeforeUnload);
      // in-app navigation or year switch: cancel the debounce and flush once with this year's data
      if (timer.current) { clearTimeout(timer.current); timer.current = null; }
      onHide();
    };
  }, [year, readonly]);

  /* ── derived ── */
  const items = calc?.items ?? [];
  const results = useMemo(
    () => (boot ? items.map((i) => evaluateItem(i, boot.allTemplates, boot.sci)) : []),
    [items, boot],
  );
  const summary = useMemo(() => summarize(items, results), [items, results]);

  return {
    calc, items, results, summary, loading, loadError, readonly, saveState, yearInfo,
    update, patchItem, saveExplicit, flush, reload: load, replaceAll, retry: () => persist(),
  };
}

export type CalculationApi = ReturnType<typeof useCalculation>;
