import { forwardRef, useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { ChevronDown } from "lucide-react";
import { cn, fmt, parseNum } from "@/lib/utils";

const base =
  "w-full rounded-md border border-input bg-surface px-3 text-sm text-foreground placeholder:text-muted-foreground/80 " +
  "transition-colors duration-100 hover:border-muted-foreground/40 focus-visible:outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/15 " +
  "disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70 aria-[invalid=true]:border-destructive aria-[invalid=true]:ring-destructive/15";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <input ref={ref} className={cn(base, "h-9", className)} {...p} />
));
Input.displayName = "Input";

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => (
  <textarea ref={ref} className={cn(base, "min-h-20 py-2 leading-relaxed", className)} {...p} />
));
Textarea.displayName = "Textarea";

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(({ className, children, ...p }, ref) => (
  <div className="relative">
    <select ref={ref} className={cn(base, "h-9 appearance-none pr-8", className)} {...p}>
      {children}
    </select>
    <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
  </div>
));
Select.displayName = "Select";

interface NumberInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> {
  value: number | null;
  onValueChange: (v: number | null) => void;
  suffix?: ReactNode;
  min?: number;
}

/**
 * Text-based numeric input: accepts comma or dot decimals, keeps the user's
 * in-progress text while focused, and commits on every valid keystroke.
 */
export const NumberInput = forwardRef<HTMLInputElement, NumberInputProps>(
  ({ value, onValueChange, className, suffix, min, onBlur, onFocus, ...p }, ref) => {
    const [text, setText] = useState(value == null ? "" : fmt(value, 4));
    const focused = useRef(false);
    useEffect(() => {
      if (!focused.current) setText(value == null ? "" : fmt(value, 4));
    }, [value]);
    const invalid = text.trim() !== "" && parseNum(text) == null;
    return (
      <div className="relative">
        <input
          {...p}
          ref={ref}
          inputMode="decimal"
          autoComplete="off"
          className={cn(base, "num h-9 text-right", suffix ? "pr-7" : "", className)}
          value={text}
          aria-invalid={invalid || p["aria-invalid"] ? true : undefined}
          onFocus={(e) => { focused.current = true; onFocus?.(e); }}
          onBlur={(e) => {
            focused.current = false;
            let n = parseNum(text);
            if (n != null && min != null && n < min) n = min;
            setText(n == null ? (invalid ? text : "") : fmt(n, 4));
            if (!invalid) onValueChange(n);
            onBlur?.(e);
          }}
          onChange={(e) => {
            const t = e.target.value;
            if (!/^-?[\d\s]*[.,]?\d*$/.test(t)) return;
            setText(t);
            const n = parseNum(t);
            if (t.trim() === "") onValueChange(null);
            else if (n != null && (min == null || n >= min)) onValueChange(n);
          }}
        />
        {suffix && <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">{suffix}</span>}
      </div>
    );
  },
);
NumberInput.displayName = "NumberInput";

export function Label({ className, ...p }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("text-[13px] font-medium text-foreground", className)} {...p} />;
}

/** Label + control + hint/error, with ids wired for screen readers. */
export function Field({
  label, hint, error, children, className, required, optional,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  children: (id: string, describedBy: string | undefined) => ReactNode;
  className?: string;
  required?: boolean;
  optional?: boolean;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={id}>
        {label}
        {required && <span className="ml-0.5 text-destructive" aria-hidden>*</span>}
        {optional && <span className="ml-1.5 font-normal text-muted-foreground">(istəyə bağlı)</span>}
      </Label>
      {children(id, hint || error ? hintId : undefined)}
      {error ? (
        <p id={hintId} className="text-xs text-destructive" role="alert">{error}</p>
      ) : hint ? (
        <p id={hintId} className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}
