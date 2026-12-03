import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Category, EvaluationYear, ScientificContext, TargetTemplate } from "@shared/types";
import { api } from "./api";

export interface Bootstrap {
  years: EvaluationYear[];
  categories: Category[];
  templates: TargetTemplate[];
  allTemplates: TargetTemplate[];
  sci: ScientificContext;
  org: string;
}

const Ctx = createContext<{ data: Bootstrap | null; reload: () => void; error: string | null }>({ data: null, reload: () => {}, error: null });

export function BootstrapProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Bootstrap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(() => {
    api.get<Bootstrap>("/api/bootstrap").then((d) => { setData(d); setError(null); }).catch((e) => setError(e.message));
  }, []);
  useEffect(reload, [reload]);
  return <Ctx.Provider value={{ data, reload, error }}>{children}</Ctx.Provider>;
}

export const useBootstrap = () => useContext(Ctx);
