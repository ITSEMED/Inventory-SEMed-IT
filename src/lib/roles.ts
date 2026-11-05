import "server-only";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { protectedUserBlock, PROTECTED_USER_SELF_ERROR } from "@/lib/protected-user.pure";

/**
 * ตัวช่วยบทบาท (ADR 0021 เฟส 1) — ไม่ใช่ไฟล์ "use server" (ไม่เปิดเป็น RPC)
 * เฟส 1 UI ยังเลือกได้แค่ 3 บทบาทตั้งต้น (admin/staff/viewer) จึงผูกตาม key ของ AppUser.role เดิม
 */

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * ด่านของบัญชี Super admin (AppUser.isProtected — กติกาเต็มใน `protected-user.pure.ts`)
 * หาเป้าหมายด้วย id / email ของบัญชี หรือ employeeId ของพนักงานที่ผูกกับบัญชี — throw ถ้าห้ามแตะ
 * `ownerToo` = การกระทำที่เจ้าของก็ทำกับตัวเองไม่ได้ (ลบบัญชี/ลบระเบียนพนักงาน)
 */
export async function assertNotProtectedUser(
  db: Db,
  target: { id: number } | { email: string } | { employeeId: number },
  operatorEmail: string | null | undefined,
  opts: { ownerToo?: boolean } = {},
): Promise<void> {
  const where =
    "id" in target ? { id: target.id }
    : "employeeId" in target ? { employeeId: target.employeeId }
    : { email: { equals: target.email.trim(), mode: "insensitive" as const } };
  const u = await db.appUser.findFirst({ where, select: { email: true, isProtected: true } });
  const err = protectedUserBlock(u, operatorEmail, opts);
  if (err) throw new Error(err);
}

/**
 * กำหนดบทบาทของผู้ใช้ (แทนที่ที่ผูกไว้ทั้งหมด)
 * ต้องมีอย่างน้อย 1 บทบาท · ถ้าการเปลี่ยนนี้ถอนธงผู้ดูแลของผู้ดูแลคนสุดท้าย → throw (ก่อนแก้อะไร)
 * ผู้เรียกต้องเช็คเองว่าผู้กระทำเป็นผู้ดูแลระบบ (กัน users:manage ยกตัวเองเป็นแอดมิน)
 */
export async function applyUserRoles(db: Db, userId: number, roleIds: number[]): Promise<void> {
  const ids = [...new Set(roleIds)];
  if (ids.length === 0) throw new Error("ต้องเลือกบทบาทอย่างน้อย 1 บทบาท");
  const roles = await db.role.findMany({ where: { id: { in: ids } }, select: { id: true, key: true, isSystemAdmin: true } });
  if (roles.length !== ids.length) throw new Error("ไม่พบบทบาทที่เลือก");
  const willBeAdmin = roles.some((r) => r.isSystemAdmin);
  if (!willBeAdmin) await assertAdminRemains(db, userId);
  await db.userRoleAssignment.deleteMany({ where: { userId } });
  await db.userRoleAssignment.createMany({ data: ids.map((roleId) => ({ userId, roleId })) });
}

/** id ของบทบาทตั้งต้นตาม key (staff/viewer/admin) — ใช้เป็นค่าเริ่มต้นตอนสร้างผู้ใช้ */
export async function systemRoleId(db: Db, key: "admin" | "staff" | "viewer"): Promise<number> {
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
    select: { isActive: true, isProtected: true, roleAssignments: { select: { role: { select: { isSystemAdmin: true } } } } },
  });
  // Super admin ต้องเป็นผู้ดูแลที่ใช้งานอยู่เสมอ — ทุกทางที่ปิดบัญชี/ถอดบทบาท (หน้าผู้ใช้ ลาออก cron) ผ่านจุดนี้
  if (target?.isProtected) throw new Error(PROTECTED_USER_SELF_ERROR);
  const isAdminNow = !!target?.isActive && target.roleAssignments.some((a) => a.role.isSystemAdmin);
  if (!isAdminNow) return;
  if ((await countActiveSystemAdmins(db, userId)) === 0) {
    throw new Error("ต้องเหลือผู้ดูแลระบบที่ใช้งานอยู่อย่างน้อย 1 คน");
  }
}
