import { PageShell } from "@/components/layout/page-shell";
import { TopBar } from "@/components/layout/topbar";
import { AssetListNx } from "@/components/assets/asset-list-nx";
import type { RowVariant } from "@/components/assets/asset-row-config";
import { NxFx } from "@/components/nx/nx-fx";
import { getAssetCategoryCounts, getCategoryAssets } from "@/lib/assets-query";
import { getOperator, hasCap } from "@/lib/actions/_session";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/assets/nx-assets.css";

/**
 * หน้ารายการของหมวดอุปกรณ์ (ธีม nx) — ทั้ง 14 หมวดใช้ตัวนี้ ต่างกันแค่ค่าที่ส่งเข้ามา
 * ไฟล์ `app/(main)/assets/<หมวด>/page.tsx` เหลือแค่ประกาศค่าของหมวด (ต้องคง `export const dynamic` ไว้ในไฟล์ของ route เอง)
 */
export async function AssetCategoryPage({ code, variant, path, title, unit, note }: {
  /** AssetCategory.code */
  code: string;
  variant: RowVariant;
  /** route ของหมวด — ใช้ revalidate หลังทำรายการ */
  path: string;
  title: string;
  /** ลักษณนามของหมวด (เครื่อง / จุด / ตัว / รายการ) */
  unit: string;
  /** ข้อความต่อท้ายบรรทัดรองของแถบหัว */
  note?: string;
}) {
  const [{ rows, departments, stats }, categoryCounts, canDelete, operator] = await Promise.all([getCategoryAssets(code), getAssetCategoryCounts(), hasCap("asset:delete"), getOperator()]);
  // "ตอนนี้" อ่านครั้งเดียวที่ server แล้วส่งลง client (ห้ามอ่านนาฬิกาซ้ำใน client — ดู asset-list-nx.tsx)
  const nowMs = new Date().getTime();
  return (
    <PageShell title={title} subtitle={`ทั้งหมด ${stats.total} ${unit}${note ? ` · ${note}` : ""}`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <AssetListNx nowMs={nowMs} rows={rows} departments={departments} revalidatePath={path} variant={variant}
            categoryCode={code} title={title} unit={unit} categoryCounts={categoryCounts} canDelete={canDelete} canRecode={operator.isSystemAdmin} />
        </div>
      </div>
    </PageShell>
  );
}

/** โครงร่างตอนโหลด — จองพื้นที่ตามผังจริง (ตัวเลขใหญ่ + ปุ่ม → แถวหมวด → ภาพรวม → เครื่องมือ → ตาราง) */
export function AssetCategoryLoading({ title }: { title: string }) {
  return (
    <div className="flex flex-col">
      <TopBar title={title} subtitle="กำลังโหลด…" />
      <div className={`flex-1 p-4 md:p-6 ${nxFontVars}`} aria-busy="true">
        <div className="nasx" aria-hidden="true">
          <div className="nxr nxas">
            <div className="nxr-wrap">
              <div className="nxas-sk-top"><span className="nx-sk h-20 w-64" /><span className="nx-sk h-11 w-72 max-w-full" /></div>
              <span className="nx-sk h-11" />
              <span className="nx-sk h-[150px]" />
              <span className="nx-sk h-11 w-full max-w-3xl" />
              <span className="nx-sk h-[520px]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
