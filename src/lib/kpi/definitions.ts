/**
 * ทะเบียนนิยาม KPI — ชนิดข้อมูล + รายการสูตรอัตโนมัติ + ชุดค่าเริ่มต้นสำหรับ seed
 *
 * ⚠️ **นิยาม KPI ตัวจริงอยู่ในฐานข้อมูล (ตาราง `KpiMetric`) ไม่ใช่ในไฟล์นี้**
 * ไฟล์นี้ทำ 2 หน้าที่เท่านั้น:
 *   1. ประกาศ `AUTO_SOURCES` — รายการสูตรคำนวณอัตโนมัติที่ "มีอยู่ในโค้ด" ให้หน้าตั้งค่าเลือกผ่าน
 *      dropdown (เพิ่มสูตรใหม่จากหน้าเว็บไม่ได้ ต้องมาเพิ่มที่นี่ + compute.ts ก่อน — ข้อจำกัดที่
 *      ตกลงกับผู้ใช้แล้ว 2569-09-02)
 *   2. เก็บชุด seed ตั้งต้น (KPI ชุดเก่า 9 ข้อ + ชุดใหม่ 6 ข้อ) ใช้ครั้งเดียวตอนติดตั้ง
 *      หลังจากนั้นผู้ใช้แก้/เพิ่ม/ปิดเองได้จาก /kpi/settings โดยไม่ต้องแตะไฟล์นี้อีก
 */

export type KpiCadence = "monthly" | "quarterly" | "yearly";
export type KpiDirection = "higher" | "lower";
/** หน่วยของ "ค่า KPI" ที่คำนวณได้ — คุมการจัดรูปแบบตัวเลขให้เหมือนกันทุกหน้า */
export type KpiUnit = "percent" | "count" | "minutes" | "hours";

/**
 * วิธีแปลง "ค่าดิบ" เป็น "ค่า KPI"
 *  ratio = (ตัวตั้ง ÷ ตัวหาร) × 100 · sum = ผลรวมทุกช่อง · input = ใช้ช่องเดียว · auto = สูตรอัตโนมัติกำหนดเอง
 * ต้องระบุชัด เดาจากลำดับคอลัมน์ไม่ได้ — ลำดับบนกระดาษไม่ตรงกับบทบาทในสูตร (เช่น sheet
 * "การสำรองข้อมูล" วาง "สำรองข้อมูลทั้งหมด" ไว้ก่อน "ที่สำเร็จ" ซึ่งกลับด้านกับสูตร)
 * ตัวตั้ง/ตัวหารรับหลายช่องได้ด้วยการคั่นด้วย "+" เช่น "pc_required+nb_required"
 */
export type KpiValueMode = "ratio" | "sum" | "input" | "auto";

/** รหัสสูตรอัตโนมัติ — ต้องมี case รองรับใน AUTO_SOURCES และใน compute.ts เสมอ */
export type AutoSourceKey =
  | "onboarding_ontime"
  | "ticket_sla_closed"
  | "incident_response_time"
  | "project_completed_count"
  | "request_ack_sla"
  | "design_ontime"
  | "design_delivered_count";

export type AutoSource = {
  key: AutoSourceKey;
  label: string;
  /** อธิบายให้คนตั้งค่าเข้าใจว่าตัวเลขมาจากไหน — โชว์ใต้ dropdown ในหน้าตั้งค่า */
  description: string;
  /** ช่องค่าดิบที่สูตรนี้ผลิตให้ — หน้าตั้งค่าใช้สร้าง KpiMetricInput ให้อัตโนมัติ */
  inputs: { key: string; label: string }[];
  unit: KpiUnit;
  direction: KpiDirection;
  /** เดือนแรกสุดที่สูตรนี้ให้ผลที่เชื่อถือได้ (ก่อนหน้านั้นข้อมูลต้นทางยังไม่มีในระบบ) */
  dataFrom?: { year: number; month: number };
  /** เหตุผลที่ข้อมูลก่อน dataFrom ใช้ไม่ได้ — แสดงบนหน้าจอแทนการโชว์ 0% ที่ทำให้เข้าใจผิด */
  dataFromNote?: string;
  /** สูตรนี้ต้องระบุ KpiMetric.streamCodes ไม่ว่าง (เช่น m2 ต้องบอกว่านับเฉพาะ it_support) —
   *  ถ้าแอดมินเผลอล้างค่าจนว่าง computePeriod จะคืน unavailable แทนการนับทุก stream ปนกัน
   *  (กันคำร้อง HIS/CRM ที่จะเพิ่มทีหลังไหลเข้า KPI ของ IT support โดยไม่ตั้งใจ) */
  scope?: "stream";
  /** หัวคอลัมน์ของตาราง "ดูรายการ" (drill-down) เรียงตามลำดับที่ KpiRecord.cells ใช้ — ไม่มี =
   *  ไม่มีปุ่ม "ดูรายการ" เลย (เช่น onboarding_ontime ที่เลิกใช้แล้วทุกงวดเป็น not_effective ตลอดไป
   *  ไม่มีประโยชน์จะมี drill-down) คงที่ต่อ source จึงประกาศตรงนี้ ไม่ใช่ใน AutoResult ที่ส่งซ้ำทุกงวด */
  recordColumns?: readonly string[];
};

/**
 * สูตรคำนวณอัตโนมัติทั้งหมดที่ระบบมี
 * เพิ่มตัวใหม่ต้องแก้ 2 ที่คู่กันเสมอ: ที่นี่ (metadata) และ `AUTO_CALCULATORS` ใน compute.ts
 */
