import type { IdeaStatus, IdeaSystemTag } from "@prisma/client";

/** ป้ายภาษาไทยของระบบที่ไอเดียเกี่ยวข้อง — แหล่งเดียว ใช้ทั้งฟอร์มเสนอ/คลังสาธารณะ/กระดานแอดมิน/
 *  หน้าติดตาม (เดิมแต่ละหน้าประกาศ `SYSTEM_LABEL` ของตัวเองซ้ำกัน ย้ายมารวมที่นี่) */
export const IDEA_SYSTEM_TAG_LABEL: Record<IdeaSystemTag, string> = { his: "HIS", crm: "CRM", other: "อื่น ๆ" };

/** ป้าย+โทนสีของสถานะไอเดีย — แหล่งเดียว ใช้ทั้งกระดาน/หน้ารายละเอียด/หน้าติดตามสาธารณะ (ตามกติกา
 *  STAT_TILE_ACCENTS/badge ของโปรเจกต์ ห้ามมีตารางสีคู่ขนาน) `badge` คือ variant ของ <Badge> ที่มีอยู่แล้ว
 *
 * 5 สถานะตามที่ปักไว้ที่ T-B: new → reviewing → parked | rejected | promoted
 * `parked` **ไม่ใช่สถานะจบ** — ไอเดียที่พักไว้ยังกลับมา reviewing ได้อีกเมื่อมีโอกาส/งบ
 */
export const IDEA_STATUS_META: Record<IdeaStatus, { label: string; badge: "default" | "active" | "spare" | "repair" | "cancelled" | "destructive" }> = {
  new: { label: "ใหม่", badge: "spare" },
  reviewing: { label: "กำลังพิจารณา", badge: "active" },
  // "cancelled" (เทาเส้นประ) สื่อว่าจบแล้ว — parked ไม่ใช่สถานะจบ (ดูหมายเหตุด้านบน) จึงใช้ "repair"
  // (อำพัน) แทน ตรงกับ STAT_TILE_ACCENTS.amber ที่การ์ดสรุป "พักไว้" ใช้อยู่แล้วที่ page.tsx — โทนเดียวกับ
  // waiting_info ของ /design (DESIGN_STATUS_META) ที่เป็น "หยุดชั่วคราว ไม่ใช่จบ" เหมือนกัน
  parked: { label: "พักไว้", badge: "repair" },
  rejected: { label: "ไม่ผ่าน", badge: "destructive" },
  promoted: { label: "ยกเป็นโครงการแล้ว", badge: "default" },
};

export const IDEA_STATUS_ORDER: IdeaStatus[] = ["new", "reviewing", "parked", "rejected", "promoted"];

/** สถานะจบ (ไม่มีทางเปลี่ยนสถานะต่อได้อีก) — `parked` ไม่อยู่ในนี้โดยตั้งใจ */
export const IDEA_TERMINAL_STATUSES: readonly IdeaStatus[] = ["rejected", "promoted"];
