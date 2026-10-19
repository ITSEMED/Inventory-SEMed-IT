/**
 * ทะเบียน PDPA — ค่าคงที่และสูตรที่ใช้ร่วมกันทั้งหน้า /pdpa, action และเทสต์ (โมดูลบริสุทธิ์ ไม่แตะฐานข้อมูล)
 * แบบที่ผู้ใช้เลือก: docs/mockups/pdpa-register.html · องค์กรยังไม่มี DPO — หน้านี้เป็นทะเบียนกลางแทน
 *
 * ข้อความเรื่องกฎหมายร่างจากตัวบท พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (ม.19, 24, 26, 28, 30-36, 37, 39)
 * ควรให้ผู้รับผิดชอบด้านกฎหมายตรวจทานก่อนใช้อ้างอิงทางการ
 */

/** ประเภทข้อมูล · sensitive = ข้อมูลอ่อนไหว ม.26 ต้องมีข้อยกเว้นเฉพาะ (sensitiveBasis) */
export const PDPA_DATA_CATEGORIES = [
  { key: "contact", label: "ชื่อ-ที่อยู่-ติดต่อ", sensitive: false },
  { key: "national_id", label: "เลขบัตรประชาชน", sensitive: false },
  { key: "financial", label: "บัญชีธนาคาร/การเงิน", sensitive: false },
  { key: "photo", label: "รูปภาพ/วิดีโอ", sensitive: false },
  { key: "online", label: "บัญชีออนไลน์/LINE/อีเมล", sensitive: false },
  { key: "employment", label: "ประวัติการทำงาน", sensitive: false },
  { key: "health", label: "ข้อมูลสุขภาพ", sensitive: true },
  { key: "biometric", label: "ข้อมูลชีวภาพ", sensitive: true },
  { key: "genetic", label: "ข้อมูลพันธุกรรม", sensitive: true },
  { key: "religion", label: "ศาสนา/ความเชื่อ", sensitive: true },
  { key: "criminal", label: "ประวัติอาชญากรรม", sensitive: true },
  { key: "disability", label: "ความพิการ", sensitive: true },
] as const;
export type PdpaDataCategory = (typeof PDPA_DATA_CATEGORIES)[number]["key"];

/** ฐานทางกฎหมาย ม.24 (และความยินยอม ม.19) */
export const PDPA_LEGAL_BASES = [
  { key: "consent", label: "ความยินยอม (ม.19)" },
  { key: "contract", label: "สัญญา (ม.24(3))" },
  { key: "legal_obligation", label: "ปฏิบัติตามกฎหมาย (ม.24(6))" },
  { key: "legitimate_interest", label: "ประโยชน์โดยชอบด้วยกฎหมาย (ม.24(5))" },
  { key: "vital_interest", label: "ป้องกันอันตรายต่อชีวิต ร่างกาย สุขภาพ (ม.24(2))" },
  { key: "public_task", label: "ภารกิจเพื่อประโยชน์สาธารณะ (ม.24(4))" },
  { key: "research", label: "จดหมายเหตุ/วิจัย/สถิติ (ม.24(1))" },
] as const;

/** ข้อยกเว้นสำหรับข้อมูลอ่อนไหว ม.26 */
export const PDPA_SENSITIVE_BASES = [
  { key: "explicit_consent", label: "ความยินยอมโดยชัดแจ้ง (ม.26 วรรคหนึ่ง)" },
  { key: "medical", label: "เวชกรรม/การรักษา (ม.26(5)(ก))" },
  { key: "public_health", label: "การสาธารณสุข (ม.26(5)(ข))" },
  { key: "labour_protection", label: "การคุ้มครองแรงงาน/ประกันสังคม (ม.26(5)(ค))" },
  { key: "vital_interest", label: "ป้องกันอันตรายต่อชีวิต (ม.26(1))" },
  { key: "legal_claims", label: "การใช้สิทธิเรียกร้องตามกฎหมาย (ม.26(4))" },
  { key: "research", label: "การวิจัย/สถิติ (ม.26(5)(ง))" },
] as const;

/** ประเภทคำขอของเจ้าของข้อมูล */
export const PDPA_REQUEST_TYPES = [
  { key: "access", label: "ขอเข้าถึง/ขอสำเนา (ม.30)" },
  { key: "portability", label: "ขอรับ/ให้ส่งข้อมูล (ม.31)" },
  { key: "object", label: "คัดค้านการประมวลผล (ม.32)" },
  { key: "erase", label: "ขอลบ/ทำลาย (ม.33)" },
  { key: "restrict", label: "ขอระงับการใช้ (ม.34)" },
  { key: "rectify", label: "ขอแก้ไขให้ถูกต้อง (ม.35)" },
  { key: "withdraw", label: "ถอนความยินยอม (ม.19)" },
] as const;

