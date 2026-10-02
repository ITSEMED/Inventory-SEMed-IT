import { PageShell } from "@/components/layout/page-shell";
import { requireCap } from "@/lib/actions/_session";
import { listRcaOwners, loadRcaOverview } from "@/lib/rca-query";
import { RcaOverviewClient } from "./rca-overview-client";

export const dynamic = "force-dynamic";

export default async function RcaPage() {
  // requireCap คือด่านตรวจสิทธิ์จริง (ตัวโหลดข้อมูลไม่เช็คสิทธิ์เอง) · ไม่ครอบ unstable_cache โดยตั้งใจ ดู rca-query.ts
  const op = await requireCap("rca:update");
  const [overview, owners] = await Promise.all([loadRcaOverview(op.email), listRcaOwners()]);

  return (
    <PageShell title="วิเคราะห์สาเหตุราก (RCA) และมาตรการ (CAPA)" subtitle="หาต้นเหตุของปัญหาที่เกิดซ้ำ แล้วติดตามมาตรการแก้ไข/ป้องกันจนตรวจผลได้">
      <RcaOverviewClient overview={overview} owners={owners} meEmail={op.email} />
    </PageShell>
  );
}
