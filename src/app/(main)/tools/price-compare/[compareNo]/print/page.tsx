import { notFound } from "next/navigation";
import { DocumentPreview } from "@/components/assets/document-preview";
import { getOperator, requireCap } from "@/lib/actions/_session";
import { loadPriceComparison } from "@/lib/price-compare-query";
import { buildPriceCompareSpec } from "@/lib/export/price-compare-spec";

export const dynamic = "force-dynamic";

export default async function PriceComparePrintPage({ params }: { params: Promise<{ compareNo: string }> }) {
  const { compareNo } = await params;
  await requireCap("pricecompare:view");
  const [data, op] = await Promise.all([loadPriceComparison(compareNo), getOperator()]);
  if (!data) notFound();
  const spec = buildPriceCompareSpec(data, { name: op.name, jobTitle: op.jobTitle }, new Date());
  return (
    <DocumentPreview
      spec={spec}
      filename={`price-compare-${data.compareNo}`}
      title="ใบเปรียบเทียบราคา"
      subtitle={data.compareNo}
      backFallback={`/tools/price-compare/${data.compareNo}`}
    />
  );
}
