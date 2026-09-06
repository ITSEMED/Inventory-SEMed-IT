/**
 * ตัวคำนวณ KPI — สูตรทั้งหมดอยู่ที่นี่ที่เดียว
 *
 * ⚠️ **ห้ามใส่ `"use server"` ในไฟล์นี้เด็ดขาด** — บทเรียนจาก `repair-parts-cost.ts`:
 * ฟังก์ชันที่ export จากไฟล์ `"use server"` จะกลายเป็น RPC endpoint ที่เบราว์เซอร์เรียกตรงได้
 * โดยไม่ผ่าน auth ไฟล์นี้จึงเป็น library ธรรมดาที่รับข้อมูลที่ authorize มาแล้วเข้ามา
 *
 * หลักที่ยึด: ทุกตัวเลขที่โผล่บนหน้าจอ/รายงาน/ไฟล์ส่งออก ต้องมาจากฟังก์ชันในไฟล์นี้
 * ถ้าหน้าไหนคำนวณเองซ้ำ วันหนึ่งตัวเลขจะไม่ตรงกันแล้วหาสาเหตุไม่เจอ
 */

import {
  type BusinessHoursConfig,
  DEFAULT_BUSINESS_HOURS,
  addBusinessDays,
  addBusinessHours,
  addBusinessMinutes,
  businessMinutesBetween,
} from "@/lib/business-hours";
import { computeEffectiveDueDate } from "@/lib/design/pause";
import { computePausedBusinessMinutes, DEFAULT_PAUSE_CAP_BUSINESS_DAYS, type PauseIntervalInput } from "@/lib/work-pause";
import { TH_TIME_ZONE } from "@/lib/utils";
import {
  type AutoSourceKey,
  type KpiCadence,
  type KpiDirection,
  type KpiPeriod,
  type KpiUnit,
  type KpiValueMode,
  findAutoSource,
} from "./definitions";

// ── ชนิดข้อมูลที่ตัวคำนวณต้องการ ─────────────────────────────────────────────

/** นิยาม KPI เท่าที่การคำนวณต้องรู้ (subset ของ KpiMetric ในฐานข้อมูล) */
export type MetricSpec = {
  key: string;
  cadence: KpiCadence;
  unit: KpiUnit;
  direction: KpiDirection;
  targetValue: number | null;
  valueMode: KpiValueMode;
  numeratorKey: string | null;
  denominatorKey: string | null;
  valueKey: string | null;
  autoSourceKey: string | null;
  /** เป้าหมายตัดสินที่ระดับไหน — undefined/"period" (ค่าเริ่มต้น ตัดสินทุกงวดแยกกัน เหมือนเดิมทุกตัว)
   *  หรือ "year" (ตัดสินเฉพาะยอดรวมทั้งปี งวดย่อยแค่เก็บข้อมูล ไม่ตัดสินผ่าน/ไม่ผ่านทีละงวด) — optional
   *  เพื่อไม่ให้ fixture ของ compute.test.ts ที่สร้าง MetricSpec เต็มโดยไม่มีฟิลด์นี้พังตอน compile */
  targetScope?: "period" | "year";
  inputs: { key: string; label: string }[];
};

/** สถานะของงวดหนึ่ง — แยก "ยังไม่ถึงเกณฑ์ตัดสิน" ออกจาก "ตก" อย่างชัดเจน */
export type KpiStatus =
  | "pass" // ถึงเป้า
  | "fail" // ไม่ถึงเป้า
  | "no_target" // ไม่ได้ตั้งเป้าเชิงตัวเลข — บันทึกไว้เฉย ๆ
  | "empty" // ยังไม่มีข้อมูล (ยังไม่กรอก)
  | "unavailable" // คำนวณไม่ได้ (ข้อมูลต้นทางไม่พอ) — ต้องแสดงเหตุผล ห้ามแสดง 0%
  | "future" // งวดอนาคต ยังไม่ถึงเวลา
  /** KPI ข้อนี้ยังไม่บังคับใช้ (หรือเลิกใช้แล้ว) ในงวดนี้ — ปี 2569 มี KPI สองชุดในปีเดียว
   *  ต่างจาก "คำนวณไม่ได้" คนละเรื่อง: อันนั้นคือถึงงวดแล้วแต่ข้อมูลไม่พอ */
  | "not_effective"
  /** metric.targetScope === "year" — งวดนี้มีข้อมูลแล้วแต่ไม่ตัดสินผ่าน/ไม่ผ่านทีละงวด เพราะเป้าจริง
   *  เป็นรายปี (ดูผลตัดสินที่ยอดรวมท้ายตาราง/`judgeYearSummary`) คนละเรื่องกับ "no_target" ที่ไม่มี
   *  เป้าเชิงตัวเลขเลยแม้แต่ระดับปี */
  | "annual_target";

export type KpiPeriodResult = {
  period: KpiPeriod;
  /** ค่าดิบต่อช่อง — null = ยังไม่มีค่า (ต่างจาก 0 ที่แปลว่ามีค่าและเป็นศูนย์จริง) */
  inputs: Record<string, number | null>;
  value: number | null;
  status: KpiStatus;
  /** เหตุผลเมื่อ unavailable — แสดงบนหน้าจอแทนตัวเลขที่ทำให้เข้าใจผิด */
  reason?: string;
  /** ค่าดิบช่องไหนมาจากการคำนวณอัตโนมัติ (โชว์ป้าย "ระบบคำนวณ" + ห้ามแก้มือ) */
  autoKeys?: string[];
  /** ข้อมูลประกอบที่ไม่ใช่ค่า KPI แต่ต้องเห็นคู่กัน เช่น "รอผล N เรื่อง" */
  extras?: { key: string; label: string; value: number; hint?: string }[];
  /** รายการที่ทำให้ "ไม่ถึงเป้า" ในงวดนี้ (ใบ/เรื่องที่ตกหล่น) — เฉพาะ 4 สูตรที่มีกฎ 3-4 กองเท่านั้น
   *  (M2/M3/P1/G1) ไม่ใช่ทุก autoSourceKey — ใช้ตอบคำถาม "ไม่ถึงเป้าเพราะใบไหน" บนหน้าจอ */
  offenders?: KpiOffender[];
};

/** รายการเดี่ยวที่ทำให้ KPI ไม่ถึงเป้าในงวดนั้น — `href` ไม่มี = ไม่มีหน้ารายละเอียดให้ลิงก์ไป (M3
 *  ไม่มี route [id] ให้ SystemIncident เลย ต่างจาก RepairRequest/DesignRequest ที่มี) */
