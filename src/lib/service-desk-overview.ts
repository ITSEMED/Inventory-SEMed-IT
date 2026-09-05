import "server-only";
import { prisma } from "@/lib/prisma";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { addBusinessHours, businessMinutesBetween } from "@/lib/business-hours";
import { TH_TIME_ZONE } from "@/lib/utils";

/** จำนวนงานค้างแยกตามขั้นของงาน — คีย์เป็นสถานะดิบ ป้ายมาจาก cfg.statusLabels */
export type StatusSlice = { key: string; label: string; count: number; accent: string };

export type StreamStat = {
  code: string;
  name: string;
  href: string;
  /** งานที่ยังไม่จบ (ทุกสถานะยกเว้น closed/on_hold — รวม "รอทดสอบ"/"ส่งซ่อมอยู่" ด้วย) */
  open: number;
  /** เกินกำหนดจริง (คิดจาก SLA แก้ไขเสร็จ เหมือนบอร์ดปฏิบัติการ) — ไม่นับงานที่หยุดนาฬิกาแล้ว (converted/testing) */
  overdue: number;
  unassigned: number;
  /** ใบที่แจ้งเข้ามาวันนี้ (เวลาไทย) */
  newToday: number;
  /** ปิดงานไปแล้วใน 7 วันล่าสุด — ใช้ดูว่าคิวที่ค้างอยู่กำลังถูกระบายจริงไหม */
  closed7d: number;
  /** อายุของใบที่ค้างนานที่สุด (ชั่วโมงจริง ไม่ใช่ชั่วโมงทำการ) — null = ไม่มีงานค้าง */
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

const STREAM_HREF: Record<string, string> = { it_support: "/repairs/requests", his: "/his", crm: "/crm" };
// นาฬิกา SLA หยุดตอนนี้เหมือนกันทั้ง 2 ฝั่ง (converted ของ IT / testing ของโปรแกรมเมอร์) — งานส่งมอบ
// แล้วรอฝ่ายอื่นยืนยัน ไม่ใช่ความล่าช้าของทีมที่ดูแล stream นั้นอีกต่อไป
const CLOCK_STOPPED_STATUSES = new Set(["closed", "on_hold", "converted", "testing"]);

/** สีของแต่ละขั้นบนแถบสัดส่วน — คีย์เดียวกับ ACCENT ของกระดาน (repairs/requests/shared.ts) */
const STATUS_ACCENT: Record<string, string> = {
  new: "rose",
  reviewing: "amber",
  waiting_parts: "violet",
  converted: "sky",
  testing: "sky",
};

/** ลำดับที่ควรอ่านบนแถบสัดส่วน (ซ้าย = ยังไม่มีใครแตะ) */
const STATUS_ORDER = ["new", "reviewing", "waiting_parts", "testing", "converted"];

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
  const trendSince = new Date(now - TREND_MONTHS * 31 * DAY_MS);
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

  const [openRows, recent, closedRecent, staff] = await Promise.all([
    prisma.repairRequest.findMany({
      where: { deletedAt: null, status: { notIn: ["closed", "on_hold"] } },
      select: {
        id: true, requestNo: true, status: true, priority: true, createdAt: true, assignedToEmail: true,
        description: true, reporterName: true,
        department: { select: { name: true } },
        stream: { select: { code: true, name: true, accent: true } },
      },
    }),
    // 30 วันล่าสุด — ใช้ทั้งกราฟงานเข้ารายวัน (ตัดเหลือ 14 วัน) และอันดับแผนกที่แจ้งมากที่สุด
    prisma.repairRequest.findMany({
      where: { deletedAt: null, createdAt: { gte: since } },
      select: { createdAt: true, department: { select: { name: true } } },
    }),
    // ใบที่ปิดแล้วย้อนหลัง ~6 เดือน — ใช้ทั้งยอด "ปิด 7 วัน", แนวโน้ม % ทันกำหนด และเวลาเฉลี่ย
    prisma.repairRequest.findMany({
      where: { deletedAt: null, status: "closed", closedAt: { gte: trendSince } },
      select: { createdAt: true, closedAt: true, respondedAt: true, priority: true, stream: { select: { code: true } } },
    }),
    prisma.appUser.findMany({ where: { isActive: true }, select: { email: true, fullName: true } }),
  ]);

  const nameByEmail = new Map(staff.map((s) => [s.email, s.fullName?.trim() || s.email] as const));
  // ป้ายสถานะที่แอดมินตั้งเองได้ — cfg.statusLabels พิมพ์ไว้แคบกว่า enum จริง (ไม่มี on_hold ที่เลิกใช้)
  // จึงอ่านผ่านตัวช่วยนี้แทนการ index ตรง ๆ
  const statusLabels = cfg.statusLabels as Record<string, string | undefined>;

  // ---- สรุปต่อ stream ----
  const stats = new Map<string, StreamStat>();
  const statusCounts = new Map<string, Map<string, number>>();
  for (const s of streams) {
    stats.set(s.code, {
      code: s.code, name: s.name, href: STREAM_HREF[s.code] ?? "/repairs/requests",
      open: 0, overdue: 0, unassigned: 0, newToday: 0, closed7d: 0, oldestOpenHours: null, byStatus: [],
    });
    statusCounts.set(s.code, new Map());
  }

  const workload = new Map<string, WorkloadRow>();
  const urgent: (UrgentRow & { rank: number })[] = [];

  for (const r of openRows) {
    const stat = stats.get(r.stream.code);
    const bucket = statusCounts.get(r.stream.code);
    if (!stat || !bucket) continue; // stream ที่ถูกปิดใช้งานไปแล้ว — ไม่มีหน้าให้กดไปดูต่อ
    stat.open++;
    if (!r.assignedToEmail) stat.unassigned++;
    if (dayKey(r.createdAt) === today) stat.newToday++;

    const ageHours = Math.max(0, (now - r.createdAt.getTime()) / HOUR_MS);
    if (stat.oldestOpenHours === null || ageHours > stat.oldestOpenHours) stat.oldestOpenHours = ageHours;
    bucket.set(r.status, (bucket.get(r.status) ?? 0) + 1);

    let overdue = false;
    if (!CLOCK_STOPPED_STATUSES.has(r.status)) {
      const hours = cfg.slaHours[r.priority as keyof typeof cfg.slaHours] ?? cfg.slaDefault;
      overdue = now > addBusinessHours(r.createdAt, hours, bh.config).getTime();
      if (overdue) stat.overdue++;
    }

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
    if (!c.closedAt || c.closedAt < week) continue;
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
  // "ทันกำหนด" = ปิดก่อนเส้นตาย SLA แก้ไขเสร็จ (สูตรเดียวกับที่บอร์ดใช้ติดธงเกินกำหนด)
  const monthBuckets = new Map<string, { closed: number; onTime: number }>();
  const respondNow: number[] = [];
  const resolveNow: number[] = [];
  const respondPrev: number[] = [];
  const resolvePrev: number[] = [];
  const cutNow = new Date(now - RECENT_DAYS * DAY_MS);

  for (const c of closedRecent) {
    if (!c.closedAt) continue;
    const hours = cfg.slaHours[c.priority as keyof typeof cfg.slaHours] ?? cfg.slaDefault;
    const due = addBusinessHours(c.createdAt, hours, bh.config).getTime();
    const key = monthKey(c.closedAt);
    const b = monthBuckets.get(key) ?? { closed: 0, onTime: 0 };
    b.closed++;
    if (c.closedAt.getTime() <= due) b.onTime++;
    monthBuckets.set(key, b);

    const inNow = c.closedAt >= cutNow;
    const inPrev = !inNow && c.closedAt >= prevSince;
    if (!inNow && !inPrev) continue;
    const resolveMins = businessMinutesBetween(c.createdAt, c.closedAt, bh.config);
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
    totals: {
      open: streamList.reduce((s, x) => s + x.open, 0),
      overdue: streamList.reduce((s, x) => s + x.overdue, 0),
      unassigned: streamList.reduce((s, x) => s + x.unassigned, 0),
      newToday: streamList.reduce((s, x) => s + x.newToday, 0),
      closed7d: streamList.reduce((s, x) => s + x.closed7d, 0),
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
