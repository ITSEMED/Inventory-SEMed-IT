import { notFound } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { NxPriceCompareSheet } from "@/components/price-compare/nx-price-compare-sheet";
import { getOperator, requireCap } from "@/lib/actions/_session";
import { getDefaultWeights, loadPriceComparison, loadVendorSuggestions } from "@/lib/price-compare-query";
import { nxFontVars } from "@/styles/nx-fonts";

export const dynamic = "force-dynamic";

/** หน้าใบเปรียบเทียบราคา — หน้าจอ: components/price-compare/nx-price-compare-sheet.tsx */
export default async function PriceComparePage({ params }: { params: Promise<{ compareNo: string }> }) {
  const { compareNo } = await params;
  // requireCap คือด่านตรวจสิทธิ์จริง (ตัวโหลดไม่เช็คสิทธิ์เอง) · ไม่ครอบ unstable_cache โดยตั้งใจ ดู price-compare-query.ts
  await requireCap("pricecompare:view");
  const [data, suggestions, defaultWeights, op] = await Promise.all([
    loadPriceComparison(compareNo), loadVendorSuggestions(), getDefaultWeights(), getOperator(),
  ]);
  if (!data) notFound();

  return (
    <PageShell title={data.title} subtitle={`${data.compareNo} · เปรียบเทียบราคา`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <NxPriceCompareSheet data={data} suggestions={suggestions} defaultWeights={defaultWeights} isAdmin={op.isSystemAdmin} />
        </div>
      </div>
    </PageShell>
  );
}
