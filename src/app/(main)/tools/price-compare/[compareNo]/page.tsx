import { notFound } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { requireCap } from "@/lib/actions/_session";
import { loadPriceComparison } from "@/lib/price-compare-query";
import { PriceCompareView } from "./price-compare-view";

export const dynamic = "force-dynamic";

export default async function PriceComparePage({ params }: { params: Promise<{ compareNo: string }> }) {
  const { compareNo } = await params;
  // requireCap คือด่านตรวจสิทธิ์จริง (ตัวโหลดไม่เช็คสิทธิ์เอง) · ไม่ครอบ unstable_cache โดยตั้งใจ ดู price-compare-query.ts
  await requireCap("pricecompare:view");
  const data = await loadPriceComparison(compareNo);
  if (!data) notFound();

  return (
    <PageShell title={data.title} subtitle={`${data.compareNo} · เปรียบเทียบราคา`}>
      <BackLink href="/tools/price-compare" label="กลับรายการใบเปรียบเทียบ" className="w-fit" />
      <PriceCompareView data={data} />
    </PageShell>
  );
}
