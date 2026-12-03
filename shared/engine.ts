import type { CalcItem, Direction, InputField, ScientificContext, ScientificEntry, TargetTemplate } from "./types";

/* ───────────────────────── Formula evaluator ─────────────────────────
 * Safe arithmetic only: numbers, identifiers, + - * / ^ ( ) and
 * the functions min, max, round, abs. No eval().
 */
type Tok = { t: "num"; v: number } | { t: "id"; v: string } | { t: "op"; v: string };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      const v = Number(src.slice(i, j));
      if (Number.isNaN(v)) throw new Error(`Yanlış ədəd: ${src.slice(i, j)}`);
      out.push({ t: "num", v });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
      out.push({ t: "id", v: src.slice(i, j) });
      i = j;
      continue;
    }
    if ("+-*/^(),".includes(c)) { out.push({ t: "op", v: c }); i++; continue; }
    throw new Error(`Naməlum simvol: "${c}"`);
  }
  return out;
}

const FUNCS: Record<string, (...a: number[]) => number> = {
  min: (...a) => Math.min(...a),
  max: (...a) => Math.max(...a),
  abs: (a) => Math.abs(a),
  round: (a, d = 0) => { const p = 10 ** d; return Math.round(a * p) / p; },
};

export function evaluateFormula(expr: string, vars: Record<string, number>): number {
  const toks = tokenize(expr);
  let p = 0;
  const peek = () => toks[p];
  const eat = (v?: string) => {
    const t = toks[p];
    if (!t || (v && !(t.t === "op" && t.v === v))) throw new Error(v ? `"${v}" gözlənilirdi` : "İfadə natamamdır");
    p++;
    return t;
  };
  const expr0 = (): number => {
    let v = term();
    while (peek()?.t === "op" && (peek().v === "+" || peek().v === "-")) {
      const op = eat().v;
      const r = term();
      v = op === "+" ? v + r : v - r;
    }
    return v;
  };
  const term = (): number => {
    let v = power();
    while (peek()?.t === "op" && (peek().v === "*" || peek().v === "/")) {
      const op = eat().v;
      const r = power();
      if (op === "/" && r === 0) throw new Error("Sıfıra bölmə");
      v = op === "*" ? v * r : v / r;
    }
    return v;
  };
  const power = (): number => {
    const b = unary();
    if (peek()?.t === "op" && peek().v === "^") { eat(); return b ** power(); }
    return b;
  };
  const unary = (): number => {
    if (peek()?.t === "op" && peek().v === "-") { eat(); return -unary(); }
    if (peek()?.t === "op" && peek().v === "+") { eat(); return unary(); }
    return primary();
  };
  const primary = (): number => {
    const t = eat();
    if (t.t === "num") return t.v;
    if (t.t === "op" && t.v === "(") { const v = expr0(); eat(")"); return v; }
    if (t.t === "id") {
      if (peek()?.t === "op" && peek().v === "(") {
        const fn = FUNCS[t.v.toLowerCase()];
        if (!fn) throw new Error(`Naməlum funksiya: ${t.v}`);
        eat("(");
        const args: number[] = [];
        if (!(peek()?.t === "op" && peek().v === ")")) {
          args.push(expr0());
          while (peek()?.t === "op" && peek().v === ",") { eat(); args.push(expr0()); }
        }
        eat(")");
        return fn(...args);
      }
      if (!(t.v in vars)) throw new Error(`Naməlum sahə: ${t.v}`);
      return vars[t.v];
    }
    throw new Error("Sintaksis xətası");
  };
  if (toks.length === 0) throw new Error("Formula boşdur");
  const v = expr0();
  if (p !== toks.length) throw new Error("Sintaksis xətası");
  if (!Number.isFinite(v)) throw new Error("Nəticə ədəd deyil");
  return v;
}

/** Returns an error message, or null when the formula is valid for the given fields. */
export function validateFormula(expr: string, fields: InputField[]): string | null {
  try {
    const vars: Record<string, number> = {};
    for (const f of fields) vars[f.key] = 1;
    evaluateFormula(expr, vars);
    return null;
  } catch (e) {
    const msg = (e as Error).message;
    return msg === "Sıfıra bölmə" ? null : msg;
  }
}

/* ───────────────────────── Methods ───────────────────────── */

export const METHOD_DEFAULT_FIELDS: Record<string, InputField[]> = {
  direct: [],
  ratio: [
    { key: "numerator", label: "İcra olunan" },
    { key: "denominator", label: "Planlaşdırılan" },
  ],
  sum: [
    { key: "a", label: "Göstərici 1" },
    { key: "b", label: "Göstərici 2" },
  ],
  weighted_sum: [
    { key: "a", label: "Göstərici 1", coef: 1 },
    { key: "b", label: "Göstərici 2", coef: 0.5 },
  ],
  formula: [
    { key: "a", label: "Dəyər A" },
    { key: "b", label: "Dəyər B" },
  ],
  scientific: [],
};

