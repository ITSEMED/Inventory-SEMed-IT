/**
 * รายชื่อ "หมวดคำร้องใหม่" ที่เปิดป๊อปอัปกลางจอ + Web Push ได้ — ไฟล์นี้ต้องไม่มี "server-only"
 * (ใช้ทั้งฝั่ง client เช่นการ์ดตั้งค่าที่ /profile และฝั่ง server เช่น route handler ที่ยิง push)
 *
 * ตั้งใจจำกัดแค่ 4 หมวด "คำร้อง/งานใหม่รอรับเข้า" ตามที่ผู้ใช้ยืนยัน (2569-09-14) — ไม่รวมหมวดนับถอยหลัง
 * (ประกัน/แบต/SIM) หรือกองงานสะสม (ประกันหมดแล้ว) เพราะสิ่งเหล่านั้นไม่ใช่ "เหตุการณ์ใหม่" ที่ควรเด้งเตือน
 * ทันที ยังคงเห็นได้ตามปกติที่กระดิ่ง/หน้า /alerts
 */
export const POPUP_CATEGORY_KEYS = [
  "pendingRequests",
  "hisPendingRequests",
  "crmPendingRequests",
  "designPendingRequests",
] as const;

export type PopupCategoryKey = (typeof POPUP_CATEGORY_KEYS)[number];

export function isPopupCategoryKey(v: string): v is PopupCategoryKey {
  return (POPUP_CATEGORY_KEYS as readonly string[]).includes(v);
}

export const POPUP_CATEGORY_META: Record<PopupCategoryKey, { label: string; href: string; emoji: string }> = {
  pendingRequests: { label: "คำร้องแจ้งปัญหา IT ใหม่", href: "/repairs/requests", emoji: "🎫" },
  hisPendingRequests: { label: "คำร้องระบบ HIS ใหม่", href: "/his", emoji: "🏥" },
  crmPendingRequests: { label: "คำร้องระบบ CRM ใหม่", href: "/crm", emoji: "📇" },
  designPendingRequests: { label: "งานกราฟิกใหม่", href: "/design", emoji: "🎨" },
};

/** RequestStream.code → หมวดป๊อปอัปที่ตรงกัน — ใช้ตอน report-issue/route.ts รับคำร้องใหม่เข้ามา */
export const STREAM_CODE_TO_POPUP_CATEGORY: Record<string, PopupCategoryKey> = {
  it_support: "pendingRequests",
  his: "hisPendingRequests",
  crm: "crmPendingRequests",
};