export type KpiOffender = { id: number; label: string; detail: string; href?: string };

// ── สูตรกลาง: ค่าดิบ → ค่า KPI ───────────────────────────────────────────────

/** อ่านช่องเดียวหรือหลายช่องที่คั่นด้วย "+" แล้วรวมกัน — คืน null ถ้าไม่มีค่าเลยสักช่อง */
function readKeys(inputs: Record<string, number | null>, spec: string | null): number | null {
  if (!spec) return null;
  const keys = spec.split("+").map((k) => k.trim()).filter(Boolean);
  let sum = 0;
  let seen = false;
  for (const k of keys) {
    const v = inputs[k];
    if (v == null) continue;
    sum += v;
    seen = true;
  }
  return seen ? sum : null;
}

/**
 * แปลงค่าดิบเป็นค่า KPI ตาม valueMode
 * คืน null เมื่อคำนวณไม่ได้ — โดยเฉพาะ **ตัวหารเป็น 0 ต้องได้ null ไม่ใช่ 0%**
 * (ไฟล์ Excel เดิมโชว์ `#DIV/0!` ทั้งปี ซึ่งอ่านไม่รู้เรื่องและถูกก๊อปต่อไปเรื่อย ๆ)
 */
export function valueFromInputs(metric: MetricSpec, inputs: Record<string, number | null>): number | null {
  switch (metric.valueMode) {
    case "ratio": {
      const num = readKeys(inputs, metric.numeratorKey);
      const den = readKeys(inputs, metric.denominatorKey);
      if (num == null || den == null) return null;
      if (den === 0) return null; // ไม่มีงานในงวดนั้น = ไม่มีอะไรให้วัด ไม่ใช่ "ทำได้ 0%"
      return (num / den) * 100;
    }
    case "sum": {
      const vals = metric.inputs.map((i) => inputs[i.key]).filter((v): v is number => v != null);
      return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
    }
    case "input":
      return readKeys(inputs, metric.valueKey);
    case "auto":
      return null; // ค่ามาจากสูตรอัตโนมัติโดยตรง ไม่ได้คำนวณจากช่องค่าดิบ
    default:
      return null;
  }
}

/** ค่าถึงเป้าไหม — จุดเดียวที่ตัดสินผ่าน/ไม่ผ่านทั้งระบบ */
export function judge(metric: Pick<MetricSpec, "targetValue" | "direction">, value: number | null): KpiStatus {
  if (value == null) return "empty";
  if (metric.targetValue == null) return "no_target";
  return metric.direction === "higher"
    ? value >= metric.targetValue
      ? "pass"
      : "fail"
    : value <= metric.targetValue
      ? "pass"
      : "fail";
}

/** ตัดสินยอดรวมทั้งปีของ KPI ที่ `targetScope === "year"` — ใช้ที่แถว "รวม/เฉลี่ย" ท้ายตาราง/heatmap
 *  แยกชื่อจาก `judge()` เพื่อไม่ให้สับสนกับการตัดสินรายงวด (งวดย่อยของ KPI แบบนี้ไม่ถูกตัดสินเลย —
 *  ดู `computePeriod()` ด้านล่าง ที่ override เป็น "annual_target" แทน) */
export function judgeYearSummary(
  metric: Pick<MetricSpec, "targetValue" | "direction">,
  value: number | null,
): KpiStatus {
  return judge(metric, value);
}

