/**
 * In-browser demo backend.
 *
 * Active only in the demo build (VITE_DEMO=1, e.g. the public Vercel preview). It emulates the
 * Express API on top of localStorage so the site can be tried without a server: same routes,
 * same response shapes, same calculation engine. Data stays in this browser only.
 */
import type { CalcItem, CatalogItem, Me, Role, ScientificContext, TargetTemplate } from "@shared/types";
import { evaluateItem, newUid, resultLabel, summarize, validateFormula, weightMessage } from "@shared/engine";
import { getEntity, PERMISSIONS, type EntityDef, type EntityField, type Permission } from "@shared/admin-schema";

type Row = Record<string, any>;
interface Store { v: number; seq: Record<string, number>; t: Record<string, Row[]> }

const DB_KEY = "kpi-demo-db";
const SESSION_KEY = "kpi-demo-session";
const VERSION = 1;

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const now = () => new Date().toISOString().slice(0, 19).replace("T", " ");

/* ───────── Store ───────── */

let db: Store = load();

function load(): Store {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const s = JSON.parse(raw) as Store;
      if (s.v === VERSION) return s;
    }
  } catch { /* corrupt or unavailable → reseed */ }
  const s = seed();
  persist(s);
  return s;
}

function persist(s: Store = db) {
  try { localStorage.setItem(DB_KEY, JSON.stringify(s)); } catch { /* quota / private mode: keep in memory */ }
}

export function resetDemo() {
  localStorage.removeItem(DB_KEY);
  localStorage.removeItem(SESSION_KEY);
  db = load();
}

const T = (name: string) => (db.t[name] ??= []);
function insert(s: Store, table: string, row: Row): number {
  const id = (s.seq[table] = (s.seq[table] ?? 0) + 1);
  (s.t[table] ??= []).push({ id, ...row });
  return id;
}
const byId = (table: string, id: unknown) => T(table).find((r) => r.id === Number(id));

function audit(user: { id: number; login: string } | null, action: string, entity: string, entityId: unknown, detail = "") {
  insert(db, "audit_log", {
    user_id: user?.id ?? null, user_login: user?.login ?? "sistem", action, entity,
    entity_id: entityId == null ? null : String(entityId), detail, created_at: now(),
  });
}

const setting = (key: string, fallback = "") => T("settings").find((r) => r.key === key)?.value ?? fallback;

/* ───────── Seed (mirrors server/db.ts demo seed) ───────── */

