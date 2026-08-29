import "server-only";
import type { Prisma, PrismaClient } from "@prisma/client";

/** รวมค่าอะไหล่ที่เบิกเข้าใบซ่อมนี้ทั้งหมด — ใช้เป็นค่าเริ่มต้นของ "ค่าใช้จ่ายจริง" ตอนปิดใบ (ดู closeRepair/
 * returnComponentFromRepair) unitPrice snapshot ไว้ตอนเบิกแล้ว (ดู moveStock ใน actions/stock.ts) จึงบวก
 * ตรงๆ ได้เลย ไม่ต้องไปดูราคาปัจจุบันของ StockItem ซ้ำ — ผลรวมจะไม่เปลี่ยนแม้ราคาสต็อกจะขยับไปแล้วหลังเบิก
 *
 * อยู่นอกไฟล์ "use server" โดยตั้งใจ — เป็น library helper รับ Prisma client ที่ authorize ไว้แล้วจาก
 * caller ไม่ใช่ server action ของตัวเอง (export จากไฟล์ "use server" แบบไม่มี guard จะกลายเป็น RPC endpoint
 * ที่เบราว์เซอร์เรียกตรงได้ — ดู src/lib/ui-conventions.test.ts)
 */
export async function sumPartsCost(client: Prisma.TransactionClient | PrismaClient, repairTicketId: number): Promise<number> {
  const rows = await client.stockTransaction.findMany({
    where: { repairTicketId, txnType: "issue" },
    select: { quantity: true, unitPrice: true },
  });
  return rows.reduce((sum, r) => sum + (r.unitPrice != null ? Number(r.unitPrice) : 0) * r.quantity, 0);
}
