import express, { type NextFunction, type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { isSeeded, seed } from "./db.ts";
import { HttpError } from "./domain.ts";
import { authRouter, employeeRouter } from "./routes-employee.ts";
import { adminRouter } from "./routes-admin.ts";

if (!isSeeded()) {
  seed();
  console.log("[db] İlkin məlumatlar yaradıldı.");
}

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "2mb" }));
app.use(cookieParser());

app.use("/api/auth", authRouter);
app.use("/api/admin", adminRouter);
app.use("/api", employeeRouter);
app.use("/api", (_req, _res, next) => next(new HttpError(404, "Tapılmadı.")));

const dist = resolve("dist");
if (process.env.NODE_ENV === "production" && existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: "1h" }));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(resolve(dist, "index.html")));
}

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  const status = err instanceof HttpError ? err.status : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? "Server xətası baş verdi. Yenidən cəhd edin." : err.message });
});

const port = Number(process.env.PORT ?? 3001);
app.listen(port, () => console.log(`[api] http://localhost:${port}`));
