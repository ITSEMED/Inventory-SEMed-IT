import { prisma } from "@/lib/prisma";
import { getSignedUrls } from "@/lib/media";
import { TopBar } from "@/components/layout/topbar";
import { BackButton } from "@/components/assets/back-button";
import { getTicketConfig } from "@/lib/ticket-config";
import { getOperator } from "@/lib/actions/_session";
import { RequestsInbox } from "./requests-inbox";
import { toRow } from "./row-mapper";

export const dynamic = "force-dynamic";

export default async function RepairRequestsPage() {
  const cfg = await getTicketConfig();

  // งานที่ยังค้าง = เอาหมด · งานที่จบแล้ว = เอาแค่ N วันล่าสุด (ตั้งค่าได้ที่ /settings/ticket-system)
  // (ถ้าดึงทุกใบตั้งแต่เปิดระบบ ทั้ง query และการ sign รูปจะโตไม่มีเพดาน)
  const closedCutoff = new Date(Date.now() - cfg.retentionDays * 86400000);

  const [requests, staff, vendors, operator] = await Promise.all([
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
    prisma.appUser.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" }, select: { email: true, fullName: true, team: true, level: true } }),
    prisma.vendor.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
    getOperator(),
  ]);

  // SLA ตามความเร่งด่วน (ชม.) — คำนวณกำหนดเสร็จ + ธงเกินกำหนด ฝั่ง server (กัน hydration)
  // ค่าตั้งได้ที่ /settings/ticket-system (ไม่เก็บลง DB → เปลี่ยนแล้วมีผลย้อนหลังกับทุกใบ)
  const now = Date.now();

  // sign รูปแนบทั้งหน้าในครั้งเดียว — เดิมยิง Supabase Storage 1 ครั้งต่อ 1 รูป
  const signed = await getSignedUrls(requests.flatMap((r) => r.attachments ?? []));

  const rows = requests.map((r) => toRow(r, cfg, now, signed));

  return (
    <div className="flex flex-col">
      <TopBar title="คำร้องแจ้งปัญหา (แจ้งเข้ามาใหม่)" subtitle="รายการที่พนักงานแจ้งผ่านฟอร์ม · Ticket Support" />
      <div className="flex-1 space-y-4 p-6">
        <BackButton fallback="/dashboard" label="กลับหน้า Dashboard" />
        <RequestsInbox requests={rows} staff={staff} serverNow={now} labels={{ priority: cfg.priorityLabels, status: cfg.statusLabels }}
          vendorNames={vendors.map((v) => v.name)} currentEmail={operator.email} />
      </div>
    </div>
  );
}
