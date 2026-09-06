import "server-only";
import { prisma } from "@/lib/prisma";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { addBusinessMinutes, businessMinutesBetween } from "@/lib/business-hours";
import { mergeStreamSla, slaMinutesFor } from "@/lib/stream-sla";
import { computePausedBusinessMinutes } from "@/lib/work-pause";
import { computeEffectiveDueDate } from "@/lib/design/pause";
import { isProgrammerStream, streamBoardHref } from "@/lib/programmer-workflow";
import { DESIGN_STATUS_META, DESIGN_STATUS_ORDER } from "@/lib/design/status";
import { TH_TIME_ZONE } from "@/lib/utils";

/** จำนวนงานค้างแยกตามขั้นของงาน — คีย์เป็นสถานะดิบ ป้ายมาจาก cfg.statusLabels */
export type StatusSlice = { key: string; label: string; count: number; accent: string };

export type StreamStat = {
  code: string;
  name: string;
  href: string;
  /** งานที่ยังไม่จบและนาฬิกายังไม่หยุด (ไม่รวม converted/testing — ต่างจาก isOpenish ของบอร์ดโดย
   *  ตั้งใจ: หน้านี้แยก "ค้างจริง" ออกจาก "ส่งต่อแล้วรอฝ่ายอื่น" เป็นเลขคนละตัว ดู handedOff) */
  open: number;
  /** ส่งต่อ/ส่งมอบไปแล้ว รอฝ่ายอื่นยืนยัน (converted ของ IT / testing ของโปรแกรมเมอร์) — นาฬิกา SLA
   *  หยุดแล้ว ไม่ใช่ความล่าช้าของทีมนี้อีกต่อไป แต่ยังไม่ใช่ "ปิดจบ" จึงแยกนับจาก open */
  handedOff: number;
  /** เกินกำหนดจริง (แก้เสร็จสำหรับ it_support / ตอบรับสำหรับ HIS-CRM ตาม stream นั้น — เหมือนบอร์ด
   *  ปฏิบัติการเป๊ะ) — ไม่นับงานที่หยุดนาฬิกาแล้ว (converted/testing) */
  overdue: number;
  unassigned: number;
  /** ใบที่แจ้งเข้ามาวันนี้ (เวลาไทย) */
  newToday: number;
  /** ปิดงานไปแล้วใน 7 วันล่าสุด (นับ converted เป็นจบแล้วเหมือน KPI M2) */
  closed7d: number;
  /** อายุของใบที่ค้างนานที่สุด (ชั่วโมงจริง ไม่ใช่ชั่วโมงทำการ) — null = ไม่มีงานค้าง (ไม่นับใบที่
   *  ส่งต่อไปแล้ว) */
  oldestOpenHours: number | null;
  byStatus: StatusSlice[];
};

/** สรุปงานกราฟิก (DesignRequest) — คนละชนิดจาก StreamStat โดยตั้งใจ เพราะผูกกับ RepairRequest ทั้งดุ้น
 *  (byStatus/href/unassigned ของ StreamStat มาจากป้าย/ตารางของกระดานซ่อม ใช้กับงานกราฟิกไม่ได้) */
export type DesignStat = {
  href: string;
  open: number;
  /** เกินกำหนดจริง (คิดจาก computeEffectiveDueDate เหมือน KPI G1 — หักเวลาหยุดนาฬิกาแล้ว) นับเฉพาะ
   *  งานที่ยืนยันวันส่งแล้วเท่านั้น (ยังไม่ยืนยัน = ตัดสินเกินกำหนดไม่ได้ ดู unconfirmed) */
  overdue: number;
  /** ยังไม่ยืนยันวันส่ง (committedDueDate=null) — ใช้แทน "ยังไม่มอบหมาย" ของ StreamStat เพราะทีม
   *  กราฟิกตอนนี้มีคนเดียว มอบหมายไม่ใช่คอขวดจริงเท่ากับการยังไม่ยืนยันวันส่ง */
  unconfirmed: number;
  newToday: number;
  closed7d: number;
  oldestOpenHours: number | null;
  byStatus: StatusSlice[];
};

/** แถวใน "คิวที่ต้องรีบที่สุด" — รวมทุก stream ไว้ที่เดียว เรียงตามความเร่งด่วนจริง */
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

/** ภาระงานรายคน (เฉพาะงานที่ยังไม่จบ) */
export type WorkloadRow = { email: string; name: string; open: number; overdue: number };

