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
  addBusinessMinutes,
  businessMinutesBetween,
  withStreamLeave,
  DESIGN_LEAVE_KEY,
} from "@/lib/business-hours";
import { computeEffectiveDueDate } from "@/lib/design/pause";
import { computePausedBusinessMinutes, computeRequestPausedMinutes, DEFAULT_PAUSE_CAP_BUSINESS_DAYS, type PauseIntervalInput } from "@/lib/work-pause";
import { IMPACT_META, resolveDueDate, respondDueDate } from "@/lib/request-priority";
/** ระดับความด่วนในตารางรายการที่นับ — แสดงเป็นคำไทยชุดเดียวกับสไลด์สถิติของโหมดนำเสนอ (present-stats.ts)
 *  เดิมส่งค่าดิบ high/medium/low ไปถึงหน้าจอ (ผู้ใช้เห็นในโหมดนำเสนอ 2569-10-17) · แสดงผลอย่างเดียว ไม่กระทบสูตร */
const priorityText = (p: string): string => (IMPACT_META as Record<string, { label: string }>)[p]?.label ?? p;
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
  /** จำนวนรายการที่ประกอบเป็นตัวเลขงวดนี้ — คำนวณเสมอ (ไม่ต้องเปิด withRecords) ใช้แสดงปุ่ม
   *  "ดูรายการ (N)" โดยไม่ต้องดึงรายการเต็มมาก่อน — เฉพาะ 6 สูตรที่มี recordColumns เท่านั้น
   *  (M2/M3/P1/G1/G3/Y1) ไม่ใช่ทุก autoSourceKey */
  recordCount?: number;
  /** รายการเต็มที่ประกอบเป็นตัวเลขงวดนี้ — สร้างเฉพาะเมื่อ AutoInput.withRecords===true (ตัวนี้แพง
   *  เพราะ format วันที่ทุกช่องของทุกใบ) ใช้ตอบคำถาม "ตัวเลขนี้มาจากใบไหนบ้าง" ทั้งกอง counted/missed/
   *  excluded ไม่ใช่แค่ที่ทำให้ตกเหมือน KpiOffender เดิม */
  records?: KpiRecord[];
  /** เฉพาะงวดที่ล็อกแล้ว — ค่าที่คำนวณสดจากข้อมูลปัจจุบัน (ต่างจาก value ที่มาจาก snapshot เสมอ)
   *  ใช้แค่แสดงแบนเนอร์เทียบเลขใน dialog ห้ามหน้าไหนอื่นอ่านค่านี้ไปใช้แทน value */
  liveValue?: number | null;
  /** เฉพาะ KPI แบบค่าเฉลี่ย (M3): ผลรวมนาทีและจำนวนเหตุที่นับเข้าค่าเฉลี่ยของงวดนี้ (value = sum ÷ count)
   *  ให้ summarizeYear() คิดค่าทั้งปีจากผลรวมค่าดิบ ไม่ใช่เฉลี่ยของค่าเฉลี่ยรายเดือน · ตัวเลขล้วน ผ่าน unstable_cache ได้ */
  meanParts?: { sum: number; count: number };
};

/** ผลของ record หนึ่งแถวต่อ KPI งวดนั้น — ใช้แค่จัดสี/จัดกลุ่มใน UI ความจริงเต็มอยู่ที่ outcomeLabel
 *  และ countsToward */
export type KpiRecordOutcome = "counted" | "missed" | "excluded";

/** รายการเดี่ยวที่ประกอบเป็นตัวเลข KPI งวดนั้น — ทั้งที่นับเข้า/ไม่นับเข้า/ตัดออกทั้งคู่
 *  `href` ไม่มี = ไม่มีหน้ารายละเอียดให้ลิงก์ไป (M3 เดี๋ยวนี้มี /incidents/[id] แล้ว แต่เผื่อ source
 *  อื่นในอนาคตที่ไม่มีหน้ารายละเอียด) */
export type KpiRecord = {
  id: number;
  label: string;
  href?: string;
  outcome: KpiRecordOutcome;
  /** ความจริงสำหรับคนอ่าน เป็นภาษาไทย — ใช้แสดงในตาราง/CSV */
  outcomeLabel: string;
  /** ช่องค่าดิบ (KpiMetricInput.key) ที่แถวนี้ถูกนับเข้า — จุดเดียวที่พิสูจน์ได้ว่ารายการตรงกับตัวเลข
   *  KPI (ดูเทสต์ "กระทบยอด" ใน compute.test.ts) ว่างเปล่า = ไม่นับเข้าช่องไหนเลย (ตัดออกทั้งคู่) */
  countsToward: string[];
  /** ค่าตามลำดับ AutoSource.recordColumns — format วันที่/เวลาไว้แล้วที่นี่ (ห้าม format ในคอมโพเนนต์) */
  cells: (string | null)[];
};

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

/** metric ชั่วคราวไว้ใช้กับ slaPercent() เท่านั้น — ไม่ใช่ KpiMetric จริงในระบบ (ไม่มี key ทับกัน) */
const SLA_RATIO_METRIC: MetricSpec = {
  key: "__sla_ratio__", cadence: "monthly", unit: "percent", direction: "higher",
  targetValue: null, valueMode: "ratio", numeratorKey: "ontime", denominatorKey: "total", valueKey: null,
  autoSourceKey: null, inputs: [],
};

/**
 * ontime/total → % แบบเดียวกับที่ KPI ใช้ (ผ่าน valueFromInputs ตัวเดียวกัน) — ห้ามหาร ontime/total*100
 * เองที่จุดเรียกใช้ ไม่งั้นจะพลาดกรณี total=null (ยังไม่มีข้อมูล → ต้องเป็น "—" ไม่ใช่ 0%) และ total=0
 * (ป้องกัน #DIV/0! ที่ไฟล์นี้ตั้งใจกันไว้อยู่แล้ว)
 */