export const AUTO_SOURCES: readonly AutoSource[] = [
  {
    key: "onboarding_ontime",
    label: "เปิดสิทธิ์พนักงานใหม่ทันภายในกำหนด",
    description:
      "นับจากใบขอสิทธิ์ที่อนุมัติครบทุกขั้นในเดือนนั้น เทียบกับเวลาที่ทำรายการเปิดสิทธิ์ครบทุกข้อ " +
      "— เริ่มจับเวลาที่ 'วันอนุมัติครบ' ไม่ใช่วันเริ่มงาน เพื่อไม่ให้ IT รับผิดแทนความล่าช้าของต้นน้ำ",
    inputs: [
      { key: "ontime", label: "ทันเวลา" },
      { key: "total", label: "พนักงานใหม่ทั้งหมด" },
    ],
    unit: "percent",
    direction: "higher",
  },
  {
    key: "ticket_sla_closed",
    label: "แก้ปัญหาเสร็จภายใน SLA",
    description:
      "นับคำร้องที่ 'แจ้งเข้ามาในเดือนนั้น' (ตรงกับคอลัมน์ 'เรื่องที่แจ้งทั้งหมด' บนฟอร์มเดิม) " +
      "เทียบกับ SLA ที่ตั้งไว้ที่ /settings/service-desk โดยนาฬิกาเดินเฉพาะเวลาทำการ " +
      "และหยุดเดินระหว่างส่งซ่อมนอก · งานที่ยังไม่ปิดและยังไม่เลย SLA จะไม่ถูกนับทั้งตัวเศษและตัวหาร",
    inputs: [
      { key: "ontime", label: "เสร็จภายใน SLA" },
      { key: "total", label: "เรื่องที่แจ้งทั้งหมด" },
    ],
    unit: "percent",
    direction: "higher",
    dataFrom: { year: 2026, month: 9 },
    dataFromNote:
      "ก่อน ก.ย. 2569 งานแจ้งซ่อมยังบันทึกใน Google Sheet ไม่ได้อยู่ในระบบ จึงคำนวณย้อนหลังไม่ได้",
    scope: "stream",
    recordColumns: ["ผู้แจ้ง", "แผนก", "เรื่องที่แจ้ง", "ความด่วน", "แจ้งเมื่อ", "กำหนดเสร็จ", "ปิดงาน/ส่งต่อเมื่อ"],
  },
  {
    key: "incident_response_time",
    label: "เวลาเริ่มดำเนินการเมื่อเกิดเหตุขัดข้อง",
    description:
      "ค่าเฉลี่ยของช่วง 'รู้เหตุ → เริ่มลงมือ/แจ้งผู้ให้บริการ' จากทะเบียนเหตุขัดข้อง (/incidents) " +
      "ครอบทั้ง Network, Server และ Cloud (หมวด Server กลับเข้ามาตั้งแต่ ก.ย. 2569 — ยังมีเซิร์ฟเวอร์ " +
      "แลป/การตลาด/บัญชี และ NAS ที่ล่มแล้วกระทบทั้งแผนกจริง ดู docs/adr/0019) " +
      "— ตั้งใจไม่ใช้เวลากู้คืนทั้งหมด (MTTR) เพราะรวมเวลารอผู้ให้บริการซึ่ง IT ควบคุมไม่ได้",
    inputs: [
      { key: "network", label: "ปัญหาด้าน Network" },
      { key: "server", label: "ปัญหาด้าน Server" },
      { key: "cloud", label: "ปัญหาด้าน Cloud" },
    ],
    unit: "minutes",
    direction: "lower",
    recordColumns: ["ประเภท", "รู้เหตุเมื่อ", "เริ่มดำเนินการเมื่อ", "ใช้เวลา (นาที)"],
  },
  {
    key: "project_completed_count",
    label: "โครงการพัฒนาที่ปิดจบสำเร็จ (ปีปฏิทิน)",
    description:
      "นับจำนวนโครงการใน /budget/projects ของแผนกที่ตั้งไว้ (ตั้งค่าที่หน้า /kpi/settings) ที่ " +
      "status เปลี่ยนเป็น 'เสร็จแล้ว' ภายในปีปฏิทินนั้น — ไม่ว่าจะใช้งบหรือไม่ก็ตาม (โครงการพัฒนา " +
      "ระบบภายในที่ไม่เสียเงินก็นับเป็นโครงการพัฒนาเหมือนกัน) นับรวมทุกทีมในแผนก ไม่แยกรายบุคคล",
    inputs: [{ key: "approved", label: "โครงการที่ปิดจบสำเร็จ" }],
    unit: "count",
    direction: "higher",
    recordColumns: ["แผนก", "สถานะเอกสาร", "ปิดจบเมื่อ"],
  },
  {
    key: "request_ack_sla",
    label: "ตอบรับคำขอ/บั๊กภายใน SLA (โปรแกรมเมอร์)",
    description:
      "นับคำร้องที่ 'แจ้งเข้ามาในเดือนนั้น' จาก stream ที่ตั้งไว้ (เช่น his/crm) เทียบกับ SLA " +
      "การตอบรับที่ตั้งไว้ต่อ stream นั้น (นาที) — 'ตอบรับ' คือสถานะออกจาก 'ใหม่' ครั้งแรก " +
      "(เหมือนสูตรของ M2 แต่วัดที่ 'ตอบรับ' ไม่ใช่ 'แก้เสร็จ')",
    inputs: [
      { key: "ontime", label: "ตอบรับทันเวลา" },
      { key: "total", label: "เรื่องที่แจ้งทั้งหมด" },
    ],
    unit: "percent",
    direction: "higher",
    scope: "stream",
    recordColumns: ["ผู้แจ้ง", "แผนก", "เรื่องที่แจ้ง", "ประเภทคำร้อง", "ความด่วน", "แจ้งเมื่อ", "กำหนดตอบรับ", "ตอบรับเมื่อ"],
  },
  {
    key: "design_ontime",
    label: "ส่งงานกราฟิกตรงกำหนดที่ยืนยันไว้",
    description:
      "นับงานที่ 'ยืนยันวันส่ง' (committedDueDate) ตกในเดือนนั้น เทียบกับที่ส่งงานจริงทันเวลาหรือไม่ " +
      "เส้นตาย = เวลาเลิกงานของวันที่ยืนยัน บวกเวลาที่หยุดนาฬิการะหว่างทาง (จำกัดเพดานต่อครั้ง) " +
      "ตัวเลขประกอบ (ยังไม่ยืนยันวันส่ง / ชั่วโมงและจำนวนครั้งที่หยุดนาฬิกา / งานที่เลื่อนวันส่งจากที่ขอมา / รอผล) " +
      "ไม่เข้าสูตรและไม่พิมพ์ลงกระดาษ ISO — แสดงเป็นข้อมูลประกอบในหน้าเว็บ (extras) และในรายงานสรุปแทน " +
      "(เหตุผล: เดิมช่องเหล่านี้ถูกเก็บเป็น KpiMetricInput ทำให้ตารางกว้างกว่า KPI ตัวอื่นเกือบเท่าตัวและ " +
      "ช่องบนกระดาษ FM-MR-16-1 แคบเกินอ่านออก — ตัดสินใจแล้ว 2569-09-08 ผ่าน /grill-with-docs)",
    inputs: [
      { key: "ontime", label: "ส่งตรงกำหนด" },
      { key: "due_total", label: "งานที่ครบกำหนดในเดือนนี้" },
    ],
    unit: "percent",
    direction: "higher",
    recordColumns: ["ผู้ขอ", "แผนก", "ชื่องาน", "ประเภทงาน", "วันที่ขอมา", "วันที่ยืนยันส่ง", "กำหนดส่งจริง", "ชั่วโมงที่หยุดนาฬิกา", "หยุดนาฬิกา (ครั้ง)", "ส่งงานเมื่อ"],
  },
  {
    key: "design_delivered_count",
    label: "จำนวนชิ้นงานกราฟิกที่ส่งมอบ",
    description: "นับจำนวนงานกราฟิกที่ส่งมอบแล้ว (deliveredAt) ในเดือนนั้น — ยังไม่ตั้งเป้าตัวเลข รอสะสมข้อมูล 2-3 เดือนก่อน",
    inputs: [{ key: "delivered", label: "ชิ้นงานที่ส่งมอบ" }],
    unit: "count",
    direction: "higher",
    recordColumns: ["ผู้ขอ", "แผนก", "ชื่องาน", "ประเภทงาน", "ส่งมอบเมื่อ"],
  },
] as const;