/** จัดรูปแบบค่า KPI ให้เหมือนกันทุกหน้า (จอ · PDF · Excel) */
export function formatKpiValue(value: number | null, unit: KpiUnit): string {
  if (value == null) return "—";
  switch (unit) {
    case "percent":
      return `${round2(value)}%`;
    case "minutes":
      return value >= 60 ? `${round2(value / 60)} ชม.` : `${round2(value)} นาที`;
    case "hours":
      return `${round2(value)} ชม.`;
    default:
      return String(round2(value));
  }
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

// ── สูตรอัตโนมัติ ────────────────────────────────────────────────────────────

/** ช่วงวันของงวด (ตามปฏิทินไทย) — ผู้เรียกใช้ query ข้อมูลต้นทาง */
export type PeriodRange = { from: Date; to: Date };

/** คำร้องแจ้งปัญหาเท่าที่สูตร M2/P1 ต้องรู้ */
export type TicketInput = {
  createdAt: Date;
  priority: string;
  /** null = ยังไม่ปิด */
  closedAt: Date | null;
  /** เวลาที่ออกจากมือ IT ไปอยู่ที่ร้าน (แปลงเป็นใบซ่อม) — นาฬิกา SLA หยุดถาวรตั้งแต่จุดนี้ */
  handedOffAt?: Date | null;
  /** ช่วงที่นาฬิกาหยุดชั่วคราวเพราะรอของ (สถานะ "รออะไหล่") — หักออกจากเวลาที่ใช้ ด้วยสูตรเดียวกับ
   *  ที่กระดานใช้ขยายเส้นตาย (computePausedBusinessMinutes ใน work-pause.ts) */
  pauses?: PauseIntervalInput[];
  /** RequestStream.code ของคำร้องนี้ — ใช้กรองสูตรที่ scope:"stream" (เช่น M2 นับเฉพาะ it_support) */
  streamCode?: string;
  /** เวลาตอบรับ (สถานะออกจาก "ใหม่" ครั้งแรก) — null = ยังไม่ตอบรับ ใช้กับ P1 (request_ack_sla) */
  respondedAt?: Date | null;
  /** id/เลขที่คำร้อง — optional กันไม่ให้ fixture เดิมของ compute.test.ts พังตอน compile (ไม่ส่งมา =
   *  ไม่มี offenders ระบุตัวตนได้ แต่ตัวเลข %/count คำนวณเหมือนเดิมทุกกรณี) ใช้สร้าง KpiOffender เท่านั้น */
  id?: number;
  requestNo?: string;
};

/** ใบขอสิทธิ์พนักงานใหม่เท่าที่สูตร M1 ต้องรู้ */
export type OnboardingInput = {
  /** เวลาที่อนุมัติครบทุกขั้น — จุดเริ่มจับเวลา (ไม่ใช่วันเริ่มงาน) */
  approvedAt: Date | null;
  /** เวลาที่ทำรายการเปิดสิทธิ์ครบทุกข้อ — null = ยังทำไม่ครบ */
  completedAt: Date | null;
};

/** เหตุขัดข้องเท่าที่สูตร M3 ต้องรู้ */
export type IncidentInput = {
  category: "network" | "server" | "cloud";
  detectedAt: Date;
  actionStartedAt: Date | null;
  /** id ของ SystemIncident — optional (เหตุผลเดียวกับ TicketInput.id) ไม่มี requestNo เพราะทะเบียน
   *  เหตุขัดข้องไม่มีเลขที่แบบมนุษย์อ่าน และ /incidents ไม่มีหน้ารายละเอียดรายตัวให้ลิงก์ไปด้วย */
  id?: number;
};

/** โครงการพัฒนา (BudgetProject) เท่าที่สูตร Y1 ต้องรู้ */
export type ProjectInput = {
  /** เวลาที่ปิดจบจริง (status='done') — null = ยังไม่ปิด ไม่นับ */
  completedAt: Date | null;
  departmentId: number | null;
  /** สถานะเอกสาร — Y1 นับเฉพาะ "approved" เท่านั้น (ตกลงกับผู้ใช้ 2569-09-05: เสร็จงานอย่างเดียวไม่พอ
   * ต้องเซ็นครบด้วยถึงจะอธิบายกับ QMR ได้ว่าเป็นผลงานจริง) ใช้ string ธรรมดาแทน BudgetDocStatus ของ
   * Prisma เพื่อไม่ดึง @prisma/client เข้าไฟล์นี้ (ต้อง pure/เทสต์ได้โดยไม่มี DB) */
  docStatus: "draft" | "submitted" | "reviewing" | "approved";
};

/** งานกราฟิก (DesignRequest) เท่าที่สูตร G1/G3 ต้องรู้ */
export type DesignRequestInput = {
  createdAt: Date;
  /** วันที่ผู้ขอต้องการ (เบื้องต้น ก่อนยืนยัน) — ใช้ระบุงวดของงานที่ "ยังไม่ยืนยันวันส่ง" เท่านั้น */
  requestedDueDate: Date;
  /** วันที่กราฟิกยืนยันส่ง — null = ยังไม่รับงาน/ยังไม่ยืนยัน (ไม่นับใน G1 ทั้งตัวเศษ/ตัวหาร) */
  committedDueDate: Date | null;
  /** null = ยังไม่ส่งงาน */
  deliveredAt: Date | null;
  status: string;
  pauses: PauseIntervalInput[];
  /** id/เลขที่คำร้อง — optional (เหตุผลเดียวกับ TicketInput.id) */
  id?: number;
  requestNo?: string;
};

export type AutoInput = {
  range: PeriodRange;
  businessHours: BusinessHoursConfig;
  /** ชั่วโมง SLA ต่อระดับความด่วน + ค่าเริ่มต้น (จาก getTicketConfig()) */
  slaHours?: Record<string, number>;
  slaDefault?: number;
  tickets?: TicketInput[];
  onboardings?: OnboardingInput[];
  incidents?: IncidentInput[];
  projects?: ProjectInput[];
  /** Department.id ที่ถือว่าเป็น "แผนก IT" สำหรับนับ Y1 — ตั้งค่าที่ /kpi/settings (AppSetting
   *  key: kpi_project_department_ids) ว่าง/ไม่ตั้ง = คำนวณไม่ได้ (ห้ามเดาแผนก) */
  itDepartmentIds?: number[];
  /** RequestStream.code ที่สูตรนี้นับ (มาจาก KpiMetric.streamCodes) — `[]`/undefined = ทุก stream
   *  (metric ที่ไม่ใช่ scope:"stream" ไม่ต้องสนใจค่านี้เลย) */
  streamCodes?: string[];
  /** SLA "ตอบรับ" ต่อ stream ต่อระดับความด่วน หน่วยนาที — mergeStreamSla().respondMinutes ของแต่ละ
   *  stream (streamCode -> priority -> นาที) ใช้กับ P1 (request_ack_sla) เท่านั้น ค่ากลาง
   *  slaHours/slaDefault ด้านบนเป็นหน่วยชั่วโมงและใช้กับ M2 — คนละหน่วยกันโดยเจตนา (ดู stream-config.ts) */
  streamRespondMinutes?: Record<string, Record<string, number>>;
  /** SLA "แก้ไขเสร็จ" ต่อ stream ต่อระดับความด่วน หน่วยนาที — mergeStreamSla().resolveMinutes
   *  ใช้กับ M2 (ticket_sla_closed) · ไม่มีค่าของ stream นั้น = ตกไปใช้ค่ากลาง slaHours/slaDefault
   *  ⚠️ ต้องเป็นค่าชุดเดียวกับที่ row-mapper.ts ใช้ติดธง "เกินกำหนด" บนกระดาน ไม่งั้นตัวเลขบนจอกับ
   *  ในรายงานจะแยกจากกันทันทีที่มีใครตั้ง SLA ต่อ stream (เคยเป็นแบบนั้นจริงกับฝั่ง "ตอบรับ") */
  streamResolveMinutes?: Record<string, Record<string, number>>;
  /** เกณฑ์ "ทันเวลา" ของ M1 เป็นวันทำการ — มาจาก KpiMetric.onboardingWindowDays แก้ได้เองที่หน้า
   *  /kpi/[metricKey] (kpi:admin) ไม่ส่งมา/null = ค่าเริ่มต้น 1 วันทำการ */
  onboardingWindowDays?: number | null;
  designRequests?: DesignRequestInput[];
  /** เพดานหยุดนาฬิกาต่อครั้ง (วันทำการ) ของ G1 — AppSetting `design_pause_cap_business_days`
   *  ไม่ส่งมา = ค่าเริ่มต้น DEFAULT_PAUSE_CAP_BUSINESS_DAYS (10) */
  designPauseCapBusinessDays?: number | null;
  /** เวลาปัจจุบัน — รับเข้ามาเพื่อให้เทสต์กำหนดได้ และให้ server/client ได้ค่าเดียวกัน */
  now: Date;
};

export type AutoResult = {
  inputs: Record<string, number | null>;
  /** ใส่เมื่อสูตรกำหนดค่า KPI เอง (valueMode = auto) */
  value?: number | null;
  reason?: string;
  extras?: KpiPeriodResult["extras"];
  offenders?: KpiOffender[];
};

/**
 * M1 — เปิดสิทธิ์พนักงานใหม่ทันภายในเกณฑ์วันทำการที่ตั้งไว้ (ค่าเริ่มต้น 1 วันทำการ แก้ได้ที่หน้า
 * /kpi/onboarding_ontime — เพิ่มเผื่อกรณีผู้บริหารไม่ว่างอนุมัติทันตามเกณฑ์เดิม)
 * เริ่มจับเวลาที่ "อนุมัติครบทุกขั้น" ไม่ใช่วันเริ่มงาน เพราะถ้า HR ส่งเรื่องช้าหรือหัวหน้าอนุมัติช้า
 * ฝ่าย IT ต้องไม่รับผิดแทน (หลักเดียวกับที่ตัด KPI เรื่อง UPS ทิ้ง — ห้ามวัดสิ่งที่คนอื่นกำหนดผล)
 */
function computeOnboardingOntime(input: AutoInput): AutoResult {
  const rows = input.onboardings ?? [];
  const inScope = rows.filter((r) => r.approvedAt && within(r.approvedAt, input.range));
  if (inScope.length === 0) return { inputs: { ontime: null, total: null } };

  const missing = inScope.filter((r) => !r.completedAt).length;
  const windowDays = input.onboardingWindowDays ?? 1;
  let ontime = 0;
  for (const r of inScope) {
    if (!r.approvedAt || !r.completedAt) continue;
    const due = addBusinessDays(r.approvedAt, windowDays, input.businessHours);
    if (r.completedAt.getTime() <= due.getTime()) ontime++;
  }
  return {
    inputs: { ontime, total: inScope.length },
    extras: missing
      ? [{ key: "incomplete", label: "ยังทำรายการไม่ครบ", value: missing, hint: "นับเป็นไม่ทันเวลา" }]
      : undefined,
  };
}

/**
 * M2 — แก้ปัญหาเสร็จภายใน SLA
 *
 * ฐาน = คำร้องที่ **แจ้งเข้ามาในงวดนั้น** (ตรงกับคอลัมน์ "เรื่องที่แจ้งทั้งหมด" บนฟอร์ม FM-MR-16-1)
 * ไม่ใช่คำร้องที่ปิดในงวดนั้น — ผู้ใช้ยืนยันว่ารายงานแบบนี้มาตลอด และคอลัมน์บนกระดาษก็เขียนไว้ชัด
 *
 * กฎ 3 กอง (ตกลงกับผู้ใช้ 2569-09-02):
 *   1. ปิดแล้วภายใน SLA            → ผ่าน (ตัวเศษ)
 *   2. ปิดแล้วเกิน SLA / ยังไม่ปิดแต่เลย SLA แล้ว → ไม่ผ่าน
 *   3. ยังไม่ปิด และยังไม่เลย SLA  → **ตัดออกจากทั้งตัวเศษและตัวหาร** แสดงแยกว่า "รอผล N เรื่อง"
 * เหตุผลของกองที่ 3: งานที่แจ้ง 16:45 น. วันสุดท้ายของเดือนและยังอยู่ในเวลาที่ตกลงกันไว้
 * การนับว่าไม่ผ่านคือการลงโทษสำหรับงานที่ยังไม่ถึงกำหนดด้วยซ้ำ
 */
function computeTicketSla(input: AutoInput): AutoResult {
  // scope:"stream" บังคับให้ computePeriod เรียกมาถึงตรงนี้ได้ก็ต่อเมื่อ streamCodes ไม่ว่างแล้วเท่านั้น
  // (เช็คไว้ที่ computePeriod) กรองซ้ำที่นี่อีกชั้นเผื่อมีผู้เรียกอื่นในอนาคตไม่ผ่านทางนั้น
  const streamCodes = input.streamCodes ?? [];
  const rows = (input.tickets ?? []).filter(
    (t) => within(t.createdAt, input.range) && (streamCodes.length === 0 || (t.streamCode != null && streamCodes.includes(t.streamCode)))
  );
  if (rows.length === 0) return { inputs: { ontime: null, total: null } };

  const slaHours = input.slaHours ?? {};
  const slaDefault = input.slaDefault ?? 24;
  // เส้นตายต่อ stream (นาที) ทับค่ากลาง (ชั่วโมง) — ชุดเดียวกับที่กระดานใช้ผ่าน mergeStreamSla()
  const streamMinutes = input.streamResolveMinutes ?? {};

  let ontime = 0;
  let late = 0;
  let waiting = 0;
  const offenders: KpiOffender[] = [];
  for (const t of rows) {
    const minutesForStream = t.streamCode ? streamMinutes[t.streamCode]?.[t.priority] : undefined;
    const rawDue = minutesForStream != null
      ? addBusinessMinutes(t.createdAt, minutesForStream, input.businessHours)
      : addBusinessHours(t.createdAt, slaHours[t.priority] ?? slaDefault, input.businessHours);
    // นาฬิกาหยุดชั่วคราวระหว่าง "รออะไหล่" — เวลาที่รอของไม่ใช่ความล่าช้าของทีม IT (สั่งของแล้วรอส่ง)
    // ต้องใช้สูตร+เพดานเดียวกับที่กระดานใช้ (row-mapper.ts) ไม่งั้นธง "เกินกำหนด" บนจอกับตัวเลขในรายงาน
    // จะไม่ตรงกัน · hardStop = เวลาที่งานจบจริง (ไม่ใช่ now) กันช่วงที่ยังเปิดค้างลากเลยจุดจบของงาน
    const finishedAt = t.handedOffAt ?? t.closedAt ?? null;
    const pausedMinutes = computePausedBusinessMinutes(t.pauses ?? [], {
      hardStop: finishedAt ?? input.now,
      cfg: input.businessHours,
    });
    const due = pausedMinutes > 0 ? addBusinessMinutes(rawDue, pausedMinutes, input.businessHours) : rawDue;
    // นาฬิกาหยุดตอนส่งซ่อมนอก — ใช้กติกาเดียวกับแถบ SLA บนบอร์ด (OPENISH_STATUSES)
    // handedOffAt มาก่อน closedAt เสมอ: เมื่อเครื่องออกจากมือ IT ไปอยู่ที่ร้าน นาฬิกาหยุดตรงนั้น
    // ถ้าใช้ closedAt เป็นหลัก งานที่ IT ทำครบใน 5 ชม. แต่ร้านคืนเครื่องอีก 2 สัปดาห์จะกลายเป็นเกิน SLA
    const finished = finishedAt;
    if (finished) {
      if (finished.getTime() <= due.getTime()) ontime++;
      else {
        late++;
        if (t.id != null) offenders.push({
          id: t.id, label: t.requestNo ?? `#${t.id}`,
          detail: `ปิดงานเมื่อ ${fmtOffenderDate(finished)} — เกิน SLA (กำหนด ${fmtOffenderDate(due)})`,
          href: `/repairs/requests/${t.id}`,
        });
      }
    } else if (input.now.getTime() > due.getTime()) {
      late++;
      if (t.id != null) offenders.push({
        id: t.id, label: t.requestNo ?? `#${t.id}`,
        detail: `ยังไม่ปิด — เกิน SLA มาแล้ว (กำหนด ${fmtOffenderDate(due)})`,
        href: `/repairs/requests/${t.id}`,
      });
    } else {
      waiting++;
    }
  }
  const total = ontime + late;
  return {
    inputs: { ontime, total },
    extras: waiting
      ? [
          {
            key: "waiting",
            label: "รอผล",
            value: waiting,
            hint: "ยังไม่ปิดและยังไม่เลย SLA — ไม่นับทั้งตัวเศษและตัวหาร",
          },
        ]
      : undefined,
    offenders: offenders.length ? offenders : undefined,
  };
}

/**
 * M3 — เวลาเริ่มดำเนินการเมื่อเกิดเหตุขัดข้อง
 * ค่า KPI = ค่าเฉลี่ยของช่วง "รู้เหตุ → เริ่มลงมือ/แจ้งผู้ให้บริการ" เป็นนาที (เวลาจริง ไม่ใช่เวลาทำการ
 * เพราะเหตุขัดข้องเกิดนอกเวลาทำการก็ต้องรับมือ) · ค่าดิบ = จำนวนเหตุแยกตามประเภท ตามฟอร์มเดิม
 * ตั้งใจไม่ใช้ MTTR เต็มเวลา เพราะรวมช่วงรอผู้ให้บริการภายนอกซึ่งฝ่าย IT ควบคุมไม่ได้
 */
function computeIncidentResponse(input: AutoInput): AutoResult {
  // ตัดหมวด "server" ออกตั้งแต่ ก.ย. 2569 (ตกลงกับผู้ใช้) — เหตุขัดข้องระดับเซิร์ฟเวอร์ยังบันทึกใน
  // ทะเบียน /incidents ได้ตามปกติ แค่ไม่ถูกนับเข้าตัวชี้วัดนี้อีกต่อไป (ทั้งจำนวนครั้งและเวลาตอบสนอง)
  const rows = (input.incidents ?? []).filter(
    (i): i is IncidentInput & { category: "network" | "cloud" } => i.category !== "server" && within(i.detectedAt, input.range)
  );
  const counts = { network: 0, cloud: 0 };
  const durations: number[] = [];
  let unanswered = 0;
  // offender ของ M3 ไม่ใช่ "ไม่ถึงเป้า" แบบนับ (ค่า KPI เป็นค่าเฉลี่ย ไม่มีกฎ 3/4 กองแบบ M2/P1/G1)
  // จึงใช้ "เหตุที่ดึงค่าเฉลี่ยขึ้นมากที่สุด" (ใช้เวลาเริ่มดำเนินการนานที่สุด) + เหตุที่ยังไม่บันทึกเวลา
  // เริ่มดำเนินการเลย (unanswered) แทน — ไม่มี href เพราะ /incidents ไม่มีหน้ารายละเอียดรายตัว
  const withDuration: { i: IncidentInput & { category: "network" | "cloud" }; minutes: number }[] = [];
  for (const i of rows) {
    counts[i.category] += 1;
    if (i.actionStartedAt) {
      const minutes = Math.max(0, (i.actionStartedAt.getTime() - i.detectedAt.getTime()) / 60000);
      durations.push(minutes);
      withDuration.push({ i, minutes });
    } else {
      unanswered++;
    }
  }
  const inputs = {
    network: rows.length ? counts.network : null,
    cloud: rows.length ? counts.cloud : null,
  };
  if (rows.length === 0) return { inputs };

  const unansweredOffenders: KpiOffender[] = rows
    .filter((i) => !i.actionStartedAt && i.id != null)
    .map((i) => ({ id: i.id!, label: `${i.category === "network" ? "Network" : "Cloud"} #${i.id}`, detail: `ยังไม่บันทึกเวลาเริ่มดำเนินการ — เกิดเมื่อ ${fmtOffenderDate(i.detectedAt)}` }));

  if (durations.length === 0) {
    return { inputs, value: null, reason: "มีเหตุขัดข้องแต่ยังไม่ได้บันทึกเวลาที่เริ่มดำเนินการ", offenders: unansweredOffenders.length ? unansweredOffenders : undefined };
  }
  const avg = durations.reduce((a, b) => a + b, 0) / durations.length;
  const TOP_N = 5;
  const slowest: KpiOffender[] = withDuration
    .filter(({ i }) => i.id != null)
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, TOP_N)
    .map(({ i, minutes }) => ({
      id: i.id!, label: `${i.category === "network" ? "Network" : "Cloud"} #${i.id}`,
      detail: `เริ่มดำเนินการหลังจากเกิดเหตุ ${Math.round(minutes)} นาที (เกิดเมื่อ ${fmtOffenderDate(i.detectedAt)})`,
    }));
  const offenders = [...unansweredOffenders, ...slowest];
  return {
    inputs,
    value: avg,
    extras: unanswered
      ? [{ key: "no_action_time", label: "ยังไม่บันทึกเวลาเริ่มดำเนินการ", value: unanswered }]
      : undefined,
    offenders: offenders.length ? offenders : undefined,
  };
}

