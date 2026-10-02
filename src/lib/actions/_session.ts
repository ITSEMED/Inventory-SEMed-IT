import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { getSignedUrl } from "@/lib/media";
import { roleLabel } from "@/lib/user-display";
import { ALL_CAPS, type Capability } from "@/lib/permissions";
import type { UserRole } from "@prisma/client";

/** role = บทบาทแบบเดิม (admin/staff/viewer) ที่ derive จากบทบาทใหม่ — คงไว้ให้โค้ดเดิมจนจบเฟส 3 ของ ADR 0021
 *  isSystemAdmin/roleIds = ตัวจริงที่ requireCap/requireAdmin ใช้ (ผลรวมสิทธิ์ของทุกบทบาทที่ผูกไว้) */
export type Operator = { email: string | null; role: UserRole | null; isSystemAdmin: boolean; roleIds: number[]; name: string | null; jobTitle: string | null; photoPath: string | null };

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
  const empty: Operator = { email: null, role: null, isSystemAdmin: false, roleIds: [], name: null, jobTitle: null, photoPath: null };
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
      select: {
        role: true, isActive: true, fullName: true, firstName: true, lastName: true, jobTitle: true, photoPath: true,
        roleAssignments: { select: { role: { select: { id: true, isSystemAdmin: true } } } },
      },
    });
    const name = [appUser?.firstName, appUser?.lastName].filter(Boolean).join(" ").trim() || appUser?.fullName || null;
    let assigned = appUser?.roleAssignments.map((a) => a.role) ?? [];
    // ตาข่ายกันพัง: ผู้ใช้ที่ยังไม่มีแถวผูกบทบาท (เช่น เขียน AppUser ตรงนอกเส้นทางปกติ) ใช้บทบาทตั้งต้นตาม AppUser.role เดิม
    if (appUser?.isActive && assigned.length === 0) {
      const fallback = await prisma.role.findUnique({ where: { key: appUser.role }, select: { id: true, isSystemAdmin: true } });
      if (fallback) assigned = [fallback];
    }
    const isSystemAdmin = !!appUser?.isActive && assigned.some((r) => r.isSystemAdmin);
    const legacyRole = appUser?.isActive ? (isSystemAdmin ? "admin" : appUser.role === "admin" ? "staff" : appUser.role) : null;
    return { email, role: legacyRole, isSystemAdmin, roleIds: appUser?.isActive ? assigned.map((r) => r.id) : [], name, jobTitle: appUser?.jobTitle ?? null, photoPath: appUser?.photoPath ?? null };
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
    isAdmin: op.isSystemAdmin,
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
  if (!op.isSystemAdmin) throw new ForbiddenError();
  return op;
}

/**
 * RBAC ราย capability — ผลรวมสิทธิ์ของทุกบทบาทที่ผู้ใช้ถูกผูกไว้ (ตาราง role_capabilities) · บทบาทติดธง isSystemAdmin ได้ทุกอย่างเสมอ
 *
 * สิทธิ์ของบทบาท cache ข้าม request (อ่านแทบทุก action/ทุกหน้า แต่เปลี่ยนน้อยมาก) · จุดเขียนมีจุดเดียวคือ
 * setRoleCapabilities() ใน actions/permissions.ts ซึ่ง updateTag("role-permissions") ให้ → ถอนสิทธิ์แล้วมีผลทันที
 * เฟส 1 (ADR 0021): ไม่พึ่ง DEFAULT_ROLE_CAPS อีก — migration เก็บสิทธิ์ของ staff เป็นแถวชัดเจนแล้ว
 */
const capsOfRole = (roleId: number) =>
  unstable_cache(
    async () => (await prisma.roleCapability.findMany({ where: { roleId }, select: { capability: true } })).map((r) => r.capability),
    ["role-caps-v2", String(roleId)],
    { tags: ["role-permissions"] },
  )();

export const grantedCapsForRoles = cache(async (roleIds: number[]): Promise<Set<string>> => {
  const lists = await Promise.all(roleIds.map((id) => capsOfRole(id)));
  return new Set(lists.flat());
});

/** สิทธิ์ที่มีผลจริงของผู้ใช้ — ผู้ดูแลระบบได้ทุกสิทธิ์ */
export async function operatorCaps(op: Pick<Operator, "isSystemAdmin" | "roleIds">): Promise<Set<string>> {
  return op.isSystemAdmin ? new Set<string>(ALL_CAPS) : grantedCapsForRoles(op.roleIds);
}

export async function requireCap(cap: Capability): Promise<Operator> {
  const op = await getOperator();
  if (!op.role) throw new ForbiddenError();
  if (op.isSystemAdmin) return op;
  const granted = await grantedCapsForRoles(op.roleIds);
  if (!granted.has(cap)) throw new ForbiddenError();
  return op;
}

/** เช็คสิทธิ์แบบไม่ throw — ใช้ตอน render UI แบบมีเงื่อนไข (เช่น ซ่อน/โชว์ปุ่มอนุมัติ) ไม่ใช่ตอน mutate */
export async function hasCap(cap: Capability): Promise<boolean> {
  try { await requireCap(cap); return true; } catch { return false; }
}
