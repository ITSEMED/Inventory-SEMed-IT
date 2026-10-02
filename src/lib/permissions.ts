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
  | "kpi:write"
  | "kpi:admin"
  | "design:write"
  | "idea:write"
  | "rca:write"
  | "access:write"
  | "access:approve:it"
  | "access:approve:hr"
  | "access:provision"
  | "access:password:reveal"
  | "access:template"
  | "access:audit";

/** จัดกลุ่ม 30 capability ให้สแกนง่ายขึ้นในหน้า /settings/permissions (เดิม flat list เดียวยาวมาก — ดูรีวิว UX 2569-08-28) */
export type CapabilityCategory =
  | "asset_ops" | "repair_maintenance" | "procurement_budget" | "software_network"
  | "sensitive" | "masterdata_system" | "kb_alert" | "access";

export const CAPABILITY_CATEGORY_ORDER: CapabilityCategory[] = [
  "asset_ops", "repair_maintenance", "procurement_budget", "software_network",
  "sensitive", "masterdata_system", "kb_alert", "access",
];

export const CAPABILITY_CATEGORY_LABEL: Record<CapabilityCategory, string> = {
  asset_ops: "ทรัพย์สินและสต็อก",
  repair_maintenance: "ซ่อมและบำรุงรักษา",
  procurement_budget: "จัดซื้อ งบประมาณ และสัญญา",
  software_network: "ซอฟต์แวร์ เครือข่าย และ Agent",
  sensitive: "ข้อมูลอ่อนไหว",
  masterdata_system: "ข้อมูลหลัก ผู้ใช้ และระบบ",
  kb_alert: "คลังความรู้และแจ้งเตือน",
  access: "สิทธิ์ใช้งานระบบ (Access Request)",
};

