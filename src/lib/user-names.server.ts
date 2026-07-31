import "server-only";
import { prisma } from "@/lib/prisma";
import { buildNameMap } from "@/lib/user-names";

/**
 * ดึงชื่อของ "ผู้สร้างรายการ" ตามอีเมลที่ให้มา — ใช้แสดงว่าใครเปิดใบซ่อม/บันทึกใบงาน
 *
 * สำคัญ: ไม่กรอง isActive — ต่างจาก requests-inbox.tsx ที่ query รายชื่อสำหรับ "เลือกมอบหมายงาน"
 * (ต้องเป็นคนที่ยังทำงานอยู่เท่านั้น) ที่นี่คือการย้อนหาว่า "ใครเป็นคนเปิดใบนี้ในอดีต" ถ้ากรอง isActive
 * ใบงานที่เปิดโดยคนที่ลาออกไปแล้วจะกลับไปโชว์อีเมลดิบทันที ทั้งที่ยังหาชื่อได้อยู่
 */
export async function getNameMap(emails: (string | null | undefined)[]): Promise<Record<string, string>> {
  const uniqueEmails = Array.from(new Set(emails.filter((e): e is string => !!e)));
  if (uniqueEmails.length === 0) return {};
  const users = await prisma.appUser.findMany({
    where: { email: { in: uniqueEmails } },
    select: { email: true, fullName: true, firstName: true, lastName: true },
  });
  return buildNameMap(users);
}