/**
 * Y1 — โครงการพัฒนาที่ปิดจบสำเร็จ**และอนุมัติเอกสารครบแล้ว**ในปีปฏิทิน (ไม่ว่าจะใช้งบหรือไม่)
 * นับจาก BudgetProject.completedAt ที่ตกในงวด, departmentId อยู่ในรายการแผนก IT ที่ตั้งไว้,
 * และ docStatus === "approved" — ตกลงกับผู้ใช้ 2569-09-05: status=done เฉยๆ ไม่พอ เพราะกดสถานะ
 * งานได้อิสระไม่มี guard ใดๆ แต่การนับเป็น KPI ที่ยื่น QMR ต้องอธิบายได้ว่าเป็นผลงานที่เซ็นรับรองแล้ว
 * จริง ไม่ใช่แค่คนคีย์ dropdown เฉยๆ (ดูกฎ /health ใหม่ที่เตือน "เสร็จแล้วแต่เอกสารยังไม่เซ็น")
 * ไม่ตั้งค่าแผนก = คำนวณไม่ได้ ห้ามเดา (หลักเดียวกับ M1 ที่ห้ามเดาวันจากวันสร้างแถว)
 */
function computeProjectCompletedCount(input: AutoInput): AutoResult {
  const deptIds = input.itDepartmentIds ?? [];
  if (deptIds.length === 0) {
    return {
      inputs: { approved: null },
      value: null,
      reason: "ยังไม่ได้ตั้งค่าว่าแผนกไหนคือแผนก IT ที่หน้า /kpi/settings",
    };
  }
  const rows = (input.projects ?? []).filter(
    (p) =>
      p.completedAt &&
      p.departmentId != null &&
      deptIds.includes(p.departmentId) &&
      within(p.completedAt, input.range) &&
      p.docStatus === "approved"
  );
  return { inputs: { approved: rows.length } };
}

