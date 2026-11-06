"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { assertNotProtectedUser } from "@/lib/roles";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * ตัดทุกเซสชันของผู้ใช้หนึ่งคน — ลบแถวใน auth.sessions (refresh token ของเซสชันนั้นหายตาม FK)
 * เดิมเรียก `auth.admin.signOut(userId, "global")` ซึ่งพารามิเตอร์ตัวแรกต้องเป็น JWT ของเซสชัน ไม่ใช่รหัสผู้ใช้
 * จึงไม่เคยตัดได้จริง · คืนจำนวนเซสชันที่ตัดได้ ให้หน้าจอบอกผลจริง (0 = คนนั้นไม่มีเซสชันค้างอยู่)
 */
export async function revokeUserSession(
  userId: string
): Promise<{ success: boolean; error?: string; revoked?: number }> {
  try {
    const op = await requireCap("sessions:manage");
    if (!UUID_RE.test(userId)) return { success: false, error: "รหัสผู้ใช้ไม่ถูกต้อง" };

    const target = await prisma.$queryRaw<{ email: string | null }[]>`
      SELECT email FROM auth.users WHERE id = ${userId}::uuid`;
    if (target.length === 0) return { success: false, error: "ไม่พบบัญชีนี้" };
    const email = target[0].email ?? "";
    if (email && email.toLowerCase() === op.email?.toLowerCase()) {
      return { success: false, error: "ตัดเซสชันของตัวเองจากหน้านี้ไม่ได้ ให้ออกจากระบบตามปกติ" };
    }

    // ตัดเซสชันผู้ดูแลระบบได้เฉพาะผู้ดูแลระบบ · Super admin ตัดได้เฉพาะเจ้าของ (เหมือนการจัดการบัญชีใน users.ts)
    if (email) {
      await assertNotProtectedUser(prisma, { email }, op.email);
      if (!op.isSystemAdmin) {
        const u = await prisma.appUser.findFirst({
          where: { email: { equals: email, mode: "insensitive" } },
          select: { roleAssignments: { select: { role: { select: { isSystemAdmin: true } } } } },
        });
        if (u?.roleAssignments.some((a) => a.role.isSystemAdmin)) {
          return { success: false, error: "เฉพาะผู้ดูแลระบบเท่านั้นที่ตัดเซสชันของผู้ดูแลระบบได้" };
        }
      }
    }

    const revoked = await prisma.$executeRaw`DELETE FROM auth.sessions WHERE user_id = ${userId}::uuid`;
    await logAudit({
      entity: "session",
      entityRef: email || userId,
      action: "delete",
      byEmail: op.email,
      summary: `ตัดเซสชันของ ${email || userId} (${revoked} เซสชัน)`,
    });
    revalidatePath("/sessions");
    return { success: true, revoked };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ",
    };
  }
}