function seed(): Store {
  const s: Store = { v: VERSION, seq: {}, t: {} };
  const ins = (table: string, row: Row) => insert(s, table, row);
  const ts = now();

  const dep: Record<string, number> = {};
  for (const [name, code, head] of [
    ["Elmi-tədqiqat laboratoriyası", "ETL", "Leyla Məmmədova"],
    ["Geologiya şöbəsi", "GEO", "Elşən Rzayev"],
    ["Layihələndirmə şöbəsi", "LAY", "Nigar Hüseynova"],
    ["Keyfiyyətə nəzarət şöbəsi", "KNŞ", "Səbinə Kazımova"],
    ["Analitika və planlaşdırma şöbəsi", "APŞ", "Orxan Quliyev"],
  ]) dep[code] = ins("departments", { name, code, head, created_at: ts });

  const pos: Record<string, number> = {};
  for (const [k, name] of [
    ["lead_sci", "Aparıcı elmi işçi"], ["senior_sci", "Böyük elmi işçi"], ["geo", "Mühəndis-geoloq"],
    ["pm", "Layihə rəhbəri"], ["chief_eng", "Baş mühəndis"], ["head", "Şöbə müdiri"],
    ["spec", "Mütəxəssis"], ["analyst", "Analitik"],
  ]) pos[k] = ins("positions", { name, description: null, created_at: ts });

  const cat: Record<string, number> = {};
  [
    ["Elmi fəaliyyət", "science"], ["Layihə fəaliyyəti", "project"], ["Keyfiyyət", "quality"],
    ["İdarəetmə", "management"], ["İnnovasiya", "innovation"], ["Peşəkar inkişaf", "development"], ["Digər", "other"],
  ].forEach(([name, slug], i) => (cat[slug] = ins("categories", { name, slug, sort: i + 1 })));

  const tpl: Record<string, number> = {};
  for (const [k, name, direction, thresholds, description, is_default] of [
    ["std", "Standart", "higher", [0.6, 0.9, 1.1, 1.75], "Ümumi istifadə üçün. Hədəfin 90–110%-i 3 bal sayılır.", 1],
    ["strict", "Ciddi", "higher", [0.8, 0.95, 1.05, 1.3], "Dar intervallar. Kəmiyyəti dəqiq planlaşdırılan göstəricilər üçün.", 0],
    ["soft", "Yumşaq", "higher", [0.4, 0.7, 1.0, 1.5], "Nəticəsi qeyri-müəyyən olan göstəricilər üçün (patent, innovasiya).", 0],
    ["pct", "Faiz icrası", "higher", [0.75, 0.9, 1.0, 1.05], "Hədəfi faizlə ifadə olunan icra göstəriciləri üçün (məs. 95%).", 0],
    ["lower", "Standart (azalan)", "lower", [1.5, 1.1, 0.9, 0.5], "Aşağı nəticənin yaxşı olduğu göstəricilər üçün (iradlar, kənarlaşma).", 1],
  ] as const) tpl[k] = ins("target_templates", { name, direction, thresholds: [...thresholds], description, is_default, active: 1 });

  for (const [code, name, description] of [
    ["direct", "Birbaşa daxiletmə", "Faktiki nəticə birbaşa daxil edilir."],
    ["ratio", "Faiz nisbəti", "Faktiki nəticə = İcra olunan / Planlaşdırılan × 100."],
    ["sum", "Cəm", "Faktiki nəticə input sahələrinin cəmidir."],
    ["weighted_sum", "Əmsallı cəm", "Hər input sahəsi öz əmsalına vurulur və toplanır."],
    ["formula", "Xüsusi formula", "Faktiki nəticə admin tərəfindən təyin olunmuş formula ilə hesablanır."],
    ["scientific", "Elmi fəaliyyət kalkulyatoru", "Fəaliyyət sayı × baza bal × müəlliflik əmsalı."],
  ]) ins("calc_methods", { code, name, description, active: 1 });

  ([
    ["activity", "art_if", "İmpakt faktorlu jurnalda məqalə", 10],
    ["activity", "art_scopus", "Scopus / Web of Science indeksli məqalə", 8],
    ["activity", "art_local", "Respublika jurnalında məqalə", 4],
    ["activity", "conf_intl", "Beynəlxalq konfrans materialı", 3],
    ["activity", "conf_local", "Respublika konfransı materialı", 2],
    ["activity", "monograph", "Monoqrafiya", 15],
    ["activity", "textbook", "Dərslik və ya dərs vəsaiti", 10],
    ["activity", "patent", "Patent", 12],
    ["activity", "report", "Elmi-texniki hesabat", 5],
    ["authorship", "sole", "Tək müəllif", 1],
    ["authorship", "first", "Birinci müəllif", 0.8],
    ["authorship", "co", "Həmmüəllif", 0.5],
  ] as const).forEach(([group_code, code, name, value], sort) => ins("coefficients", { group_code, code, name, value, sort }));

  const P = (...k: string[]) => k.map((x) => pos[x]);
  const kpi = (name: string, description: string, c: string, unit: string, method: string, direction: string, t: string,
    recommended_target: number | null, input_fields: unknown[] = [], formula: string | null = null, recommended_positions: number[] = []) =>
    ins("kpi_catalog", {
      name, description, category_id: cat[c], unit, method, direction, template_id: tpl[t], recommended_target,
      input_fields, formula, recommended_positions, active: 1, created_at: ts,
    });

  const K: Record<string, number> = {};
  K.articles = kpi("Məqalə sayı", "Rəyçili jurnallarda dərc olunmuş məqalələrin sayı.", "science", "ədəd", "direct", "higher", "std", 2, [], null, P("lead_sci", "senior_sci"));
  K.sci = kpi("Elmi-texniki fəaliyyət üzrə ümumi bal", "Nəşrlər, konfranslar, patentlər üzrə müəlliflik əmsalı nəzərə alınmaqla hesablanan bal.", "science", "bal", "scientific", "higher", "std", 30, [], null, P("lead_sci", "senior_sci"));
  K.conf = kpi("Konfrans çıxışları", "Elmi konfrans və seminarlarda məruzələrin sayı.", "science", "ədəd", "direct", "higher", "std", 2, [], null, P("lead_sci", "senior_sci", "geo"));
  K.reports = kpi("Hazırlanmış geoloji hesabatlar", "Təhvil verilmiş geoloji və texniki hesabatların sayı.", "project", "ədəd", "direct", "higher", "std", 4, [], null, P("geo", "chief_eng"));
  K.stages = kpi("Layihə mərhələlərinin vaxtında icrası", "Vaxtında tamamlanmış mərhələlərin plana nisbəti.", "project", "%", "ratio", "higher", "pct", 95,
    [{ key: "numerator", label: "Vaxtında icra olunan mərhələlər" }, { key: "denominator", label: "Planlaşdırılan mərhələlər" }], null, P("pm", "chief_eng", "geo"));
  K.budget = kpi("Büdcədən kənarlaşma", "Faktiki xərclərin plan büdcədən kənarlaşma faizi.", "project", "%", "formula", "lower", "lower", 5,
    [{ key: "plan", label: "Plan büdcə (AZN)" }, { key: "fact", label: "Faktiki xərc (AZN)" }], "abs(fact - plan) / plan * 100", P("pm"));
  K.remarks = kpi("Sənədlərə dair iradların sayı", "Yoxlama zamanı qeydə alınmış əsaslı iradlar.", "quality", "ədəd", "direct", "lower", "lower", 3, [], null, P("geo", "spec", "chief_eng"));
  K.firstpass = kpi("Sənədlərin ilk təqdimatda qəbulu", "Düzəlişsiz qəbul olunmuş sənədlərin payı.", "quality", "%", "ratio", "higher", "pct", 90,
    [{ key: "numerator", label: "İlk təqdimatda qəbul olunan" }, { key: "denominator", label: "Ümumi təqdim olunan" }], null, P("spec", "geo"));
  K.tasks = kpi("Tapşırıqların vaxtında icrası", "Rəhbərlik tərəfindən verilmiş tapşırıqların vaxtında icra faizi.", "management", "%", "ratio", "higher", "pct", 95,
    [{ key: "numerator", label: "Vaxtında icra olunan" }, { key: "denominator", label: "Ümumi tapşırıqlar" }], null, P("head", "pm", "spec", "analyst"));
  K.team = kpi("Bölmə əməkdaşlarının orta KPI balı", "Tabelikdə olan əməkdaşların yekun KPI ortalaması.", "management", "bal", "direct", "higher", "strict", 3.5, [], null, P("head"));
  K.innov = kpi("Tətbiq olunmuş səmərələşdirici təkliflər", "İstehsalatda tətbiq olunmuş təkliflərin sayı.", "innovation", "ədəd", "direct", "higher", "soft", 1, [], null, P("chief_eng", "lead_sci"));
  K.patents = kpi("Patent müraciətləri", "Hazırlanmış və təqdim olunmuş patent müraciətləri.", "innovation", "ədəd", "direct", "higher", "soft", 1);
  K.training = kpi("Təlim saatları", "Daxili və xarici təlimlərdə iştirak saatları.", "development", "saat", "sum", "higher", "std", 40,
    [{ key: "internal", label: "Daxili təlimlər (saat)" }, { key: "external", label: "Xarici təlimlər (saat)" }], null, P("spec", "geo", "analyst"));
  K.certs = kpi("Peşəkar sertifikatlar", "Əldə olunmuş peşəkar sertifikatların sayı.", "development", "ədəd", "direct", "higher", "soft", 1);
  K.mentor = kpi("Mentorluq fəaliyyəti", "Keçirilmiş təlimlər və gənc mütəxəssislərlə iş saatları üzrə bal.", "development", "bal", "weighted_sum", "higher", "std", 20,
    [{ key: "sessions", label: "Keçirilmiş təlimlər", coef: 3 }, { key: "hours", label: "Mentorluq saatları", coef: 0.5 }], null, P("lead_sci", "head", "chief_eng"));
  K.events = kpi("İctimai tədbirlərdə iştirak", "Təşkilatın ictimai və elmi-maarifləndirici tədbirlərində iştirak.", "other", "ədəd", "direct", "higher", "std", 2);

  const thisYear = new Date().getFullYear();
  for (const y of [thisYear - 2, thisYear - 1]) ins("evaluation_years", { year: y, status: "closed" });
  ins("evaluation_years", { year: thisYear, status: "open" });

  s.t.role_permissions = [{ role: "analyst", permission: "analytics.view" }];
  s.t.settings = [
    { key: "org_name", value: "NQETLİ" },
    { key: "report_note", value: "Hesabat NQETLİ KPI Calculator sistemi vasitəsilə hazırlanıb." },
    { key: "session_hours", value: "12" },
  ];

  const emp = (full_name: string, tabel_no: string, p: string, d: string, email = "") =>
    ins("employees", { full_name, tabel_no, position_id: pos[p], department_id: dep[d], email, active: 1, created_at: ts });
  const leyla = emp("Leyla Məmmədova", "1001", "lead_sci", "ETL", "l.mammadova@nqetli.az");
  const reshad = emp("Rəşad Əliyev", "1002", "geo", "GEO", "r.aliyev@nqetli.az");
  const nigar = emp("Nigar Hüseynova", "1003", "pm", "LAY", "n.huseynova@nqetli.az");
  const orxan = emp("Orxan Quliyev", "1004", "analyst", "APŞ", "o.quliyev@nqetli.az");
  for (const [n, t, p, d] of [
    ["Elşən Rzayev", "1005", "head", "GEO"], ["Səbinə Kazımova", "1006", "head", "KNŞ"], ["Tural Babayev", "1007", "senior_sci", "ETL"],
    ["Aynur Səfərova", "1008", "senior_sci", "ETL"], ["Kamran Nəsirov", "1009", "geo", "GEO"], ["Günay İsmayılova", "1010", "spec", "KNŞ"],
    ["Fərid Həsənov", "1011", "chief_eng", "LAY"], ["Ülviyyə Cəfərova", "1012", "spec", "APŞ"], ["Vüsal Abbasov", "1013", "geo", "GEO"],
    ["Şəbnəm Mirzəyeva", "1014", "pm", "LAY"], ["İlqar Musayev", "1015", "spec", "KNŞ"], ["Gülnar Əhmədova", "1016", "senior_sci", "ETL"],
  ]) emp(n, t, p, d);

  // Demo passwords are public test credentials, kept as plain text on purpose.
  const user = (login: string, password: string, employee_id: number, role: Role) =>
    ins("users", { login, password, employee_id, role, active: 1, last_login: null, created_at: ts });
  const uLeyla = user("admin", "admin123", leyla, "admin");
  const uReshad = user("r.aliyev", "demo123", reshad, "employee");
  user("n.huseynova", "demo123", nigar, "employee");
  user("o.quliyev", "demo123", orxan, "analyst");

  const item = (catalogId: number, target: number, actual: number | null, weight: number, extra: Partial<CalcItem> = {}): CalcItem => {
    const c = s.t.kpi_catalog.find((r) => r.id === catalogId)!;
    return {
      uid: newUid(), catalog_id: catalogId, name: c.name, description: c.description, category_id: c.category_id, unit: c.unit,
      method: c.method, direction: c.direction, target, actual, weight, template_id: c.template_id, custom_thresholds: null,
      input_fields: structuredClone(c.input_fields), values: {}, entries: [], formula: c.formula, notes: "", ...extra,
    };
  };
  const seedCalc = (userId: number, year: number, items: CalcItem[]) => {
    const { summary } = evaluateWith(s, items);
    ins("calculations", {
      user_id: userId, year, status: "saved", items, item_count: summary.count, completed_count: summary.completed,
      total_weight: summary.totalWeight, total_score: summary.final,
      created_at: `${year}-12-20 10:00:00`, updated_at: `${year}-12-27 16:30:00`, saved_at: `${year}-12-27 16:30:00`,
    });
  };
  const y1 = thisYear - 1, y2 = thisYear - 2;
  seedCalc(uReshad, y1, [
    item(K.reports, 4, 5, 30),
    item(K.stages, 95, null, 25, { values: { numerator: 12, denominator: 13 } }),
    item(K.remarks, 3, 2, 20),
    item(K.conf, 2, 2, 10),
    item(K.training, 40, null, 15, { values: { internal: 30, external: 16 } }),
  ]);
  seedCalc(uReshad, y2, [
    item(K.reports, 3, 3, 40),
    item(K.remarks, 4, 5, 30),
    item(K.training, 30, null, 30, { values: { internal: 16, external: 8 } }),
  ]);
  seedCalc(uLeyla, y1, [
    item(K.articles, 2, 3, 25),
    item(K.sci, 30, null, 35, { entries: [
      { activity: "art_scopus", count: 2, authorship: "first" }, { activity: "art_local", count: 3, authorship: "sole" },
      { activity: "conf_intl", count: 2, authorship: "co" }, { activity: "report", count: 2, authorship: "first" },
    ] }),
    item(K.mentor, 20, null, 20, { values: { sessions: 4, hours: 18 } }),
    item(K.innov, 1, 1, 20),
  ]);
  for (const r of s.t.calculations) for (const it of r.items as CalcItem[]) {
    if (it.catalog_id) (s.t.catalog_usage ??= []).push({ user_id: r.user_id, catalog_id: it.catalog_id, used_at: r.updated_at });
  }
  return s;
}