export function findAutoSource(key: string | null | undefined): AutoSource | null {
  return AUTO_SOURCES.find((s) => s.key === key) ?? null;
}

/**
 * ป้ายไทยของ `KpiMetric.role` — ใช้จัดกลุ่มแสดงผลใน `/kpi` และ `/kpi/settings`
 * `role` เป็น string อิสระในฐานข้อมูล (ไม่ใช่ enum) เผื่อเพิ่มบทบาทใหม่ได้โดยไม่ต้อง migrate —
 * role ที่ไม่รู้จัก (พิมพ์เองผ่าน seed ใหม่ในอนาคต) ใช้ค่า role ดิบเป็นป้ายแทน (ดู `kpiRoleLabel()`)
 */
export const KPI_ROLE_LABEL: Record<string, string> = {
  support: "ฝ่ายสนับสนุน IT (IT Support)",
  programmer: "โปรแกรมเมอร์ (HIS/CRM)",
  graphic: "กราฟิก",
};

/** ลำดับการแสดงกลุ่ม — เดิม (support) ก่อนเสมอ ตามด้วยตำแหน่งที่เพิ่มทีหลัง */
export const KPI_ROLE_ORDER: readonly string[] = ["support", "programmer", "graphic"];

export function kpiRoleLabel(role: string): string {
  return KPI_ROLE_LABEL[role] ?? role;
}

// ── ช่วงเวลา ────────────────────────────────────────────────────────────────

/** งวดหนึ่งของ KPI — `month` คือ 1-12 (รายเดือน) · 1-4 (รายไตรมาส) · 0 (รายปี) */
export type KpiPeriod = { year: number; month: number };

/** จำนวนงวดต่อปีตามรอบรายงาน */
export function periodsPerYear(cadence: KpiCadence): number {
  return cadence === "monthly" ? 12 : cadence === "quarterly" ? 4 : 1;
}

/** รายการงวดทั้งหมดของปีหนึ่ง เรียงตามลำดับ */
export function periodsOfYear(year: number, cadence: KpiCadence): KpiPeriod[] {
  if (cadence === "yearly") return [{ year, month: 0 }];
  return Array.from({ length: periodsPerYear(cadence) }, (_, i) => ({ year, month: i + 1 }));
}

const TH_MONTHS = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
];
const TH_MONTHS_SHORT = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
];

/** ป้ายกำกับงวด — ใช้ทั้งบนตาราง หน้าจอ และไฟล์ที่ส่งออก (แหล่งเดียว) */
export function periodLabel(p: KpiPeriod, cadence: KpiCadence, opts?: { short?: boolean }): string {
  if (cadence === "yearly") return `ปี ${p.year + 543}`;
  if (cadence === "quarterly") return `ไตรมาส ${p.month}`;
  return opts?.short ? TH_MONTHS_SHORT[p.month - 1] : TH_MONTHS[p.month - 1];
}

/**
 * งวดของ KPI ครอบคลุมเดือนปฏิทินไหนบ้าง (1-12)
 * ใช้ตอนคำนวณอัตโนมัติ — สูตรทุกตัวทำงานระดับ "ช่วงวันที่" จึงต้องแปลงงวดเป็นเดือนก่อน
 */
export function calendarMonthsOf(p: KpiPeriod, cadence: KpiCadence): number[] {
  if (cadence === "yearly") return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  if (cadence === "quarterly") {
    const start = (p.month - 1) * 3 + 1;
    return [start, start + 1, start + 2];
  }
  return [p.month];
}

/** เปรียบเทียบงวดแบบเรียงลำดับได้ (ปี*100 + เดือน) */
export function periodOrder(p: KpiPeriod): number {
  return p.year * 100 + p.month;
}

export type EffectiveRange = {
  effectiveFromYear: number | null;
  effectiveFromMonth: number | null;
  effectiveToYear: number | null;
  effectiveToMonth: number | null;
};

/**
 * KPI ข้อนี้มีผลบังคับใช้ในงวดนั้นไหม
 * จำเป็นเพราะปี 2569 มี KPI สองชุดในปีเดียวกัน — ชุดเก่าถึง ส.ค. · ชุดใหม่ตั้งแต่ ก.ย.
 * ถ้าใช้แค่ธงเปิด/ปิด การปิดชุดเก่าจะทำให้เดือน ม.ค.-ส.ค. ที่ยังต้องกรอกย้อนหลังหายไปด้วย
 */
export function isEffectiveIn(m: EffectiveRange, p: KpiPeriod): boolean {
  // งวดรายปี (p.month = 0 เสมอ ดู periodsOfYear) ต้องเทียบแค่ปี ไม่เทียบเดือน — เทียบแบบ
  // periodOrder ตรงๆ จะได้ at = year*100+0 ซึ่ง < effectiveFromYear*100+เดือนใดๆ ที่ >= 1 เสมอ
  // ทำให้ตัวชี้วัดรายปีที่ตั้ง effectiveFromMonth ไว้ (เช่น Y1 ที่เริ่มมีผล ก.ย. 2569) กลาย
  // เป็น not_effective ทุกปีตลอดกาล — บั๊กจริงที่เจอตอนทดสอบ Y1 ผ่านเบราว์เซอร์จริง 2569-09-04
  // (เห็นค่าคำนวณอัตโนมัติมาถูกต้อง แต่สถานะขึ้น "ไม่ได้บังคับใช้" อยู่ดี)
  if (p.month === 0) {
    if (m.effectiveFromYear != null && p.year < m.effectiveFromYear) return false;
    if (m.effectiveToYear != null && p.year > m.effectiveToYear) return false;
    return true;
  }
  const at = periodOrder(p);
  if (m.effectiveFromYear != null) {
    const from = m.effectiveFromYear * 100 + (m.effectiveFromMonth ?? 1);
    if (at < from) return false;
  }
  if (m.effectiveToYear != null) {
    const to = m.effectiveToYear * 100 + (m.effectiveToMonth ?? 12);
    if (at > to) return false;
  }
  return true;
}

