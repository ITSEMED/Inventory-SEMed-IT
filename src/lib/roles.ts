import "server-only";
import { prisma } from "@/lib/prisma";
import type { Prisma, UserRole } from "@prisma/client";

/**
 * ตัวช่วยบทบาท (ADR 0021 เฟส 1) — ไม่ใช่ไฟล์ "use server" (ไม่เปิดเป็น RPC)
 * เฟส 1 UI ยังเลือกได้แค่ 3 บทบาทตั้งต้น (admin/staff/viewer) จึงผูกตาม key ของ AppUser.role เดิม
 */

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * กำหนดบทบาทของผู้ใช้ (แทนที่ที่ผูกไว้ทั้งหมด) + คำนวณ AppUser.role แบบเดิมให้โค้ดเก่าที่ยังอ่านอยู่ (ลบในเฟส 3c)
 * ต้องมีอย่างน้อย 1 บทบาท · ถ้าการเปลี่ยนนี้ถอนธงผู้ดูแลของผู้ดูแลคนสุดท้าย → throw (ก่อนแก้อะไร)
 * ผู้เรียกต้องเช็คเองว่าผู้กระทำเป็นผู้ดูแลระบบ (กัน users:manage ยกตัวเองเป็นแอดมิน)
 */
export async function applyUserRoles(db: Db, userId: number, roleIds: number[]): Promise<UserRole> {
  const ids = [...new Set(roleIds)];
  if (ids.length === 0) throw new Error("ต้องเลือกบทบาทอย่างน้อย 1 บทบาท");
  const roles = await db.role.findMany({ where: { id: { in: ids } }, select: { id: true, key: true, isSystemAdmin: true } });
  if (roles.length !== ids.length) throw new Error("ไม่พบบทบาทที่เลือก");
  const willBeAdmin = roles.some((r) => r.isSystemAdmin);
  if (!willBeAdmin) await assertAdminRemains(db, userId);
  await db.userRoleAssignment.deleteMany({ where: { userId } });
  await db.userRoleAssignment.createMany({ data: ids.map((roleId) => ({ userId, roleId })) });
  const legacy: UserRole = willBeAdmin ? "admin" : roles.length === 1 && roles[0].key === "viewer" ? "viewer" : "staff";
  await db.appUser.update({ where: { id: userId }, data: { role: legacy } });
  return legacy;
}

/** id ของบทบาทตั้งต้นตาม key (staff/viewer/admin) — ใช้เป็นค่าเริ่มต้นตอนสร้างผู้ใช้ */
export async function systemRoleId(db: Db, key: UserRole): Promise<number> {
  const r = await db.role.findUnique({ where: { key }, select: { id: true } });
  if (!r) throw new Error(`ไม่พบบทบาทตั้งต้น ${key}`);
  return r.id;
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
