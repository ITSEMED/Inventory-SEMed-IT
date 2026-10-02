import "server-only";
import { prisma } from "@/lib/prisma";

/**
 * ผู้รับผิดชอบ RCA/CAPA/FMEA ต้องเป็น AppUser ที่ยังใช้งานอยู่และมีสิทธิ์จัดการ RCA (rca:update หรือผู้ดูแลระบบ)
 * — ไม่ใช่ Employee.email (สะกดไม่ตรงกับบัญชีล็อกอินเคยเกิดจริง) · ไม่ใช่ไฟล์ "use server" จึงใช้ร่วมได้หลาย action
 */
export async function resolveRcaOwner(email: string): Promise<{ email: string } | null> {
  return prisma.appUser.findFirst({
    where: {
      email: { equals: email.trim(), mode: "insensitive" },
      isActive: true,
      roleAssignments: { some: { role: { OR: [{ isSystemAdmin: true }, { capabilities: { some: { capability: "rca:update" } } }] } } },
    },
    select: { email: true },
  });
}
