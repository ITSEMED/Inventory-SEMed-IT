import { prisma } from "@/lib/prisma";
import { getSignedUrls } from "@/lib/media";
import { PageShell } from "@/components/layout/page-shell";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { toBusinessHoursDto } from "@/lib/business-hours";
import { BusinessHoursProvider } from "@/components/business-hours-provider";
import { getOperator } from "@/lib/actions/_session";
import { IT_SUPPORT_STREAM_ID } from "@/lib/stream-config";
import { RequestsInbox } from "./requests-inbox";
import { toRow } from "./row-mapper";

export const dynamic = "force-dynamic";

export default async function RepairRequestsPage() {
  // cfg.retentionDays เป็นตัวเดียวที่ query requests ต้องใช้จริง (ทำ closedCutoff) — staff/operator
  // ไม่ผูกกับ cfg เลย เดิมรอ cfg คนเดียวก่อนทั้งที่ยิงคู่ขนานกับ cfg ได้ตั้งแต่แรก
  // (เลิก query vendor แล้ว — prop vendorNames ที่ส่งต่อไป RequestsInbox ไม่เคยถูกใช้เลยสักบรรทัด
  //  และเลิก query requestStream แล้ว — บอร์ดนี้เหลือ stream เดียวจึงไม่มีตัวกรองประเภทให้ตั้งค่าอีก)
  const [cfg, staff, operator, bh] = await Promise.all([
    getTicketConfig(),
    prisma.appUser.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" }, select: { email: true, fullName: true, team: true, level: true } }),
    getOperator(),
    loadBusinessHours(),
  ]);

  // งานที่ยังค้าง = เอาหมด · งานที่จบแล้ว = เอาแค่ N วันล่าสุด (ตั้งค่าได้ที่ /settings/ticket-system)
  // (ถ้าดึงทุกใบตั้งแต่เปิดระบบ ทั้ง query และการ sign รูปจะโตไม่มีเพดาน)
  const closedCutoff = new Date(Date.now() - cfg.retentionDays * 86400000);

  const requests = await prisma.repairRequest.findMany({
    where: {
      deletedAt: null,
      // ⚠️ บอร์ดนี้เป็นของทีม IT support เท่านั้นแล้วตั้งแต่ 2569-09-05 — คำร้อง HIS/CRM ย้ายไปมีบอร์ด
      // ของตัวเองที่ /his, /crm (เจ้าของคนละคนคนละระบบ) และมุมมองรวมทั้ง 3 อยู่ที่
      // /service-desk-overview เดิมทุก stream ปนกันในบอร์ดนี้แล้วให้กรองเอาเอง ซึ่งแปลว่าตัวเลขบนชิป
      // triage ของทีม IT ("ยังไม่มอบหมาย"/"เกินกำหนด") นับงานทีมอื่นเข้ามาด้วยตลอด
      streamId: IT_SUPPORT_STREAM_ID,
      OR: [
        // งานที่ยังไม่จบต้องเห็นเสมอ ไม่ว่าจะเก่าแค่ไหน — รวม "ส่งซ่อมอยู่" ด้วย
        // (เครื่องค้างที่ร้านเกิน retentionDays เป็นเรื่องที่ต้องเห็น ไม่ใช่เรื่องที่ควรหายไป)
        { status: { in: ["new", "reviewing", "waiting_parts", "converted", "on_hold"] } },
        { status: "closed", createdAt: { gte: closedCutoff } },
      ],
    },
    include: { department: { select: { name: true } }, convertedTicket: { select: { ticketNo: true, status: true } }, stream: { select: { code: true, name: true, accent: true, slaResolveMinutes: true, slaRespondMinutes: true, slaDefaultMinutes: true } }, comments: { where: { authorEmail: null }, orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true, authorEmail: true } }, pauses: { select: { startedAt: true, endedAt: true }, orderBy: { startedAt: "asc" } } },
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
    <PageShell title="คำร้องแจ้งปัญหา (แจ้งเข้ามาใหม่)"
      subtitle="รายการที่พนักงานแจ้งผ่านฟอร์ม · เฉพาะงาน IT support (HIS/CRM ดูที่เมนูของระบบนั้น)">
      <BusinessHoursProvider value={toBusinessHoursDto(bh.config)}>
        <RequestsInbox requests={rows} staff={staff} serverNow={now} labels={{ priority: cfg.priorityLabels, status: cfg.statusLabels }}
          currentEmail={operator.email} />
      </BusinessHoursProvider>
    </PageShell>
  );
}
