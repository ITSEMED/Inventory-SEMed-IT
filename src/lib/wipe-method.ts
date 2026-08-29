import type { WipeMethod } from "@prisma/client";

/** ป้ายภาษาไทย อิงคำศัพท์ NIST 800-88 (Clear/Purge/Destroy) — na = ไม่ใช่คอม/ไม่มีข้อมูลอ่อนไหวต้องล้าง */
export const WIPE_METHOD_LABEL: Record<WipeMethod, string> = {
  clear: "Clear (ลบ/ฟอร์แมตปกติ)",
  purge: "Purge (ล้างระดับลึก)",
  destroy: "Destroy (ทำลายฮาร์ดแวร์)",
  na: "ไม่มีข้อมูลอ่อนไหว",
};

export const WIPE_METHOD_BADGE: Record<WipeMethod, string> = {
  clear: "bg-violet/15 text-violet",
  purge: "bg-warm/15 text-warm",
  destroy: "bg-destructive/15 text-destructive",
  na: "bg-muted text-muted-foreground",
};

/** ComponentType ที่ถือข้อมูลจริงจัง — เฉพาะกลุ่มนี้ที่ Component Ticket ต้องกรอก Wipe Evidence ตอน
 * outcome=unrepairable (RAM/PSU/เคส/พัดลม/ฯลฯ ไม่มีอะไรต้องล้าง ไม่บังคับ) ใช้แหล่งเดียวทั้ง client
 * (return-component-dialog.tsx เช็คว่าจะโชว์กล่องนี้ไหม) server (component-repair.ts บังคับจริง)
 * และ compliance report (report.ts กรอง component ticket ที่ต้องนับ coverage) */
export const DATA_BEARING_COMPONENT_TYPES = new Set(["storage", "other"]);

/** วันที่ field wipeMethod/wipeVerifiedByEmail ของ RepairTicket เริ่มมีอยู่จริงในระบบ (deploy 2569-08-29)
 * — ตั๋วที่ปิดก่อนวันนี้ไม่มีทาง "กรอกครบ" ได้เพราะ field ยังไม่มีอยู่ตอนนั้น ไม่ใช่ความผิดใคร
 * ใช้เป็นจุดเริ่มนับ coverage ใน /reports/compliance กันตัวเลข "ยังไม่ครบ" พองจากอดีตที่นับไม่ได้จริง
 * (ตัดสินใจระหว่าง /grill-with-docs session 2569-08-29) */
export const WIPE_EVIDENCE_TRACKING_START = new Date("2026-08-29T00:00:00.000Z");
