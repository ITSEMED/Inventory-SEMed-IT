import "server-only";
import { prisma } from "@/lib/prisma";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { DESIGN_LEAVE_KEY, addBusinessMinutes, businessMinutesBetween, minutesPerDay, withStreamLeave } from "@/lib/business-hours";
import { mergeStreamSla, slaMinutesFor } from "@/lib/stream-sla";
import { computePausedBusinessMinutes, computeRequestPausedMinutes } from "@/lib/work-pause";
import { computeEffectiveDueDate } from "@/lib/design/pause";
import { isProgrammerStream, PROGRAMMER_COLUMN_BY_KEY, streamBoardHref } from "@/lib/programmer-workflow";
import { isRequestOverdue, REQUEST_CLOCK_STOPPED_STATUSES, type OverdueRequestInput } from "@/lib/request-overdue";
import { DESIGN_STATUS_META, DESIGN_STATUS_ORDER } from "@/lib/design/status";
import { TH_TIME_ZONE } from "@/lib/utils";
import { monthKeyTh, trailingMonthKeysTh, trailingMonthsRangeTh, type ReportRange } from "@/lib/report-range";
import {
  loadStreamSlaMinutes,
  computeAllStreamSla,
  computeProgrammerCombinedSla,
  buildAllRequestsRows,
  type ReportTicketRow,
  type ReportDesignRow,
  type AllRequestsRow,
  type SlaSummary,
} from "@/lib/service-desk-report";

/** จำนวนงานค้างแยกตามขั้นของงาน — คีย์เป็นสถานะดิบ ป้ายมาจาก cfg.statusLabels */
export type StatusSlice = { key: string; label: string; count: number; accent: string };

export type StreamStat = {
  code: string;
  name: string;
  href: string;
  /** งานที่ยังไม่จบบนกระดานของช่องนี้ รวม testing (รอทดสอบ — นาฬิกาหยุดแต่ยังเป็นงานของทีม) ไม่รวม
   *  converted (ไปเป็นใบซ่อมแล้ว ดู handedOff) — เป็นค่าสด (snapshot) เสมอ ไม่ผูกกับตัวกรองช่วงเวลา */
  open: number;
  /** ส่งต่อเป็นใบซ่อมไปแล้ว (converted) — นาฬิกา SLA หยุดแล้ว งานอยู่กระดานใบซ่อม แต่ยังไม่ใช่ "ปิดจบ"
   *  จึงแยกนับจาก open (สด เหมือน open) */
  handedOff: number;
  /** เกินกำหนดจริง — สด เหมือน open (ไม่ผูกช่วงเวลา) */
  overdue: number;
  unassigned: number;
  /** ใบที่แจ้งเข้ามาวันนี้ (เวลาไทย) — สด เสมอ ไม่ผูกช่วงเวลาที่เลือก */
  newToday: number;
  /** จบงานไปแล้วภายในช่วงเวลาที่เลือก (นับ converted เป็นจบแล้วเหมือน KPI M2) — เดิมชื่อ closed7d
   *  (ตายตัว 7 วัน) เปลี่ยนเป็นตามช่วงที่เลือกแล้ว ผู้เรียกต้องใช้ range.label กำกับป้าย ไม่ใช่ "7 วัน" ตายตัว */
  finished: number;
  /** อายุของใบที่ค้างนานที่สุด (ชั่วโมงจริง ไม่ใช่ชั่วโมงทำการ) — null = ไม่มีงานค้าง (ไม่นับใบที่
   *  ส่งต่อไปแล้ว) — สด */
  oldestOpenHours: number | null;
  byStatus: StatusSlice[];
};

/** สรุปงานกราฟิก (DesignRequest) — คนละชนิดจาก StreamStat โดยตั้งใจ เพราะผูกกับ RepairRequest ทั้งดุ้น
 *  (byStatus/href/unassigned ของ StreamStat มาจากป้าย/ตารางของกระดานซ่อม ใช้กับงานกราฟิกไม่ได้) */
export type DesignStat = {
  href: string;
  open: number;
  /** เกินกำหนดจริง (คิดจาก computeEffectiveDueDate เหมือน KPI G1 — หักเวลาหยุดนาฬิกาแล้ว) นับเฉพาะ
   *  งานที่ยืนยันวันส่งแล้วเท่านั้น (ยังไม่ยืนยัน = ตัดสินเกินกำหนดไม่ได้ ดู unconfirmed) — สด */
  overdue: number;
  /** ยังไม่ยืนยันวันส่ง (committedDueDate=null) — ใช้แทน "ยังไม่มอบหมาย" ของ StreamStat เพราะทีม
   *  กราฟิกตอนนี้มีคนเดียว มอบหมายไม่ใช่คอขวดจริงเท่ากับการยังไม่ยืนยันวันส่ง — สด */
  unconfirmed: number;
  newToday: number;
  /** ส่งมอบ/ปิดไปแล้วภายในช่วงเวลาที่เลือก — เดิมชื่อ closed7d (ตายตัว 7 วัน) */
  finished: number;
  oldestOpenHours: number | null;
  byStatus: StatusSlice[];
};

/** แถวใน "คิวที่ต้องรีบที่สุด" — รวมทุก stream ไว้ที่เดียว เรียงตามความเร่งด่วนจริง (สด ไม่ผูกช่วงเวลา) */
export type UrgentRow = {
  id: number;
  requestNo: string;
  streamCode: string;
  streamName: string;
  streamAccent: string;
  description: string;
  reporterName: string;
  departmentName: string | null;
  priority: string;
  status: string;
  statusLabel: string;
  assigneeName: string | null;
  overdue: boolean;
  /** อายุใบ (ชั่วโมงจริง) นับจากเวลาที่แจ้ง */
  ageHours: number;
};