/**
 * P1 — ตอบรับคำขอ/บั๊กภายใน SLA (โปรแกรมเมอร์ HIS/CRM)
 *
 * โครงสร้างเดียวกับ M2 (กฎ 3 กอง) แต่วัดที่ "ตอบรับ" (respondedAt) แทน "แก้เสร็จ" และเส้นตายมา
 * จาก SLA ตอบรับต่อ stream (นาที) แทนค่ากลางชั่วโมงของ M2 — ดู streamRespondMinutes ใน AutoInput
 */
function computeRequestAckSla(input: AutoInput): AutoResult {
  const streamCodes = input.streamCodes ?? [];
  const rows = (input.tickets ?? []).filter(
    (t) => within(t.createdAt, input.range) && (streamCodes.length === 0 || (t.streamCode != null && streamCodes.includes(t.streamCode)))
  );
  if (rows.length === 0) return { inputs: { ontime: null, total: null } };

  const streamMinutes = input.streamRespondMinutes ?? {};
  let ontime = 0;
  let late = 0;
  let waiting = 0;
  const offenders: KpiOffender[] = [];
  for (const t of rows) {
    const minutesByPriority = t.streamCode ? streamMinutes[t.streamCode] : undefined;
    // ไม่มีค่า SLA ตั้งไว้สำหรับ stream/ระดับนี้เลย — ตกไปนับเป็น "ยังไม่มี SLA อ้างอิง" ไม่ได้
    // ดังนั้น fallback 24 ชม. (1440 นาที) เป็นค่ากลางที่กว้างพอไม่ให้ตัดสินผิดพลาดรุนแรง
    const minutes = (minutesByPriority && minutesByPriority[t.priority]) ?? 1440;
    const due = addBusinessMinutes(t.createdAt, minutes, input.businessHours);
    if (t.respondedAt) {
      if (t.respondedAt.getTime() <= due.getTime()) ontime++;
      else {
        late++;
        if (t.id != null) offenders.push({
          id: t.id, label: t.requestNo ?? `#${t.id}`,
          detail: `ตอบรับเมื่อ ${fmtOffenderDate(t.respondedAt)} — เกิน SLA (กำหนด ${fmtOffenderDate(due)})`,
          href: `/repairs/requests/${t.id}`,
        });
      }
    } else if (input.now.getTime() > due.getTime()) {
      late++;
      if (t.id != null) offenders.push({
        id: t.id, label: t.requestNo ?? `#${t.id}`,
        detail: `ยังไม่ตอบรับ — เกิน SLA มาแล้ว (กำหนด ${fmtOffenderDate(due)})`,
        href: `/repairs/requests/${t.id}`,
      });
    } else {
      waiting++;
    }
  }
  const total = ontime + late;
  return {
    inputs: { ontime, total },
    extras: waiting
      ? [{ key: "waiting", label: "รอผล", value: waiting, hint: "ยังไม่ตอบรับและยังไม่เลย SLA — ไม่นับทั้งตัวเศษและตัวหาร" }]
      : undefined,
    offenders: offenders.length ? offenders : undefined,
  };
}

