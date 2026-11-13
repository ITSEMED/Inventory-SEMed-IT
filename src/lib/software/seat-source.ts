/**
 * ชนิดข้อมูล + ป้ายของ "แหล่งนับ seat" — ไม่มี `server-only` เพราะทั้งหน้า client (SoftwareNxView)
 * และฝั่ง server ใช้ร่วมกัน ส่วนตัว query อยู่ที่ seat-usage.ts (server-only)
 */
/** "manual" = ที่นั่งที่บันทึกมือ (LicenseManualSeat) เช่น mailbox ส่วนกลางของแผนก — ไม่ใช่คนและไม่ใช่เครื่อง */
export type SeatConsumer = {
  kind: "employee" | "computer" | "manual";
  label: string;
  sub: string | null;
  /** แผนกที่ถือที่นั่งนี้ — พนักงานใช้แผนกของพนักงาน เครื่องใช้แผนกของเครื่องในทะเบียนอุปกรณ์ · ที่นั่งที่บันทึกมือไม่มี */
  dept?: string | null;
  /** ที่ตั้งของเครื่อง (เฉพาะ kind "computer") */
  place?: string | null;
  /** id ของ LicenseManualSeat (เฉพาะ kind "manual") — ใช้ลบที่นั่งจากบัญชีในหน้ารายละเอียด */
  manualId?: number;
};

export const SEAT_SOURCE_LABEL: Record<string, string> = {
  edr: "นับจากเครื่องที่ติดตั้ง EDR",
  m365_basic: "นับจากพนักงานที่ใช้ M365 Basic",
  m365_standard: "นับจากพนักงานที่ใช้ M365 Standard",
  license_keys: "นับจากคีย์ที่ผูกกับเครื่อง",
};