/** ภาระงานรายคน (เฉพาะงานที่ยังไม่จบ) — สด */
export type WorkloadRow = { email: string; name: string; open: number; overdue: number };

/** ปริมาณงานที่แจ้งเข้ามาต่อหน่วยเวลา — หน่วยเปลี่ยนตามความยาวของช่วงที่เลือก (ดู intakeUnit) */
export type IntakePoint = { key: string; label: string; total: number };

/** % งานที่ปิดทันกำหนดรายเดือน — pct = null เมื่อเดือนนั้นไม่มีใบปิดเลย (ห้ามแสดงเป็น 0%)
 *  ⚠️ คงที่ 6 เดือนย้อนหลังจากวันนี้เสมอ ไม่ผูกกับตัวกรองช่วงเวลาของหน้า (sparkline ต้องมีข้อมูล
 *  ย้อนหลังให้ดูแนวโน้มได้เสมอ — เลือกช่วง "วันนี้" แล้วกราฟไม่ควรเหลือจุดเดียว) */
export type SlaTrendPoint = { month: string; label: string; closed: number; onTime: number; pct: number | null };

/**
 * เวลาเฉลี่ย (นาทีทำการ) ของงานที่ปิดในช่วงเวลาที่เลือก เทียบกับช่วงก่อนหน้าที่ยาวเท่ากัน (นับถอยหลัง
 * จากตอนนี้เสมอ ไม่ใช่ปฏิทินของช่วงที่เลือกตรง ๆ) — null = ไม่มีตัวอย่างมากพอในช่วงนั้น (ไม่ใช่ 0)
 * ผู้แสดงผลควรซ่อน %เทียบเมื่อ sample ฝั่งใดฝั่งหนึ่ง < 5 ใบ (ตัวอย่างน้อยเกินจะให้ %เปลี่ยนที่ไม่มี
 * ความหมาย เช่น "วันนี้" เทียบ "เมื่อวาน" ได้ 1 ใบ vs 3 ใบ)
 */
export type SpeedStat = {
  respondMinutes: number | null;
  resolveMinutes: number | null;
  prevRespondMinutes: number | null;
  prevResolveMinutes: number | null;
  respondSample: number;
  resolveSample: number;
  prevRespondSample: number;
  prevResolveSample: number;
};

/** แผนกที่แจ้งเข้ามามากที่สุดในช่วงเวลาที่เลือก */
export type DepartmentLoad = { name: string; count: number };

/** หน่วยของแท่งกราฟ "แจ้งเข้ามา" — เลือกอัตโนมัติตามความยาวช่วงเวลาที่กรอง กันแท่งล้นจอเวลาเลือกช่วงยาว
 *  (เช่น "ปีนี้" ถ้ายังใช้รายวันจะได้ 250+ แท่ง) */
export type IntakeUnit = "day" | "week" | "month";

/** สรุปต่อส่วนงานของแท็บ "คำร้องทั้งหมด" — คนละชุดจาก StreamStat/DesignStat ของแท็บภาพรวม เพราะ
 *  ตัวเลขที่นี่ทั้งหมดผูกกับช่วงเวลาที่เลือก (intake/finished) ยกเว้น openNow ที่ยืมค่าสดจากแท็บภาพรวม
 *  มาแสดงคู่กันเพื่อให้เห็นทั้ง "รับเข้า" และ "ค้างตอนนี้" ในแถวเดียว */
export type RequestsTabStreamRow = {
  code: string; name: string; accent: string;
  intake: number; finished: number; openNow: number; sla: SlaSummary;
};

export type RequestsTabData = {
  rows: AllRequestsRow[];
  streams: RequestsTabStreamRow[];
  design: { intake: number; finished: number; openNow: number };
  /** %ตอบรับทัน SLA รวม HIS+CRM เป็นก้อนเดียว — ตรงกับ KPI P1 (p1_ack_sla) เป๊ะ เพราะ metric นั้นตั้ง
   *  streamCodes ครอบทั้งสอง stream พร้อมกัน คนละตัวเลขจาก sla ของแต่ละ stream ใน `streams` ด้านบน */
  programmerCombinedSla: SlaSummary;
};

export type ServiceDeskOverview = {
  /** นาทีทำการต่อวันจากค่าตั้งจริง (minutesPerDay) — ให้หน้าจอแปลงนาทีเป็น "วัน ชม." ตรงกับเวลาทำการ ไม่ใช่ 420 ตายตัว */
  minutesPerDay: number;
  streams: StreamStat[];
  design: DesignStat;
  totals: { open: number; overdue: number; unassigned: number; newToday: number; finished: number };
  urgent: UrgentRow[];
  workload: WorkloadRow[];
  intake: IntakePoint[];
  intakeUnit: IntakeUnit;
  /** ยอดสูงสุดของกราฟ — ใช้คิดความสูงแท่ง (คำนวณฝั่ง server ให้ตรงกันทั้งสองฝั่ง) */
  intakeMax: number;
  slaTrend: SlaTrendPoint[];
  speed: SpeedStat;
  topDepartments: DepartmentLoad[];
  requestsTab: RequestsTabData;
};

