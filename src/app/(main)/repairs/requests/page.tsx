import { prisma } from "@/lib/prisma";
import { getSignedUrls } from "@/lib/media";
import { TopBar } from "@/components/layout/topbar";
import { getTicketConfig } from "@/lib/ticket-config";
import { RequestsInbox } from "./requests-inbox";

export const dynamic = "force-dynamic";

export default async function RepairRequestsPage() {
  const cfg = await getTicketConfig();

  // งานที่ยังค้าง = เอาหมด · งานที่จบแล้ว = เอาแค่ N วันล่าสุด (ตั้งค่าได้ที่ /settings/ticket-system)
  // (ถ้าดึงทุกใบตั้งแต่เปิดระบบ ทั้ง query และการ sign รูปจะโตไม่มีเพดาน)
  const closedCutoff = new Date(Date.now() - cfg.retentionDays * 86400000);

  const [requests, staff, vendors] = await Promise.all([
    prisma.repairRequest.findMany({
      where: {
        deletedAt: null,
        OR: [
          { status: { in: ["new", "reviewing", "on_hold"] } },
          { status: { in: ["converted", "closed"] }, createdAt: { gte: closedCutoff } },
        ],
      },
      include: { department: { select: { name: true } }, convertedTicket: { select: { ticketNo: true, status: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.appUser.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" }, select: { email: true, fullName: true } }),
    prisma.vendor.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
  ]);
  const vendorNames = vendors.map((v) => v.name);

  // SLA ตามความเร่งด่วน (ชม.) — คำนวณกำหนดเสร็จ + ธงเกินกำหนด ฝั่ง server (กัน hydration)
  // ค่าตั้งได้ที่ /settings/ticket-system (ไม่เก็บลง DB → เปลี่ยนแล้วมีผลย้อนหลังกับทุกใบ)
  const SLA_HOURS: Record<string, number> = cfg.slaHours;
  const now = Date.now();
  const OPEN = new Set(["new", "reviewing", "on_hold"]);

  // sign รูปแนบทั้งหน้าในครั้งเดียว — เดิมยิง Supabase Storage 1 ครั้งต่อ 1 รูป
  const signed = await getSignedUrls(requests.flatMap((r) => r.attachments ?? []));

  const rows = requests.map((r) => {
    const dueMs = r.createdAt.getTime() + (SLA_HOURS[r.priority] ?? cfg.slaDefault) * 3600 * 1000;
    return {
      id: r.id,
      requestNo: r.requestNo,
      trackToken: r.trackToken,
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
      attachments: (r.attachments ?? []).map((p) => signed[p] ?? null),
      convertedTicketId: r.convertedTicketId,
      convertedTicket: r.convertedTicket ? { ticketNo: r.convertedTicket.ticketNo, status: r.convertedTicket.status } : null,
    };
  });

  return (
    <div className="flex flex-col">
      <TopBar title="คำร้องแจ้งปัญหา (แจ้งเข้ามาใหม่)" subtitle="รายการที่พนักงานแจ้งผ่านฟอร์ม · Ticket Support" />
      <div className="flex-1 p-6">
        <RequestsInbox requests={rows} staff={staff} vendorNames={vendorNames} serverNow={now} labels={{ priority: cfg.priorityLabels, status: cfg.statusLabels }} />
      </div>
    </div>
  );
}
