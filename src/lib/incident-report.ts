/**
 * สรุปสถิติเหตุขัดข้องส่วนกลาง — แหล่งเดียวของตัวเลขที่ใช้ทั้งหน้า /incidents, หน้าผู้ให้บริการ
 * และรายงาน PDF (/reports/incidents)
 *
 * ทำไมต้องมี: ทะเบียนเหตุขัดข้องถูกอ่านแค่ในสูตร KPI กับช่องค้นหาเท่านั้นมาตลอด ไม่มีหน้าไหนตอบได้ว่า
 * "ค่ายอินเทอร์เน็ตทำเน็ตดับกี่ครั้งปีนี้" ซึ่งเป็นคำถามที่ต้องตอบทั้งตอนต่อรองกับผู้ให้บริการ และตอน
 * เสนอผู้บริหารขออนุมัติโครงการอินเทอร์เน็ตสำรอง (ตกลงกับผู้ใช้ 2569-09-21)
 *
 * ⚠️ **แยก "เวลาที่ผู้ใช้เดือดร้อน" ออกจาก "เวลารอผู้ให้บริการ" เสมอ ห้ามบวกรวมกันเป็นตัวเลขเดียว**
 * ตัวเลขที่บวกรวมกันแล้วใช้ไม่ได้ทั้งสองทาง: จะตัดสินทีมก็ไม่ได้เพราะมีเวลารอคนอื่นปน จะต่อรองกับ
 * ผู้ให้บริการก็ไม่ได้เพราะเขาจะถามกลับว่ารวมช่วงที่ใช้เน็ตสำรองทำงานได้แล้วหรือเปล่า (docs/adr/0019)
 *
 * ไฟล์นี้เป็น TypeScript ธรรมดา ไม่แตะ DB — ผู้เรียก query เองแล้วส่งแถวเข้ามา
 */

export type IncidentCategoryKey = "network" | "server" | "cloud";
export type IncidentResponsibilityKey = "internal" | "external" | "undetermined";

export type IncidentReportRow = {
  id: number;
  title: string;
  category: IncidentCategoryKey;
  responsibility: IncidentResponsibilityKey;
  detectedAt: Date;
  actionStartedAt: Date | null;
  mitigatedAt: Date | null;
  restoredAt: Date | null;
  vendorName: string | null;
  cause: string | null;
};

export const CATEGORY_TH: Record<IncidentCategoryKey, string> = {
  network: "Network",
  server: "Server",
  cloud: "Cloud",
};

export const RESPONSIBILITY_TH: Record<IncidentResponsibilityKey, string> = {
  internal: "ภายในองค์กร",
  external: "ผู้ให้บริการภายนอก",
  undetermined: "ยังสรุปไม่ได้",
};

const MIN = 60000;

/** นาทีระหว่างสองเวลา — null ถ้าเวลาใดเวลาหนึ่งยังไม่ถูกบันทึก (ไม่ใช่ 0 ซึ่งแปลว่า "ทันที") */
export function minutesBetween(from: Date | null, to: Date | null): number | null {
  if (!from || !to) return null;
  return Math.max(0, (to.getTime() - from.getTime()) / MIN);
}

/** เฉพาะช่วงเวลาที่สูตรด้านล่างต้องใช้ — รับแถวที่ query มาแบบบางก็ได้ ไม่ต้องมีทุกฟิลด์ของรายงาน */
export type IncidentTimes = Pick<IncidentReportRow, "detectedAt" | "mitigatedAt" | "restoredAt">;

/**
 * เวลาที่ผู้ใช้เดือดร้อนจริง = รู้เหตุ → ผู้ใช้กลับมาทำงานได้
 * ไม่มีทางเลี่ยง (mitigatedAt ว่าง) ให้นับถึงเวลาที่ระบบกลับมาปกติจริงแทน — เพราะระหว่างนั้นผู้ใช้
 * ทำงานไม่ได้จริง ๆ ไม่ใช่ว่าไม่มีข้อมูล
 */
export function userImpactMinutes(r: IncidentTimes): number | null {
  return minutesBetween(r.detectedAt, r.mitigatedAt ?? r.restoredAt);
}

/** เวลารอผู้ให้บริการ = ผู้ใช้ทำงานต่อได้แล้ว → ระบบจริงกลับมาปกติ (ช่วงที่อยู่นอกมือ IT ทั้งหมด) */
export function vendorWaitMinutes(r: IncidentTimes): number | null {
  return minutesBetween(r.mitigatedAt, r.restoredAt);
}