/** งวดนั้นเลยมาแล้วหรือยัง (งวดอนาคตกรอกไม่ได้ — กันพิมพ์ผิดช่องในตารางกว้าง) */
export function isPeriodInFuture(p: KpiPeriod, cadence: KpiCadence, now: Date): boolean {
  // ใช้ปฏิทินไทยเสมอ (Vercel รัน UTC) — ช่วง 00:00-07:00 น. ไทยยังเป็นเมื่อวานในเวลา UTC
  const th = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const y = th.getUTCFullYear();
  const m = th.getUTCMonth() + 1;
  if (p.year > y) return true;
  if (p.year < y) return false;
  if (cadence === "yearly") return false;
  if (cadence === "quarterly") return p.month > Math.ceil(m / 3);
  return p.month > m;
}

// ── ชุดค่าเริ่มต้นสำหรับ seed ───────────────────────────────────────────────

export type KpiSeed = {
  key: string;
  name: string;
  role: string;
  cadence: KpiCadence;
  objective: string | null;
  indicator: string | null;
  formula: string | null;
  targetText: string | null;
  targetValue: number | null;
  /** เป้าหมายตัดสินที่ระดับไหน — ไม่ระบุ = "period" (ค่า default ของ schema, ตัดสินทุกงวดแยกกัน
   *  เหมือนเดิมทุกตัว) "year" = ตัดสินเฉพาะยอดรวมทั้งปี (ดู compute.ts `computePeriod()`) */
  targetScope?: "period" | "year";
  direction: KpiDirection;
  unit: KpiUnit;
  valueMode: KpiValueMode;
  numeratorKey: string | null;
  denominatorKey: string | null;
  valueKey: string | null;
  autoSourceKey: AutoSourceKey | null;
  verifierName: string | null;
  approverName: string | null;
  approverTitle: string | null;
  effectiveFromYear: number | null;
  effectiveFromMonth: number | null;
  effectiveToYear: number | null;
  effectiveToMonth: number | null;
  sortOrder: number;
  inputs: { key: string; label: string }[];
  /** streamCodes ที่สูตร scope:"stream" ต้องนับ (เช่น P1 นับเฉพาะ his/crm) — ว่าง/ไม่ระบุ = ทุก stream */
  streamCodes?: string[];
};

const APPROVER = { approverName: "นายพันธุ์สิทธิ์ ขลิบทอง", approverTitle: "กรรมการผู้จัดการ/ QMR" };
const VERIFIER = "หัวหน้าฝ่าย";

/**
 * ชุดเดิม 9 ข้อ — คัดจากไฟล์ FM-MR-16-1 ตามที่ประกาศใช้จริง (ไม่ได้แก้ถ้อยคำ)
 * มีผลถึง **ส.ค. 2569** เท่านั้น เก็บไว้ให้กรอกย้อนหลังได้ครบทั้งปีในระบบเดียว
 * ทุกข้อเป็นแบบกรอกมือล้วน — ไม่ผูกสูตรอัตโนมัติ เพราะเป็นบันทึกตามเกณฑ์เดิมที่ประกาศใช้ ณ ตอนนั้น
 *
 * หมายเหตุ: บาง sheet มีคอลัมน์ค่าดิบมากกว่า 3 ช่อง (เช่น Antivirus มี 5) — เก็บได้ตามจริง
 * ข้อจำกัด "ไม่เกิน 3 ช่อง" มีผลเฉพาะแม่แบบพิมพ์ทับ PDF ของชุดใหม่เท่านั้น ชุดเก่าใช้ส่งออก Excel
 */
const LEGACY_END = { effectiveToYear: 2026, effectiveToMonth: 8 };