export function scientificPoints(entry: ScientificEntry, ctx: ScientificContext): number {
  const act = ctx.activities.find((a) => a.code === entry.activity);
  const auth = ctx.authorship.find((a) => a.code === entry.authorship);
  if (!act || !auth || entry.count == null) return 0;
  return act.value * entry.count * auth.value;
}

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/** Computes the actual result from method inputs. Returns null when inputs are incomplete. */
export function computeActual(
  item: Pick<CalcItem, "method" | "actual" | "values" | "entries" | "input_fields" | "formula">,
  ctx?: ScientificContext,
): number | null {
  const v = item.values ?? {};
  const fields = item.input_fields ?? [];
  switch (item.method) {
    case "direct":
      return item.actual;
    case "ratio": {
      const n = v.numerator, d = v.denominator;
      if (n == null || d == null || d === 0) return null;
      return round((n / d) * 100);
    }
    case "sum": {
      if (!fields.length || fields.some((f) => v[f.key] == null)) return null;
      return round(fields.reduce((s, f) => s + (v[f.key] as number), 0));
    }
    case "weighted_sum": {
      if (!fields.length || fields.some((f) => v[f.key] == null)) return null;
      return round(fields.reduce((s, f) => s + (v[f.key] as number) * (f.coef ?? 1), 0));
    }
    case "formula": {
      if (!item.formula || fields.some((f) => v[f.key] == null)) return null;
      const vars: Record<string, number> = {};
      for (const f of fields) vars[f.key] = v[f.key] as number;
      try { return round(evaluateFormula(item.formula, vars)); } catch { return null; }
    }
    case "scientific": {
      if (!ctx || !item.entries?.length) return null;
      const valid = item.entries.filter((e) => e.count != null && e.count > 0);
      if (!valid.length) return null;
      return round(valid.reduce((s, e) => s + scientificPoints(e, ctx), 0));
    }
  }
  return null;
}

/* ───────────────────────── Scoring ───────────────────────── */

export const SCORE_MAX = 5;

export function absoluteThresholds(target: number, ratios: number[]): number[] {
  return ratios.map((r) => round(target * r, 4));
}

export function scoreFor(actual: number, thresholds: number[], direction: Direction): number {
  let s = 1;
  for (const t of thresholds) {
    if (direction === "higher" ? actual >= t : actual <= t) s++;
  }
  return s;
}

/** Interval rows for score 1..5 (in that order). */
export function intervalRows(thresholds: number[], direction: Direction, fmt: (n: number) => string = String) {
  const [a2, a3, a4, a5] = thresholds;
  if (direction === "higher") {
    return [
      { score: 1, label: `< ${fmt(a2)}` },
      { score: 2, label: `${fmt(a2)} – ${fmt(a3)}` },
      { score: 3, label: `${fmt(a3)} – ${fmt(a4)}` },
      { score: 4, label: `${fmt(a4)} – ${fmt(a5)}` },
      { score: 5, label: `≥ ${fmt(a5)}` },
    ];
  }
  return [
    { score: 1, label: `> ${fmt(a2)}` },
    { score: 2, label: `${fmt(a3)} – ${fmt(a2)}` },
    { score: 3, label: `${fmt(a4)} – ${fmt(a3)}` },
    { score: 4, label: `${fmt(a5)} – ${fmt(a4)}` },
    { score: 5, label: `≤ ${fmt(a5)}` },
  ];
}

/** Checks that custom absolute thresholds are monotonic for the direction. */
export function validateThresholds(t: (number | null)[], direction: Direction): string | null {
  if (t.length !== 4 || t.some((x) => x == null || Number.isNaN(x))) return "Bütün intervallar doldurulmalıdır.";
  for (let i = 1; i < 4; i++) {
    const ok = direction === "higher" ? (t[i] as number) > (t[i - 1] as number) : (t[i] as number) < (t[i - 1] as number);
    if (!ok) return direction === "higher" ? "Hər növbəti hədd əvvəlkindən böyük olmalıdır." : "Hər növbəti hədd əvvəlkindən kiçik olmalıdır.";
  }
  return null;
}

export type ItemStatus = "complete" | "no_actual" | "no_target" | "no_weight";

export interface ItemResult {
  actual: number | null;
  score: number | null;
  weighted: number | null;
  thresholds: number[] | null;
  status: ItemStatus;
}