/** ปริมาณงานที่แจ้งเข้ามารายวัน 14 วันล่าสุด (เวลาไทย) */
export type IntakePoint = { day: string; label: string; total: number };

/** % งานที่ปิดทันกำหนดรายเดือน — pct = null เมื่อเดือนนั้นไม่มีใบปิดเลย (ห้ามแสดงเป็น 0%) */
export type SlaTrendPoint = { month: string; label: string; closed: number; onTime: number; pct: number | null };

/**
 * เวลาเฉลี่ย (นาทีทำการ) ของงานที่ปิดใน 30 วันล่าสุด เทียบกับ 30 วันก่อนหน้า
 * null = ไม่มีตัวอย่างมากพอในช่วงนั้น (ไม่ใช่ 0)
 */
export type SpeedStat = {
  respondMinutes: number | null;
  resolveMinutes: number | null;
  prevRespondMinutes: number | null;
  prevResolveMinutes: number | null;
  respondSample: number;
  resolveSample: number;
};

/** แผนกที่แจ้งเข้ามามากที่สุดใน 30 วันล่าสุด */
export type DepartmentLoad = { name: string; count: number };

export type ServiceDeskOverview = {
  streams: StreamStat[];
  design: DesignStat;
  totals: { open: number; overdue: number; unassigned: number; newToday: number; closed7d: number };
  urgent: UrgentRow[];
  workload: WorkloadRow[];
  intake: IntakePoint[];
  /** ยอดสูงสุดของกราฟรายวัน — ใช้คิดความสูงแท่ง (คำนวณฝั่ง server ให้ตรงกันทั้งสองฝั่ง) */
  intakeMax: number;
  slaTrend: SlaTrendPoint[];
  speed: SpeedStat;
  topDepartments: DepartmentLoad[];
};

// นาฬิกา SLA หยุดตอนนี้เหมือนกันทั้ง 2 ฝั่ง (converted ของ IT / testing ของโปรแกรมเมอร์) — งานส่งมอบ
// แล้วรอฝ่ายอื่นยืนยัน ไม่ใช่ความล่าช้าของทีมที่ดูแล stream นั้นอีกต่อไป — เก็บแยกจาก "ค้างจริง"
// (open) เป็นเลขคนละตัว (handedOff) ไม่ใช่ isOpenish ของบอร์ด (shared.ts) ที่ไม่รวม converted/testing
// อยู่แล้วแต่ก็ไม่รวม on_hold เข้ามาด้วย — ที่นี่ไม่เอา on_hold เข้ามาเลยเช่นกัน (สถานะเลิกใช้แล้ว)
const CLOCK_STOPPED_STATUSES = new Set(["converted", "testing"]);

/** สีของแต่ละขั้นบนแถบสัดส่วน — คีย์เดียวกับ ACCENT ของกระดาน (repairs/requests/shared.ts) */
const STATUS_ACCENT: Record<string, string> = {
  new: "rose",
  reviewing: "amber",
  waiting_parts: "violet",
};

/** ลำดับที่ควรอ่านบนแถบสัดส่วน (ซ้าย = ยังไม่มีใครแตะ) — ตัดหมวดที่นาฬิกาหยุดแล้วออก (แยกเป็น
 *  handedOff ต่างหาก ไม่ปนกับแถบนี้ ไม่งั้นผลรวมแถบจะไม่เท่ากับ open) */
const STATUS_ORDER = ["new", "reviewing", "waiting_parts"];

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
const INTAKE_DAYS = 14;
/** ช่วงที่ใช้จัดอันดับแผนก + คิดเวลาเฉลี่ย (และช่วงก่อนหน้าอีกเท่ากันเพื่อเทียบ) */
const RECENT_DAYS = 30;
const TREND_MONTHS = 6;
const TOP_DEPARTMENTS = 5;
const URGENT_LIMIT = 8;
const WORKLOAD_LIMIT = 6;
const PRIORITY_RANK: Record<string, number> = { high: 3, medium: 2, low: 1 };

const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TH_TIME_ZONE });
const dayLabel = (d: Date) => d.toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: TH_TIME_ZONE });
const monthKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TH_TIME_ZONE }).slice(0, 7);
const monthLabel = (d: Date) => d.toLocaleDateString("th-TH", { month: "short", year: "2-digit", timeZone: TH_TIME_ZONE });

