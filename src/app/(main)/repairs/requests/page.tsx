import { prisma } from "@/lib/prisma";
import { getSignedUrl } from "@/lib/media";
import { TopBar } from "@/components/layout/topbar";
import { RequestsInbox } from "./requests-inbox";

export const dynamic = "force-dynamic";

export default async function RepairRequestsPage() {
  const [requests, staff] = await Promise.all([
    prisma.repairRequest.findMany({
      include: { department: { select: { name: true } }, convertedTicket: { select: { ticketNo: true, status: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.appUser.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" }, select: { email: true, fullName: true } }),
  ]);

  // SLA ตามความเร่งด่วน (ชม.) — คำนวณกำหนดเสร็จ + ธงเกินกำหนด ฝั่ง server (กัน hydration)
  const SLA_HOURS: Record<string, number> = { high: 4, medium: 24, low: 72 };
  const now = Date.now();
  const OPEN = new Set(["new", "reviewing", "on_hold"]);

  const rows = await Promise.all(requests.map(async (r) => {
    const dueMs = r.createdAt.getTime() + (SLA_HOURS[r.priority] ?? 24) * 3600 * 1000;
    return {
      id: r.id,
      requestNo: r.requestNo,
      reporterName: [r.reporterName, r.reporterSurname].filter(Boolean).join(" "),
      reporterPhone: r.reporterPhone,
      departmentName: r.department?.name ?? null,
      location: r.location,
      problemTypes: r.problemTypes,
      description: r.description,
      priority: r.priority,
      status: r.status,
      incidentDate: r.incidentDate ? r.incidentDate.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
      dueDate: new Date(dueMs).toISOString(),
      overdue: OPEN.has(r.status) && now > dueMs,
      assignedToEmail: r.assignedToEmail,
      resolutionNote: r.resolutionNote,
      extraData: (r.extraData as Record<string, { label: string; value: unknown }> | null) ?? null,
      attachments: await Promise.all((r.attachments ?? []).map((p) => getSignedUrl(p))),
      convertedTicket: r.convertedTicket ? { ticketNo: r.convertedTicket.ticketNo, status: r.convertedTicket.status } : null,
    };
  }));

  return (
    <div className="flex flex-col">
      <TopBar title="คำร้องแจ้งปัญหา (แจ้งเข้ามาใหม่)" subtitle="รายการที่พนักงานแจ้งผ่านฟอร์ม · Ticket Support" />
      <div className="flex-1 p-6">
        <RequestsInbox requests={rows} staff={staff} />
      </div>
    </div>
  );
}
