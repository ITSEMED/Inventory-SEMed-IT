import type { UserRole } from "@prisma/client";

/**
 * RBAC ราย action (domain-level capabilities)
 * - มีแถวใน RolePermission = อนุญาต · ถ้า role ยังไม่ตั้งค่าเลย → ใช้ DEFAULT_ROLE_CAPS (พฤติกรรมเดิม)
 * - admin ได้ทุก capability เสมอ (กันล็อกตัวเอง)
 */
export type Capability =
  | "asset:write"
  | "asset:delete"
  | "stock:write"
  | "repair:write"
  | "repair:approve"
  | "procurement:write"
  | "pm:write"
  | "software:write"
  | "network:write"
  | "secret:reveal"
  | "import:run"
  | "masterdata:write"
  | "masterdata:manage"
  | "users:manage"
  | "backup:manage"
  | "sessions:manage"
  | "budget:write"
  | "budget:approve"
  | "contract:write"
  | "kb:write"
  | "agent:read"
  | "agent:write"
  | "performance:write"
  | "alert:ack"
  | "access:write"
  | "access:approve:it"
  | "access:approve:hr"
  | "access:provision"
  | "access:password:reveal"
  | "access:template";

export const CAPABILITIES: { key: Capability; label: string; adminDefault?: boolean }[] = [
  { key: "asset:write", label: "จัดการอุปกรณ์ (เพิ่ม/แก้/เบิก/คืน/สถานะ/รูป/เอกสาร)" },
  { key: "asset:delete", label: "ลบอุปกรณ์ที่คีย์ผิด/ซ้ำ (กู้คืนได้ที่ถังขยะ)", adminDefault: true },
  { key: "stock:write", label: "จัดการคลังวัสดุสิ้นเปลือง" },
  { key: "repair:write", label: "จัดการใบซ่อม/เคลม/คำร้องแจ้งซ่อม" },
  { key: "repair:approve", label: "อนุมัติใบซ่อมที่ค่าใช้จ่ายเกินวงเงิน", adminDefault: true },
  { key: "procurement:write", label: "จัดการคำขอเบิกอุปกรณ์ (รับคำขอ/จ่ายอุปกรณ์)" },
  { key: "pm:write", label: "จัดการแผน PM" },
  { key: "software:write", label: "จัดการซอฟต์แวร์/License key" },
  { key: "network:write", label: "จัดการแปลน/สาขา/เครือข่าย" },
  { key: "secret:reveal", label: "เปิดดูรหัสลับ (Windows key/AnyDesk/รหัสอุปกรณ์)" },
  { key: "import:run", label: "นำเข้าข้อมูลจาก Excel" },
  { key: "masterdata:write", label: "จัดการพนักงาน/แผนก/ผู้ขาย" },
  { key: "masterdata:manage", label: "รวมพนักงาน/แผนกซ้ำ", adminDefault: true },
  { key: "users:manage", label: "จัดการผู้ใช้และสิทธิ์", adminDefault: true },
  { key: "backup:manage", label: "สำรอง/กู้คืนฐานข้อมูล", adminDefault: true },
  { key: "sessions:manage", label: "จัดการเซสชันผู้ใช้", adminDefault: true },
  { key: "budget:write", label: "จัดการงบประมาณ IT (วางแผน/เบิกจ่าย/โครงการ)" },
  { key: "budget:approve", label: "อนุมัติเอกสารงบประมาณ", adminDefault: true },
  { key: "contract:write", label: "จัดการสัญญาบริการ/MA" },
  { key: "kb:write", label: "จัดการคลังความรู้ (KEDB)" },
  // แยกจาก agent:write โดยตั้งใจ — เดิมทุกคนที่ login เห็นข้อมูลละเอียดอ่อนของ Agent Computers ได้หมด
  // (IP, local admin, autostart, license key) แค่เพราะ login ผ่าน ไม่ได้เช็ค capability เฉพาะเลย
  // ไม่ตั้ง adminDefault — ให้ staff มีสิทธิ์นี้ต่อเนื่องเหมือนพฤติกรรมเดิม (เท่ากับ agent:write) เปลี่ยนแค่
  // role viewer ที่จะไม่เห็นหน้านี้อีกต่อไปจนกว่าจะให้สิทธิ์เพิ่มเอง
  { key: "agent:read", label: "ดูข้อมูล Agent Computers (รายเครื่อง/ภาพรวม/ประวัติการเปลี่ยนแปลง)" },
  { key: "agent:write", label: "จัดการ Agent Computers (blacklist/EDR settings)" },
  { key: "performance:write", label: "แก้ไข IT Performance Board (คะแนนทักษะ/วันลา/คลิปโปรไฟล์)", adminDefault: true },
  // แยกจาก asset:write โดยตั้งใจ — การปิดเตือนคนละอำนาจกับการแก้ทรัพย์สิน
  // และหลายหมวด (สัญญา/สต๊อก/ใบซ่อม/PM) ไม่ได้ผูกกับ asset เลย
  { key: "alert:ack", label: "รับทราบ/พักการแจ้งเตือน" },
  { key: "access:write", label: "จัดการคำขอสิทธิ์ใช้งานระบบ (รับคำขอ/ออกลิงก์อนุมัติ)" },
  // แยก :it กับ :hr โดยตั้งใจ — กระดาษ FM-IT-01/FM-IT-10 มีสองช่องตรวจสอบอิสระ ถ้ารวมเป็น cap
  // เดียวคน IT คนเดียวเซ็นได้ทั้งสองช่อง ซึ่งคือสิ่งที่ฟอร์มนี้มีไว้เพื่อป้องกันพอดี
  { key: "access:approve:it", label: "ลงนามอนุมัติสิทธิ์ในนามแผนกเทคโนโลยีสารสนเทศ", adminDefault: true },
  { key: "access:approve:hr", label: "ลงนามอนุมัติสิทธิ์ในนามแผนกทรัพยากรบุคคลและธุรการ", adminDefault: true },
  { key: "access:provision", label: "เปิด/ปิดสิทธิ์จริง (M365 · ZKTeco · NAS) และแจ้งผล" },
  // แยกจาก secret:reveal เดิมโดยตั้งใจ — HR ต้องเซ็นฟอร์มได้ แต่ต้องไม่พลอยอ่าน Windows key/AnyDesk
  // ของทั้งทะเบียนอุปกรณ์ได้
  // 2569-08-23: ระบบเลิกเก็บรหัสผ่านของผู้ใช้แล้ว (IT สร้างบัญชีใน M365 เองแล้วส่งรหัสให้เจ้าตัวทางอื่น)
  // สิทธิ์นี้จึงเหลือคุมแค่การเปิดดูเลขบัตรประชาชนเต็ม — คงชื่อคีย์เดิมไว้เพราะมีแถวใน RolePermission
  // อ้างอยู่แล้ว การเปลี่ยนชื่อคีย์จะทำให้สิทธิ์ที่ตั้งไว้ของทุก role หลุดเงียบ ๆ
  { key: "access:password:reveal", label: "เปิดดูเลขบัตรประชาชนเต็มในคำขอสิทธิ์ใช้งานระบบ", adminDefault: true },
  { key: "access:template", label: "ตั้งค่าสายอนุมัติ/ระบบที่ขอได้/เช็คลิสต์งาน IT ของคำขอสิทธิ์", adminDefault: true },
];

export const ALL_CAPS: Capability[] = CAPABILITIES.map((c) => c.key);

/** ค่าเริ่มต้น = พฤติกรรมเดิม (admin ทั้งหมด · staff งาน write ทั่วไป · viewer อ่านอย่างเดียว) */
export const DEFAULT_ROLE_CAPS: Record<UserRole, Capability[]> = {
  admin: ALL_CAPS,
  staff: CAPABILITIES.filter((c) => !c.adminDefault).map((c) => c.key),
  viewer: [],
};
