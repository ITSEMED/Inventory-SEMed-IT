import "server-only";
import { prisma } from "@/lib/prisma";

/** ชื่อ+ตำแหน่งของผู้ดำเนินการ จาก email ที่บันทึกไว้ตอนทำรายการ (verifiedByEmail ฯลฯ)
 *  ใช้ประกอบบล็อกลายเซ็นบนเอกสารพิมพ์ — คนละที่กับ getOperator() ที่อ่านของ "คนที่กำลังดูหน้านี้อยู่" */
export async function resolveApproverDisplay(email: string | null | undefined): Promise<{ name: string | null; jobTitle: string | null }> {
  if (!email) return { name: null, jobTitle: null };
  const u = await prisma.appUser.findUnique({
    where: { email },
    select: { fullName: true, firstName: true, lastName: true, jobTitle: true },
  });
  if (!u) return { name: null, jobTitle: null };
  const name = [u.firstName, u.lastName].filter(Boolean).join(" ").trim() || u.fullName || null;
  return { name, jobTitle: u.jobTitle };
}
