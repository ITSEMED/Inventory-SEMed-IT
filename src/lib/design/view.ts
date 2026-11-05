/**
 * ข้อมูลที่หน้า /design (รายการ + รายละเอียด) ใช้แสดงผล — แหล่งเดียวของ "กำหนดส่งจริง" ฝั่งหน้าจอ
 *
 * กำหนดส่งจริง = วันที่ยืนยันส่ง + เวลาที่หยุดนาฬิกา คิดด้วย `computeEffectiveDueDate` ตัวเดียวกับ KPI G1
 * (src/lib/kpi/compute.ts) — ห้ามคิดวันครบกำหนดเองที่อื่น ไม่งั้นป้าย "เลยกำหนด" บนจอกับตัวเลข KPI จะไม่ตรงกัน
 *
 * ต้องเป็น TS ธรรมดา (ไม่มี "use client" / "server-only") เพราะหน้า server สร้างแถว และ client อ่านชนิด/ตัวช่วย
 * ทุกค่าในแถวเป็นข้อความ/ตัวเลข/บูลีน — ส่งข้าม RSC และผ่าน unstable_cache ได้โดยไม่ต้องแปลง Date กลับ
 */
import type { DesignRequestStatus } from "@prisma/client";
import { type BusinessHoursConfig, DEFAULT_BUSINESS_HOURS, DESIGN_LEAVE_KEY, minutesPerDay, withStreamLeave } from "@/lib/business-hours";
import { computeEffectiveDueDate } from "@/lib/design/pause";
import { computePausedBusinessMinutes } from "@/lib/work-pause";
import { todayISOInThailand } from "@/lib/utils";

export type DesignPauseDto = { id: number; startedAt: string; endedAt: string | null; reason: string; note: string; byName: string };

export type DesignRow = {
  id: number;
  requestNo: string;
  title: string;
  workType: string;
  requesterName: string;
  department: string | null;
  status: DesignRequestStatus;
  assignedToEmail: string | null;
  assigneeName: string | null;
  /** วันที่ผู้ขออยากได้ (yyyy-mm-dd) */
  requestedKey: string;
  /** วันที่ยืนยันส่ง (yyyy-mm-dd) — null = ยังไม่รับงาน */
  committedKey: string | null;
  /** กำหนดส่งจริงหลังบวกเวลาที่หยุดนาฬิกา (วันตามเวลาไทย) */
  dueKey: string | null;
  /** นาทีทำการที่หยุดนาฬิกาไปแล้ว (นับตามเพดานต่อครั้งเหมือน KPI) */
  pausedMinutes: number;
  minutesPerDay: number;
  hasOpenPause: boolean;
  /** เลยกำหนดส่งจริงแล้วและยังไม่ส่ง */
  late: boolean;
  /** ส่งแล้ว: ช้ากว่ากำหนดจริงไหม (null = ยังไม่ส่ง) */
  deliveredLate: boolean | null;
  /** วันที่เหลือถึงกำหนดส่งจริง นับตามปฏิทินไทย (ติดลบ = เลยมาแล้ว) */
  daysLeft: number | null;
  createdAt: string;
  acceptedAt: string | null;
  deliveredAt: string | null;
  attachmentCount: number;
  /** คะแนนจากผู้ขอ 1–5 (null = ยังไม่ให้) — ป้ายดาวในรายการ */
  rating: number | null;
};

type SourceRow = {
  id: number; requestNo: string; title: string; workType: string; requesterName: string;
  department: { name: string } | null; status: DesignRequestStatus; assignedToEmail: string | null;
  requestedDueDate: Date | string; committedDueDate: Date | string | null;
  createdAt: Date | string; acceptedAt: Date | string | null; deliveredAt: Date | string | null; closedAt: Date | string | null;
  attachments?: string[] | null;
  rating?: number | null;
  pauses: { startedAt: Date | string; endedAt: Date | string | null }[];
};

const d = (v: Date | string) => (v instanceof Date ? v : new Date(v));
/** คอลัมน์ @db.Date เก็บเป็นเที่ยงคืน UTC — วันที่คือส่วนหน้าของ ISO ตรง ๆ */
const dateKey = (v: Date | string) => d(v).toISOString().slice(0, 10);
export const dayDiff = (aKey: string, bKey: string) => Math.round((Date.parse(aKey) - Date.parse(bKey)) / 86_400_000);

