import { Router } from "express";
import multer from "multer";
import ExcelJS from "exceljs";
import { getEntity, PERMISSIONS, type EntityDef, type EntityField, type Permission } from "../shared/admin-schema.ts";
import { resultLabel, validateFormula } from "../shared/engine.ts";
import { all, audit, get, run, tx } from "./db.ts";
import { hashPassword } from "./auth-util.ts";
import { HttpError, permissionsFor, requireAuth, requirePermission } from "./domain.ts";

export const adminRouter = Router();
adminRouter.use(requireAuth, requirePermission("any"));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

function entityOr404(key: string): EntityDef {
  const e = getEntity(key);
  if (!e) throw new HttpError(404, "Bölmə tapılmadı.");
  return e;
}

function checkPerm(req: any, p: Permission) {
  if (!permissionsFor(req.user.role).includes(p)) throw new HttpError(403, "Bu bölmə üçün səlahiyyətiniz yoxdur.");
}

function decodeRow(e: EntityDef, r: any) {
  const out: any = { ...r };
  delete out.password_hash;
  for (const f of e.fields) if (f.json && typeof out[f.key] === "string") {
    try { out[f.key] = JSON.parse(out[f.key]); } catch { out[f.key] = null; }
  }
  return out;
}

/** Fields that may be written through the generic API */
function writableFields(e: EntityDef): EntityField[] {
  const extra = e.key === "kpi-catalog" ? ["input_fields", "formula"] : [];
  return e.fields.filter((f) => f.type !== "date" && (!f.formHidden || extra.includes(f.key)));
}

function coerce(f: EntityField, v: unknown): unknown {
  if (v === undefined) return undefined;
  if (v === "" || v === null) return f.type === "boolean" ? 0 : f.json ? JSON.stringify(f.type === "multiselect" ? [] : null) : null;
  switch (f.type) {
    case "number": { const n = Number(String(v).replace(",", ".")); if (!Number.isFinite(n)) throw new HttpError(400, `"${f.label}" ədəd olmalıdır.`); return n; }
    case "boolean": return v === true || v === 1 || v === "1" || v === "true" || v === "Bəli" ? 1 : 0;
    case "select": return f.source ? Number(v) : String(v);
    default: return f.json ? JSON.stringify(v) : String(v).trim();
  }
}

function validate(e: EntityDef, data: Record<string, unknown>, id: number | null) {
  for (const f of writableFields(e)) {
    const v = data[f.key];
    const isNew = id == null;
    if (f.required && (isNew || v !== undefined) && (v == null || v === "")) throw new HttpError(400, `"${f.label}" sahəsi tələb olunur.`);
    if (f.unique && v != null && v !== "") {
      const dup = get(`SELECT id FROM ${e.table} WHERE ${f.key} = ? AND id IS NOT ?`, v, id);
      if (dup) throw new HttpError(409, `"${f.label}" dəyəri artıq mövcuddur: ${v}`);
    }
  }
  if (e.key === "target-templates" && data.thresholds !== undefined) {
    const t = JSON.parse(String(data.thresholds));
    const dir = data.direction ?? (id ? get("SELECT direction FROM target_templates WHERE id = ?", id)?.direction : "higher");
    if (!Array.isArray(t) || t.length !== 4 || t.some((x) => typeof x !== "number" || !(x >= 0))) throw new HttpError(400, "4 interval dəyəri daxil edilməlidir.");
    for (let i = 1; i < 4; i++) if (dir === "higher" ? t[i] <= t[i - 1] : t[i] >= t[i - 1])
      throw new HttpError(400, dir === "higher" ? "İntervallar artan sırada olmalıdır." : "İntervallar azalan sırada olmalıdır.");
  }
  if (e.key === "kpi-catalog" && data.method === "formula") {
    const fields = data.input_fields ? JSON.parse(String(data.input_fields)) : [];
    const err = validateFormula(String(data.formula ?? ""), fields);
    if (err) throw new HttpError(400, `Formula xətası: ${err}`);
  }
}

