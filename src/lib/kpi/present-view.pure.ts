import type { KpiStatus } from "./compute";

/**
 * ตรรกะของโหมดนำเสนอ KPI (/kpi/present) ที่ไม่แตะฐานข้อมูล — แยกไว้ให้เทสต์ได้
 * ผลผ่าน/ไม่ผ่านของทุกงวดมาจาก loadKpiYear() เสมอ ไฟล์นี้แค่ "จัดเรียงเพื่อเล่า" ห้ามตัดสินผลเอง
 * สถิติคำร้อง (PresentRequest) เป็นข้อมูลประกอบ ไม่ใช่ค่า KPI — เวลาเป็นนาทีทำการที่ present-stats.ts คิดมาให้แล้ว
 */

export type PresentNote = { cause: string | null; fix: string | null; owner: string | null; due: string | null; remark: string | null };

export type PresentPeriod = {
  month: number;
  /** ชื่อเดือนเต็มและแบบย่อ ("กันยายน" / "ก.ย.") */
  label: string;
  short: string;
  status: KpiStatus;
  value: number | null;
  valueText: string;
  inputs: Record<string, number | null>;
  extras: { label: string; value: number; hint?: string }[];
  note: PresentNote | null;
  recordCount: number;
};

export type PresentMetric = {
  key: string;
  code: string;
  name: string;
  role: string;
  roleLabel: string;
  unit: "percent" | "count" | "minutes" | "hours";
  direction: "higher" | "lower";
  targetValue: number | null;
  targetText: string | null;
  /** เป้าเป็นรายปี — งวดรายเดือนไม่ถูกตัดสิน แสดงยอดสะสมทั้งปีแทน */
  yearTarget: boolean;
  valueMode: string;
  auto: boolean;
  /** มีรายการที่นับให้เปิดดู (สูตรอัตโนมัติที่มี recordColumns) */
  hasRecords: boolean;
  indicator: string | null;
  inputs: { key: string; label: string }[];
  totalText: string;
  /** เฉพาะงวดที่บังคับใช้ เรียงตามเดือน */
  periods: PresentPeriod[];
};

export type PresentRequest = {
  no: string;
  month: number;
  streamCode: string;
  streamName: string;
  /** ช่องของโปรแกรมเมอร์ (HIS/CRM) — ใช้จับคู่กับตัวกรองทีม */
  programmer: boolean;
  department: string | null;
  reporter: string;
  types: string[];
  priority: "high" | "medium" | "low";
  priorityLabel: string;
  status: string;
  statusLabel: string;
  /** นาทีทำการตั้งแต่แจ้งถึงตอบรับ / ถึงแก้เสร็จ (หักช่วงรออะไหล่แล้ว) — null = ยังไม่เกิด */
  ackMin: number | null;
  resMin: number | null;
  /** เกณฑ์ SLA ของช่องและความสำคัญของใบนี้ (นาที) — ใช้วาดเส้นอ้างอิงเท่านั้น ไม่ใช้ตัดสิน */
  ackSla: number;
  resSla: number;
  closedMonth: number | null;
  rating: number | null;
  comment: string | null;
  summary: string;
};

export type PresentSlide =
  | { type: "cover" | "summary" | "work" | "who" | "types" | "typesCompare" | "speed" | "satisfaction" | "kpiCompare" | "follow" | "year" | "end"; title: string }
  | { type: "kpi"; title: string; key: string; code: string; status: KpiStatus };

export const periodOf = (m: PresentMetric, month: number): PresentPeriod | undefined => m.periods.find((p) => p.month === month);

/** ตัวชี้วัดที่บังคับใช้ในเดือนนั้น (ตามตัวกรองทีม) */
export function metricsInMonth(metrics: PresentMetric[], month: number, team: string): PresentMetric[] {
  return metrics.filter((m) => periodOf(m, month) && (!team || m.role === team));
}

