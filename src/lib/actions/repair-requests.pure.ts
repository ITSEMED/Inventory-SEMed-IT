/**
 * ตรรกะบริสุทธิ์ของ repair-requests — แยกจากไฟล์ที่มี "use server"
 * (Next.js บังคับให้ทุก export ของไฟล์ "use server" เป็น async function)
 */

/**
 * คัดว่าแถวไหน "ทำได้จริง" ในงาน bulk — กติกาเดียวกับที่ pill ในหน้ารายการถูก disable
 * - เปลี่ยนสถานะ: ข้าม converted (ต้องเลือกอุปกรณ์ ทำได้แค่ในหน้ารายละเอียด)
 * - มอบหมาย: ข้าม closed (งานจบแล้ว)
 */
export function pickBulkTargets(rows: { id: number; status: string }[], op: "status" | "assign"): number[] {
  const blocked = op === "status" ? "converted" : "closed";
  return rows.filter((r) => r.status !== blocked).map((r) => r.id);
}
