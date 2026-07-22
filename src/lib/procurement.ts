// โมดูลบริสุทธิ์ (ไม่ใช่ server action) — ใช้ร่วมกันระหว่าง UI และ actions
import type { ProcurementStatus } from "@prisma/client";

// flow เบิก 2 ขั้น: รอจ่าย → จ่ายแล้ว (verified/approved/ordered/received = สถานะเก่าของ flow จัดซื้อ ซ่อนจาก UI หลัก)
export const PROC_STATUS_TH: Record<ProcurementStatus, string> = {
  requested: "รอจ่าย",
  verified: "ตรวจแล้ว",
  approved: "อนุมัติ",
  ordered: "สั่งซื้อ (มี PO)",
  received: "รับเข้าคลัง",
  issued: "จ่ายแล้ว",
  rejected: "ตีกลับ",
  cancelled: "ยกเลิก",
};

/** ลำดับสถานะปกติของ flow (ไม่รวม rejected/cancelled) */
export const PROC_FLOW: ProcurementStatus[] = ["requested", "verified", "approved", "ordered", "received", "issued"];

/** สถานะที่ปิดงานแล้ว (ไม่ต้องดำเนินการต่อ) */
export const PROC_CLOSED: ProcurementStatus[] = ["issued", "rejected", "cancelled"];
