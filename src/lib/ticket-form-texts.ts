/**
 * ข้อความเริ่มต้นของหน้าฟอร์มแจ้งปัญหา IT และหน้าติดตามสถานะ — แหล่งเดียว
 * ใช้ทั้งหน้าสาธารณะ (เมื่อ AppSetting ว่าง) และหน้าตั้งค่า /settings/ticket-form (ตัวอักษรจางในช่อง ป้าย "ตั้งเอง" ปุ่มคืนค่า)
 * ไฟล์ธรรมดา ไม่ import อะไร — client และ server ใช้ร่วมกันได้
 */
export const TICKET_FORM_TEXT_DEFAULTS = {
  form_title: "โรงพยาบาลซีเมดลีฟวิ่งแคร์ — แจ้งปัญหา IT",
  form_subtitle: "แจ้งปัญหาอุปกรณ์ / ระบบคอมพิวเตอร์ ให้ฝ่าย IT ดำเนินการแก้ไข",
  form_footer: "ระบบนี้ไม่ต้องเข้าสู่ระบบ ข้อมูลจะถูกส่งตรงถึงฝ่าย IT",
  track_title: "โรงพยาบาลซีเมดลีฟวิ่งแคร์ — ติดตามสถานะแจ้งซ่อม",
  track_subtitle: "ตรวจสอบความคืบหน้าของคำร้องแจ้งปัญหา IT ด้วยรหัสติดตาม 8 ตัว",
  track_footer: "ระบบนี้ไม่ต้องเข้าสู่ระบบ",
} as const;

export type TicketFormTextKey = keyof typeof TICKET_FORM_TEXT_DEFAULTS;

/** ข้อความของฟอร์ม HIS/CRM — ไม่ใช้ค่าที่ตั้งเอง (หน้า report-issue คำนวณจากชื่อประเภทคำร้อง) */
export const NON_IT_FORM_TEXTS = {
  title: (streamName: string) => `โรงพยาบาลซีเมดลีฟวิ่งแคร์ — ${streamName}`,
  subtitle: "แจ้งปัญหาการใช้งานระบบ ให้ผู้ดูแลระบบเข้าดำเนินการแก้ไข",
};
