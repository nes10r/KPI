import { isProd, seedDemo } from "./env.ts";
import express, { type NextFunction, type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { db, isSeeded, seed } from "./db.ts";
import { HttpError } from "./domain.ts";
import { authRouter, employeeRouter } from "./routes-employee.ts";
import { adminRouter } from "./routes-admin.ts";

if (!isSeeded()) {
  if (!seedDemo && !process.env.ADMIN_PASSWORD) {
    console.error(
      "[db] Baza boşdur. İlk administrator üçün ADMIN_PASSWORD (ən azı 8 simvol) təyin edin, məs. .env faylında.\n" +
      "     Test məlumatları ilə başlatmaq üçün SEED_DEMO=1 istifadə edin.",
    );
    process.exit(1);
  }
  seed({ demo: seedDemo, adminLogin: process.env.ADMIN_LOGIN, adminPassword: process.env.ADMIN_PASSWORD });
  console.log(seedDemo
    ? "[db] Test məlumatları yaradıldı."
    : `[db] Baza yaradıldı. Administrator: ${(process.env.ADMIN_LOGIN || "admin").toLowerCase()}`);
}

const app = express();
app.disable("x-powered-by");
// Behind a reverse proxy (nginx/IIS) that terminates HTTPS, trust X-Forwarded-Proto so cookies are marked secure.
if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "same-origin");
  next();
});
app.use(express.json({ limit: "2mb" }));
app.use(cookieParser());

app.get("/api/health", (_req, res) => {
  db.prepare("SELECT 1").get();
  res.json({ ok: true });
});
app.use("/api/auth", authRouter);
app.use("/api/admin", adminRouter);
app.use("/api", employeeRouter);
app.use("/api", (_req, _res, next) => next(new HttpError(404, "Tapılmadı.")));

const dist = resolve("dist");
if (isProd) {
  if (!existsSync(dist)) {
    console.error("[web] dist/ qovluğu tapılmadı. Əvvəlcə “npm run build” icra edin.");
    process.exit(1);
  }
  app.use("/assets", express.static(resolve(dist, "assets"), { immutable: true, maxAge: "1y" }));
  app.use(express.static(dist, { index: false, maxAge: "1h" }));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(resolve(dist, "index.html"), { headers: { "Cache-Control": "no-cache" } }));
}

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  const status = err instanceof HttpError ? err.status : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? "Server xətası baş verdi. Yenidən cəhd edin." : err.message });
});

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? "0.0.0.0";
app.listen(port, host, () => console.log(`[api] http://${host === "0.0.0.0" ? "localhost" : host}:${port}${isProd ? " (production)" : ""}`));
