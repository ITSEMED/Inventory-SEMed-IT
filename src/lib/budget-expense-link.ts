import "server-only";
import { prisma } from "@/lib/prisma";

/**
 * กติกาการผูกค่าใช้จ่ายเข้าโครงการ — แยกเป็นไฟล์ `server-only` (ไม่ใช่ `"use server"`) โดยตั้งใจ
 * เพราะทุก export ในไฟล์ `"use server"` จะกลายเป็น RPC endpoint ที่เบราว์เซอร์เรียกตรงได้
 * และต้องมี auth guard ของตัวเอง — helper ที่ถูกเรียกจาก action อื่นไม่ควรเปิดหน้าต่างนั้นเพิ่มโดยไม่จำเป็น
 * (แพตเทิร์นเดียวกับ budget-aggregate.ts)
 */

/**
 * ค่าใช้จ่ายกับโครงการต้องอยู่ปีงบเดียวกัน — คืนข้อความ error ถ้าไม่ผ่าน, null ถ้าผ่าน
 *
 * หน้ารายละเอียดโครงการรวมยอด `project.expenses` โดยไม่กรองปี ถ้าปล่อยให้ผูกข้ามปีได้
 * ยอด "ใช้จริง" ของโครงการจะถูกบวกด้วยเงินจากปีงบอื่น แล้วเอาไปเทียบกับงบที่ตั้งไว้ของปีนี้ — ตัวเลขเพี้ยนทันที
 * นอกจากนี้ยังกัน projectId ที่ไม่มีอยู่จริง ซึ่งเดิมจะหลุดไปโยน FK error ดิบของ Postgres ใส่ผู้ใช้
 */
export async function checkExpenseProjectLink(projectId: number, expenseFiscalYearBE: number): Promise<string | null> {
  const project = await prisma.budgetProject.findUnique({
    where: { id: projectId, deletedAt: null },
    select: { name: true, fiscalYearBE: true },
  });
  if (!project) return "ไม่พบโครงการที่ระบุ";
  if (project.fiscalYearBE !== expenseFiscalYearBE) {
    return `โครงการ “${project.name}” อยู่ปีงบ ${project.fiscalYearBE} แต่ค่าใช้จ่ายอยู่ปีงบ ${expenseFiscalYearBE} — ผูกข้ามปีงบไม่ได้`;
  }
  return null;
}
