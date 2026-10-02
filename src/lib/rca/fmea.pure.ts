/**
 * FMEA — ตรรกะล้วน (ไม่แตะ DB/React) ใช้ทั้ง server action, query และหน้าจอ
 * คะแนน S/O/D เป็นจำนวนเต็ม 1–10 ตามมาตรฐาน AIAG · RPN = S×O×D (สูงสุด 1000)
 */
export const FMEA_SCALE = { min: 1, max: 10 } as const;
export const FMEA_LIMITS = { system: 150, failureMode: 300 } as const;

export const SEVERITY_HINT = "1 = แทบไม่กระทบ · 5 = กระทบบริการบางส่วน · 10 = บริการหยุด/ข้อมูลเสียหาย/กระทบผู้ป่วย";
export const OCCURRENCE_HINT = "1 = แทบไม่เกิด · 5 = เกิดเป็นครั้งคราว · 10 = เกิดเกือบทุกวัน";
export const DETECTION_HINT = "1 = ตรวจพบก่อนเสมอ (มีระบบเตือน) · 5 = ตรวจพบได้บางครั้ง · 10 = ไม่มีทางรู้จนกว่าจะเสียหาย";

export function parseScore(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isInteger(n) && n >= FMEA_SCALE.min && n <= FMEA_SCALE.max ? n : null;
}

export const rpnOf = (s: number, o: number, d: number): number => s * o * d;

export type FmeaLevel = "high" | "medium" | "low";

/** high = RPN ≥ เกณฑ์ (ต้องทำมาตรการ) · medium = ตั้งแต่ครึ่งเกณฑ์ขึ้นไป (เฝ้าดู) · อื่น ๆ = low */
export function fmeaLevel(rpn: number, threshold: number): FmeaLevel {
  if (rpn >= threshold) return "high";
  if (rpn >= threshold / 2) return "medium";
  return "low";
}

/** สีช่องในผังความเสี่ยง Severity × Occurrence (ยังไม่รวม Detection) — แยกจากเกณฑ์ RPN โดยตั้งใจ */
export function matrixLevel(severity: number, occurrence: number): FmeaLevel {
  const p = severity * occurrence;
  if (p >= 50) return "high";
  if (p >= 25) return "medium";
  return "low";
}

export type FmeaDraft = {
  system: string; failureMode: string; effect: string;
  severity: unknown; occurrence: unknown; detection: unknown;
  afterOccurrence?: unknown; afterDetection?: unknown;
};

const blank = (v: unknown) => v === undefined || v === null || v === "";

/** คืน map ช่อง → ข้อความ error (ว่าง = ผ่าน) — ใช้ซ้ำทั้งฟอร์มและ server */
export function validateFmeaDraft(d: FmeaDraft): Record<string, string> {
  const e: Record<string, string> = {};
  if (!d.system.trim()) e.system = "ระบุระบบหรือพื้นที่ที่วิเคราะห์";
  else if (d.system.trim().length > FMEA_LIMITS.system) e.system = `ยาวเกิน ${FMEA_LIMITS.system} ตัวอักษร`;
  if (!d.failureMode.trim()) e.failureMode = "ระบุโหมดล้มเหลว (สิ่งที่อาจพัง)";
  else if (d.failureMode.trim().length > FMEA_LIMITS.failureMode) e.failureMode = `ยาวเกิน ${FMEA_LIMITS.failureMode} ตัวอักษร`;
  if (!d.effect.trim()) e.effect = "ระบุผลกระทบเมื่อเกิดเหตุ";
  for (const [k, label] of [["severity", "ความรุนแรง (S)"], ["occurrence", "โอกาสเกิด (O)"], ["detection", "การตรวจพบ (D)"]] as const) {
    if (parseScore(d[k]) == null) e[k] = `${label} ต้องเป็นเลข ${FMEA_SCALE.min}–${FMEA_SCALE.max}`;
  }
  const hasAO = !blank(d.afterOccurrence);
  const hasAD = !blank(d.afterDetection);
  if (hasAO !== hasAD) {
    e[hasAO ? "afterDetection" : "afterOccurrence"] = "ประเมินใหม่ต้องกรอกทั้งโอกาสเกิด (O) และการตรวจพบ (D)";
  } else if (hasAO) {
    if (parseScore(d.afterOccurrence) == null) e.afterOccurrence = `ต้องเป็นเลข ${FMEA_SCALE.min}–${FMEA_SCALE.max}`;
    if (parseScore(d.afterDetection) == null) e.afterDetection = `ต้องเป็นเลข ${FMEA_SCALE.min}–${FMEA_SCALE.max}`;
  }
  return e;
}

export type ParetoRow<T> = T & { rpn: number; cumulativePct: number };

/** เรียง RPN มาก → น้อย พร้อม % สะสม (ใช้ทำกราฟ Pareto) — RPN รวม 0 → cumulativePct 0 */
export function paretoRows<T extends { rpn: number }>(items: T[]): ParetoRow<T>[] {
  const sorted = [...items].sort((a, b) => b.rpn - a.rpn);
  const total = sorted.reduce((s, x) => s + x.rpn, 0);
  let acc = 0;
  return sorted.map((x) => { acc += x.rpn; return { ...x, cumulativePct: total > 0 ? Math.round((acc / total) * 100) : 0 }; });
}

/** นับจำนวนรายการต่อช่อง (S,O) สำหรับผังความเสี่ยง — key "s-o" */
export function matrixCounts(items: { severity: number; occurrence: number }[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const i of items) { const k = `${i.severity}-${i.occurrence}`; m.set(k, (m.get(k) ?? 0) + 1); }
  return m;
}
