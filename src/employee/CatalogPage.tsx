import { useMemo, useState } from "react";
import { Link } from "react-router";
import { ArrowRight } from "lucide-react";
import { useBootstrap } from "@/lib/bootstrap";
import { useMediaQuery } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/misc";
import { useCalculation } from "./useCalculation";
import { CatalogList, itemFromCatalog, itemFromPersonal, useCatalog } from "./catalog";

export default function CatalogPage() {
  const { data: boot } = useBootstrap();
  const openYear = boot?.years.find((y) => y.status === "open")?.year ?? null;
  const calc = useCalculation(openYear);
  const catalog = useCatalog();
  const [addedPersonal, setAddedPersonal] = useState<Set<number>>(new Set());
  const addedIds = useMemo(() => new Set(calc.items.map((i) => i.catalog_id).filter((x): x is number => x != null)), [calc.items]);
  const mobile = useMediaQuery("(max-width: 639px)");

  return (
    <div className="mx-auto max-w-[960px]">
      <PageHeader
        title="KPI kataloqu"
        description={openYear ? `Göstəriciləri ${openYear} ili hesablamanıza bir kliklə əlavə edin.` : "Hazırda hesablama üçün açıq il yoxdur."}
        actions={
          openYear && calc.items.length > 0 ? (
            <Link to="/calculator" className={buttonVariants({ variant: "secondary" })}>
              Kalkulyatora keç ({calc.items.length})<ArrowRight />
            </Link>
          ) : null
        }
      />
      <div className="mt-6 overflow-clip rounded-lg border border-border bg-surface">
        <CatalogList
          catalog={catalog}
          categories={boot?.categories ?? []}
          addedIds={addedIds}
          addedPersonal={addedPersonal}
          readonly={!openYear || calc.loading}
          stickyTop={mobile ? 109 : 64}
          onAdd={(c) => calc.update((xs) => [...xs, itemFromCatalog(c)], { structural: true, failMessage: "KPI əlavə edilmədi." })}
          onAddPersonal={(p) => {
            calc.update((xs) => [...xs, itemFromPersonal(p)], { structural: true });
            setAddedPersonal((s) => new Set(s).add(p.id));
          }}
        />
      </div>
    </div>
  );
}