/**
 * มุมมองรวมของหัวหน้าทีม/ผู้จัดการ (/service-desk-overview) — สรุปงานบริการทั้ง 3 ประเภท
 * (IT support / HIS / CRM) ไว้ที่เดียว **ไม่ใช่กระดานปฏิบัติการ** (ดู CLAUDE.md "แยกหน้า HIS/CRM")
 * กดเข้าไปทำงานจริงต้องไปที่บอร์ดของ stream นั้น หรือหน้ารายละเอียดคำร้องรายใบ
 *
 * ตั้งใจให้เบา: ดึงเฉพาะฟิลด์ที่ใช้นับ/แสดงบรรทัดเดียว ไม่ toRow()/ไม่ sign รูปแนบเหมือนบอร์ดจริง
 */
export async function loadServiceDeskOverview(): Promise<ServiceDeskOverview> {
  const now = Date.now();
  const since = new Date(now - RECENT_DAYS * DAY_MS);
  const intakeSince = new Date(now - INTAKE_DAYS * DAY_MS);
  const prevSince = new Date(now - 2 * RECENT_DAYS * DAY_MS);
  // เดินจากวันที่ 1 ของเดือนแรกในหน้าต่างย้อนหลัง — เดิมคูณ 31 วัน/เดือนทำให้เดือนเก่าสุดครอบไม่เต็มเดือน
  // (จำนวนใบที่ปิดในเดือนนั้นต่ำกว่าจริง ทำให้ % เพี้ยน) ใช้วันที่ 1 กันปัญหาเดือนสั้น/ยาวไปด้วยในตัว
  const trendAnchor = new Date(now);
  trendAnchor.setDate(1);
  trendAnchor.setMonth(trendAnchor.getMonth() - (TREND_MONTHS - 1));
  const trendSince = trendAnchor;
  const week = new Date(now - 7 * DAY_MS);
  const today = dayKey(new Date(now));

  const [cfg, bh, streams] = await Promise.all([
    getTicketConfig(),
    loadBusinessHours(),
    prisma.requestStream.findMany({
      where: { deletedAt: null, active: true },
      orderBy: { sortOrder: "asc" },
      select: { code: true, name: true, accent: true },
    }),
  ]);

  const streamSlaSelect = { slaResolveMinutes: true, slaRespondMinutes: true, slaDefaultMinutes: true } as const;

  const [openRows, recent, closedRecent, staff, designRows] = await Promise.all([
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
    // 30 วันล่าสุด — ใช้ทั้งกราฟงานเข้ารายวัน (ตัดเหลือ 14 วัน) และอันดับแผนกที่แจ้งมากที่สุด
    prisma.repairRequest.findMany({
      where: { deletedAt: null, createdAt: { gte: since } },
      select: { createdAt: true, department: { select: { name: true } } },
    }),
    // ใบที่จบแล้วย้อนหลัง ~6 เดือน (ปิดจริง หรือส่งต่อเป็นใบซ่อมแล้ว — นับ converted เป็นจบเหมือน
    // KPI M2 ไม่ใช่แค่ status="closed" ไม่งั้นยอด "ปิด 7 วัน"/แนวโน้มต่ำกว่าจริง) — ใช้ทำยอด "ปิด 7
    // วัน", แนวโน้ม % ทันกำหนด และเวลาเฉลี่ย
    prisma.repairRequest.findMany({
      where: {
        deletedAt: null,
        OR: [
          { closedAt: { gte: trendSince } },
          { convertedTicket: { createdAt: { gte: trendSince } } },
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
    // งานกราฟิก — ช่องรับงานอีกช่องที่หน้านี้เคยไม่ครอบเลย (มี /design, KPI G1/G3, alert แยกอยู่แล้ว)
    // ดึงทั้งงานที่ยังไม่จบ **และ** งานที่ส่งมอบไปใน 7 วันล่าสุด — การ์ด "ปิดงาน 7 วันล่าสุด" ที่หัวหน้า
    // นับทุกช่องรับงาน (open/overdue/newToday ก็รวมงานกราฟิกแล้ว) ถ้าไม่ดึงงานที่ส่งมอบมาด้วย ตัวเลข
    // นั้นจะนับเฉพาะคำร้องอย่างเดียวโดยไม่มีใครรู้ (เจอตอนทดสอบจริง 2569-09-06)
    prisma.designRequest.findMany({
      where: {
        deletedAt: null,
        OR: [
          { status: { notIn: ["delivered", "cancelled"] } },
          { deliveredAt: { gte: week } },
        ],
      },
      select: {
        id: true, status: true, createdAt: true, requestedDueDate: true, committedDueDate: true, deliveredAt: true,
        pauses: { select: { startedAt: true, endedAt: true } },
      },
    }),
  ]);

  const nameByEmail = new Map(staff.map((s) => [s.email, s.fullName?.trim() || s.email] as const));
  // ป้ายสถานะที่แอดมินตั้งเองได้ — cfg.statusLabels พิมพ์ไว้แคบกว่า enum จริง (ไม่มี on_hold ที่เลิกใช้)
  // จึงอ่านผ่านตัวช่วยนี้แทนการ index ตรง ๆ
  const statusLabels = cfg.statusLabels as Record<string, string | undefined>;

  type SlaStream = { code: string; slaResolveMinutes: unknown; slaRespondMinutes: unknown; slaDefaultMinutes: number | null };

  /** เกินกำหนดจริงไหม — ใช้ mergeStreamSla ตัวเดียวกับกระดาน/KPI เสมอ it_support วัดที่เส้นตายแก้เสร็จ
   *  (M2) · HIS/CRM วัดที่เส้นตายตอบรับ (P1) — ตรงกับชิปบนบอร์ดจริง ห้ามคำนวณ SLA เองแยกจากนี้ */
  function isOverdue(r: {
    priority: string; createdAt: Date; respondedAt: Date | null;
    stream: SlaStream; pauses: { startedAt: Date; endedAt: Date | null }[]; finishedAt: Date | null;
  }): boolean {
    const sla = mergeStreamSla(r.stream, cfg);
    if (isProgrammerStream(r.stream.code)) {
      // P1 ไม่หักเวลาหยุดนาฬิกา (การรับเรื่องเกิดก่อนจะรู้ว่าต้องหยุดรออะไร)
      const due = addBusinessMinutes(r.createdAt, slaMinutesFor(sla.respondMinutes, r.priority, sla.defaultMinutes), bh.config).getTime();
      if (r.respondedAt) return r.respondedAt.getTime() > due;
      return now > due;
    }
    const pausedMinutes = computePausedBusinessMinutes(r.pauses, { hardStop: r.finishedAt ?? new Date(now), cfg: bh.config });
    const rawDue = addBusinessMinutes(r.createdAt, slaMinutesFor(sla.resolveMinutes, r.priority, sla.defaultMinutes), bh.config);
    const due = (pausedMinutes > 0 ? addBusinessMinutes(rawDue, pausedMinutes, bh.config) : rawDue).getTime();
    if (r.finishedAt) return r.finishedAt.getTime() > due;
    return now > due;
  }

  // ---- สรุปต่อ stream ----
  const stats = new Map<string, StreamStat>();
  const statusCounts = new Map<string, Map<string, number>>();
  for (const s of streams) {
    stats.set(s.code, {
      code: s.code, name: s.name, href: streamBoardHref(s.code),
      open: 0, handedOff: 0, overdue: 0, unassigned: 0, newToday: 0, closed7d: 0, oldestOpenHours: null, byStatus: [],
    });
    statusCounts.set(s.code, new Map());
  }

  const workload = new Map<string, WorkloadRow>();
  const urgent: (UrgentRow & { rank: number })[] = [];

  for (const r of openRows) {
    const stat = stats.get(r.stream.code);
    const bucket = statusCounts.get(r.stream.code);
    if (!stat || !bucket) continue; // stream ที่ถูกปิดใช้งานไปแล้ว — ไม่มีหน้าให้กดไปดูต่อ

    if (CLOCK_STOPPED_STATUSES.has(r.status)) {
      // ส่งต่อ/ส่งมอบไปแล้ว รอฝ่ายอื่น — นาฬิกาหยุดแล้ว ไม่นับเป็นงานค้าง/เกินกำหนด/ภาระงานอีกต่อไป
      stat.handedOff++;
      continue;
    }

    stat.open++;
    if (!r.assignedToEmail) stat.unassigned++;
    if (dayKey(r.createdAt) === today) stat.newToday++;

    const ageHours = Math.max(0, (now - r.createdAt.getTime()) / HOUR_MS);
    if (stat.oldestOpenHours === null || ageHours > stat.oldestOpenHours) stat.oldestOpenHours = ageHours;
    bucket.set(r.status, (bucket.get(r.status) ?? 0) + 1);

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

  for (const c of closedRecent) {
    const finishedAt = c.convertedTicket?.createdAt ?? c.closedAt;
    if (!finishedAt || finishedAt < week) continue;
    const stat = stats.get(c.stream.code);
    if (stat) stat.closed7d++;
  }

  for (const stat of stats.values()) {
    const bucket = statusCounts.get(stat.code);
    if (!bucket) continue;
    stat.byStatus = [...bucket.entries()]
      .sort((a, b) => STATUS_ORDER.indexOf(a[0]) - STATUS_ORDER.indexOf(b[0]))
      .map(([key, count]) => ({ key, label: statusLabels[key] ?? key, count, accent: STATUS_ACCENT[key] ?? "neutral" }));
  }

  // ---- งานกราฟิก ----
  const designBucket = new Map<string, number>();
  const design: DesignStat = { href: "/design", open: 0, overdue: 0, unconfirmed: 0, newToday: 0, closed7d: 0, oldestOpenHours: null, byStatus: [] };
  for (const d of designRows) {
    // งานที่ส่งมอบ/ยกเลิกไปแล้วเข้ามาใน query นี้เฉพาะเพื่อนับ closed7d — ไม่ใช่งานค้าง ห้ามนับเข้า
    // open/byStatus/overdue/oldestOpenHours (ไม่งั้นแถบสัดส่วนจะรวมเกิน open เหมือนบั๊กของฝั่งคำร้อง)
    if (d.status === "delivered" || d.status === "cancelled") {
      if (d.deliveredAt && d.deliveredAt >= week) design.closed7d++;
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
    const pausedMin = computePausedBusinessMinutes(d.pauses, { hardStop: d.deliveredAt ?? new Date(now), cfg: bh.config });
    const effectiveDue = computeEffectiveDueDate(d.committedDueDate, pausedMin, bh.config).getTime();
    if (now > effectiveDue) design.overdue++;
  }
  design.byStatus = [...designBucket.entries()]
    .sort((a, b) => DESIGN_STATUS_ORDER.indexOf(a[0] as never) - DESIGN_STATUS_ORDER.indexOf(b[0] as never))
    .map(([key, count]) => ({
      key, count,
      label: DESIGN_STATUS_META[key as keyof typeof DESIGN_STATUS_META]?.label ?? key,
      accent: DESIGN_STATUS_ACCENT[key] ?? "neutral",
    }));

  // ---- ปริมาณงานที่แจ้งเข้ามารายวัน + อันดับแผนก ----
  const perDay = new Map<string, number>();
  const perDept = new Map<string, number>();
  for (const r of recent) {
    if (r.createdAt >= intakeSince) {
      const k = dayKey(r.createdAt);
      perDay.set(k, (perDay.get(k) ?? 0) + 1);
    }
    const dept = r.department?.name ?? "ไม่ระบุแผนก";
    perDept.set(dept, (perDept.get(dept) ?? 0) + 1);
  }
  const topDepartments: DepartmentLoad[] = [...perDept.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, TOP_DEPARTMENTS);

  // ---- แนวโน้ม % ทันกำหนด + เวลาเฉลี่ย ----
  // "ทันกำหนด" ต่อ stream: it_support = ปิดก่อนเส้นตายแก้เสร็จ (เหมือน KPI M2) · HIS/CRM = ตอบรับ
  // ก่อนเส้นตายตอบรับ (เหมือน KPI P1) — ตรงกับชิปบนบอร์ดของแต่ละประเภท ไม่ใช่สูตรเดียวปนกันทุก stream
  // เหมือนเดิม (แก้ 2569-09-06 — ดู row-mapper.ts ที่เตือนห้ามคำนวณ SLA เองแยกจาก mergeStreamSla)
  const monthBuckets = new Map<string, { closed: number; onTime: number }>();
  const respondNow: number[] = [];
  const resolveNow: number[] = [];
  const respondPrev: number[] = [];
  const resolvePrev: number[] = [];
  const cutNow = new Date(now - RECENT_DAYS * DAY_MS);

  for (const c of closedRecent) {
    const finishedAt = c.convertedTicket?.createdAt ?? c.closedAt;
    if (!finishedAt) continue;
    const sla = mergeStreamSla(c.stream, cfg);
    const programmer = isProgrammerStream(c.stream.code);
    let onTime: boolean;
    if (programmer) {
      const dueRespond = addBusinessMinutes(c.createdAt, slaMinutesFor(sla.respondMinutes, c.priority, sla.defaultMinutes), bh.config).getTime();
      onTime = c.respondedAt != null && c.respondedAt.getTime() <= dueRespond;
    } else {
      const pausedMinutes = computePausedBusinessMinutes(c.pauses, { hardStop: finishedAt, cfg: bh.config });
      const rawDue = addBusinessMinutes(c.createdAt, slaMinutesFor(sla.resolveMinutes, c.priority, sla.defaultMinutes), bh.config);
      const due = (pausedMinutes > 0 ? addBusinessMinutes(rawDue, pausedMinutes, bh.config) : rawDue).getTime();
      onTime = finishedAt.getTime() <= due;
    }
    const key = monthKey(finishedAt);
    const b = monthBuckets.get(key) ?? { closed: 0, onTime: 0 };
    b.closed++;
    if (onTime) b.onTime++;
    monthBuckets.set(key, b);

    const inNow = finishedAt >= cutNow;
    const inPrev = !inNow && finishedAt >= prevSince;
    if (!inNow && !inPrev) continue;
    // เวลาเฉลี่ยนี้คือ "เวลาที่ผ่านไปจริง" ไม่ใช่เทียบ SLA — ตั้งใจไม่หักเวลาหยุดนาฬิกา (คนละเรื่อง
    // จาก overdue/แนวโน้ม % ด้านบน) ดูคอมเมนต์ที่การ์ด "ความเร็วในการทำงาน" บนหน้าประกอบ
    const resolveMins = businessMinutesBetween(c.createdAt, finishedAt, bh.config);
    (inNow ? resolveNow : resolvePrev).push(resolveMins);
    if (c.respondedAt) {
      (inNow ? respondNow : respondPrev).push(businessMinutesBetween(c.createdAt, c.respondedAt, bh.config));
    }
  }

  const avg = (list: number[]) => (list.length > 0 ? list.reduce((s, x) => s + x, 0) / list.length : null);
  const slaTrend: SlaTrendPoint[] = [];
  for (let i = TREND_MONTHS - 1; i >= 0; i--) {
    // เดินทีละเดือนจากวันที่ 15 กันปัญหาเดือนสั้น/ยาว (28 vs 31 วัน) ทำให้ข้ามหรือซ้ำเดือน
    const d = new Date(now);
    d.setDate(15);
    d.setMonth(d.getMonth() - i);
    const key = monthKey(d);
    const b = monthBuckets.get(key) ?? { closed: 0, onTime: 0 };
    slaTrend.push({
      month: key, label: monthLabel(d), closed: b.closed, onTime: b.onTime,
      pct: b.closed > 0 ? Math.round((b.onTime / b.closed) * 100) : null,
    });
  }
  const intake: IntakePoint[] = [];
  for (let i = INTAKE_DAYS - 1; i >= 0; i--) {
    const d = new Date(now - i * DAY_MS);
    const key = dayKey(d);
    intake.push({ day: key, label: dayLabel(d), total: perDay.get(key) ?? 0 });
  }

  const streamList = [...stats.values()];
  return {
    streams: streamList,
    design,
    totals: {
      open: streamList.reduce((s, x) => s + x.open, 0) + design.open,
      overdue: streamList.reduce((s, x) => s + x.overdue, 0) + design.overdue,
      unassigned: streamList.reduce((s, x) => s + x.unassigned, 0),
      newToday: streamList.reduce((s, x) => s + x.newToday, 0) + design.newToday,
      closed7d: streamList.reduce((s, x) => s + x.closed7d, 0) + design.closed7d,
    },
    urgent: urgent.sort((a, b) => b.rank - a.rank).slice(0, URGENT_LIMIT),
    workload: [...workload.values()].sort((a, b) => b.overdue - a.overdue || b.open - a.open).slice(0, WORKLOAD_LIMIT),
    intake,
    intakeMax: Math.max(1, ...intake.map((d) => d.total)),
    slaTrend,
    speed: {
      respondMinutes: avg(respondNow),
      resolveMinutes: avg(resolveNow),
      prevRespondMinutes: avg(respondPrev),
      prevResolveMinutes: avg(resolvePrev),
      respondSample: respondNow.length,
      resolveSample: resolveNow.length,
    },
    topDepartments,
  };
}
