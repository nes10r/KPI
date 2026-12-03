// Loads .env (if present) before any other server module reads process.env.
import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");

export const isProd = process.env.NODE_ENV === "production";
/** Demo data is on by default in development and off in production. */
export const seedDemo = process.env.SEED_DEMO ? process.env.SEED_DEMO === "1" : !isProd;
