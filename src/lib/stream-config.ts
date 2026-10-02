import "server-only";
import { prisma } from "@/lib/prisma";
import type { TicketConfig } from "@/lib/ticket-config";
import { mergeStreamSla, type StreamSla } from "@/lib/stream-sla";

/**
 * ค่า SLA ต่อ RequestStream — layer เสริมบน getTicketConfig() ไม่ใช่ตัวแทน
 *
 * ค่ากลาง (AppSetting `ticket_sla_*_min` ผ่าน getTicketConfig()) และคอลัมน์ SLA ของ RequestStream เป็น
 * "นาที" เหมือนกันหมด · null ทั้งก้อน = สืบทอดค่ากลางทั้งหมด
 *
 * ไฟล์นี้เป็นแค่ชั้นสืบทอดค่าเพิ่มเติมบน getTicketConfig() — หน้า /settings/service-desk (แท็บ SLA) อ่าน/เขียน
 * คีย์ของค่ากลางตรง ๆ จึงอย่าแตะ getTicketConfig()/TICKET_CONFIG_KEYS/parseTicketConfig จากที่นี่
 */

/** id ของ stream ระบบ "it_support" — seed ด้วย id ตายตัวใน migration 20260904090000 (ลบไม่ได้ isSystem)
 *  ใช้เป็นค่าคงที่ตรงๆ ในจุดที่ต้องกรอง "เฉพาะงาน IT" แบบเบา (alert pulse/dashboard count) แทนการ
 *  query หา code="it_support" ทุกครั้ง — ห้ามใช้เลขอื่นแทน ผูกกับ DEFAULT 1 ของ repair_requests.stream_id */
export const IT_SUPPORT_STREAM_ID = 1;

// สูตร "null = สืบทอดค่ากลาง" ย้ายไป src/lib/stream-sla.ts แล้ว (ไฟล์บริสุทธิ์ ไม่มี "server-only")
// เพราะ row-mapper.ts ของกระดานต้องใช้ตัวเดียวกับ KPI — re-export ไว้ให้ผู้เรียกเดิมไม่ต้องแก้
export { mergeStreamSla, slaMinutesFor, type Priority, type StreamSla } from "@/lib/stream-sla";

export type RequestStreamRow = {
  id: number;
  code: string;
  name: string;
  prefix: string;
  accent: string;
  defaultAssigneeEmail: string | null;
  backupAssigneeEmail: string | null;
  collectRating: boolean;
  active: boolean;
  isSystem: boolean;
  sortOrder: number;
};

export type RequestStreamWithSla = RequestStreamRow & { sla: StreamSla };

/** stream ทั้งหมด (รวมที่ปิดใช้งาน) พร้อม SLA ที่ merge กับค่ากลางแล้ว — ใช้ทั้งหน้าตั้งค่า/กระดาน/KPI */
export async function getRequestStreams(base: Pick<TicketConfig, "slaResolveMinutes" | "slaDefaultMinutes" | "slaRespondMinutes">): Promise<RequestStreamWithSla[]> {
  const rows = await prisma.requestStream.findMany({
    where: { deletedAt: null },
    orderBy: { sortOrder: "asc" },
  });
  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    prefix: r.prefix,
    accent: r.accent,
    defaultAssigneeEmail: r.defaultAssigneeEmail,
    backupAssigneeEmail: r.backupAssigneeEmail,
    collectRating: r.collectRating,
    active: r.active,
    isSystem: r.isSystem,
    sortOrder: r.sortOrder,
    sla: mergeStreamSla(r, base),
  }));
}

/** stream เดียวจาก code — ใช้ตอนรับคำร้องเข้า (route.ts) ที่รู้ code จาก querystring/ฟอร์มอยู่แล้ว */
export async function getRequestStreamByCode(code: string): Promise<RequestStreamRow | null> {
  const r = await prisma.requestStream.findFirst({ where: { code, deletedAt: null } });
  if (!r) return null;
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    prefix: r.prefix,
    accent: r.accent,
    defaultAssigneeEmail: r.defaultAssigneeEmail,
    backupAssigneeEmail: r.backupAssigneeEmail,
    collectRating: r.collectRating,
    active: r.active,
    isSystem: r.isSystem,
    sortOrder: r.sortOrder,
  };
}
