import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { getSignedUrl } from "@/lib/media";
import { roleLabel } from "@/lib/user-display";
import { DEFAULT_ROLE_CAPS, type Capability } from "@/lib/permissions";
import type { UserRole } from "@prisma/client";

export type Operator = { email: string | null; role: UserRole | null; name: string | null; jobTitle: string | null; photoPath: string | null };

export type OperatorCard = {
  name: string | null;
  jobTitle: string | null;
  department: string | null;
  email: string | null;
  permLabel: string;
  isAdmin: boolean;
  isActive: boolean;
  deviceCount: number;
  photoUrl: string | null;
};

/** Identity + role of the person performing a mutation.
 *  ครอบด้วย React cache() → ทุก call ใน request เดียว (layout + card + requireCap หลายจุด) รวมเป็น query เดียว */
export const getOperator = cache(async function getOperator(): Promise<Operator> {
  const empty: Operator = { email: null, role: null, name: null, jobTitle: null, photoPath: null };
  try {
    // ใช้ email ที่ middleware ตรวจ+เซ็ตให้แล้ว (เร็ว ไม่ยิงเน็ต) — ถ้าไม่มีค่อย fallback ไป getUser()
    let email: string | null = null;
    try { email = (await headers()).get("x-user-email"); } catch {}
    if (!email) {
      const supabase = await createClient();
      const { data } = await supabase.auth.getUser();
      email = data.user?.email ?? null;
    }
    if (!email) return empty;
    const appUser = await prisma.appUser.findUnique({
      where: { email },
      select: { role: true, isActive: true, fullName: true, firstName: true, lastName: true, jobTitle: true, photoPath: true },
    });
    const name = [appUser?.firstName, appUser?.lastName].filter(Boolean).join(" ").trim() || appUser?.fullName || null;
    return { email, role: appUser?.isActive ? appUser.role : null, name, jobTitle: appUser?.jobTitle ?? null, photoPath: appUser?.photoPath ?? null };
  } catch {
    return empty;
  }
});

/** ข้อมูลการ์ดโปรไฟล์ของผู้ที่ล็อกอิน (สำหรับ popup ยินดีต้อนรับ) */
export async function getOperatorCard(): Promise<OperatorCard | null> {
  const op = await getOperator();
  if (!op.email) return null;
  const emp = await prisma.employee.findUnique({
    where: { email: op.email },
    select: { department: { select: { name: true } }, _count: { select: { assignedAssets: true } } },
  });
  return {
    name: op.name,
    jobTitle: op.jobTitle,
    department: emp?.department?.name ?? null,
    email: op.email,
    permLabel: roleLabel(op.role),
    isAdmin: op.role === "admin",
    isActive: op.role != null,
    deviceCount: emp?._count.assignedAssets ?? 0,
    photoUrl: await getSignedUrl(op.photoPath),
  };
}

class ForbiddenError extends Error {
  constructor() { super("คุณไม่มีสิทธิ์ทำรายการนี้"); this.name = "ForbiddenError"; }
}

/** Throws unless the caller is a provisioned, active app-user (viewer/staff/admin).
 *  Defense-in-depth for read/lookup server actions so authorization never depends on
 *  middleware alone (which is bypassable — see CVE-2025-29927). */
export async function requireAuth(): Promise<Operator> {
  const op = await getOperator();
  if (!op.role) throw new ForbiddenError();
  return op;
}

/** Throws unless the operator is provisioned staff or admin. Returns the operator. */
export async function requireStaff(): Promise<Operator> {
  const op = await getOperator();
  // Allow-list (fail-closed): เฉพาะ staff/admin ที่ active เท่านั้น — role=null (ไม่มี AppUser / SSO / ปิดใช้งาน) และ viewer ถูกปฏิเสธ
  if (op.role !== "staff" && op.role !== "admin") throw new ForbiddenError();
  return op;
}

export async function requireAdmin(): Promise<Operator> {
  const op = await getOperator();
  if (op.role !== "admin") throw new ForbiddenError();
  return op;
}

/**
 * RBAC ราย capability — ปฏิเสธถ้า role ไม่มีสิทธิ์ตาม RolePermission
 * (ถ้า role ยังไม่ตั้งค่าเลย → ใช้ DEFAULT_ROLE_CAPS = พฤติกรรมเดิม) · admin ได้ทุกอย่างเสมอ
 */
/**
 * สิทธิ์ของ role หนึ่ง ๆ — cache ข้าม request เพราะตาราง RolePermission เปลี่ยนน้อยมาก
 * แต่ถูกอ่านแทบทุก action/ทุกหน้า (บางหน้าอ่านหลายรอบ)
 *
 * invalidation แม่นยำเพราะมีจุดเขียนจุดเดียวจริง ๆ คือ setRolePermissions()
 * ใน actions/permissions.ts ซึ่ง updateTag("role-permissions") ให้แล้ว
 * → ถอนสิทธิ์แล้วมีผลทันทีในการกดครั้งถัดไป ไม่ต้องรอ TTL
 *
 * หมายเหตุ: rows.length === 0 แปลว่า "ยังไม่เคยตั้งค่า" → ใช้ค่าเริ่มต้นของ role
 * ส่วน "ตั้งค่าแล้วแต่ไม่ให้สิทธิ์อะไรเลย" จะมีแถว sentinel "_" อยู่ (ดู permissions.ts)
 * จึงไม่หลุดไปใช้ค่าเริ่มต้น — เคยสงสัยว่าเป็นบั๊ก ตรวจแล้วว่าถูกต้องอยู่
 */
export const grantedCapsFor = cache(async (role: UserRole): Promise<Set<string>> =>
  unstable_cache(
    async () => {
      const rows = await prisma.rolePermission.findMany({ where: { role }, select: { capability: true } });
      return rows.length > 0 ? rows.map((r) => r.capability) : [...DEFAULT_ROLE_CAPS[role]];
    },
    ["role-caps", role],
    { tags: ["role-permissions"] },
  )().then((caps) => new Set(caps)),
);

export async function requireCap(cap: Capability): Promise<Operator> {
  const op = await getOperator();
  const role = op.role;
  if (!role) throw new ForbiddenError();
  if (role === "admin") return op;
  const granted = await grantedCapsFor(role);
  if (!granted.has(cap)) throw new ForbiddenError();
  return op;
}

/** เช็คสิทธิ์แบบไม่ throw — ใช้ตอน render UI แบบมีเงื่อนไข (เช่น ซ่อน/โชว์ปุ่มอนุมัติ) ไม่ใช่ตอน mutate */
export async function hasCap(cap: Capability): Promise<boolean> {
  try { await requireCap(cap); return true; } catch { return false; }
}
