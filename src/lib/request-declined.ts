/**
 * "ไม่รับดำเนินการ" ไม่มีสถานะของตัวเองใน enum — คือใบที่ปิดแล้ว (closed) ซึ่ง declineRequest() ลงเหตุผลไว้ใน
 * resolutionNote ด้วยคำนำหน้านี้ · ไฟล์ธรรมดา (ไม่มี "use client"/"server-only") เพราะใช้ทั้ง server action,
 * หน้ารายละเอียด และหน้าติดตามสาธารณะ — ทุกที่ต้องตัดสินด้วยกฎเดียวกัน
 *
 * เปิดเคสใหม่แล้ว updateRequestStatus() ล้าง note ที่ขึ้นต้นด้วยคำนี้ทิ้ง ใบที่ปิดรอบถัดไปจึงไม่ถูกมองว่า "ไม่รับ" ค้าง
 */
export const DECLINE_PREFIX = "ไม่รับดำเนินการ:";

export function isDeclinedRequest(r: { status: string; resolutionNote?: string | null }): boolean {
  return r.status === "closed" && !!r.resolutionNote?.startsWith(DECLINE_PREFIX);
}
