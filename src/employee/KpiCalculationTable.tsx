import { type KeyboardEvent, type ReactNode } from "react";
import {
  BookmarkPlus, Calculator, Copy, Info, ListOrdered, MoreHorizontal, SlidersHorizontal, Trash2,
} from "lucide-react";
import type { CalcItem, Category, TargetTemplate } from "@shared/types";
import type { ItemResult } from "@shared/engine";
import { cn, fmt, fmtFixed, useMediaQuery } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { NumberInput } from "@/components/ui/input";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Tip } from "@/components/ui/menu";
import { ScorePill } from "@/components/ui/misc";
import { TargetTemplateSelector } from "./TargetTemplate";

export type RowAction = "template" | "intervals" | "details" | "duplicate" | "save-template" | "delete" | "calc" | "edit";

export interface TableProps {
  items: CalcItem[];
  results: ItemResult[];
  templates: TargetTemplate[];
  categories: Category[];
  readonly: boolean;
  highlight: string | null;
  templateOpen: string | null;
  setTemplateOpen: (uid: string | null) => void;
  onPatch: (uid: string, patch: Partial<CalcItem>) => void;
  onAction: (uid: string, action: RowAction) => void;
}

const reason = (r: ItemResult) =>
  r.status === "no_target" ? "Hədəf daxil edilməyib" : r.status === "no_actual" ? "Faktiki nəticə daxil edilməyib" : r.status === "no_weight" ? "Ağırlıq daxil edilməyib" : "";

/** Enter / Shift+Enter moves to the same column in the next / previous row. */
function onGridKey(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key !== "Enter") return;
  const el = e.currentTarget;
  const col = el.dataset.col;
  const row = Number(el.dataset.row);
  const next = document.querySelector<HTMLInputElement>(`input[data-col="${col}"][data-row="${row + (e.shiftKey ? -1 : 1)}"]`);
  e.preventDefault();
  if (next) { next.focus(); next.select(); } else el.blur();
}

function RowMenu({ item, onAction, readonly }: { item: CalcItem; onAction: TableProps["onAction"]; readonly: boolean }) {
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="muted" size="icon-sm" aria-label={`${item.name}: əməliyyatlar`}><MoreHorizontal /></Button>
      </MenuTrigger>
      <MenuContent className="w-60">
        {!readonly && <MenuItem icon={<SlidersHorizontal />} onSelect={() => onAction(item.uid, "template")}>Hədəf şablonunu dəyiş</MenuItem>}
        <MenuItem icon={<ListOrdered />} onSelect={() => onAction(item.uid, "intervals")}>Qiymətləndirmə intervalları</MenuItem>
        <MenuItem icon={<Info />} onSelect={() => onAction(item.uid, "details")}>Hesablama detalları</MenuItem>
        {!readonly && (
          <>
            <MenuSeparator />
            <MenuItem icon={<Copy />} onSelect={() => onAction(item.uid, "duplicate")}>KPI-nı kopyala</MenuItem>
            <MenuItem icon={<BookmarkPlus />} onSelect={() => onAction(item.uid, "save-template")}>Şəxsi şablon kimi saxla</MenuItem>
            <MenuSeparator />
            <MenuItem icon={<Trash2 />} destructive onSelect={() => onAction(item.uid, "delete")}>Sil</MenuItem>
          </>
        )}
      </MenuContent>
    </Menu>
  );
}

function NameCell({ item, categories, readonly, onAction }: { item: CalcItem; categories: Category[]; readonly: boolean; onAction: TableProps["onAction"] }) {
  const cat = categories.find((c) => c.id === item.category_id)?.name;
  const meta = [cat, item.unit].filter(Boolean).join(" · ");
  return (
    <div className="min-w-0">
      {readonly ? (
        <div className="text-sm font-medium leading-5">{item.name}</div>
      ) : (
        <Tip content="Redaktə etmək üçün klikləyin">
          <button
            onClick={() => onAction(item.uid, "edit")}
            className="block max-w-full text-left text-sm font-medium leading-5 decoration-muted-foreground/50 underline-offset-[3px] hover:underline"
          >
            {item.name}
          </button>
        </Tip>
      )}
      {meta && <div className="mt-0.5 truncate text-xs text-muted-foreground">{meta}</div>}
    </div>
  );
}

