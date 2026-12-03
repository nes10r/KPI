import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { resultLabel, weightMessage } from "../shared/engine.ts";
import { get, getSetting } from "./db.ts";
import { evaluateCalculation, HttpError, loadCalculation } from "./domain.ts";

const require = createRequire(import.meta.url);
const FONT_DIR = join(dirname(require.resolve("dejavu-fonts-ttf/package.json")), "ttf");
const FONT = join(FONT_DIR, "DejaVuSans.ttf");
const FONT_BOLD = join(FONT_DIR, "DejaVuSans-Bold.ttf");

const fmtNum = (n: number | null | undefined) => (n == null ? "—" : String(Math.round(n * 100) / 100));

export function buildReport(userId: number, year: number) {
  const calc = loadCalculation(userId, year);
  if (!calc) throw new HttpError(404, `${year} ili üçün hesablama tapılmadı.`);
  const emp = get(
    `SELECT e.full_name, e.tabel_no, p.name AS position, d.name AS department FROM users u
     LEFT JOIN employees e ON e.id = u.employee_id LEFT JOIN positions p ON p.id = e.position_id
     LEFT JOIN departments d ON d.id = e.department_id WHERE u.id = ?`,
    userId,
  );
  const { results, summary } = evaluateCalculation(calc.items);
  return {
    org: getSetting("org_name", "NQETLİ"),
    note: getSetting("report_note", ""),
    year,
    employee: emp ?? {},
    items: calc.items,
    results,
    summary,
    updated_at: calc.updated_at,
  };
}

type Report = ReturnType<typeof buildReport>;

