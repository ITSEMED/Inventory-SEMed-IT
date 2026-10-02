import { PageShell } from "@/components/layout/page-shell";
import { requireCap } from "@/lib/actions/_session";
import { listPriceComparisons } from "@/lib/price-compare-query";
import { PriceCompareListClient } from "./price-compare-list-client";

export const dynamic = "force-dynamic";

export default async function PriceComparePage() {
  // requireCap คือด่านตรวจสิทธิ์จริง (ตัวโหลดข้อมูลไม่เช็คสิทธิ์เอง) · ไม่ครอบ unstable_cache โดยตั้งใจ ดู price-compare-query.ts
  await requireCap("pricecompare:view");
  const rows = await listPriceComparisons();

  return (
    <PageShell title="เปรียบเทียบราคา" subtitle="เทียบใบเสนอราคาจากหลายร้านก่อนซื้อ ได้ตารางคะแนน/อันดับ และใบพิมพ์แนบผู้บริหาร">
      <PriceCompareListClient rows={rows} />
    </PageShell>
  );
}