/* ───────── Domain helpers (ports of server/domain.ts) ───────── */

function templatesOf(s: Store = db): TargetTemplate[] {
  return [...(s.t.target_templates ?? [])].sort((a, b) => a.id - b.id) as TargetTemplate[];
}

function sciOf(s: Store = db): ScientificContext {
  const rows = [...(s.t.coefficients ?? [])].sort((a, b) => a.sort - b.sort || a.id - b.id);
  const pick = (g: string) => rows.filter((r) => r.group_code === g).map(({ code, name, value }) => ({ code, name, value }));
  return { activities: pick("activity"), authorship: pick("authorship") };
}

function evaluateWith(s: Store, items: CalcItem[]) {
  const templates = templatesOf(s);
  const ctx = sciOf(s);
  const results = items.map((i) => evaluateItem(i, templates, ctx));
  items.forEach((it, i) => { if (it.method !== "direct") it.actual = results[i].actual; });
  return { results, summary: summarize(items, results) };
}

interface SessionUser { id: number; login: string; role: Role; employee_id: number | null }

function permissionsFor(role: Role): Permission[] {
  if (role === "admin") return PERMISSIONS.map((p) => p.key);
  return T("role_permissions").filter((r) => r.role === role).map((r) => r.permission);
}

function employeeInfo(employeeId: number | null) {
  const e = employeeId ? byId("employees", employeeId) : undefined;
  if (!e) return null;
  return {
    id: e.id, full_name: e.full_name, tabel_no: e.tabel_no, position_id: e.position_id,
    position: byId("positions", e.position_id)?.name ?? null, department: byId("departments", e.department_id)?.name ?? null,
  };
}

function buildMe(u: SessionUser): Me {
  return { id: u.id, login: u.login, role: u.role, permissions: permissionsFor(u.role), employee: employeeInfo(u.employee_id) };
}

function sessionUser(): SessionUser | null {
  const id = Number(localStorage.getItem(SESSION_KEY));
  const u = id ? byId("users", id) : undefined;
  if (!u || !u.active) return null;
  return { id: u.id, login: u.login, role: u.role, employee_id: u.employee_id };
}

function yearStatus(year: number): "open" | "closed" | null {
  return T("evaluation_years").find((r) => r.year === year)?.status ?? null;
}

function sanitizeItems(raw: unknown): CalcItem[] {
  if (!Array.isArray(raw)) throw new HttpError(400, "Yanlış məlumat formatı.");
  const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);
  const methods = ["direct", "ratio", "sum", "weighted_sum", "formula", "scientific"];
  return raw.slice(0, 200).map((r: any) => {
    const thresholds = Array.isArray(r.custom_thresholds) && r.custom_thresholds.length === 4 && r.custom_thresholds.every((x: unknown) => num(x) != null)
      ? r.custom_thresholds.map(Number) : null;
    const values: Record<string, number | null> = {};
    if (r.values && typeof r.values === "object") for (const [k, v] of Object.entries(r.values)) values[String(k).slice(0, 40)] = num(v);
    return {
      uid: String(r.uid ?? "").slice(0, 40) || newUid(),
      catalog_id: num(r.catalog_id),
      name: String(r.name ?? "").slice(0, 300) || "Adsız göstərici",
      description: String(r.description ?? "").slice(0, 1000),
      category_id: num(r.category_id),
      unit: String(r.unit ?? "").slice(0, 40),
      method: methods.includes(r.method) ? r.method : "direct",
      direction: r.direction === "lower" ? "lower" : "higher",
      target: num(r.target),
      actual: num(r.actual),
      weight: num(r.weight),
      template_id: num(r.template_id),
      custom_thresholds: thresholds,
      input_fields: Array.isArray(r.input_fields)
        ? r.input_fields.slice(0, 20).map((f: any) => ({ key: String(f.key).slice(0, 40), label: String(f.label ?? "").slice(0, 120), ...(f.coef != null ? { coef: Number(f.coef) } : {}) }))
        : [],
      values,
      entries: Array.isArray(r.entries)
        ? r.entries.slice(0, 100).map((e: any) => ({ activity: String(e.activity ?? ""), count: num(e.count), authorship: String(e.authorship ?? "") }))
        : [],
      formula: r.formula ? String(r.formula).slice(0, 300) : null,
      notes: String(r.notes ?? "").slice(0, 2000),
    } as CalcItem;
  });
}

const findCalc = (userId: number, year: number) => T("calculations").find((r) => r.user_id === userId && r.year === year);

