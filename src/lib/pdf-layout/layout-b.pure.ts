/**
 * ตรรกะของตัววางช่องบนแม่แบบ PDF แบบ B (ผู้ใช้เลือก 2569-10-17 — docs/mockups/{kpi,access}-layout-editor-nx-b.src.html)
 * ไม่แตะ React/DOM — ใช้ร่วมกับ components/settings/kpi-form-layout-editor.tsx และ access-form-layout-editor.tsx
 */
import type { AccessFormCode } from "@/lib/access-form-fields";

type Box = { y: number; height: number; rowCount: number; rowHeight: number };
const r1 = (v: number) => Math.round(v * 10) / 10;

// ───────── ใบ KPI (FM-MR-16-1) ─────────

export const KPI_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."] as const;
/** ช่องหัวคอลัมน์ "ค่าข้อมูลที่ใช้คำนวณ" อยู่กลุ่ม row แต่พิมพ์ครั้งเดียวเสมอ — ไม่นับเป็นคอลัมน์ที่ซ้ำ */
export const KPI_SINGLE_ROW_KEYS = new Set(["col_input_values_header"]);
/** ช่องที่แบ่งคอลัมน์ย่อยเองตามจำนวนค่าข้อมูลของ KPI แต่ละข้อ (kpi-form-render.ts) */
export const KPI_SPLIT_KEYS = new Set(["col_input_values", "total_input_values"]);

export const isRepeatingRow = (key: string, group: string, p: { rowCount: number } | undefined): boolean =>
  group === "row" && !KPI_SINGLE_ROW_KEYS.has(key) && !!p && p.rowCount > 1;

