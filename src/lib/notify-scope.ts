/**
 * "แจ้งเตือนรายคน" — หมวดงานที่กระดิ่ง จุดแดงที่เมนู และป๊อปอัปของแต่ละคนนับ (ผู้ใช้ขอ 2569-10-09)
 * ตั้งได้ที่ /settings/notify-scope (แอดมินตั้งให้ทุกคน) และ /profile (เจ้าตัวตั้งของตัวเอง)
 *
 * ไฟล์นี้เป็นแหล่งเดียวของ "หมวดไหนอยู่กลุ่มไหน" และต้องไม่มี "server-only" — ใช้ทั้งฝั่ง client และ server
 * หน้า /alerts, /today และสรุปประจำวันใน Discord ไม่ถูกกรอง: ทุกคนยังเปิดดูครบทุกหมวดได้เสมอ
 */
import type { PopupCategoryKey } from "@/lib/notify-popup";

export const BELL_SCOPE_KEYS = ["it", "his", "crm", "facility", "design", "access", "repair", "stock", "nas", "expiry", "pdpa", "signage", "monitor", "backlog"] as const;
export type BellScopeKey = (typeof BELL_SCOPE_KEYS)[number];

export function isBellScopeKey(v: string): v is BellScopeKey {
  return (BELL_SCOPE_KEYS as readonly string[]).includes(v);
}

/** menus = ชื่อเมนูข้างที่ขึ้นจุดแดงจากกลุ่มนี้ (ใช้แสดงตัวอย่างในหน้าตั้งค่าเท่านั้น) */
export const BELL_SCOPE_META: { key: BellScopeKey; title: string; desc: string; menus: string[] }[] = [
  { key: "it", title: "คำร้อง IT", desc: "คำร้องใหม่รอรับเข้า", menus: ["คำร้อง IT"] },
  { key: "his", title: "คำร้องระบบ HIS", desc: "คำร้อง HIS ใหม่รอรับเข้า", menus: ["HIS"] },
  { key: "crm", title: "คำร้องระบบ CRM", desc: "คำร้อง CRM ใหม่รอรับเข้า", menus: ["CRM"] },
  { key: "facility", title: "คำร้องระบบ รปภ/แม่บ้าน/ยานพาหนะ", desc: "คำร้องระบบ รปภ/แม่บ้าน/ยานพาหนะ ใหม่รอรับเข้า", menus: ["รปภ/แม่บ้าน/ยานพาหนะ"] },
  { key: "design", title: "งานกราฟิก", desc: "งานรอรับ · งานเลยกำหนดส่ง", menus: ["งานกราฟิก"] },
  { key: "access", title: "คำขอสิทธิ์", desc: "คำขอสิทธิ์ใช้ระบบรออนุมัติ", menus: ["คำขอสิทธิ์"] },
  { key: "repair", title: "ใบซ่อมและ PM", desc: "ส่งซ่อมเกินกำหนดคืน/ครบวันนี้ · PM เกินกำหนด/ครบวันนี้", menus: [] },
  { key: "stock", title: "คลัง เบิก ยืม", desc: "ของสิ้นเปลืองหมด · คำขอเบิก/ยืมรอตรวจ · ยืมเกินกำหนดคืน", menus: ["คำขอเบิก", "ยืม-คืน"] },
  { key: "nas", title: "NAS", desc: "ดิสก์หรือ RAID ผิดปกติ · ขาดการติดต่อ · พื้นที่เหลือน้อย", menus: [] },
  { key: "expiry", title: "ใกล้หมดอายุ", desc: "ประกัน · SIM · แบต UPS · ลิขสิทธิ์ · สัญญา ที่เหลือไม่เกิน 30 วัน", menus: [] },
  { key: "pdpa", title: "PDPA", desc: "เหตุละเมิดยังไม่แจ้ง สคส. · คำขอเจ้าของข้อมูลใกล้ครบ 30 วัน", menus: ["ทะเบียน PDPA"] },
  { key: "signage", title: "จอประชาสัมพันธ์", desc: "จอหลุดในเวลาเปิด · ควรใช้กล่อง Android", menus: [] },
  { key: "monitor", title: "บริการล่ม", desc: "HIS · CRM · เว็บไซต์ที่เฝ้าดู ล่มติดกันเกิน 10 นาที", menus: ["เฝ้าระวังบริการ"] },
  { key: "backlog", title: "กองงานสะสม", desc: "ตามหาตัวไม่เจอ · ประกันหมดแล้ว · ของใกล้หมด (ไม่บวกเลขแดง)", menus: [] },
];