/**
 * G1 — ส่งงานกราฟิกตรงกำหนดที่ยืนยันไว้
 *
 * ฐาน = งานที่ **committedDueDate ตกในงวดนั้น** (หลักเดียวกับ M2 — ตัวหารคืองานที่ครบกำหนด ไม่ใช่งาน
 * ที่ส่งจริง) งานที่ยังไม่ยืนยันวันส่ง (committedDueDate=null) ไม่มีทางรู้งวดจากตัวมันเอง จึงจัดกลุ่ม
 * ด้วย requestedDueDate แทน (วันที่ผู้ขอต้องการเบื้องต้น) เพื่อให้ยังนับรวมอยู่ใน "unconfirmed" ของ
 * งวดที่ควรจะได้รับผลกระทบ ไม่ใช่หายไปเงียบๆ
 *
 * กฎ 4 ทาง (ต่างจากกฎ 3 กองของ M2/P1 ตรงที่เพิ่มทางที่ 4 — ส่งช้าแล้ว ไม่ใช่แค่ยังไม่ส่งแล้วเลยกำหนด):
 *   1. ส่งแล้วภายในเส้นตาย                  → ผ่าน (ตัวเศษ)
 *   2. ส่งแล้วเกินเส้นตาย                    → ไม่ผ่าน (ตัวหารอย่างเดียว)
 *   3. ยังไม่ส่ง และเลยเส้นตายแล้ว           → ไม่ผ่าน (ตัวหารอย่างเดียว)
 *   4. ยังไม่ส่ง และยังไม่เลยเส้นตาย         → ตัดออกทั้งคู่ (extras "รอผล")
 * เส้นตาย = เวลาเลิกงานของวัน committedDueDate บวกเวลาที่หยุดนาฬิการะหว่างทาง (เพดานต่อครั้ง — ดู
 * design/pause.ts) — ต่างจาก M2/P1 ตรงที่ใช้ "วันที่" ไม่ใช่ "ชั่วโมงนับจาก createdAt"
 */
