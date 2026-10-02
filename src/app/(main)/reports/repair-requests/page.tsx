import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { IT_SUPPORT_STREAM_ID } from "@/lib/stream-config";
import { loadStreamSlaMinutes } from "@/lib/service-desk-report";
import { getOperator } from "@/lib/actions/_session";
import { RepairRequestsReport } from "./repair-requests-report";

export const dynamic = "force-dynamic";

export default async function RepairRequestsReportPage() {
  const [requests, departments, cfg, bh, operator] = await Promise.all([
    // รายงาน ISO ของฝ่าย IT support โดยเฉพาะ — คำร้อง HIS/CRM (เฟส 2) จะปนตัวเลขถ้าไม่กรอง
    prisma.repairRequest.findMany({
      where: { deletedAt: null, streamId: IT_SUPPORT_STREAM_ID },
      include: {
        department: true,
        convertedTicket: { select: { outcome: true, createdAt: true } },
        pauses: { select: { startedAt: true, endedAt: true } },
      },
      orderBy: { createdAt: "desc" },
      // รายงานนี้ตั้งใจให้เห็นคำร้องทั้งหมดเพื่อกรอง/วิเคราะห์เอง (ไม่มีตัวกรองช่วงเวลาบังคับ) แต่เดิม
      // ไม่มีเพดานเลย — ใส่ไว้กันตารางคำร้องโตจนหน้ารายงานหนักเกินจะเปิดได้ ไม่กระทบการใช้งานจริงตอนนี้
      take: 2000,
    }),
    prisma.department.findMany({ orderBy: { name: "asc" } }),
    getTicketConfig(),
    loadBusinessHours(),
    getOperator(),
  ]);
  // เส้นตายแก้เสร็จต่อ stream (นาที) ตัวเดียวกับที่ /kpi (M2) ใช้ — ต้องรอ cfg ก่อน (mergeStreamSla
  // ใช้ cfg เป็นค่ากลางที่สืบทอด)
  const streamSla = await loadStreamSlaMinutes(cfg);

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
    // เวลาที่ออกจากมือ IT ไปอยู่ที่ร้าน — นาฬิกา SLA หยุดถาวรตั้งแต่จุดนี้ (ตัวเดียวกับ handedOffAt
    // ของ kpi/compute.ts — ดูคอมเมนต์เต็มที่ src/lib/kpi/load.ts)
    handedOffAt: r.convertedTicketId && r.convertedTicket ? r.convertedTicket.createdAt.toISOString() : null,
    pauses: r.pauses.map((p) => ({ startedAt: p.startedAt.toISOString(), endedAt: p.endedAt ? p.endedAt.toISOString() : null })),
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
        businessHoursConfig={bh.config}
        slaMinutes={cfg.slaResolveMinutes}
        slaDefaultMinutes={cfg.slaDefaultMinutes}
        streamResolveMinutes={streamSla.streamResolveMinutes["it_support"] ?? {}}
        preparedBy={operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined}
      />
    </PageShell>
  );
}
