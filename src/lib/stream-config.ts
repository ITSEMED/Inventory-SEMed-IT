import "server-only";
import { prisma } from "@/lib/prisma";
import type { TicketConfig } from "@/lib/ticket-config";

/**
 * ค่า SLA ต่อ RequestStream — layer เสริมบน getTicketConfig() ไม่ใช่ตัวแทน
 *
 * ค่ากลางใน AppSetting (ticket_sla_*) เก็บเป็น "ชั่วโมง" จำนวนเต็ม ขั้นต่ำ 1 (ดู ticket-config.ts)
 * ทำให้ P1 ของโปรแกรมเมอร์ที่ต้องตั้ง SLA ละเอียดถึงระดับ 30 นาทีไม่ได้ — คอลัมน์ SLA ของ
 * RequestStream จึงเก็บเป็น "นาที" แทน (คอลัมน์ใหม่ ไม่ติดข้อจำกัดเดิม) null ทั้งก้อน = สืบทอด
 * ค่ากลางทั้งหมด (แปลงชั่วโมง→นาทีให้)
 *
 * ห้ามแตะ getTicketConfig()/TICKET_CONFIG_KEYS/parseTicketConfig เด็ดขาด — หน้า
 * /settings/ticket-system อ่าน/เขียนคีย์พวกนั้นตรงๆ ไฟล์นี้เป็นแค่ชั้นสืบทอดค่าเพิ่มเติม
 */

export type Priority = "high" | "medium" | "low";

/** id ของ stream ระบบ "it_support" — seed ด้วย id ตายตัวใน migration 20260904090000 (ลบไม่ได้ isSystem)
 *  ใช้เป็นค่าคงที่ตรงๆ ในจุดที่ต้องกรอง "เฉพาะงาน IT" แบบเบา (alert pulse/dashboard count) แทนการ
 *  query หา code="it_support" ทุกครั้ง — ห้ามใช้เลขอื่นแทน ผูกกับ DEFAULT 1 ของ repair_requests.stream_id */
export const IT_SUPPORT_STREAM_ID = 1;

export type StreamSla = {
  /** เส้นตาย "แก้ไขเสร็จ" ต่อความเร่งด่วน หน่วยนาที */
  resolveMinutes: Record<Priority, number>;
  /** เส้นตาย "ตอบรับ" ต่อความเร่งด่วน หน่วยนาที — ใช้กับ P1 (request_ack_sla) */
  respondMinutes: Record<Priority, number>;
  defaultMinutes: number;
};

export type RequestStreamRow = {
  id: number;
  code: string;
  name: string;
  prefix: string;
  accent: string;
  defaultAssigneeEmail: string | null;
  collectRating: boolean;
  active: boolean;
  isSystem: boolean;
  sortOrder: number;
};

export type RequestStreamWithSla = RequestStreamRow & { sla: StreamSla };

const PRIORITIES: Priority[] = ["high", "medium", "low"];

function readMinuteMap(json: unknown, fallbackHours: Record<Priority, number>): Record<Priority, number> {
  const raw = (json ?? {}) as Partial<Record<Priority, unknown>>;
  const out = {} as Record<Priority, number>;
  for (const p of PRIORITIES) {
    const v = raw[p];
    const n = typeof v === "number" ? v : Number(v);
    // null/ไม่ตั้งค่า/ค่าเสีย → สืบทอดค่ากลาง (แปลงชั่วโมง→นาที) — ไม่ clamp ซ้ำที่นี่ เพราะ
    // ticket-config.ts clamp ค่ากลางไว้แล้ว ส่วนค่าที่ตั้งเองต่อ stream กว้างกว่านั้นได้ตั้งใจ
    // (P1 ต้องตั้ง 30 นาทีได้ ซึ่งต่ำกว่าขั้นต่ำ 1 ชั่วโมงของค่ากลาง)
    out[p] = Number.isFinite(n) && n > 0 ? Math.round(n) : fallbackHours[p] * 60;
  }
  return out;
}

/**
 * รวมค่า SLA เฉพาะ stream เข้ากับค่ากลาง — pure function ล้วน (ไม่แตะ DB) เพื่อให้ compute.ts,
 * row-mapper.ts และเทสต์ใช้ตรรกะ "null = สืบทอด" เดียวกันเป๊ะ ไม่มีจุดไหนตัดสินเองแยกกัน
 */
export function mergeStreamSla(
  stream: { slaResolveMinutes: unknown; slaRespondMinutes: unknown; slaDefaultMinutes: number | null },
  base: Pick<TicketConfig, "slaHours" | "slaDefault" | "slaResponseHours">
): StreamSla {
  return {
    resolveMinutes: readMinuteMap(stream.slaResolveMinutes, base.slaHours),
    respondMinutes: readMinuteMap(stream.slaRespondMinutes, base.slaResponseHours),
    defaultMinutes: stream.slaDefaultMinutes && stream.slaDefaultMinutes > 0 ? stream.slaDefaultMinutes : base.slaDefault * 60,
  };
}

/** stream ทั้งหมด (รวมที่ปิดใช้งาน) พร้อม SLA ที่ merge กับค่ากลางแล้ว — ใช้ทั้งหน้าตั้งค่า/กระดาน/KPI */
export async function getRequestStreams(base: Pick<TicketConfig, "slaHours" | "slaDefault" | "slaResponseHours">): Promise<RequestStreamWithSla[]> {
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
    collectRating: r.collectRating,
    active: r.active,
    isSystem: r.isSystem,
    sortOrder: r.sortOrder,
  };
}
