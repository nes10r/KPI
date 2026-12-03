import { rmSync } from "node:fs";
import { resolve } from "node:path";

const path = resolve(process.env.KPI_DB ?? "data/kpi.db");
for (const p of [path, `${path}-wal`, `${path}-shm`]) rmSync(p, { force: true });
const { seed } = await import("./db.ts");
seed();
console.log("Verilənlər bazası sıfırlandı və ilkin məlumatlar yaradıldı:", path);
