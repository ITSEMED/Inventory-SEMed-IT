import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { AccessSubnav } from "@/components/layout/module-subnavs";
import { requireAuth } from "@/lib/actions/_session";
import { AccessRequestsTable, type AccessRequestRow } from "./access-requests-table";

export const dynamic = "force-dynamic";

export default async function AccessRequestsPage() {
  await requireAuth();

  const requests = await prisma.accessRequest.findMany({
    where: { deletedAt: null },
    include: {
      department: { select: { name: true } },
      steps: { select: { stepNo: true, decision: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 300,
  });

  const rows: AccessRequestRow[] = requests.map((r) => ({
    id: r.id,
    requestNo: r.requestNo,
    kind: r.kind,
    status: r.status,
    fullName: `${r.firstName} ${r.lastName}`,
    departmentName: r.department?.name ?? r.departmentName,
    createdAt: r.createdAt.toISOString(),
    stepsTotal: r.steps.length,
    stepsDone: r.steps.filter((s) => s.decision === "approved").length,
  }));

  return (
    <PageShell subnav={<AccessSubnav />} title="คำขอสิทธิ์ใช้งานระบบ" subtitle="ขอ/แก้ไข/ยกเลิกสิทธิ์การใช้งานระบบสารสนเทศและแอปพลิเคชัน (FM-IT-01 / FM-IT-09 / FM-IT-10)">
      <AccessRequestsTable rows={rows} />
    </PageShell>
  );
}
