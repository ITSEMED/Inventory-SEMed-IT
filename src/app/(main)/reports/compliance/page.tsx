export const dynamic = "force-dynamic";

import { TopBar } from "@/components/layout/topbar";
import { Card } from "@/components/ui/card";
import { requireAdmin } from "@/lib/actions/_session";
import { currentFiscalYearBE } from "@/lib/utils";
import { getComplianceReport } from "@/lib/compliance/report";
import { FySelector } from "@/components/compliance/fy-selector";
import { ComplianceSections } from "@/components/compliance/compliance-sections";

export default async function CompliancePage({ searchParams }: { searchParams: Promise<{ fy?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const currentBE = currentFiscalYearBE(new Date());
  const parsed = Number(sp.fy);
  const fyBE = Number.isFinite(parsed) && parsed >= currentBE - 10 && parsed <= currentBE ? parsed : currentBE;
  const years = Array.from({ length: 6 }, (_, i) => currentBE - i);

  const report = await getComplianceReport(fyBE);

  return (
    <div className="flex flex-col">
      <TopBar title="ตรวจสอบ & ISO Compliance" subtitle="การตรวจประจำปี · การเข้าถึงข้อมูลอ่อนไหว · ความรับผิดชอบการเปลี่ยนแปลง" />
      <div className="flex-1 space-y-6 p-6">
        <FySelector value={fyBE} years={years} />
        {!report.ok ? (
          <Card className="rounded-[22px] p-5 text-sm text-red-400">โหลดรายงานไม่สำเร็จ: {report.error}</Card>
        ) : (
          <ComplianceSections report={report} />
        )}
      </div>
    </div>
  );
}
