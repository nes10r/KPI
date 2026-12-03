import type { NextFunction, Request, Response } from "express";
import type { CalcItem, Me, Role, ScientificContext, TargetTemplate } from "../shared/types.ts";
import type { Permission } from "../shared/admin-schema.ts";
import { PERMISSIONS } from "../shared/admin-schema.ts";
import { evaluateItem, summarize } from "../shared/engine.ts";
import { all, get, run } from "./db.ts";

export interface SessionUser {
  id: number;
  login: string;
  role: Role;
  employee_id: number | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser;
    }
  }
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function loadTemplates(): TargetTemplate[] {
  return all("SELECT * FROM target_templates ORDER BY id").map((t) => ({ ...t, thresholds: JSON.parse(t.thresholds) })) as TargetTemplate[];
}

export function loadSciContext(): ScientificContext {
  const rows = all<{ group_code: string; code: string; name: string; value: number }>(
    "SELECT group_code, code, name, value FROM coefficients ORDER BY sort, id",
  );
  return {
    activities: rows.filter((r) => r.group_code === "activity").map(({ code, name, value }) => ({ code, name, value })),
    authorship: rows.filter((r) => r.group_code === "authorship").map(({ code, name, value }) => ({ code, name, value })),
  };
}

export function permissionsFor(role: Role): Permission[] {
  if (role === "admin") return PERMISSIONS.map((p) => p.key);
  return all<{ permission: Permission }>("SELECT permission FROM role_permissions WHERE role = ?", role).map((r) => r.permission);
}

export function buildMe(u: SessionUser): Me {
  const e = u.employee_id
    ? get(
        `SELECT e.id, e.full_name, e.tabel_no, e.position_id, p.name AS position, d.name AS department
         FROM employees e LEFT JOIN positions p ON p.id = e.position_id LEFT JOIN departments d ON d.id = e.department_id
         WHERE e.id = ?`,
        u.employee_id,
      )
    : undefined;
  return {
    id: u.id,
    login: u.login,
    role: u.role,
    permissions: permissionsFor(u.role),
    employee: e ? { id: e.id, full_name: e.full_name, tabel_no: e.tabel_no, position: e.position, position_id: e.position_id, department: e.department } : null,
  };
}

export function sessionUser(req: Request): SessionUser | null {
  const token = req.cookies?.sid;
  if (!token) return null;
  const row = get(
    `SELECT u.id, u.login, u.role, u.employee_id, u.active FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token = ? AND s.expires_at > datetime('now')`,
    token,
  );
  if (!row || !row.active) return null;
  return { id: row.id, login: row.login, role: row.role, employee_id: row.employee_id };
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const u = sessionUser(req);
  if (!u) return next(new HttpError(401, "Sessiya bitib. Yenidən daxil olun."));
  req.user = u;
  next();
}

export function requirePermission(p: Permission | "any") {
  return (req: Request, _res: Response, next: NextFunction) => {
    const perms = permissionsFor(req.user!.role);
    if (p === "any" ? perms.length > 0 : perms.includes(p)) return next();
    next(new HttpError(403, "Bu əməliyyat üçün səlahiyyətiniz yoxdur."));
  };
}

export function yearStatus(year: number): "open" | "closed" | null {
  return (get<{ status: "open" | "closed" }>("SELECT status FROM evaluation_years WHERE year = ?", year)?.status) ?? null;
}

/** Normalises client-provided items so only known fields are stored, and recomputes derived actual values. */
export function sanitizeItems(raw: unknown): CalcItem[] {
  if (!Array.isArray(raw)) throw new HttpError(400, "Yanlış məlumat formatı.");
  const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);
  const methods = ["direct", "ratio", "sum", "weighted_sum", "formula", "scientific"];
  return raw.slice(0, 200).map((r: any) => {
    const thresholds = Array.isArray(r.custom_thresholds) && r.custom_thresholds.length === 4 && r.custom_thresholds.every((x: unknown) => num(x) != null)
      ? r.custom_thresholds.map(Number) : null;
    const values: Record<string, number | null> = {};
    if (r.values && typeof r.values === "object") for (const [k, v] of Object.entries(r.values)) values[String(k).slice(0, 40)] = num(v);
    return {
      uid: String(r.uid ?? "").slice(0, 40) || Math.random().toString(36).slice(2, 12),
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

export function evaluateCalculation(items: CalcItem[]) {
  const templates = loadTemplates();
  const ctx = loadSciContext();
  const results = items.map((i) => evaluateItem(i, templates, ctx));
  // Persist the authoritative computed actual for derived methods
  items.forEach((it, i) => { if (it.method !== "direct") it.actual = results[i].actual; });
  return { results, summary: summarize(items, results), templates, ctx };
}

export function loadCalculation(userId: number, year: number) {
  const row = get("SELECT * FROM calculations WHERE user_id = ? AND year = ?", userId, year);
  if (!row) return null;
  return { ...row, items: JSON.parse(row.items) as CalcItem[] } as {
    id: number; status: "draft" | "saved"; items: CalcItem[]; updated_at: string; saved_at: string | null;
  };
}

export function saveCalculation(userId: number, year: number, items: CalcItem[], status?: "draft" | "saved") {
  const { summary } = evaluateCalculation(items);
  const existing = get("SELECT id, status FROM calculations WHERE user_id = ? AND year = ?", userId, year);
  const st = status ?? existing?.status ?? "draft";
  if (existing) {
    run(
      `UPDATE calculations SET items = ?, item_count = ?, completed_count = ?, total_weight = ?, total_score = ?, status = ?,
       updated_at = datetime('now'), saved_at = CASE WHEN ? = 'saved' AND ? = 1 THEN datetime('now') ELSE saved_at END WHERE id = ?`,
      JSON.stringify(items), summary.count, summary.completed, summary.totalWeight, summary.final, st, st, status === "saved" ? 1 : 0, existing.id,
    );
  } else {
    run(
      `INSERT INTO calculations (user_id, year, status, items, item_count, completed_count, total_weight, total_score, saved_at)
       VALUES (?,?,?,?,?,?,?,?, CASE WHEN ? = 'saved' THEN datetime('now') END)`,
      userId, year, st, JSON.stringify(items), summary.count, summary.completed, summary.totalWeight, summary.final, st,
    );
  }
  // track catalog usage for "recent" list
  for (const it of items) {
    if (it.catalog_id) run(
      "INSERT INTO catalog_usage (user_id, catalog_id, used_at) VALUES (?,?,datetime('now')) ON CONFLICT(user_id, catalog_id) DO NOTHING",
      userId, it.catalog_id,
    );
  }
  return get("SELECT id, status, updated_at, saved_at FROM calculations WHERE user_id = ? AND year = ?", userId, year)!;
}
