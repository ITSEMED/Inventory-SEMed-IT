import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { AccessSubnav } from "@/components/layout/module-subnavs";
import { requireAuth } from "@/lib/actions/_session";
import { AccessRequestsTable, type AccessRequestRow } from "./access-requests-table";
import { AccessRequestStatsCards } from "@/components/access-requests/access-request-stats-cards";

export const dynamic = "force-dynamic";

export default async function AccessRequestsPage() {
  await requireAuth();

  // groupBy แยกจาก findMany ด้านล่าง (ที่ take:300) เพราะการ์ดสรุปต้องนับจากข้อมูลทั้งหมด
  // ไม่ใช่แค่ 300 รายการล่าสุดที่โชว์ในตาราง ไม่งั้นตัวเลขการ์ดกับความจริงเพี้ยนกันได้เมื่อคำขอเกิน 300 ใบ
  const [requests, statusCounts] = await Promise.all([
    prisma.accessRequest.findMany({
      where: { deletedAt: null },
      include: {
        department: { select: { name: true } },
        steps: { select: { stepNo: true, decision: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 300,
    }),
    prisma.accessRequest.groupBy({
      by: ["status"],
      where: { deletedAt: null },
      _count: true,
    }),
  ]);

  const countOf = (status: string) => statusCounts.find((s) => s.status === status)?._count ?? 0;
  const stats = {
    pending: countOf("pending"),
    provisioning: countOf("provisioning"),
    completed: countOf("completed"),
    rejectedOrCancelled: countOf("rejected") + countOf("cancelled"),
  };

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
      <AccessRequestStatsCards stats={stats} />
      <AccessRequestsTable rows={rows} />
    </PageShell>
  );
}
