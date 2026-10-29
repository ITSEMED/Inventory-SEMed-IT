import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { keepAttachmentPaths, signRowAttachments } from "@/lib/media";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { RealtimeRefresh } from "@/components/realtime/realtime-refresh";
import { PageShell } from "@/components/layout/page-shell";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { toBusinessHoursDto } from "@/lib/business-hours";
import { BusinessHoursProvider } from "@/components/business-hours-provider";
import { getOperator } from "@/lib/actions/_session";
import { IT_SUPPORT_STREAM_ID } from "@/lib/stream-config";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { RequestsInbox } from "./requests-inbox";
import { toRow } from "./row-mapper";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

// ครอบเฉพาะส่วนที่ไม่ผูกกับผู้ใช้คนใดคนหนึ่ง (cfg/staff/bh/requests/rows) — **ห้ามรวม getOperator()
// เข้ามาในนี้เด็ดขาด** operator.email ถูกใช้เป็น currentEmail ของตัวกรอง "งานของฉัน" ถ้า cache ค่านี้
// รวมกับข้อมูลอื่น ผู้ใช้คนที่ 2 เป็นต้นไปจะเห็น "ของฉัน" เป็นอีเมลของคนแรกที่ทำให้ cache ถูกสร้าง
// (บั๊กเดียวกับที่ /procurement ต้องระวังเรื่อง unread badge ต่อผู้ใช้) — revalidate สั้น 20 วิ
// (สั้นกว่าหน้ารายงาน เพราะเป็นกระดานปฏิบัติการที่เจ้าหน้าที่แก้สถานะกันตลอดวัน)
const getCachedItSupportRequests = unstable_cache(
  async () => {
    const [cfg, staff, bh, vendors] = await Promise.all([
      getTicketConfig(),
      prisma.appUser.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" }, select: { email: true, fullName: true, team: true, level: true } }),
      loadBusinessHours(),
      // ชื่อร้านสำหรับป็อปอัพเปิดใบซ่อม (ชนิดส่งซ่อมนอก/เคลม)
      prisma.vendor.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
    ]);

    // งานที่ยังค้าง = เอาหมด · งานที่จบแล้ว = เอาแค่ N วันล่าสุด (ตั้งค่าได้ที่ /settings/service-desk)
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
          { status: { in: ["new", "reviewing", "waiting_parts", "converted", "testing", "on_hold"] } },
          { status: "closed", createdAt: { gte: closedCutoff } },
        ],
      },
      include: { department: { select: { name: true } }, convertedTicket: { select: { ticketNo: true, status: true } }, stream: { select: { code: true, name: true, accent: true, slaResolveMinutes: true, slaRespondMinutes: true, slaDefaultMinutes: true } }, comments: { where: { authorEmail: null }, orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true, authorEmail: true } }, pauses: { select: { startedAt: true, endedAt: true }, orderBy: { startedAt: "asc" } } },
      orderBy: { createdAt: "desc" },
    });

    // SLA ตามความเร่งด่วน (ชม.) — คำนวณกำหนดเสร็จ + ธงเกินกำหนด ฝั่ง server (กัน hydration)
    // ค่าตั้งได้ที่ /settings/service-desk (ไม่เก็บลง DB → เปลี่ยนแล้วมีผลย้อนหลังกับทุกใบ)
    const now = Date.now();

    // ⚠️ ห้ามเซ็น signed URL ของรูปแนบไว้ตรงนี้ (ข้างใน unstable_cache) — โทเคนอายุแค่ 1 ชม. แต่ cache
    // เก็บค่าข้ามคำขอแบบ stale-while-revalidate พอบอร์ดไม่มีคนเปิดนานเกิน 1 ชม. คำขอแรกที่กลับมาเปิด
    // จะได้ URL ที่หมดอายุแล้ว = รูปแนบไม่ขึ้นโดยไม่มี error ให้เห็น (ดู keepAttachmentPaths ใน lib/media.ts)
    // → ให้แถวถือ "path" ไว้ก่อน แล้วไปเซ็นนอก cache ด้วย signRowAttachments()
    const attachmentPaths = keepAttachmentPaths(requests.flatMap((r) => r.attachments ?? []));

    // เส้นตาย SLA คิดด้วยนาฬิกาเวลาทำการชุดเดียวกับที่ KPI ใช้ (loadBusinessHours)
    const rows = requests.map((r) => toRow(r, cfg, now, attachmentPaths, bh.config));

    // ⚠️ ห้ามคืน `bh` ตรงๆ — BusinessHoursConfig.holidays เป็น Set<string> ซึ่ง unstable_cache
    // (Next Data Cache) serialize ไม่ได้ ตอน cache hit ค่าที่อ่านกลับมาจะกลายเป็น {} ว่างเปล่าแล้ว
    // toBusinessHoursDto()/addBusinessMinutes() พังทันที (พบจริงตอนทดสอบ 2569-09-09 — หน้าทำงานปกติ
    // แค่ตอน cache miss ครั้งแรก แล้วพังตอน cache hit ครั้งถัดไปภายใน TTL) แปลงเป็น DTO (array ธรรมดา)
    // ก่อนคืนค่าเสมอ
    const businessHoursDto = toBusinessHoursDto(bh.config);

    return { cfg, staff, now, rows, businessHoursDto, vendorNames: vendors.map((v) => v.name) };
  },
  ["it-support-requests"],
  { revalidate: 20, tags: [PAGE_CACHE_TAGS.serviceRequests] }
);

export default async function RepairRequestsPage() {
  const denied = await viewGate("repair:view");
  if (denied) return denied;
  const [{ cfg, staff, now, rows: cachedRows, businessHoursDto, vendorNames }, operator] = await Promise.all([
    getCachedItSupportRequests(),
    getOperator(),
  ]);
  // เซ็นรูปแนบนอก cache ทุกคำขอเสมอ (ดูคำเตือนด้านบน)
  const rows = await signRowAttachments(cachedRows);

  return (
    <PageShell title="คำร้องแจ้งปัญหา (แจ้งเข้ามาใหม่)"
      subtitle="รายการที่พนักงานแจ้งผ่านฟอร์ม · เฉพาะงาน IT support (HIS/CRM ดูที่เมนูของระบบนั้น)">
      <BusinessHoursProvider value={businessHoursDto}>
        <div className={nxFontVars}>
          <div className="nasx">
            <NxFx />
            <RealtimeRefresh topics={["repair-requests"]} />
            <RequestsInbox requests={rows} staff={staff} serverNow={now} labels={{ priority: cfg.priorityLabels, status: cfg.statusLabels }}
              currentEmail={operator.email} vendorNames={vendorNames} />
          </div>
        </div>
      </BusinessHoursProvider>
    </PageShell>
  );
}
