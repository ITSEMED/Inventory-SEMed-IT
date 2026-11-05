import "server-only";
import { prisma } from "@/lib/prisma";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import type { BusinessHoursConfig } from "@/lib/business-hours";
import { getRequestStreams } from "@/lib/stream-config";
import {
  type KpiCadence,
  type KpiDirection,
  type KpiPeriod,
  type KpiUnit,
  type KpiValueMode,
  calendarMonthsOf,
  isEffectiveIn,
  isPeriodInFuture,
  periodsOfYear,
} from "./definitions";
import {
  type AutoInput,
  type DesignRequestInput,
  type KpiPeriodResult,
  type MetricSpec,
  computePeriod,
  summarizeYear,
} from "./compute";

/**
 * โหลดข้อมูล KPI ทั้งปีแล้วคำนวณผลให้ครบทุกงวด — จุดเดียวที่หน้าจอ/ไฟล์ส่งออกเรียกใช้
 *
 * ตั้งใจ query ข้อมูลต้นทาง (คำร้อง/ใบขอสิทธิ์/เหตุขัดข้อง) **ครั้งเดียวทั้งปี** แล้วให้แต่ละงวด
 * กรองเอาเอง — ถ้า query แยกรายเดือนจะยิง 12 ครั้งต่อ KPI หนึ่งข้อ
 */

export type KpiMetricView = MetricSpec & {
  id: number;
  name: string;
  role: string;
  objective: string | null;
  indicator: string | null;
  formula: string | null;
  targetText: string | null;
  verifierName: string | null;
  approverName: string | null;
  approverTitle: string | null;
  effectiveFromYear: number | null;
  effectiveFromMonth: number | null;
  effectiveToYear: number | null;
  effectiveToMonth: number | null;
  sortOrder: number;
  /** เกณฑ์ "ทันเวลา" ของ M1 (onboarding_ontime) เป็นวันทำการ — null = ค่าเริ่มต้น 1 วัน (ไม่มีผลกับ auto source อื่น) */
  onboardingWindowDays: number | null;
};

export type KpiPeriodView = KpiPeriodResult & {
  /** งวดนี้อยู่ในช่วงที่ KPI ข้อนี้มีผลบังคับใช้ไหม — นอกช่วง = ไม่แสดง/ไม่นับ */
  effective: boolean;
  locked: boolean;
  lockedAt: string | null;
  lockedBy: string | null;
  /** ปลดล็อกแล้วแต่ยังไม่ถูกล็อกซ้ำ — ล้างทิ้งทันทีที่ล็อกซ้ำ (ของถาวรอยู่ที่ /logs) ดู B6 ใน
   *  vectorized-marinating-thimble.md */
  unlockedReason: string | null;
  unlockedBy: string | null;
  note: {
    verifierName: string | null;
    reasonNotMet: string | null;
    rootCause: string | null;
    correctiveAction: string | null;
    owner: string | null;
    dueDate: string | null;
    fixStatus: string | null;
    remark: string | null;
  } | null;
};

export type KpiMetricYear = {
  metric: KpiMetricView;
  periods: KpiPeriodView[];
  summary: { inputs: Record<string, number | null>; value: number | null };
};

/** ต้นเดือน/สิ้นเดือนตามปฏิทินไทย (Vercel รัน UTC — ห้ามใช้ getMonth ตรง ๆ) */
const TH_OFFSET_MS = 7 * 60 * 60 * 1000;
function monthRange(year: number, months: number[]): { from: Date; to: Date } {
  const first = Math.min(...months);
  const last = Math.max(...months);
  return {
    from: new Date(Date.UTC(year, first - 1, 1, 0, 0, 0, 0) - TH_OFFSET_MS),
    to: new Date(Date.UTC(year, last, 0, 23, 59, 59, 999) - TH_OFFSET_MS),
  };
}