function saveCalculation(userId: number, year: number, items: CalcItem[], status?: "draft" | "saved") {
  const { summary } = evaluateWith(db, items);
  const ts = now();
  let row = findCalc(userId, year);
  const st = status ?? row?.status ?? "draft";
  const totals = { items, item_count: summary.count, completed_count: summary.completed, total_weight: summary.totalWeight, total_score: summary.final, status: st };
  if (row) Object.assign(row, totals, { updated_at: ts, saved_at: status === "saved" ? ts : row.saved_at });
  else {
    const id = insert(db, "calculations", { user_id: userId, year, ...totals, created_at: ts, updated_at: ts, saved_at: st === "saved" ? ts : null });
    row = byId("calculations", id)!;
  }
  for (const it of items) {
    if (it.catalog_id && !T("catalog_usage").some((u) => u.user_id === userId && u.catalog_id === it.catalog_id))
      T("catalog_usage").push({ user_id: userId, catalog_id: it.catalog_id, used_at: ts });
  }
  return { id: row.id, status: row.status, updated_at: row.updated_at, saved_at: row.saved_at };
}

function parseYear(v: unknown): number {
  const y = Number(v);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) throw new HttpError(400, "Yanlış il.");
  return y;
}

function buildReport(userId: number, year: number) {
  const calc = findCalc(userId, year);
  if (!calc) throw new HttpError(404, `${year} ili üçün hesablama tapılmadı.`);
  const u = byId("users", userId);
  const e = employeeInfo(u?.employee_id ?? null);
  const items = structuredClone(calc.items) as CalcItem[];
  const { results, summary } = evaluateWith(db, items);
  return {
    org: setting("org_name", "NQETLİ"), note: setting("report_note", ""), year,
    employee: e ? { full_name: e.full_name, tabel_no: e.tabel_no, position: e.position, department: e.department } : {},
    items, results, summary, updated_at: calc.updated_at,
  };
}

/* ───────── Excel (browser build of exceljs, loaded on demand) ───────── */

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
async function excel() {
  const m: any = await import("exceljs");
  return (m.default ?? m) as typeof import("exceljs");
}

async function reportXlsx(r: ReturnType<typeof buildReport>): Promise<Blob> {
  const ExcelJS = await excel();
  const wb = new ExcelJS.Workbook();
  wb.creator = "NQETLİ KPI Calculator";
  const ws = wb.addWorksheet(`KPI ${r.year}`, { pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true } });
  ws.columns = [{ width: 5 }, { width: 46 }, { width: 12 }, { width: 12 }, { width: 14 }, { width: 12 }, { width: 10 }, { width: 12 }];
  ws.addRow([`${r.org} — KPI hesablaması, ${r.year}`]).font = { bold: true, size: 14 };
  ws.addRow([]);
  const emp = r.employee as Record<string, string | null | undefined>;
  for (const [k, v] of [["Ad və soyad", emp.full_name], ["Vəzifə", emp.position], ["Struktur bölmə", emp.department], ["Tabel nömrəsi", emp.tabel_no]]) {
    ws.addRow(["", k, v ?? "—"]).getCell(2).font = { color: { argb: "FF71717A" } };
  }
  ws.addRow([]);
  const head = ws.addRow(["№", "KPI göstəricisi", "Ölçü vahidi", "Hədəf", "Faktiki nəticə", "Ağırlıq (%)", "Qiymət", "Çəkili bal"]);
  head.font = { bold: true };
  head.eachCell((c) => {
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF4F4F5" } };
    c.border = { bottom: { style: "thin", color: { argb: "FFD4D4D8" } } };
  });
  r.items.forEach((it, i) => {
    const res = r.results[i];
    const row = ws.addRow([i + 1, it.name, it.unit, it.target, res.actual, it.weight, res.score, res.weighted]);
    row.eachCell((c) => (c.border = { bottom: { style: "hair", color: { argb: "FFE4E4E7" } } }));
    [4, 5, 6, 7, 8].forEach((c) => (row.getCell(c).alignment = { horizontal: "right" }));
    row.getCell(8).numFmt = "0.00";
  });
  ws.addRow([]);
  const s = r.summary;
  const total = ws.addRow(["", "Yekun KPI balı", "", "", "", "", "", s.final == null ? "—" : s.final]);
  total.font = { bold: true, size: 12 };
  total.getCell(8).numFmt = "0.00";
  ws.addRow(["", "Qiymətləndirmə", resultLabel(s.final).label]);
  ws.addRow(["", "Ümumi ağırlıq", `${s.totalWeight}%`]);
  ws.addRow(["", "Hədəfə çatan göstəricilər", `${s.met} / ${s.count}`]);
  if (s.missingActual) ws.addRow(["", "Natamam göstəricilər", `${s.missingActual} göstəricinin faktiki nəticəsi daxil edilməyib`]);
  const wm = weightMessage(s.totalWeight);
  if (wm) ws.addRow(["", "Qeyd", wm]);
  ws.addRow([]);
  ws.addRow(["", `Tarix: ${new Date().toLocaleDateString("az-AZ")}`]).font = { color: { argb: "FF71717A" }, size: 9 };
  return new Blob([await wb.xlsx.writeBuffer()], { type: XLSX_TYPE });
}

/* ───────── Admin helpers (ports of server/routes-admin.ts) ───────── */

function entityOr404(key: string): EntityDef {
  const e = getEntity(key);
  if (!e) throw new HttpError(404, "Bölmə tapılmadı.");
  return e;
}

function checkPerm(u: SessionUser, p: Permission) {
  if (!permissionsFor(u.role).includes(p)) throw new HttpError(403, "Bu bölmə üçün səlahiyyətiniz yoxdur.");
}

function publicRow(r: Row) {
  const { password: _p, ...out } = r;
  return structuredClone(out);
}

function writableFields(e: EntityDef): EntityField[] {
  const extra = e.key === "kpi-catalog" ? ["input_fields", "formula"] : [];
  return e.fields.filter((f) => f.type !== "date" && (!f.formHidden || extra.includes(f.key)));
}

function coerce(f: EntityField, v: unknown): unknown {
  if (v === undefined) return undefined;
  if (v === "" || v === null) return f.type === "boolean" ? 0 : f.json ? (f.type === "multiselect" ? [] : null) : null;
  switch (f.type) {
    case "number": { const n = Number(String(v).replace(",", ".")); if (!Number.isFinite(n)) throw new HttpError(400, `"${f.label}" ədəd olmalıdır.`); return n; }
    case "boolean": return v === true || v === 1 || v === "1" || v === "true" || v === "Bəli" ? 1 : 0;
    case "select": return f.source ? Number(v) : String(v);
    default: return f.json ? structuredClone(v) : String(v).trim();
  }
}

function validate(e: EntityDef, data: Row, id: number | null) {
  for (const f of writableFields(e)) {
    const v = data[f.key];
    if (f.required && (id == null || v !== undefined) && (v == null || v === "")) throw new HttpError(400, `"${f.label}" sahəsi tələb olunur.`);
    if (f.unique && v != null && v !== "" && T(e.table).some((r) => r[f.key] === v && r.id !== id))
      throw new HttpError(409, `"${f.label}" dəyəri artıq mövcuddur: ${v}`);
  }
  if (e.key === "target-templates" && data.thresholds !== undefined) {
    const t = data.thresholds;
    const dir = data.direction ?? (id ? byId("target_templates", id)?.direction : "higher");
    if (!Array.isArray(t) || t.length !== 4 || t.some((x) => typeof x !== "number" || !(x >= 0))) throw new HttpError(400, "4 interval dəyəri daxil edilməlidir.");
    for (let i = 1; i < 4; i++) if (dir === "higher" ? t[i] <= t[i - 1] : t[i] >= t[i - 1])
      throw new HttpError(400, dir === "higher" ? "İntervallar artan sırada olmalıdır." : "İntervallar azalan sırada olmalıdır.");
  }
  if (e.key === "kpi-catalog" && data.method === "formula") {
    const err = validateFormula(String(data.formula ?? ""), (data.input_fields as any[]) ?? []);
    if (err) throw new HttpError(400, `Formula xətası: ${err}`);
  }
}

