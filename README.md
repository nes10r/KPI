# NQETLİ KPI Calculator

Əməkdaşların illik KPI hesablaması üçün veb tətbiq: əməkdaş iş sahəsi (kalkulyator, kataloq, tarixçə) və ayrıca admin paneli.

## İşə salma

```bash
npm install
npx playwright install chromium   # yalnız vizual yoxlama üçün
npm run dev                        # API :3001 + Vite :5173 → http://localhost:5173
```

İstehsal rejimi: `npm run build && npm start` (Express `dist/`-i və API-ni eyni portdan, default 3001, təqdim edir).

| Əmr | Təyinat |
|---|---|
| `npm run seed` | Bazanı sıfırlayır və ilkin məlumatları yaradır (server dayandırılmış olmalıdır) |
| `npm run typecheck` | TypeScript yoxlaması |
| `npm run screenshots` | Playwright ilə əsas axınları keçir, `screenshots/` qovluğuna light/dark, 1440–390px şəkillər yazır |

### Demo rejimi (serversiz)

`npm run build:demo` API-ni brauzerdə emulyasiya edən statik versiya qurur (`VITE_DEMO=1`): eyni marşrutlar, eyni hesablama mühərriki, məlumatlar `localStorage`-də. Vercel bu rejimdə qurulur (`vercel.json`). Giriş səhifəsində test hesabları bir kliklə daxil olur, “Demo məlumatlarını sıfırla” ilkin vəziyyəti qaytarır. PDF düyməsi çap görünüşünü açır (brauzerdə “PDF kimi saxla”). Real istifadə üçün server rejimi (`npm start`) lazımdır.

### Test hesabları (yalnız ilkin məlumatlar)

| Login | Şifrə | Rol |
|---|---|---|
| admin | admin123 | Administrator + əməkdaş (2025 tarixçəsi var) |
| r.aliyev | demo123 | Əməkdaş (2024, 2025 tarixçəsi) |
| n.huseynova | demo123 | Yeni əməkdaş (boş vəziyyət) |
| o.quliyev | demo123 | Analitik (yalnız Analitika bölməsi) |

İstehsala çıxarmazdan əvvəl bu şifrələri dəyişin (Admin → İstifadəçilər).

## Arxitektura

```
shared/engine.ts        Hesablama mühərriki — client (dərhal nəticə) və server (yekun, hesabat, ixrac) eyni kodu işlədir
shared/admin-schema.ts  Admin obyektlərinin vahid sxemi — server CRUD və client cədvəl/formaları buradan qurulur
server/                 Express 5 + SQLite (node:sqlite), sessiya cookie, PDF (pdfkit, DejaVu Sans) və Excel (exceljs)
src/employee/           /calculator, /catalog, /history, /report/:year
src/admin/              /admin — collapsible sidebar, AdminDataTable, drawer formalar, KPI konstruktoru
src/components/ui/      Radix primitivləri üzərində fərdiləşdirilmiş komponentlər (shadcn yanaşması)
src/index.css           Design token-lər (CSS variables), light/dark
```

### Hesablama qaydası

- Qiymət (1–5): hədəf × şablon nisbətləri → mütləq intervallar. Məs. “Standart” şablon [0.6, 0.9, 1.1, 1.75]: hədəf 2, faktiki 3 → 4 bal.
- Çəkili bal = qiymət × ağırlıq / 100.
- Yekun = Σ(qiymət × ağırlıq) / Σ(ağırlıq), yalnız tam doldurulmuş göstəricilər üzrə. Natamam göstərici sıfır sayılmır; nəticə “İlkin” kimi işarələnir.
- Faktiki nəticə metodları: birbaşa, faiz nisbəti, cəm, əmsallı cəm, xüsusi formula (təhlükəsiz parser, `eval` yoxdur), elmi fəaliyyət (baza bal × say × müəlliflik əmsalı).
- Server törəmə faktiki nəticələri həmişə özü yenidən hesablayır; client-in göndərdiyi dəyərə etibar edilmir.
- Fərdi intervallar yalnız həmin KPI sətrinə yazılır; admin şablonu dəyişmir.

### Saxlama

Dəyişikliklər optimistik tətbiq olunur və 700 ms debounce ilə avtomatik saxlanılır. Struktur dəyişikliklər (əlavə et, sil, kopyala) dərhal göndərilir; server xətasında təhlükəsiz şəkildə geri qaytarılır. “Yadda saxla” hesablamanı təsdiqlənmiş kimi qeyd edir. Bağlı illər yalnız baxış üçündür.