/**
 * empty = ทุกข้อที่ยังไม่มีผล (ตรงกับตัวกรองสถานะ "empty") · noData = ส่วนของ empty ที่เป็นสูตรอัตโนมัติ
 * สูตรอัตโนมัติที่ไม่มีผล = เดือนนั้นไม่มีรายการให้นับ ไม่ใช่ "ยังไม่กรอก" (ตรวจบน production 2569-10-17
 * P1/G1 ขึ้น "ยังไม่กรอก" ทั้งที่ไม่มีอะไรให้กรอก) — ป้ายแยกด้วย emptyLabel()
 */
export function countStatus(metrics: PresentMetric[], month: number): { pass: number; fail: number; empty: number; noData: number } {
  const n = { pass: 0, fail: 0, empty: 0, noData: 0 };
  for (const m of metrics) {
    const s = periodOf(m, month)?.status;
    if (s === "pass" || s === "fail" || s === "empty") n[s]++;
    if (s === "empty" && m.auto) n.noData++;
  }
  return n;
}
/** ป้ายของข้อที่ยังไม่มีผล: กรอกมือ = "ยังไม่กรอก" · ระบบคำนวณเอง = "ไม่มีข้อมูล" */
export const emptyLabel = (auto: boolean): string => (auto ? "ไม่มีข้อมูล" : "ยังไม่กรอก");

/** คำร้องของทีมที่เลือก: support = ช่องที่ไม่ใช่โปรแกรมเมอร์ · programmer = HIS/CRM · ทีมอื่น (เช่น กราฟิก) ไม่ได้รับงานทางคำร้อง */
export function teamRequests(reqs: PresentRequest[], team: string): PresentRequest[] {
  if (!team) return reqs;
  if (team === "support") return reqs.filter((r) => !r.programmer);
  if (team === "programmer") return reqs.filter((r) => r.programmer);
  return [];
}

/** ลำดับสไลด์ของเดือนและตัวกรองหนึ่งชุด — สไลด์สถิติขึ้นเมื่อทีมนั้นมีคำร้องถึงเดือนที่เลือกเท่านั้น */
export function buildSlides(args: { metrics: PresentMetric[]; requests: PresentRequest[]; month: number; team: string; status: string }): PresentSlide[] {
  const shown = metricsInMonth(args.metrics, args.month, args.team).filter((m) => !args.status || periodOf(m, args.month)?.status === args.status);
  const upTo = teamRequests(args.requests, args.team).filter((r) => r.month <= args.month);
  const hasStats = upTo.length > 0;
  // ซ่อนสไลด์ความพึงพอใจจนกว่าจะมีคะแนน (ผู้ใช้สั่ง 2569-10-17 — เดิมขึ้นหน้าว่าง "0 จาก 12 ใบ")
  // นับสะสมถึงเดือนที่เลือก: มีคะแนนแม้ใบเดียวก็ขึ้น แล้วสลับ "เฉพาะเดือน/สะสม" ในสไลด์ได้ตามเดิม
  const hasRatings = upTo.some((r) => r.rating != null);
  // สไลด์เทียบเดือนก่อน (ผู้ใช้ขอ 2569-10-29 · แบบ docs/mockups/kpi-present-compare.html และ kpi-present-compare-c.html)
  // ขึ้นเมื่อเดือนก่อนมีของให้เทียบจริงเท่านั้น — เดือนแรกที่รับคำร้อง/เดือนแรกของ KPI ชุดใหม่ เทียบได้แต่ "ไม่มี" ทุกแถว ไม่มีประโยชน์
  // KPI: ไม่ขึ้นเมื่อกรองสถานะอยู่ (ตัวกรองสถานะใช้คัดสไลด์ KPI รายข้อ สไลด์เทียบเป็นภาพรวมทุกข้อ)
  const hasPrevReqs = upTo.some((r) => r.month === args.month - 1);
  const hasPrevKpi = !args.status && metricsInMonth(args.metrics, args.month, args.team).some((m) => periodOf(m, args.month - 1));
  return [
    { type: "cover", title: "หน้าปก" },
    { type: "summary", title: "สรุปเดือน" },
    ...(hasStats
      ? ([
          { type: "work", title: "ปริมาณงาน" },
          { type: "who", title: "ใครแจ้งมากที่สุด" },
          { type: "types", title: "แจ้งเรื่องอะไร" },
          ...(hasPrevReqs ? [{ type: "typesCompare", title: "ประเภทปัญหา เทียบเดือนก่อน" }] : []),
          { type: "speed", title: "ความเร็วในการตอบรับและแก้ไข" },
          ...(hasRatings ? [{ type: "satisfaction", title: "ความพึงพอใจ" }] : []),
        ] as PresentSlide[])
      : []),
    ...shown.map((m): PresentSlide => ({ type: "kpi", title: m.name, key: m.key, code: m.code, status: periodOf(m, args.month)!.status })),
    ...(hasPrevKpi ? [{ type: "kpiCompare", title: "KPI เทียบเดือนก่อน" } as PresentSlide] : []),
    { type: "follow", title: "ข้อที่ต้องติดตาม" },
    { type: "year", title: "ภาพรวมทั้งปี" },
    { type: "end", title: "คำถามและข้อเสนอแนะ" },
  ];
}