export async function reportToXlsx(r: Report): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "NQETLİ KPI Calculator";
  const ws = wb.addWorksheet(`KPI ${r.year}`, { pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true } });
  ws.columns = [
    { width: 5 }, { width: 46 }, { width: 12 }, { width: 12 }, { width: 14 }, { width: 12 }, { width: 10 }, { width: 12 },
  ];
  ws.addRow([`${r.org} — KPI hesablaması, ${r.year}`]).font = { bold: true, size: 14 };
  ws.addRow([]);
  for (const [k, v] of [
    ["Ad və soyad", r.employee.full_name], ["Vəzifə", r.employee.position], ["Struktur bölmə", r.employee.department], ["Tabel nömrəsi", r.employee.tabel_no],
  ]) {
    const row = ws.addRow(["", k, v ?? "—"]);
    row.getCell(2).font = { color: { argb: "FF71717A" } };
  }
  ws.addRow([]);
  const head = ws.addRow(["№", "KPI göstəricisi", "Ölçü vahidi", "Hədəf", "Faktiki nəticə", "Ağırlıq (%)", "Qiymət", "Çəkili bal"]);
  head.font = { bold: true };
  head.eachCell((c) => {
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF4F4F5" } };
    c.border = { bottom: { style: "thin", color: { argb: "FFD4D4D8" } } };
  });
  r.items.forEach((it, i) => {
    const res = r.results[i];
    const row = ws.addRow([i + 1, it.name, it.unit, it.target, res.actual, it.weight, res.score, res.weighted]);
    row.eachCell((c) => (c.border = { bottom: { style: "hair", color: { argb: "FFE4E4E7" } } }));
    [4, 5, 6, 7, 8].forEach((c) => (row.getCell(c).alignment = { horizontal: "right" }));
    row.getCell(8).numFmt = "0.00";
  });
  ws.addRow([]);
  const s = r.summary;
  const total = ws.addRow(["", "Yekun KPI balı", "", "", "", "", "", s.final == null ? "—" : s.final]);
  total.font = { bold: true, size: 12 };
  total.getCell(8).numFmt = "0.00";
  ws.addRow(["", "Qiymətləndirmə", resultLabel(s.final).label]);
  ws.addRow(["", "Ümumi ağırlıq", `${s.totalWeight}%`]);
  ws.addRow(["", "Hədəfə çatan göstəricilər", `${s.met} / ${s.count}`]);
  if (s.missingActual) ws.addRow(["", "Natamam göstəricilər", `${s.missingActual} göstəricinin faktiki nəticəsi daxil edilməyib`]);
  const wm = weightMessage(s.totalWeight);
  if (wm) ws.addRow(["", "Qeyd", wm]);
  ws.addRow([]);
  ws.addRow(["", `Tarix: ${new Date().toLocaleDateString("az-AZ")}`]).font = { color: { argb: "FF71717A" }, size: 9 };
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function reportToPdf(r: Report): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 40, info: { Title: `KPI ${r.year} — ${r.employee.full_name ?? ""}` } });
    const chunks: Buffer[] = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.registerFont("R", FONT);
    doc.registerFont("B", FONT_BOLD);

    const INK = "#18181B", MUTED = "#71717A", LINE = "#E4E4E7";
    const L = 40, W = doc.page.width - 80;

    doc.font("B").fontSize(9).fillColor(MUTED).text(`${r.org} KPI`, L, 40);
    doc.font("B").fontSize(18).fillColor(INK).text(`KPI hesablaması — ${r.year}`, L, 56);
    let y = 90;
    const info: [string, string][] = [
      ["Ad və soyad", r.employee.full_name ?? "—"], ["Vəzifə", r.employee.position ?? "—"],
      ["Struktur bölmə", r.employee.department ?? "—"], ["Tabel nömrəsi", r.employee.tabel_no ?? "—"],
    ];
    const colW = W / 4;
    info.forEach(([k, v], i) => {
      doc.font("R").fontSize(8).fillColor(MUTED).text(k, L + i * colW, y, { width: colW - 8 });
      doc.font("R").fontSize(9.5).fillColor(INK).text(v, L + i * colW, y + 12, { width: colW - 8 });
    });
    y += 44;

    // Summary box
    const s = r.summary;
    doc.rect(L, y, W, 58).lineWidth(1).strokeColor(LINE).stroke();
    doc.font("R").fontSize(8).fillColor(MUTED).text("Yekun KPI balı", L + 14, y + 10);
    const big = s.final == null ? "—" : s.final.toFixed(2);
    doc.font("B").fontSize(22).fillColor(INK).text(big, L + 14, y + 22, { lineBreak: false });
    const bigW = doc.widthOfString(big);
    doc.font("R").fontSize(11).fillColor(MUTED).text("/ 5.00", L + 14 + bigW + 6, y + 31, { lineBreak: false });
    doc.font("R").fontSize(9.5).fillColor(INK).text(resultLabel(s.final).label, L + 200, y + 14, { width: W - 214 });
    const meta = [`KPI sayı: ${s.count}`, `Ümumi ağırlıq: ${s.totalWeight}%`, `Hədəfə çatan: ${s.met}`];
    if (s.missingActual) meta.push(`Natamam: ${s.missingActual}`);
    doc.font("R").fontSize(8.5).fillColor(MUTED).text(meta.join("   ·   "), L + 200, y + 32, { width: W - 214 });
    y += 74;
    const wm = weightMessage(s.totalWeight);
    const notes: string[] = [];
    if (wm) notes.push(wm);
    if (s.missingActual) notes.push(`${s.missingActual} göstəricinin faktiki nəticəsi daxil edilməyib. Yekun bal ilkin hesablanıb.`);
    if (notes.length) {
      doc.font("R").fontSize(8.5).fillColor("#B45309").text(notes.join("  "), L, y, { width: W });
      y = doc.y + 10;
    }

    // Table
    const cols = [
      { h: "№", w: 22, a: "left" }, { h: "KPI göstəricisi", w: 178, a: "left" }, { h: "Vahid", w: 45, a: "left" },
      { h: "Hədəf", w: 50, a: "right" }, { h: "Faktiki", w: 58, a: "right" }, { h: "Ağırlıq", w: 52, a: "right" },
      { h: "Qiymət", w: 48, a: "right" }, { h: "Çəkili bal", w: 62, a: "right" },
    ] as const;
    const drawHead = () => {
      let x = L;
      doc.rect(L, y, W, 22).fill("#F4F4F5");
      for (const c of cols) {
        doc.font("B").fontSize(8).fillColor(MUTED).text(c.h, x + 4, y + 7, { width: c.w - 8, align: c.a });
        x += c.w;
      }
      y += 22;
    };
    drawHead();
    r.items.forEach((it, i) => {
      const res = r.results[i];
      doc.font("R").fontSize(9);
      const nameH = doc.heightOfString(it.name, { width: cols[1].w - 8 });
      const h = Math.max(24, nameH + 12);
      if (y + h > doc.page.height - 70) { doc.addPage(); y = 40; drawHead(); }
      const cells = [
        String(i + 1), it.name, it.unit || "—", fmtNum(it.target), fmtNum(res.actual),
        it.weight == null ? "—" : `${fmtNum(it.weight)}%`, res.score == null ? "—" : String(res.score),
        res.weighted == null ? "—" : res.weighted.toFixed(2),
      ];
      let x = L;
      cells.forEach((v, ci) => {
        const c = cols[ci];
        doc.font(ci === 7 ? "B" : "R").fontSize(9).fillColor(v === "—" ? MUTED : INK).text(v, x + 4, y + 6, { width: c.w - 8, align: c.a });
        x += c.w;
      });
      y += h;
      doc.moveTo(L, y).lineTo(L + W, y).lineWidth(0.5).strokeColor(LINE).stroke();
    });

    y += 28;
    if (y > doc.page.height - 120) { doc.addPage(); y = 60; }
    doc.font("R").fontSize(9).fillColor(INK);
    doc.text("Əməkdaş: ____________________", L, y);
    doc.text("Tarix: ____________________", L + W / 2, y);
    doc.font("R").fontSize(7.5).fillColor(MUTED)
      .text(`${r.note}  Yaradılma tarixi: ${new Date().toLocaleString("az-AZ")}`, L, doc.page.height - 50, { width: W, lineBreak: false });
    doc.end();
  });
}