export const PDPA_SUBJECT_TYPES = ["ผู้รับบริการ", "ญาติผู้รับบริการ", "พนักงาน", "ผู้สมัครงาน", "ลูกค้า", "คู่ค้า", "อื่น ๆ"] as const;
export const PDPA_RISK_LEVELS = [
  { key: "low", label: "ต่ำ" },
  { key: "medium", label: "กลาง" },
  { key: "high", label: "สูง" },
] as const;

/** ตอบคำขอภายใน 30 วันนับจากวันที่ได้รับ (ม.30 วรรคสาม) */
export const PDPA_REQUEST_DAYS = 30;
/** แจ้งสำนักงาน (สคส.) ภายใน 72 ชั่วโมงนับจากทราบเหตุ (ม.37(4)) */
export const PDPA_BREACH_HOURS = 72;
/** ทบทวนทะเบียนกิจกรรมปีละครั้ง */
export const PDPA_REVIEW_DAYS = 365;

const DAY_MS = 86_400_000;

export const labelOf = (list: readonly { key: string; label: string }[], key: string | null | undefined): string =>
  list.find((x) => x.key === key)?.label ?? (key || "-");

export const isSensitiveCategory = (key: string): boolean =>
  PDPA_DATA_CATEGORIES.some((c) => c.key === key && c.sensitive);

/** วันครบกำหนดตอบ — receivedISO เป็น yyyy-mm-dd (วันที่ตามเวลาไทย) คืน yyyy-mm-dd */
export function requestDueDate(receivedISO: string): string {
  const d = new Date(`${receivedISO}T00:00:00Z`);
  return new Date(d.getTime() + PDPA_REQUEST_DAYS * DAY_MS).toISOString().slice(0, 10);
}

/** วันคงเหลือถึงครบกำหนด (ติดลบ = เลยกำหนด) — ทั้งสองค่าเป็น yyyy-mm-dd */
export function daysLeft(dueISO: string, todayISO: string): number {
  return Math.round((Date.parse(`${dueISO}T00:00:00Z`) - Date.parse(`${todayISO}T00:00:00Z`)) / DAY_MS);
}

/** ชั่วโมง:นาทีที่เหลือก่อนครบ 72 ชม. — ติดลบ = เลยกำหนดแล้ว */
export function breachMinutesLeft(discoveredAtMs: number, nowMs: number): number {
  return Math.floor((discoveredAtMs + PDPA_BREACH_HOURS * 3_600_000 - nowMs) / 60_000);
}

export function fmtHoursMinutes(totalMinutes: number): string {
  const m = Math.abs(totalMinutes);
  return `${totalMinutes < 0 ? "-" : ""}${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}

/** สถานะขั้นตอนของเหตุละเมิด — ใช้ทั้งรายการขั้นบนการ์ดและการตัดสินว่าเหตุ "ยังค้าง" หรือไม่ */
export function breachSteps(b: {
  containedAt: string | null; riskLevel: string | null; officeNotifiedAt: string | null;
  officeNotRequiredReason: string | null; subjectsNotifiedAt: string | null;
}) {
  const officeDone = !!b.officeNotifiedAt || !!b.officeNotRequiredReason;
  // ความเสี่ยงสูงต้องแจ้งเจ้าของข้อมูลด้วย (ม.37(4)) — ความเสี่ยงอื่นไม่บังคับ
  const subjectsRequired = b.riskLevel === "high";
  return {
    contained: !!b.containedAt,
    assessed: !!b.riskLevel,
    officeDone,
    subjectsRequired,
    subjectsDone: !subjectsRequired || !!b.subjectsNotifiedAt,
    /** ยังต้องแจ้งสำนักงาน = ยังไม่แจ้งและยังไม่ได้บันทึกเหตุผลว่าไม่ต้องแจ้ง */
    officePending: !officeDone,
  };
}

/** เลขที่เอกสาร เช่น DSR-2569-0007 · BR-2569-0001 — ปี พ.ศ. ตามวันที่ไทย */
export function pdpaDocNo(prefix: "DSR" | "BR", beYear: number, seq: number): string {
  return `${prefix}-${beYear}-${String(seq).padStart(4, "0")}`;
}

/** เลขลำดับถัดไปจากเลขที่มีอยู่ของปีนั้น (เลขที่รูปแบบอื่นข้ามไป) */
export function nextPdpaSeq(existing: string[], prefix: "DSR" | "BR", beYear: number): number {
  const head = `${prefix}-${beYear}-`;
  return existing.reduce((max, no) => {
    if (!no.startsWith(head)) return max;
    const n = Number(no.slice(head.length));
    return Number.isFinite(n) && n > max ? n : max;
  }, 0) + 1;
}
