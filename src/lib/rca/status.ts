import type { CapaKind, CapaStatus, RcaStatus } from "@prisma/client";

/**
 * ค่าคงที่/ป้ายของ RCA + CAPA — แหล่งเดียว ใช้ทั้งหน้าจอและ PDF (ไม่ import server-only เพื่อให้ฝั่ง client ใช้ได้)
 * tone ใช้ชื่อโทนเดียวกับ Badge/StatTile ของระบบ ไม่สร้างตารางสีคู่ขนาน
 */
/** ชื่อ variant ของ <Badge> (ui/badge.tsx) — ไม่สร้างตารางสีคู่ขนาน */
export type RcaBadge = "repair" | "active" | "secondary" | "cancelled" | "spare";

export const RCA_STATUS_META: Record<RcaStatus, { label: string; badge: RcaBadge }> = {
  analyzing: { label: "วิเคราะห์สาเหตุ", badge: "repair" },
  actioning: { label: "ดำเนินมาตรการ", badge: "active" },
  closed: { label: "ปิดเรื่องแล้ว", badge: "secondary" },
  cancelled: { label: "ยกเลิก", badge: "cancelled" },
};

/** ลำดับขั้นของ FlowTracker (ไม่มีขั้น open แยก — สร้างแล้วเข้า "วิเคราะห์" ทันที) */
export const RCA_FLOW_ORDER: RcaStatus[] = ["analyzing", "actioning", "closed"];

export const CAPA_KIND_META: Record<CapaKind, { label: string; hint: string }> = {
  corrective: { label: "แก้ไขที่สาเหตุราก", hint: "แก้ที่ต้นเหตุจริง ไม่ใช่ซ่อมเครื่องครั้งนี้ (อันนั้นอยู่ในใบซ่อมแล้ว)" },
  preventive: { label: "ป้องกันการเกิดซ้ำ", hint: "กันไม่ให้เกิดกับเครื่องอื่น/ครั้งหน้า ต้องกำหนดเกณฑ์ว่า \"ได้ผล\" และวันตรวจผล" },
};

export const CAPA_STATUS_META: Record<CapaStatus, { label: string; badge: RcaBadge }> = {
  pending: { label: "รอเริ่ม", badge: "secondary" },
  in_progress: { label: "กำลังทำ", badge: "repair" },
  done_pending_verify: { label: "ทำเสร็จ รอตรวจผล", badge: "spare" },
  verified: { label: "ตรวจผลแล้ว", badge: "active" },
  cancelled: { label: "ยกเลิก", badge: "cancelled" },
};

/** สถานะที่ถือว่า "จบแล้ว" สำหรับเงื่อนไขปิดเรื่อง */
export const CAPA_SETTLED: CapaStatus[] = ["verified", "cancelled"];
/** สถานะที่ยังนับเป็นงานค้างของคนทำ (เกินกำหนดได้) */
export const CAPA_OPEN: CapaStatus[] = ["pending", "in_progress"];
