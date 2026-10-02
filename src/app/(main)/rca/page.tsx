import { PageShell } from "@/components/layout/page-shell";
import { hasCap, requireCap } from "@/lib/actions/_session";
import { listRcaOwners, loadRcaOverview } from "@/lib/rca-query";
import { loadFmea } from "@/lib/fmea-query";
import { RcaOverviewClient } from "./rca-overview-client";

export const dynamic = "force-dynamic";

export default async function RcaPage() {
  // requireCap คือด่านตรวจสิทธิ์จริง (ตัวโหลดข้อมูลไม่เช็คสิทธิ์เอง) · ไม่ครอบ unstable_cache โดยตั้งใจ ดู rca-query.ts
  const op = await requireCap("rca:view");
  const [overview, owners, fmea, canEdit, canDelete, canCreate] = await Promise.all([
    loadRcaOverview(op.email), listRcaOwners(), loadFmea(), hasCap("rca:update"), hasCap("rca:delete"), hasCap("rca:create"),
  ]);

  return (
    <PageShell title="วิเคราะห์สาเหตุราก (RCA) และมาตรการ (CAPA)" subtitle="หาต้นเหตุของปัญหาที่เกิดซ้ำ แล้วติดตามมาตรการแก้ไข/ป้องกันจนตรวจผลได้">
      <RcaOverviewClient overview={overview} owners={owners} meEmail={op.email} fmea={fmea} fmeaCaps={{ canEdit, canDelete, canCreateRca: canCreate }} />
    </PageShell>
  );
}
