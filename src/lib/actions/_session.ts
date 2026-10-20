import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { getSignedUrl } from "@/lib/media";
import { roleLabel } from "@/lib/user-display";
import { ALL_CAPS, type Capability } from "@/lib/permissions";
import { USER_EMAIL_HEADER, USER_EMAIL_SIG_HEADER, verifyUserEmail } from "@/lib/identity-header";

/** ผู้ที่ล็อกอิน — isActive=false คือไม่มีบัญชีในระบบ/ถูกปิดใช้งาน (เดิมเช็คด้วย role == null)
 *  isSystemAdmin/roleIds = ตัวจริงที่ requireCap/requireAdmin ใช้ (ผลรวมสิทธิ์ของทุกบทบาทที่ผูกไว้ — ADR 0021) */
export type Operator = {
  email: string | null; isActive: boolean; isSystemAdmin: boolean; roleIds: number[]; roleNames: string[]; roleDescription: string;
  name: string | null; jobTitle: string | null; photoPath: string | null;
};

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
  const empty: Operator = { email: null, isActive: false, isSystemAdmin: false, roleIds: [], roleNames: [], roleDescription: "", name: null, jobTitle: null, photoPath: null };
  try {
    // ใช้ email ที่ proxy ตรวจ+เซ็ตให้แล้ว (เร็ว ไม่ยิงเน็ต) — เชื่อเฉพาะเมื่อลายเซ็นตรง เพราะ proxy ไม่ได้รันกับทุก path
    // (header ที่ client ปลอมมาเองหลุดถึงตรงนี้ได้ — ดู identity-header.ts) · ไม่มี/ไม่ตรง → fallback ไป getUser()
    let email: string | null = null;
    try {
      const h = await headers();
      const claimed = h.get(USER_EMAIL_HEADER);
      if (claimed && (await verifyUserEmail(claimed, h.get(USER_EMAIL_SIG_HEADER)))) email = claimed;
    } catch {}
    if (!email) {
      const supabase = await createClient();
      const { data } = await supabase.auth.getUser();
      email = data.user?.email ?? null;
    }
    if (!email) return empty;
    const appUser = await prisma.appUser.findUnique({
      where: { email },
      select: {
        isActive: true, fullName: true, firstName: true, lastName: true, jobTitle: true, photoPath: true,
        roleAssignments: { select: { role: { select: { id: true, name: true, description: true, isSystemAdmin: true } } } },
      },
    });
    const name = [appUser?.firstName, appUser?.lastName].filter(Boolean).join(" ").trim() || appUser?.fullName || null;
    const active = !!appUser?.isActive;
    const assigned = active ? appUser!.roleAssignments.map((a) => a.role) : [];
    return {
      email, isActive: active, isSystemAdmin: assigned.some((r) => r.isSystemAdmin),
      roleIds: assigned.map((r) => r.id), roleNames: assigned.map((r) => r.name),
      roleDescription: assigned.map((r) => r.description).filter(Boolean).join(" · "),
      name, jobTitle: appUser?.jobTitle ?? null, photoPath: appUser?.photoPath ?? null,
    };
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
    permLabel: roleLabel(op.roleNames),
    isAdmin: op.isSystemAdmin,
    isActive: op.isActive,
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
  if (!op.isActive) throw new ForbiddenError();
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
    // revalidate: migration ที่เพิ่ม/ถอนสิทธิ์ (ไม่ผ่าน setRoleCapabilities) ไม่ได้ล้าง tag นี้ และ Data Cache อยู่ข้าม deploy
    // เดิมไม่มีอายุเลย → สิทธิ์จาก migration ไม่มีผลจนกว่าแอดมินจะกดบันทึกบทบาท (ถอนสิทธิ์ก็ค้าง) · ตอนนี้ช้าสุด 5 นาที
    ["role-caps-v3", String(roleId)],
    { tags: ["role-permissions"], revalidate: 300 },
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
  if (!op.isActive) throw new ForbiddenError();
  if (op.isSystemAdmin) return op;
  const granted = await grantedCapsForRoles(op.roleIds);
  if (!granted.has(cap)) throw new ForbiddenError();
  return op;
}

/** เช็คสิทธิ์แบบไม่ throw — ใช้ตอน render UI แบบมีเงื่อนไข (เช่น ซ่อน/โชว์ปุ่มอนุมัติ) ไม่ใช่ตอน mutate */
export async function hasCap(cap: Capability): Promise<boolean> {
  try { await requireCap(cap); return true; } catch { return false; }
}