export function slaPercent(ontime: number | null, total: number | null): number | null {
  return valueFromInputs(SLA_RATIO_METRIC, { ontime, total });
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

  /** เวลาที่ `priority` ที่คำนวณจากสองแกนเปลี่ยนล่าสุด — ใช้กฎ "เลื่อนฐานเส้นตาย" (docs/adr/0018)
   *  ไม่ส่งมา = ไม่เคยเปลี่ยนระดับ เส้นตายนับจาก createdAt ตามปกติ (พฤติกรรมเดิมทุกประการ) */
  priorityChangedAt?: Date | null;
  /** id/เลขที่คำร้อง — optional กันไม่ให้ fixture เดิมของ compute.test.ts พังตอน compile (ไม่ส่งมา =
   *  ไม่มี record ระบุตัวตนได้ แต่ตัวเลข %/count คำนวณเหมือนเดิมทุกกรณี) ใช้สร้าง KpiRecord เท่านั้น */
  id?: number;
  requestNo?: string;
  /** ผู้แจ้ง/แผนก/อาการ — optional เช่นกัน ใช้แค่แสดงในตาราง "ดูรายการ" ไม่กระทบตัวเลข */
  reporterName?: string;
  departmentName?: string | null;
  summary?: string;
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
  /** เวลาที่ผู้ใช้กลับมาทำงานได้ (รวมทางเลี่ยงชั่วคราว) — ใช้แสดง "เวลาที่ผู้ใช้เดือดร้อน" เป็นข้อมูล
   *  ประกอบ **ยังไม่ใช่ค่า KPI** (ดู docs/adr/0019 — รอข้อมูลจริง 3-6 เดือนค่อยพิจารณาย้ายเป้า) */
  mitigatedAt?: Date | null;
  /** id ของ SystemIncident — optional (เหตุผลเดียวกับ TicketInput.id) ไม่มี requestNo เพราะทะเบียน
   *  เหตุขัดข้องไม่มีเลขที่แบบมนุษย์อ่าน — แต่มีหน้ารายละเอียด /incidents/[id] แล้ว */
  id?: number;
  /** ชื่อเหตุ — optional ใช้เป็น label ของ KpiRecord (ไม่มี = fallback "Network #id") */
  title?: string;
};

/** โครงการพัฒนา (BudgetProject) เท่าที่สูตร Y1 ต้องรู้ */
export type ProjectInput = {
  /** id/ชื่อโครงการ — optional (เหตุผลเดียวกับ TicketInput.id) ใช้สร้าง KpiRecord ของ Y1 เท่านั้น */
  id?: number;
  name?: string;
  departmentName?: string | null;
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
  /** เวลาที่กราฟิกรับงาน — วันลาที่กรอกหลังจุดนี้เลื่อนวันส่ง (computeEffectiveDueDate) · ไม่ส่ง = ใช้ createdAt */
  acceptedAt?: Date | null;
  /** id/เลขที่คำร้อง — optional (เหตุผลเดียวกับ TicketInput.id) */
  id?: number;
  requestNo?: string;
  title?: string;
  requesterName?: string;
  workType?: string;
  departmentName?: string | null;
};

export type AutoInput = {
  range: PeriodRange;
  businessHours: BusinessHoursConfig;
  /** SLA "แก้ไขเสร็จ" ค่ากลางต่อระดับความด่วน + ค่าเริ่มต้น หน่วยนาที (จาก getTicketConfig()) */
  slaMinutes?: Record<string, number>;
  slaDefaultMinutes?: number;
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
   *  slaMinutes/slaDefaultMinutes ด้านบนคือค่ากลางของ M2 (หน่วยนาทีเหมือนกัน — ดู stream-config.ts) */
  streamRespondMinutes?: Record<string, Record<string, number>>;
  /** SLA "แก้ไขเสร็จ" ต่อ stream ต่อระดับความด่วน หน่วยนาที — mergeStreamSla().resolveMinutes
   *  ใช้กับ M2 (ticket_sla_closed) · ไม่มีค่าของ stream นั้น = ตกไปใช้ค่ากลาง slaMinutes/slaDefaultMinutes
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
  /** เปิดใช้เมื่อจะสร้าง KpiRecord[] เต็ม (แพง — format วันที่ทุกช่องของทุกใบ) ค่าเริ่มต้น (ไม่ส่งมา/
   *  false) = สร้างแค่ recordCount (ตัวนับ) เท่านั้น — ผู้เรียก loadKpiYear ส่วนใหญ่ (หน้าภาพรวม,
   *  dashboard, portfolio, overlay PDF, export Excel) ไม่ต้องการรายการเต็มเลย เปิดเฉพาะตอนกด
   *  "ดูรายการ" หรือหน้ารายงานทั้งปีเท่านั้น */
  withRecords?: boolean;
};