function prepareData(e: EntityDef, body: Row, id: number | null): Row {
  const data: Row = {};
  for (const f of writableFields(e)) {
    if (f.type === "password") continue;
    if (f.createOnly && id != null) continue;
    const v = coerce(f, body[f.key]);
    if (v !== undefined) data[f.key] = v;
    else if (id == null && f.defaultValue !== undefined) data[f.key] = structuredClone(f.defaultValue);
  }
  if (e.key === "users") {
    if (body.password) {
      if (String(body.password).length < 6) throw new HttpError(400, "Şifrə ən azı 6 simvol olmalıdır.");
      data.password = String(body.password);
    } else if (id == null) throw new HttpError(400, "Yeni istifadəçi üçün şifrə tələb olunur.");
    if (data.login) data.login = String(data.login).toLowerCase();
  }
  return data;
}

const collator = new Intl.Collator("az");
function sortRows(rows: Row[], orderBy?: string) {
  if (!orderBy) return rows;
  const keys = orderBy.split(",").map((p) => { const [k, d] = p.trim().split(/\s+/); return { k, desc: d?.toUpperCase() === "DESC" }; });
  return rows.sort((a, b) => {
    for (const { k, desc } of keys) {
      const x = a[k], y = b[k];
      const c = x == null ? (y == null ? 0 : -1) : y == null ? 1 : typeof x === "number" && typeof y === "number" ? x - y : collator.compare(String(x), String(y));
      if (c) return desc ? -c : c;
    }
    return 0;
  });
}

function listRows(e: EntityDef) {
  const rows = sortRows([...T(e.table)], e.orderBy).map(publicRow);
  return e.key === "audit" ? rows.slice(0, 2000) : rows;
}

function insertRow(e: EntityDef, data: Row) {
  const defaults: Row = { created_at: now() };
  if (["employees", "users", "target_templates", "kpi_catalog", "calc_methods"].includes(e.table)) defaults.active = 1;
  return insert(db, e.table, { ...defaults, ...data });
}

function afterWrite(e: EntityDef, id: number, data: Row) {
  if (e.key === "target-templates" && data.is_default === 1) {
    const dir = byId("target_templates", id)?.direction;
    for (const t of T("target_templates")) if (t.direction === dir && t.id !== id) t.is_default = 0;
  }
}

function deleteRow(u: SessionUser, e: EntityDef, id: number) {
  if (!e.canDelete || e.readonly) throw new HttpError(405, "Bu obyekt silinə bilməz.");
  if (e.key === "users" && id === u.id) throw new HttpError(409, "Öz hesabınızı silə bilməzsiniz.");
  if (e.key === "years") {
    const y = byId("evaluation_years", id);
    const n = y ? T("calculations").filter((c) => c.year === y.year).length : 0;
    if (n) throw new HttpError(409, `${y!.year} ilinə aid ${n} hesablama var. Əvəzində ili bağlayın.`);
  }
  db.t[e.table] = T(e.table).filter((r) => r.id !== id);
  // emulate ON DELETE SET NULL / CASCADE for the references the UI relies on
  const nullify = (table: string, col: string) => T(table).forEach((r) => { if (r[col] === id) r[col] = null; });
  if (e.table === "departments") nullify("employees", "department_id");
  if (e.table === "positions") nullify("employees", "position_id");
  if (e.table === "employees") nullify("users", "employee_id");
  if (e.table === "categories") nullify("kpi_catalog", "category_id");
  if (e.table === "target_templates") nullify("kpi_catalog", "template_id");
  if (e.table === "users") for (const t of ["calculations", "favorites", "catalog_usage", "personal_templates"]) db.t[t] = T(t).filter((r) => r.user_id !== id);
  if (e.table === "kpi_catalog") for (const t of ["favorites", "catalog_usage"]) db.t[t] = T(t).filter((r) => r.catalog_id !== id);
}

function optionsFor(key: string): { value: any; label: string }[] {
  const opt = (table: string, label: (r: Row) => string, order: string) =>
    sortRows([...T(table)], order).map((r) => ({ value: r.id, label: label(r) }));
  switch (key) {
    case "departments": return opt("departments", (r) => r.name, "name");
    case "positions": return opt("positions", (r) => r.name, "name");
    case "categories": return opt("categories", (r) => r.name, "sort, name");
    case "employees": return opt("employees", (r) => `${r.full_name} (${r.tabel_no})`, "full_name");
    case "target-templates": return opt("target_templates", (r) => r.name, "name");
    default: return [];
  }
}

function calculationsFor(year: number | null) {
  const rows = T("calculations").filter((c) => !year || c.year === year).map((c) => {
    const u = byId("users", c.user_id);
    const e = u?.employee_id ? byId("employees", u.employee_id) : undefined;
    return {
      id: c.id, user_id: c.user_id, year: c.year, status: c.status, item_count: c.item_count, completed_count: c.completed_count,
      total_weight: c.total_weight, total_score: c.total_score, updated_at: c.updated_at, saved_at: c.saved_at,
      full_name: e?.full_name ?? null, tabel_no: e?.tabel_no ?? null,
      department: e ? byId("departments", e.department_id)?.name ?? null : null,
      position: e ? byId("positions", e.position_id)?.name ?? null : null,
    };
  });
  return rows.sort((a, b) => b.year - a.year || collator.compare(a.full_name ?? "", b.full_name ?? ""));
}

function reportData(year: number) {
  const calcs = calculationsFor(year);
  const byDepartment = sortRows([...T("departments")], "name").map((d) => {
    const cs = calcs.filter((c) => c.department === d.name);
    const scored = cs.filter((c) => c.total_score != null).map((c) => c.total_score as number);
    return {
      department: d.name,
      employees: T("employees").filter((e) => e.department_id === d.id && e.active).length,
      calculations: cs.length,
      saved: cs.filter((c) => c.status === "saved").length,
      average: scored.length ? Math.round((scored.reduce((a, b) => a + b, 0) / scored.length) * 100) / 100 : null,
      min: scored.length ? Math.min(...scored) : null,
      max: scored.length ? Math.max(...scored) : null,
    };
  });
  const bands = ["Hədəfdən xeyli üstün nəticə", "Hədəfdən üstün nəticə", "Hədəfə uyğun nəticə", "Hədəfdən aşağı nəticə", "Qeyri-qənaətbəxş nəticə"];
  const distribution = bands.map((label) => ({ label, count: calcs.filter((c) => c.total_score != null && resultLabel(c.total_score).label === label).length }));
  return { year, byDepartment, distribution, total: calcs.length, scored: calcs.filter((c) => c.total_score != null).length };
}

/* ───────── Router ───────── */

type Result = { json: unknown } | { blob: Blob; filename: string };
type Ctx = { method: string; path: string; query: URLSearchParams; body: any };