export function isOpenDesignStatus(s: DesignRequestStatus): boolean {
  return s !== "delivered" && s !== "cancelled";
}

export function toDesignRow(r: SourceRow, opts: { now: Date; cfg?: BusinessHoursConfig; nameOf?: (email: string) => string | undefined }): DesignRow {
  // วันลาของกราฟิก (แท็บวันลา ช่อง "งานกราฟิก") — ตัวเดียวกับ KPI G1 (kpi/compute.ts)
  const cfg = withStreamLeave(opts.cfg ?? DEFAULT_BUSINESS_HOURS, DESIGN_LEAVE_KEY);
  const open = isOpenDesignStatus(r.status);
  const stop = r.deliveredAt ? d(r.deliveredAt) : r.closedAt ? d(r.closedAt) : opts.now;
  const pauses = r.pauses.map((p) => ({ startedAt: d(p.startedAt), endedAt: p.endedAt ? d(p.endedAt) : null }));
  const pausedMinutes = computePausedBusinessMinutes(pauses, { hardStop: stop, cfg });
  const due = r.committedDueDate ? computeEffectiveDueDate(d(r.committedDueDate), pausedMinutes, cfg, d(r.acceptedAt ?? r.createdAt)) : null;
  const dueKey = due ? todayISOInThailand(due) : null;
  const todayKey = todayISOInThailand(opts.now);
  return {
    id: r.id, requestNo: r.requestNo, title: r.title, workType: r.workType, requesterName: r.requesterName,
    department: r.department?.name ?? null, status: r.status,
    assignedToEmail: r.assignedToEmail,
    assigneeName: r.assignedToEmail ? opts.nameOf?.(r.assignedToEmail) ?? r.assignedToEmail : null,
    requestedKey: dateKey(r.requestedDueDate),
    committedKey: r.committedDueDate ? dateKey(r.committedDueDate) : null,
    dueKey, pausedMinutes, minutesPerDay: minutesPerDay(cfg),
    hasOpenPause: pauses.some((p) => p.endedAt === null),
    late: open && !!due && opts.now.getTime() > due.getTime(),
    deliveredLate: r.status === "delivered" && r.deliveredAt && due ? d(r.deliveredAt).getTime() > due.getTime() : null,
    daysLeft: dueKey ? dayDiff(dueKey, todayKey) : null,
    createdAt: d(r.createdAt).toISOString(),
    acceptedAt: r.acceptedAt ? d(r.acceptedAt).toISOString() : null,
    deliveredAt: r.deliveredAt ? d(r.deliveredAt).toISOString() : null,
    attachmentCount: r.attachments?.length ?? 0,
    rating: r.rating ?? null,
  };
}

export type DueTone = "crit" | "warn" | "ok" | "";

/** ข้อความสั้นใต้วันที่กำหนดส่ง + โทนสี (สีต้องมีข้อความกำกับเสมอ) */
export function dueInfo(r: Pick<DesignRow, "status" | "dueKey" | "late" | "deliveredLate" | "daysLeft" | "hasOpenPause">): { tone: DueTone; text: string } {
  if (r.status === "cancelled") return { tone: "", text: "" };
  if (r.status === "delivered") return r.deliveredLate ? { tone: "crit", text: "ส่งช้ากว่ากำหนด" } : { tone: "ok", text: "ส่งทันกำหนด" };
  if (!r.dueKey || r.daysLeft == null) return { tone: "", text: "ยังไม่ยืนยันวันส่ง" };
  if (r.hasOpenPause) return { tone: "warn", text: "นาฬิกาหยุดอยู่" };
  if (r.late) return { tone: "crit", text: r.daysLeft < 0 ? `เลยกำหนด ${-r.daysLeft} วัน` : "เลยเวลาส่งของวันนี้" };
  if (r.daysLeft === 0) return { tone: "warn", text: "ครบกำหนดวันนี้" };
  return { tone: r.daysLeft === 1 ? "warn" : "", text: `เหลือ ${r.daysLeft} วัน` };
}

