export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { Card } from "@/components/ui/card";
import { BackLink } from "@/components/ui/back-link";
import { requireAdmin, getOperator } from "@/lib/actions/_session";
import { currentFiscalYearBE } from "@/lib/utils";
import { getComplianceReport } from "@/lib/compliance/report";
import { FySelector } from "@/components/compliance/fy-selector";
import { ComplianceSections } from "@/components/compliance/compliance-sections";
import { buildComplianceSpec } from "@/lib/export/report-specs";
import { PdfExportButton } from "@/components/reports/pdf-export-button";

export default async function CompliancePage({ searchParams }: { searchParams: Promise<{ fy?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const currentBE = currentFiscalYearBE(new Date());
  const parsed = Number(sp.fy);
  const fyBE = Number.isFinite(parsed) && parsed >= currentBE - 5 && parsed <= currentBE ? parsed : currentBE;
  const years = Array.from({ length: 6 }, (_, i) => currentBE - i);

  const [report, operator] = await Promise.all([getComplianceReport(fyBE), getOperator()]);
  const pdfSpec = report.ok ? buildComplianceSpec(report, {
    generatedAt: new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short" }).format(new Date()),
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
  }) : null;

  return (
    <PageShell title="ตรวจสอบ & ISO Compliance" subtitle="การตรวจประจำปี · การเข้าถึงข้อมูลอ่อนไหว · ความรับผิดชอบการเปลี่ยนแปลง"
      // ระยะห่างเดิมของหน้านี้ต่างจากมาตรฐาน (space-y-4) — คงไว้ก่อนเพื่อไม่ให้หน้าตาเปลี่ยนพร้อมการกวาด
      className="space-y-6 p-4 md:p-6">
        <BackLink href="/reports" label="กลับหน้าศูนย์รายงาน" className="w-fit" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <FySelector value={fyBE} years={years} />
          {pdfSpec && <PdfExportButton spec={pdfSpec} name={`compliance-fy${fyBE}`} />}
        </div>
        {!report.ok ? (
          <Card className="p-5 text-sm text-destructive">โหลดรายงานไม่สำเร็จ: {report.error}</Card>
        ) : (
          <ComplianceSections report={report} />
        )}
    </PageShell>
  );
}
