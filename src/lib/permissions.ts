
/**
 * RBAC ราย action (domain-level capabilities)
 * - มีแถวใน RoleCapability = อนุญาต · DEFAULT_ROLE_CAPS ใช้เป็นค่าตั้งต้นของบทบาทระบบ (seed/เทสต์)
 * - admin ได้ทุก capability เสมอ (กันล็อกตัวเอง)
 */
/** โมดูลที่แตกสิทธิ์เป็น ดู/เพิ่ม/แก้ไข/ลบ (ADR 0021 เฟส 2) — รูปแบบ `module:action` */
export const CAP_MODULES = [
  "asset", "stock", "repair", "pm", "procurement", "budget", "contract", "software", "network", "agent",
  "masterdata", "kb", "performance", "kpi", "design", "idea", "rca", "access", "pricecompare", "pdpa", "change", "signage",
] as const;
export type CapModule = (typeof CAP_MODULES)[number];
export type CapAction = "view" | "create" | "update" | "delete";
export const CAP_ACTIONS: CapAction[] = ["view", "create", "update", "delete"];

export type Capability =
  | `${CapModule}:${CapAction}`
  | "repair:approve"
  | "secret:reveal"
  | "import:run"
  | "masterdata:manage"
  | "users:manage"
  | "backup:manage"
  | "sessions:manage"
  | "budget:approve"
  | "alert:ack"
  | "kpi:admin"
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