export const LEGACY_KPI_SEEDS: KpiSeed[] = [
  {
    key: "legacy_onboarding",
    name: "แนะนำการใช้ระบบ",
    objective: "เพื่อให้พนักงานที่เข้ามาใหม่ สามารถใช้งานระบบได้อย่างถูกต้อง",
    indicator: "พนักงานใหม่ทุกคนสามารถใช้งานระบบได้อย่างถูกต้อง",
    formula: null,
    targetText: "1",
    targetValue: 100,
    inputs: [
      { key: "guided", label: "พนักงานที่ได้รับการแนะนำ" },
      { key: "total", label: "พนักงานใหม่ทั้งหมด" },
    ],
    sortOrder: 10,
    ...legacyDefaults({ numeratorKey: "guided", denominatorKey: "total" }),
  },
  {
    key: "legacy_first_fix",
    name: "การแก้ปัญหาเบื้องต้น",
    objective: "เพื่อให้เจ้าหน้าที่ในองค์กรสามารถใช้งานคอมพิวเตอร์ หรือระบบข้อมูลได้อย่างต่อเนื่อง",
    indicator: "แก้ปัญหาเบื้องต้นทั้ง Hardware, Software และ Network ให้แล้วเสร็จภายใน 1 วัน",
    formula: null,
    targetText: "1",
    targetValue: 100,
    inputs: [
      { key: "done", label: "เรื่องที่แจ้งดำเนินการ" },
      { key: "total", label: "เรื่องที่แจ้งทั้งหมด" },
    ],
    sortOrder: 20,
    ...legacyDefaults({ numeratorKey: "done", denominatorKey: "total" }),
  },
  {
    key: "legacy_system_incidents",
    name: "การเกิดปัญหาของระบบ",
    objective: "เพื่อให้ระบบการทำงานมีความพร้อมอยู่เสมอ",
    indicator: "ปัญหาในการใช้งานด้าน Network, server และ cloud ของเจ้าหน้าที่ในองค์กรเป็นศูนย์",
    formula: "จำนวนปัญหาในการใช้งานระบบด้าน Network, server และ cloud",
    targetText: "0 เรื่อง",
    targetValue: 0,
    inputs: [
      { key: "network", label: "ปัญหาด้าน Network" },
      { key: "server", label: "ปัญหาด้าน Server" },
      { key: "cloud", label: "ปัญหาด้าน Cloud" },
    ],
    sortOrder: 30,
    ...legacyDefaults({ unit: "count", direction: "lower", valueMode: "sum" }),
  },
  {
    key: "legacy_problem_report",
    name: "การรายงานปัญหา",
    objective: "เพื่อให้รู้ถึงปัญหา และสามารถหาแนวทางจัดการได้อย่างเหมาะสม",
    indicator: "มีการรายงานปัญหาก่อนเกิดผลกระทบต่อองค์กร",
    formula: null,
    targetText: "1",
    // ไม่ตั้งเป้าเชิงตัวเลข — ตัวหารของ KPI ข้อนี้คือ "ปัญหาที่ไม่ได้รายงาน" ซึ่งนับไม่ได้โดยนิยาม
    // (เป็นเหตุผลที่ข้อนี้ถูกยกเลิกตั้งแต่ ก.ย. 2569) บนกระดาษช่องค่า KPI จึงว่างมาตลอด
    // ถ้าใส่เป้า 100 ระบบจะขึ้น "ไม่ผ่าน" ทุกเดือน ซึ่งไม่ตรงกับบันทึกจริงที่ส่ง QMR ไปแล้ว
    targetValue: null,
    inputs: [
      { key: "reported", label: "ปัญหาที่รายงาน" },
      { key: "unreported", label: "ปัญหาที่ไม่ได้รายงาน" },
    ],
    sortOrder: 40,
    ...legacyDefaults({ unit: "count", valueMode: "input", valueKey: "reported" }),
  },
  {
    key: "legacy_improvement_project",
    name: "โครงการปรับปรุงพัฒนางาน",
    objective:
      "เพื่อให้พนักงานมีส่วนร่วมในการพัฒนาองค์กร และกระตุ้นให้เกิดกระบวนการคิดสร้างสรรค์ " +
      "สร้างนวัตกรรมใหม่ๆ และลงมือปฏิบัติปรับปรุง/พัฒนาในส่วนงานที่ตนสังกัดอยู่อย่างต่อเนื่อง",
    indicator: "โครงการปรับปรุงพัฒนาหรือนวัตกรรมใหม่ ที่ผ่านการอนุมัติ",
    formula: "จำนวนโครงการที่ผ่านการอนุมัติในแต่ละไตรมาส",
    targetText: "อย่างน้อย 1 เรื่อง/ปี",
    // เป้าบนกระดาษเป็น "ต่อปี" แต่ข้อนี้บันทึกผลรายเดือน (cadence: monthly) — ถ้าตัดสินทีละเดือนด้วย
    // targetValue นี้ เดือนไหนไม่มีโครงการอนุมัติเลยจะขึ้น "ไม่ผ่าน" แล้วไปโผล่ในการ์ด "จุดที่น่าเป็นห่วง"
    // ว่าไม่ถึงเป้าติดกันหลายเดือน ทั้งที่ทั้งปีทำได้เกินเป้าไปแล้ว (เจอจริง 2569-09-05: เม.ย.-มิ.ย. 2569
    // เป็น 0 ติดกัน 3 เดือน แต่ทั้งปีได้ 8 โครงการ) — แก้ด้วย `targetScope: "year"` (ดู compute.ts
    // `computePeriod()`): งวดรายเดือนไม่ถูกตัดสินผ่าน/ไม่ผ่านเลย (สถานะ "annual_target" แทน) มีแค่ยอดรวม
    // ทั้งปีที่ถูกตัดสินจริงผ่าน `judgeYearSummary()` ที่แถว "รวม/เฉลี่ย" ท้ายตาราง — `targetValue: 1`
    // ด้านล่างนี้ตอนนี้คือ**เป้ารายปี**ไม่ใช่เป้ารายเดือนอีกต่อไป ตัวเลขรายเดือนยังบันทึก/แสดงครบเหมือนเดิม
    // (คนละกลไกกับ y1_improvement_project ที่เป็น auto-source แยกต่างหาก คำนวณจาก BudgetProject เริ่ม
    // มีผลตั้งแต่ ก.ย. 2569 — ไม่ครอบคลุมข้อมูล ม.ค.-ส.ค. 2569 ที่กรอกมือไว้ในตัวนี้)
    targetValue: 1,
    targetScope: "year",
    inputs: [
      { key: "proposed", label: "นำเสนอ" },
      { key: "approved", label: "ผ่านอนุมัติ" },
    ],
    sortOrder: 50,
    ...legacyDefaults({ unit: "count", valueMode: "input", valueKey: "approved" }),
  },
  {
    key: "legacy_backup",
    name: "การสำรองข้อมูล",
    objective:
      "เพื่อเตรียมความพร้อมสำหรับการเกิดปัญหาจากทั้งภายในและการถูกโจมตีทางภายนอก " +
      "จึงจำเป็นต้องมีข้อมูลสำรองพร้อมกู้คืนกลับมาตลอดเวลา",
    indicator: "ต้องมีข้อมูลสำรองที่พร้อมสำหรับการกู้คืนตลอดเวลา",
    formula: null,
    targetText: "การสำรองข้อมูลที่สำเร็จ 100%",
    targetValue: 100,
    inputs: [
      { key: "total", label: "สำรองข้อมูลทั้งหมด" },
      { key: "success", label: "สำรองข้อมูลที่สำเร็จ" },
    ],
    sortOrder: 60,
    ...legacyDefaults({ numeratorKey: "success", denominatorKey: "total" }),
  },
  {
    key: "legacy_internal_risk",
    name: "การป้องกันความเสี่ยงภายใน",
    objective: "เพื่อป้องกันความเสี่ยงที่อาจเกิดต่อระบบทั้งจากภายในจากไฟตก",
    indicator:
      "อุปกรณ์ป้องกันไฟตก (เครื่องสำรองไฟ, UPS) ติดตั้งครบถ้วนตามจำนวนคอมพิวเตอร์ตั้งโต๊ะในองค์กรมี",
    formula: null,
    targetText: "อุปกรณ์มีครบถ้วนตามจำนวนคอมพิวเตอร์ในองค์กรมี ครบ 100%",
    targetValue: 100,
    inputs: [
      { key: "ups", label: "จำนวน UPS" },
      { key: "computers", label: "จำนวนเครื่องคอมพิวเตอร์" },
    ],
    sortOrder: 70,
    ...legacyDefaults({ numeratorKey: "ups", denominatorKey: "computers" }),
  },
  {
    key: "legacy_external_risk",
    name: "การป้องกันความเสี่ยงจากภายนอก",
    objective: "เพื่อป้องกันความเสี่ยงภัยคุกคามจากภายนอก ได้แก่ ไวรัส , มัลแวร์",
    indicator: "ซอฟแวร์ Antivirus ติดตั้งครบถ้วนตามจำนวนคอมพิวเตอร์และโน๊ตบุ๊คในองค์กรมี",
    formula: null,
    targetText: "จำนวนคอมพิวเตอร์และโน๊ตบุ๊คในองค์กรที่สามารถติดตั้งระบบแอนตี้ไวรัสได้ ต้องติดตั้งครบ 100%",
    targetValue: 100,
    inputs: [
      { key: "pc_required", label: "จำนวนคอมพิวเตอร์ ที่ต้องติดตั้ง" },
      { key: "pc_installed", label: "จำนวนคอมพิวเตอร์ที่ติดตั้งแล้ว" },
      { key: "nb_required", label: "จำนวณโน็ตบุ๊ค ที่ต้องติดตั้ง" },
      { key: "nb_installed", label: "จำนวณโน็ตบุ๊ค ที่ติดตั้งแล้ว" },
      { key: "installed_total", label: "จำนวนเครื่องที่ติดตั้ง Anti Virus" },
    ],
    sortOrder: 80,
    ...legacyDefaults({ numeratorKey: "installed_total", denominatorKey: "pc_required+nb_required" }),
  },
  {
    key: "legacy_threat_defense",
    name: "การตรวจจับและป้องกัน",
    objective: "เพื่อตรวจจับและป้องกันเครือข่ายองค์กรให้มีความปลอดภัยไม่ให้โดนจารกรรมข้อมูล",
    indicator: "สามารถตรวจจับและป้องกันภัยคุกคามได้ 100 %",
    formula: null,
    targetText: "การตรวจจับและป้องกันได้ 100%",
    targetValue: 100,
    inputs: [
      { key: "detected", label: "ภัยคุกคามที่ตรวจพบ" },
      { key: "blocked", label: "จำนวนที่สามารถป้องกันได้" },
    ],
    sortOrder: 90,
    ...legacyDefaults({ numeratorKey: "blocked", denominatorKey: "detected" }),
  },
];