function prepareData(e: EntityDef, body: any, id: number | null) {
  const data: Record<string, unknown> = {};
  for (const f of writableFields(e)) {
    if (f.type === "password") continue;
    if (f.createOnly && id != null) continue;
    const v = coerce(f, body[f.key]);
    if (v !== undefined) data[f.key] = v;
    else if (id == null && f.defaultValue !== undefined) data[f.key] = f.json ? JSON.stringify(f.defaultValue) : f.defaultValue;
  }
  if (e.key === "users") {
    if (body.password) {
      if (String(body.password).length < 6) throw new HttpError(400, "Şifrə ən azı 6 simvol olmalıdır.");
      data.password_hash = hashPassword(String(body.password));
    } else if (id == null) throw new HttpError(400, "Yeni istifadəçi üçün şifrə tələb olunur.");
    if (data.login) data.login = String(data.login).toLowerCase();
  }
  return data;
}

function listRows(e: EntityDef) {
  return all(`SELECT * FROM ${e.table}${e.orderBy ? ` ORDER BY ${e.orderBy}` : ""}${e.key === "audit" ? " LIMIT 2000" : ""}`).map((r) => decodeRow(e, r));
}

function insertRow(e: EntityDef, data: Record<string, unknown>) {
  const keys = Object.keys(data);
  const r = run(`INSERT INTO ${e.table} (${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")})`, ...keys.map((k) => data[k] as any));
  return Number(r.lastInsertRowid);
}
function updateRow(e: EntityDef, id: number, data: Record<string, unknown>) {
  const keys = Object.keys(data);
  if (!keys.length) return;
  run(`UPDATE ${e.table} SET ${keys.map((k) => `${k} = ?`).join(",")} WHERE id = ?`, ...keys.map((k) => data[k] as any), id);
}

function afterWrite(e: EntityDef, id: number, data: Record<string, unknown>) {
  if (e.key === "target-templates" && data.is_default === 1) {
    const dir = get("SELECT direction FROM target_templates WHERE id = ?", id)?.direction;
    run("UPDATE target_templates SET is_default = 0 WHERE direction = ? AND id != ?", dir, id);
  }
}

function guardDelete(req: any, e: EntityDef, id: number) {
  if (!e.canDelete || e.readonly) throw new HttpError(405, "Bu obyekt silinə bilməz.");
  if (e.key === "users" && id === req.user.id) throw new HttpError(409, "Öz hesabınızı silə bilməzsiniz.");
  if (e.key === "years") {
    const y = get("SELECT year FROM evaluation_years WHERE id = ?", id);
    const n = y ? get("SELECT COUNT(*) AS n FROM calculations WHERE year = ?", y.year)?.n : 0;
    if (n) throw new HttpError(409, `${y!.year} ilinə aid ${n} hesablama var. Əvəzində ili bağlayın.`);
  }
}

/* ───────── Generic entity routes ───────── */

adminRouter.get("/entities/:key", (req, res) => {
  const e = entityOr404(String(req.params.key));
  checkPerm(req, e.permission);
  res.json(listRows(e));
});

