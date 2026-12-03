export type FieldType = "text" | "textarea" | "number" | "select" | "multiselect" | "boolean" | "password" | "thresholds" | "date";

export interface Option {
  value: string | number;
  label: string;
}

export interface EntityField {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  /** static options */
  options?: Option[];
  /** options loaded from another entity */
  source?: string;
  /** stored as JSON text in SQLite */
  json?: boolean;
  /** hide in table (still in form) */
  tableHidden?: boolean;
  /** hidden by default in table, user can enable */
  tableOptional?: boolean;
  /** hide in form (still in table) */
  formHidden?: boolean;
  /** only editable on create */
  createOnly?: boolean;
  hint?: string;
  placeholder?: string;
  defaultValue?: unknown;
  filter?: boolean;
  unique?: boolean;
}

export type Permission = "org.manage" | "kpi.manage" | "analytics.view" | "system.manage";

export interface EntityDef {
  key: string;
  table: string;
  title: string;
  singular: string;
  description: string;
  permission: Permission;
  fields: EntityField[];
  readonly?: boolean;
  /** "page" → editing happens on a detail page instead of a drawer */
  editMode?: "drawer" | "page";
  canImport?: boolean;
  canDelete?: boolean;
  /** rows that cannot be deleted (e.g. built-in) */
  lockedFlag?: string;
  orderBy?: string;
}

export const PERMISSIONS: { key: Permission; label: string; description: string }[] = [
  { key: "org.manage", label: "Təşkilat", description: "Struktur bölmələr, əməkdaşlar, vəzifələr, kateqoriyalar" },
  { key: "kpi.manage", label: "KPI idarəetməsi", description: "KPI kataloqu, hədəf şablonları, metodlar, əmsallar, illər" },
  { key: "analytics.view", label: "Analitika", description: "Hesablamalar və hesabatlar" },
  { key: "system.manage", label: "Sistem", description: "İstifadəçilər, səlahiyyətlər, audit, tənzimləmələr" },
];

export const ROLE_OPTIONS: Option[] = [
  { value: "employee", label: "Əməkdaş" },
  { value: "analyst", label: "Analitik" },
  { value: "admin", label: "Administrator" },
];

export const METHOD_OPTIONS: Option[] = [
  { value: "direct", label: "Birbaşa daxiletmə" },
  { value: "ratio", label: "Faiz nisbəti (A / B × 100)" },
  { value: "sum", label: "Cəm" },
  { value: "weighted_sum", label: "Əmsallı cəm" },
  { value: "formula", label: "Xüsusi formula" },
  { value: "scientific", label: "Elmi fəaliyyət kalkulyatoru" },
];

export const DIRECTION_OPTIONS: Option[] = [
  { value: "higher", label: "Yüksək nəticə daha yaxşıdır" },
  { value: "lower", label: "Aşağı nəticə daha yaxşıdır" },
];