// นาฬิกา SLA หยุดตอนนี้เหมือนกันทั้ง 2 ฝั่ง (converted ของ IT / testing ของโปรแกรมเมอร์) — งานส่งมอบ
// แล้วรอฝ่ายอื่นยืนยัน ไม่ใช่ความล่าช้าของทีมที่ดูแล stream นั้นอีกต่อไป — เก็บแยกจาก "ค้างจริง"
// (open) เป็นเลขคนละตัว (handedOff) ไม่ใช่ isOpenish ของบอร์ด (shared.ts) ที่ไม่รวม converted/testing
// อยู่แล้วแต่ก็ไม่รวม on_hold เข้ามาด้วย — ที่นี่ไม่เอา on_hold เข้ามาเลยเช่นกัน (สถานะเลิกใช้แล้ว)
const CLOCK_STOPPED_STATUSES = REQUEST_CLOCK_STOPPED_STATUSES;
/** ยกเว้นจากข้างบน: นาฬิกาหยุดแต่ยังนับเป็น "งานค้าง" ของช่องนั้น — งานยังอยู่บนกระดานของทีมเดิม รอผู้แจ้ง
 *  ทดสอบแล้วทีมต้องปิดเอง (ผู้ใช้แจ้ง 2569-11-03: HIS มีงานรอทดสอบ 2 ใบ แต่การ์ดขึ้น 0 "คิวว่าง") */
const COUNTED_AS_OPEN_STOPPED: ReadonlySet<string> = new Set(["testing"]);

/** สีของแต่ละขั้นบนแถบสัดส่วน — คีย์เดียวกับ ACCENT ของกระดาน (repairs/requests/shared.ts) */
const STATUS_ACCENT: Record<string, string> = {
  new: "rose",
  reviewing: "amber",
  waiting_parts: "violet",
  testing: "sky",
};

/** ลำดับที่ควรอ่านบนแถบสัดส่วน (ซ้าย = ยังไม่มีใครแตะ) — converted แยกเป็น handedOff ต่างหาก ไม่ปนกับ
 *  แถบนี้ ไม่งั้นผลรวมแถบจะไม่เท่ากับ open */
const STATUS_ORDER = ["new", "reviewing", "waiting_parts", "testing"];

/** เทียบ ACCENT bar-color ของกระดานซ่อม — งานกราฟิกใช้ badge variant คนละชุด (DESIGN_STATUS_META)
 *  จึงต้องมีตารางแยกสำหรับ "สีบนแถบสัดส่วน" เท่านั้น (ไม่ใช่ป้าย/label ซ้ำซ้อน — label ยังมาจาก
 *  DESIGN_STATUS_META ที่เดียวเสมอ) เฉพาะสถานะที่ยังไม่จบ (delivered/cancelled ถูกกรองออกจาก query แล้ว)
 */
const DESIGN_STATUS_ACCENT: Record<string, string> = {
  new: "rose",
  accepted: "amber",
  in_progress: "sky",
  waiting_info: "violet",
  review: "sky",
};

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
/** กราฟ "ทันตามกำหนด SLA รายเดือน" คงที่ 6 เดือนเสมอ ไม่ผูกกับตัวกรองช่วงเวลาของหน้า (ตกลงกับผู้ใช้
 *  2569-09-08 — sparkline ต้องมีข้อมูลย้อนหลังให้ดูแนวโน้มได้เสมอ) */
const TREND_MONTHS = 6;
const TOP_DEPARTMENTS = 5;
const URGENT_LIMIT = 8;
const WORKLOAD_LIMIT = 6;
const PRIORITY_RANK: Record<string, number> = { high: 3, medium: 2, low: 1 };

const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TH_TIME_ZONE });
const dayLabel = (d: Date) => d.toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: TH_TIME_ZONE });

/** เลือกหน่วยแท่งกราฟ "แจ้งเข้ามา" ตามความยาวช่วงที่กรอง — ≤31 วัน = รายวัน, ≤26 สัปดาห์ = รายสัปดาห์,
 *  เกินนั้น = รายเดือน กันแท่งล้นจอเวลาเลือกช่วงยาว (เช่น "ปีนี้"/"ปีงบประมาณ" ถ้าใช้รายวันจะได้ 250+ แท่ง) */
function pickIntakeUnit(rangeDays: number): IntakeUnit {
  if (rangeDays <= 31) return "day";
  if (rangeDays <= 26 * 7) return "week";
  return "month";
}

/** รายการช่องเวลาทั้งหมดตั้งแต่ from ถึง to ตามหน่วยที่เลือก (เติมช่องว่าง = 0 ให้แกนเวลาไม่กระโดด) */
function enumerateBuckets(from: Date, to: Date, unit: IntakeUnit): { key: string; label: string }[] {
  const out: { key: string; label: string }[] = [];
  if (unit === "day") {
    for (let t = from.getTime(); t <= to.getTime(); t += DAY_MS) out.push({ key: dayKey(new Date(t)), label: dayLabel(new Date(t)) });
  } else if (unit === "week") {
    for (let t = from.getTime(); t <= to.getTime(); t += 7 * DAY_MS) out.push({ key: dayKey(new Date(t)), label: dayLabel(new Date(t)) });
  } else {
    // เดินทีละเดือนปฏิทิน (ไม่ปรับเขตเวลาไทยละเอียด — ระดับความแม่นยำเดียวกับที่ไฟล์นี้ใช้กับ
    // แนวโน้ม SLA รายเดือนอยู่แล้ว งานนี้แค่จัดกลุ่มแท่งกราฟ ไม่ใช่ตัวเลขที่ต้องแม่นถึงนาที)
    let anchor = new Date(from);
    for (let i = 0; i < 60; i++) {
      const mk = monthKeyTh(anchor);
      out.push(mk);
      if (anchor.getTime() >= to.getTime()) break;
      const next = new Date(anchor);
      next.setDate(1);
      next.setMonth(next.getMonth() + 1);
      anchor = next;
    }
  }
  return out;
}