/** หลังเปลี่ยนตัวกรอง: อยู่ที่สไลด์ชนิดเดิม (หรือ KPI ข้อเดิม) ถ้ายังมี ไม่งั้นกลับไปหน้าสรุปเดือน */
export function keepSlide(prev: PresentSlide | undefined, next: PresentSlide[]): number {
  if (!prev) return 0;
  const i = prev.type === "kpi" ? next.findIndex((s) => s.type === "kpi" && s.key === prev.key) : next.findIndex((s) => s.type === prev.type);
  return i >= 0 ? i : Math.min(1, next.length - 1);
}

export type PresentDelta = { diff: number; good: boolean; prevShort: string };

/** เทียบกับเดือนก่อนหน้า — null เมื่อเดือนใดเดือนหนึ่งไม่มีค่า · good คิดตามทิศของเป้า */
export function deltaVsPrev(m: PresentMetric, month: number): PresentDelta | null {
  const p = periodOf(m, month), q = periodOf(m, month - 1);
  if (!p || !q || p.value == null || q.value == null) return null;
  const diff = Math.round((p.value - q.value) * 100) / 100;
  return { diff, good: diff === 0 ? true : (m.direction === "higher") === diff > 0, prevShort: q.short };
}

/**
 * ร้อยละที่เปลี่ยนจากเดือนก่อน (ทศนิยม 1 ตำแหน่ง) — null เมื่อเดือนใดเดือนหนึ่งไม่มีค่า หรือเดือนก่อนเป็น 0 (หารศูนย์ไม่ได้)
 * ใช้กับจำนวน/นาที/ตัวเลขที่นำมาคิดเท่านั้น · ค่า KPI ที่เป็นร้อยละอยู่แล้วให้บอกผลต่างเป็น "จุด" (ผู้ใช้เลือกแบบ B 2569-11-06)
 */
export function pctChange(now: number | null | undefined, prev: number | null | undefined): number | null {
  if (now == null || prev == null || prev === 0) return null;
  return Math.round(((now - prev) / Math.abs(prev)) * 1000) / 10;
}
/** "+200%" / "−20%" / "0%" */
export function pctText(pc: number): string {
  return `${pc > 0 ? "+" : pc < 0 ? "−" : ""}${Math.abs(pc)}%`;
}