export const ENTITIES: EntityDef[] = [
  {
    key: "departments", table: "departments", title: "Struktur bölmələr", singular: "Struktur bölmə",
    description: "Təşkilatın struktur bölmələri və onların rəhbərləri.", permission: "org.manage",
    canImport: true, canDelete: true, orderBy: "name",
    fields: [
      { key: "name", label: "Ad", type: "text", required: true, unique: true },
      { key: "code", label: "Kod", type: "text" },
      { key: "head", label: "Rəhbər", type: "text" },
    ],
  },
  {
    key: "employees", table: "employees", title: "Əməkdaşlar", singular: "Əməkdaş",
    description: "Əməkdaşların siyahısı, vəzifə və struktur bölmə məlumatları.", permission: "org.manage",
    canImport: true, canDelete: true, orderBy: "full_name",
    fields: [
      { key: "full_name", label: "Ad və soyad", type: "text", required: true },
      { key: "tabel_no", label: "Tabel nömrəsi", type: "text", required: true, unique: true },
      { key: "position_id", label: "Vəzifə", type: "select", source: "positions", filter: true },
      { key: "department_id", label: "Struktur bölmə", type: "select", source: "departments", filter: true },
      { key: "email", label: "E-poçt", type: "text", tableOptional: true },
      { key: "active", label: "Aktiv", type: "boolean", defaultValue: 1, filter: true },
    ],
  },
  {
    key: "positions", table: "positions", title: "Vəzifələr", singular: "Vəzifə",
    description: "Vəzifələr kataloqu. KPI tövsiyələri vəzifəyə görə müəyyənləşir.", permission: "org.manage",
    canImport: true, canDelete: true, orderBy: "name",
    fields: [
      { key: "name", label: "Ad", type: "text", required: true, unique: true },
      { key: "description", label: "Təsvir", type: "textarea" },
    ],
  },
  {
    key: "categories", table: "categories", title: "Kateqoriyalar", singular: "Kateqoriya",
    description: "KPI göstəricilərinin kateqoriyaları.", permission: "org.manage",
    canImport: true, canDelete: true, orderBy: "sort, name",
    fields: [
      { key: "name", label: "Ad", type: "text", required: true, unique: true },
      { key: "slug", label: "Qısa kod", type: "text", required: true, unique: true },
      { key: "sort", label: "Sıra", type: "number", defaultValue: 0 },
    ],
  },
  {
    key: "kpi-catalog", table: "kpi_catalog", title: "KPI kataloqu", singular: "KPI göstəricisi",
    description: "Əməkdaşların seçə biləcəyi standart KPI göstəriciləri.", permission: "kpi.manage",
    editMode: "page", canImport: true, canDelete: true, orderBy: "name",
    fields: [
      { key: "name", label: "Ad", type: "text", required: true },
      { key: "description", label: "Təsvir", type: "textarea", tableHidden: true },
      { key: "category_id", label: "Kateqoriya", type: "select", source: "categories", filter: true },
      { key: "unit", label: "Ölçü vahidi", type: "text" },
      { key: "method", label: "Metod", type: "select", options: METHOD_OPTIONS, filter: true, defaultValue: "direct" },
      { key: "direction", label: "İstiqamət", type: "select", options: DIRECTION_OPTIONS, tableOptional: true, defaultValue: "higher" },
      { key: "template_id", label: "Hədəf şablonu", type: "select", source: "target-templates", tableOptional: true },
      { key: "recommended_target", label: "Tövsiyə olunan hədəf", type: "number", tableOptional: true },
      { key: "input_fields", label: "Input sahələri", type: "text", json: true, tableHidden: true, formHidden: true, defaultValue: [] },
      { key: "formula", label: "Formula", type: "text", tableHidden: true, formHidden: true },
      { key: "recommended_positions", label: "Tövsiyə olunan vəzifələr", type: "multiselect", source: "positions", json: true, tableHidden: true, defaultValue: [] },
      { key: "active", label: "Aktiv", type: "boolean", defaultValue: 1, filter: true },
    ],
  },
  {
    key: "target-templates", table: "target_templates", title: "Hədəf şablonları", singular: "Hədəf şablonu",
    description: "Hədəf dəyərinə nisbətdə qiymətləndirmə intervalları. Əməkdaşların fərdi dəyişiklikləri orijinal şablona təsir etmir.",
    permission: "kpi.manage", canDelete: true, orderBy: "name",
    fields: [
      { key: "name", label: "Ad", type: "text", required: true },
      { key: "direction", label: "İstiqamət", type: "select", options: DIRECTION_OPTIONS, required: true, defaultValue: "higher" },
      { key: "thresholds", label: "İntervallar (hədəfə nisbət)", type: "thresholds", json: true, required: true, defaultValue: [0.6, 0.9, 1.1, 1.75],
        hint: "2–5 bal üçün aşağı sərhədlər, hədəf dəyərinə nisbətdə (1 = 100%)." },
      { key: "description", label: "Təsvir", type: "textarea", tableHidden: true },
      { key: "is_default", label: "Defolt", type: "boolean", defaultValue: 0 },
      { key: "active", label: "Aktiv", type: "boolean", defaultValue: 1 },
    ],
  },
  {
    key: "methods", table: "calc_methods", title: "Hesablama metodları", singular: "Hesablama metodu",
    description: "Sistemdə mövcud hazır hesablama metodları. Metod seçildikdə uyğun input sahələri avtomatik yaradılır.",
    permission: "kpi.manage", canDelete: false, orderBy: "id",
    fields: [
      { key: "code", label: "Kod", type: "text", required: true, createOnly: true },
      { key: "name", label: "Ad", type: "text", required: true },
      { key: "description", label: "Təsvir", type: "textarea" },
      { key: "active", label: "Aktiv", type: "boolean", defaultValue: 1 },
    ],
  },
  {
    key: "coefficients", table: "coefficients", title: "Əmsallar", singular: "Əmsal",
    description: "Elmi fəaliyyət kalkulyatorunda istifadə olunan baza balları və müəlliflik əmsalları.",
    permission: "kpi.manage", canImport: true, canDelete: true, orderBy: "group_code, sort",
    fields: [
      { key: "group_code", label: "Qrup", type: "select", required: true, filter: true, defaultValue: "activity",
        options: [{ value: "activity", label: "Fəaliyyət növü (baza bal)" }, { value: "authorship", label: "Müəlliflik əmsalı" }] },
      { key: "code", label: "Kod", type: "text", required: true },
      { key: "name", label: "Ad", type: "text", required: true },
      { key: "value", label: "Dəyər", type: "number", required: true },
      { key: "sort", label: "Sıra", type: "number", defaultValue: 0, tableOptional: true },
    ],
  },
  {
    key: "years", table: "evaluation_years", title: "Qiymətləndirmə illəri", singular: "Qiymətləndirmə ili",
    description: "Bağlı illərin hesablamaları yalnız baxış üçün açıqdır.", permission: "kpi.manage", canDelete: true, orderBy: "year DESC",
    fields: [
      { key: "year", label: "İl", type: "number", required: true, unique: true },
      { key: "status", label: "Status", type: "select", required: true, filter: true, defaultValue: "open",
        options: [{ value: "open", label: "Açıq" }, { value: "closed", label: "Bağlı" }] },
    ],
  },
  {
    key: "users", table: "users", title: "İstifadəçilər", singular: "İstifadəçi",
    description: "Sistemə giriş hesabları və rolları.", permission: "system.manage", canDelete: true, orderBy: "login",
    fields: [
      { key: "login", label: "Login", type: "text", required: true, unique: true },
      { key: "employee_id", label: "Əməkdaş", type: "select", source: "employees" },
      { key: "role", label: "Rol", type: "select", options: ROLE_OPTIONS, required: true, filter: true, defaultValue: "employee" },
      { key: "password", label: "Şifrə", type: "password", tableHidden: true, hint: "Redaktə zamanı boş saxlanılsa, şifrə dəyişmir." },
      { key: "active", label: "Aktiv", type: "boolean", defaultValue: 1, filter: true },
      { key: "last_login", label: "Son giriş", type: "date", formHidden: true },
    ],
  },
  {
    key: "audit", table: "audit_log", title: "Audit", singular: "Qeyd",
    description: "Sistemdə edilən dəyişikliklərin jurnalı.", permission: "system.manage", readonly: true, orderBy: "id DESC",
    fields: [
      { key: "created_at", label: "Tarix", type: "date" },
      { key: "user_login", label: "İstifadəçi", type: "text", filter: true },
      { key: "action", label: "Əməliyyat", type: "text", filter: true },
      { key: "entity", label: "Obyekt", type: "text", filter: true },
      { key: "detail", label: "Təfərrüat", type: "text" },
    ],
  },
];

export function getEntity(key: string): EntityDef | undefined {
  return ENTITIES.find((e) => e.key === key);
}