/** ค่าที่พบบ่อยที่สุด (เสมอกันเลือกค่าน้อยกว่า ให้ผลคงที่) */
function mode(values: number[]): number | null {
  if (!values.length) return null;
  const c = new Map<number, number>();
  for (const v of values) c.set(v, (c.get(v) ?? 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
}

/**
 * แถวรายเดือน: คอลัมน์ส่วนใหญ่วางแถวมกราคมที่ y เท่าไร ระยะห่างแถวเท่าไร — ใช้ติดป้ายคอลัมน์ที่เหลื่อม (แม้ 1 pt บนกระดาษก็มองไม่ออก)
 * คืน null เมื่อยังไม่มีคอลัมน์ที่ซ้ำ
 */
export function kpiRowContext(placements: Record<string, Box>, groupOf: (key: string) => string | undefined): { y: number; rowHeight: number } | null {
  const rows = Object.entries(placements).filter(([k, p]) => isRepeatingRow(k, groupOf(k) ?? "", p));
  const y = mode(rows.map(([, p]) => r1(p.y))), rh = mode(rows.map(([, p]) => r1(p.rowHeight)));
  return y == null || rh == null ? null : { y, rowHeight: rh };
}

/** ป้ายเตือนของคอลัมน์รายเดือนหนึ่งคอลัมน์ เทียบกับ kpiRowContext */
export function kpiRowFlags(p: Box, ctx: { y: number; rowHeight: number } | null): { yOff: boolean; gapOff: boolean } {
  if (!ctx) return { yOff: false, gapOff: false };
  return { yOff: r1(p.y) !== ctx.y, gapOff: r1(p.rowHeight) !== ctx.rowHeight };
}

/**
 * ไม้บรรทัดเดือน: แต่ละเดือนพิมพ์ลงที่ y เท่าไร · clash = แถวนั้นล้นลงไปทับแถว "รวม/เฉลี่ย"
 * totalY = y ของแถวรวม (ช่อง total_* ที่วางแล้วตัวบนสุด) · ไม่มี = เช็กไม่ได้
 */
export function kpiMonthRuler(p: Box, totalY: number | null): { month: string; y: number | null; clash: boolean }[] {
  return KPI_MONTHS.map((month, i) => {
    if (i >= p.rowCount) return { month, y: null, clash: false };
    const y = r1(p.y + p.rowHeight * i);
    return { month, y, clash: totalY != null && i > 0 && y + p.height > totalY };
  });
}

/** y ของแถวรวม/เฉลี่ย จากช่องกลุ่ม total ที่วางแล้ว (ตัวบนสุด) */
export function kpiTotalRowY(placements: Record<string, { y: number }>, groupOf: (key: string) => string | undefined): number | null {
  const ys = Object.entries(placements).filter(([k]) => groupOf(k) === "total").map(([, p]) => p.y);
  return ys.length ? Math.min(...ys) : null;
}

// ───────── ใบขอสิทธิ์ (FM-IT-01 / 09 / 10) ─────────

/** ชื่อขั้นอนุมัติตามที่พิมพ์บนกระดาษจริง */
const STAGE_NAMES: Record<AccessFormCode, string[]> = {
  "FM-IT-01": ["ผู้บังคับบัญชา / ผู้ตรวจสอบ", "แผนกทรัพยากรบุคคลและธุรการ", "แผนกเทคโนโลยีสารสนเทศ", "กรรมการผู้จัดการ (ผู้อนุมัติ)"],
  "FM-IT-09": ["ผู้บังคับบัญชา / ผู้ตรวจสอบ", "แผนกทรัพยากรบุคคลและธุรการ", "แผนกเทคโนโลยีสารสนเทศ", "กรรมการผู้จัดการ (ผู้อนุมัติ)"],
  "FM-IT-10": ["หัวหน้างาน", "ฝ่ายบุคคลฯ", "แผนกเทคโนโลยีสารสนเทศ"],
};
const OUTCOME_KEYS = new Set(["noticeToName", "outcomeApprovedMark", "outcomeRejectedMark", "outcomeRejectReason", "outcomeDate", "issuedAccountsBlock", "mdApprovedMark", "mdRejectedMark"]);

export type AccessStage = { title: string; when: string; keys: string[] };

/** ช่องของฟอร์มเรียงตามช่วงที่ค่าโผล่บนกระดาษ: ยื่นคำขอ → ขั้นอนุมัติ → แจ้งผล → ผู้ขอรับทราบ · ช่องที่ไม่เข้าช่วงไหนไปอยู่ช่วงแรก */
export function accessStages(form: AccessFormCode, keys: string[]): AccessStage[] {
  const names = STAGE_NAMES[form], used = new Set<string>(), take = (f: (k: string) => boolean) => keys.filter((k) => !used.has(k) && f(k)).map((k) => (used.add(k), k));
  const steps = names.map((n, i) => ({ title: `ขั้นที่ ${i + 1} · ${n}`, when: "ว่างจนกว่าขั้นนี้จะลงนาม", keys: take((k) => k.startsWith(`step${i + 1}`)) }));
  const outcome = take((k) => OUTCOME_KEYS.has(k)), ack = take((k) => k.startsWith("acknowledged"));
  const submit = take(() => true);
  const out: AccessStage[] = [{ title: "ยื่นคำขอ", when: "พิมพ์ได้ทันทีที่ผู้ขอยื่น", keys: submit }, ...steps];
  if (outcome.length) out.push({ title: "แจ้งผลอนุมัติ", when: "พิมพ์เมื่อ IT แจ้งผล · ช่องกาข้างลายเซ็น MD แสดงผลเดียวกับช่องแรก", keys: outcome });
  if (ack.length) out.push({ title: "ผู้ขอรับทราบ", when: "พิมพ์เมื่อผู้ขอกดรับทราบผล", keys: ack });
  return out.filter((s) => s.keys.length);
}

/**
 * ช่องที่ไม่ต้องวางก็ได้: กระดาษไม่มีที่ว่างตรงนี้ (FM-IT-01/09 ไม่มีเส้นวันที่ของขั้นอนุมัติ แจ้งผล และรับทราบ — CLAUDE.md "ข้อจำกัดที่ตั้งใจปล่อยไว้")
 * หรือเป็นข้อมูลเสริม (วัน-เวลาที่กดอนุมัติจริง) · คืนเหตุผล หรือ null = ควรวาง
 */
export function accessOptionalReason(form: AccessFormCode, key: string): string | null {
  if (/ApprovedAt$/.test(key)) return "ใช้เมื่ออยากให้เห็นวัน-เวลาที่กดอนุมัติจริง";
  if (form !== "FM-IT-10" && (/^step\dDate$/.test(key) || key === "outcomeDate" || key === "acknowledgedDate")) return "กระดาษไม่มีเส้นวันที่ตรงนี้ ข้อมูลยังดูได้ในหน้าเว็บ";
  return null;
}

/** ข้อเท็จจริงของช่องที่คนวางต้องรู้ (ตามวิธีพิมพ์ใน access-form-fields.ts / access-form-render.ts) */
export function accessFieldFact(form: AccessFormCode, key: string): string | null {
  if (/Mark$/.test(key)) return `พิมพ์เป็นตัว “X” (ฟอนต์ใน PDF ไม่มีเครื่องหมายกาถูก) วางกล่องให้ตรงกลางช่องสี่เหลี่ยมบนกระดาษ${key.startsWith("md") ? " · แสดงผลเดียวกับช่องแรกด้านล่าง" : ""}`;
  if (key === "systemsBlock") return "พิมพ์หลายบรรทัด “X ชื่อระบบ” ทีละบรรทัด กระดาษมีช่องกาไม่ครบทุกระบบ จึงวางเป็นก้อนข้อความในที่ว่าง";
  if (key === "issuedAccountsBlock") return "พิมพ์หลายบรรทัด “ระบบ: ชื่อผู้ใช้” ตามบัญชีที่ IT ออกให้จริง วางให้สูงพอ 2–3 บรรทัด";
  if (/Name$/.test(key) && (key.startsWith("step") || key === "requesterSignatureName" || key === "acknowledgedName")) return "พิมพ์ชื่อเปล่าไม่มีวงเล็บ กระดาษพิมพ์วงเล็บไว้แล้ว วางกล่องให้อยู่ในวงเล็บ";
  if (key === "outcomeRejectReason") return "พิมพ์เฉพาะใบที่ไม่อนุมัติ วางต่อจากคำว่า “เพราะ”";
  const o = accessOptionalReason(form, key);
  return o ? `ไม่บังคับวาง · ${o}` : null;
}

/** ตัวอย่างรูปแบบค่าที่จะพิมพ์ (ข้อมูลสมมติ ไม่ใช่คำขอจริง) */
export function accessSample(form: AccessFormCode, key: string): string {
  const step = /^step(\d)(Name|Date|ApprovedAt)$/.exec(key);
  if (step) return step[2] === "Name" ? "ชื่อผู้ลงนามขั้นนี้" : step[2] === "Date" ? "15 ตุลาคม 2569" : "15/10/2569 10:42";
  const S: Record<string, string> = {
    requestNo: `${form}-0-0001`, titlePrefixFirstName: "นาย สมชาย", lastName: "ใจดี", fullName: "นาย สมชาย ใจดี", jobTitle: "ตำแหน่งของผู้ขอ",
    departmentName: "แผนกของผู้ขอ", employeeCode: "รหัสพนักงาน", nationalIdMasked: "x-xxxx-xxxxx-xx-1234", systemsBlock: "X ชื่อระบบ (บรรทัดละระบบ)",
    requestedUsername: "somchai.j", reasonBlock: "ข้อความวัตถุประสงค์ที่ผู้ขอกรอก", submittedDateTH: "14 ตุลาคม 2569", requesterSignatureName: "นาย สมชาย ใจดี",
    noticeToName: "นาย สมชาย ใจดี", outcomeApprovedMark: "X เมื่ออนุมัติ", outcomeRejectedMark: "X เมื่อไม่อนุมัติ", outcomeRejectReason: "เหตุผลที่ไม่อนุมัติ",
    outcomeDate: "16 ตุลาคม 2569", mdApprovedMark: "X เมื่ออนุมัติ", mdRejectedMark: "X เมื่อไม่อนุมัติ", issuedAccountsBlock: "ระบบ: ชื่อผู้ใช้ (บรรทัดละบัญชี)",
    acknowledgedName: "นาย สมชาย ใจดี", acknowledgedDate: "16/10/2569 14:05",
  };
  return S[key] ?? "";
}