function legacyDefaults(o?: {
  unit?: KpiUnit;
  direction?: KpiDirection;
  valueMode?: KpiValueMode;
  numeratorKey?: string;
  denominatorKey?: string;
  valueKey?: string;
}) {
  return {
    valueMode: o?.valueMode ?? ("ratio" as KpiValueMode),
    numeratorKey: o?.numeratorKey ?? null,
    denominatorKey: o?.denominatorKey ?? null,
    valueKey: o?.valueKey ?? null,
    role: "support",
    cadence: "monthly" as KpiCadence,
    direction: o?.direction ?? ("higher" as KpiDirection),
    unit: o?.unit ?? ("percent" as KpiUnit),
    autoSourceKey: null,
    verifierName: VERIFIER,
    ...APPROVER,
    effectiveFromYear: null,
    effectiveFromMonth: null,
    ...LEGACY_END,
  };
}

/**
 * ชุดใหม่ 6 ข้อ — เริ่มใช้ **ก.ย. 2569** หลัง QMR อนุมัติเอกสารขอปรับปรุง KPI
 * เหตุผลที่ตัด/แก้แต่ละข้อบันทึกไว้ที่ docs/kpi/ และ CLAUDE.md (สรุปจากการซัก 13 รอบกับผู้ใช้)
 */
const NEW_START = { effectiveFromYear: 2026, effectiveFromMonth: 9, effectiveToYear: null, effectiveToMonth: null };