function bucketKeyOf(d: Date, unit: IntakeUnit, rangeFrom: Date): string {
  if (unit === "day") return dayKey(d);
  if (unit === "month") return monthKeyTh(d).key;
  const weekIndex = Math.floor((d.getTime() - rangeFrom.getTime()) / (7 * DAY_MS));
  return dayKey(new Date(rangeFrom.getTime() + weekIndex * 7 * DAY_MS));
}

/**
 * มุมมองรวมของหัวหน้าทีม/ผู้จัดการ (/service-desk-overview) — สรุปงานบริการทั้ง 3 ประเภท
 * (IT support / HIS / CRM) + งานกราฟิก ไว้ที่เดียว **ไม่ใช่กระดานปฏิบัติการ** (ดู CLAUDE.md
 * "แยกหน้า HIS/CRM") กดเข้าไปทำงานจริงต้องไปที่บอร์ดของ stream นั้น หรือหน้ารายละเอียดคำร้องรายใบ
 *
 * รับ `range` (จาก resolveRange() — src/lib/report-range.ts) มาคุมทุกตัวเลขที่มีมิติเวลา — ตัวเลข
 * snapshot (open/overdue/unassigned/newToday/oldestOpenHours/urgent/workload) ยังคงเป็นค่าสดเสมอ
 * ไม่ผูกกับ range (ตกลงกับผู้ใช้ 2569-09-08 — "ค้างมา 400 วัน" ไม่มีความหมายถ้ากรองเป็น "เดือนนี้")
 *
 * ตั้งใจให้เบา: ดึงเฉพาะฟิลด์ที่ใช้นับ/แสดงบรรทัดเดียว ไม่ toRow()/ไม่ sign รูปแนบเหมือนบอร์ดจริง
 */
