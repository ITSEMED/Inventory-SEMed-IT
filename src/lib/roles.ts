import "server-only";
import { prisma } from "@/lib/prisma";
import type { Prisma, UserRole } from "@prisma/client";

/**
 * ตัวช่วยบทบาท (ADR 0021 เฟส 1) — ไม่ใช่ไฟล์ "use server" (ไม่เปิดเป็น RPC)
 * เฟส 1 UI ยังเลือกได้แค่ 3 บทบาทตั้งต้น (admin/staff/viewer) จึงผูกตาม key ของ AppUser.role เดิม
 */

type Db = Prisma.TransactionClient | typeof prisma;

/** ให้ผู้ใช้มีบทบาทตั้งต้นตัวเดียวตาม legacyRole (แทนที่ที่เคยผูกไว้ทั้งหมด) — เรียกทุกครั้งที่เขียน AppUser.role */
export async function syncSystemRoleAssignment(db: Db, userId: number, legacyRole: UserRole): Promise<void> {
  const role = await db.role.findUnique({ where: { key: legacyRole }, select: { id: true } });
  if (!role) throw new Error(`ไม่พบบทบาทตั้งต้น ${legacyRole}`);
  await db.userRoleAssignment.deleteMany({ where: { userId } });
  await db.userRoleAssignment.create({ data: { userId, roleId: role.id } });
}

/** จำนวนผู้ดูแลระบบที่ยังใช้งานอยู่ (บัญชี active ที่มีบทบาทติดธง isSystemAdmin) — ไม่นับ excludeUserId */
export async function countActiveSystemAdmins(db: Db, excludeUserId?: number): Promise<number> {
  return db.appUser.count({
    where: {
      isActive: true,
      ...(excludeUserId != null ? { id: { not: excludeUserId } } : {}),
      roleAssignments: { some: { role: { isSystemAdmin: true } } },
    },
  });
}

/**
 * กันล็อกผู้ดูแลออกหมด — เรียก "ก่อน" เปลี่ยนบทบาท/ปิดใช้งานผู้ใช้คนนี้
 * throw ถ้าผู้ใช้คนนี้เป็นผู้ดูแลที่ active อยู่ และไม่มีผู้ดูแลที่ active คนอื่นเหลือเลย
 */
export async function assertAdminRemains(db: Db, userId: number): Promise<void> {
  const target = await db.appUser.findUnique({
    where: { id: userId },
    select: { isActive: true, roleAssignments: { select: { role: { select: { isSystemAdmin: true } } } } },
  });
  const isAdminNow = !!target?.isActive && target.roleAssignments.some((a) => a.role.isSystemAdmin);
  if (!isAdminNow) return;
  if ((await countActiveSystemAdmins(db, userId)) === 0) {
    throw new Error("ต้องเหลือผู้ดูแลระบบที่ใช้งานอยู่อย่างน้อย 1 คน");
  }
}