export function evaluateItem(item: CalcItem, templates: TargetTemplate[], ctx?: ScientificContext): ItemResult {
  const actual = computeActual(item, ctx);
  let thresholds: number[] | null = null;
  if (item.custom_thresholds && item.custom_thresholds.length === 4) {
    thresholds = item.custom_thresholds;
  } else {
    const tpl = templates.find((t) => t.id === item.template_id) ?? templates.find((t) => t.is_default && t.direction === item.direction);
    const validTarget = item.target != null && (item.direction === "lower" ? item.target >= 0 : item.target > 0);
    if (tpl && validTarget) thresholds = absoluteThresholds(item.target as number, tpl.thresholds);
  }
  if (!thresholds) return { actual, score: null, weighted: null, thresholds: null, status: "no_target" };
  if (actual == null) return { actual, score: null, weighted: null, thresholds, status: "no_actual" };
  const score = scoreFor(actual, thresholds, item.direction);
  if (!item.weight) return { actual, score, weighted: null, thresholds, status: "no_weight" };
  return { actual, score, weighted: round((score * item.weight) / 100, 2), thresholds, status: "complete" };
}

export interface Summary {
  count: number;
  totalWeight: number;
  completed: number;
  missingActual: number;
  missingTarget: number;
  missingWeight: number;
  met: number;
  final: number | null;
  partial: boolean;
}

export function summarize(items: CalcItem[], results: ItemResult[]): Summary {
  let totalWeight = 0, sw = 0, sws = 0;
  let completed = 0, missingActual = 0, missingTarget = 0, missingWeight = 0, met = 0;
  items.forEach((it, i) => {
    const r = results[i];
    totalWeight += it.weight ?? 0;
    if (r.status === "no_actual") missingActual++;
    if (r.status === "no_target") missingTarget++;
    if (r.score != null && r.score >= 3) met++;
    if (!it.weight) missingWeight++;
    if (r.status === "complete") {
      completed++;
      sw += it.weight as number;
      sws += (r.score as number) * (it.weight as number);
    }
  });
  totalWeight = round(totalWeight, 2);
  const final = sw > 0 ? round(sws / sw, 2) : null;
  const partial = completed < items.length || Math.abs(totalWeight - 100) > 0.001;
  return { count: items.length, totalWeight, completed, missingActual, missingTarget, missingWeight, met, final, partial };
}

export function resultLabel(final: number | null): { label: string; tone: "success" | "neutral" | "warning" | "destructive" } {
  if (final == null) return { label: "Nəticə hələ hesablanmayıb", tone: "neutral" };
  if (final >= 4.5) return { label: "Hədəfdən xeyli üstün nəticə", tone: "success" };
  if (final >= 3.5) return { label: "Hədəfdən üstün nəticə", tone: "success" };
  if (final >= 2.75) return { label: "Hədəfə uyğun nəticə", tone: "neutral" };
  if (final >= 2) return { label: "Hədəfdən aşağı nəticə", tone: "warning" };
  return { label: "Qeyri-qənaətbəxş nəticə", tone: "destructive" };
}

export function weightMessage(totalWeight: number): string | null {
  const d = round(100 - totalWeight, 2);
  if (Math.abs(d) < 0.001) return null;
  return d > 0 ? `Qalan ağırlıq: ${d}%` : `Ümumi ağırlıq ${Math.abs(d)}% artıqdır.`;
}

/** Equal split that sums exactly to 100 (two-decimal precision). */
export function equalWeights(n: number): number[] {
  if (n <= 0) return [];
  const base = Math.floor((100 / n) * 100) / 100;
  const out = Array(n).fill(base);
  let rest = round(100 - base * n, 2);
  for (let i = 0; rest > 0.0001; i = (i + 1) % n) { out[i] = round(out[i] + 0.01, 2); rest = round(rest - 0.01, 2); }
  return out;
}

/** Spreads the remaining weight across items with no weight (or all items when every item has a weight). */
export function distributeRemaining(weights: (number | null)[]): number[] {
  const total = weights.reduce<number>((s, w) => s + (w ?? 0), 0);
  const rest = round(100 - total, 2);
  const empty = weights.map((w, i) => (!w ? i : -1)).filter((i) => i >= 0);
  const targets = empty.length ? empty : weights.map((_, i) => i);
  const out = weights.map((w) => w ?? 0);
  if (Math.abs(rest) < 0.001 || !targets.length) return out;
  const share = Math.floor((rest / targets.length) * 100) / 100;
  targets.forEach((i) => (out[i] = round(out[i] + share, 2)));
  let left = round(rest - share * targets.length, 2);
  for (let k = 0; Math.abs(left) > 0.0001; k = (k + 1) % targets.length) {
    const step = left > 0 ? 0.01 : -0.01;
    out[targets[k]] = round(out[targets[k]] + step, 2);
    left = round(left - step, 2);
  }
  return out.map((w) => Math.max(0, w));
}

export function newUid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}
