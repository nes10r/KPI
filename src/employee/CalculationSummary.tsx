import { FileSpreadsheet, FileText, Printer } from "lucide-react";
import { resultLabel, weightMessage, type Summary } from "@shared/engine";
import { cn, fmt, fmtFixed } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { AutoSaveIndicator, type SaveState } from "@/components/app";

const toneText = { success: "text-success", neutral: "text-foreground", warning: "text-warning", destructive: "text-destructive" };
const toneDot = { success: "bg-success", neutral: "bg-muted-foreground", warning: "bg-warning", destructive: "bg-destructive" };

/** Moves focus to the first KPI whose actual result is still missing (input or "Ətraflı hesabla" button). */
function focusFirstMissingActual() {
  const el = [...document.querySelectorAll<HTMLElement>("[data-missing-actual]")].find((e) => e.offsetParent !== null);
  if (!el) return;
  el.scrollIntoView({ block: "center", behavior: "smooth" });
  el.focus({ preventScroll: true });
}

export function WeightSummary({ summary, onDistribute, readonly }: { summary: Summary; onDistribute?: () => void; readonly?: boolean }) {
  const msg = weightMessage(summary.totalWeight);
  const notes: { text: string; action?: { label: string; onClick: () => void } }[] = [];
  if (msg) notes.push({ text: msg, action: !readonly && onDistribute && summary.totalWeight < 100 ? { label: "Bölüşdür", onClick: onDistribute } : undefined });
  if (summary.missingActual) notes.push({
    text: `${summary.missingActual} göstəricinin faktiki nəticəsi daxil edilməyib.`,
    action: readonly ? undefined : { label: "Daxil et", onClick: focusFirstMissingActual },
  });
  if (summary.missingTarget) notes.push({ text: `${summary.missingTarget} göstəricinin hədəfi daxil edilməyib.` });
  if (summary.missingWeight && !msg) notes.push({ text: `${summary.missingWeight} göstəricinin ağırlığı daxil edilməyib.` });
  if (!notes.length) return null;
  return (
    <ul className="flex flex-col gap-2" aria-label="Diqqət tələb edən məqamlar">
      {notes.map((n) => (
        <li key={n.text} className="flex items-start gap-2 text-[13px] leading-5">
          <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-warning" aria-hidden />
          <span className="flex-1">{n.text}</span>
          {n.action && (
            <button onClick={n.action.onClick} className="shrink-0 text-[13px] font-medium underline underline-offset-2 hover:text-muted-foreground">
              {n.action.label}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

export function CalculationSummary({
  summary, saveState, readonly, onSave, saving, onPdf, onExcel, onPrint, onRetry, onDistribute, savedAt,
}: {
  summary: Summary;
  saveState: SaveState;
  readonly: boolean;
  saving: boolean;
  savedAt: string | null;
  onSave: () => void;
  onPdf: () => void;
  onExcel: () => void;
  onPrint: () => void;
  onRetry: () => void;
  onDistribute: () => void;
}) {
  const r = resultLabel(summary.final);
  const weightOk = Math.abs(summary.totalWeight - 100) < 0.001;
  return (
    <section aria-labelledby="summary-title" className="summary-grid rounded-lg border border-border bg-surface">
      <div data-area="score" className="p-5">
        <h2 id="summary-title" className="text-[13px] font-medium text-muted-foreground">Yekun KPI balı</h2>
        <div className="mt-2 flex items-baseline gap-1.5" aria-live="polite">
          <span className="num text-[40px] font-semibold leading-none tracking-[-0.02em]">{summary.final != null ? fmtFixed(summary.final) : "—"}</span>
          <span className="num text-base text-muted-foreground">/ 5.00</span>
        </div>
        <div className={cn("mt-3 flex items-center gap-2 text-sm font-medium", toneText[r.tone])}>
          <span className={cn("size-2 rounded-full", toneDot[r.tone])} aria-hidden />
          {r.label}
        </div>
        {summary.final == null && summary.count > 0 && summary.missingActual > 0 && !readonly && (
          <p className="mt-1.5 text-xs text-muted-foreground">Faktiki nəticələri daxil edin — bal dərhal hesablanacaq.</p>
        )}
        {summary.final != null && summary.partial && (
          <p className="mt-1.5 text-xs text-muted-foreground">İlkin nəticə — yalnız tam doldurulmuş göstəricilər əsasında.</p>
        )}
      </div>

      <dl data-area="stats" className="grid grid-cols-2 content-start gap-y-2.5 px-5 py-4 text-[13px]">
        <dt className="text-muted-foreground">KPI sayı</dt>
        <dd className="num text-right font-medium">{summary.count}</dd>
        <dt className="text-muted-foreground">Ümumi ağırlıq</dt>
        <dd className={cn("num text-right font-medium", !weightOk && summary.count > 0 && "text-warning")}>{fmt(summary.totalWeight)}%</dd>
        <dt className="text-muted-foreground">Hədəfə çatan</dt>
        <dd className="num text-right font-medium">{summary.met} / {summary.count}</dd>
        <dt className="text-muted-foreground">Natamam</dt>
        <dd className="num text-right font-medium">{summary.count - summary.completed}</dd>
      </dl>

      <div data-area="notes" className="px-5 py-4 empty:hidden">
        <WeightSummary summary={summary} onDistribute={onDistribute} readonly={readonly} />
      </div>

      <div data-area="actions" className="flex flex-col gap-2 p-5">
        {!readonly && (
          <Button variant="primary" size="lg" className="w-full" onClick={onSave} loading={saving}>Yadda saxla</Button>
        )}
        <div className="grid grid-cols-3 gap-2">
          <Button variant="secondary" size="sm" onClick={onPdf}><FileText />PDF</Button>
          <Button variant="secondary" size="sm" onClick={onExcel}><FileSpreadsheet />Excel</Button>
          <Button variant="secondary" size="sm" onClick={onPrint}><Printer />Çap</Button>
        </div>
        <div className="mt-1 flex flex-col items-center gap-0.5">
          <AutoSaveIndicator state={readonly ? "readonly" : saveState} onRetry={onRetry} />
          {savedAt && !readonly && <span className="text-[11px] text-muted-foreground">Son təsdiq: {savedAt}</span>}
        </div>
      </div>
    </section>
  );
}

/** Mobile: sticky bottom bar with the final score and save action. */
export function MobileSummaryBar({ summary, onSave, saving, readonly, onOpen }: {
  summary: Summary; onSave: () => void; saving: boolean; readonly: boolean; onOpen: () => void;
}) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))] xl:hidden">
      <div className="mx-auto flex max-w-[1440px] items-center gap-3">
        <button onClick={onOpen} className="flex flex-1 items-baseline gap-1.5 text-left" aria-label="Nəticə panelinə keç">
          <span className="text-xs text-muted-foreground">Yekun</span>
          <span className="num text-xl font-semibold">{summary.final != null ? fmtFixed(summary.final) : "—"}</span>
          <span className="num text-xs text-muted-foreground">/ 5.00</span>
          {Math.abs(summary.totalWeight - 100) > 0.001 && <span className="num ml-2 text-xs text-warning">{fmt(summary.totalWeight)}%</span>}
        </button>
        {!readonly && <Button variant="primary" onClick={onSave} loading={saving}>Yadda saxla</Button>}
      </div>
    </div>
  );
}
