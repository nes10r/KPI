/**
 * Visual check: drives the real app (DB + calculation engine) through the main
 * flows and captures screenshots in light/dark at the target breakpoints.
 *   npm run dev   (in another terminal)
 *   npm run screenshots
 */
import { chromium, type Browser, type Page } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:5173";
const OUT = "screenshots";
mkdirSync(OUT, { recursive: true });

const errors: string[] = [];

async function newPage(browser: Browser, width: number, theme: "light" | "dark", height = 900) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, colorScheme: theme });
  await ctx.addInitScript((t) => localStorage.setItem("kpi-theme", t), theme);
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error") errors.push(`[${width}/${theme}] ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`[${width}/${theme}] pageerror: ${e.message}`));
  return page;
}

async function login(page: Page, user: string, pw: string) {
  await page.goto(`${BASE}/login`);
  await page.getByLabel("Login").fill(user);
  await page.getByLabel("Şifrə", { exact: true }).fill(pw);
  await page.getByRole("button", { name: "Daxil ol" }).click();
  await page.waitForURL(/calculator|admin/);
}

const shot = (page: Page, name: string, fullPage = false) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage });

async function main() {
  const browser = await chromium.launch();
  const t0 = Date.now();

  /* 1 ─ New employee: empty state → catalog → fill values */
  {
    const page = await newPage(browser, 1440, "light");
    await login(page, "n.huseynova", "demo123");
    await page.getByRole("heading", { name: "Mənim KPI hesablamam" }).waitFor();
    await page.waitForTimeout(400);
    // reset in case a previous run left items
    const more = page.getByRole("button", { name: "Digər əməliyyatlar" });
    if (await more.count()) {
      await more.click();
      await page.getByRole("menuitem", { name: "Hesablamanı sıfırla" }).click();
      await page.getByRole("button", { name: "Sıfırla" }).click();
      await page.waitForTimeout(600);
    }
    await shot(page, "01-empty-state-1440-light");

    const flowStart = Date.now();
    await page.getByRole("button", { name: "Kataloqdan əlavə et" }).first().click();
    await page.getByRole("dialog").waitFor();
    await page.waitForTimeout(400);
    await shot(page, "02-catalog-drawer-1440-light");
    for (const name of ["Layihə mərhələlərinin vaxtında icrası", "Büdcədən kənarlaşma", "Tapşırıqların vaxtında icrası", "Konfrans çıxışları"]) {
      await page.getByRole("button", { name: `${name}: əlavə et` }).first().click();
      await page.waitForTimeout(150);
    }
    await page.getByRole("searchbox", { name: "KPI axtar" }).fill("meqale");
    await page.waitForTimeout(300);
    await page.getByRole("button", { name: "Məqalə sayı: əlavə et" }).first().click();
    await shot(page, "03-catalog-added-1440-light");
    await page.getByRole("button", { name: "Hazırdır" }).click();
    await page.waitForTimeout(300);

    // inline editing: Məqalə sayı (target 2, actual 3, weight 20 → score 4 per spec)
    await page.getByRole("textbox", { name: "Faktiki nəticə: Məqalə sayı" }).fill("3");
    await page.getByRole("textbox", { name: "Ağırlıq (%): Məqalə sayı" }).fill("20");
    await page.getByRole("textbox", { name: "Ağırlıq (%): Konfrans çıxışları" }).fill("15");
    await page.getByRole("textbox", { name: "Faktiki nəticə: Konfrans çıxışları" }).fill("2");
    await page.getByRole("textbox", { name: "Ağırlıq (%): Tapşırıqların vaxtında icrası" }).fill("25");
    await page.getByRole("textbox", { name: "Ağırlıq (%): Layihə mərhələlərinin vaxtında icrası" }).fill("25");
    await page.keyboard.press("Tab");
    await page.waitForTimeout(300);
    const score = await page.locator("tr", { hasText: "Məqalə sayı" }).locator("td").nth(4).innerText();
    console.log(`Məqalə sayı score (expect 4): ${score.trim()}`);

    // dynamic calculator (ratio)
    await page.getByRole("button", { name: "Ətraflı hesabla: Layihə mərhələlərinin vaxtında icrası" }).click();
    await page.getByRole("dialog").getByLabel("Vaxtında icra olunan mərhələlər").fill("11");
    await page.getByRole("dialog").getByLabel("Planlaşdırılan mərhələlər").fill("12");
    await page.waitForTimeout(200);
    await shot(page, "04-dynamic-calculator-1440-light");
    await page.getByRole("button", { name: "Nəticəni tətbiq et" }).click();
    await page.waitForTimeout(1200);
    console.log(`Standard KPI flow (5 KPIs, values): ${((Date.now() - flowStart) / 1000).toFixed(1)}s automated`);
    await shot(page, "05-calculator-partial-1440-light");

    // template selector popover
    await page.getByRole("button", { name: /Hədəf şablonu: .*Dəyiş/ }).first().click();
    await page.waitForTimeout(250);
    await shot(page, "06-template-selector-1440-light");
    await page.keyboard.press("Escape");

    // custom KPI drawer
    await page.getByRole("button", { name: "Fərdi KPI yarat" }).click();
    const dlg = page.getByRole("dialog");
    await dlg.getByLabel("KPI adı").fill("Hazırlanmış rəylər");
    await dlg.getByLabel("Ölçü vahidi").fill("ədəd");
    await dlg.getByLabel("Hədəf", { exact: true }).fill("6");
    await dlg.getByLabel("Ağırlıq").fill("15");
    await page.waitForTimeout(150);
    await shot(page, "07-custom-kpi-drawer-1440-light");
    await page.getByRole("button", { name: "Əlavə et", exact: true }).click();
    await page.getByRole("textbox", { name: "Faktiki nəticə: Hazırlanmış rəylər" }).fill("7");
    await page.keyboard.press("Tab");
    await page.waitForTimeout(1200);
    await shot(page, "08-calculator-1440-light", true);

    // Responsive set for the same calculation
    const ctxState = await page.context().storageState();
    for (const [w, theme] of [[1440, "dark"], [1280, "light"], [1024, "light"], [768, "light"], [390, "light"], [390, "dark"]] as const) {
      const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, colorScheme: theme, storageState: ctxState });
      await ctx.addInitScript((t) => localStorage.setItem("kpi-theme", t), theme);
      const p = await ctx.newPage();
      p.on("pageerror", (e) => errors.push(`[${w}/${theme}] pageerror: ${e.message}`));
      await p.goto(`${BASE}/calculator`);
      await p.getByRole("heading", { name: "Mənim KPI hesablamam" }).waitFor();
      await p.waitForTimeout(500);
      await shot(p, `09-calculator-${w}-${theme}`, true);
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      if (overflow) errors.push(`[${w}/${theme}] horizontal overflow on /calculator`);
      await ctx.close();
    }

    // Export endpoints
    const pdf = await page.request.get(`${BASE}/api/calculations/2026/export.pdf`);
    const xlsx = await page.request.get(`${BASE}/api/calculations/2026/export.xlsx`);
    console.log(`PDF ${pdf.status()} ${pdf.headers()["content-type"]} ${(await pdf.body()).length}b; XLSX ${xlsx.status()} ${(await xlsx.body()).length}b`);
    await page.context().close();
  }

  /* 2 ─ Employee with history (scientific + history page + report) */
  for (const theme of ["light", "dark"] as const) {
    const page = await newPage(browser, 1440, theme);
    await login(page, "admin", "admin123");
    await page.goto(`${BASE}/history`);
    await page.getByRole("heading", { name: "Tarixçə" }).waitFor();
    await page.waitForTimeout(300);
    await shot(page, `10-history-1440-${theme}`);
    await page.goto(`${BASE}/calculator?year=2025`);
    await page.getByRole("button", { name: /Ətraflı hesabla: Elmi-texniki/ }).click();
    await page.waitForTimeout(300);
    await shot(page, `11-scientific-calculator-1440-${theme}`);
    await page.keyboard.press("Escape");
    await page.goto(`${BASE}/report/2025`);
    await page.waitForTimeout(600);
    await shot(page, `12-report-1440-${theme}`, true);
    await page.goto(`${BASE}/catalog`);
    await page.waitForTimeout(500);
    await shot(page, `13-catalog-page-1440-${theme}`);
    await page.context().close();
  }

  /* 3 ─ Admin workspace */
  for (const theme of ["light", "dark"] as const) {
    const page = await newPage(browser, 1440, theme);
    await login(page, "admin", "admin123");
    for (const [path, name] of [
      ["/admin", "dashboard"], ["/admin/employees", "employees"], ["/admin/kpi-catalog", "kpi-catalog"],
      ["/admin/kpi-catalog/6", "kpi-constructor"], ["/admin/target-templates", "templates"], ["/admin/calculations", "calculations"],
      ["/admin/reports", "reports"], ["/admin/permissions", "permissions"], ["/admin/audit", "audit"],
    ]) {
      await page.goto(`${BASE}${path}`);
      await page.waitForTimeout(500);
      await shot(page, `20-admin-${name}-1440-${theme}`);
    }
    await page.goto(`${BASE}/admin/target-templates`);
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: /Yeni hədəf şablonu/ }).click();
    await page.waitForTimeout(300);
    await shot(page, `21-admin-template-drawer-1440-${theme}`);
    await page.context().close();
  }
  {
    const page = await newPage(browser, 390, "light", 844);
    await login(page, "admin", "admin123");
    await page.goto(`${BASE}/admin/employees`);
    await page.waitForTimeout(500);
    await shot(page, "22-admin-employees-390-light");
    await page.context().close();
  }

  /* 4 ─ Plain employee must not see admin */
  {
    const page = await newPage(browser, 1440, "light");
    await login(page, "r.aliyev", "demo123");
    await page.goto(`${BASE}/admin`);
    await page.waitForURL(/calculator/, { timeout: 8000 }).catch(() => {});
    console.log(`Employee visiting /admin redirected to: ${new URL(page.url()).pathname}`);
    await page.getByRole("button", { name: /Profil menyusu/ }).click();
    const adminVisible = await page.getByRole("menuitem", { name: /Administrator|Admin paneli/ }).count();
    console.log(`Admin entry in employee profile menu: ${adminVisible ? "VISIBLE (bad)" : "hidden"}`);
    await page.context().close();
  }

  await browser.close();
  console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(1)}s. Screenshots: ${OUT}/`);
  console.log(errors.length ? `Console errors:\n  ${errors.join("\n  ")}` : "No console errors.");
}

main().catch((e) => { console.error(e); process.exit(1); });
