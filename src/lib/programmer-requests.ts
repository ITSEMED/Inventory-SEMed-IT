import "server-only";
import type { ProgrammerStreamCode } from "@/lib/programmer-workflow";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { keepAttachmentPaths, signRowAttachments } from "@/lib/media";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { toBusinessHoursDto } from "@/lib/business-hours";
import { toRow, type RequestWithRelations } from "@/app/(main)/repairs/requests/row-mapper";
import type { Row } from "@/app/(main)/repairs/requests/shared";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";

/**
 * ตัวโหลดข้อมูลของบอร์ดโปรแกรมเมอร์ (/his, /crm) — คัดลอกโครง query จาก
 * repairs/requests/page.tsx มาเจาะจงทีละ stream (คนละหน้าเต็มรูปแบบตามที่ตกลงไว้ ไม่ใช่ตัวกรอง)
 * ใช้ toRow()/Row เดียวกับบอร์ด IT ทุกประการ — SLA/overdue ต้องคำนวณสูตรเดียวกันทั้งระบบเสมอ
 *
 * ไม่มีการกรองตามผู้ใช้ (ทุกคนเห็นบอร์ดเดียวกัน) — ครอบด้วย unstable_cache แยกต่อ stream โดยอัตโนมัติ
 * (Next ใช้ argument จริงเป็นส่วนหนึ่งของ cache key) revalidate สั้น 20 วิ เท่ากับ /repairs/requests
 * (กระดานปฏิบัติการเหมือนกัน) + updateTag(PAGE_CACHE_TAGS.serviceRequests) จาก revalidateRequestPaths()
 * ใน actions/repair-requests.ts (แท็กเดียวกับ /repairs/requests เพราะ action ไม่รู้ล่วงหน้าว่าคำร้อง
 * ที่แก้เป็นของ stream ไหน)
 *
 * ⚠️ ห้ามเซ็น signed URL ของรูปแนบไว้ข้างในนี้ — เซ็นนอก cache ที่ loadProgrammerRequests() ด้านล่าง
 */
const getCachedProgrammerRequests = unstable_cache(
  async (streamCode: ProgrammerStreamCode) => {
  const [cfg, bh] = await Promise.all([getTicketConfig(), loadBusinessHours()]);
  const closedCutoff = new Date(Date.now() - cfg.retentionDays * 86400000);

  const requests = await prisma.repairRequest.findMany({
    where: {
      deletedAt: null,
      stream: { code: streamCode },
      OR: [
        // งานที่ยังไม่จบต้องเห็นเสมอ ไม่ว่าจะเก่าแค่ไหน — ใช้ notIn "closed"/"on_hold" (เลิกใช้) แทน
        // whitelist สถานะเปิดทีละตัว เพราะ "รอทดสอบ" ก็ยังถือว่า "ยังไม่จบงาน" (แค่ไม่นับ SLA แล้ว
        // ดู PROGRAMMER_OPENISH_STATUSES ใน programmer-workflow.ts)
        { status: { notIn: ["closed", "on_hold"] } },
        { status: "closed", createdAt: { gte: closedCutoff } },
      ],
    },
    include: {
      department: { select: { name: true } },
      convertedTicket: { select: { ticketNo: true, status: true } },
      stream: { select: { code: true, name: true, accent: true, slaResolveMinutes: true, slaRespondMinutes: true, slaDefaultMinutes: true } }, comments: { where: { authorEmail: null }, orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true, authorEmail: true } }, pauses: { select: { startedAt: true, endedAt: true }, orderBy: { startedAt: "asc" } },
    },
    orderBy: { createdAt: "desc" },
  });

  const now = Date.now();
  // ให้แถวถือ "path" ของรูปแนบไว้ก่อน แล้วไปเซ็นนอก cache (ดู keepAttachmentPaths ใน lib/media.ts)
  const attachmentPaths = keepAttachmentPaths(requests.flatMap((r) => r.attachments ?? []));
  const rows: Row[] = requests.map((r) => toRow(r as RequestWithRelations, cfg, now, attachmentPaths, bh.config));
    // คืน cfg ออกไปด้วย — หน้ากระดาน (RequestsInbox) ต้องใช้ป้ายที่แอดมินตั้งเอง
    // ⚠️ ห้ามคืน `bh` ตรงๆ — BusinessHoursConfig.holidays เป็น Set<string> ซึ่ง unstable_cache
    // serialize ไม่ได้ (ค่าที่อ่านกลับมาตอน cache hit จะกลายเป็น {} ว่างเปล่าแล้วพังตอนใช้งาน — พบจริง
    // ตอนทดสอบ 2569-09-09 กับหน้า /repairs/requests ที่มีบั๊กเดียวกัน) แปลงเป็น DTO ก่อนคืนค่าเสมอ
    const businessHoursDto = toBusinessHoursDto(bh.config);
    return { rows, now, cfg, businessHoursDto };
  },
  ["programmer-requests"],
  { revalidate: 20, tags: [PAGE_CACHE_TAGS.serviceRequests] }
);

/**
 * เวอร์ชันที่หน้าเว็บเรียกจริง — เซ็น signed URL ของรูปแนบ "นอก cache" ทุกคำขอเสมอ
 *
 * ⚠️ signed URL อายุแค่ 1 ชม. (TTL ใน lib/media.ts) แต่ unstable_cache เก็บค่าที่เซ็นแล้วข้ามคำขอ/
 * ข้าม deployment แบบ stale-while-revalidate — เซ็นไว้ข้างในแล้วพอบอร์ดไม่มีคนเปิดนานเกิน 1 ชม.
 * คำขอแรกที่กลับมาเปิดจะได้โทเคนที่หมดอายุแล้ว รูปแนบจึงไม่ขึ้นโดยไม่มี error ให้เห็น
 * (บั๊กจริงที่เจอบนหน้า /vendors 2569-09-17)
 */
export async function loadProgrammerRequests(streamCode: ProgrammerStreamCode) {
  const { rows: cachedRows, now, cfg, businessHoursDto } = await getCachedProgrammerRequests(streamCode);
  return { rows: await signRowAttachments(cachedRows), now, cfg, businessHoursDto };
}
