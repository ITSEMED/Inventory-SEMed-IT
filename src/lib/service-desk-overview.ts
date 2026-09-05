import "server-only";
import { prisma } from "@/lib/prisma";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { addBusinessHours } from "@/lib/business-hours";

export type StreamStat = {
  code: string;
  name: string;
  href: string;
  /** งานที่ยังไม่จบ (ทุกสถานะยกเว้น closed/on_hold — รวม "รอทดสอบ"/"ส่งซ่อมอยู่" ด้วย) */
  open: number;
  /** เกินกำหนดจริง (คิดจาก SLA แก้ไขเสร็จ เหมือนบอร์ดปฏิบัติการ) — ไม่นับงานที่หยุดนาฬิกาแล้ว (converted/testing) */
  overdue: number;
  unassigned: number;
};

const STREAM_HREF: Record<string, string> = { it_support: "/repairs/requests", his: "/his", crm: "/crm" };
// นาฬิกา SLA หยุดตอนนี้เหมือนกันทั้ง 2 ฝั่ง (converted ของ IT / testing ของโปรแกรมเมอร์) — งานส่งมอบ
// แล้วรอฝ่ายอื่นยืนยัน ไม่ใช่ความล่าช้าของทีมที่ดูแล stream นั้นอีกต่อไป
const CLOCK_STOPPED_STATUSES = new Set(["closed", "on_hold", "converted", "testing"]);

/**
 * มุมมองรวมสำหรับ IT/ผู้จัดการ (/service-desk-overview) — สรุปนับต่อ stream เท่านั้น ไม่ใช่กระดาน
 * ปฏิบัติการ (ดู CLAUDE.md "แยกหน้า HIS/CRM") ตั้งใจให้เบา: ดึงแค่ฟิลด์ที่ต้องใช้นับ ไม่ toRow()/
 * sign รูปแนบเหมือนบอร์ดจริง เพราะหน้านี้ไม่แสดงการ์ดทีละใบเลย
 */
export async function loadServiceDeskOverview(): Promise<StreamStat[]> {
  const [cfg, bh, streams] = await Promise.all([
    getTicketConfig(),
    loadBusinessHours(),
    prisma.requestStream.findMany({ where: { deletedAt: null, active: true }, orderBy: { sortOrder: "asc" }, select: { code: true, name: true } }),
  ]);

  const rows = await prisma.repairRequest.findMany({
    where: { deletedAt: null, status: { notIn: ["closed", "on_hold"] } },
    select: { streamId: true, status: true, priority: true, createdAt: true, assignedToEmail: true, stream: { select: { code: true } } },
  });

  const now = Date.now();
  const stats = new Map<string, StreamStat>();
  for (const s of streams) {
    stats.set(s.code, { code: s.code, name: s.name, href: STREAM_HREF[s.code] ?? "/repairs/requests", open: 0, overdue: 0, unassigned: 0 });
  }

  for (const r of rows) {
    const stat = stats.get(r.stream.code);
    if (!stat) continue; // stream ที่ถูกปิดใช้งานไปแล้วระหว่างทาง — ไม่นับ (ไม่มีหน้าให้กดไปดูต่อ)
    stat.open++;
    if (!r.assignedToEmail) stat.unassigned++;
    if (!CLOCK_STOPPED_STATUSES.has(r.status)) {
      const hours = cfg.slaHours[r.priority as keyof typeof cfg.slaHours] ?? cfg.slaDefault;
      const dueMs = addBusinessHours(r.createdAt, hours, bh.config).getTime();
      if (now > dueMs) stat.overdue++;
    }
  }

  return [...stats.values()];
}
