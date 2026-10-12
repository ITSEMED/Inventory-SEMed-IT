import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { NxPriceCompareList, type PcListFilter } from "@/components/price-compare/nx-price-compare-list";
import { requireCap } from "@/lib/actions/_session";
import { listPriceComparisons } from "@/lib/price-compare-query";
import { nxFontVars } from "@/styles/nx-fonts";

export const dynamic = "force-dynamic";

/** รายการใบเปรียบเทียบราคา — หน้าจอ: components/price-compare/nx-price-compare-list.tsx */
export default async function PriceComparePage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  // requireCap คือด่านตรวจสิทธิ์จริง (ตัวโหลดข้อมูลไม่เช็คสิทธิ์เอง) · ไม่ครอบ unstable_cache โดยตั้งใจ ดู price-compare-query.ts
  await requireCap("pricecompare:view");
  const [{ q, status }, rows] = await Promise.all([searchParams, listPriceComparisons()]);
  const filter: PcListFilter = status === "draft" || status === "selected" ? status : "all";

  return (
    <PageShell title="เปรียบเทียบราคา" subtitle="เทียบใบเสนอราคาจากหลายร้านก่อนซื้อ แล้วพิมพ์ใบแนบผู้บริหาร">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <NxPriceCompareList rows={rows} initialQuery={typeof q === "string" ? q.slice(0, 100) : ""} initialFilter={filter} />
        </div>
      </div>
    </PageShell>
  );
}