export async function loadServiceDeskOverview(range: ReportRange): Promise<ServiceDeskOverview> {
  const nowDate = new Date();
  const now = nowDate.getTime();
  const rangeLengthMs = Math.max(DAY_MS, range.to.getTime() - range.from.getTime());
  const rangeDays = Math.round(rangeLengthMs / DAY_MS);
  const intakeUnit = pickIntakeUnit(rangeDays);

  // "ความเร็วในการทำงาน" เทียบช่วงที่เลือกกับช่วงก่อนหน้าที่ยาวเท่ากัน นับถอยหลังจากตอนนี้เสมอ (ไม่ใช่
  // ปฏิทินของ range ตรง ๆ) — สอดคล้องกับพฤติกรรมเดิมของหน้านี้ (เดิมตายตัว 30 วัน) แค่พารามิเตอร์ตาม
  // ความยาวช่วงที่เลือกแทน
  const cutNow = new Date(now - rangeLengthMs);
  const prevSince = new Date(now - 2 * rangeLengthMs);

  // กราฟ SLA รายเดือนคงที่ 6 เดือนเสมอ (ไม่ผูก range) — 00:00 น. เวลาไทยของวันที่ 1 ของเดือนแรก
  // (เดิม setDate/setMonth ตามเวลาเครื่อง + ติดเวลาของวันนี้มาด้วย ทำให้เดือนแรกของกราฟขาดแถวช่วงต้นเดือน)
  const trendSince = trailingMonthsRangeTh(TREND_MONTHS, nowDate).from;

  // ขอบเขตล่างของ query "ใบที่จบแล้ว" ต้องครอบทั้ง 3 ความต้องการพร้อมกัน: กราฟ 6 เดือน (trendSince),
  // เทียบความเร็วช่วงก่อนหน้า (prevSince), และนับ "จบแล้วในช่วงที่เลือก" ตามปฏิทินจริง (range.from) —
  // เลือกวันที่เก่าที่สุดในสามตัว ไม่งั้นเลือกช่วง "ปีนี้/ปีงบ" แล้วยอด "จบแล้ว"/"ความเร็ว" จะนับขาด
  // เงียบ ๆ เพราะแถวไม่เคยถูกดึงมาตั้งแต่ต้น
  const closedQueryFrom = new Date(Math.min(trendSince.getTime(), prevSince.getTime(), range.from.getTime()));

  const today = dayKey(nowDate);

  const [cfg, bh, streams] = await Promise.all([
    getTicketConfig(),
    loadBusinessHours(),
    prisma.requestStream.findMany({
      where: { deletedAt: null, active: true },
      orderBy: { sortOrder: "asc" },
      select: { code: true, name: true, accent: true },
    }),
  ]);
  // ต้องรอ cfg ก่อน (mergeStreamSla ใช้ cfg เป็นค่ากลางที่สืบทอด) — ยิงแยกจาก Promise.all ข้างบน
  const streamSla = await loadStreamSlaMinutes(cfg);

  const streamSlaSelect = { slaResolveMinutes: true, slaRespondMinutes: true, slaDefaultMinutes: true } as const;

  const [openRows, windowRequests, closedRecent, staff, designRows] = await Promise.all([
    prisma.repairRequest.findMany({
      // ไม่รวม on_hold (สถานะเลิกใช้แล้ว) — ต่างจาก isOpenish ของบอร์ดที่ยังรวมไว้เพื่อความเข้ากันได้
      where: { deletedAt: null, status: { notIn: ["closed", "on_hold"] } },
      select: {
        id: true, requestNo: true, status: true, priority: true, createdAt: true, assignedToEmail: true,
        description: true, reporterName: true, respondedAt: true,
        department: { select: { name: true } },
        stream: { select: { code: true, name: true, accent: true, ...streamSlaSelect } },
        pauses: { select: { startedAt: true, endedAt: true } },
      },
    }),
    // คำร้องที่ "แจ้งเข้ามา" ในช่วงเวลาที่เลือก — ใช้ทั้งกราฟงานเข้า, อันดับแผนกที่แจ้งมากที่สุด,
    // และเป็นฐานข้อมูลของแท็บ "คำร้องทั้งหมด" (ฐานเดียวกับ KPI: นับที่ "แจ้งเข้ามา" ไม่ใช่ "ปิดแล้ว")
    prisma.repairRequest.findMany({
      where: { deletedAt: null, createdAt: { gte: range.from, lte: range.to } },
      select: {
        id: true, requestNo: true, status: true, priority: true, createdAt: true, closedAt: true,
        respondedAt: true, assignedToEmail: true, description: true, reporterName: true,
        convertedTicketId: true, convertedTicket: { select: { createdAt: true } },
        department: { select: { name: true } },
        stream: { select: { code: true, name: true, accent: true } },
        pauses: { select: { startedAt: true, endedAt: true } },
      },
    }),
    // ใบที่จบแล้ว (ปิดจริง หรือส่งต่อเป็นใบซ่อมแล้ว — นับ converted เป็นจบเหมือน KPI M2 ไม่ใช่แค่
    // status="closed") ย้อนหลังถึง closedQueryFrom — ใช้ทำยอด "จบแล้วในช่วงที่เลือก", แนวโน้ม % ทัน
    // กำหนด 6 เดือน, และเวลาเฉลี่ย (เทียบ 2 ช่วงย้อนหลังจากตอนนี้)
    prisma.repairRequest.findMany({
      where: {
        deletedAt: null,
        OR: [
          { closedAt: { gte: closedQueryFrom } },
          { convertedTicket: { createdAt: { gte: closedQueryFrom } } },
        ],
      },
      select: {
        createdAt: true, closedAt: true, respondedAt: true, priority: true,
        stream: { select: { code: true, ...streamSlaSelect } },
        convertedTicket: { select: { createdAt: true } },
        pauses: { select: { startedAt: true, endedAt: true } },
      },
    }),
    prisma.appUser.findMany({ where: { isActive: true }, select: { email: true, fullName: true } }),
    // งานกราฟิก — ดึงงานที่ยังไม่จบ (ไม่มีมิติเวลา) **หรือ** แจ้ง/ส่งมอบ/ปิดในช่วงที่ครอบทั้งช่วงที่
    // เลือกและ 7 วันล่าสุด (กันของเดิมที่ผูก 7 วันตายตัว — เลือก "ปีนี้" แล้วงานกราฟิกที่ส่งมอบไปแล้ว
    // จะหายไปจากยอด "จบแล้ว" อย่างเงียบ ๆ)
    prisma.designRequest.findMany({
      where: {
        deletedAt: null,
        OR: [
          { status: { notIn: ["delivered", "cancelled"] } },
          { createdAt: { gte: closedQueryFrom } },
          { deliveredAt: { gte: closedQueryFrom } },
          { closedAt: { gte: closedQueryFrom } },
        ],
      },
      select: {
        id: true, requestNo: true, status: true, createdAt: true, acceptedAt: true, requestedDueDate: true,
        committedDueDate: true, deliveredAt: true, closedAt: true,
        requesterName: true, title: true,
        department: { select: { name: true } },
        pauses: { select: { startedAt: true, endedAt: true } },
      },
    }),
  ]);

  const nameByEmail = new Map(staff.map((s) => [s.email, s.fullName?.trim() || s.email] as const));
  // ป้ายสถานะที่แอดมินตั้งเองได้ — cfg.statusLabels พิมพ์ไว้แคบกว่า enum จริง (ไม่มี on_hold ที่เลิกใช้)
  // จึงอ่านผ่านตัวช่วยนี้แทนการ index ตรง ๆ
  const statusLabels = cfg.statusLabels as Record<string, string | undefined>;

  /** เกินกำหนดจริงไหม — กติกาอยู่ที่ isRequestOverdue (request-overdue.ts) ที่เดียว ใช้ร่วมกับการ์ดต้อนรับ (my-work.ts) */
  const isOverdue = (r: OverdueRequestInput): boolean => isRequestOverdue(r, { cfg, bh: bh.config, now });

  // ---- สรุปต่อ stream (สด — ไม่ผูก range) ----
  const stats = new Map<string, StreamStat>();
  const statusCounts = new Map<string, Map<string, number>>();
  for (const s of streams) {
    stats.set(s.code, {
      code: s.code, name: s.name, href: streamBoardHref(s.code),
      open: 0, handedOff: 0, overdue: 0, unassigned: 0, newToday: 0, finished: 0, oldestOpenHours: null, byStatus: [],
    });
    statusCounts.set(s.code, new Map());
  }

  const workload = new Map<string, WorkloadRow>();
  const urgent: (UrgentRow & { rank: number })[] = [];

  for (const r of openRows) {
    const stat = stats.get(r.stream.code);
    const bucket = statusCounts.get(r.stream.code);
    if (!stat || !bucket) continue; // stream ที่ถูกปิดใช้งานไปแล้ว — ไม่มีหน้าให้กดไปดูต่อ

    if (CLOCK_STOPPED_STATUSES.has(r.status) && !COUNTED_AS_OPEN_STOPPED.has(r.status)) {
      // ส่งต่อเป็นใบซ่อมไปแล้ว (converted) — งานไปอยู่กระดานใบซ่อม ไม่นับเป็นงานค้างของช่องนี้อีก
      stat.handedOff++;
      continue;
    }

    stat.open++;
    if (dayKey(r.createdAt) === today) stat.newToday++;
    const ageHours = Math.max(0, (now - r.createdAt.getTime()) / HOUR_MS);
    if (stat.oldestOpenHours === null || ageHours > stat.oldestOpenHours) stat.oldestOpenHours = ageHours;
    bucket.set(r.status, (bucket.get(r.status) ?? 0) + 1);

    // รอทดสอบ — นับเป็นงานค้างและขึ้นในแถบขั้นงาน แต่นาฬิกาหยุดอยู่ จึงไม่ตัดสินเกินกำหนด ไม่เข้าภาระงาน
    // และไม่เข้าคิว "ต้องหยิบก่อน" (ลูกบอลอยู่ฝั่งผู้แจ้ง)
    if (COUNTED_AS_OPEN_STOPPED.has(r.status)) continue;

    if (!r.assignedToEmail) stat.unassigned++;

    const overdue = isOverdue({ ...r, finishedAt: null });
    if (overdue) stat.overdue++;

    if (r.assignedToEmail) {
      const row = workload.get(r.assignedToEmail) ?? {
        email: r.assignedToEmail,
        name: nameByEmail.get(r.assignedToEmail) ?? r.assignedToEmail,
        open: 0, overdue: 0,
      };
      row.open++;
      if (overdue) row.overdue++;
      workload.set(r.assignedToEmail, row);
    }

    urgent.push({
      id: r.id, requestNo: r.requestNo,
      streamCode: r.stream.code, streamName: r.stream.name, streamAccent: r.stream.accent ?? "neutral",
      description: r.description, reporterName: r.reporterName,
      departmentName: r.department?.name ?? null,
      priority: r.priority, status: r.status, statusLabel: statusLabels[r.status] ?? r.status,
      assigneeName: r.assignedToEmail ? nameByEmail.get(r.assignedToEmail) ?? r.assignedToEmail : null,
      overdue, ageHours,
      // เกินกำหนดมาก่อนเสมอ ตามด้วยด่วนสูง แล้วค่อยค้างนานสุด (กติกาเดียวกับ triageSort ของกระดาน)
      rank: (overdue ? 1_000_000 : 0) + (PRIORITY_RANK[r.priority] ?? 0) * 10_000 + Math.min(9_999, ageHours),
    });
  }

  // ---- "จบแล้วในช่วงที่เลือก" ต่อ stream (ตามปฏิทินของ range ตรง ๆ ไม่ใช่นับถอยหลังจากตอนนี้) ----
  for (const c of closedRecent) {
    const finishedAt = c.convertedTicket?.createdAt ?? c.closedAt;
    if (!finishedAt || finishedAt < range.from || finishedAt > range.to) continue;
    const stat = stats.get(c.stream.code);
    if (stat) stat.finished++;
  }

  for (const stat of stats.values()) {
    const bucket = statusCounts.get(stat.code);
    if (!bucket) continue;
    stat.byStatus = [...bucket.entries()]
      .sort((a, b) => STATUS_ORDER.indexOf(a[0]) - STATUS_ORDER.indexOf(b[0]))
      // testing ไม่มีป้ายใน cfg จนกว่าแอดมินจะตั้งเอง — ใช้ป้ายของขั้นตอนบนกระดาน ไม่โชว์คำดิบ "testing"
      .map(([key, count]) => ({ key, label: statusLabels[key] ?? (key === "testing" ? PROGRAMMER_COLUMN_BY_KEY.testing.label : key), count, accent: STATUS_ACCENT[key] ?? "neutral" }));
  }

  // ---- งานกราฟิก (open/overdue/unconfirmed/newToday/oldestOpenHours เป็นค่าสด) ----
  const designBucket = new Map<string, number>();
  const design: DesignStat = { href: "/design", open: 0, overdue: 0, unconfirmed: 0, newToday: 0, finished: 0, oldestOpenHours: null, byStatus: [] };
  let designIntake = 0;
  const designWindowRows: typeof designRows = [];
  for (const d of designRows) {
    if (d.createdAt >= range.from && d.createdAt <= range.to) {
      designIntake++;
      designWindowRows.push(d);
    }
    // งานที่ส่งมอบ/ยกเลิก/ปิดไปแล้วในช่วงที่เลือก — นับ "จบแล้ว" แต่ไม่ใช่งานค้าง ห้ามนับเข้า
    // open/byStatus/overdue/oldestOpenHours (ไม่งั้นแถบสัดส่วนจะรวมเกิน open เหมือนบั๊กของฝั่งคำร้อง)
    if (d.status === "delivered" || d.status === "cancelled") {
      const finishedAt = d.deliveredAt ?? d.closedAt;
      if (finishedAt && finishedAt >= range.from && finishedAt <= range.to) design.finished++;
      continue;
    }
    design.open++;
    designBucket.set(d.status, (designBucket.get(d.status) ?? 0) + 1);
    if (dayKey(d.createdAt) === today) design.newToday++;
    const ageHours = Math.max(0, (now - d.createdAt.getTime()) / HOUR_MS);
    if (design.oldestOpenHours === null || ageHours > design.oldestOpenHours) design.oldestOpenHours = ageHours;
    if (!d.committedDueDate) {
      design.unconfirmed++;
      continue; // ยังไม่ยืนยันวันส่ง — ตัดสินเกินกำหนดไม่ได้เลย (เหมือน G1)
    }
    // วันลาของกราฟิก — ตัวเดียวกับ KPI G1
    const dbh = withStreamLeave(bh.config, DESIGN_LEAVE_KEY);
    const pausedMin = computePausedBusinessMinutes(d.pauses, { hardStop: d.deliveredAt ?? new Date(now), cfg: dbh });
    const effectiveDue = computeEffectiveDueDate(d.committedDueDate, pausedMin, dbh, d.acceptedAt ?? d.createdAt).getTime();
    if (now > effectiveDue) design.overdue++;
  }
  design.byStatus = [...designBucket.entries()]
    .sort((a, b) => DESIGN_STATUS_ORDER.indexOf(a[0] as never) - DESIGN_STATUS_ORDER.indexOf(b[0] as never))
    .map(([key, count]) => ({
      key, count,
      label: DESIGN_STATUS_META[key as keyof typeof DESIGN_STATUS_META]?.label ?? key,
      accent: DESIGN_STATUS_ACCENT[key] ?? "neutral",
    }));

  // ---- ปริมาณงานที่แจ้งเข้ามา (หน่วยแท่งตามความยาว range) + อันดับแผนก ----
  // ทั้งคู่ใช้ windowRequests ตัวเดียวกัน (createdAt อยู่ในช่วงที่เลือกแล้วตั้งแต่ query) — ไม่ยิง query
  // ซ้ำอีกชุดสำหรับสองการ์ดนี้
  const perBucket = new Map<string, number>();
  const perDept = new Map<string, number>();
  for (const r of windowRequests) {
    const k = bucketKeyOf(r.createdAt, intakeUnit, range.from);
    perBucket.set(k, (perBucket.get(k) ?? 0) + 1);
    const dept = r.department?.name ?? "ไม่ระบุแผนก";
    perDept.set(dept, (perDept.get(dept) ?? 0) + 1);
  }
  const topDepartments: DepartmentLoad[] = [...perDept.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, TOP_DEPARTMENTS);
  const intake: IntakePoint[] = enumerateBuckets(range.from, range.to, intakeUnit)
    .map((b) => ({ key: b.key, label: b.label, total: perBucket.get(b.key) ?? 0 }));

  // ---- แนวโน้ม % ทันกำหนด (คงที่ 6 เดือน) + เวลาเฉลี่ย (เทียบ 2 ช่วงย้อนหลังจากตอนนี้) ----
  // "ทันกำหนด" ต่อ stream: it_support = ปิดก่อนเส้นตายแก้เสร็จ (เหมือน KPI M2) · HIS/CRM = ตอบรับ
  // ก่อนเส้นตายตอบรับ (เหมือน KPI P1) — ตรงกับชิปบนบอร์ดของแต่ละประเภท (ดู row-mapper.ts ที่เตือน
  // ห้ามคำนวณ SLA เองแยกจาก mergeStreamSla) **กราฟนี้นับฐาน "ปิดในเดือนนั้น" โดยตั้งใจ — คนละฐานจาก
  // KPI M2/P1 ที่นับฐาน "แจ้งเข้าในเดือนนั้น" ดู docs/adr/0015 สำหรับเหตุผลที่ปล่อยให้ต่างกัน**
  const monthBuckets = new Map<string, { closed: number; onTime: number }>();
  const respondNow: number[] = [];
  const resolveNow: number[] = [];
  const respondPrev: number[] = [];
  const resolvePrev: number[] = [];

  for (const c of closedRecent) {
    const finishedAt = c.convertedTicket?.createdAt ?? c.closedAt;
    if (!finishedAt) continue;
    const sla = mergeStreamSla(c.stream, cfg);
    const programmer = isProgrammerStream(c.stream.code);
    // วันลาของผู้ให้บริการของช่องนี้ — ตัวเดียวกับกระดาน/KPI
    const sbh = withStreamLeave(bh.config, c.stream.code);
    let onTime: boolean;
    if (programmer) {
      const dueRespond = addBusinessMinutes(c.createdAt, slaMinutesFor(sla.respondMinutes, c.priority, sla.defaultMinutes), sbh).getTime();
      onTime = c.respondedAt != null && c.respondedAt.getTime() <= dueRespond;
    } else {
      const pausedMinutes = computeRequestPausedMinutes(c.pauses, { hardStop: finishedAt, cfg: sbh });
      const rawDue = addBusinessMinutes(c.createdAt, slaMinutesFor(sla.resolveMinutes, c.priority, sla.defaultMinutes), sbh);
      const due = (pausedMinutes > 0 ? addBusinessMinutes(rawDue, pausedMinutes, sbh) : rawDue).getTime();
      onTime = finishedAt.getTime() <= due;
    }
    if (finishedAt >= trendSince) {
      const key = monthKeyTh(finishedAt).key;
      const b = monthBuckets.get(key) ?? { closed: 0, onTime: 0 };
      b.closed++;
      if (onTime) b.onTime++;
      monthBuckets.set(key, b);
    }

    const inNow = finishedAt >= cutNow;
    const inPrev = !inNow && finishedAt >= prevSince;
    if (!inNow && !inPrev) continue;
    // เวลาเฉลี่ยนี้คือ "เวลาที่ผ่านไปจริง" ไม่ใช่เทียบ SLA — ตั้งใจไม่หักเวลาหยุดนาฬิกา (คนละเรื่อง
    // จาก overdue/แนวโน้ม % ด้านบน) ดูคอมเมนต์ที่การ์ด "ความเร็วในการทำงาน" บนหน้าประกอบ
    const resolveMins = businessMinutesBetween(c.createdAt, finishedAt, sbh);
    (inNow ? resolveNow : resolvePrev).push(resolveMins);
    if (c.respondedAt) {
      (inNow ? respondNow : respondPrev).push(businessMinutesBetween(c.createdAt, c.respondedAt, sbh));
    }
  }

  const avg = (list: number[]) => (list.length > 0 ? list.reduce((s, x) => s + x, 0) / list.length : null);
  const slaTrend: SlaTrendPoint[] = trailingMonthKeysTh(TREND_MONTHS, nowDate).map(({ key, label }) => {
    const b = monthBuckets.get(key) ?? { closed: 0, onTime: 0 };
    return { month: key, label, closed: b.closed, onTime: b.onTime, pct: b.closed > 0 ? Math.round((b.onTime / b.closed) * 100) : null };
  });

  // ---- แท็บ "คำร้องทั้งหมด" — สร้างจาก windowRequests/designWindowRows ที่ query มาแล้ว ไม่ยิง
  // query เพิ่มเลย (ฐานเดียวกับ KPI: "แจ้งเข้ามาในช่วงที่เลือก" — ดู docs/adr/0015)
  //
  // ⚠️ กรองเฉพาะ stream ที่ยัง active (ชุดเดียวกับ `streams` ที่การ์ดสรุปต่อส่วนงานใช้) — ไม่งั้นถ้ามี
  // คำร้องของ stream ที่ถูกปิดใช้งานไปแล้วแจ้งเข้ามาในช่วงนี้ (เคสหายาก แต่เป็นไปได้ในทางทฤษฎี) แถวนั้น
  // จะโผล่ในตารางแต่ไม่ถูกนับในการ์ดสรุปของ stream ไหนเลย ผลรวมชิปจะไม่เท่ากับจำนวนแถวจริง ----
  const activeStreamCodes = new Set(streams.map((s) => s.code));
  const reportTickets: ReportTicketRow[] = windowRequests
    .filter((r) => activeStreamCodes.has(r.stream.code))
    .map((r) => ({
    id: r.id, requestNo: r.requestNo, status: r.status, priority: r.priority, createdAt: r.createdAt,
    closedAt: r.closedAt, respondedAt: r.respondedAt, assignedToEmail: r.assignedToEmail,
    description: r.description, reporterName: r.reporterName, departmentName: r.department?.name ?? null,
    streamCode: r.stream.code, streamName: r.stream.name, streamAccent: r.stream.accent ?? "neutral",
    convertedTicketCreatedAt: r.convertedTicketId && r.convertedTicket ? r.convertedTicket.createdAt : null,
    pauses: r.pauses,
  }));
  const reportDesigns: ReportDesignRow[] = designWindowRows.map((d) => ({
    id: d.id, requestNo: d.requestNo, status: d.status, createdAt: d.createdAt, acceptedAt: d.acceptedAt,
    requestedDueDate: d.requestedDueDate, committedDueDate: d.committedDueDate,
    deliveredAt: d.deliveredAt, closedAt: d.closedAt,
    requesterName: d.requesterName, departmentName: d.department?.name ?? null, title: d.title,
    pauses: d.pauses,
  }));

  const slaCtx = {
    range, businessHours: bh.config, now: nowDate,
    slaMinutes: cfg.slaResolveMinutes, slaDefaultMinutes: cfg.slaDefaultMinutes,
    streamRespondMinutes: streamSla.streamRespondMinutes, streamResolveMinutes: streamSla.streamResolveMinutes,
  };
  const slaByStream = reportTickets.length > 0 ? computeAllStreamSla(reportTickets, slaCtx) : new Map<string, SlaSummary>();
  const requestsTabStreams: RequestsTabStreamRow[] = streams.map((s) => ({
    code: s.code, name: s.name, accent: s.accent ?? "neutral",
    intake: reportTickets.filter((t) => t.streamCode === s.code).length,
    finished: stats.get(s.code)?.finished ?? 0,
    openNow: stats.get(s.code)?.open ?? 0,
    sla: slaByStream.get(s.code) ?? { intake: 0, ontime: null, total: null, waiting: 0, pct: null },
  }));
  const requestsTab: RequestsTabData = {
    rows: buildAllRequestsRows(reportTickets, reportDesigns, slaCtx, statusLabels),
    streams: requestsTabStreams,
    design: { intake: designIntake, finished: design.finished, openNow: design.open },
    programmerCombinedSla: reportTickets.length > 0
      ? computeProgrammerCombinedSla(reportTickets, slaCtx)
      : { intake: 0, ontime: null, total: null, waiting: 0, pct: null },
  };

  const streamList = [...stats.values()];
  return {
    minutesPerDay: minutesPerDay(bh.config),
    streams: streamList,
    design,
    totals: {
      open: streamList.reduce((s, x) => s + x.open, 0) + design.open,
      overdue: streamList.reduce((s, x) => s + x.overdue, 0) + design.overdue,
      unassigned: streamList.reduce((s, x) => s + x.unassigned, 0),
      newToday: streamList.reduce((s, x) => s + x.newToday, 0) + design.newToday,
      finished: streamList.reduce((s, x) => s + x.finished, 0) + design.finished,
    },
    urgent: urgent.sort((a, b) => b.rank - a.rank).slice(0, URGENT_LIMIT),
    workload: [...workload.values()].sort((a, b) => b.overdue - a.overdue || b.open - a.open).slice(0, WORKLOAD_LIMIT),
    intake,
    intakeUnit,
    intakeMax: Math.max(1, ...intake.map((d) => d.total)),
    slaTrend,
    speed: {
      respondMinutes: avg(respondNow),
      resolveMinutes: avg(resolveNow),
      prevRespondMinutes: avg(respondPrev),
      prevResolveMinutes: avg(resolvePrev),
      respondSample: respondNow.length,
      resolveSample: resolveNow.length,
      prevRespondSample: respondPrev.length,
      prevResolveSample: resolvePrev.length,
    },
    topDepartments,
    requestsTab,
  };
}