async function route({ method, path, query, body }: Ctx): Promise<Result> {
  const m = (re: RegExp) => re.exec(path);
  let p: RegExpExecArray | null;

  /* auth */
  if (method === "POST" && path === "/api/auth/login") {
    const login = String(body?.login ?? "").trim().toLowerCase();
    const u = T("users").find((r) => String(r.login).toLowerCase() === login);
    if (!u || !u.active || u.password !== String(body?.password ?? "")) throw new HttpError(401, "Login və ya şifrə yanlışdır.");
    u.last_login = now();
    localStorage.setItem(SESSION_KEY, String(u.id));
    audit({ id: u.id, login: u.login }, "login", "session", u.id);
    return { json: buildMe({ id: u.id, login: u.login, role: u.role, employee_id: u.employee_id }) };
  }
  if (method === "POST" && path === "/api/auth/logout") { localStorage.removeItem(SESSION_KEY); return { json: { ok: true } }; }
  if (method === "GET" && path === "/api/auth/me") { const u = sessionUser(); return { json: u ? buildMe(u) : null }; }

  const u = sessionUser();
  if (!u) throw new HttpError(401, "Sessiya bitib. Yenidən daxil olun.");

  /* admin */
  if (path.startsWith("/api/admin/")) {
    if (!permissionsFor(u.role).length) throw new HttpError(403, "Bu əməliyyat üçün səlahiyyətiniz yoxdur.");
    return adminRoute(u, { method, path, query, body });
  }

  /* employee */
  if (method === "GET" && path === "/api/bootstrap") {
    return { json: {
      years: sortRows(T("evaluation_years").map((y) => ({ id: y.id, year: y.year, status: y.status })), "year DESC"),
      categories: sortRows(T("categories").map(({ id, name, slug, sort }) => ({ id, name, slug, sort })), "sort, name"),
      templates: templatesOf().filter((t) => t.active), allTemplates: templatesOf(), sci: sciOf(), org: setting("org_name", "NQETLİ"),
    } };
  }
  if (method === "GET" && path === "/api/catalog") {
    const me = buildMe(u);
    const fav = new Set(T("favorites").filter((f) => f.user_id === u.id).map((f) => f.catalog_id));
    const recent = new Map(T("catalog_usage").filter((r) => r.user_id === u.id).map((r) => [r.catalog_id, r.used_at]));
    const cats = new Map(T("categories").map((c) => [c.id, c]));
    const rows = T("kpi_catalog").filter((k) => k.active).map((k) => ({ ...structuredClone(k), category_name: cats.get(k.category_id)?.name ?? null }) as CatalogItem)
      .sort((a, b) => (cats.get(a.category_id)?.sort ?? 0) - (cats.get(b.category_id)?.sort ?? 0) || collator.compare(a.name, b.name));
    return { json: rows.map((r) => ({
      ...r, favorite: fav.has(r.id),
      recommended: me.employee?.position_id != null && r.recommended_positions.includes(me.employee.position_id),
      recent_at: recent.get(r.id) ?? null,
    })) };
  }
  if (method === "POST" && (p = m(/^\/api\/catalog\/(\d+)\/favorite$/))) {
    const id = Number(p[1]), on = !!body?.favorite;
    db.t.favorites = T("favorites").filter((f) => !(f.user_id === u.id && f.catalog_id === id));
    if (on) T("favorites").push({ user_id: u.id, catalog_id: id });
    return { json: { favorite: on } };
  }
  if (path === "/api/personal-templates") {
    if (method === "GET") return { json: T("personal_templates").filter((r) => r.user_id === u.id).sort((a, b) => b.id - a.id).map((r) => ({ id: r.id, ...r.data })) };
    if (method === "POST") {
      const [item] = sanitizeItems([body]);
      const { uid: _u, actual: _a, weight: _w, values: _v, entries: _e, catalog_id: _c, ...data } = item;
      const id = insert(db, "personal_templates", { user_id: u.id, data, created_at: now() });
      return { json: { id, ...data } };
    }
  }
  if (method === "DELETE" && (p = m(/^\/api\/personal-templates\/(\d+)$/))) {
    db.t.personal_templates = T("personal_templates").filter((r) => !(r.id === Number(p![1]) && r.user_id === u.id));
    return { json: { ok: true } };
  }
  if ((p = m(/^\/api\/calculations\/(\d+)$/))) {
    const year = parseYear(p[1]);
    if (method === "GET") {
      const c = findCalc(u.id, year);
      return { json: c
        ? { id: c.id, year, status: c.status, items: structuredClone(c.items), updated_at: c.updated_at, saved_at: c.saved_at }
        : { id: null, year, status: "draft", items: [], updated_at: null, saved_at: null } };
    }
    if (method === "PUT") {
      const ys = yearStatus(year);
      if (!ys) throw new HttpError(404, "Qiymətləndirmə ili tapılmadı.");
      if (ys === "closed") throw new HttpError(409, `${year} ili bağlanıb. Dəyişiklik etmək mümkün deyil.`);
      const items = sanitizeItems(body?.items);
      const status = body?.status === "saved" ? "saved" : undefined;
      const row = saveCalculation(u.id, year, items, status);
      if (status) audit(u, "calculation.save", "calculation", row.id, `${year}: ${items.length} KPI`);
      return { json: { ...row, items: structuredClone(items) } };
    }
  }
  if (method === "POST" && (p = m(/^\/api\/calculations\/(\d+)\/copy-from\/(\d+)$/))) {
    const year = parseYear(p[1]), from = parseYear(p[2]);
    if (yearStatus(year) !== "open") throw new HttpError(409, `${year} ili hesablama üçün açıq deyil.`);
    const src = findCalc(u.id, from);
    if (!src) throw new HttpError(404, `${from} ili üçün hesablama tapılmadı.`);
    const dst = findCalc(u.id, year);
    const mode = body?.mode === "replace" ? "replace" : "append";
    if (dst?.items.length && !body?.mode) throw new HttpError(409, `${year} ilində artıq ${dst.items.length} göstərici var.`);
    const inc = !!body?.includeActuals;
    const copied: CalcItem[] = structuredClone(src.items as CalcItem[]).map((it) => ({
      ...it, uid: newUid(), actual: inc ? it.actual : null, values: inc ? it.values : {}, entries: inc ? it.entries : [],
    }));
    const items = mode === "replace" || !dst ? copied : [...structuredClone(dst.items as CalcItem[]), ...copied];
    const row = saveCalculation(u.id, year, items, "draft");
    audit(u, "calculation.copy", "calculation", row.id, `${from} → ${year}`);
    return { json: { id: row.id, year, status: row.status, items: structuredClone(items), updated_at: row.updated_at, saved_at: row.saved_at } };
  }
  if (method === "GET" && path === "/api/history") {
    return { json: T("calculations").filter((c) => c.user_id === u.id).sort((a, b) => b.year - a.year).map((c) => ({
      year: c.year, item_count: c.item_count, total_weight: c.total_weight, total_score: c.total_score, completed_count: c.completed_count,
      status: c.status, updated_at: c.updated_at, year_status: yearStatus(c.year),
    })) };
  }
  const target = () => {
    const q = query.get("user");
    if (!q || Number(q) === u.id) return u.id;
    if (!permissionsFor(u.role).includes("analytics.view")) throw new HttpError(403, "Bu əməliyyat üçün səlahiyyətiniz yoxdur.");
    return Number(q);
  };
  if (method === "GET" && (p = m(/^\/api\/report\/(\d+)$/))) return { json: buildReport(target(), parseYear(p[1])) };
  if (method === "GET" && (p = m(/^\/api\/calculations\/(\d+)\/export\.xlsx$/))) {
    const r = buildReport(target(), parseYear(p[1]));
    return { blob: await reportXlsx(r), filename: `KPI_${r.year}_${(r.employee.full_name ?? "hesabat").replace(/\s+/g, "_")}.xlsx` };
  }
  throw new HttpError(404, "Tapılmadı.");
}

