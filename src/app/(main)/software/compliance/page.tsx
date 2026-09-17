export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { SoftwareSubnav } from "@/components/layout/module-subnavs";
import { loadSeatConsumers } from "@/lib/software/seat-usage";
import { ComplianceReport } from "./compliance-report";
import type { ComplianceRow, ComplianceSummary } from "./compliance-report";

export default async function SoftwareCompliancePage() {
  // สูตรนับ seat อยู่ที่ lib/software/seat-usage.ts แหล่งเดียว — เดิมหน้านี้คิดเองจาก
  // installations.length อย่างเดียว (ตารางที่ไม่เคยมีที่เขียนเลย) ทำให้ usedSeats เป็น 0 เสมอ
  // ไม่ตรงกับหน้า /software ที่ใช้สูตรถูกต้องอยู่แล้ว — เจอระหว่างถอด LicenseInstallation ทิ้ง
  // (ดู B กลุ่ม C ใน vectorized-marinating-thimble.md)
  const [licenses, consumersFor] = await Promise.all([
    prisma.softwareLicense.findMany({
      include: { department: true },
      orderBy: { softwareName: "asc" },
    }),
    loadSeatConsumers(),
  ]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const rows: ComplianceRow[] = licenses.map((lic) => {
    const usedSeats = consumersFor(lic.id, lic.seatSource).length;
    const totalSeats = lic.totalSeats;

    let complianceStatus: ComplianceRow["complianceStatus"];
    if (totalSeats == null) {
      complianceStatus = "untracked";
    } else if (usedSeats > totalSeats) {
      complianceStatus = "over-deployed";
    } else {
      complianceStatus = "compliant";
    }

    let expired = false;
    let daysToExpiry: number | null = null;
    if (lic.expiryDate) {
      const exp = new Date(lic.expiryDate);
      exp.setHours(0, 0, 0, 0);
      daysToExpiry = Math.ceil((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      expired = exp.getTime() < today.getTime();
    }

    return {
      id: lic.id,
      softwareName: lic.softwareName,
      licenseType: lic.licenseType,
      publisher: lic.publisher,
      version: lic.version,
      totalSeats,
      usedSeats,
      complianceStatus,
      expired,
      daysToExpiry,
      expiryDate: lic.expiryDate,
      purchasePrice: lic.purchasePrice != null ? Number(lic.purchasePrice) : null,
      department: lic.department ? { id: lic.department.id, name: lic.department.name } : null,
    };
  });

  const trackable = rows.filter((r) => r.complianceStatus !== "untracked");
  const compliantCount = rows.filter((r) => r.complianceStatus === "compliant").length;
  const overDeployedCount = rows.filter((r) => r.complianceStatus === "over-deployed").length;
  const expiredCount = rows.filter((r) => r.expired).length;
  const untrackedCount = rows.filter((r) => r.complianceStatus === "untracked").length;

  const totalSeatsOwned = rows.reduce((sum, r) => sum + (r.totalSeats ?? 0), 0);
  const totalSeatsUsed = rows.reduce((sum, r) => sum + r.usedSeats, 0);
  const totalSpend = rows.reduce((sum, r) => sum + (r.purchasePrice ?? 0), 0);

  const overallCompliancePct =
    trackable.length > 0 ? Math.round((compliantCount / trackable.length) * 100) : 100;

  const summary: ComplianceSummary = {
    totalLicenses: rows.length,
    compliantCount,
    overDeployedCount,
    expiredCount,
    untrackedCount,
    trackableCount: trackable.length,
    totalSeatsOwned,
    totalSeatsUsed,
    totalSpend,
    overallCompliancePct,
  };

  return (
    <div className="flex flex-col">
      <TopBar
        title="รายงาน Software Compliance"
        subtitle="สำหรับตรวจสอบ Software Audit / ISO 9001"
      />
      {/* หน้านี้ยังไม่ได้ย้ายมาใช้ <PageShell> — จัดระยะให้ตรงกับ p-4/md:p-6 ของ PageShell */}
      <div className="no-print px-4 pt-4 md:px-6"><SoftwareSubnav /></div>
      <ComplianceReport summary={summary} rows={rows} />
    </div>
  );
}
