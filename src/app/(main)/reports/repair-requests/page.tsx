import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { getTicketConfig } from "@/lib/ticket-config";
import { IT_SUPPORT_STREAM_ID } from "@/lib/stream-config";
import { RepairRequestsReport } from "./repair-requests-report";

export const dynamic = "force-dynamic";

export default async function RepairRequestsReportPage() {
  const [requests, departments, cfg] = await Promise.all([
    // รายงาน ISO ของฝ่าย IT support โดยเฉพาะ — คำร้อง HIS/CRM (เฟส 2) จะปนตัวเลขถ้าไม่กรอง
    prisma.repairRequest.findMany({
      where: { deletedAt: null, streamId: IT_SUPPORT_STREAM_ID },
      include: { department: true, convertedTicket: { select: { outcome: true } } },
      orderBy: { createdAt: "desc" },
      // รายงานนี้ตั้งใจให้เห็นคำร้องทั้งหมดเพื่อกรอง/วิเคราะห์เอง (ไม่มีตัวกรองช่วงเวลาบังคับ) แต่เดิม
      // ไม่มีเพดานเลย — ใส่ไว้กันตารางคำร้องโตจนหน้ารายงานหนักเกินจะเปิดได้ ไม่กระทบการใช้งานจริงตอนนี้
      take: 2000,
    }),
    prisma.department.findMany({ orderBy: { name: "asc" } }),
    getTicketConfig(),
  ]);

  const rows = requests.map((r) => ({
    id: r.id,
    requestNo: r.requestNo,
    reporterName: r.reporterName,
    reporterPhone: r.reporterPhone,
    departmentId: r.departmentId,
    departmentName: r.department?.name ?? null,
    problemTypes: r.problemTypes,
    description: r.description,
    incidentDate: r.incidentDate ? r.incidentDate.toISOString() : null,
    location: r.location,
    priority: r.priority,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
    closedAt: r.closedAt ? r.closedAt.toISOString() : null,
    outcome: r.convertedTicket?.outcome ?? null,
  }));

  const departmentOptions = departments.map((d) => ({ id: d.id, name: d.name }));

  return (
    <PageShell
      title="รายงานคำร้องแจ้งปัญหา"
      subtitle="Filter แผนก / ประเภท / วันที่ + สรุปรายสัปดาห์ รายเดือน รายปี"
      // ระยะห่างเดิมของหน้านี้ต่างจากมาตรฐาน (space-y-4) — คงไว้ก่อนเพื่อไม่ให้หน้าตาเปลี่ยนพร้อมการกวาด
      className="space-y-6 p-4 md:p-6"
    >
      <BackLink href="/reports" label="กลับหน้าศูนย์รายงาน" className="w-fit" />
      <RepairRequestsReport
        requests={rows}
        departments={departmentOptions}
        statusLabels={cfg.statusLabels}
        priorityLabels={cfg.priorityLabels}
      />
    </PageShell>
  );
}
