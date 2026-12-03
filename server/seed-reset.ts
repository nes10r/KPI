// Deletes the database and recreates it. Refuses to run in production unless --force is given.
import { isProd, seedDemo } from "./env.ts";
import { rmSync } from "node:fs";
import { resolve } from "node:path";

const path = resolve(process.env.KPI_DB ?? "data/kpi.db");
if (isProd && !process.argv.includes("--force")) {
  console.error(`Bu əmr bütün məlumatları silir (${path}). İstehsalda yalnız “npm run seed -- --force” ilə işləyir.`);
  process.exit(1);
}
if (!seedDemo && !process.env.ADMIN_PASSWORD) {
  console.error("SEED_DEMO=0 olduqda ADMIN_PASSWORD təyin edilməlidir.");
  process.exit(1);
}
for (const p of [path, `${path}-wal`, `${path}-shm`]) rmSync(p, { force: true });
const { seed } = await import("./db.ts");
seed({ demo: seedDemo, adminLogin: process.env.ADMIN_LOGIN, adminPassword: process.env.ADMIN_PASSWORD });
console.log(`Baza yenidən yaradıldı (${seedDemo ? "test məlumatları" : "boş, yalnız administrator"}): ${path}`);
