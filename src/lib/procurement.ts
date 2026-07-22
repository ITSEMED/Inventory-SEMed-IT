// โมดูลบริสุทธิ์ (ไม่ใช่ server action) — ใช้ร่วมกันระหว่าง UI และ actions
import type { ProcurementStatus } from "@prisma/client";

export const PROC_STATUS_TH: Record<ProcurementStatus, string> = {
  requested: "แจ้ง",
  verified: "ตรวจแล้ว",
  approved: "อนุมัติ",
  ordered: "สั่งซื้อ (มี PO)",
  received: "รับเข้าคลัง",
  issued: "เบิกจ่ายแล้ว",
  rejected: "ตีกลับ",
  cancelled: "ยกเลิก",
};

/** ลำดับสถานะปกติของ flow (ไม่รวม rejected/cancelled) */
export const PROC_FLOW: ProcurementStatus[] = ["requested", "verified", "approved", "ordered", "received", "issued"];

/** สถานะที่ปิดงานแล้ว (ไม่ต้องดำเนินการต่อ) */
export const PROC_CLOSED: ProcurementStatus[] = ["issued", "rejected", "cancelled"];