function computeDesignOntime(input: AutoInput): AutoResult {
  const rows = input.designRequests ?? [];
  const cfg = input.businessHours;
  const capDays = input.designPauseCapBusinessDays ?? DEFAULT_PAUSE_CAP_BUSINESS_DAYS;

  const dueRows = rows.filter((r) => r.committedDueDate && within(r.committedDueDate, input.range));
  const unconfirmedRows = rows.filter(
    (r) => !r.committedDueDate && r.status !== "cancelled" && within(r.requestedDueDate, input.range)
  );

  if (dueRows.length === 0 && unconfirmedRows.length === 0) {
    return { inputs: { ontime: null, due_total: null, unconfirmed: null, paused_hours: null, date_negotiated: null } };
  }

  let ontime = 0;
  let late = 0;
  let waiting = 0;
  let dateNegotiated = 0;
  let pausedMinutesInPeriod = 0;
  const offenders: KpiOffender[] = [];
  for (const r of dueRows) {
    const hardStop = r.deliveredAt ?? input.now;
    const pausedMin = computePausedBusinessMinutes(r.pauses, { hardStop, cfg, capBusinessDays: capDays });
    const effectiveDue = computeEffectiveDueDate(r.committedDueDate!, pausedMin, cfg);
    if (r.deliveredAt) {
      if (r.deliveredAt.getTime() <= effectiveDue.getTime()) ontime++;
      else {
        late++;
        if (r.id != null) offenders.push({
          id: r.id, label: r.requestNo ?? `#${r.id}`,
          detail: `ส่งงานเมื่อ ${fmtOffenderDate(r.deliveredAt)} — เกินกำหนด (กำหนดส่ง ${fmtOffenderDate(effectiveDue)})`,
          href: `/design/${r.id}`,
        });
      }
    } else if (input.now.getTime() > effectiveDue.getTime()) {
      late++;
      if (r.id != null) offenders.push({
        id: r.id, label: r.requestNo ?? `#${r.id}`,
        detail: `ยังไม่ส่งงาน — เกินกำหนดแล้ว (กำหนดส่ง ${fmtOffenderDate(effectiveDue)})`,
        href: `/design/${r.id}`,
      });
    } else {
      waiting++;
    }
    if (r.committedDueDate!.getTime() > r.requestedDueDate.getTime()) dateNegotiated++;
    // paused_hours (ตัวเลขที่แสดงบนหน้าจอ) ตัดเฉพาะส่วนที่ทับซ้อนกับงวดนี้ — คนละค่ากับ pausedMin
    // ด้านบนที่ใช้ขยายเส้นตายจริง (นับเต็มไม่ตัดงวด) ตั้งใจให้ต่างกัน ดู design/pause.ts
    pausedMinutesInPeriod += clipPausedMinutesToRange(r.pauses, hardStop, input.range);
  }

  const total = ontime + late;
  return {
    inputs: {
      ontime,
      due_total: total,
      unconfirmed: unconfirmedRows.length,
      paused_hours: Math.round((pausedMinutesInPeriod / 60) * 100) / 100,
      date_negotiated: dateNegotiated,
    },
    extras: waiting
      ? [{ key: "waiting", label: "รอผล", value: waiting, hint: "ยังไม่ส่งงานและยังไม่เลยกำหนด — ไม่นับทั้งตัวเศษและตัวหาร" }]
      : undefined,
    offenders: offenders.length ? offenders : undefined,
  };
}

/** นาทีที่หยุดนาฬิกาซึ่งทับซ้อนกับช่วงงวดที่รายงาน (wall-clock ตรงไปตรงมา ไม่ใช่นาทีทำการ — ตัวเลขนี้
 *  ใช้แค่ให้คนอ่านเข้าใจภาพรวม ไม่ใช่ตัวขับเคลื่อนผ่าน/ไม่ผ่าน) */
function clipPausedMinutesToRange(pauses: PauseIntervalInput[], hardStop: Date, range: PeriodRange): number {
  let total = 0;
  for (const p of pauses) {
    const end = p.endedAt ?? hardStop;
    const from = Math.max(p.startedAt.getTime(), range.from.getTime());
    const to = Math.min(end.getTime(), range.to.getTime());
    if (to > from) total += (to - from) / 60000;
  }
  return total;
}

/** G3 — จำนวนชิ้นงานกราฟิกที่ส่งมอบในงวดนั้น (นับจาก deliveredAt) — ยังไม่ตั้งเป้าตัวเลข รอสะสมข้อมูล
 *  ก่อน (ดู seed g3_design_delivered_count) ศูนย์เป็นค่าจริงที่มีความหมาย จึงคืนตัวเลขเสมอ ไม่คืน null
 *  ทั้งที่แบบแผนสูตรอื่นในไฟล์นี้คืน null เมื่อไม่มีแถว — ตั้งใจต่างกันสำหรับ metric แบบนับ (ดูคอมเมนต์
 *  ในแผน "ศูนย์จริงต้องอ่านว่า 0 ไม่ใช่ช่องว่าง") */
function computeDesignDeliveredCount(input: AutoInput): AutoResult {
  const rows = (input.designRequests ?? []).filter((r) => r.deliveredAt && within(r.deliveredAt, input.range));
  return { inputs: { delivered: rows.length } };
}

/** ทะเบียนสูตรอัตโนมัติ — ต้องมีคู่กับ `AUTO_SOURCES` ใน definitions.ts เสมอ */
export const AUTO_CALCULATORS: Record<AutoSourceKey, (input: AutoInput) => AutoResult> = {
  onboarding_ontime: computeOnboardingOntime,
  ticket_sla_closed: computeTicketSla,
  incident_response_time: computeIncidentResponse,
  project_completed_count: computeProjectCompletedCount,
  request_ack_sla: computeRequestAckSla,
  design_ontime: computeDesignOntime,
  design_delivered_count: computeDesignDeliveredCount,
};

/** วันที่/เวลาแบบสั้นสำหรับข้อความ offender (ใช้ TH_TIME_ZONE เสมอ — เซิร์ฟเวอร์รัน UTC) */
function fmtOffenderDate(d: Date): string {
  return new Intl.DateTimeFormat("th-TH", { dateStyle: "short", timeStyle: "short", timeZone: TH_TIME_ZONE }).format(d);
}

function within(d: Date, r: PeriodRange): boolean {
  const t = d.getTime();
  return t >= r.from.getTime() && t <= r.to.getTime();
}

// ── ประกอบร่าง ──────────────────────────────────────────────────────────────

