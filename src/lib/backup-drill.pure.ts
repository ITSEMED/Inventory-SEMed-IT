/**
 * ซ้อมกู้คืนข้อมูล (restore drill) — ค่าคงที่ ตรวจข้อมูลที่กรอก และกติกาแจ้งเตือน · ไม่แตะฐานข้อมูล
 * แบบที่ผู้ใช้เลือก: docs/mockups/it-gaps-5-7.html ส่วนที่ 6 (2569-11-06)
 * บันทึกจริงอยู่ที่ recordRestoreDrill() ใน actions/backup.ts · ตาราง BackupRestoreDrill
 */

/** ซ้อมทุกกี่เดือน — บันทึกผลแล้วรอบถัดไป = วันที่ซ้อม + ค่านี้ */
export const DRILL_INTERVAL_MONTHS = 3;
/** เตือนในศูนย์แจ้งเตือนก่อนครบกำหนดกี่วัน */
export const DRILL_WARN_DAYS = 14;

export const DRILL_TARGETS = [
  { key: "test_db", label: "ฐานข้อมูลทดสอบ" },
  { key: "local", label: "เครื่องตัวเอง" },
  { key: "other", label: "อื่น ๆ" },
] as const;

export const DRILL_RESULTS = [
  { key: "pass", label: "ผ่าน" },
  { key: "partial", label: "ผ่านบางส่วน" },
  { key: "fail", label: "ไม่ผ่าน" },
] as const;

export const RESTORE_DRILL_CHECKS = [
  { key: "row_counts", label: "จำนวนแถวตารางหลักตรงกับไฟล์" },
  { key: "sample_assets", label: "เปิดดูอุปกรณ์สุ่ม 5 รายการ ข้อมูลครบ" },
  { key: "images", label: "รูปอุปกรณ์เปิดได้" },
  { key: "login", label: "ล็อกอินเข้าระบบที่กู้ได้" },
] as const;

export type DrillTarget = (typeof DRILL_TARGETS)[number]["key"];
export type DrillResult = (typeof DRILL_RESULTS)[number]["key"];

export const drillTargetLabel = (k: string) => DRILL_TARGETS.find((t) => t.key === k)?.label ?? k;
export const drillResultLabel = (k: string) => DRILL_RESULTS.find((t) => t.key === k)?.label ?? k;

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const isRealDate = (iso: string) => ISO.test(iso) && new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) === iso;

/** yyyy-mm-dd + n เดือน (31 ม.ค. + 1 เดือน = 28/29 ก.พ. ไม่ล้นไปมีนาคม) */
export function addMonthsISO(iso: string, months: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
}

export type DrillInput = {
  drilledOn: string;
  backupFile: string;
  target: string;
  durationMin: number | null;
  checks: string[];
  result: string;
  note: string;
};

export type DrillErrors = Partial<Record<"drilledOn" | "backupFile" | "target" | "durationMin" | "result" | "note", string>>;

/** ตรวจข้อมูลก่อนบันทึก — ใช้ทั้งในหน้าต่าง (error ใต้ช่อง) และฝั่ง server (guard) */
export function validateDrill(input: DrillInput, todayISO: string): DrillErrors {
  const e: DrillErrors = {};
  if (!isRealDate(input.drilledOn)) e.drilledOn = "เลือกวันที่ซ้อม";
  else if (input.drilledOn > todayISO) e.drilledOn = "วันที่ซ้อมต้องไม่เลยวันนี้";
  if (!input.backupFile.trim()) e.backupFile = "เลือกไฟล์ที่ใช้กู้";
  else if (input.backupFile.length > 120) e.backupFile = "ชื่อไฟล์ยาวเกิน 120 ตัวอักษร";
  if (!DRILL_TARGETS.some((t) => t.key === input.target)) e.target = "เลือกว่ากู้ไปที่ไหน";
  if (input.durationMin != null && (!Number.isInteger(input.durationMin) || input.durationMin < 1 || input.durationMin > 10_000)) e.durationMin = "ใส่เป็นนาที 1–10000";
  if (!DRILL_RESULTS.some((t) => t.key === input.result)) e.result = "เลือกผลการซ้อม";
  else if (input.result !== "pass" && !input.note.trim()) e.note = "ผลไม่ผ่านหรือผ่านบางส่วนต้องบอกว่าเจอปัญหาอะไร";
  return e;
}

/** ตัดรหัสสิ่งที่ตรวจที่ไม่รู้จักทิ้ง และเรียงตามรายการกลาง */
export function normalizeChecks(checks: string[]): string[] {
  const set = new Set(checks);
  return RESTORE_DRILL_CHECKS.map((c) => c.key).filter((k) => set.has(k));
}

/**
 * แจ้งเตือน "ซ้อมกู้คืน" — คืน null เมื่อยังไม่ต้องเตือน
 * - ยังไม่เคยซ้อมและไม่ได้ตั้งกำหนด → เตือน (ไม่งั้นไม่มีใครเริ่มรอบแรก)
 * - มีกำหนดแล้ว → เตือนเมื่อเหลือ ≤ DRILL_WARN_DAYS วัน หรือเลยแล้ว
 */
export function drillAlertState(due: string | null, drillCount: number, daysLeft: number | null): { kind: "never" | "due"; days: number | null } | null {
  if (!due) return drillCount === 0 ? { kind: "never", days: null } : null;
  if (daysLeft == null || daysLeft > DRILL_WARN_DAYS) return null;
  return { kind: "due", days: daysLeft };
}