adminRouter.get("/entities/:key/export.xlsx", async (req, res) => {
  const e = entityOr404(String(req.params.key));
  checkPerm(req, e.permission);
  const rows = listRows(e);
  const fields = e.fields.filter((f) => f.type !== "password" && !(f.formHidden && f.tableHidden));
  const lookups = new Map<string, Map<any, string>>();
  for (const f of fields) {
    if (f.source) lookups.set(f.key, new Map(optionsFor(f.source).map((o) => [o.value, o.label])));
    else if (f.options) lookups.set(f.key, new Map(f.options.map((o) => [o.value, o.label])));
  }
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(e.title.slice(0, 30));
  ws.columns = fields.map((f) => ({ header: f.label, key: f.key, width: Math.max(14, f.label.length + 4) }));
  ws.getRow(1).font = { bold: true };
  for (const r of rows) {
    const out: any = {};
    for (const f of fields) {
      const v = r[f.key];
      const lk = lookups.get(f.key);
      if (f.type === "boolean") out[f.key] = v ? "Bəli" : "Xeyr";
      else if (f.type === "multiselect" && Array.isArray(v)) out[f.key] = v.map((x) => lk?.get(x) ?? x).join(", ");
      else if (f.type === "thresholds" && Array.isArray(v)) out[f.key] = v.join("; ");
      else out[f.key] = lk ? lk.get(v) ?? v ?? "" : v ?? "";
    }
    ws.addRow(out);
  }
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(e.title)}.xlsx`);
  res.send(Buffer.from(await wb.xlsx.writeBuffer()));
});

adminRouter.get("/entities/:key/:id", (req, res) => {
  const e = entityOr404(String(req.params.key));
  checkPerm(req, e.permission);
  const r = get(`SELECT * FROM ${e.table} WHERE id = ?`, Number(req.params.id));
  if (!r) throw new HttpError(404, "Qeyd tapılmadı.");
  res.json(decodeRow(e, r));
});

adminRouter.post("/entities/:key", (req, res) => {
  const e = entityOr404(String(req.params.key));
  checkPerm(req, e.permission);
  if (e.readonly) throw new HttpError(405, "Bu bölmə yalnız baxış üçündür.");
  const data = prepareData(e, req.body ?? {}, null);
  validate(e, data, null);
  const id = tx(() => { const id = insertRow(e, data); afterWrite(e, id, data); return id; });
  audit(req.user, "create", e.key, id, String(data.name ?? data.full_name ?? data.login ?? data.year ?? ""));
  res.json(decodeRow(e, get(`SELECT * FROM ${e.table} WHERE id = ?`, id)));
});

adminRouter.put("/entities/:key/:id", (req, res) => {
  const e = entityOr404(String(req.params.key));
  checkPerm(req, e.permission);
  if (e.readonly) throw new HttpError(405, "Bu bölmə yalnız baxış üçündür.");
  const id = Number(req.params.id);
  if (!get(`SELECT id FROM ${e.table} WHERE id = ?`, id)) throw new HttpError(404, "Qeyd tapılmadı.");
  const data = prepareData(e, req.body ?? {}, id);
  if (e.key === "users" && id === (req as any).user.id && data.role && data.role !== "admin" && (req as any).user.role === "admin")
    throw new HttpError(409, "Öz administrator rolunuzu dəyişə bilməzsiniz.");
  validate(e, data, id);
  tx(() => { updateRow(e, id, data); afterWrite(e, id, data); });
  audit(req.user, "update", e.key, id, Object.keys(data).filter((k) => k !== "password_hash").join(", "));
  res.json(decodeRow(e, get(`SELECT * FROM ${e.table} WHERE id = ?`, id)));
});

adminRouter.delete("/entities/:key/:id", (req, res) => {
  const e = entityOr404(String(req.params.key));
  checkPerm(req, e.permission);
  const id = Number(req.params.id);
  guardDelete(req, e, id);
  run(`DELETE FROM ${e.table} WHERE id = ?`, id);
  audit(req.user, "delete", e.key, id);
  res.json({ ok: true });
});

adminRouter.post("/entities/:key/bulk-delete", (req, res) => {
  const e = entityOr404(String(req.params.key));
  checkPerm(req, e.permission);
  const ids: number[] = (req.body?.ids ?? []).map(Number).filter(Number.isFinite);
  tx(() => { for (const id of ids) { guardDelete(req, e, id); run(`DELETE FROM ${e.table} WHERE id = ?`, id); } });
  audit(req.user, "bulk-delete", e.key, null, `${ids.length} qeyd`);
  res.json({ deleted: ids.length });
});

adminRouter.post("/entities/:key/import", upload.single("file"), async (req, res) => {
  const e = entityOr404(String(req.params.key));
  checkPerm(req, e.permission);
  if (!e.canImport) throw new HttpError(405, "Bu bölmə üçün import mümkün deyil.");
  if (!req.file) throw new HttpError(400, "Fayl seçilməyib.");
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(req.file.buffer as any); } catch { throw new HttpError(400, "Fayl oxunmadı. .xlsx formatında fayl seçin."); }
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
  let created = 0, updated = 0;
  const errors: string[] = [];
  const optionMaps = new Map<string, Map<string, any>>();
  for (const f of fields) {
    const opts = f.source ? optionsFor(f.source) : f.options;
    if (opts) optionMaps.set(f.key, new Map(opts.map((o) => [String(o.label).toLowerCase(), o.value])));
  }
  const rows: { n: number; body: any }[] = [];
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const body: any = {};
    row.eachCell((c, col) => {
      const f = header[col];
      if (!f) return;
      let v: any = c.text?.trim() ?? "";
      const om = optionMaps.get(f.key);
      if (om && v !== "") {
        if (f.type === "multiselect") v = v.split(",").map((x: string) => om.get(x.trim().toLowerCase())).filter((x: any) => x != null);
        else v = om.get(v.toLowerCase()) ?? v;
      }
      body[f.key] = v;
    });
    rows.push({ n, body });
  });
  tx(() => {
    for (const { n, body } of rows) {
      try {
        const existing = uniqueField && body[uniqueField.key] ? get(`SELECT id FROM ${e.table} WHERE ${uniqueField.key} = ?`, body[uniqueField.key]) : null;
        const id = existing?.id ?? null;
        const data = prepareData(e, body, id);
        validate(e, data, id);
        if (id) { updateRow(e, id, data); updated++; } else { insertRow(e, data); created++; }
      } catch (err) {
        errors.push(`Sətir ${n}: ${(err as Error).message}`);
      }
    }
  });
  audit(req.user, "import", e.key, null, `${created} yeni, ${updated} yenilənib, ${errors.length} xəta`);
  res.json({ created, updated, errors: errors.slice(0, 20) });
});

/* ───────── Options for selects ───────── */

function optionsFor(key: string): { value: any; label: string }[] {
  switch (key) {
    case "departments": return all("SELECT id AS value, name AS label FROM departments ORDER BY name");
    case "positions": return all("SELECT id AS value, name AS label FROM positions ORDER BY name");
    case "categories": return all("SELECT id AS value, name AS label FROM categories ORDER BY sort, name");
    case "employees": return all("SELECT id AS value, full_name || ' (' || tabel_no || ')' AS label FROM employees ORDER BY full_name");
    case "target-templates": return all("SELECT id AS value, name AS label FROM target_templates ORDER BY name");
    default: return [];
  }
}

adminRouter.get("/options/:key", (req, res) => {
  res.json(optionsFor(req.params.key));
});

/* ───────── Dashboard ───────── */

adminRouter.get("/dashboard", (_req, res) => {
  const openYear = get("SELECT year FROM evaluation_years WHERE status = 'open' ORDER BY year DESC LIMIT 1")?.year ?? null;
  const c = (sql: string, ...p: any[]) => get(sql, ...p)?.n ?? 0;
  res.json({
    openYear,
    employees: c("SELECT COUNT(*) AS n FROM employees WHERE active = 1"),
    users: c("SELECT COUNT(*) AS n FROM users WHERE active = 1"),
    catalog: c("SELECT COUNT(*) AS n FROM kpi_catalog WHERE active = 1"),
    started: openYear ? c("SELECT COUNT(*) AS n FROM calculations WHERE year = ? AND item_count > 0", openYear) : 0,
    saved: openYear ? c("SELECT COUNT(*) AS n FROM calculations WHERE year = ? AND status = 'saved'", openYear) : 0,
    recent: all(
      `SELECT c.user_id, c.year, c.total_score, c.item_count, c.updated_at, e.full_name, d.name AS department
       FROM calculations c JOIN users u ON u.id = c.user_id LEFT JOIN employees e ON e.id = u.employee_id
       LEFT JOIN departments d ON d.id = e.department_id ORDER BY c.updated_at DESC LIMIT 6`,
    ),
    activity: all("SELECT created_at, user_login, action, entity, detail FROM audit_log WHERE action != 'login' ORDER BY id DESC LIMIT 6"),
  });
});

/* ───────── Analytics ───────── */

function calculationsFor(year: number | null) {
  return all(
    `SELECT c.id, c.user_id, c.year, c.status, c.item_count, c.completed_count, c.total_weight, c.total_score, c.updated_at, c.saved_at,
       e.full_name, e.tabel_no, d.name AS department, p.name AS position
     FROM calculations c JOIN users u ON u.id = c.user_id LEFT JOIN employees e ON e.id = u.employee_id
     LEFT JOIN departments d ON d.id = e.department_id LEFT JOIN positions p ON p.id = e.position_id
     ${year ? "WHERE c.year = ?" : ""} ORDER BY c.year DESC, e.full_name`,
    ...(year ? [year] : []),
  );
}

adminRouter.get("/calculations", (req, res) => {
  checkPerm(req, "analytics.view");
  res.json(calculationsFor(req.query.year ? Number(req.query.year) : null));
});

function reportData(year: number) {
  const calcs = calculationsFor(year);
  const deps = all("SELECT name FROM departments ORDER BY name").map((d) => d.name as string);
  const empCount = new Map(all(
    "SELECT d.name, COUNT(e.id) AS n FROM departments d LEFT JOIN employees e ON e.department_id = d.id AND e.active = 1 GROUP BY d.id",
  ).map((r) => [r.name, r.n]));
  const byDepartment = deps.map((name) => {
    const cs = calcs.filter((c) => c.department === name);
    const scored = cs.filter((c) => c.total_score != null).map((c) => c.total_score as number);
    return {
      department: name,
      employees: empCount.get(name) ?? 0,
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

adminRouter.get("/reports", (req, res) => {
  checkPerm(req, "analytics.view");
  res.json(reportData(Number(req.query.year)));
});

adminRouter.get("/reports/export.xlsx", async (req, res) => {
  checkPerm(req, "analytics.view");
  const year = Number(req.query.year);
  const data = reportData(year);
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
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(`KPI_hesabat_${year}`)}.xlsx`);
  res.send(Buffer.from(await wb.xlsx.writeBuffer()));
});