/**
 * การเปลี่ยนแปลงของ KPI ข้อหนึ่งเทียบเดือนก่อน สำหรับสไลด์ "KPI เทียบเดือนก่อน" — ผลผ่าน/ไม่ผ่านไม่ได้ตัดสินที่นี่ (มาจากงวด)
 * better/worse คิดตามทิศของเป้า (deltaVsPrev) · new = เดือนก่อนข้อนี้ยังไม่บังคับใช้ · na = เดือนใดเดือนหนึ่งยังไม่มีค่า
 * เป้ารายปี: ค่าเป็นยอดสะสมตั้งแต่ต้นปีถึงเดือนนั้น (งวดรายเดือนเก็บยอดของเดือน) เปลี่ยนแปลง = ยอดของเดือนนี้
 */
export type MetricCompare = { kind: "better" | "worse" | "flat" | "new" | "na"; diff: number | null; now: number | null; prev: number | null };
export function compareMetric(m: PresentMetric, month: number): MetricCompare {
  const p = periodOf(m, month), q = periodOf(m, month - 1);
  if (m.yearTarget) {
    const now = cumulative(m, month), prev = cumulative(m, month - 1);
    if (!q) return { kind: "new", diff: null, now, prev: null };
    const diff = (now ?? 0) - (prev ?? 0);
    return { kind: diff > 0 ? "better" : "flat", diff, now, prev };
  }
  const now = p?.value ?? null, prev = q?.value ?? null;
  if (!q) return { kind: "new", diff: null, now, prev };
  const d = deltaVsPrev(m, month);
  if (!d) return { kind: "na", diff: null, now, prev };
  return { kind: d.diff === 0 ? "flat" : d.good ? "better" : "worse", diff: d.diff, now, prev };
}
/** ยอดสะสมของ KPI เป้ารายปี ตั้งแต่ต้นปีถึงเดือนนั้น — null เมื่อยังไม่มีงวดใดมีค่า */
export function cumulative(m: PresentMetric, month: number): number | null {
  const ps = m.periods.filter((p) => p.month <= month && p.value != null);
  return ps.length ? ps.reduce((a, p) => a + p.value!, 0) : null;
}
/** ปลายไม้บรรทัดเทียบเป้า: ร้อยละ = 100 เสมอ · อื่น ๆ เผื่อให้เป้าอยู่ราวกลางและค่าไม่ชนขอบ */
export function rulerMax(m: PresentMetric, values: (number | null)[]): number {
  if (m.unit === "percent") return 100;
  return axisMax(Math.max(1, (m.targetValue ?? 0) * 2, ...values.map((v) => (v ?? 0) * 1.15)));
}

/**
 * ประเภทปัญหาเทียบเดือนก่อน (สไลด์ "ประเภทปัญหา เทียบเดือนก่อน") — ข้อมูลประกอบ ไม่ใช่ค่า KPI
 * นับแบบเดียวกับ rankBy(): ใบที่ไม่เลือกประเภท (เช่น HIS/CRM ที่ฟอร์มไม่มีช่องนี้) รวมเป็น "ไม่ระบุ" และอยู่ท้ายเสมอ
 * months[i] = จำนวนของเดือน i+1 ทั้งปี (ใช้วาดแถบ 12 เดือน) · แถวที่เป็น 0 ทั้งสองเดือนไม่แสดง
 */
export type TypeCompareRow = { key: string; now: number; prev: number; months: number[] };
export function compareTypes(reqs: PresentRequest[], month: number): { rows: TypeCompareRow[]; now: number; prev: number } {
  const map = new Map<string, number[]>();
  for (const r of reqs) {
    for (const k of r.types.length ? r.types : ["ไม่ระบุ"]) {
      const a = map.get(k) ?? Array<number>(12).fill(0);
      a[r.month - 1]++;
      map.set(k, a);
    }
  }
  const rows = [...map].map(([key, months]) => ({ key, now: months[month - 1] ?? 0, prev: months[month - 2] ?? 0, months }))
    .filter((r) => r.now || r.prev)
    .sort((a, b) => Number(a.key === "ไม่ระบุ") - Number(b.key === "ไม่ระบุ") || b.now - a.now || b.prev - a.prev || a.key.localeCompare(b.key, "th"));
  return { rows, now: reqs.filter((r) => r.month === month).length, prev: reqs.filter((r) => r.month === month - 1).length };
}

