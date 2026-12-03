export type Direction = "higher" | "lower";
export type MethodCode = "direct" | "ratio" | "sum" | "weighted_sum" | "formula" | "scientific";
export type Role = "employee" | "analyst" | "admin";

export interface InputField {
  key: string;
  label: string;
  coef?: number;
}

export interface ScientificEntry {
  activity: string;
  count: number | null;
  authorship: string;
}

export interface TargetTemplate {
  id: number;
  name: string;
  direction: Direction;
  /** Ratios to target for score 2,3,4,5 */
  thresholds: number[];
  description: string;
  is_default: number;
  active: number;
}

export interface Category {
  id: number;
  name: string;
  slug: string;
  sort: number;
}

export interface CatalogItem {
  id: number;
  name: string;
  description: string;
  category_id: number | null;
  category_name?: string | null;
  unit: string;
  method: MethodCode;
  direction: Direction;
  template_id: number | null;
  recommended_target: number | null;
  input_fields: InputField[];
  formula: string | null;
  recommended_positions: number[];
  active: number;
  /** client-only flags */
  favorite?: boolean;
  recommended?: boolean;
  recent_at?: string | null;
}

export interface PersonalTemplate {
  id: number;
  name: string;
  description: string;
  category_id: number | null;
  unit: string;
  method: MethodCode;
  direction: Direction;
  target: number | null;
  template_id: number | null;
  custom_thresholds: number[] | null;
  input_fields: InputField[];
  formula: string | null;
  notes: string;
}

export interface CalcItem {
  uid: string;
  catalog_id: number | null;
  name: string;
  description: string;
  category_id: number | null;
  unit: string;
  method: MethodCode;
  direction: Direction;
  target: number | null;
  actual: number | null;
  weight: number | null;
  template_id: number | null;
  /** Absolute thresholds for score 2..5 — overrides the template for this item only */
  custom_thresholds: number[] | null;
  input_fields: InputField[];
  values: Record<string, number | null>;
  entries: ScientificEntry[];
  formula: string | null;
  notes: string;
}

export interface Calculation {
  id: number | null;
  year: number;
  status: "draft" | "saved";
  items: CalcItem[];
  updated_at: string | null;
  saved_at: string | null;
}

export interface ScientificContext {
  activities: { code: string; name: string; value: number }[];
  authorship: { code: string; name: string; value: number }[];
}

export interface EvaluationYear {
  id: number;
  year: number;
  status: "open" | "closed";
}

export interface Me {
  id: number;
  login: string;
  role: Role;
  permissions: string[];
  employee: {
    id: number;
    full_name: string;
    tabel_no: string;
    position: string | null;
    position_id: number | null;
    department: string | null;
  } | null;
}

export interface HistoryRow {
  year: number;
  item_count: number;
  total_weight: number;
  total_score: number | null;
  completed_count: number;
  status: string;
  updated_at: string;
  year_status: "open" | "closed";
}