/* ───────── Permissions & settings ───────── */

adminRouter.get("/permissions", (req, res) => {
  checkPerm(req, "system.manage");
  res.json({
    permissions: PERMISSIONS,
    roles: ["admin", "analyst", "employee"].map((role) => ({ role, permissions: permissionsFor(role as any), locked: role === "admin" })),
  });
});

adminRouter.put("/permissions/:role", (req, res) => {
  checkPerm(req, "system.manage");
  const role = req.params.role;
  if (!["analyst", "employee"].includes(role)) throw new HttpError(409, "Bu rolun səlahiyyətləri dəyişdirilə bilməz.");
  const perms: string[] = (req.body?.permissions ?? []).filter((p: string) => PERMISSIONS.some((x) => x.key === p));
  tx(() => {
    run("DELETE FROM role_permissions WHERE role = ?", role);
    for (const p of perms) run("INSERT INTO role_permissions (role, permission) VALUES (?,?)", role, p);
  });
  audit(req.user as any, "update", "permissions", role, perms.join(", ") || "—");
  res.json({ role, permissions: perms });
});

const SETTING_KEYS = ["org_name", "report_note", "session_hours"];

adminRouter.get("/settings", (req, res) => {
  checkPerm(req, "system.manage");
  const rows = all("SELECT key, value FROM settings");
  res.json(Object.fromEntries(SETTING_KEYS.map((k) => [k, rows.find((r) => r.key === k)?.value ?? ""])));
});

adminRouter.put("/settings", (req, res) => {
  checkPerm(req, "system.manage");
  const body = req.body ?? {};
  const h = Number(body.session_hours);
  if (body.session_hours !== undefined && (!Number.isInteger(h) || h < 1 || h > 168)) throw new HttpError(400, "Sessiya müddəti 1–168 saat olmalıdır.");
  tx(() => {
    for (const k of SETTING_KEYS) if (body[k] !== undefined)
      run("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", k, String(body[k]).slice(0, 500));
  });
  audit(req.user as any, "update", "settings", null, Object.keys(body).join(", "));
  res.json({ ok: true });
});

