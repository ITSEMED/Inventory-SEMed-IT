import { prisma } from "@/lib/prisma";
import { getSignedUrls } from "@/lib/media";
import { PageShell } from "@/components/layout/page-shell";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { toBusinessHoursDto } from "@/lib/business-hours";
import { BusinessHoursProvider } from "@/components/business-hours-provider";
import { getOperator } from "@/lib/actions/_session";
import { RequestsInbox } from "./requests-inbox";
import { toRow } from "./row-mapper";

export const dynamic = "force-dynamic";

export default async function RepairRequestsPage() {
  // cfg.retentionDays เป็นตัวเดียวที่ query requests ต้องใช้จริง (ทำ closedCutoff) — staff/vendors/
  // operator ไม่ผูกกับ cfg เลย เดิมรอ cfg คนเดียวก่อนทั้งที่ยิงคู่ขนานกับ cfg ได้ตั้งแต่แรก
  const [cfg, staff, vendors, operator, bh] = await Promise.all([
    getTicketConfig(),
    prisma.appUser.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" }, select: { email: true, fullName: true, team: true, level: true } }),
    prisma.vendor.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
    getOperator(),
    loadBusinessHours(),
  ]);

  // งานที่ยังค้าง = เอาหมด · งานที่จบแล้ว = เอาแค่ N วันล่าสุด (ตั้งค่าได้ที่ /settings/ticket-system)
  // (ถ้าดึงทุกใบตั้งแต่เปิดระบบ ทั้ง query และการ sign รูปจะโตไม่มีเพดาน)
  const closedCutoff = new Date(Date.now() - cfg.retentionDays * 86400000);

  const requests = await prisma.repairRequest.findMany({
    where: {
      deletedAt: null,
      OR: [
        // งานที่ยังไม่จบต้องเห็นเสมอ ไม่ว่าจะเก่าแค่ไหน — รวม "ส่งซ่อมอยู่" ด้วย
        // (เครื่องค้างที่ร้านเกิน retentionDays เป็นเรื่องที่ต้องเห็น ไม่ใช่เรื่องที่ควรหายไป)
        { status: { in: ["new", "reviewing", "waiting_parts", "converted", "on_hold"] } },
        { status: "closed", createdAt: { gte: closedCutoff } },
      ],
    },
    include: { department: { select: { name: true } }, convertedTicket: { select: { ticketNo: true, status: true } }, stream: { select: { code: true, name: true, accent: true } } },
    orderBy: { createdAt: "desc" },
  });

  // SLA ตามความเร่งด่วน (ชม.) — คำนวณกำหนดเสร็จ + ธงเกินกำหนด ฝั่ง server (กัน hydration)
  // ค่าตั้งได้ที่ /settings/ticket-system (ไม่เก็บลง DB → เปลี่ยนแล้วมีผลย้อนหลังกับทุกใบ)
  const now = Date.now();

  // sign รูปแนบทั้งหน้าในครั้งเดียว — เดิมยิง Supabase Storage 1 ครั้งต่อ 1 รูป
  const signed = await getSignedUrls(requests.flatMap((r) => r.attachments ?? []));

  // เส้นตาย SLA คิดด้วยนาฬิกาเวลาทำการชุดเดียวกับที่ KPI ใช้ (loadBusinessHours)
  const rows = requests.map((r) => toRow(r, cfg, now, signed, bh.config));

  return (
    <PageShell title="คำร้องแจ้งปัญหา (แจ้งเข้ามาใหม่)" subtitle="รายการที่พนักงานแจ้งผ่านฟอร์ม · Ticket Support">
      <BusinessHoursProvider value={toBusinessHoursDto(bh.config)}>
        <RequestsInbox requests={rows} staff={staff} serverNow={now} labels={{ priority: cfg.priorityLabels, status: cfg.statusLabels }}
          vendorNames={vendors.map((v) => v.name)} currentEmail={operator.email} />
      </BusinessHoursProvider>
    </PageShell>
  );
}
