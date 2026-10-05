import type { DesignRequestStatus } from "@prisma/client";

/** ป้าย+โทนสีของสถานะงานกราฟิก — แหล่งเดียว ใช้ทั้งบอร์ด/หน้ารายละเอียด (ตามกติกา STAT_TILE_ACCENTS/
 *  badge ของโปรเจกต์ ห้ามมีตารางสีคู่ขนาน) `badge` คือ variant ของ <Badge> ที่มีอยู่แล้ว */
export const DESIGN_STATUS_META: Record<DesignRequestStatus, { label: string; badge: "default" | "active" | "spare" | "repair" | "cancelled" | "destructive" }> = {
  new: { label: "รอรับงาน", badge: "spare" },
  accepted: { label: "รับงานแล้ว", badge: "active" },
  in_progress: { label: "กำลังทำ", badge: "active" },
  waiting_info: { label: "หยุดรอข้อมูล", badge: "repair" },
  review: { label: "รอผู้ขอตรวจ", badge: "active" },
  delivered: { label: "ส่งงานแล้ว", badge: "default" },
  cancelled: { label: "ยกเลิก", badge: "cancelled" },
};

export const DESIGN_STATUS_ORDER: DesignRequestStatus[] = ["new", "accepted", "in_progress", "waiting_info", "review", "delivered", "cancelled"];