export const CAPABILITIES: { key: Capability; label: string; category: CapabilityCategory; adminDefault?: boolean }[] = [
  { key: "asset:write", label: "จัดการอุปกรณ์ (เพิ่ม/แก้/เบิก/คืน/สถานะ/รูป/เอกสาร)", category: "asset_ops" },
  { key: "asset:delete", label: "ลบอุปกรณ์ที่คีย์ผิด/ซ้ำ (กู้คืนได้ที่ถังขยะ)", category: "asset_ops", adminDefault: true },
  { key: "stock:write", label: "จัดการคลังวัสดุสิ้นเปลือง", category: "asset_ops" },
  { key: "repair:write", label: "จัดการใบซ่อม/เคลม/คำร้องแจ้งซ่อม", category: "repair_maintenance" },
  { key: "repair:approve", label: "อนุมัติใบซ่อมที่ค่าใช้จ่ายเกินวงเงิน", category: "repair_maintenance", adminDefault: true },
  { key: "pm:write", label: "จัดการแผน PM", category: "repair_maintenance" },
  { key: "procurement:write", label: "จัดการคำขอเบิกอุปกรณ์ (รับคำขอ/จ่ายอุปกรณ์)", category: "procurement_budget" },
  { key: "budget:write", label: "จัดการงบประมาณ IT (วางแผน/เบิกจ่าย/โครงการ)", category: "procurement_budget" },
  { key: "budget:approve", label: "อนุมัติเอกสารงบประมาณ", category: "procurement_budget", adminDefault: true },
  { key: "contract:write", label: "จัดการสัญญาบริการ/MA", category: "procurement_budget" },
  { key: "software:write", label: "จัดการซอฟต์แวร์/License key", category: "software_network" },
  { key: "network:write", label: "จัดการแปลน/สาขา/เครือข่าย", category: "software_network" },
  // แยกจาก agent:write โดยตั้งใจ — เดิมทุกคนที่ login เห็นข้อมูลละเอียดอ่อนของ Agent Computers ได้หมด
  // (IP, local admin, autostart, license key) แค่เพราะ login ผ่าน ไม่ได้เช็ค capability เฉพาะเลย
  // ไม่ตั้ง adminDefault — ให้ staff มีสิทธิ์นี้ต่อเนื่องเหมือนพฤติกรรมเดิม (เท่ากับ agent:write) เปลี่ยนแค่
  // role viewer ที่จะไม่เห็นหน้านี้อีกต่อไปจนกว่าจะให้สิทธิ์เพิ่มเอง
  { key: "agent:read", label: "ดูข้อมูล Agent Computers (รายเครื่อง/ภาพรวม/ประวัติการเปลี่ยนแปลง)", category: "software_network" },
  { key: "agent:write", label: "จัดการ Agent Computers (blacklist/EDR settings)", category: "software_network" },
  { key: "secret:reveal", label: "เปิดดูรหัสลับ (Windows key/AnyDesk/รหัสอุปกรณ์)", category: "sensitive" },
  { key: "import:run", label: "นำเข้าข้อมูลจาก Excel", category: "sensitive" },
  { key: "masterdata:write", label: "จัดการพนักงาน/แผนก/ผู้ขาย", category: "masterdata_system" },
  { key: "masterdata:manage", label: "รวมพนักงาน/แผนกซ้ำ", category: "masterdata_system", adminDefault: true },
  { key: "users:manage", label: "จัดการผู้ใช้และสิทธิ์", category: "masterdata_system", adminDefault: true },
  { key: "backup:manage", label: "สำรอง/กู้คืนฐานข้อมูล", category: "masterdata_system", adminDefault: true },
  { key: "sessions:manage", label: "จัดการเซสชันผู้ใช้", category: "masterdata_system", adminDefault: true },
  { key: "kb:write", label: "จัดการคลังความรู้ (KEDB)", category: "kb_alert" },
  { key: "performance:write", label: "แก้ไข IT Performance Board (คะแนนทักษะ/วันลา/คลิปโปรไฟล์)", category: "kb_alert", adminDefault: true },
  // แยกจาก asset:write โดยตั้งใจ — การปิดเตือนคนละอำนาจกับการแก้ทรัพย์สิน
  // และหลายหมวด (สัญญา/สต๊อก/ใบซ่อม/PM) ไม่ได้ผูกกับ asset เลย
  { key: "alert:ack", label: "รับทราบ/พักการแจ้งเตือน", category: "kb_alert" },
  // แยก write กับ admin โดยตั้งใจ — การกรอกตัวเลขรายเดือนเป็นงานประจำ แต่การแก้นิยาม/เป้าหมาย
  // และการปลดล็อกรอบที่ส่งรายงานไปแล้ว เป็นการแก้บันทึก ISO ที่ต้องตามรอยได้ว่าใครทำ
  { key: "kpi:write", label: "กรอกผล KPI รายงวด + บันทึกเหตุขัดข้องระบบ", category: "kb_alert" },
  { key: "kpi:admin", label: "ตั้งค่านิยาม/เป้าหมาย KPI · ล็อก-ปลดล็อกรอบรายงาน · วันหยุดองค์กร", category: "kb_alert", adminDefault: true },
  // ไม่ตั้ง adminDefault — staff (โปรแกรมเมอร์/กราฟิก) ต้องจัดการงานสั่งทำของตัวเองได้เหมือน repair:write
  { key: "design:write", label: "จัดการงานสั่งทำกราฟิก (รับงาน/อัปเดตสถานะ/หยุด-ต่อนาฬิกา)", category: "kb_alert" },
  // ไม่ตั้ง adminDefault — เจตนาให้ staff ทุกคนไล่พิจารณาไอเดียได้ (T-B: "เจ้าของคลัง = staff ทุกคน")
  { key: "idea:write", label: "จัดการไอเดียปรับปรุงพัฒนาระบบ (พิจารณา/เผยแพร่/ยกเป็นโครงการ)", category: "kb_alert" },
  // ไม่ตั้ง adminDefault — staff ทุกคนเปิดเรื่อง/แก้ผลวิเคราะห์/ทำมาตรการได้ · ปิดเรื่องได้เฉพาะแอดมิน (บังคับใน assessCaseTransition)
  // ⚠️ เปราะบางเท่า design:write/idea:write — role_permissions ว่างอยู่ตอนนี้ staff จึงได้อัตโนมัติ ถ้าแอดมินกดบันทึกหน้าสิทธิ์
  // ก่อนมีใครใช้ rca:write แถวจะเลิกว่างและ staff จะไม่ได้สิทธิ์นี้โดยอัตโนมัติอีก (ดูคำเตือนในหน้า /settings/permissions)
  { key: "rca:write", label: "จัดการ RCA + CAPA (เปิดเรื่อง/วิเคราะห์สาเหตุ/ทำและตรวจผลมาตรการ)", category: "kb_alert" },
  { key: "access:write", label: "จัดการคำขอสิทธิ์ใช้งานระบบ (รับคำขอ/ออกลิงก์อนุมัติ)", category: "access" },
  // แยก :it กับ :hr โดยตั้งใจ — กระดาษ FM-IT-01/FM-IT-10 มีสองช่องตรวจสอบอิสระ ถ้ารวมเป็น cap
  // เดียวคน IT คนเดียวเซ็นได้ทั้งสองช่อง ซึ่งคือสิ่งที่ฟอร์มนี้มีไว้เพื่อป้องกันพอดี
  { key: "access:approve:it", label: "ลงนามอนุมัติสิทธิ์ในนามแผนกเทคโนโลยีสารสนเทศ", category: "access", adminDefault: true },
  { key: "access:approve:hr", label: "ลงนามอนุมัติสิทธิ์ในนามแผนกทรัพยากรบุคคลและธุรการ", category: "access", adminDefault: true },
  { key: "access:provision", label: "เปิด/ปิดสิทธิ์จริง (M365 · ZKTeco · NAS) และแจ้งผล", category: "access" },
  // แยกจาก secret:reveal เดิมโดยตั้งใจ — HR ต้องเซ็นฟอร์มได้ แต่ต้องไม่พลอยอ่าน Windows key/AnyDesk
  // ของทั้งทะเบียนอุปกรณ์ได้
  // 2569-08-23: ระบบเลิกเก็บรหัสผ่านของผู้ใช้แล้ว (IT สร้างบัญชีใน M365 เองแล้วส่งรหัสให้เจ้าตัวทางอื่น)
  // สิทธิ์นี้จึงเหลือคุมแค่การเปิดดูเลขบัตรประชาชนเต็ม — คงชื่อคีย์เดิมไว้เพราะมีแถวใน RolePermission
  // อ้างอยู่แล้ว การเปลี่ยนชื่อคีย์จะทำให้สิทธิ์ที่ตั้งไว้ของทุก role หลุดเงียบ ๆ
  { key: "access:password:reveal", label: "เปิดดูเลขบัตรประชาชนเต็มในคำขอสิทธิ์ใช้งานระบบ", category: "access", adminDefault: true },
  { key: "access:template", label: "ตั้งค่าสายอนุมัติ/ระบบที่ขอได้/เช็คลิสต์งาน IT ของคำขอสิทธิ์", category: "access", adminDefault: true },
  { key: "access:audit", label: "ดูคำขอสิทธิ์ใช้งานระบบทั้งหมด + เปิด PDF ทุกคน (สำหรับตรวจสอบ/audit)", category: "access", adminDefault: true },
];

export const ALL_CAPS: Capability[] = CAPABILITIES.map((c) => c.key);

/** ค่าเริ่มต้น = พฤติกรรมเดิม (admin ทั้งหมด · staff งาน write ทั่วไป · viewer อ่านอย่างเดียว) */
export const DEFAULT_ROLE_CAPS: Record<UserRole, Capability[]> = {
  admin: ALL_CAPS,
  staff: CAPABILITIES.filter((c) => !c.adminDefault).map((c) => c.key),
  viewer: [],
};
