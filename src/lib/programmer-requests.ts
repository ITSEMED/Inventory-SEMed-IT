import "server-only";
import { prisma } from "@/lib/prisma";
import { getSignedUrls } from "@/lib/media";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { toRow, type RequestWithRelations } from "@/app/(main)/repairs/requests/row-mapper";
import type { Row } from "@/app/(main)/repairs/requests/shared";

/**
 * ตัวโหลดข้อมูลของบอร์ดโปรแกรมเมอร์ (/his, /crm) — คัดลอกโครง query จาก
 * repairs/requests/page.tsx มาเจาะจงทีละ stream (คนละหน้าเต็มรูปแบบตามที่ตกลงไว้ ไม่ใช่ตัวกรอง)
 * ใช้ toRow()/Row เดียวกับบอร์ด IT ทุกประการ — SLA/overdue ต้องคำนวณสูตรเดียวกันทั้งระบบเสมอ
 */
export async function loadProgrammerRequests(streamCode: "his" | "crm") {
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
  const signed = await getSignedUrls(requests.flatMap((r) => r.attachments ?? []));
  const rows: Row[] = requests.map((r) => toRow(r as RequestWithRelations, cfg, now, signed, bh.config));
  // คืน cfg/bh ออกไปด้วย — หน้ากระดาน (RequestsInbox) ต้องใช้ป้ายที่แอดมินตั้งเอง + นาฬิกาเวลาทำการ
  // ชุดเดียวกับบอร์ด IT ไม่ใช่ค่า default ของโค้ด
  return { rows, now, cfg, bh };
}
