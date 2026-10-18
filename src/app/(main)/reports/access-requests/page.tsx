import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { AccessSubnav } from "@/components/layout/module-subnavs";
import { requireAuth, hasCap, getOperator } from "@/lib/actions/_session";
import { AccessRequestsReport, type AccessRequestReportRow } from "./access-requests-report";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";

export const dynamic = "force-dynamic";

export default async function AccessRequestsReportPage() {
  // เดิมหน้านี้ไม่มีการล็อกสิทธิ์เข้าดูเลย ใครล็อกอินได้ก็เห็นหมด — เพิ่ม capability เฉพาะ (2569-08-28)
  // เพราะหน้านี้ตั้งใจให้เป็นหน้า audit ที่เปิดดู PDF/ประวัติของทุกคนได้ ควรเป็นสิทธิ์ที่ควบคุมได้ตั้งใจ
  // เหมือนหน้าอ่อนไหวอื่น (matrix สิทธิ์, เปิดดูเลขบัตรประชาชน) ไม่ใช่แค่ "ล็อกอินผ่านก็เห็น"
  await requireAuth();
  const canAudit = await hasCap("access:audit");
  if (!canAudit) {
    return (
      <PageShell subnav={<AccessSubnav />} title="รายงานคำขอสิทธิ์ใช้งานระบบ" subtitle="สำหรับผู้ที่ได้รับสิทธิ์ตรวจสอบ (audit) เท่านั้น">
        <p className="text-sm text-muted-foreground">เฉพาะผู้ที่ได้รับสิทธิ์ตรวจสอบ (audit) เท่านั้น — ติดต่อผู้ดูแลระบบหากต้องใช้งานหน้านี้</p>
      </PageShell>
    );
  }

  const op = await getOperator();
  const [requests, departments] = await Promise.all([
    prisma.accessRequest.findMany({
      where: { deletedAt: null },
      include: {
        department: { select: { name: true } },
        systems: { include: { option: true } },
        steps: { select: { stepNo: true, decision: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.department.findMany({ orderBy: { name: "asc" } }),
  ]);

  const rows: AccessRequestReportRow[] = requests.map((r) => ({
    id: r.id,
    requestNo: r.requestNo,
    kind: r.kind,
    status: r.status,
    fullName: `${r.firstName} ${r.lastName}`.trim(),
    employeeId: r.employeeId,
    departmentId: r.departmentId,
    departmentName: r.department?.name ?? r.departmentName,
    jobTitle: r.jobTitle,
    systemNames: r.systems.map((s) => s.labelSnapshot).join(", "),
    createdAt: r.createdAt.toISOString(),
    submittedAt: r.submittedAt ? r.submittedAt.toISOString() : null,
    decidedAt: r.decidedAt ? r.decidedAt.toISOString() : null,
    completedAt: r.completedAt ? r.completedAt.toISOString() : null,
    stepsTotal: r.steps.length,
    stepsDone: r.steps.filter((s) => s.decision === "approved").length,
  }));

  const departmentOptions = departments.map((d) => ({ id: d.id, name: d.name }));

  return (
    <PageShell
      subnav={<AccessSubnav />}
      title="รายงานคำขอสิทธิ์ใช้งานระบบ"
      subtitle="ภาพรวม/แนวโน้มคำขอ-แก้ไข-ยกเลิกสิทธิ์ทั้งหมด + export สำหรับ audit — ปริ้นรวมทุกใบของแต่ละคนได้ที่นี่"
    >
      {/* ธีม nx — แบบที่ผู้ใช้เลือก: docs/mockups/access-report-nx-minimal-b.html */}
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <AccessRequestsReport rows={rows} departments={departmentOptions} preparedBy={op.name ? { name: op.name, jobTitle: op.jobTitle } : undefined} />
        </div>
      </div>
    </PageShell>
  );
}