function ActualCell({ item, result, row, readonly, onPatch, onAction, compact }: {
  item: CalcItem; result: ItemResult; row: number; readonly: boolean; compact?: boolean;
  onPatch: TableProps["onPatch"]; onAction: TableProps["onAction"];
}) {
  if (item.method === "direct") {
    return (
      <NumberInput
        value={item.actual}
        onValueChange={(v) => onPatch(item.uid, { actual: v })}
        disabled={readonly}
        aria-label={`Faktiki nəticə: ${item.name}`}
        placeholder="Nəticə"
        data-missing-actual={result.actual == null || undefined}
        data-col="actual"
        data-row={row}
        onKeyDown={onGridKey}
        suffix={item.unit === "%" ? "%" : undefined}
      />
    );
  }
  return (
    <div className="flex h-9 items-center justify-end gap-1.5">
      {result.actual != null && <span className="num text-sm font-medium">{fmt(result.actual)}{item.unit === "%" ? "%" : ""}</span>}
      <Button
        variant={result.actual == null ? "secondary" : "muted"}
        size={result.actual == null || !compact ? "sm" : "icon-sm"}
        onClick={() => onAction(item.uid, "calc")}
        aria-label={`Ətraflı hesabla: ${item.name}`}
        data-missing-actual={result.actual == null || undefined}
        className={cn(result.actual == null ? "" : "px-2")}
      >
        <Calculator />
        {(result.actual == null || !compact) && <span>{result.actual == null ? "Ətraflı hesabla" : readonly ? "Bax" : "Dəyiş"}</span>}
      </Button>
    </div>
  );
}

function Row({
  item, result, row, p,
}: { item: CalcItem; result: ItemResult; row: number; p: TableProps }) {
  const { readonly, onPatch, onAction } = p;
  return (
    <tr className={cn("group border-b border-border transition-colors duration-700 last:border-b-0", p.highlight === item.uid ? "bg-success-soft" : "hover:bg-surface-2")}>
      <td className="py-3 pl-4 pr-3 align-middle">
        <NameCell item={item} categories={p.categories} readonly={readonly} onAction={onAction} />
      </td>
      <td className="px-2 py-3">
        <div className="flex items-center gap-1">
          <NumberInput
            value={item.target}
            onValueChange={(v) => onPatch(item.uid, { target: v })}
            disabled={readonly}
            min={0}
            aria-label={`Hədəf: ${item.name}`}
            placeholder="Hədəf"
            data-col="target"
            data-row={row}
            onKeyDown={onGridKey}
            suffix={item.unit === "%" ? "%" : undefined}
          />
          <TargetTemplateSelector
            item={item}
            templates={p.templates}
            open={p.templateOpen === item.uid}
            onOpenChange={(o) => p.setTemplateOpen(o ? item.uid : null)}
            onApply={(id) => onPatch(item.uid, { template_id: id, custom_thresholds: null })}
            onTarget={(v) => onPatch(item.uid, { target: v })}
            onCustomize={() => onAction(item.uid, "intervals")}
            disabled={readonly}
          />
        </div>
      </td>
      <td className="px-2 py-3">
        <ActualCell item={item} result={result} row={row} readonly={readonly} onPatch={onPatch} onAction={onAction} compact />
      </td>
      <td className="px-2 py-3">
        <NumberInput
          value={item.weight}
          onValueChange={(v) => onPatch(item.uid, { weight: v })}
          disabled={readonly}
          min={0}
          aria-label={`Ağırlıq (%): ${item.name}`}
          placeholder="—"
          data-col="weight"
          data-row={row}
          onKeyDown={onGridKey}
          suffix="%"
        />
      </td>
      <td className="px-2 py-3 text-right">
        <Tip content={result.score == null ? reason(result) : ""}>
          <span tabIndex={result.score == null ? 0 : -1} className="rounded outline-offset-2"><ScorePill score={result.score} /></span>
        </Tip>
      </td>
      <td className="num px-2 py-3 text-right text-sm font-medium">
        {result.weighted != null ? fmtFixed(result.weighted) : <Tip content={reason(result)}><span className="text-muted-foreground">—</span></Tip>}
      </td>
      <td className="py-3 pl-1 pr-3 text-right">
        <RowMenu item={item} onAction={onAction} readonly={readonly} />
      </td>
    </tr>
  );
}

function MobileLabel({ children }: { children: ReactNode }) {
  return <div className="mb-1 text-xs font-medium text-muted-foreground">{children}</div>;
}

