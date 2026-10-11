import { prisma } from "@/lib/prisma";
import type { Operator } from "@/lib/actions/_session";

/**
 * ใครเห็นชื่อพนักงานและอุปกรณ์บนโต๊ะในผังอาคาร (ผู้ใช้กำหนด 2569-10-12: "ยึดแค่แผนกไอที")
 * = พนักงานที่อีเมลตรงกับบัญชีและสังกัดแผนกที่ชื่อมีคำว่า "สารสนเทศ" (สารสนเทศ / เทคโนโลยีสารสนเทศ) หรือผู้ดูแลระบบ
 * คนอื่นเห็นแค่ว่ามีโต๊ะและมีคนนั่งหรือไม่ — ใช้ทั้งตอนดึงข้อมูลของหน้าและใน action ที่ผูกพนักงาน
 */
export async function canSeeDeskPeople(op: Pick<Operator, "email" | "isSystemAdmin" | "isActive">): Promise<boolean> {
  if (!op.isActive) return false;
  if (op.isSystemAdmin) return true;
  if (!op.email) return false;
  const emp = await prisma.employee.findFirst({ where: { email: op.email, deletedAt: null }, select: { department: { select: { name: true } } } });
  return !!emp?.department?.name.includes("สารสนเทศ");
}