/** จำนวนเดือนที่ไม่ถึงเป้าติดกันย้อนจากเดือนที่เลือก (สถานะอื่นคั่นกลางตัดสาย — กติกาเดียวกับ getConcerningMetrics) */
export function failStreak(m: PresentMetric, month: number): number {
  let n = 0;
  for (let i = month; i >= 1 && periodOf(m, i)?.status === "fail"; i--) n++;
  return n;
}

/** งวดที่แสดงบนกราฟ: ทั้งปี หรือ N เดือนล่าสุดนับถึงเดือนที่เลือก (ใช้เมื่อข้อนั้นมีมากกว่า 4 งวด) */
export function chartPeriods(m: PresentMetric, month: number, range: "all" | 6 | 3): PresentPeriod[] {
  if (range === "all" || m.periods.length <= 4) return m.periods;
  return m.periods.filter((p) => p.month <= month).slice(-range);
}

/** ค่าสูงสุดของแกน: จำนวนน้อยปัดขึ้นเป็นพหุคูณของ 4 (ขีดแกนเป็นจำนวนเต็ม) มากกว่านั้นปัดเป็น 1/2/5 × 10ⁿ */
export function axisMax(v: number): number {
  if (!(v > 0)) return 4;
  if (v <= 40) return Math.max(4, Math.ceil(v / 4) * 4);
  const p = Math.pow(10, Math.floor(Math.log10(v))), f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

export function formatMinutes(v: number | null): string {
  if (v == null) return "—";
  if (v < 1) return "ไม่ถึง 1 นาที";
  if (v < 60) return `${Math.round(v)} นาที`;
  const h = Math.floor(v / 60), m = Math.round(v % 60);
  return m ? `${h} ชม. ${m} นาที` : `${h} ชม.`;
}

/** นับแล้วเรียงมากไปน้อย — คีย์ที่ว่างรวมเป็น "ไม่ระบุ" · หนึ่งแถวมีได้หลายคีย์ (ประเภทปัญหา) */
export function rankBy<T>(rows: T[], keyOf: (r: T) => string | string[] | null | undefined, limit = 8): [string, number][] {
  const map = new Map<string, number>();
  for (const r of rows) {
    const k = keyOf(r);
    const keys = Array.isArray(k) ? (k.length ? k : ["ไม่ระบุ"]) : [k || "ไม่ระบุ"];
    for (const key of keys) map.set(key, (map.get(key) ?? 0) + 1);
  }
  return [...map].sort((a, b) => b[1] - a[1]).slice(0, limit);
}

/** ปริมาณงานของเดือน: แจ้งเข้า · ปิดในเดือน (รวมใบที่แจ้งไว้เดือนก่อน) · ค้างยกไป (แจ้งถึงเดือนนี้และยังไม่ปิดเมื่อสิ้นเดือน) */
export function workload(reqs: PresentRequest[], month: number): { incoming: PresentRequest[]; closed: PresentRequest[]; carried: PresentRequest[] } {
  return {
    incoming: reqs.filter((r) => r.month === month),
    closed: reqs.filter((r) => r.closedMonth === month),
    carried: reqs.filter((r) => r.month <= month && (r.closedMonth == null || r.closedMonth > month)),
  };
}

export const average = (values: number[]): number | null => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);

/**
 * % ของข้อที่ถึงเป้ารายเดือน ของตัวชี้วัดชุดที่ส่งมา — กติกาเดียวกับ getPortfolioPassRateTrend():
 * ตัวหาร = ผ่าน + ไม่ผ่าน + ยังไม่กรอก · เดือนที่ไม่มีงวดถึงกำหนด = null
 */