export type IncidentSummary = {
  total: number;
  byCategory: Record<IncidentCategoryKey, number>;
  byResponsibility: Record<IncidentResponsibilityKey, number>;
  /** ผลรวมเวลาที่ผู้ใช้เดือดร้อน (นาที) — นับเฉพาะเหตุที่บันทึกเวลาครบพอจะคำนวณได้ */
  userImpactTotal: number;
  userImpactCounted: number;
  /** ผลรวมเวลารอผู้ให้บริการ (นาที) */
  vendorWaitTotal: number;
  vendorWaitCounted: number;
  /** เวลาเริ่มดำเนินการเฉลี่ย (นาที) — ตัวเดียวกับค่า KPI M3 แต่คำนวณบนช่วงเวลาที่หน้านี้เลือก */
  avgResponse: number | null;
  /** เหตุที่ยังไม่บันทึกเวลาเริ่มดำเนินการ — ไม่เข้าค่าเฉลี่ย ต้องโชว์ไว้เสมอไม่งั้นค่าเฉลี่ยดูดีเกินจริง */
  noActionTime: number;
  /** ยังไม่กลับมาปกติ (restoredAt ว่าง) */
  unresolved: number;
};

export function summarizeIncidents(rows: readonly IncidentReportRow[]): IncidentSummary {
  const byCategory: Record<IncidentCategoryKey, number> = { network: 0, server: 0, cloud: 0 };
  const byResponsibility: Record<IncidentResponsibilityKey, number> = { internal: 0, external: 0, undetermined: 0 };
  let userImpactTotal = 0, userImpactCounted = 0;
  let vendorWaitTotal = 0, vendorWaitCounted = 0;
  let responseSum = 0, responseCount = 0, noActionTime = 0, unresolved = 0;

  for (const r of rows) {
    byCategory[r.category] += 1;
    byResponsibility[r.responsibility] += 1;
    const impact = userImpactMinutes(r);
    if (impact != null) { userImpactTotal += impact; userImpactCounted += 1; }
    const wait = vendorWaitMinutes(r);
    if (wait != null) { vendorWaitTotal += wait; vendorWaitCounted += 1; }
    const resp = minutesBetween(r.detectedAt, r.actionStartedAt);
    if (resp != null) { responseSum += resp; responseCount += 1; } else { noActionTime += 1; }
    if (!r.restoredAt) unresolved += 1;
  }

  return {
    total: rows.length,
    byCategory,
    byResponsibility,
    userImpactTotal, userImpactCounted,
    vendorWaitTotal, vendorWaitCounted,
    avgResponse: responseCount ? responseSum / responseCount : null,
    noActionTime,
    unresolved,
  };
}

/** จำนวนครั้งต่อเดือน (ปฏิทินไทย) — ใช้ทำกราฟความถี่ที่เป็นหลักฐานหลักตอนเสนอโครงการเน็ตสำรอง */
export function monthlyCounts(rows: readonly IncidentReportRow[], timeZone: string): { key: string; label: string; count: number }[] {
  const fmt = new Intl.DateTimeFormat("th-TH-u-ca-gregory", { timeZone, year: "numeric", month: "2-digit" });
  const short = new Intl.DateTimeFormat("th-TH", { timeZone, month: "short", year: "2-digit" });
  const map = new Map<string, { label: string; count: number }>();
  for (const r of rows) {
    const key = fmt.format(r.detectedAt);
    const cur = map.get(key);
    if (cur) cur.count += 1;
    else map.set(key, { label: short.format(r.detectedAt), count: 1 });
  }
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([key, v]) => ({ key, ...v }));
}

/** สถิติรายผู้ให้บริการ — คำถาม "เจ้าไหนทำระบบล่มกี่ครั้ง รวมกี่ชั่วโมง" ตอบจากตรงนี้ */
export function byVendor(rows: readonly IncidentReportRow[]): { name: string; count: number; waitMinutes: number; impactMinutes: number }[] {
  const map = new Map<string, { name: string; count: number; waitMinutes: number; impactMinutes: number }>();
  for (const r of rows) {
    const name = r.vendorName?.trim() || "ไม่ระบุผู้ให้บริการ";
    const cur = map.get(name) ?? { name, count: 0, waitMinutes: 0, impactMinutes: 0 };
    cur.count += 1;
    cur.waitMinutes += vendorWaitMinutes(r) ?? 0;
    cur.impactMinutes += userImpactMinutes(r) ?? 0;
    map.set(name, cur);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || b.waitMinutes - a.waitMinutes);
}

/** นาที → ข้อความอ่านง่าย (ใช้ทั้งหน้าเว็บและ PDF ให้พูดเหมือนกันเป๊ะ) */
export function fmtMinutes(v: number | null): string {
  if (v == null) return "—";
  if (v < 60) return `${Math.round(v)} นาที`;
  if (v < 1440) return `${(v / 60).toFixed(1)} ชม.`;
  return `${(v / 1440).toFixed(1)} วัน`;
}
