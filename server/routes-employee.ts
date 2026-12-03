import { Router } from "express";
import type { CalcItem, CatalogItem } from "../shared/types.ts";
import { newUid } from "../shared/engine.ts";
import { all, audit, get, getSetting, run } from "./db.ts";
import { verifyPassword, newToken } from "./auth-util.ts";
import {
  buildMe, HttpError, loadCalculation, loadSciContext, loadTemplates, requireAuth, sanitizeItems, saveCalculation, sessionUser, yearStatus,
} from "./domain.ts";
import { buildReport, reportToPdf, reportToXlsx } from "./export.ts";

export const authRouter = Router();
export const employeeRouter = Router();

/* ───────── Auth ───────── */

const loginAttempts = new Map<string, { n: number; until: number }>();

authRouter.post("/login", (req, res) => {
  const login = String(req.body?.login ?? "").trim().toLowerCase();
  const password = String(req.body?.password ?? "");
  const key = `${req.ip}:${login}`;
  const att = loginAttempts.get(key);
  if (att && att.until > Date.now()) throw new HttpError(429, "Çox sayda uğursuz cəhd. Bir neçə dəqiqə sonra yenidən cəhd edin.");
  const u = get("SELECT * FROM users WHERE lower(login) = ?", login);
  if (!u || !u.active || !verifyPassword(password, u.password_hash)) {
    const n = (att?.n ?? 0) + 1;
    loginAttempts.set(key, { n, until: n >= 5 ? Date.now() + 5 * 60_000 : 0 });
    throw new HttpError(401, "Login və ya şifrə yanlışdır.");
  }
  loginAttempts.delete(key);
  const token = newToken();
  const hours = Number(getSetting("session_hours", "12")) || 12;
  run("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, datetime('now', ?))", token, u.id, `+${hours} hours`);
  run("UPDATE users SET last_login = datetime('now') WHERE id = ?", u.id);
  run("DELETE FROM sessions WHERE expires_at < datetime('now')");
  audit({ id: u.id, login: u.login }, "login", "session", u.id);
  res.cookie("sid", token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: hours * 3600_000 });
  res.json(buildMe({ id: u.id, login: u.login, role: u.role, employee_id: u.employee_id }));
});

authRouter.post("/logout", (req, res) => {
  if (req.cookies?.sid) run("DELETE FROM sessions WHERE token = ?", req.cookies.sid);
  res.clearCookie("sid");
  res.json({ ok: true });
});

authRouter.get("/me", (req, res) => {
  const u = sessionUser(req);
  res.json(u ? buildMe(u) : null);
});

/* ───────── Employee workspace ───────── */

employeeRouter.use(requireAuth);

employeeRouter.get("/bootstrap", (_req, res) => {
  res.json({
    years: all("SELECT id, year, status FROM evaluation_years ORDER BY year DESC"),
    categories: all("SELECT id, name, slug, sort FROM categories ORDER BY sort, name"),
    templates: loadTemplates().filter((t) => t.active),
    allTemplates: loadTemplates(),
    sci: loadSciContext(),
    org: getSetting("org_name", "NQETLİ"),
  });
});

function catalogRow(r: any): CatalogItem {
  return {
    ...r,
    input_fields: JSON.parse(r.input_fields || "[]"),
    recommended_positions: JSON.parse(r.recommended_positions || "[]"),
  };
}

employeeRouter.get("/catalog", (req, res) => {
  const uid = req.user!.id;
  const me = buildMe(req.user!);
  const fav = new Set(all("SELECT catalog_id FROM favorites WHERE user_id = ?", uid).map((r) => r.catalog_id));
  const recent = new Map(all("SELECT catalog_id, used_at FROM catalog_usage WHERE user_id = ?", uid).map((r) => [r.catalog_id, r.used_at]));
  const rows = all(
    `SELECT k.*, c.name AS category_name FROM kpi_catalog k LEFT JOIN categories c ON c.id = k.category_id
     WHERE k.active = 1 ORDER BY c.sort, k.name`,
  ).map(catalogRow);
  res.json(
    rows.map((r) => ({
      ...r,
      favorite: fav.has(r.id),
      recommended: me.employee?.position_id != null && r.recommended_positions.includes(me.employee.position_id),
      recent_at: recent.get(r.id) ?? null,
    })),
  );
});

employeeRouter.post("/catalog/:id/favorite", (req, res) => {
  const id = Number(req.params.id);
  const on = !!req.body?.favorite;
  if (on) run("INSERT OR IGNORE INTO favorites (user_id, catalog_id) VALUES (?,?)", req.user!.id, id);
  else run("DELETE FROM favorites WHERE user_id = ? AND catalog_id = ?", req.user!.id, id);
  res.json({ favorite: on });
});

employeeRouter.get("/personal-templates", (req, res) => {
  res.json(all("SELECT id, data FROM personal_templates WHERE user_id = ? ORDER BY id DESC", req.user!.id).map((r) => ({ id: r.id, ...JSON.parse(r.data) })));
});

