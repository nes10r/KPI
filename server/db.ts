import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { hashPassword } from "./auth-util.ts";

const DB_PATH = resolve(process.env.KPI_DB ?? "data/kpi.db");
mkdirSync(dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");

type Row = Record<string, any>;

export function all<T = Row>(sql: string, ...params: any[]): T[] {
  return db.prepare(sql).all(...params) as T[];
}
export function get<T = Row>(sql: string, ...params: any[]): T | undefined {
  return db.prepare(sql).get(...params) as T | undefined;
}
export function run(sql: string, ...params: any[]) {
  return db.prepare(sql).run(...params);
}
export function tx<T>(fn: () => T): T {
  db.exec("BEGIN");
  try {
    const r = fn();
    db.exec("COMMIT");
    return r;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS departments (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, code TEXT, head TEXT,
  created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS positions (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, description TEXT,
  created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, slug TEXT NOT NULL UNIQUE, sort INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS employees (
  id INTEGER PRIMARY KEY, full_name TEXT NOT NULL, tabel_no TEXT NOT NULL UNIQUE,
  position_id INTEGER REFERENCES positions(id) ON DELETE SET NULL,
  department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  email TEXT, active INTEGER DEFAULT 1, created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, login TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
  employee_id INTEGER UNIQUE REFERENCES employees(id) ON DELETE SET NULL,
  role TEXT NOT NULL DEFAULT 'employee', active INTEGER DEFAULT 1, last_login TEXT,
  created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS role_permissions (
  role TEXT NOT NULL, permission TEXT NOT NULL, PRIMARY KEY (role, permission));
CREATE TABLE IF NOT EXISTS calc_methods (
  id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, description TEXT, active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS coefficients (
  id INTEGER PRIMARY KEY, group_code TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL,
  value REAL NOT NULL, sort INTEGER DEFAULT 0, UNIQUE (group_code, code));
CREATE TABLE IF NOT EXISTS target_templates (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, direction TEXT NOT NULL DEFAULT 'higher',
  thresholds TEXT NOT NULL, description TEXT, is_default INTEGER DEFAULT 0, active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS kpi_catalog (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT DEFAULT '',
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL, unit TEXT DEFAULT '',
  method TEXT NOT NULL DEFAULT 'direct', direction TEXT NOT NULL DEFAULT 'higher',
  template_id INTEGER REFERENCES target_templates(id) ON DELETE SET NULL,
  recommended_target REAL, input_fields TEXT DEFAULT '[]', formula TEXT,
  recommended_positions TEXT DEFAULT '[]', active INTEGER DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS evaluation_years (
  id INTEGER PRIMARY KEY, year INTEGER NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'open');
CREATE TABLE IF NOT EXISTS calculations (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, year INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft', items TEXT NOT NULL DEFAULT '[]',
  item_count INTEGER DEFAULT 0, completed_count INTEGER DEFAULT 0, total_weight REAL DEFAULT 0, total_score REAL,
  created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now')), saved_at TEXT,
  UNIQUE (user_id, year));
CREATE TABLE IF NOT EXISTS favorites (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  catalog_id INTEGER NOT NULL REFERENCES kpi_catalog(id) ON DELETE CASCADE, PRIMARY KEY (user_id, catalog_id));
CREATE TABLE IF NOT EXISTS catalog_usage (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  catalog_id INTEGER NOT NULL REFERENCES kpi_catalog(id) ON DELETE CASCADE,
  used_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (user_id, catalog_id));
CREATE TABLE IF NOT EXISTS personal_templates (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY, user_id INTEGER, user_login TEXT, action TEXT NOT NULL, entity TEXT,
  entity_id TEXT, detail TEXT, created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
`;

db.exec(SCHEMA);

export function audit(user: { id: number; login: string } | null | undefined, action: string, entity: string, entityId: unknown, detail = "") {
  run(
    "INSERT INTO audit_log (user_id, user_login, action, entity, entity_id, detail) VALUES (?,?,?,?,?,?)",
    user?.id ?? null, user?.login ?? "sistem", action, entity, entityId == null ? null : String(entityId), detail,
  );
}

export function getSetting(key: string, fallback = ""): string {
  return get<{ value: string }>("SELECT value FROM settings WHERE key = ?", key)?.value ?? fallback;
}

/* ───────────────────────── Seed ───────────────────────── */

export function isSeeded() {
  return !!get("SELECT 1 FROM users LIMIT 1");
}

export interface SeedOptions {
  /** Demo data: sample departments, employees, test accounts and past-year calculations. */
  demo: boolean;
  /** Initial administrator for a production (non-demo) install. */
  adminLogin?: string;
  adminPassword?: string;
}

export function seed(opts: SeedOptions = { demo: true }) {
  tx(() => {
    const ins = (sql: string, ...p: any[]) => Number(run(sql, ...p).lastInsertRowid);

    const dep: Record<string, number> = {};
    if (opts.demo) for (const [name, code, head] of [
      ["Elmi-tədqiqat laboratoriyası", "ETL", "Leyla Məmmədova"],
      ["Geologiya şöbəsi", "GEO", "Elşən Rzayev"],
      ["Layihələndirmə şöbəsi", "LAY", "Nigar Hüseynova"],
      ["Keyfiyyətə nəzarət şöbəsi", "KNŞ", "Səbinə Kazımova"],
      ["Analitika və planlaşdırma şöbəsi", "APŞ", "Orxan Quliyev"],
    ]) dep[code] = ins("INSERT INTO departments (name, code, head) VALUES (?,?,?)", name, code, head);

    const pos: Record<string, number> = {};
    for (const [k, name] of [
      ["lead_sci", "Aparıcı elmi işçi"], ["senior_sci", "Böyük elmi işçi"], ["geo", "Mühəndis-geoloq"],
      ["pm", "Layihə rəhbəri"], ["chief_eng", "Baş mühəndis"], ["head", "Şöbə müdiri"],
      ["spec", "Mütəxəssis"], ["analyst", "Analitik"],
    ]) pos[k] = ins("INSERT INTO positions (name) VALUES (?)", name);

    const cat: Record<string, number> = {};
    [
      ["Elmi fəaliyyət", "science"], ["Layihə fəaliyyəti", "project"], ["Keyfiyyət", "quality"],
      ["İdarəetmə", "management"], ["İnnovasiya", "innovation"], ["Peşəkar inkişaf", "development"], ["Digər", "other"],
    ].forEach(([name, slug], i) => (cat[slug] = ins("INSERT INTO categories (name, slug, sort) VALUES (?,?,?)", name, slug, i + 1)));

    const tpl: Record<string, number> = {};
    for (const [k, name, dir, th, desc, def] of [
      ["std", "Standart", "higher", [0.6, 0.9, 1.1, 1.75], "Ümumi istifadə üçün. Hədəfin 90–110%-i 3 bal sayılır.", 1],
      ["strict", "Ciddi", "higher", [0.8, 0.95, 1.05, 1.3], "Dar intervallar. Kəmiyyəti dəqiq planlaşdırılan göstəricilər üçün.", 0],
      ["soft", "Yumşaq", "higher", [0.4, 0.7, 1.0, 1.5], "Nəticəsi qeyri-müəyyən olan göstəricilər üçün (patent, innovasiya).", 0],
      ["pct", "Faiz icrası", "higher", [0.75, 0.9, 1.0, 1.05], "Hədəfi faizlə ifadə olunan icra göstəriciləri üçün (məs. 95%).", 0],
      ["lower", "Standart (azalan)", "lower", [1.5, 1.1, 0.9, 0.5], "Aşağı nəticənin yaxşı olduğu göstəricilər üçün (iradlar, kənarlaşma).", 1],
    ] as const) tpl[k] = ins(
      "INSERT INTO target_templates (name, direction, thresholds, description, is_default) VALUES (?,?,?,?,?)",
      name, dir, JSON.stringify(th), desc, def,
    );

    for (const [code, name, desc] of [
      ["direct", "Birbaşa daxiletmə", "Faktiki nəticə birbaşa daxil edilir."],
      ["ratio", "Faiz nisbəti", "Faktiki nəticə = İcra olunan / Planlaşdırılan × 100."],
      ["sum", "Cəm", "Faktiki nəticə input sahələrinin cəmidir."],
      ["weighted_sum", "Əmsallı cəm", "Hər input sahəsi öz əmsalına vurulur və toplanır."],
      ["formula", "Xüsusi formula", "Faktiki nəticə admin tərəfindən təyin olunmuş formula ilə hesablanır."],
      ["scientific", "Elmi fəaliyyət kalkulyatoru", "Fəaliyyət sayı × baza bal × müəlliflik əmsalı."],
    ]) ins("INSERT INTO calc_methods (code, name, description) VALUES (?,?,?)", code, name, desc);

    [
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
    ].forEach(([g, code, name, value], i) =>
      ins("INSERT INTO coefficients (group_code, code, name, value, sort) VALUES (?,?,?,?,?)", g, code, name, value, i));

    const P = (...k: string[]) => JSON.stringify(k.map((x) => pos[x]));
    const kpi = (name: string, desc: string, c: string, unit: string, method: string, dir: string, t: string, rec: number | null,
      fields: unknown[] = [], formula: string | null = null, positions = "[]") =>
      ins(
        `INSERT INTO kpi_catalog (name, description, category_id, unit, method, direction, template_id, recommended_target, input_fields, formula, recommended_positions)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        name, desc, cat[c], unit, method, dir, tpl[t], rec, JSON.stringify(fields), formula, positions,
      );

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
    const years = opts.demo ? [[2024, "closed"], [2025, "closed"], [2026, "open"]] : [[thisYear, "open"]];
    for (const y of years) ins("INSERT INTO evaluation_years (year, status) VALUES (?,?)", ...y);

    for (const p of ["analytics.view"]) ins("INSERT INTO role_permissions (role, permission) VALUES (?,?)", "analyst", p);
    for (const [k, v] of [
      ["org_name", "NQETLİ"],
      ["report_note", "Hesabat NQETLİ KPI Calculator sistemi vasitəsilə hazırlanıb."],
      ["session_hours", "12"],
    ]) ins("INSERT INTO settings (key, value) VALUES (?,?)", k, v);

    if (!opts.demo) {
      // Production: a single administrator, no sample people or results
      if (!opts.adminPassword || opts.adminPassword.length < 8) throw new Error("ADMIN_PASSWORD ən azı 8 simvol olmalıdır.");
      ins("INSERT INTO users (login, password_hash, employee_id, role) VALUES (?,?,?,?)",
        (opts.adminLogin || "admin").toLowerCase(), hashPassword(opts.adminPassword), null, "admin");
      return;
    }

    const emp = (name: string, tabel: string, p: string, d: string, email = "") =>
      ins("INSERT INTO employees (full_name, tabel_no, position_id, department_id, email) VALUES (?,?,?,?,?)", name, tabel, pos[p], dep[d], email);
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

    const user = (login: string, pw: string, e: number, role: string) =>
      ins("INSERT INTO users (login, password_hash, employee_id, role) VALUES (?,?,?,?)", login, hashPassword(pw), e, role);
    const uLeyla = user("admin", "admin123", leyla, "admin");
    const uReshad = user("r.aliyev", "demo123", reshad, "employee");
    user("n.huseynova", "demo123", nigar, "employee");
    user("o.quliyev", "demo123", orxan, "analyst");

    // Previous-year calculations (history) for two accounts
    const item = (catalogId: number, target: number, actual: number | null, weight: number, extra: Record<string, unknown> = {}) => {
      const c = get("SELECT * FROM kpi_catalog WHERE id = ?", catalogId)!;
      return {
        uid: Math.random().toString(36).slice(2, 12), catalog_id: catalogId, name: c.name, description: c.description,
        category_id: c.category_id, unit: c.unit, method: c.method, direction: c.direction, target, actual, weight,
        template_id: c.template_id, custom_thresholds: null, input_fields: JSON.parse(c.input_fields), values: {}, entries: [],
        formula: c.formula, notes: "", ...extra,
      };
    };
    seedCalc(uReshad, 2025, [
      item(K.reports, 4, 5, 30),
      item(K.stages, 95, 92.31, 25, { values: { numerator: 12, denominator: 13 } }),
      item(K.remarks, 3, 2, 20),
      item(K.conf, 2, 2, 10),
      item(K.training, 40, 46, 15, { values: { internal: 30, external: 16 } }),
    ]);
    seedCalc(uReshad, 2024, [
      item(K.reports, 3, 3, 40),
      item(K.remarks, 4, 5, 30),
      item(K.training, 30, 24, 30, { values: { internal: 16, external: 8 } }),
    ]);
    seedCalc(uLeyla, 2025, [
      item(K.articles, 2, 3, 25),
      item(K.sci, 30, 38.4, 35, { entries: [
        { activity: "art_scopus", count: 2, authorship: "first" }, { activity: "art_local", count: 3, authorship: "sole" },
        { activity: "conf_intl", count: 2, authorship: "co" }, { activity: "report", count: 2, authorship: "first" },
      ] }),
      item(K.mentor, 20, 21, 20, { values: { sessions: 4, hours: 18 } }),
      item(K.innov, 1, 1, 20),
    ]);
  });
}

import { evaluateItem, summarize } from "../shared/engine.ts";
import { loadTemplates, loadSciContext } from "./domain.ts";

function seedCalc(userId: number, year: number, items: any[]) {
  const templates = loadTemplates();
  const ctx = loadSciContext();
  const results = items.map((i) => evaluateItem(i, templates, ctx));
  items.forEach((it, i) => (it.actual = results[i].actual));
  const s = summarize(items, results);
  run(
    `INSERT INTO calculations (user_id, year, status, items, item_count, completed_count, total_weight, total_score, created_at, updated_at, saved_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    userId, year, "saved", JSON.stringify(items), s.count, s.completed, s.totalWeight, s.final,
    `${year}-12-20 10:00:00`, `${year}-12-27 16:30:00`, `${year}-12-27 16:30:00`,
  );
}