type SourceData = {
  tickets: { id: number; requestNo: string; createdAt: Date; priority: string; closedAt: Date | null; handedOffAt: Date | null; pauses: { startedAt: Date; endedAt: Date | null }[]; streamCode: string; respondedAt: Date | null; priorityChangedAt: Date | null; reporterName: string; departmentName: string | null; summary: string }[];
  onboardings: { approvedAt: Date | null; completedAt: Date | null }[];
  incidents: { id: number; category: "network" | "server" | "cloud"; detectedAt: Date; actionStartedAt: Date | null; mitigatedAt: Date | null; title: string }[];
  projects: { id: number; name: string; departmentName: string | null; completedAt: Date | null; departmentId: number | null; docStatus: "draft" | "submitted" | "reviewing" | "approved" }[];
  designRequests: DesignRequestInput[];
};

/** ดึงข้อมูลต้นทางของสูตรอัตโนมัติทั้งปีในครั้งเดียว */
async function loadSourceData(year: number): Promise<SourceData> {
  const from = new Date(Date.UTC(year, 0, 1) - TH_OFFSET_MS);
  const to = new Date(Date.UTC(year + 1, 0, 1, 0, 0, 0, -1) - TH_OFFSET_MS);

  const [requests, accessRequests, incidents, projects, designRequests] = await Promise.all([
    prisma.repairRequest.findMany({
      where: { deletedAt: null, createdAt: { gte: from, lte: to } },
      select: {
        id: true, requestNo: true,
        createdAt: true, priority: true, closedAt: true, status: true, convertedTicketId: true, updatedAt: true,
        respondedAt: true,
        priorityChangedAt: true,
        stream: { select: { code: true } },
        // เวลาที่แปลงเป็นใบซ่อมจริง = createdAt ของใบซ่อมที่ผูกอยู่ (ดูคอมเมนต์ที่ handedOffAt ด้านล่าง)
        convertedTicket: { select: { createdAt: true } },
        // ช่วง "รออะไหล่" ที่นาฬิกาหยุด — ต้องใช้ชุดเดียวกับกระดาน (row-mapper.ts) เสมอ
        pauses: { select: { startedAt: true, endedAt: true }, orderBy: { startedAt: "asc" } },
        // ใช้แค่แสดงในตาราง "ดูรายการ" ของ drill-down KPI — ไม่กระทบตัวเลขคำนวณเลย
        reporterName: true, reporterSurname: true, description: true,
        department: { select: { name: true } },
      },
    }),
    // ใบขอสิทธิ์ที่อนุมัติครบแล้ว + งานเปิดสิทธิ์ที่ต้องทำ (M1 ชุดเก่า) — ใบที่ลบเข้าถังขยะแล้วไม่นับ
    prisma.accessRequest.findMany({
      where: { kind: "grant", deletedAt: null, createdAt: { gte: new Date(from.getTime() - 90 * 86400000), lte: to } },
      select: {
        id: true,
        steps: { select: { decidedAt: true, decision: true } },
        tasks: { select: { doneAt: true } },
      },
    }),
    prisma.systemIncident.findMany({
      where: { deletedAt: null, detectedAt: { gte: from, lte: to } },
      select: { id: true, category: true, detectedAt: true, actionStartedAt: true, mitigatedAt: true, title: true },
    }),
    // Y1 นับตามปีปฏิทินที่ปิดจบจริง ไม่ใช่ปีงบ (fiscalYearBE) — กรองตรงที่ completedAt เท่านั้น
    // ไม่กรองด้วย fiscalYearBE เพราะโครงการที่เริ่มปีงบหนึ่งอาจปิดจบข้ามปีปฏิทินได้
    prisma.budgetProject.findMany({
      // deletedAt: null — โครงการที่ถูกลบเข้าถังขยะไปแล้วต้องไม่ถูกนับเป็นผลงาน KPI Y1 (พบตอน audit
      // โมดูลนี้ 2569-09-05) · docStatus ดึงมาด้วยเพื่อกรองในสูตร (Y1 ต้องอนุมัติแล้วด้วยถึงนับ —
      // ไม่ใช่แค่ status=done — กันตัวเลขที่ยื่น QMR นับโครงการที่ยังไม่เซ็นครบ)
      where: { completedAt: { gte: from, lte: to }, deletedAt: null },
      select: { id: true, name: true, completedAt: true, departmentId: true, docStatus: true, department: { select: { name: true } } },
    }),
    // G1/G3 นับจากวันที่ยืนยันส่ง (committedDueDate) / ส่งจริง (deliveredAt) / ที่ผู้ขอต้องการเบื้องต้น
    // (requestedDueDate สำหรับงานที่ยังไม่ยืนยัน) — ดึงแบบ OR ครอบทั้ง 3 แกนเวลา ไม่ใช้ createdAt
    // เป็นตัวกรองหลักเหมือนตารางอื่น เพราะงานที่แจ้งปีก่อนแต่ยืนยัน/ส่งงานปีนี้ต้องนับปีนี้
    prisma.designRequest.findMany({
      where: {
        deletedAt: null,
        OR: [
          { committedDueDate: { gte: from, lte: to } },
          { deliveredAt: { gte: from, lte: to } },
          { committedDueDate: null, requestedDueDate: { gte: from, lte: to } },
        ],
      },
      select: {
        id: true, requestNo: true,
        createdAt: true, acceptedAt: true, requestedDueDate: true, committedDueDate: true, deliveredAt: true, status: true,
        pauses: { select: { startedAt: true, endedAt: true } },
        title: true, requesterName: true, workType: true,
        department: { select: { name: true } },
      },
    }),
  ]);

  return {
    tickets: requests.map((r) => ({
      id: r.id,
      requestNo: r.requestNo,
      createdAt: r.createdAt,
      priority: r.priority,
      closedAt: r.closedAt,
      // นาฬิกา SLA หยุดถาวรตอนงานออกจากมือ IT ไปอยู่ที่ร้าน/รออะไหล่ผ่านใบซ่อม
      //
      // ⚠️ ห้ามผูกกับ "สถานะปัจจุบันเป็น converted" อีก (บั๊กจริงที่เจอ 2569-09-06 กับ RQ-20260903-0003):
      // เดิมใช้ `status === "converted" ? updatedAt : null` ซึ่งแปลว่านาฬิกาหยุดเฉพาะ**ตอนที่ใบยังค้าง
      // อยู่ในสถานะนั้น** พอช่างรับของกลับมาแล้วปิดคำร้อง สถานะเปลี่ยนเป็น closed → handedOffAt กลายเป็น
      // null → สูตรตกกลับไปใช้ closedAt (เวลาที่ปิดจริง อีก 2 วันถัดมา) → งานที่ส่งต่อทันเวลากลายเป็น
      // "เกิน SLA" ย้อนหลังทันทีที่ปิดงาน คือยิ่งปิดงานให้เรียบร้อยยิ่งโดนลงโทษ ตรงข้ามกับที่ตั้งใจ
      //
      // ใช้ createdAt ของใบซ่อมที่ผูกอยู่แทน = เวลาที่กด "แปลงเป็นใบซ่อม" จริงเป๊ะ (ไม่ใช่ค่าประมาณจาก
      // updatedAt อีกต่อไป) และไม่หายไปเมื่อสถานะเปลี่ยน · ถ้าใบซ่อมถูกลบ/ตีกลับ ระบบล้าง
      // convertedTicketId เป็น null ให้เอง (repairs.ts) นาฬิกาจึงกลับมาเดินต่อตามที่ควร
      handedOffAt: r.convertedTicketId && r.convertedTicket ? r.convertedTicket.createdAt : null,
      pauses: r.pauses,
      streamCode: r.stream.code,
      respondedAt: r.respondedAt,
      priorityChangedAt: r.priorityChangedAt,
      reporterName: [r.reporterName, r.reporterSurname].filter(Boolean).join(" "),
      departmentName: r.department?.name ?? null,
      // ตัดที่ 160 ตัวอักษรตั้งแต่ต้นทาง — description เป็น free text ไม่จำกัดความยาว ถ้าไม่ตัดที่นี่
      // payload ของ action/หน้าพิมพ์ทั้งปีจะบวมได้ไม่จำกัด
      summary: r.description.slice(0, 160),
    })),
    onboardings: accessRequests.map((a) => {
      const decided = a.steps.filter((s) => s.decidedAt && s.decision === "approved").map((s) => s.decidedAt!);
      const pending = a.steps.some((s) => !s.decidedAt);
      // อนุมัติครบ = ทุกขั้นตัดสินแล้วและอนุมัติหมด → เวลาอนุมัติครบคือขั้นสุดท้าย
      const approvedAt = !pending && decided.length === a.steps.length && decided.length > 0
        ? new Date(Math.max(...decided.map((d) => d.getTime())))
        : null;
      const doneAts = a.tasks.map((t) => t.doneAt);
      const completedAt = doneAts.length > 0 && doneAts.every(Boolean)
        ? new Date(Math.max(...doneAts.map((d) => d!.getTime())))
        : null;
      return { approvedAt, completedAt };
    }),
    incidents: incidents.map((i) => ({
      id: i.id,
      category: i.category as "network" | "server" | "cloud",
      detectedAt: i.detectedAt,
      actionStartedAt: i.actionStartedAt,
      mitigatedAt: i.mitigatedAt,
      title: i.title,
    })),
    projects: projects.map((p) => ({
      id: p.id, name: p.name, departmentName: p.department?.name ?? null,
      completedAt: p.completedAt, departmentId: p.departmentId, docStatus: p.docStatus,
    })),
    designRequests: designRequests.map((d) => ({
      id: d.id,
      requestNo: d.requestNo,
      createdAt: d.createdAt,
      acceptedAt: d.acceptedAt,
      requestedDueDate: d.requestedDueDate,
      committedDueDate: d.committedDueDate,
      deliveredAt: d.deliveredAt,
      status: d.status,
      pauses: d.pauses,
      title: d.title,
      requesterName: d.requesterName,
      workType: d.workType,
      departmentName: d.department?.name ?? null,
    })),
  };
}

