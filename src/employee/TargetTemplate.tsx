import { Check, SlidersHorizontal } from "lucide-react";
import type { CalcItem, Direction, TargetTemplate } from "@shared/types";
import { absoluteThresholds, intervalRows } from "@shared/engine";
import { cn, fmt } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { NumberInput } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger, Tip } from "@/components/ui/menu";

/** Five-row interval preview: "4 bal — 2.2 – 3.5". */
export function TargetScalePreview({
  thresholds, direction, activeScore, unit, asRatio, className,
}: {
  thresholds: number[] | null;
  direction: Direction;
  activeScore?: number | null;
  unit?: string;
  /** thresholds are ratios to target (show as %) */
  asRatio?: boolean;
  className?: string;
}) {
  if (!thresholds) {
    return <p className={cn("text-xs text-muted-foreground", className)}>İntervalları görmək üçün hədəf dəyərini daxil edin.</p>;
  }
  const f = asRatio ? (n: number) => `${fmt(n * 100, 0)}%` : (n: number) => fmt(n);
  const rows = intervalRows(thresholds, direction, f).reverse();
  return (
    <ul className={cn("num flex flex-col text-[13px]", className)} aria-label="Qiymətləndirmə intervalları">
      {rows.map((r) => (
        <li
          key={r.score}
          className={cn(
            "flex items-center justify-between gap-4 rounded px-2 py-1",
            activeScore === r.score && "bg-muted font-medium",
          )}
        >
          <span className="text-muted-foreground"><span className="font-medium text-foreground">{r.score}</span> bal</span>
          <span>
            {r.label}
            {unit && !asRatio && <span className="ml-1 text-muted-foreground">{unit}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function TargetTemplateSelector({
  item, templates, open, onOpenChange, onApply, onTarget, onCustomize, disabled,
}: {
  item: CalcItem;
  templates: TargetTemplate[];
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onApply: (templateId: number) => void;
  onTarget: (v: number | null) => void;
  onCustomize: () => void;
  disabled?: boolean;
}) {
  const list = templates.filter((t) => t.direction === item.direction && t.active);
  const current = templates.find((t) => t.id === item.template_id);
  const custom = !!item.custom_thresholds;
  const label = custom ? "Fərdi intervallar" : current?.name ?? "Şablon seçilməyib";
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <Tip content={`Hədəf şablonu: ${label}`}>
        <PopoverTrigger asChild>
          <Button
            variant="muted"
            size="icon-xs"
            disabled={disabled}
            aria-label={`Hədəf şablonu: ${label}. Dəyiş`}
            className={cn(custom && "text-foreground")}
          >
            <SlidersHorizontal />
          </Button>
        </PopoverTrigger>
      </Tip>
      <PopoverContent className="w-[340px] p-0" align="start">
        <div className="border-b border-border p-3">
          <div className="text-[13px] font-semibold">Hədəf şablonu</div>
          <p className="mt-0.5 text-xs text-muted-foreground">Hədəf dəyərini daxil edin — intervallar avtomatik yaradılır.</p>
          <div className="mt-3 flex items-center gap-2">
            <label htmlFor={`tgt-${item.uid}`} className="text-[13px] text-muted-foreground">Hədəf</label>
            <div className="w-28">
              <NumberInput id={`tgt-${item.uid}`} value={item.target} onValueChange={onTarget} min={0} className="h-8" suffix={item.unit === "%" ? "%" : undefined} />
            </div>
            {item.unit && item.unit !== "%" && <span className="text-xs text-muted-foreground">{item.unit}</span>}
          </div>
        </div>
        {custom && (
          <div className="border-b border-border bg-surface-2 px-3 py-2 text-xs text-muted-foreground">
            Bu KPI üçün fərdi intervallar tətbiq olunub. Şablon seçsəniz, fərdi intervallar silinəcək.
          </div>
        )}
        <ul className="max-h-[320px] overflow-y-auto p-1" role="listbox" aria-label="Şablonlar">
          {list.map((t) => {
            const selected = !custom && t.id === item.template_id;
            const th = item.target != null && item.target > 0 ? absoluteThresholds(item.target, t.thresholds) : null;
            return (
              <li key={t.id}>
                <button
                  role="option"
                  aria-selected={selected}
                  onClick={() => { onApply(t.id); onOpenChange(false); }}
                  className={cn(
                    "w-full rounded-md p-2 text-left transition-colors duration-100 hover:bg-hover focus-visible:bg-hover focus-visible:outline-none",
                    selected && "bg-muted hover:bg-muted",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium">{t.name}</span>
                    {selected && <Check className="size-4" aria-label="Seçilib" />}
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">{t.description}</p>
                  <TargetScalePreview
                    className="mt-1.5 text-xs [&_li]:py-0.5"
                    thresholds={th ?? t.thresholds}
                    asRatio={!th}
                    direction={t.direction}
                    unit={item.unit}
                  />
                </button>
              </li>
            );
          })}
          {!list.length && <li className="p-3 text-xs text-muted-foreground">Bu istiqamət üçün şablon yoxdur.</li>}
        </ul>
        <div className="border-t border-border p-1">
          <Button variant="ghost" size="sm" className="w-full justify-start" onClick={() => { onOpenChange(false); onCustomize(); }}>
            İntervalları fərdi dəyiş
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