export type ComputeArgs = {
  metric: MetricSpec;
  period: KpiPeriod;
  /** ค่าที่คนกรอกไว้ (มีเฉพาะช่องที่กรอกแล้ว) */
  stored: Record<string, number | null>;
  /** ข้อมูลสำหรับสูตรอัตโนมัติ — ไม่ส่งมา = คิดจากค่าที่กรอกอย่างเดียว */
  auto?: AutoInput;
  /** ค่าที่ล็อกไว้ตอนส่งรายงาน — ถ้ามี ให้ใช้ค่านี้เป็นค่าที่รายงานจริงเสมอ */
  locked?: { inputs: Record<string, number | null>; value: number | null } | null;
  now: Date;
};

/**
 * คำนวณผลของ KPI หนึ่งข้อในงวดหนึ่ง — จุดเดียวที่ทุกหน้าจอ/รายงานเรียกใช้
 *
 * ลำดับความสำคัญของค่า: **ค่าที่ล็อกไว้ > สูตรอัตโนมัติ > ค่าที่กรอกมือ**
 * ล็อกมาก่อนเพราะเป็นตัวเลขที่เซ็นส่ง QMR ไปแล้ว ต้องไม่เปลี่ยนตามข้อมูลที่ขยับทีหลัง
 */
export function computePeriod(args: ComputeArgs): KpiPeriodResult {
  const { metric, period, stored, locked } = args;

  if (locked) {
    return {
      period,
      inputs: { ...locked.inputs },
      value: locked.value,
      status: judge(metric, locked.value),
    };
  }

  const inputs: Record<string, number | null> = {};
  for (const i of metric.inputs) inputs[i.key] = stored[i.key] ?? null;

  let value: number | null = null;
  let reason: string | undefined;
  let extras: KpiPeriodResult["extras"];
  let offenders: KpiOffender[] | undefined;
  let autoKeys: string[] | undefined;

  const source = findAutoSource(metric.autoSourceKey);
  if (source && args.auto) {
    if (source.scope === "stream" && (args.auto.streamCodes ?? []).length === 0) {
      // KPI ข้อนี้ต้องระบุว่านับเฉพาะ RequestStream ไหน (เช่น M2 = it_support เท่านั้น) — ถ้าแอดมิน
      // เผลอล้างค่าจนว่าง ต้องหยุดตรงนี้แล้วบอกเหตุผล ห้ามปล่อยให้ตกไปนับทุก stream ปนกันเงียบๆ
      return {
        period,
        inputs,
        value: null,
        status: "unavailable",
        reason: "ยังไม่ได้กำหนดว่า KPI นี้นับจากประเภทคำร้องไหน — ไปตั้งค่าที่หน้า /kpi/settings ก่อน",
      };
    }
    if (source.dataFrom && isBefore(period, source.dataFrom)) {
      // ข้อมูลต้นทางยังไม่มีในระบบช่วงนั้น — บอกเหตุผลตรง ๆ ห้ามแสดง 0% ที่ทำให้เข้าใจผิด
      return {
        period,
        inputs,
        value: null,
        status: "unavailable",
        reason: source.dataFromNote ?? "ยังไม่มีข้อมูลต้นทางในระบบสำหรับงวดนี้",
      };
    }
    const calc = AUTO_CALCULATORS[source.key];
    const res = calc(args.auto);
    autoKeys = Object.keys(res.inputs);
    for (const [k, v] of Object.entries(res.inputs)) inputs[k] = v;
    if (res.value !== undefined) value = res.value;
    reason = res.reason;
    extras = res.extras;
    offenders = res.offenders;
  }

  if (metric.valueMode !== "auto") value = valueFromInputs(metric, inputs);

  const hasAnyInput = metric.inputs.some((i) => inputs[i.key] != null);
  let status: KpiStatus = judge(metric, value);
  if (value == null) {
    if (reason) status = "unavailable";
    else if (!hasAnyInput) status = "empty";
    else if (metric.valueMode === "ratio") {
      // มีค่าดิบแต่คำนวณไม่ได้ = ตัวหารเป็น 0 หรือกรอกไม่ครบ — ต้องบอกให้รู้ ไม่ใช่ปล่อยว่าง
      status = "unavailable";
      reason = "ตัวหารเป็นศูนย์หรือกรอกค่าดิบไม่ครบ";
    }
  } else if (metric.targetScope === "year" && metric.cadence !== "yearly") {
    // เป้าจริงเป็นรายปี (เช่น "อย่างน้อย 1 เรื่อง/ปี" แต่บันทึกผลรายเดือน) — งวดย่อยมีค่าแล้ว แต่ห้าม
    // ตัดสินผ่าน/ไม่ผ่านทีละงวด (เดือนที่ทำได้ 0 ไม่ควรขึ้น "ไม่ผ่าน" ทั้งที่ทั้งปีอาจเกินเป้าไปแล้ว)
    // การตัดสินจริงอยู่ที่ `judgeYearSummary()` กับยอดรวมทั้งปีแทน
    status = "annual_target";
  }

  return { period, inputs, value, status, reason, autoKeys, extras, offenders };
}

function isBefore(p: KpiPeriod, at: { year: number; month: number }): boolean {
  return p.year * 100 + p.month < at.year * 100 + at.month;
}

/** สรุปทั้งปี (แถว "รวม / เฉลี่ย" ท้ายตารางในฟอร์ม ISO) */
export function summarizeYear(
  metric: MetricSpec,
  results: KpiPeriodResult[]
): { inputs: Record<string, number | null>; value: number | null } {
  const inputs: Record<string, number | null> = {};
  for (const i of metric.inputs) {
    const vals = results.map((r) => r.inputs[i.key]).filter((v): v is number => v != null);
    inputs[i.key] = vals.length ? vals.reduce((a, b) => a + b, 0) : null;
  }
  // % ทั้งปีต้องคิดจากผลรวมค่าดิบ ไม่ใช่เฉลี่ยของ % รายเดือน
  // (เฉลี่ยของ % ให้น้ำหนักเดือนที่มีงาน 2 ชิ้นเท่ากับเดือนที่มีงาน 200 ชิ้น ซึ่งบิดเบือนความจริง)
  if (metric.valueMode === "ratio") return { inputs, value: valueFromInputs(metric, inputs) };
  if (metric.valueMode === "sum" || metric.valueMode === "input") {
    return { inputs, value: valueFromInputs(metric, inputs) };
  }
  const vals = results.map((r) => r.value).filter((v): v is number => v != null);
  return { inputs, value: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null };
}

export { DEFAULT_BUSINESS_HOURS, businessMinutesBetween };