/**
 * ร้อยละของข้อที่ถึงเป้า "จากข้อที่ตัดสินผลแล้ว" รายเดือน — ฐานเดียวกับหน้าสรุปเดือน (2/3)
 * เดิมนับข้อที่ยังไม่มีผลเป็นตัวหารด้วย กันยายนจึงขึ้น 29% (2 จาก 7) ขัดกับหน้าสรุปที่บอก 2/3 และดูเหมือนผลงานตก
 * ทั้งที่แค่ยังกรอกไม่ครบ (ตรวจบน production 2569-10-17) · empty = จำนวนข้อที่ยังไม่มีผล (แสดงในคำอธิบาย)
 * keys = ตัวชี้วัดที่มีงวดในเดือนนั้น — ให้หน้าจอรู้ว่าเดือนไหนคิดจากชุดตัวชี้วัดอื่น (ชุดเดิมก่อนเปลี่ยน)
 */
export function passRateByMonth(metrics: PresentMetric[]): { month: number; rate: number | null; pass: number; due: number; empty: number; keys: string[] }[] {
  return Array.from({ length: 12 }, (_, i) => {
    const month = i + 1;
    let pass = 0, due = 0, empty = 0;
    const keys: string[] = [];
    for (const m of metrics) {
      const s = periodOf(m, month)?.status;
      if (s === "pass") pass++;
      if (s === "pass" || s === "fail") due++;
      if (s === "empty") empty++;
      if (s === "pass" || s === "fail" || s === "empty") keys.push(m.key);
    }
    return { month, rate: due ? Math.round((pass / due) * 100) : null, pass, due, empty, keys };
  });
}

/**
 * ตัวกรองคำร้องที่ใช้ร่วมทุกสไลด์สถิติ (คลิกแท่ง/ชิ้นโดนัทแล้วกรองทั้งสไลด์แบบ Power BI — ผู้ใช้ขอ 2569-10-17
 * แบบ: docs/mockups/kpi-present-donut.html) · d แผนก · w ผู้แจ้ง · t ประเภท · p ความสำคัญ · s ช่องรับงาน
 * ค่าว่างจับคู่กับ "ไม่ระบุ" แบบเดียวกับ rankBy() ตัวเลขบนแท่งกับรายการที่กรองได้จึงตรงกันเสมอ
 */
export type ReqFilter = { by: "d" | "w" | "t" | "p" | "s"; key: string; label: string };
export const REQ_FILTER_DIM: Record<ReqFilter["by"], string> = { d: "แผนก", w: "ผู้แจ้ง", t: "ประเภท", p: "ความสำคัญ", s: "ช่องรับงาน" };
export function matchReq(r: PresentRequest, f: ReqFilter): boolean {
  switch (f.by) {
    case "d": return (r.department || "ไม่ระบุ") === f.key;
    case "w": return (r.reporter || "ไม่ระบุ") === f.key;
    case "t": return r.types.length ? r.types.includes(f.key) : f.key === "ไม่ระบุ";
    case "p": return r.priority === f.key;
    case "s": return r.streamCode === f.key;
  }
}

/** ส่วนโค้งของโดนัท (วงรัศมี r ใช้ stroke-dasharray) — ชิ้นที่เป็น 0 ไม่วาด · เว้นช่องระหว่างชิ้นเมื่อมีมากกว่า 1 ชิ้น */
export function donutArcs(values: number[], r = 50, gap = 2): { i: number; dash: string; offset: number }[] {
  const C = 2 * Math.PI * r, total = values.reduce((a, b) => a + b, 0);
  if (total <= 0) return [];
  const g = values.filter((v) => v > 0).length > 1 ? gap : 0;
  const out: { i: number; dash: string; offset: number }[] = [];
  let off = 0;
  values.forEach((v, i) => {
    if (v <= 0) return;
    const len = (v / total) * C;
    out.push({ i, dash: `${Math.max(0.5, len - g).toFixed(2)} ${C.toFixed(2)}`, offset: Number((-off).toFixed(2)) });
    off += len;
  });
  return out;
}