function toSpec(m: {
  id: number;
  key: string;
  cadence: KpiCadence;
  unit: string;
  direction: KpiDirection;
  targetValue: unknown;
  targetScope: string;
  valueMode: string;
  numeratorKey: string | null;
  denominatorKey: string | null;
  valueKey: string | null;
  autoSourceKey: string | null;
  inputs: { key: string; label: string }[];
}): MetricSpec {
  return {
    key: m.key,
    cadence: m.cadence,
    unit: m.unit as KpiUnit,
    direction: m.direction,
    targetValue: m.targetValue == null ? null : Number(m.targetValue),
    targetScope: m.targetScope === "year" ? "year" : "period",
    valueMode: m.valueMode as KpiValueMode,
    numeratorKey: m.numeratorKey,
    denominatorKey: m.denominatorKey,
    valueKey: m.valueKey,
    autoSourceKey: m.autoSourceKey,
    inputs: m.inputs,
  };
}

export type KpiYearData = {
  year: number;
  metrics: KpiMetricYear[];
  businessHours: BusinessHoursConfig;
  holidaysConfigured: boolean;
  now: Date;
};

export async function loadKpiYear(year: number, opts?: { metricKey?: string; withRecords?: boolean }): Promise<KpiYearData> {
  const now = new Date();
  const [metrics, entries, notes, locks, cfg, bh, source, projectDeptSetting, pauseCapSetting] = await Promise.all([
    prisma.kpiMetric.findMany({
      where: { deletedAt: null, ...(opts?.metricKey ? { key: opts.metricKey } : {}) },
      include: { inputs: { orderBy: { sortOrder: "asc" } } },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.kpiEntry.findMany({ where: { periodYear: year } }),
    prisma.kpiPeriodNote.findMany({ where: { periodYear: year } }),
    prisma.kpiPeriodLock.findMany({ where: { periodYear: year } }),
    getTicketConfig(),
    loadBusinessHours([year]),
    loadSourceData(year),
    // ตั้งค่าที่ /kpi/settings ว่าแผนกไหนคือ IT (Y1) — เก็บเป็น comma-separated id ผ่าน AppSetting
    // เดียวกับค่าตั้งอื่นๆ ของโมดูล KPI ไม่ต้องสร้างตารางแยก
    prisma.appSetting.findUnique({ where: { key: "kpi_project_department_ids" } }),
    // เพดานหยุดนาฬิกาต่อครั้งของ G1 (วันทำการ) — ยังไม่มีหน้าตั้งค่าให้แก้เอง ไม่ตั้งค่า =
    // DEFAULT_PAUSE_CAP_BUSINESS_DAYS ใน design/pause.ts
    prisma.appSetting.findUnique({ where: { key: "design_pause_cap_business_days" } }),
  ]);
  const itDepartmentIds = (projectDeptSetting?.value ?? "")
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
  const parsedPauseCap = Number(pauseCapSetting?.value ?? "");
  const designPauseCapBusinessDays = Number.isFinite(parsedPauseCap) && parsedPauseCap > 0 ? parsedPauseCap : null;

  // SLA ตอบรับต่อ stream (นาที) สำหรับ P1 — ต้อง await หลัง cfg พร้อมแล้ว (mergeStreamSla ใช้ cfg
  // เป็นค่ากลางที่สืบทอด) ไม่รวมเข้า Promise.all ด้านบนเพราะพึ่ง cfg เป็น input
  const streamsWithSla = await getRequestStreams(cfg);
  const streamRespondMinutes: Record<string, Record<string, number>> = {};
  const streamResolveMinutes: Record<string, Record<string, number>> = {};
  for (const s of streamsWithSla) {
    streamRespondMinutes[s.code] = s.sla.respondMinutes;
    streamResolveMinutes[s.code] = s.sla.resolveMinutes;
  }

  const entryMap = new Map<string, number>();
  for (const e of entries) entryMap.set(`${e.metricId}:${e.periodMonth}:${e.inputKey}`, Number(e.valueNum));
  const noteMap = new Map(notes.map((n) => [`${n.metricId}:${n.periodMonth}`, n]));
  const lockMap = new Map(locks.map((l) => [`${l.metricId}:${l.periodMonth}`, l]));

  const result: KpiMetricYear[] = metrics.map((m) => {
    const spec = toSpec(m);
    const view: KpiMetricView = {
      ...spec,
      id: m.id,
      name: m.name,
      role: m.role,
      objective: m.objective,
      indicator: m.indicator,
      formula: m.formula,
      targetText: m.targetText,
      verifierName: m.verifierName,
      approverName: m.approverName,
      approverTitle: m.approverTitle,
      effectiveFromYear: m.effectiveFromYear,
      effectiveFromMonth: m.effectiveFromMonth,
      effectiveToYear: m.effectiveToYear,
      effectiveToMonth: m.effectiveToMonth,
      sortOrder: m.sortOrder,
      onboardingWindowDays: m.onboardingWindowDays,
    };

    const periods: KpiPeriodView[] = periodsOfYear(year, m.cadence).map((period) => {
      const effective = isEffectiveIn(m, period);
      const lock = lockMap.get(`${m.id}:${period.month}`);
      const note = noteMap.get(`${m.id}:${period.month}`);
      const stored: Record<string, number | null> = {};
      for (const i of m.inputs) stored[i.key] = entryMap.get(`${m.id}:${period.month}:${i.key}`) ?? null;

      const auto: AutoInput | undefined = m.autoSourceKey
        ? {
            range: monthRange(year, calendarMonthsOf(period, m.cadence)),
            businessHours: bh.config,
            slaMinutes: cfg.slaResolveMinutes,
            slaDefaultMinutes: cfg.slaDefaultMinutes,
            tickets: source.tickets,
            onboardings: source.onboardings,
            incidents: source.incidents,
            projects: source.projects,
            designRequests: source.designRequests,
            designPauseCapBusinessDays,
            itDepartmentIds,
            onboardingWindowDays: m.onboardingWindowDays,
            // scope:"stream" ของ AUTO_SOURCES (เช่น m2_ticket_sla) ใช้ค่านี้กรอง — ต่อ metric ไม่ใช่
            // ต่อปี จึงต้องอยู่ในนี้ (ในลูป metrics.map) ไม่ใช่ใน loadSourceData ที่ query ทั้งปีครั้งเดียว
            streamCodes: m.streamCodes,
            streamRespondMinutes,
            streamResolveMinutes,
            now,
            withRecords: opts?.withRecords ?? false,
          }
        : undefined;

      const locked = Boolean(lock && !lock.unlockedAt);
      const computed = computePeriod({
        metric: spec,
        period,
        stored,
        auto,
        locked: locked
          ? (lock!.snapshotJson as { inputs: Record<string, number | null>; value: number | null })
          : null,
        now,
      });

      // 3 สถานะที่หน้าตาเหมือนกันแต่ความหมายคนละเรื่อง ต้องแยกให้ชัด:
      //   not_effective = KPI ข้อนี้ไม่ได้บังคับใช้ในงวดนี้ (ชุดเก่า/ชุดใหม่คนละช่วง) — ไม่มีอะไรต้องทำ
      //   future        = ยังไม่ถึงงวด — ยังทำไม่ได้
      //   unavailable   = ถึงงวดแล้วแต่ข้อมูลต้นทางไม่พอ — ต้องรู้เหตุผล
      const status = !effective
        ? ("not_effective" as const)
        : isPeriodInFuture(period, m.cadence, now)
          ? ("future" as const)
          : computed.status;

      return {
        ...computed,
        status,
        effective,
        locked,
        lockedAt: lock?.lockedAt.toISOString() ?? null,
        lockedBy: lock?.lockedByEmail ?? null,
        // ปลดล็อกแล้วแต่ยังไม่ถูกล็อกซ้ำ — ร่องรอยนี้ถูกล้างทิ้งทันทีที่ล็อกซ้ำ (ของถาวรอยู่ที่ AuditLog
        // แทน ดูคอมเมนต์ใน unlockKpiPeriod) จึงมีความหมายแค่ชั่วคราวระหว่างช่วงนี้ — ดู B6 ใน
        // vectorized-marinating-thimble.md (unlockReason ไม่เคยมีหน้าไหนแสดงมาก่อน)
        unlockedReason: !locked && lock?.unlockedAt ? lock.unlockReason : null,
        unlockedBy: !locked && lock?.unlockedAt ? lock.unlockedByEmail : null,
        note: note
          ? {
              verifierName: note.verifierName,
              reasonNotMet: note.reasonNotMet,
              rootCause: note.rootCause,
              correctiveAction: note.correctiveAction,
              owner: note.owner,
              dueDate: note.dueDate ? note.dueDate.toISOString().slice(0, 10) : null,
              fixStatus: note.fixStatus,
              remark: note.remark,
            }
          : null,
      };
    });

    // สรุปทั้งปีนับเฉพาะงวดที่ KPI ข้อนี้มีผลบังคับใช้จริง
    const summary = summarizeYear(spec, periods.filter((p) => p.effective));
    return { metric: view, periods, summary };
  });

  return { year, metrics: result, businessHours: bh.config, holidaysConfigured: bh.holidaysConfigured, now };
}

/** ปีที่มีข้อมูล KPI อยู่จริง (ให้หน้าจอทำ dropdown เลือกปี) */
export async function listKpiYears(): Promise<number[]> {
  const rows = await prisma.kpiEntry.findMany({ distinct: ["periodYear"], select: { periodYear: true } });
  const years = new Set(rows.map((r) => r.periodYear));
  years.add(new Date(Date.now() + TH_OFFSET_MS).getUTCFullYear());
  return [...years].sort((a, b) => b - a);
}

/** จำนวนงวดที่ถึงกำหนดแล้วแต่ยังไม่กรอก — ใช้ทั้งแถบเตือนบนหน้า /kpi และการแจ้งเตือนต้นเดือน */
export function countPendingPeriods(data: KpiYearData): { month: number; cadence: KpiCadence; metrics: string[] }[] {
  const byPeriod = new Map<string, { month: number; cadence: KpiCadence; metrics: string[] }>();
  for (const m of data.metrics) {
    for (const p of m.periods) {
      if (!p.effective || p.status !== "empty") continue;
      const key = `${m.metric.cadence}:${p.period.month}`;
      const bucket = byPeriod.get(key) ?? { month: p.period.month, cadence: m.metric.cadence, metrics: [] };
      bucket.metrics.push(m.metric.name);
      byPeriod.set(key, bucket);
    }
  }
  return [...byPeriod.values()].sort((a, b) => a.month - b.month);
}

export type { KpiPeriod };
