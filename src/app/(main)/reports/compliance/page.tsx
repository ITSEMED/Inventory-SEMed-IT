export const dynamic = "force-dynamic";

import { unstable_cache } from "next/cache";
import { ReportPage } from "@/components/reports/nx-report-page";
import { NxPdfActions } from "@/components/reports/nx-report-toolbar";
import "@/components/repairs/nx-repair-report.css";
import { requireAdmin, getOperator } from "@/lib/actions/_session";
import { currentFiscalYearBE, TH_TIME_ZONE } from "@/lib/utils";
import { getComplianceReport } from "@/lib/compliance/report";
import { FySelector } from "@/components/compliance/fy-selector";
import { ComplianceSections } from "@/components/compliance/compliance-sections";
import { buildComplianceSpec } from "@/lib/export/report-specs";

// รายงานนี้ยิงหลายสิบ query กราด PM/audit log/wipe evidence/KPI ทั้งระบบต่อปีงบ — ครอบด้วย
// unstable_cache แยกต่อ fyBE (Next ใช้ argument จริงเป็นส่วนหนึ่งของ cache key อัตโนมัติ)
// **ไม่มี updateTag เชื่อมจาก action ไหน** เพราะแหล่งข้อมูลกระจายทั่วระบบเกินกว่าจะไล่ผูกครบ (PM/
// audit log/component repair/KPI entry ฯลฯ) — เป็นรายงานตรวจสอบที่เปิดดูเป็นครั้งคราว ไม่ใช่กระดาน
// ปฏิบัติการ ปล่อยให้หมดอายุเองที่ 60 วิพอ
const getCachedComplianceReport = unstable_cache(
  (fyBE: number) => getComplianceReport(fyBE),
  ["compliance-report"],
  { revalidate: 60 }
);

export default async function CompliancePage({ searchParams }: { searchParams: Promise<{ fy?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const currentBE = currentFiscalYearBE(new Date());
  const parsed = Number(sp.fy);
  const fyBE = Number.isFinite(parsed) && parsed >= currentBE - 5 && parsed <= currentBE ? parsed : currentBE;
  const years = Array.from({ length: 6 }, (_, i) => currentBE - i);

  const [report, operator] = await Promise.all([getCachedComplianceReport(fyBE), getOperator()]);
  const pdfSpec = report.ok ? buildComplianceSpec(report, {
    generatedAt: new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, dateStyle: "medium", timeStyle: "short" }).format(new Date()),
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
  }) : null;

  return (
    <ReportPage
      title="ตรวจสอบ & ISO Compliance" subtitle="การตรวจประจำปี · การเข้าถึงข้อมูลอ่อนไหว · ความรับผิดชอบการเปลี่ยนแปลง"
      sub={`ปีงบ ${fyBE} · การตรวจประจำปี การเข้าถึงข้อมูลอ่อนไหว ความรับผิดชอบการเปลี่ยนแปลง หลักฐานการล้างข้อมูล และบันทึก KPI`}
      actions={
        <>
          <FySelector value={fyBE} years={years} />
          {pdfSpec && <NxPdfActions pdfSpec={pdfSpec} pdfName={`compliance-fy${fyBE}`} />}
        </>
      }
    >
      {!report.ok ? (
        <section className="nx-card nx-still nxrt-pad"><p className="nxrt-err">โหลดรายงานไม่สำเร็จ: {report.error}</p></section>
      ) : (
        <ComplianceSections report={report} />
      )}
    </ReportPage>
  );
}