/** key ของกลุ่มใน popover กระดิ่ง (getAlertSummary) → กลุ่มงาน · key ที่ไม่อยู่ในนี้แสดงให้ทุกคน (กันกลุ่มใหม่หายเงียบ) */
export const BELL_GROUP_SCOPE: Record<string, BellScopeKey> = {
  requests: "it", hisRequests: "his", crmRequests: "crm", facilityRequests: "facility", accessRequests: "access",
  designPending: "design", designOverdue: "design",
  repair: "repair", repairToday: "repair", pm: "repair", pmToday: "repair",
  loan: "stock", outofstock: "stock",
  nasDegraded: "nas", nasOffline: "nas", nasLowSpace: "nas",
  expirySoon: "expiry",
  pdpaBreach: "pdpa", pdpaRequest: "pdpa",
  screenOffline: "signage",
  serviceDown: "monitor",
  noowner: "backlog", warrantyExpired: "backlog", lowstock: "backlog", expiryLater: "backlog", resignedHolding: "backlog", restoreDrillDue: "backlog", onboardingNotReady: "backlog",
};

/** href ของจุดแดงที่เมนูข้าง (menuDots ใน getAlertPulse) → กลุ่มงาน */
export const MENU_DOT_SCOPE: Record<string, BellScopeKey> = {
  "/repairs/requests": "it", "/his": "his", "/crm": "crm", "/facility": "facility", "/design": "design",
  "/access-requests": "access", "/procurement": "stock", "/loans": "stock",
  "/pdpa": "pdpa",
  "/network/monitor": "monitor",
};

export const POPUP_CATEGORY_SCOPE: Record<PopupCategoryKey, BellScopeKey> = {
  pendingRequests: "it", hisPendingRequests: "his", crmPendingRequests: "crm", facilityPendingRequests: "facility", designPendingRequests: "design",
};

/**
 * กลุ่มงานที่มีผลจริงของผู้ใช้คนหนึ่ง
 * - ผู้ดูแลระบบเห็นทุกกลุ่มเสมอ ปิดไม่ได้ (กันกลุ่มที่ไม่มีใครเลือกแล้วไม่มีใครเห็น)
 * - คนที่ยังไม่เคยถูกตั้ง (scoped=false) เห็นทุกกลุ่ม
 */
export function resolveBellScope(input: { isSystemAdmin: boolean; scoped: boolean; keys: readonly string[] }): Set<BellScopeKey> {
  if (input.isSystemAdmin || !input.scoped) return new Set(BELL_SCOPE_KEYS);
  return new Set(input.keys.filter(isBellScopeKey));
}

/** ค่าที่จะเขียนลง NotifyState — เลือกครบทุกกลุ่ม = ไม่จำกัด (กลุ่มที่เพิ่มในอนาคตจะเห็นเองด้วย) */
export function toStoredBellScope(keys: readonly string[]): { bellScope: BellScopeKey[]; bellScoped: boolean } {
  const clean = BELL_SCOPE_KEYS.filter((k) => keys.includes(k));
  const all = clean.length === BELL_SCOPE_KEYS.length;
  return { bellScope: all ? [] : clean, bellScoped: !all };
}

export function bellScopeLabel(keys: readonly BellScopeKey[]): string {
  if (keys.length === BELL_SCOPE_KEYS.length) return "ทุกหมวด";
  if (keys.length === 0) return "ไม่มีหมวดใด";
  return BELL_SCOPE_META.filter((m) => keys.includes(m.key)).map((m) => m.title).join(", ");
}