/** สีของสถานะ (ตัวแปรสีของธีม nx) — สีเดียวกันทั้งป้าย จุดบนเส้นเวลา และรางขั้นของงาน */
export const DESIGN_TONE: Record<DesignRequestStatus, string> = {
  new: "var(--nx-crit)",
  accepted: "var(--nx-info)",
  in_progress: "var(--nx-info)",
  waiting_info: "var(--nx-warn)",
  review: "var(--nxr-violet)",
  delivered: "var(--nx-ok)",
  cancelled: "var(--nx-muted)",
};

/** ขั้นของงานบนราง — หยุดรอข้อมูลไม่ใช่ขั้น (เป็นการหยุดนาฬิกาทับขั้นที่กำลังทำ) */
export const DESIGN_STEPS: readonly { key: DesignRequestStatus; label: string }[] = [
  { key: "new", label: "แจ้งงาน" },
  { key: "accepted", label: "รับงาน" },
  { key: "in_progress", label: "กำลังทำ" },
  { key: "review", label: "ผู้ขอตรวจ" },
  { key: "delivered", label: "ส่งงาน" },
];

export type DesignActionKey = "accept" | "start" | "review" | "back" | "deliver" | "pause" | "resume";
export type DesignAction = { key: DesignActionKey; full: string; short: string; desc: string };

/** ปุ่ม "ขั้นถัดไป" ต่อสถานะ — ตัวแรกคือปุ่มหลัก (ใช้ทั้งแถวในรายการและหน้ารายละเอียด) */
export const DESIGN_NEXT: Record<DesignRequestStatus, readonly DesignAction[]> = {
  new: [{ key: "accept", full: "รับงานและยืนยันวันส่ง", short: "รับงาน", desc: "ใช้เมื่อดูรายละเอียดแล้วรับทำ ต้องระบุวันที่จะส่งงานจริง" }],
  accepted: [
    { key: "start", full: "เริ่มทำงาน", short: "เริ่มทำ", desc: "ใช้เมื่อลงมือออกแบบแล้ว" },
    { key: "pause", full: "หยุดนาฬิกา รอข้อมูลจากผู้ขอ", short: "หยุดนาฬิกา", desc: "ใช้เมื่อยังเริ่มไม่ได้เพราะขาดข้อมูลหรือไฟล์" },
  ],
  in_progress: [
    { key: "review", full: "ส่งให้ผู้ขอตรวจ", short: "ส่งตรวจ", desc: "ใช้เมื่อมีแบบร่างให้ผู้ขอดูและยืนยัน" },
    { key: "deliver", full: "ส่งงาน (ปิดงาน)", short: "ส่งงาน", desc: "ใช้เมื่อส่งไฟล์จริงให้ผู้ขอแล้ว ไม่ต้องตรวจอีก" },
    { key: "pause", full: "หยุดนาฬิกา รอข้อมูลจากผู้ขอ", short: "หยุดนาฬิกา", desc: "ใช้เมื่อทำต่อไม่ได้เพราะรอผู้ขอ เวลาที่รอไม่นับเป็นความล่าช้า" },
  ],
  review: [
    { key: "deliver", full: "ส่งงาน (ปิดงาน)", short: "ส่งงาน", desc: "ใช้เมื่อผู้ขอตรวจแล้วไม่มีแก้ และส่งไฟล์จริงแล้ว" },
    { key: "back", full: "กลับไปแก้ต่อ", short: "แก้ต่อ", desc: "ใช้เมื่อผู้ขอขอแก้ไข" },
    { key: "pause", full: "หยุดนาฬิกา รอผู้ขอตอบ", short: "หยุดนาฬิกา", desc: "ใช้เมื่อส่งแบบให้ตรวจแล้วผู้ขอยังไม่ตอบ" },
  ],
  waiting_info: [{ key: "resume", full: "ได้ข้อมูลแล้ว ทำงานต่อ", short: "ทำงานต่อ", desc: "นาฬิกาเดินต่อ กำหนดส่งถูกเลื่อนตามเวลาที่หยุดไป" }],
  delivered: [],
  cancelled: [],
};

export const PAUSE_REASONS = ["รอข้อมูล/ไฟล์จากผู้ขอ", "รออนุมัติเนื้อหา", "รอคิวเครื่องพิมพ์/ผู้ผลิต", "อื่นๆ"] as const;