export const CURRENT_KPI_SEEDS: KpiSeed[] = [
  {
    key: "m1_onboarding_ontime",
    name: "พนักงานใหม่เข้าระบบทันเวลา",
    role: "support",
    cadence: "monthly",
    objective: "เพื่อให้พนักงานที่เข้ามาใหม่ใช้งานระบบได้ตั้งแต่วันแรก โดยไม่ต้องรอสิทธิ์",
    indicator: "เปิดสิทธิ์และแนะนำการใช้ระบบให้พนักงานใหม่เสร็จภายใน 1 วันทำการ",
    formula:
      "(จำนวนที่ทำเสร็จภายใน 1 วันทำการ ÷ จำนวนพนักงานใหม่ทั้งหมดในเดือน) × 100 " +
      "— เริ่มนับจากวันที่ใบขอสิทธิ์อนุมัติครบทุกขั้น นับเฉพาะเวลาทำการ",
    targetText: "ไม่น้อยกว่า 95%",
    targetValue: 95,
    direction: "higher",
    unit: "percent",
    valueMode: "ratio",
    numeratorKey: "ontime",
    denominatorKey: "total",
    valueKey: null,
    autoSourceKey: "onboarding_ontime",
    verifierName: VERIFIER,
    ...APPROVER,
    ...NEW_START,
    // ตัดออกจากชุดที่ยื่นจริง (ตกลงกับผู้ใช้ 2569-09-04) — effectiveTo ก่อน effectiveFrom ของตัวเอง
    // ทำให้ isEffectiveIn() คืน false ทุกงวดเสมอ (ดูคอมเมนต์ isEffectiveIn) แถวยังอยู่ในฐานข้อมูล
    // เผื่อย้อนดูเหตุผล ไม่ลบทิ้งตามกติกาเดิมของโมดูลนี้ (ห้ามลบนิยาม KPI)
    effectiveToYear: 2026,
    effectiveToMonth: 8,
    sortOrder: 110,
    inputs: [
      { key: "ontime", label: "ทันเวลา" },
      { key: "total", label: "พนักงานใหม่ทั้งหมด" },
    ],
  },
  {
    key: "m2_ticket_sla",
    name: "แก้ปัญหาเสร็จภายใน SLA",
    role: "support",
    cadence: "monthly",
    objective: "เพื่อให้เจ้าหน้าที่ในองค์กรใช้งานคอมพิวเตอร์และระบบข้อมูลได้อย่างต่อเนื่อง",
    indicator: "คำร้องแจ้งปัญหาได้รับการแก้ไขเสร็จภายในเวลาตาม SLA ที่กำหนด",
    formula:
      "(จำนวนที่เสร็จภายใน SLA ÷ จำนวนเรื่องที่แจ้งเข้ามาทั้งหมดในเดือน) × 100 " +
      "— SLA แยกตามระดับความด่วน นาฬิกาเดินเฉพาะเวลาทำการและหยุดระหว่างส่งซ่อมนอก",
    targetText: "ไม่น้อยกว่า 90%",
    targetValue: 90,
    direction: "higher",
    unit: "percent",
    valueMode: "ratio",
    numeratorKey: "ontime",
    denominatorKey: "total",
    valueKey: null,
    autoSourceKey: "ticket_sla_closed",
    // นับเฉพาะคำร้อง IT support (ไม่ปนกับ HIS/CRM ที่มี P1 ของตัวเองแยกต่างหาก) — ตั้งตรงใน production
    // DB มาก่อนแล้วตั้งแต่เปิด stream HIS/CRM (2569-09-04) เพิ่งมาเขียนลง seed ให้ตรงกับ DB จริงทีหลัง
    // (2569-09-05 ตรวจสอบ) กันปัญหาถ้า reseed จาก DB ว่างใหม่วันไหนแล้ว scope:"stream" จะกลายเป็น
    // unavailable เพราะ streamCodes ว่าง (ดูคอมเมนต์ AUTO_SOURCES ด้านบน)
    streamCodes: ["it_support"],
    verifierName: VERIFIER,
    ...APPROVER,
    ...NEW_START,
    sortOrder: 120,
    inputs: [
      { key: "ontime", label: "เสร็จภายใน SLA" },
      { key: "total", label: "เรื่องที่แจ้งทั้งหมด" },
    ],
  },
  {
    key: "m3_incident_response",
    name: "การรับมือเหตุขัดข้องของระบบ",
    role: "support",
    cadence: "monthly",
    objective: "เพื่อให้ระบบเครือข่าย เซิร์ฟเวอร์ และระบบคลาวด์ส่วนกลางกลับมาใช้งานได้เร็วที่สุดเมื่อเกิดเหตุขัดข้อง",
    indicator: "เวลาเฉลี่ยตั้งแต่รู้เหตุจนเริ่มดำเนินการแก้ไข/แจ้งผู้ให้บริการ ของเหตุขัดข้องด้าน Network, Server และ Cloud",
    formula:
      "ผลรวมเวลา (รู้เหตุ → เริ่มดำเนินการ) ÷ จำนวนเหตุขัดข้องด้าน Network + Server + Cloud ในเดือน " +
      "— ไม่รวมเวลารอผู้ให้บริการภายนอกซึ่งอยู่นอกการควบคุมของฝ่าย IT",
    targetText: "ไม่เกิน 30 นาที",
    targetValue: 30,
    direction: "lower",
    unit: "minutes",
    valueMode: "auto",
    numeratorKey: null,
    denominatorKey: null,
    valueKey: null,
    autoSourceKey: "incident_response_time",
    verifierName: VERIFIER,
    ...APPROVER,
    ...NEW_START,
    sortOrder: 130,
    inputs: [
      { key: "network", label: "ปัญหาด้าน Network" },
      { key: "server", label: "ปัญหาด้าน Server" },
      { key: "cloud", label: "ปัญหาด้าน Cloud" },
    ],
  },
  {
    key: "m4_malware_handled",
    name: "การจัดการมัลแวร์ที่ตรวจพบ",
    role: "support",
    cadence: "monthly",
    objective: "เพื่อป้องกันความเสี่ยงภัยคุกคามจากภายนอก ได้แก่ ไวรัส มัลแวร์",
    indicator: "มัลแวร์ที่ตรวจพบได้รับการจัดการครบทุกรายการ",
    formula:
      "(จำนวนที่จัดการได้ ÷ จำนวนที่ตรวจพบ) × 100 — ตัวเลขจากรายงาน Endpoint Security ของ Sangfor " +
      "โดยตั้งช่วงรายงานเป็นเดือนปฏิทิน (วันที่ 1 ถึงสิ้นเดือน)",
    targetText: "100%",
    targetValue: 100,
    direction: "higher",
    unit: "percent",
    valueMode: "ratio",
    numeratorKey: "handled",
    denominatorKey: "detected",
    valueKey: null,
    autoSourceKey: null,
    verifierName: VERIFIER,
    ...APPROVER,
    ...NEW_START,
    sortOrder: 140,
    inputs: [
      { key: "detected", label: "มัลแวร์ที่ตรวจพบ" },
      { key: "handled", label: "จัดการได้" },
    ],
  },
  {
    key: "q1_backup",
    name: "การสำรองข้อมูล",
    role: "support",
    // รายงานเดือนละครั้งเหมือนชุดเดิม (ผู้ใช้ยืนยัน 2569-10-07) — เคยตั้งผิดเป็นรายไตรมาส
    // คีย์ยังเป็น "q1_backup" ตามเดิมเพราะข้อมูลในฐานข้อมูลผูกกับคีย์นี้แล้ว
    cadence: "monthly",
    objective:
      "เพื่อเตรียมความพร้อมสำหรับการเกิดปัญหาจากทั้งภายในและการถูกโจมตีทางภายนอก " +
      "จึงจำเป็นต้องมีข้อมูลสำรองพร้อมกู้คืนกลับมาตลอดเวลา",
    indicator: "ต้องมีข้อมูลสำรองที่พร้อมสำหรับการกู้คืนตลอดเวลา",
    formula: "(จำนวนรอบที่สำรองสำเร็จ ÷ จำนวนรอบที่ต้องสำรองทั้งหมด) × 100",
    targetText: "การสำรองข้อมูลที่สำเร็จ 100%",
    targetValue: 100,
    direction: "higher",
    unit: "percent",
    valueMode: "ratio",
    numeratorKey: "success",
    denominatorKey: "total",
    valueKey: null,
    autoSourceKey: null,
    verifierName: VERIFIER,
    ...APPROVER,
    ...NEW_START,
    sortOrder: 150,
    inputs: [
      { key: "total", label: "สำรองข้อมูลทั้งหมด" },
      { key: "success", label: "สำรองข้อมูลที่สำเร็จ" },
    ],
  },
  {
    key: "y1_improvement_project",
    name: "โครงการปรับปรุงพัฒนางาน",
    role: "support",
    cadence: "monthly",
    objective:
      "เพื่อให้พนักงานมีส่วนร่วมในการพัฒนาองค์กร และกระตุ้นให้เกิดกระบวนการคิดสร้างสรรค์ " +
      "สร้างนวัตกรรมใหม่ๆ และลงมือปฏิบัติปรับปรุง/พัฒนาในส่วนงานที่ตนสังกัดอยู่อย่างต่อเนื่อง",
    indicator: "โครงการปรับปรุงพัฒนาหรือนวัตกรรมใหม่ ที่ผ่านการอนุมัติ",
    formula: "จำนวนโครงการที่ผ่านการอนุมัติ รายงานทุกเดือน ตัดสินจากยอดรวมทั้งปี",
    targetText: "อย่างน้อย 1 เรื่อง/ปี",
    // 2569-09-23: ผู้ใช้ขอลดเป้าเหลือ 1 เรื่อง/ปี และรายงานทุกเดือน — cadence monthly + targetScope "year"
    // (แพทเทิร์นเดียวกับ legacy_improvement_project: งวดรายเดือนไม่ตัดสิน ตัดสินที่ยอดรวมทั้งปีเท่านั้น)
    targetValue: 1,
    targetScope: "year",
    direction: "higher",
    unit: "count",
    valueMode: "input",
    numeratorKey: null,
    denominatorKey: null,
    valueKey: "approved",
    // ตั้งเป็น "project_completed_count" ตรงกับ production DB จริง (ตั้งผ่าน SQL UPDATE ตอนเฟส 1b
    // ไม่ใช่ผ่าน seed เพราะ seed-kpi.ts ข้ามคีย์ที่มีอยู่แล้วเสมอ) — literal นี้เคยเขียนไว้ผิดเป็น null
    // ก่อนหน้านี้ ถ้าไม่แก้ วันไหนต้องกู้ระบบจาก seed ใหม่บน DB ว่างเปล่า Y1 จะกลับไปเป็นกรอกมือเงียบๆ
    autoSourceKey: "project_completed_count",
    verifierName: VERIFIER,
    ...APPROVER,
    ...NEW_START,
    sortOrder: 160,
    // เดิมมีช่อง "proposed" (นำเสนอ) ด้วย — ตัดออกแล้ว (2569-09-05, ตรวจสอบพบ): metric นี้มี
    // autoSourceKey ทำให้ saveKpiEntry บล็อกการกรอกมือทุกช่องรวมถึง proposed และ
    // computeProjectCompletedCount() เองก็ไม่เคยคำนวณ/คืนค่านี้เลย ช่องนี้จึงว่างตายตัวถาวร ไม่มีทาง
    // มีค่าได้ไม่ว่าทางไหน — ลบทิ้งทั้งจากที่นี่และแถว KpiMetricInput ใน production DB (ยืนยันแล้วว่า
    // ไม่มี KpiEntry ผูกกับคีย์นี้เลยก่อนลบ)
    inputs: [{ key: "approved", label: "ผ่านอนุมัติ" }],
  },
];