const SPECIAL_CAPABILITIES: { key: Capability; label: string; category: CapabilityCategory; adminDefault?: boolean }[] = [
  { key: "asset:delete", label: "ลบอุปกรณ์ที่คีย์ผิด/ซ้ำ (กู้คืนได้ที่ถังขยะ)", category: "asset_ops", adminDefault: true },
  { key: "repair:approve", label: "อนุมัติใบซ่อมที่ค่าใช้จ่ายเกินวงเงิน", category: "repair_maintenance", adminDefault: true },
  { key: "budget:approve", label: "อนุมัติเอกสารงบประมาณ", category: "procurement_budget", adminDefault: true },
  // แยกจาก agent:write โดยตั้งใจ — เดิมทุกคนที่ login เห็นข้อมูลละเอียดอ่อนของ Agent Computers ได้หมด
  // (IP, local admin, autostart, license key) แค่เพราะ login ผ่าน ไม่ได้เช็ค capability เฉพาะเลย
  // ไม่ตั้ง adminDefault — ให้ staff มีสิทธิ์นี้ต่อเนื่องเหมือนพฤติกรรมเดิม (เท่ากับ agent:write) เปลี่ยนแค่
  // role viewer ที่จะไม่เห็นหน้านี้อีกต่อไปจนกว่าจะให้สิทธิ์เพิ่มเอง
  { key: "secret:reveal", label: "เปิดดูรหัสลับ (Windows key/AnyDesk/รหัสอุปกรณ์)", category: "sensitive" },
  { key: "import:run", label: "นำเข้าข้อมูลจาก Excel", category: "sensitive" },
  { key: "masterdata:manage", label: "รวมพนักงาน/แผนกซ้ำ", category: "masterdata_system", adminDefault: true },
  { key: "users:manage", label: "จัดการผู้ใช้และสิทธิ์", category: "masterdata_system", adminDefault: true },
  { key: "backup:manage", label: "สำรอง/กู้คืนฐานข้อมูล", category: "masterdata_system", adminDefault: true },
  { key: "sessions:manage", label: "จัดการเซสชันผู้ใช้", category: "masterdata_system", adminDefault: true },
  // แยกจาก asset:write โดยตั้งใจ — การปิดเตือนคนละอำนาจกับการแก้ทรัพย์สิน
  // และหลายหมวด (สัญญา/สต๊อก/ใบซ่อม/PM) ไม่ได้ผูกกับ asset เลย
  { key: "alert:ack", label: "รับทราบ/พักการแจ้งเตือน", category: "kb_alert" },
  // แยก write กับ admin โดยตั้งใจ — การกรอกตัวเลขรายเดือนเป็นงานประจำ แต่การแก้นิยาม/เป้าหมาย
  // และการปลดล็อกรอบที่ส่งรายงานไปแล้ว เป็นการแก้บันทึก ISO ที่ต้องตามรอยได้ว่าใครทำ
  { key: "kpi:admin", label: "ตั้งค่านิยาม/เป้าหมาย KPI · ล็อก-ปลดล็อกรอบรายงาน · วันหยุดองค์กร", category: "kb_alert", adminDefault: true },
  // ไม่ตั้ง adminDefault — staff (โปรแกรมเมอร์/กราฟิก) ต้องจัดการงานสั่งทำของตัวเองได้เหมือน repair:write
  // ไม่ตั้ง adminDefault — เจตนาให้ staff ทุกคนไล่พิจารณาไอเดียได้ (T-B: "เจ้าของคลัง = staff ทุกคน")
  // ไม่ตั้ง adminDefault — staff ทุกคนเปิดเรื่อง/แก้ผลวิเคราะห์/ทำมาตรการได้ · ปิดเรื่องได้เฉพาะแอดมิน (บังคับใน assessCaseTransition)
  // ⚠️ เปราะบางเท่า design:write/idea:write — role_permissions ว่างอยู่ตอนนี้ staff จึงได้อัตโนมัติ ถ้าแอดมินกดบันทึกหน้าสิทธิ์
  // ก่อนมีใครใช้ rca:write แถวจะเลิกว่างและ staff จะไม่ได้สิทธิ์นี้โดยอัตโนมัติอีก (ดูคำเตือนในหน้า /settings/permissions)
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

/**
 * โมดูลละ 4 สิทธิ์ (ดู/เพิ่ม/แก้ไข/ลบ) สร้างจากตารางนี้ที่เดียว — คำอธิบายขอบเขตของโมดูลอยู่ใน label
 * adminOnlyWrite = เพิ่ม/แก้/ลบ เป็นสิทธิ์ผู้ดูแลโดยปริยาย (staff ไม่ได้อัตโนมัติ) · viewDefault=false = ไม่เปิด "ดู" ให้ viewer โดยปริยาย
 * ⚠️ asset:delete เป็นสิทธิ์เดิม (ลบอุปกรณ์ทั้งชิ้น, adminDefault) จึงไม่สร้างซ้ำ · การลบรายการลูก (รูป/เอกสาร/ชิ้นส่วน) นับเป็น asset:update
 */
const MODULE_DEFS: { key: CapModule; label: string; category: CapabilityCategory; adminOnlyWrite?: boolean; viewerCanView?: boolean; skip?: CapAction[] }[] = [
  { key: "asset", label: "อุปกรณ์ (ทะเบียน/เบิก-คืน/สถานะ/รูป-เอกสาร/ยืม-คืน/ตรวจนับ)", category: "asset_ops", skip: ["delete"] },
  { key: "stock", label: "คลังวัสดุสิ้นเปลือง", category: "asset_ops" },
  { key: "repair", label: "ใบซ่อม/เคลม/คำร้องแจ้งซ่อม/ช่างเข้าซ่อมบำรุง", category: "repair_maintenance" },
  { key: "pm", label: "แผน PM", category: "repair_maintenance" },
  { key: "procurement", label: "คำขอเบิกอุปกรณ์ (รับคำขอ/จ่ายอุปกรณ์)", category: "procurement_budget" },
  { key: "budget", label: "งบประมาณ IT (วางแผน/เบิกจ่าย/โครงการ)", category: "procurement_budget", viewerCanView: false },
  { key: "contract", label: "สัญญาบริการ/MA", category: "procurement_budget" },
  { key: "software", label: "ซอฟต์แวร์/License key", category: "software_network" },
  { key: "network", label: "แปลน/สาขา/เครือข่าย/แร็ค/ทะเบียนโทรศัพท์-SIM", category: "software_network" },
  // แยกจากเดิม agent:read/agent:write โดยตั้งใจ — ข้อมูลละเอียดอ่อน (IP, local admin, autostart, license key) จึงไม่เปิด "ดู" ให้ viewer โดยปริยาย
  { key: "agent", label: "Agent Computers (blacklist/EDR/ผูกเครื่อง)", category: "software_network", viewerCanView: false },
  { key: "masterdata", label: "พนักงาน/แผนก/ผู้ขาย/ตั้งค่าบริการ", category: "masterdata_system" },
  { key: "kb", label: "คลังความรู้ (KEDB)", category: "kb_alert" },
  { key: "performance", label: "IT Performance Board (คะแนนทักษะ/วันลา/คลิปโปรไฟล์)", category: "kb_alert", adminOnlyWrite: true, viewerCanView: false },
  { key: "kpi", label: "KPI รายงวด + เหตุขัดข้องระบบ (การแก้นิยาม/ล็อกรอบใช้ kpi:admin)", category: "kb_alert" },
  { key: "design", label: "งานสั่งทำกราฟิก (รับงาน/อัปเดตสถานะ/หยุด-ต่อนาฬิกา)", category: "kb_alert", viewerCanView: false },
  { key: "idea", label: "ไอเดียปรับปรุงพัฒนาระบบ (พิจารณา/เผยแพร่/ยกเป็นโครงการ)", category: "kb_alert", viewerCanView: false },
  { key: "rca", label: "RCA + CAPA (เปิดเรื่อง/วิเคราะห์/มาตรการ — ปิดเรื่องได้เฉพาะแอดมิน)", category: "kb_alert", viewerCanView: false },
  { key: "access", label: "คำขอสิทธิ์ใช้งานระบบ (รับคำขอ/ออกลิงก์อนุมัติ)", category: "access" },
  // เครื่องมือ IT: เปรียบเทียบราคา — ผู้บริหารรับเป็นใบพิมพ์ ไม่ได้เข้าเครื่องมือเอง จึงไม่เปิด "ดู" ให้ viewer โดยปริยาย
  { key: "pricecompare", label: "เครื่องมือเปรียบเทียบราคา (ใบเสนอราคาหลายร้าน/คะแนน/ใบพิมพ์)", category: "procurement_budget", viewerCanView: false },
  // ทะเบียน PDPA — ข้อมูลอ่อนไหว (คำขอเจ้าของข้อมูล/เหตุละเมิด): staff ดูได้ เพิ่ม/แก้/ลบ เป็นของผู้ดูแล · viewer ไม่เห็น
  // การเปลี่ยนแปลงระบบ — staff ขอ/ลงมือ/บันทึกผล · การอนุมัติไม่ใช่สิทธิ์ของบทบาท ผูกกับตัวผู้อนุมัติตามสาย (lib/changes.ts) · ลบได้เฉพาะใบร่าง
  { key: "change", label: "การเปลี่ยนแปลงระบบ (ขอ/ลงมือ/บันทึกผล — อนุมัติได้เฉพาะผู้อนุมัติตามสาย)", category: "software_network" },
  // จอประชาสัมพันธ์ (Digital Signage) — staff จัดการสื่อ/จอได้ครบ · viewer ดูได้อย่างเดียว
  { key: "signage", label: "จอประชาสัมพันธ์ (จอ/สื่อ/ตารางเปิด-ปิด/เปลี่ยนเนื้อหาชั่วคราว)", category: "software_network" },
  { key: "pdpa", label: "ทะเบียน PDPA (กิจกรรมการประมวลผล/คำขอเจ้าของข้อมูล/เหตุละเมิด)", category: "sensitive", adminOnlyWrite: true, viewerCanView: false },
];
const ACTION_LABEL: Record<CapAction, string> = { view: "ดู", create: "เพิ่ม", update: "แก้ไข", delete: "ลบ" };

export const MODULE_CAPABILITIES: { key: Capability; label: string; category: CapabilityCategory; adminDefault?: boolean }[] =
  MODULE_DEFS.flatMap((m) =>
    CAP_ACTIONS.filter((a) => !m.skip?.includes(a)).map((a) => ({
      key: `${m.key}:${a}` as Capability,
      label: `${m.label} — ${ACTION_LABEL[a]}`,
      category: m.category,
      ...(m.adminOnlyWrite && a !== "view" ? { adminDefault: true } : {}),
    })),
  );

/** โมดูลที่ "ดู" เปิดให้ viewer โดยปริยาย (ทุกโมดูลยกเว้นที่ระบุ viewerCanView=false) */
export const VIEWER_DEFAULT_VIEW_CAPS: Capability[] = MODULE_DEFS.filter((m) => m.viewerCanView !== false).map((m) => `${m.key}:view` as Capability);

export const CAPABILITIES = [...MODULE_CAPABILITIES, ...SPECIAL_CAPABILITIES];
export const ALL_CAPS: Capability[] = CAPABILITIES.map((c) => c.key);

/** ค่าเริ่มต้น = พฤติกรรมเดิม (admin ทั้งหมด · staff งาน write ทั่วไป · viewer อ่านอย่างเดียว) */
export const DEFAULT_ROLE_CAPS: Record<"admin" | "staff" | "viewer", Capability[]> = {
  admin: ALL_CAPS,
  staff: CAPABILITIES.filter((c) => !c.adminDefault).map((c) => c.key),
  viewer: VIEWER_DEFAULT_VIEW_CAPS,
};