export type AutoResult = {
  inputs: Record<string, number | null>;
  /** ใส่เมื่อสูตรกำหนดค่า KPI เอง (valueMode = auto) */
  value?: number | null;
  reason?: string;
  extras?: KpiPeriodResult["extras"];
  recordCount?: number;
  records?: KpiRecord[];
  /** สูตรแบบค่าเฉลี่ย (M3): ผลรวมและจำนวนที่หารกันเป็น value — ใช้สรุปทั้งปีจากค่าดิบ */
  meanParts?: { sum: number; count: number };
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
/**
 * M2 — แก้ปัญหาเสร็จภายใน SLA (กฎ 3 กอง: ทัน/ไม่ทัน/รอผล) — export ไว้ให้รายงานนอกไปป์ไลน์ KPI
 * (เช่น /reports/repair-requests, /service-desk-overview) เรียกใช้ตรง ๆ แทนการเขียนสูตรซ้ำ
 * ⚠️ `input.streamCodes` ไม่บังคับที่ระดับ type แต่ผู้เรียกนอกไปป์ไลน์ **ต้องส่งมาเสมอ** — ค่าว่าง/ไม่ส่ง
 * ทำให้ฟังก์ชันนี้นับทุก stream ปนกัน (การ์ดกันเรื่องนี้ปกติอยู่ที่ computePeriod ซึ่งผู้เรียกตรงจะไม่ผ่าน)
 */
export function computeTicketSla(input: AutoInput): AutoResult {
  // scope:"stream" บังคับให้ computePeriod เรียกมาถึงตรงนี้ได้ก็ต่อเมื่อ streamCodes ไม่ว่างแล้วเท่านั้น
  // (เช็คไว้ที่ computePeriod) กรองซ้ำที่นี่อีกชั้นเผื่อมีผู้เรียกอื่นในอนาคตไม่ผ่านทางนั้น
  const streamCodes = input.streamCodes ?? [];
  const rows = (input.tickets ?? []).filter(
    (t) => within(t.createdAt, input.range) && (streamCodes.length === 0 || (t.streamCode != null && streamCodes.includes(t.streamCode)))
  );
  if (rows.length === 0) return { inputs: { ontime: null, total: null } };

  const slaMinutesMap = input.slaMinutes ?? {};
  const slaDefaultMinutes = input.slaDefaultMinutes ?? 24 * 60;
  // เส้นตายต่อ stream (นาที) ทับค่ากลาง (นาทีเหมือนกัน) — ชุดเดียวกับที่กระดานใช้ผ่าน mergeStreamSla()
  const streamMinutes = input.streamResolveMinutes ?? {};

  let ontime = 0;
  let late = 0;
  let waiting = 0;
  const records: KpiRecord[] = [];
  for (const t of rows) {
    const minutesForStream = t.streamCode ? streamMinutes[t.streamCode]?.[t.priority] : undefined;
    // เส้นตายผ่าน resolveDueDate() ตัวเดียวกับที่กระดานใช้ (row-mapper.ts) — มีกฎ "เลื่อนฐาน" เมื่อ
    // ระดับถูกยกขึ้นหลังเส้นตายเดิมผ่านไปแล้ว ห้ามคำนวณจาก createdAt ตรง ๆ ที่นี่อีก (docs/adr/0018)
    const slaMinutes = minutesForStream ?? slaMinutesMap[t.priority] ?? slaDefaultMinutes;
    // วันลาของผู้ให้บริการของช่องนี้ — ตัวเดียวกับกระดาน (row-mapper.ts) เส้นตายเลื่อน ใบไม่ถูกตัดออก
    const bh = withStreamLeave(input.businessHours, t.streamCode);
    const rawDue = resolveDueDate(t.createdAt, slaMinutes, t.priorityChangedAt, bh);
    // นาฬิกาหยุดชั่วคราวระหว่าง "รออะไหล่" — เวลาที่รอของไม่ใช่ความล่าช้าของทีม IT (สั่งของแล้วรอส่ง)
    // ต้องใช้สูตร+เพดานเดียวกับที่กระดานใช้ (row-mapper.ts) ไม่งั้นธง "เกินกำหนด" บนจอกับตัวเลขในรายงาน
    // จะไม่ตรงกัน · hardStop = เวลาที่งานจบจริง (ไม่ใช่ now) กันช่วงที่ยังเปิดค้างลากเลยจุดจบของงาน
    const finishedAt = t.handedOffAt ?? t.closedAt ?? null;
    const pausedMinutes = computeRequestPausedMinutes(t.pauses ?? [], {
      hardStop: finishedAt ?? input.now,
      cfg: bh,
    });
    const due = pausedMinutes > 0 ? addBusinessMinutes(rawDue, pausedMinutes, bh) : rawDue;
    // นาฬิกาหยุดตอนส่งซ่อมนอก — ใช้กติกาเดียวกับแถบ SLA บนบอร์ด (OPENISH_STATUSES)
    // handedOffAt มาก่อน closedAt เสมอ: เมื่อเครื่องออกจากมือ IT ไปอยู่ที่ร้าน นาฬิกาหยุดตรงนั้น
    // ถ้าใช้ closedAt เป็นหลัก งานที่ IT ทำครบใน 5 ชม. แต่ร้านคืนเครื่องอีก 2 สัปดาห์จะกลายเป็นเกิน SLA
    const finished = finishedAt;
    // ใบที่เส้นตายเลื่อนเพราะวันลาของผู้ให้บริการ — ติดป้ายไว้ในผลของรายการ ให้ผู้ประเมินเห็นว่าปรับด้วยอะไร
    // (คิดเส้นตายแบบไม่มีวันลาเทียบเฉพาะใบของช่องที่มีวันลาเท่านั้น ช่องอื่นได้ cfg ตัวเดิมกลับมา)
    let leaveNote = "";
    if (input.withRecords && bh !== input.businessHours) {
      const plainRaw = resolveDueDate(t.createdAt, slaMinutes, t.priorityChangedAt, input.businessHours);
      const plainPaused = computeRequestPausedMinutes(t.pauses ?? [], { hardStop: finishedAt ?? input.now, cfg: input.businessHours });
      const plainDue = plainPaused > 0 ? addBusinessMinutes(plainRaw, plainPaused, input.businessHours) : plainRaw;
      if (plainDue.getTime() !== due.getTime()) leaveNote = ` · เส้นตายเลื่อนเพราะวันลา (เดิม ${fmtOffenderDate(plainDue)})`;
    }
    const mkCells = () => [
      t.reporterName ?? null,
      t.departmentName ?? null,
      t.summary ?? null,
      priorityText(t.priority),
      fmtOffenderDate(t.createdAt),
      fmtOffenderDate(due),
      finished ? fmtOffenderDate(finished) : null,
    ];
    if (finished) {
      if (finished.getTime() <= due.getTime()) {
        ontime++;
        if (input.withRecords && t.id != null) records.push({
          id: t.id, label: t.requestNo ?? `#${t.id}`, href: `/repairs/requests/${t.id}`,
          outcome: "counted", outcomeLabel: `เสร็จภายใน SLA${leaveNote}`, countsToward: ["ontime", "total"], cells: mkCells(),
        });
      } else {
        late++;
        if (input.withRecords && t.id != null) records.push({
          id: t.id, label: t.requestNo ?? `#${t.id}`, href: `/repairs/requests/${t.id}`,
          outcome: "missed", outcomeLabel: `ปิดงานเกิน SLA${leaveNote}`, countsToward: ["total"], cells: mkCells(),
        });
      }
    } else if (input.now.getTime() > due.getTime()) {
      late++;
      if (input.withRecords && t.id != null) records.push({
        id: t.id, label: t.requestNo ?? `#${t.id}`, href: `/repairs/requests/${t.id}`,
        outcome: "missed", outcomeLabel: `ยังไม่ปิด — เกิน SLA แล้ว${leaveNote}`, countsToward: ["total"], cells: mkCells(),
      });
    } else {
      waiting++;
      if (input.withRecords && t.id != null) records.push({
        id: t.id, label: t.requestNo ?? `#${t.id}`, href: `/repairs/requests/${t.id}`,
        outcome: "excluded", outcomeLabel: `รอผล — ยังไม่ปิดและยังไม่เลย SLA${leaveNote}`, countsToward: [], cells: mkCells(),
      });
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
    recordCount: rows.length,
    records: input.withRecords ? records : undefined,
  };
}

/**
 * M3 — เวลาเริ่มดำเนินการเมื่อเกิดเหตุขัดข้อง
 * ค่า KPI = ค่าเฉลี่ยของช่วง "รู้เหตุ → เริ่มลงมือ/แจ้งผู้ให้บริการ" เป็นนาที (เวลาจริง ไม่ใช่เวลาทำการ
 * เพราะเหตุขัดข้องเกิดนอกเวลาทำการก็ต้องรับมือ) · ค่าดิบ = จำนวนเหตุแยกตามประเภท ตามฟอร์มเดิม
 * ตั้งใจไม่ใช้ MTTR เต็มเวลา เพราะรวมช่วงรอผู้ให้บริการภายนอกซึ่งฝ่าย IT ควบคุมไม่ได้
 */
/** ป้ายหมวดเหตุขัดข้อง — ใช้ในชื่อ record และคอลัมน์ "ประเภท" ของ drill-down */
const CATEGORY_LABEL: Record<IncidentInput["category"], string> = {
  network: "Network",
  server: "Server",
  cloud: "Cloud",
};

function computeIncidentResponse(input: AutoInput): AutoResult {
  // นับทั้ง network, server และ cloud — เคยมีแผนตัดหมวด "server" ออกตั้งแต่ ก.ย. 2569 แต่ไม่ได้ตัด
  // (ผู้ใช้ยืนยัน 2569-10-06 · ยังมีเซิร์ฟเวอร์แลป/การตลาด/บัญชี และ NAS ที่ล่มแล้วกระทบทั้งแผนก — docs/adr/0019)
  const rows = (input.incidents ?? []).filter((i) => within(i.detectedAt, input.range));
  const counts = { network: 0, server: 0, cloud: 0 };
  const durations: number[] = [];
  let unanswered = 0;
  // M3 เป็นค่าเฉลี่ย ไม่ใช่อัตราส่วน จึงไม่มีกอง "missed" แบบ M2/P1/G1 — ตัวคำนวณนี้ไม่มี targetValue
  // ใน AutoInput และห้ามเพิ่มเข้าไปเพื่อระบายสีแถว (judge() เป็นที่เดียวที่รู้จักเป้า) — มีแค่
  // counted (นับเข้าค่าเฉลี่ย) กับ excluded (ยังไม่บันทึกเวลาเริ่มดำเนินการ)
  const label = (i: IncidentInput) => i.title ?? `${CATEGORY_LABEL[i.category]} #${i.id}`;
  const withDuration: { i: IncidentInput; minutes: number }[] = [];
  const unansweredRows: IncidentInput[] = [];
  // เวลาที่ผู้ใช้เดือดร้อนจริง (รู้เหตุ → กู้สถานการณ์ได้) — ข้อมูลประกอบ ไม่ใช่ค่า KPI
  const impactMinutes: number[] = [];
  for (const i of rows) {
    counts[i.category] += 1;
    if (i.mitigatedAt) impactMinutes.push(Math.max(0, (i.mitigatedAt.getTime() - i.detectedAt.getTime()) / 60000));
    if (i.actionStartedAt) {
      const minutes = Math.max(0, (i.actionStartedAt.getTime() - i.detectedAt.getTime()) / 60000);
      durations.push(minutes);
      withDuration.push({ i, minutes });
    } else {
      unanswered++;
      unansweredRows.push(i);
    }
  }
  const inputs = {
    network: rows.length ? counts.network : null,
    server: rows.length ? counts.server : null,
    cloud: rows.length ? counts.cloud : null,
  };
  if (rows.length === 0) return { inputs, recordCount: 0 };

  const catLabel = (c: IncidentInput["category"]) => CATEGORY_LABEL[c];
  const mkRecord = (i: IncidentInput, outcome: KpiRecordOutcome, outcomeLabel: string): KpiRecord | null => {
    if (i.id == null) return null;
    return {
      id: i.id, label: label(i), href: `/incidents/${i.id}`, outcome, outcomeLabel,
      countsToward: [i.category],
      cells: [
        catLabel(i.category), fmtOffenderDate(i.detectedAt),
        i.actionStartedAt ? fmtOffenderDate(i.actionStartedAt) : null,
        i.actionStartedAt ? String(Math.round(Math.max(0, (i.actionStartedAt.getTime() - i.detectedAt.getTime()) / 60000))) : null,
      ],
    };
  };
  // เรียง: ยังไม่บันทึกเวลาขึ้นก่อน แล้วช้าสุด→เร็วสุด (คงเจตนาเดิมของ TOP_N โดยไม่ตัดทิ้ง)
  const buildRecords = () => [
    ...unansweredRows.map((i) => mkRecord(i, "excluded", "ยังไม่บันทึกเวลาเริ่มดำเนินการ — ไม่นับเข้าค่าเฉลี่ย")).filter((r): r is KpiRecord => r != null),
    ...withDuration
      .slice()
      .sort((a, b) => b.minutes - a.minutes)
      .map(({ i }) => mkRecord(i, "counted", "นับเข้าค่าเฉลี่ย"))
      .filter((r): r is KpiRecord => r != null),
  ];
  const recordCount = rows.filter((i) => i.id != null).length;

  if (durations.length === 0) {
    return {
      inputs, value: null, reason: "มีเหตุขัดข้องแต่ยังไม่ได้บันทึกเวลาที่เริ่มดำเนินการ",
      recordCount, records: input.withRecords ? buildRecords() : undefined,
    };
  }
  const avg = durations.reduce((a, b) => a + b, 0) / durations.length;
  // ข้อมูลประกอบ (ยังไม่ใช่ค่า KPI และยังไม่มีเป้า — ดู docs/adr/0019): เวลาเฉลี่ยจน "ผู้ใช้กลับมา
  // ทำงานได้" ซึ่งเป็นสิ่งที่วัตถุประสงค์ของ M3 พูดถึงจริง ๆ แต่ยังไม่มีข้อมูลพอจะตั้งเป้า
  const extras: KpiPeriodResult["extras"] = [];
  if (unanswered) extras.push({ key: "no_action_time", label: "ยังไม่บันทึกเวลาเริ่มดำเนินการ", value: unanswered });
  if (impactMinutes.length) {
    extras.push({
      key: "user_impact_minutes",
      label: "เวลาเฉลี่ยจนผู้ใช้กลับมาทำงานได้ (นาที)",
      value: Math.round(impactMinutes.reduce((a, b) => a + b, 0) / impactMinutes.length),
      hint: `จาก ${impactMinutes.length} เหตุที่บันทึกเวลากู้สถานการณ์ไว้ — ข้อมูลประกอบ ยังไม่ใช่ค่า KPI`,
    });
  }
  return {
    inputs,
    value: avg,
    meanParts: { sum: durations.reduce((a, b) => a + b, 0), count: durations.length },
    extras: extras.length ? extras : undefined,
    recordCount,
    records: input.withRecords ? buildRecords() : undefined,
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
  // ขอบเขต = แผนก IT ที่ตั้งไว้ (ไม่ใช่ outcome) — โครงการแผนกอื่นไม่ใช่เรื่องของ KPI ข้อนี้เลย
  // ไม่ต้องเอามาเป็น noise ในรายการ ต่างจาก docStatus ที่เป็น outcome จริง (counted/excluded)
  const scoped = (input.projects ?? []).filter(
    (p) => p.completedAt && p.departmentId != null && deptIds.includes(p.departmentId) && within(p.completedAt, input.range)
  );
  const approved = scoped.filter((p) => p.docStatus === "approved");
  const records: KpiRecord[] = [];
  if (input.withRecords) {
    for (const p of scoped) {
      if (p.id == null) continue;
      const isApproved = p.docStatus === "approved";
      records.push({
        id: p.id, label: p.name ?? `#${p.id}`, href: `/budget/projects/${p.id}`,
        outcome: isApproved ? "counted" : "excluded",
        outcomeLabel: isApproved ? "ปิดจบและอนุมัติเอกสารครบ" : "ปิดจบแล้วแต่เอกสารยังไม่อนุมัติ — ยังไม่นับ",
        countsToward: isApproved ? ["approved"] : [],
        cells: [p.departmentName ?? null, p.docStatus, p.completedAt ? fmtOffenderDate(p.completedAt) : null],
      });
    }
  }
  return {
    inputs: { approved: approved.length },
    recordCount: scoped.filter((p) => p.id != null).length,
    records: input.withRecords ? records : undefined,
  };
}

/**
 * P1 — ตอบรับคำขอ/บั๊กภายใน SLA (โปรแกรมเมอร์ HIS/CRM)
 *
 * โครงสร้างเดียวกับ M2 (กฎ 3 กอง) แต่วัดที่ "ตอบรับ" (respondedAt) แทน "แก้เสร็จ" และเส้นตายมา
 * จาก SLA ตอบรับต่อ stream (นาที) แทนค่ากลางชั่วโมงของ M2 — ดู streamRespondMinutes ใน AutoInput
 */
/**
 * P1 — ตอบรับคำขอ/บั๊กภายใน SLA — export ไว้ให้รายงานนอกไปป์ไลน์ KPI เรียกตรง (ดูคำเตือนเรื่อง
 * streamCodes ที่ computeTicketSla ด้านบน — กติกาเดียวกัน)
 */
export function computeRequestAckSla(input: AutoInput): AutoResult {
  const streamCodes = input.streamCodes ?? [];
  const rows = (input.tickets ?? []).filter(
    (t) => within(t.createdAt, input.range) && (streamCodes.length === 0 || (t.streamCode != null && streamCodes.includes(t.streamCode)))
  );
  if (rows.length === 0) return { inputs: { ontime: null, total: null } };

  const streamMinutes = input.streamRespondMinutes ?? {};
  let ontime = 0;
  let late = 0;
  let waiting = 0;
  const records: KpiRecord[] = [];
  for (const t of rows) {
    const minutesByPriority = t.streamCode ? streamMinutes[t.streamCode] : undefined;
    // ไม่มีค่า SLA ตั้งไว้สำหรับ stream/ระดับนี้เลย — ตกไปนับเป็น "ยังไม่มี SLA อ้างอิง" ไม่ได้
    // ดังนั้น fallback 24 ชม. (1440 นาที) เป็นค่ากลางที่กว้างพอไม่ให้ตัดสินผิดพลาดรุนแรง
    const minutes = (minutesByPriority && minutesByPriority[t.priority]) ?? 1440;
    // เส้น "ตอบรับ" ไม่ใช้กฎเลื่อนฐาน (จะกลบการรับเรื่องที่ช้าจริง) มีแค่กฎกันการยกระดับหลังรับเรื่อง
    // ไปแล้วย้อนทำให้สายขึ้นมา — ตัวเดียวกับที่กระดานใช้ (ดู respondDueDate ใน request-priority.ts)
    const sbh = withStreamLeave(input.businessHours, t.streamCode);
    const due = respondDueDate(t.createdAt, minutes, t.priorityChangedAt, t.respondedAt, sbh);
    // ป้าย "เส้นตายเลื่อนเพราะวันลา" ในรายการ — ตรรกะเดียวกับ M2 ด้านบน
    let leaveNote = "";
    if (input.withRecords && sbh !== input.businessHours) {
      const plainDue = respondDueDate(t.createdAt, minutes, t.priorityChangedAt, t.respondedAt, input.businessHours);
      if (plainDue.getTime() !== due.getTime()) leaveNote = ` · เส้นตายเลื่อนเพราะวันลา (เดิม ${fmtOffenderDate(plainDue)})`;
    }
    const mkCells = () => [
      t.reporterName ?? null,
      t.departmentName ?? null,
      t.summary ?? null,
      t.streamCode ?? null,
      priorityText(t.priority),
      fmtOffenderDate(t.createdAt),
      fmtOffenderDate(due),
      t.respondedAt ? fmtOffenderDate(t.respondedAt) : null,
    ];
    if (t.respondedAt) {
      if (t.respondedAt.getTime() <= due.getTime()) {
        ontime++;
        if (input.withRecords && t.id != null) records.push({
          id: t.id, label: t.requestNo ?? `#${t.id}`, href: `/repairs/requests/${t.id}`,
          outcome: "counted", outcomeLabel: `ตอบรับทันเวลา${leaveNote}`, countsToward: ["ontime", "total"], cells: mkCells(),
        });
      } else {
        late++;
        if (input.withRecords && t.id != null) records.push({
          id: t.id, label: t.requestNo ?? `#${t.id}`, href: `/repairs/requests/${t.id}`,
          outcome: "missed", outcomeLabel: `ตอบรับเกิน SLA${leaveNote}`, countsToward: ["total"], cells: mkCells(),
        });
      }
    } else if (input.now.getTime() > due.getTime()) {
      late++;
      if (input.withRecords && t.id != null) records.push({
        id: t.id, label: t.requestNo ?? `#${t.id}`, href: `/repairs/requests/${t.id}`,
        outcome: "missed", outcomeLabel: `ยังไม่ตอบรับ — เกิน SLA แล้ว${leaveNote}`, countsToward: ["total"], cells: mkCells(),
      });
    } else {
      waiting++;
      if (input.withRecords && t.id != null) records.push({
        id: t.id, label: t.requestNo ?? `#${t.id}`, href: `/repairs/requests/${t.id}`,
        outcome: "excluded", outcomeLabel: `รอผล — ยังไม่ตอบรับและยังไม่เลย SLA${leaveNote}`, countsToward: [], cells: mkCells(),
      });
    }
  }
  const total = ontime + late;
  return {
    inputs: { ontime, total },
    extras: waiting
      ? [{ key: "waiting", label: "รอผล", value: waiting, hint: "ยังไม่ตอบรับและยังไม่เลย SLA — ไม่นับทั้งตัวเศษและตัวหาร" }]
      : undefined,
    recordCount: rows.length,
    records: input.withRecords ? records : undefined,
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
 *
 * `inputs` เหลือแค่ 2 ช่อง (ontime/due_total) ที่เข้าสูตรจริง — `unconfirmed`/`paused_hours`/
 * `date_negotiated` ไม่ใช่ KpiMetricInput อีกต่อไป (แก้ 2569-09-08: เดิม 5 ช่องทำให้ตารางกว้างกว่า
 * KPI ตัวอื่นเกือบเท่าตัว และช่องบนกระดาษ FM-MR-16-1 แคบเกินอ่านออก) ย้ายไปเป็น `extras` แทน รวมกับ
 * "รอผล" — ทั้ง 4 ตัวนี้ยังต้องส่งครบเสมอเมื่อมีข้อมูล (0 จริงต้องอ่านออกว่า 0 ไม่ใช่ไม่มีข้อมูล)
 * `countsToward` ของ records ยังคงคีย์ "unconfirmed"/"date_negotiated" ไว้เหมือนเดิม (ใช้แค่ใน CSV
 * ของหน้า records ที่ join คีย์ดิบ ไม่ได้ map กับ metric.inputs — ไม่กระทบจากการย้ายนี้)
 */
function computeDesignOntime(input: AutoInput): AutoResult {
  const rows = input.designRequests ?? [];
  // วันลาของกราฟิก (แท็บวันลา ช่อง "งานกราฟิก") — ตัวเดียวกับหน้า /design (design/view.ts)
  const cfg = withStreamLeave(input.businessHours, DESIGN_LEAVE_KEY);
  const capDays = input.designPauseCapBusinessDays ?? DEFAULT_PAUSE_CAP_BUSINESS_DAYS;

  const dueRows = rows.filter((r) => r.committedDueDate && within(r.committedDueDate, input.range));
  const unconfirmedRows = rows.filter(
    (r) => !r.committedDueDate && r.status !== "cancelled" && within(r.requestedDueDate, input.range)
  );

  if (dueRows.length === 0 && unconfirmedRows.length === 0) {
    return { inputs: { ontime: null, due_total: null } };
  }

  let ontime = 0;
  let late = 0;
  let waiting = 0;
  let dateNegotiated = 0;
  let pausedMinutesInPeriod = 0;
  const records: KpiRecord[] = [];
  for (const r of dueRows) {
    const hardStop = r.deliveredAt ?? input.now;
    const pausedMin = computePausedBusinessMinutes(r.pauses, { hardStop, cfg, capBusinessDays: capDays });
    const effectiveDue = computeEffectiveDueDate(r.committedDueDate!, pausedMin, cfg, r.acceptedAt ?? r.createdAt);
    const negotiated = r.committedDueDate!.getTime() > r.requestedDueDate.getTime();
    if (negotiated) dateNegotiated++;
    const countsToward: string[] = negotiated ? ["date_negotiated"] : [];
    const mkCells = () => [
      r.requesterName ?? null,
      r.departmentName ?? null,
      r.title ?? null,
      r.workType ?? null,
      fmtOffenderDateOnly(r.requestedDueDate),
      fmtOffenderDateOnly(r.committedDueDate!),
      fmtOffenderDate(effectiveDue),
      pausedMin > 0 ? String(Math.round((pausedMin / 60) * 100) / 100) : "0",
      String(r.pauses.length),
      r.deliveredAt ? fmtOffenderDate(r.deliveredAt) : null,
    ];
    if (r.deliveredAt) {
      if (r.deliveredAt.getTime() <= effectiveDue.getTime()) {
        ontime++;
        if (input.withRecords && r.id != null) records.push({
          id: r.id, label: r.requestNo ?? `#${r.id}`, href: `/design/${r.id}`,
          outcome: "counted", outcomeLabel: "ส่งตรงกำหนด", countsToward: [...countsToward, "ontime", "due_total"], cells: mkCells(),
        });
      } else {
        late++;
        if (input.withRecords && r.id != null) records.push({
          id: r.id, label: r.requestNo ?? `#${r.id}`, href: `/design/${r.id}`,
          outcome: "missed", outcomeLabel: "ส่งช้ากว่ากำหนด", countsToward: [...countsToward, "due_total"], cells: mkCells(),
        });
      }
    } else if (input.now.getTime() > effectiveDue.getTime()) {
      late++;
      if (input.withRecords && r.id != null) records.push({
        id: r.id, label: r.requestNo ?? `#${r.id}`, href: `/design/${r.id}`,
        outcome: "missed", outcomeLabel: "ยังไม่ส่ง — เกินกำหนดแล้ว", countsToward: [...countsToward, "due_total"], cells: mkCells(),
      });
    } else {
      waiting++;
      if (input.withRecords && r.id != null) records.push({
        id: r.id, label: r.requestNo ?? `#${r.id}`, href: `/design/${r.id}`,
        outcome: "excluded", outcomeLabel: "รอผล — ยังไม่ถึงกำหนดส่ง", countsToward: countsToward, cells: mkCells(),
      });
    }
    // paused_hours (ตัวเลขที่แสดงบนหน้าจอ) ตัดเฉพาะส่วนที่ทับซ้อนกับงวดนี้ — คนละค่ากับ pausedMin
    // ด้านบนที่ใช้ขยายเส้นตายจริง (นับเต็มไม่ตัดงวด) ตั้งใจให้ต่างกัน ดู design/pause.ts
    pausedMinutesInPeriod += clipPausedMinutesToRange(r.pauses, hardStop, input.range);
  }

  for (const r of unconfirmedRows) {
    if (input.withRecords && r.id != null) records.push({
      id: r.id, label: r.requestNo ?? `#${r.id}`, href: `/design/${r.id}`,
      outcome: "excluded", outcomeLabel: "ยังไม่ยืนยันวันส่ง — ไม่นับทั้งตัวเศษและตัวหาร",
      countsToward: ["unconfirmed"],
      cells: [
        r.requesterName ?? null, r.departmentName ?? null, r.title ?? null, r.workType ?? null,
        fmtOffenderDateOnly(r.requestedDueDate), null, null, "0", String(r.pauses.length),
        r.deliveredAt ? fmtOffenderDate(r.deliveredAt) : null,
      ],
    });
  }

  const total = ontime + late;
  const recordCount = dueRows.filter((r) => r.id != null).length + unconfirmedRows.filter((r) => r.id != null).length;
  // 4 ตัวเลขประกอบ — ไม่เข้าสูตร ไม่พิมพ์ลงกระดาษ ISO แสดงเป็น extras ในหน้าเว็บ/รายงานสรุปแทน
  // (ย้ายออกจาก inputs เมื่อ 2569-09-08 — ดูคอมเมนต์หัวฟังก์ชัน) ส่งครบทุกตัวเสมอ รวม 0 จริง
  const extras: KpiPeriodResult["extras"] = [
    { key: "unconfirmed", label: "ยังไม่ยืนยันวันส่ง", value: unconfirmedRows.length },
    { key: "paused_hours", label: "หยุดนาฬิกา (ชม.)", value: Math.round((pausedMinutesInPeriod / 60) * 100) / 100, hint: "ชั่วโมงที่หยุดนาฬิกาในงวดนี้" },
    // นับทุกครั้งของงานที่อยู่ในรายการงวดนี้ (เท่ากับผลรวมคอลัมน์ "หยุดนาฬิกา (ครั้ง)") — งานหนึ่งอยู่ได้งวดเดียว
    // ตามวันส่ง จึงไม่มีครั้งไหนถูกนับซ้ำสองเดือน แม้กดหยุดตั้งแต่เดือนก่อน
    {
      key: "pause_count", label: "หยุดนาฬิกา (ครั้ง)",
      value: [...dueRows, ...unconfirmedRows].reduce((n, r) => n + r.pauses.length, 0),
      hint: "จำนวนครั้งที่กดหยุดนาฬิกา ของงานที่ครบกำหนดในงวดนี้",
    },
    { key: "date_negotiated", label: "เลื่อนวันส่ง", value: dateNegotiated, hint: "งานที่ต้องเลื่อนวันส่งจากที่ผู้ขอต้องการเบื้องต้น" },
  ];
  if (waiting) extras.push({ key: "waiting", label: "รอผล", value: waiting, hint: "ยังไม่ส่งงานและยังไม่เลยกำหนด — ไม่นับทั้งตัวเศษและตัวหาร" });
  return {
    inputs: { ontime, due_total: total },
    extras,
    recordCount,
    records: input.withRecords ? records : undefined,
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
  const records: KpiRecord[] = input.withRecords
    ? rows.filter((r) => r.id != null).map((r) => ({
        id: r.id!, label: r.requestNo ?? `#${r.id}`, href: `/design/${r.id}`,
        outcome: "counted", outcomeLabel: "ส่งมอบแล้ว", countsToward: ["delivered"],
        cells: [r.requesterName ?? null, r.departmentName ?? null, r.title ?? null, r.workType ?? null, fmtOffenderDate(r.deliveredAt!)],
      }))
    : [];
  return {
    inputs: { delivered: rows.length },
    recordCount: rows.filter((r) => r.id != null).length,
    records: input.withRecords ? records : undefined,
  };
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

/** วันที่/เวลาแบบสั้นสำหรับข้อความ/เซลล์ของ record (ใช้ TH_TIME_ZONE เสมอ — เซิร์ฟเวอร์รัน UTC)
 *  formatter สร้างครั้งเดียวระดับโมดูล — ก่อนมี records เต็มรูปแบบเรียกไม่กี่ครั้ง/งวด แต่ตอนนี้
 *  เรียกต่อแถวของทุกใบทั้งปี สร้างใหม่ทุกครั้งจะช้าโดยไม่จำเป็น */
const TH_DATETIME_FMT = new Intl.DateTimeFormat("th-TH", { dateStyle: "short", timeStyle: "short", timeZone: TH_TIME_ZONE });
function fmtOffenderDate(d: Date): string {
  return TH_DATETIME_FMT.format(d);
}
/** วันที่ล้วน (ไม่มีเวลา) — ใช้กับฟิลด์ที่เป็น @db.Date เช่น committedDueDate/requestedDueDate */
const TH_DATE_FMT = new Intl.DateTimeFormat("th-TH", { dateStyle: "short", timeZone: TH_TIME_ZONE });
function fmtOffenderDateOnly(d: Date): string {
  return TH_DATE_FMT.format(d);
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
    const base: KpiPeriodResult = {
      period,
      inputs: { ...locked.inputs },
      value: locked.value,
      status: judge(metric, locked.value),
    };
    // ⚠️ สาขานี้คือตัวเลขที่เซ็นส่ง QMR ไปแล้ว — ห้าม spread res.inputs หรือ res.value เข้ามาเด็ดขาด
    // รันตัวคำนวณตรงนี้เพื่อดึง "รายการ" กับ "ค่าที่คำนวณสดตอนนี้" มาเทียบให้ดูเท่านั้น และต้องผ่าน
    // guard ชุดเดียวกับสาขาปกติก่อนเสมอ (scope/dataFrom/ต้องมี auto) ไม่งั้นงวดเก่าที่ล็อกไว้ (เช่น
    // ม.ค.-ส.ค. 2569 ของ M2 ที่อยู่ก่อน dataFrom) จะได้รายการจากข้อมูลที่สูตรบอกเองว่านับไม่ได้
    //
    // ⚠️ **ห้าม gate ทั้งบล็อกด้วย withRecords** — `recordCount` ต้องคำนวณเสมอเหมือนสาขาปกติ ไม่งั้น
    // งวดที่ล็อกแล้วจะไม่มีปุ่ม "ดูรายการ" เลย (หน้า /kpi/[metricKey] เรียก loadKpiYear โดยไม่เปิด
    // withRecords) ซึ่งเป็นงวดที่ต้องตรวจสอบย้อนหลังบ่อยที่สุด — บั๊กจริงที่เจอตอนทดสอบ 2569-09-06
    // ตัว `records` (array ที่แพง) ยังถูก gate อยู่ในตัว calculator เองผ่าน input.withRecords ตามเดิม
    const source = findAutoSource(metric.autoSourceKey);
    if (!source || !args.auto) return base;
    if (source.scope === "stream" && (args.auto.streamCodes ?? []).length === 0) return base;
    if (source.dataFrom && isBefore(period, source.dataFrom)) return base;
    const res = AUTO_CALCULATORS[source.key](args.auto);
    return {
      ...base,
      recordCount: res.recordCount,
      records: res.records,
      liveValue: res.value !== undefined ? res.value : valueFromInputs(metric, res.inputs),
      // ค่าที่ล็อกไว้คงเดิม (sum ÷ count = locked.value พอดี) — ยืมแค่ "จำนวนเหตุ" จากข้อมูลสดมาเป็นน้ำหนักตอนสรุปทั้งปี
      // snapshot ไม่ได้เก็บจำนวนเหตุที่นับเข้าค่าเฉลี่ยไว้ (ช่องดิบ network/server/cloud รวมเหตุที่ยังไม่บันทึกเวลาด้วย)
      meanParts: res.meanParts && locked.value != null ? { sum: locked.value * res.meanParts.count, count: res.meanParts.count } : undefined,
    };
  }

  const inputs: Record<string, number | null> = {};
  for (const i of metric.inputs) inputs[i.key] = stored[i.key] ?? null;

  let value: number | null = null;
  let reason: string | undefined;
  let extras: KpiPeriodResult["extras"];
  let recordCount: number | undefined;
  let records: KpiRecord[] | undefined;
  let autoKeys: string[] | undefined;
  let meanParts: KpiPeriodResult["meanParts"];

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
    recordCount = res.recordCount;
    records = res.records;
    meanParts = res.meanParts;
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

  return { period, inputs, value, status, reason, autoKeys, extras, recordCount, records, meanParts };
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
  const valued = results.filter((r) => r.value != null);
  if (valued.length === 0) return { inputs, value: null };
  // ค่าเฉลี่ยทั้งปี (M3) = ผลรวมนาทีทั้งปี ÷ จำนวนเหตุทั้งปี (ผู้ใช้ตัดสิน) — เฉลี่ยของค่าเฉลี่ยรายเดือนให้น้ำหนัก
  // เดือนที่มีเหตุ 1 ครั้งเท่ากับเดือนที่มี 20 ครั้ง · ถ้ามีงวดไหนไม่รู้จำนวนเหตุ (ล็อกไว้แต่ข้อมูลสดถูกลบไป) ถอยกลับไปสูตรเดิม
  if (valued.every((r) => r.meanParts && r.meanParts.count > 0)) {
    let sum = 0, count = 0;
    for (const r of valued) { sum += r.meanParts!.sum; count += r.meanParts!.count; }
    return { inputs, value: sum / count };
  }
  return { inputs, value: valued.reduce((a, r) => a + r.value!, 0) / valued.length };
}

export { DEFAULT_BUSINESS_HOURS, businessMinutesBetween };