/**
 * ชุด KPI ของโปรแกรมเมอร์ (P1) — ผูกกับช่องรับงาน HIS/CRM (เฟส 2 ของแผน "งานสั่งทำ")
 * **ยังคำนวณไม่ได้จริง** จนกว่าจะเปิด `active=true` ให้ stream his/crm ที่ /settings/service-desk
 * (ตอนนี้ยังปิดอยู่ตามที่แผนกำหนด — seed ไว้ก่อนเพื่อให้แอดมินตั้งค่า SLA/เป้าหมายรอได้)
 */
export const PROGRAMMER_KPI_SEEDS: KpiSeed[] = [
  {
    key: "p1_ack_sla",
    name: "ตอบรับคำขอ/บั๊กภายใน SLA",
    role: "programmer",
    cadence: "monthly",
    objective: "เพื่อให้ผู้ขอ (HIS/CRM/รปภ-แม่บ้าน-ยานพาหนะ) รู้ว่ามีคนรับเรื่องแล้วภายในเวลาที่เหมาะสม",
    indicator: "คำขอ/บั๊กที่แจ้งเข้ามาได้รับการตอบรับ (เปลี่ยนสถานะออกจาก 'ใหม่') ภายใน SLA ที่ตั้งไว้",
    formula:
      "(จำนวนที่ตอบรับทันเวลา ÷ จำนวนเรื่องที่แจ้งเข้ามาทั้งหมดในเดือน) × 100 " +
      "— SLA ตอบรับตั้งแยกตาม stream (his/crm/facility) ที่หน้า /settings/service-desk",
    targetText: "ไม่น้อยกว่า 90%",
    targetValue: 90,
    direction: "higher",
    unit: "percent",
    valueMode: "ratio",
    numeratorKey: "ontime",
    denominatorKey: "total",
    valueKey: null,
    autoSourceKey: "request_ack_sla",
    verifierName: VERIFIER,
    ...APPROVER,
    ...NEW_START,
    sortOrder: 170,
    inputs: [
      { key: "ontime", label: "ตอบรับทันเวลา" },
      { key: "total", label: "เรื่องที่แจ้งทั้งหมด" },
    ],
    // facility (ระบบ รปภ/แม่บ้าน/ยานพาหนะ) นับรวมตั้งแต่ 2569-10-19 — ผู้ใช้สั่ง: "เป็นการแก้ปัญหาระบบเหมือนกัน"
    streamCodes: ["his", "crm", "facility"],
  },
];

/**
 * ชุด KPI ของกราฟิก (G1/G3) — เฟส 3b ของแผน "งานสั่งทำ" HIS/CRM/กราฟิก
 * G1 วัดได้จริงก็ต่อเมื่อมีงานที่ผ่าน acceptDesignRequest (มี committedDueDate) แล้วเท่านั้น —
 * ช่วงแรกที่ยังไม่มีงานเข้าจะขึ้น "ยังไม่มีข้อมูล" ตามปกติ ไม่ใช่ error
 */
export const GRAPHIC_KPI_SEEDS: KpiSeed[] = [
  {
    key: "g1_design_ontime",
    name: "ส่งงานตรงกำหนดที่ยืนยันไว้",
    role: "graphic",
    cadence: "monthly",
    objective: "เพื่อให้ผู้ขอวางแผนใช้งานสื่อ/สิ่งพิมพ์ได้ตรงเวลาตามที่ตกลงกันไว้",
    indicator: "งานกราฟิกที่ยืนยันวันส่งแล้ว ถูกส่งมอบภายในกำหนด",
    formula:
      "(จำนวนที่ส่งตรงกำหนด ÷ จำนวนงานที่ครบกำหนดในเดือนนี้) × 100 " +
      "— เส้นตาย = เวลาเลิกงานของวันที่ยืนยันส่ง บวกเวลาที่หยุดนาฬิการะหว่างรอข้อมูล (จำกัดเพดานต่อครั้ง)",
    targetText: "ไม่น้อยกว่า 90%",
    targetValue: 90,
    direction: "higher",
    unit: "percent",
    valueMode: "ratio",
    numeratorKey: "ontime",
    denominatorKey: "due_total",
    valueKey: null,
    autoSourceKey: "design_ontime",
    verifierName: VERIFIER,
    ...APPROVER,
    ...NEW_START,
    sortOrder: 180,
    inputs: [
      { key: "ontime", label: "ส่งตรงกำหนด" },
      { key: "due_total", label: "งานที่ครบกำหนดในเดือนนี้" },
    ],
  },
  {
    key: "g3_design_delivered_count",
    name: "จำนวนชิ้นงานที่ผลิต",
    role: "graphic",
    cadence: "monthly",
    objective: "เพื่อติดตามปริมาณงานที่ฝ่ายกราฟิกผลิตจริง เป็นข้อมูลพื้นฐานก่อนตั้งเป้าที่เหมาะสม",
    indicator: "จำนวนชิ้นงานกราฟิกที่ส่งมอบสำเร็จในเดือนนั้น",
    formula: "นับจำนวนงานที่ส่งมอบ (deliveredAt) ในเดือนนั้น",
    targetText: null,
    // ยังไม่ตั้งเป้าตัวเลข — รอสะสมข้อมูลจริง 2-3 เดือนก่อนค่อยตั้ง (ตกลงกับผู้ใช้ไว้ในแผน)
    targetValue: null,
    direction: "higher",
    unit: "count",
    valueMode: "input",
    numeratorKey: null,
    denominatorKey: null,
    valueKey: "delivered",
    autoSourceKey: "design_delivered_count",
    verifierName: VERIFIER,
    ...APPROVER,
    ...NEW_START,
    sortOrder: 190,
    inputs: [{ key: "delivered", label: "ชิ้นงานที่ส่งมอบ" }],
  },
];

export const ALL_KPI_SEEDS: KpiSeed[] = [...LEGACY_KPI_SEEDS, ...CURRENT_KPI_SEEDS, ...PROGRAMMER_KPI_SEEDS, ...GRAPHIC_KPI_SEEDS];
