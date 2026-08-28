import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { AccessRequestsReport, type AccessRequestReportRow } from "./access-requests-report";

export const dynamic = "force-dynamic";

export default async function AccessRequestsReportPage() {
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
      title="รายงานคำขอสิทธิ์ใช้งานระบบ"
      subtitle="ภาพรวม/แนวโน้มคำขอ-แก้ไข-ยกเลิกสิทธิ์ทั้งหมด + export สำหรับ audit — ปริ้นรวมทุกใบของแต่ละคนได้ที่นี่"
      className="space-y-6 p-4 md:p-6"
    >
      <BackLink href="/reports" label="กลับหน้าศูนย์รายงาน" className="w-fit" />
      <AccessRequestsReport rows={rows} departments={departmentOptions} />
    </PageShell>
  );
}
