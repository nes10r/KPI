// Consistent online backup (safe while the server is running): npm run backup
import "./env.ts";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const src = resolve(process.env.KPI_DB ?? "data/kpi.db");
const dir = resolve(process.env.BACKUP_DIR ?? "backups");
const keep = Number(process.env.BACKUP_KEEP ?? 30);
mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
const out = join(dir, `kpi-${stamp}.db`);
const db = new DatabaseSync(src, { readOnly: true });
db.exec(`VACUUM INTO '${out.replace(/'/g, "''")}'`);
db.close();
const old = readdirSync(dir).filter((f) => /^kpi-.*\.db$/.test(f)).sort().reverse().slice(keep);
for (const f of old) rmSync(join(dir, f));
console.log(`Ehtiyat nüsxə: ${out}${old.length ? ` (${old.length} köhnə nüsxə silindi)` : ""}`);