function MobileCard({ item, result, row, p }: { item: CalcItem; result: ItemResult; row: number; p: TableProps }) {
  const { readonly, onPatch, onAction } = p;
  return (
    <li className={cn("px-4 py-4 transition-colors duration-700", p.highlight === item.uid && "bg-success-soft")}>
      <div className="flex items-start justify-between gap-2">
        <NameCell item={item} categories={p.categories} readonly={readonly} onAction={onAction} />
        <div className="-mr-2 -mt-1"><RowMenu item={item} onAction={onAction} readonly={readonly} /></div>
      </div>
      <div className="mt-3 grid grid-cols-[1fr_1fr_88px] gap-2">
        <div>
          <MobileLabel>Hədəf</MobileLabel>
          <div className="flex items-center gap-1">
            <NumberInput value={item.target} onValueChange={(v) => onPatch(item.uid, { target: v })} disabled={readonly} min={0}
              aria-label={`Hədəf: ${item.name}`} data-col="m-target" data-row={row} onKeyDown={onGridKey} className="h-10" />
            <TargetTemplateSelector
              item={item} templates={p.templates}
              open={p.templateOpen === item.uid} onOpenChange={(o) => p.setTemplateOpen(o ? item.uid : null)}
              onApply={(id) => onPatch(item.uid, { template_id: id, custom_thresholds: null })}
              onTarget={(v) => onPatch(item.uid, { target: v })}
              onCustomize={() => onAction(item.uid, "intervals")} disabled={readonly}
            />
          </div>
        </div>
        <div>
          <MobileLabel>Faktiki</MobileLabel>
          {item.method === "direct" ? (
            <NumberInput value={item.actual} onValueChange={(v) => onPatch(item.uid, { actual: v })} disabled={readonly}
              aria-label={`Faktiki nəticə: ${item.name}`} placeholder="Nəticə" data-missing-actual={result.actual == null || undefined} data-col="m-actual" data-row={row} onKeyDown={onGridKey} className="h-10" />
          ) : (
            <Button variant="secondary" className="h-10 w-full justify-between px-2.5" onClick={() => onAction(item.uid, "calc")} aria-label={`Ətraflı hesabla: ${item.name}`} data-missing-actual={result.actual == null || undefined}>
              <span className="num">{result.actual != null ? fmt(result.actual) : "Hesabla"}</span>
              <Calculator />
            </Button>
          )}
        </div>
        <div>
          <MobileLabel>Ağırlıq</MobileLabel>
          <NumberInput value={item.weight} onValueChange={(v) => onPatch(item.uid, { weight: v })} disabled={readonly} min={0}
            aria-label={`Ağırlıq (%): ${item.name}`} data-col="m-weight" data-row={row} onKeyDown={onGridKey} suffix="%" className="h-10" />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted-foreground">
        <span className="flex items-center gap-1.5 whitespace-nowrap">Qiymət <ScorePill score={result.score} /></span>
        <span className="whitespace-nowrap">Çəkili bal <span className="num font-medium text-foreground">{result.weighted != null ? fmtFixed(result.weighted) : "—"}</span></span>
        {result.score == null && <span className="basis-full text-xs">{reason(result)}</span>}
      </div>
    </li>
  );
}

export function KpiCalculationTable(p: TableProps) {
  const mobile = useMediaQuery("(max-width: 767px)");
  if (mobile) {
    return (
      <ul className="divide-y divide-border rounded-lg border border-border bg-surface" aria-label="KPI göstəriciləri">
        {p.items.map((it, i) => <MobileCard key={it.uid} item={it} result={p.results[i]} row={i} p={p} />)}
      </ul>
    );
  }
  return (
    <div className="rounded-lg border border-border bg-surface">
      <table className="w-full table-fixed border-collapse">
        <caption className="sr-only">KPI göstəriciləri</caption>
        <colgroup>
          <col />
          <col className="w-[156px]" />
          <col className="w-[168px]" />
          <col className="w-[100px]" />
          <col className="w-[72px]" />
          <col className="w-[88px]" />
          <col className="w-[48px]" />
        </colgroup>
        <thead>
          <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
            <th scope="col" className="h-10 pl-4 pr-3 font-medium">KPI göstəricisi</th>
            <th scope="col" className="px-2 font-medium">Hədəf</th>
            <th scope="col" className="px-2 text-right font-medium">Faktiki nəticə</th>
            <th scope="col" className="px-2 text-right font-medium">Ağırlıq (%)</th>
            <th scope="col" className="px-2 text-right font-medium">Qiymət</th>
            <th scope="col" className="px-2 text-right font-medium">Çəkili bal</th>
            <th scope="col" className="pr-3"><span className="sr-only">Əməliyyatlar</span></th>
          </tr>
        </thead>
        <tbody>
          {p.items.map((it, i) => <Row key={it.uid} item={it} result={p.results[i]} row={i} p={p} />)}
        </tbody>
      </table>
    </div>
  );
}