employeeRouter.post("/personal-templates", (req, res) => {
  const [item] = sanitizeItems([req.body]);
  const { uid: _u, actual: _a, weight: _w, values: _v, entries: _e, catalog_id: _c, ...data } = item;
  const r = run("INSERT INTO personal_templates (user_id, data) VALUES (?, ?)", req.user!.id, JSON.stringify(data));
  res.json({ id: Number(r.lastInsertRowid), ...data });
});

employeeRouter.delete("/personal-templates/:id", (req, res) => {
  run("DELETE FROM personal_templates WHERE id = ? AND user_id = ?", Number(req.params.id), req.user!.id);
  res.json({ ok: true });
});

function parseYear(v: unknown): number {
  const y = Number(v);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) throw new HttpError(400, "Yanlış il.");
  return y;
}

employeeRouter.get("/calculations/:year", (req, res) => {
  const year = parseYear(req.params.year);
  const calc = loadCalculation(req.user!.id, year);
  res.json(
    calc
      ? { id: calc.id, year, status: calc.status, items: calc.items, updated_at: calc.updated_at, saved_at: calc.saved_at }
      : { id: null, year, status: "draft", items: [], updated_at: null, saved_at: null },
  );
});

employeeRouter.put("/calculations/:year", (req, res) => {
  const year = parseYear(req.params.year);
  const ys = yearStatus(year);
  if (!ys) throw new HttpError(404, "Qiymətləndirmə ili tapılmadı.");
  if (ys === "closed") throw new HttpError(409, `${year} ili bağlanıb. Dəyişiklik etmək mümkün deyil.`);
  const items = sanitizeItems(req.body?.items);
  const status = req.body?.status === "saved" ? "saved" : undefined;
  const row = saveCalculation(req.user!.id, year, items, status);
  if (status) audit(req.user!, "calculation.save", "calculation", row.id, `${year}: ${items.length} KPI`);
  res.json({ ...row, items });
});

employeeRouter.post("/calculations/:year/copy-from/:from", (req, res) => {
  const year = parseYear(req.params.year);
  const from = parseYear(req.params.from);
  if (yearStatus(year) !== "open") throw new HttpError(409, `${year} ili hesablama üçün açıq deyil.`);
  const src = loadCalculation(req.user!.id, from);
  if (!src) throw new HttpError(404, `${from} ili üçün hesablama tapılmadı.`);
  const dst = loadCalculation(req.user!.id, year);
  const mode = req.body?.mode === "replace" ? "replace" : "append";
  if (dst?.items.length && !req.body?.mode) throw new HttpError(409, `${year} ilində artıq ${dst.items.length} göstərici var.`);
  const includeActuals = !!req.body?.includeActuals;
  const copied: CalcItem[] = src.items.map((it) => ({
    ...it,
    uid: newUid(),
    actual: includeActuals ? it.actual : null,
    values: includeActuals ? it.values : {},
    entries: includeActuals ? it.entries : [],
  }));
  const items = mode === "replace" || !dst ? copied : [...dst.items, ...copied];
  const row = saveCalculation(req.user!.id, year, items, "draft");
  audit(req.user!, "calculation.copy", "calculation", row.id, `${from} → ${year}`);
  res.json({ id: row.id, year, status: row.status, items, updated_at: row.updated_at, saved_at: row.saved_at });
});

employeeRouter.get("/history", (req, res) => {
  res.json(
    all(
      `SELECT c.year, c.item_count, c.total_weight, c.total_score, c.completed_count, c.status, c.updated_at, y.status AS year_status
       FROM calculations c LEFT JOIN evaluation_years y ON y.year = c.year WHERE c.user_id = ? ORDER BY c.year DESC`,
      req.user!.id,
    ),
  );
});

/** Analysts/admins with analytics permission may open another user's calculation. */
function targetUser(req: import("express").Request): number {
  const self = req.user!.id;
  if (!req.query.user || Number(req.query.user) === self) return self;
  if (!buildMe(req.user!).permissions.includes("analytics.view")) throw new HttpError(403, "Bu əməliyyat üçün səlahiyyətiniz yoxdur.");
  return Number(req.query.user);
}

employeeRouter.get("/report/:year", (req, res) => {
  res.json(buildReport(targetUser(req), parseYear(req.params.year)));
});

employeeRouter.get("/calculations/:year/export.:fmt", async (req, res) => {
  const year = parseYear(req.params.year);
  const report = buildReport(targetUser(req), year);
  const base = `KPI_${year}_${(report.employee.full_name ?? "hesabat").replace(/\s+/g, "_")}`;
  if (req.params.fmt === "xlsx") {
    const buf = await reportToXlsx(report);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(base)}.xlsx`);
    return res.send(buf);
  }
  if (req.params.fmt === "pdf") {
    const buf = await reportToPdf(report);
    res.setHeader("Content-Type", "application/pdf");
    const disp = req.query.inline ? "inline" : "attachment";
    res.setHeader("Content-Disposition", `${disp}; filename*=UTF-8''${encodeURIComponent(base)}.pdf`);
    return res.send(buf);
  }
  throw new HttpError(400, "Naməlum format.");
});
