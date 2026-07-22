// โมดูลบริสุทธิ์ (ไม่ใช่ server action) — ใช้ร่วมกันระหว่าง UI และ actions
import type { ProcurementStatus } from "@prisma/client";

// flow เบิก: รอดำเนินการ → (ตรวจของชำรุด) → (รอสั่งของ) → จ่ายแล้ว
// reuse enum เดิม: verified = "กำลังตรวจสอบของชำรุด", ordered = "รอสั่งของ" (ไม่ทำ migration)
export const PROC_STATUS_TH: Record<ProcurementStatus, string> = {
  requested: "รอดำเนินการ",
  verified: "กำลังตรวจสอบอุปกรณ์ชำรุด",
  ordered: "รอสั่งของ / รอของเข้า",
  approved: "อนุมัติแล้ว",
  received: "ของเข้าแล้ว",
  issued: "จ่ายแล้ว",
  rejected: "ตีกลับ",
  cancelled: "ยกเลิก",
};

/** สถานะที่ IT ตั้งเองได้ระหว่างทาง (dropdown ในใบ) — เรียงตามลำดับ flow */
export const PROC_INTERIM: { key: "requested" | "verified" | "ordered"; label: string }[] = [
  { key: "requested", label: "รอดำเนินการ" },
  { key: "verified", label: "กำลังตรวจสอบอุปกรณ์ชำรุด" },
  { key: "ordered", label: "รอสั่งของ / รอของเข้า" },
];

/** ลำดับขั้นแสดงบน stepper หน้าติดตาม (รวม issued เป็นปลายทาง) */
export const PROC_STEPS: { key: ProcurementStatus; label: string }[] = [
  { key: "requested", label: "ส่งคำขอแล้ว" },
  { key: "verified", label: "ตรวจของชำรุด" },
  { key: "ordered", label: "รอสั่งของ" },
  { key: "issued", label: "จ่ายอุปกรณ์แล้ว" },
];

/** สถานะที่ปิดงานแล้ว (ไม่ต้องดำเนินการต่อ) */
export const PROC_CLOSED: ProcurementStatus[] = ["issued", "rejected", "cancelled"];

/** ผู้อนุมัติ/จ่ายอุปกรณ์ — เจ้าหน้าที่ IT เท่านั้น (แก้รายชื่อได้ที่นี่ที่เดียว) */
export const IT_APPROVERS: string[] = [
  "รัชชานนท์ เสือสิงห์ · เจ้าหน้าที่เทคโนโลยีสารสนเทศ",
  "จิรพงษ์ ยนแสง · หัวหน้ากลุ่มงานเทคโนโลยีสารสนเทศ",
  "ปรเมศวร์ พันธ์เรืองฤทธิ์ · เจ้าหน้าที่พัฒนาระบบ",
];