async function adminRoute(u: SessionUser, { method, path, query, body }: Ctx): Promise<Result> {
  const m = (re: RegExp) => re.exec(path);
  let p: RegExpExecArray | null;

  if ((p = m(/^\/api\/admin\/entities\/([\w-]+)\/export\.xlsx$/)) && method === "GET") {
    const e = entityOr404(p[1]);
    checkPerm(u, e.permission);
    const fields = e.fields.filter((f) => f.type !== "password" && !(f.formHidden && f.tableHidden));
    const lookups = new Map<string, Map<any, string>>();
    for (const f of fields) {
      const opts = f.source ? optionsFor(f.source) : f.options;
      if (opts) lookups.set(f.key, new Map(opts.map((o) => [o.value, o.label])));
    }
    const ExcelJS = await excel();
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(e.title.slice(0, 30));
    ws.columns = fields.map((f) => ({ header: f.label, key: f.key, width: Math.max(14, f.label.length + 4) }));
    ws.getRow(1).font = { bold: true };
    for (const r of listRows(e)) {
      const out: Row = {};
      for (const f of fields) {
        const v = r[f.key];
        const lk = lookups.get(f.key);
        if (f.type === "boolean") out[f.key] = v ? "Bəli" : "Xeyr";
        else if (f.type === "multiselect" && Array.isArray(v)) out[f.key] = v.map((x) => lk?.get(x) ?? x).join(", ");
        else if (f.type === "thresholds" && Array.isArray(v)) out[f.key] = v.join("; ");
        else if (f.json && v != null && typeof v === "object") out[f.key] = JSON.stringify(v);
        else out[f.key] = lk ? lk.get(v) ?? v ?? "" : v ?? "";
      }
      ws.addRow(out);
    }
    return { blob: new Blob([await wb.xlsx.writeBuffer()], { type: XLSX_TYPE }), filename: `${e.title}.xlsx` };
  }

  if ((p = m(/^\/api\/admin\/entities\/([\w-]+)\/bulk-delete$/)) && method === "POST") {
    const e = entityOr404(p[1]);
    checkPerm(u, e.permission);
    const ids: number[] = (body?.ids ?? []).map(Number).filter(Number.isFinite);
    const snapshot = structuredClone(db.t);
    try { for (const id of ids) deleteRow(u, e, id); } catch (err) { db.t = snapshot; throw err; }
    audit(u, "bulk-delete", e.key, null, `${ids.length} qeyd`);
    return { json: { deleted: ids.length } };
  }

  if ((p = m(/^\/api\/admin\/entities\/([\w-]+)\/import$/)) && method === "POST") {
    const e = entityOr404(p[1]);
    checkPerm(u, e.permission);
    if (!e.canImport) throw new HttpError(405, "Bu bölmə üçün import mümkün deyil.");
    const file = body instanceof FormData ? body.get("file") : null;
    if (!(file instanceof Blob)) throw new HttpError(400, "Fayl seçilməyib.");
    const ExcelJS = await excel();
    const wb = new ExcelJS.Workbook();
    try { await wb.xlsx.load(await file.arrayBuffer()); } catch { throw new HttpError(400, "Fayl oxunmadı. .xlsx formatında fayl seçin."); }
    const ws = wb.worksheets[0];
    if (!ws) throw new HttpError(400, "Faylda vərəq tapılmadı.");
    const fields = writableFields(e).filter((f) => !f.json || f.type === "multiselect");
    const header: (EntityField | undefined)[] = [];
    ws.getRow(1).eachCell((c, col) => {
      const h = String(c.text ?? "").trim().toLowerCase();
      header[col] = fields.find((f) => f.label.toLowerCase() === h || f.key.toLowerCase() === h);
    });
    if (!header.some(Boolean)) throw new HttpError(400, "Sütun başlıqları tanınmadı. Əvvəlcə ixrac edib nümunə kimi istifadə edin.");
    const uniqueField = e.fields.find((f) => f.unique);
    const optionMaps = new Map<string, Map<string, any>>();
    for (const f of fields) {
      const opts = f.source ? optionsFor(f.source) : f.options;
      if (opts) optionMaps.set(f.key, new Map(opts.map((o) => [String(o.label).toLowerCase(), o.value])));
    }
    let created = 0, updated = 0;
    const errors: string[] = [];
    ws.eachRow((row, n) => {
      if (n === 1) return;
      const b: Row = {};
      row.eachCell((c, col) => {
        const f = header[col];
        if (!f) return;
        let v: any = c.text?.trim() ?? "";
        const om = optionMaps.get(f.key);
        if (om && v !== "") {
          if (f.type === "multiselect") v = v.split(",").map((x: string) => om.get(x.trim().toLowerCase())).filter((x: any) => x != null);
          else v = om.get(v.toLowerCase()) ?? v;
        }
        b[f.key] = v;
      });
      try {
        const existing = uniqueField && b[uniqueField.key] ? T(e.table).find((r) => String(r[uniqueField.key]) === String(b[uniqueField.key])) : undefined;
        const id = existing?.id ?? null;
        const data = prepareData(e, b, id);
        validate(e, data, id);
        if (existing) { Object.assign(existing, data); updated++; } else { insertRow(e, data); created++; }
      } catch (err) {
        errors.push(`Sətir ${n}: ${(err as Error).message}`);
      }
    });
    audit(u, "import", e.key, null, `${created} yeni, ${updated} yenilənib, ${errors.length} xəta`);
    return { json: { created, updated, errors: errors.slice(0, 20) } };
  }

  if ((p = m(/^\/api\/admin\/entities\/([\w-]+)\/(\d+)$/))) {
    const e = entityOr404(p[1]);
    checkPerm(u, e.permission);
    const id = Number(p[2]);
    const row = T(e.table).find((r) => r.id === id);
    if (method === "GET") {
      if (!row) throw new HttpError(404, "Qeyd tapılmadı.");
      return { json: publicRow(row) };
    }
    if (method === "PUT") {
      if (e.readonly) throw new HttpError(405, "Bu bölmə yalnız baxış üçündür.");
      if (!row) throw new HttpError(404, "Qeyd tapılmadı.");
      const data = prepareData(e, body ?? {}, id);
      if (e.key === "users" && id === u.id && data.role && data.role !== "admin" && u.role === "admin")
        throw new HttpError(409, "Öz administrator rolunuzu dəyişə bilməzsiniz.");
      validate(e, data, id);
      Object.assign(row, data);
      afterWrite(e, id, data);
      audit(u, "update", e.key, id, Object.keys(data).filter((k) => k !== "password").join(", "));
      return { json: publicRow(row) };
    }
    if (method === "DELETE") {
      deleteRow(u, e, id);
      audit(u, "delete", e.key, id);
      return { json: { ok: true } };
    }
  }

  if ((p = m(/^\/api\/admin\/entities\/([\w-]+)$/))) {
    const e = entityOr404(p[1]);
    checkPerm(u, e.permission);
    if (method === "GET") return { json: listRows(e) };
    if (method === "POST") {
      if (e.readonly) throw new HttpError(405, "Bu bölmə yalnız baxış üçündür.");
      const data = prepareData(e, body ?? {}, null);
      validate(e, data, null);
      const id = insertRow(e, data);
      afterWrite(e, id, data);
      audit(u, "create", e.key, id, String(data.name ?? data.full_name ?? data.login ?? data.year ?? ""));
      return { json: publicRow(byId(e.table, id)!) };
    }
  }

  if (method === "GET" && (p = m(/^\/api\/admin\/options\/([\w-]+)$/))) return { json: optionsFor(p[1]) };

  if (method === "GET" && path === "/api/admin/dashboard") {
    const openYear = sortRows(T("evaluation_years").filter((y) => y.status === "open"), "year DESC")[0]?.year ?? null;
    const calcs = T("calculations");
    const recent = [...calcs].sort((a, b) => (b.updated_at > a.updated_at ? 1 : b.updated_at < a.updated_at ? -1 : 0)).slice(0, 6).map((c) => {
      const usr = byId("users", c.user_id);
      const e = usr?.employee_id ? byId("employees", usr.employee_id) : undefined;
      return { user_id: c.user_id, year: c.year, total_score: c.total_score, item_count: c.item_count, updated_at: c.updated_at,
        full_name: e?.full_name ?? null, department: e ? byId("departments", e.department_id)?.name ?? null : null };
    });
    return { json: {
      openYear,
      employees: T("employees").filter((e) => e.active).length,
      users: T("users").filter((x) => x.active).length,
      catalog: T("kpi_catalog").filter((k) => k.active).length,
      started: openYear ? calcs.filter((c) => c.year === openYear && c.item_count > 0).length : 0,
      saved: openYear ? calcs.filter((c) => c.year === openYear && c.status === "saved").length : 0,
      recent,
      activity: T("audit_log").filter((a) => a.action !== "login").sort((a, b) => b.id - a.id).slice(0, 6)
        .map(({ created_at, user_login, action, entity, detail }) => ({ created_at, user_login, action, entity, detail })),
    } };
  }

  if (method === "GET" && path === "/api/admin/calculations") {
    checkPerm(u, "analytics.view");
    return { json: calculationsFor(query.get("year") ? Number(query.get("year")) : null) };
  }
  if (method === "GET" && path === "/api/admin/reports") {
    checkPerm(u, "analytics.view");
    return { json: reportData(Number(query.get("year"))) };
  }
  if (method === "GET" && path === "/api/admin/reports/export.xlsx") {
    checkPerm(u, "analytics.view");
    const year = Number(query.get("year"));
    const data = reportData(year);
    const ExcelJS = await excel();
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Bölmələr üzrə");
    ws.columns = [
      { header: "Struktur bölmə", key: "department", width: 36 }, { header: "Əməkdaş", key: "employees", width: 10 },
      { header: "Hesablama", key: "calculations", width: 12 }, { header: "Saxlanılıb", key: "saved", width: 12 },
      { header: "Orta KPI", key: "average", width: 10 }, { header: "Min", key: "min", width: 8 }, { header: "Maks", key: "max", width: 8 },
    ];
    ws.getRow(1).font = { bold: true };
    data.byDepartment.forEach((r) => ws.addRow(r));
    const ws2 = wb.addWorksheet("Hesablamalar");
    ws2.columns = [
      { header: "Əməkdaş", key: "full_name", width: 28 }, { header: "Tabel", key: "tabel_no", width: 10 },
      { header: "Struktur bölmə", key: "department", width: 32 }, { header: "Vəzifə", key: "position", width: 22 },
      { header: "KPI sayı", key: "item_count", width: 10 }, { header: "Ümumi ağırlıq", key: "total_weight", width: 14 },
      { header: "Yekun KPI", key: "total_score", width: 10 }, { header: "Status", key: "status", width: 12 },
    ];
    ws2.getRow(1).font = { bold: true };
    calculationsFor(year).forEach((c) => ws2.addRow({ ...c, status: c.status === "saved" ? "Saxlanılıb" : "Qaralama" }));
    return { blob: new Blob([await wb.xlsx.writeBuffer()], { type: XLSX_TYPE }), filename: `KPI_hesabat_${year}.xlsx` };
  }

  if (method === "GET" && path === "/api/admin/permissions") {
    checkPerm(u, "system.manage");
    return { json: {
      permissions: PERMISSIONS,
      roles: (["admin", "analyst", "employee"] as Role[]).map((role) => ({ role, permissions: permissionsFor(role), locked: role === "admin" })),
    } };
  }
  if (method === "PUT" && (p = m(/^\/api\/admin\/permissions\/(\w+)$/))) {
    checkPerm(u, "system.manage");
    const role = p[1];
    if (!["analyst", "employee"].includes(role)) throw new HttpError(409, "Bu rolun səlahiyyətləri dəyişdirilə bilməz.");
    const perms: string[] = (body?.permissions ?? []).filter((x: string) => PERMISSIONS.some((y) => y.key === x));
    db.t.role_permissions = [...T("role_permissions").filter((r) => r.role !== role), ...perms.map((permission) => ({ role, permission }))];
    audit(u, "update", "permissions", role, perms.join(", ") || "—");
    return { json: { role, permissions: perms } };
  }

  const SETTING_KEYS = ["org_name", "report_note", "session_hours"];
  if (path === "/api/admin/settings") {
    checkPerm(u, "system.manage");
    if (method === "GET") return { json: Object.fromEntries(SETTING_KEYS.map((k) => [k, setting(k)])) };
    if (method === "PUT") {
      const b = body ?? {};
      const h = Number(b.session_hours);
      if (b.session_hours !== undefined && (!Number.isInteger(h) || h < 1 || h > 168)) throw new HttpError(400, "Sessiya müddəti 1–168 saat olmalıdır.");
      for (const k of SETTING_KEYS) if (b[k] !== undefined) {
        const v = String(b[k]).slice(0, 500);
        const r = T("settings").find((x) => x.key === k);
        if (r) r.value = v; else T("settings").push({ key: k, value: v });
      }
      audit(u, "update", "settings", null, Object.keys(b).join(", "));
      return { json: { ok: true } };
    }
  }

  throw new HttpError(404, "Tapılmadı.");
}

/* ───────── fetch-compatible entry point ───────── */

/** Answers an /api request locally and returns a real Response, so callers need no special casing. */
export async function demoFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  const u = new URL(url, location.origin);
  let body: any = init.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = undefined; } }
  const snapshot = method === "GET" ? null : JSON.stringify(db.t);
  try {
    const r = await route({ method, path: u.pathname, query: u.searchParams, body });
    if (method !== "GET" || u.pathname === "/api/auth/login") persist();
    if ("blob" in r) {
      return new Response(r.blob, {
        headers: { "Content-Type": r.blob.type, "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(r.filename)}` },
      });
    }
    return new Response(JSON.stringify(r.json ?? null), { headers: { "Content-Type": "application/json" } });
  } catch (err) {
    if (snapshot) db.t = JSON.parse(snapshot); // failed write: leave the store untouched
    const status = err instanceof HttpError ? err.status : 500;
    if (!(err instanceof HttpError)) console.error(err);
    const message = err instanceof HttpError ? err.message : "Gözlənilməz xəta baş verdi.";
    return new Response(JSON.stringify({ error: message }), { status, headers: { "Content-Type": "application/json" } });
  }
}
