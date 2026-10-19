import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireCap, hasCap } from "@/lib/actions/_session";
import { loadPdpaPage } from "@/lib/pdpa-query";
import { todayISOInThailand } from "@/lib/utils";
import { PdpaView } from "@/components/pdpa/pdpa-view";

export const dynamic = "force-dynamic";

/** ทะเบียน PDPA กลางทั้งองค์กร — ข้อมูลอ่อนไหว อ่านสดทุกครั้ง ไม่แคช (lib/pdpa-query.ts) */
export default async function PdpaPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requireCap("pdpa:view");
  const { tab } = await searchParams;
  const [data, canCreate, canUpdate, canDelete] = await Promise.all([
    loadPdpaPage(), hasCap("pdpa:create"), hasCap("pdpa:update"), hasCap("pdpa:delete"),
  ]);
  return (
    <PageShell title="ทะเบียน PDPA" subtitle="กิจกรรมการประมวลผล · คำขอเจ้าของข้อมูล · เหตุละเมิด · การเปิดดูข้อมูลลับ">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <PdpaView data={data} todayKey={todayISOInThailand()} canCreate={canCreate} canUpdate={canUpdate} canDelete={canDelete} initialTab={tab} />
        </div>
      </div>
    </PageShell>
  );
}
