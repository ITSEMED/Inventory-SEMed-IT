/**
 * ตรรกะบริสุทธิ์ของ repair-requests — แยกจากไฟล์ที่มี "use server"
 * (Next.js บังคับให้ทุก export ของไฟล์ "use server" เป็น async function)
 */

/**
 * คัดว่าแถวไหน "ทำได้จริง" ในงาน bulk — กติกาเดียวกับที่ pill ในหน้ารายการถูก disable
 * - เปลี่ยนสถานะ: ข้าม converted (ต้องเลือกอุปกรณ์ ทำได้แค่ในหน้ารายละเอียด)
 *   และข้ามแถวที่อยู่สถานะปลายทางอยู่แล้ว (ส่ง `targetStatus`) — เดิมกด "ปิด" ซ้ำกับใบที่ปิดแล้ว
 *   จะประทับ closedAt ใหม่เป็นเวลานี้ + ล้างธงผู้แจ้งยืนยัน ทำให้ KPI M2 ของงวดที่ยังไม่ล็อกขยับ
 * - มอบหมาย: ข้าม closed (งานจบแล้ว)
 */
export function pickBulkTargets(
  rows: { id: number; status: string }[],
  op: "status" | "assign",
  targetStatus?: string,
): number[] {
  const blocked = op === "status" ? "converted" : "closed";
  return rows
    .filter((r) => r.status !== blocked)
    .filter((r) => !(op === "status" && targetStatus !== undefined && r.status === targetStatus))
    .map((r) => r.id);
}

/**
 * ด่านฝั่ง server ของการเปลี่ยนสถานะคำร้องทีละใบ — คืนข้อความ error หรือ null ถ้าผ่าน
 * (เดิมกันไว้แค่ฝั่ง UI — เรียก action ตรงได้ทั้งกับใบในถังขยะและใบที่เปิดใบซ่อมอยู่)
 * - ใบที่ลบแล้ว (อยู่ในถังขยะ) แก้ไม่ได้
 * - ใบ "ส่งซ่อมอยู่" สถานะตามใบซ่อม (syncRequestFromTicket) — เปลี่ยนเองจะทำให้สองฝั่งขัดกัน
 * - ตั้ง "ส่งซ่อมอยู่" เองไม่ได้ ต้องผ่านการเปิดใบซ่อม (convertRequestToTicket) เท่านั้น
 */
export function requestStatusChangeError(
  before: { status: string; deletedAt: Date | null } | null,
  status: string,
): string | null {
  if (!before || before.deletedAt) return "ไม่พบคำร้อง (อาจถูกลบไปแล้ว)";
  if (status === "converted") return "ตั้งสถานะ \"ส่งซ่อมอยู่\" ได้จากการเปิดใบซ่อมเท่านั้น";
  if (before.status === "converted") return "คำร้องนี้เปิดใบซ่อมอยู่ สถานะจะเปลี่ยนตามใบซ่อม — จัดการที่หน้าใบซ่อม";
  return null;
}
