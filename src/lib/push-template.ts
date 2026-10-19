import { POPUP_CATEGORY_KEYS, type PopupCategoryKey } from "@/lib/notify-popup";

/**
 * ข้อความแม่แบบของ Web Push (แจ้งเตือนนอกเว็บ) ต่อหมวด — ไฟล์นี้ต้องไม่มี "server-only"
 * (ใช้ทั้งฝั่ง client ที่หน้าตั้งค่า และฝั่ง server ตอนยิง push จริง) ตัวโหลด/บันทึกค่าที่แอดมินตั้งเอง
 * อยู่ที่ `src/lib/actions/push-template.ts` (server action) — ไฟล์นี้มีแค่รูปร่างข้อมูล + ค่าเริ่มต้น
 * + ฟังก์ชันแทนที่ placeholder ล้วน ๆ ไม่แตะ DB
 */
export type PushTemplate = { title: string; body: string };

/** placeholder ที่ใช้แทนค่าได้ในข้อความ — ชุดเดียวกันทุกหมวด (ง่ายกว่าให้แต่ละหมวดมี placeholder ไม่เท่ากัน) */
export const PUSH_TEMPLATE_PLACEHOLDERS: { key: string; label: string }[] = [
  { key: "requestNo", label: "เลขที่คำร้อง/งาน" },
  { key: "name", label: "ชื่อผู้แจ้ง/ผู้ขอ" },
  { key: "detail", label: "รายละเอียดโดยย่อ" },
];

export const DEFAULT_PUSH_TEMPLATES: Record<PopupCategoryKey, PushTemplate> = {
  pendingRequests: { title: "🎫 คำร้องแจ้งปัญหา IT ใหม่ {requestNo}", body: "{name} · {detail}" },
  hisPendingRequests: { title: "🏥 คำร้องระบบ HIS ใหม่ {requestNo}", body: "{name} · {detail}" },
  crmPendingRequests: { title: "📇 คำร้องระบบ CRM ใหม่ {requestNo}", body: "{name} · {detail}" },
  facilityPendingRequests: { title: "🏢 คำร้องระบบ รปภ/แม่บ้าน/ยานพาหนะ ใหม่ {requestNo}", body: "{name} · {detail}" },
  designPendingRequests: { title: "🎨 งานกราฟิกใหม่ {requestNo}", body: "{name} · {detail}" },
};

/** ตัวอย่างค่าไว้แสดง preview ในหน้าตั้งค่า — ไม่ใช่ข้อมูลจริง */
export const PUSH_TEMPLATE_SAMPLE_VARS: Record<string, string> = {
  requestNo: "RQ-20260914-0001",
  name: "สมชาย ใจดี",
  detail: "คอมเปิดไม่ติด ไฟไม่เข้าเลย",
};

/** แทนที่ {key} ด้วยค่าจริง — key ที่ไม่รู้จักกลายเป็นค่าว่าง (ไม่ทิ้ง {key} ค้างให้ผู้ใช้ปลายทางเห็น) */
export function renderPushTemplate(tpl: PushTemplate, vars: Record<string, string>): { title: string; body: string } {
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");
  return { title: fill(tpl.title).trim().slice(0, 120), body: fill(tpl.body).trim().slice(0, 300) };
}

export function isValidPushTemplateCategory(v: string): v is PopupCategoryKey {
  return (POPUP_CATEGORY_KEYS as readonly string[]).includes(v);
}
